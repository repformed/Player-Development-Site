import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PACKAGE_PROPOSALS } from "./packageProposals";

it("keeps the static comparison in sync with the interactive package catalog", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const prices = [
    ...html.matchAll(/<dt>([^<]+)<\/dt>\s*<dd>([^<]+)<\/dd>/g),
  ].map(([, name, price]) => [name, price]);
  expect(prices).toEqual(
    PACKAGE_PROPOSALS.map((p) => [
      p.name,
      "$" + p.monthly + " / month or $" + p.annual + " / year",
    ]),
  );
});
