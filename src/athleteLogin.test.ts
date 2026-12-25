import { expect, it } from "vitest";
import {
  athleteSetup,
  memberLogin,
} from "../backend/functions/_shared/athleteLogin";

it("matches setup and username sign-in for four synthetic athletes including a reset", async () => {
  for (const name of ["Test-1", "Test.2", "Test_3", "Player04"]) {
    const initial = crypto.randomUUID();
    const reset = crypto.randomUUID();
    const saved = await athleteSetup(name, initial);
    expect(saved?.email).toBe(
      name.toLowerCase() + "@athletes.repformed.invalid",
    );
    expect(saved?.password).toMatch(/^Rf1![a-f0-9]{64}$/);
    expect(await memberLogin(" " + name.toUpperCase() + " ", initial)).toEqual(
      saved,
    );
    const changed = await athleteSetup(name, reset);
    expect(changed?.password).not.toEqual(saved?.password);
    expect(await memberLogin(name, reset)).toEqual(changed);
  }
});

it("keeps email sign-in unchanged and only applies new password limits at setup", async () => {
  const sample = crypto.randomUUID();
  expect(await memberLogin(" adult@example.invalid ", sample)).toEqual({
    email: "adult@example.invalid",
    password: sample,
  });
  for (const length of [11, 12, 72, 73]) {
    const password = sample.repeat(3).slice(0, length);
    expect(!!(await athleteSetup("test0", password))).toBe(
      length >= 12 && length <= 72,
    );
    expect((await memberLogin("test0", password)).email).toBe(
      "test0@athletes.repformed.invalid",
    );
  }
  for (const invalid of [
    "ab",
    "has space",
    "owner@example.invalid",
    "-bad",
    "x".repeat(31),
    null,
  ])
    expect(await athleteSetup(invalid, sample)).toBeNull();
});
