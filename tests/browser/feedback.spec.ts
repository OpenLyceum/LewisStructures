/**
 * feedback.spec.ts
 *
 * What the screens say and show after Check, a language change and a round starting: spoken results
 * on Build, distinct lone-pair buttons, move undo steps, `gameLevels`, live translation, the locked
 * drawing of a solved problem, and focus when a round starts or is left.
 */

import { expect, type Page, test } from "@playwright/test";
import type { BuildModel } from "../../src/build/model/BuildModel.js";
import type { ResonanceModel } from "../../src/resonance/model/ResonanceModel.js";
import { announcements, recordAnnouncements } from "../helpers/announcements.js";

type SimulationWindow<Model> = {
  phet: {
    joist: {
      sim: {
        selectedScreenProperty: { value: { model: Model; view: unknown } };
        preferencesModel: { localizationModel: { localeProperty: { value: string } } };
      };
    };
  };
};

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
/** Waits until the text has been announced since the page loaded. */
const expectSpoken = (page: Page, text: string) => expect.poll(() => announcements(page)).toContain(text);

async function drawWaterAtoms(page: Page, hydrogens: number): Promise<void> {
  await button(page, "Add oxygen").press("Enter");
  for (let i = 0; i < hydrogens; i++) {
    await button(page, "Add hydrogen").press("Enter");
  }
}

test.beforeEach(({ page }) => recordAnnouncements(page));

test("Check on Build announces wrong and right answers and keeps them in the page", async ({ page }) => {
  await page.goto("/?screens=1&ea");
  await drawWaterAtoms(page, 1);
  await button(page, "Check").press("Enter");
  await expectSpoken(page, "The atoms don't match H 2 O. Add 1 H.");
  await expect(page.locator("p", { hasText: "Add 1 H." }).first()).toBeAttached();

  await button(page, "Add hydrogen").press("Enter");
  await button(page, "Add lone pair").press("Enter");
  await expectSpoken(page, "Lone pair added to O.");
  await button(page, "Add lone pair").press("Enter");
  await button(page, "Check").press("Enter");
  await expectSpoken(page, "Correct! This is the best Lewis structure.");

  await button(page, "Clear").press("Enter");
  await expectSpoken(page, "Board cleared.");
  await button(page, "Show answer").press("Enter");
  await expectSpoken(page, "Answer drawn. All electrons placed.");
});

test("picking an atom up and dropping it in place keeps Redo; a move is one undo step", async ({ page }) => {
  await page.goto("/?screens=1&ea");
  await drawWaterAtoms(page, 1);
  await button(page, "Undo").press("Enter");
  const history = () =>
    page.evaluate(() => {
      const { structure } = (window as unknown as SimulationWindow<BuildModel>).phet.joist.sim.selectedScreenProperty
        .value.model.drawing;
      return [structure.canRedoProperty.value, structure.atoms[0]?.positionProperty.value.x];
    });
  expect(await history()).toEqual([true, 0]);
  await page.locator('div[tabindex="0"].a11y-pdom-element').first().focus();
  await page.keyboard.press("g");
  await page.keyboard.press("Enter");
  expect(await history()).toEqual([true, 0]);
  for (const key of ["g", "ArrowRight", "ArrowRight", "Enter"]) {
    await page.keyboard.press(key);
  }
  expect(await history()).toEqual([false, 0.5]);
  await page.keyboard.press("Control+z");
  expect(await history()).toEqual([true, 0]);
});

test("gameLevels shows only the caption of the level offered", async ({ page }) => {
  await page.goto("/?screens=3&gameLevels=3&ea");
  await button(page, "Level 3: Beyond the octet").waitFor();
  const captions = await page.evaluate(() => {
    type TestNode = { string?: string; visible: boolean; children: TestNode[] };
    const shown = (node: TestNode): string[] =>
      node.visible ? [...(typeof node.string === "string" ? [node.string] : []), ...node.children.flatMap(shown)] : [];
    return shown(
      (window as unknown as SimulationWindow<unknown>).phet.joist.sim.selectedScreenProperty.value.view as TestNode,
    );
  });
  expect(captions).toContain("Beyond the octet");
  expect(captions).not.toContain("Single bonds");
  expect(captions).not.toContain("Multiple bonds");
});

test("changing the language translates the gallery and its explanation", async ({ page }) => {
  await page.goto("/?screens=2&ea");
  await page.getByRole("radio").first().waitFor();
  const texts = await page.evaluate(() => {
    const { sim } = (window as unknown as SimulationWindow<ResonanceModel>).phet.joist;
    const { model, view } = sim.selectedScreenProperty.value;
    model.speciesProperty.value = model.speciesList.find((species) => species.id === "sulfate") as never;
    sim.preferencesModel.localizationModel.localeProperty.value = "fr";
    type TestNode = { string?: string; children: TestNode[] };
    const all = (node: TestNode): string[] => [
      ...(typeof node.string === "string" ? [node.string] : []),
      ...node.children.flatMap(all),
    ];
    return all(view as TestNode);
  });
  const visible = texts.join("\n");
  expect(visible).toContain("Forme 1: Forme majeure équivalente");
  expect(visible).toContain("Une des 6 formes équivalentes");
  expect(visible).toContain("Pour obtenir la forme 2");
  expect(visible).not.toMatch(/Equivalent major form|equivalent forms|Minor:|To reach form/);
  await expect(
    page.getByRole("button", { name: /^Forme 1, Forme majeure équivalente\. .*Charges formelles/ }),
  ).toHaveCount(1);
  await expect(page.getByRole("button", { name: /Formal charges/ })).toHaveCount(0);
});

test("a round starts on its task, a solved drawing is locked, and Start Over returns to the level", async ({
  page,
}) => {
  await page.goto("/?screens=3&ea");
  const level = button(page, "Level 1: Single bonds");
  await level.press("Enter");
  await expect(page.locator("p:focus")).toHaveText(/^Draw the Lewis structure of/);

  for (let i = 0; i < 5; i++) {
    await button(page, "Hint").press("Enter");
  }
  await button(page, "Check").press("Enter");
  await expect(button(page, "Clear")).toHaveAttribute("aria-disabled", "true");
  await expect(button(page, "Add oxygen")).toHaveAttribute("aria-disabled", "true");
  await page.locator('div[tabindex="0"].a11y-pdom-element').first().focus();
  await page.keyboard.press("Delete");
  await expectSpoken(page, "This problem is solved");

  await button(page, "Next").press("Enter");
  await expect(button(page, "Clear")).not.toHaveAttribute("aria-disabled", "true");
  await page.getByRole("button", { name: /start over/i }).press("Enter");
  await expect(level).toBeFocused();
});
