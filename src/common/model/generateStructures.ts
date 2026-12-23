import { GENERATE_STRUCTURES_SETTINGS } from "../../LewisStructuresConstants.js";
/**
 * generateStructures.ts
 *
 * Every valid Lewis structure on a fixed skeleton, ranked. The catalog stores only skeletons; the
 * answers students are checked against all come from here, and the tests compare them with
 * textbook structures.
 *
 *  1. Enumerate bond orders (1–3) on the skeleton's edges, keeping each atom within its bond limit
 *     (H 1, an octet 4, an expandable central atom 7) and within the electron total.
 *  2. Give each atom a nonbonding count that brings it to an allowed total: 2 for H; 8; Be 4 or
 *     B/Al 6 as an allowed incomplete octet; 10, 12 or 14 for a period-3+ atom with two or more
 *     bonds. With an odd total, one atom holds one fewer (an unpaired electron): the least
 *     electronegative non-hydrogen atom that can (N in NO and NO₂, Cl in ClO₂, O in CH₃O).
 *  3. Keep the assignments that use exactly the electron total.
 *  4. Rank by Σ|FC|, then ΣFC² (avoid ±2 on one atom, as in N₃⁻), then ΣFC·χ (negative formal
 *     charge on the more electronegative atom, as in SCN⁻ and OCN⁻), then the fewest electrons past
 *     an octet (S₈ keeps single bonds). OctetPolicy decides whether those electrons weigh first
 *     (see OctetPolicy.ts).
 *
 * Structures that tie on the full key are equivalent resonance forms (NO₃⁻, O₃, benzene). A ring of
 * expandable atoms has millions of valid structures, so the searches abandon any branch whose
 * finished atoms already rank below the best structure found, and stop after MAX_STEPS steps or
 * MAX_STRUCTURES results.
 */

import { type ElementSymbol, getElement, MAX_EXPANDED_ELECTRONS, maxBondOrderSum } from "./ElementData.js";
import { OctetPolicy } from "./OctetPolicy.js";
import { MAX_BOND_ORDER, neighborLists, type StructureData, structureKey } from "./StructureData.js";

export type ScoredStructure = {
  readonly data: StructureData;
  readonly formalCharges: readonly number[];
  /** Σ|FC| */
  readonly absoluteSum: number;
  /** ΣFC² */
  readonly squareSum: number;
  /** ΣFC·χ: lower puts negative charge on more electronegative atoms. */
  readonly electronegativityScore: number;
  /** Σ electrons past eight, over all atoms. */
  readonly excess: number;
};

export type StructureSet = {
  /** The best structure(s); several are equivalent resonance forms. */
  readonly best: readonly ScoredStructure[];
  /** Also correct under the policy (ACCEPT_BOTH: the octet forms when the best set expands). */
  readonly alternatives: readonly ScoredStructure[];
  /** As small formal charges as the best, but with negative charge on a less electronegative atom. */
  readonly acceptable: readonly ScoredStructure[];
  /** Rejected for holding more electrons past an octet than the best; formal charges may be smaller. */
  readonly expanded: readonly ScoredStructure[];
  /** Other valid structures within two units of total formal charge: minor resonance contributors. */
  readonly minor: readonly ScoredStructure[];
  /** The element that holds the odd electron, or null when the electron total is even. */
  readonly oddElement: ElementSymbol | null;
  /**
   * True when the search for the best structures ran out of steps, so `best` cannot be trusted. (The
   * lists of lesser forms may be cut short for a large free-build drawing without setting this.)
   */
  readonly truncated: boolean;
};

/** Where a valid structure stands against the best ones. */
type StructureGroup = "best" | "alternative" | "acceptable" | "expanded" | "minor" | "notBest";

const MAX_STEPS: number = GENERATE_STRUCTURES_SETTINGS.MAX_STEPS;
const MAX_STRUCTURES: number = GENERATE_STRUCTURES_SETTINGS.MAX_STRUCTURES;
const EPSILON: number = GENERATE_STRUCTURES_SETTINGS.EPSILON;
/** How far past the best Σ|FC| a structure may be and still be listed as a minor contributor. */
const MINOR_WINDOW: number = GENERATE_STRUCTURES_SETTINGS.MINOR_WINDOW;

