import { profiles, levels } from "./pathways.mjs";
import { validate as check } from "./staff.mjs";

export function programmes(db, all, run, staff) {
  db.exec(`
CREATE TABLE IF NOT EXISTS centre_profile(id INTEGER PRIMARY KEY CHECK(id=1),kind TEXT,revision INTEGER);
INSERT OR IGNORE INTO centre_profile VALUES(1,'school',0);
CREATE TABLE IF NOT EXISTS pathways(g INTEGER PRIMARY KEY REFERENCES classes,kind TEXT,detail TEXT,cefr TEXT,revision INTEGER);
CREATE TABLE IF NOT EXISTS progress_log(id INTEGER PRIMARY KEY,s INTEGER REFERENCES students,g INTEGER REFERENCES classes,event TEXT,level TEXT,day TEXT,student TEXT,actor TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS one_completion ON progress_log(s,g) WHERE event='complete';
`);
  function read(groups, teacher) {
    const paths = new Map(all("SELECT * FROM pathways").map((p) => [p.g, p]));
    for (const g of groups) if (paths.has(g.id)) g.path = paths.get(g.id);
    return teacher
      ? {}
      : {
          centreProfile: all("SELECT kind,revision FROM centre_profile")[0],
          progress: all("SELECT * FROM progress_log ORDER BY id DESC"),
        };
  }
  function assign(g, b, previous) {
    check(
      typeof b.kind === "string" && Object.hasOwn(profiles, b.kind),
      "Profil invalide.",
    );
    check(
      b.pathRevision === (previous?.revision ?? 0) &&
        !all("SELECT 1 FROM progress_log WHERE g=? LIMIT 1", g).length,
      "Parcours modifié ou déjà utilisé.",
    );
    check(
      typeof b.detail === "string" &&
        b.detail.trim().length >= 2 &&
        b.detail.length <= 80,
      "Précisez le parcours.",
    );
    check(b.kind !== "language" || levels.includes(b.cefr), "Niveau invalide.");
    run(
      "INSERT OR REPLACE INTO pathways VALUES(?,?,?,?,?)",
      g,
      b.kind,
      b.detail.trim(),
      b.kind === "language" ? b.cefr : null,
      b.pathRevision + 1,
    );
  }
  function save(u, b, data) {
    const director = u.role === "Direction";
    check(
      director || (b.action === "placement" && u.role === "Secrétariat"),
      "Accès réservé à la direction.",
    );
    const log = (label) => {
      if (u.id) staff.record(u.id, label);
    };
    if (b.action === "centreProfile") {
      check(
        typeof b.kind === "string" &&
          Object.hasOwn(profiles, b.kind) &&
          b.revision === data.centreProfile.revision,
        "Profil modifié ou invalide.",
      );
      run("UPDATE centre_profile SET kind=?, revision=revision+1", b.kind);
      return log("Profil · " + profiles[b.kind]);
    }
    const g = data.groups.find((x) => x.id === b.g);
    check(g, "Classe introuvable.");
    if (b.action === "pathway") {
      assign(g.id, b, g.path);
      return log("Parcours · #" + g.id + " · " + profiles[b.kind]);
    }
    const s = data.students.find((x) => x.id === b.s);
    check(
      s &&
        !s.archived &&
        s.ids.includes(g.id) &&
        s.revision === b.revision &&
        g.path &&
        g.path.revision === b.pathRevision,
      "Dossier ou parcours modifié.",
    );
    const latest = data.progress.find((x) => x.g === g.id && x.s === s.id);
    check(
      (latest?.id ?? 0) === b.last && latest?.event !== "complete",
      "Progression modifiée ou déjà validée.",
    );
    const placement = b.action === "placement";
    if (placement)
      check(
        g.path.kind === "language" &&
          levels.includes(b.level) &&
          latest?.level !== b.level,
        "Niveau invalide ou déjà enregistré.",
      );
    else
      check(
        b.confirm === true && g.start <= data.day,
        "Confirmez le suivi après le début des cours.",
      );
    run(
      "INSERT INTO progress_log(s,g,event,level,day,student,actor) VALUES(?,?,?,?,?,?,?)",
      s.id,
      g.id,
      b.action,
      placement ? b.level : g.path.cefr,
      data.day,
      s.name,
      u.name || u.role,
    );
    log(
      (placement ? "Positionnement" : "Attestation") +
        " · élève #" +
        s.id +
        " · groupe #" +
        g.id,
    );
  }
  return { read, save, assign };
}
