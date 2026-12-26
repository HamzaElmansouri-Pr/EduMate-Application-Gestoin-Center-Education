import { createHash } from "node:crypto";
import { validate as check } from "./staff.mjs";
import { occurrence, addDays, validDate } from "./calendar.mjs";
import { remainingLessons } from "./pack-units.mjs";

import { mobile } from "./admissions.mjs";
export function communication(db, all, run, staff) {
  db.exec(`
 CREATE TABLE IF NOT EXISTS reminder_settings(id INTEGER PRIMARY KEY, revision INTEGER, advance INTEGER, cadence INTEGER, upcoming INTEGER, expiryDays INTEGER);
 CREATE TABLE IF NOT EXISTS pack_deadlines(payment INTEGER PRIMARY KEY REFERENCES pack_sales(payment), deadline TEXT, revision INTEGER);
 CREATE TABLE IF NOT EXISTS contact_settings(s INTEGER PRIMARY KEY REFERENCES students,allowed INTEGER,lang TEXT,revision INTEGER,actor TEXT,stamp TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS message_log(id INTEGER PRIMARY KEY,s INTEGER REFERENCES students,kind TEXT,signature TEXT,day TEXT,lang TEXT,actor TEXT,stamp TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(signature,day));
 `);
  function readRules() {
    const row = all("SELECT * FROM reminder_settings WHERE id=1")[0];
    return row
      ? { ...row, upcoming: !!row.upcoming }
      : { revision: 0, advance: 0, cadence: 7, upcoming: false, expiryDays: 7 };
  }
  // A renewal supersedes the old date. Reversing that sale restores the prior date.
  function deadlines(s = null) {
    return all(
      `SELECT a.id account,a.g,c.title,c.level,last.payment,d.deadline,coalesce(d.revision,0) revision
      FROM pack_accounts a JOIN classes c ON c.id=a.g
      JOIN (SELECT ps.account,max(ps.payment) payment FROM pack_sales ps LEFT JOIN cancellations x ON x.payment=ps.payment WHERE x.payment IS NULL GROUP BY ps.account) last ON last.account=a.id
      LEFT JOIN pack_deadlines d ON d.payment=last.payment
      WHERE a.ended IS NULL AND (? IS NULL OR a.s=?)`,
      s,
      s,
    );
  }
  function familyDeadlines(s, day) {
    const until = addDays(day, readRules().expiryDays);
    return deadlines(s)
      .filter((x) => x.deadline && x.deadline <= until)
      .map(({ title, level, deadline }) => ({ title, level, deadline }));
  }
  function read(data) {
    const reminders = readRules();
    const tomorrow = addDays(data.day, 1);
    const dueThrough = addDays(data.day, reminders.advance);
    const expiresThrough = addDays(data.day, reminders.expiryDays);
    const dates = new Map(deadlines().map((d) => [d.account, d]));
    const settings = new Map(
      all("SELECT * FROM contact_settings").map((r) => [r.s, r]),
    );
    const people = new Map(data.students.map((s) => [s.id, s]));
    const groups = new Map(data.groups.map((g) => [g.id, g]));
    const history = all("SELECT * FROM message_log ORDER BY id DESC");
    const latest = new Map();
    for (const h of history)
      if (!latest.has(h.signature)) latest.set(h.signature, h);
    const messages = [];
    for (const s of data.students) {
      const pref = settings.get(s.id);
      s.contact = {
        mobile: mobile(s.phone),
        allowed: !!pref?.allowed,
        lang: pref?.lang,
        revision: pref?.revision ?? 0,
      };
    }
    function add(sid, kind, ref, date, info) {
      const s = people.get(sid);
      if (!s || s.archived) return;
      const key = [kind, sid, ref].join("/");
      const signature = createHash("sha256")
        .update(JSON.stringify([key, date, info, s.name, s.guardian, s.phone]))
        .digest("hex");
      const last = latest.get(signature);
      const pending =
        kind === "balance"
          ? date <= dueThrough &&
            (!last ||
              (reminders.cadence > 0 &&
                date <= data.day &&
                addDays(last.day, reminders.cadence) <= data.day))
          : !last;
      messages.push({
        pending,
        ready: pending && !!s.contact.allowed && !!s.contact.mobile,
        s: sid,
        key,
        kind,
        date,
        info,
        signature,
        last: last?.day,
      });
    }
    for (const b of data.bills)
      if (b.remaining > 0)
        add(b.s, "balance", b.month, b.due, {
          month: b.month,
          amount: b.parts
            .filter((r) => r.due <= (b.due > data.day ? b.due : data.day))
            .reduce((n, r) => n + r.remaining, 0),
        });
    for (const a of data.absences)
      if (!a.done)
        add(a.s, "absence", a.g + "/" + a.date, a.date, {
          subject: groups.get(a.g).title,
        });
    for (const a of data.balances) {
      const expiry = dates.get(a.id);
      if (expiry) a.expiry = expiry;
      if (expiry?.deadline && expiry.deadline <= expiresThrough && a.left > 0) {
        add(a.s, "expiry", expiry.payment, expiry.deadline, {
          subject: groups.get(a.g).title,
        });
      } else if (remainingLessons(a) <= 2 && groups.get(a.g).end >= data.day)
        add(a.s, "renewal", a.id, null, {
          subject: groups.get(a.g).title,
          left: a.left,
          unit: a.unit,
          pending: a.pending,
        });
    }
    for (const s of data.students) {
      if (s.archived) continue;
      if (reminders.upcoming) {
        const lessons = s.ids
          .map((id) => groups.get(id))
          .filter((g) => !g.changes[tomorrow])
          .map((g) => occurrence(g, tomorrow, data.closures))
          .filter(Boolean)
          .sort((a, b) => a.time.localeCompare(b.time))
          .map(({ title, level, time, room }) => ({
            title,
            level,
            time,
            room,
          }));
        if (lessons.length)
          add(s.id, "upcoming", tomorrow, tomorrow, { lessons });
      }
      for (const id of s.ids) {
        const g = groups.get(id);
        for (const [date, c] of Object.entries(g.changes)) {
          if (date >= data.day && !data.closures.includes(date))
            add(s.id, c.time ? "change" : "cancelled", id + "/" + date, date, {
              subject: g.title,
              time: c.time,
              room: c.room,
            });
        }
      }
      for (const date of data.closures)
        if (
          date >= data.day &&
          s.ids.some((id) => occurrence(groups.get(id), date, []))
        )
          add(s.id, "closure", date, date, {});
    }
    return {
      messages,
      reminders,
      sentToday: history.filter((h) => h.day === data.day).length,
      messageHistory: history.slice(0, 200),
    };
  }
  function reset(id, entry, data) {
    if (entry.action !== "edit") return;
    const old = data.students.find((s) => s.id === id);
    if (
      entry.archived ||
      old.phone !== entry.phone ||
      old.guardian !== (entry.guardian ?? "").trim() ||
      old.name !== entry.name.trim()
    )
      run(
        "UPDATE contact_settings SET allowed=0,revision=revision+1,stamp=CURRENT_TIMESTAMP WHERE s=?",
        id,
      );
  }
  function save(u, b, data) {
    if (b.action === "reminders") {
      check(
        u.role === "Direction" && b.revision === data.reminders.revision,
        "Réglages modifiés ou accès refusé.",
      );
      const range = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
      check(
        range(b.advance, 14) &&
          range(b.cadence, 90) &&
          range(b.expiryDays, 60) &&
          typeof b.upcoming === "boolean",
        "Délais invalides.",
      );
      run(
        "INSERT OR REPLACE INTO reminder_settings VALUES(1,?,?,?,?,?)",
        b.revision + 1,
        b.advance,
        b.cadence,
        Number(b.upcoming),
        b.expiryDays,
      );
      if (u.id)
        staff.record(
          u.id,
          "Réglages des rappels · version " + (b.revision + 1),
        );
      return;
    }
    if (b.action === "packDeadline") {
      const a = data.balances.find((a) => a.id === b.account && a.s === b.s);
      check(
        a?.expiry &&
          a.expiry.payment === b.payment &&
          a.expiry.revision === b.revision,
        "Pack modifié. Rouvrez le dossier.",
      );
      check(
        b.deadline === null ||
          (validDate(b.deadline) && b.deadline >= a.started),
        "Date de fin invalide.",
      );
      run(
        "INSERT OR REPLACE INTO pack_deadlines VALUES(?,?,?)",
        b.payment,
        b.deadline,
        b.revision + 1,
      );
      if (u.id)
        staff.record(
          u.id,
          "Fin de pack #" + a.id + " · " + (b.deadline || "supprimée"),
        );
      return;
    }
    const s = data.students.find((x) => x.id === b.s);
    check(
      s &&
        !s.archived &&
        s.contact.revision === b.revision &&
        s.revision === b.profile,
      "Contact modifié. Rouvrez la fiche.",
    );
    const actor = u.name || u.role;
    check(["fr", "ar", "ma"].includes(b.lang), "Langue invalide.");
    if (b.action === "contact") {
      check(
        typeof b.allowed === "boolean" && (!b.allowed || s.contact.mobile),
        "Numéro mobile marocain invalide.",
      );
      run(
        "INSERT OR REPLACE INTO contact_settings(s,allowed,lang,revision,actor) VALUES(?,?,?,?,?)",
        s.id,
        Number(b.allowed),
        b.lang,
        b.revision + 1,
        actor,
      );
      if (u.id)
        staff.record(
          u.id,
          "WhatsApp · #" +
            s.id +
            (b.allowed ? " · accord enregistré" : " · désactivé"),
        );
      return;
    }
    const item = data.messages.find(
      (x) => x.signature === b.signature && x.s === s.id,
    );
    check(
      item && item.last !== data.day && s.contact.allowed && s.contact.mobile,
      "Message modifié, déjà traité ou contact désactivé.",
    );
    if (b.action === "messageSent") {
      run(
        "INSERT INTO message_log(s,kind,signature,day,lang,actor) VALUES(?,?,?,?,?,?)",
        s.id,
        item.kind,
        item.signature,
        data.day,
        b.lang,
        actor,
      );
      if (u.id)
        staff.record(u.id, "Envoi déclaré · #" + s.id + " · " + item.kind);
    }
  }
  return { read, save, reset, familyDeadlines };
}
