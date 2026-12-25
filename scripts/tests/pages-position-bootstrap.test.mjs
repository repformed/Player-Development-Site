import test from "node:test";
import assert from "node:assert/strict";
import { checkPositionAttempt, positionMerge } from "../pages-routed-release.mjs";
const run={id:51715969133,head_sha:positionMerge,head_branch:"main",event:"push",run_attempt:1,
 repository:{id:1430113496},path:".github/workflows/repformed-auto-pages.yml",status:"completed",conclusion:"failure"};
const jobs=[{id:159870986887,run_id:run.id,name:"Authenticate exact release route",conclusion:"failure"},
 ...Array.from({length:8},(_,i)=>({id:i,run_id:run.id,conclusion:"skipped"}))];
test("the December position release must have stopped before every provider step",()=>{
 const original={total_count:9,jobs};
 checkPositionAttempt(run,original);
 for(const change of [{head_sha:"other"},{run_attempt:2},{repository:{id:2}},{id:3},{event:"pull_request"},{conclusion:"success"}])
   assert.throws(()=>checkPositionAttempt({...run,...change},original));
 for(const conclusion of ["failure","cancelled","success","in_progress",null])
   assert.throws(()=>checkPositionAttempt(run,{...original,jobs:[...jobs.slice(0,8),{...jobs[8],conclusion}]}));
 assert.throws(()=>checkPositionAttempt(run,{...original,jobs:jobs.slice(0,8)}));
});
