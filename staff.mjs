import {
  randomInt,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
const random = () => randomBytes(32).toString("hex");
const hash = (password, salt) =>
  scryptSync(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 67108864 });
export function validate(ok, msg = "Données invalides") {
  if (!ok) throw Error(msg);
}
const text = (v, max = 80) =>
  typeof v === "string" && v.trim().length >= 2 && v.length <= max;
export function office(db, all, run, branch = 0, sessions = new Map()) {
  db.exec(`
CREATE TABLE IF NOT EXISTS centre(name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS staff(id INTEGER PRIMARY KEY,name TEXT,login TEXT UNIQUE,role TEXT,salt TEXT,digest BLOB,enabled INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS recovery(id INTEGER PRIMARY KEY REFERENCES staff,salt TEXT,digest BLOB);
CREATE TABLE IF NOT EXISTS assignments(g INTEGER PRIMARY KEY REFERENCES classes,teacher INTEGER REFERENCES staff);
CREATE TABLE IF NOT EXISTS activity(id INTEGER PRIMARY KEY,actor INTEGER REFERENCES staff,label TEXT,stamp TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS collections(payment INTEGER PRIMARY KEY REFERENCES payments,actor INTEGER REFERENCES staff,stamp TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS cancellations(payment INTEGER PRIMARY KEY REFERENCES payments,actor INTEGER REFERENCES staff,reason TEXT,stamp TEXT DEFAULT CURRENT_TIMESTAMP);
`);
  if (!all("PRAGMA table_info(staff)").some((c) => c.name === "branch"))
    db.exec("ALTER TABLE staff ADD COLUMN branch INTEGER NOT NULL DEFAULT 0");
  let attempts = [];
  const record = (actor, label) =>
    run("INSERT INTO activity(actor,label) VALUES(?,?)", actor, label);
  const setup = () => !all("SELECT 1 FROM centre").length;
  function create(b, role) {
    validate(
      text(b.name) &&
        typeof b.login === "string" &&
        /^[a-z0-9._-]{3,40}$/i.test(b.login),
      "Nom ou identifiant invalide (3 à 40 caractères simples).",
    );
    validate(
      typeof b.password === "string" &&
        b.password.trim().length >= 12 &&
        b.password.length <= 128,
      "Choisissez un mot de passe de 12 à 128 caractères.",
    );
    const salt = random(),
      login = b.login.toLowerCase();
    validate(
      !all("SELECT 1 FROM staff WHERE login=?", login).length,
      "Identifiant déjà utilisé.",
    );
    return run(
      "INSERT INTO staff(branch,name,login,role,salt,digest) VALUES(?,?,?,?,?,?)",
      branch,
      b.name.trim(),
      login,
      role,
      salt,
      hash(b.password, salt),
    ).lastInsertRowid;
  }
  function login(b) {
    let id;
    if (b.action === "setup") {
      validate(
        setup() && text(b.centre),
        "Centre déjà configuré ou nom invalide.",
      );
      id = create(b, "Direction");
      run("INSERT INTO centre VALUES(?)", b.centre.trim());
      record(id, "Ouverture du centre");
    } else {
      attempts = attempts.filter((t) => Date.now() - t < 60000);
      validate(
        attempts.length < 10,
        "Patientez une minute avant de réessayer.",
      );
      attempts.push(Date.now());
      const u = all(
        "SELECT * FROM staff WHERE login=?",
        String(b.login).toLowerCase(),
      )[0];
      validate(typeof b.password === "string" && b.password.length <= 128);
      const digest = hash(b.password, u?.salt || "unknown");
      validate(
        u?.enabled && timingSafeEqual(u.digest, digest),
        "Identifiant ou mot de passe incorrect.",
      );
      id = u.id;
      attempts.pop();
    }
    return startSession(id, b.device);
  }
  function startSession(id, device, paired = false) {
    for (const [token, s] of sessions)
      if (s.until < Date.now()) sessions.delete(token);
    const token = random();
    sessions.set(token, {
      id,
      sid: random(),
      label:
        typeof device === "string" && device.trim()
          ? device.trim().slice(0, 50)
          : "Navigateur",
      paired,
      started: Date.now(),
      until: Date.now() + 8 * 3600000,
    });
    return { token };
  }
  // Only the issuing session can approve. The QR is consumed at the first claim.
  const invitations = new Map();
  function pair(u, b) {
    const now = Date.now();
    const active = new Set(
      [...sessions.values()].filter((s) => s.until > now).map((s) => s.sid),
    );
    for (const [key, item] of invitations)
      if (item.until <= now || !active.has(item.sid)) invitations.delete(key);
    if (b.action === "pairStart") {
      validate(u, "Reconnectez-vous.");
      for (const [key, item] of invitations)
        if (item.sid === u.sid) invitations.delete(key);
      const invite = random(),
        until = Math.min(now + 120000, u.expires);
      invitations.set(invite, { sid: u.sid, id: u.id, until });
      return { invite, until };
    }
    const item = invitations.get(b.invite);
    validate(item, "Invitation expirée ou annulée.");
    if (b.action === "pairClaim") {
      validate(
        !item.claim && text(b.device, 50),
        "Code déjà utilisé ou nom invalide.",
      );
      item.claim = random();
      item.label = b.device.trim();
      item.code = String(randomInt(100000, 1000000));
      return { claim: item.claim, code: item.code, until: item.until };
    }
    if (b.action === "pairCollect") {
      validate(item.claim && item.claim === b.claim, "Demande invalide.");
      if (!item.approved) return { pending: true };
      invitations.delete(b.invite);
      record(item.id, "Téléphone associé · " + item.label);
      return startSession(item.id, item.label, true);
    }
    validate(u && item.sid === u.sid, "Accès refusé.");
    if (b.action === "pairCancel") {
      invitations.delete(b.invite);
      return {};
    }
    if (b.action === "pairStatus")
      return { label: item.label, code: item.code, approved: item.approved };
    validate(
      b.action === "pairApprove" &&
        item.claim &&
        !item.approved &&
        b.code === item.code,
      "Vérifiez le code du téléphone.",
    );
    verify(u, b.current);
    item.approved = true;
    return { approved: true };
  }
  function user(token) {
    const s = sessions.get(token);
    if (s && s.until > Date.now()) {
      const profile = all(
        "SELECT id,name,role,branch FROM staff WHERE id=? AND enabled=1",
        s.id,
      )[0];
      if (profile) return { ...profile, sid: s.sid, expires: s.until };
    }
  }
  function access(u, b) {
    if (b.action === "revoke") {
      const entry = Array.from(sessions).find(([, s]) => s.sid === b.sid);
      validate(
        entry &&
          b.sid !== u.sid &&
          (u.role === "Direction" || entry[1].id === u.id),
        "Session indisponible.",
      );
      sessions.delete(entry[0]);
      record(u.id, "Déconnexion de la session du compte #" + entry[1].id);
      return;
    }
    const id = b.id ?? u.id;
    validate(
      (id === u.id || u.role === "Direction") &&
        all("SELECT id FROM staff WHERE id=?", id).length,
      "Accès refusé.",
    );
    validate(
      typeof b.password === "string" &&
        b.password.trim().length >= 12 &&
        b.password.length <= 128,
      "Choisissez 12 à 128 caractères.",
    );
    verify(u, b.current);
    changePassword(id, b.password, u.sid);
    record(u.id, "Nouveau mot de passe du compte #" + id);
  }
  function verify(u, current) {
    const me = all("SELECT salt,digest FROM staff WHERE id=?", u.id)[0];
    attempts = attempts.filter((t) => Date.now() - t < 60000);
    validate(attempts.length < 10, "Patientez une minute avant de réessayer.");
    attempts.push(Date.now());
    validate(
      typeof current === "string" &&
        current.length <= 128 &&
        timingSafeEqual(me.digest, hash(current, me.salt)),
      "Mot de passe actuel incorrect.",
    );
    attempts.pop();
  }
  function issue(u, b) {
    validate(u.role === "Direction", "Accès réservé à la direction.");
    verify(u, b.current);
    const code = randomBytes(20).toString("hex").match(/.{8}/g).join("-");
    const salt = random();
    run(
      "INSERT OR REPLACE INTO recovery VALUES(?,?,?)",
      u.id,
      salt,
      hash(code, salt),
    );
    record(u.id, "Code de secours renouvelé");
    return { code };
  }
  function recover(b) {
    validate(
      typeof b.password === "string" &&
        b.password.trim().length >= 12 &&
        b.password.length <= 128,
      "Choisissez 12 à 128 caractères.",
    );
    validate(typeof b.code === "string" && b.code.length <= 100);
    attempts = attempts.filter((t) => Date.now() - t < 60000);
    validate(attempts.length < 10, "Patientez une minute avant de réessayer.");
    attempts.push(Date.now());
    const key = all(
      "SELECT r.* FROM recovery r JOIN staff u ON r.id=u.id WHERE u.role='Direction' AND u.enabled=1 AND u.login=?",
      String(b.login).toLowerCase(),
    )[0];
    const digest = hash(b.code.trim().toLowerCase(), key?.salt || "unknown");
    validate(
      key && timingSafeEqual(key.digest, digest),
      "Identifiant ou code de secours invalide.",
    );
    attempts.pop();
    changePassword(key.id, b.password);
    record(key.id, "Compte de direction récupéré · sessions fermées");
    return { ok: true };
  }
  function changePassword(id, password, keep) {
    run("DELETE FROM recovery WHERE id=?", id);
    const salt = random();
    run(
      "UPDATE staff SET salt=?,digest=? WHERE id=?",
      salt,
      hash(password, salt),
      id,
    );
    for (const [token, s] of sessions)
      if (s.id === id && s.sid !== keep) sessions.delete(token);
  }
  function admin(u, b, demo = false) {
    validate(u.role === "Direction", "Accès réservé à la direction.");
    switch (b.action) {
      case "staff": {
        validate(["Professeur", "Secrétariat"].includes(b.role));
        let id;
        if (demo) {
          validate(b.role === "Professeur" && text(b.name));
          id = run(
            "INSERT INTO staff(branch,name,role) VALUES(?,?,?)",
            branch,
            b.name.trim(),
            b.role,
          ).lastInsertRowid;
        } else id = create(b, b.role);
        record(u.id, "Création du compte #" + id + " · " + b.role);
        return id;
      }
      case "enable": {
        const x = all(
          "SELECT * FROM staff WHERE branch=? AND id=? AND role!='Direction'",
          branch,
          b.id,
        )[0];
        validate(x && typeof b.enabled === "boolean");
        run("UPDATE staff SET enabled=? WHERE id=?", Number(b.enabled), b.id);
        for (const [key, s] of sessions)
          if (s.id === b.id) sessions.delete(key);
        record(
          u.id,
          (b.enabled ? "Activation" : "Suspension") + " du compte #" + b.id,
        );
        break;
      }
      case "group": {
        const teacher = all(
          "SELECT name FROM staff WHERE branch=? AND id=? AND enabled=1 AND role='Professeur'",
          branch,
          b.teacher,
        )[0];
        validate(
          teacher &&
            text(b.title) &&
            text(b.level) &&
            typeof b.room === "string" &&
            b.room.trim() &&
            b.room.length <= 40 &&
            /^([01]\d|2[0-3]):[0-5]\d$/.test(b.time) &&
            Number.isSafeInteger(b.fee) &&
            b.fee > 0 &&
            b.fee <= 100000,
        );
        const id = run(
          "INSERT INTO classes VALUES(NULL,?,?,?,?,?,?)",
          b.title.trim(),
          b.level.trim(),
          teacher.name,
          b.time,
          b.room.trim(),
          b.fee,
        ).lastInsertRowid;
        run("INSERT INTO assignments VALUES(?,?)", id, b.teacher);
        record(u.id, "Création du groupe #" + id + " · " + b.title);
        return id;
      }
      default:
        validate(false);
    }
  }
  function info(u) {
    const details = { user: u, centre: all("SELECT name FROM centre")[0].name };
    details.devices = Array.from(sessions.values())
      .filter(
        (s) =>
          s.until > Date.now() && (u.role === "Direction" || s.id === u.id),
      )
      .map(({ sid, id, label, started, paired }) => ({
        paired,
        sid,
        id,
        label,
        started,
        current: sid === u.sid,
      }));
    if (u.role === "Direction") {
      details.hasRecovery = !!all("SELECT 1 FROM recovery WHERE id=?", u.id)
        .length;
      details.staff = all(
        "SELECT id,name,login,role,enabled FROM staff WHERE branch=? OR role='Direction' ORDER BY id",
        branch,
      );
      details.devices = details.devices.filter((d) =>
        details.staff.some((person) => person.id === d.id),
      );
      details.activity = all(
        "SELECT a.*,s.name FROM activity a JOIN staff s ON s.id=a.actor ORDER BY a.id DESC LIMIT 50",
      );
    }
    return details;
  }
  return {
    login,
    pair,
    issue,
    recover,
    access,
    user,
    setup,
    admin,
    record,
    info,
    logout: (token) => sessions.delete(token),
  };
}
