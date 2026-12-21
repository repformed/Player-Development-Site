// Derive short display labels only from the visible roster. Never use them as keys,
// permissions or permanent athlete identifiers.
export function athleteNames(people: { id: string; nickname: string }[]) {
  const labels = new Map(people.map(({id,nickname}) => [id,nickname]));
  const groups = new Map<string,string[]>();
  for (const [id, name] of labels) {
    const key = name.trim().normalize("NFKC").toLowerCase();
    const ids = groups.get(key) ?? [];
    ids.push(id);
    groups.set(key,ids);
  }
  const used = new Set(groups.keys());
  for (const ids of groups.values()) {
    if (ids.length < 2) continue;
    for (const id of ids.sort()) {
      // A short, non-secret display number stays put when the roster reorders.
      let number = 0;
      for (const c of id) number = (number * 31 + c.charCodeAt(0)) % 10000;
      let label: string;
      do {
        label = labels.get(id)!.trim() + " #" + String(number++).padStart(4,"0");
      } while (used.has(label.normalize("NFKC").toLowerCase()));
      used.add(label.normalize("NFKC").toLowerCase());
      labels.set(id,label);
    }
  }
  return labels;
}
