import { randomBytes, createHash } from "node:crypto";
import { addDays, occurrence, validDate } from "./calendar.mjs";
import { validate as check } from "./staff.mjs";

const secret = () => randomBytes(32).toString("hex");
const digest = (value) => createHash("sha256").update(value).digest("hex");
export function familyPortal({
  papers,
  messaging,
  db,
  all,
  run,
  clock,
  academic,
  planner,
  accounts,
  staff,
  demo,
}) {
  db.exec(`
 CREATE TABLE IF NOT EXISTS family_access(id INTEGER PRIMARY KEY AUTOINCREMENT,s INTEGER REFERENCES students,revision INTEGER,audience TEXT,digest TEXT UNIQUE,activated INTEGER,expires INTEGER);
 CREATE TABLE IF NOT EXISTS household_access(access INTEGER PRIMARY KEY REFERENCES family_access ON DELETE CASCADE,h INTEGER REFERENCES households);
 CREATE TABLE IF NOT EXISTS family_news(id INTEGER PRIMARY KEY AUTOINCREMENT,g INTEGER REFERENCES classes,day TEXT,untilDay TEXT,body TEXT);
 `);
  function manage(u, b) {
    check(u.role === "Direction", "Accès réservé à la direction.");
    const day = clock(),
      now = Date.now();
    let invite;
    if (b.action === "familyInvite") {
      const profile = all(
        "SELECT revision FROM profiles WHERE s=? AND archived IS NULL",
        b.s,
      )[0];
      check(
        profile &&
          profile.revision === b.revision &&
          ["Parent", "Élève"].includes(b.audience),
        "Dossier modifié ou indisponible.",
      );
      if (b.h != null)
        check(
          b.audience === "Parent" &&
            accounts
              .households()
              .some((x) => x.id === b.h && x.ids.includes(b.s)),
          "Famille modifiée. Actualisez la liste.",
        );
      invite = secret();
      run(
        "DELETE FROM family_access WHERE expires<=? OR (s=? AND revision<>?)",
        now,
        b.s,
        b.revision,
      );
      const created = run(
        "INSERT INTO family_access(s,revision,audience,digest,expires) VALUES(?,?,?,?,?)",
        b.s,
        b.revision,
        b.audience,
        digest(invite),
        now + 600000,
      );
      if (b.h != null)
        run(
          "INSERT INTO household_access VALUES(?,?)",
          created.lastInsertRowid,
          b.h,
        );
    } else if (b.action === "familyRevoke") {
      check(run("DELETE FROM family_access WHERE id=?", b.id).changes);
    } else if (b.action === "familyPublish") {
      check(
        typeof b.body === "string" &&
          b.body.trim().length >= 3 &&
          b.body.length <= 600 &&
          validDate(b.untilDay) &&
          b.untilDay >= day &&
          b.untilDay <= addDays(day, 365),
        "Vérifiez le texte et la date de fin.",
      );
      check(
        b.g === null ||
          (Number.isSafeInteger(b.g) &&
            all("SELECT 1 FROM classes WHERE id=?", b.g).length),
      );
      run(
        "INSERT INTO family_news(g,day,untilDay,body) VALUES(?,?,?,?)",
        b.g,
        day,
        b.untilDay,
        b.body.trim(),
      );
    } else if (b.action === "familyRemove") {
      check(run("DELETE FROM family_news WHERE id=?", b.id).changes);
    } else check(b.action === "familyList");
    if (!demo && b.action !== "familyList")
      staff.record(
        u.id,
        "Espace familles · " +
          b.action +
          " #" +
          (b.s ?? b.id ?? b.g ?? "centre"),
      );
    const valid = new Set(accounts.households().map((x) => x.id));
    return {
      invite,
      access: all(
        "SELECT a.id,a.s,a.audience,a.activated,a.expires,h.h FROM family_access a LEFT JOIN household_access h ON h.access=a.id JOIN profiles p ON p.s=a.s WHERE p.archived IS NULL AND p.revision=a.revision AND a.expires>? ORDER BY a.id DESC",
        now,
      ).filter((x) => !x.h || valid.has(x.h)),
      news: all(
        "SELECT * FROM family_news WHERE untilDay>=? ORDER BY id DESC",
        day,
      ),
    };
  }
  function visit(token, action) {
    const now = Date.now();
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) return null;
    const a = all(
      "SELECT a.*,s.name FROM family_access a JOIN profiles p ON a.s=p.s JOIN students s ON s.id=a.s WHERE p.revision=a.revision AND p.archived IS NULL AND a.expires>? AND a.digest=?",
      now,
      digest(token),
    )[0];
    if (!a) return null;
    const link = all("SELECT h FROM household_access WHERE access=?", a.id)[0];
    const family = link && accounts.households().find((x) => x.id === link.h);
    if (link && !family) return null;
    if (action === "activate" && !a.activated) {
      const device = secret();
      run(
        "UPDATE family_access SET digest=?,activated=?,expires=? WHERE id=?",
        digest(device),
        now,
        now + 30 * 86400000,
        a.id,
      );
      return { device };
    }
    if (!a.activated) return null;
    if (action === "logout") {
      run("DELETE FROM family_access WHERE id=?", a.id);
      return {};
    }
    if (action !== "view") return null;
    const day = clock();
    accounts.accrue(day);
    if (family)
      return {
        receipts: all(
          `SELECT l.receipt,p.id,p.month,p.amount,t.day,t.payer,t.method FROM household_receipts r JOIN household_lines l ON l.receipt=r.id JOIN payments p ON p.id=l.payment JOIN tender t ON t.payment=p.id LEFT JOIN cancellations x ON x.payment=p.id WHERE r.h=? AND x.payment IS NULL ORDER BY r.id DESC,p.id`,
          family.id,
        ),
        children: family.ids.map((id) =>
          child(
            id,
            all("SELECT name FROM students WHERE id=?", id)[0].name,
            "Parent",
            day,
          ),
        ),
      };
    return child(a.s, a.name, a.audience, day);
  }
  function child(s, name, audience, day) {
    const groups = all(
      "SELECT c.id,c.title,c.level,c.teacher,c.time,c.room FROM classes c JOIN memberships m ON m.g=c.id WHERE m.s=?",
      s,
    );
    const { closures } = academic.timetable(groups, day);
    planner.read(groups, day, day, null, closures);
    const exams = new Map(
      all(
        "SELECT a.g,a.day,a.title FROM assessments a JOIN memberships m ON m.g=a.g WHERE m.s=? AND a.scheduled=1 AND a.day>=? AND a.day<=?",
        s,
        day,
        addDays(day, 13),
      ).map((x) => [x.g + "/" + x.day, x.title]),
    );
    const makeupDates = new Set(
      all(
        "SELECT k.g,k.target FROM makeups k JOIN memberships m ON m.g=k.g WHERE m.s=? AND k.target BETWEEN ? AND ?",
        s,
        day,
        addDays(day, 13),
      ).map((k) => k.g + "/" + k.target),
    );
    const agenda = [];
    for (let i = 0; i < 14; i++) {
      const date = addDays(day, i);
      for (const g of groups) {
        const slot = occurrence(g, date, closures);
        const regular =
          date >= g.start &&
          date <= g.end &&
          g.days.includes(new Date(date).getUTCDay());
        if (!slot && !regular && !g.changes[date]?.time) continue;
        const { title, level, teacher, time, room, duration } = slot || g;
        agenda.push({
          makeup: makeupDates.has(g.id + "/" + date) || undefined,
          exam: exams.get(g.id + "/" + date),
          date,
          title,
          level,
          teacher,
          time,
          room,
          duration,
          cancelled: !slot,
          changed: !!(g.changes[date] || g.covers?.[date]),
        });
      }
    }
    agenda.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const history = (table, column, extra = "") =>
      all(
        `SELECT r.day,c.title,c.level,${extra} json_extract(r.${column},?) value FROM ${table} r JOIN classes c ON c.id=r.g WHERE r.day<=? AND json_extract(r.${column},?) IS NOT NULL ORDER BY r.day DESC`,
        `$."${s}"`,
        day,
        `$."${s}"`,
      );
    return {
      name,
      audience,
      day,
      centre: all("SELECT name FROM centre")[0]?.name || "Centre Atlas",
      branding: papers.publicBrand(),
      agenda,
      journal: all(
        "SELECT c.title,c.level,j.day,j.topic,j.homework,j.due,EXISTS(SELECT 1 FROM json_each(j.done) WHERE value=?) done FROM journals j JOIN classes c ON c.id=j.g JOIN memberships m ON m.g=j.g AND m.s=? JOIN rolls r ON r.g=j.g AND r.day=j.day WHERE j.published=1 AND j.day<=? AND json_extract(r.marks,?) IS NOT NULL ORDER BY j.day DESC,j.g",
        s,
        s,
        day,
        '$."' + s + '"',
      ),
      attendance: history("rolls", "marks"),
      years: all("SELECT * FROM school_years ORDER BY start DESC"),
      grades: history(
        "assessments",
        "scores",
        "r.title assessment,r.weight,r.g,",
      ),
      news: all(
        "SELECT n.day,n.body,c.title,c.level FROM family_news n LEFT JOIN classes c ON n.g=c.id WHERE n.day<=? AND n.untilDay>=? AND (n.g IS NULL OR n.g IN (SELECT g FROM memberships WHERE s=?)) ORDER BY n.id DESC",
        day,
        day,
        s,
      ),
      packDeadlines: messaging.familyDeadlines(s, day),
      credit: accounts.credit(s),
      bills: accounts.familyBills(s),
      receipts: all(
        "SELECT p.id,p.amount,p.month,EXISTS(SELECT 1 FROM advances a WHERE a.payment=p.id) advance,t.day,t.method,i.name product,k.quantity FROM payments p LEFT JOIN tender t ON t.payment=p.id LEFT JOIN stock_moves m ON m.payment=p.id LEFT JOIN products i ON i.id=m.product LEFT JOIN pack_sales k ON k.payment=p.id WHERE p.s=? AND NOT EXISTS(SELECT 1 FROM cancellations x WHERE x.payment=p.id) ORDER BY p.id DESC",
        s,
      ),
    };
  }
  return { manage, visit };
}
