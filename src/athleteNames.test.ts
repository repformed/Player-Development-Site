import { test,expect } from "vitest";
import { athleteNames } from "./athleteNames";
test("nicknames remain distinct under sorting, repeated attempts and display number collisions",()=>{
  const roster=[{id:"Aa",nickname:"Jordan"},{id:"BB",nickname:" jordan "},{id:"c",nickname:"Taylor"}];
  const labels=athleteNames([...roster,roster[1]]);
  expect(labels.size).toBe(3);
  expect(labels.get("c")).toBe("Taylor");
  expect(labels.get("Aa")).toMatch(/^Jordan #\d{4}$/);
  expect(labels.get("Aa")!.toLowerCase()).not.toBe(labels.get("BB"));
  expect(labels).toEqual(athleteNames([...roster].reverse()));
  expect(athleteNames([roster[0]]).get("Aa")).toBe("Jordan");
});
