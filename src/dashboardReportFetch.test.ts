import { afterEach, expect, it, vi } from "vitest";
import { progressFetch } from "./uploadProgress";
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
it.each(["lesson_quiz_grades","staff_client_service_roster","my_account_invitation","account_lifecycle_state"])("recovers %s without a page refresh", async rpc => {
  vi.useFakeTimers();
  const network = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch"))
    .mockResolvedValueOnce(new Response(null,{status:503}))
    .mockResolvedValueOnce(new Response("report"));
  vi.stubGlobal("fetch", network);
  const result = progressFetch("https://example.test/rest/v1/rpc/"+rpc,{method:"POST"});
  await vi.runAllTimersAsync();
  expect(await (await result).text()).toBe("report");
  expect(network).toHaveBeenCalledTimes(3);
});
it("returns an access denial immediately", async () => {
  const network=vi.fn().mockResolvedValue(new Response(null,{status:403}));
  vi.stubGlobal("fetch",network);
  expect((await progressFetch("https://example.test/rest/v1/rpc/lesson_quiz_grades")).status).toBe(403);
  expect(network).toHaveBeenCalledTimes(1);
});
