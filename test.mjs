import { classReport } from "./class-report.mjs";
import { snapshot } from "./snapshot.mjs";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { app } from "./server.mjs";
test("Centre Atlas — enrollment, collection and attendance", async (t) => {
  const srv = app(":memory:", { demo: true }).listen(0, "127.0.0.1");
  t.after(() => srv.close());
  await new Promise((r) => srv.once("listening", r));
  const url = "http://127.0.0.1:" + srv.address().port;
  const api = async (role = "Direction", body) =>
    fetch(
      url + "/api?role=" + role,
      body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {},
    );
  const state = async (role) => (await api(role)).json();
  const { day, students } = await state();
  const teacher = await state("Professeur");
  assert.equal(teacher.groups.length, 2);
  assert.equal(teacher.students[0].phone, undefined);
  const pay = { action: "pay", day, s: 1, amount: 100, token: "testpayment1" };
  assert.equal((await api("Professeur", pay)).status, 400);
  for (let i = 0; i < 2; i++) assert.ok((await api("Direction", pay)).ok);
  assert.equal((await state()).students[0].paid, 100);
  assert.equal(
    (await api("Direction", { ...pay, token: "testpayment2", amount: 151 }))
      .status,
    400,
  );
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  for (const p of [page, phone]) {
    p.setDefaultTimeout(7000);
    p.on("pageerror", (e) => console.error(e));
    await p.goto(url);
    await p.getByText("Bonjour, Salma !").waitFor();
    await p.evaluate(() => document.fonts.ready);
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.SHOTS)
      await p.screenshot({
        path: "/tmp/edumate-" + p.viewportSize().width + ".png",
      });
  }
  const click = (p, name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await click(page, "Nouvel élève");
  await page.getByLabel("Nom et prénom").fill("Test Élève");
  await click(page, "Inscrire");
  await page.getByText("Inscription enregistrée").waitFor();
  assert.equal((await state()).students.length, students.length + 1);
  await click(page, "Encaisser");
  await page.locator("dialog select").selectOption("65");
  await click(page, "Valider le paiement");
  await page.getByText("Paiement enregistré").waitFor();
  assert.equal((await state()).students.at(-1).paid, 250);
  await phone.getByLabel("Profil de démonstration").selectOption("Professeur");
  await phone.getByText("Faire l’appel").first().click();
  await click(phone, "Tous présents");
  await click(phone, "Test Élève Absent");
  await phone.reload();
  await phone.getByText("Faire l’appel").first().click();
  assert.equal(
    await phone.getByLabel("Test Élève Absent").getAttribute("aria-pressed"),
    "true",
  );
  await click(phone, "Confirmer l’appel");
  await phone.getByText("Appel enregistré").waitFor();
  await page.getByText(/1 absence aujourd’hui/).waitFor();
  const g = (await state()).groups[0];
  assert.equal(g.marks[65], "A");
  assert.equal(
    (
      await api("Professeur", {
        action: "roll",
        g: 1,
        marks: g.marks,
        version: 0,
        day,
      })
    ).status,
    400,
  );
});

test("Pilot — empty centre, staff, assignments, payment correction and suspension", async (t) => {
  const dir = mkdtempSync(tmpdir() + "/edumate-");
  const server = app(dir + "/test.sqlite").listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  t.after(() =>
    server.close(() => rmSync(dir, { recursive: true, force: true })),
  );
  const url = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(4000);
  page.on("pageerror", (e) => console.error(e));
  const fill = (n, v) => page.locator('[name="' + n + '"]').fill(v);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  const password = "temporary test only";
  await page.goto(url);
  await fill("centre", "Centre Test");
  await fill("name", "Amina Essai");
  await fill("login", "amina");
  await fill("password", password);
  await click("Créer le centre");
  await page.locator(".startCentre").getByText("0/4").waitFor();
  await click("Ajouter un professeur");
  await page.locator("dialog input[name=rate]").waitFor();
  await page.keyboard.press("Escape");
  await click("Configurer l’équipe et les groupes");
  await click("Collaborateur");
  await fill("name", "Samir Demo");
  await fill("login", "samir");
  await fill("password", password);
  await click("Enregistrer");
  await page.getByText("Compte créé").waitFor();
  await click("Groupe");
  await fill("title", "Anglais");
  await fill("level", "B1");
  await page.locator("[name=teacher]").selectOption("2");
  await fill("room", "01");
  await fill("time", "17:30");
  await fill("fee", "300");
  await click("Enregistrer");
  await page.getByText("Groupe créé").waitFor();
  await click("Élèves");
  await click("Nouvel élève");
  await fill("name", "Test Inscription");
  await click("Inscrire");
  await page.getByText("Inscription enregistrée").waitFor();
  await click("Encaisser");
  await page.locator("dialog input[type=search]").fill("inscription");
  await page.locator("dialog select").selectOption("1");
  await click("Valider le paiement");
  await page.getByText("Paiement enregistré").waitFor();
  await click("Paiements");
  await page.getByText("Reçu n° 0001").click();
  await page.locator("summary").click();
  await fill("reason", "Erreur de saisie");
  await click("Confirmer l’annulation de 300 DH");
  await page.getByText("Versement annulé").waitFor();
  const api = (token = "", body) =>
    fetch(url + "/api?role=Direction", {
      headers: { Authorization: token, "Content-Type": "application/json" },
      method: body ? "POST" : "GET",
      body: JSON.stringify(body),
    });
  const root = await page.evaluate(() => sessionStorage.eduToken);
  const { day, students, payments, activity } = await (await api(root)).json();
  assert.equal(students[0].paid, 0);
  assert.equal(payments[0].reason, "Erreur de saisie");
  assert.equal(activity.length, 6);
  assert.equal(
    (await api(root, { action: "cancel", day, id: 1, reason: "duplicate" }))
      .status,
    400,
  );
  assert.equal((await api()).status, 401);
  const { token } = await (
    await api("", { action: "login", login: "samir", password })
  ).json();
  const teacher = await (await api(token)).json();
  assert.equal(teacher.user.role, "Professeur");
  assert.equal(teacher.students.length, 1);
  assert.equal(teacher.staff, undefined);
  assert.equal(teacher.payments.length, 0);
  assert.equal(
    (
      await api(token, {
        action: "staff",
        role: "Secrétariat",
        name: "Staff Test",
        login: "tester",
        password,
        day,
      })
    ).status,
    400,
  );
  assert.ok(
    (await api(root, { action: "enable", id: 2, enabled: false, day })).ok,
  );
  assert.equal((await api(token)).status, 401);
  await click("Déconnexion");
  await page.getByText("Se connecter").waitFor();
  assert.equal((await api(root)).status, 401);
  snapshot(dir + "/test.sqlite", dir + "/backup.sqlite");
  snapshot(dir + "/backup.sqlite", dir + "/recovered.sqlite");
  assert.throws(() => snapshot(dir + "/backup.sqlite", dir + "/test.sqlite"), {
    code: "EEXIST",
  });
  const copy = new DatabaseSync(dir + "/recovered.sqlite", { readOnly: true });
  assert.equal(
    copy.prepare("SELECT reason FROM cancellations").get().reason,
    "Erreur de saisie",
  );
  assert.equal(copy.prepare("SELECT count(*) n FROM staff").get().n, 2);
  copy.close();
});

import { addDays, schedule } from "./calendar.mjs";
test("School terms, transfers, capacity, closure, one-off move, imports and saved attendance", async (t) => {
  const server = app(":memory:").listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  t.after(() => server.close());
  let token = "",
    day;
  const send = async (body, expected = 200) => {
    const r = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api",
      {
        headers: { Authorization: token, "Content-Type": "application/json" },
        method: body ? "POST" : "GET",
        body: body ? JSON.stringify({ ...body, day }) : undefined,
      },
    );
    const result = await r.text();
    assert.equal(r.status, expected, result.slice(0, 180));
    return r.ok ? JSON.parse(result) : result;
  };
  const password = "temporary test only";
  token = (
    await send({
      action: "setup",
      name: "Admin Pilot",
      login: "admin",
      centre: "Atlas",
      password,
    })
  ).token;
  day = (await send()).day;
  for (const name of ["Samir", "Omar"])
    await send({
      action: "staff",
      name,
      login: name,
      role: "Professeur",
      password,
    });
  const base = {
    action: "group",
    teacher: 2,
    title: "Maths",
    level: "B1",
    time: "09:00",
    duration: 90,
    room: "A",
    fee: 100,
    capacity: 2,
  };
  await send(base);
  assert.match(
    await send({ ...base, time: "10:00", room: "B" }, 400),
    /Professeur/,
  );
  assert.match(
    await send({ ...base, time: "10:00", teacher: 3 }, 400),
    /Salle/,
  );
  await send({ ...base, title: "Anglais", time: "10:30" });
  await send({
    ...base,
    teacher: 3,
    title: "Physique",
    time: "10:00",
    room: "B",
  });
  const tomorrow = addDays(day, 1),
    later = addDays(day, 2);
  await send({
    ...base,
    title: "Français",
    time: "15:00",
    days: [new Date(day).getUTCDay()],
    end: addDays(day, 14),
  });
  const student = {
    action: "add",
    name: "Student Test",
    phone: "0600000000",
    guardian: "Test Parent",
    ids: [1, 2, 4],
  };
  assert.match(await send({ ...student, ids: [1, 3] }, 400), /Conflit/);
  let d = await send(student);
  assert.equal(d.students[0].fee, 300);
  const invitation = await send({
    action: "familyInvite",
    s: 1,
    revision: 0,
    audience: "Élève",
  });
  const visit = async (action, key) =>
    fetch("http://127.0.0.1:" + server.address().port + "/family", {
      method: "POST",
      headers: { Authorization: key, "Content-Type": "application/json" },
      body: JSON.stringify({ action, branch: 0 }),
    });
  const { device } = await (await visit("activate", invitation.invite)).json();
  assert.equal((await (await visit("view", device)).json()).centre, "Atlas");
  assert.match(
    await send(
      { ...student, name: "Second Test", phone: "+212600000000" },
      400,
    ),
    /Doublon/,
  );
  assert.match(
    await send(
      {
        action: "lesson",
        date: tomorrow,
        target: tomorrow,
        g: 3,
        time: "14:30",
        room: "A",
      },
      200,
    ).then((x) => x.groups[1].title),
    /Physique/,
  );
  assert.match(
    await send(
      {
        action: "lesson",
        date: tomorrow,
        target: tomorrow,
        g: 2,
        time: "14:30",
        room: "A",
      },
      400,
    ),
    /Salle/,
  );
  d = await send({
    action: "lesson",
    date: day,
    target: later,
    g: 4,
    time: "16:00",
    room: "C",
  });
  assert.equal(schedule(d.groups, day, d.closures).length, 3);
  const moved = (await (await visit("view", device)).json()).agenda;
  assert.ok(
    moved.some(
      (x) =>
        x.date === later && x.time === "16:00" && x.changed && x.room === "C",
    ),
  );
  assert.equal(schedule(d.groups, later, d.closures).at(-1).time, "16:00");
  assert.equal(
    schedule(d.groups, addDays(day, 7), d.closures).at(-1).time,
    "15:00",
  );
  d = await send({ action: "closure", date: tomorrow, closed: true });
  assert.equal(schedule(d.groups, tomorrow, d.closures).length, 0);
  d = await send({
    action: "edit",
    id: 1,
    revision: 0,
    ...{ name: student.name, phone: student.phone },
    ids: [1, 4],
  });
  assert.equal(d.students[0].fee, 200);
  const second = { name: "Student Two", phone: "", ids: [1] };
  assert.match(
    await send(
      {
        action: "import",
        rows: [second, { ...second, name: "Student Three" }],
      },
      400,
    ),
    /complet/,
  );
  assert.equal((await send()).students.length, 1);
  await send({ action: "import", rows: [second] });
  await send({ action: "roll", g: 1, marks: { 1: "A", 2: "P" }, version: 0 });
  await send(
    {
      action: "lesson",
      g: 1,
      date: day,
      target: day,
      time: "18:00",
      room: "F",
    },
    400,
  );
  await send({ action: "closure", date: day, closed: true }, 400);
  await send(
    { ...student, id: 1, revision: 1, action: "edit", archived: true },
    400,
  );
  assert.equal((await send()).groups[0].marks[1], "A");
  assert.equal((await visit("view", device)).status, 401);
});

test("Phase 1 database migration preserves payments, memberships, rolls and restarts", async (t) => {
  const dir = mkdtempSync(tmpdir() + "/edu-mig-");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = dir + "/old.sqlite";
  const legacy = new DatabaseSync(file);
  legacy.exec(`
CREATE TABLE classes(id INTEGER PRIMARY KEY,title TEXT,level TEXT,teacher TEXT,time TEXT,room TEXT,fee INTEGER);
CREATE TABLE students(id INTEGER PRIMARY KEY,name TEXT,phone TEXT,g INTEGER,joined TEXT);
CREATE TABLE payments(id INTEGER PRIMARY KEY,s INTEGER,amount INTEGER,month TEXT,token TEXT UNIQUE);
CREATE TABLE rolls(day TEXT,g INTEGER,version INTEGER,marks TEXT,PRIMARY KEY(day,g));
INSERT INTO classes VALUES(7,'Maths','B1','Test','08:00','01',300);
INSERT INTO students VALUES(8,'Test Student','',7,'2025-01-10');
INSERT INTO payments VALUES(1,8,120,'2025-01','x');
INSERT INTO rolls VALUES('2025-01-10',7,1,'{"8":"A"}')`);
  legacy.close();
  for (let i = 0; i < 2; i++) {
    const srv = app(file).listen(0, "127.0.0.1");
    await new Promise((resolve) => srv.once("listening", resolve));
    await new Promise((resolve) => srv.close(resolve));
  }
  const db = new DatabaseSync(file, { readOnly: true });
  assert.equal(
    db.prepare("SELECT COUNT(*) n FROM memberships WHERE g=7 AND s=8").get().n,
    1,
  );
  assert.equal(db.prepare("SELECT amount FROM payments").get().amount, 120);
  assert.equal(db.prepare("SELECT marks FROM rolls").get().marks, '{"8":"A"}');
  db.close();
});

test("Mobile scheduling, group selection, archive, restore and spreadsheet preview", async (t) => {
  const server = app(":memory:", { demo: true }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 375, height: 810 } });
  p.setDefaultTimeout(3500);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.goto("http://127.0.0.1:" + server.address().port);
  await click("Planning");
  await p.getByText("Organisation des séances").waitFor();
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  if (process.env.SHOTS) await p.screenshot({ path: "/tmp/edu-week.png" });
  await click("Modifier");
  await p.locator("input[name=time]").fill("09:15");
  await click("Enregistrer");
  await p.getByText("Séance modifiée").waitFor();
  await click("Élèves");
  await click("Nouvel élève");
  await p.getByLabel("Nom et prénom").fill("Aya Test");
  await p.getByLabel("Parent ou tuteur").fill("Parent Test");
  await p.locator(".choices input").nth(1).check();
  await p.locator(".choices input").nth(2).check();
  await p.getByText("750 DH ce mois").waitFor();
  if (process.env.SHOTS) await p.screenshot({ path: "/tmp/edu-enrol.png" });
  await click("Inscrire");
  await p.getByText("Aya Test", { exact: true }).first().click();
  await p.getByLabel("Archiver et conserver").check();
  await click("Enregistrer");
  await p.getByText(/Aya Test · Archivé/).click();
  await p.getByLabel("Archiver et conserver").uncheck();
  await click("Enregistrer");
  await p.getByText("Aya Test", { exact: true }).first().waitFor();
  await click("Importer");
  await p.locator("textarea").fill("Test Import;Parent;0600000000;1,2");
  await click("Importer (1)");
  await p.getByText("Élèves importés").waitFor();
});

test("Finance — two months, partial receipts, discounts, transfers, closing, reopening and backfill", async (t) => {
  let day = "2026-12-30";
  const server = app(":memory:", { demo: true, clock: () => day }).listen(
    0,
    "127.0.0.1",
  );
  await new Promise((r) => server.once("listening", r));
  t.after(() => server.close());
  async function api(body, expected = 200, role = "Direction") {
    const r = await fetch(
      "http://127.0.0.1:" +
        server.address().port +
        "/api?role=" +
        encodeURIComponent(role),
      {
        method: body ? "POST" : "GET",
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify({ day, ...body }) : undefined,
      },
    );
    const text = await r.text();
    assert.equal(r.status, expected, text.slice(0, 120));
    if (r.ok) return JSON.parse(text);
  }
  const adjust = {
    action: "adjust",
    s: 1,
    month: "2026-12",
    revision: 0,
    opening: 80,
    kind: "Remise",
    value: 30,
    due: day,
    reason: "Fratrie",
  };
  await api(adjust, 400, "Secrétariat");
  let d = await api(adjust);
  assert.equal(d.students[0].fee, 300);
  await api(adjust, 400);
  const pay = { action: "pay", amount: 120, token: "cash-0000001", s: 1 };
  await api(pay);
  await api({ ...pay, amount: 20, method: "Carte", token: "card-0000002" });
  d = await api({ ...pay, amount: 10, token: "void-0000003" });
  await api({
    action: "cancel",
    id: d.payments[0].id,
    reason: "Erreur de montant",
  });
  const expense = {
    action: "expense",
    amount: 25,
    category: "Autre",
    label: "Papier",
    token: "paper-000001",
  };
  await api(expense);
  await api(expense);
  d = await api({ ...expense, method: "Virement", token: "other-000002" });
  assert.equal(d.expenses.length, 2);
  assert.equal(d.received, 120);
  assert.equal(d.spent, 25);
  const close = {
    action: "close",
    counted: 194,
    opening: 100,
    received: 120,
    spent: 25,
    reason: "Écart constaté",
  };
  await api(close, 400, "Secrétariat");
  await api({ ...close, reason: "" }, 400);
  await api({ ...close, received: 100 }, 400);
  d = await api(close);
  assert.equal(d.closed.expected, 195);
  await api({ ...pay, token: "late-0000001" }, 400);
  await api({ action: "cancel", id: d.payments[1].id, reason: "Annuler" }, 400);
  await api({ ...expense, token: "late-0000002" }, 400);
  day = "2027-01-02";
  d = await api();
  assert.equal(d.students[0].outstanding, 410);
  assert.equal(d.received, 0);
  d = await api({
    ...pay,
    month: "2026-12",
    amount: 160,
    token: "late-0000003",
  });
  assert.equal(d.received, 160);
  assert.equal(d.students[0].paid, 0);
  assert.equal(d.students[0].outstanding, 250);
  d = await api({
    action: "edit",
    id: 1,
    revision: 0,
    name: "Sara Test",
    phone: "",
    ids: [2],
  });
  assert.equal(d.students[0].fee, 300);
  assert.equal(d.bills[0].base, 250);
  const jan = {
    ...adjust,
    month: "2027-01",
    due: day,
    revision: 1,
    opening: 0,
    kind: "Forfait",
    value: 140,
  };
  d = await api(jan);
  assert.equal(d.students[0].outstanding, 140);
  d = await api({ ...jan, kind: "Pause", revision: 2 });
  assert.equal(d.students[0].outstanding, 0);
  assert.equal(d.closes[0].expected, 195);
  day = "2027-03-02";
  d = await api();
  assert.equal(d.students[0].outstanding, 600);
  assert.equal(d.periods.length, 4);
  const limited = await api(null, 200, "Professeur");
  assert.equal(limited.bills, undefined);
  assert.equal(limited.expenses, undefined);
  assert.equal(limited.students[0].paid, undefined);
});

test("Finance mobile — collection, expense, counted drawer and signed CSV values", async (t) => {
  const server = app(":memory:", {
    demo: true,
    clock: () => "2026-12-31",
  }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 375, height: 810 } });
  p.setDefaultTimeout(4000);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.goto("http://127.0.0.1:" + server.address().port);
  await click("Paiements");
  await click("+ Encaisser");
  await p.locator("dialog select").first().selectOption("1");
  await p.locator("input[name=amount]").fill("130");
  await click("Valider le paiement");
  await p.getByText("Paiement enregistré").waitFor();
  await click("Échéances");
  await p.locator(".bill").first().waitFor();
  if (process.env.SHOTS) await p.screenshot({ path: "/tmp/edu-finance.png" });
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await click("Dépenses");
  await click("+ Dépense");
  await p.locator("input[name=label]").fill("Loyer test");
  await p.locator("input[name=amount]").fill("50");
  await click("Enregistrer la dépense");
  await p.getByText("Dépense enregistrée").waitFor();
  await click("Caisse");
  await click("Clôturer");
  await p.getByLabel("Fond initial en DH").fill("200");
  await p.getByLabel("Espèces comptées en DH").fill("280");
  await click("Confirmer la clôture");
  await p.getByText("Caisse clôturée", { exact: true }).waitFor();
  const file = p.waitForEvent("download");
  await click("Export CSV");
  const { readFileSync } = await import("node:fs");
  const csv = readFileSync(await (await file).path(), "utf8");
  assert.match(csv, /"Espèces";"130";"Validé"/);
  assert.match(csv, /"Espèces";"-50";"Loyer"/);
  assert.match(csv, /"200";"280";"280";"0"/);
});

test("Teaching — three agreements, cover, grade privacy, cancelled tuition, advances and locks", async (t) => {
  let day = "2026-12-30";
  const server = app(":memory:", { demo: true, clock: () => day }).listen(
    0,
    "127.0.0.1",
  );
  await new Promise((r) => server.once("listening", r));
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port;
  async function send(body, status = 200, role = "Direction") {
    const r = await fetch(url + "/api?role=" + encodeURIComponent(role), {
      headers: { "Content-Type": "application/json" },
      method: body ? "POST" : "GET",
      body: body ? JSON.stringify({ day, ...body }) : undefined,
    });
    const txt = await r.text();
    assert.equal(r.status, status, txt.slice(0, 200));
    if (r.ok) return JSON.parse(txt);
  }
  const month = "2026-12";
  const statement = (d, id) =>
    d.statements.find((x) => x.month === month && x.teacher === id);
  const contract = {
    action: "contract",
    month,
    teacher: -1,
    kind: "Pourcentage",
    rate: 60,
    version: 0,
    from: null,
  };
  await send(contract, 400, "Professeur");
  await send(contract);
  await send({ ...contract, teacher: -2, kind: "Fixe", rate: 3400 });
  let d = await send({ ...contract, teacher: -3, kind: "Horaire", rate: 120 });
  assert.equal(statement(d, -2).earned, 3400);
  assert.equal(statement(d, -1).earned, 0);
  d = await send({
    action: "add",
    ids: [1, 2],
    name: "Double Test",
    phone: "",
  });
  const s = d.students.at(-1).id;
  const pay = { action: "pay", s, amount: 220, token: "faculty-collection" };
  d = await send(pay);
  assert.equal(statement(d, -1).earned, 60);
  assert.equal(statement(d, -2).collected, 120);
  d = await send({ ...pay, token: "faculty-reversal", amount: 110 });
  assert.equal(statement(d, -1).earned, 90);
  d = await send({
    action: "cancel",
    id: d.payments[0].id,
    reason: "Correction",
  });
  assert.equal(statement(d, -1).earned, 60);
  const marks = Object.fromEntries(
    d.students
      .filter((x) => x.ids.includes(1))
      .map((x) => [x.id, x.id === s ? "A" : "P"]),
  );
  await send({ action: "roll", version: 0, g: 1, marks }, 200, "Professeur");
  const follow = {
    action: "follow",
    g: 1,
    date: day,
    s,
    note: "Parent prévenu",
  };
  await send(follow, 400, "Professeur");
  await send(follow, 200, "Secrétariat");
  const assess = {
    action: "assess",
    title: "Contrôle",
    g: 1,
    scores: { [s]: 0 },
  };
  await send({ ...assess, scores: { [s]: 21 } }, 400, "Professeur");
  await send({ ...assess, g: 2 }, 400, "Professeur");
  d = await send(assess, 200, "Professeur");
  assert.equal(d.grades[0].scores[s], 0);
  assert.equal(d.absences[0].note, undefined);
  assert.ok(d.statements.every((x) => x.teacher === -1));
  assert.equal((await send(null, 200, "Secrétariat")).statements, undefined);
  await send(
    { ...assess, id: 1, version: 1, scores: { [s]: 14 } },
    200,
    "Professeur",
  );
  await send({ ...assess, id: 1, version: 1 }, 400, "Professeur");
  const lesson = {
    action: "teach",
    g: 1,
    teacher: -3,
    month,
    date: day,
    duration: 45,
  };
  d = await send(lesson);
  assert.equal(statement(d, -3).earned, 90);
  assert.equal(statement(d, -1).duration, 0);
  await send(lesson, 400);
  const advance = {
    action: "disburse",
    month,
    teacher: -3,
    amount: 30,
    expected: 90,
    method: "Espèces",
    token: "advance-0001",
  };
  await send(advance, 400, "Secrétariat");
  await send(advance);
  d = await send(advance);
  assert.equal(d.spent, 30);
  assert.equal(d.expenses.length, 1);
  const approve = {
    action: "approve",
    month,
    teacher: -3,
    version: 1,
    expected: 60,
    earned: 90,
  };
  await send(approve, 400);
  day = "2027-01-02";
  d = await send(approve);
  assert.equal(statement(d, -3).approved, day);
  await send({ ...contract, teacher: -3 }, 400);
  await send(approve, 400);
  d = await send({
    ...advance,
    token: "final-00001",
    expected: 60,
    amount: 60,
  });
  assert.equal(d.spent, 60);
  assert.equal(statement(d, -3).remaining, 0);
  assert.equal(statement(d, -3).payouts[1].kind, "Règlement");
  await send({ ...advance, token: "final-00002", expected: 0, amount: 1 }, 400);
});

