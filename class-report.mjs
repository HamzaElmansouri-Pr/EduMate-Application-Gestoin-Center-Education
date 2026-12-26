// Reconcile the director's class report to the teacher statements, including frozen months.
export function classReport(data, month) {
  const rows = new Map(
    data.groups.map((g) => [
      g.id,
      {
        group: g,
        received: 0,
        cost: 0,
        minutes: 0,
        pending: 0,
        missing: false,
        estimated: false,
      },
    ]),
  );
  let unassigned = 0;
  for (const l of data.lessons)
    if (l.date.startsWith(month) && !l.confirmed) rows.get(l.g).pending++;
  for (const st of data.statements) {
    if (st.month !== month) continue;
    for (const line of st.lines) rows.get(line.g).received += line.amount;
    for (const entry of st.classes) rows.get(entry.g).minutes += entry.duration;
    if (!st.agreement) {
      for (const entry of [...st.classes, ...st.lines])
        rows.get(entry.g).missing = true;
      continue;
    }
    const commission = st.agreement.kind === "Pourcentage";
    const shares = new Map();
    for (const entry of commission ? st.lines : st.classes) {
      const weight = commission ? entry.amount : entry.duration;
      shares.set(entry.g, (shares.get(entry.g) || 0) + weight);
    }
    const total = [...shares.values()].reduce((a, b) => a + b, 0);
    if (!total) {
      unassigned += st.earned;
      continue;
    }
    // Split the already rounded monthly amount. Cumulative rounding keeps every dirham.
    let weight = 0,
      allocated = 0;
    for (const [id, value] of [...shares].sort(([a], [b]) => a - b)) {
      weight += value;
      const target = Math.round(st.earned * (weight / total));
      const row = rows.get(id);
      row.cost += target - allocated;
      if (st.agreement.kind === "Fixe") row.estimated = true;
      allocated = target;
    }
  }
  const classes = [...rows.values()].filter(
    (r) =>
      r.received ||
      r.minutes ||
      r.pending ||
      r.cost ||
      (r.group.start.slice(0, 7) <= month && r.group.end.slice(0, 7) >= month),
  );
  for (const r of classes)
    r.balance = r.pending || r.missing ? null : r.received - r.cost;
  const collected = classes.reduce((n, r) => n + r.received, 0);
  const cost = classes.reduce((n, r) => n + r.cost, 0) + unassigned;
  // Advances move into class receipts only when applied. Reconcile that timing gap separately.
  const creditChange =
    data.payments
      .filter((p) => p.advance && !p.reason && p.day?.startsWith(month))
      .reduce((n, p) => n + p.amount, 0) -
    (data.creditUses || [])
      .filter((x) => !x.voided && x.day.startsWith(month))
      .reduce((n, x) => n + x.amount, 0);
  const otherReceipts =
    data.payments
      .filter((p) => !p.reason && p.day?.startsWith(month))
      .reduce((n, p) => n + p.amount, 0) -
    collected -
    creditChange;
  return { classes, collected, cost, unassigned, otherReceipts, creditChange };
}
