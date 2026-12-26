import { validDate } from "./calendar.mjs";
import { validate as check } from "./staff.mjs";

export const billingActions = [
  "subscription",
  "stopRenewal",
  "instalments",
  "advance",
  "useCredit",
  "reverseCredit",
];
const valid = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 100000000;
const delta = (a, b) =>
  (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 +
  Number(b.slice(5)) -
  Number(a.slice(5));
const stale = "Solde ou tarif modifié. Rouvrez le dossier.";
export function billing(db, all, run, families) {
  db.exec(`
CREATE TABLE IF NOT EXISTS billing_rules(s INTEGER PRIMARY KEY REFERENCES students,start TEXT,cycle INTEGER,price INTEGER,discount INTEGER,h INTEGER,untilMonth TEXT);
CREATE TABLE IF NOT EXISTS bill_details(s INTEGER,month TEXT,registration INTEGER DEFAULT 0,insurance INTEGER DEFAULT 0,discount INTEGER DEFAULT 0,cycle INTEGER DEFAULT 0,schedule TEXT,PRIMARY KEY(s,month),FOREIGN KEY(s,month) REFERENCES bills(s,month));
CREATE TABLE IF NOT EXISTS advances(payment INTEGER PRIMARY KEY REFERENCES payments);
CREATE TABLE IF NOT EXISTS credit_uses(id INTEGER PRIMARY KEY,payment INTEGER REFERENCES advances,month TEXT,amount INTEGER,day TEXT,token TEXT UNIQUE,voided INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS credit_shares(useId INTEGER REFERENCES credit_uses,g INTEGER REFERENCES classes,teacher INTEGER,amount INTEGER,PRIMARY KEY(useId,g));
`);
  function generate(s, month, base, rule, registration = 0, insurance = 0) {
    const inCycle = rule && month <= rule.untilMonth && month >= rule.start;
    const cycle = inCycle ? rule.cycle : 0;
    const charge = cycle
      ? delta(rule.start, month) % cycle === 0 && base > 0
        ? rule.price
        : 0
      : base;
    const discount =
      inCycle &&
      rule.discount &&
      families.list().some((x) => x.id === rule.h && x.ids.includes(s))
        ? Math.min(charge, rule.discount)
        : 0;
    run(
      "INSERT OR REPLACE INTO bill_details(s,month,registration,insurance,discount,cycle) VALUES(?,?,?,?,?,?)",
      s,
      month,
      registration,
      insurance,
      discount,
      cycle,
    );
    run(
      "UPDATE bills SET kind=?,value=?,reason=?,revision=revision+1 WHERE s=? AND month=?",
      cycle ? "Forfait" : discount ? "Remise" : "Standard",
      cycle ? charge - discount : discount,
      cycle ? "Abonnement" : discount ? "Fratrie #" + rule.h : "",
      s,
      month,
    );
  }
  function accrue(s, month, base) {
    const rule = all(
      "SELECT * FROM billing_rules WHERE s=? AND start<=? AND untilMonth>=?",
      s,
      month,
      month,
    )[0];
    if (rule && base > 0) generate(s, month, base, rule);
  }
  function read(students, payments) {
    const credits = all(
      "SELECT a.payment,p.s,p.amount-coalesce(sum(u.amount),0) available FROM advances a JOIN payments p ON p.id=a.payment LEFT JOIN credit_uses u ON u.payment=a.payment AND u.voided=0 GROUP BY a.payment",
    );
    const byId = new Map(payments.map((p) => [p.id, p]));
    const index = new Map(students.map((s) => [s.id, s]));
    for (const c of credits) {
      const p = byId.get(c.payment);
      p.advance = true;
      p.available = p.reason ? 0 : c.available;
      const s = index.get(c.s);
      s.credit = (s.credit || 0) + p.available;
    }
    return {
      subscriptions: all("SELECT * FROM billing_rules"),
      creditUses: all(
        "SELECT u.id,u.payment,p.s,u.month,u.amount,u.day,u.voided FROM credit_uses u JOIN payments p ON u.payment=p.id ORDER BY u.id DESC",
      ),
    };
  }
  function save(u, b, data, allocate, log, balance) {
    const { day, closed } = data;
    const month = day.slice(0, 7);
    const student = data.students.find((x) => x.id === b.s);
    check(student && !closed, "Élève introuvable ou caisse clôturée.");
    const director = u.role === "Direction";
    if (["advance", "useCredit"].includes(b.action))
      check(
        typeof b.token === "string" &&
          b.token.length >= 10 &&
          b.token.length <= 128 &&
          valid(b.amount) &&
          b.amount > 0,
      );
    if (b.action === "advance") {
      check(!student.archived && data.methods.includes(b.method));
      const old = all(
        "SELECT p.*,t.method,t.day FROM payments p JOIN advances a ON a.payment=p.id JOIN tender t ON t.payment=p.id WHERE p.token=?",
        b.token,
      )[0];
      if (old) {
        check(
          old.s === b.s &&
            old.amount === b.amount &&
            old.method === b.method &&
            old.day === day,
        );
        return;
      }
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
        b.method,
        student.name,
      );
      run(
        "INSERT INTO collections(payment,actor) VALUES(?,?)",
        id,
        u.id ?? null,
      );
      run("INSERT INTO advances VALUES(?)", id);
      log("Avance #" + id + " · " + b.amount + " DH · élève #" + b.s);
      return;
    }
    if (b.action === "reverseCredit") {
      const entry = data.creditUses.find((x) => x.id === b.id && x.s === b.s);
      check(director && entry && !entry.voided && entry.day === day);
      run("UPDATE credit_uses SET voided=1 WHERE id=?", entry.id);
      log("Annulation imputation #" + entry.id + " · élève #" + b.s);
      return;
    }
    const bill = data.bills.find((x) => x.s === b.s && x.month === b.month);
    check(bill, stale);
    if (b.action === "useCredit") {
      const p = data.payments.find(
        (x) => x.id === b.payment && x.advance && x.s === b.s && !x.reason,
      );
      check(p);
      const old = all("SELECT * FROM credit_uses WHERE token=?", b.token)[0];
      if (old) {
        check(
          old.payment === p.id &&
            old.amount === b.amount &&
            old.month === b.month,
        );
        return;
      }
      check(
        p.available === b.available &&
          bill.remaining === b.expectedBalance &&
          b.amount <= p.available &&
          b.amount <= bill.remaining,
        stale,
      );
      const id = run(
        "INSERT INTO credit_uses(payment,month,amount,day,token) VALUES(?,?,?,?,?)",
        p.id,
        b.month,
        b.amount,
        day,
        b.token,
      ).lastInsertRowid;
      allocate(p.id, bill, data.groups, b.amount, id);
      log(
        "Imputation #" +
          id +
          " · avance #" +
          p.id +
          " · " +
          b.month +
          " · " +
          b.amount +
          " DH",
      );
      return;
    }
    check(
      director &&
        !student.archived &&
        bill.revision === b.revision &&
        bill.paid === b.paid,
      stale,
    );
    const previous = data.subscriptions.find(
      (x) => x.s === b.s && x.untilMonth >= month,
    );
    const offset = previous?.cycle
      ? delta(previous.start, month) % previous.cycle
      : 0;
    if (b.action === "stopRenewal") {
      check(previous && b.month === month, stale);
      const end = new Date(month + "-01T12:00:00Z");
      end.setUTCMonth(end.getUTCMonth() + (previous.cycle || 1) - offset - 1);
      const until = end.toISOString().slice(0, 7);
      check(previous.untilMonth > until, stale);
      run("UPDATE billing_rules SET untilMonth=? WHERE s=?", until, b.s);
      run(
        "UPDATE bills SET revision=revision+1 WHERE s=? AND month=?",
        b.s,
        month,
      );
      log("Fin abonnement · élève #" + b.s + " · " + until);
      return;
    }
    if (b.action === "instalments") {
      check(Array.isArray(b.rows) && b.rows.length <= 24);
      let total = 0,
        last = "";
      for (const r of b.rows) {
        check(
          validDate(r.due) &&
            r.due > last &&
            r.due >= b.month + "-01" &&
            valid(r.amount) &&
            r.amount > 0,
          "Vérifiez les dates et les montants.",
        );
        last = r.due;
        total += r.amount;
      }
      check(
        !b.rows.length || total === bill.fee,
        "Le total doit correspondre à la facture.",
      );
      run(
        "INSERT INTO bill_details(s,month,schedule) VALUES(?,?,?) ON CONFLICT(s,month) DO UPDATE SET schedule=excluded.schedule",
        b.s,
        b.month,
        b.rows.length
          ? JSON.stringify(b.rows.map(({ due, amount }) => ({ due, amount })))
          : null,
      );
      run(
        "UPDATE bills SET revision=revision+1 WHERE s=? AND month=?",
        b.s,
        b.month,
      );
      log(
        "Échéancier · élève #" + b.s + " · " + b.month + " · " + b.rows.length,
      );
      return;
    }
    check(
      b.action === "subscription" &&
        b.month === month &&
        !bill.paid &&
        !bill.schedule &&
        (bill.kind === "Standard" || bill.cycle || bill.discount) &&
        [0, 1, 3, 12].includes(b.cycle) &&
        valid(b.price) &&
        valid(b.registration) &&
        valid(b.insurance) &&
        valid(b.discount),
      stale,
    );
    check(
      typeof b.untilMonth === "string" &&
        validDate(b.untilMonth + "-01") &&
        b.untilMonth >= month &&
        delta(month, b.untilMonth) <= 119,
    );
    check(
      !offset && (!b.cycle || (delta(month, b.untilMonth) + 1) % b.cycle === 0),
      "Choisissez des cycles complets.",
    );
    check(!b.cycle || (bill.base > 0 && b.price > 0), "Tarif invalide.");
    check(
      !b.discount ||
        (b.discount <= (b.cycle ? b.price : bill.base) &&
          data.households.some((x) => x.id === b.h && x.ids.includes(b.s))),
      "Vérifiez la remise fratrie.",
    );
    run("DELETE FROM billing_rules WHERE s=?", b.s);
    const rule = {
      start: month,
      cycle: b.cycle,
      price: b.price,
      discount: b.discount,
      h: b.h,
      untilMonth: b.untilMonth,
    };
    if (b.cycle || b.discount)
      run(
        "INSERT INTO billing_rules VALUES(?,?,?,?,?,?,?)",
        b.s,
        month,
        b.cycle,
        b.price,
        b.discount,
        b.discount ? b.h : null,
        b.untilMonth,
      );
    generate(b.s, month, bill.base, rule, b.registration, b.insurance);
    log(
      "Facturation · élève #" +
        b.s +
        " · " +
        month +
        " · " +
        balance(b.s, month).fee +
        " DH · cycle " +
        b.cycle +
        " · fin " +
        b.untilMonth,
    );
  }
  return { read, save, accrue };
}
