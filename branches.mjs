import { validate as check } from "./staff.mjs";

// Application-owned SQL only. Values stay bound separately. Generate the local
// identifier map from the same schema used for the original (unprefixed) site.
export function branchStore(db, id) {
  check(Number.isSafeInteger(id) && id > 0);
  const objects = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type IN ('table','index') AND sql IS NOT NULL",
    )
    .all()
    .map((x) => x.name)
    .filter(
      (k) =>
        !/^site\d+_|^sqlite_/.test(k) &&
        !["staff", "recovery", "branches", "transfers"].includes(k),
    );
  const names = new Set(objects);
  const cache = new Map();
  function local(sql) {
    if (!cache.has(sql)) {
      const mapped = sql.replace(
        /'(?:''|[^'])*'|[a-zA-Z_][a-zA-Z_0-9]*/g,
        (k) => (names.has(k) ? "site" + id + "_" + k : k),
      );
      cache.set(sql, mapped);
    }
    return cache.get(sql);
  }
  return {
    exec: (sql) => db.exec(local(sql)),
    prepare: (sql) => db.prepare(local(sql)),
  };
}

export function network(db, all, run, openSite, primary, clock) {
  db.exec(`
 CREATE TABLE IF NOT EXISTS branches(id INTEGER PRIMARY KEY,name TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS transfers(id INTEGER PRIMARY KEY,origin INTEGER,destination INTEGER,oldId INTEGER,newId INTEGER,day TEXT,student TEXT,actor TEXT,UNIQUE(origin,oldId));
 `);
  const sites = new Map([[0, primary]]);
  const list = () => [
    { id: 0, name: all("SELECT name FROM centre")[0]?.name || "Centre Atlas" },
    ...all("SELECT * FROM branches ORDER BY id"),
  ];
  for (const b of list().slice(1))
    sites.set(b.id, openSite(branchStore(db, b.id), b.id));
  function site(id) {
    const s = sites.get(id);
    check(s, "Site inconnu.");
    return s;
  }
  function create(u, b) {
    check(
      u.role === "Direction" &&
        typeof b.name === "string" &&
        b.name.trim().length >= 2 &&
        b.name.length <= 80,
      "Nom de site invalide.",
    );
    const name = b.name.trim();
    check(
      !list().some((x) => x.name.toLowerCase() === name.toLowerCase()),
      "Nom de site déjà utilisé.",
    );
    const id = run(
      "INSERT INTO branches(name) VALUES(?)",
      name,
    ).lastInsertRowid;
    const local = openSite(branchStore(db, id), id);
    local.run("INSERT INTO centre VALUES(?)", name);
    primary.staff.record(u.id ?? 1, "Création du site · " + name);
    return { id, local };
  }
  function report(u, month) {
    check(
      u.role === "Direction" &&
        typeof month === "string" &&
        /^20\d\d-(0[1-9]|1[0-2])$/.test(month) &&
        month <= clock().slice(0, 7),
      "Période ou accès invalide.",
    );
    const rows = list().map((x) => {
      const local = site(x.id);
      local.accounts.accrue(clock());
      const one = (sql, ...args) => local.all(sql, ...args)[0].n;
      const income = one(
        "SELECT coalesce(sum(p.amount),0) n FROM payments p JOIN tender t ON t.payment=p.id LEFT JOIN cancellations c ON c.payment=p.id WHERE c.payment IS NULL AND substr(t.day,1,7)=?",
        month,
      );
      const spent = one(
        "SELECT coalesce(sum(e.amount),0) n FROM expenses e LEFT JOIN expense_voids v ON v.expense=e.id WHERE v.expense IS NULL AND substr(e.day,1,7)=?",
        month,
      );
      const active = one(
        "SELECT count(*) n FROM profiles WHERE archived IS NULL",
      );
      const groups = local.all(
        "SELECT c.id,c.title,c.level,c.time,t.capacity,t.start,t.end,coalesce((SELECT fee FROM class_prices WHERE g=c.id AND month<=? ORDER BY month DESC LIMIT 1),c.fee) fee,(SELECT count(*) FROM memberships m JOIN profiles p ON p.s=m.s WHERE m.g=c.id AND p.archived IS NULL) occupied FROM classes c JOIN timetable t ON t.g=c.id WHERE t.end>=? ORDER BY c.title,c.level",
        clock().slice(0, 7),
        clock(),
      );
      return {
        ...x,
        income,
        spent,
        active,
        groups,
        outstanding: local.accounts.outstanding(month),
      };
    });
    return {
      rows,
      month,
      history: all("SELECT * FROM transfers ORDER BY id DESC LIMIT 100"),
    };
  }
  function transfer(u, origin, b) {
    check(
      u.role === "Direction" &&
        b.day === clock() &&
        b.destination !== origin &&
        b.confirm === true,
      "Vérifiez le transfert.",
    );
    const source = site(origin),
      target = site(b.destination);
    target.accounts.accrue(b.day);
    const from = source.state(u),
      to = target.state(u);
    const student = from.students.find(
      (s) => s.id === b.s && !s.archived && s.revision === b.revision,
    );
    check(
      student &&
        !all("SELECT 1 FROM transfers WHERE origin=? AND oldId=?", origin, b.s)
          .length,
      "Dossier déjà transféré ou modifié.",
    );
    const group = to.groups.find((g) => g.id === b.g);
    check(
      group && group.fee === b.fee && group.end >= b.day,
      "Classe ou tarif modifié.",
    );
    check(
      !from.groups.some((g) => g.arrivals.includes(b.s)),
      "Une entrée a été enregistrée aujourd’hui. Réessayez demain.",
    );
    source.save(u, {
      day: b.day,
      action: "edit",
      id: b.s,
      name: student.name,
      guardian: student.guardian,
      phone: student.phone,
      revision: student.revision,
      ids: student.ids,
      archived: true,
      confirmDuplicate: true,
    });
    target.save(u, {
      day: b.day,
      action: "add",
      name: student.name,
      guardian: student.guardian,
      phone: student.phone,
      ids: [b.g],
      confirmDuplicate: b.confirmDuplicate === true,
    });
    const newId = target.all("SELECT max(id) id FROM students")[0].id;
    const bill = target
      .state(u)
      .bills.find((x) => x.s === newId && x.month === b.day.slice(0, 7));
    target.save(u, {
      day: b.day,
      action: "adjust",
      s: newId,
      month: bill.month,
      revision: bill.revision,
      kind: "Pause",
      value: 0,
      opening: 0,
      due: bill.due,
      reason: "Transfert · mois conservé au site de départ",
    });
    run(
      "INSERT INTO transfers(origin,destination,oldId,newId,day,student,actor) VALUES(?,?,?,?,?,?,?)",
      origin,
      b.destination,
      b.s,
      newId,
      b.day,
      student.name,
      u.name || u.role,
    );
  }
  return {
    site,
    create,
    register: ({ id, local }) => sites.set(id, local),
    report,
    transfer,
    list,
  };
}
