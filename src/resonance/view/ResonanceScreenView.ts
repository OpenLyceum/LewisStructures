import { RESONANCE_SCREEN_VIEW_SETTINGS } from "../../LewisStructuresConstants.js";
/**
 * ResonanceScreenView.ts
 *
 * The Resonance screen. A large view on the left shows one form with curved arrows to the next, the
 * hybrid, or the species' skeleton for the student to complete; the gallery on the right lists
 * every form worth comparing, ranked; the panel under it explains the form shown.
 *
 *   ┌ chooser ─────────────────┐ ┌ gallery (3 × 3 cards) ┐
 *   │ large view / board       │ │                       │
 *   │                          │ └───────────────────────┘
 *   └──────────────────────────┘ ┌ explanation ──────────┐
 *     mode · prev/next · arrows  └───────────────────────┘
 */

import { DerivedProperty, Multilink } from "scenerystack/axon";
import { StringUtils } from "scenerystack/phetcommon";
import { GridBox, HBox, Node, Rectangle, RichText, Text, VBox } from "scenerystack/scenery";
import { PhetFont, ResetAllButton } from "scenerystack/scenery-phet";
import { ScreenView, type ScreenViewOptions } from "scenerystack/sim";
import { FLAT_RESET_ALL_BUTTON_OPTIONS } from "../../common/LewisStructuresButtonOptions.js";
import { LewisStructuresPanel } from "../../common/LewisStructuresPanel.js";
import { resonanceArrows, resonanceHybrid } from "../../common/model/resonance.js";
import { describeHint } from "../../common/view/ChecklistNode.js";
import {
  checkbox,
  comboBox,
  HEADING_FONT,
  pushButton,
  radioGroup,
  SMALL_FONT,
} from "../../common/view/ControlFactory.js";
import { CurvedArrowsNode } from "../../common/view/CurvedArrowsNode.js";
import { describeOutcome } from "../../common/view/describeOutcome.js";
import { disposeChildren } from "../../common/view/disposeChildren.js";
import { LewisCanvasNode } from "../../common/view/LewisCanvasNode.js";
import { SelectionBarNode } from "../../common/view/SelectionBarNode.js";
import { StructureNode } from "../../common/view/StructureNode.js";
import { speciesDisplay, speciesName } from "../../common/view/speciesLabels.js";
import { stringPropertiesIn } from "../../common/view/stringPropertiesIn.js";
import { StringManager } from "../../i18n/StringManager.js";
import LewisStructuresColors from "../../LewisStructuresColors.js";
import {
  BOARD_HEIGHT,
  PANEL_CORNER_RADIUS,
  PIXELS_PER_BOND,
  RESONANCE_BOARD_WIDTH,
  SCREEN_VIEW_MARGIN,
} from "../../LewisStructuresConstants.js";
import type { LewisStructuresPreferencesModel } from "../../preferences/LewisStructuresPreferencesModel.js";
import type { ResonanceCheck, ResonanceModel } from "../model/ResonanceModel.js";
import { FormCardNode } from "./FormCardNode.js";
import { ResonanceScreenSummaryContent } from "./ResonanceScreenSummaryContent.js";
import { arrowsDescription, formDescription, rankExplanation, rankLabel } from "./resonanceDescriptions.js";

const TOP: number = RESONANCE_SCREEN_VIEW_SETTINGS.TOP;
const BOARD_TOP: number = RESONANCE_SCREEN_VIEW_SETTINGS.BOARD_TOP;
const GAP: number = RESONANCE_SCREEN_VIEW_SETTINGS.GAP;
const RIGHT_WIDTH: number = RESONANCE_SCREEN_VIEW_SETTINGS.RIGHT_WIDTH;
const CARD_COLUMNS: number = RESONANCE_SCREEN_VIEW_SETTINGS.CARD_COLUMNS;
const CARD_HEIGHT: number = RESONANCE_SCREEN_VIEW_SETTINGS.CARD_HEIGHT;
/** Largest magnification of a form in the large view (arrows need room to be read). */
const LARGE_SCALE: number = RESONANCE_SCREEN_VIEW_SETTINGS.LARGE_SCALE;
const CARD_GAP: number = RESONANCE_SCREEN_VIEW_SETTINGS.CARD_GAP;
const EXPLANATION_WIDTH = RIGHT_WIDTH - 24;

