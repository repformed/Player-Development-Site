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

test("A late start for a withdrawn lesson cannot replace the current quiz", async ({page,context,baseURL}) => {
  const origin = new URL(baseURL!).origin;
  if (new URL(origin).hostname !== "127.0.0.1") throw Error("Loopback only");
  await context.route("**/*",r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const data=state();
  const [first,second]=data.resources;
  first.content.title="Original lesson";
  second.content.title="Replacement lesson";
  let offered = first;
  let resume!: () => void;
  const hold = new Promise<void>(resolve => { resume = resolve; });
  await fixture(context,data,"athlete",uid(88),true,profileId);
  await context.route("**/rest/v1/rpc/*",async r=>{
    const send=(json:unknown)=>r.fulfill({json});
    switch(new URL(r.request().url()).pathname.split("/").pop()){
      case "package_iq_lessons": return send([offered]);
      case "profile_lesson_quizzes": return send([{resource_id:offered.id}]);
      case "athlete_iq_progress": return send([{resource_id:offered.id,watched:true,best_percent:null}]);
      case "showcase_week_one": return send([]);
      case "athlete_has_recording": return send(false);
      case "start_lesson_quiz": {
        // Playwright may publish the request before this handler runs.
        // Freeze the lesson by its submitted ID, even after the feed changes.
        const id = r.request().postDataJSON().lesson;
        if (id !== first.id && id !== second.id) return r.abort();
        const item = id === first.id ? first : second;
        if (item === first) await hold;
        return send({id:item.id,questions:[{prompt:item.content.title+" question",choices:["Left","Right"],diagram:"right"}]});
      }
      default: return r.fallback();
    }
  });
  await page.goto("./?source=app#workspace");
  const start = page.getByRole("button",{name:"Take quiz",exact:true});
  const opening = page.waitForRequest(r=>r.url().endsWith("/start_lesson_quiz"));
  await start.click();
  await opening;
  try {
    offered=second;
    await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
    await expect(page.getByText("Replacement lesson",{exact:false}).first()).toBeVisible();
    await start.click();
    await page.getByRole("button",{name:"40-yard line on the right"}).click();
    const done=page.waitForResponse(r=>r.url().endsWith("/start_lesson_quiz") &&
      r.request().postDataJSON().lesson === first.id);
    resume();
    await done;
    await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await expect(page.getByRole("heading",{name:"Replacement lesson question"})).toBeVisible();
    await expect(page.getByRole("button",{name:"40-yard line on the right"})).toHaveAttribute("aria-pressed","true");
    await expect(page.getByRole("button",{name:"40-yard line on the left"})).toHaveAttribute("aria-pressed","false");
  } finally {
    resume();
  }
});
