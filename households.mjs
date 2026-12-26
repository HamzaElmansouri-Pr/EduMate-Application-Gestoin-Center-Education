import { randomUUID } from "node:crypto";
import { validate as check } from "./staff.mjs";
export function households(db, all, run) {
  db.exec(`
CREATE TABLE IF NOT EXISTS households(id INTEGER PRIMARY KEY AUTOINCREMENT,members TEXT NOT NULL,active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS household_receipts(id INTEGER PRIMARY KEY,h INTEGER REFERENCES households,token TEXT UNIQUE,detail TEXT);
CREATE TABLE IF NOT EXISTS household_lines(payment INTEGER PRIMARY KEY REFERENCES payments,receipt INTEGER REFERENCES household_receipts);
`);
  function list() {
    return all(`SELECT id,members FROM households h WHERE active=1 AND NOT EXISTS(
 SELECT 1 FROM json_each(h.members) j LEFT JOIN profiles p ON p.s=json_extract(j.value,'$.s')
 WHERE p.s IS NULL OR p.archived IS NOT NULL OR p.revision<>json_extract(j.value,'$.revision')) ORDER BY id DESC`).map(
      (x) => ({ id: x.id, ids: JSON.parse(x.members).map((m) => m.s) }),
    );
  }
  function read(payments) {
    const index = new Map(payments.map((p) => [p.id, p]));
    for (const x of all("SELECT * FROM household_lines"))
      index.get(x.payment).receiptGroup = x.receipt;
    return { households: list() };
  }
  function save(u, b, data, post, log) {
    const director = u.role === "Direction";
    const person = (id) =>
      data.students.find((s) => s.id === id && !s.archived);
    const stale = "Famille modifiée. Actualisez la liste.";
    if (b.action === "linkSiblings") {
      check(
        director &&
          Array.isArray(b.members) &&
          b.members.length >= 2 &&
          b.members.length <= 12,
      );
      const used = new Set(data.households.flatMap((h) => h.ids));
      const members = b.members.map(({ s, revision }) => {
        check(
          person(s) && person(s).revision === revision && !used.has(s),
          stale,
        );
        used.add(s);
        return { s, revision };
      });
      const id = run(
        "INSERT INTO households(members) VALUES(?)",
        JSON.stringify(members),
      ).lastInsertRowid;
      log("Fratrie #" + id + " · " + members.map((m) => m.s).join(", "));
      return;
    }
    const h = data.households.find((x) => x.id === b.h);
    check(h, stale);
    if (b.action === "unlinkSiblings") {
      check(director);
      run("UPDATE households SET active=0 WHERE id=?", h.id);
      log("Dissociation famille #" + h.id);
      return;
    }
    if (b.action === "householdCheck") {
      const people = h.ids.map(person);
      check(
        people.every(
          (s) =>
            s.contact.allowed &&
            s.contact.mobile &&
            s.contact.mobile === b.mobile,
        ) &&
          JSON.stringify(
            people.map((s) => [s.id, s.contact.revision, s.outstanding]),
          ) === JSON.stringify(b.summary),
        stale,
      );
      return;
    }
    if (b.action === "siblingDiscount") {
      const bill = data.bills.find(
        (x) => x.s === b.s && x.month === data.day.slice(0, 7),
      );
      check(
        director &&
          h.ids.includes(b.s) &&
          bill?.kind === "Standard" &&
          b.value > 0 &&
          !data.closed,
        "Remise indisponible.",
      );
      post({
        action: "adjust",
        s: b.s,
        month: bill.month,
        revision: b.revision,
        kind: "Remise",
        value: b.value,
        opening: bill.opening,
        due: bill.due,
        reason: "Fratrie #" + h.id,
      });
      return;
    }
    check(
      b.action === "householdPay" &&
        typeof b.token === "string" &&
        b.token.length >= 10 &&
        b.token.length <= 128 &&
        Array.isArray(b.lines) &&
        b.lines.length &&
        data.methods.includes(b.method),
    );
    const detail = JSON.stringify([h.id, data.day, b.method, b.lines]);
    const prev = all(
      "SELECT * FROM household_receipts WHERE token=?",
      b.token,
    )[0];
    if (prev) {
      check(prev.detail === detail, "Versement différent déjà enregistré.");
      return prev.id;
    }
    const id = run(
      "INSERT INTO household_receipts(h,token,detail) VALUES(?,?,?)",
      h.id,
      b.token,
      detail,
    ).lastInsertRowid;
    const used = new Set();
    for (const { s, month, amount, expectedBalance } of b.lines) {
      const key = s + "/" + month;
      check(
        h.ids.includes(s) &&
          typeof month === "string" &&
          Number.isSafeInteger(expectedBalance) &&
          !used.has(key),
      );
      used.add(key);
      const token = randomUUID();
      post({
        action: "pay",
        s,
        month,
        amount,
        expectedBalance,
        method: b.method,
        token,
      });
      run(
        "INSERT INTO household_lines SELECT id,? FROM payments WHERE token=?",
        id,
        token,
      );
    }
    log("Reçu familial #" + id + " · famille #" + h.id);
    return id;
  }
  return { list, read, save };
}
