import { expect, it } from "vitest";
import {
  downsLesson,
  downsExample,
  fieldLesson,
  fieldExample,
  lessonReply,
} from "./lessonHelp";
it("answers first-week questions within the selected lesson", () => {
  expect(
    lessonReply(fieldLesson, "Why are there two 40 yard lines?", false).label,
  ).toBe("Yard lines");
  expect(
    lessonReply(downsLesson, "Why is it third and two now?", false).label,
  ).toBe("Distance remaining");
  expect(
    lessonReply(downsLesson, "What is the yellow line?", false).label,
  ).toBe("Line to gain");
  expect(
    lessonReply(fieldLesson, "What is my bank balance?", false).label,
  ).toBe("Other question");
});
it("uses a separate practice play during graded quizzes", () => {
  expect(
    lessonReply(downsLesson, "Which choice should I select?", true).answer,
  ).toBe(downsExample);
  expect(lessonReply(fieldLesson, "which option?", true).answer).toBe(
    fieldExample,
  );
});
