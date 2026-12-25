import {it,expect} from "vitest";
import {lessonCue,watchFor,walkthroughs} from "./sharedCurriculum";
import {POSITIONS} from "./model";
it("provides a cue for every weekly lesson in both title formats",()=>{
 expect(new Set(watchFor).size).toBe(48);
 watchFor.forEach((cue,index)=>{
  expect(lessonCue("Lesson "+String(index+1).padStart(2,"0")+" | Film")).toBe(cue);
  expect(lessonCue("Lesson "+(index+1)+": Film")).toBe(cue);
  expect(lessonCue("Lesson 99",index+1)).toBe(cue);
 });
 for(const name of ["Lesson 49","Other content","Lesson 0"]) expect(lessonCue(name)).toBeUndefined();
});
it("covers every position and both movement tracks",()=>{
 expect(Object.keys(walkthroughs).sort()).toEqual([...POSITIONS.slice(1),"Line movement","Skill movement"].sort());
 expect(new Set(Object.values(walkthroughs)).size).toBe(14);
});

import {AGES,PROFILES} from "./model";
import {workoutCoverage,orderedWorkoutPlan} from "./workouts";
import {DRILLS} from "./data";
it("ignores old age labels but keeps the assignment and position checks",()=>{
 const drills=DRILLS.slice(0,2).map((d,i)=>({...d,source:"shared" as const,visibility:"member_only" as const,ages:[AGES[i]],positions:["Quarterback" as const]}));
 const assignment={id:"demo",version:1,title:"Practice",summary:"",resource_ids:drills.map(d=>d.id),eligible:true};
 expect(workoutCoverage(drills).ages).toEqual([...AGES]);
 for(const age of AGES){
  const profile={...PROFILES[0],position:"Quarterback" as const,age};
  expect(orderedWorkoutPlan(assignment,drills,profile)).toEqual(drills);
  expect(orderedWorkoutPlan({...assignment,eligible:false},drills,profile)).toEqual([]);
  expect(orderedWorkoutPlan(assignment,drills,{...profile,position:"Safety"})).toEqual([]);
 }
});