function compareNumbers(a: number, b: number): number {
  return Math.abs(a - b) < EPSILON ? 0 : a - b;
}

function compareFormalCharge(a: ScoredStructure, b: ScoredStructure): number {
  return (
    a.absoluteSum - b.absoluteSum ||
    a.squareSum - b.squareSum ||
    compareNumbers(a.electronegativityScore, b.electronegativityScore) ||
    a.excess - b.excess
  );
}

function compareOctetFirst(a: ScoredStructure, b: ScoredStructure): number {
  return a.excess - b.excess || compareFormalCharge(a, b);
}

/** Allowed electron totals around atom i, given its bond count and whether it may hold the odd electron. */
function allowedTotals(data: StructureData, i: number, degree: number, mayBeOdd: boolean): number[] {
  const atom = data.atoms[i];
  if (!atom) {
    return [];
  }
  if (atom.element === "H") {
    return [2];
  }
  const element = getElement(atom.element);
  const totals = [element.target];
  if (element.allowedIncomplete !== null) {
    totals.push(element.allowedIncomplete);
  }
  const expands = element.canExpand && degree >= 2;
  if (expands) {
    for (let total = element.target + 2; total <= MAX_EXPANDED_ELECTRONS; total += 2) {
      totals.push(total);
    }
  }
  if (mayBeOdd) {
    totals.push(element.target - 1);
    if (expands) {
      for (let total = element.target + 1; total < MAX_EXPANDED_ELECTRONS; total += 2) {
        totals.push(total);
      }
    }
  }
  return totals;
}

/** The ranking keys of a finished structure. */
export function scoreStructure(data: StructureData): ScoredStructure {
  const sums = data.atoms.map(() => 0);
  for (const bond of data.bonds) {
    sums[bond.a] = (sums[bond.a] ?? 0) + bond.order;
    sums[bond.b] = (sums[bond.b] ?? 0) + bond.order;
  }
  let absoluteSum = 0;
  let squareSum = 0;
  let electronegativityScore = 0;
  let excess = 0;
  const formalCharges = data.atoms.map((atom, i) => {
    const element = getElement(atom.element);
    const nonbonding = 2 * atom.lonePairs + atom.unpaired;
    const bondSum = sums[i] ?? 0;
    const formalCharge = element.valence - nonbonding - bondSum;
    absoluteSum += Math.abs(formalCharge);
    squareSum += formalCharge * formalCharge;
    electronegativityScore += formalCharge * element.electronegativity;
    excess += Math.max(0, nonbonding + 2 * bondSum - element.target);
    return formalCharge;
  });
  return { data, formalCharges, absoluteSum, squareSum, electronegativityScore, excess };
}

/** A nonbonding count that brings an atom to an allowed total, with what it adds to the ranking. */
type Placement = { readonly nonbonding: number; readonly charge: number; readonly excess: number };

/** Lower bounds and electron limits over a set of atoms. */
type Bounds = { charge: number; excess: number; least: number; most: number };

/** What each atom may hold at each bond-order sum, computed once per search. */
function placementTable(skeleton: StructureData, oddAtoms: ReadonlySet<number>) {
  const neighbors = neighborLists(skeleton);
  return skeleton.atoms.map((atom, i) => {
    const element = getElement(atom.element);
    const totals = [...new Set(allowedTotals(skeleton, i, neighbors[i]?.length ?? 0, oddAtoms.has(i)))];
    return Array.from({ length: maxBondOrderSum(atom.element) + 1 }, (_, bondSum) => {
      const placements: Placement[] = totals
        .map((total) => ({
          nonbonding: total - 2 * bondSum,
          charge: Math.abs(element.valence - total + bondSum),
          excess: Math.max(0, total - element.target),
        }))
        .filter((placement) => placement.nonbonding >= 0);
      const bounds: Bounds = {
        charge: Math.min(...placements.map((p) => p.charge)),
        excess: Math.min(...placements.map((p) => p.excess)),
        least: Math.min(...placements.map((p) => p.nonbonding)),
        most: Math.max(...placements.map((p) => p.nonbonding)),
      };
      return { placements, bounds };
    });
  });
}

