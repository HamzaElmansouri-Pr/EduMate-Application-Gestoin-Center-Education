import { validate as check } from "./staff.mjs";
import { validDate, firstCollision, minutes } from "./calendar.mjs";

export const portalActions = [
  "requestLeave",
  "decideLeave",
  "withdrawLeave",
  "journal",
];
export function teacherPortal(db, all, run, planner, staff, demo) {
  db.exec(`
 CREATE TABLE IF NOT EXISTS leave_requests(id INTEGER PRIMARY KEY,teacher INTEGER REFERENCES staff,kind TEXT,start TEXT,end TEXT,time TEXT,until TEXT,days TEXT,note TEXT,submitted TEXT,status TEXT,decision TEXT,reviewer TEXT,reviewed TEXT,blockId INTEGER);
 CREATE TABLE IF NOT EXISTS journals(g INTEGER REFERENCES classes,day TEXT,topic TEXT,homework TEXT,due TEXT,done TEXT,published INTEGER,revision INTEGER,actor TEXT,PRIMARY KEY(g,day));
 `);
  const self = (u) => (demo ? -1 : u.id);
  const canWrite = (u, l) =>
    u.role === "Direction" ||
    (u.role === "Professeur" && (l.confirmed ?? l.assigned) === self(u));
  function read(u, data) {
    if (u.role === "Secrétariat") return {};
    const director = u.role === "Direction";
    const requests = all(
      "SELECT * FROM leave_requests WHERE ? OR teacher=? ORDER BY status='pending' DESC,id DESC",
      Number(director),
      self(u),
    ).map((r) => ({ ...r, days: JSON.parse(r.days) }));
    const byLesson = new Map(
      data.lessons
        .filter((l) => canWrite(u, l))
        .map((l) => [l.g + "/" + l.date, l]),
    );

    const journals = all("SELECT * FROM journals ORDER BY day DESC")
      .filter((j) => byLesson.has(j.g + "/" + j.day))
      .map((j) => ({
        ...j,
        done: JSON.parse(j.done).filter((id) =>
          byLesson.get(j.g + "/" + j.day).journalRoster.includes(id),
        ),
      }));
    return { requests, journals };
  }
  function save(u, b, data) {
    const { day } = data,
      actor = u.name || u.role;
    const log = (label) => {
      if (!demo) staff.record(u.id, label);
    };
    if (b.action === "journal") {
      const l = data.lessons.find((l) => l.g === b.g && l.date === b.date);
      check(l && canWrite(u, l) && l.date <= day, "Séance non autorisée.");
      const old = data.journals.find((j) => j.g === b.g && j.day === b.date);
      check(
        b.revision === (old?.revision ?? 0),
        "Cahier modifié. Rouvrez la séance.",
      );
      check(
        typeof b.topic === "string" &&
          b.topic.trim() &&
          b.topic.length <= 1200 &&
          typeof b.homework === "string" &&
          b.homework.length <= 1200 &&
          typeof b.published === "boolean",
        "Vérifiez le contenu du cours.",
      );
      const homework = b.homework.trim();
      check(
        homework ? validDate(b.due) && b.due >= l.date : !b.due,
        "Vérifiez la date de remise.",
      );
      check(
        Array.isArray(b.done) &&
          new Set(b.done).size === b.done.length &&
          b.done.every((id) => l.journalRoster.includes(id)) &&
          (homework || !b.done.length),
        "Vérifiez les devoirs remis.",
      );
      const hidden =
        old && homework && old.homework === homework
          ? JSON.parse(
              all(
                "SELECT done FROM journals WHERE g=? AND day=?",
                l.g,
                l.date,
              )[0].done,
            ).filter((id) => !l.journalRoster.includes(id))
          : [];
      run(
        "INSERT INTO journals(g,day,topic,homework,due,done,published,revision,actor) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(g,day) DO UPDATE SET topic=excluded.topic,homework=excluded.homework,due=excluded.due,done=excluded.done,published=excluded.published,revision=excluded.revision,actor=excluded.actor",
        l.g,
        l.date,
        b.topic.trim(),
        homework,
        b.due || null,
        JSON.stringify([...hidden, ...b.done]),
        Number(b.published),
        b.revision + 1,
        actor,
      );
      log(
        (b.published ? "Publication" : "Brouillon") +
          " · séance #" +
          l.g +
          " · " +
          l.date,
      );
      return;
    }
    if (b.action === "requestLeave") {
      check(
        u.role === "Professeur" &&
          data.team?.some((x) => x.id === self(u) && x.enabled),
        "Accès refusé.",
      );
      const block = planner.validateBlock(b, day);
      check(
        typeof b.note === "string" && b.note.length <= 300,
        "Note trop longue.",
      );
      const overlaps = (r) =>
        r.teacher === self(u) && firstCollision(block, r, day, []);
      check(
        !planner.blocks(day).some(overlaps) &&
          !data.requests.some(
            (r) =>
              r.status === "pending" &&
              overlaps({
                ...r,
                changes: {},
                duration: minutes(r.until) - minutes(r.time),
              }),
          ),
        "Une demande ou indisponibilité existe déjà sur ce créneau.",
      );
      run(
        "INSERT INTO leave_requests(teacher,kind,start,end,time,until,days,note,submitted,status) VALUES(?,?,?,?,?,?,?,?,?,'pending')",
        self(u),
        b.kind,
        b.start,
        b.end,
        b.time,
        b.until,
        JSON.stringify(b.days),
        b.note.trim(),
        day,
      );
      log("Demande · " + b.kind + " · " + b.start);
      return;
    }
    check(u.role !== "Secrétariat", "Accès refusé.");
    const r = data.requests.find(
      (x) => x.id === b.id && x.status === "pending",
    );
    check(r, "Demande déjà traitée ou introuvable.");
    const withdraw = b.action === "withdrawLeave";
    check(
      withdraw
        ? u.role === "Professeur" && r.teacher === self(u)
        : u.role === "Direction" && typeof b.approve === "boolean",
      "Accès refusé.",
    );
    const status = withdraw ? "withdrawn" : b.approve ? "approved" : "declined";
    const note = withdraw ? "" : b.decision;
    check(
      typeof note === "string" &&
        note.length <= 300 &&
        (status !== "declined" || note.trim()),
      "Précisez le motif du refus.",
    );
    let blockId = null;
    if (status === "approved")
      blockId = planner.save(u, { ...r, action: "block" }, data);
    run(
      "UPDATE leave_requests SET status=?,decision=?,reviewer=?,reviewed=?,blockId=? WHERE id=?",
      status,
      note.trim(),
      actor,
      day,
      blockId,
      r.id,
    );
    log("Demande #" + r.id + " · " + status);
  }
  return { read, save };
}
