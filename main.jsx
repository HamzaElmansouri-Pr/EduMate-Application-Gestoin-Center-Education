import { BillingForm, billingTitles } from "./Billing";
import { HouseholdForm } from "./Households";
import { PortalLinks } from "./TeacherPortal";
import { SchoolForm, schoolTitles, ExamBadge } from "./School";
import { DemoGuide, Shortcuts, identityDialog } from "./Workspace";
import { Paged } from "./Paged";
import { DailyReport, DeadlineForm, ReminderSettings } from "./Operations";
import { FamilyHome, FamilyAdmin } from "./Family";
import {
  QuickSearch,
  QuickButton,
  StartCentre,
  RollShortcut,
  matchesPerson,
} from "./Productivity";
import { SiteMenu, SiteForm, branchTitles } from "./Branches";
import { DocumentForm, docTitles } from "./Documents";
import { PairPhone } from "./Pairing";
import { PlanForm, planningTitles } from "./Planning";
import { stockTitles, StockForm } from "./Inventory";
import { PathForm } from "./Pathways";
import { Messages, Compose } from "./MessageCentre";
import { Desk, Prospects, LeadForm, LeadMessage, Card } from "./Reception";
import { dueToday } from "./admissions.mjs";
import { remainingLessons } from "./pack-units.mjs";
import { PackButton, PackForm } from "./Packs";
import { useLocale, LanguageSwitch, Locale } from "./Locale";
import { Offline, Prepare, reconcile, forget } from "./Offline";
import { Pending, Review, usePending, enqueue, remove } from "./Pending";
import { Teaching, TeachingForm, teachingTitles } from "./Teaching";
import { Finance, FinanceForm, financeTitles } from "./Finance";
import { AcademicForm, academicTitles, Agenda } from "./Academic";
import { schedule, finish } from "./calendar.mjs";
import { Office, OfficeForm, Login, titles } from "./Office";
import { LogOut, NotebookPen, UserRoundCog } from "lucide-react";
import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  GraduationCap,
  LayoutDashboard,
  Users,
  CalendarDays,
  Wallet,
  School,
  ChevronDown,
  Plus,
  ArrowRight,
  ArrowUpRight,
  Search,
  X,
  Calculator,
  Languages,
  Atom,
  BookOpen,
  UserPlus,
  Banknote,
  ChevronRight,
  Clock3,
} from "lucide-react";
import "@fontsource-variable/geist";
import Landscape from "./Landscape";
import "./style.css";

const pages = [
  "Vue d’ensemble",
  "Élèves",
  "Planning",
  "Paiements",
  "Centre",
  "Suivi",
];
const icons = [
  LayoutDashboard,
  Users,
  CalendarDays,
  Wallet,
  School,
  NotebookPen,
];
const subjects = [Calculator, Languages, Atom, BookOpen, Calculator];
const initials = (name) =>
  name
    .split(" ")
    .map((x) => x[0])
    .join("")
    .slice(0, 2);
