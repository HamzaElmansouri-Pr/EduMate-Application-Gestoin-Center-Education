import { validate as check } from "./staff.mjs";
import { validDate, occurrence } from "./calendar.mjs";

export function school(db, all, run, staff) {
  db.exec(`
 CREATE TABLE IF NOT EXISTS school_years(id INTEGER PRIMARY KEY,label TEXT UNIQUE,start TEXT,split TEXT,end TEXT);
 CREATE TABLE IF NOT EXISTS promotions(id INTEGER PRIMARY KEY,s INTEGER REFERENCES students,origin INTEGER REFERENCES classes,destination INTEGER REFERENCES classes,yearId INTEGER REFERENCES school_years,day TEXT,actor TEXT,fee INTEGER,UNIQUE(s,origin,yearId));
 `);
  const columns = all("PRAGMA table_info(assessments)").map((x) => x.name);
  if (!columns.includes("weight"))
    db.exec(
      "ALTER TABLE assessments ADD COLUMN weight INTEGER NOT NULL DEFAULT 1",
    );
  if (!columns.includes("scheduled"))
    db.exec(
      "ALTER TABLE assessments ADD COLUMN scheduled INTEGER NOT NULL DEFAULT 0",
    );
  function read(teacher) {
    return {
      years: all("SELECT * FROM school_years ORDER BY start DESC"),
      ...(!teacher
        ? { promotions: all("SELECT * FROM promotions ORDER BY id DESC") }
        : {}),
    };
  }
  function save(u, b, data, enroll) {
    const { day, groups, students, years } = data;
    const log = (label) => {
      if (u.id) staff.record(u.id, label);
    };
    if (b.action === "exam" || b.action === "cancelExam") {
      const g = groups.find((x) => x.id === b.g && !x.temporary);
      check(g && ["Direction", "Professeur"].includes(u.role), "Accès refusé.");
      if (b.action === "cancelExam") {
        const old = all(
          "SELECT version,scheduled,scores FROM assessments WHERE id=? AND g=? AND scheduled=1",
          b.id,
          g.id,
        )[0];
        check(
          old?.scheduled &&
            old.version === b.version &&
            !Object.keys(JSON.parse(old.scores)).length,
          "Examen modifié ou déjà noté.",
        );
        run(
          "UPDATE assessments SET scheduled=-1,version=version+1 WHERE id=?",
          b.id,
        );
        log("Examen annulé · #" + b.id);
        return;
      }
      check(
        validDate(b.date) &&
          b.date >= day &&
          years.some((y) => y.start <= b.date && b.date <= y.end) &&
          occurrence(g, b.date, data.closures),
        "Choisissez une séance prévue dans une année scolaire.",
      );
      check(
        typeof b.title === "string" &&
          b.title.trim().length >= 2 &&
          b.title.length <= 160 &&
          Number.isInteger(b.weight) &&
          b.weight >= 1 &&
          b.weight <= 100,
        "Titre ou coefficient invalide.",
      );
      check(
        !data.grades.some(
          (a) => a.g === g.id && a.scheduled && a.day === b.date,
        ),
        "Un examen est déjà prévu pour cette séance.",
      );
      run(
        "INSERT INTO assessments(day,g,title,weight,scheduled,scores,actor) VALUES(?,?,?,?,1,'{}',?)",
        b.date,
        b.g,
        b.title.trim(),
        b.weight,
        u.name || u.role,
      );
      log("Examen · " + b.date + " · " + b.title.trim());
      return;
    }
    check(u.role === "Direction", "Accès réservé à la direction.");
    if (b.action === "schoolYear") {
      check(
        [b.start, b.split, b.end].every(validDate) &&
          b.start < b.split &&
          b.split <= b.end &&
          Date.parse(b.end) - Date.parse(b.start) <= 365 * 86400000,
        "Dates de l’année invalides.",
      );
      check(
        typeof b.label === "string" &&
          b.label.trim().length >= 2 &&
          b.label.length <= 60,
        "Nom de l’année invalide.",
      );
      check(
        !years.some(
          (y) =>
            y.label === b.label.trim() ||
            (y.start <= b.end && y.end >= b.start),
        ),
        "Année existante ou dates superposées.",
      );
      run(
        "INSERT INTO school_years(label,start,split,end) VALUES(?,?,?,?)",
        b.label.trim(),
        b.start,
        b.split,
        b.end,
      );
      log("Année scolaire · " + b.label.trim());
      return;
    }
    const year = years.find(
      (x) => x.id === b.yearId && x.start <= day && day <= x.end,
    );
    const source = groups.find((g) => g.id === b.origin);
    const target = groups.find((g) => g.id === b.destination);
    const prior = year && years.find((y) => y.end < year.start);
    check(
      year &&
        prior &&
        prior.id === b.previousId &&
        source &&
        target &&
        source.id !== target.id &&
        source.start <= prior.end &&
        source.end >= prior.start &&
        target.end >= day &&
        target.start <= day &&
        target.fee === b.fee,
      "Vérifiez les années, les groupes et le tarif.",
    );
    check(
      b.confirm === true &&
        Array.isArray(b.rows) &&
        b.rows.length > 0 &&
        b.rows.length <= 100 &&
        new Set(b.rows.map((r) => r.s)).size === b.rows.length &&
        target.count + b.rows.length <= target.capacity,
      "Vérifiez la sélection et les places disponibles.",
    );
    for (const r of b.rows) {
      const s = students.find((x) => x.id === r.s);
      check(
        s &&
          !s.archived &&
          s.joined <= prior.end &&
          s.ids.includes(source.id) &&
          !s.ids.includes(target.id) &&
          s.revision === r.revision &&
          !data.promotions.some(
            (p) =>
              p.s === s.id && p.origin === source.id && p.yearId === year.id,
          ),
        "Inscription modifiée. Rouvrez la liste.",
      );
      const bill = data.bills.find(
        (x) => x.s === s.id && x.month === day.slice(0, 7),
      );
      check(
        !bill ||
          (!bill.paid &&
            bill.kind === "Standard" &&
            !bill.opening &&
            !bill.reason),
        "Échéance du mois déjà réglée ou ajustée · " + s.name,
      );
      check(
        !Object.hasOwn(target.marks, s.id) && !target.version,
        "Appel déjà effectué dans le groupe de destination.",
      );
      enroll({
        action: "edit",
        id: s.id,
        name: s.name,
        phone: s.phone,
        guardian: s.guardian,
        revision: s.revision,
        confirmDuplicate: true,
        ids: s.ids.map((id) => (id === source.id ? target.id : id)),
      });
      run(
        "INSERT INTO promotions(s,origin,destination,yearId,day,actor,fee) VALUES(?,?,?,?,?,?,?)",
        s.id,
        source.id,
        target.id,
        year.id,
        day,
        u.name || u.role,
        target.fee,
      );
    }
    log(
      "Réinscriptions · " +
        year.label +
        " · #" +
        source.id +
        " → #" +
        target.id +
        " · " +
        b.rows.length,
    );
  }
  function guardSchedule(b) {
    const changed = b.action === "lesson" && b.target !== b.date;
    if (changed || (b.action === "closure" && b.closed))
      check(
        !all(
          "SELECT 1 FROM assessments WHERE scheduled=1 AND day=? AND (? IS NULL OR g=?)",
          b.date,
          changed ? b.g : null,
          changed ? b.g : null,
        ).length,
        "Un examen est prévu. Retirez-le avant de déplacer ou fermer la séance.",
      );
  }
  return { read, save, guardSchedule };
}