/**
 * Visits the valid structures on the skeleton's connectivity, with any odd electron on one of
 * `oddAtoms`. Bond orders and lone pairs in `skeleton` are ignored; positions and the charge are kept.
 *
 * @param admits - whether structures with at least this Σ|FC| and excess are still wanted; false
 *   abandons the branch, so it must stay false as either number grows
 * @param found - receives each structure; returning false stops the search
 * @returns false when the search stopped before it was finished
 */
function searchStructures(
  skeleton: StructureData,
  oddAtoms: ReadonlySet<number>,
  admits: (absoluteSum: number, excess: number) => boolean,
  found: (structure: ScoredStructure) => boolean,
): boolean {
  const atomCount = skeleton.atoms.length;
  const edges = skeleton.bonds.map((bond) => [bond.a, bond.b] as const);
  const total = valenceTotal(skeleton);
  if (atomCount === 0 || total < 0) {
    return true;
  }
  const odd = total % 2 === 1;
  const table = placementTable(skeleton, oddAtoms);
  const bondSums = skeleton.atoms.map(() => 0);
  const orders = edges.map(() => 1);
  const nonbonding = skeleton.atoms.map(() => 0);
  const optionsOf = (i: number) => table[i]?.[bondSums[i] ?? 0];
  // The atoms whose last bond is each edge: once it has an order, their lower bounds are known.
  const finishedBy: number[][] = edges.map(() => []);
  const unbonded: number[] = [];
  skeleton.atoms.forEach((_, i) => {
    const last = edges.findLastIndex(([a, b]) => a === i || b === i);
    (finishedBy[last] ?? unbonded).push(i);
  });

  let steps = 0;
  let stopped = false;
  const outOfSteps = () => {
    steps++;
    stopped = stopped || steps > MAX_STEPS;
    return stopped;
  };

  const emit = () => {
    const atoms = skeleton.atoms.map((atom, k) => {
      const n = nonbonding[k] ?? 0;
      return { ...atom, lonePairs: Math.floor(n / 2), unpaired: n % 2 };
    });
    const bonds = edges.map(([a, b], k) => ({ a, b, order: orders[k] ?? 1 }));
    stopped = !found(scoreStructure({ atoms, bonds, charge: skeleton.charge }));
  };

  const assignElectrons = (electrons: number): void => {
    // rest[i] bounds what atoms i and later can add.
    const rest: Bounds[] = Array.from({ length: atomCount + 1 }, () => ({ charge: 0, excess: 0, least: 0, most: 0 }));
    for (let i = atomCount - 1; i >= 0; i--) {
      const own = optionsOf(i)?.bounds as Bounds;
      const after = rest[i + 1] as Bounds;
      rest[i] = {
        charge: own.charge + after.charge,
        excess: own.excess + after.excess,
        least: own.least + after.least,
        most: own.most + after.most,
      };
    }
    const place = (i: number, left: number, charge: number, excess: number, oddUsed: boolean): void => {
      const { charge: moreCharge, excess: moreExcess, least, most } = rest[i] as Bounds;
      if (left < least || left > most || !admits(charge + moreCharge, excess + moreExcess) || outOfSteps()) {
        return;
      }
      if (i === atomCount) {
        if (oddUsed === odd) {
          emit();
        }
        return;
      }
      const mayBeOdd = odd && !oddUsed;
      const options = optionsOf(i)?.placements.filter((option) => mayBeOdd || option.nonbonding % 2 === 0) ?? [];
      for (const option of options) {
        const isOdd = option.nonbonding % 2 === 1;
        nonbonding[i] = option.nonbonding;
        place(i + 1, left - option.nonbonding, charge + option.charge, excess + option.excess, oddUsed || isOdd);
        if (stopped) {
          return;
        }
      }
    };
    place(0, electrons, 0, 0, false);
  };

  /** Adds the least that the given atoms can contribute, or null when one of them has no valid count. */
  const withAtoms = (atoms: readonly number[], charge: number, excess: number): [number, number] | null => {
    let chargeSum = charge;
    let excessSum = excess;
    for (const i of atoms) {
      const options = optionsOf(i);
      if (!options || options.placements.length === 0) {
        return null;
      }
      chargeSum += options.bounds.charge;
      excessSum += options.bounds.excess;
    }
    return [chargeSum, excessSum];
  };

  const assignBonds = (k: number, electronsLeft: number, charge: number, excess: number): void => {
    if (outOfSteps()) {
      return;
    }
    if (k === edges.length) {
      assignElectrons(electronsLeft);
      return;
    }
    const [a, b] = edges[k] as readonly [number, number];
    const sumA = bondSums[a] ?? 0;
    const sumB = bondSums[b] ?? 0;
    const maxOrder = Math.min(
      MAX_BOND_ORDER,
      (table[a]?.length ?? 1) - 1 - sumA,
      (table[b]?.length ?? 1) - 1 - sumB,
      // Every later bond needs at least one pair.
      Math.floor(electronsLeft / 2) - (edges.length - 1 - k),
    );
    for (let order = 1; order <= maxOrder && !stopped; order++) {
      bondSums[a] = sumA + order;
      bondSums[b] = sumB + order;
      orders[k] = order;
      const bounds = withAtoms(finishedBy[k] ?? [], charge, excess);
      if (bounds && admits(...bounds)) {
        assignBonds(k + 1, electronsLeft - 2 * order, ...bounds);
      }
    }
    bondSums[a] = sumA;
    bondSums[b] = sumB;
  };

  const start = withAtoms(unbonded, 0, 0);
  if (start) {
    assignBonds(0, total, ...start);
  }
  return !stopped;
}