const names = {
  Direction: "Salma Idrissi",
  Professeur: "Youssef Alami",
  Secrétariat: "Nora Ayadi",
};
const sum = (a, key) => a.reduce((n, s) => n + s[key], 0);
function App() {
  const { t, ar, locale } = useLocale();
  const money = (n) => n.toLocaleString(locale) + (ar ? " د.م." : " DH");
  const [demoRole, change] = useState(
    Object.hasOwn(names, sessionStorage.role)
      ? sessionStorage.role
      : "Direction",
  );
  const [followTab, setFollowTab] = useState(0);
  const [visit, setVisit] = useState(0);
  const [login, gate] = useState(null);
  const auth = () => ({
    ...(sessionStorage.eduToken
      ? { Authorization: sessionStorage.eduToken }
      : {}),
    ...(sessionStorage.eduSite
      ? { "X-EduMate-Site": sessionStorage.eduSite }
      : {}),
  });
  async function logout() {
    forget(data.scope);
    try {
      await fetch("/api", {
        method: "POST",
        headers: { ...auth(), "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
    } finally {
      sessionStorage.removeItem("eduToken");
      sessionStorage.removeItem("eduSite");
      location.reload();
    }
  }
  const [data, set] = useState(null),
    [page, go] = useState(0),
    [modal, open] = useState(null),
    [query, search] = useState(""),
    [due, filter] = useState(false);
  const [renewals, filterPacks] = useState(false);
  const [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [toast, notify] = useState(""),
    [offline, lost] = useState(false);
  const role = data?.user?.role || demoRole;
  const display = data?.user?.name || names[role];
  const teacher = role === "Professeur",
    url = "/api?role=" + encodeURIComponent(demoRole);
  const pending = usePending(
    data?.scope,
    url,
    auth,
    busy || !!modal,
    set,
    notify,
    lost,
  );
  useEffect(() => {
    let active = true,
      etag = null,
      refreshing = false;
    async function refresh() {
      if (refreshing) return;
      refreshing = true;
      try {
        const r = await fetch(url, {
          headers: { ...auth(), ...(etag ? { "If-None-Match": etag } : {}) },
          signal: AbortSignal.timeout(5000),
        });
        if (!active) return;
        if (r.status === 304) {
          lost(false);
          return;
        }
        if (r.status === 400 && sessionStorage.eduSite) {
          sessionStorage.removeItem("eduSite");
          location.reload();
          return;
        }
        const d = await r.json();
        if (active) {
          if (r.status === 401) {
            if (sessionStorage.eduToken) forget(data?.scope);
            sessionStorage.removeItem("eduToken");
            sessionStorage.removeItem("eduSite");
            set(null);
            gate(d);
            return;
          }
          if (!r.ok) throw Error();
          reconcile(d);
          etag = r.headers.get("etag");
          set(d);
          lost(false);
        }
      } catch {
        if (active) lost(true);
      } finally {
        refreshing = false;
      }
    }
    refresh();
    const t = setInterval(refresh, 4000);
    window.addEventListener("online", refresh);
    return () => {
      active = false;
      clearInterval(t);
      window.removeEventListener("online", refresh);
    };
  }, [role, modal?.action, busy]);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => notify(""), 3000);
      return () => clearTimeout(t);
    }
  }, [toast]);
  function navigate(i, onlyDue = false, tab = 0) {
    setVisit((n) => n + 1);
    setFollowTab(tab);
    go(i);
    filter(onlyDue);
    filterPacks(false);
    search("");
    window.scrollTo(0, 0);
  }
  function show(m) {
    open(m);
    fail("");
  }
  async function save(body) {
    if (body.action === "roll" && modal.action === "roll") {
      body = { ...body, scope: data.scope, token: crypto.randomUUID() };
      try {
        enqueue(body);
      } catch {
        fail("Stockage local indisponible. Libérez de l’espace et réessayez.");
        return;
      }
    }
    wait(true);
    fail("");
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { ...auth(), "Content-Type": "application/json" },
        body: JSON.stringify({ day: data.day, ...body }),
        signal: AbortSignal.timeout(8000),
      });
      if (r.status === 401) {
        location.reload();
        return;
      }
      if (!r.ok) {
        if (
          body.action === "roll" &&
          modal.action === "roll" &&
          r.status === 400
        ) {
          localStorage.removeItem(modal.key);
          show(null);
          return;
        }
        fail(await r.text());
        return;
      }
      const updated = await r.json();
      if (body.action === "siteReport") {
        show({ ...modal, report: updated });
        return;
      }
      set(updated);
      lost(false);
      if (body.action === "createSite") {
        show({ action: "branches" });
        return;
      }
      if (updated.householdReceipt) {
        show({ action: "householdReceipt", id: updated.householdReceipt });
        return;
      }
      if (body.action === "householdCheck") return true;
      if (updated.issuedId) {
        show({ action: "printDoc", id: updated.issuedId });
        return;
      }
      if (body.action === "messageCheck" || body.action === "leadCheck")
        return true;
      if (body.action === "complete") {
        const entry = updated.progress.find(
          (h) => h.s === body.s && h.g === body.g && h.event === "complete",
        );
        show({
          action: "certificate",
          entry,
          g: updated.groups.find((g) => g.id === body.g),
        });
        return;
      }
      if (body.action === "placement") {
        show({ action: "progress", s: body.s });
        notify(t("Niveau enregistré"));
        return;
      }
      const receipt =
        updated.packReceipt ||
        ((modal?.desk || body.action === "sale" || body.action === "advance") &&
          updated.paymentReceipt);
      if (receipt) {
        const p = updated.payments.find((p) => p.id === receipt);
        if (p) {
          show({ action: "receipt", p });
          return;
        }
      }
      if (body.action === "roll") {
        if (modal.action === "review") {
          remove(modal.body);
          localStorage.removeItem(
            data.scope +
              "-roll-" +
              modal.body.day +
              "-" +
              modal.body.g +
              "-" +
              modal.body.version,
          );
        } else {
          remove(body);
          localStorage.removeItem(modal.key);
        }
      }
      show(null);
      notify(
        t(
          {
            subscription: "Facturation enregistrée",
            stopRenewal: "Renouvellement arrêté",
            instalments: "Échéancier enregistré",
            useCredit: "Crédit utilisé",
            reverseCredit: "Crédit rétabli",
            linkSiblings: "Famille enregistrée",
            unlinkSiblings: "Famille dissociée",
            siblingDiscount: "Tarif enregistré",
            transferSite: "Transfert enregistré",
            identity: "Identité enregistrée",
            centreProfile: "Profil enregistré",
            pathway: "Parcours enregistré",
            arrival: body.undo ? "Entrée annulée" : "Entrée enregistrée",
            contact: "Préférences enregistrées",
            messageSent: "Envoi enregistré",
            reminders: t("Rappels actualisés"),
            packDeadline: t("Rappels actualisés"),
            lead: "Prospect enregistré",
            leadSent: "Envoi enregistré",
            replaceCard: "Carte remplacée",
            password: "Mot de passe modifié",
            revoke: "Session fermée",
            backup: "Sauvegarde démarrée",
            teach: "Heures confirmées",
            assess: "Notes enregistrées",
            schoolYear: "Année créée",
            exam: "Examen planifié",
            cancelExam: "Examen retiré",
            promote: "Réinscriptions enregistrées",
            follow: "Suivi enregistré",
            approve: "Mois validé",
            disburse: "Versement enregistré",
            contract: "Accord enregistré",
            supplier: "Fournisseur enregistré",
            product: "Article enregistré",
            productPrice: "Prix et seuil actualisés",
            purchase: "Réception enregistrée",
            adjustStock: "Stock actualisé",
            supplierPay: "Règlement enregistré",
            reconcile: "Rapprochement enregistré",
            expense: "Dépense enregistrée",
            voidExpense: "Dépense annulée",
            adjust: "Tarif enregistré",
            close: t("Caisse clôturée"),
            staff: "Compte créé",
            group: "Groupe créé",
            room: "Salle enregistrée",
            price: "Tarif programmé",
            enable: "Accès mis à jour",
            cancel: "Versement annulé",
            offer: "Offre enregistrée",
            pack: "Pack enregistré",
            pay: "Paiement enregistré",
            add: "Inscription enregistrée",
            roll: "Appel enregistré",
            edit: "Dossier modifié",
            lesson: "Séance modifiée",
            series: "Série enregistrée",
            journal: body.published ? "Cahier publié" : "Brouillon enregistré",
            requestLeave: "Demande envoyée",
            withdrawLeave: "Demande retirée",
            decideLeave: "Décision enregistrée",
            makeup: "Rattrapage planifié",
            block: "Indisponibilité enregistrée",
            removeBlock: "Disponibilité rétablie",
            cover: "Remplacement enregistré",
            closure: "Calendrier actualisé",
            import: "Élèves importés",
          }[body.action],
        ),
      );
    } catch {
      lost(true);
      if (body.action === "roll" && modal.action === "roll") {
        localStorage.removeItem(modal.key);
        show(null);
        notify("Appel conservé sur cet appareil");
        return;
      }
      fail("Connexion interrompue. Vérifiez les données avant de réessayer.");
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    if (!data?.user?.expires) return;
    const timer = setTimeout(
      () => {
        forget(data.scope);
        sessionStorage.removeItem("eduToken");
        sessionStorage.removeItem("eduSite");
        set(null);
        open(null);
        gate({ setup: false });
      },
      Math.max(0, data.user.expires - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [data?.user?.expires]);
  if (login) return <Login setup={login.setup} />;
  if (!data)
    return offline ? <Offline Roll={Roll} /> : <p>{t("Chargement…")}</p>;
  const { groups, students, payments, day } = data;
  const date = new Date(day + "T12:00:00");
  const month = date.toLocaleDateString(locale, {
    month: "long",
    year: "numeric",
  });
  const paid = sum(
      payments.filter(
        (p) => !p.reason && (p.day || p.month).startsWith(day.slice(0, 7)),
      ),
      "amount",
    ),
    unpaid = teacher ? 0 : sum(students, "outstanding");
  const daily = schedule(groups, day, data.closures);
  const rosters = new Map(groups.map((g) => [g.id, []]));
  for (const s of students)
    if (!s.archived) for (const id of s.ids) rosters.get(id)?.push(s);
  const roster = (g) => rosters.get(g.id) || [];
  const complete = (g) =>
    roster(g).length > 0 && roster(g).every((s) => g.marks[s.id]);
  const absent = daily
    .flatMap((g) => Object.values(g.marks))
    .filter((x) => x === "A").length;
  function roll(g) {
    const key = data.scope + "-roll-" + day + "-" + g.id + "-" + g.version;
    show({
      action: "roll",
      g,
      day,
      key,
      list: roster(g),
      marks: Object.fromEntries(
        Object.entries({
          ...Object.fromEntries(g.arrivals.map((id) => [id, "P"])),
          ...g.marks,
          ...JSON.parse(localStorage.getItem(key) || "{}"),
        }).filter(([id]) => roster(g).some((s) => s.id === Number(id))),
      ),
    });
  }
  const available = daily.filter(
    (g) =>
      roster(g).length &&
      !pending.some((e) => e.body.g === g.id && e.body.day === day),
  );
  function payment(s, desk = false) {
    show({
      action: "pay",
      desk,
      day,
      s: s?.id || "",
      token: crypto.randomUUID(),
    });
  }

  const lowPacks = new Set(
    data.balances?.filter((a) => remainingLessons(a) <= 2).map((a) => a.s),
  );
  const stats = [
    [
      Users,
      t("Élèves inscrits"),
      students.filter((s) => !s.archived).length,
      1,
    ],
    [CalendarDays, t("Cours du jour"), daily.length, 2],
    [Banknote, t("Encaissé"), money(paid), 3],
    [Clock3, t("Reste cumulé"), money(unpaid), 3],
  ];
  const lessons = (
    <section>
      <header>
        <h2>{teacher ? t("Mes cours") : t("Cours du jour")}</h2>
        {page === 0 ? (
          <button className="link" onClick={() => navigate(2)}>
            {t("Voir tout")} <ArrowRight />
          </button>
        ) : (
          <small>
            {daily.filter(complete).length}/{daily.length} {t("appels faits")}
          </small>
        )}
      </header>
      {!daily.length && <p>{t("Aucune séance prévue aujourd’hui.")}</p>}
      {daily.map((g, i) => {
        const Icon = subjects[(g.id - 1) % subjects.length];
        return (
          <button
            className="row"
            key={g.id}
            disabled={
              !roster(g).length ||
              pending.some((e) => e.body.g === g.id && e.body.day === day)
            }
            onClick={() => roll(g)}
          >
            <strong className="time">
              {g.time}
              <small>{finish(g)}</small>
            </strong>
            <span className={"tile c" + ((g.id - 1) % 4)}>
              <Icon />
            </span>
            <span className="grow">
              <b>{g.title}</b>
              <ExamBadge data={data} group={g.id} day={day} />
              <small>
                {g.level} · {t("Salle")} {g.room} · {roster(g).length}{" "}
                {t("élèves")}
              </small>
            </span>
            {page === 2 && !teacher && (
              <small className="wide">{g.teacher}</small>
            )}
            <span className={complete(g) ? "tag done" : "tag"}>
              {pending.some((e) => e.body.g === g.id && e.body.day === day)
                ? t("En attente")
                : complete(g)
                  ? Object.values(g.marks).filter((x) => x === "A").length +
                    t(" absent(s)")
                  : !roster(g).length
                    ? t("Aucun élève")
                    : t("Faire l’appel")}
            </span>
            <ChevronRight className="wide" />
          </button>
        );
      })}
    </section>
  );
  const history = (
    <section>
      <header>
        <h2>{page ? t("Versements du mois") : t("Derniers paiements")}</h2>
        {!page && (
          <button className="link" onClick={() => navigate(3)}>
            {t("Voir tout")} <ArrowRight />
          </button>
        )}
      </header>
      {payments.slice(0, page ? undefined : 5).map((p, i) => (
        <button
          key={p.id}
          className="row"
          onClick={() => show({ action: "receipt", p })}
        >
          <span className={"avatar c" + (i % 4)}>{initials(p.name)}</span>
          <span className="grow">
            <b>{p.name}</b>
            <small>
              {t("Reçu n°")} {String(p.id).padStart(4, "0")}
            </small>
          </span>
          {p.reason ? (
            <b role="alert">{t("Annulé")}</b>
          ) : (
            <b className="green">+ {money(p.amount)}</b>
          )}
        </button>
      ))}
      {!payments.length && <p>{t("Aucun versement ce mois-ci.")}</p>}
    </section>
  );
  return (
    <>
      <aside>
        <div className="brand">
          <span>
            <GraduationCap />
          </span>
          EduMate
        </div>
        <div className="school">
          {data.branding?.logo ? (
            <img className="centreLogo" src={data.branding.logo} alt="Logo" />
          ) : (
            <School />
          )}
          <span>
            {data.branding?.legal || data.centre || "Centre Atlas"}
            {data.branding &&
              data.centre &&
              data.centre !== data.branding.legal && (
                <small>{data.centre}</small>
              )}
          </span>
        </div>
        <nav>
          {pages.map((title, i) => {
            const Icon = icons[i];
            return (i === 4 && teacher) || (teacher && i === 3) ? null : (
              <button
                key={i}
                aria-current={i === page ? "page" : undefined}
                className={i === page ? "active" : ""}
                onClick={() => navigate(i)}
              >
                <Icon />
                {i === 0 ? (
                  <>
                    <span className="fullLabel">{t(title)}</span>
                    <span className="shortLabel">{t("Accueil")}</span>
                  </>
                ) : (
                  t(title)
                )}
              </button>
            );
          })}
        </nav>
        <Shortcuts role={role} navigate={navigate} />
        <footer>
          <i className={offline ? "bad" : ""} />
          {offline ? t("Hors connexion") : t("Serveur local connecté")}
        </footer>
      </aside>
      <main>
        <div className="top">
          <b>{t(pages[page])}</b>
          <QuickButton show={show} blocked={!!modal || busy} />
          <LanguageSwitch />
          <div className="profile">
            <span className="avatar c0">{initials(display)}</span>
            <span>
              {display}
              <small>
                {t(role)} · {data.demo ? t("Démo") : t("Pilote")}
              </small>
            </span>
            {data.demo ? (
              <>
                <ChevronDown />
                <select
                  aria-label={t("Profil de démonstration")}
                  value={role}
                  onChange={(e) => {
                    sessionStorage.removeItem("eduSite");
                    sessionStorage.role = e.target.value;
                    change(e.target.value);
                    set(null);
                    navigate(0);
                  }}
                >
                  {Object.keys(names).map((n) => (
                    <option key={n} value={n}>
                      {t(n)}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <>
                <button
                  aria-label={t("Compte et appareils")}
                  onClick={() => show({ action: "account" })}
                >
                  <UserRoundCog />
                </button>
                <button
                  title={t("Déconnexion")}
                  aria-label={t("Déconnexion")}
                  onClick={logout}
                >
                  <LogOut />
                </button>
              </>
            )}
          </div>
        </div>
        <article>
          <div className="workspaceTools">
            {data.demo && (
              <DemoGuide
                key={role}
                role={role}
                navigate={navigate}
                page={page}
              />
            )}
            {(page === 0 || data.branches?.length > 1 || data.branch > 0) && (
              <SiteMenu data={data} show={show} />
            )}
          </div>
          {page === 0 &&
            teacher &&
            !data.demo &&
            daily.length > 0 &&
            !offline && <Prepare data={data} />}
          <Pending data={data} show={show} entries={pending} />
          {offline && (
            <p role="alert">
              {t("Hors connexion · Données locales potentiellement anciennes")}
            </p>
          )}
          {page === 0 ? (
            <>
              <div className="hero">
                {data.branding && (
                  <div className="mobileIdentity">
                    {data.branding.logo && (
                      <img
                        alt="Logo"
                        className="centreLogo"
                        src={data.branding.logo}
                      />
                    )}
                    {data.branding.legal}
                  </div>
                )}
                <Landscape />
                <div>
                  <span className="date">
                    <CalendarDays />
                    {date.toLocaleDateString(locale, { dateStyle: "full" })}
                  </span>
                  <h1>
                    {ar ? "مرحباً، " : "Bonjour, "}
                    <bdi>{display.split(" ")[0]}</bdi> !
                  </h1>
                  <span>
                    {ar ? (
                      <>
                        حصص في انتظار تسجيل الحضور:{" "}
                        {daily.filter((g) => g.count && !complete(g)).length} ·
                        غيابات اليوم: {absent}
                      </>
                    ) : (
                      <>
                        {daily.filter((g) => g.count && !complete(g)).length}{" "}
                        appels à faire · {absent} absence
                        {absent === 1 ? "" : "s"} aujourd’hui
                      </>
                    )}
                  </span>
                </div>
              </div>
              {!teacher && (
                <>
                  <header>
                    <h2>{t("Ce mois-ci")}</h2>
                    <small>{month}</small>
                  </header>
                  <div className="stats">
                    {stats.map(([Icon, label, v, to], i) => (
                      <button key={i} onClick={() => navigate(to, i === 3)}>
                        <span className={"tile c" + i}>
                          <Icon />
                        </span>
                        <ArrowUpRight />
                        <small>{label}</small>
                        <strong>{v}</strong>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          ) : (
            <header>
              <h1>{t(pages[page])}</h1>
              {page !== 2 && <small>{month}</small>}
            </header>
          )}
          {page === 5 && (
            <Teaching
              key={visit}
              initialTab={followTab}
              data={data}
              role={role}
              show={show}
            />
          )}
          {page === 4 && role === "Direction" && (
            <div className="actions centreActions">
              <button onClick={() => show(identityDialog(data))}>
                {t("Logo et identité")}
              </button>
              <button
                className="primary"
                onClick={() => show({ action: "family" })}
              >
                {t("Espace familles")}
              </button>
            </div>
          )}
          {page === 4 && <Office data={data} show={show} />}
          {page === 0 && role === "Direction" && (
            <StartCentre data={data} show={show} />
          )}
          {page === 0 && (
            <div className="dayTools">
              <RollShortcut
                remaining={available.filter((g) => !complete(g))}
                roll={roll}
              />
              {data.staff && !groups.length && (
                <button className="primary" onClick={() => navigate(4)}>
                  {t("Configurer l’équipe et les groupes")} <ArrowRight />
                </button>
              )}
              {!teacher && (
                <div className="deskShortcuts">
                  <button
                    className="link"
                    onClick={() => navigate(1, false, 1)}
                  >
                    {t("Réception")} <ChevronRight />
                  </button>
                  <button
                    className="link"
                    onClick={() => navigate(1, false, 3)}
                  >
                    {t("Messages")} ·{" "}
                    {data.messages.filter((m) => m.pending).length}{" "}
                    <ChevronRight />
                  </button>
                  <button
                    className="link"
                    onClick={() => navigate(1, false, 2)}
                  >
                    {t("Prospects")} ·{" "}
                    {data.leads.filter((l) => dueToday(l, day)).length}{" "}
                    {t("à relancer")} <ChevronRight />
                  </button>
                </div>
              )}
            </div>
          )}
          {!teacher && page === 1 && (
            <div className="finance">
              <div className="tabs">
                {["Dossiers", "Réception", "Prospects", "Messages"].map(
                  (label, i) => (
                    <button
                      key={label}
                      className={followTab === i ? "active" : ""}
                      onClick={() => navigate(1, false, i)}
                    >
                      {t(label)}
                    </button>
                  ),
                )}
              </div>
            </div>
          )}
          {!teacher && page === 1 && followTab === 1 && (
            <Desk data={data} show={show} save={save} busy={busy} />
          )}
          {!teacher && page === 1 && followTab === 3 && (
            <Messages data={data} show={show} />
          )}
          {!teacher && page === 1 && followTab === 2 && (
            <Prospects data={data} show={show} />
          )}
          {!teacher &&
            (page === 0 || (page === 1 && !followTab)) &&
            groups.length > 0 && (
              <div className="actions">
                <button
                  className="primary"
                  onClick={() => show({ action: "add" })}
                >
                  <UserPlus />
                  {t("Nouvel élève")}
                </button>
                <button disabled={!!data.closed} onClick={() => payment()}>
                  <Plus />
                  {t("Encaisser")}
                </button>
              </div>
            )}
          {page === 0 && lowPacks.size > 0 && (
            <button
              className="link"
              onClick={() => {
                navigate(1);
                filterPacks(true);
              }}
            >
              {t("Packs à renouveler")} · {lowPacks.size} <ChevronRight />
            </button>
          )}
          {page === 0 && data.backup?.error && (
            <button className="backupWarning" onClick={() => navigate(4)}>
              {t("Sauvegarde interrompue · Vérifier dans Centre")}{" "}
              <ChevronRight />
            </button>
          )}
          {page === 0 && role === "Direction" && (
            <section className="todayReview">
              <header>
                <h2>{t("Aujourd’hui")}</h2>
                <button
                  className="link"
                  onClick={() => show({ action: "dailyReport" })}
                >
                  {t("Bilan du jour")}
                </button>
                <small>
                  {data.closed ? t("Caisse clôturée") : t("Caisse ouverte")}
                </small>
              </header>
              <div className="dayGrid">
                <button onClick={() => navigate(3)}>
                  <small>{t("Encaissements")}</small>
                  <b className="green">
                    {money(
                      sum(
                        payments.filter((p) => p.day === day && !p.reason),
                        "amount",
                      ),
                    )}
                  </b>
                </button>
                <button onClick={() => navigate(3, false, 2)}>
                  <small>{t("Dépenses")}</small>
                  <b>
                    {money(
                      sum(
                        data.expenses.filter((e) => !e.reason && e.day === day),
                        "amount",
                      ),
                    )}
                  </b>
                </button>
                <button onClick={() => navigate(5)}>
                  <small>{t("Cours à confirmer")}</small>
                  <b>
                    {
                      data.lessons.filter((l) => l.date === day && !l.confirmed)
                        .length
                    }
                  </b>
                </button>
                <button onClick={() => navigate(5, false, 2)}>
                  <small>{t("Absences à traiter")}</small>
                  <b>
                    {
                      data.absences.filter((a) => a.date === day && !a.done)
                        .length
                    }
                  </b>
                </button>
              </div>
            </section>
          )}
          {page === 0 && data.requests && (
            <PortalLinks data={data} teacher={teacher} navigate={navigate} />
          )}
          {page === 0 && (
            <div className={teacher ? "" : "columns"}>
              {lessons}
              {!teacher && history}
            </div>
          )}
          {page === 2 && (
            <Agenda
              data={data}
              manage={role === "Direction"}
              show={show}
              lessons={lessons}
            />
          )}
          {page === 1 && (teacher || !followTab) && (
            <section>
              <header>
                <Search />
                {!teacher && groups.length > 0 && (
                  <button
                    className="link"
                    onClick={() => show({ action: "import" })}
                  >
                    {t("Importer")}
                  </button>
                )}
                <input
                  placeholder={t("Nom ou téléphone")}
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              </header>
              {!teacher && (lowPacks.size > 0 || renewals) && (
                <label className="choice">
                  <input
                    type="checkbox"
                    checked={renewals}
                    onChange={(e) => filterPacks(e.target.checked)}
                  />
                  {t("Packs à renouveler")} · {lowPacks.size}
                </label>
              )}
              <Paged
                key={JSON.stringify([query, renewals])}
                items={students
                  .filter(
                    (s) =>
                      (!renewals || lowPacks.has(s.id)) &&
                      matchesPerson(s, query),
                  )
                  .reverse()}
              >
                {(s) => (
                  <div className="row" key={s.id}>
                    <span className="avatar c0">{initials(s.name)}</span>
                    <button
                      disabled={teacher}
                      className="grow dossier"
                      onClick={() => show({ action: "edit", student: s })}
                    >
                      <b>
                        <bdi>{s.name}</bdi> {s.archived ? t("· Archivé") : ""}
                      </b>
                      <small>
                        #{s.id} ·{" "}
                        {groups
                          .filter((g) => s.ids.includes(g.id))
                          .map((g) => g.title + " " + g.level)
                          .join(" · ")}{" "}
                        <bdi dir="ltr">{s.phone}</bdi>
                      </small>
                    </button>
                    {!teacher && (
                      <PackButton data={data} student={s} show={show} />
                    )}
                    {!teacher &&
                      (s.outstanding > 0 ? (
                        <button
                          className="link"
                          disabled={!!data.closed}
                          onClick={() => payment(s)}
                        >
                          {t("Reste")} {money(s.outstanding)} <ChevronRight />
                        </button>
                      ) : data.balances.some((a) => a.s === s.id) ? null : (
                        <span className="green">{t("Réglé")}</span>
                      ))}
                  </div>
                )}
              </Paged>
            </section>
          )}
          {page === 3 && (
            <Finance
              key={visit}
              initialTab={followTab}
              data={data}
              show={show}
              due={due}
              director={role === "Direction"}
            />
          )}
        </article>
      </main>
      {modal && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) show(null);
          }}
        >
          <header>
            <h2>
              {
                {
                  ...Object.fromEntries(
                    Object.entries(titles).map(([k, v]) => [k, t(v)]),
                  ),
                  room: t(titles.room),
                  price: t(titles.price),
                  group: t(titles.group),
                  staff: modal.professor ? t("Professeur") : t(titles.staff),
                  ...Object.fromEntries(
                    Object.entries(academicTitles).map(([k, v]) => [k, t(v)]),
                  ),
                  edit: t(academicTitles.edit),
                  ...Object.fromEntries(
                    Object.entries(docTitles).map(([k, v]) => [k, t(v)]),
                  ),
                  ...Object.fromEntries(
                    Object.entries(branchTitles).map(([k, v]) => [k, t(v)]),
                  ),
                  ...Object.fromEntries(
                    Object.entries(planningTitles).map(([k, v]) => [k, t(v)]),
                  ),
                  ...Object.fromEntries(
                    Object.entries(stockTitles).map(([k, v]) => [k, t(v)]),
                  ),
                  ...Object.fromEntries(
                    Object.entries(financeTitles).map(([k, v]) => [k, t(v)]),
                  ),
                  expense: t(financeTitles.expense),
                  ...Object.fromEntries(
                    Object.entries(teachingTitles).map(([k, v]) => [k, t(v)]),
                  ),
                  ...Object.fromEntries(
                    Object.entries(schoolTitles).map(([k, v]) => [k, t(v)]),
                  ),
                  centreProfile: t("Profil du centre"),
                  pathway: t("Parcours"),
                  progress: t("Parcours et attestations"),
                  certificate: t("Attestation"),
                  contact: "WhatsApp",
                  message: t("Message"),
                  lead: t("Prospect"),
                  leadMessage: "WhatsApp",
                  card: t("Carte élève"),
                  review: t("Conflit d’appel"),
                  roll: modal.g?.title,
                  add: t("Nouvel élève"),
                  pack: t("Pack prépayé"),
                  offer: t("Offre de séances"),
                  reminders: t("Règles de rappel"),
                  dailyReport: t("Bilan du jour"),
                  packDeadline: t("Fin de pack"),
                  ...Object.fromEntries(
                    Object.entries(billingTitles).map(([k, v]) => [k, t(v)]),
                  ),
                  linkSiblings: t("Relier des élèves"),
                  unlinkSiblings: t("Dissocier"),
                  siblingDiscount: t("Remise fratrie"),
                  householdCheck: "WhatsApp",
                  householdPay: t("Encaisser en famille"),
                  householdReceipt: t("Reçu familial"),
                  family: t("Espace familles"),
                  quick: t("Recherche rapide"),
                  pay: t("Encaisser"),
                }[modal.action]
              }
            </h2>
            <button
              aria-label={t("Fermer")}
              disabled={busy}
              onClick={() => show(null)}
            >
              <X />
            </button>
          </header>
          {schoolTitles[modal.action] ? (
            <SchoolForm m={modal} data={data} busy={busy} save={save} />
          ) : modal.action === "quick" ? (
            <QuickSearch
              {...{
                data,
                teacher,
                navigate,
                show,
                available,
                roll,
                payment,
                search,
              }}
              director={role === "Direction"}
            />
          ) : billingTitles[modal.action] ? (
            <BillingForm data={data} m={modal} save={save} busy={busy} />
          ) : [
              "linkSiblings",
              "unlinkSiblings",
              "siblingDiscount",
              "householdCheck",
              "householdPay",
              "householdReceipt",
            ].includes(modal.action) ? (
            <HouseholdForm data={data} m={modal} save={save} busy={busy} />
          ) : modal.action === "family" ? (
            <FamilyAdmin data={data} m={modal} auth={auth} url={url} />
          ) : branchTitles[modal.action] ? (
            <SiteForm
              data={data}
              m={modal}
              save={save}
              busy={busy}
              show={show}
              error={error}
            />
          ) : docTitles[modal.action] ? (
            <DocumentForm
              m={modal}
              data={data}
              busy={busy}
              save={save}
              show={show}
            />
          ) : planningTitles[modal.action] ? (
            <PlanForm data={data} m={modal} busy={busy} save={save} />
          ) : stockTitles[modal.action] ? (
            <StockForm m={modal} data={data} save={save} busy={busy} />
          ) : ["centreProfile", "pathway", "progress", "certificate"].includes(
              modal.action,
            ) ? (
            <PathForm
              m={modal}
              data={data}
              save={save}
              show={show}
              busy={busy}
              director={role === "Direction"}
            />
          ) : modal.action === "dailyReport" ? (
            <DailyReport data={data} />
          ) : modal.action === "reminders" ? (
            <ReminderSettings m={modal} busy={busy} save={save} />
          ) : modal.action === "packDeadline" ? (
            <DeadlineForm m={modal} busy={busy} save={save} />
          ) : ["message", "contact"].includes(modal.action) ? (
            <Compose
              data={data}
              m={modal}
              show={show}
              save={save}
              busy={busy}
            />
          ) : modal.action === "card" ? (
            <Card m={modal} data={data} save={save} busy={busy} />
          ) : modal.action === "leadMessage" ? (
            <LeadMessage m={modal} data={data} save={save} busy={busy} />
          ) : modal.action === "lead" ? (
            <LeadForm m={modal} data={data} save={save} busy={busy} />
          ) : ["pack", "offer"].includes(modal.action) ? (
            <PackForm
              show={show}
              m={modal}
              data={data}
              save={save}
              busy={busy}
            />
          ) : modal.action === "review" ? (
            <Review data={data} m={modal} show={show} busy={busy} save={save} />
          ) : teachingTitles[modal.action] ? (
            <TeachingForm m={modal} busy={busy} data={data} save={save} />
          ) : academicTitles[modal.action] ? (
            <AcademicForm
              show={show}
              m={modal}
              busy={busy}
              data={data}
              save={save}
              error={error}
            />
          ) : titles[modal.action] ? (
            <OfficeForm
              show={show}
              m={modal}
              data={data}
              save={save}
              busy={busy}
            />
          ) : modal.action === "roll" ? (
            <Roll m={modal} save={save} busy={busy} />
          ) : (
            <FinanceForm m={modal} data={data} save={save} busy={busy} />
          )}
          {error && <p role="alert">{t(error)}</p>}
        </dialog>
      )}
      {toast && <div role="status">{t(toast)}</div>}
    </>
  );
}
function Roll({ m, save, busy }) {
  const { t } = useLocale();
  const [marks, set] = useState(m.marks);
  function update(d) {
    localStorage.setItem(m.key, JSON.stringify(d));
    set(d);
  }
  return (
    <>
      <header>
        <small>
          {m.g.level} · {m.g.time} · {m.list.length} {t("élèves")}
        </small>
        <button
          className="link"
          onClick={() =>
            update(Object.fromEntries(m.list.map((s) => [s.id, "P"])))
          }
        >
          {t("Tous présents")}
        </button>
      </header>
      <div className="scroll">
        {m.list.map((s) => (
          <div className="row" key={s.id}>
            <b className="grow">
              {s.name}
              {m.g.arrivals?.includes(s.id) && (
                <small className="green">{t("Entrée enregistrée")}</small>
              )}
            </b>
            {["Présent", "Absent", "Retard"].map((x) => (
              <button
                key={x}
                aria-label={s.name + " " + t(x)}
                aria-pressed={marks[s.id] === x[0]}
                className={"mark " + x[0]}
                onClick={() => update({ ...marks, [s.id]: x[0] })}
              >
                {t(x)[0]}
              </button>
            ))}
          </div>
        ))}
      </div>
      <small>{t("P présent · A absent · R retard · Brouillon local")}</small>
      <button
        disabled={busy || m.list.some((s) => !marks[s.id])}
        className="primary"
        onClick={() =>
          save({
            action: "roll",
            day: m.day,
            g: m.g.id,
            marks,
            version: m.g.version,
          })
        }
      >
        {t("Confirmer l’appel")}
      </button>
    </>
  );
}
const familyPage = new URLSearchParams(location.search).has("famille");
const familyInvite =
  familyPage && /^#(\d+\.[0-9a-f]{64})$/.exec(location.hash)?.[1];
if (familyInvite) history.replaceState(null, "", "/?famille");
const mobileInvite = /^#pair=([0-9a-f]{64})$/.exec(location.hash)?.[1];
if (mobileInvite) history.replaceState(null, "", "/");
createRoot(document.getElementById("root")).render(
  <Locale>
    {familyPage ? (
      <FamilyHome invite={familyInvite} />
    ) : mobileInvite ? (
      <PairPhone invite={mobileInvite} />
    ) : (
      <App />
    )}
  </Locale>,
);
