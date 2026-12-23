# Lewis Structures — Implementation Notes

Architecture and the decisions behind it. The chemistry is in [`model.md`](model.md).

## Architecture

| Layer | Files | Notes |
|---|---|---|
| Data | `ElementData.ts`, `SpeciesCatalog.ts` | Plain data, no Scenery imports |
| Pure model | `StructureData.ts`, `analyzeStructure.ts`, `generateStructures.ts`, `moleculeGraph.ts`, `checkStructure.ts`, `resonance.ts`, `vsepr.ts`, `layoutStructure.ts`, `electronBudget.ts` | Functions over the immutable `StructureData`; everything the tests exercise |
| Editable model | `LewisStructure.ts`, `DrawingModel.ts` | Atoms with a `Vector2Property` position, bonds, charge, undo/redo; selection and higher-level edits |
| Screen models | `build/`, `resonance/`, `challenge/` `model/` | Each owns a `DrawingModel` and the screen's state |
| Views | `common/view/`, screen `view/` folders | Nodes never hold chemistry state |

Preferences (`LewisStructuresPreferencesModel`) hold the octet policy, "show all formal charges"
and "show octet rings"; each starts from a public query parameter (`octetPolicy`,
`allFormalCharges`, `hideOctetRings`), and `gameLevels` limits the Challenge levels offered.

## Key design decisions

- **Answers are generated, never stored.** The catalog holds skeletons only; `generateStructures`
  derives every accepted structure, so adding a species cannot introduce a wrong answer key, and
  the tests compare the generated sets with textbook structures.
- **Graph isomorphism for Check.** `moleculeGraph.ts` compares drawings by structure, not by atom
  order or position, so a correct drawing is accepted however it was built.
- **The generator cache excludes coordinates.** Results are keyed on chemistry only; free-build
  Show answer merges the cached electron assignment with the current atom positions.
- **A Scenery ball-and-stick for VSEPR**, not the MolScope/SpectroscopyLab canvas renderer (see
  *Static drawings and the 3D view*).
- **A sim-owned round-completed panel** instead of vegas `LevelCompletedNode` (see *Challenge
  round completion and disposal*).

## The drawing board

- `LewisCanvasNode` keeps one `AtomNode` per atom and one `BondNode` per bond, synchronised from
  `LewisStructure`'s emitters (`atomAddedEmitter`, `atomRemovedEmitter`, `changedEmitter`).
  Positions are watched per atom, so a drag only redraws that atom, its neighbours and its bonds.
- Pointer input: the disc moves (or selects on a click under `CLICK_TOLERANCE`), the bonding ring
  around it drags out a bond, a bond click steps its order. The bonding ring is always pickable
  with a transparent fill, so hovering can reveal it.
- `ElementPaletteNode` creates an atom only when a drag reaches the board; a click (or Enter on
  the focused tile) adds the atom bonded to the selected one and keeps the anchor selected, so
  C then H×4 builds CH₄. A drag that ends off the board is undone rather than deleted, so it leaves
  no undo step.
- Undo snapshots keep atom ids, so undo and redo reuse the same `LewisAtom` objects and the nodes
  (and keyboard focus) survive.
- Adding an atom bonded to the selected one is a single undo step, and a keyboard move records its
  step on the first arrow press, so picking an atom up and dropping it leaves Redo alone.
- `DrawingModel.lockedProperty` makes a drawing read-only. The Challenge sets it while a problem is
  solved: the palette, editing buttons and pointer edits are disabled, and the keyboard only moves
  between atoms and reads them.
- Direct charge-property edits from the free-build spinner save the previous charge in history and
  clear Redo. Internal charge writes during reset, replacement, and restoration bypass that listener's
  history entry; their enclosing operation updates the analysis once.

## Layout decisions

- The species chooser is a category menu plus a species menu: one combo box of 52 items would not
  fit on screen.
- On Build the shape panel takes the checklist's place once the structure is complete; on the
  Challenge it takes the hints' place once a problem is solved. An inset on the board covered the
  drawing.
- In species mode the electron count comes from the formula, so it is there before any atom is
  drawn; the checklist compares the atoms with the formula first so the two never disagree.

## Static drawings and the 3D view

- `StructureNode` draws a `StructureData` with the same `AtomNode`/`BondNode` as the board, for the
  gallery, the large resonance form, the hybrid and the level icons.
