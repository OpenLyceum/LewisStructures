import { SELECTION_BAR_NODE_SETTINGS } from "../../LewisStructuresConstants.js";
/**
 * SelectionBarNode.ts
 *
 * Controls for what is selected on the board, under it. An atom: its electron count and formal
 * charge, lone pairs −/+, the unpaired-electron toggle, and Delete. A bond: single, double or
 * triple, and Delete. Nothing: a short instruction. A locked drawing shows no controls. The controls are built once and updated, never
 * rebuilt, so a button is not disposed while its own press is being handled.
 */

import { BooleanProperty, Multilink, NumberProperty, type TReadOnlyProperty } from "scenerystack/axon";
import { StringUtils } from "scenerystack/phetcommon";
import { HBox, Node, RichText, Text } from "scenerystack/scenery";
import { RectangularPushButton } from "scenerystack/sun";
import { StringManager } from "../../i18n/StringManager.js";
import LewisStructuresColors from "../../LewisStructuresColors.js";
import { FLAT_PANEL_PUSH_BUTTON_OPTIONS, LIGHT_SURFACE_TEXT_FILL } from "../LewisStructuresButtonOptions.js";
import type { DrawingModel } from "../model/DrawingModel.js";
import type { LewisAtom } from "../model/LewisStructure.js";
import { MAX_LONE_PAIRS } from "../model/StructureData.js";
import { atomBrief } from "./boardDescriptions.js";
import { CONTROL_FONT, checkbox, label, pushButton, radioGroup } from "./ControlFactory.js";
import { signedCharge } from "./formatValues.js";

const SYMBOL_BUTTON_FONT = CONTROL_FONT;

export class SelectionBarNode extends Node {
  private readonly disposeSelectionBarNode: () => void;

