import { businessDay as today, attendanceWindow } from "./business-day.mjs";
import { teacherPortal, portalActions } from "./teacher-portal.mjs";
import { school } from "./school.mjs";
import { createHash, randomUUID } from "node:crypto";
import { familyPortal } from "./family.mjs";
import { network } from "./branches.mjs";
import { paperwork } from "./documents.mjs";
import { planning } from "./planning.mjs";
import { inventory, inventoryActions } from "./inventory.mjs";
import { bank } from "./bank.mjs";
import { programmes } from "./programmes.mjs";
import { communication } from "./messages.mjs";
import { reception } from "./reception.mjs";
import { vault } from "./vault.mjs";
import { createServer as createSecureServer } from "node:https";
import { teaching, teachingActions } from "./teaching.mjs";
import { rooms } from "./rooms.mjs";
import { finance, nextMonth } from "./finance.mjs";
import { academics } from "./academic.mjs";
import { occurrence, addDays } from "./calendar.mjs";
import { office } from "./staff.mjs";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

function check(ok, msg = "Données invalides") {
  if (!ok) throw Error(msg);
}
export function app(
  file,
  { demo = false, clock = today, secure, backups } = {},
) {
  const db = new DatabaseSync(file ?? (demo ? "demo.sqlite" : "pilot.sqlite"));
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  let protection;
  function enableBackups() {
    if (protection || !backups || demo || file === ":memory:" || staff.setup())
      return;
    protection = vault(file ?? "pilot.sqlite", backups);
    protection.start();
  }
  function transaction(fn) {
    const before = protection && all("SELECT total_changes() n")[0].n;
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      db.exec("COMMIT");
      if (protection && all("SELECT total_changes() n")[0].n !== before)
        protection.changed();
      return result;
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }
  const sessions = new Map();
  const boot = randomUUID();
  // Only validate after authentication and branch selection. Include changes from
  // this connection, other SQLite writers, date rollover and non-SQL session state.
  function revision(u, branch) {
    const state = [
      boot,
      u,
      branch,
      clock(),
      all("SELECT total_changes() n")[0].n,
      all("PRAGMA data_version")[0].data_version,
      Array.from(sessions.values())
        .filter((x) => x.until > Date.now())
        .map((x) => x.sid),
      protection?.status(),
    ];
    return (
      'W/"' +
      createHash("sha256").update(JSON.stringify(state)).digest("hex") +
      '"'
    );
  }
  function openSite(db, branch) {
    const all = (sql, ...args) => db.prepare(sql).all(...args);
    const run = (sql, ...args) => db.prepare(sql).run(...args);

    db.exec(`
 PRAGMA busy_timeout = 3000;
 CREATE TABLE IF NOT EXISTS installation(id TEXT PRIMARY KEY);
 INSERT INTO installation SELECT lower(hex(randomblob(16))) WHERE NOT EXISTS(SELECT 1 FROM installation);
 CREATE TABLE IF NOT EXISTS roll_requests(token TEXT PRIMARY KEY,scope TEXT,body TEXT);
 CREATE TABLE IF NOT EXISTS classes(id INTEGER PRIMARY KEY, title TEXT,level TEXT,teacher TEXT,time TEXT,room TEXT,fee INTEGER);
 CREATE TABLE IF NOT EXISTS students(id INTEGER PRIMARY KEY,name TEXT,phone TEXT,g INTEGER REFERENCES classes,joined TEXT);
 CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY,s INTEGER REFERENCES students,amount INTEGER,month TEXT,token TEXT UNIQUE);
 CREATE TABLE IF NOT EXISTS rolls(day TEXT,g INTEGER REFERENCES classes,version INTEGER,marks TEXT,PRIMARY KEY(day,g));
 `);
    const staff = office(db, all, run, branch, sessions);
    if (demo && !branch && !all("SELECT * FROM classes").length) {
      const courses = [
        ["Mathématiques", "2ᵉ Bac A", "Youssef Alami", "09:00", "01", 250],
        ["Anglais", "B1", "Lina Saidi", "11:00", "02", 300],
        ["Physique-Chimie", "1ʳᵉ Bac", "Ayoub Fassi", "14:00", "03", 200],
        ["Français", "B2", "Inès Filali", "16:00", "02", 300],
        ["Mathématiques", "2ᵉ Bac B", "Youssef Alami", "18:00", "01", 250],
      ];
      courses.forEach((c, i) =>
        run("INSERT INTO classes VALUES (?,?,?,?,?,?,?)", i + 1, ...c),
      );
      const first =
        "Sara Adam Aya Ilyas Lina Yasmine Omar Nour Amine Salma Ismail Mehdi Inès Anas Sofia Rayan".split(
          " ",
        );
      for (let i = 0; i < 64; i++) {
        const added = run(
          "INSERT INTO students VALUES(NULL,?,?,?,?)",
          first[i % 16] +
            " " +
            ["Amrani", "Bennani", "Idrissi", "Tazi"][Math.floor(i / 16)],
          "",
          (i % 5) + 1,
          clock(),
        );
        if (i % 4)
          run(
            "INSERT INTO payments VALUES(NULL,?,?,?,?)",
            i + 1,
            courses[i % 5][5],
            clock().slice(0, 7),
            "seed" + i,
          );
      }
    }
    const papers = paperwork(db, all, run, staff.record);
    const planner = planning(db, all, run, staff);
    const academic = academics(db, all, run);
    const courses = programmes(db, all, run, staff);
    const messaging = communication(db, all, run, staff);
    const desk = reception(db, all, run, staff);
    const spaces = rooms(db, all, run);
    const banking = bank(db, all, run, staff.record);
    const accounts = finance(db, all, run, staff.record);
    const stock = inventory(db, all, run, accounts, staff.record);
    const faculty = teaching(db, all, run, staff, accounts, demo, branch);
    const portal = teacherPortal(db, all, run, planner, staff, demo);
    const terms = school(db, all, run, staff);
    const instance = all("SELECT id FROM installation")[0].id;
    const scope = (u) => instance + ":" + (demo ? u.role : u.id);
    function state(u) {
      const role = u.role;
      check(["Direction", "Secrétariat", "Professeur"].includes(role));
      const teacher = role === "Professeur",
        day = clock(),
        month = day.slice(0, 7);
      const groups = all(
        `SELECT c.*,coalesce(version,0) version,marks FROM classes c LEFT JOIN rolls r ON r.g=c.id AND day=? ORDER BY time`,
        day,
      );
      const self = teacher ? (demo ? -1 : u.id) : null;
      if (teacher) {
        const allowed = new Set(
          all(
            "SELECT g FROM assignments WHERE teacher=? UNION SELECT g FROM covers WHERE teacher=? AND day=?",
            self,
            self,
            day,
          ).map((x) => x.g),
        );
        for (let i = groups.length - 1; i >= 0; i--)
          if (!allowed.has(groups[i].id)) groups.splice(i, 1);
      }
      for (const g of groups) {
        g.marks = JSON.parse(g.marks || "{}");
        if (teacher) delete g.fee;
      }
      if (!teacher) {
        const prices = all(
          "SELECT * FROM class_prices WHERE month<=? ORDER BY month",
          nextMonth(month),
        );
        const byId = new Map(groups.map((g) => [g.id, g]));
        for (const price of prices) {
          const group = byId.get(price.g);
          if (price.month <= month) group.fee = price.fee;
          else group.nextFee = price.fee;
        }
      }
      const since =
        role === "Direction"
          ? addDays(day, -((new Date(day).getUTCDay() + 6) % 7))
          : day;
      const { students, closures } = academic.read(groups, teacher, since);
      planner.read(groups, since, day, self, closures);
      if (teacher) {
        const visible = new Set(groups.map((g) => g.id));
        for (let i = students.length - 1; i >= 0; i--) {
          students[i].ids = students[i].ids.filter((id) => visible.has(id));
          if (!students[i].ids.length) students.splice(i, 1);
        }
      }
      const result = {
        attendanceWindow: teacher && !demo ? attendanceWindow(day) : undefined,
        branding: papers.publicBrand(),
        branch,
        ...(branch && demo
          ? { centre: all("SELECT name FROM centre")[0].name }
          : {}),
        makeups: role === "Direction" ? academic.makeups(day) : undefined,
        blocks: role === "Direction" ? planner.blocks(day) : undefined,
        ...courses.read(groups, teacher),
        ...desk.read(groups, students, day, teacher),
        demo,
        scope: scope(u),
        rooms: teacher ? undefined : spaces.list(),
        priceMonth: teacher ? undefined : nextMonth(month),
        backup: role === "Direction" ? protection?.status() : undefined,
        closures,
        ...(demo ? {} : staff.info(u)),
        day,
        groups,
        students,
        ...terms.read(teacher),
        ...faculty.read(u, groups, students, day),
        ...(teacher ? { payments: [] } : accounts.read(students, day)),
      };
      Object.assign(result, portal.read(u, result));
      if (!teacher)
        Object.assign(result, papers.read(), stock.read(role === "Direction"));
      if (role === "Direction") Object.assign(result, banking.read(result));
      return teacher ? result : { ...result, ...messaging.read(result) };
    }
    function save(u, b) {
      const role = u.role;
      const data = state(u);
      const { groups, students, day, closures } = data;
      if (b.action === "roll" && b.token !== undefined) {
        check(
          b.scope === scope(u) &&
            typeof b.token === "string" &&
            b.token.length >= 10 &&
            b.token.length <= 128,
          "Session ou centre différent.",
        );
        const previous = all(
          "SELECT * FROM roll_requests WHERE token=?",
          b.token,
        )[0];
        const payload = JSON.stringify([b.day, b.g, b.version, b.marks]);
        if (previous) {
          check(
            previous.scope === scope(u) && previous.body === payload,
            "Appel différent déjà reçu.",
          );
          return;
        }
        run(
          "INSERT INTO roll_requests VALUES(?,?,?)",
          b.token,
          b.scope,
          payload,
        );
      }
      check(day === b.day, "Actualisez la journée.");
      if (!demo && ["revoke", "password"].includes(b.action)) {
        if (b.action === "password" && b.id != null && b.id !== u.id)
          check(
            data.staff?.some((x) => x.id === b.id),
            "Compte hors site.",
          );
        if (b.action === "revoke")
          check(
            data.devices.some((x) => x.sid === b.sid),
            "Session hors site.",
          );
        return primary.staff.access(u, b);
      }
      if (
        ["centreProfile", "pathway", "placement", "complete"].includes(b.action)
      )
        return courses.save(u, b, data);
      if (["identity", "invoice", "agreement"].includes(b.action))
        return papers.save(u, b, data);
      if (inventoryActions.includes(b.action)) return stock.save(u, b, data);
      if (portalActions.includes(b.action)) {
        portal.save(u, b, data);
        if (b.action === "decideLeave" && b.approve)
          planner.verify(state(u), null);
        return;
      }
      if (["block", "removeBlock", "cover"].includes(b.action)) {
        planner.save(u, b, data);
        if (b.action === "removeBlock") return;
        const updated = state(u);
        if (b.action === "cover") academic.verifySchedule(updated, [b.g]);
        return planner.verify(updated, b.action === "cover" ? [b.g] : null);
      }
      if (b.action === "reconcile") return banking.save(u, b, data);
      if (["schoolYear", "exam", "cancelExam", "promote"].includes(b.action))
        return terms.save(u, b, data, (entry) => {
          const id = academic.enroll(entry, data);
          desk.enroll(entry, id, day, u);
          messaging.reset(id, entry, data);
          accounts.packs.withdraw(entry, data);
          accounts.refresh(id, day.slice(0, 7));
        });
      if (teachingActions.has(b.action)) return faculty.save(u, b, data);
      if (["room", "price", "group", "staff"].includes(b.action)) {
        check(role === "Direction", "Accès réservé à la direction.");
        const actor = demo ? { ...u, id: 1 } : u;
        if (b.action === "room" || b.action === "price") {
          const note =
            b.action === "room"
              ? spaces.save(b, data)
              : accounts.price(b, data);
          staff.record(actor.id, note);
          return;
        }
        if (b.action === "staff") {
          const teacher = staff.admin(actor, b, demo);
          if (b.rate !== undefined) {
            check(b.role === "Professeur", "Tarif réservé aux professeurs.");
            faculty.save(
              u,
              {
                action: "contract",
                teacher,
                kind: "Horaire",
                rate: b.rate,
                month: day.slice(0, 7),
                version: 0,
                from: null,
              },
              state(u),
            );
          }
          return;
        }
        b.room = spaces.book(b.room, b.capacity ?? 30);
        const id = staff.admin(actor, b);
        academic.group(id, b);
        if (b.kind !== undefined) courses.assign(id, b);
        if (b.hours || b.packPrice) {
          check(
            b.kind === "training" && Number.isInteger(b.hours),
            "Vérifiez le pack horaire.",
          );
          accounts.save(
            u,
            {
              action: "offer",
              g: id,
              unit: "minute",
              quantity: b.hours * 60,
              price: b.packPrice,
              revision: 0,
            },
            state(u),
          );
        }
        const updated = state(u);
        academic.verifySchedule(updated, [id]);
        return planner.verify(updated, [id]);
      }
      if (["lesson", "closure", "series", "makeup"].includes(b.action)) {
        check(role === "Direction", "Accès réservé à la direction.");
        if (
          b.action === "series" ||
          b.action === "makeup" ||
          (b.action === "lesson" && b.target)
        ) {
          const group = groups.find((g) => g.id === b.g);
          check(group, "Classe introuvable.");
          b.room = spaces.book(b.room, group.capacity);
        }
        terms.guardSchedule(b);
        if (b.action === "series") academic.batch(b, data);
        else academic.planning(b, data);
        const updated = state(u),
          affected = b.action !== "closure" ? [b.g] : null;
        academic.verifySchedule(updated, affected);
        planner.verify(updated, affected);
        if (!demo)
          staff.record(
            u.id,
            (b.action === "closure"
              ? b.closed
                ? "Fermeture "
                : "Réouverture "
              : (b.action === "makeup"
                  ? "Rattrapage "
                  : b.action === "series"
                    ? "Série " + b.dates.length + " · "
                    : "Séance ") +
                "#" +
                b.g +
                " ") +
              b.date +
              (b.target ? " → " + b.target + " " + b.time : ""),
          );
        return;
      }
      if (!demo && b.action === "enable") return staff.admin(u, b);
      const g = groups.find((x) => x.id === b.g);
      if (b.action === "roll") {
        check(
          g && occurrence(g, day, closures) && b.version === g.version,
          "Appel modifié ailleurs. Rouvrez le cours.",
        );
        const ids = students.filter((x) => !x.archived && x.ids.includes(g.id));
        check(
          ids.length > 0 &&
            ids.length === Object.keys(b.marks).length &&
            ids.every((s) => ["P", "A", "R"].includes(b.marks[s.id])),
          "Liste modifiée ou appel incomplet. Rouvrez le cours.",
        );
        for (const item of data.absences.filter(
          (a) => a.date === day && a.g === g.id && a.done,
        ))
          check(
            b.marks[item.s] === "A",
            "Une absence déjà traitée ne peut pas être supprimée.",
          );
        run(
          "INSERT OR REPLACE INTO rolls VALUES(?,?,?,?)",
          day,
          g.id,
          g.version + 1,
          JSON.stringify(b.marks),
        );
        accounts.packs.roll(day, g.id, b.marks);
        if (!demo)
          staff.record(
            u.id,
            "Appel du groupe #" + g.id + " · version " + (g.version + 1),
          );
        return;
      }
      check(role !== "Professeur", "Accès refusé");
      if (
        [
          "contact",
          "messageCheck",
          "messageSent",
          "reminders",
          "packDeadline",
        ].includes(b.action)
      )
        return messaging.save(u, b, data);
      if (
        ["arrival", "replaceCard", "lead", "leadCheck", "leadSent"].includes(
          b.action,
        )
      )
        return desk.save(u, b, data);
      if (["add", "edit", "import"].includes(b.action)) {
        const rows = b.action === "import" ? b.rows : [b];
        check(Array.isArray(rows) && rows.length > 0 && rows.length <= 100);
        for (const [i, row] of rows.entries()) {
          try {
            const entry =
              b.action === "import"
                ? {
                    name: row.name,
                    guardian: row.guardian,
                    phone: row.phone,
                    ids: row.ids,
                    action: "add",
                  }
                : row;
            if (entry.action === "edit" && !entry.archived)
              check(
                !all(
                  "SELECT 1 FROM transfers WHERE origin=? AND oldId=?",
                  branch,
                  entry.id,
                ).length,
                "Élève transféré. Utilisez le site de destination.",
              );
            const id = academic.enroll(entry, data);
            desk.enroll(entry, id, day, u);
            messaging.reset(id, entry, data);
            accounts.packs.withdraw(entry, data);
            accounts.refresh(id, day.slice(0, 7));
            if (b.action === "add" && b.pack) {
              const { g, amount, quantity, method, token, revision } = b.pack;
              accounts.save(
                u,
                {
                  action: "pack",
                  day,
                  s: id,
                  g,
                  amount,
                  quantity,
                  unit: b.pack.unit,
                  method,
                  token,
                  revision,
                  account: null,
                  bought: 0,
                },
                state(u),
                faculty.allocate,
              );
            }
            if (!demo)
              staff.record(
                u.id,
                (entry.archived
                  ? "Archivage"
                  : entry.action === "edit"
                    ? "Modification"
                    : "Inscription") +
                  " #" +
                  id +
                  " · groupes " +
                  (entry.ids || [entry.g]).join(", "),
              );
          } catch (e) {
            if (b.action === "import")
              throw Error("Ligne " + (i + 1) + " · " + e.message);
            throw e;
          }
        }
      } else return accounts.save(u, b, data, faculty.allocate);
    }
    const family = familyPortal({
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
    });
    return { all, run, state, save, accounts, staff, family };
  }
  const primary = transaction(() => openSite(db, 0));
  const { staff } = primary;
  const sites = transaction(() =>
    network(db, all, run, openSite, primary, clock),
  );
  if (secure) {
    if (demo || staff.setup()) {
      db.close();
      throw Error("Configurez d’abord le pilote local.");
    }
    const origin = new URL(secure.origin);
    check(
      origin.protocol === "https:" && origin.origin === secure.origin,
      "Origine HTTPS invalide.",
    );
  }
  const handle = async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const origin =
        secure?.origin ?? "http://127.0.0.1:" + req.socket.localPort;
      const host = new URL(origin).host;
      check(
        req.headers.host === host &&
          (!req.headers.origin || req.headers.origin === origin),
      );
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
      );
      const url = new URL(req.url, origin);
      if (url.pathname === "/api" || url.pathname === "/family") {
        const json = (d) => {
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(d));
        };
        check(["GET", "POST"].includes(req.method));
        let b;
        if (req.method === "POST") {
          check(req.headers["content-type"] === "application/json");
          let body = "";
          req.setEncoding("utf8");
          for await (const part of req) {
            body += part;
            check(body.length < 100000);
          }
          b = JSON.parse(body);
          check(b && typeof b.action === "string");
        }
        if (url.pathname === "/family") {
          check(b && Number.isSafeInteger(b.branch));
          const result = transaction(() =>
            sites
              .site(b.branch)
              .family.visit(req.headers.authorization, b.action),
          );
          if (!result) res.statusCode = 401;
          return json(result || {});
        }
        if (!demo && b?.action === "recover")
          return json(transaction(() => staff.recover(b)));
        if (!demo && ["setup", "login"].includes(b?.action)) {
          const session = transaction(() => staff.login(b));
          enableBackups();
          return json(session);
        }
        const token = req.headers.authorization;
        const u = demo
          ? { role: url.searchParams.get("role") || "Direction" }
          : staff.user(token);
        if (b?.action.startsWith("pair")) {
          check(
            secure && !demo,
            "Association disponible uniquement sur le pilote HTTPS.",
          );
          return json(transaction(() => staff.pair(u, b)));
        }
        if (!u) {
          res.statusCode = 401;
          return json({ setup: staff.setup() });
        }
        if (!demo && b?.action === "issue")
          return json(transaction(() => staff.issue(u, b)));
        if (b?.action === "logout") {
          staff.logout(token);
          return json({});
        }
        const branch = Number(req.headers["x-edumate-site"] ?? u.branch ?? 0);
        check(
          u.role === "Direction" || branch === (u.branch ?? 0),
          "Site non autorisé.",
        );
        const local = sites.site(branch);
        if (b?.action.startsWith("family"))
          return json(transaction(() => local.family.manage(u, b)));
        if (u.role !== "Professeur")
          transaction(() => local.accounts.accrue(clock()));
        if (req.method === "GET") {
          const tag = revision(u, branch);
          res.setHeader("ETag", tag);
          if (req.headers["if-none-match"] === tag) {
            res.writeHead(304).end();
            return;
          }
        }
        if (b?.action === "siteReport")
          return json(transaction(() => sites.report(u, b.month)));

        let issuedId;
        if (b?.action === "createSite") {
          sites.register(transaction(() => sites.create(u, b)));
        } else if (b?.action === "transferSite") {
          transaction(() => sites.transfer(u, branch, b));
        } else if (b?.action === "backup") {
          check(
            u.role === "Direction" && protection,
            "Accès réservé à la direction du pilote.",
          );
          protection.start("manual");
        } else if (b) {
          issuedId = transaction(() => local.save(u, b));
          if (b.action === "close") protection?.start("close");
        }
        const updated = local.state(u);
        if (u.role === "Direction") updated.branches = sites.list();
        if (b?.action === "householdPay") updated.householdReceipt = issuedId;
        if (["invoice", "agreement"].includes(b?.action))
          updated.issuedId = issuedId;
        if (b?.action === "pack" || (b?.action === "add" && b.pack))
          updated.packReceipt = local.all(
            "SELECT id FROM payments WHERE token=?",
            b.action === "add" ? b.pack.token : b.token,
          )[0].id;
        if (["pay", "sale", "advance"].includes(b?.action))
          updated.paymentReceipt = local.all(
            "SELECT id FROM payments WHERE token=?",
            b.token,
          )[0].id;
        json(updated);
      } else {
        const path = url.pathname === "/" ? "/index.html" : url.pathname;
        if (!/^\/(index.html|worker\.js|assets\/[\w.-]+)$/.test(path)) {
          res.writeHead(404).end();
          return;
        }
        res.setHeader(
          "Content-Type",
          {
            js: "text/javascript",
            css: "text/css",
            html: "text/html",
            woff2: "font/woff2",
          }[path.split(".").pop()] || "application/octet-stream",
        );
        res.end(readFileSync("dist" + path));
      }
    } catch (e) {
      res.writeHead(400).end(e.code ? "Opération impossible" : e.message);
    }
  };
  const server = secure
    ? createSecureServer(
        { cert: secure.cert, key: secure.key, minVersion: "TLSv1.2" },
        handle,
      )
    : createServer(handle);
  server.once("listening", enableBackups);
  server.on("close", () => {
    protection?.stop();
    db.close();
  });
  return server;
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.umask(0o077);
  const backups = {
    dir: process.env.EDUMATE_BACKUP_DIR,
    keyPath: process.env.EDUMATE_BACKUP_KEY,
  };
  if (process.argv.includes("--mobile")) {
    try {
      const test = new DatabaseSync("pilot.sqlite", { readOnly: true });
      const configured = test.prepare("SELECT 1 FROM centre").get();
      test.close();
      check(configured, "Configurez d’abord le pilote local.");
      const { mobileServer } = await import("./mobile.mjs");
      await mobileServer((secure) => app("pilot.sqlite", { secure, backups }));
    } catch (e) {
      console.error(
        e.code
          ? "Vérifiez le pilote local et la configuration mobile."
          : e.message,
      );
      process.exitCode = 1;
    }
  } else if (process.argv.includes("--https")) {
    const {
      EDUMATE_ORIGIN: origin,
      EDUMATE_CERT: certPath,
      EDUMATE_KEY: keyPath,
      EDUMATE_BIND: bind,
    } = process.env;
    check(
      origin && certPath && keyPath && bind,
      "Indiquez EDUMATE_ORIGIN, EDUMATE_CERT, EDUMATE_KEY et EDUMATE_BIND.",
    );
    check(
      !process.argv.includes("--demo") && !process.argv.includes("--recovered"),
    );
    const secure = {
      origin,
      cert: readFileSync(certPath),
      key: readFileSync(keyPath),
    };
    app("pilot.sqlite", { secure, backups }).listen(
      Number(new URL(origin).port || 443),
      bind,
      () => console.log("EduMate pilote · " + origin),
    );
  } else {
    const recovered = process.argv.includes("--recovered");
    const demo = process.argv.includes("--demo"),
      port = recovered ? 4175 : demo ? 4173 : 4174;
    if (recovered) {
      const db = new DatabaseSync("recovered.sqlite", { readOnly: true });
      db.close();
    }
    app(recovered ? "recovered.sqlite" : undefined, {
      demo,
      backups: recovered ? undefined : backups,
    }).listen(port, "127.0.0.1", () =>
      console.log(
        "EduMate " + (demo ? "Démo" : "Pilote") + " http://127.0.0.1:" + port,
      ),
    );
  }
}
