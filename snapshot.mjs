import { DatabaseSync } from "node:sqlite";
import { mkdirSync, openSync, closeSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { dirname } from "node:path";
export function verify(db) {
  if (
    db.prepare("PRAGMA integrity_check").get().integrity_check !== "ok" ||
    db.prepare("PRAGMA foreign_key_check").get()
  )
    throw Error("Base incohérente");
  if (
    !db.prepare("SELECT 1 FROM centre,staff WHERE staff.role='Direction'").get()
  )
    throw Error("Centre pilote non configuré");
  const objects = new Set(
    db
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all()
      .map((x) => x.name),
  );
  if (objects.has("branches")) {
    if (!objects.has("transfers"))
      throw Error("Historique des transferts absent");
    const localTables = [...objects].filter(
      (k) =>
        !/^site\d+_|^sqlite_/.test(k) &&
        !["staff", "recovery", "branches", "transfers"].includes(k),
    );
    for (const { id } of db.prepare("SELECT id FROM branches").all()) {
      if (localTables.some((k) => !objects.has("site" + id + "_" + k)))
        throw Error("Site incomplet · " + id);
    }
  }
  for (const table of [
    ...(db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='identities'",
      )
      .get()
      ? ["issued_docs"]
      : []),
    ...(db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='covers'",
      )
      .get()
      ? ["blocks"]
      : []),
    ...(db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='products'",
      )
      .get()
      ? [
          "suppliers",
          "purchases",
          "supplier_payments",
          "stock_moves",
          "stock_requests",
          "bank_checks",
        ]
      : []),
    ...(db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='centre_profile'",
      )
      .get()
      ? ["pathways", "progress_log"]
      : []),
    ...(db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='contact_settings'",
      )
      .get()
      ? ["message_log"]
      : []),
    ...(db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='cards'",
      )
      .get()
      ? ["arrivals", "leads", "lead_history"]
      : []),
    ...(db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='pack_offers'",
      )
      .get()
      ? ["pack_accounts", "pack_sales", "pack_usage", "rooms", "class_prices"]
      : []),
    ...(db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='taught'",
      )
      .get()
      ? [
          "taught",
          "assessments",
          "followups",
          "agreements",
          "shares",
          "approvals",
          "salary_entries",
        ]
      : []),
    "staff",
    "classes",
    "students",
    "payments",
    "rolls",
    "activity",
    "assignments",
    "collections",
    "cancellations",
    ...(db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='periods'",
      )
      .get()
      ? [
          "periods",
          "bills",
          "tender",
          "expenses",
          "closings",
          "adjustments",
          "memberships",
          "profiles",
          "timetable",
          "closures",
          "changes",
        ]
      : []),
  ])
    db.prepare("SELECT 1 FROM " + table + " LIMIT 1").get();
}
export function snapshot(source, target) {
  const db = new DatabaseSync(source, { readOnly: true });
  try {
    db.exec("PRAGMA busy_timeout = 3000");
    verify(db);
    mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
    closeSync(openSync(target, "wx", 0o600));
    db.prepare("VACUUM INTO ?").run(target);
    const copy = new DatabaseSync(target, { readOnly: true });
    try {
      verify(copy);
    } finally {
      copy.close();
    }
  } finally {
    db.close();
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const from = process.argv[2],
    dest = from
      ? "recovered.sqlite"
      : "backups/centre-" +
        new Date().toISOString().replaceAll(":", "-") +
        ".sqlite";
  snapshot(from || "pilot.sqlite", dest);
  console.log("Copie vérifiée · " + dest);
}
