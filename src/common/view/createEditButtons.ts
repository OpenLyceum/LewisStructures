/**
 * createEditButtons.ts
 *
 * The Undo, Redo, Tidy and Clear buttons under a drawing board. Each says what it did and how many
 * electrons are left to place, like the board's own keys, and all are disabled while the drawing is
 * locked.
 */

import { Multilink, type TReadOnlyProperty } from "scenerystack/axon";
import type { TextPushButton } from "scenerystack/sun";
import { StringManager } from "../../i18n/StringManager.js";
import type { DrawingModel } from "../model/DrawingModel.js";
import type { StructureData } from "../model/StructureData.js";
import { budgetSentence } from "./boardDescriptions.js";
import { pushButton } from "./ControlFactory.js";

export function createEditButtons(
  drawing: DrawingModel,
  targetProperty: TReadOnlyProperty<StructureData | null>,
): TextPushButton[] {
  const strings = StringManager.getInstance().getCommonStrings();
  const spoken = StringManager.getInstance().getA11yStrings().common.board;
  const structure = drawing.structure;

  const editButton = (
    label: TReadOnlyProperty<string>,
    edit: () => void,
    doneProperty: TReadOnlyProperty<string>,
  ): TextPushButton => {
    const button = pushButton(label, () => {
      edit();
      button.addAccessibleResponse(`${doneProperty.value} ${budgetSentence(structure, targetProperty.value)}`);
    });
    return button;
  };
  const undoButton = editButton(strings.undoStringProperty, () => structure.undo(), spoken.undoneStringProperty);
  const redoButton = editButton(strings.redoStringProperty, () => structure.redo(), spoken.redoneStringProperty);
  const tidyButton = editButton(strings.tidyStringProperty, () => drawing.tidy(), spoken.tidiedStringProperty);
  const clearButton = editButton(strings.clearStringProperty, () => structure.clear(), spoken.clearedStringProperty);

  Multilink.multilink(
    [structure.canUndoProperty, structure.canRedoProperty, drawing.lockedProperty],
    (canUndo, canRedo, locked) => {
      undoButton.enabled = canUndo && !locked;
      redoButton.enabled = canRedo && !locked;
      tidyButton.enabled = !locked;
      clearButton.enabled = !locked;
    },
  );
  return [undoButton, redoButton, tidyButton, clearButton];
}