- `CurvedArrowsNode` places arrow ends on the drawn lone pairs (`StructureNode.lonePairPoint`
  reuses the board's `electronAngles` placement) and bows each arrow away from the molecule's
  centre.
- The VSEPR preview (`ShapeViewNode`) is a small Scenery ball-and-stick model, not the
  SpectroscopyLab/MolScope canvas renderer the plan first named: one centre has at most seven
  atoms and six lobes, so rebuilding a few nodes and sorting them by depth on each turn is enough,
  and it avoids bringing in about a thousand lines of renderer and molecule model.
  `ShapePreviewNode` looks up localized geometry names directly against the typed
  `VseprCenter["molecularGeometry"] | VseprCenter["electronGeometry"]` union from `vsepr.ts`.

## Challenge round completion and disposal

- Vegas `LevelCompletedNode` (SceneryStack 3.0.0) never disposes its `"Level N"`
  `DerivedProperty`, which stays linked to `VegasStrings.label.level` and retains each disposed
  panel (~0.6 MiB per completed round). `ChallengeScreenView` therefore replaces it with a
  sim-owned `src/challenge/view/RoundCompletedPanel.ts` built once and toggled on
  `model.roundCompleteProperty`, with its title, level, and score strings derived from model
  Properties and disposed cleanly on teardown.
- When a round ends, `ChallengeScreenView` interrupts subtree input on the active board
  (`round.interruptSubtreeInput()`), hides the completed round board (`round.visible = false`),
  shows `RoundCompletedPanel`, and moves focus to its Continue button (`focusContinue()`, paired
  with `aria-describedby` pointing to the score readout). Pressing Continue leaves the level and
  restores focus to that level's selection button (`levelButtons.focusLevelSelectionButton`).

## Accessibility

- The board is one focus stop (`BoardKeyboardController`); the selected atom is the cursor.
  Arrows move to the nearest atom in a direction, weighting sideways offset. Bond mode shows the
  chosen partner with a dashed ring and a dashed line.
- Keys are defined once in `LewisStructuresHotkeyData` and reused by the listener and the help
  dialog. The help dialog's icon factory only has some letters (no U) and no Ctrl key, so the
  unpaired electron is **D** and the Undo/Redo rows are drawn by hand in
  `BoardKeyboardHelpSection`. `LewisStructuresHotkeyData.ROTATE_MODEL` likewise drives
  `ShapeViewNode`'s arrow-key rotation and renders in the 3D shape model help section
  (`createShapeKeyboardHelpSection`) of both `BuildKeyboardHelpContent` and
  `ChallengeKeyboardHelpContent`.
- Every edit is announced with the atom's electrons, formal charge and status, the electrons left,
  and "Every rule is met" when the drawing becomes complete. Sentences are built in
  `boardDescriptions.ts` from localised patterns; plurals are avoided with "label: count"
  wording.
- `tests/browser/keyboard.spec.ts` builds water and nitrate, draws and checks a resonance form,
  and plays a Challenge problem with the keyboard only, reading the aria-live text.

- `createEditButtons` (Undo, Redo, Tidy, Clear) and Build's Check, Skeleton and Show answer announce
  their results; Build's feedback is also a paragraph in the PDOM.
- A Challenge round starts with focus on the task, which is focusable only until it loses focus.
  Start Over returns focus to the level's button.
- Text assembled from several strings lists them with `stringPropertiesIn`, so a language change
  rebuilds it.

## Testing

- **Unit tests** (Vitest): `tests/common/` checks the pure model — electron bookkeeping and octet
  status (`analyzeStructure.test.ts`), generated structures against the textbook answers and the
  three octet policies (`generateStructures.test.ts`), resonance arrows, hybrid and gallery
  (`resonance.test.ts`), VSEPR shapes (`vsepr.test.ts`) and the editable structure with undo/redo
  (`LewisStructure.test.ts`); `tests/build/BuildModel.test.ts` and
  `tests/challenge/ChallengeModel.test.ts` cover the screen models.
- `tests/memory-leak.test.ts` includes `RoundCompletedPanel` and an `expectNoListenerGrowth`
  check that completing a round adds no listeners to `VegasStrings`.
- **Browser:** `tests/browser/keyboard.spec.ts` (see *Accessibility*),
  `tests/browser/feedback.spec.ts` (spoken results, language change, `gameLevels`, round focus) and
  `tests/browser/review-regressions.spec.ts`.
