import { expect, it } from "vitest";
import { gradePercent, lessonLabel } from "./lessonIdentity";

it("formats fractional grades without announcing a misleading pass", () => {
  expect([0, 60, 79, 79.59, 79.96, 80, 99.99, 100].map(gradePercent)).toEqual([
    "0",
    "60",
    "79",
    "79.6",
    "<80",
    "80",
    "<100",
    "100",
  ]);
});
it("uses only real curriculum slots to relabel a resource", () => {
  expect(
    lessonLabel("Repformed Football IQ | Lesson 47: Read the play", 2),
  ).toBe("Lesson 2: Read the play");
  expect(lessonLabel("Drill", 48)).toBe("Lesson 48: Drill");
  for (const n of [undefined, 0, -2, 2.3, 49])
    expect(lessonLabel("Drill", n)).toBe("Drill");
});
