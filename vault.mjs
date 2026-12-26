import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
} from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  readdirSync,
  renameSync,
  mkdtempSync,
  rmSync,
  statSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import {
  Worker,
  isMainThread,
  parentPort,
  workerData,
} from "node:worker_threads";
import { snapshot, verify } from "./snapshot.mjs";

const header = Buffer.from("EDUMATE1");
const options = { mode: 0o600, flag: "wx" };
function privateFolder(path) {
  mkdirSync(path, { recursive: true, mode: 0o700 });
}
function openArchive(path, key) {
  const data = readFileSync(path);
  if (!data.subarray(0, 8).equals(header) || data.length < 37)
    throw Error("Archive non reconnue.");
  const decipher = createDecipheriv("aes-256-gcm", key, data.subarray(8, 20));
  decipher.setAAD(header);
  decipher.setAuthTag(data.subarray(20, 36));
  return Buffer.concat([decipher.update(data.subarray(36)), decipher.final()]);
}
function inspect(path) {
  const copy = new DatabaseSync(path, { readOnly: true });
  try {
    verify(copy);
    const tables = [
      "students",
      "payments",
      "rolls",
      "approvals",
      "salary_entries",
    ];
    return Object.fromEntries(
      tables.map((t) => [
        t,
        copy.prepare("SELECT count(*) n FROM " + t).get().n,
      ]),
    );
  } finally {
    copy.close();
  }
}
// The recovered copy is created exclusively, never in place of the live centre.
export function recoverArchive(path, keyPath, target) {
  const bytes = openArchive(path, readFileSync(keyPath));
  privateFolder(dirname(target));
  const temp = mkdtempSync(join(dirname(target), ".restore-"));
  try {
    const check = join(temp, "verify.sqlite");
    writeFileSync(check, bytes, options);
    const counts = inspect(check);
    writeFileSync(target, bytes, options);
    return counts;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
function loadKey(path, first) {
  if (!existsSync(path)) {
    if (!first) throw Error("Clé de sauvegarde manquante.");
    privateFolder(dirname(path));
    writeFileSync(path, randomBytes(32), { ...options, flush: true });
  }
  const key = readFileSync(path);
  if (key.length !== 32) throw Error("Clé non valide.");
  return key;
}
const namePattern = /^\d{13}-(auto|manual|close)-[a-f0-9-]{36}\.edu$/;
function inventory(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((f) => f.isFile() && namePattern.test(f.name))
    .map((f) => f.name)
    .sort()
    .reverse();
}
export function protect({ source, dir, keyPath, kind }) {
  privateFolder(dir);
  const previous = inventory(dir);
  const key = loadKey(keyPath, !previous.length);
  if (previous.length) openArchive(join(dir, previous[0]), key);
  const temp = mkdtempSync(join(dirname(source), ".protect-"));
  const name = Date.now() + "-" + kind + "-" + randomUUID() + ".edu";
  const staged = join(dir, "." + name + ".partial");
  try {
    const raw = join(temp, "copy.sqlite");
    snapshot(source, raw);
    const bytes = readFileSync(raw);
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(header);
    const body = Buffer.concat([cipher.update(bytes), cipher.final()]);
    writeFileSync(
      staged,
      Buffer.concat([header, iv, cipher.getAuthTag(), body]),
      { ...options, flush: true },
    );
    const recovered = openArchive(staged, key);
    if (!bytes.equals(recovered)) throw Error("Échec de la vérification.");
    const counts = inspect(raw);
    renameSync(staged, join(dir, name));
    return { name, counts };
  } finally {
    rmSync(temp, { recursive: true, force: true });
    rmSync(staged, { force: true });
  }
}
if (!isMainThread && workerData?.type === "backup") {
  try {
    parentPort.postMessage(protect(workerData));
  } catch (e) {
    parentPort.postMessage({ error: e.code || "CHECK" });
  }
}
export function vault(source, options = {}) {
  const root = dirname(resolve(source));
  const dir = resolve(options.dir || join(root, "backups", "protected"));
  const keyPath = resolve(
    options.keyPath || join(root, ".edumate", "backup.key"),
  );
  let error = null,
    pending = null,
    dirty = true,
    queued = null,
    closed = false,
    last = null,
    files = [];
  const interval = options.interval ?? 3600000;
  function scan() {
    files = inventory(dir);
    last = files[0]
      ? {
          name: files[0],
          time: Number(files[0].slice(0, 13)),
          size: statSync(join(dir, files[0])).size,
        }
      : null;
  }
  try {
    scan();
  } catch {
    error = "Stockage inaccessible.";
  }
  function status() {
    return {
      error,
      last,
      count: files.length,
      running: !!pending,
      dirty,
      minutes: Math.round(interval / 60000),
    };
  }
  function start(kind = "auto") {
    if (closed) return;
    if (pending) {
      // Keep one follow-up snapshot. A cash close always has priority.
      if (kind === "close" || (kind === "manual" && !queued)) queued = kind;
      return pending;
    }
    dirty = false;
    error = null;
    const work = new Promise((resolve, reject) => {
      const worker = new Worker(new URL(import.meta.url), {
        workerData: { type: "backup", source, dir, keyPath, kind },
      });
      worker.once("error", reject);
      worker.once("message", (m) =>
        m.error ? reject(Error(m.error)) : resolve(m),
      );
      worker.once("exit", () => reject(Error("Interruption")));
    });
    pending = work
      .then(() => scan())
      .catch(() => {
        dirty = true;
        error =
          "Sauvegarde impossible. Vérifiez la clé, les droits, l’espace libre et la dernière archive.";
      })
      .finally(() => {
        pending = null;
        if (queued && !closed) {
          const next = queued;
          queued = null;
          return start(next);
        }
      });
    return pending;
  }
  const tick = () => {
    if (dirty && !pending) start();
  };
  const timer = setInterval(tick, interval);
  timer.unref();
  return {
    status,
    start,
    changed() {
      dirty = true;
    },
    stop() {
      closed = true;
      clearInterval(timer);
      return pending;
    },
  };
}
if (isMainThread && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [
    archive,
    keyPath = process.env.EDUMATE_BACKUP_KEY || ".edumate/backup.key",
    target = "recovered.sqlite",
  ] = process.argv.slice(2);
  if (!archive) throw Error("Indiquez le chemin du fichier .edu");
  const counts = recoverArchive(archive, keyPath, target);
  console.log("Copie vérifiée · " + target, counts);
}
