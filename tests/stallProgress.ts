import { expect, type Page } from "@playwright/test";

// Hold a fictional response even after cancellation. Let the fixture process
// the original request so a lost quiz acknowledgement really follows a save.
export async function stallProgress(
  page: Page,
  rpc: "parent_iq_calendar" | "submit_lesson_quiz",
  phase: "headers" | "body",
) {
  await page.clock.install();
  await page.addInitScript(({ rpc, phase }) => {
    const original = window.fetch.bind(window);
    let first = true;
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!first || !url.endsWith("/rpc/" + rpc)) return original(input, init);
      first = false;
      const response = await original(input, init);
      await response.text();
      // An obsolete reply must not clear the calendar or downgrade a score.
      const late = new Response(rpc === "parent_iq_calendar" ? "null" : "0");
      const wait = () => new Promise<void>((resolve) => {
        document.documentElement.dataset.stalled = phase;
        init?.signal?.addEventListener("abort", () => {
          document.documentElement.dataset.cancelled = "yes";
        });
        window.addEventListener("release-stall", () => {
          document.documentElement.dataset.released = "yes";
          resolve();
        }, { once: true });
      });
      if (phase === "headers") await wait();
      else {
        const text = late.text.bind(late);
        late.text = async () => {
          await wait();
          return text();
        };
      }
      return late;
    };
  }, { rpc, phase });
  const root = page.locator("html");
  return {
    async timeout() {
      await expect(root).toHaveAttribute("data-stalled", phase);
      await page.clock.fastForward(12500);
      await expect(root).toHaveAttribute("data-cancelled", "yes");
    },
    async release() {
      await page.evaluate(() => window.dispatchEvent(new Event("release-stall")));
      await expect(root).toHaveAttribute("data-released", "yes");
      await page.clock.runFor(500);
    },
  };
}
