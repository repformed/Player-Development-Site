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
 expect(new Set(Object.values(walkthroughs)).size).toBe(17);
});
