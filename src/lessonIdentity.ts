// Never round a failing percentage into the passing range or a partial into 100.
export function gradePercent(value: number) {
  const rounded = Math.round(value * 10) / 10;
  if (value < 80 && rounded === 80) return "<80";
  if (value < 100 && rounded === 100) return "<100";
  return String(rounded);
}

export function lessonSlot(slot?: number | null) {
  return typeof slot === "number" &&
    Number.isInteger(slot) &&
    slot >= 1 &&
    slot <= 48
    ? slot
    : undefined;
}

export function lessonLabel(title: string, slot?: number | null) {
  const text = title.replace(/^Repformed Football IQ\s*\|\s*/i, "").trim();
  const n = lessonSlot(slot);
  if (!n) return text;
  const label = text.replace(/^Lesson\s+\d+\b\s*[:.\-–—]?\s*/i, "");
  return label ? "Lesson " + n + ": " + label : "Lesson " + n;
}
