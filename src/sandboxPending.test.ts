import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import {
  checkoutAction,
  matchesSession,
  type Pending,
} from "../backend/functions/athlete-test-checkout/pending";
import { sessionParams } from "../backend/functions/athlete-test-checkout/policy";

const parent = "93000000-0000-4000-8000-000000000001";
const profile = "93000000-0000-4000-8000-000000000002";
const sibling = "93000000-0000-4000-8000-000000000003";
const choice = { profile, interval: "month", plan: "Foundation" } as const;

it("holds one purchase per athlete across double clicks, hours, alternate plans, and failed responses", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create role service_role bypassrls;create table player_profiles(id uuid primary key)",
    );
    await db.query("insert into player_profiles values($1),($2)", [
      profile,
      sibling,
    ]);
    await db.exec(
      readFileSync(
        new URL(
          "../backend/review/fictional-pending-checkout.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    const table = "public.fictional_pending_checkout";
    const reserve = (id: string) =>
      db.query<Pending>(
        "insert into " +
          table +
          "(profile_id,parent_id,plan,cadence) values ($1,$2,'Foundation','month') returning *",
        [id, parent],
      );
    for (const role of ["anon", "authenticated"]) {
      await db.exec("set role " + role);
      await expect(reserve(profile)).rejects.toThrow(/permission denied/);
      await expect(db.query("select * from " + table)).rejects.toThrow(
        /permission denied/,
      );
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    const row = (await reserve(profile)).rows[0];
    await expect(reserve(profile)).rejects.toThrow(/duplicate key/);
    const other = (await reserve(sibling)).rows[0];
    expect(other.intent_id).not.toBe(row.intent_id);
    // PostgREST encodes timestamps as strings.
    row.created_at = new Date(row.created_at).toISOString();
    const now = Date.parse(row.created_at);
    const first = checkoutAction(row, choice, parent, now);
    expect(first.kind).toBe("create");
    expect(checkoutAction(row, choice, parent, now + 3600001)).toEqual(first);
    expect(checkoutAction(row, choice, parent, now + 24 * 3600000).kind).toBe(
      "hold",
    );
    expect(checkoutAction(row, choice, sibling, now).kind).toBe("hold");
    expect(checkoutAction(other, choice, parent, now).kind).toBe("hold");
    expect(
      checkoutAction(row, { ...choice, interval: "year" }, parent, now).kind,
    ).toBe("hold");
    const id = "cs_test_abc123";
    await expect(
      db.query(
        "update " + table + " set session_id='cs_live_bad' where profile_id=$1",
        [profile],
      ),
    ).rejects.toThrow(/check constraint/);
    await db.query(
      "update " + table + " set session_id=$1 where profile_id=$2",
      [id, profile],
    );
    await expect(
      db.query("update " + table + " set session_id=$1 where profile_id=$2", [
        id,
        sibling,
      ]),
    ).rejects.toThrow(/duplicate key/);
    const retained = { ...row, session_id: id };
    expect(checkoutAction(retained, choice, parent, now + 86400000)).toEqual({
      kind: "lookup",
      id,
      same: true,
    });
    expect(
      checkoutAction(
        retained,
        { ...choice, plan: "Elite Coaching" },
        parent,
        now,
      ),
    ).toEqual({ kind: "lookup", id, same: false });
    const params = sessionParams(choice, parent);
    const session = {
      ...params,
      id,
      livemode: false,
      metadata: { ...params.metadata, intent: row.intent_id },
    };
    expect(matchesSession(retained, session)).toBe(true);
    for (const diff of [
      { id: "cs_live_xyz" },
      { id: "cs_test_wrong" },
      { livemode: true },
      { metadata: null },
      { mode: "payment" },
      { automatic_tax: { enabled: false } },
      { client_reference_id: sibling },
      { metadata: { ...session.metadata, intent: other.intent_id } },
    ]) {
      expect(matchesSession(retained, { ...session, ...diff })).toBe(false);
    }
  } finally {
    await db.close();
  }
}, 30000);