export class ResonanceScreenView extends ScreenView {
  public constructor(model: ResonanceModel, preferences: LewisStructuresPreferencesModel, options?: ScreenViewOptions) {
    super({ screenSummaryContent: new ResonanceScreenSummaryContent(model), ...options });

    const strings = StringManager.getInstance().getResonanceStrings();
    const common = StringManager.getInstance().getCommonStrings();
    const listParent = new Node();

    // ── Chooser ───────────────────────────────────────────────────────────────
    const chooser = comboBox(
      model.speciesProperty,
      model.speciesList.map((species) => ({
        value: species,
        label: speciesName(species),
        display: speciesDisplay(species),
      })),
      listParent,
      strings.speciesStringProperty,
      RESONANCE_SCREEN_VIEW_SETTINGS.SPECIES_COMBO_BOX_MAX_WIDTH,
    );
    const formula = new RichText("", {
      font: new PhetFont({ size: RESONANCE_SCREEN_VIEW_SETTINGS.FORMULA_FONT_SIZE, weight: "bold" }),
      fill: LewisStructuresColors.textColorProperty,
    });
    model.speciesProperty.link((species) => {
      formula.string = species.formula;
    });
    const header = new HBox({ spacing: RESONANCE_SCREEN_VIEW_SETTINGS.HEADER_SPACING, children: [chooser, formula] });
    header.leftTop = this.layoutBounds.leftTop.plusXY(SCREEN_VIEW_MARGIN, TOP);

    // ── Large view: a form, the hybrid, or the drawing board ──────────────────
    const viewOrigin = this.layoutBounds.leftTop.plusXY(SCREEN_VIEW_MARGIN, BOARD_TOP);
    const viewFrame = new Rectangle(
      0,
      0,
      RESONANCE_BOARD_WIDTH,
      BOARD_HEIGHT,
      PANEL_CORNER_RADIUS,
      PANEL_CORNER_RADIUS,
      {
        fill: LewisStructuresColors.boardColorProperty,
        stroke: LewisStructuresColors.boardBorderColorProperty,
        translation: viewOrigin,
      },
    );
    const formLayer = new Node({ translation: viewOrigin });

    const targetProperty = new DerivedProperty([model.speciesProperty], (species) => species.skeleton);
    const canvas = new LewisCanvasNode(model.drawing, RESONANCE_BOARD_WIDTH, BOARD_HEIGHT, {
      targetProperty,
      showAllFormalChargesProperty: preferences.showAllFormalChargesProperty,
      showOctetRingsProperty: preferences.showOctetRingsProperty,
      hintStringProperty: strings.drawHintStringProperty,
    });
    canvas.translation = viewOrigin;

    // ── Controls under the view ───────────────────────────────────────────────
    const modeGroup = radioGroup(
      model.modeProperty,
      [
        { value: "forms" as const, label: strings.formsStringProperty },
        { value: "hybrid" as const, label: strings.hybridStringProperty },
        { value: "draw" as const, label: strings.drawStringProperty },
      ],
      strings.modeStringProperty,
      RESONANCE_SCREEN_VIEW_SETTINGS.MODE_RADIO_GROUP_MAX_WIDTH,
      "horizontal",
    );
    const announcer = new Node({ tagName: "div" });
    const rankHeading = (number: number, rank: string) =>
      `${StringUtils.fillIn(strings.formPatternStringProperty.value, { number })}: ${rank}`;
    const announceForm = () => {
      const form = model.selectedForm;
      if (form) {
        announcer.addAccessibleResponse(
          `${rankHeading(model.selectedIndexProperty.value + 1, rankLabel(form.rank))}. ${formDescription(form.form)}`,
        );
      }
    };
    const previousButton = pushButton(strings.previousStringProperty, () => {
      model.selectNext(-1);
      announceForm();
    });
    const nextButton = pushButton(strings.nextStringProperty, () => {
      model.selectNext(1);
      announceForm();
    });
    const arrowsCheckbox = checkbox(
      model.showArrowsProperty,
      strings.showArrowsStringProperty,
      RESONANCE_SCREEN_VIEW_SETTINGS.SHOW_ARROWS_CHECKBOX_MAX_WIDTH,
    );
    const formControls = new HBox({
      spacing: RESONANCE_SCREEN_VIEW_SETTINGS.FORM_CONTROLS_SPACING,
      children: [previousButton, nextButton, arrowsCheckbox],
    });
    const checkButton = pushButton(strings.checkStringProperty, () => model.check());
    const startOverButton = pushButton(strings.startOverStringProperty, () => model.startDrawing());
    const drawControls = new HBox({
      spacing: RESONANCE_SCREEN_VIEW_SETTINGS.DRAW_CONTROLS_SPACING,
      children: [checkButton, startOverButton],
    });
    const controls = new HBox({
      spacing: RESONANCE_SCREEN_VIEW_SETTINGS.CONTROLS_SPACING,
      children: [modeGroup, formControls, drawControls],
    });
    controls.maxWidth = RESONANCE_BOARD_WIDTH;
    controls.leftTop = viewFrame.leftBottom.plusXY(0, GAP);

    const selectionBar = new SelectionBarNode(model.drawing, RESONANCE_BOARD_WIDTH);
    selectionBar.leftTop = controls.leftBottom.plusXY(0, GAP);
    selectionBar.maxWidth = RESONANCE_BOARD_WIDTH + RESONANCE_SCREEN_VIEW_SETTINGS.CONSTRUCTOR_MAX_WIDTH_OFFSET;

    // ── Gallery ───────────────────────────────────────────────────────────────
    const cardWidth = (RIGHT_WIDTH - 24 - (CARD_COLUMNS - 1) * CARD_GAP) / CARD_COLUMNS;
    const cardGrid = new GridBox({ autoColumns: CARD_COLUMNS, xSpacing: CARD_GAP, ySpacing: CARD_GAP });
    let cards: FormCardNode[] = [];
    const galleryPanel = new LewisStructuresPanel(
      new VBox({
        align: "left",
        spacing: RESONANCE_SCREEN_VIEW_SETTINGS.GALLERY_PANEL_SPACING,
        children: [
          new Text(strings.galleryTitleStringProperty, {
            font: HEADING_FONT,
            fill: LewisStructuresColors.textColorProperty,
          }),
          cardGrid,
        ],
      }),
      { minWidth: RIGHT_WIDTH, align: "left" },
    );
    model.galleryProperty.link((gallery) => {
      disposeChildren(cardGrid);
      cards = gallery.map(
        (form, i) =>
          new FormCardNode(form, i + 1, cardWidth, CARD_HEIGHT, () => {
            model.selectedIndexProperty.value = i;
            model.modeProperty.value = "forms";
            announceForm();
          }),
      );
      cardGrid.children = cards;
    });
    galleryPanel.rightTop = this.layoutBounds.rightTop.plusXY(-SCREEN_VIEW_MARGIN, TOP);

    // ── Explanation ───────────────────────────────────────────────────────────
    const explanationTitle = new RichText("", {
      font: HEADING_FONT,
      fill: LewisStructuresColors.textColorProperty,
      maxWidth: EXPLANATION_WIDTH,
    });
    const explanationBody = new RichText("", {
      font: SMALL_FONT,
      fill: LewisStructuresColors.textColorProperty,
      lineWrap: EXPLANATION_WIDTH,
    });
    const explanationPanel = new LewisStructuresPanel(
      new VBox({
        align: "left",
        spacing: RESONANCE_SCREEN_VIEW_SETTINGS.EXPLANATION_PANEL_SPACING,
        children: [explanationTitle, explanationBody],
      }),
      { minWidth: RIGHT_WIDTH, align: "left" },
    );
    // The gallery grows with the number of forms, so the explanation follows its bottom edge.
    galleryPanel.boundsProperty.link(() => {
      explanationPanel.rightTop = galleryPanel.rightBottom.plusXY(0, GAP);
    });

    // ── Updates ───────────────────────────────────────────────────────────────
    const center = { x: RESONANCE_BOARD_WIDTH / 2, y: BOARD_HEIGHT / 2 };
    /** Scales a drawing to fill the view (up to LARGE_SCALE) and centres it. */
    const placeInView = (node: Node) => {
      node.setScaleMagnitude(
        Math.min(LARGE_SCALE, (RESONANCE_BOARD_WIDTH - 60) / node.width, (BOARD_HEIGHT - 60) / node.height),
      );
      node.translation = node.translation.setXY(center.x, center.y);
      formLayer.addChild(node);
    };

    /** The curved arrows from the form shown to the next one, or null when they are off. */
    const arrowsToNext = () => {
      const gallery = model.galleryProperty.value;
      const index = model.selectedIndexProperty.value;
      const nextIndex = (index + 1) % gallery.length;
      const form = gallery[index];
      const next = gallery.length > 1 ? gallery[nextIndex] : undefined;
      return model.showArrowsProperty.value && form && next
        ? { arrows: resonanceArrows(form.form.data, next.form.data), nextNumber: nextIndex + 1 }
        : null;
    };

    const showForm = () => {
      const form = model.selectedForm;
      if (!form) {
        return;
      }
      const arrows = arrowsToNext()?.arrows;
      const structure = new StructureNode(form.form.data, {
        pixelsPerBond: PIXELS_PER_BOND,
        showAllFormalCharges: preferences.showAllFormalChargesProperty.value,
        showOctetRings: preferences.showOctetRingsProperty.value,
        showLabels: true,
      });
      placeInView(new Node({ children: arrows ? [structure, new CurvedArrowsNode(structure, arrows)] : [structure] }));
    };

    const explainForm = () => {
      const form = model.selectedForm;
      if (!form) {
        return;
      }
      explanationTitle.string = rankHeading(model.selectedIndexProperty.value + 1, rankLabel(form.rank));
      const lines = [
        rankExplanation(form, model.galleryProperty.value),
        StringUtils.fillIn(strings.chargeSumPatternStringProperty.value, { sum: form.form.absoluteSum }),
      ];
      const shown = arrowsToNext();
      if (shown) {
        lines.push(arrowsDescription(form.form.data, shown.arrows, shown.nextNumber));
      }
      explanationBody.string = lines.join("<br>");
    };

    const showHybrid = () => {
      const best = model.bestForms.map((f) => f.form);
      const first = best[0];
      if (!first) {
        return;
      }
      placeInView(
        new StructureNode(first.data, {
          pixelsPerBond: PIXELS_PER_BOND,
          hybrid: resonanceHybrid(best),
          showLabels: true,
        }),
      );
    };

    const explainHybrid = () => {
      const count = model.bestForms.length;
      explanationTitle.string = strings.hybridStringProperty.value;
      explanationBody.string =
        count > 1
          ? StringUtils.fillIn(strings.hybridPatternStringProperty.value, { count })
          : strings.hybridSingleStringProperty.value;
    };

    const checkSentence = (check: ResonanceCheck): string => {
      const matched = check.kind === "match" ? model.galleryProperty.value[check.index] : undefined;
      if (check.kind === "match" && matched) {
        return StringUtils.fillIn(strings.matchPatternStringProperty.value, {
          number: check.index + 1,
          rank: rankLabel(matched.rank),
        });
      }
      if (check.kind === "other") {
        return `${strings.otherStringProperty.value} ${describeOutcome(check.outcome, model.speciesProperty.value).text}`;
      }
      return check.kind === "wrongSkeleton"
        ? strings.wrongSkeletonStringProperty.value
        : strings.incompleteStringProperty.value;
    };

    const explainDraw = () => {
      const structure = model.drawing.structure;
      const check = model.checkProperty.value;
      explanationTitle.string = strings.drawStringProperty.value;
      explanationBody.string = [
        strings.drawHintStringProperty.value,
        check ? checkSentence(check) : describeHint(structure, structure.analysisProperty.value, targetProperty.value),
      ].join("<br>");
    };

    const update = () => {
      const mode = model.modeProperty.value;
      const index = model.selectedIndexProperty.value;
      cards.forEach((card, i) => {
        card.setSelected(mode === "forms" && i === index);
      });
      canvas.visible = mode === "draw";
      selectionBar.visible = mode === "draw";
      drawControls.visible = mode === "draw";
      formControls.visible = mode === "forms";
      formLayer.visible = mode !== "draw";
      disposeChildren(formLayer);
      if (mode === "forms") {
        showForm();
      } else if (mode === "hybrid") {
        showHybrid();
      }
    };
    Multilink.multilinkAny(
      [
        model.modeProperty,
        model.galleryProperty,
        model.selectedIndexProperty,
        model.showArrowsProperty,
        preferences.showAllFormalChargesProperty,
        preferences.showOctetRingsProperty,
      ],
      update,
    );

    const board = StringManager.getInstance().getA11yStrings().common.board;
    Multilink.multilinkAny(
      [
        model.modeProperty,
        model.galleryProperty,
        model.selectedIndexProperty,
        model.showArrowsProperty,
        model.checkProperty,
        model.drawing.structure.analysisProperty,
        // Every string the explanation is put together from.
        ...stringPropertiesIn(strings),
        ...stringPropertiesIn(common.feedback),
        ...stringPropertiesIn(common.hints),
        board.andStringProperty,
      ],
      () => {
        const mode = model.modeProperty.value;
        if (mode === "forms") {
          explainForm();
        } else if (mode === "hybrid") {
          explainHybrid();
        } else {
          explainDraw();
        }
      },
    );
    model.checkProperty.lazyLink((check) => {
      if (check) {
        announcer.addAccessibleResponse(checkSentence(check));
      }
    });

    // ── Reset All ─────────────────────────────────────────────────────────────
    const resetAllButton = new ResetAllButton({
      ...FLAT_RESET_ALL_BUTTON_OPTIONS,
      listener: () => model.reset(),
      right: this.layoutBounds.maxX - SCREEN_VIEW_MARGIN,
      bottom: this.layoutBounds.maxY - SCREEN_VIEW_MARGIN,
    });

    this.children = [
      viewFrame,
      formLayer,
      canvas,
      controls,
      selectionBar,
      galleryPanel,
      explanationPanel,
      header,
      resetAllButton,
      announcer,
      listParent,
    ];
    this.addChild(
      new Node({
        pdomOrder: [header, controls, canvas, selectionBar, galleryPanel, explanationPanel, resetAllButton],
      }),
    );
  }
}
