import { useLayoutEffect, useRef, useState } from "react";
import { Tag } from "./components";
import "./learningExample.css";
type Step = "closed" | "lesson" | "question" | "week";
const assignments = [
  [37, 56, "M37 56 Q46 24 105 28", "105 28", 4],
  [64, 57, "M64 57 L64 10", "64 10", -90],
  [106, 55, "M106 55 V18 H44", "44 18", 180],
  [98, 49, "M98 49 Q75 68 19 44", "19 44", 202],
  [39, 42, "M39 42 Q52 67 88 48 L97 18", "97 18", -73],
  [41, 22, "M41 22 L74 59", "74 59", 48],
  [85, 15, "M85 15 L57 58", "57 58", 123],
  [27, 34, "M27 34 L83 10", "83 10", -23],
  [107, 38, "M107 38 L107 9", "107 9", -90],
  [29, 57, "M29 57 Q52 55 73 28", "73 28", -52],
  [64, 57, "M64 57 L64 29", "64 29", -90],
  [64, 44, "M64 44 L86 10", "86 10", -57],
] as const;

function PositionPath({ index, position }: { index: number; position: string }) {
  const [x,y,path,tip,angle] = assignments[index];
  const diagram = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    const row = diagram.current?.closest("dd")?.parentElement;
    if (!row) return;
    const {top, bottom} = row.getBoundingClientRect();
    if (top < 90 || bottom > window.innerHeight - 12)
      row.scrollIntoView({ block: "center", behavior: "instant" });
  }, [index]);
  return (
    <svg ref={diagram} className="position-path" viewBox="0 0 128 72" role="img" aria-label={position + " example path from P"}>
      <rect width="128" height="72" rx="7" fill="#15392d" />
      <path d="M0 36H128" stroke="#b3d4be" strokeDasharray="5 5" />
      {index === 1 && (
        <g fill="#fff9ed" fontSize="15" fontWeight="800" textAnchor="middle">
          <text x="43" y="30">C</text>
          <text x="85" y="30">G</text>
        </g>
      )}
      <path d={path} fill="none" stroke="#ffcf66" strokeWidth="4" strokeLinejoin="round" />
      <path transform={"translate("+tip+") rotate("+angle+")"} d="M-9 -7L0 0L-9 7" stroke="#ffcf66" strokeWidth="4" strokeLinejoin="round" fill="none" />
      <circle cx={x} cy={y} r="13" fill="#fff9ed" />
      <text x={x} y={y+6} fill="#122b22" textAnchor="middle" fontWeight="800" fontSize="18">P</text>
    </svg>
  );
}

function RouteGraphic() {
  return (
      <svg viewBox="0 0 128 72" role="img" aria-label="A circle marked P with a gold arrow that goes up, then turns right.">
        <rect width="128" height="72" rx="8" fill="#15392d" />
        <path d="M0 16h128M0 56h128" stroke="#7caa95" strokeOpacity=".55" />
        <path d="M0 39h128" stroke="#b3d4be" strokeDasharray="5 5" />
        <path d="M34 48V20H101m-10 -9 10 9-10 9" fill="none" stroke="#ffcf66" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="34" cy="55" r="12" fill="#fff9ed" />
        <text x="34" y="61" textAnchor="middle" fill="#122b22" fontSize="20" fontWeight="800">P</text>
      </svg>
  );
}

function RouteKey({ quiz = false }: { quiz?: boolean }) {
  return (
    <div className="route-key">
      <RouteGraphic />
      <p>{quiz ? "Follow the arrow from P." : <><strong>P</strong> marks the player. The arrow shows the planned path, not speed or the outcome.</>}</p>
    </div>
  );
}
function ExampleWeek() {
  const [attempt, setAttempt] = useState(0);
  const passed = attempt > 0;
  return (
    <>
      <p>Foundation pairs two Football IQ videos with two quizzes each week.
        Foundation has no drills.</p>
      <p>New lessons are planned to open Mondays at 12:00 a.m. Central Time.
        Both lessons open together. Earn at least 80% on each to unlock the next pair on Monday.</p>
      <section className="sample-week" aria-label="Sample quiz scores">
        <h4>Try a sample retake</h4>
        <p>These are fictional scores. Your answers stay on this page.</p>
        <dl>
          <div><dt>Quiz 1 · Reading a play</dt><dd>100%</dd></div>
          <div><dt>Quiz 2 · Downs</dt><dd>{passed ? "80%" : "60%"}</dd></div>
        </dl>
        <p role="status">
          {attempt === 0 && "Next week is locked. A 100% and a 60% average 80%, but both quizzes must pass."}
          {attempt === 1 && "Both quizzes passed. The next two lessons open Monday at midnight Central."}
          {attempt === 2 && "You scored 60% on the retake. Your best score stays at 80%, so both lessons still open Monday."}
        </p>
        <button type="button" className="button secondary" onClick={() => setAttempt((n) => (n + 1) % 3)}>
          {["Try an 80% retake", "Try a lower retake", "Reset sample scores"][attempt]}
        </button>
      </section>
      <p>Want to practice downs? <a className="downs-guide" href="/football-iq/#downs">Practice downs and distance in the free guide</a>.</p>
      <p>This preview covers one membership topic, so no second lesson is supplied here. This example does not schedule or deliver anything.</p>
    </>
  );
}

