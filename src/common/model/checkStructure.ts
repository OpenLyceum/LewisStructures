/**
 * checkStructure.ts
 *
 * Grades a drawing against the generated answers, step by step, so the feedback names the first
 * thing wrong: the atoms, then whether the electron rules are met, then the skeleton, then how the
 * finished structure ranks (best, a policy alternative, acceptable but with charge on the wrong
 * atom, the odd electron on the wrong atom, an octet expanded without need, a minor resonance
 * contributor, or valid but not the best).
 *
 * In free build there is no target formula: the drawing's own skeleton is used, so any molecule
 * can be checked for its best electron arrangement.
 */

import { analyzeStructure } from "./analyzeStructure.js";
import { type ElementSymbol, getElement } from "./ElementData.js";
import { generateStructures, groupOf, type ScoredStructure, scoreStructure } from "./generateStructures.js";
import { sameSkeleton } from "./moleculeGraph.js";
import type { OctetPolicy } from "./OctetPolicy.js";
import type { Species } from "./SpeciesCatalog.js";
import { elementCounts, type StructureData } from "./StructureData.js";

export type CheckOutcome =
  | { readonly kind: "empty" }
  | {
      readonly kind: "wrongAtoms";
      readonly missing: ReadonlyMap<ElementSymbol, number>;
      readonly extra: ReadonlyMap<ElementSymbol, number>;
    }
  | { readonly kind: "incomplete" }
  | { readonly kind: "wrongSkeleton" }
  | { readonly kind: "best"; readonly form: ScoredStructure; readonly formCount: number }
  | { readonly kind: "alternative"; readonly form: ScoredStructure }
  | { readonly kind: "acceptable"; readonly form: ScoredStructure }
  | { readonly kind: "expanded"; readonly form: ScoredStructure }
  | { readonly kind: "minor"; readonly form: ScoredStructure }
  | { readonly kind: "notBest" }
  /** The odd electron sits on a more electronegative atom than `element`, which could hold it. */
  | { readonly kind: "oddElectron"; readonly element: ElementSymbol }
  /** The search for the best structures was cut short, so no verdict would be reliable. */
  | { readonly kind: "tooLarge" };

/** Outcomes that count as a correct answer in the Challenge. */
export function isCorrect(outcome: CheckOutcome): boolean {
  return outcome.kind === "best" || outcome.kind === "alternative";
}

function compareAtoms(drawing: StructureData, target: StructureData): CheckOutcome | null {
  const have = elementCounts(drawing);
  const want = elementCounts(target);
  const missing = new Map<ElementSymbol, number>();
  const extra = new Map<ElementSymbol, number>();
  for (const [element, count] of want) {
    const difference = count - (have.get(element) ?? 0);
    if (difference > 0) {
      missing.set(element, difference);
    }
  }
  for (const [element, count] of have) {
    const difference = count - (want.get(element) ?? 0);
    if (difference > 0) {
      extra.set(element, difference);
    }
  }
  return missing.size > 0 || extra.size > 0 ? { kind: "wrongAtoms", missing, extra } : null;
}

/** Ranks a finished drawing among the structures on `skeleton`, by its formal charges and octets. */
function rank(drawing: StructureData, skeleton: StructureData, policy: OctetPolicy): CheckOutcome {
  const set = generateStructures(skeleton, policy);
  if (set.truncated) {
    return { kind: "tooLarge" };
  }
  const { oddElement } = set;
  const holder = drawing.atoms.find((atom) => atom.unpaired > 0)?.element;
  if (
    oddElement !== null &&
    holder !== undefined &&
    getElement(holder).electronegativity > getElement(oddElement).electronegativity
  ) {
    return { kind: "oddElectron", element: oddElement };
  }
  const form = scoreStructure(drawing);
  const kind = groupOf(form, set, policy);
  if (kind === "best") {
    return { kind, form, formCount: set.best.length };
  }
  return kind === "notBest" ? { kind } : { kind, form };
}

/** Checks a drawing against a catalog species. */
export function checkAgainstSpecies(drawing: StructureData, species: Species, policy: OctetPolicy): CheckOutcome {
  if (drawing.atoms.length === 0) {
    return { kind: "empty" };
  }
  const atoms = compareAtoms(drawing, species.skeleton);
  if (atoms) {
    return atoms;
  }
  if (!analyzeStructure(drawing).complete) {
    return { kind: "incomplete" };
  }
  if (!sameSkeleton(drawing, species.skeleton)) {
    return { kind: "wrongSkeleton" };
  }
  return rank(drawing, species.skeleton, policy);
}

/** Checks a free drawing against the best arrangements of its own skeleton. */
export function checkFreeBuild(drawing: StructureData, policy: OctetPolicy): CheckOutcome {
  if (drawing.atoms.length === 0) {
    return { kind: "empty" };
  }
  if (!analyzeStructure(drawing).complete) {
    return { kind: "incomplete" };
  }
  return rank(drawing, drawing, policy);
}
