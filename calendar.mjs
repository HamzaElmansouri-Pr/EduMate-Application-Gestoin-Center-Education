export const weekdays = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
export const week = [1, 2, 3, 4, 5, 6, 0];
export function addDays(day, n) {
  return new Date(Date.parse(day) + 86400000 * n).toISOString().slice(0, 10);
}
export function validDate(day) {
  return (
    typeof day === "string" &&
    /^20\d\d-\d\d-\d\d$/.test(day) &&
    Number.isFinite(Date.parse(day)) &&
    addDays(day, 0) === day
  );
}
export function minutes(time) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}
export function finish(g) {
  const n = minutes(g.time) + g.duration;
  return (
    String(Math.floor(n / 60)).padStart(2, "0") +
    ":" +
    String(n % 60).padStart(2, "0")
  );
}
export function occurrence(g, day, closures) {
  if (closures.includes(day) || day < g.start || day > g.end) return null;
  const change = g.changes[day];
  const slot = change
    ? change.time
      ? { ...g, ...change }
      : null
    : g.days.includes(new Date(day).getUTCDay())
      ? g
      : null;
  return slot && g.covers?.[day]
    ? { ...slot, ...g.covers[day], substitute: true }
    : slot;
}
export function schedule(groups, day, closures) {
  return groups
    .map((g) => occurrence(g, day, closures))
    .filter(Boolean)
    .sort((a, b) => a.time.localeCompare(b.time));
}
export function overlap(a, b) {
  return (
    minutes(a.time) < minutes(b.time) + b.duration &&
    minutes(b.time) < minutes(a.time) + a.duration
  );
}
export function firstCollision(a, b, day, closures, applies = () => true) {
  const start = [day, a.start, b.start].sort().at(-1),
    end = a.end < b.end ? a.end : b.end;
  if (start > end) return;
  const special = new Set([
    ...Object.keys(a.covers || {}),
    ...Object.keys(b.covers || {}),
    ...Object.keys(a.changes),
    ...Object.keys(b.changes),
  ]);
  const hits = [];
  for (const d of special) {
    if (d < start || d > end) continue;
    const x = occurrence(a, d, closures),
      y = occurrence(b, d, closures);
    if (x && y && applies(x, y) && overlap(x, y)) hits.push(d);
  }
  if (applies(a, b) && overlap(a, b)) {
    const first = new Date(start).getUTCDay();
    for (const w of a.days.filter((w) => b.days.includes(w))) {
      let d = addDays(start, (w - first + 7) % 7);
      while (d <= end && (special.has(d) || closures.includes(d)))
        d = addDays(d, 7);
      if (d <= end) hits.push(d);
    }
  }
  return hits.sort()[0];
}

export const roomKey = (name) =>
  name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
export function roomUsage(groups, closures, day, time, duration) {
  const bookings = new Map();
  for (const lesson of schedule(groups, day, closures)) {
    if (!overlap(lesson, { time, duration })) continue;
    const key = roomKey(lesson.room);
    if (!bookings.has(key)) bookings.set(key, []);
    bookings.get(key).push(lesson);
  }
  return bookings;
}
