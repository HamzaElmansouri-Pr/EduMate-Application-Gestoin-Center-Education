import {
  addDays,
  validDate,
  occurrence,
  minutes,
  overlap,
  roomKey,
  schedule,
} from "./calendar.mjs";

// Separate dates can reuse the same spare seat. A permanent enrolment
// must fit on the busiest future date, excluding its own trial.
export function trialSeats(leads, g, day, except) {
  const counts = new Map();
  let peak = 0;
  for (const l of leads || []) {
    if (
      !l.trialSeat ||
      l.student ||
      l.id === except ||
      l.g !== g ||
      l.appointment < day
    )
      continue;
    const date = l.appointment.slice(0, 10);
    const n = (counts.get(date) || 0) + 1;
    counts.set(date, n);
    peak = Math.max(n, peak);
  }
  return peak;
}
export function trials(data, g, date) {
  return (data.leads || []).filter(
    (l) =>
      l.trialSeat && !l.student && l.g === g && l.appointment.startsWith(date),
  );
}
export function seriesDates(data, g, date, weeks) {
  if (!validDate(date) || !Number.isInteger(weeks) || weeks < 1 || weeks > 12)
    return [];
  const dates = [];
  for (let i = 0; i < weeks; i++) {
    const d = addDays(date, i * 7);
    if (d > g.end) break;
    // Never overwrite a separate exception or substitution later in the series.
    if (
      i &&
      (g.changes[d] ||
        g.covers?.[d] ||
        data.grades?.some((a) => a.g === g.id && a.scheduled && a.day === d))
    )
      continue;
    if (occurrence(g, d, data.closures)) dates.push(d);
  }
  return dates;
}
export function stamp(g, date, closures) {
  const x = closures ? occurrence(g, date, closures) : g;
  return x
    ? JSON.stringify([date, x.time, x.room, x.teacherId, x.duration])
    : null;
}
const fmt = (n) =>
  String(Math.floor(n / 60)).padStart(2, "0") +
  ":" +
  String(n % 60).padStart(2, "0");

// Evaluate the effective slot (including cover) on each affected day.
export function alternatives(data, g, dates, time, room, move = false) {
  if (
    !dates.length ||
    !time ||
    dates.some(
      (d) =>
        !validDate(d) ||
        d < data.day ||
        d < g.start ||
        d > g.end ||
        data.closures.includes(d),
    )
  )
    return [];
  const original = data.groups.find((x) => x.id === g.id) || g;
  const shared = new Set(
    data.students
      .filter((s) => !s.archived && s.ids.includes(g.id))
      .flatMap((s) => s.ids),
  );
  const busy = [],
    rooms = data.rooms
      .filter((r) => r.enabled && r.capacity >= g.capacity)
      .sort((a, b) => Number(b.name === room) - Number(a.name === room));
  for (const date of dates) {
    const teacher = move
      ? g.teacherId
      : occurrence(original, date, data.closures)?.teacherId;
    for (const x of schedule(data.groups, date, data.closures)) {
      if (x.id === g.id) continue;
      busy.push({
        ...x,
        allRooms: teacher === x.teacherId || shared.has(x.id),
        code: roomKey(x.room),
      });
    }
    for (const b of data.blocks || [])
      if (b.teacher === teacher && occurrence(b, date, []))
        busy.push({ ...b, allRooms: true });
  }
  const reserved = dates.some((d) => trials(data, g.id, d).length);
  const wanted = minutes(time),
    choices = [];
  const starts = [
    ...new Set([wanted, ...Array.from({ length: 29 }, (_, i) => 480 + 30 * i)]),
  ].sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted));
  for (const n of starts) {
    if (n + g.duration > 1440) continue;
    const slot = { time: fmt(n), duration: g.duration };
    const hits = busy.filter((b) => overlap(slot, b));
    if (hits.some((x) => x.allRooms)) continue;
    const r = rooms.find((r) => !hits.some((b) => b.code === r.code));
    if (r && (!reserved || slot.time === time))
      choices.push({ time: slot.time, room: r.name });
    if (choices.length === 4) break;
  }
  return choices;
}
