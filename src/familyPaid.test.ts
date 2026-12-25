import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { it,expect } from "vitest";

it("isolates verified paid weeks, renewals and loss of access",async()=>{
 const db=new PGlite();
 const sql=readFileSync(new URL("../backend/review/family-paid-access.sql",import.meta.url),"utf8");
 const q=async(s:string,args:unknown[]=[])=>Object.values((await db.query<Record<string,unknown>>(s,args)).rows[0])[0];
 const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
 const parent=id(1), athlete=id(2), sibling=id(3), child=id(4), demo=id(5);
 const now=Date.parse("2026-12-27T23:59:00-06:00")/1000;
 const clock=async (t:number)=>db.query("select set_config('qa.clock',$1,false)",[String(t)]);
 try{
 await db.exec(`
 create role anon; create role authenticated; create role service_role; create schema auth;
 create function auth.uid() returns uuid language sql as $$select current_setting('qa.actor')::uuid$$;
 create function account_is_closing(uuid) returns boolean language sql as $$select false$$;
 create table player_profiles(id uuid primary key,owner_id uuid,age_group text,created_at timestamptz);
 create table member_accounts(user_id uuid,account_type text);
 create table family_minor_profiles(profile_id uuid);
 create table showcase_profiles(id uuid);
 create table profile_settings(under18_enabled boolean);
 create table delivery_client_settings(client_id uuid,state text,package_id uuid);
 create table delivery_athlete_settings(profile_id uuid,state text,package_id uuid);
 create table delivery_packages(id uuid,title text);
 create table training_resources(id uuid primary key,content jsonb,status text,review_stage text,visibility text);
 create schema storage;
 create table storage.objects(bucket_id text,name text);
 create table lesson_quiz_releases(resource_id uuid,questions jsonb);
 create table lesson_quiz_drafts(resource_id uuid,football_iq boolean);
 create table lesson_quiz_attempts(profile_id uuid,resource_id uuid,submitted_at timestamptz,questions jsonb,correct int);
 create function can_view_athlete(uuid) returns boolean language sql as $$select exists(select from public.player_profiles where id=$1 and owner_id=auth.uid())$$;
 create function showcase_lesson(uuid,uuid) returns boolean language sql as $$select exists(select from public.showcase_profiles where id=$1)$$;
 set qa.actor='${parent}';
 insert into member_accounts values('${parent}','parent');
 insert into player_profiles select unnest(array['${athlete}','${sibling}','${child}','${demo}']::uuid[]),'${parent}','18+','2026-01-01';
 insert into family_minor_profiles values('${child}');
 insert into showcase_profiles values('${demo}');
 insert into training_resources select gen_random_uuid(),jsonb_build_object('title','Lesson '||n,'ages',jsonb_build_array('18+')),'published','approved','member_only' from generate_series(1,48) n;
 alter table training_resources add column asset_path text;
 update training_resources set asset_path=id::text;
 insert into storage.objects select 'training-media',asset_path from training_resources;
 insert into lesson_quiz_releases select id,'[1,2,3,4,5]' from training_resources;
 insert into lesson_quiz_drafts select id,true from training_resources;
 `);
 await db.exec(sql.replaceAll("now()", "to_timestamp(current_setting('qa.clock')::bigint)"));
 await clock(now);
 await db.exec("insert into family_paid.catalog values('price_qa','prod_qa','Foundation','month')");
 const reserve=(a:string)=>q("select family_paid.reserve($1,$2,'price_qa')",[a,parent]);
 const count=(a:string)=>q("select count(*)::integer from training_resources where package_iq_matches($1,id)",[a]);
 const plan=()=>q("select family_progress_package($1)",[athlete]);
 await expect(reserve(child)).rejects.toThrow(/Ineligible/);
 await expect(reserve(demo)).rejects.toThrow(/Ineligible/);
 expect(await count(demo)).toBe(2);
 await expect(reserve(athlete)).rejects.toThrow(/Incomplete/);
 await db.exec("insert into family_paid.curriculum select split_part(content->>'title',' ',2)::integer,id from training_resources");
 const ages=(n:number,allowed:boolean)=>db.query("update training_resources set content=jsonb_set(content,'{ages}',$1::jsonb) where content->>'title'=$2",[JSON.stringify(allowed?["18+"]:["8–12"]),"Lesson "+n]);
 await ages(5,false);
 expect(await q("select family_paid.ready_through($1,48)",[athlete])).toBe(true);
 await db.exec("update training_resources set review_stage='withdrawn' where content->>'title'='Lesson 5'");
 await expect(reserve(athlete)).rejects.toThrow(/Incomplete/);
 await db.exec("update training_resources set review_stage='approved'");
 await db.exec("delete from storage.objects");
 await expect(reserve(athlete)).rejects.toThrow(/Incomplete/);
 await db.exec("insert into storage.objects select 'training-media',asset_path from training_resources");
 const k=await reserve(athlete);
 await expect(reserve(athlete)).rejects.toThrow(/duplicate/);
 const attach=(s:string)=>q("select family_paid.attach($1,$2)",[k,s]);
 await expect(attach("cs_test_abc")).rejects.toThrow();
 await attach("cs_live_qa");
 await expect(attach("cs_live_other")).rejects.toThrow();
 expect(await count(athlete)).toBe(0);
 const binding={profile:athlete,parent,price:"price_qa",product:"prod_qa",plan:"Foundation",interval:"month",subscription:"sub_qa",customer:"cus_qa"};
 const end=now+31*86400;
 const first={binding,invoice:"in_first",accessStartedAt:now,periodStart:now,paidAt:now,expiresAt:end};
 const apply=(action:string,e=first,prior:string|null=null)=>q("select family_paid.apply($1,'cs_live_qa',$2,$3,$4)",[k,prior,action,JSON.stringify(e)]);
 for(const patch of [{profile:sibling},{parent:sibling},{plan:"Elite Coaching"},{price:"price_other"}]){
  await expect(apply("activate",{...first,binding:{...binding,...patch}})).rejects.toThrow(/Binding/);
 }
 expect(await apply("activate")).toBe("activate");
 expect(await apply("activate")).toBe("duplicate");
 expect(await plan()).toBe("Foundation");
 expect(await count(athlete)).toBe(2);
 expect(await count(sibling)).toBe(0);
 await db.exec("grant select on training_resources to authenticated;set role authenticated");
 await expect(reserve(sibling)).rejects.toThrow(/permission/);
 expect(await count(athlete)).toBe(2);
 await db.exec("reset role; set qa.actor='"+sibling+"'");
 expect(await count(athlete)).toBe(0);
 expect(await plan()).toBeNull();
 await db.exec("set qa.actor='"+parent+"'");
 const grade=(n:number,correct:number)=>db.query("insert into lesson_quiz_attempts select $1,id,to_timestamp(current_setting('qa.clock')::bigint),'[1,2,3,4,5]',$2 from training_resources where content->>'title'=$3",[athlete,correct,"Lesson "+n]);
 await ages(2,false);expect(await count(athlete)).toBe(2);
 await db.exec("update training_resources set status='draft' where content->>'title'='Lesson 2'");
 expect(await count(athlete)).toBe(0);
 await db.exec("update training_resources set status='published'");
 await clock(now-10);await grade(2,5);await clock(now);
 await grade(1,4);await grade(2,3);
 await clock(now+60);
 expect(await count(athlete)).toBe(2);
 await grade(2,5);await grade(2,2);
 expect(await count(athlete)).toBe(4);
 await clock(now);
 expect(await count(athlete)).toBe(2);
 await clock(end);
 expect(await count(athlete)).toBe(0);
 expect(await plan()).toBeNull();
 const renewal={...first,invoice:"in_next",periodStart:end,paidAt:end,expiresAt:end+28*86400};
 await expect(apply("renew",{...renewal,periodStart:end-1},"in_first")).rejects.toThrow();
 expect(await apply("renew",renewal,"in_first")).toBe("renew");
 expect(await count(athlete)).toBe(4);
 await expect(apply("end",first,"in_first")).rejects.toThrow(/Stale/);
 expect(await apply("shorten",{...renewal,expiresAt:end+300},"in_next")).toBe("shortened");
 await clock(end+299);expect(await count(athlete)).toBe(4);
 await clock(end+300);expect(await count(athlete)).toBe(0);
 expect(await apply("end",renewal,"in_next")).toBe("closed");
 expect(await apply("activate")).toBe("closed");
 expect(await count(athlete)).toBe(0);
 expect(await count(demo)).toBe(2);
 // Exercise each plan on a separate profile, then revoke before the
 // end of its paid period without touching progress or another athlete.
 await clock(end+300);
 for(const [index,name] of ["Foundation","Fundamentals","Position Development","Elite Coaching"].entries()){
  for(const cadence of ["month","year"]){
   const suffix=String(index)+cadence;
   const profile=id(20+2*index+Number(cadence==="year"));
   const price="price_"+suffix, product="prod_"+index;
   if(index!==0||cadence!=="month")
    await db.query("insert into family_paid.catalog values($1,$2,$3,$4)",[price,product,name,cadence]);
   const selected=index===0&&cadence==="month" ? "price_qa" : price;
   await db.query("insert into player_profiles values($1,$2,'18+',now())",[profile,parent]);
   const order=await q("select family_paid.reserve($1,$2,$3)",[profile,parent,selected]);
   const sid="cs_live_"+suffix;
   await q("select family_paid.attach($1,$2)",[order,sid]);
   const at=end+300;
   const data={binding:{...binding,profile,plan:name,interval:cadence,price:selected,
    product:selected==="price_qa"?"prod_qa":product,subscription:"sub_"+suffix,customer:"cus_"+suffix},
    invoice:"in_"+suffix,accessStartedAt:at,paidAt:at,periodStart:at,expiresAt:at+(cadence==="month"?30:365)*86400};
   const transition=(action:string,prior:string|null)=>q("select family_paid.apply($1,$2,$3,$4,$5)",[order,sid,prior,action,JSON.stringify(data)]);
   expect(await transition("activate",null)).toBe("activate");
   expect(await q("select family_progress_package($1)",[profile])).toBe(name);
   expect(await count(profile)).toBe(2);
   if(index===3&&cadence==="year"){
    for(let week=1;week<=24;week++){
     await clock(at+(week-1)*7*86400);
     expect(await count(profile)).toBe(week*2);
     for(const n of [week*2-1,week*2]){
      await db.query("insert into lesson_quiz_attempts select $1,resource_id,to_timestamp(current_setting('qa.clock')::bigint),'[1,2,3,4,5]',4 from family_paid.curriculum where ordinal=$2",[profile,n]);
     }
    }
    await clock(at+24*7*86400);
    expect(await count(profile)).toBe(48);
   }
   expect(await transition("end",data.invoice)).toBe("closed");
   expect(await count(profile)).toBe(0);
   expect(await transition("activate",null)).toBe("closed");
   expect(await count(sibling)).toBe(0);
  }
 }
 const pending=await reserve(sibling);
 await q("select family_paid.attach($1,'cs_live_unpaid')",[pending]);
 expect(await q("select family_paid.apply($1,'cs_live_unpaid',null,'expired',null)",[pending])).toBe("closed");
 expect(await count(sibling)).toBe(0);
 expect(await q("select count(*)::int from lesson_quiz_attempts where profile_id=$1",[athlete])).toBe(5);
 // Legacy manually assigned training stays available to a different family.
 await db.exec(`insert into player_profiles values('${id(100)}','${id(101)}','18+','2026-01-01');
 insert into delivery_packages values('${id(102)}','Elite');
 insert into delivery_client_settings values('${id(101)}','active','${id(102)}');
 set qa.actor='${id(101)}';`);
 expect(await count(id(100))).toBe(2);
 expect(await q("select family_progress_package($1)",[id(100)])).toBe("Elite");
 }finally{await db.close()}
},30000);
