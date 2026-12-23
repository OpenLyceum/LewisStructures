/**
 * ChecklistNode.test.ts
 *
 * The checklist's unpaired-electron rule follows the species being drawn, not the atoms so far.
 */

import { Property } from "scenerystack/axon";
import { type Node, Text } from "scenerystack/scenery";
import { describe, expect, it } from "vitest";
import { boardBounds, DrawingModel } from "../../src/common/model/DrawingModel.js";
import { getSpecies } from "../../src/common/model/SpeciesCatalog.js";
import type { StructureData } from "../../src/common/model/StructureData.js";
import { ChecklistNode } from "../../src/common/view/ChecklistNode.js";
import { StringManager } from "../../src/i18n/StringManager.js";

function strings(node: Node): string[] {
  const own = "string" in node && !(node instanceof Text && node.string.length < 2) ? [String(node.string)] : [];
  return [...own, ...node.children.flatMap(strings)];
}

describe("ChecklistNode", () => {
  const { unpairedNoneStringProperty: none, unpairedOneStringProperty: one } =
    StringManager.getInstance().getCommonStrings().checklist;

  it.each([
    ["water", ["O", "H"], none, one],
    ["nitrogenDioxide", ["O", "O"], one, none],
  ] as const)("partial %s keeps the parity of the formula", (id, elements, expected, other) => {
    const drawing = new DrawingModel(boardBounds(560, 420, 72));
    const target = new Property<StructureData | null>(getSpecies(id).skeleton);
    const checklist = new ChecklistNode(drawing.structure, target, 260);
    for (const element of elements) {
      drawing.addAtomNear(element);
    }
    expect(strings(checklist)).toContain(expected.value);
    expect(strings(checklist)).not.toContain(other.value);
  });
});