function valenceTotal(skeleton: StructureData): number {
  return skeleton.atoms.reduce((sum, atom) => sum + getElement(atom.element).valence, 0) - skeleton.charge;
}

type BestSearch = { readonly structures: readonly ScoredStructure[]; readonly finished: boolean };

/** The structures with the smallest key under `compare`, whose leading term is Σ|FC| or the excess. */
function searchBest(skeleton: StructureData, oddAtoms: ReadonlySet<number>, octetFirst: boolean): BestSearch {
  const compare = octetFirst ? compareOctetFirst : compareFormalCharge;
  let best: ScoredStructure[] = [];
  const finished = searchStructures(
    skeleton,
    oddAtoms,
    (absoluteSum, excess) => {
      const leader = best[0];
      if (!leader) {
        return true;
      }
      return octetFirst
        ? excess < leader.excess || (excess === leader.excess && absoluteSum <= leader.absoluteSum)
        : absoluteSum < leader.absoluteSum ||
            // With no formal charges at all, only the excess is left to compare.
            (absoluteSum === leader.absoluteSum && (absoluteSum > 0 || excess <= leader.excess));
    },
    (structure) => {
      const leader = best[0];
      const order = leader ? compare(structure, leader) : -1;
      if (order < 0) {
        best = [structure];
      } else if (order === 0) {
        best.push(structure);
      }
      return best.length < MAX_STRUCTURES;
    },
  );
  return { structures: best, finished };
}

/**
 * The atoms that may hold the odd electron, in the order they are tried: the least electronegative
 * element first, then the next, for skeletons where it has no room (carbon in CH₃O). Even totals need
 * no such atom.
 */
function oddAtomChoices(skeleton: StructureData): { atoms: ReadonlySet<number>; element: ElementSymbol | null }[] {
  if (valenceTotal(skeleton) % 2 === 0) {
    return [{ atoms: new Set(), element: null }];
  }
  const elements = [...new Set(skeleton.atoms.map((atom) => atom.element))]
    .filter((symbol) => symbol !== "H")
    .sort((a, b) => getElement(a).electronegativity - getElement(b).electronegativity);
  return elements.map((element) => ({
    atoms: new Set(skeleton.atoms.flatMap((atom, i) => (atom.element === element ? [i] : []))),
    element,
  }));
}

