import { validate as check } from "./staff.mjs";
import { validDate, occurrence } from "./calendar.mjs";
import { sources, stages, lossReasons, mobile } from "./admissions.mjs";
export function reception(db, all, run, staff) {
  db.exec(`
 CREATE TABLE IF NOT EXISTS cards(s INTEGER PRIMARY KEY REFERENCES students,code TEXT UNIQUE NOT NULL);
 INSERT INTO cards SELECT id,'EM'||upper(hex(randomblob(10))) FROM students WHERE id NOT IN (SELECT s FROM cards);
 CREATE TABLE IF NOT EXISTS arrivals(day TEXT,g INTEGER REFERENCES classes,s INTEGER REFERENCES students,actor TEXT,stamp TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(day,g,s));
 CREATE TABLE IF NOT EXISTS leads(id INTEGER PRIMARY KEY,name TEXT,phone TEXT,source TEXT,interest TEXT,stage TEXT,g INTEGER REFERENCES classes,follow TEXT,appointment TEXT,note TEXT,created TEXT,revision INTEGER DEFAULT 1,student INTEGER UNIQUE REFERENCES students,converted TEXT);
 CREATE TABLE IF NOT EXISTS lead_history(id INTEGER PRIMARY KEY,lead INTEGER REFERENCES leads,day TEXT,actor TEXT,stage TEXT,note TEXT);
 `);
  const cols = all("PRAGMA table_info(leads)").map((c) => c.name);
  for (const [field, definition] of Object.entries({
    campaign: "TEXT NOT NULL DEFAULT ''",
    lossReason: "TEXT NOT NULL DEFAULT ''",
    waConsent: "INTEGER NOT NULL DEFAULT 0",
    lastMessage: "TEXT",
    trialSeat: "INTEGER NOT NULL DEFAULT 0",
  })) {
    if (!cols.includes(field))
      db.exec("ALTER TABLE leads ADD COLUMN " + field + " " + definition);
  }
  function read(groups, students, day, teacher) {
    const byId = new Map(groups.map((g) => [g.id, g]));
    for (const g of groups) g.arrivals = [];
    for (const a of all(
      "SELECT g,s FROM arrivals JOIN memberships USING(g,s) JOIN profiles USING(s) WHERE day=? AND archived IS NULL",
      day,
    ))
      byId.get(a.g)?.arrivals.push(a.s);
    if (teacher) return {};
    const codes = new Map(all("SELECT * FROM cards").map((c) => [c.s, c.code]));
    for (const s of students) if (!s.archived) s.card = codes.get(s.id);
    return {
      leads: all("SELECT * FROM leads ORDER BY id DESC"),
      leadHistory: all("SELECT * FROM lead_history ORDER BY id DESC"),
    };
  }
  function enroll(entry, id, day, u) {
    if (entry.action === "edit") {
      run(
        "DELETE FROM arrivals WHERE day=? AND s=? AND (? OR g NOT IN (SELECT g FROM memberships WHERE s=?))",
        day,
        id,
        Number(!!entry.archived),
        id,
      );
    }
    if (entry.action !== "add") return;
    run("INSERT INTO cards VALUES(?,'EM'||upper(hex(randomblob(10))))", id);
    if (entry.lead == null) return;
    const result = run(
      "UPDATE leads SET trialSeat=0,student=?,converted=?,revision=revision+1 WHERE id=? AND revision=? AND student IS NULL",
      id,
      day,
      entry.lead,
      entry.leadRevision,
    );
    check(result.changes === 1, "Prospect modifié ou déjà inscrit.");
    run(
      "INSERT INTO lead_history(lead,day,actor,stage,note) VALUES(?,?,?,?,?)",
      entry.lead,
      day,
      u.name || u.role,
      "Inscrit",
      "#" + id,
    );
  }
  function save(u, b, data) {
    const { day, groups, students, closures } = data;
    const actor = u.name || u.role;
    const log = (msg) => {
      if (u.id) staff.record(u.id, msg);
    };
    const g = groups.find((x) => x.id === b.g);
    if (["leadCheck", "leadSent"].includes(b.action)) {
      const l = data.leads.find((x) => x.id === b.id);
      check(
        l &&
          !l.student &&
          l.stage !== "Sans suite" &&
          l.revision === b.revision &&
          l.waConsent &&
          mobile(l.phone) &&
          mobile(l.phone) === b.mobile,
        "Prospect modifié ou contact non autorisé.",
      );
      check(l.lastMessage !== day, "Envoi déjà déclaré aujourd’hui.");
      if (b.action === "leadCheck") return;
      check(
        !b.follow || (validDate(b.follow) && b.follow > day),
        "Choisissez une date de relance future.",
      );
      run(
        "UPDATE leads SET lastMessage=?, follow=?, revision=revision+1 WHERE id=?",
        day,
        b.follow || null,
        l.id,
      );
      run(
        "INSERT INTO lead_history(lead,day,actor,stage,note) VALUES(?,?,?,?,?)",
        l.id,
        day,
        actor,
        "WhatsApp",
        b.follow || "",
      );
      log("WhatsApp déclaré · prospect #" + l.id);
      return;
    }
    if (b.action !== "lead") {
      const s = students.find((x) => x.id === b.s);
      check(
        s && !s.archived && s.card === b.card,
        "Carte invalide ou remplacée.",
      );
      if (b.action === "replaceCard") {
        run(
          "UPDATE cards SET code='EM'||upper(hex(randomblob(10))) WHERE s=?",
          s.id,
        );
        log("Carte remplacée · #" + s.id);
        return;
      }
      check(
        g && s.ids.includes(g.id) && occurrence(g, day, closures),
        "Séance indisponible.",
      );
      check(!g.marks[s.id], "Appel déjà enregistré.");
      const result =
        b.undo === true
          ? run(
              "DELETE FROM arrivals WHERE day=? AND g=? AND s=?",
              day,
              g.id,
              s.id,
            )
          : run(
              "INSERT OR IGNORE INTO arrivals(day,g,s,actor) VALUES(?,?,?,?)",
              day,
              g.id,
              s.id,
              actor,
            );
      if (result.changes)
        log(
          (b.undo ? "Annulation entrée" : "Entrée") +
            " · élève #" +
            s.id +
            " · groupe #" +
            g.id,
        );
      return;
    }
    const old = data.leads.find((x) => x.id === b.id);
    check(
      b.id == null || (old && !old.student && old.revision === b.revision),
      "Prospect modifié ou déjà inscrit.",
    );
    check(
      typeof b.name === "string" &&
        b.name.trim().length >= 2 &&
        b.name.length <= 80 &&
        typeof b.phone === "string" &&
        /^\+?[0-9 ]{8,20}$/.test(b.phone) &&
        b.phone.replace(/\D/g, "").length >= 8 &&
        sources.includes(b.source) &&
        stages.includes(b.stage) &&
        typeof b.interest === "string" &&
        b.interest.trim() &&
        b.interest.length <= 100 &&
        typeof b.note === "string" &&
        b.note.length <= 500 &&
        (!b.g || g) &&
        (!b.follow || validDate(b.follow)),
      "Vérifiez les coordonnées et le suivi.",
    );
    const campaign =
      b.campaign === undefined ? old?.campaign || "" : b.campaign;
    const loss =
      b.stage === "Sans suite" ? b.lossReason || old?.lossReason : "";
    check(
      typeof campaign === "string" &&
        campaign.length <= 80 &&
        (!campaign || campaign.trim()) &&
        (b.stage !== "Sans suite" || lossReasons.includes(loss)),
      "Vérifiez la campagne et le motif de clôture.",
    );
    const consent = b.waConsent === true;
    check(
      !consent || mobile(b.phone),
      "Indiquez un numéro mobile marocain valide.",
    );
    const meeting = ["Test de niveau", "Séance d’essai"].includes(b.stage);
    if (meeting) {
      check(
        typeof b.appointment === "string" &&
          validDate(b.appointment.slice(0, 10)) &&
          /^.{10}T([01]\d|2[0-3]):[0-5]\d$/.test(b.appointment) &&
          (b.appointment.slice(0, 10) >= day ||
            old?.appointment === b.appointment),
        "Rendez-vous invalide.",
      );
      if (
        b.stage === "Séance d’essai" &&
        g &&
        (old?.appointment !== b.appointment ||
          old?.g !== b.g ||
          old?.stage !== b.stage)
      )
        check(
          occurrence(g, b.appointment.slice(0, 10), closures)?.time ===
            b.appointment.slice(11),
          "Choisissez l’horaire du groupe pour cet essai.",
        );
    }
    const normalized = (x) =>
      x.replace(/\D/g, "").replace(/^(00212|212|0)/, "");
    check(
      !data.leads.some(
        (x) =>
          x.id !== old?.id &&
          !x.student &&
          x.name.toLowerCase() === b.name.trim().toLowerCase() &&
          normalized(x.phone) === normalized(b.phone),
      ),
      "Ce prospect existe déjà.",
    );
    const reserve = b.stage === "Séance d’essai" && b.trialSeat === true;
    if (reserve) {
      const date = b.appointment.slice(0, 10);
      check(
        g &&
          date >= day &&
          !(date === day && g.version) &&
          occurrence(g, date, closures)?.time === b.appointment.slice(11),
        "Choisissez une séance disponible pour cet essai.",
      );
      const booked = data.leads.filter(
        (x) =>
          x.id !== old?.id &&
          !x.student &&
          x.g === b.g &&
          x.trialSeat &&
          x.appointment === b.appointment,
      );
      check(
        g.count + booked.length < g.capacity,
        "Plus de place pour cet essai.",
      );
    }
    const values = [
      b.name.trim(),
      b.phone.trim(),
      b.source,
      b.interest.trim(),
      b.stage,
      b.g || null,
      b.stage === "Sans suite" ? null : b.follow || null,
      meeting ? b.appointment : null,
      b.note.trim(),
      campaign.trim(),
      loss,
      Number(consent),
      Number(reserve),
    ];
    const id = old
      ? (run(
          "UPDATE leads SET name=?,phone=?,source=?,interest=?,stage=?,g=?,follow=?,appointment=?,note=?,campaign=?,lossReason=?,waConsent=?,trialSeat=?,revision=revision+1 WHERE id=?",
          ...values,
          old.id,
        ),
        old.id)
      : run(
          "INSERT INTO leads(name,phone,source,interest,stage,g,follow,appointment,note,campaign,lossReason,waConsent,trialSeat,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
          ...values,
          day,
        ).lastInsertRowid;
    run(
      "INSERT INTO lead_history(lead,day,actor,stage,note) VALUES(?,?,?,?,?)",
      id,
      day,
      actor,
      b.stage,
      [
        meeting ? b.appointment : "",
        reserve ? "✓ " + g.title : "",
        campaign.trim(),
        loss,
        b.note.trim(),
        consent ? "WhatsApp ✓" : old?.waConsent ? "WhatsApp ✕" : "",
      ]
        .filter(Boolean)
        .join(" · "),
    );
    log("Prospect #" + id + " · " + b.stage);
  }
  return { read, enroll, save };
}
