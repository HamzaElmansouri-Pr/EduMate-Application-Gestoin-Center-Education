export function inPeriod(day, year, semester) {
  return (
    !year ||
    (year.start <= day &&
      day <= year.end &&
      (!semester || (semester === 1 ? day < year.split : day >= year.split)))
  );
}
export function weightedAverage(entries) {
  let points = 0,
    total = 0;
  for (const { value, weight = 1 } of entries) {
    if (!Number.isFinite(value)) continue;
    points += value * weight;
    total += weight;
  }
  return total ? points / total : null;
}
export function studentResults(data, id) {
  const groups = new Map(data.groups.map((g) => [g.id, g]));
  return data.grades
    .filter((a) => Number.isFinite(a.scores[id]))
    .map((a) => ({
      day: a.day,
      assessment: a.title,
      title: groups.get(a.g)?.title,
      level: groups.get(a.g)?.level,
      value: a.scores[id],
      weight: a.weight,
      g: a.g,
    }));
}
