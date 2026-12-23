import { BUILD_SCREEN_VIEW_SETTINGS } from "../../LewisStructuresConstants.js";
/**
 * BuildScreenView.ts
 *
 * The Build screen: choose a molecule or ion (or free build), draw it on the board from the element
 * palette, and watch the valence-electron count and the checklist update with every edit. Check
 * compares the drawing with the best structure; Skeleton lays out the atoms; Show answer draws the
 * best structure.
 *
 *   ┌ chooser ─────────────────────────────┐ ┌ electrons ┐
 *   │ pal │ board                          │ │ checklist │
 *   │     │                                │ │ check     │
 *   │     └ undo redo tidy clear ──────────┘ │           │
 *   │       selection bar                    └ reset ────┘
 */

import { DerivedProperty, Multilink } from "scenerystack/axon";
import { HBox, Node, RichText, VBox } from "scenerystack/scenery";
import { ResetAllButton } from "scenerystack/scenery-phet";
import { ScreenView, type ScreenViewOptions } from "scenerystack/sim";
import { FLAT_RESET_ALL_BUTTON_OPTIONS } from "../../common/LewisStructuresButtonOptions.js";
import { LewisStructuresPanel } from "../../common/LewisStructuresPanel.js";
import { budgetSentence } from "../../common/view/boardDescriptions.js";
import { ChecklistNode, describeHint } from "../../common/view/ChecklistNode.js";
import { checkbox, pushButton, SMALL_FONT } from "../../common/view/ControlFactory.js";
import { createEditButtons } from "../../common/view/createEditButtons.js";
import { describeOutcome } from "../../common/view/describeOutcome.js";
import { ElectronBudgetNode } from "../../common/view/ElectronBudgetNode.js";
import { ElementPaletteNode } from "../../common/view/ElementPaletteNode.js";
import { LewisCanvasNode } from "../../common/view/LewisCanvasNode.js";
import { SelectionBarNode } from "../../common/view/SelectionBarNode.js";
import { ShapePreviewNode } from "../../common/view/ShapePreviewNode.js";
import { SpeciesChooserNode } from "../../common/view/SpeciesChooserNode.js";
import { StringManager } from "../../i18n/StringManager.js";
import LewisStructuresColors from "../../LewisStructuresColors.js";
import { BOARD_HEIGHT, BOARD_WIDTH, SCREEN_VIEW_MARGIN, SIDE_PANEL_WIDTH } from "../../LewisStructuresConstants.js";
import type { LewisStructuresPreferencesModel } from "../../preferences/LewisStructuresPreferencesModel.js";
import type { BuildModel } from "../model/BuildModel.js";
import { BuildScreenSummaryContent } from "./BuildScreenSummaryContent.js";

const TOP: number = BUILD_SCREEN_VIEW_SETTINGS.TOP;
const BOARD_LEFT: number = BUILD_SCREEN_VIEW_SETTINGS.BOARD_LEFT;
const BOARD_TOP: number = BUILD_SCREEN_VIEW_SETTINGS.BOARD_TOP;
const GAP: number = BUILD_SCREEN_VIEW_SETTINGS.GAP;
const PANEL_CONTENT_WIDTH = SIDE_PANEL_WIDTH - 24;
/** Text width in the shape panel. */
const SHAPE_TEXT_WIDTH = PANEL_CONTENT_WIDTH;

