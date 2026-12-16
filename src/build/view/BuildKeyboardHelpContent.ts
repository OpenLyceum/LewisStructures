/**
 * BuildKeyboardHelpContent.ts
 *
 * Keyboard-help dialog for the Build screen: the drawing board's keys and charge spinner on the left; the element
 * palette, the 3D shape model, menus, checkboxes and buttons on the right.
 */

import {
  BasicActionsKeyboardHelpSection,
  ComboBoxKeyboardHelpSection,
  SpinnerControlsKeyboardHelpSection,
  TwoColumnKeyboardHelpContent,
} from "scenerystack/scenery-phet";
import {
  createBoardKeyboardHelpSection,
  createPaletteKeyboardHelpSection,
  createShapeKeyboardHelpSection,
} from "../../common/view/BoardKeyboardHelpSection.js";

export class BuildKeyboardHelpContent extends TwoColumnKeyboardHelpContent {
  public constructor() {
    super(
      [createBoardKeyboardHelpSection(), new SpinnerControlsKeyboardHelpSection({ includeSmallerStepsRow: false })],
      [
        createPaletteKeyboardHelpSection(),
        createShapeKeyboardHelpSection(),
        new ComboBoxKeyboardHelpSection(),
        new BasicActionsKeyboardHelpSection({ withCheckboxContent: true }),
      ],
    );
  }
}
