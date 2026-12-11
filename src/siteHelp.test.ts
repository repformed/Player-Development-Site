import { expect, it } from "vitest";
import { findSiteHelp } from "./siteHelp";
it("routes family and staff questions to the appropriate guides", () => {
  expect(findSiteHelp("why is next week locked", "athlete")[0].id).toBe("week");
  expect(findSiteHelp("reset my kid’s password", "parent")[0].id).toBe("credentials");
  expect(findSiteHelp("athlete quiz score", "owner")[0].id).toBe("owner-grades");
  expect(findSiteHelp("elite recording", "parent")[0].id).toBe("family-record");
  expect(findSiteHelp("xyzabcdef", null)).toEqual([]);
  for (const role of [null, "athlete", "coach", "parent"] as const)
    expect(findSiteHelp("", role).some(a => a.id === "owner-grades")).toBe(false);
});
