type Topic = { label: string; examples: string[]; answer: string };
export const fieldLesson = "5e1f91de-75a9-46a6-ad39-6614cbb4c70d";
export const downsLesson = "7e5ab1ff-b3a2-43df-9f00-4813375630ad";
export const fieldExample =
  "Try a fresh play. Your offense is on its own 30 and moving toward midfield. After a five-yard gain, did you get closer to the 50 or farther away? Trace the direction before naming the new spot.";
export const downsExample =
  "Try a different play. Start at second and six, then gain two yards. Count one down forward. Subtract the gain from the six yards you needed. Say the new down and distance out loud.";
export const topics: Record<string, Topic[]> = {
  [fieldLesson]: [
    {
      label: "Direction of play",
      examples: [
        "Which way is the offense going?",
        "Which end zone are we attacking?",
        "How do I tell the direction of play?",
        "Where do I look first to read the field?",
      ],
      answer:
        "Find the end zone your offense is trying to score in. Point toward it, then follow the yard numbers in that direction. That tells you what moving the ball forward looks like.",
    },
    {
      label: "Yard lines",
      examples: [
        "Why are there two forty yard lines?",
        "Is it our 40 or their 40?",
        "What is our own territory?",
        "How do I know whose side the ball is on?",
      ],
      answer:
        "The numbers repeat on opposite sides of midfield. Your own 40 is on the side with the end zone you defend. Their 40 is across midfield, closer to the end zone you attack.",
    },
    {
      label: "Midfield",
      examples: [
        "Where is midfield?",
        "What does the 50 mean?",
        "Why do the numbers go back down after halfway?",
      ],
      answer:
        "The 50-yard line splits the field in half. Start at your end zone and the numbers climb to 50. Keep going toward the other end zone and they count back down.",
    },
    {
      label: "Practice example",
      examples: [
        "Give me another example",
        "Help me practice reading the field",
        "Explain this lesson again",
        "Can I try a different play?",
      ],
      answer: fieldExample,
    },
  ],
  [downsLesson]: [
    {
      label: "Counting downs",
      examples: [
        "Why is it third down now?",
        "What is a down?",
        "Why did second down change to third?",
        "How many tries do we have?",
      ],
      answer:
        "A down is one try to move the ball. On an ordinary play with no penalty, if the offense keeps the ball and finishes short of the target, count one down forward. Second down becomes third down.",
    },
    {
      label: "Line to gain",
      examples: [
        "What is the line to gain?",
        "What does the yellow line mean?",
        "When do you get a new first down?",
        "Where is the target compared to the starting line?",
      ],
      answer:
        "The line to gain is the spot the offense needs to reach for a new set of downs. Find the ball before the snap, locate the target, then compare the final spot with that target.",
    },
    {
      label: "Distance remaining",
      examples: [
        "Why is it third and two now?",
        "What does second and seven mean?",
        "How many yards are left?",
        "What if we lose yards?",
        "How do I subtract a gain from the distance?",
      ],
      answer:
        "The first part tells you which down is next. The second tells you how far the ball is from the target. For example, if you need nine yards and gain five, four yards remain. A loss moves you farther from the target.",
    },
    {
      label: "Practice example",
      examples: [
        "Show me another example",
        "Help me practice downs and distance",
        "Explain this lesson again",
        "Can I try a different play?",
      ],
      answer: downsExample,
    },
  ],
};
const stop = new Set(
  "a an the it is are do does did how i my can to for we of in me what why and this on".split(
    " ",
  ),
);
function terms(s: string) {
  return [
    ...new Set(
      (
        s
          .toLowerCase()
          .replace(/\b40\b/g, "forty")
          .replace(/\b50\b/g, "midfield")
          .match(/[a-z0-9]+/g) || []
      )
        .filter((t) => !stop.has(t))
        .map((t) => (t.length > 4 ? t.replace(/s$/, "") : t)),
    ),
  ];
}
// Match questions to lesson examples using inverse-document-frequency weighted cosine similarity.
export function matchTopic(
  question: string,
  options: Topic[],
): Topic | undefined {
  const docs = options.flatMap((topic) =>
    topic.examples.map((example) => ({ topic, words: terms(example) })),
  );
  const query = terms(question);
  const weight = (t: string) =>
    1 +
    Math.log(
      (docs.length + 1) / (1 + docs.filter((d) => d.words.includes(t)).length),
    );
  const norm = (words: string[]) =>
    Math.sqrt(words.reduce((sum, t) => sum + weight(t) ** 2, 0));
  let score = 0.19,
    found: Topic | undefined;
  for (const doc of docs) {
    const overlap = query.filter((t) => doc.words.includes(t));
    const similarity =
      overlap.reduce((sum, t) => sum + weight(t) ** 2, 0) /
      (norm(query) * norm(doc.words) || 1);
    if (similarity > score) {
      score = similarity;
      found = doc.topic;
    }
  }
  return found;
}
export function lessonReply(id: string, question: string, quiz: boolean) {
  const options = topics[id] || [];
  const topic = matchTopic(question, options);
  const askForAnswer =
    /\b(answer key|correct answer|which (answer|option|choice)|choose [abc]|pick [abc]|answer (is|to|for)|solve (this|the quiz))\b/i.test(
      question,
    );
  if (quiz || askForAnswer)
    return {
      label: topic?.label || "Practice example",
      answer: id === fieldLesson ? fieldExample : downsExample,
    };
  return topic
    ? { label: topic.label, answer: topic.answer }
    : {
        label: "Other question",
        answer:
          "I couldn’t match that to this lesson. Try asking about " +
          options
            .slice(0, 3)
            .map((o) => o.label.toLowerCase())
            .join(", ") +
          ", or choose a question below.",
      };
}