/** Where a valid structure stands, from its ranking keys alone. */
export function groupOf(structure: ScoredStructure, set: StructureSet, policy: OctetPolicy): StructureGroup {
  const best = set.best[0];
  const alternative = set.alternatives[0];
  if (!best) {
    return "notBest";
  }
  if (compareFormalCharge(structure, best) === 0) {
    return "best";
  }
  if (alternative && compareFormalCharge(structure, alternative) === 0) {
    return "alternative";
  }
  const sameCharges = structure.absoluteSum === best.absoluteSum && structure.squareSum === best.squareSum;
  const samePlacement = compareNumbers(structure.electronegativityScore, best.electronegativityScore) === 0;
  if (structure.excess > best.excess && (policy === OctetPolicy.OCTET_FIRST || (sameCharges && samePlacement))) {
    return "expanded";
  }
  if (sameCharges) {
    return "acceptable";
  }
  return structure.absoluteSum <= best.absoluteSum + MINOR_WINDOW ? "minor" : "notBest";
}

const cache = new Map<string, StructureSet>();

/** Ranked structures for a skeleton under a policy (memoised by connectivity, charge and policy). */
export function generateStructures(skeleton: StructureData, policy: OctetPolicy): StructureSet {
  const cacheKey = `${structureKey({ ...skeleton, atoms: skeleton.atoms.map((a) => ({ ...a, lonePairs: 0, unpaired: 0 })), bonds: skeleton.bonds.map((b) => ({ ...b, order: 1 })) })}|${policy.name}`;
  const cached = cache.get(cacheKey);
  if (cached) {
    return cached;
  }
  const set = findStructures(skeleton, policy);
  cache.set(cacheKey, set);
  return set;
}

function findStructures(skeleton: StructureData, policy: OctetPolicy): StructureSet {
  const none = { best: [], alternatives: [], acceptable: [], expanded: [], minor: [], oddElement: null };
  for (const { atoms: oddAtoms, element: oddElement } of oddAtomChoices(skeleton)) {
    const bestSearch = searchBest(skeleton, oddAtoms, policy === OctetPolicy.OCTET_FIRST);
    const reference = bestSearch.structures[0];
    if (!(reference || bestSearch.finished)) {
      return { ...none, truncated: true };
    }
    if (!reference) {
      continue;
    }

    const octetSearch = policy === OctetPolicy.ACCEPT_BOTH ? searchBest(skeleton, oddAtoms, true) : null;
    const octetForm = octetSearch?.structures[0];
    const set: StructureSet = {
      ...none,
      best: bestSearch.structures,
      alternatives:
        octetSearch && octetForm && compareFormalCharge(octetForm, reference) !== 0 ? octetSearch.structures : [],
      oddElement,
      truncated: !(bestSearch.finished && (octetSearch?.finished ?? true)),
    };

    const acceptable: ScoredStructure[] = [];
    const expanded: ScoredStructure[] = [];
    const minor: ScoredStructure[] = [];
    let listed = 0;
    searchStructures(
      skeleton,
      oddAtoms,
      (absoluteSum) => absoluteSum <= reference.absoluteSum + MINOR_WINDOW,
      (structure) => {
        const group = groupOf(structure, set, policy);
        if (group === "acceptable") {
          acceptable.push(structure);
        } else if (group === "expanded") {
          expanded.push(structure);
        } else if (group === "minor") {
          minor.push(structure);
        }
        listed++;
        return listed < MAX_STRUCTURES;
      },
    );
    return {
      ...set,
      acceptable,
      expanded: expanded.sort(compareFormalCharge),
      minor: minor.sort(compareFormalCharge),
    };
  }
  return { ...none, truncated: false };
}
