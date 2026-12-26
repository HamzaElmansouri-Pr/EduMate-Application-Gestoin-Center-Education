import { validate as check } from "./staff.mjs";
import { overlap, occurrence, minutes } from "./calendar.mjs";

const demoTeachers = [
  "Youssef Alami",
  "Lina Saidi",
  "Ayoub Fassi",
  "Inès Filali",
].map((name, i) => ({ id: -i - 1, name, enabled: 1 }));
const total = (items, col) => items.reduce((sum, item) => sum + item[col], 0);
const text = (x) =>
  typeof x === "string" && x.trim().length >= 2 && x.length <= 160;
export const teachingActions = new Set([
  "assess",
  "follow",
  "teach",
  "contract",
  "approve",
  "disburse",
]);

export function teaching(db, all, run, staff, accounts, demo, branch = 0) {
  db.exec(`
CREATE TABLE IF NOT EXISTS taught(day TEXT,g INTEGER REFERENCES classes,teacher INTEGER,time TEXT,duration INTEGER,actor TEXT,PRIMARY KEY(day,g));
CREATE TABLE IF NOT EXISTS assessments(id INTEGER PRIMARY KEY,day TEXT,g INTEGER REFERENCES classes,title TEXT,scores TEXT,actor TEXT,version INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS followups(day TEXT,g INTEGER,s INTEGER,note TEXT,actor TEXT,PRIMARY KEY(day,g,s));
CREATE TABLE IF NOT EXISTS agreements(teacher INTEGER,month TEXT,kind TEXT,rate INTEGER,version INTEGER,PRIMARY KEY(teacher,month));
CREATE TABLE IF NOT EXISTS shares(payment INTEGER REFERENCES payments,g INTEGER REFERENCES classes,teacher INTEGER,amount INTEGER,PRIMARY KEY(payment,g));
CREATE TABLE IF NOT EXISTS approvals(teacher INTEGER,month TEXT,summary TEXT,actor TEXT,day TEXT,PRIMARY KEY(teacher,month));
CREATE TABLE IF NOT EXISTS salary_entries(expense INTEGER PRIMARY KEY REFERENCES expenses,teacher INTEGER,month TEXT,kind TEXT);
`);
  if (demo && !branch) {
    run(
      "INSERT OR IGNORE INTO staff(id,name,role) VALUES(1,'Salma Idrissi','Direction')",
    );
    for (const person of demoTeachers) {
      run(
        "INSERT OR IGNORE INTO staff(id,name,role) VALUES(?,?,'Professeur')",
        person.id,
        person.name,
      );
      run(
        "INSERT OR IGNORE INTO assignments SELECT id,? FROM classes WHERE teacher=?",
        person.id,
        person.name,
      );
    }
  }
  const team = () =>
    all(
      "SELECT id,name,enabled FROM staff WHERE branch=? AND role='Professeur' ORDER BY id<0 DESC,abs(id)",
      branch,
    );
  const owner = (g) => g.teacherId;
  // Freeze the split when the receipt is issued. Rounding cumulative shares keeps the total exact.
  function allocate(payment, bill, groups, amount, useId) {
    if (!bill.base || !bill.fee) return;
    const ratio =
      (bill.fee -
        bill.opening -
        (bill.registration || 0) -
        (bill.insurance || 0)) /
      bill.fee;
    const before = bill.paid || 0;
    const tuition =
      Math.round((before + amount) * ratio) - Math.round(before * ratio);
    let weight = 0,
      assigned = 0;
    for (const line of bill.lines) {
      const teacher = owner(groups.find((g) => g.id === line.id));
      check(teacher, "Affectation du professeur manquante.");
      weight += line.fee;
      const target = Math.round(tuition * (weight / bill.base));
      run(
        useId
          ? "INSERT INTO credit_shares VALUES(?,?,?,?)"
          : "INSERT INTO shares VALUES(?,?,?,?)",
        useId || payment,
        line.id,
        teacher,
        target - assigned,
      );
      assigned = target;
    }
  }
  function read(u, groups, students, day) {
    const teacher = u.role === "Professeur",
      director = u.role === "Direction",
      self = demo ? -1 : u.id;
    const visible = new Set(
      groups.filter((g) => !g.temporary).map((g) => g.id),
    );
    const roster = new Map(students.map((s) => [s.id, s]));
    const grades = all(
      "SELECT * FROM assessments WHERE scheduled>=0 ORDER BY id DESC",
    )
      .filter((a) => visible.has(a.g))
      .map((a) => {
        const scores = JSON.parse(a.scores);
        if (teacher)
          for (const id of Object.keys(scores))
            if (!roster.get(+id)?.ids.includes(a.g)) delete scores[id];
        return { ...a, scores };
      });
    const contacts = all("SELECT * FROM followups");
    const absences = [],
      lessons = [];
    const history = all(
      "SELECT r.day,r.g,r.marks,t.teacher,t.duration,t.time,c.teacher cover FROM rolls r LEFT JOIN taught t USING(day,g) LEFT JOIN covers c USING(day,g) ORDER BY r.day DESC,r.g",
    );
    const teamList = team();
    for (const h of history) {
      const g = groups.find((x) => x.id === h.g);
      if (!g || (g.temporary && h.day !== day)) continue;
      const marks = JSON.parse(h.marks);
      for (const [id, status] of Object.entries(marks)) {
        if (
          status !== "A" ||
          !roster.has(+id) ||
          (teacher && !roster.get(+id).ids.includes(h.g))
        )
          continue;
        const f = contacts.find(
          (x) => x.day === h.day && x.s === +id && x.g === h.g,
        );
        absences.push({
          date: h.day,
          g: h.g,
          s: +id,
          done: !!f,
          note: teacher ? undefined : f?.note,
        });
      }
      const change = all(
        "SELECT time FROM changes WHERE day=? AND g=?",
        h.day,
        h.g,
      )[0];
      const journalRoster =
        director || (teacher && (h.teacher ?? h.cover ?? owner(g)) === self)
          ? Object.keys(marks)
              .map(Number)
              .filter((id) => director || roster.get(id)?.ids.includes(h.g))
          : undefined;
      lessons.push({
        observations: director
          ? marks
          : teacher && visible.has(h.g)
            ? Object.fromEntries(
                Object.entries(marks).filter(([id]) =>
                  roster.get(+id)?.ids.includes(h.g),
                ),
              )
            : undefined,
        journalRoster,
        date: h.day,
        g: h.g,
        title: g.title,
        level: g.level,
        time: h.time || change?.time || g.time,
        duration: h.duration || g.duration,
        assigned: h.cover ?? owner(g),
        plannedCover: !!h.cover,
        confirmed: h.teacher,
        teacherName:
          teamList.find((x) => x.id === (h.teacher ?? h.cover))?.name ||
          g.teacher,
      });
    }
    const result = { grades, lessons, absences };
    if (!director && !teacher) return result;
    const list = teamList.filter((t) => director || t.id === self);
    const agreements = all("SELECT * FROM agreements ORDER BY month DESC");
    const posted = all("SELECT * FROM approvals");
    const entries = all(
      "SELECT a.teacher,a.month,a.kind,e.day,e.amount,e.method,e.id FROM salary_entries a JOIN expenses e ON e.id=a.expense ORDER BY e.id",
    );
    const hours = all(
      "SELECT t.*,c.title,c.level FROM taught t JOIN classes c ON t.g=c.id ORDER BY t.day,t.time",
    );
    const shares = all(
      "SELECT s.*,d.day,c.title,c.level FROM shares s JOIN tender d ON d.payment=s.payment JOIN classes c ON s.g=c.id LEFT JOIN cancellations x ON x.payment=s.payment WHERE x.payment IS NULL UNION ALL SELECT u.payment,s.g,s.teacher,s.amount,u.day,c.title,c.level FROM credit_shares s JOIN credit_uses u ON s.useId=u.id JOIN classes c ON s.g=c.id WHERE u.voided=0 ORDER BY 1",
    );
    const current = day.slice(0, 7);
    const periods = Array.from(
      new Set([
        current,
        ...all("SELECT month FROM periods").map((x) => x.month),
      ]),
    )
      .sort()
      .reverse();
    const statements = [];
    for (const person of list)
      for (const month of periods) {
        const id = person.id;
        const agreement = agreements.find(
          (a) => a.teacher === id && a.month <= month,
        );
        const matches = (x) => x.teacher === id && x.day.startsWith(month);
        const classes = hours.filter(matches),
          lines = shares.filter(matches);
        const duration = total(classes, "duration"),
          collected = total(lines, "amount");
        const rate = agreement?.rate || 0,
          kind = agreement?.kind;
        const earned =
          kind === "Horaire"
            ? Math.round((rate * duration) / 60)
            : kind === "Pourcentage"
              ? Math.round((collected * rate) / 100)
              : rate;
        const approved = posted.find(
          (a) => a.teacher === id && a.month === month,
        );
        const payouts = entries.filter(
          (e) => e.teacher === id && e.month === month,
        );
        const summary = approved
          ? JSON.parse(approved.summary)
          : {
              teacher: id,
              month,
              duration,
              collected,
              earned,
              agreement,
              classes,
              lines,
            };
        if (teacher && summary.agreement?.kind !== "Pourcentage") {
          delete summary.lines;
          delete summary.collected;
        }
        statements.push({
          ...summary,
          payouts,
          remaining: summary.earned - total(payouts, "amount"),
          approved: approved?.day,
          by: approved?.actor,
        });
      }
    return { ...result, team: list, statements, payMonths: periods };
  }
  function save(u, b, data) {
    const { groups, day, students } = data;
    const director = u.role === "Direction",
      actor = u.name || u.role,
      month = day.slice(0, 7);
    const log = (msg) => {
      if (!demo) staff.record(u.id, msg);
    };
    const group = groups.find((g) => g.id === b.g);
    if (b.action === "assess") {
      check(
        group &&
          !group.temporary &&
          u.role !== "Secrétariat" &&
          text(b.title) &&
          b.scores &&
          typeof b.scores === "object" &&
          !Array.isArray(b.scores),
        "Vérifiez le groupe et le titre.",
      );
      const weight =
        b.weight ?? data.grades.find((x) => x.id === b.id)?.weight ?? 1;
      check(
        Number.isInteger(weight) && weight >= 1 && weight <= 100,
        "Coefficient invalide.",
      );
      const ids = students
        .filter((s) => !s.archived && s.ids.includes(group.id))
        .map((s) => String(s.id));
      check(
        Object.keys(b.scores).length &&
          Object.entries(b.scores).every(
            ([id, n]) =>
              ids.includes(id) && Number.isFinite(n) && n >= 0 && n <= 20,
          ),
        "Notes attendues entre 0 et 20.",
      );
      if (b.id) {
        const old = all(
          "SELECT * FROM assessments WHERE id=? AND g=? AND scheduled>=0",
          b.id,
          group.id,
        )[0];
        check(
          old && old.day <= day && old.version === b.version,
          "Évaluation modifiée. Rouvrez la liste.",
        );
        const previous = JSON.parse(old.scores);
        for (const id of ids) delete previous[id];
        run(
          "UPDATE assessments SET scores=?,title=?,actor=?,weight=?,version=version+1 WHERE id=?",
          JSON.stringify({ ...previous, ...b.scores }),
          b.title.trim(),
          actor,
          weight,
          b.id,
        );
      } else
        run(
          "INSERT INTO assessments(day,g,title,scores,actor,weight) VALUES(?,?,?,?,?,?)",
          day,
          group.id,
          b.title.trim(),
          JSON.stringify(b.scores),
          actor,
          weight,
        );
      log("Évaluation · " + group.title + " · " + b.title.trim());
      return;
    }
    if (b.action === "follow") {
      check(
        u.role !== "Professeur" &&
          text(b.note) &&
          data.absences.some(
            (a) => a.s === b.s && a.g === b.g && a.date === b.date && !a.done,
          ),
        "Absence non disponible ou déjà traitée.",
      );
      run(
        "INSERT INTO followups VALUES(?,?,?,?,?)",
        b.date,
        b.g,
        b.s,
        b.note.trim(),
        actor,
      );
      log("Suivi absence #" + b.s + " · " + b.date);
      return;
    }
    check(director, "Accès réservé à la direction.");
    const person = data.team.find((x) => x.id === b.teacher);
    const st = data.statements.find(
      (x) => x.teacher === b.teacher && x.month === b.month,
    );
    check(person && st, "Professeur ou période indisponible.");
    if (b.action === "teach") {
      const entry = data.lessons.find((x) => x.g === b.g && x.date === b.date);
      check(
        entry &&
          !entry.confirmed &&
          b.date.startsWith(b.month) &&
          !st.approved &&
          person.enabled,
        "Séance indisponible ou mois validé.",
      );
      check(
        Number.isInteger(b.duration) &&
          b.duration > 0 &&
          b.duration <= entry.duration &&
          minutes(entry.time) + b.duration <= 1440,
        "Vérifiez les minutes réalisées.",
      );
      const slot = { time: entry.time, duration: b.duration };
      const blocks = all(
        "SELECT time,duration,days FROM blocks WHERE teacher=? AND start<=? AND end>=?",
        b.teacher,
        b.date,
        b.date,
      );
      check(
        !blocks.some(
          (x) =>
            JSON.parse(x.days).includes(new Date(b.date).getUTCDay()) &&
            overlap(slot, x),
        ),
        "Professeur indisponible à cet horaire.",
      );
      const conflicts = all(
        "SELECT time,duration FROM taught WHERE day=? AND teacher=?",
        b.date,
        b.teacher,
      );
      check(
        !conflicts.some((c) => overlap(slot, c)),
        "Professeur déjà occupé.",
      );
      if (b.teacher !== entry.assigned) {
        for (const other of groups) {
          const replacement = all(
            "SELECT teacher FROM covers WHERE day=? AND g=?",
            b.date,
            other.id,
          )[0];
          if ((replacement?.teacher ?? owner(other)) !== b.teacher) continue;
          const change = all(
            "SELECT time FROM changes WHERE day=? AND g=?",
            b.date,
            other.id,
          )[0];
          const planned = occurrence(
            { ...other, changes: change ? { [b.date]: change } : {} },
            b.date,
            [],
          );
          check(
            !planned || !overlap(slot, planned),
            "Le remplaçant a déjà un cours.",
          );
        }
      }
      run(
        "INSERT INTO taught VALUES(?,?,?,?,?,?)",
        b.date,
        b.g,
        b.teacher,
        entry.time,
        b.duration,
        actor,
      );
      log(
        "Heures validées · " +
          person.name +
          " · " +
          b.date +
          " · " +
          b.duration +
          " min",
      );
      return;
    }
    if (b.action === "contract") {
      check(
        !st.approved &&
          ["Fixe", "Horaire", "Pourcentage"].includes(b.kind) &&
          Number.isInteger(b.rate) &&
          b.rate > 0 &&
          b.rate <= (b.kind === "Pourcentage" ? 100 : 1000000),
        "Contrat invalide ou mois verrouillé.",
      );
      check(
        (st.agreement?.version ?? 0) === b.version &&
          (st.agreement?.month ?? null) === b.from,
        "Accord modifié. Actualisez le relevé.",
      );
      // A historic change must not silently rewrite other open months.
      check(
        b.month === month || !st.agreement,
        "Seul le mois courant peut être modifié.",
      );
      run(
        "INSERT OR REPLACE INTO agreements VALUES(?,?,?,?,?)",
        b.teacher,
        b.month,
        b.kind,
        b.rate,
        b.version + 1,
      );
      log(
        "Accord · " +
          person.name +
          " · " +
          b.month +
          " · " +
          b.kind +
          " " +
          b.rate,
      );
      return;
    }
    check(st.agreement, "Définissez d’abord le mode de rémunération.");
    if (b.action === "approve") {
      check(
        b.month < month && !st.approved && st.remaining >= 0,
        "Validez un mois terminé sans trop-perçu.",
      );
      check(
        !data.lessons.some(
          (x) =>
            x.assigned === person.id &&
            x.date.startsWith(b.month) &&
            !x.confirmed,
        ),
        "Des séances restent à confirmer.",
      );
      check(
        b.expected === st.remaining &&
          b.earned === st.earned &&
          b.version === st.agreement.version,
        "Relevé modifié. Rouvrez le relevé.",
      );
      const { payouts, remaining, ...summary } = st;
      run(
        "INSERT INTO approvals VALUES(?,?,?,?,?)",
        b.teacher,
        b.month,
        JSON.stringify(summary),
        actor,
        day,
      );
      log(
        "Relevé validé · " +
          person.name +
          " · " +
          b.month +
          " · " +
          st.earned +
          " DH",
      );
      return;
    }
    check(
      b.action === "disburse" &&
        typeof b.token === "string" &&
        b.token.length >= 10,
    );
    const prior = all(
      "SELECT * FROM salary_entries a JOIN expenses e ON e.id=a.expense WHERE token=?",
      b.token,
    )[0];
    if (prior) {
      check(
        prior.teacher === b.teacher &&
          prior.month === b.month &&
          prior.amount === b.amount &&
          prior.method === b.method,
      );
      return;
    }
    check(
      data.methods.includes(b.method) &&
        b.amount > 0 &&
        b.amount <= st.remaining &&
        b.expected === st.remaining,
      "Montant supérieur au solde ou relevé modifié.",
    );
    const kind = st.approved ? "Règlement" : "Avance";
    accounts.save(
      u,
      {
        action: "expense",
        day,
        method: b.method,
        category: "Salaires",
        amount: b.amount,
        label: kind + " · " + person.name + " · " + b.month,
        token: b.token,
      },
      data,
    );
    run(
      "INSERT INTO salary_entries SELECT id,?,?,? FROM expenses WHERE token=?",
      person.id,
      b.month,
      kind,
      b.token,
    );
    log(kind + " · " + person.name + " · " + b.amount + " DH");
  }
  return { read, save, allocate };
}
