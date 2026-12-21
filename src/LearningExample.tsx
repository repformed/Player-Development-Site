import { useLayoutEffect, useRef, useState } from "react";
import { Tag } from "./components";
import "./learningExample.css";
type Step = "closed" | "lesson" | "question" | "week";
/** Public illustration only: no backend, media, learner identity, score or persistence. */
export function LearningExample({ onPractice }: { onPractice: () => void }) {
  const [step, setStep] = useState<Step>("closed");
  const [answer, setAnswer] = useState("");
  const [checked, setChecked] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const steps = useRef<HTMLOListElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const feedback = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (checked) {
      // Reveal the result on short screens without moving keyboard focus.
      feedback.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  }, [checked]);
  const correct = checked && answer === "movement";
  // A direct link can leave the old static #demo anchor scrolled into view.
  // Reset only on initial entry, never when closing the lesson for practice.
  useLayoutEffect(() => {
    if (location.hash === "#demo" && window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }, []);
  const restoreOpener = useRef(false);
  useLayoutEffect(() => {
    if (step === "closed" && !restoreOpener.current) return;
    const target = step === "closed" ? opener.current : title.current;
    restoreOpener.current = false;
    target?.focus({ preventScroll: true });
    // Keep keyboard focus on the heading, with the step indicator above it.
    (steps.current ?? target)?.scrollIntoView({
      block: "start",
      behavior: "instant",
    });
  }, [step]);
  function move(next: Step) {
    setStep(next);
  }
  function reset() {
    setAnswer("");
    setChecked(false);
    restoreOpener.current = true;
    setStep("closed");
  }
  return (
    <section className="learning-example" aria-label="Lesson and quiz example">
      <Tag>LESSON → QUIZ → WEEKLY PLAN</Tag>
      <h2>Read a play diagram’s key.</h2>
      <p>
        No account needed. Your quiz answers stay on this page.
        Membership videos and public enrollment are not available.
      </p>
      {step === "closed" ? (
        <button ref={opener} className="button" onClick={() => move("lesson")}>
          Open learning example
        </button>
      ) : (
        <>
          <ol
            ref={steps}
            className="learning-example-steps"
            aria-label="Example journey"
          >
            {[
              "Read the example",
              "Try a question",
              "See the weekly pattern",
            ].map((text, i) => (
              <li
                key={text}
                aria-current={
                  (["lesson", "question", "week"] as Step[])[i] === step
                    ? "step"
                    : undefined
                }
              >
                <span>0{i + 1}</span>
                {text}
              </li>
            ))}
          </ol>
          <div className="learning-example-panel">
            {step === "lesson" ? (
              <>
                <h3 ref={title} tabIndex={-1}>
                  Example lesson: read the diagram’s key.
                </h3>
                <p>
                  A play diagram’s key explains its symbols. Here, an arrow
                  shows a player’s planned movement. It doesn’t show speed
                  or guarantee the result of the play.
                </p>
                <p>
                  This reading example is pending coach review. No physical
                  activity is needed.
                </p>
                <details className="position-examples">
                  <summary>See 11 position examples</summary>
                  <p>
                    Start at your symbol and follow the arrow. These examples
                    use the same key on different plays.
                  </p>
                  <dl>
                    {[
                      ["Quarterback", "A curved arrow to the right shows a rollout toward that sideline."],
                      ["Running back or fullback", "An arrow between the center and guard points through the A gap."],
                      ["Wide receiver", "An arrow straight upfield that turns inside shows where the route breaks."],
                      ["Tight end", "An arrow across the formation shows the path to the other side."],
                      ["Offensive line", "An arrow from a guard behind the center shows a pull across the formation."],
                      ["Defensive line", "An arrow from a tackle toward the next gap shows a slant."],
                      ["Linebacker", "An arrow toward the line shows which gap to attack on a blitz."],
                      ["Cornerback or safety", "An arrow away from the line shows a defensive back dropping into coverage."],
                      ["Kicker or punter", "An arrow starting at your symbol can show your approach. It does not show the flight of the ball."],
                      ["Long snapper", "An arrow upfield shows your coverage path after the snap."],
                      ["Returner", "An arrow toward the sideline shows the planned return path. It cannot predict how far the return will go."],
                    ].map(([role, example]) => (
                      <div key={role}>
                        <dt>{role}</dt>
                        <dd>{example}</dd>
                      </div>
                    ))}
                  </dl>
                  <button className="button" onClick={() => move("question")}>
                    Try the question now
                  </button>
                </details>
                <button className="button" onClick={() => move("question")}>
                  Try the sample question
                </button>
              </>
            ) : step === "question" ? (
              <>
                <h3 ref={title} tabIndex={-1}>
                  Sample question
                </h3>
                <fieldset>
                  <legend>
                    In this example’s key, what does the arrow show?
                  </legend>
                  {[
                    ["movement", "A player’s planned movement"],
                    ["speed", "How fast the player must move"],
                    ["result", "A guaranteed result of the play"],
                  ].map(([value, label]) => (
                    <label className="learning-example-answer" key={value}>
                      <input
                        type="radio"
                        name="example-answer"
                        value={value}
                        checked={answer === value}
                        onChange={() => {
                          setAnswer(value);
                          setChecked(false);
                        }}
                      />
                      {label}
                    </label>
                  ))}
                </fieldset>
                <div className="actions">
                  <button
                    className="button"
                    disabled={!answer}
                    onClick={() => setChecked(true)}
                  >
                    Check example answer
                  </button>
                </div>
                {checked && (
                  <p ref={feedback} role="status" className="learning-feedback">
                    {correct
                      ? "That matches this example: the arrow shows planned movement."
                      : "The example’s key says planned movement. Read it again or choose another answer."}
                  </p>
                )}
                <div className="actions">
                  <button
                    className="button secondary"
                    onClick={() => {
                      setAnswer("");
                      setChecked(false);
                      move("lesson");
                    }}
                  >
                    Back to example lesson
                  </button>
                </div>
                <button
                  className="button"
                  disabled={!correct}
                  onClick={() => move("week")}
                >
                  See the example week
                </button>
              </>
            ) : (
              <>
                <h3 ref={title} tabIndex={-1}>
                  An example weekly pattern
                </h3>
                <p>
                  The proposed Foundation plan pairs two football-IQ video
                  lessons with two lesson quizzes each week. Foundation has no
                  drills.
                </p>
                <ol>
                  <li>
                    Lesson one → its lesson quiz. You just tried a text-only
                    illustration.
                  </li>
                  <li>
                    Lesson two → its lesson quiz. This is a preview, so no
                    second lesson is supplied here.
                  </li>
                  <li>
                    Higher tiers add practice alongside the lessons. You can explore the separate fictional practice
                    controls below.
                  </li>
                </ol>
                <p>
                  New lessons are planned to open Mondays at 12:00 a.m.
                  Central Time. Both lessons open together. The next week
                  requires at least 80% on each quiz and the next Monday
                  opening. A lower retake keeps your best score.
                  This example does not schedule or deliver
                  anything.
                </p>
                <div className="actions">
                  <button
                    className="button secondary"
                    onClick={() => move("question")}
                  >
                    Back to sample question
                  </button>
                  <button
                    className="button"
                    onClick={() => {
                      setAnswer("");
                      setChecked(false);
                      setStep("closed");
                      onPractice();
                    }}
                  >
                    Explore drill-plan practice example
                  </button>
                  <a className="button secondary" href="#membership">
                    Compare proposed plans
                  </a>
                </div>
              </>
            )}
          </div>
          <p className="learning-example-note">
            Closing, refreshing or leaving clears your example answers.
          </p>
          <button className="text-button" onClick={reset}>
            Close learning example
          </button>
        </>
      )}
    </section>
  );
}
