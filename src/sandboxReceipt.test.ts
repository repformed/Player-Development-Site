import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import {
  eligibleReceipt,
  type SandboxBinding,
  type PaidWindow,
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
    binding,
    accessStartedAt: now,
    periodStart: now,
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

it("withholds access for refunded, disputed or unverified charges even on paid invoices", () => {
  const first = eligibleReceipt(binding, snapshot, now)!;
  expect(first).toBeTruthy();
  for (const changes of [
    { refunded: true, amount_refunded: snapshot.latest_invoice.total },
    { amount_refunded: 1 },
    { disputed: true },
    { captured: false },
    { payment_intent: "pi_other" },
    { customer: "cus_other" },
    { livemode: true },
    { status: "pending" },
  ]) {
    const copy = structuredClone(snapshot);
    const pi = copy.latest_invoice.payments.data[0].payment.payment_intent;
    Object.assign(pi.latest_charge, changes);
    expect(eligibleReceipt(binding, copy, now)).toBeNull();
    expect(eligibleReceipt(binding, copy, now, first)).toBeNull();
  }
  const list = snapshot.latest_invoice.payments;
  for (const payments of [
    null,
    { ...list, has_more: true },
    { ...list, data: [...list.data, ...list.data] },
    { ...list, data: [{ ...list.data[0], invoice: "in_other" }] },
  ]) {
    const latest_invoice = { ...snapshot.latest_invoice, payments };
    expect(eligibleReceipt(binding, { ...snapshot, latest_invoice }, now)).toBeNull();
  }
});

function renewal(start: number) {
  const copy = structuredClone(snapshot);
  const next = start + 28 * 86400;
  const sub = copy.items.data[0],
    bill = copy.latest_invoice;
  sub.current_period_start = start;
  sub.current_period_end = next;
  bill.billing_reason = "subscription_cycle";
  bill.status_transitions.paid_at = start + 60;
  bill.id = "in_second";
  bill.payments.data[0].invoice = bill.id;
  bill.lines.data[0].invoice = bill.id;
  bill.lines.data[0].period = { start, end: next };
  return copy;
}

it("requires continuous paid periods and independent bindings for synthetic renewals", () => {
  const first = eligibleReceipt(binding, snapshot, now)!;
  expect(first).toBeTruthy();
  const second = renewal(end);
  const at = end + 60;
  expect(eligibleReceipt(binding, second, at)).toBeNull();
  expect(eligibleReceipt(binding, second, at - 1, first)).toBeNull();
  const next = eligibleReceipt(binding, second, at, first)!;
  expect(next).toMatchObject({
    invoice: "in_second",
    accessStartedAt: now,
    paidAt: at,
    expiresAt: end + 28 * 86400,
  });
  expect(eligibleReceipt(binding, second, at + 1, next)).toEqual(next);
  expect(eligibleReceipt(binding, second, next.expiresAt, next)).toBeNull();
  expect(eligibleReceipt(binding, snapshot, now, next)).toBeNull();
  for (const gap of [-1, 1, 60 * 86400])
    expect(
      eligibleReceipt(binding, renewal(end + gap), at + gap, first),
    ).toBeNull();
  for (const diff of [
    { profile: "sibling" },
    { parent: "other" },
    { subscription: "old" },
    { product: "other" },
    { price: "other" },
  ]) {
    expect(
      eligibleReceipt(binding, second, at, {
        ...first,
        binding: { ...binding, ...diff },
      }),
    ).toBeNull();
  }
  const ending = { ...snapshot, cancel_at_period_end: true, cancel_at: end };
  expect(eligibleReceipt(binding, ending, end - 1, first)).toEqual(first);
  expect(eligibleReceipt(binding, ending, end, first)).toBeNull();
  const shortened = eligibleReceipt(
    binding,
    { ...snapshot, cancel_at: now + 30 },
    now,
    first,
  )!;
  expect(shortened.expiresAt).toBe(now + 30);
  expect(eligibleReceipt(binding, snapshot, now + 1, shortened)).toBeNull();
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
    let previous: PaidWindow | null = null;
    let terminal = false;
    const replay = async (receipt: unknown, at: number) => {
      if (terminal) return;
      const evidence = eligibleReceipt(binding, receipt, at, previous);
      if (!evidence) {
        // Ignore a delayed or incomplete read. It cannot revoke, extend or
        // revive a paid period. Only an explicit end for this binding can.
        const ended = receipt as
          (Partial<typeof snapshot> & { ended_at?: number }) | null;
        if (
          !previous ||
          ended?.object !== "subscription" ||
          ended.status !== "canceled" ||
          ended.livemode !== false ||
          ended.id !== binding.subscription ||
          ended.customer !== binding.customer ||
          ended.metadata?.profile !== binding.profile ||
          ended.metadata?.parent !== binding.parent ||
          ended.latest_invoice?.id !== previous.invoice ||
          !Number.isSafeInteger(ended.ended_at) ||
          ended.ended_at! < previous.paidAt ||
          ended.ended_at! > at
        )
          return;
        terminal = true;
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
      // Translate the recorded sandbox timestamps to the disposable database clock.
      await db.query(
        `insert into paid_iq_staging.enrollments values($1,$2,'active',
         now()+make_interval(secs=>$3),now()+make_interval(secs=>$4),now()+make_interval(secs=>$5))
         on conflict(profile_id) do update set verified_at=excluded.verified_at, paid_until=excluded.paid_until
         where paid_iq_staging.enrollments.state='active' and paid_iq_staging.enrollments.tier=excluded.tier`,
        [
          mapped,
          evidence.tier,
          evidence.accessStartedAt - now,
          evidence.paidAt - now,
          evidence.expiresAt - now,
        ],
      );
      previous = evidence;
    };
    expect(await count(athlete)).toBe(0);
    // Use a stable transaction clock for duplicate receipt timestamps.
    await db.exec("begin");
    await replay(snapshot, now);
    await replay(snapshot, now);
    expect(await count(athlete)).toBe(2);
    expect(await count(sibling)).toBe(0);
    const openAt = async (at: number) =>
      (
        await db.query<{ allowed: boolean }>(
          "select paid_iq_staging.lesson_open($1,$2,now()+make_interval(secs=>$3)) as allowed",
          [athlete, id(11), at - now],
        )
      ).rows[0].allowed;
    expect(await openAt(end - 1)).toBe(true);
    expect(await openAt(end)).toBe(false);
    const second = renewal(end);
    await replay(second, end + 60);
    expect(await openAt(end + 60)).toBe(true);
    expect(await openAt(end + 28 * 86400)).toBe(false);
    expect(
      (
        await db.query(
          "select profile_id from paid_iq_staging.enrollments where access_started_at=now() and verified_at>access_started_at",
        )
      ).rows,
    ).toEqual([{ profile_id: athlete }]);
    await replay(snapshot, end + 61);
    await replay(null, end + 62);
    await replay(
      { ...snapshot, status: "canceled", ended_at: now + 1 },
      end + 63,
    );
    await replay(
      { ...second, status: "canceled", ended_at: end + 61, id: "another" },
      end + 64,
    );
    expect(await openAt(end + 65)).toBe(true);
    await replay(
      { ...second, status: "canceled", ended_at: end + 66 },
      end + 66,
    );
    expect(await openAt(end + 67)).toBe(false);
    expect(await count(athlete)).toBe(0);
    expect(await count(sibling)).toBe(0);
    await replay(second, end + 68);
    expect(await openAt(end + 69)).toBe(false);
    await db.exec("commit");
    expect(await count(athlete)).toBe(0);
  } finally {
    await db.close();
  }
}, 60000);
