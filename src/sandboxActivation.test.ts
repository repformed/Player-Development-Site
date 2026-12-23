import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { eligibleReceipt } from "../backend/functions/athlete-test-checkout/receipt";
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
 create table account_roles(user_id uuid primary key,role text);
 create table family_minor_profiles(profile_id uuid primary key);
 create table family_athlete_controls(profile_id uuid primary key,self_recording_allowed boolean);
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
      "fictional-checkout-eligibility",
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
    const eligible = async (buyer = parent, athlete = profile) =>
      (
        await db.query<{ ok: boolean }>(
          "select public.fictional_checkout_eligible($1,$2) ok",
          [buyer, athlete],
        )
      ).rows[0].ok;
    expect(await eligible()).toBe(false);
    await db.exec(`insert into member_accounts values('${id(6)}','adult');
      insert into family_athlete_controls values('${profile}',true)`);
    expect(await eligible()).toBe(false);
    await db.exec(`insert into account_roles values('${id(6)}','athlete');
      update family_athlete_controls set self_recording_allowed=false`);
    expect(await eligible()).toBe(false);
    await db.exec(`update family_athlete_controls set self_recording_allowed=true;
      insert into family_minor_profiles values('${profile}')`);
    expect(await eligible()).toBe(false);
    await db.exec("delete from family_minor_profiles");
    for (const role of ["anon", "authenticated"]) {
      await db.exec("set role " + role);
      await expect(eligible()).rejects.toThrow(/permission denied/);
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    await expect(db.query("select * from player_profiles")).rejects.toThrow(
      /permission denied/,
    );
    expect(await eligible()).toBe(true);
    expect(await eligible(sibling)).toBe(false);
    expect(await eligible(parent, sibling)).toBe(false);
    await db.exec("reset role");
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
    expect(await eligible()).toBe(false);
    await expect(apply()).rejects.toThrow(/no rows/);
    await db.exec(
      "update family_athlete_links set revoked_at=null,linked_at=now()",
    );
    await expect(apply()).rejects.toThrow(/no rows/);
    await db.exec(
      "update family_athlete_links set linked_at=now()-interval '1 hour'",
    );
    await db.exec("update delivery_client_settings set state='paused'");
    expect(await eligible()).toBe(false);
    await expect(apply()).rejects.toThrow(/no rows/);
    await db.exec("update delivery_client_settings set state='active'");
    await db.exec("update player_profiles set age_group='ineligible'");
    expect(await eligible()).toBe(false);
    await expect(apply()).rejects.toThrow(/no rows/);
    await db.exec("update player_profiles set age_group='18+'");
    await db.query("insert into showcase_profiles values ($1)", [profile]);
    expect(await eligible()).toBe(false);
    await expect(apply()).rejects.toThrow(/no rows/);
    await db.exec("delete from showcase_profiles");
    await expect(
      apply([
        ...args.slice(0, 10),
        new Date(start.getTime() + 32 * 86400000).toISOString(),
      ]),
    ).rejects.toThrow(/Inactive payment window/);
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
    expect(await eligible()).toBe(false);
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
    // Move the disposable enrollment to a just-expired billing boundary.
    // SQL dates move together so a renewal cannot reset the athlete's week.
    const boundary = Date.now() - 120000;
    const stamp = (offset: number) => new Date(boundary + offset).toISOString();
    const day = 86400000;
    const second = structuredClone(sub);
    const item = second.items.data[0],
      invoice = second.latest_invoice;
    const nextStart = receipt.expiresAt;
    invoice.billing_reason = "subscription_cycle";
    invoice.status_transitions.paid_at = nextStart + 1;
    invoice.id = invoice.lines.data[0].invoice = "in_cycle";
    invoice.payments.data[0].invoice = invoice.id;
    invoice.lines.data[0].period.start = item.current_period_start = nextStart;
    invoice.lines.data[0].period.end = item.current_period_end =
      nextStart + 28 * 86400;
    const verified = eligibleReceipt(
      receipt.binding,
      second,
      nextStart + 1,
      receipt,
    );
    if (!verified) throw Error("Expected a continuous paid renewal");
    const shifted = (seconds: number) => stamp((seconds - nextStart) * 1000);
    const cycle = [
      receipt.intent,
      verified.binding.parent,
      verified.profile,
      verified.binding.subscription,
      verified.binding.customer,
      verified.invoice,
      shifted(verified.periodStart),
      shifted(verified.paidAt),
      shifted(verified.expiresAt),
    ];
    const renew = async (v = cycle) =>
      (
        await db.query<{ result: string }>(
          "select paid_iq_staging.renew_purchase($1,$2,$3,$4,$5,$6,$7,$8,$9) result",
          v,
        )
      ).rows[0].result;
    const stop = [
      intent,
      profile,
      sub.id,
      sub.customer,
      "in_cycle",
      stamp(2000),
    ];
    const cancel = async (v = stop) =>
      (
        await db.query<{ result: string }>(
          "select paid_iq_staging.end_purchase($1,$2,$3,$4,$5,$6) result",
          v,
        )
      ).rows[0].result;
    for (const role of ["anon", "authenticated", "service_role"]) {
      await db.exec("set role " + role);
      await expect(renew()).rejects.toThrow(/permission denied/);
      await expect(cancel()).rejects.toThrow(/permission denied/);
      await db.exec("reset role");
    }
    await db.exec("begin");
    const immediate = [...stop];
    immediate[4] = receipt.invoice;
    immediate[5] = start.toISOString();
    expect(await cancel(immediate)).toBe("ended");
    expect(await count(profile)).toBe(0);
    await expect(apply()).rejects.toThrow(/superseded/);
    await db.exec("rollback");
    await db.query("update family_athlete_links set linked_at=$1", [
      stamp(-32 * day),
    ]);
    await db.query("update fictional_pending_checkout set created_at=$1", [
      stamp(-31 * day),
    ]);
    await db.query(
      "update paid_iq_staging.initial_receipts set starts=$1,ends=$2",
      [stamp(-30 * day), stamp(0)],
    );
    await db.query(
      "update paid_iq_staging.enrollments set access_started_at=$1,verified_at=$1,paid_until=$2",
      [stamp(-30 * day), stamp(0)],
    );
    expect(await count(profile)).toBe(0);
    for (const [k, v] of [
      [1, sibling],
      [2, sibling],
      [3, "sub_other"],
      [4, "cus_other"],
      [5, receipt.invoice],
      [6, stamp(-1)],
      [6, stamp(1)],
      [7, stamp(day)],
      [8, stamp(32 * day)],
    ] as const) {
      const wrong = [...cycle];
      wrong[k] = v;
      await expect(renew(wrong)).rejects.toThrow(
        /no rows|Invalid renewal|Discontinuous/,
      );
    }
    await db.exec("update family_athlete_links set revoked_at=now()");
    expect(await eligible()).toBe(false);
    await expect(renew()).rejects.toThrow(/Eligibility changed/);
    await db.exec("update family_athlete_links set revoked_at=null");
    expect(await count(profile)).toBe(0);
    await db.exec("begin");
    expect(await renew()).toBe("renewed");
    await db.exec("rollback");
    expect(await count(profile)).toBe(0);
    expect(await renew()).toBe("renewed");
    expect(await renew()).toBe("already applied");
    // A renewal invoice must never double as a sibling's first purchase.
    await db.exec(`
 insert into family_athlete_links values('${sibling}','${id(7)}',null,now()-interval '1 hour');
 insert into fictional_pending_checkout values('${sibling}','${parent}','${id(8)}',now()-interval '30 seconds','Foundation','month','cs_test_next');
 `);
    const replay = [...args];
    replay[0] = id(8);
    replay[1] = "cs_test_next";
    replay[3] = sibling;
    replay[6] = "sub_next";
    replay[7] = invoice.id;
    await expect(apply(replay)).rejects.toThrow(/invoice_claims_pkey/);
    expect(await count(sibling)).toBe(0);
    await db.exec("update fictional_pending_checkout set cadence='year'");
    await expect(renew()).rejects.toThrow(/no rows/);
    await db.exec("update fictional_pending_checkout set cadence='month'");
    expect(
      (await db.query("select * from paid_iq_staging.renewals")).rows,
    ).toHaveLength(1);
    expect(
      (
        await db.query(
          "select access_started_at=$1 as preserved from paid_iq_staging.enrollments",
          [stamp(-30 * day)],
        )
      ).rows,
    ).toEqual([{ preserved: true }]);
    expect(await count(profile)).toBe(2);
    expect(await count(sibling)).toBe(0);
    await expect(
      renew([...cycle.slice(0, 8), stamp(29 * day)]),
    ).rejects.toThrow(/Conflicting/);
    for (const [k, v] of [
      [1, sibling],
      [2, "sub_other"],
      [3, "cus_other"],
      [4, receipt.invoice],
      [5, stamp(day)],
      [5, stamp(-1)],
    ] as const) {
      const wrong = [...stop];
      wrong[k] = v;
      await expect(cancel(wrong)).rejects.toThrow(/no rows|Stale or future/);
    }
    expect(await count(profile)).toBe(2);
    expect(await cancel()).toBe("ended");
    expect(await cancel()).toBe("already ended");
    await expect(renew()).rejects.toThrow(/Eligibility changed|no rows/);
    await expect(apply()).rejects.toThrow(/superseded/);
    expect(await count(profile)).toBe(0);
    expect(
      (
        await db.query(
          "select state,version from delivery_athlete_settings order by profile_id",
        )
      ).rows,
    ).toEqual([
      { state: "paused", version: 3 },
      { state: "paused", version: 1 },
    ]);
    await db.exec(`create table paid_iq_staging.windows(intent uuid primary key,closed boolean);
      insert into paid_iq_staging.windows values('${intent}',false)`);
    await db.exec(sql("fictional-reenrollment"));
    const retire = async (buyer = parent) =>
      (
        await db.query<{ ok: boolean }>(
          "select fictional_retire_checkout($1,$2,$3,$4,$5) ok",
          [intent, buyer, profile, sub.id, sub.customer],
        )
      ).rows[0].ok;
    expect(await retire()).toBe(false);
    await db.exec("update paid_iq_staging.windows set closed=true");
    expect(await retire(sibling)).toBe(false);
    await db.exec("set role authenticated");
    await expect(retire()).rejects.toThrow(/permission denied/);
    await db.exec("reset role;set role service_role");
    expect(await retire()).toBe(true);
    expect(await retire()).toBe(false);
    expect(await eligible()).toBe(true);
    await db.exec("reset role");
    const fresh = id(77);
    await db.exec(`insert into fictional_pending_checkout(profile_id,parent_id,intent_id,plan,cadence,session_id)
      values('${profile}','${parent}','${fresh}','Foundation','month','cs_test_second')`);
    const rejoinArgs = [...args];
    rejoinArgs[0] = fresh;
    rejoinArgs[1] = "cs_test_second";
    rejoinArgs[6] = "sub_second";
    rejoinArgs[8] = "cus_second";
    await expect(apply(rejoinArgs)).rejects.toThrow(/invoice|duplicate/i);
    rejoinArgs[7] = "in_second";
    expect(await apply(rejoinArgs)).toBe("activated");
    expect(await retire()).toBe(false);
    expect(await eligible()).toBe(false);
    expect(await count(profile)).toBe(2);
    expect(
      (await db.query("select * from paid_iq_staging.invoice_claims")).rows,
    ).toHaveLength(3);
  } finally {
    await db.close();
  }
}, 30000);
