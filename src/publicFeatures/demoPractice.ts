// These fictional activities use the diagrams built into the sample workout.
// All demo profiles see the same sequence. Never use it for member assignments.
export const demoPractice = [
  {
    id: "demo-route-read",
    title: "Trace the route",
    minutes: 2,
    kind: "movement" as const,
    lesson: "A route is a planned path. Follow the dashed line with your eyes from the check mark to the arrow.",
    steps: [
      "Find the check mark near the bottom left of the field.",
      "Follow the line and name the direction after each turn.",
      "Look away and say the path from memory. Check it against the picture.",
    ],
    cue: "Up, right, then up again. The arrow shows where the route ends.",
  },
  {
    id: "demo-open-space",
    title: "Spot the opening",
    minutes: 2,
    kind: "read" as const,
    lesson: "The two X marks are defenders. The space between them is an opening.",
    steps: [
      "Find both defenders and the shaded lane between them.",
      "Imagine the defender on the left moving toward the arrow. Does the opening get wider or narrower?",
      "Now imagine that defender moving back to the left. Describe what changes.",
    ],
    cue: "Moving toward the middle narrows the opening. Moving away makes it wider.",
  },
].map(drill => ({
  ...drill,
  equipment: "No equipment needed",
  sport: "football" as const,
  source: "sample" as const,
  skill: "Game understanding" as const,
  ages: [...(["5–7", "8–12", "13–17", "18+"] as const)],
  positions: [],
  levels: [...(["New to the game", "Building fundamentals", "Experienced"] as const)],
}));
