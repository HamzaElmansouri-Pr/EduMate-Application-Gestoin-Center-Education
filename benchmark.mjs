import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { app } from "./server.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";

const dir = mkdtempSync(join(tmpdir(), "edumate-benchmark-"));
const file = join(dir, "fiction.sqlite");
const day = "2026-12-26";
let browser, server;
try {
  const db = new DatabaseSync(file);
  db.exec(`
 CREATE TABLE classes(id INTEGER PRIMARY KEY,title TEXT,level TEXT,teacher TEXT,time TEXT,room TEXT,fee INTEGER);
 CREATE TABLE students(id INTEGER PRIMARY KEY,name TEXT,phone TEXT,g INTEGER REFERENCES classes,joined TEXT);
 BEGIN;
 WITH RECURSIVE n(id) AS (SELECT 1 UNION ALL SELECT id+1 FROM n WHERE id<200)
 INSERT INTO classes SELECT id,'Anglais','B1 · '||id,'Prof '||id,'15:00','Salle '||id,250 FROM n;
 WITH RECURSIVE n(id) AS (SELECT 1 UNION ALL SELECT id+1 FROM n WHERE id<5000)
 INSERT INTO students SELECT id,'Élève '||id,'',1+(id-1)%200,'2026-12-01' FROM n;
 COMMIT;`);
  db.close();
  server = app(file, { demo: true, clock: () => day }).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const url = "http://127.0.0.1:" + server.address().port;
  const metrics = {};
  async function time(label, fn) {
    const start = performance.now();
    const result = await fn();
    metrics[label] = Math.round(performance.now() - start);
    return result;
  }
  const snapshot = await time("coldReadMs", async () =>
    (await fetch(url + "/api")).json(),
  );
  assert.equal(snapshot.students.length, 5000);
  assert.equal(snapshot.bills.length, 5000);
  const first = await fetch(url + "/api");
  metrics.snapshotBytes = (await first.arrayBuffer()).byteLength;
  const etag = first.headers.get("etag");
  await time("unchangedReadMs", async () => {
    const next = await fetch(url + "/api", {
      headers: etag ? { "If-None-Match": etag } : {},
    });
    metrics.unchangedBytes = (await next.arrayBuffer()).byteLength;
    if (etag) assert.equal(next.status, 304);
  });
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(20000);
  await time("dashboardMs", async () => {
    await page.goto(url);
    await page.locator(".stats").waitFor();
  });
  await time("openStudentsMs", async () => {
    await page.getByRole("button", { name: "Élèves", exact: true }).click();
    await page.locator(".dossier").first().waitFor();
  });
  metrics.visibleRows = await page.locator(".dossier").count();
  await time("lookupMs", async () => {
    await page.getByPlaceholder("Nom ou téléphone").fill("#1234");
    await page
      .locator(".dossier")
      .getByText("Élève 1234", { exact: true })
      .waitFor();
  });
  assert.equal(await page.locator(".dossier").count(), 1);
  console.log(metrics);
} finally {
  await browser?.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  rmSync(dir, { recursive: true, force: true });
}
