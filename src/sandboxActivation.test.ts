import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { completedPurchase } from "../backend/functions/athlete-test-checkout/completion";
import { sessionParams } from "../backend/functions/athlete-test-checkout/policy";
import snapshot from "./sandboxReceipt.fixture.json";

const id = (i: number) =>
  "91000000-0000-4000-8000-" + String(i).padStart(12, "0");
const sql = (file: string) =>
  readFileSync(
    new URL("../backend/review/" + file + ".sql", import.meta.url),
    "utf8",
  );
it("settles an isolated purchase once, survives response loss and never revives withdrawn access", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
 create role anon; create role authenticated; create role service_role;
 create table player_profiles(id uuid primary key,owner_id uuid,age_group text);
 create table member_accounts(user_id uuid primary key,account_type text);
 create table family_athlete_links(profile_id uuid primary key,athlete_user_id uuid,revoked_at timestamptz,linked_at timestamptz);
 create table showcase_profiles(id uuid primary key);
 create table delivery_client_settings(client_id uuid primary key,state text);
 create table delivery_athlete_settings(profile_id uuid primary key,state text,package_id uuid,version int default 1);
 create table delivery_packages(id uuid primary key);
 create table training_resources(id uuid primary key,status text,review_stage text,visibility text,content jsonb,asset_path text);
 create table lesson_quiz_drafts(resource_id uuid primary key,football_iq boolean);
 create table lesson_quiz_releases(resource_id uuid primary key);
 create table lesson_quiz_attempts(resource_id uuid,profile_id uuid,submitted_at timestamptz,questions jsonb,correct int);
 create function public.can_view_athlete(a uuid) returns boolean language sql stable as $$select a=current_setting('test.viewer')::uuid$$;
 `);
    for (const file of [
      "030-paid-iq-progression-staging",
      "paid-iq-access",
      "fictional-pending-checkout",
      "fictional-activation",
    ])
      await db.exec(sql(file));
    const profile = id(1),
      parent = id(2),
      intent = id(3),
      sibling = id(4),
      pkg = id(5);
    const choice = { profile, plan: "Foundation", interval: "month" } as const;
    const params = sessionParams(choice, parent);
    const metadata = { ...params.metadata, intent };
    const sub = structuredClone(snapshot);
    Object.assign(sub.metadata, metadata);
    Object.assign(
      sub.latest_invoice.parent.subscription_details.metadata,
      metadata,
    );
    const inv = sub.latest_invoice,
      now = inv.status_transitions.paid_at;
    const pending = {
      profile_id: profile,
      parent_id: parent,
      intent_id: intent,
      session_id: "cs_test_first",
      plan: choice.plan,
      cadence: choice.interval,
      created_at: new Date((now - 30) * 1000).toISOString(),
    };
    const session = {
      ...params,
      metadata,
      id: pending.session_id,
      object: "checkout.session",
      status: "complete",
      payment_status: "paid",
      currency: "usd",
      livemode: false,
      amount_subtotal: inv.subtotal,
      amount_total: inv.total,
      automatic_tax: { enabled: true, status: "complete" },
      customer: sub.customer,
      subscription: sub.id,
      invoice: inv.id,
    };
    const receipt = completedPurchase(pending, session, sub, now);
    if (!receipt) throw Error("Missing fictional paid evidence");
    await db.exec(`
 insert into member_accounts values('${parent}','parent');
 insert into delivery_client_settings values('${parent}','active');
 insert into delivery_packages values('${pkg}');
 insert into paid_iq_staging.package_tiers values('${pkg}','foundation');
 insert into player_profiles values('${profile}','${parent}','18+'),('${sibling}','${parent}','18+');
 insert into family_athlete_links values('${profile}','${id(6)}',null,now()-interval '1 hour');
 insert into delivery_athlete_settings(profile_id,state) values('${profile}','paused'),('${sibling}','paused');
 insert into fictional_pending_checkout values('${profile}','${parent}','${intent}',now()-interval '30 seconds','Foundation','month','cs_test_first');
 set test.viewer='${profile}';
 `);
    for (const n of [1, 2]) {
      await db.exec(`insert into training_resources values('${id(n + 10)}','published','approved','member_only','{"ages":["18+"]}','clip${n}');
 insert into lesson_quiz_drafts values('${id(n + 10)}',true);
 insert into lesson_quiz_releases values('${id(n + 10)}');
 insert into paid_iq_staging.curriculum values(${n},'${id(n + 10)}')`);
    }
    const start = new Date(Date.now() - 3000);
    const args = [
      receipt.intent,
      receipt.session,
      receipt.binding.parent,
      receipt.profile,
      receipt.binding.plan,
      receipt.binding.interval,
      receipt.binding.subscription,
      receipt.invoice,
      receipt.binding.customer,
      start.toISOString(),
      new Date(
        start.getTime() + 1000 * (receipt.expiresAt - now),
      ).toISOString(),
    ];
    const apply = async (values = args) =>
      (
        await db.query<{ result: string }>(
          "select paid_iq_staging.apply_initial_purchase($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) result",
          values,
        )
      ).rows[0].result;
    const count = async (who: string) =>
      (await db.query("select * from paid_iq_staging.available($1)", [who]))
        .rows.length;
    expect(await count(profile)).toBe(0);
    for (const role of ["authenticated", "anon", "service_role"]) {
      await db.exec("set role " + role);
      await expect(apply()).rejects.toThrow(/permission denied/);
      await db.exec("reset role");
    }
    for (const [k, v] of [
      [1, "cs_test_other"],
      [2, sibling],
      [3, sibling],
      [4, "Elite Coaching"],
      [5, "year"],
    ] as const) {
      const wrong = [...args];
      wrong[k] = v;
      await expect(apply(wrong)).rejects.toThrow(/Reservation mismatch/);
    }
    await db.exec("update family_athlete_links set revoked_at=now()");
    await expect(apply()).rejects.toThrow(/no rows/);
    await db.exec(
      "update family_athlete_links set revoked_at=null,linked_at=now()",
    );
    await expect(apply()).rejects.toThrow(/no rows/);
    await db.exec(
      "update family_athlete_links set linked_at=now()-interval '1 hour'",
    );
    await db.exec("update delivery_client_settings set state='paused'");
    await expect(apply()).rejects.toThrow(/no rows/);
    await db.exec("update delivery_client_settings set state='active'");
    await db.exec("update player_profiles set age_group='ineligible'");
    await expect(apply()).rejects.toThrow(/no rows/);
    await db.exec("update player_profiles set age_group='18+'");
    await db.query("insert into showcase_profiles values ($1)", [profile]);
    await expect(apply()).rejects.toThrow(/no rows/);
    await db.exec("delete from showcase_profiles");
    await db.exec("begin");
    expect(await apply()).toBe("activated");
    await db.exec("rollback");
    expect(await count(profile)).toBe(0);
    expect(
      (await db.query("select * from paid_iq_staging.initial_receipts")).rows,
    ).toHaveLength(0);
    expect(await Promise.all([apply(), apply()])).toEqual([
      "activated",
      "already applied",
    ]);
    expect(await count(profile)).toBe(2);
    expect(await count(sibling)).toBe(0);
    expect(
      (
        await db.query(
          "select state,version from delivery_athlete_settings order by profile_id",
        )
      ).rows,
    ).toEqual([
      { state: "active", version: 2 },
      { state: "paused", version: 1 },
    ]);
    await db.exec("update paid_iq_staging.enrollments set state='ended'");
    await expect(apply()).rejects.toThrow(/superseded/);
    expect(await count(profile)).toBe(0);
  } finally {
    await db.close();
  }
}, 30000);