export class BuildScreenView extends ScreenView {
  public constructor(model: BuildModel, preferences: LewisStructuresPreferencesModel, options?: ScreenViewOptions) {
    super({ screenSummaryContent: new BuildScreenSummaryContent(model), ...options });

    const strings = StringManager.getInstance().getCommonStrings();
    const drawing = model.drawing;
    const structure = drawing.structure;
    const listParent = new Node();

    // ── Board and palette ─────────────────────────────────────────────────────
    const targetProperty = new DerivedProperty([model.speciesProperty], (species) => species?.skeleton ?? null);
    const canvas = new LewisCanvasNode(drawing, BOARD_WIDTH, BOARD_HEIGHT, {
      targetProperty,
      showAllFormalChargesProperty: preferences.showAllFormalChargesProperty,
      showOctetRingsProperty: preferences.showOctetRingsProperty,
      hintStringProperty: strings.boardHintStringProperty,
    });
    canvas.translation = this.layoutBounds.leftTop.plusXY(BOARD_LEFT, BOARD_TOP);

    const palette = new ElementPaletteNode(canvas);
    const palettePanel = new LewisStructuresPanel(palette, {
      xMargin: BUILD_SCREEN_VIEW_SETTINGS.PALETTE_PANEL_X_MARGIN,
      yMargin: BUILD_SCREEN_VIEW_SETTINGS.PALETTE_PANEL_Y_MARGIN,
    });
    palette.tagName = "div";
    palette.accessibleHeading = StringManager.getInstance().getBuildA11yStrings().controls.paletteStringProperty;
    palettePanel.leftTop = this.layoutBounds.leftTop.plusXY(SCREEN_VIEW_MARGIN, BOARD_TOP);
    canvas.setDeleteZone((globalPoint) => palettePanel.globalBounds.containsPoint(globalPoint));

    const chooser = new SpeciesChooserNode(
      model.categoryProperty,
      model.speciesProperty,
      structure.chargeProperty,
      listParent,
    );
    chooser.leftTop = this.layoutBounds.leftTop.plusXY(SCREEN_VIEW_MARGIN, TOP);

    // ── Toolbar and selection bar under the board ────────────────────────────
    const toolbar = new HBox({
      spacing: BUILD_SCREEN_VIEW_SETTINGS.TOOLBAR_SPACING,
      children: [
        ...createEditButtons(drawing, targetProperty),
        checkbox(
          model.showShapeProperty,
          StringManager.getInstance().getShapeStrings().toggleStringProperty,
          BUILD_SCREEN_VIEW_SETTINGS.SHOW_SHAPE_CHECKBOX_MAX_WIDTH,
        ),
      ],
    });
    toolbar.leftTop = canvas.leftBottom.plusXY(0, GAP);

    const selectionBar = new SelectionBarNode(drawing, BOARD_WIDTH);
    selectionBar.leftTop = toolbar.leftBottom.plusXY(0, GAP);

    // ── Right column ──────────────────────────────────────────────────────────
    const budgetPanel = new LewisStructuresPanel(
      new ElectronBudgetNode(structure, targetProperty, PANEL_CONTENT_WIDTH),
      {
        minWidth: SIDE_PANEL_WIDTH,
        align: "left",
      },
    );
    const checklistPanel = new LewisStructuresPanel(new ChecklistNode(structure, targetProperty, PANEL_CONTENT_WIDTH), {
      minWidth: SIDE_PANEL_WIDTH,
      align: "left",
    });

    const feedbackText = (forSpeech: boolean) =>
      DerivedProperty.deriveAny(
        [model.outcomeProperty, model.speciesProperty, ...Object.values(strings.feedback)],
        () => {
          const outcome = model.outcomeProperty.value;
          return outcome ? describeOutcome(outcome, model.speciesProperty.value, forSpeech).text : "";
        },
      );
    const spokenFeedbackProperty = feedbackText(true);
    const feedback = new RichText(feedbackText(false), {
      font: SMALL_FONT,
      lineWrap: PANEL_CONTENT_WIDTH,
      tagName: "p",
      innerContent: spokenFeedbackProperty,
    });
    Multilink.multilink([model.outcomeProperty], (outcome) => {
      const good = outcome ? describeOutcome(outcome, model.speciesProperty.value).good : null;
      feedback.fill =
        good === true
          ? LewisStructuresColors.goodColorProperty
          : good === false
            ? LewisStructuresColors.poorColorProperty
            : LewisStructuresColors.textColorProperty;
    });
    const spoken = StringManager.getInstance().getA11yStrings().common.board;
    const checkButton = pushButton(strings.checkStringProperty, () => {
      model.check();
      checkButton.addAccessibleResponse(spokenFeedbackProperty.value);
    });
    const skeletonButton = pushButton(strings.skeletonStringProperty, () => {
      model.showSkeleton();
      skeletonButton.addAccessibleResponse(
        `${spoken.skeletonShownStringProperty.value} ${budgetSentence(structure, targetProperty.value)}`,
      );
    });
    const showAnswerButton = pushButton(strings.showAnswerStringProperty, () => {
      const shown = model.showAnswer();
      // With nothing to show, say why: the drawing is too large, or what it still needs.
      showAnswerButton.addAccessibleResponse(
        shown
          ? `${spoken.answerShownStringProperty.value} ${budgetSentence(structure, targetProperty.value)}`
          : spokenFeedbackProperty.value ||
              describeHint(structure, structure.analysisProperty.value, targetProperty.value),
      );
    });
    model.speciesProperty.link((species) => {
      skeletonButton.enabled = species !== null;
    });
    const checkPanel = new LewisStructuresPanel(
      new VBox({
        align: "left",
        spacing: BUILD_SCREEN_VIEW_SETTINGS.CHECK_PANEL_SPACING,
        children: [
          new HBox({
            spacing: BUILD_SCREEN_VIEW_SETTINGS.CHECK_PANEL_SPACING,
            children: [checkButton, skeletonButton, showAnswerButton],
          }),
          feedback,
        ],
      }),
      { minWidth: SIDE_PANEL_WIDTH, align: "left" },
    );

    // The VSEPR shape takes the checklist's place once the structure is complete (and asked for).
    const shapePreview = new ShapePreviewNode(SHAPE_TEXT_WIDTH);
    Multilink.multilink([model.showShapeProperty, structure.analysisProperty], (show, analysis) => {
      const showShape = show && analysis.complete;
      shapePreview.visible = showShape;
      checklistPanel.visible = !showShape;
      if (showShape) {
        shapePreview.update(structure.toData());
      }
    });

    const rightColumn = new VBox({
      align: "left",
      spacing: GAP,
      children: [budgetPanel, checklistPanel, shapePreview, checkPanel],
    });
    rightColumn.rightTop = this.layoutBounds.rightTop.plusXY(-SCREEN_VIEW_MARGIN, TOP);

    // ── Reset All ─────────────────────────────────────────────────────────────
    const resetAllButton = new ResetAllButton({
      ...FLAT_RESET_ALL_BUTTON_OPTIONS,
      listener: () => {
        model.reset();
      },
      right: this.layoutBounds.maxX - SCREEN_VIEW_MARGIN,
      bottom: this.layoutBounds.maxY - SCREEN_VIEW_MARGIN,
    });

    this.children = [canvas, palettePanel, toolbar, selectionBar, rightColumn, chooser, resetAllButton, listParent];

    // ── Traversal order ───────────────────────────────────────────────────────
    this.addChild(
      new Node({
        pdomOrder: [
          chooser,
          palettePanel,
          canvas,
          toolbar,
          selectionBar,
          budgetPanel,
          checklistPanel,
          shapePreview,
          checkPanel,
          resetAllButton,
        ],
      }),
    );
  }
}
