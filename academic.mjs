import { trialSeats, seriesDates, stamp, trials } from "./scheduling.mjs";
import { validate as check } from "./staff.mjs";
import {
  roomKey,
  week,
  validDate,
  minutes,
  occurrence,
  firstCollision,
  addDays,
} from "./calendar.mjs";

function checkTime(time, duration) {
  check(
    typeof time === "string" &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(time) &&
      Number.isInteger(duration) &&
      duration >= 15 &&
      duration <= 720 &&
      minutes(time) + duration <= 1440,
    "Horaire ou durée invalide.",
  );
}
const norm = (s) => s.trim().replace(/\s+/g, " ").toLowerCase();
const digits = (s) => s.replace(/\D/g, "").replace(/^(00212|212|0)/, "");
export function academics(db, all, run) {
  db.exec(`
 CREATE TABLE IF NOT EXISTS timetable(g INTEGER PRIMARY KEY REFERENCES classes, duration INTEGER,capacity INTEGER,days TEXT,start TEXT,end TEXT);
 CREATE TABLE IF NOT EXISTS changes(g INTEGER REFERENCES classes,day TEXT,time TEXT,room TEXT,PRIMARY KEY(g,day));
 CREATE TABLE IF NOT EXISTS makeups(id INTEGER PRIMARY KEY,g INTEGER REFERENCES classes,origin TEXT,target TEXT,UNIQUE(g,target));
 CREATE TABLE IF NOT EXISTS closures(day TEXT PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS profiles(s INTEGER PRIMARY KEY REFERENCES students,guardian TEXT DEFAULT '',archived TEXT,revision INTEGER DEFAULT 0,closingFee INTEGER);
 CREATE TABLE IF NOT EXISTS memberships(s INTEGER REFERENCES students,g INTEGER REFERENCES classes,PRIMARY KEY(s,g));
 INSERT OR IGNORE INTO timetable SELECT id,60,max(30,(SELECT count(*) FROM students WHERE students.g=classes.id)),'[1,2,3,4,5,6,0]','2000-01-01','2099-12-31' FROM classes;
 INSERT OR IGNORE INTO memberships SELECT id,g FROM students WHERE id NOT IN (SELECT s FROM profiles);
 INSERT OR IGNORE INTO profiles(s) SELECT id FROM students;
 `);
  function timetable(groups, day) {
    const closures = all("SELECT day FROM closures WHERE day>=?", day).map(
      (x) => x.day,
    );
    const map = new Map(groups.map((g) => [g.id, g]));
    for (const r of all(
      "SELECT t.*,a.teacher teacherId FROM timetable t LEFT JOIN assignments a ON a.g=t.g",
    )) {
      const g = map.get(r.g);
      if (g)
        Object.assign(g, r, {
          days: JSON.parse(r.days),
          changes: {},
          count: 0,
        });
    }
    for (const c of all("SELECT * FROM changes WHERE day>=?", day)) {
      const g = map.get(c.g);
      if (g) g.changes[c.day] = { time: c.time, room: c.room };
    }
    return { closures, map };
  }
  function read(groups, teacher, day) {
    const { closures, map } = timetable(groups, day);
    const links = new Map();
    for (const { s, g } of all("SELECT * FROM memberships")) {
      if (!map.has(g)) continue;
      if (!links.has(s)) links.set(s, []);
      links.get(s).push(g);
    }
    const students = [];
    for (const s of all(
      "SELECT s.*,x.guardian,x.archived,x.revision,x.closingFee FROM students s JOIN profiles x ON s.id=x.s",
    )) {
      s.ids = links.get(s.id) || [];
      if (!s.archived) for (const id of s.ids) map.get(id).count++;
      if (teacher) {
        if (!s.archived && s.ids.length)
          students.push({ id: s.id, name: s.name, ids: s.ids });
      } else {
        students.push(s);
      }
    }
    return { closures, students };
  }
  function verifySchedule({ groups, students, closures, day }, affected) {
    for (const a of groups) {
      if (affected && !affected.includes(a.id)) continue;
      for (const b of groups) {
        if (a.id === b.id) continue;
        const sameTeacher = (x, y) =>
          (x.teacherId ?? x.teacher) === (y.teacherId ?? y.teacher);
        const shared = students.some(
          (s) => !s.archived && s.ids.includes(a.id) && s.ids.includes(b.id),
        )
          ? "Élève"
          : null;
        const collide = firstCollision(
          a,
          b,
          day,
          closures,
          (x, y) =>
            sameTeacher(x, y) || shared || roomKey(x.room) === roomKey(y.room),
        );
        if (!collide) continue;
        const reason = sameTeacher(
          occurrence(a, collide, closures),
          occurrence(b, collide, closures),
        )
          ? "Professeur"
          : shared || "Salle";
        if (reason)
          throw Error(
            reason +
              " déjà réservé(e) le " +
              collide +
              " · " +
              b.title +
              " " +
              b.level,
          );
      }
    }
  }
  function group(id, b) {
    const {
      duration = 60,
      capacity = 30,
      days = week,
      start = b.day,
      end = "2099-12-31",
    } = b;
    checkTime(b.time, duration);
    check(
      Number.isInteger(capacity) &&
        capacity >= 1 &&
        capacity <= 1000 &&
        validDate(start) &&
        start >= b.day &&
        validDate(end) &&
        end >= start,
      "Vérifiez la période et la capacité.",
    );
    check(
      Array.isArray(days) &&
        days.length &&
        new Set(days).size === days.length &&
        days.every((d) => week.includes(d)) &&
        days.some(
          (d) =>
            addDays(start, (d - new Date(start).getUTCDay() + 7) % 7) <= end,
        ),
      "Sélectionnez un jour dans la période.",
    );
    run(
      "INSERT INTO timetable VALUES(?,?,?,?,?,?)",
      id,
      duration,
      capacity,
      JSON.stringify(days),
      start,
      end,
    );
  }
  function makeups(day) {
    return all(
      "SELECT m.* FROM makeups m JOIN timetable t USING(g) WHERE t.end>=? AND (target IS NULL OR target>=?) ORDER BY origin",
      day,
      day,
    );
  }
  function batch(b, data) {
    const g = data.groups.find((x) => x.id === b.g);
    check(
      g &&
        validDate(b.date) &&
        b.date >= data.day &&
        b.target === b.date &&
        b.weeks >= 2,
      "Période invalide.",
    );
    const dates = seriesDates(data, g, b.date, b.weeks);
    check(
      typeof b.expected === "string" &&
        dates.length >= 2 &&
        dates[0] === b.date &&
        JSON.stringify(dates) === JSON.stringify(b.dates),
      "Série modifiée ou trop courte.",
    );
    for (const date of dates)
      planning(
        {
          ...b,
          action: "lesson",
          date,
          target: date,
          expected: date === b.date ? b.expected : undefined,
        },
        data,
      );
  }
  function planning(b, data) {
    const { groups, day, closures } = data;
    if (b.action === "makeup") {
      const g = groups.find((x) => x.id === b.g);
      check(
        g &&
          data.makeups.some(
            (x) =>
              x.id === b.id && x.g === b.g && x.origin === b.date && !x.target,
          ),
        "Rattrapage déjà planifié ou introuvable.",
      );
      check(
        validDate(b.target) &&
          b.target >= day &&
          b.target >= g.start &&
          b.target <= g.end &&
          !closures.includes(b.target) &&
          !occurrence(g, b.target, closures) &&
          !(b.target === day && g.version),
        "Date indisponible.",
      );
      checkTime(b.time, g.duration);
      run(
        "INSERT OR REPLACE INTO changes VALUES(?,?,?,?)",
        b.g,
        b.target,
        b.time,
        b.room,
      );
      run("UPDATE makeups SET target=? WHERE id=?", b.target, b.id);
      return;
    }
    check(validDate(b.date) && b.date >= day, "Date passée ou invalide.");
    const locked = (d, id) =>
      all("SELECT 1 FROM rolls WHERE day=? AND (? IS NULL OR g=?)", d, id, id)
        .length;
    if (b.action === "closure") {
      if (b.closed) {
        check(
          !data.leads.some(
            (l) =>
              l.trialSeat && !l.student && l.appointment.startsWith(b.date),
          ),
          "Déplacez les essais réservés avant de modifier la séance.",
        );
        check(
          !data.makeups.some((x) => x.target === b.date),
          "Déplacez le rattrapage avant de fermer le centre.",
        );
      }
      check(!locked(b.date, null), "Un appel existe déjà à cette date.");
      if (b.closed) run("INSERT OR IGNORE INTO closures VALUES(?)", b.date);
      else run("DELETE FROM closures WHERE day=?", b.date);
      return;
    }
    const g = groups.find((x) => x.id === b.g);
    check(
      g && occurrence(g, b.date, closures) && !locked(b.date, b.g),
      "Cours absent ou appel déjà enregistré.",
    );
    if (b.expected !== undefined)
      check(
        b.expected === stamp(g, b.date, closures),
        "Séance modifiée. Actualisez le planning.",
      );
    if (trials(data, b.g, b.date).length)
      check(
        b.target === b.date && b.time === occurrence(g, b.date, closures).time,
        "Déplacez les essais réservés avant de modifier la séance.",
      );
    if (b.target) {
      check(
        validDate(b.target) &&
          b.target >= day &&
          b.target >= g.start &&
          b.target <= g.end &&
          !closures.includes(b.target) &&
          !locked(b.target, b.g),
        "Date indisponible.",
      );
      check(
        b.target === b.date || !occurrence(g, b.target, closures),
        "Ce groupe a déjà cours ce jour-là.",
      );
      check(typeof b.room === "string" && b.room.trim() && b.room.length <= 40);
      checkTime(b.time, g.duration);
      run(
        "INSERT OR REPLACE INTO changes VALUES(?,?,?,?)",
        b.g,
        b.target,
        b.time,
        b.room.trim(),
      );
    }
    if (b.target !== b.date) {
      const previous = data.makeups.find(
        (x) => x.g === b.g && x.target === b.date,
      );
      if (previous)
        run(
          "UPDATE makeups SET target=? WHERE id=?",
          b.target || null,
          previous.id,
        );
      else if (!b.target)
        run("INSERT INTO makeups(g,origin) VALUES(?,?)", b.g, b.date);
      if (b.target)
        run(
          "UPDATE covers SET day=? WHERE day=? AND g=?",
          b.target,
          b.date,
          b.g,
        );
      else run("DELETE FROM covers WHERE day=? AND g=?", b.date, b.g);
    }
    if (b.target !== b.date)
      run("INSERT OR REPLACE INTO changes VALUES(?,?,NULL,NULL)", b.g, b.date);
  }
  function enroll(b, data) {
    const { groups, students, day, closures } = data;
    const old =
      b.action === "edit" ? students.find((s) => s.id === b.id) : null;
    check(
      b.action === "add" || (old && old.revision === b.revision),
      "Dossier modifié. Rouvrez la fiche.",
    );
    const ids = b.ids ?? [b.g],
      guardian = b.guardian ?? "";
    check(
      Array.isArray(ids) &&
        ids.length &&
        new Set(ids).size === ids.length &&
        ids.every((id) => groups.some((g) => g.id === id)),
      "Choisissez un ou plusieurs groupes.",
    );
    check(
      typeof b.name === "string" &&
        b.name.trim().length >= 2 &&
        b.name.length <= 80 &&
        typeof b.phone === "string" &&
        /^[+0-9 ]{0,20}$/.test(b.phone) &&
        typeof guardian === "string" &&
        guardian.length <= 80,
    );
    if (b.confirmDuplicate !== true) {
      const duplicate = students.find(
        (s) =>
          s.id !== old?.id &&
          (norm(s.name) === norm(b.name) ||
            (digits(b.phone) &&
              digits(s.phone) === digits(b.phone) &&
              (!old || digits(old.phone) !== digits(b.phone)))),
      );
      check(
        !duplicate,
        "Doublon possible · " +
          duplicate?.name +
          " #" +
          duplicate?.id +
          ". Vérifiez et confirmez le dossier.",
      );
    }
    const archive = !!b.archived;
    check(!archive || old, "Impossible d’archiver une nouvelle inscription.");
    const selected = groups.filter((g) => ids.includes(g.id));
    for (const g of groups) {
      const before = old && !old.archived && old.ids.includes(g.id);
      const after = !archive && ids.includes(g.id);
      if (before && !after)
        check(
          !Object.hasOwn(g.marks, old.id),
          "Appel déjà enregistré. Effectuez ce changement demain.",
        );
      if (after && !before)
        check(
          g.count +
            trialSeats(
              data.leads,
              g.id,
              day,
              b.action === "add" ? b.lead : undefined,
            ) <
            g.capacity && g.end >= day,
          g.title + " · groupe complet ou terminé.",
        );
    }
    if (!archive)
      for (const [i, g] of selected.entries())
        for (const other of selected.slice(i + 1)) {
          const date = firstCollision(g, other, day, closures);
          check(
            !date,
            "Conflit élève · " + g.title + " et " + other.title + " le " + date,
          );
        }
    let id;
    if (old) {
      id = old.id;
      run(
        "UPDATE students SET name=?,phone=?,g=? WHERE id=?",
        b.name.trim(),
        b.phone,
        ids[0],
        id,
      );
      run(
        "UPDATE profiles SET guardian=?,archived=?,closingFee=?,revision=revision+1 WHERE s=?",
        guardian.trim(),
        archive ? old.archived || day : null,
        archive ? (old.base ?? old.fee) : null,
        id,
      );
      run("DELETE FROM memberships WHERE s=?", id);
    } else {
      id = run(
        "INSERT INTO students VALUES(NULL,?,?,?,?)",
        b.name.trim(),
        b.phone,
        ids[0],
        day,
      ).lastInsertRowid;
      run("INSERT INTO profiles(s,guardian) VALUES(?,?)", id, guardian.trim());
    }
    for (const g of ids) run("INSERT INTO memberships VALUES(?,?)", id, g);
    if (!archive)
      for (const g of selected)
        if (!old || old.archived || !old.ids.includes(g.id)) g.count++;
    students.push({ id, name: b.name, phone: b.phone, ids });
    return id;
  }
  return {
    timetable,
    read,
    group,
    verifySchedule,
    planning,
    enroll,
    batch,
    makeups,
  };
}
