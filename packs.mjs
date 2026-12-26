import { validate as check } from "./staff.mjs";

export function prepaidPacks(db, all, run) {
  db.exec(`
 CREATE TABLE IF NOT EXISTS pack_offers(g INTEGER PRIMARY KEY REFERENCES classes,quantity INTEGER NOT NULL,price INTEGER NOT NULL,revision INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS pack_accounts(id INTEGER PRIMARY KEY,s INTEGER REFERENCES students,g INTEGER REFERENCES classes,started TEXT NOT NULL,ended TEXT);
 CREATE UNIQUE INDEX IF NOT EXISTS active_pack ON pack_accounts(s,g) WHERE ended IS NULL;
 CREATE TABLE IF NOT EXISTS pack_sales(payment INTEGER PRIMARY KEY REFERENCES payments,account INTEGER REFERENCES pack_accounts,quantity INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS pack_usage(account INTEGER REFERENCES pack_accounts,day TEXT NOT NULL,PRIMARY KEY(account,day));
 `);
  for (const table of ["pack_offers", "pack_accounts"]) {
    if (!all("PRAGMA table_info(" + table + ")").some((c) => c.name === "unit"))
      run(
        "ALTER TABLE " +
          table +
          " ADD COLUMN unit TEXT NOT NULL DEFAULT 'session' CHECK(unit IN ('session','minute'))",
      );
  }
  db.exec(
    "CREATE INDEX IF NOT EXISTS pack_sales_by_account ON pack_sales(account)",
  );
  function read() {
    const offers = all("SELECT * FROM pack_offers");
    const balances = all(`SELECT a.*,t.duration,
 (SELECT sum(ps.quantity) FROM pack_sales ps LEFT JOIN cancellations c ON c.payment=ps.payment WHERE ps.account=a.id AND c.payment IS NULL) bought
 FROM pack_accounts a JOIN timetable t ON t.g=a.g WHERE a.ended IS NULL`).map(
      (a) => ({ ...a, used: 0, left: a.bought, pending: 0, usage: [] }),
    );
    const index = new Map(balances.map((a) => [a.id, a]));
    // A roll reserves the planned time until the actual teaching record is confirmed.
    for (const row of all(
      `SELECT u.account,u.day,h.duration FROM pack_usage u JOIN pack_accounts a ON a.id=u.account LEFT JOIN taught h ON h.g=a.g AND h.day=u.day WHERE a.ended IS NULL ORDER BY u.day DESC`,
    )) {
      const a = index.get(row.account);
      const pending = a.unit === "minute" && row.duration == null;
      const amount = a.unit === "minute" ? (row.duration ?? a.duration) : 1;
      if (pending) a.pending++;
      a.used += amount;
      a.left -= amount;
      a.usage.push({ day: row.day, amount, pending });
    }
    return { offers, balances };
  }
  function offer(b, data) {
    const unit = b.unit ?? "session";
    check(["minute", "session"].includes(unit), "Unité invalide.");
    check(
      !data.balances.some((a) => a.g === b.g && a.unit !== unit),
      "Des packs actifs utilisent déjà une autre unité dans cette classe.",
    );
    check(
      data.groups.some((g) => g.id === b.g && g.end >= data.day) &&
        Number.isInteger(b.quantity) &&
        b.quantity >= 1 &&
        (unit === "minute"
          ? b.quantity <= 30000 && b.quantity % 60 === 0
          : b.quantity <= 500) &&
        Number.isInteger(b.price) &&
        b.price >= 1 &&
        b.price <= 1000000,
      "Vérifiez la classe, le nombre de séances et le tarif.",
    );
    const previous = data.offers.find((o) => o.g === b.g);
    check(
      b.revision === (previous?.revision ?? 0),
      "Offre modifiée. Rouvrez la classe.",
    );
    run(
      "INSERT OR REPLACE INTO pack_offers(g,quantity,price,revision,unit) VALUES(?,?,?,?,?)",
      b.g,
      b.quantity,
      b.price,
      b.revision + 1,
      unit,
    );
  }
  function purchase(b, data) {
    const { day } = data;
    const group = data.groups.find((g) => g.id === b.g);
    const student = data.students.find((s) => s.id === b.s);
    const offer = data.offers.find((o) => o.g === b.g);
    const account = data.balances.find((a) => a.s === b.s && a.g === b.g);
    check(
      student &&
        !student.archived &&
        student.ids.includes(b.g) &&
        group &&
        group.end >= day,
      "Inscription inactive.",
    );
    check(
      offer &&
        offer.unit === (b.unit ?? "session") &&
        offer.price === b.amount &&
        offer.revision === b.revision &&
        offer.quantity === b.quantity,
      "Offre modifiée. Rouvrez le pack.",
    );
    check(
      (account?.id ?? null) === b.account &&
        (account?.bought ?? 0) === b.bought,
      "Pack modifié. Rouvrez le dossier.",
    );
    if (account) return account.id;
    const month = day.slice(0, 7);
    const bill = data.bills.find((x) => x.s === b.s && x.month === month);
    check(
      bill && bill.kind === "Standard" && !bill.paid,
      "Passage au pack possible avant le premier paiement mensuel, au tarif standard.",
    );
    check(
      !all(
        "SELECT 1 FROM rolls WHERE g=? AND day>=? AND day<? AND json_extract(marks,?) IN ('P','R') LIMIT 1",
        b.g,
        month + "-01",
        day,
        '$."' + b.s + '"',
      ).length,
      "Des séances du mois ont déjà été suivies. Passez au pack le mois prochain.",
    );
    check(
      !all(
        "SELECT 1 FROM pack_accounts WHERE s=? AND g=? AND ended>=? AND EXISTS(SELECT 1 FROM pack_usage WHERE account=pack_accounts.id)",
        b.s,
        b.g,
        month + "-01",
      ).length,
      "Un pack a déjà été clôturé ce mois-ci.",
    );
    const id = run(
      "INSERT INTO pack_accounts(s,g,started,unit) VALUES(?,?,?,?)",
      b.s,
      b.g,
      day,
      offer.unit,
    ).lastInsertRowid;
    if (["P", "R"].includes(group.marks[b.s]))
      run("INSERT INTO pack_usage VALUES(?,?)", id, day);
    return id;
  }
  function roll(day, g, marks) {
    // A replacement roll is authoritative for this day, including corrected absences.
    run(
      "DELETE FROM pack_usage WHERE day=? AND account IN (SELECT id FROM pack_accounts WHERE g=? AND ended IS NULL)",
      day,
      g,
    );
    run(
      `INSERT INTO pack_usage SELECT id,? FROM pack_accounts WHERE g=? AND ended IS NULL AND started<=? AND json_extract(?, '$."' || s || '"') IN ('P','R')`,
      day,
      g,
      day,
      JSON.stringify(marks),
    );
  }
  function withdraw(entry, data) {
    if (entry.action !== "edit") return;
    for (const a of data.balances.filter((a) => a.s === entry.id)) {
      if (!entry.archived && (entry.ids ?? [entry.g]).includes(a.g)) continue;
      check(
        !a.pending && a.left === 0,
        "Confirmez les heures et soldez le pack avant de retirer cette classe.",
      );
      run("UPDATE pack_accounts SET ended=? WHERE id=?", data.day, a.id);
    }
  }
  function cancel(payment, data) {
    if (!payment.packId) return false;
    const a = data.balances.find((x) => x.id === payment.packId);
    check(
      a && a.left >= payment.quantity,
      "Des séances de ce pack sont déjà utilisées.",
    );
    if (a.bought !== payment.quantity) return false;
    run("UPDATE pack_accounts SET ended=? WHERE id=?", data.day, a.id);
    return true;
  }
  return { read, offer, purchase, roll, withdraw, cancel };
}
