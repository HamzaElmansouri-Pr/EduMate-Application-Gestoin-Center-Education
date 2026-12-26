import { billing, billingActions } from "./billing.mjs";
import { households } from "./households.mjs";
import { categories } from "./accounting.mjs";
import { packAmount } from "./pack-units.mjs";
import { prepaidPacks } from "./packs.mjs";
import { validate as check } from "./staff.mjs";
import { validDate } from "./calendar.mjs";

const amount = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 100000000;
const label = (s) =>
  typeof s === "string" && s.trim().length >= 2 && s.length <= 200;
export const nextMonth = (m) =>
  new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 1))
    .toISOString()
    .slice(0, 7);
const methods = ["Espèces", "Carte", "Virement", "Chèque"];
const sum = (rows) => rows.reduce((n, x) => n + x.amount, 0);

export function finance(db, all, run, record) {
  db.exec(`
CREATE TABLE IF NOT EXISTS class_prices(g INTEGER REFERENCES classes,month TEXT,fee INTEGER NOT NULL,PRIMARY KEY(g,month));
CREATE TABLE IF NOT EXISTS periods(month TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS bills(
 s INTEGER REFERENCES students,month TEXT,lines TEXT NOT NULL,base INTEGER NOT NULL,
 kind TEXT DEFAULT 'Standard',value INTEGER DEFAULT 0,opening INTEGER DEFAULT 0,
 due TEXT,reason TEXT DEFAULT '',revision INTEGER DEFAULT 0,PRIMARY KEY(s,month));
CREATE TABLE IF NOT EXISTS tender(payment INTEGER PRIMARY KEY REFERENCES payments,day TEXT,method TEXT,payer TEXT);
CREATE TABLE IF NOT EXISTS expenses(id INTEGER PRIMARY KEY, day TEXT,category TEXT,label TEXT,amount INTEGER,method TEXT,actor TEXT,token TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS expense_voids(expense INTEGER PRIMARY KEY REFERENCES expenses,reason TEXT NOT NULL,actor TEXT NOT NULL,stamp TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS closings(day TEXT PRIMARY KEY,opening INTEGER,received INTEGER,spent INTEGER,expected INTEGER,counted INTEGER,reason TEXT,actor TEXT,stamp TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS adjustments(id INTEGER PRIMARY KEY, s INTEGER,month TEXT,actor TEXT,stamp TEXT DEFAULT CURRENT_TIMESTAMP,detail TEXT);
`);
  const families = households(db, all, run);
  const recurring = billing(db, all, run, families);
  const packs = prepaidPacks(db, all, run);
  function refresh(id, month) {
    const x = all(
      "SELECT profiles.*,joined FROM profiles JOIN students ON id=s WHERE s=?",
      id,
    )[0];
    const lines = all(
      `SELECT c.id,c.title,c.level,coalesce((SELECT fee FROM class_prices WHERE g=c.id AND month<=? ORDER BY month DESC LIMIT 1),c.fee) fee FROM memberships m JOIN classes c ON m.g=c.id JOIN timetable t ON c.id=t.g WHERE m.s=? AND NOT EXISTS(SELECT 1 FROM pack_accounts a WHERE a.s=m.s AND a.g=m.g AND a.ended IS NULL AND substr(a.started,1,7)<=?) AND substr(t.start,1,7)<=? AND substr(t.end,1,7)>=? ORDER BY c.id`,
      month,
      id,
      month,
      month,
      month,
    );
    const prev = all("SELECT * FROM bills WHERE s=? AND month=?", id, month)[0];
    if (x.archived && prev) return;
    const base = x.archived
      ? x.closingFee
      : lines.reduce((n, l) => n + l.fee, 0);
    if (prev && prev.lines === JSON.stringify(lines) && prev.base === base)
      return;
    run(
      `INSERT INTO bills(s,month,lines,base,due) VALUES(?,?,?,?,?) ON CONFLICT(s,month) DO UPDATE SET lines=excluded.lines,base=excluded.base,revision=bills.revision+1`,
      id,
      month,
      JSON.stringify(lines),
      base,
      x.joined > month + "-10" ? x.joined : month + "-10",
    );
    if (!prev && !x.archived) recurring.accrue(id, month, base);
    if (prev) {
      const updated = balance(id, month);
      check(
        !updated.schedule ||
          updated.schedule.reduce((n, r) => n + r.amount, 0) === updated.fee,
        "Retirez d’abord l’échéancier.",
      );
      check(
        !updated.cycle || !updated.value || updated.base > 0,
        "Abonnement actif.",
      );
    }
    check(
      (!prev &&
        !all("SELECT 1 FROM payments WHERE s=? AND month=?", id, month)
          .length) ||
        balance(id, month).remaining >= 0,
      "Le nouveau tarif est inférieur aux versements ou à la remise. Vérifiez la fiche financière.",
    );
  }
  // Only accrue from the first ledger month. Legacy receipts do not prove the old fee.
  function accrue(day) {
    const now = day.slice(0, 7);
    const last = all("SELECT max(month) m FROM periods")[0].m;
    check(
      !last || last <= now,
      "Date du poste antérieure au dernier mois enregistré.",
    );
    for (let m = last ? nextMonth(last) : now; m <= now; m = nextMonth(m)) {
      run("INSERT INTO periods VALUES(?)", m);
      for (const s of all(
        "SELECT id FROM students JOIN profiles ON s=id WHERE substr(joined,1,7)<=? AND (archived IS NULL OR substr(archived,1,7)>=?)",
        m,
        m,
      ))
        refresh(s.id, m);
    }
  }
  const billSql = `SELECT b.*,d.registration,d.insurance,d.discount,d.cycle,d.schedule,coalesce(cc.used,0) applied,coalesce(pp.paid,0)+coalesce(cc.used,0) paid FROM bills b
LEFT JOIN bill_details d ON d.s=b.s AND d.month=b.month
LEFT JOIN (SELECT p.s,u.month,sum(u.amount) used FROM credit_uses u JOIN payments p ON p.id=u.payment WHERE u.voided=0 GROUP BY p.s,u.month) cc ON cc.s=b.s AND cc.month=b.month LEFT JOIN
(SELECT s,month,sum(amount) paid FROM payments WHERE id NOT IN (SELECT payment FROM advances) AND id NOT IN (SELECT payment FROM stock_moves WHERE payment IS NOT NULL) AND id NOT IN (SELECT payment FROM pack_sales) AND id NOT IN (SELECT payment FROM cancellations) GROUP BY s,month) pp ON pp.s=b.s AND pp.month=b.month`;
  function totals(b) {
    const fee =
      b.opening +
      (b.registration || 0) +
      (b.insurance || 0) +
      (b.kind === "Pause"
        ? 0
        : b.kind === "Forfait"
          ? b.value
          : b.base - b.value);
    const schedule = b.schedule ? JSON.parse(b.schedule) : null;
    let paid = b.paid;
    const parts = (schedule || [{ due: b.due, amount: fee }]).map((r) => {
      const allocated = Math.min(paid, r.amount);
      paid -= allocated;
      return { ...r, remaining: r.amount - allocated };
    });
    return {
      ...b,
      schedule,
      parts,
      due: parts.find((r) => r.remaining > 0)?.due || b.due,
      lines: JSON.parse(b.lines),
      fee,
      remaining: fee - b.paid,
    };
  }
  function balance(id, month) {
    const b = all(billSql + " WHERE b.s=? AND b.month=?", id, month)[0];
    check(b, "Échéance introuvable.");
    return totals(b);
  }
  function read(students, day) {
    const bills = all(billSql + " ORDER BY b.month,b.s").map(totals);
    const index = new Map(students.map((s) => [s.id, s]));
    for (const s of students)
      Object.assign(s, { fee: 0, paid: 0, outstanding: 0 });
    for (const b of bills) {
      const s = index.get(b.s);
      s.outstanding += b.remaining;
      if (day.startsWith(b.month))
        Object.assign(s, { fee: b.fee, paid: b.paid, base: b.base });
    }
    const payments = all(
      `SELECT p.id,i.name productName,i.sku,-m.qty units,ps.account packId,ps.quantity,pa.unit,pa.g packGroup,coalesce(d.payer,s.name) name,p.s,p.amount,p.month,d.day,coalesce(d.method,'Non précisé') method,c.stamp,t.name cashier,x.reason FROM payments p LEFT JOIN stock_moves m ON m.payment=p.id LEFT JOIN products i ON i.id=m.product LEFT JOIN pack_sales ps ON ps.payment=p.id LEFT JOIN pack_accounts pa ON pa.id=ps.account JOIN students s ON s.id=p.s LEFT JOIN tender d ON d.payment=p.id LEFT JOIN collections c ON c.payment=p.id LEFT JOIN staff t ON t.id=c.actor LEFT JOIN cancellations x ON x.payment=p.id ORDER BY p.id DESC`,
    );
    const expenses = all(
      "SELECT e.id,e.day,e.category,e.label,e.amount,e.method,e.actor,v.reason,v.actor reversedBy,v.stamp reversedAt,a.expense payroll FROM expenses e LEFT JOIN expense_voids v ON v.expense=e.id LEFT JOIN salary_entries a ON a.expense=e.id ORDER BY e.id DESC",
    );
    const closes = all("SELECT * FROM closings ORDER BY day DESC");
    const received = sum(
      payments.filter(
        (p) => p.day === day && !p.reason && p.method === "Espèces",
      ),
    );
    const spent = sum(
      expenses.filter(
        (e) => !e.reason && e.day === day && e.method === "Espèces",
      ),
    );
    const closed = closes.find((x) => x.day === day);
    return {
      ...packs.read(),
      ...families.read(payments),
      ...recurring.read(students, payments),
      bills,
      payments,
      expenses,
      closes,
      received,
      spent,
      closed,
      methods,
      periods: all("SELECT month FROM periods ORDER BY month DESC").map(
        (x) => x.month,
      ),
    };
  }
  function save(u, b, data, allocate, stockPurchase = false) {
    const { day, closed, spent, received } = data;
    const director = u.role === "Direction";
    const actor = u.name || u.role;
    const log = (msg) => {
      if (u.id) record(u.id, msg);
    };
    if (billingActions.includes(b.action))
      return recurring.save(u, b, data, allocate, log, balance);
    if (
      [
        "linkSiblings",
        "unlinkSiblings",
        "householdPay",
        "siblingDiscount",
        "householdCheck",
      ].includes(b.action)
    )
      return families.save(
        u,
        b,
        data,
        (entry) => save(u, entry, data, allocate),
        log,
      );
    if (b.action === "offer") {
      check(director, "Accès réservé à la direction.");
      packs.offer(b, data);
      log(
        "Offre groupe #" +
          b.g +
          " · " +
          packAmount(b.unit, b.quantity) +
          " · " +
          b.price +
          " DH",
      );
      return;
    }
    if (b.action === "adjust") {
      check(director, "Accès réservé à la direction.");
      const old = balance(b.s, b.month);
      check(
        !old.schedule && !old.cycle && !old.discount,
        "Vérifiez l’abonnement ou l’échéancier.",
      );
      check(
        b.month === day.slice(0, 7) && old.revision === b.revision,
        "Rouvrez le dossier du mois courant.",
      );
      check(
        ["Standard", "Forfait", "Remise", "Pause"].includes(b.kind) &&
          amount(b.value) &&
          amount(b.opening) &&
          validDate(b.due) &&
          b.due.startsWith(b.month) &&
          label(b.reason),
        "Vérifiez le montant, la date et le motif.",
      );
      check(
        !b.opening ||
          b.month === all("SELECT min(month) m FROM bills WHERE s=?", b.s)[0].m,
        "Le solde initial est réservé au premier mois.",
      );
      const value = ["Standard", "Pause"].includes(b.kind) ? 0 : b.value;
      check(
        b.kind !== "Remise" || value <= old.base,
        "Remise supérieure au tarif.",
      );
      run(
        "UPDATE bills SET kind=?,value=?,opening=?,due=?,reason=?,revision=revision+1 WHERE s=? AND month=?",
        b.kind,
        value,
        b.opening,
        b.due,
        b.reason.trim(),
        b.s,
        b.month,
      );
      const bill = balance(b.s, b.month);
      check(
        bill.remaining >= 0,
        "Le montant dû ne peut pas être inférieur aux versements.",
      );
      const detail =
        b.kind +
        " · " +
        old.fee +
        " → " +
        bill.fee +
        " DH · " +
        b.reason.trim();
      run(
        "INSERT INTO adjustments(s,month,actor,detail) VALUES(?,?,?,?)",
        b.s,
        b.month,
        actor,
        detail,
      );
      log("Tarif #" + b.s + " · " + detail);
      return;
    }
    if (b.action === "close") {
      check(
        director && !closed,
        "Clôture réservée à la direction ou déjà effectuée.",
      );
      check(
        amount(b.opening) &&
          amount(b.counted) &&
          received === b.received &&
          spent === b.spent,
        "La caisse a changé. Rouvrez la clôture.",
      );
      const expected = b.opening + received - spent;
      check(
        expected === b.counted || label(b.reason),
        "Justifiez l’écart de caisse.",
      );
      run(
        "INSERT INTO closings(day,opening,received,spent,expected,counted,reason,actor) VALUES(?,?,?,?,?,?,?,?)",
        day,
        b.opening,
        received,
        spent,
        expected,
        b.counted,
        String(b.reason || "").slice(0, 200),
        actor,
      );
      log(
        "Clôture " +
          day +
          " · " +
          b.counted +
          " DH · écart " +
          (b.counted - expected),
      );
      return;
    }
    if (b.action === "voidExpense") {
      const expense = data.expenses.find((e) => e.id === b.id);
      check(
        director &&
          !closed &&
          expense &&
          expense.day === day &&
          !expense.reason &&
          !expense.payroll,
        "Dépense déjà annulée, liée à une rémunération ou journée clôturée.",
      );
      check(label(b.reason), "Précisez le motif de l’annulation.");
      run(
        "INSERT INTO expense_voids(expense,reason,actor) VALUES(?,?,?)",
        expense.id,
        b.reason.trim(),
        actor,
      );
      log(
        "Annulation de la dépense #" +
          expense.id +
          " · " +
          expense.amount +
          " DH · " +
          b.reason.trim(),
      );
      return;
    }
    if (b.action === "cancel") {
      check(
        !data.creditUses.some((x) => x.payment === b.id && !x.voided),
        "Avance déjà utilisée.",
      );
      check(
        director &&
          !closed &&
          data.payments.some(
            (p) => p.id === b.id && p.day === day && !p.reason,
          ) &&
          label(b.reason),
        "Reçu clos, ancien ou déjà annulé.",
      );
      run(
        "INSERT INTO cancellations(payment,actor,reason) VALUES(?,?,?)",
        b.id,
        u.id ?? null,
        b.reason.trim(),
      );
      const payment = data.payments.find((x) => x.id === b.id);
      if (packs.cancel(payment, data)) refresh(payment.s, day.slice(0, 7));
      log("Annulation du reçu #" + b.id + " · " + b.reason.trim());
      return;
    }
    const method = b.method ?? methods[0];
    check(
      methods.includes(method) &&
        amount(b.amount) &&
        b.amount > 0 &&
        typeof b.token === "string" &&
        b.token.length >= 10 &&
        b.token.length <= 128,
    );
    if (b.action === "expense") {
      check(
        (categories.includes(b.category) ||
          (b.category === "Achats de stock" && stockPurchase)) &&
          label(b.label),
        "Précisez la catégorie et le libellé.",
      );
      const existing = all("SELECT * FROM expenses WHERE token=?", b.token)[0];
      if (existing) {
        check(
          ["label", "amount", "category", "day"].every(
            (k) => existing[k] === b[k],
          ) && existing.method === method,
        );
        return;
      }
      check(!closed, "Caisse clôturée.");
      run(
        "INSERT INTO expenses(day,category,label,amount,method,actor,token) VALUES(?,?,?,?,?,?,?)",
        day,
        b.category,
        b.label,
        b.amount,
        method,
        actor,
        b.token,
      );
      log("Dépense · " + b.category + " · " + b.amount + " DH");
      return;
    }
    const pack = b.action === "pack";
    check(b.action === "pay" || pack);
    if (pack) check(!b.month || b.month === day.slice(0, 7));
    const month = b.month ?? day.slice(0, 7);
    const existing = all(
      "SELECT p.*,t.method,m.payment sale,ps.account,ps.quantity,a.unit,a.g FROM payments p LEFT JOIN tender t ON p.id=t.payment LEFT JOIN stock_moves m ON m.payment=p.id LEFT JOIN pack_sales ps ON ps.payment=p.id LEFT JOIN pack_accounts a ON a.id=ps.account WHERE token=?",
      b.token,
    )[0];
    if (existing) {
      check(!data.payments.find((p) => p.id === existing.id)?.advance);
      check(
        (pack
          ? existing.g === b.g &&
            existing.quantity === b.quantity &&
            existing.unit === (b.unit ?? "session")
          : existing.account === null && !existing.sale) &&
          existing.s === b.s &&
          existing.amount === b.amount &&
          existing.month === month &&
          existing.method === method,
        "Versement différent déjà enregistré.",
      );
      return;
    }
    check(!closed, "Caisse clôturée.");
    const account = pack ? packs.purchase(b, data) : null;
    if (pack) refresh(b.s, month);
    const bill = pack
      ? {
          base: b.amount,
          fee: b.amount,
          opening: 0,
          lines: [{ id: b.g, fee: b.amount }],
          remaining: b.amount,
        }
      : balance(b.s, month);
    check(
      b.expectedBalance === undefined || b.expectedBalance === bill.remaining,
      "Le solde a changé. Rouvrez le versement.",
    );
    check(
      b.amount <= bill.remaining,
      "Montant supérieur au solde. Vérifiez les versements.",
    );
    const id = run(
      "INSERT INTO payments VALUES(NULL,?,?,?,?)",
      b.s,
      b.amount,
      month,
      b.token,
    ).lastInsertRowid;
    run(
      "INSERT INTO tender VALUES(?,?,?,?)",
      id,
      day,
      method,
      data.students.find((s) => s.id === b.s).name,
    );
    if (pack)
      run("INSERT INTO pack_sales VALUES(?,?,?)", id, account, b.quantity);
    allocate(id, bill, data.groups, b.amount);
    run("INSERT INTO collections(payment,actor) VALUES(?,?)", id, u.id ?? null);
    log(
      (pack
        ? "Pack groupe #" +
          b.g +
          " · " +
          packAmount(b.unit, b.quantity) +
          " · reçu #"
        : "Versement #") +
        id +
        " · " +
        b.amount +
        " DH · élève #" +
        b.s +
        " · " +
        month,
    );
  }
  function price(b, data) {
    const g = data.groups.find((x) => x.id === b.g);
    const month = nextMonth(data.day.slice(0, 7));
    check(
      g && g.end.slice(0, 7) >= month && b.month === month,
      "Classe ou période indisponible.",
    );
    check(
      (g.nextFee ?? null) === b.previous,
      "Tarif modifié. Actualisez la fiche.",
    );
    check(
      Number.isInteger(b.fee) && b.fee > 0 && b.fee <= 100000,
      "Tarif mensuel invalide.",
    );
    run("INSERT OR REPLACE INTO class_prices VALUES(?,?,?)", b.g, month, b.fee);
    return (
      "Tarif · " +
      g.title +
      " " +
      g.level +
      " · " +
      month +
      " · " +
      b.fee +
      " DH"
    );
  }
  const outstanding = (month) =>
    all(billSql + " WHERE b.month=?", month).reduce(
      (n, b) => n + totals(b).remaining,
      0,
    );
  function familyBills(s) {
    return all(billSql + " WHERE b.s=? ORDER BY b.month", s)
      .map(totals)
      .filter((b) => b.remaining > 0)
      .flatMap((b) =>
        b.parts
          .filter((r) => r.remaining > 0)
          .map(({ due, remaining }) => ({ month: b.month, due, remaining })),
      );
  }
  return {
    accrue,
    refresh,
    read,
    save,
    price,
    packs,
    outstanding,
    familyBills,
    credit: (s) =>
      all(
        "SELECT coalesce(sum(p.amount-coalesce((SELECT sum(amount) FROM credit_uses u WHERE u.payment=p.id AND u.voided=0),0)),0) total FROM advances a JOIN payments p ON a.payment=p.id LEFT JOIN cancellations x ON x.payment=p.id WHERE p.s=? AND x.payment IS NULL",
        s,
      )[0].total,
    households: families.list,
  };
}