  public constructor(drawing: DrawingModel, width: number) {
    super();
    const strings = StringManager.getInstance().getCommonStrings().selection;
    const spoken = StringManager.getInstance().getA11yStrings().common.board;
    const structure = drawing.structure;

    // ── Nothing selected ────────────────────────────────────────────────────
    const noneText = new RichText(strings.noneStringProperty, {
      font: CONTROL_FONT,
      fill: LewisStructuresColors.mutedTextColorProperty,
      maxWidth: width,
    });

    // ── Atom ────────────────────────────────────────────────────────────────
    const atomSummary = label("", SELECTION_BAR_NODE_SETTINGS.ATOM_SUMMARY_MAX_WIDTH);
    const lonePairCount = new Text("0", { font: CONTROL_FONT, fill: LewisStructuresColors.textColorProperty });
    const smallButton = (text: string, listener: () => void, accessibleName: TReadOnlyProperty<string>) =>
      new RectangularPushButton({
        ...FLAT_PANEL_PUSH_BUTTON_OPTIONS,
        content: new Text(text, { font: SYMBOL_BUTTON_FONT, fill: LIGHT_SURFACE_TEXT_FILL }),
        xMargin: SELECTION_BAR_NODE_SETTINGS.SMALL_BUTTON_X_MARGIN,
        yMargin: SELECTION_BAR_NODE_SETTINGS.SMALL_BUTTON_Y_MARGIN,
        listener,
        accessibleName,
      });
    const withAtom = (action: (atom: NonNullable<typeof drawing.selectedAtomProperty.value>) => void) => () => {
      const atom = drawing.selectedAtomProperty.value;
      if (atom) {
        action(atom);
      }
    };
    /** Says what a lone-pair button did, in the words the board's L and Shift+L keys use. */
    const announce = (button: Node, atom: LewisAtom, patternProperty: TReadOnlyProperty<string>) => {
      const sentence = StringUtils.fillIn(patternProperty.value, { atom: structure.labelOf(atom) });
      button.addAccessibleResponse(`${sentence} ${atomBrief(structure, atom)}`);
    };
    const removePairButton = smallButton(
      "−",
      withAtom((atom) => {
        if (structure.removeLonePair(atom)) {
          announce(removePairButton, atom, spoken.lonePairRemovedPatternStringProperty);
        }
      }),
      spoken.removeLonePairStringProperty,
    );
    const addPairButton = smallButton(
      "+",
      withAtom((atom) => {
        if (structure.addLonePair(atom)) {
          announce(addPairButton, atom, spoken.lonePairAddedPatternStringProperty);
        }
      }),
      spoken.addLonePairStringProperty,
    );
    const unpairedProperty = new BooleanProperty(false);
    let syncing = false;
    unpairedProperty.lazyLink((unpaired) => {
      const atom = drawing.selectedAtomProperty.value;
      if (!syncing && atom && (atom.unpaired === 1) !== unpaired) {
        structure.toggleUnpaired(atom);
      }
    });
    const unpairedCheckbox = checkbox(
      unpairedProperty,
      strings.unpairedStringProperty,
      SELECTION_BAR_NODE_SETTINGS.UNPAIRED_CHECKBOX_MAX_WIDTH,
    );
    const deleteAtomButton = pushButton(
      strings.deleteStringProperty,
      withAtom((atom) => structure.removeAtom(atom)),
    );
    const atomBar = new HBox({
      spacing: SELECTION_BAR_NODE_SETTINGS.ATOM_BAR_SPACING,
      children: [
        atomSummary,
        new HBox({
          spacing: SELECTION_BAR_NODE_SETTINGS.ATOM_BAR_ITEM_2_SPACING,
          children: [
            label(strings.lonePairsStringProperty, SELECTION_BAR_NODE_SETTINGS.LONE_PAIRS_LABEL_MAX_WIDTH),
            removePairButton,
            lonePairCount,
            addPairButton,
          ],
        }),
        unpairedCheckbox,
        deleteAtomButton,
      ],
    });

    // ── Bond ────────────────────────────────────────────────────────────────
    const bondTitle = label("", SELECTION_BAR_NODE_SETTINGS.BOND_TITLE_MAX_WIDTH);
    const orderProperty = new NumberProperty(1);
    orderProperty.lazyLink((order) => {
      const bond = drawing.selectedBondProperty.value;
      if (!syncing && bond && bond.order !== order) {
        structure.setBondOrder(bond.atomA, bond.atomB, order);
      }
    });
    const orderGroup = radioGroup(
      orderProperty,
      [
        { value: 1, label: strings.singleStringProperty },
        { value: 2, label: strings.doubleStringProperty },
        { value: 3, label: strings.tripleStringProperty },
      ],
      strings.bondOrderStringProperty,
      SELECTION_BAR_NODE_SETTINGS.ORDER_GROUP_MAX_WIDTH,
      "horizontal",
    );
    const deleteBondButton = pushButton(strings.deleteStringProperty, () => {
      const bond = drawing.selectedBondProperty.value;
      if (bond) {
        structure.setBondOrder(bond.atomA, bond.atomB, 0);
      }
    });
    const bondBar = new HBox({
      spacing: SELECTION_BAR_NODE_SETTINGS.BOND_BAR_SPACING,
      children: [bondTitle, orderGroup, deleteBondButton],
    });

    this.children = [noneText, atomBar, bondBar];

    const update = () => {
      const atom = drawing.selectedAtomProperty.value;
      const bond = drawing.selectedBondProperty.value;
      const locked = drawing.lockedProperty.value;
      noneText.visible = !(atom || bond || locked);
      atomBar.visible = atom !== null && !locked;
      bondBar.visible = bond !== null && !locked;
      syncing = true;
      if (atom) {
        const analysis = structure.analysisOf(atom);
        atomSummary.string = StringUtils.fillIn(strings.atomSummaryPatternStringProperty.value, {
          atom: structure.labelOf(atom),
          electrons: analysis?.electrons ?? 0,
          charge: signedCharge(analysis?.formalCharge ?? 0),
        });
        lonePairCount.string = `${atom.lonePairs}`;
        removePairButton.enabled = atom.lonePairs > 0;
        addPairButton.enabled = atom.lonePairs < MAX_LONE_PAIRS;
        unpairedProperty.value = atom.unpaired === 1;
      }
      if (bond) {
        bondTitle.string = StringUtils.fillIn(strings.bondPatternStringProperty.value, {
          a: structure.labelOf(bond.atomA),
          b: structure.labelOf(bond.atomB),
        });
        orderProperty.value = bond.order;
      }
      syncing = false;
    };
    const multilink = Multilink.multilinkAny(
      [
        drawing.selectedAtomProperty,
        drawing.selectedBondProperty,
        drawing.lockedProperty,
        structure.analysisProperty,
        strings.atomSummaryPatternStringProperty,
        strings.bondPatternStringProperty,
      ],
      update,
    );

    this.disposeSelectionBarNode = () => {
      multilink.dispose();
      unpairedProperty.dispose();
      orderProperty.dispose();
    };
  }

  public override dispose(): void {
    this.disposeSelectionBarNode();
    super.dispose();
  }
}
