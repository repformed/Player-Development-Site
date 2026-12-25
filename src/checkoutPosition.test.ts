import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { TRAINING_POSITIONS } from "./model";
import { PACKAGE_PROPOSALS } from "./packageProposals";

it("keeps position plans tied to a selected track through checkout and profile edits", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create schema paid_iq_staging;
      create role authenticated;
      create role anon;
      create table player_profiles(id int primary key, owner_id int, position text);
      create table fictional_pending_checkout(profile_id int,parent_id int,plan text,retired_at timestamptz);
      insert into player_profiles values(1,2,'Explore all positions');
    `);
    await db.exec(
      readFileSync(
        new URL(
          "../backend/review/fictional-checkout-position.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    const reserve = (plan: string) =>
      db.query("insert into fictional_pending_checkout values(1,2,$1,null)", [
        plan,
      ]);
    for (const plan of PACKAGE_PROPOSALS) {
      if (plan.id === "position-development" || plan.id === "elite-coaching")
        await expect(reserve(plan.name)).rejects.toThrow(
          "Choose a football position",
        );
      else await reserve(plan.name);
    }
    for (const position of TRAINING_POSITIONS) {
      await db.query("update player_profiles set position=$1", [position]);
      await reserve("Position Development");
      await reserve("Elite Coaching");
    }
    await expect(
      db.exec("update player_profiles set position='Explore all positions'"),
    ).rejects.toThrow("This plan needs a football position");
    await db.exec(
      "update fictional_pending_checkout set retired_at=now();update player_profiles set position='Explore all positions'",
    );
    await expect(
      db.exec("update fictional_pending_checkout set retired_at=null"),
    ).rejects.toThrow("Choose a football position");
  } finally {
    await db.close();
  }
}, 30000);
