import { createHash } from "node:crypto";
import { validate as check } from "./staff.mjs";

export function bank(db, all, run, record) {
  db.exec(
    `CREATE TABLE IF NOT EXISTS bank_checks(id INTEGER PRIMARY KEY,month TEXT,method TEXT,signature TEXT,income INTEGER,spent INTEGER,credit INTEGER,debit INTEGER,reason TEXT,actor TEXT,stamp TEXT DEFAULT CURRENT_TIMESTAMP);`,
  );
  function read(data) {
    const streams = new Map();
    for (const month of data.periods)
      for (const method of data.methods) {
        if (method === "Espèces") continue;
        streams.set(month + method, {
          month,
          method,
          income: 0,
          spent: 0,
          last: 0,
          hash: createHash("sha256"),
        });
      }
    for (const [key, entries] of [
      ["income", data.payments],
      ["spent", data.expenses],
    ]) {
      for (const x of entries) {
        const item = streams.get(x.day?.slice(0, 7) + x.method);
        if (!item || x.reason) continue;
        item[key] += x.amount;
        item.hash.update(JSON.stringify([key, x.id, x.day, x.amount]));
      }
    }
    for (const x of streams.values()) {
      x.signature = x.hash.digest("hex");
      delete x.hash;
    }
    const bankChecks = all("SELECT * FROM bank_checks ORDER BY id DESC");
    for (const b of bankChecks) {
      const item = streams.get(b.month + b.method);
      b.status =
        !item || item.last
          ? "Historique"
          : item.signature !== b.signature
            ? "À revoir"
            : b.credit !== item.income * 100 || b.debit !== item.spent * 100
              ? "Écart"
              : "Conforme";
      if (item && !item.last) item.last = b.id;
    }
    return { bankChecks, streams: [...streams.values()] };
  }
  function save(u, b, data) {
    check(u.role === "Direction", "Accès réservé à la direction.");
    const x = data.streams.find(
      (y) => y.month === b.month && y.method === b.method,
    );
    check(
      x && x.signature === b.signature && x.last === b.last,
      "Mouvements modifiés. Rouvrez le rapprochement.",
    );
    check(
      [b.credit, b.debit].every(
        (n) => Number.isSafeInteger(n) && n >= 0 && n <= 1e12,
      ),
      "Montant invalide.",
    );
    const gap = x.income * 100 !== b.credit || x.spent * 100 !== b.debit;
    check(
      typeof b.reason === "string" &&
        b.reason.length <= 200 &&
        (!gap || b.reason.trim().length >= 2),
      "Justifiez chaque écart.",
    );
    run(
      "INSERT INTO bank_checks(month,method,signature,income,spent,credit,debit,reason,actor) VALUES(?,?,?,?,?,?,?,?,?)",
      x.month,
      x.method,
      x.signature,
      x.income,
      x.spent,
      b.credit,
      b.debit,
      b.reason.trim(),
      u.name || u.role,
    );
    if (u.id)
      record(
        u.id,
        "Rapprochement · " +
          x.month +
          " · " +
          x.method +
          (gap ? " · écart" : ""),
      );
  }
  return { read, save };
}