test("Teaching mobile — grades, agreement, advance and statement", async (t) => {
  const server = app(":memory:", { demo: true }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 375, height: 812 } });
  p.setDefaultTimeout(4500);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.goto("http://127.0.0.1:" + server.address().port);
  await click("Suivi");
  await click("Notes");
  await click("+ Évaluation");
  await p.locator("input[name=title]").fill("Test écrit");
  await p.locator(".grade").first().fill("15.5");
  await click("Enregistrer");
  await p.getByText("15,5 / 20").waitFor();
  await click("Rémunération");
  await click("Accord");
  await p.locator("dialog select").selectOption("Fixe");
  await p.locator("input[name=rate]").fill("3000");
  await click("Enregistrer");
  await click("Avance");
  await p.locator("input[name=amount]").fill("500");
  await click("Enregistrer");
  await p.getByText("Versement enregistré").waitFor();
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  if (process.env.SHOTS) await p.screenshot({ path: "/tmp/edu-payroll.png" });
  await click("Relevé");
  await p.getByText(/Solde · 2.500 DH/).waitFor();
});

test("Offline attendance — reconnect, idempotent replay and explicit conflict resolution", async (t) => {
  const server = app(":memory:", { demo: true }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const url = "http://127.0.0.1:" + server.address().port;
  const p = await browser.newPage({ viewport: { width: 375, height: 812 } });
  p.setDefaultTimeout(9000);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const state = async () => (await fetch(url + "/api")).json();
  const send = (body, role = "Direction") =>
    fetch(url + "/api?role=" + role, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  await p.goto(url);
  await p.getByLabel("Profil de démonstration").selectOption("Professeur");
  await p.getByText("Mes cours").waitFor();
  async function offlineRoll() {
    await p.locator(".row").first().click();
    await click("Tous présents");
    await p.context().setOffline(true);
    await click("Confirmer l’appel");
    await p.getByText("Appel en attente de connexion").waitFor();
    return p.evaluate(
      () =>
        JSON.parse(
          localStorage.getItem(
            Object.keys(localStorage).find((k) => k.startsWith("edu:roll:")),
          ),
        ).body,
    );
  }
  const body = await offlineRoll();
  assert.equal((await state()).groups[0].version, 0);
  await p.context().setOffline(false);
  await p.getByText("Appel synchronisé").waitFor();
  assert.equal((await send(body, "Professeur")).status, 200);
  assert.equal((await send({ ...body, version: 9 }, "Professeur")).status, 400);
  assert.equal((await send(body)).status, 400);
  assert.equal((await state()).groups[0].version, 1);
  const conflict = await offlineRoll();
  const { token, scope, ...office } = conflict;
  office.marks[1] = "A";
  assert.equal((await send(office)).status, 200);
  await p.context().setOffline(false);
  await p.getByText("Comparer").waitFor();
  assert.equal((await state()).groups[0].marks[1], "A");
  await click("Comparer");
  await p.getByText("Centre · Absent").waitFor();
  await click("Remplacer l’appel du centre");
  await p.getByText("Appel enregistré").waitFor();
  assert.equal((await state()).groups[0].version, 3);
  assert.equal((await state()).groups[0].marks[1], "P");
});

test("Sessions — device revocation, staff reset, scoped sessions and separate centres", async (t) => {
  const launch = async () => {
    const srv = app(":memory:").listen(0, "127.0.0.1");
    await new Promise((r) => srv.once("listening", r));
    t.after(() => srv.close());
    return async (token = "", body, expected = 200) => {
      const response = await fetch(
        "http://127.0.0.1:" + srv.address().port + "/api",
        {
          method: body ? "POST" : "GET",
          headers: { "Content-Type": "application/json", Authorization: token },
          body: body ? JSON.stringify(body) : undefined,
        },
      );
      assert.equal(response.status, expected);
      if (response.ok) return response.json();
    };
  };
  const api = await launch(),
    other = await launch();
  const password = "centre-test-session";
  const setup = {
    action: "setup",
    centre: "Test Centre",
    login: "test",
    name: "Centre Admin",
    password,
  };
  const root = (await api("", setup)).token;
  const second = (await other("", setup)).token;
  const { day, scope } = await api(root);
  assert.notEqual((await other(second)).scope, scope);
  await other(root, null, 401);
  const login = { action: "login", login: "tutor", password };
  await api(root, {
    ...login,
    action: "staff",
    day,
    name: "Tutor Test",
    role: "Professeur",
  });
  const a = (await api("", { ...login, device: "Phone A" })).token;
  const b = (await api("", { ...login, device: "Phone B" })).token;
  const devices = (await api(a)).devices;
  assert.equal(devices.length, 2);
  assert.equal(devices.find((x) => x.current).label, "Phone A");
  assert.ok(!JSON.stringify(devices).includes(b));
  await api(a, { action: "revoke", day, sid: (await api(root)).user.sid }, 400);
  await api(root, {
    action: "revoke",
    day,
    sid: devices.find((x) => !x.current).sid,
  });
  await api(b, null, 401);
  await api(a);
  const change = {
    day,
    action: "password",
    id: 2,
    current: password,
    password: "updated-password-only",
  };
  await api(root, { ...change, current: "incorrect" }, 400);
  await api(root, change);
  await api(a, null, 401);
  await api("", login, 400);
  const c = (await api("", { ...login, password: change.password })).token;
  assert.equal((await api(c)).user.id, 2);
});

test("HTTPS pilot — verified loopback certificate, configured origin and no public first-run setup", async (t) => {
  const { execFileSync } = await import("node:child_process");
  const { readFileSync } = await import("node:fs");
  const { request } = await import("node:https");
  const dir = mkdtempSync(tmpdir() + "/edu-https-");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = dir + "/pilot.sqlite";
  const server = app(file).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const port = server.address().port;
  const response = await fetch("http://127.0.0.1:" + port + "/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "setup",
      centre: "Centre TLS",
      name: "Admin TLS",
      login: "director",
      password: "test-password-tls",
    }),
  });
  assert.ok(response.ok);
  await new Promise((r) => server.close(r));
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "1",
      "-subj",
      "/CN=localhost",
      "-addext",
      "subjectAltName=IP:127.0.0.1",
      "-keyout",
      dir + "/test.key",
      "-out",
      dir + "/test.crt",
    ],
    { stdio: "ignore" },
  );
  const origin = "https://127.0.0.1:" + port;
  const secure = {
    origin,
    key: readFileSync(dir + "/test.key"),
    cert: readFileSync(dir + "/test.crt"),
  };
  assert.throws(() => app(":memory:", { secure }), /Configurez/);
  const tls = app(file, { secure }).listen(port, "127.0.0.1");
  await new Promise((r) => tls.once("listening", r));
  t.after(() => tls.close());
  const status = (source) =>
    new Promise((resolve, reject) => {
      const req = request(
        origin + "/",
        { ca: secure.cert, headers: { Origin: source }, agent: false },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        },
      );
      req.on("error", reject);
      req.end();
    });
  assert.equal(await status(origin), 200);
  assert.equal(await status("https://other.invalid"), 400);
  const { createHash, X509Certificate } = await import("node:crypto");
  const spki = new X509Certificate(secure.cert).publicKey.export({
    type: "spki",
    format: "der",
  });
  const fingerprint = createHash("sha256").update(spki).digest("base64");
  const browser = await chromium.launch({
    args: ["--ignore-certificate-errors-spki-list=" + fingerprint],
  });
  t.after(() => browser.close());
  const desktop = await browser.newPage(),
    phone = await browser.newPage({ viewport: { width: 375, height: 812 } });
  const click = (page, name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  for (const page of [desktop, phone]) page.setDefaultTimeout(8500);
  await desktop.goto(origin);
  await desktop.locator("[name=login]").fill("director");
  await desktop.locator("[name=password]").fill("test-password-tls");
  await click(desktop, "Se connecter");
  await click(desktop, "Compte et appareils");
  await click(desktop, "Associer mon téléphone");
  const pixels = await desktop
    .locator(".pairBox canvas")
    .evaluate((c) =>
      Array.from(c.getContext("2d").getImageData(0, 0, 240, 240).data),
    );
  const qr = jsQR(new Uint8ClampedArray(pixels), 240, 240).data;
  assert.ok(qr.startsWith(origin + "/#pair="));
  const invite = qr.split("=")[1];
  await phone.goto(qr);
  await click(phone, "العربية");
  await phone.getByText("ربط هاتفي", { exact: true }).waitFor();
  await click(phone, "Français");
  await phone.locator("[name=device]").fill("Mobile Atlas");
  assert.equal(phone.url(), origin + "/");
  await click(phone, "Demander l’accès");
  const code = await phone.locator(".pairCode").innerText();
  assert.equal(await desktop.locator(".pairCode").innerText(), code);
  assert.equal(await phone.evaluate(() => sessionStorage.eduToken), undefined);
  async function post(page, body) {
    return page.evaluate(
      async (body) =>
        (
          await fetch("/api", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: sessionStorage.eduToken || "",
            },
            body: JSON.stringify(body),
          })
        ).status,
      body,
    );
  }
  assert.equal(
    await post(phone, { action: "pairClaim", invite, device: "Other" }),
    400,
  );
  assert.equal(
    await post(phone, {
      action: "pairApprove",
      invite,
      code,
      current: "test-password-tls",
    }),
    400,
  );
  assert.equal(
    await post(desktop, {
      action: "pairApprove",
      invite,
      code,
      current: "wrong-password",
    }),
    400,
  );
  await desktop.locator(".pairBox [name=current]").fill("test-password-tls");
  await click(desktop, "Le code correspond, autoriser");
  await phone.getByRole("button", { name: "Compte et appareils" }).waitFor();
  assert.equal(
    await post(phone, { action: "pairClaim", invite, device: "Other" }),
    400,
  );
  await desktop.getByText("Mobile Atlas · QR").first().waitFor();
  await click(desktop, "Déconnecter");
  await phone.locator("[name=login]").waitFor();
  assert.equal(await phone.evaluate(() => sessionStorage.eduToken), undefined);
});

test("Teacher offline cold start — unlock, submit, roster conflict and account isolation", async (t) => {
  const server = app(":memory:").listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port;
  const password = "fictional staff access";
  async function api(body, token = "") {
    const r = await fetch(url + "/api", {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", Authorization: token },
      body: body ? JSON.stringify(body) : undefined,
    });
    assert.equal(r.status, 200);
    return r.json();
  }
  const root = (
    await api({
      action: "setup",
      login: "admin",
      password,
      centre: "Atlas Classe",
      name: "Admin Test",
    })
  ).token;
  const { day } = await api(null, root);
  await api(
    {
      action: "staff",
      role: "Professeur",
      login: "prof",
      password,
      name: "Teacher Alpha",
      day,
    },
    root,
  );
  await api(
    {
      action: "group",
      teacher: 2,
      day,
      time: "09:00",
      title: "Algèbre",
      level: "B2",
      room: "01",
      fee: 350,
    },
    root,
  );
  await api(
    {
      action: "add",
      day,
      ids: [1],
      name: "Student Alpha",
      phone: "0601234567",
    },
    root,
  );
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await browser.newContext({
    viewport: { width: 375, height: 812 },
  });
  context.setDefaultTimeout(6500);
  let p = await context.newPage();
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const login = async (login) => {
    await p.locator("input[name=login]").fill(login);
    await p.locator("input[name=password]").fill(password);
    await click("Se connecter");
  };
  const phrase = "independent phrase for offline test";
  const slot = "edu:attendance:v1";
  await p.goto(url);
  await p.locator("input[name=login]").fill("prof");
  await click("العربية");
  assert.equal(await p.locator("input[name=login]").inputValue(), "prof");
  await p.locator("input[name=password]").fill(password);
  await click("تسجيل الدخول");
  await p.getByText("تجهيز الحضور دون اتصال", { exact: false }).waitFor();
  await click("Français");
  async function prepare() {
    await p.locator(".prepare .row").click();
    await p.locator("[name=pass]").fill(phrase);
    await click("Télécharger pour aujourd’hui");
    await p.getByText("Appel hors connexion préparé").waitFor();
    await p.waitForFunction(() => !!navigator.serviceWorker.controller);
  }
  await prepare();
  const saved = await p.evaluate((k) => localStorage.getItem(k), slot);
  assert.ok(
    saved && !saved.includes("Student Alpha") && !saved.includes(phrase),
  );
  assert.ok(
    await p.evaluate(async () => {
      const keys = await caches.keys();
      const requests = await (await caches.open(keys[0])).keys();
      return (
        requests.length > 1 && requests.every((r) => !r.url.includes("/api"))
      );
    }),
  );
  await p.close();
  await context.setOffline(true);
  p = await context.newPage();
  p.on("pageerror", (e) => console.error(e));
  await p.goto(url);
  const fill = (pass) => p.locator("input[name=pass]").fill(pass);
  await click("العربية");
  await p.getByText("الحضور دون اتصال", { exact: true }).waitFor();
  await fill("wrong passphrase");
  await click("فتح القوائم");
  await p.getByText("عبارة المرور غير صحيحة أو انتهت صلاحية النسخة.").waitFor();
  await click("Français");
  await p.getByText("Phrase incorrecte ou copie expirée.").waitFor();
  await fill("wrong passphrase");
  await click("Ouvrir les listes");
  await p.getByText("Phrase incorrecte ou copie expirée.").waitFor();
  await fill(phrase);
  await click("Ouvrir les listes");
  await p.getByText("Faire l’appel").click();
  await click("Student Alpha Absent");
  await click("Confirmer l’appel");
  await p.getByText("Appel conservé sur cet appareil").waitFor();
  assert.equal((await api(null, root)).groups[0].version, 0);
  await api(
    { action: "add", day, ids: [1], name: "Student Beta", phone: "" },
    root,
  );
  await context.setOffline(false);
  await login("admin");
  await p.getByText("Bonjour, Admin !").waitFor();
  assert.equal(await p.evaluate((k) => localStorage.getItem(k), slot), null);
  assert.equal((await api(null, root)).groups[0].version, 0);
  await click("Déconnexion");
  await login("prof");
  await click("Comparer");
  assert.equal(
    await p
      .getByRole("button", { name: "Remplacer l’appel du centre" })
      .count(),
    0,
  );
  await click("Abandonner ma copie locale");
  await click("Confirmer la suppression locale");
  await prepare();
  await context.setOffline(true);
  await p.reload();
  await fill(phrase);
  await click("Ouvrir les listes");
  await p.getByText("Faire l’appel").click();
  await click("Tous présents");
  await click("Student Beta Retard");
  await click("Confirmer l’appel");
  await p.getByText("Appel conservé sur cet appareil").waitFor();
  await context.setOffline(false);
  await p.getByText("Appel synchronisé").waitFor();
  const synced = (await api(null, root)).groups[0];
  assert.equal(synced.version, 1);
  assert.equal(synced.marks[2], "R");
  await p.evaluate((k) => {
    const o = JSON.parse(localStorage.getItem(k));
    o.expires = Date.now() - 1;
    localStorage.setItem(k, JSON.stringify(o));
  }, slot);
  await context.setOffline(true);
  await p.reload();
  await p.getByText(/Aucune liste disponible/).waitFor();
  assert.equal(await p.evaluate((k) => localStorage.getItem(k), slot), null);
});

test("Director recovery — replace once, revoke sessions and require a new code", async (t) => {
  const server = app(":memory:").listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const url = "http://127.0.0.1:" + server.address().port;
  const p = await browser.newPage({ viewport: { width: 375, height: 812 } });
  p.setDefaultTimeout(6000);
  const login = "chief",
    password = "initial test secret",
    replacement = "new test password";
  const api = (body, token = "") =>
    fetch(url + "/api", {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", Authorization: token },
      body: body ? JSON.stringify(body) : undefined,
    });
  const { token } = await (
    await api({
      action: "setup",
      login,
      password,
      name: "Director Test",
      centre: "Atlas Test",
    })
  ).json();
  const old = (
    await (await api({ action: "issue", current: password }, token)).json()
  ).code;
  assert.ok(old);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const fill = (name, v) =>
    p.locator("input[name=" + name + "]:visible").fill(v);
  await p.goto(url);
  await fill("login", login);
  await fill("password", password);
  await click("Se connecter");
  await click("Compte et appareils");
  await p.locator("summary").filter({ hasText: "Code de secours" }).click();
  await fill("current", password);
  await click("Créer un code de secours");
  const code = await p.locator(".recovery").innerText();
  assert.ok(code && code !== old);
  assert.equal(
    (await api({ action: "recover", login, code: old, password: replacement }))
      .status,
    400,
  );
  await click("Code sauvegardé");
  await click("Fermer");
  await click("Déconnexion");
  await click("Mot de passe oublié ?");
  await fill("login", login);
  await fill("code", code);
  await fill("password", replacement);
  await click("Réinitialiser le mot de passe");
  await p.getByText(/Mot de passe modifié/).waitFor();
  assert.equal((await api(null, token)).status, 401);
  assert.equal(
    (await api({ action: "recover", login, code, password })).status,
    400,
  );
  assert.equal((await api({ action: "login", login, password })).status, 400);
  await fill("login", login);
  await fill("password", replacement);
  await click("Se connecter");
  await p.getByText("Bonjour, Director !").waitFor();
});

import { recoverArchive } from "./vault.mjs";
import { join } from "node:path";
import {
  readFileSync,
  writeFileSync,
  renameSync,
  readdirSync,
  existsSync,
} from "node:fs";

test("Protected backups — scheduled, manual, cash close, restoration and missing key warning", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "edumate-safe-"));
  const file = join(root, "pilot.sqlite"),
    dir = join(root, "copies"),
    keyPath = join(root, "local.key");
  let day = "2026-11-19";
  const server = app(file, {
    backups: { dir, keyPath, interval: 1500 },
    clock: () => day,
  }).listen(0, "127.0.0.1");
  await new Promise((done) => server.once("listening", done));
  t.after(() =>
    server.close(() => rmSync(root, { recursive: true, force: true })),
  );
  const url = "http://127.0.0.1:" + server.address().port;
  let token = "";
  const api = async (body, auth = token, status = 200) => {
    const r = await fetch(url + "/api", {
      headers: { Authorization: auth, "Content-Type": "application/json" },
      method: body ? "POST" : "GET",
      body: body ? JSON.stringify({ day, ...body }) : undefined,
    });
    const txt = await r.text();
    assert.equal(r.status, status, txt.slice(0, 100));
    return r.ok ? JSON.parse(txt) : null;
  };
  const wait = async (predicate) => {
    for (let i = 0; i < 160; i++) {
      const { backup } = await api();
      if (!backup.running && predicate(backup)) return backup;
      await new Promise((done) => setTimeout(done, 100));
    }
    assert.fail(
      "Backup did not reach expected state: " +
        JSON.stringify((await api()).backup),
    );
  };
  const password = "private test phrase";
  token = (
    await api({
      action: "setup",
      login: "director",
      name: "Centre Director",
      centre: "Test School",
      password,
    })
  ).token;
  await wait((x) => x.count >= 1);
  await api({
    action: "staff",
    login: "alice",
    name: "Alice Test",
    role: "Professeur",
    password,
  });
  const teacher = (await api({ action: "login", login: "alice", password }))
    .token;
  assert.equal((await api(null, teacher)).backup, undefined);
  await api({ action: "backup" }, teacher, 400);
  await api({
    action: "group",
    teacher: 2,
    title: "Dessin",
    level: "A1",
    room: "02",
    time: "08:00",
    fee: 200,
  });
  await api({
    action: "add",
    name: "Test Student Backup",
    phone: "",
    ids: [1],
  });
  await api({ action: "roll", version: 0, g: 1, marks: { 1: "R" } }, teacher);
  const month = day.slice(0, 7);
  await api({
    action: "contract",
    teacher: 2,
    kind: "Horaire",
    rate: 100,
    month,
    version: 0,
    from: null,
  });
  await api({
    action: "teach",
    g: 1,
    teacher: 2,
    date: day,
    duration: 60,
    month,
  });
  await api({ action: "pay", s: 1, amount: 160, token: "payment-vault-1" });
  const auto = await wait((x) => !x.dirty && x.count >= 2);
  assert.match(auto.last.name, /-auto-/);
  day = "2026-12-01";
  await api({
    action: "approve",
    teacher: 2,
    month,
    version: 1,
    earned: 100,
    expected: 100,
  });
  await api({
    action: "disburse",
    teacher: 2,
    month,
    amount: 100,
    expected: 100,
    token: "vault-payout-1",
    method: "Virement",
  });
  await api(
    { action: "voidExpense", id: 1, reason: "Salary test" },
    token,
    400,
  );
  await api({
    action: "close",
    opening: 200,
    received: 0,
    spent: 0,
    counted: 200,
  });

  const closed = await wait((x) => x.last.name.includes("-close-"));
  const archive = join(dir, closed.last.name);
  const bytes = readFileSync(archive);
  assert.ok(!bytes.includes("Test Student Backup"));
  const recovered = join(root, "recovered.sqlite");
  const counts = recoverArchive(archive, keyPath, recovered);
  assert.deepEqual(counts, {
    students: 1,
    payments: 1,
    rolls: 1,
    approvals: 1,
    salary_entries: 1,
  });
  const copy = new DatabaseSync(recovered, { readOnly: true });
  assert.equal(copy.prepare("SELECT amount FROM payments").get().amount, 160);
  assert.equal(
    copy.prepare("SELECT marks FROM rolls").get().marks,
    '{"1":"R"}',
  );
  assert.equal(
    JSON.parse(copy.prepare("SELECT summary FROM approvals").get().summary)
      .earned,
    100,
  );
  assert.equal(copy.prepare("SELECT counted FROM closings").get().counted, 200);
  copy.close();
  assert.throws(() => recoverArchive(archive, keyPath, file), {
    code: "EEXIST",
  });
  const wrong = join(root, "damaged.edu"),
    target = join(root, "invalid.sqlite");
  bytes[50] ^= 1;
  writeFileSync(wrong, bytes);
  assert.throws(() => recoverArchive(wrong, keyPath, target));
  assert.ok(!existsSync(target));
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  page.setDefaultTimeout(7500);
  await page.addInitScript((value) => {
    sessionStorage.eduToken = value;
  }, token);
  await page.goto(url);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await click("Centre");
  await click("Sauvegarder maintenant");
  await click("Créer une copie");
  const manual = await wait((x) => x.last.name.includes("-manual-"));
  await page.getByText("Récupération et stockage").click();
  await page.getByText(manual.last.name, { exact: true }).waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  renameSync(keyPath, keyPath + ".original");
  await api({ action: "backup" });
  const failed = await wait((x) => x.error);
  assert.ok(!existsSync(keyPath));
  assert.equal(failed.count, readdirSync(dir).length);
  assert.equal((await api()).payments[0].amount, 160);
  renameSync(keyPath + ".original", keyPath);
  await api({ action: "backup" });
  const restored = await wait((x) => !x.error && x.count > failed.count);
  await Promise.all([api({ action: "backup" }), api({ action: "backup" })]);
  await wait(
    (x) =>
      !x.error &&
      x.count >= restored.count + 2 &&
      x.last.name.includes("-manual-"),
  );
});

