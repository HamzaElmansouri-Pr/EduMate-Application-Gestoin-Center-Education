export const identityFields = {
  legal: "Raison sociale",
  address: "Adresse du centre",
  phone: "Téléphone",
  email: "E-mail",
  ice: "ICE",
  fiscal: "IF",
  rc: "RC et ville",
  tp: "Taxe professionnelle",
  cnss: "CNSS",
  terms: "Conditions d’inscription",
};
export function brand(data, kind, id) {
  const b = data.identities.find((x) =>
    kind === "edition" ? x.id === id : x[kind] < id,
  );
  return b || { id: 0, legal: data.centre || "Centre Atlas" };
}
export function invoiceSource(data, id) {
  const use =
    typeof id === "string" &&
    data.creditUses?.find((x) => !x.voided && "credit:" + x.id === id);
  const receipt = data.payments.find((x) => x.id === (use ? use.payment : id));
  const p =
    use && receipt?.advance
      ? { ...receipt, advance: false, month: use.month }
      : receipt;
  if (!p || p.advance || !p.day || p.reason) return null;
  const group = data.groups.find((g) => g.id === p.packGroup);
  const sale = p.productName || p.packId;
  const bill =
    !sale && data.bills.find((x) => x.s === p.s && x.month === p.month);
  if (!sale && (!bill || bill.remaining || bill.opening || !bill.lines.length))
    return null;
  const payments = (
    sale
      ? [p]
      : data.payments.filter(
          (x) =>
            !x.reason &&
            !x.advance &&
            !x.packId &&
            !x.productName &&
            x.s === p.s &&
            x.month === p.month,
        )
  )
    .map(({ id, day, method, amount }) => ({ id, day, method, amount }))
    .sort((a, b) => a.id - b.id);
  if (bill?.applied) {
    for (const x of data.creditUses.filter(
      (x) => x.s === p.s && x.month === p.month && !x.voided,
    )) {
      const deposit = data.payments.find(
        (y) => y.id === x.payment && y.advance && !y.reason,
      );
      if (!deposit) return null;
      payments.push({
        id: deposit.id,
        day: deposit.day,
        method: "Avance",
        amount: x.amount,
        useId: x.id,
      });
    }
    if (payments.reduce((n, x) => n + x.amount, 0) !== bill.fee) return null;
  }
  if (payments.some((x) => !x.day)) return null;
  return {
    s: p.s,
    student: p.name,
    source: sale ? "P" + p.id : "M" + p.s + "/" + p.month,
    month: p.month,
    amount: sale ? p.amount : bill.fee,
    qty: p.units || 1,
    product: p.productName,
    sku: p.sku,
    pack: group
      ? {
          title: group.title,
          level: group.level,
          unit: p.unit,
          quantity: p.quantity,
        }
      : undefined,
    classes: bill
      ? [
          ...bill.lines.map((x) => x.title + " · " + x.level),
          ...(bill.registration
            ? ["Inscription · " + bill.registration + " DH"]
            : []),
          ...(bill.insurance ? ["Assurance · " + bill.insurance + " DH"] : []),
        ]
      : [],
    payments,
  };
}
export function agreementSource(data, id) {
  const s = data.students.find((x) => x.id === id && !x.archived);
  if (!s) return null;
  const courses = data.groups
    .filter((g) => s.ids.includes(g.id) && g.end >= data.day)
    .map((g) => ({
      title: g.title,
      level: g.level,
      start: g.start,
      end: g.end,
      days: g.days,
      time: g.time,
      duration: g.duration,
      fee: data.balances.some((x) => x.s === id && x.g === g.id) ? null : g.fee,
    }));
  if (!courses.length) return null;
  return {
    s: id,
    student: s.name,
    guardian: s.guardian,
    joined: s.joined,
    courses,
    revision: s.revision,
  };
}
export const docNumber = (d) =>
  (d.kind === "invoice" ? "FAC" : "INS") + "-" + String(d.num).padStart(6, "0");