/** Public illustration only: no backend, media, learner identity, score or persistence. */
export function LearningExample({ onPractice }: { onPractice: () => void }) {
  const [step, setStep] = useState<Step>(() =>
    location.hash === "#demo-lesson" ? "lesson" : "closed",
  );
  const [position, setPosition] = useState(-1);
  const [answer, setAnswer] = useState("");
  const [checked, setChecked] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const steps = useRef<HTMLOListElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const feedback = useRef<HTMLParagraphElement>(null);
  const pointerCheck = useRef(false);
  const wasChecked = useRef(false);
  useLayoutEffect(() => {
    // Returning from the week keeps the prior answer. Only a fresh check
    // should move the viewport away from the focused question heading.
    const newResult = checked && !wasChecked.current;
    wasChecked.current = checked;
    if (!newResult || step !== "question") return;
    const reveal = () => feedback.current?.scrollIntoView({ block: "center", behavior: "instant" });
    if (!pointerCheck.current) {
      reveal();
      return;
    }
    // Keep the next button out from under a second tap. Cancel the delayed
    // scroll if the visitor moves away, changes answers or leaves the quiz.
    const timer = window.setTimeout(reveal, 450);
    const cancel = () => window.clearTimeout(timer);
    window.addEventListener("wheel", cancel, { passive: true });
    window.addEventListener("touchmove", cancel, { passive: true });
    window.addEventListener("keydown", cancel);
    return () => {
      cancel();
      window.removeEventListener("wheel", cancel);
      window.removeEventListener("touchmove", cancel);
      window.removeEventListener("keydown", cancel);
    };
  }, [checked, step]);
  const correct = checked && answer === "movement";
  // A direct link can leave the old static #demo anchor scrolled into view.
  // Reset only on initial entry, never when closing the lesson for practice.
  useLayoutEffect(() => {
    if (location.hash !== "#demo") return;
    const resetEntry = () => {
      if (location.hash === "#demo" && opener.current && window.scrollY > 0)
        window.scrollTo({ top: 0, behavior: "instant" });
    };
    resetEntry();
    // History can restore the old quiz's scroll position after popstate.
    // The cleared lesson is shorter, so that offset now lands in family setup.
    const frame = requestAnimationFrame(resetEntry);
    return () => cancelAnimationFrame(frame);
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
    setPosition(-1);
    restoreOpener.current = true;
    setStep("closed");
  }
  return (
    <section className="learning-example" aria-label="Lesson and quiz example">
      {step === "closed" && <div className="lesson-preview" aria-hidden="true"><RouteGraphic /></div>}
      <Tag>LESSON → QUIZ → WEEKLY PLAN</Tag>
      <h2>Read a play diagram</h2>
      <p>
        No account needed. Your quiz answers stay on this page.
        Membership videos and public enrollment are not available.
      </p>
      {step === "closed" ? (
        <button ref={opener} className="button" onClick={() => move("lesson")}>
          Start the free lesson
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
                <RouteKey />
                <p className="diagram-review">Reading only. Coach review pending.</p>
                <details className="position-examples">
                  <summary>See {assignments.length} position examples</summary>
                  <p>
                    Choose a position to see its path. Each arrow starts at P.
                    These examples come from different plays.
                  </p>
                  <dl>
                    {[
                      ["Quarterback", "A curved arrow to the right shows a rollout toward that sideline."],
                      ["Running back", "The arrow runs between the center (C) and guard (G). That space is the A gap."],
                      ["Wide receiver", "An arrow straight upfield that turns inside shows where the route breaks."],
                      ["Tight end", "An arrow across the formation shows the path to the other side."],
                      ["Offensive line", "An arrow from a guard behind the center shows a pull across the formation."],
                      ["Defensive line", "An arrow from a tackle toward the next gap shows a slant."],
                      ["Linebacker", "An arrow toward the line shows which gap to attack on a blitz."],
                      ["Safety", "The arrow leads toward the deep middle to help cover a pass."],
                      ["Cornerback", "The arrow shows the corner dropping back along the sideline."],
                      ["Kicker", "The curved arrow shows your approach to the ball."],
                      ["Punter", "The short arrow shows your first step after you catch the snap."],
                      ["Long snapper", "The arrow shows your coverage path after the snap."],
                    ].map(([role, example], index) => (
                      <div key={role}>
                        <dt>
                          <button type="button" aria-expanded={position === index}
                            onClick={() => setPosition(position === index ? -1 : index)}>
                            {role}
                          </button>
                        </dt>
                        <dd>
                          {position === index && <PositionPath index={index} position={role} />}
                          {example}
                        </dd>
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
                <RouteKey quiz />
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
                    className={correct ? "button secondary" : "button"}
                    disabled={!answer}
                    onClick={(event) => {
                      pointerCheck.current = event.detail > 0;
                      setChecked(true);
                    }}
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
                <button
                  className="button"
                  disabled={!correct}
                  onClick={() => move("week")}
                >
                  See the example week
                </button>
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
              </>
            ) : (
              <>
                <h3 ref={title} tabIndex={-1}>
                  An example weekly pattern
                </h3>
                <ExampleWeek />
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