test("Expense correction — authorization, cancellation record, CSV and final cash lock", async (t) => {
  const server = app(":memory:", { demo: true }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port;
  const request = (body, role = "Direction") =>
    fetch(url + "/api?role=" + encodeURIComponent(role), {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
  const { day } = await (await request()).json();
  const expense = {
    action: "expense",
    category: "Fournitures",
    label: "Toner noir",
    method: "Espèces",
    amount: 140,
    day,
    token: "toner-test-0001",
  };
  assert.equal((await request(expense)).status, 200);
  const cancel = {
    action: "voidExpense",
    id: 1,
    reason: "Montant erroné",
    day,
  };
  assert.equal((await request(cancel, "Secrétariat")).status, 400);
  assert.equal((await request({ ...cancel, reason: " " })).status, 400);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  page.setDefaultTimeout(5000);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await page.goto(url);
  await click("Paiements");
  await click("Dépenses");
  await click("Annuler");
  await page.locator("input[name=reason]").fill(cancel.reason);
  await click("Confirmer l’annulation");
  await page.getByText("Dépense annulée", { exact: true }).waitFor();
  const download = page.waitForEvent("download");
  await click("Export CSV");
  const report = readFileSync(await (await download).path(), "utf8");
  assert.match(report, /"Espèces";"0";"Annulée · Fournitures"/);
  assert.ok(report.includes(cancel.reason));
  const corrected = await (await request()).json();
  assert.equal(corrected.expenses[0].reason, cancel.reason);
  assert.equal(corrected.spent, 0);
  assert.equal((await request(cancel)).status, 400);
  await request({ ...expense, amount: 100, token: "toner-test-0002" });
  assert.equal(
    (
      await request({
        action: "close",
        received: 0,
        spent: 100,
        opening: 300,
        counted: 200,
        day,
      })
    ).status,
    200,
  );
  assert.equal((await request({ ...cancel, id: 2 })).status, 400);
  assert.equal((await (await request()).json()).spent, 100);
});

test("Arabic — language persistence, agenda and attendance across languages", async (t) => {
  const server = app(":memory:", { demo: true }).listen(0, "127.0.0.1");
  await new Promise((done) => server.once("listening", done));
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(5000);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const fits = async () =>
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  await p.goto("http://127.0.0.1:" + server.address().port);
  await click("العربية");
  await p.getByText("التلاميذ المسجلون").waitFor();
  await fits();
  assert.equal(await p.locator("html").getAttribute("dir"), "rtl");
  assert.ok((await p.locator("aside").boundingBox()).x > 1000);
  await p.setViewportSize({ width: 360, height: 800 });
  await p.reload();
  await p.getByText("التلاميذ المسجلون").waitFor();
  await fits();
  if (process.env.SHOTS) await p.screenshot({ path: "/tmp/edu-ar.png" });
  await click("تلميذ جديد");
  await p.locator("input[name=name]").fill("هدى العلمي");
  await p.locator("input[name=phone]").fill("0612345678");
  await click("تسجيل");
  await p.getByText("تم تسجيل التلميذ").waitFor();
  await click("تسجيل أداء");
  await p.locator("dialog select").first().selectOption({ index: 1 });
  await p.locator("input[name=amount]").fill("1");
  await p.locator("select[name=method]").selectOption({ label: "بطاقة بنكية" });
  await click("تأكيد الأداء");
  await p.getByText("تم تسجيل الأداء").waitFor();
  const data = await (
    await p.request.get(new URL("/api", p.url()).href)
  ).json();
  assert.equal(data.payments[0].method, "Carte");
  assert.ok(data.students.some((s) => s.name === "هدى العلمي"));
  await p.getByLabel("الدور التجريبي").selectOption("Professeur");
  await p.getByText("حصصي", { exact: true }).waitFor();
  await click("الجدول");
  await click("الأسبوع التالي");
  await fits();
  await click("اليوم");
  await p.locator(".row:enabled").first().click();
  await click("الجميع حاضر");
  await p
    .getByRole("button", { name: / غائب$/ })
    .first()
    .click();
  await p
    .getByRole("button", { name: / متأخر$/ })
    .nth(1)
    .click();
  assert.ok(
    await p
      .locator("dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await click("تأكيد الحضور");
  await p.getByText("تم تسجيل الحضور").waitFor();
  await click("Français");
  assert.equal(await p.locator("html").getAttribute("dir"), "ltr");
  await p.locator(".row:enabled").first().click();
  assert.equal(
    await p.locator(".mark.A").first().getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(
    await p.locator(".mark.R").nth(1).getAttribute("aria-pressed"),
    "true",
  );
  assert.deepEqual(errors, []);
});

test("Centre — room limits, teacher cost and class pricing across billing periods", async (t) => {
  let day = "2026-12-20";
  const server = app(":memory:", { clock: () => day }).listen(0, "127.0.0.1");
  await new Promise((done) => server.once("listening", done));
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port + "/api";
  let token = "";
  async function api(body, status = 200, auth = token) {
    const response = await fetch(url, {
      headers: { Authorization: auth, "Content-Type": "application/json" },
      method: body ? "POST" : "GET",
      body: body ? JSON.stringify({ day, ...body }) : undefined,
    });
    const text = await response.text();
    assert.equal(response.status, status, text.slice(0, 120));
    return response.ok ? JSON.parse(text) : text;
  }
  const password = "fictional centre credentials";
  token = (
    await api({
      action: "setup",
      name: "Amina Test",
      login: "director",
      centre: "Rabat Test",
      password,
    })
  ).token;
  const professor = {
    action: "staff",
    role: "Professeur",
    name: "Ilyas Test",
    login: "ilyas",
    password,
    rate: 120,
  };
  await api({ ...professor, rate: -1 }, 400);
  const d = await api(professor);
  assert.equal(d.team.length, 1);
  const teacher = d.team[0].id;
  const auth = (await api({ action: "login", login: "ilyas", password })).token;
  const room = { action: "room", name: "Atlas A", capacity: 12 };
  await api(room, 400, auth);
  await api(room);
  await api({ ...room, name: " atlas   A " }, 400);
  const group = {
    action: "group",
    title: "Anglais",
    level: "B2",
    teacher,
    room: "atlas a",
    capacity: 12,
    time: "09:00",
    duration: 90,
    fee: 320,
  };
  assert.match(await api({ ...group, capacity: 13 }, 400), /petite/);
  const g = (await api(group)).groups[0];
  assert.equal(g.room, room.name);
  const edit = { ...room, revision: 0, enabled: false };
  await api({ ...edit, capacity: 8 }, 400);
  await api(edit);
  await api(edit, 400);
  assert.match(await api({ ...group, time: "12:00" }, 400), /hors service/);
  await api({ ...room, name: "Mini", capacity: 5 });
  const move = {
    action: "lesson",
    g: g.id,
    date: day,
    target: day,
    time: "13:00",
    room: "Mini",
  };
  assert.match(await api(move, 400), /petite/);
  await api({ ...edit, enabled: true, revision: 1 });
  const student = (
    await api({ action: "add", ids: [g.id], name: "Student Test", phone: "" })
  ).students[0];
  assert.equal(student.fee, 320);
  const price = {
    action: "price",
    g: g.id,
    month: "2027-01",
    fee: 390,
    previous: null,
  };
  await api(price, 400, auth);
  await api({ ...price, month: "2026-12" }, 400);
  await api(price);
  await api(price, 400);
  const limited = await api(null, 200, auth);
  assert.equal(limited.rooms, undefined);
  assert.equal(limited.groups[0].nextFee, undefined);
  await api(
    { action: "roll", g: g.id, version: 0, marks: { [student.id]: "P" } },
    200,
    auth,
  );
  const taught = await api({
    action: "teach",
    g: g.id,
    teacher,
    date: day,
    month: "2026-12",
    duration: 90,
  });
  assert.equal(taught.statements[0].earned, 180);
  assert.equal(taught.groups[0].fee, 320);
  assert.equal(taught.groups[0].nextFee, 390);
  const paid = await api({
    action: "pay",
    s: student.id,
    amount: 300,
    method: "Espèces",
    token: "class-pay-001",
  });
  const summary = classReport(paid, "2026-12");
  assert.equal(summary.collected, 300);
  assert.equal(summary.cost, 180);
  assert.equal(summary.classes[0].balance, 120);
  const cancelled = await api({
    action: "cancel",
    id: paid.payments[0].id,
    reason: "Erreur de montant",
  });
  assert.equal(classReport(cancelled, "2026-12").classes[0].balance, -180);
  day = "2027-02-02";
  const state = await api();
  assert.equal(state.groups[0].fee, 390);
  assert.deepEqual(
    state.bills.map((b) => b.fee),
    [320, 390, 390],
  );
});

test("Mobile Centre — create a teacher, room and class and find a free slot", async (t) => {
  const server = app(":memory:", { demo: true }).listen(0, "127.0.0.1");
  await new Promise((done) => server.once("listening", done));
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 375, height: 812 } });
  p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => console.error(e.message));
  const click = (name) =>
    p
      .getByRole("button", { name, exact: typeof name === "string" })
      .first()
      .click();
  const fill = (name, value) =>
    p.locator("dialog [name=" + name + "]").fill(value);
  const fits = async () =>
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  await p.goto("http://127.0.0.1:" + server.address().port);
  await click("Centre");
  await click("Professeur");
  await fill("name", "Imane Test");
  await fill("rate", "110");
  await click("Enregistrer");
  await p.getByText("Horaire · 110 DH/h").waitFor();
  await click(/^Salles/);
  await click("Salle");
  await fill("name", "Oranger");
  await fill("capacity", "14");
  await click("Enregistrer");
  await p.getByText("Salle Oranger").waitFor();
  await click(/^Classes/);
  await click("Classe");
  await fill("title", "Italien");
  await fill("level", "A2");
  await p.locator("[name=teacher]").selectOption({ label: "Imane Test · #2" });
  await p.locator("[name=room]").selectOption("Oranger");
  assert.equal(await p.locator("[name=capacity]").inputValue(), "14");
  await fill("time", "10:00");
  await fill("fee", "450");
  await click("Enregistrer");
  await p.getByText("Italien · A2", { exact: true }).waitFor();
  await click("450 DH/mois");
  await fill("fee", "480");
  await click("Enregistrer");
  await p.getByText(/· 480 DH/).waitFor();
  await click("Bilan");
  await p.getByText("Bilan par classe").waitFor();
  const download = p.waitForEvent("download");
  await click("Exporter le bilan");
  assert.match(
    readFileSync(await (await download).path(), "utf8"),
    /"Italien";"A2"/,
  );
  await fits();
  await click(/^Salles/);
  await p.locator(".slot input[type=time]").fill("10:30");
  const row = p.locator(".resourceRow").filter({ hasText: "Oranger" });
  await row.getByText("Occupée").waitFor();
  await fits();
  if (process.env.SHOTS)
    await p.screenshot({ path: "/tmp/edu-rooms.png", fullPage: true });
  await p.locator(".slot input[type=time]").fill("11:00");
  await row.getByText("Libre").waitFor();
  await row.getByRole("button", { name: "Réserver" }).click();
  assert.equal(await p.locator("dialog [name=room]").inputValue(), "Oranger");
  assert.equal(await p.locator("dialog [name=time]").inputValue(), "11:00");
  assert.equal(await p.locator("dialog [name=days]:checked").count(), 1);
  assert.equal(
    await p.locator("dialog [name=start]").inputValue(),
    await p.locator("dialog [name=end]").inputValue(),
  );
  await click("Fermer");
  await click("العربية");
  await row.getByText("متاحة").waitFor();
  await p.getByLabel("الدور التجريبي").selectOption("Secrétariat");
  await p.getByText("التلاميذ المسجلون").waitFor();
  await click("المركز");
  await row.waitFor();
  assert.equal(await row.getByRole("button").count(), 0);
  await fits();
});

test("Class report — fixed and commission splits, missing contracts and pending attendance", () => {
  const month = "2027-01";
  const groups = [1, 2, 3].map((id) => ({
    id,
    start: "2027-01-01",
    end: "2027-01-31",
  }));
  const lessons = [{ g: 3, date: "2027-01-20" }];
  const statement = (kind, earned, classes = [], lines = []) => ({
    month,
    agreement: kind ? { kind } : null,
    earned,
    classes,
    lines,
  });
  const statements = [
    statement("Fixe", 1001, [
      { g: 1, duration: 60 },
      { g: 2, duration: 60 },
    ]),
    statement(
      "Pourcentage",
      120,
      [],
      [
        { g: 1, amount: 300 },
        { g: 2, amount: 100 },
      ],
    ),
    statement("Fixe", 400),
    statement(null, 0, [{ g: 2, duration: 30 }]),
  ];
  const report = classReport(
    {
      groups,
      lessons,
      statements,
      payments: [{ day: "2027-01-15", amount: 420 }],
    },
    month,
  );
  assert.equal(report.cost, 1521);
  assert.equal(report.unassigned, 400);
  assert.equal(report.otherReceipts, 20);
  assert.deepEqual(
    report.classes.map((r) => r.cost),
    [591, 530, 0],
  );
  assert.deepEqual(
    report.classes.map((r) => r.balance),
    [-291, null, null],
  );
});

test("Packs — mixed billing, credits, corrections, retry, renewal and cancellation", async (t) => {
  let day = "2026-12-31";
  const srv = app(":memory:", { demo: true, clock: () => day }).listen(
    0,
    "127.0.0.1",
  );
  await new Promise((done) => srv.once("listening", done));
  t.after(() => srv.close());
  const api = async (body, status = 200, role = "Direction") => {
    const r = await fetch(
      "http://127.0.0.1:" +
        srv.address().port +
        "/api?role=" +
        encodeURIComponent(role),
      {
        headers: { "Content-Type": "application/json" },
        method: body ? "POST" : "GET",
        body: body ? JSON.stringify({ day, ...body }) : undefined,
      },
    );
    const text = await r.text();
    assert.equal(r.status, status, text.slice(0, 120));
    return r.ok ? JSON.parse(text) : text;
  };
  const offer = { action: "offer", g: 1, revision: 0, quantity: 1, price: 90 };
  await api(offer, 400, "Secrétariat");
  await api(offer);
  await api(offer, 400);
  const student = {
    action: "add",
    ids: [1, 2],
    name: "Student Packs",
    phone: "",
  };
  let data = await api(student);
  const s = data.students.at(-1).id;
  const sale = {
    action: "pack",
    s,
    g: 1,
    account: null,
    bought: 0,
    revision: 1,
    quantity: 1,
    amount: 90,
    token: "first-pack-001",
  };
  await api(sale, 400, "Professeur");
  await api({ ...sale, amount: 89 }, 400);
  data = await api(sale, 200, "Secrétariat");
  const receipt = data.packReceipt;
  const attempt = {
    ...student,
    name: "Rollback Student",
    pack: { ...sale, token: "reject-wrong-price", amount: 500 },
  };
  await api(attempt, 400);
  assert.ok(!(await api()).students.some((x) => x.name === attempt.name));
  assert.equal(data.statements, undefined);
  assert.equal(data.received, 90);
  assert.equal(data.students.at(-1).fee, 300);
  assert.equal(data.students.at(-1).outstanding, 300);
  assert.equal(data.balances[0].left, 1);
  assert.equal(
    classReport(await api(), "2026-12").classes.find((r) => r.group.id === 1)
      .received,
    90,
  );
  assert.equal((await api(sale)).packReceipt, receipt);
  await api({ ...sale, token: "duplicate-pack-2" }, 400);
  await api({ ...sale, action: "pay" }, 400);
  await api({ ...student, action: "edit", id: s, ids: [2], revision: 0 }, 400);
  const cancel = (id) => ({ action: "cancel", id, reason: "Erreur de saisie" });
  data = await api(cancel(receipt));
  assert.equal(data.received, 0);
  assert.equal(data.balances.length, 0);
  assert.equal(data.students.at(-1).fee, 550);
  data = await api({ ...sale, token: "new-pack-003" });
  const newId = data.packReceipt;
  const prof = await api(null, 200, "Professeur");
  assert.equal(prof.balances, undefined);
  assert.equal(prof.offers, undefined);
  const roll = (version, mark) => ({
    action: "roll",
    scope: prof.scope,
    token: "roll-pack-" + day + "-" + version,
    version,
    g: 1,
    marks: Object.fromEntries(
      prof.students
        .filter((x) => x.ids.includes(1))
        .map((x) => [x.id, x.id === s ? mark : "P"]),
    ),
  });
  const mark = (b) => api(b, 200, "Professeur");
  const left = async () => (await api()).balances[0].left;
  await mark(roll(0, "P"));
  await mark(roll(0, "P"));
  assert.equal(await left(), 0);
  await api(cancel(newId), 400);
  await mark(roll(1, "R"));
  assert.equal(await left(), 0);
  await mark(roll(2, "A"));
  assert.equal(await left(), 1);
  await mark(roll(3, "P"));
  await api({ action: "pay", amount: 300, s, token: "other-class-payment" });
  assert.equal((await api()).received, 390);
  day = "2027-01-01";
  await mark(roll(0, "P"));
  assert.equal(await left(), -1);
  data = await api({ ...offer, quantity: 10, price: 600, revision: 1 });
  const renewal = {
    ...sale,
    account: data.balances[0].id,
    bought: 1,
    token: "renew-pack-4",
    quantity: 10,
    amount: 600,
    revision: 2,
  };
  await api({ ...renewal, revision: 1 }, 400);
  data = await api(renewal);
  assert.equal(data.balances[0].left, 9);
  assert.equal(data.students.at(-1).outstanding, 300);
  assert.equal(data.received, 600);
  await api({
    action: "close",
    opening: 0,
    received: 600,
    spent: 0,
    counted: 600,
  });
  await api({ ...renewal, token: "closed-pack-5", bought: 11 }, 400);
});

test("Mobile pack — configure, sell, print receipt and filter low balances", async (t) => {
  const srv = app(":memory:", { demo: true }).listen(0, "127.0.0.1");
  await new Promise((done) => srv.once("listening", done));
  t.after(() => srv.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 360, height: 800 } });
  p.setDefaultTimeout(8000);
  p.on("pageerror", (e) => console.error(e.message));
  const click = (name) =>
    p
      .getByRole("button", { name, exact: typeof name === "string" })
      .first()
      .click();
  await p.goto("http://127.0.0.1:" + srv.address().port);
  await click("Centre");
  await click(/^Classes/);
  await click("Ajouter un pack");
  await p.locator("[name=quantity]").fill("2");
  await p.locator("[name=price]").fill("125");
  await click("Enregistrer");
  await p.getByText("Offre enregistrée").waitFor();
  await click("Élèves");
  await click("Nouvel élève");
  await p.locator("[name=name]").fill("Nadia Packs");
  await click("Inscrire");
  await p.getByText("Inscription enregistrée").waitFor();
  await click("Pack");
  await click(/Encaisser le pack/);
  await p
    .locator(".receipt")
    .getByText(/Pack de séances × 2/)
    .waitFor();
  assert.match(await p.locator(".receipt").innerText(), /125 DH/);
  await click("Fermer");
  await p.getByText(/Packs à renouveler/).click();
  assert.equal(await p.locator(".dossier").count(), 1);
  await p.getByText("2 séances", { exact: true }).waitFor();
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await click("العربية");
  await p.getByText("2 حصص", { exact: true }).waitFor();
  await click("Français");
  await click("Nouvel élève");
  await p.locator("[name=name]").fill("Test Immediate");
  await p.locator("[name=packChoice]").selectOption("1");
  await click(/Inscrire et encaisser/);
  await p
    .locator(".receipt")
    .getByText(/Test Immediate/)
    .waitFor();
  await click("Fermer");
  await click("Accueil");
  await click(/Packs à renouveler/);
  assert.equal(await p.locator(".dossier").count(), 2);
});

test("Hourly pack — attendance, actual minutes, bilingual statement and repeat requests", async (t) => {
  const day = "2026-12-22";
  const server = app(":memory:", { demo: true, clock: () => day }).listen(
    0,
    "127.0.0.1",
  );
  await new Promise((done) => server.once("listening", done));
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port;
  async function api(body, status = 200) {
    const r = await fetch(url + "/api", {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify({ day, ...body }) : undefined,
    });
    const txt = await r.text();
    assert.equal(r.status, status, txt.slice(0, 140));
    return r.ok ? JSON.parse(txt) : txt;
  }
  const group = {
    action: "group",
    teacher: -1,
    title: "Conversation",
    level: "B2",
    room: "04",
    capacity: 12,
    time: "19:15",
    duration: 90,
    fee: 350,
  };
  const g = (await api(group)).groups.find((x) => x.title === group.title).id;
  const offer = {
    action: "offer",
    g,
    revision: 0,
    quantity: 240,
    price: 480,
    unit: "minute",
  };
  await api({ ...offer, quantity: 61 }, 400);
  await api(offer);
  const pack = {
    g,
    revision: 1,
    quantity: 240,
    amount: 480,
    unit: "minute",
    method: "Carte",
    token: "hourly-registration-1",
  };
  const state = await api({
    action: "add",
    name: "Leila Hours",
    phone: "",
    ids: [g],
    pack,
  });
  const s = state.students.at(-1).id;
  assert.equal(state.payments[0].unit, "minute");
  assert.equal(state.students.at(-1).fee, 0);
  await api({ ...offer, revision: 1, unit: "session" }, 400);
  const roll = (version, mark) =>
    api({ action: "roll", version, g, marks: { [s]: mark } });
  let d = await roll(0, "P");
  assert.equal(d.balances[0].left, 150);
  assert.equal(d.balances[0].pending, 1);
  d = await roll(1, "A");
  assert.equal(d.balances[0].left, 240);
  await roll(2, "R");
  d = await api({
    action: "teach",
    teacher: -1,
    date: day,
    month: "2026-12",
    duration: 75,
    g,
  });
  assert.equal(d.balances[0].left, 165);
  assert.equal(d.balances[0].pending, 0);
  assert.equal(d.balances[0].usage[0].amount, 75);
  const sale = {
    ...pack,
    action: "pack",
    token: "hourly-renewal-2",
    account: d.balances[0].id,
    bought: 240,
    s,
  };
  const paid = await api(sale);
  assert.equal((await api(sale)).balances[0].left, 405);
  await api({ ...sale, unit: "session" }, 400);
  await api({ action: "cancel", id: paid.packReceipt, reason: "Erreur test" });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 360, height: 800 } });
  p.setDefaultTimeout(8000);
  await p.goto(url);
  const click = (name) =>
    p
      .getByRole("button", { name, exact: typeof name === "string" })
      .first()
      .click();
  await click("Élèves");
  await click("2 h 45 min");
  await click(/Relevé du pack/);
  const report = p.locator(".packStatement");
  assert.match(await report.innerText(), /1 h 15 min/);
  assert.match(await report.innerText(), /Annulé/);
  assert.ok(await report.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await p.emulateMedia({ media: "print" });
  assert.ok(await report.isVisible());
  assert.ok(await p.getByText("Imprimer le relevé").isHidden());
  await p.emulateMedia({ media: "screen" });
  await click("Fermer");
  await click("العربية");
  await click("2 س 45 د");
  await click(/كشف الباقة/);
  assert.match(await report.innerText(), /1 س 15 د/);
});

