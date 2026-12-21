import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import {
  eligibleReceipt,
  type SandboxBinding,
} from "../backend/functions/athlete-test-checkout/receipt";
import snapshot from "./sandboxReceipt.fixture.json";

// Restricted projection of a paid, now canceled sandbox cycle. All external
// identifiers are replaced. The binding is independent of the event body.
const binding: SandboxBinding = {
  subscription: "sub_fixture",
  customer: "cus_fixture",
  profile: "fictional-adult-sandbox-1",
  parent: "fictional-parent-a",
  plan: "Foundation",
  interval: "month",
  price: "price_fixture",
  product: "prod_fixture",
};
const now = snapshot.latest_invoice.status_transitions.paid_at;
const end = snapshot.items.data[0].current_period_end;
it("rejects stale, mismatched and incomplete sandbox evidence", () => {
  const verify = (r: unknown) => eligibleReceipt(binding, r, now);
  expect(verify(snapshot)).toEqual({
    tier: "foundation",
    profile: binding.profile,
    invoice: "in_fixture",
    paidAt: now,
    expiresAt: end,
  });
  for (const diff of [
    { customer: "unrelated" },
    { profile: "sibling" },
    { parent: "other" },
    { subscription: "other" },
    { price: "other" },
    { product: "other" },
    { plan: "Fundamentals" as const },
    { interval: "year" as const },
  ]) {
    expect(eligibleReceipt({ ...binding, ...diff }, snapshot, now)).toBeNull();
  }
  for (const diff of [
    { status: "canceled" },
    { status: "past_due" },
    { status: "paused" },
    { pause_collection: {} },
    { livemode: true },
    { cancel_at: now },
    { latest_invoice: "in_fixture" },
    { items: { ...snapshot.items, has_more: true } },
    { metadata: { ...snapshot.metadata, profile: "sibling" } },
  ]) {
    expect(verify({ ...snapshot, ...diff })).toBeNull();
  }
  const invoice = snapshot.latest_invoice;
  for (const diff of [
    { status: "open" },
    { livemode: true },
    { automatic_tax: { enabled: true, status: "failed" } },
    { total_taxes: [] },
    { amount_paid: 999 },
    { amount_remaining: 82 },
    { post_payment_credit_notes_amount: 1 },
    { parent: null },
    {
      lines: {
        data: [...invoice.lines.data, ...invoice.lines.data],
        has_more: false,
      },
    },
  ]) {
    expect(
      verify({ ...snapshot, latest_invoice: { ...invoice, ...diff } }),
    ).toBeNull();
  }
  expect(verify({ url: "#profiles", payment_status: "paid" })).toBeNull();
  expect(eligibleReceipt(binding, snapshot, end)).toBeNull();
  expect(eligibleReceipt(binding, snapshot, now - 1)).toBeNull();
});

it("replays the sandbox invoice through the disposable paid IQ gate without granting a sibling", async () => {
  const db = new PGlite();
  const id = (n: number) =>
    "91000000-0000-4000-8000-" + String(n).padStart(12, "0");
  const athlete = id(1),
    sibling = id(2);
  const sql = (name: string) =>
    readFileSync(new URL("../backend/review/" + name, import.meta.url), "utf8");
  const count = async (profile: string) =>
    (
      await db.query<{ n: number }>(
        "select count(*)::int n from paid_iq_staging.available($1)",
        [profile],
      )
    ).rows[0].n;
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table player_profiles(id uuid primary key,owner_id uuid,age_group text);
      create table delivery_client_settings(client_id uuid,state text);
      create table delivery_athlete_settings(profile_id uuid,state text,package_id uuid);
      create table delivery_packages(id uuid primary key);
      create table training_resources(id uuid primary key,status text,review_stage text,visibility text,content jsonb,asset_path text);
      create table lesson_quiz_drafts(resource_id uuid primary key,football_iq boolean);
      create table lesson_quiz_releases(resource_id uuid primary key);
      create table lesson_quiz_attempts(resource_id uuid,profile_id uuid,submitted_at timestamptz,questions jsonb,correct int);
      -- The parent can view both athletes. Only the subscription separates them.
      create function public.can_view_athlete(uuid) returns boolean language sql stable as $$ select true $$;
    `);
    await db.exec(sql("030-paid-iq-progression-staging.sql"));
    await db.exec(sql("paid-iq-access.sql"));
    await db.query(
      "insert into delivery_client_settings values ($1,'active')",
      [id(3)],
    );
    await db.query("insert into delivery_packages values ($1)", [id(4)]);
    await db.query(
      "insert into paid_iq_staging.package_tiers values ($1,'foundation')",
      [id(4)],
    );
    for (const child of [athlete, sibling]) {
      await db.query("insert into player_profiles values ($1,$2,'18+')", [
        child,
        id(3),
      ]);
      await db.query(
        "insert into delivery_athlete_settings values ($1,'active',$2)",
        [child, id(4)],
      );
    }
    for (let n = 1; n <= 4; n++) {
      const resource = id(10 + n);
      await db.query(
        "insert into training_resources values ($1,'published','approved','member_only',$2::jsonb,$3)",
        [resource, JSON.stringify({ ages: ["18+"] }), "clip" + n],
      );
      await db.query("insert into lesson_quiz_drafts values ($1,true)", [
        resource,
      ]);
      await db.query("insert into lesson_quiz_releases values ($1)", [
        resource,
      ]);
      await db.query("insert into paid_iq_staging.curriculum values ($1,$2)", [
        n,
        resource,
      ]);
    }
    // A disposable test adapter only. The staging server has no grant writer.
    const replay = async (receipt: unknown, at: number) => {
      const evidence = eligibleReceipt(binding, receipt, at);
      if (!evidence) {
        await db.query(
          "update paid_iq_staging.enrollments set state='ended' where profile_id=$1",
          [athlete],
        );
        return;
      }
      const mapped = new Map([
        [binding.profile, athlete],
        ["sibling", sibling],
      ]).get(evidence.profile);
      if (!mapped) throw Error("Unknown fixture");
      await db.query(
        "insert into paid_iq_staging.enrollments values($1,$2,'active',now(),now()) on conflict(profile_id) do nothing",
        [mapped, evidence.tier],
      );
    };
    expect(await count(athlete)).toBe(0);
    await replay(snapshot, now);
    await replay(snapshot, now + 1);
    expect(await count(athlete)).toBe(2);
    expect(await count(sibling)).toBe(0);
    await replay({ ...snapshot, status: "canceled" }, now + 2);
    expect(await count(athlete)).toBe(0);
    expect(await count(sibling)).toBe(0);
    await replay(snapshot, now + 3);
    expect(await count(athlete)).toBe(0);
  } finally {
    await db.close();
  }
}, 60000);
