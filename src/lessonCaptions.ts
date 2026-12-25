// Read only the embedded timed text of short, non-fragmented course MP4s.
// Do not treat a missing track or unsupported timing as proof of completion.
export type Cue = { start: number; end: number; text: string };
export function readLessonText(buffer: ArrayBuffer): Cue[] {
  const v = new DataView(buffer);
  if (v.byteLength > 50 * 1024 * 1024) throw Error("size");
  const u = (i: number) => v.getUint32(i);
  const name = (i: number) =>
    String.fromCharCode(...new Uint8Array(buffer, i, 4));
  type Box = { at: number; end: number; kind: string };
  function boxes(box: Box) {
    const result: Box[] = [];
    for (let i = box.at; i < box.end;) {
      const size = u(i);
      if (size < 8 || i + size > box.end || result.length >= 2048)
        throw Error("box");
      result.push({ at: i + 8, end: i + size, kind: name(i + 4) });
      i += size;
    }
    return result;
  }
  function one(box: Box, kind: string) {
    const found = boxes(box).find((b) => b.kind === kind);
    if (!found) throw Error("missing " + kind);
    return found;
  }
  function scale(box: Box) {
    const hz = u(box.at + (v.getUint8(box.at) === 1 ? 20 : 12));
    if (!hz) throw Error("clock");
    return hz;
  }
  const root = { at: 0, end: v.byteLength, kind: "root" };
  const movie = one(root, "moov"),
    data = one(root, "mdat");
  for (const track of boxes(movie).filter((b) => b.kind === "trak")) {
    const media = one(track, "mdia");
    if (!["sbtl", "subt", "text"].includes(name(one(media, "hdlr").at + 8)))
      continue;
    const table = one(one(media, "minf"), "stbl");
    if (name(one(table, "stsd").at + 12) !== "tx3g") continue;
    const hz = scale(one(media, "mdhd"));
    let start = 0;
    const edits = boxes(track).find((b) => b.kind === "edts");
    if (edits) {
      const edit = one(edits, "elst"),
        n = u(edit.at + 4);
      if (v.getUint8(edit.at) !== 0 || n < 1 || n > 2) throw Error("edit list");
      for (let i = 0; i < n; i++) {
        const pos = edit.at + 8 + 12 * i;
        const time = v.getInt32(pos + 4);
        if (u(pos + 8) !== 65536 || (i === n - 1 ? time < 0 : time !== -1))
          throw Error("edit rate");
        start += time === -1 ? u(pos) / scale(one(movie, "mvhd")) : -time / hz;
      }
    }
    const size = one(table, "stsz").at,
      offsets = one(table, "stco").at;
    const map = one(table, "stsc").at,
      times = one(table, "stts").at;
    const count = u(size + 8),
      chunks = u(offsets + 4),
      runs = u(map + 4);
    if (
      !count ||
      count > 2000 ||
      chunks > count ||
      !runs ||
      runs > chunks ||
      u(times + 4) > count ||
      u(map + 8) !== 1 ||
      boxes(table).some((b) => b.kind === "ctts")
    )
      throw Error("samples");
    const durations: number[] = [];
    for (let i = 0; i < u(times + 4); i++) {
      const samples = u(times + 8 + i * 8);
      if (samples + durations.length > count) throw Error("duration count");
      for (let j = 0; j < samples; j++)
        durations.push(u(times + 12 + i * 8) / hz);
    }
    if (durations.length !== count) throw Error("time table");
    const decoder = new TextDecoder("utf-8", { fatal: true });
    const lines: Cue[] = [];
    let run = 0,
      index = 0;
    for (let chunk = 1; chunk <= chunks; chunk++) {
      if (run + 1 < runs && u(map + 8 + 12 * (run + 1)) === chunk) run++;
      let pos = u(offsets + 4 + chunk * 4);
      const samples = u(map + 12 + 12 * run);
      if (!samples || index + samples > count) throw Error("chunk count");
      for (let j = 0; j < samples; j++, index++) {
        const bytes = u(size + 4) || u(size + 12 + index * 4);
        if (pos < data.at || bytes < 2 || pos + bytes > data.end)
          throw Error("bounds");
        const length = v.getUint16(pos);
        if (length > bytes - 2 || length > 2000) throw Error("text length");
        const text = decoder
          .decode(new Uint8Array(buffer, pos + 2, length))
          .replace(/\s+/g, " ")
          .trim();
        const end = start + durations[index];
        if (text && end > 0 && end > start)
          lines.push({ start: Math.max(0, start), end, text });
        start = end;
        pos += bytes;
      }
    }
    if (index !== count || !lines.length || start > 600)
      throw Error("incomplete");
    return lines;
  }
  throw Error("no timed text");
}

// Find one steady speed for the entire lesson. Keep a deliberate thinking
// pause intact, and prefer short complete sentences over long joined lines.
export function readingPlan(lines: Cue[], duration: number) {
  if (
    !lines.length ||
    lines.length > 2000 ||
    !Number.isFinite(duration) ||
    lines.some(
      (line, i) =>
        !line.text.trim() ||
        !Number.isFinite(line.start) ||
        !Number.isFinite(line.end) ||
        line.start < 0 ||
        line.end <= line.start ||
        line.end > duration + 0.1 ||
        (i > 0 && line.start < lines[i - 1].end - 0.001),
    )
  )
    return null;
  for (const rate of [
    1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5,
  ]) {
    const best: number[] = new Array(lines.length + 1).fill(Infinity);
    const cut: number[] = [];
    best[lines.length] = 0;
    for (let i = lines.length - 1; i >= 0; i--) {
      let length = 0;
      for (let j = i; j < lines.length && j < i + 4; j++) {
        if (j > i && lines[j].start - lines[j - 1].end >= 1.25) break;
        length += lines[j].text.length + (j > i ? 1 : 0);
        if (length > 100) break;
        const end = Math.min(lines[j + 1]?.start ?? duration, lines[j].end + 1);
        const seconds = (end - lines[i].start) / rate;
        if (seconds < 1 || length > 20 * seconds || (seconds > 8 && j > i))
          continue;
        const cost =
          best[j + 1] +
          (j - i) * 3 +
          (length > 76 ? 3 : 0) +
          (/[.!?]$/.test(lines[j].text) ? 0 : 2) +
          (length < 12 ? 2 : 0);
        if (cost < best[i]) {
          best[i] = cost;
          cut[i] = j + 1;
        }
      }
    }
    if (!Number.isFinite(best[0])) continue;
    const cues: Cue[] = [];
    for (let i = 0; i < lines.length; i = cut[i]) {
      const stop = cut[i];
      cues.push({
        start: lines[i].start,
        end: Math.min(lines[stop]?.start ?? duration, lines[stop - 1].end + 1),
        text: lines
          .slice(i, stop)
          .map((l) => l.text)
          .join(" "),
      });
    }
    return { rate, cues };
  }
  return null;
}