test("Legacy packs — upgrade preserves session sales, balances and historical usage", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "edu-pack-upgrade-"));
  const file = join(root, "migration.sqlite");
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE pack_offers(g INTEGER PRIMARY KEY,quantity INTEGER,price INTEGER,revision INTEGER);
 CREATE TABLE pack_accounts(id INTEGER PRIMARY KEY,s INTEGER,g INTEGER,started TEXT,ended TEXT);
 CREATE TABLE pack_sales(payment INTEGER PRIMARY KEY,account INTEGER,quantity INTEGER);
 CREATE TABLE pack_usage(account INTEGER,day TEXT,PRIMARY KEY(account,day));
 INSERT INTO pack_offers VALUES(2,10,500,1);
 INSERT INTO pack_accounts VALUES(1,2,2,'2026-11-01',NULL);
 INSERT INTO pack_sales VALUES(1,1,10);
 INSERT INTO pack_usage VALUES(1,'2026-11-02');`);
  db.close();
  for (let i = 0; i < 2; i++) {
    const srv = app(file, { demo: true, clock: () => "2026-12-26" }).listen(
      0,
      "127.0.0.1",
    );
    await new Promise((done) => srv.once("listening", done));
    try {
      const d = await (
        await fetch("http://127.0.0.1:" + srv.address().port + "/api")
      ).json();
      assert.equal(d.offers[0].unit, "session");
      assert.equal(d.balances[0].left, 9);
      assert.equal(d.balances[0].pending, 0);
      assert.equal(d.payments.find((p) => p.id === 1).unit, "session");
    } finally {
      await new Promise((done) => srv.close(done));
    }
  }
});

import jsQR from "jsqr";
test("Reception — QR decoding, check-in, quick payment and replacement", async (t) => {
  const srv = app(":memory:", { demo: true }).listen(0, "127.0.0.1");
  await new Promise((done) => srv.once("listening", done));
  t.after(() => srv.close());
  const url = "http://127.0.0.1:" + srv.address().port;
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 375, height: 812 } });
  p.setDefaultTimeout(6000);
  p.on("pageerror", (e) => console.error(e.message));
  const click = (name) =>
    p
      .getByRole("button", { name, exact: typeof name === "string" })
      .first()
      .click();
  const input = (name) => p.locator('dialog [name="' + name + '"]');
  await p.goto(url);
  await click(/^Prospects/);
  await click("Prospect");
  await input("name").fill("Omar Desk");
  await input("phone").fill("0611111111");
  await input("interest").fill("Maths Terminale");
  await input("source").selectOption("Instagram");
  await input("g").selectOption("1");
  await click("Enregistrer");
  await p.getByText("Prospect enregistré").waitFor();
  await click("Inscrire");
  assert.equal(await input("name").inputValue(), "Omar Desk");
  assert.equal(await input("phone").inputValue(), "0611111111");
  await p
    .locator("dialog")
    .getByRole("button", { name: "Inscrire", exact: true })
    .click();
  await p.getByText(/Omar Desk · Inscrit/).waitFor();
  await click("Réception");
  const search = p.getByLabel("Scanner une carte");
  await search.fill("#00065");
  await search.press("Enter");
  await click("Carte élève");
  const pixels = await p
    .locator("canvas")
    .evaluate((c) =>
      Array.from(c.getContext("2d").getImageData(0, 0, c.width, c.height).data),
    );
  const code = jsQR(new Uint8ClampedArray(pixels), 320, 320).data;
  assert.match(code, /^EM[A-F0-9]{20}$/);
  await click("Fermer");
  await search.fill(code);
  await search.press("Enter");
  await click("Pointer");
  await p.getByText("Annuler l’entrée").waitFor();
  await click("Encaisser");
  await click("Valider le paiement");
  await p.getByText("Ticket 80 mm").waitFor();
  assert.match(await p.locator(".receipt").innerText(), /Omar Desk/);
  await click("Fermer");
  await click("Carte élève");
  await p.getByText("Carte perdue ?").click();
  await click("Remplacer la carte");
  await p.getByText("Carte remplacée").waitFor();
  await search.fill(code);
  await p.getByText("Aucun élève actif trouvé.").waitFor();
  await click("Prospects");
  await p.getByText(/Omar Desk · Payé/).waitFor();
  const sourceReport = p
    .locator("details")
    .filter({ has: p.getByText("Conversions par source", { exact: true }) });
  await sourceReport.locator("summary").click();
  await sourceReport.getByText(/1\/1 · 100%/).waitFor();
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await click("العربية");
  await p.getByText(/Omar Desk · دفع/).waitFor();
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await click("Français");
  await click("Accueil");
  await p.locator(".row:enabled").first().click();
  assert.equal(
    await p
      .getByRole("button", { name: "Omar Desk Présent" })
      .getAttribute("aria-pressed"),
    "true",
  );
});

test("Admissions — permissions, duplicate conversion, trial schedule and idempotent arrivals", async (t) => {
  const day = "2026-12-15";
  const srv = app(":memory:", { demo: true, clock: () => day }).listen(
    0,
    "127.0.0.1",
  );
  await new Promise((done) => srv.once("listening", done));
  t.after(() => srv.close());
  const api = async (body, status = 200, role = "Secrétariat") => {
    const r = await fetch(
      "http://127.0.0.1:" +
        srv.address().port +
        "/api?role=" +
        encodeURIComponent(role),
      {
        headers: { "Content-Type": "application/json" },
        method: body ? "POST" : "GET",
        body: body ? JSON.stringify({ day, ...body }) : undefined,
      },
    );
    const txt = await r.text();
    assert.equal(r.status, status, txt.slice(0, 100));
    return r.ok ? JSON.parse(txt) : txt;
  };
  const lead = {
    action: "lead",
    name: "Enquiry Test",
    phone: "0600000000",
    source: "Facebook",
    interest: "Maths",
    stage: "Séance d’essai",
    g: 1,
    follow: day,
    appointment: day + "T09:00",
    note: "Initial",
  };
  await api(lead, 400, "Professeur");
  await api({ ...lead, appointment: day + "T09:30" }, 400);
  const initial = await api(lead);
  await api({ ...lead, phone: "+212600000000" }, 400);
  const update = { ...lead, stage: "Liste d’attente", id: 1, revision: 1 };
  await api(update);
  await api(update, 400);
  const convert = {
    action: "add",
    name: lead.name,
    phone: lead.phone,
    lead: 1,
    leadRevision: 2,
    ids: [1],
    confirmDuplicate: true,
  };
  await api({ ...convert, leadRevision: 1 }, 400);
  const submit = async () =>
    fetch("http://127.0.0.1:" + srv.address().port + "/api", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...convert, day }),
    });
  const results = await Promise.all([submit(), submit()]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
  const enrolled = await api();
  assert.equal(enrolled.students.length, initial.students.length + 1);
  const s = enrolled.students.at(-1);
  assert.equal(enrolled.leads[0].student, s.id);
  assert.equal(enrolled.leadHistory.length, 3);
  const check = { action: "arrival", s: s.id, g: 1, card: s.card };
  await api(check, 400, "Professeur");
  await api({ ...check, g: 2 }, 400);
  await api(check);
  await api(check);
  const d = await api(null, 200, "Professeur");
  assert.equal(d.leads, undefined);
  assert.equal(d.students[0].card, undefined);
  assert.deepEqual(d.groups[0].arrivals, [s.id]);
  assert.equal(d.groups[0].version, 0);
  await api({ ...check, undo: true });
  await api(check);
  const marks = Object.fromEntries(
    d.students.filter((x) => x.ids.includes(1)).map((x) => [x.id, "P"]),
  );
  await api({ action: "roll", g: 1, version: 0, marks }, 200, "Professeur");
  await api({ ...check, undo: true }, 400);
});

test("Messages — permissions, current facts, attendance and consent", async (t) => {
  const day = "2026-12-19";
  const srv = app(":memory:", { demo: true, clock: () => day }).listen(
    0,
    "127.0.0.1",
  );
  await new Promise((done) => srv.once("listening", done));
  t.after(() => srv.close());
  const api = async (body, status = 200, role = "Direction") => {
    const r = await fetch(
      "http://127.0.0.1:" +
        srv.address().port +
        "/api?role=" +
        encodeURIComponent(role),
      {
        headers: { "Content-Type": "application/json" },
        method: body ? "POST" : "GET",
        body: body ? JSON.stringify({ day, ...body }) : undefined,
      },
    );
    const txt = await r.text();
    assert.equal(r.status, status, txt.slice(0, 130));
    return r.ok ? JSON.parse(txt) : txt;
  };
  const student = {
    name: "Student Message",
    guardian: "Parent Test",
    phone: "+212 612345678",
    ids: [1, 2],
  };
  const d = await api({ action: "add", ...student });
  const s = d.students.at(-1).id;
  const row = (data, kind) =>
    data.messages.find((m) => m.s === s && m.kind === kind);
  const consent = {
    action: "contact",
    s,
    profile: 0,
    revision: 0,
    lang: "ma",
    allowed: true,
  };
  const check = {
    ...consent,
    action: "messageCheck",
    signature: row(d, "balance").signature,
  };
  await api(check, 400);
  await api(consent, 400, "Professeur");
  const teacher = await api(null, 200, "Professeur");
  assert.equal(teacher.messages, undefined);
  assert.equal(teacher.messageHistory, undefined);
  assert.equal(teacher.students.at(-1).contact, undefined);
  const allowed = await api(consent, 200, "Secrétariat");
  assert.equal(allowed.students.at(-1).contact.mobile, "212612345678");
  await api(consent, 400);
  check.revision = 1;
  await api(check);
  const partial = await api({
    action: "pay",
    s,
    amount: 200,
    token: "part-reminder-test",
  });
  assert.equal(row(partial, "balance").info.amount, 350);
  await api(check, 400);
  check.signature = row(partial, "balance").signature;
  await api({ ...check, s: 1 }, 400);
  const sent = await api({ ...check, action: "messageSent" });
  assert.equal(row(sent, "balance").last, day);
  assert.equal(sent.messageHistory.length, 1);
  await api(check, 400);
  const settled = await api({
    action: "pay",
    s,
    amount: 350,
    token: "settle-reminder-test",
  });
  assert.equal(row(settled, "balance"), undefined);
  const changed = await api({
    action: "lesson",
    g: 2,
    date: day,
    target: day,
    time: "12:30",
    room: "02",
  });
  assert.equal(row(changed, "change").info.time, "12:30");
  const closed = await api({ action: "closure", date: day, closed: true });
  assert.equal(row(closed, "change"), undefined);
  assert.ok(row(closed, "closure"));
  await api({ action: "closure", date: day, closed: false });
  const roll = {
    action: "roll",
    g: 1,
    version: 0,
    marks: Object.fromEntries(
      d.students
        .filter((x) => x.ids.includes(1))
        .map((x) => [x.id, x.id === s ? "A" : "P"]),
    ),
  };
  const absent = await api(roll);
  assert.ok(row(absent, "absence"));
  const corrected = await api({
    ...roll,
    version: 1,
    marks: { ...roll.marks, [s]: "P" },
  });
  assert.equal(row(corrected, "absence"), undefined);
  const edit = await api({
    action: "edit",
    id: s,
    revision: 0,
    ...student,
    phone: "0700000000",
  });
  assert.equal(edit.students.find((x) => x.id === s).contact.allowed, false);
  await api({ ...check, signature: row(edit, "change").signature }, 400);
  const offer = await api({
    action: "offer",
    g: 1,
    price: 100,
    quantity: 2,
    revision: 0,
  });
  const pack = await api({
    action: "add",
    name: "Pack Message",
    ids: [1],
    phone: "",
    pack: {
      g: 1,
      amount: 100,
      quantity: 2,
      revision: 1,
      token: "pack-message-300",
      method: "Espèces",
    },
  });
  assert.equal(pack.messages.find((m) => m.kind === "renewal").info.left, 2);
});

test("Mobile messages — French, Arabic and Darija preview, mocked handoff and manual history", async (t) => {
  const day = "2026-12-20";
  const srv = app(":memory:", { demo: true, clock: () => day }).listen(
    0,
    "127.0.0.1",
  );
  await new Promise((done) => srv.once("listening", done));
  t.after(() => srv.close());
  const url = "http://127.0.0.1:" + srv.address().port;
  const add = await fetch(url + "/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      day,
      action: "add",
      ids: [1],
      name: "Samira Example",
      guardian: "Parent Example",
      phone: "0612345678",
    }),
  });
  assert.ok(add.ok);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 375, height: 812 } });
  p.setDefaultTimeout(6500);
  await p.route("**/*", (route) =>
    route
      .request()
      .url()
      .startsWith(url + "/")
      ? route.continue()
      : route.abort(),
  );
  await p.addInitScript(() => {
    window.open = () => ({
      location: {
        replace(v) {
          window.handoff = v;
        },
      },
      close() {},
    });
  });
  const click = (name) =>
    p
      .getByRole("button", { name, exact: typeof name === "string" })
      .first()
      .click();
  await p.goto(url);
  await click(/^Messages/);
  await p.getByLabel("Destinataire").fill("Samira");
  await click(/Samira Example/);
  await click("Confirmer l’accord");
  await p.getByText("Préférences enregistrées").waitFor();
  await click(/Samira Example/);
  const area = p.locator("dialog textarea");
  assert.match(await area.inputValue(), /250 DH/);
  const choose = (lang) => p.locator("dialog select").selectOption(lang);
  await choose("ar");
  assert.match(await area.inputValue(), /المبلغ/);
  await choose("ma");
  assert.match(await area.inputValue(), /عافاكم/);
  const button = p.getByRole("button", { name: "Ouvrir WhatsApp" });
  assert.ok(await button.isDisabled());
  await p.getByLabel("Numéro et message vérifiés").check();
  await area.fill("رسالة تجريبية & 250 DH");
  assert.ok(await button.isDisabled());
  await p.getByLabel("Numéro et message vérifiés").check();
  assert.ok(
    await p
      .locator("dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await button.click();
  await p.waitForFunction(() => !!window.handoff);
  const link = new URL(await p.evaluate(() => window.handoff));
  assert.equal(link.origin, "https://wa.me");
  assert.equal(link.pathname, "/212612345678");
  assert.equal(link.searchParams.get("text"), "رسالة تجريبية & 250 DH");
  assert.equal(
    (await (await fetch(url + "/api")).json()).messageHistory.length,
    0,
  );
  await click("Je confirme avoir envoyé ce message");
  await p.getByText("Envoi enregistré").waitFor();
  await p.getByText("Aucun message à préparer.").waitFor();
  await p.getByLabel("Type de message").selectOption("history");
  await p.getByText(/Samira Example · Paiements/).waitFor();
  await p.getByLabel("Type de message").selectOption("contacts");
  await click(/Samira Example/);
  await click("Désactiver WhatsApp");
  await p.getByText("Désactivé").waitFor();
});

test("Centre profiles — mixed classes, pack pricing, permissions and attestation printing", async (t) => {
  const day = "2026-12-26";
  const srv = app(":memory:", { demo: true, clock: () => day }).listen(
    0,
    "127.0.0.1",
  );
  await new Promise((r) => srv.once("listening", r));
  t.after(() => srv.close());
  const url = "http://127.0.0.1:" + srv.address().port;
  async function api(body, status = 200, role = "Direction") {
    const res = await fetch(
      url + "/api?role=" + encodeURIComponent(role),
      body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...body, day }),
          }
        : {},
    );
    const text = await res.text();
    assert.equal(res.status, status, text.slice(0, 100));
    if (res.ok) return JSON.parse(text);
  }
  const initial = await api();
  const profile = { action: "centreProfile", kind: "training", revision: 0 };
  await api(profile, 400, "Secrétariat");
  await api(profile);
  await api(profile, 400);
  const group = {
    action: "group",
    teacher: -1,
    title: "Excel avancé",
    level: "G1",
    room: "04",
    capacity: 12,
    time: "19:15",
    duration: 90,
    fee: 350,
    kind: "training",
    detail: "Bureautique",
    hours: 20,
    packPrice: 1500,
    pathRevision: 0,
  };
  await api({ ...group, hours: 501 }, 400);
  const d = await api(group);
  assert.equal(d.groups.length, initial.groups.length + 1);
  const g = d.groups.find((g) => g.title === group.title);
  assert.equal(g.path.detail, "Bureautique");
  const offer = d.offers.find((o) => o.g === g.id);
  assert.equal(offer.quantity, 1200);
  assert.equal(offer.price, 1500);
  assert.equal(offer.unit, "minute");
  const path = {
    action: "pathway",
    g: 2,
    kind: "language",
    detail: "Cycle hiver",
    cefr: "B1",
    pathRevision: 0,
  };
  await api({ ...path, cefr: "A3" }, 400);
  const data = await api(path);
  assert.deepEqual(data.bills, initial.bills);
  const s = data.students.find((x) => x.ids.includes(2));
  const placement = {
    action: "placement",
    s: s.id,
    g: 2,
    level: "A2",
    revision: s.revision,
    pathRevision: 1,
    last: 0,
  };
  await api(placement, 400, "Professeur");
  const result = await api(placement, 200, "Secrétariat");
  assert.equal(result.progress[0].level, "A2");
  await api(placement, 400);
  await api({ ...path, pathRevision: 1 }, 400);
  assert.equal((await api(null, 200, "Professeur")).progress, undefined);
  const finish = {
    ...placement,
    action: "complete",
    confirm: true,
    last: result.progress[0].id,
  };
  await api(finish, 400, "Secrétariat");
  await api({ ...finish, s: 1 }, 400);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(4000);
  await p.goto(url);
  const click = (name) =>
    p
      .getByRole("button", { name, exact: typeof name === "string" })
      .first()
      .click();
  await click("Centre");
  await click(/Profil du centre/);
  await p.locator("dialog select").selectOption("school");
  await click("Enregistrer");
  await p.getByText(/Profil du centre · Soutien scolaire/).waitFor();
  await click("Élèves");
  await p.getByPlaceholder("Nom ou téléphone").fill("#" + s.id);
  await p.locator("button.dossier").filter({ hasText: s.name }).first().click();
  await click("Parcours et attestations");
  await p.locator("dialog input[type=checkbox]").check();
  await click("Valider et créer l’attestation");
  await p.locator(".diploma").waitFor();
  assert.match(await p.locator(".diploma").innerText(), /EM-000002/);
  await p.emulateMedia({ media: "print" });
  assert.ok(await p.locator(".diploma").isVisible());
  assert.equal(await p.locator("main").isVisible(), false);
  await api(finish, 400);
  assert.equal((await api()).progress.length, 2);
  const enrolled = await api({
    action: "add",
    name: "Nadia Excel",
    phone: "",
    ids: [g.id],
    pack: {
      g: g.id,
      revision: offer.revision,
      quantity: 1200,
      amount: 1500,
      unit: "minute",
      method: "Carte",
      token: "excel-pack-registration",
    },
  });
  assert.equal(enrolled.students.at(-1).fee, 0);
  assert.equal(enrolled.balances[0].left, 1200);
  assert.equal(enrolled.payments[0].amount, 1500);
});

test("Accounting — dated receipts, separate payroll basis and exclusions", async () => {
  const { monthlyReport } = await import("./accounting.mjs");
  const month = "2026-12",
    day = month + "-05";
  const data = {
    payments: [
      { day, amount: 1000, method: "Espèces" },
      { month, amount: 500 },
      { day, amount: 250, reason: "Annulé" },
      { day: "2027-01-02", amount: 60 },
    ],
    expenses: [
      { day, amount: 100, payroll: 1, category: "Salaires" },
      { day, amount: 50, category: "Salaires" },
      { day, amount: 10, reason: "Annulé" },
    ],
    closes: [],
    methods: ["Espèces"],
    team: [{ name: "Imane", id: 1 }],
    statements: [
      {
        month,
        teacher: 1,
        agreement: { kind: "Fixe" },
        earned: 300,
        payouts: [],
        lines: [],
        classes: [],
      },
    ],
    lessons: [],
    groups: [],
  };
  const r = monthlyReport(data, month);
  assert.equal(r.income, 1000);
  assert.equal(r.legacy, 500);
  assert.equal(r.spent, 150);
  assert.equal(r.estimate, 650);
  assert.deepEqual(r.breakdown, [["Salaires", 150]]);
  assert.deepEqual(r.open, [day]);
});

test("Accounting — bank review permissions, stale forms, mobile and CSV", async (t) => {
  const day = "2026-12-26";
  const srv = app(":memory:", { demo: true, clock: () => day }).listen(
    0,
    "127.0.0.1",
  );
  await new Promise((r) => srv.once("listening", r));
  t.after(() => srv.close());
  const url = "http://127.0.0.1:" + srv.address().port;
  async function api(body, status = 200, role = "Direction") {
    const res = await fetch(
      url + "/api?role=" + encodeURIComponent(role),
      body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...body, day }),
          }
        : {},
    );
    const text = await res.text();
    assert.equal(res.status, status, text.slice(0, 100));
    if (res.ok) return JSON.parse(text);
  }
  await api({
    action: "pay",
    s: 1,
    amount: 100,
    method: "Carte",
    token: "accounting-1234",
  });
  const expense = {
    action: "expense",
    amount: 25,
    category: "Frais bancaires",
    method: "Carte",
    label: "Service bancaire",
    token: "bank-expense-12",
  };
  const d = await api(expense);
  const x = d.streams.find((x) => x.method === "Carte");
  assert.equal(x.income, 100);
  assert.equal(x.spent, 25);
  const body = {
    action: "reconcile",
    ...x,
    credit: 10000,
    debit: 2500,
    reason: "",
  };
  await api(body, 400, "Secrétariat");
  await api(body, 400, "Professeur");
  await api({ ...body, credit: 9900, debit: 2400 }, 400);
  await api({ ...body, debit: 0.5 }, 400);
  assert.equal((await api(body)).bankChecks[0].status, "Conforme");
  await api(body, 400);
  assert.equal((await api(null, 200, "Secrétariat")).bankChecks, undefined);
  const changed = await api({ ...expense, token: "bank-expense-13" });
  assert.equal(changed.bankChecks[0].status, "À revoir");
  await api({ ...body, last: 1 }, 400);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 375, height: 812 } });
  p.setDefaultTimeout(5000);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.goto(url);
  await click("Paiements");
  await click("Compta");
  await p.getByText("À revoir", { exact: true }).first().waitFor();
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await click("Rapprocher · Carte");
  await p.getByLabel("Crédits du relevé en DH").fill("99.25");
  await p.getByLabel("Débits du relevé en DH").fill("50");
  await p.getByLabel("Justification des écarts").fill("=écart de banque");
  await click("Enregistrer le rapprochement");
  await p.getByText("Rapprochement enregistré").waitFor();
  const file = p.waitForEvent("download");
  await click("Synthèse CSV");
  const { readFileSync } = await import("node:fs");
  const csv = readFileSync(await (await file).path(), "utf8");
  assert.match(csv, /"Flux datés";"100";"50";"50"/);
  assert.match(csv, /"Frais bancaires";"";"50"/);
  assert.match(csv, /"Carte #2";"99.25";"50"/);
  const journal = p.waitForEvent("download");
  await click("Journal CSV");
  const journalText = readFileSync(await (await journal).path(), "utf8");
  assert.match(journalText, /"Élève #1";"Carte";"100";"100";"0"/);
  assert.match(journalText, /"Service bancaire";"Carte";"25";"0";"25"/);
  const checks = (await api()).bankChecks;
  assert.deepEqual(
    checks.map((c) => c.status),
    ["Écart", "Historique"],
  );
});

async function stockPilot(t, clock = () => "2026-12-26") {
  const srv = app(":memory:", { demo: true, clock }).listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  t.after(() => srv.close());
  const url = "http://127.0.0.1:" + srv.address().port;
  let n = 0;
  async function api(body, status = 200, role = "Direction") {
    const res = await fetch(
      url + "/api?role=" + encodeURIComponent(role),
      body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              day: clock(),
              token: "stock-pilot-" + ++n,
              ...body,
            }),
          }
        : {},
    );
    const text = await res.text();
    assert.equal(res.status, status, text.slice(0, 100));
    if (res.ok) return JSON.parse(text);
  }
  return { url, api };
}
test("Stock — credit purchase, partial payments, cancellation, roles and replay", async (t) => {
  const { api } = await stockPilot(t);
  const supplier = { action: "supplier", name: "Librairie Atlas", phone: "" };
  await api(supplier, 400, "Secrétariat");
  await api(supplier);
  await api({
    action: "product",
    sku: "en1",
    name: "English A1",
    category: "Livre",
    price: 60,
    minimum: 2,
  });
  const order = {
    action: "purchase",
    supplier: 1,
    product: 1,
    ref: "F-01",
    cost: 40,
    qty: 5,
    amount: 50,
    method: "Espèces",
    token: "purchase-atlas-1",
  };
  await api({ ...order, amount: 201 }, 400);
  await api(order);
  const result = await api(order);
  assert.equal(result.products[0].stock, 5);
  assert.equal(result.spent, 50);
  assert.equal(result.purchases[0].paid, 50);
  await api({ ...order, token: "duplicate-01" }, 400);
  const settle = {
    action: "supplierPay",
    purchase: 1,
    amount: 150,
    paid: 50,
    method: "Virement",
  };
  await api({ ...settle, amount: 151 }, 400);
  const paid = await api(settle);
  assert.equal(paid.purchases[0].paid, 200);
  await api(settle, 400);
  const corrected = await api({
    action: "voidExpense",
    id: paid.expenses[0].id,
    reason: "Erreur de banque",
  });
  assert.equal(corrected.purchases[0].paid, 50);
  assert.equal(corrected.products[0].stock, 5);
  const student = result.students[0];
  const sale = {
    action: "sale",
    product: 1,
    qty: 3,
    s: student.id,
    revision: student.revision,
    amount: 180,
    method: "Espèces",
    token: "vente-test-123",
  };
  await api(sale, 400, "Professeur");
  await api({ ...sale, amount: 10 }, 400);
  const desk = await api(sale, 200, "Secrétariat");
  assert.equal(desk.suppliers, undefined);
  assert.equal(desk.purchases, undefined);
  assert.equal(desk.products[0].stock, 2);
  assert.equal((await api(null, 200, "Professeur")).products, undefined);
  await api(sale, 200, "Secrétariat");
  await api({ ...sale, token: "oversell-123" }, 400);
  const sold = await api();
  assert.equal(sold.received, 180);
  assert.equal(sold.products[0].stock, 2);
  assert.deepEqual(sold.bills, result.bills);
  assert.deepEqual(sold.statements, result.statements);
  assert.equal(sold.payments[0].units, 3);
  const price = {
    action: "productPrice",
    product: 1,
    price: 70,
    minimum: 1,
    previousPrice: 60,
    previousMinimum: 2,
  };
  await api(price, 400, "Secrétariat");
  const changedPrice = await api(price);
  assert.equal(changedPrice.products[0].price, 70);
  assert.equal(changedPrice.payments[0].amount, 180);
  await api(price, 400);
  await api({ ...sale, token: "old-price-12", qty: 1, amount: 60 }, 400);
  const cancelled = await api({
    action: "cancel",
    id: desk.paymentReceipt,
    reason: "Retour des livres",
  });
  assert.equal(cancelled.products[0].stock, 5);
  assert.equal(cancelled.received, 0);
  const out = {
    action: "adjustStock",
    stock: 5,
    product: 1,
    qty: 2,
    direction: "out",
    reason: "Usage interne",
  };
  assert.equal((await api(out)).products[0].stock, 3);
  await api(out, 400);
  await api({
    action: "close",
    received: 0,
    spent: 50,
    opening: 100,
    counted: 50,
  });
  await api({ ...sale, token: "late-sale-123", amount: 210 }, 400);
  await api(settle, 400);
});
test("Stock mobile — receive books, settle balance and print student receipt", async (t) => {
  const { url, api } = await stockPilot(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 375, height: 812 } });
  p.setDefaultTimeout(4500);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const field = (k) => p.locator('dialog [name="' + k + '"]');
  async function submit() {
    await click("Enregistrer");
    await p.locator("dialog").waitFor({ state: "detached" });
  }
  await p.goto(url);
  await click("Paiements");
  await click("Stock");
  await click("+ Article");
  await field("name").fill("Livre dessin");
  await field("sku").fill("ART1");
  await field("price").fill("65");
  await submit();
  await click("+ Fournisseur");
  await field("name").fill("Librairie Test");
  await submit();
  await click("Réception");
  await field("supplier").selectOption("1");
  await field("ref").fill("FAC23");
  await field("cost").fill("40");
  await field("qty").fill("3");
  await field("amount").fill("20");
  await submit();
  await click("Achats");
  await click("Régler le fournisseur");
  assert.equal(await field("amount").inputValue(), "100");
  await submit();
  await click("Articles");
  await click("Vendre");
  await field("s").selectOption("1");
  await click("Encaisser · 65 DH");
  await p.locator(".receipt").waitFor();
  assert.match(
    await p.locator(".receipt").innerText(),
    /Livre dessin · ART1 · 1 × 65 DH/,
  );
  await click("Fermer");
  await p.getByText("Stock faible · 1").waitFor();
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  const d = await api();
  assert.equal(d.spent, 120);
  assert.equal(d.received, 65);
  assert.equal(d.products[0].stock, 2);
});

test("Planning — recurring constraints, substitutions, attendance isolation and confirmed hours", async (t) => {
  let day = "2026-12-26";
  const srv = app(":memory:", { demo: true, clock: () => day }).listen(
    0,
    "127.0.0.1",
  );
  await new Promise((r) => srv.once("listening", r));
  t.after(() => srv.close());
  async function api(body, status = 200, role = "Direction") {
    const res = await fetch(
      "http://127.0.0.1:" +
        srv.address().port +
        "/api?role=" +
        encodeURIComponent(role),
      {
        method: body ? "POST" : "GET",
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify({ day, ...body }) : undefined,
      },
    );
    const txt = await res.text();
    assert.equal(res.status, status, txt.slice(0, 160));
    if (res.ok) return JSON.parse(txt);
  }
  const block = {
    action: "block",
    start: day,
    end: day,
    teacher: -2,
    kind: "Congé",
    time: "00:00",
    until: "24:00",
    days: [6],
  };
  const cover = {
    action: "cover",
    date: day,
    g: 2,
    previous: -2,
    time: "11:00",
    teacher: -1,
  };
  await api(block, 400);
  await api(cover, 400, "Secrétariat");
  await api(block, 400, "Professeur");
  await api(cover);
  await api(cover, 400);
  const d = await api(block);
  assert.equal(d.blocks.length, 1);
  assert.equal(
    schedule(d.groups, day, []).find((g) => g.id === 2).teacherId,
    -1,
  );
  assert.equal(
    schedule(d.groups, addDays(day, 1), []).find((g) => g.id === 2).teacherId,
    -2,
  );
  await api({ ...cover, previous: -1, teacher: -2 }, 400);
  await api(
    {
      action: "lesson",
      g: 2,
      date: day,
      target: day,
      time: "09:15",
      room: "02",
    },
    400,
  );
  const overlap = { ...block, teacher: -1, time: "10:45", until: "11:15" };
  await api(overlap, 400);
  const recurring = await api({
    ...overlap,
    end: addDays(day, 14),
    time: "10:00",
    until: "11:00",
  });
  const group = {
    action: "group",
    teacher: -1,
    title: "Conversation",
    level: "B2",
    room: "04",
    capacity: 12,
    time: "10:15",
    duration: 30,
    fee: 350,
    start: addDays(day, 7),
    days: [6],
  };
  await api(group, 400);
  await api({
    action: "removeBlock",
    id: recurring.blocks.find((x) => x.teacher === -1).id,
  });
  await api(group);
  const teacher = await api(null, 200, "Professeur");
  assert.equal(teacher.blocks, undefined);
  assert.equal(teacher.groups.find((g) => g.id === 2).temporary, true);
  const roster = teacher.students.filter((s) => s.ids.includes(2));
  assert.ok(roster.length > 0 && roster.every((s) => s.phone === undefined));
  await api(
    {
      action: "assess",
      g: 2,
      title: "Test A1",
      scores: { [roster[0].id]: 15 },
    },
    400,
    "Professeur",
  );
  await api(
    {
      action: "roll",
      g: 2,
      marks: Object.fromEntries(roster.map((s) => [s.id, "P"])),
      version: 0,
    },
    200,
    "Professeur",
  );
  await api({ ...cover, teacher: -3, previous: -1 }, 400);
  assert.equal((await api()).lessons[0].assigned, -1);
  await api({
    action: "contract",
    teacher: -1,
    month: "2026-12",
    kind: "Horaire",
    rate: 120,
    version: 0,
    from: null,
  });
  await api(
    {
      action: "teach",
      date: day,
      g: 2,
      month: "2026-12",
      teacher: -2,
      duration: 45,
    },
    400,
  );
  const taught = await api({
    action: "teach",
    date: day,
    g: 2,
    month: "2026-12",
    teacher: -1,
    duration: 45,
  });
  assert.equal(taught.statements.find((s) => s.teacher === -1).earned, 90);
  day = addDays(day, 1);
  assert.ok(
    !(await api(null, 200, "Professeur")).groups.some((g) => g.id === 2),
  );
  await api({
    ...cover,
    date: day,
    g: 1,
    time: "09:00",
    previous: -1,
    teacher: -3,
  });
  await api(
    {
      action: "roll",
      g: 1,
      version: 0,
      marks: Object.fromEntries(
        d.students.filter((s) => s.ids.includes(1)).map((s) => [s.id, "P"]),
      ),
    },
    400,
    "Professeur",
  );
});
test("Planning mobile — availability, leave, cover and printable week", async (t) => {
  const { url } = await stockPilot(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 375, height: 812 } });
  p.setDefaultTimeout(4500);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.goto(url);
  await click("Planning");
  await p.getByText(/^Disponibilités ·/).click();
  await p.getByText(/^Salles libres/).waitFor();
  await click("Remplacer");
  await p.locator("dialog select").selectOption("-3");
  await click("Enregistrer");
  await p.getByText("Remplacement enregistré").waitFor();
  await click("+ Indisponibilité");
  await p.locator("dialog [name=teacher]").selectOption("-1");
  await p.getByLabel("Journée entière").uncheck();
  await p.locator("dialog [name=time]").fill("09:00");
  await p.locator("dialog [name=until]").fill("10:00");
  await click("Enregistrer");
  await p.getByText("Indisponibilité enregistrée").waitFor();
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await click("Planning hebdomadaire");
  await p.locator("dialog select").selectOption("t-3");
  assert.match(
    await p.locator(".weekPrint").innerText(),
    /Ayoub Fassi \(rempl\.\)/,
  );
  await p.emulateMedia({ media: "print" });
  assert.ok(await p.locator(".weekPrint").isVisible());
  assert.ok(!(await p.locator("main").isVisible()));
  assert.ok((await p.pdf({ format: "A4" })).length > 5000);
});

test("Mobile launcher — private interface detection and certificate cleanup", async () => {
  const { mobileServer, endpoint } = await import("./mobile.mjs");
  const { existsSync, writeFileSync } = await import("node:fs");
  const status = {
    BackendState: "Running",
    Self: { DNSName: "edu.private.ts.net.", TailscaleIPs: ["100.70.30.2"] },
  };
  assert.throws(() =>
    endpoint({
      ...status,
      Self: { ...status.Self, TailscaleIPs: ["192.168.1.2"] },
    }),
  );
  assert.throws(() => endpoint({ ...status, BackendState: "Stopped" }));
  let files, callback;
  await mobileServer(
    (config) => {
      assert.equal(config.origin, "https://edu.private.ts.net:8443");
      assert.equal(config.key.toString(), "test-key");
      return {
        once: (event, cb) => (callback = cb),
        listen: (port, host) => {
          assert.equal(host, "100.70.30.2");
          assert.equal(port, 8443);
        },
      };
    },
    async (args) => {
      if (args[0] === "status") return JSON.stringify(status);
      assert.equal(args.at(-1), "edu.private.ts.net");
      files = args.slice(1, 3).map((x) => x.split("=")[1]);
      writeFileSync(files[0], "test-cert");
      writeFileSync(files[1], "test-key");
    },
  );
  callback();
  assert.ok(files.every((x) => !existsSync(x)));
});

test("Mobile invitations — expiry, cancellation and issuer logout", async (t) => {
  const { office } = await import("./staff.mjs");
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const account = office(
    db,
    (sql, ...params) => db.prepare(sql).all(...params),
    (sql, ...params) => db.prepare(sql).run(...params),
  );
  const { token } = account.login({
    action: "setup",
    centre: "Atlas Mobile",
    name: "Directeur Test",
    login: "direction",
    password: "fictional staff phrase",
  });
  const u = account.user(token);
  const start = () => account.pair(u, { action: "pairStart" }).invite;
  const claim = (invite) =>
    account.pair(null, {
      action: "pairClaim",
      invite,
      device: "Téléphone test",
    });
  const first = start();
  account.pair(u, { action: "pairCancel", invite: first });
  assert.throws(() => claim(first), /expirée/);
  const second = start();
  const original = Date.now();
  t.mock.method(Date, "now", () => original + 121000);
  assert.throws(() => claim(second), /expirée/);
  const third = start();
  const { claim: id } = claim(third);
  account.logout(token);
  assert.throws(
    () =>
      account.pair(null, { action: "pairCollect", invite: third, claim: id }),
    /expirée/,
  );
});

test("Documents — immutable identity, split receipts, permissions and numbering", async (t) => {
  const { api } = await stockPilot(t);
  const { invoiceSource, agreementSource, brand, docNumber } = await import(
    "./document-data.mjs"
  );
  const identity = {
    action: "identity",
    edition: 0,
    legal: "Atlas SARL",
    address: "Atlas Rabat",
    ice: "001234567890123",
    fiscal: "00123",
    tp: "456",
    terms: "Conditions de test",
  };
  await api(identity, 400, "Secrétariat");
  await api({ ...identity, ice: "22" }, 400);
  await api(identity);
  await api(identity, 400);
  const partial = await api({ action: "pay", s: 1, amount: 100 });
  assert.equal(invoiceSource(partial, partial.paymentReceipt), null);
  const full = await api({ action: "pay", s: 1, amount: 150 });
  const source = invoiceSource(full, partial.paymentReceipt);
  assert.equal(source.payments.length, 2);
  const invoice = {
    action: "invoice",
    edition: 1,
    ref: partial.paymentReceipt,
    confirm: true,
    snapshot: JSON.stringify(source),
    buyer: "Client test",
    address: "Rabat test",
    vat: 2000,
    tax: "Mention test",
  };
  await api(invoice, 400, "Secrétariat");
  await api({ ...invoice, vat: 26000 }, 400);
  const issued = await api(invoice);
  assert.equal(docNumber(issued.issued[0]), "FAC-000001");
  assert.equal(issued.issued[0].amount, 250);
  await api({ ...invoice, ref: full.paymentReceipt }, 400);
  const info = agreementSource(issued, 1);
  const agreement = {
    action: "agreement",
    edition: 1,
    ref: 1,
    snapshot: JSON.stringify(info),
    confirm: true,
  };
  await api({ ...agreement, snapshot: "stale" }, 400);
  const signed = await api(agreement, 200, "Secrétariat");
  assert.equal(docNumber(signed.issued[0]), "INS-000001");
  await api(agreement, 400);
  const later = await api({
    ...identity,
    edition: 1,
    legal: "Nouvelle adresse",
  });
  assert.equal(
    brand(later, "edition", later.issued[0].edition).legal,
    identity.legal,
  );
  assert.equal(
    brand(later, "receipt", full.paymentReceipt).legal,
    identity.legal,
  );
  assert.equal(
    brand(later, "receipt", full.paymentReceipt + 1).legal,
    "Nouvelle adresse",
  );
  assert.equal((await api(null, 200, "Professeur")).issued, undefined);
  assert.deepEqual(later.bills, full.bills);
});
test("Documents mobile — issue, Arabic reprint and PDF", async (t) => {
  const { api, url } = await stockPilot(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 375, height: 812 } });
  p.setDefaultTimeout(5000);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const fill = (k, v) => p.locator('dialog [name="' + k + '"]').fill(v);
  await p.goto(url);
  await click("Paiements");
  await click("Documents");
  await click("Identité du centre");
  await p.locator("dialog input[type=file]").setInputFiles({
    name: "test.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      await p.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = 64;
        canvas.height = 32;
        canvas.getContext("2d").fillRect(0, 0, 64, 32);
        return canvas.toDataURL().split(",")[1];
      }),
      "base64",
    ),
  });
  await p.locator(".letterhead img").waitFor();
  for (const [k, v] of Object.entries({
    legal: "Atlas Formation",
    address: "Rabat Maroc",
    ice: "000000000000001",
    fiscal: "1122",
    tp: "3366",
    terms: "Conditions de cours",
  }))
    await fill(k, v);
  await click("Enregistrer");
  await p.getByText("Identité enregistrée").waitFor();
  const paid = await api({ action: "pay", s: 1, amount: 250 });
  await p.reload();
  await click("Paiements");
  await click("Documents");
  await p
    .getByText("Reçu n° " + String(paid.paymentReceipt).padStart(4, "0"), {
      exact: true,
    })
    .first()
    .click();
  assert.ok(
    await p
      .locator(".receipt .letterhead img")
      .evaluate((img) => img.naturalWidth > 0),
  );
  await click("Créer une facture");
  await fill("address", "Rabat test");
  await fill("vat", "0");
  await fill("tax", "Test de validation");
  await p.locator("dialog input[type=checkbox]").check();
  await click("Émettre et afficher");
  await p.locator(".paper").waitFor();
  assert.match(await p.locator(".paper").innerText(), /FAC-000001/);
  await click("Fermer");
  await click("العربية");
  await p.getByText("FAC-000001", { exact: true }).click();
  assert.match(await p.locator(".paper").innerText(), /فاتورة/);
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.emulateMedia({ media: "print" });
  assert.ok(await p.locator(".paper").isVisible());
  assert.ok((await p.pdf({ format: "A4" })).length > 5000);

  await p.emulateMedia({ media: "screen" });
  await click("إغلاق");
  await click("Français");
  await click("Élèves");
  await p.getByPlaceholder("Nom ou téléphone").fill("Sara Amrani");
  await p
    .locator("button.dossier")
    .filter({ hasText: "Sara Amrani" })
    .first()
    .click();
  await click("Contrat d’inscription");
  await p.locator("dialog input[type=checkbox]").check();
  await click("Émettre et afficher");
  await p.locator(".paper").waitFor();
  assert.match(await p.locator(".paper").innerText(), /INS-000001/);
  assert.match(await p.locator(".paper").innerText(), /Conditions de cours/);
});

test("Branches — staff isolation, transfers, reporting and restore", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "edu-sites-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, "centre.sqlite");
  let day = "2026-12-26";
  let srv;
  async function start(path) {
    srv = app(path, { clock: () => day }).listen(0, "127.0.0.1");
    await new Promise((resolve) => srv.once("listening", resolve));
  }
  await start(file);
  t.after(() => srv.close());
  let token;
  async function api(b, branch, status = 200, auth = token) {
    const headers = { "Content-Type": "application/json" };
    if (branch !== undefined) headers["X-EduMate-Site"] = branch;
    if (auth) headers.Authorization = auth;
    const res = await fetch("http://127.0.0.1:" + srv.address().port + "/api", {
      method: b ? "POST" : "GET",
      headers,
      body: b ? JSON.stringify({ day, ...b }) : undefined,
    });
    const txt = await res.text();
    assert.equal(res.status, status, txt.slice(0, 175));
    if (res.ok) return JSON.parse(txt);
  }
  const password = "fictional branch account";
  token = (
    await api({
      action: "setup",
      centre: "Centre Nord",
      login: "direction",
      name: "Directeur Test",
      password,
    })
  ).token;
  const site = await api({ action: "createSite", name: "Centre Sud" });
  assert.equal(site.branches.length, 2);
  await api({ action: "createSite", name: "centre sud" }, 0, 400);
  const prof = {
    action: "staff",
    role: "Professeur",
    name: "Ali Atlas",
    login: "ali1",
    password,
  };
  const a = await api(prof, 0);
  const b = await api({ ...prof, name: "Maha Atlas", login: "maha2" }, 1);
  assert.notEqual(a.scope, b.scope);
  assert.equal(b.team.length, 1);
  assert.equal(b.team[0].name, "Maha Atlas");
  const group = {
    action: "group",
    title: "Maths",
    level: "Bac",
    room: "A1",
    time: "10:00",
    fee: 300,
    teacher: a.team[0].id,
  };
  await api(group, 1, 400);
  await api(group, 0);
  await api({ ...group, teacher: b.team[0].id, capacity: 1, fee: 350 }, 1);
  await api(
    {
      action: "staff",
      role: "Secrétariat",
      name: "Bureau Sud",
      login: "sud",
      password,
    },
    1,
  );
  const desk = (await api({ action: "login", login: "sud", password })).token;
  const teacher = (await api({ action: "login", login: "maha2", password }))
    .token;
  const local = await api(null, undefined, 200, desk);
  assert.equal(local.centre, "Centre Sud");
  assert.equal(local.branches, undefined);
  assert.equal(
    (await api(null, undefined, 200, teacher)).groups[0].teacher,
    "Maha Atlas",
  );
  await api(null, 0, 400, desk);
  await api(null, 0, 400, teacher);
  await api({ action: "createSite", name: "Autre site" }, 1, 400, desk);
  const report = { action: "siteReport", month: "2026-12" };
  await api(report, 1, 400, desk);
  const add = {
    action: "add",
    name: "Nadia Sud",
    phone: "0612345678",
    guardian: "Parent test",
    ids: [1],
  };
  const source = await api(add, 0);
  const enrolled = source.students[0];
  assert.equal((await api(null, 1)).students.length, 0);
  await api(
    { action: "pay", s: enrolled.id, token: "site-receipt-1", amount: 100 },
    0,
  );
  await api(
    {
      action: "expense",
      category: "Loyer",
      label: "Location site",
      amount: 40,
      token: "expense-branch-test",
    },
    1,
  );
  const transfer = {
    action: "transferSite",
    destination: 1,
    s: enrolled.id,
    revision: enrolled.revision,
    fee: 350,
    confirm: true,
    g: 1,
  };
  await api(transfer, 1, 400, desk);
  await api({ ...transfer, fee: 300 }, 0, 400);
  const moved = await api(transfer, 0);
  assert.ok(moved.students[0].archived);
  assert.equal(moved.students[0].outstanding, 200);
  const next = await api(null, 1);
  assert.equal(next.students[0].name, add.name);
  assert.equal(next.students[0].fee, 0);
  assert.notEqual(next.students[0].card, enrolled.card);
  assert.equal(next.payments.length, 0);
  assert.equal(next.students[0].contact.allowed, false);
  await api(transfer, 0, 400);
  const other = await api({ ...add, name: "Test Deux", phone: "" }, 0);
  await api({ ...transfer, s: other.students.at(-1).id }, 0, 400);
  assert.ok(!(await api(null, 0)).students.at(-1).archived);
  const summary = await api(report, 1);
  assert.deepEqual(
    summary.rows.map((x) => [x.income, x.spent, x.active]),
    [
      [100, 0, 1],
      [0, 40, 1],
    ],
  );
  assert.equal(summary.history.length, 1);
  day = "2027-01-01";
  assert.equal((await api(null, 1)).students[0].fee, 350);
  await new Promise((r) => srv.close(r));
  const copy = join(root, "recovered.sqlite");
  snapshot(file, copy);
  await start(copy);
  token = (await api({ action: "login", login: "direction", password })).token;
  assert.equal((await api(null, 1)).students[0].name, add.name);
  assert.equal((await api(report, 0)).history.length, 1);
});
test("Branches mobile — create a site, switch and compare", async (t) => {
  const { url } = await stockPilot(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 375, height: 812 } });
  p.setDefaultTimeout(5500);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.goto(url);
  await click("Sites et bilan");
  await click("Nouveau site");
  await p.locator("dialog [name=name]").fill("Agdal");
  await click("Créer le site");
  await click("Ouvrir");
  await p.waitForFunction(
    () => document.querySelector(".siteBar select")?.value === "1",
  );
  await click("Sites et bilan");
  await click("Comparer les sites");
  await p.getByText("Exporter le bilan des sites").waitFor();
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await click("Fermer");
  await p.getByLabel("Site actif").selectOption("0");
  await p.waitForFunction(
    () => document.querySelector(".siteBar select")?.value === "0",
  );
});

test("Productivity — mobile class shortcut, phone lookup, receipt and teacher scope", async (t) => {
  const { url, api } = await stockPilot(t);
  const d = await api({
    action: "add",
    name: "Naïma Zerktouni",
    ids: [2],
    phone: "0612345897",
  });
  const student = d.students.find((s) => s.name === "Naïma Zerktouni");
  const group = d.groups.find((g) => g.id === 2);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 375, height: 812 } });
  p.setDefaultTimeout(4000);
  await p.goto(url);
  const trigger = p.getByRole("button", { name: "Recherche rapide" });
  await trigger.waitFor();
  const input = p.locator(".quickSearch input");
  const results = p.locator(".quickResults");
  const key = (k) => p.keyboard.press(k);
  await key("Control+k");
  await input.waitFor();
  await p.keyboard.type(group.title.normalize("NFD").replace(/\p{M}/gu, ""));
  await results
    .getByText(/Inscrire dans ce groupe/)
    .first()
    .click();
  assert.match(
    await p.locator(".choice:has(input:checked)").innerText(),
    new RegExp(group.title),
  );
  await key("Escape");
  await trigger.click();
  await input.fill("+212 612 34 58 97");
  assert.match(await results.innerText(), /Naïma Zerktouni/);
  assert.ok(
    await p.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        document.querySelector("dialog").scrollWidth <=
          document.querySelector("dialog").clientWidth,
    ),
  );
  await key("ArrowDown");
  await key("ArrowDown");
  await key("Enter");
  assert.equal(
    await p.locator("dialog select").first().inputValue(),
    String(student.id),
  );
  await p.locator("dialog [name=amount]").fill("15");
  await key("Control+k");
  await p.locator("dialog form button.primary").click();
  await p.locator(".receipt").waitFor();
  assert.match(await p.locator(".receipt").innerText(), /Naïma Zerktouni/);
  assert.equal(
    (await api()).students.find((s) => s.id === student.id).outstanding,
    student.outstanding - 15,
  );
  await key("Escape");
  await p.getByLabel("Profil de démonstration").selectOption("Professeur");
  await p.locator(".rollShortcut").click();
  await p.locator("dialog h2").waitFor();
  await key("Escape");
  await trigger.click();
  assert.doesNotMatch(
    await results.innerText(),
    /Encaisser|Stock|Échéances|Réception/,
  );
  await input.fill("naima zerktouni");
  assert.doesNotMatch(await results.innerText(), /Zerktouni|Reçu/);
  await input.fill("mathematiques");
  assert.match(await results.innerText(), /Appel/);
  await key("Enter");
  await p.locator("dialog h2").getByText("Mathématiques").waitFor();
});

test("Family portal — one student, group notices, grades, attendance, reversals and revocation", async (t) => {
  const { url, api } = await stockPilot(t);
  const d = await api();
  const s = d.students.find((x) => x.id === 1);
  const roster = d.students.filter((x) => x.ids.includes(1));
  const other = roster.find((x) => x.id !== 1);
  await api({
    scope: d.scope,
    action: "roll",
    g: 1,
    version: 0,
    marks: Object.fromEntries(
      roster.map((x) => [x.id, x.id === 1 ? "A" : "P"]),
    ),
  });
  await api({
    action: "follow",
    g: 1,
    s: 1,
    date: d.day,
    note: "Confidential staff note",
  });
  await api({
    action: "assess",
    title: "Devoir",
    g: 1,
    scores: { 1: 0, [other.id]: 19 },
  });
  await api({ action: "closure", date: "2026-12-27", closed: true });
  const paid = await api({ action: "pay", s: 1, amount: 33 });
  for (const g of [1, 2, null])
    await api({
      action: "familyPublish",
      body: "Annonce " + g,
      g,
      untilDay: "2026-12-31",
    });
  const payload = {
    action: "familyInvite",
    s: 1,
    revision: s.revision,
    audience: "Parent",
  };
  for (const role of ["Professeur", "Secrétariat"])
    await api(payload, 400, role);
  const { invite, access } = await api(payload);
  async function family(token, action, status = 200, branch = 0) {
    const r = await fetch(url + "/family", {
      method: "POST",
      headers: { Authorization: token, "Content-Type": "application/json" },
      body: JSON.stringify({ action, branch }),
    });
    assert.equal(r.status, status);
    return r.json();
  }
  const { device } = await family(invite, "activate");
  await family(invite, "activate", 401);
  const view = await family(device, "view");
  assert.equal(view.name, s.name);
  assert.deepEqual(
    view.grades.map((x) => x.value),
    [0],
  );
  assert.deepEqual(
    view.attendance.map((x) => x.value),
    ["A"],
  );
  assert.deepEqual(
    view.news.map((x) => x.body),
    ["Annonce null", "Annonce 1"],
  );
  assert.ok(view.agenda.some((x) => x.date === "2026-12-27" && x.cancelled));
  assert.ok(!JSON.stringify(view).includes("Confidential staff note"));
  assert.ok(!JSON.stringify(view).includes(other.name));
  assert.deepEqual(
    view.receipts.map((x) => x.amount),
    [33],
  );
  assert.equal(view.bills[0].remaining, s.outstanding - 33);
  await api({
    action: "cancel",
    id: paid.payments[0].id,
    reason: "Correction",
  });
  assert.equal((await family(device, "view")).receipts.length, 0);
  await api({ action: "createSite", name: "Rabat Centre" });
  await family(device, "view", 401, 1);
  await api({ action: "familyRevoke", id: access[0].id });
  await family(device, "view", 401);
});
test("Family portal — director QR, mobile activation, remembered access, RTL and logout", async (t) => {
  const { url, api } = await stockPilot(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 375, height: 812 } });
  p.setDefaultTimeout(4500);
  await p.goto(url);
  const click = async (page, name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click(p, "Centre");
  await click(p, "Espace familles");
  await click(p, "Annonces");
  await p.locator("[name=body]").fill("Réunion samedi");
  await click(p, "Publier");
  await p.locator("dialog .row").getByText("Réunion samedi").waitFor();
  await click(p, "Accès");
  await p.locator("dialog select").first().selectOption("1");
  await click(p, "Créer une invitation");
  await p.locator(".familyQR canvas").waitFor();
  const link = await p.getByLabel("Lien familial").inputValue();
  const phone = await browser.newPage({
    viewport: { width: 360, height: 780 },
  });
  phone.setDefaultTimeout(4500);
  await phone.goto(link);
  await phone.locator("[name=remember]").check();
  await click(phone, "Activer mon accès");
  await phone.locator(".familyHero").waitFor();
  assert.ok(!phone.url().includes("#"));
  await phone.reload();
  await phone.getByText("Réunion samedi").waitFor();
  await click(phone, "Paiements");
  await phone.getByText("Échéances", { exact: true }).waitFor();
  await phone.locator(".language").click();
  assert.equal(await phone.evaluate(() => document.dir), "rtl");
  assert.ok(
    await phone.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await phone.locator(".language").click();
  const loggedOut = phone.waitForResponse(
    (r) =>
      r.url() === url + "/family" &&
      r.request().postDataJSON().action === "logout",
  );
  await click(phone, "Déconnexion");
  await phone.getByText("Demandez une invitation au centre.").waitFor();
  await loggedOut;
  assert.equal((await api({ action: "familyList" })).access.length, 0);
});

test("Operations — advance window, consent, cadence, closing days and per-site rules", async (t) => {
  let day = "2026-12-08";
  const { api, url } = await stockPilot(t, () => day);
  const d = await api({
    action: "add",
    ids: [1, 2],
    name: "Imane Atlas",
    phone: "0612345678",
  });
  const s = d.students.at(-1).id;
  const msg = (d, kind) => d.messages.find((m) => m.s === s && m.kind === kind);
  const rules = {
    action: "reminders",
    revision: 0,
    advance: 2,
    cadence: 5,
    upcoming: true,
    expiryDays: 7,
  };
  assert.equal(msg(d, "balance").pending, false);
  assert.equal(msg(d, "upcoming"), undefined);
  await api(rules, 400, "Secrétariat");
  await api(rules, 400, "Professeur");
  await api({ ...rules, cadence: -1 }, 400);
  const enabled = await api(rules);
  await api(rules, 400);
  assert.equal(msg(enabled, "balance").pending, true);
  assert.equal(msg(enabled, "balance").ready, false);
  assert.deepEqual(
    msg(enabled, "upcoming").info.lessons.map((l) => l.time),
    ["09:00", "11:00"],
  );
  const contact = {
    action: "contact",
    s,
    profile: 0,
    revision: 0,
    lang: "ma",
    allowed: true,
  };
  const allowed = await api(contact);
  assert.ok(msg(allowed, "upcoming").ready);
  const bill = {
    ...contact,
    action: "messageSent",
    revision: 1,
    signature: msg(allowed, "balance").signature,
  };
  const sent = await api(bill);
  assert.equal(sent.sentToday, 1);
  assert.equal(msg(sent, "balance").pending, false);
  const changed = await api({
    action: "lesson",
    date: "2026-12-09",
    target: "2026-12-09",
    g: 2,
    time: "12:30",
    room: "02",
  });
  assert.equal(msg(changed, "upcoming").info.lessons.length, 1);
  assert.ok(msg(changed, "change"));
  await api({ ...bill, signature: msg(allowed, "upcoming").signature }, 400);
  const closed = await api({
    action: "closure",
    date: "2026-12-09",
    closed: true,
  });
  assert.equal(msg(closed, "upcoming"), undefined);
  assert.ok(msg(closed, "closure"));
  day = "2026-12-12";
  assert.equal(msg(await api(), "balance").pending, false);
  day = "2026-12-13";
  assert.ok(msg(await api(), "balance").ready);
  await api(bill);
  day = "2026-12-20";
  assert.equal(
    msg(await api({ ...rules, revision: 1, cadence: 0 }), "balance").pending,
    false,
  );
  assert.equal(
    msg(await api({ action: "pay", s, amount: 550 }), "balance"),
    undefined,
  );
  await api({ action: "createSite", name: "Agdal" });
  const branch = await (
    await fetch(url + "/api", { headers: { "X-EduMate-Site": "1" } })
  ).json();
  assert.equal(branch.reminders.upcoming, false);
  assert.equal(branch.reminders.revision, 0);
});

test("Operations — pack expiry window, renewal, reversal and mobile director report", async (t) => {
  const { api, url } = await stockPilot(t);
  await api({ action: "offer", g: 1, revision: 0, quantity: 5, price: 120 });
  const d = await api({
    action: "add",
    name: "Rania Atlas",
    phone: "0612345678",
    ids: [1],
  });
  const s = d.students.at(-1).id;
  const sale = {
    action: "pack",
    s,
    g: 1,
    revision: 1,
    quantity: 5,
    amount: 120,
    account: null,
    bought: 0,
  };
  const bought = await api(sale);
  const account = bought.balances[0].id;
  const deadline = {
    action: "packDeadline",
    s,
    account,
    payment: bought.packReceipt,
    revision: 0,
    deadline: "2027-01-03",
  };
  const expiry = (d) =>
    d.messages.find((m) => m.kind === "expiry" && m.s === s);
  await api(deadline, 400, "Professeur");
  assert.equal(expiry(await api(deadline)), undefined);
  await api(deadline, 400);
  const due = await api({ ...deadline, revision: 1, deadline: "2027-01-02" });
  assert.equal(expiry(due).date, "2027-01-02");
  const renewal = await api({ ...sale, account, bought: 5 });
  assert.equal(expiry(renewal), undefined);
  await api({ ...deadline, revision: 2 }, 400);
  const reversed = await api({
    action: "cancel",
    id: renewal.packReceipt,
    reason: "Correction",
  });
  assert.ok(expiry(reversed));
  assert.equal(reversed.balances[0].left, 5);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 360, height: 780 } });
  p.setDefaultTimeout(4500);
  const click = (name) =>
    p
      .getByRole("button", { name, exact: typeof name === "string" })
      .first()
      .click();
  await p.goto(url);
  await click("Bilan du jour");
  assert.match(await p.locator(".dailyReport").innerText(), /120 DH/);
  assert.ok(
    await p.locator("dialog").evaluate((x) => x.scrollWidth <= x.clientWidth),
  );
  await p.keyboard.press("Escape");
  await click(/^Messages/);
  await click("Règles de rappel");
  await p.locator("[name=upcoming]").check();
  await click("Enregistrer");
  await p.getByText("Rappels de demain activés", { exact: false }).waitFor();
  await p.getByLabel("Destinataire").fill("Rania");
  await p.getByLabel("Type de message").selectOption("upcoming");
  await click(/Rania Atlas/);
  await click("Confirmer l’accord");
  await p.getByText("Préférences enregistrées").waitFor();
  await click(/Rania Atlas/);
  assert.match(
    await p.locator("dialog textarea").inputValue(),
    /09:00.*Mathématiques.*Salle 01/,
  );
  await p.locator("dialog select").selectOption("ma");
  assert.match(await p.locator("dialog textarea").inputValue(), /غدا/);
  await p.keyboard.press("Escape");
  await p.getByLabel("Type de message").selectOption("ready");
  assert.equal(await p.locator(".desk button.row").count(), 2);
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
});

test("Workspace — scoped refresh validation, date rollover and updated records", async (t) => {
  let day = "2026-12-26";
  const { url, api } = await stockPilot(t, () => day);
  const read = (etag, role = "Direction", branch = 0) =>
    fetch(url + "/api?role=" + encodeURIComponent(role), {
      headers: {
        "X-EduMate-Site": String(branch),
        ...(etag ? { "If-None-Match": etag } : {}),
      },
    });
  await api({ action: "createSite", name: "Agdal" });
  const first = await read();
  const tag = first.headers.get("etag");
  assert.ok(tag);
  await first.json();
  const check = await read(tag);
  assert.equal(check.status, 304);
  assert.equal(await check.text(), "");
  assert.equal((await read(tag, "Direction", 1)).status, 200);
  assert.equal((await read(tag, "Professeur")).status, 200);
  day = "2026-12-27";
  const tomorrow = await read(tag);
  assert.equal((await tomorrow.json()).day, day);
  const updatedTag = tomorrow.headers.get("etag");
  await api({ action: "add", name: "Test Delta", ids: [1], phone: "" });
  const changed = await read(updatedTag);
  assert.equal((await changed.json()).students.at(-1).name, "Test Delta");
});

test("Workspace — identity, role tours, shortcuts and mobile paging", async (t) => {
  const { url, api } = await stockPilot(t);
  const logo =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO6+hGQAAAAASUVORK5CYII=";
  const legal = "Atlas Rabat";
  await api({
    action: "identity",
    edition: 0,
    legal,
    address: "Rabat",
    terms: "Private test",
    logo,
  });
  const staff = await api(null, 200, "Professeur");
  assert.deepEqual(staff.branding, { legal, logo });
  assert.equal(staff.identities, undefined);
  const { invite } = await api({
    action: "familyInvite",
    s: 1,
    revision: 0,
    audience: "Parent",
  });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 1280, height: 850 } });
  p.setDefaultTimeout(4500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.goto(url);
  await p.locator(".school img").waitFor();
  assert.match(await p.locator(".school").innerText(), /Atlas Rabat/);
  await click("Caisse du jour");
  await p.getByText("Espèces aujourd’hui").waitFor();
  await click("Versements");
  await click("Caisse du jour");
  await p.getByText("Espèces aujourd’hui").waitFor();
  await click("Élèves");
  assert.equal(await p.locator(".dossier").count(), 60);
  await click("Page suivante");
  assert.equal(await p.locator(".dossier").count(), 4);
  await p.getByPlaceholder("Nom ou téléphone").fill("#64");
  assert.equal(await p.locator(".dossier").count(), 1);
  await p.setViewportSize({ width: 360, height: 810 });
  await click("Accueil");
  await click("Visite guidée");
  await p.locator(".desk .scanBox").waitFor();
  for (let i = 0; i < 4; i++) {
    await click("Suivant");
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  await click("Logo et identité");
  await p.locator("dialog [name=legal]").waitFor();
  await p.keyboard.press("Escape");
  await click("Terminer");
  await p.getByLabel("Profil de démonstration").selectOption("Secrétariat");
  await click("Visite guidée");
  await click("Suivant");
  await p.getByText("Convertir un prospect").waitFor();
  await p.getByLabel("Profil de démonstration").selectOption("Professeur");
  await click("العربية");
  await click("جولة تعريفية");
  await click("التالي");
  await p.locator(".teaching .tabs .active").getByText("النقط").waitFor();
  await click("التالي");
  await p.locator(".teaching .tabs .active").getByText("الأجور").waitFor();
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.goto(url + "/?famille#0." + invite);
  await p.locator("form button.primary").click();
  await p.locator(".familyHome .centreLogo").waitFor();
  assert.equal(
    await p.locator(".familyHome .centreLogo").getAttribute("src"),
    logo,
  );
  assert.deepEqual(errors, []);
});

test("School — periods, exams, marks, family isolation and class changes", async (t) => {
  const { weightedAverage, inPeriod, studentResults } = await import(
    "./results.mjs"
  );
  let day = "2026-12-26";
  const { url, api } = await stockPilot(t, () => day);
  const year = {
    action: "schoolYear",
    label: "2026 / 2027",
    start: "2026-09-01",
    split: "2026-12-27",
    end: "2027-08-31",
  };
  await api(year, 400, "Secrétariat");
  await api({ ...year, split: "2026-08-31" }, 400);
  await api(year);
  await api({ ...year, label: "Overlap" }, 400);
  await api({ action: "assess", g: 1, title: "Oral", scores: { 1: 0, 6: 10 } });
  const exam = {
    action: "exam",
    g: 1,
    title: "Écrit",
    weight: 3,
    date: "2026-12-27",
  };
  await api(exam, 400, "Secrétariat");
  await api({ ...exam, g: 2 }, 400, "Professeur");
  const plan = await api(exam, 200, "Professeur");
  const id = plan.grades[0].id;
  await api(exam, 400);
  await api({ action: "closure", date: exam.date, closed: true }, 400);
  const mark = {
    action: "assess",
    id,
    g: 1,
    title: "Écrit",
    scores: { 1: 16, 6: 20 },
    version: 1,
  };
  await api(mark, 400);
  const { invite } = await api({
    action: "familyInvite",
    s: 1,
    revision: 0,
    audience: "Parent",
  });
  async function family(action, key) {
    const r = await fetch(url + "/family", {
      method: "POST",
      headers: { Authorization: key, "Content-Type": "application/json" },
      body: JSON.stringify({ action, branch: 0 }),
    });
    assert.equal(r.status, 200);
    return r.json();
  }
  const { device } = await family("activate", invite);
  assert.ok(
    (await family("view", device)).agenda.some((x) => x.exam === "Écrit"),
  );
  day = exam.date;
  await api({ ...mark, weight: 0 }, 400);
  const d = await api(mark, 200, "Professeur");
  const results = studentResults(d, 1);
  assert.equal(weightedAverage(results), 12);
  assert.equal(
    weightedAverage(results.filter((x) => inPeriod(x.day, year, 1))),
    0,
  );
  assert.equal(
    weightedAverage(results.filter((x) => inPeriod(x.day, year, 2))),
    16,
  );
  assert.equal(weightedAverage(studentResults(d, 11)), null);
  const child = await family("view", device);
  assert.equal(weightedAverage(child.grades), 12);
  assert.equal(child.grades.length, 2);
  await api({ action: "cancelExam", id, g: 1, version: 2 }, 400);
  const next = await api({ ...exam, date: "2026-12-28" });
  const cancelled = next.grades[0].id;
  await api({ action: "cancelExam", id: cancelled, g: 1, version: 1 });
  await api({ action: "closure", date: "2026-12-28", closed: true });
  await api({ ...exam, date: "2026-12-28" }, 400);
  await api({ action: "createSite", name: "Agdal" });
  const other = await (
    await fetch(url + "/api", { headers: { "X-EduMate-Site": "1" } })
  ).json();
  assert.deepEqual(other.years, []);
});

test("School — atomic promotion, fees and academic history", async (t) => {
  let day = "2026-12-26";
  const { api } = await stockPilot(t, () => day);
  await api({
    action: "schoolYear",
    label: "2026",
    start: "2026-01-01",
    split: "2026-07-01",
    end: "2026-12-31",
  });
  await api({
    action: "schoolYear",
    label: "2027",
    start: "2027-01-01",
    split: "2027-07-01",
    end: "2027-12-31",
  });
  await api({
    action: "assess",
    g: 1,
    title: "Examen",
    weight: 2,
    scores: { 1: 15 },
  });
  const batch = {
    action: "promote",
    yearId: 2,
    previousId: 1,
    origin: 1,
    destination: 2,
    fee: 300,
    confirm: true,
    rows: [
      { s: 1, revision: 0 },
      { s: 6, revision: 0 },
    ],
  };
  await api(batch, 400);
  day = "2027-01-01";
  await api(batch, 400, "Secrétariat");
  await api({ ...batch, fee: 301 }, 400);
  await api({ ...batch, rows: [batch.rows[0], { s: 6, revision: 2 }] }, 400);
  const before = await api();
  assert.deepEqual(before.students[0].ids, [1]);
  assert.equal(before.promotions.length, 0);
  const after = await api(batch);
  assert.equal(after.promotions.length, 2);
  assert.deepEqual(after.students[0].ids, [2]);
  assert.equal(after.students[0].fee, 300);
  assert.equal(
    after.bills.find((b) => b.s === 1 && b.month === "2026-12").fee,
    250,
  );
  assert.equal(after.grades[0].scores[1], 15);
  assert.equal((await api(null, 200, "Professeur")).promotions, undefined);
  await api(batch, 400);
  await api({ action: "pay", s: 11, month: "2027-01", amount: 10 });
  await api({ ...batch, rows: [{ s: 11, revision: 0 }] }, 400);
});

test("School mobile — create year, schedule, grade and print report", async (t) => {
  const { url } = await stockPilot(t);
  const b = await chromium.launch();
  t.after(() => b.close());
  const p = await b.newPage({ viewport: { width: 360, height: 780 } });
  p.setDefaultTimeout(4500);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.goto(url);
  await click("Suivi");
  await click("Notes");
  await click("Ajouter une année");
  await click("Créer l’année");
  await p.getByText("Année créée").waitFor();
  await click("Planifier un examen");
  await p.locator("dialog [name=title]").fill("Composition");
  await p.locator("dialog [name=weight]").fill("2");
  await click("Planifier");
  await p.locator(".examLine .row").first().click();
  await p.locator(".grade").first().fill("16");
  await click("Enregistrer");
  await p.getByText("Notes enregistrées").waitFor();
  await click("Bulletins");
  await p.locator("dialog select").first().selectOption("1");
  await p.getByLabel("Année scolaire", { exact: true }).selectOption("1");
  await p.getByLabel("Semestre", { exact: true }).selectOption("1");
  assert.match(await p.locator(".reportCard").innerText(), /16 \/ 20/);
  assert.ok(
    await p
      .locator("dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await p.emulateMedia({ media: "print" });
  assert.ok(await p.locator(".reportCard").isVisible());
  assert.ok(!(await p.locator(".resultFilters").isVisible()));
  assert.ok((await p.pdf({ format: "A4" })).length > 5000);
});

test("School — existing assessment migration and restart retain grades", async (t) => {
  const dir = mkdtempSync(tmpdir() + "/edu-year-");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = dir + "/school.sqlite";
  const db = new DatabaseSync(file);
  db.exec(`
 CREATE TABLE assessments(id INTEGER PRIMARY KEY,day TEXT,g INTEGER,title TEXT,scores TEXT,actor TEXT,version INTEGER DEFAULT 1);
 INSERT INTO assessments VALUES(1,'2026-12-15',1,'Legacy','{"1":13}','Staff',4);`);
  db.close();
  for (let i = 0; i < 2; i++) {
    const srv = app(file, { demo: true, clock: () => "2026-12-26" }).listen(
      0,
      "127.0.0.1",
    );
    await new Promise((done) => srv.once("listening", done));
    try {
      const data = await (
        await fetch("http://127.0.0.1:" + srv.address().port + "/api")
      ).json();
      assert.equal(data.grades[0].weight, 1);
      assert.equal(data.grades[0].scheduled, 0);
      assert.equal(data.grades[0].version, 4);
      assert.equal(data.grades[0].scores[1], 13);
    } finally {
      await new Promise((done) => srv.close(done));
    }
  }
});

test("School mobile — Arabic year transition with no duplicate student", async (t) => {
  let day = "2026-12-26";
  const { url, api } = await stockPilot(t, () => day);
  await api({
    action: "schoolYear",
    label: "2026",
    start: "2026-01-01",
    split: "2026-07-01",
    end: "2026-12-31",
  });
  await api({
    action: "schoolYear",
    label: "2027",
    start: "2027-01-01",
    split: "2027-07-01",
    end: "2027-12-31",
  });
  day = "2027-01-02";
  const b = await chromium.launch();
  t.after(() => b.close());
  const p = await b.newPage({ viewport: { width: 360, height: 760 } });
  p.setDefaultTimeout(4500);
  await p.addInitScript(() => localStorage.setItem("edu:language", "ar"));
  await p.goto(url);
  await p.locator("nav button").nth(5).click();
  await p.locator(".teaching .tabs button").nth(1).click();
  await p.getByRole("button", { name: "إعادة التسجيل الجماعي" }).click();
  await p.locator("dialog select").nth(0).selectOption("1");
  await p.locator("dialog select").nth(1).selectOption("2");
  await p.locator("dialog .scroll input").first().check();
  await p.locator("dialog input[required]").check();
  assert.ok(
    await p
      .locator("dialog")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await p.locator("dialog button.primary").click();
  await p.getByText("تمت إعادة التسجيل").waitFor();
  const data = await api();
  assert.equal(data.students.length, 64);
  assert.equal(data.promotions.length, 1);
  assert.equal(data.promotions[0].destination, 2);
});

test("CRM — campaigns, lost enquiries, consent and stale handoffs", async (t) => {
  const day = "2026-12-15";
  const srv = app(":memory:", { demo: true, clock: () => day }).listen(
    0,
    "127.0.0.1",
  );
  await new Promise((r) => srv.once("listening", r));
  t.after(() => srv.close());
  const url = "http://127.0.0.1:" + srv.address().port;
  async function post(body, status = 200, role = "Secrétariat") {
    const r = await fetch(url + "/api?role=" + encodeURIComponent(role), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, day }),
    });
    const txt = await r.text();
    assert.equal(r.status, status, txt.slice(0, 160));
    if (r.ok) return JSON.parse(txt);
  }
  const lead = {
    action: "lead",
    name: "Salma Exemple",
    phone: "0611111111",
    stage: "Nouveau",
    source: "Facebook",
    campaign: " Rentrée ",
    interest: "Anglais",
    note: "",
    follow: day,
  };
  const check = {
    action: "leadCheck",
    id: 1,
    revision: 1,
    mobile: "212611111111",
  };
  await post({ ...lead, stage: "Sans suite" }, 400);
  await post({ ...lead, waConsent: true, phone: "0511111111" }, 400);
  await post({ ...lead, campaign: "x".repeat(81) }, 400);
  const initial = await post(lead);
  assert.equal(initial.leads[0].campaign, "Rentrée");
  await post(check, 400);
  await post({ ...lead, id: 1, revision: 1, waConsent: true });
  await post(check, 400);
  check.revision = 2;
  await post(check, 400, "Professeur");
  await post({ ...check, mobile: "212622222222" }, 400);
  assert.equal((await post(check)).leadHistory.length, 2);
  const sent = { ...check, action: "leadSent", follow: "2026-12-16" };
  await post({ ...sent, follow: day }, 400);
  const saved = await post(sent);
  assert.equal(saved.leads[0].follow, sent.follow);
  assert.equal(saved.leadHistory[0].stage, "WhatsApp");
  await post(sent, 400);
  await post({ ...sent, revision: 3 }, 400);
  const closed = await post({
    ...lead,
    id: 1,
    revision: 3,
    stage: "Sans suite",
    lossReason: "Tarif",
  });
  assert.equal(closed.leads[0].follow, null);
  assert.equal(closed.leads[0].waConsent, 0);
  const { campaignReport } = await import("./admissions.mjs");
  const r = campaignReport(
    [
      ...closed.leads,
      { ...lead, created: day, campaign: "rentrée", student: 5 },
      { ...lead, created: "2026-11-02", student: 6 },
    ],
    [
      { s: 5, amount: 300 },
      { s: 5, amount: 75, reason: "cancel" },
      { s: 5, productName: "Book", amount: 20 },
      { s: 6, amount: 100 },
    ],
    "2026-12",
  );
  assert.deepEqual(r.campaigns, [
    {
      source: "Facebook",
      campaign: "Rentrée",
      total: 2,
      enrolled: 1,
      paid: 1,
      lost: 1,
      amount: 300,
    },
  ]);
  assert.deepEqual(r.losses, [["Tarif", 1]]);
});
test("CRM mobile — reviewed WhatsApp and Arabic campaign report", async (t) => {
  const srv = app(":memory:", { demo: true }).listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  t.after(() => srv.close());
  const url = "http://127.0.0.1:" + srv.address().port;
  const b = await chromium.launch();
  t.after(() => b.close());
  const p = await b.newPage({ viewport: { width: 375, height: 812 } });
  p.setDefaultTimeout(5000);
  await p.addInitScript(() => {
    window.open = () => ({
      location: {
        replace(v) {
          window.handoff = v;
        },
      },
      close() {},
    });
  });
  await p.goto(url);
  const click = (name) =>
    p
      .getByRole("button", { name, exact: typeof name === "string" })
      .first()
      .click();
  await click(/^Prospects/);
  await click("Prospect");
  for (const [k, v] of Object.entries({
    name: "Amine Exemple",
    interest: "Maths",
    campaign: "Vacances",
    phone: "0622222222",
  }))
    await p.locator('dialog input[name="' + k + '"]').fill(v);
  await p.getByLabel(/Accord WhatsApp/).check();
  await click("Enregistrer");
  await click("WhatsApp");
  assert.ok(await p.getByText("Ouvrir WhatsApp").isDisabled());
  await p.getByLabel("Numéro et message vérifiés").check();
  await click("Ouvrir WhatsApp");
  await p.getByText("Je confirme avoir envoyé le message").waitFor();
  assert.match(
    await p.evaluate(() => window.handoff),
    /^https:\/\/wa.me\/212622222222\?text=/,
  );
  await click("Je confirme avoir envoyé le message");
  await p.locator("dialog").waitFor({ state: "hidden" });
  await p.getByText("Campagnes et motifs de clôture").click();
  await click("العربية");
  await p.getByText("شهر التواصل الأول", { exact: false }).first().waitFor();
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
});

test("Advanced planning — series skip exceptions and roll back on later collisions", async (t) => {
  const { api } = await stockPilot(t);
  const { stamp, seriesDates, alternatives } = await import("./scheduling.mjs");
  const day = "2026-12-26",
    next = "2027-01-02",
    later = "2027-01-09",
    last = "2027-01-16";
  const d = await api(),
    g = d.groups.find((x) => x.id === 1);
  const series = {
    action: "series",
    weeks: 4,
    g: 1,
    target: day,
    date: day,
    expected: stamp(g, day, []),
    dates: [day, next, later, last],
    time: "10:00",
    room: "01",
  };
  await api(series, 400, "Secrétariat");
  await api({ ...series, weeks: 13 }, 400);
  await api({ action: "closure", date: later, closed: true });
  await api({
    action: "lesson",
    date: next,
    target: next,
    g: 1,
    time: "12:30",
    room: "01",
  });
  const state = await api({
    action: "block",
    teacher: -1,
    start: last,
    end: last,
    days: [6],
    time: "10:00",
    until: "11:00",
    kind: "Congé",
  });
  await api(series, 400);
  series.dates = seriesDates(
    state,
    state.groups.find((x) => x.id === 1),
    day,
    4,
  );
  assert.deepEqual(series.dates, [day, last]);
  await api(series, 400);
  assert.equal(
    (await api()).groups.find((x) => x.id === 1).changes[day],
    undefined,
  );
  const options = alternatives(state, g, series.dates, "10:00", "01");
  assert.ok(options.length && !options.some((x) => x.time === "10:00"));
  const result = await api({ ...series, time: "11:00" });
  const changes = result.groups.find((x) => x.id === 1).changes;
  assert.equal(changes[next].time, "12:30");
  assert.equal(changes[later], undefined);
  for (const date of [day, last]) assert.equal(changes[date].time, "11:00");
  await api({ ...series, time: "12:00" }, 400);
});
test("Advanced planning — protected trial seats, per-session capacity and conversion", async (t) => {
  const { api } = await stockPilot(t);
  const day = "2026-12-26";
  await api({
    action: "group",
    teacher: -1,
    title: "Dessin",
    level: "A2",
    room: "01",
    capacity: 1,
    time: "12:00",
    duration: 45,
    fee: 220,
    start: day,
    days: [6],
  });
  const lead = {
    action: "lead",
    g: 6,
    stage: "Séance d’essai",
    trialSeat: true,
    name: "Test Place",
    phone: "0611111111",
    note: "",
    interest: "Dessin",
    source: "Sur place",
    appointment: day + "T12:00",
  };
  await api({ ...lead, g: null }, 400);
  await api({ ...lead, appointment: day + "T12:01" }, 400);
  const a = await api(lead, 200, "Secrétariat");
  assert.equal(a.leads[0].trialSeat, 1);
  await api({ ...lead, name: "Second Essai" }, 400);
  await api({
    ...lead,
    name: "Autre semaine",
    appointment: "2027-01-02T12:00",
  });
  await api({ action: "lesson", g: 6, date: day }, 400);
  await api({ action: "closure", date: day, closed: true }, 400);
  const enroll = {
    action: "add",
    name: lead.name,
    phone: lead.phone,
    ids: [6],
  };
  await api(enroll, 400);
  await api({ ...enroll, lead: 1, leadRevision: 1 }, 400);
  await api({
    ...lead,
    id: 2,
    revision: 1,
    name: "Autre semaine",
    trialSeat: false,
    appointment: "2027-01-02T12:00",
  });
  const saved = await api({ ...enroll, lead: 1, leadRevision: 1 });
  assert.equal(saved.leads.find((l) => l.id === 1).trialSeat, 0);
  assert.equal(saved.groups.find((g) => g.id === 6).count, 1);
  await api({ ...lead, name: "Après inscription" }, 400);
  assert.equal((await api(null, 200, "Professeur")).leads, undefined);
});
test("Advanced planning — makeup after cancellation, collision checks and rebooking", async (t) => {
  let day = "2026-12-26";
  const { api } = await stockPilot(t, () => day);
  await api({
    action: "group",
    teacher: -1,
    title: "Dessin",
    level: "A2",
    room: "01",
    capacity: 10,
    time: "12:00",
    duration: 45,
    fee: 220,
    start: day,
    days: [6],
  });
  const cancelled = await api({ action: "lesson", g: 6, date: day });
  const request = {
    action: "makeup",
    id: cancelled.makeups[0].id,
    g: 6,
    date: day,
    target: "2026-12-27",
    room: "01",
    time: "12:30",
  };
  day = request.target;
  await api(request, 400, "Secrétariat");
  await api({ ...request, time: "09:00" }, 400);
  await api({ ...request, target: "2027-01-02" }, 400);
  assert.equal((await api()).makeups[0].target, null);
  const saved = await api(request);
  assert.equal(saved.makeups[0].target, day);
  assert.equal(saved.groups.find((g) => g.id === 6).changes[day].time, "12:30");
  await api({ ...request, target: "2026-12-28" }, 400);
  await api({ action: "closure", date: day, closed: true }, 400);
  const changed = await api({
    action: "lesson",
    date: day,
    g: 6,
    target: "2026-12-28",
    time: "12:00",
    room: "02",
  });
  assert.equal(changed.makeups[0].target, "2026-12-28");
  const again = await api({ action: "lesson", date: "2026-12-28", g: 6 });
  assert.equal(again.makeups.length, 1);
  assert.equal(again.makeups[0].target, null);
  assert.equal((await api(null, 200, "Professeur")).makeups, undefined);
});
test("Advanced planning mobile — suggestions, series, makeup and Arabic trial reservation", async (t) => {
  const { url, api } = await stockPilot(t);
  const b = await chromium.launch();
  t.after(() => b.close());
  const p = await b.newPage({ viewport: { width: 375, height: 812 } });
  p.setDefaultTimeout(5000);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const field = (name) => p.locator('dialog [name="' + name + '"]');
  await p.goto(url);
  await click("Planning");
  await p.locator(".planLesson").first().getByText("Modifier").click();
  await field("weeks").selectOption("2");
  await field("time").fill("18:00");
  assert.ok(
    await p
      .getByRole("button", { name: "Enregistrer", exact: true })
      .isDisabled(),
  );
  await p.locator(".slotChoices button").first().click();
  await click("Enregistrer");
  await p.getByText("Série enregistrée").waitFor();
  await p.locator(".planLesson").first().getByText("Modifier").click();
  await p.getByLabel("Annuler uniquement cette séance").check();
  await click("Confirmer l’annulation");
  await click("Planifier un rattrapage");
  await click("Enregistrer");
  await p.getByText("Rattrapage planifié").waitFor();
  await click("Élèves");
  await click("Prospects");
  await click("Prospect");
  await field("name").fill("Essai mobile");
  await field("phone").fill("0611111111");
  await field("interest").fill("Anglais");
  await field("stage").selectOption("Séance d’essai");
  await field("g").selectOption("2");
  await p.locator(".slotChoices button").first().click();
  assert.ok(
    await p.getByLabel("Réserver une place pour cet essai").isChecked(),
  );
  await click("Enregistrer");
  await p.getByText(/Essai réservé/).waitFor();
  await click("العربية");
  await p.getByText(/حصة تجريبية محجوزة/).waitFor();
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  assert.equal((await api()).leads[0].trialSeat, 1);
});
test("Advanced planning — room alternatives, shared students and skipped exams", async (t) => {
  const { api } = await stockPilot(t);
  const day = "2026-12-26";
  const { alternatives, seriesDates, stamp } = await import("./scheduling.mjs");
  const first = await api();
  const g = first.groups.find((g) => g.id === 1);
  const choices = alternatives(first, g, [day], "11:00", "02");
  assert.equal(choices[0].time, "11:00");
  assert.notEqual(choices[0].room, "02");
  const second = await api({
    action: "add",
    ids: [1, 2],
    name: "Test collision",
    phone: "",
  });
  assert.ok(
    !alternatives(second, g, [day], "11:00", "01").some(
      (c) => c.time === "11:00",
    ),
  );
  await api({
    action: "schoolYear",
    label: "2026 / 2027",
    start: "2026-09-01",
    split: "2027-02-01",
    end: "2027-08-31",
  });
  const later = await api({
    action: "exam",
    g: 1,
    title: "Examen",
    weight: 1,
    date: "2027-01-02",
  });
  const dates = seriesDates(later, g, day, 3);
  assert.deepEqual(dates, [day, "2027-01-09"]);
  const saved = await api({
    action: "series",
    date: day,
    target: day,
    weeks: 3,
    dates,
    expected: stamp(g, day, []),
    time: "12:00",
    room: "01",
    g: 1,
  });
  assert.equal(
    saved.groups.find((x) => x.id === 1).changes["2027-01-02"],
    undefined,
  );
});

test("Teacher portal — approval is atomic, requests stay private and blocks follow decisions", async (t) => {
  const { api } = await stockPilot(t),
    teacher = "Professeur",
    day = "2026-12-26";
  const request = {
    action: "requestLeave",
    teacher: -4,
    kind: "Congé",
    start: day,
    end: day,
    days: [6],
    time: "09:00",
    until: "10:00",
    note: "Privé",
  };
  await api(request, 400, "Secrétariat");
  await api(request, 400);
  const a = await api(request, 200, teacher);
  assert.equal(a.requests[0].teacher, -1);
  assert.equal(a.requests[0].status, "pending");
  await api(request, 400, teacher);
  assert.equal((await api(null, 200, "Secrétariat")).requests, undefined);
  const decide = {
    action: "decideLeave",
    id: 1,
    approve: true,
    decision: "OK",
  };
  await api(decide, 400, teacher);
  await api(decide, 400);
  assert.equal((await api()).blocks.length, 0);
  assert.equal((await api()).requests[0].status, "pending");
  await api({
    action: "cover",
    g: 1,
    date: day,
    previous: -1,
    time: "09:00",
    teacher: -3,
  });
  const accepted = await api(decide);
  assert.equal(accepted.blocks[0].teacher, -1);
  assert.equal(accepted.requests[0].status, "approved");
  await api(decide, 400);
  await api(request, 400, teacher);
  await api({ action: "removeBlock", id: accepted.blocks[0].id });
  assert.equal((await api(null, 200, teacher)).requests[0].status, "removed");
  await api(request, 200, teacher);
  await api({ ...decide, id: 2, approve: false, decision: "" }, 400);
  await api({ ...decide, id: 2, approve: false, decision: "Autre date" });
  await api(request, 200, teacher);
  const withdrawn = await api({ action: "withdrawLeave", id: 3 }, 200, teacher);
  assert.equal(withdrawn.requests.find((x) => x.id === 3).status, "withdrawn");
  await api({ ...decide, id: 3 }, 400);
});
test("Teacher portal — journal drafts, stale edits, family scope and homework completion", async (t) => {
  const { api, url } = await stockPilot(t),
    day = "2026-12-26",
    teacher = "Professeur";
  const draft = {
    action: "journal",
    g: 1,
    date: day,
    topic: "Les fractions",
    homework: "Exercices 1 à 3",
    due: "2026-12-30",
    done: [1],
    revision: 0,
    published: false,
  };
  await api(draft, 400, teacher);
  const d = await api();
  const marks = (g) =>
    Object.fromEntries(
      d.students.filter((s) => s.ids.includes(g)).map((s) => [s.id, "P"]),
    );
  for (const g of [1, 2])
    await api({
      action: "roll",
      scope: d.scope,
      g,
      marks: marks(g),
      version: 0,
    });
  await api({ ...draft, g: 2 }, 400, teacher);
  await api({ ...draft, done: [2] }, 400, teacher);
  await api({ ...draft, due: "2026-12-01" }, 400, teacher);
  await api(draft, 400, "Secrétariat");
  await api(draft, 200, teacher);
  assert.equal((await api(null, 200, "Secrétariat")).journals, undefined);
  const visit = async (action, key) => {
    const r = await fetch(url + "/family", {
      method: "POST",
      headers: { Authorization: key, "Content-Type": "application/json" },
      body: JSON.stringify({ action, branch: 0 }),
    });
    assert.equal(r.status, 200);
    return r.json();
  };
  async function family(s) {
    const { invite } = await api({
      action: "familyInvite",
      s,
      revision: 0,
      audience: "Parent",
    });
    const { device } = await visit("activate", invite);
    return async () => (await visit("view", device)).journal;
  }
  const first = await family(1),
    peer = await family(6),
    other = await family(2);
  assert.deepEqual(await first(), []);
  await api({ ...draft, published: true }, 400, teacher);
  await api({ ...draft, published: true, revision: 1 }, 200, teacher);
  const published = await first();
  assert.equal(published[0].done, 1);
  assert.equal(published[0].actor, undefined);
  assert.equal((await peer())[0].done, 0);
  assert.deepEqual(await other(), []);
  await api({ ...draft, revision: 2 }, 200, teacher);
  assert.deepEqual(await first(), []);
});
test("Teacher portal mobile — dashboard, homework, leave and director review", async (t) => {
  const { api, url } = await stockPilot(t);
  const d = await api();
  await api({
    action: "roll",
    scope: d.scope,
    g: 1,
    version: 0,
    marks: Object.fromEntries(
      d.students.filter((s) => s.ids.includes(1)).map((s) => [s.id, "P"]),
    ),
  });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 375, height: 812 } });
  p.setDefaultTimeout(4500);
  const click = (name) =>
    p
      .getByRole("button", { name, exact: typeof name === "string" })
      .first()
      .click();
  const field = (k) => p.locator('dialog [name="' + k + '"]');
  await p.goto(url);
  await p.getByLabel("Profil de démonstration").selectOption("Professeur");
  await click(/^Cahier de textes/);
  await click("Compléter");
  await field("topic").fill("Algèbre");
  await field("homework").fill("Série A");
  await field("due").fill("2026-12-28");
  await p.getByLabel("Publier dans le portail famille").check();
  await click("Enregistrer et publier");
  await p.getByText("Cahier publié").waitFor();
  await click("Demandes");
  await click("Nouvelle demande");
  await p.getByLabel("Journée entière").uncheck();
  await field("time").fill("12:00");
  await field("until").fill("13:00");
  await click("Enregistrer");
  await p.getByText("Demande envoyée").waitFor();
  await p.getByLabel("Profil de démonstration").selectOption("Direction");
  await click(/^Demandes de congé/);
  await click("Examiner");
  await click("Confirmer la décision");
  await p.getByText("Décision enregistrée").waitFor();
  await p.getByLabel("Profil de démonstration").selectOption("Professeur");
  await click("Mes versements");
  await click("Relevé");
  await click("Fermer");
  await click("العربية");
  await click("الطلبات");
  await p.getByText(/مقبولة/).waitFor();
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
});

const siblingLink = {
  action: "linkSiblings",
  members: [1, 5].map((s) => ({ s, revision: 0 })),
};
test("Households — split payments, discounts, retries, reversal and rollback", async (t) => {
  const { api } = await stockPilot(t);
  await api(siblingLink, 400, "Secrétariat");
  await api(siblingLink, 400, "Professeur");
  const d = await api(siblingLink);
  assert.deepEqual(d.households, [{ id: 1, ids: [1, 5] }]);
  await api(siblingLink, 400);
  assert.equal((await api(undefined, 200, "Professeur")).households, undefined);
  const discount = {
    action: "siblingDiscount",
    h: 1,
    s: 5,
    value: 50,
    revision: d.bills.find((b) => b.s === 5).revision,
  };
  await api(discount, 400, "Secrétariat");
  const adjusted = await api(discount);
  await api(discount, 400);
  const lines = [1, 5].map((s) => ({
    s,
    month: d.day.slice(0, 7),
    expectedBalance: adjusted.bills.find((b) => b.s === s).remaining,
    amount: 100,
  }));
  assert.deepEqual(
    lines.map((b) => b.expectedBalance),
    [250, 200],
  );
  const pay = {
    action: "householdPay",
    token: "household-test-1",
    h: 1,
    lines,
    method: "Espèces",
  };
  for (const wrong of [
    { s: 9 },
    { expectedBalance: 201 },
    { amount: 201 },
    lines[0],
  ])
    await api({ ...pay, lines: [lines[0], { ...lines[1], ...wrong }] }, 400);
  assert.equal((await api()).payments.length, d.payments.length);
  const result = await api(pay, 200, "Secrétariat");
  assert.equal(result.householdReceipt, 1);
  assert.equal(result.received, d.received + 200);
  const posted = (await api(pay)).payments.filter((p) => p.receiptGroup === 1);
  assert.equal(posted.length, 2);
  await api({ ...pay, method: "Carte" }, 400);
  const reversed = await api({
    action: "cancel",
    id: posted[0].id,
    reason: "Erreur de saisie",
  });
  assert.equal(reversed.received, d.received + 100);
  await api({ action: "householdCheck", h: 1, mobile: "", summary: [] }, 400);
});
test("Households — shared parent grant stays separate from single-child access", async (t) => {
  const { api, url } = await stockPilot(t);
  const d = await api(siblingLink);
  const invite = {
    action: "familyInvite",
    s: 1,
    revision: 0,
    audience: "Parent",
  };
  await api({ ...invite, h: 1, audience: "Élève" }, 400);
  await api({ ...invite, h: 1, s: 2 }, 400);
  async function visit(token, action, status = 200) {
    const r = await fetch(url + "/family", {
      method: "POST",
      headers: { Authorization: token, "Content-Type": "application/json" },
      body: JSON.stringify({ action, branch: 0 }),
    });
    assert.equal(r.status, status);
    return r.json();
  }
  const single = (await visit((await api(invite)).invite, "activate")).device;
  const shared = (
    await visit((await api({ ...invite, h: 1 })).invite, "activate")
  ).device;
  assert.equal((await visit(single, "view")).children, undefined);
  assert.deepEqual(
    (await visit(shared, "view")).children.map((c) => c.name),
    [1, 5].map((id) => d.students.find((s) => s.id === id).name),
  );
  await api({ action: "unlinkSiblings", h: 1 });
  await api(siblingLink);
  await visit(shared, "view", 401);
  await visit(single, "view");
});
test("Households — mobile linking, collection and receipt", async (t) => {
  const { url } = await stockPilot(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 375, height: 810 } });
  page.on("pageerror", (e) => console.error(e.message));
  page.setDefaultTimeout(3500);
  await page.goto(url);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await click("Paiements");
  await click("Familles");
  await click("Relier des élèves");
  for (const id of [1, 5]) {
    await page.locator("dialog input").fill("#" + id);
    await page.locator("dialog .row").first().click();
  }
  await click("Relier des élèves (2)");
  await click("Encaisser en famille");
  await page.locator("dialog input").first().fill("25");
  await page.locator("dialog button.primary").click();
  await page.locator(".receipt").waitFor();
  assert.match(await page.locator(".receipt").innerText(), /275/);
  await page.keyboard.press("Escape");
  await click("Espace familles");
  await page.locator("dialog [name=audience]").selectOption("siblings");
  await click("Créer une invitation");
  const link = await page.getByLabel("Lien familial").inputValue();
  await page.goto(link);
  await click("Activer mon accès");
  await page.locator(".familyHome select").selectOption("1");
  await page.locator(".familyHero h1").getByText("Lina Amrani").waitFor();
  await click("Paiements");
  await page.getByText("Reçus familiaux").waitFor();
  await page.locator(".language").click();
  await page.getByText("إيصالات الأسرة").waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
});
test("Households — WhatsApp requires common consent and fresh balances; profile edits end access", async (t) => {
  const { api } = await stockPilot(t);
  for (const id of [1, 5]) {
    const student = (await api()).students.find((s) => s.id === id);
    await api({
      action: "edit",
      id,
      ids: student.ids,
      name: student.name,
      phone: "0612345678",
      revision: student.revision,
      confirmDuplicate: true,
    });
  }
  let d = await api({
    ...siblingLink,
    members: [1, 5].map((s) => ({ s, revision: 1 })),
  });
  const payload = () => ({
    action: "householdCheck",
    h: 1,
    mobile: "212612345678",
    summary: [1, 5].map((id) => {
      const s = d.students.find((s) => s.id === id);
      return [id, s.contact.revision, s.outstanding];
    }),
  });
  for (const s of [1, 5]) {
    await api(payload(), 400);
    const x = d.students.find((x) => x.id === s);
    d = await api({
      action: "contact",
      s,
      profile: x.revision,
      revision: x.contact.revision,
      allowed: true,
      lang: "ar",
    });
  }
  const valid = payload();
  await api(valid);
  await api({ action: "pay", s: 1, amount: 100 });
  await api(valid, 400);
  await api({
    action: "familyInvite",
    s: 1,
    audience: "Parent",
    h: 1,
    revision: 1,
  });
  const x = d.students.find((x) => x.id === 5);
  const updated = await api({
    action: "edit",
    id: 5,
    ids: x.ids,
    name: x.name,
    phone: "",
    revision: x.revision,
  });
  assert.equal(updated.households.length, 0);
  assert.equal((await api({ action: "familyList" })).access.length, 0);
});

const terms28 = {
  action: "subscription",
  s: 1,
  month: "2026-12",
  cycle: 3,
  price: 700,
  untilMonth: "2027-11",
  registration: 100,
  insurance: 50,
  discount: 0,
  paid: 0,
  revision: 0,
};
const bill28 = (d, s = 1, m = d.day.slice(0, 7)) =>
  d.bills.find((b) => b.s === s && b.month === m);
test("Billing 28 — cycles, sibling pricing, end dates and one-time fees", async (t) => {
  let day = "2026-12-26";
  const { api } = await stockPilot(t, () => day);
  await api(terms28, 400, "Secrétariat");
  await api({ ...terms28, discount: 50, h: 1 }, 400);
  await api(siblingLink);
  const first = await api({ ...terms28, discount: 50, h: 1 });
  assert.equal(bill28(first).fee, 800);
  await api({ ...terms28, s: 5, cycle: 12, price: 2500 }, 200);
  await api({ ...terms28, s: 9, cycle: 1, price: 130 }, 200);
  await api({ ...terms28, s: 13, cycle: 3, untilMonth: "2027-01" }, 400);
  day = "2027-01-04";
  const jan = await api();
  assert.equal(bill28(jan).fee, 0);
  assert.equal(bill28(jan, 5).fee, 0);
  assert.equal(bill28(jan, 9).fee, 130);
  await api(
    { ...terms28, month: "2027-01", revision: bill28(jan).revision },
    400,
  );
  await api({
    action: "stopRenewal",
    s: 9,
    month: "2027-01",
    revision: bill28(jan, 9).revision,
    paid: 0,
  });
  day = "2027-03-12";
  const march = await api();
  assert.equal(bill28(march).fee, 650);
  assert.equal(bill28(march, 9).fee, 300);
  await api({ action: "unlinkSiblings", h: 1 });
  day = "2027-06-11";
  assert.equal(bill28(await api()).fee, 700);
  day = "2027-12-01";
  assert.equal(bill28(await api(), 5).fee, 250);
});
test("Billing 28 — partial instalments, reminders, fees and commission basis", async (t) => {
  const { api } = await stockPilot(t);
  const first = await api(terms28);
  const schedule = {
    action: "instalments",
    s: 1,
    month: "2026-12",
    revision: bill28(first).revision,
    paid: 0,
    rows: [
      { due: "2026-12-20", amount: 250 },
      { due: "2027-01-10", amount: 600 },
    ],
  };
  await api({ ...schedule, rows: schedule.rows.slice(0, 1) }, 400);
  await api({ ...schedule, rows: [...schedule.rows].reverse() }, 400);
  await api(schedule);
  const reminder = (d) => d.messages.find((m) => m.key === "balance/1/2026-12");
  const d = await api({ action: "pay", s: 1, amount: 150 });
  assert.equal(reminder(d).info.amount, 100);
  const next = await api({ action: "pay", s: 1, amount: 100 });
  assert.equal(bill28(next).due, "2027-01-10");
  assert.equal(reminder(next).pending, false);
  const paid = await api({ action: "pay", s: 1, amount: 600 });
  assert.equal(bill28(paid).remaining, 0);
  assert.equal(paid.statements.find((x) => x.teacher === -1).collected, 700);
});
test("Billing 28 — advance credited once, use, reversal and carry-forward", async (t) => {
  let day = "2026-12-26";
  const { api } = await stockPilot(t, () => day);
  const deposit = {
    action: "advance",
    s: 1,
    amount: 400,
    method: "Espèces",
    token: "advance-pilot28",
  };
  const first = await api(deposit, 200, "Secrétariat");
  const payment = first.paymentReceipt;
  const credit = (d) => d.students.find((s) => s.id === 1).credit;
  assert.equal(credit(first), 400);
  assert.equal(first.received, 400);
  assert.equal(bill28(first).paid, 0);
  assert.equal(
    (await api()).statements.find((x) => x.teacher === -1).collected,
    0,
  );
  assert.equal((await api(deposit)).received, 400);
  await api({ ...deposit, action: "pay" }, 400);
  const apply = {
    action: "useCredit",
    s: 1,
    payment,
    amount: 250,
    month: "2026-12",
    available: 400,
    expectedBalance: 250,
    token: "apply-pilot-28",
  };
  await api({ ...apply, s: 5 }, 400);
  const used = await api(apply);
  assert.equal(used.received, 400);
  assert.equal(credit(await api(apply)), 150);
  assert.equal(bill28(used).remaining, 0);
  assert.equal(used.statements.find((x) => x.teacher === -1).collected, 250);
  await api(
    { action: "cancel", id: payment, reason: "Correction de saisie" },
    400,
  );
  const reverse = { action: "reverseCredit", id: used.creditUses[0].id, s: 1 };
  await api(reverse, 400, "Secrétariat");
  assert.equal(credit(await api(reverse)), 400);
  await api({ ...apply, token: "apply-again-28" });
  day = "2027-01-03";
  const jan = await api({
    ...apply,
    month: "2027-01",
    amount: 150,
    available: 150,
    token: "apply-jan-28",
  });
  assert.equal(jan.received, 0);
  assert.equal(classReport(jan, "2027-01").creditChange, -150);
  assert.equal(classReport(jan, "2027-01").otherReceipts, 0);
  assert.equal(credit(jan), 0);
  assert.equal(bill28(jan).remaining, 100);
  assert.equal(
    jan.statements.find((x) => x.teacher === -1 && x.month === "2027-01")
      .collected,
    150,
  );
});
test("Billing 28 — phone subscription, instalments and advance receipt", async (t) => {
  const { url, api } = await stockPilot(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 375, height: 810 } });
  page.setDefaultTimeout(4000);
  page.on("pageerror", (e) => console.error(e.message));
  await page.goto(url);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await click("Paiements");
  await click("Échéances");
  await page.getByLabel("Recherche des échéances").fill("Sara Amrani");
  const tools = page.locator(".billingTools");
  async function open(name) {
    if (!(await tools.locator("details[open]").count()))
      await tools.locator("summary").click();
    await click(name);
  }
  await open("Abonnement et frais");
  await page.locator("dialog select").selectOption("3");
  await page.getByLabel("Inscription", { exact: true }).fill("100");
  await click("Confirmer");
  await page.locator("dialog").waitFor({ state: "hidden" });
  assert.equal(bill28(await api()).fee, 850);
  await open("Échéancier");
  await page.locator("dialog input[type=number]").fill("300");
  await click("Ajouter une échéance");
  await page.locator("dialog input[type=date]").last().fill("2027-01-10");
  await click("Confirmer");
  await page.locator("dialog").waitFor({ state: "hidden" });
  assert.equal(bill28(await api()).schedule[1].amount, 550);
  await open("Avance");
  await page.locator("dialog input[type=number]").fill("200");
  await click("Confirmer");
  await page
    .locator(".receipt")
    .getByText(/Avance/)
    .waitFor();
  await page.keyboard.press("Escape");
  await open("Utiliser le crédit");
  await click("Confirmer");
  await page.locator("dialog").waitFor({ state: "hidden" });
  assert.equal(bill28(await api()).remaining, 650);
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
});
test("Billing 28 — invoice uses only the credit assigned to that bill", async (t) => {
  const { api } = await stockPilot(t);
  const { invoiceSource } = await import("./document-data.mjs");
  await api({
    action: "identity",
    edition: 0,
    legal: "Atlas SARL",
    address: "Atlas Rabat",
    ice: "001234567890123",
    fiscal: "00123",
    tp: "456",
    terms: "Conditions de test",
  });
  const d = await api({
    action: "advance",
    s: 1,
    amount: 800,
    method: "Carte",
  });
  const payment = d.paymentReceipt;
  assert.equal(invoiceSource(d, payment), null);
  const settled = await api({
    action: "useCredit",
    payment,
    s: 1,
    month: "2026-12",
    amount: 250,
    available: 800,
    expectedBalance: 250,
  });
  const ref = "credit:" + settled.creditUses[0].id;
  const info = invoiceSource(settled, ref);
  assert.equal(info.amount, 250);
  assert.equal(info.payments[0].amount, 250);
  assert.equal(info.payments[0].id, payment);
  const request = {
    action: "invoice",
    edition: 1,
    ref,
    confirm: true,
    snapshot: JSON.stringify(info),
    buyer: "Client test",
    address: "Rabat test",
    vat: 0,
    tax: "Mention test",
  };
  const done = await api(request);
  assert.equal(done.issued[0].amount, 250);
  await api(request, 400);
});

test("Billing 28 — closed cash drawer, wrong roles and advance cancellation", async (t) => {
  const { api } = await stockPilot(t);
  const deposit = { action: "advance", amount: 100, s: 1, method: "Espèces" };
  await api(deposit, 400, "Professeur");
  const d = await api(deposit);
  const cancelled = await api({
    action: "cancel",
    id: d.paymentReceipt,
    reason: "Correction réception",
  });
  assert.equal(cancelled.students.find((s) => s.id === 1).credit, 0);
  assert.equal(cancelled.received, 0);
  const second = await api(deposit);
  const use = {
    action: "useCredit",
    payment: second.paymentReceipt,
    month: "2026-12",
    s: 1,
    amount: 50,
    available: 100,
    expectedBalance: 250,
  };
  const result = await api(use);
  const closed = await api({
    action: "close",
    counted: 100,
    opening: 0,
    received: 100,
    spent: 0,
  });
  assert.equal(closed.closed.expected, 100);
  await api({ ...use, available: 50, expectedBalance: 200 }, 400);
  await api(deposit, 400);
  await api(
    { action: "reverseCredit", s: 1, id: result.creditUses[0].id },
    400,
  );
  await api({ ...terms28, s: 5 }, 400);
});

test("Progress 29 — weighted comparisons, attendance signals and confirmed substitutes", async () => {
  const { progress } = await import("./progress.mjs");
  const data = {
    day: "2027-01-14",
    students: [
      { name: "Sara", id: 1, ids: [1, 2] },
      { name: "Nour", id: 2, ids: [1] },
      { name: "Former", id: 3, ids: [1], archived: true },
    ],
    groups: [
      { id: 1, title: "Maths" },
      { id: 2, title: "Anglais" },
    ],
    grades: [
      { day: "2026-12-01", g: 1, scores: { 1: 15 } },
      { day: "2027-01-02", g: 1, scores: { 1: 0 }, weight: 2 },
      { day: "2027-01-03", g: 1, scores: { 1: 18 }, weight: 1 },
      { day: "2027-01-15", g: 1, scores: { 1: 20 } },
      { day: "2027-01-03", g: 2, scores: { 1: 20, 2: 0 } },
    ],
    lessons: ["A", "A", "R"].map((value, i) => ({
      date: "2027-01-0" + (i + 1),
      duration: 60,
      g: 1,
      confirmed: i === 2 ? 12 : null,
      assigned: 10,
      teacherName: i === 2 ? "Cover" : "Regular",
      observations: { 1: value, 2: "P" },
    })),
    absences: [
      { s: 1, g: 1, date: "2027-01-01", done: true },
      { s: 1, g: 1, date: "2027-01-02", done: false },
    ],
  };
  const { rows, teachers } = progress(data, "2027-01", 1);
  assert.equal(rows.length, 2);
  const [x, y] = rows;
  assert.equal(x.now.average, 6);
  assert.equal(x.change, -9);
  assert.equal(x.priority, true);
  assert.equal(x.pending.length, 1);
  assert.equal(x.now.attended, 1);
  assert.equal(x.now.late, 1);
  assert.equal(y.alert, false);
  assert.equal(y.now.average, null);
  assert.equal(y.change, null);
  assert.equal(teachers.find((x) => x.id === 12).minutes, 60);
  assert.equal(teachers.find((x) => x.id === 12).attended, 2);
  assert.equal(teachers.find((x) => x.id === 10).pending, 2);
  assert.equal(progress(data, "2027-01").rows[0].weak.length, 1);
  assert.equal(progress(data, "2027-01", 2).rows[0].alert, false);
});
test("Progress 29 — mobile intervention, report print, role and parent visibility", async (t) => {
  let day = "2026-12-24";
  const { api, url } = await stockPilot(t, () => day);
  const roster = (await api()).students.filter((x) => x.ids.includes(1));
  for (const date of ["2026-12-24", "2026-12-25"]) {
    day = date;
    await api({
      action: "roll",
      scope: (await api()).scope,
      g: 1,
      version: 0,
      marks: Object.fromEntries(
        roster.map((s) => [s.id, s.id === 1 ? "A" : "P"]),
      ),
    });
  }
  await api({
    action: "assess",
    g: 1,
    title: "Exercice de décembre",
    scores: { 1: 7, 6: 18 },
  });
  const teacher = await api(undefined, 200, "Professeur");
  assert.equal(teacher.lessons[0].observations[1], "A");
  assert.equal(
    (await api(undefined, 200, "Secrétariat")).lessons[0].observations,
    undefined,
  );
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 375, height: 810 } });
  page.setDefaultTimeout(4000);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await page.goto(url);
  await page.getByRole("button", { name: "Suivi prioritaire 1" }).waitFor();
  await click("Suivi");
  await click("Progression");
  await click("Prioritaires 1");
  assert.equal(await page.locator(".progressStudent").count(), 1);
  await click("Suivi de l’absence · 2026-12-25");
  await page.locator("[name=note]").fill("Note réservée au personnel");
  await page.locator("dialog .primary").click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await click("Bilan mensuel");
  const report = page.locator(".monthlyPaper");
  assert.match(await report.innerText(), /7 \/ 20/);
  assert.doesNotMatch(
    await report.innerText(),
    /Prioritaire|Note réservée|18 \/ 20/,
  );
  assert.ok((await page.pdf({ format: "A4" })).length > 1000);
  await page.keyboard.press("Escape");
  await page.locator(".language").first().click();
  await click("الحصيلة الشهرية");
  assert.ok(
    await page.evaluate(
      () =>
        document.dir === "rtl" &&
        document.documentElement.scrollWidth <= innerWidth &&
        document.querySelector("dialog").scrollWidth <=
          document.querySelector("dialog").clientWidth,
    ),
  );
  const { invite } = await api({
    action: "familyInvite",
    audience: "Parent",
    s: 1,
    revision: 0,
  });
  const parent = await browser.newPage({
    viewport: { width: 360, height: 810 },
  });
  parent.setDefaultTimeout(4000);
  await parent.goto(url + "/?famille#0." + invite);
  await parent.getByRole("button", { name: "Activer mon accès" }).click();
  await parent.getByRole("button", { name: "Notes", exact: true }).click();
  const summary = await parent.locator(".familyProgress").innerText();
  assert.match(summary, /7 \/ 20/);
  assert.doesNotMatch(summary, /Note réservée|Prioritaire|18 \/ 20/);
});

test("Offline attendance — server calendar boundaries and session expiry", async () => {
  const { businessDay, attendanceWindow, currentRoster } = await import(
    "./business-day.mjs"
  );
  for (const day of ["2026-02-15", "2026-03-22", "2026-12-26", "2027-01-01"]) {
    const window = attendanceWindow(day);
    const roster = { ...window, expires: window.endsAt + 60000 };
    assert.equal(businessDay(window.startsAt), day);
    assert.notEqual(businessDay(window.startsAt - 1), day);
    assert.equal(businessDay(window.endsAt - 1), day);
    assert.notEqual(businessDay(window.endsAt), day);
    assert.equal(currentRoster(roster, window.startsAt - 1), false);
    assert.equal(currentRoster(roster, window.startsAt), true);
    assert.equal(currentRoster(roster, window.endsAt), false);
    assert.equal(
      currentRoster(
        { ...roster, expires: window.startsAt + 100 },
        window.startsAt + 100,
      ),
      false,
    );
  }
});
