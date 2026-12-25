// Private staging rehearsal. No identity documents, raw callbacks or parent emails stored here.
export const setup = `
create table paid_iq_staging.automated_requests(
 id uuid primary key, guardian uuid not null references auth.users(id) on delete cascade,
 email_pin bytea not null, email_confirmed timestamptz not null, notice text not null check(notice='fictional-review-v1'),
 started bigint not null, expires bigint not null check(expires>started),
 state text not null check(state in ('pending','verified','chosen','cancelled','used')),
 provider_ref text unique, login boolean, updates boolean, chosen_at bigint,
 check(state not in ('verified','chosen','used') or provider_ref is not null),
 check(state not in ('chosen','used') or (chosen_at is not null and login is not null and updates is not null and (login or updates)))
);
create unique index one_active_automated_request on paid_iq_staging.automated_requests(guardian)
 where state in ('pending','verified','chosen');
alter table paid_iq_staging.automated_requests enable row level security;
revoke all on paid_iq_staging.automated_requests from public,anon,authenticated,service_role;
`;
const table="paid_iq_staging.automated_requests";
const owner=`exists(select from auth.users u join public.member_accounts m on u.id=m.user_id
 where u.id=r.guardian and sha256(convert_to(u.email,'UTF8'))=r.email_pin and u.email_confirmed_at=r.email_confirmed and m.account_type='parent'
 and split_part(u.email,'@',2)='repformed-fixture.invalid' and not public.account_is_closing(u.id)
 and not exists(select from public.guardian_managed_athletes g where g.user_id=u.id))`;
export function automatedStore(db) {
  async function exactlyOne(sql,args){
    return (await db.query(sql+" returning id",args)).rows.length===1;
  }
  return {
    async replacePending(row) {
      await db.transaction(async tx=>{
        const u=await tx.query(`select u.id from auth.users u join public.member_accounts m on m.user_id=u.id
          where u.id=$1 and u.email=$2 and m.account_type='parent' and u.email_confirmed_at is not null
          and not public.account_is_closing(u.id)
          and not exists(select from public.guardian_managed_athletes g where g.user_id=u.id)
          for update of u`,[row.parentId,row.email]);
        if(!u.rows.length)throw Error("Unavailable");
        await tx.query(`update ${table} set state='cancelled' where guardian=$1 and state in ('pending','verified','chosen')`,[row.parentId]);
        await tx.query(`insert into ${table}(id,guardian,email_pin,email_confirmed,notice,started,expires,state)
          select $1,id,sha256(convert_to(email,'UTF8')),email_confirmed_at,$3,$4,$5,'pending' from auth.users where id=$2`,[row.id,row.parentId,row.notice,row.started,row.expires]);
      });
    },
    async find(id) {
      return (await db.query(`select r.id,r.guardian as "parentId",u.email,r.notice,r.started::float8,r.expires::float8,
        r.state,r.provider_ref as "transaction" from ${table} r join auth.users u on u.id=r.guardian where r.id=$1 and ${owner}`,[id])).rows[0];
    },
    markVerified(id,ref,now) {
      return exactlyOne(`update ${table} r set state='verified',provider_ref=$2
        where r.id=$1 and r.state='pending' and r.expires>$3 and ${owner}`,[id,ref,now]);
    },
    choose(id,parent,login,updates,now){
      return exactlyOne(`update ${table} r set state='chosen',login=$3,updates=$4,chosen_at=$5
        where r.id=$1 and r.guardian=$2 and r.state='verified' and r.expires>$5 and ${owner}`,[id,parent,login,updates,now]);
    },
    cancel(id,parent){
      return exactlyOne(`update ${table} set state='cancelled' where id=$1 and guardian=$2 and state in ('pending','verified','chosen')`,[id,parent]);
    },
    // Use only inside a trusted enrollment transaction, after the same parent's checks.
    async redeem(id,parent,athlete,now){
      return db.transaction(async tx=>{
        const rows=(await tx.query(`update ${table} r set state='used' where r.id=$1 and r.guardian=$2
          and r.state='chosen' and r.expires>$3 and ${owner} returning r.*`,[id,parent,now])).rows;
        if(!rows.length)return false;
        const row=rows[0];
        await tx.query(`select paid_iq_staging.record_verified_guardian($1,$2,$3,$4,to_timestamp($5::double precision/1000),
          to_timestamp($5::double precision/1000)+interval '1 day',$6,$7)`,[athlete,parent,id,row.notice,row.chosen_at,row.login,row.updates]);
        return true;
      });
    }
  };
}
