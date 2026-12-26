import { classReport } from "./class-report.mjs";

export const categories = [
  "Loyer",
  "Fournitures",
  "Transport",
  "Salaires",
  "Eau et électricité",
  "Internet et téléphone",
  "Publicité",
  "Entretien",
  "Frais bancaires",
  "Assurance",
  "Autre",
];
const sum = (rows) => rows.reduce((n, x) => n + x.amount, 0);
export function movements(data, month) {
  const payments = data.payments.filter(
    (p) => !p.reason && p.day?.startsWith(month),
  );
  const expenses = data.expenses.filter(
    (e) => !e.reason && e.day.startsWith(month),
  );
  return { payments, expenses };
}

export function monthlyReport(data, month) {
  const { payments, expenses } = movements(data, month);
  const legacy = sum(
    data.payments.filter((p) => !p.reason && !p.day && p.month === month),
  );
  const income = sum(payments),
    spent = sum(expenses);
  const totals = new Map();
  for (const x of expenses)
    totals.set(x.category, (totals.get(x.category) || 0) + x.amount);
  const breakdown = [...totals].sort((a, b) => b[1] - a[1]);
  const byMethod = data.methods.map((method) => ({
    method,
    income: sum(payments.filter((p) => p.method === method)),
    spent: sum(expenses.filter((e) => e.method === method)),
  }));
  const cashDays = new Set(
    [...payments, ...expenses]
      .filter((x) => x.method === "Espèces")
      .map((x) => x.day),
  );
  const closes = data.closes.filter((x) => x.day.startsWith(month));
  for (const c of closes) cashDays.delete(c.day);
  const classes = classReport(data, month);
  const teachers = data.statements
    .filter(
      (st) =>
        st.month === month &&
        (st.agreement || st.duration || st.collected || st.payouts.length),
    )
    .map((st) => ({
      ...st,
      name:
        data.team.find((t) => t.id === st.teacher)?.name ?? "#" + st.teacher,
    }));
  const payroll = sum(expenses.filter((x) => x.payroll));
  const pending = classes.classes.some((x) => x.pending || x.missing);
  return {
    month,
    income,
    spent,
    legacy,
    breakdown,
    byMethod,
    closes,
    open: [...cashDays].sort(),
    classes,
    teachers,
    payroll,
    estimate: pending ? null : income - spent + payroll - classes.cost,
  };
}

// Use one consistent set of columns across the accountant's summary.
export function accountantRows(data, r) {
  const rows = [
    [
      "Centre",
      "Mois",
      "Rubrique",
      "Référence",
      "Entrées DH",
      "Sorties DH",
      "Solde DH",
      "Observation",
    ],
  ];
  function line(type, label, income, spent, balance, note = "") {
    rows.push([
      data.centre || "Centre Atlas",
      r.month,
      type,
      label,
      income,
      spent,
      balance,
      note,
    ]);
  }
  line("Trésorerie", "Flux datés", r.income, r.spent, r.income - r.spent);
  line("Historique", "Sans date", r.legacy, null, null, "Exclu des flux datés");
  line(
    "Gestion",
    "Après rémunérations acquises",
    r.income,
    r.spent - r.payroll + r.classes.cost,
    r.estimate,
    r.estimate === null
      ? "Données pédagogiques incomplètes"
      : "Estimation avant impôts",
  );
  for (const [category, total] of r.breakdown)
    line("Dépenses", category, null, total, null);
  for (const x of r.byMethod)
    line("Mode", x.method, x.income, x.spent, x.income - x.spent);
  for (const c of r.closes)
    line(
      "Caisse",
      c.day,
      c.received,
      c.spent,
      c.counted - c.expected,
      "Écart compté − attendu · " + (c.reason || ""),
    );
  for (const day of r.open)
    line("Caisse", day, null, null, null, "Sans clôture");
  for (const b of data.bankChecks.filter((x) => x.month === r.month)) {
    line(
      "Relevé",
      b.method + " #" + b.id,
      b.credit / 100,
      b.debit / 100,
      (b.credit - b.debit) / 100,
      [b.status, b.actor, b.stamp, b.reason].join(" · "),
    );
    line(
      "Registre",
      b.method + " #" + b.id,
      b.income,
      b.spent,
      b.income - b.spent,
      "Au rapprochement",
    );
  }
  for (const x of r.classes.classes)
    line(
      "Classe",
      "#" + x.group.id + " " + x.group.title + " · " + x.group.level,
      x.received,
      x.missing ? null : x.cost,
      x.balance,
      x.pending || x.missing
        ? "À vérifier"
        : x.estimated
          ? "Fixe réparti selon les heures"
          : "Hors charges communes",
    );
  line(
    "Non réparti",
    "Hors classes",
    r.classes.otherReceipts,
    r.classes.unassigned,
    null,
  );
  if (r.classes.creditChange)
    line(
      "Avances",
      "Variation des avances",
      r.classes.creditChange,
      null,
      null,
    );
  for (const x of r.teachers)
    line(
      "Professeur",
      x.name + " #" + x.teacher,
      x.collected,
      x.agreement ? x.earned : null,
      x.agreement ? x.collected - x.earned : null,
      !x.agreement
        ? "Contrat manquant"
        : (x.approved ? "Validé" : "Provisoire") +
            " · " +
            x.duration +
            " min · reste à payer " +
            x.remaining +
            " DH",
    );
  return rows;
}

// Keep voided and undated documents traceable without adding them to dated flows.
export function journalRows(data, month) {
  const rows = [];
  function append(x, receipt) {
    if (!(x.day || x.month)?.startsWith(month)) return;
    const active = x.day && !x.reason;
    rows.push([
      data.centre || "Centre Atlas",
      x.day,
      receipt ? "R-" + x.id : "D-" + x.id,
      receipt ? x.month : null,
      receipt
        ? x.productName
          ? "Vente · " + x.sku + " × " + x.units
          : x.packId
            ? "Pack"
            : x.advance
              ? "Avance"
              : "Mensualité"
        : x.category,
      receipt ? "Élève #" + x.s : x.label,
      x.method,
      x.amount,
      active && receipt ? x.amount : 0,
      active && !receipt ? x.amount : 0,
      x.reason ? "Annulé" : !x.day ? "Sans date" : "Validé",
      receipt ? x.cashier : x.actor,
      x.reason,
    ]);
  }
  for (const p of data.payments) append(p, true);
  for (const e of data.expenses) append(e, false);
  rows.sort(
    (a, b) =>
      (a[1] || "").localeCompare(b[1] || "") ||
      a[2].localeCompare(b[2], "fr", { numeric: true }),
  );
  return [
    [
      "Centre",
      "Date",
      "Pièce",
      "Échéance",
      "Catégorie",
      "Libellé",
      "Mode",
      "Montant original DH",
      "Entrées DH",
      "Sorties DH",
      "État",
      "Responsable",
      "Motif",
    ],
    ...rows,
  ];
}
