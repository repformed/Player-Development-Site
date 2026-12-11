import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { lessonReply, topics, matchTopic } from "./lessonHelp";
function AskPanel({
  label,
  suggestions,
  reply,
}: {
  label: string;
  suggestions: string[];
  reply: (q: string) => string;
}) {
  const [question, setQuestion] = useState(""),
    [result, setResult] = useState<{ q: string; a: string } | null>(null);
  function ask(value: string) {
    const q = value.trim();
    if (q) {
      setResult({ q, a: reply(q) });
      setQuestion("");
    }
  }
  return (
    <details className="rf-ask">
      <summary>{label}</summary>
      <div className="rf-ask-body">
        <strong>Ask Repformed</strong>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(question);
          }}
        >
          <label>
            Your question
            <input
              maxLength={300}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              autoComplete="off"
            />
          </label>
          <button className="button" disabled={!question.trim()}>
            Ask
          </button>
        </form>
        <div aria-live="polite">
          {result && (
            <>
              <strong>{result.q}</strong>
              <p>{result.a}</p>
            </>
          )}
        </div>
        <div className="rf-ask-suggestions">
          {suggestions.map((q) => (
            <button
              type="button"
              className="text-button"
              key={q}
              onClick={() => ask(q)}
            >
              {q}
            </button>
          ))}
        </div>
      </div>
    </details>
  );
}
export function LessonHelp({
  lesson,
  athlete,
  client,
  quiz = false,
  track = false,
}: {
  lesson: string;
  athlete: string;
  client: SupabaseClient;
  quiz?: boolean;
  track?: boolean;
}) {
  const options = topics[lesson];
  if (!options) return null;
  return (
    <AskPanel
      key={lesson + String(quiz)}
      label="Ask about this lesson"
      suggestions={[
        options[0].examples[0],
        options[1].examples[0],
        "Give me another example",
      ]}
      reply={(q) => {
        const answer = lessonReply(lesson, q, quiz);
        if (track)
          void client
            .rpc("note_iq_help_topic", { athlete, lesson, topic: answer.label })
            .then(
              () => {},
              () => {},
            );
        return answer.answer;
      }}
    />
  );
}
export function ProgressHelp({
  remaining,
  week,
  passed,
}: {
  remaining: string[];
  week: number;
  passed: number;
}) {
  const options = [
    {
      label: "Remaining work",
      examples: [
        "What is left this week?",
        "Which activities are incomplete?",
        "What is missing?",
        "What should my kid do next?",
      ],
      answer: remaining.length
        ? "Still to do: " + remaining.join("; ") + "."
        : "Every listed activity for Week " + week + " is complete.",
    },
    {
      label: "Week unlock",
      examples: [
        "Why is next week locked?",
        "When do the lessons open?",
        "Why can't we move on?",
        "Did my kid pass both quizzes?",
      ],
      answer:
        "Your athlete has passed " +
        passed +
        " of 2 quizzes for Week " +
        week +
        ". " +
        (passed < 2
          ? "Both need a best grade of at least 80%. "
          : "The quiz requirement is complete. ") +
        "The next published pair opens once both quizzes are passed and its scheduled Monday at midnight Central has arrived.",
    },
  ];
  return (
    <AskPanel
      label="Ask about this week"
      suggestions={options.map((x) => x.examples[0])}
      reply={(q) =>
        matchTopic(q, options)?.answer ||
        "I can help with this athlete’s remaining activities and when the next week opens. Choose either question below."
      }
    />
  );
}
export function HelpInsights({ client }: { client: SupabaseClient }) {
  const [rows, setRows] = useState<
      { title: string; topic: string; requests: number }[]
    >([]),
    [state, setState] = useState("idle");
  async function load() {
    setState("loading");
    try {
      const { data, error } = await client.rpc("iq_help_insights");
      if (error) throw error;
      setRows(data || []);
      setState("ready");
    } catch {
      setState("error");
    }
  }
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open) void load();
      }}
    >
      <summary>Lesson questions</summary>
      {state === "loading" ? (
        <p role="status">Loading topics…</p>
      ) : state === "error" ? (
        <button onClick={() => void load()}>Retry loading topics</button>
      ) : rows.length ? (
        <ol>
          {rows.map((r) => (
            <li key={r.title + r.topic}>
              {r.title.split("|").pop()?.trim()} · {r.topic} · {r.requests}{" "}
              {r.requests === 1 ? "question" : "questions"}
            </li>
          ))}
        </ol>
      ) : (
        <p>No athlete questions yet.</p>
      )}
    </details>
  );
}
