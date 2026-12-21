import { test, expect } from "@playwright/test";
import { fixture, state, uid, profileId } from "./workoutFixture";

for (const scenario of ["empty", "assignments missing", "no progress", "one pass", "below cutoff"]) {
  test("An athlete cannot advance on an inconsistent lesson feed · " + scenario,async({context,page,baseURL})=>{
    const site=new URL(baseURL!);
    if(site.hostname!=="127.0.0.1") throw Error("Local test only");
    await context.route("**/*",r=>new URL(r.request().url()).origin===site.origin?r.continue():r.abort());
    const data=state();
    data.resources=data.resources.slice(0,4);
    data.resources.forEach((r,i)=>r.content.title="Repformed Football IQ | Lesson "+(i+1)+": Run");
    await fixture(context,data,"athlete",uid(88),true,profileId);
    let restored=false;
    let starts=0;
    await context.route("**/rest/v1/rpc/*",r=>{
      const send=(json:unknown)=>r.fulfill({json});
      const available=restored || scenario!=="empty"?data.resources:[];
      switch(new URL(r.request().url()).pathname.split("/").pop()) {
        case "package_iq_lessons":return send(available);
        case "profile_lesson_quizzes":return send(!restored&&scenario==="assignments missing"?[]:available.map(d=>({resource_id:d.id})));
        case "athlete_iq_progress":return send(available.slice(0,restored?2:scenario==="one pass"?1:scenario==="below cutoff"?2:0).map((d,i)=>({resource_id:d.id,watched:true,best_percent:i===1&&!restored?79.6:80})));
        case "showcase_week_one":return send([]);
        case "athlete_has_recording":return send(false);
        case "start_lesson_quiz":starts++;return r.abort();
        default:return r.fallback();
      }
    });
    await page.goto("./?source=app#workspace");
    const button=page.getByRole("button",{name:scenario==="empty"?"Check for lessons":"Retry",exact:true});
    await expect(button).toBeVisible();
    await expect(page.locator("main")).not.toContainText("Week 2");
    await expect(page.locator("main")).not.toContainText("Take quiz");
    restored=true;
    await button.click();
    await expect(page.getByRole("heading",{name:"Football IQ · Week 2"})).toBeVisible();
    expect(starts).toBe(0);
  });
}

test("An open athlete screen asks the server again after Central midnight", async ({context,page,baseURL}) => {
  const site = new URL(baseURL!);
  if (site.hostname !== "127.0.0.1") throw Error("Local fixture only");
  await context.route("**/*", r => new URL(r.request().url()).origin === site.origin ? r.continue() : r.abort());
  const data = state();
  data.resources = data.resources.slice(0,4);
  data.resources.forEach((r,i) => r.content.title = "Lesson " + (i+1) + ": Sample");
  await page.clock.install({time: new Date("2026-12-21T05:58:00Z")});
  await fixture(context,data,"athlete",uid(88),true,profileId);
  let available = data.resources.slice(0,2);
  let reads = 0;
  await context.route("**/rest/v1/rpc/*",r => {
    const send = (json: unknown) => r.fulfill({json});
    switch(new URL(r.request().url()).pathname.split("/").pop()) {
      case "package_iq_lessons": reads++; return send(available);
      case "profile_lesson_quizzes": return send(available.map(d=>({resource_id:d.id})));
      case "athlete_iq_progress": return send(available.map((d,i)=>({ordinal:i+1,resource_id:d.id,watched:i<2,best_percent:i<2?80:null})));
      case "showcase_week_one": return send([]);
      case "athlete_has_recording": return send(false);
      default: return r.fallback();
    }
  });
  await page.goto("./?source=app#workspace");
  await expect(page.getByRole("heading",{name:"Football IQ · Week 1"})).toBeVisible();
  await page.clock.fastForward(60000);
  expect(reads).toBe(1);
  available = data.resources;
  await page.clock.fastForward(90000);
  await expect(page.getByRole("heading",{name:"Football IQ · Week 2"})).toBeVisible();
  expect(reads).toBe(2);
});
