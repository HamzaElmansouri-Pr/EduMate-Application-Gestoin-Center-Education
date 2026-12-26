import { validate as check } from "./staff.mjs";
import {
  validDate,
  minutes,
  occurrence,
  firstCollision,
  overlap,
} from "./calendar.mjs";

export function planning(db, all, run, staff) {
  db.exec(`
 CREATE TABLE IF NOT EXISTS covers(g INTEGER REFERENCES classes,day TEXT,teacher INTEGER REFERENCES staff,PRIMARY KEY(g,day));
 CREATE TABLE IF NOT EXISTS blocks(id INTEGER PRIMARY KEY,teacher INTEGER REFERENCES staff,start TEXT,end TEXT,time TEXT,duration INTEGER,days TEXT,kind TEXT);
 `);
  function read(groups, since, day, self, closures) {
    const map = new Map(groups.map((g) => [g.id, g]));
    for (const row of all(
      "SELECT c.g,c.day,c.teacher teacherId,s.name teacher FROM covers c JOIN staff s ON s.id=c.teacher WHERE c.day>=?",
      since,
    )) {
      const g = map.get(row.g);
      if (g)
        (g.covers ??= {})[row.day] = {
          teacherId: row.teacherId,
          teacher: row.teacher,
        };
    }
    if (self !== null) {
      for (let i = groups.length - 1; i >= 0; i--) {
        const g = groups[i];
        if (g.teacherId !== self) {
          const slot = occurrence(g, day, closures);
          if (slot?.teacherId !== self) {
            groups.splice(i, 1);
            continue;
          }
          Object.assign(g, {
            temporary: true,
            start: day,
            end: day,
            changes: { [day]: { time: slot.time, room: slot.room } },
            covers: { [day]: g.covers[day] },
          });
        } else
          for (const date of Object.keys(g.covers || {}))
            g.changes[date] = { time: null, room: null };
      }
    }
  }
  function blocks(day) {
    return all(
      "SELECT * FROM blocks WHERE end>=? ORDER BY start,time",
      day,
    ).map((b) => ({ ...b, days: JSON.parse(b.days), changes: {} }));
  }
  function verify(data, affected) {
    for (const b of data.blocks)
      for (const g of data.groups) {
        if (affected && !affected.includes(g.id)) continue;
        const date = firstCollision(
          g,
          b,
          data.day,
          data.closures,
          (x) => x.teacherId === b.teacher,
        );
        check(
          !date,
          "Indisponibilité · " +
            g.title +
            " " +
            g.level +
            " · " +
            date +
            ". Déplacez, remplacez ou annulez cette séance.",
        );
      }
  }
  function validateBlock(b, day) {
    check(
      validDate(b.start) &&
        validDate(b.end) &&
        b.start >= day &&
        b.start <= b.end &&
        ["Congé", "Indisponibilité"].includes(b.kind),
      "Période invalide.",
    );
    const clock = (t) =>
      typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
    const days = b.days;
    check(
      clock(b.time) &&
        (clock(b.until) || b.until === "24:00") &&
        b.time < b.until &&
        Array.isArray(days) &&
        days.length > 0 &&
        days.length <= 7 &&
        days.every((w) => Number.isInteger(w) && w >= 0 && w <= 6) &&
        days.some(
          (w) =>
            Date.parse(b.start) +
              ((w - new Date(b.start).getUTCDay() + 7) % 7) * 86400000 <=
            Date.parse(b.end),
        ),
      "Vérifiez les jours et les heures.",
    );
    const block = {
      start: b.start,
      end: b.end,
      time: b.time,
      days,
      duration: minutes(b.until) - minutes(b.time),
      changes: {},
    };
    return block;
  }
  function save(u, b, data) {
    check(u.role === "Direction", "Accès réservé à la direction.");
    const log = (msg) => {
      if (u.id) staff.record(u.id, msg);
    };
    if (b.action === "removeBlock") {
      check(
        data.blocks.some((x) => x.id === b.id),
        "Indisponibilité introuvable.",
      );
      run(
        "UPDATE leave_requests SET status='removed',blockId=NULL,reviewer=?,reviewed=? WHERE blockId=? AND status='approved'",
        u.name || u.role,
        data.day,
        b.id,
      );
      run("DELETE FROM blocks WHERE id=?", b.id);
      log("Disponibilité rétablie #" + b.id);
      return;
    }
    const person = data.team.find((t) => t.id === b.teacher && t.enabled);
    check(person, "Professeur indisponible.");
    if (b.action === "cover") {
      const g = data.groups.find((x) => x.id === b.g);
      const slot =
        g &&
        validDate(b.date) &&
        b.date >= data.day &&
        occurrence(g, b.date, data.closures);
      check(
        slot &&
          slot.teacherId === b.previous &&
          slot.time === b.time &&
          !all("SELECT 1 FROM rolls WHERE day=? AND g=?", b.date, b.g).length,
        "Séance modifiée ou appel déjà enregistré.",
      );
      run("DELETE FROM covers WHERE g=? AND day=?", g.id, b.date);
      if (person.id !== g.teacherId)
        run("INSERT INTO covers VALUES(?,?,?)", g.id, b.date, person.id);
      log("Affectation · " + person.name + " · #" + g.id + " · " + b.date);
      return;
    }
    const block = validateBlock(b, data.day);
    const { days } = block;
    check(
      !data.blocks.some(
        (x) =>
          x.teacher === b.teacher && firstCollision(x, block, data.day, []),
      ),
      "Indisponibilité déjà enregistrée sur ce créneau.",
    );
    check(
      !all(
        "SELECT day,time,duration FROM taught WHERE teacher=? AND day BETWEEN ? AND ?",
        b.teacher,
        b.start,
        b.end,
      ).some(
        (x) => days.includes(new Date(x.day).getUTCDay()) && overlap(block, x),
      ),
      "Heures déjà confirmées sur ce créneau.",
    );
    const inserted = run(
      "INSERT INTO blocks(teacher,start,end,time,duration,days,kind) VALUES(?,?,?,?,?,?,?)",
      b.teacher,
      b.start,
      b.end,
      b.time,
      block.duration,
      JSON.stringify(days),
      b.kind,
    );
    log(b.kind + " · " + person.name + " · " + b.start + " – " + b.end);
    return inserted.lastInsertRowid;
  }
  return { read, blocks, save, verify, validateBlock };
}
