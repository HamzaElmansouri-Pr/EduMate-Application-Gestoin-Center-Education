import { weightedAverage } from "./results.mjs";

export function previousMonth(month) {
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() - 1);
  return date.toISOString().slice(0, 7);
}

function monthStats(month, grades, attendance) {
  const results = grades.filter(
    (x) => x.day.startsWith(month) && Number.isFinite(x.value),
  );
  const rolls = attendance.filter((x) => x.day.startsWith(month));
  const absent = rolls.filter((x) => x.value === "A").length;
  const late = rolls.filter((x) => x.value === "R").length;
  return {
    month,
    average: weightedAverage(results),
    results,
    absent,
    late,
    total: rolls.length,
    attended: rolls.length - absent,
  };
}
export function comparison(month, grades, attendance) {
  const now = monthStats(month, grades, attendance);
  const before = monthStats(previousMonth(month), grades, attendance);
  const change =
    now.average === null || before.average === null
      ? null
      : now.average - before.average;
  return { now, before, change };
}

// Keep staff-only signals out of the family view. Only count recorded student observations.
export function progress(data, month, group = 0) {
  const selected = (g) => !group || group === g;
  const groups = new Map(
    data.groups
      .filter((g) => !g.temporary && selected(g.id))
      .map((g) => [g.id, g]),
  );
  const rows = new Map(
    data.students
      .filter((s) => !s.archived && s.ids.some((g) => groups.has(g)))
      .map((s) => [
        s.id,
        { student: s, grades: [], attendance: [], pending: [] },
      ]),
  );
  const inWindow = (day) =>
    day <= data.day && day >= previous && day.slice(0, 7) <= month;
  const previous = previousMonth(month);
  const eligible = (id, g) =>
    rows.get(+id)?.student.ids.includes(g) && rows.get(+id);
  for (const a of data.grades) {
    const g = groups.get(a.g);
    if (!g || !inWindow(a.day)) continue;
    for (const [id, value] of Object.entries(a.scores)) {
      const row = eligible(id, a.g);
      if (row && Number.isFinite(value))
        row.grades.push({
          day: a.day,
          g: a.g,
          title: g.title,
          level: g.level,
          assessment: a.title,
          value,
          weight: a.weight,
        });
    }
  }
  const teachers = new Map();
  for (const l of data.lessons) {
    if (!groups.has(l.g) || !inWindow(l.date)) continue;
    const marks = Object.entries(l.observations || {});
    for (const [id, value] of marks) {
      const row = eligible(id, l.g);
      if (row) row.attendance.push({ day: l.date, g: l.g, value });
    }
    if (!l.date.startsWith(month)) continue;
    const id = l.confirmed ?? l.assigned;
    if (!teachers.has(id))
      teachers.set(id, {
        id,
        name: l.teacherName,
        confirmed: 0,
        pending: 0,
        minutes: 0,
        attended: 0,
        total: 0,
      });
    const x = teachers.get(id);
    if (l.confirmed != null) {
      x.confirmed++;
      x.minutes += l.duration;
      x.total += marks.length;
      x.attended += marks.filter(([, v]) => v !== "A").length;
    } else x.pending++;
  }
  for (const a of data.absences) {
    if (!groups.has(a.g) || !a.date.startsWith(month) || a.done) continue;
    const row = eligible(a.s, a.g);
    if (row) row.pending.push(a);
  }
  for (const row of rows.values()) {
    Object.assign(row, comparison(month, row.grades, row.attendance));
    const { now, change } = row;
    const weak = [];
    for (const g of new Set(now.results.map((r) => r.g))) {
      const score = weightedAverage(now.results.filter((r) => r.g === g));
      if (score < 10) weak.push({ ...groups.get(g), score });
    }
    row.weak = weak;
    row.repeated = now.absent >= 2;
    row.decline = change !== null && change <= -3;
    row.priority =
      now.absent >= 3 || (row.repeated && (weak.length > 0 || row.decline));
    row.alert = row.repeated || row.decline || weak.length > 0;
  }
  return {
    rows: [...rows.values()].sort(
      (a, b) =>
        Number(b.priority) - Number(a.priority) ||
        Number(b.alert) - Number(a.alert) ||
        b.now.absent - a.now.absent ||
        a.student.name.localeCompare(b.student.name),
    ),
    teachers: [...teachers.values()],
  };
}
