import { expect, it } from "vitest";
import { readingPlan, readLessonText } from "./lessonCaptions";

it("preserves all words and separates the answer from the thinking pause", () => {
  const lines = [
    { start: 0, end: 0.45, text: "Which" },
    { start: 0.45, end: 1.25, text: "way is the offense moving?" },
    { start: 5.25, end: 6.5, text: "To the right." },
  ];
  const p = readingPlan(lines, 7)!;
  expect(p.cues.map((x) => x.text).join(" ")).toBe(
    lines.map((x) => x.text).join(" "),
  );
  expect(p.cues.at(-1)?.start).toBe(5.25);
  expect(p.cues[0].end).toBeLessThan(5.25);
  for (const c of p.cues) {
    expect((c.end - c.start) / p.rate).toBeGreaterThanOrEqual(1);
    expect((c.text.length * p.rate) / (c.end - c.start)).toBeLessThanOrEqual(
      20,
    );
  }
});

it("uses normal speed when possible and slows a dense section at a steady rate", () => {
  expect(readingPlan([{ start: 0, end: 2, text: "Look left." }], 2)?.rate).toBe(
    1,
  );
  const dense = readingPlan(
    [{ start: 0, end: 1, text: "Find the receiving team." }],
    1,
  );
  expect(dense?.rate).toBe(0.8);
});
it("declines incomplete, overlapping and impossible timings", () => {
  expect(readingPlan([], 10)).toBeNull();
  expect(
    readingPlan(
      [
        { start: 0, end: 2, text: "A" },
        { start: 1, end: 3, text: "B" },
      ],
      4,
    ),
  ).toBeNull();
  expect(readingPlan([{ start: 0, end: 3, text: "A" }], 1)).toBeNull();
  expect(readingPlan([{ start: 0, end: 0.1, text: "Look." }], 0.1)).toBeNull();
  expect(() => readLessonText(new Uint8Array(20).buffer)).toThrow();
});
it("reads a timed text sample with its own MP4 clock", () => {
  const n = (v: number) => [
    v >>> 24,
    (v >>> 16) & 255,
    (v >>> 8) & 255,
    v & 255,
  ];
  const chars = (s: string) => Array.from(new TextEncoder().encode(s));
  const box = (tag: string, ...data: number[][]) => [
    ...n(8 + data.flat().length),
    ...chars(tag),
    ...data.flat(),
  ];
  const zero = n(0),
    one = n(1);
  const clock = [...zero, ...zero, ...zero, ...n(1000)];
  const table = box(
    "stbl",
    box("stsd", zero, one, box("tx3g")),
    box("stsz", zero, zero, one, n(6)),
    box("stco", zero, one, n(8)),
    box("stsc", zero, one, one, one, one),
    box("stts", zero, one, one, n(1750)),
  );
  const mdat = box("mdat", [0, 4], chars("Snap"));
  const track = box(
    "trak",
    box(
      "mdia",
      box("mdhd", clock),
      box("hdlr", zero, zero, chars("sbtl")),
      box("minf", table),
    ),
  );
  const bytes = new Uint8Array([
    ...mdat,
    ...box("moov", box("mvhd", clock), track),
  ]);
  expect(readLessonText(bytes.buffer)).toEqual([
    { start: 0, end: 1.75, text: "Snap" },
  ]);
  const large = new Uint8Array(50 * 1024 * 1024);
  large.set(bytes);
  new DataView(large.buffer).setUint32(bytes.length, large.length - bytes.length);
  large.set(chars("free"), bytes.length + 4);
  expect(readLessonText(large.buffer)).toEqual(readLessonText(bytes.buffer));
  expect(() => readLessonText(new ArrayBuffer(large.length + 1))).toThrow("size");
  bytes[9] = 50;
  expect(() => readLessonText(bytes.buffer)).toThrow();
});
