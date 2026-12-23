/**
 * announcements.ts
 *
 * What a screen reader is told during a browser spec: the text written into the aria-live regions.
 */

import type { Page } from "@playwright/test";

/** Records every text written into an aria-live region, from page load on. */
export async function recordAnnouncements(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const spoken: string[] = [];
    (window as unknown as { spoken: string[] }).spoken = spoken;
    new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        const target = mutation.target;
        const element = target.nodeType === Node.TEXT_NODE ? target.parentElement : target;
        const live = element instanceof Element ? element.closest("[aria-live]") : null;
        const text = live?.textContent?.trim();
        if (text) {
          spoken.push(text);
        }
      }
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
}

export async function announcements(page: Page): Promise<string> {
  return (await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken)).join("\n");
}
