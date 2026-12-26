import { FamilyProgress } from "./Progress.jsx";
import { FamilyJournal } from "./TeacherPortal";
import { Results } from "./School";
import React, { useState, useEffect } from "react";
import { QRCodeCanvas } from "qrcode.react";
import {
  CalendarDays,
  NotebookPen,
  Wallet,
  ClipboardList,
  RefreshCw,
  GraduationCap,
} from "lucide-react";
import { LanguageSwitch, useLocale } from "./Locale";
import { addDays, finish } from "./calendar.mjs";
import { matchesPerson } from "./Productivity";

export function FamilyAdmin({ data, m, auth, url }) {
  const { t, locale } = useLocale();
  const [info, set] = useState({ news: [], access: [] }),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [query, search] = useState(""),
    [student, pick] = useState(m.s || 0),
    [tab, change] = useState(0);
  const s = data.students.find((x) => x.id === student && !x.archived);
  const household = data.households.find((h) => h.ids.includes(student));
  async function send(action, fields = {}) {
    wait(true);
    fail("");
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { ...auth(), "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...fields }),
        signal: AbortSignal.timeout(10000),
      });
      if (!r.ok)
        throw Error(
          r.status === 400 ? await r.text() : t("Accès indisponible"),
        );
      set(await r.json());
      return true;
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    send("familyList");
  }, []);
  const link = location.origin + "/?famille#" + data.branch + "." + info.invite;
  const group = (id) => {
    const g = data.groups.find((g) => g.id === id);
    return g ? g.title + " · " + g.level : t("Tout le centre");
  };
  return (
    <div className="familyAdmin">
      <div className="familyTabs">
        {["Accès", "Annonces"].map((x, i) => (
          <button
            key={x}
            disabled={busy}
            aria-pressed={tab === i}
            onClick={() => {
              change(i);
              send("familyList");
            }}
          >
            {t(x)}
          </button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={busy}>
        {!tab ? (
          <>
            <input
              type="search"
              placeholder={t("Nom ou téléphone")}
              aria-label={t("Nom ou téléphone")}
              value={query}
              onChange={(e) => {
                search(e.target.value);
                pick(0);
                set({ ...info, invite: null });
              }}
            />
            <select
              aria-label={t("Élève")}
              value={student}
              onChange={(e) => {
                pick(+e.target.value);
                set({ ...info, invite: null });
              }}
            >
              <option value={0}>{t("Choisir un élève")}</option>
              {data.students
                .filter((x) => !x.archived && matchesPerson(x, query))
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} #{x.id}
                  </option>
                ))}
            </select>
            {s && (
              <>
                <p>
                  {t(
                    "Vérifiez l’identité du destinataire. Les deux accès incluent les paiements et les notes.",
                  )}
                </p>
                {data.demo && (
                  <p className="danger">
                    {t("Démo locale · Données fictives uniquement")}
                  </p>
                )}
                {location.protocol !== "https:" && (
                  <small>
                    {t(
                      "Lien local sur cet ordinateur. Pour un téléphone, ouvrez le pilote HTTPS.",
                    )}
                  </small>
                )}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    send("familyInvite", {
                      s: s.id,
                      revision: s.revision,
                      audience:
                        e.target.elements.audience.value === "siblings"
                          ? "Parent"
                          : e.target.elements.audience.value,
                      h:
                        e.target.elements.audience.value === "siblings"
                          ? household.id
                          : undefined,
                    });
                  }}
                >
                  <select
                    onChange={() => set({ ...info, invite: null })}
                    key={student}
                    name="audience"
                    aria-label={t("Destinataire")}
                  >
                    <option value="Parent">{t("Parent")}</option>
                    {household && (
                      <option value="siblings">
                        {t("Parent")} · {t("Famille")} #{household.id} ·{" "}
                        {household.ids
                          .map(
                            (id) => data.students.find((x) => x.id === id).name,
                          )
                          .join(", ")}
                      </option>
                    )}
                    <option value="Élève">{t("Élève")}</option>
                  </select>
                  <button className="primary">
                    {t("Créer une invitation")}
                  </button>
                </form>
                {info.invite && (
                  <div className="familyQR" key={link}>
                    <QRCodeCanvas value={link} size={196} marginSize={3} />
                    <small>
                      {t("Usage unique · 10 minutes · Accès de 30 jours")}
                    </small>
                    <input
                      readOnly
                      aria-label={t("Lien familial")}
                      value={link}
                      onFocus={(e) => e.target.select()}
                    />
                    <button
                      className="link"
                      onClick={async (e) => {
                        try {
                          await navigator.clipboard.writeText(link);
                          e.target.textContent = t("Copié");
                        } catch {
                          fail(t("Sélectionnez et copiez le lien."));
                        }
                      }}
                    >
                      {t("Copier le lien")}
                    </button>
                  </div>
                )}
              </>
            )}
            <header>
              <h2>{t("Accès")}</h2>
              <button
                aria-label={t("Actualiser")}
                onClick={() => send("familyList")}
              >
                <RefreshCw />
              </button>
            </header>
            {info.access
              .filter((a) =>
                s ? a.s === s.id || (a.h && a.h === household?.id) : !query,
              )
              .map((a) => (
                <div className="row" key={a.id}>
                  <span className="grow">
                    {data.students.find((x) => x.id === a.s)?.name} ·{" "}
                    {t(a.audience)} #{a.id} {a.h && t("Famille") + " #" + a.h}
                    <small>
                      {t(a.activated ? "Connecté" : "Invitation")} ·{" "}
                      {new Date(a.expires).toLocaleString(locale)}
                    </small>
                  </span>
                  <button
                    className="danger"
                    onClick={() => send("familyRevoke", { id: a.id })}
                  >
                    {t("Révoquer")}
                  </button>
                </div>
              ))}
          </>
        ) : (
          <>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const f = e.currentTarget;
                const d = Object.fromEntries(new FormData(f));
                if (await send("familyPublish", { ...d, g: +d.g || null }))
                  f.reset();
              }}
            >
              <label>
                {t("Destinataire")}
                <select name="g">
                  <option value="">{t("Tout le centre")}</option>
                  {data.groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {group(g.id)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Annonce")}
                <textarea
                  name="body"
                  required
                  minLength={3}
                  maxLength={600}
                  rows={3}
                />
              </label>
              <label>
                {t("Visible jusqu’au")}
                <input
                  type="date"
                  name="untilDay"
                  required
                  min={data.day}
                  max={addDays(data.day, 365)}
                  defaultValue={addDays(data.day, 7)}
                />
              </label>
              <button className="primary">{t("Publier")}</button>
            </form>
            {info.news.map((n) => (
              <div className="row" key={n.id}>
                <span className="grow">
                  {n.body}
                  <small>
                    {group(n.g)} · {n.untilDay}
                  </small>
                </span>
                <button
                  className="danger"
                  onClick={() => send("familyRemove", { id: n.id })}
                >
                  {t("Retirer")}
                </button>
              </div>
            ))}
          </>
        )}
      </fieldset>
    </div>
  );
}

export function FamilyHome({ invite }) {
  const { t, locale } = useLocale();
  const key =
    "edu:family:" + new URLSearchParams(location.search).get("famille");
  const [device, setDevice] = useState(() =>
      invite ? null : sessionStorage[key] || localStorage[key],
    ),
    [response, set] = useState(null),
    [child, selectChild] = useState(0),
    [error, fail] = useState(""),
    [tab, change] = useState(0),
    [busy, wait] = useState(false),
    [closed, close] = useState(false),
    [revision, refresh] = useState(0);
  const data = response?.children ? response.children[child] : response;
  async function call(action, credential) {
    const [branch, token] = credential.split(".");
    const r = await fetch("/family", {
      method: "POST",
      keepalive: action === "logout",
      headers: { Authorization: token, "Content-Type": "application/json" },
      body: JSON.stringify({ action, branch: +branch }),
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok)
      throw Error(
        r.status === 401 ? "Accès expiré ou révoqué" : "Connexion indisponible",
      );
    return r.json();
  }
  function forget() {
    sessionStorage.removeItem(key);
    localStorage.removeItem(key);
    setDevice(null);
    set(null);
    close(true);
  }
  useEffect(() => {
    if (!device) return;
    let done = false,
      timer;
    async function load() {
      try {
        const result = await call("view", device);
        if (!done) {
          set(result);
          fail("");
        }
      } catch (e) {
        if (!done) {
          set(null);
          fail(e.message);
          if (e.message === "Accès expiré ou révoqué") {
            forget();
            return;
          }
        }
      }
      if (!done) timer = setTimeout(load, 30000);
    }
    load();
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, [device, revision]);
  const date = (d) =>
    new Date(d + "T12:00:00").toLocaleDateString(locale, {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  const money = (n) => n.toLocaleString(locale) + " " + t("DH");
  const tabs = [
    [CalendarDays, "Planning"],
    [ClipboardList, "Présences"],
    [NotebookPen, "Notes"],
    [Wallet, "Paiements"],
  ];
  return (
    <div className="familyHome">
      <header>
        {data?.branding?.logo ? (
          <img className="centreLogo" src={data.branding.logo} alt="Logo" />
        ) : (
          <GraduationCap />
        )}
        <b>{data?.branding?.legal || "EduMate"}</b>
        <LanguageSwitch />
      </header>
      {error && <p role="alert">{t(error)}</p>}
      {!device ? (
        <section>
          <h2>{t("Espace familles")}</h2>
          {invite && !closed ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const remember = e.target.elements.remember.checked;
                wait(true);
                try {
                  const { device } = await call("activate", invite);
                  const id = crypto.randomUUID();
                  const storage = remember ? localStorage : sessionStorage;
                  storage["edu:family:" + id] =
                    invite.split(".")[0] + "." + device;
                  location.replace("/?famille=" + id);
                } catch (e) {
                  fail(e.message);
                  wait(false);
                }
              }}
            >
              <p>
                {t(
                  "Accès personnel en lecture seule. Ouvrez ce lien sur votre appareil.",
                )}
              </p>
              <label className="choice">
                <input type="checkbox" name="remember" />
                {t("Mémoriser sur cet appareil privé pendant 30 jours")}
              </label>
              <button disabled={busy} className="primary">
                {t("Activer mon accès")}
              </button>
            </form>
          ) : (
            <p>{t("Demandez une invitation au centre.")}</p>
          )}
        </section>
      ) : (
        <>
          <header>
            <b>{data?.centre || t("Espace familles")}</b>
            <button
              aria-label={t("Actualiser")}
              onClick={() => refresh((x) => x + 1)}
            >
              <RefreshCw />
            </button>
            <button
              className="link"
              onClick={() => {
                call("logout", device).catch(() =>
                  fail(
                    "Déconnexion locale uniquement. Contactez le centre pour révoquer cet accès.",
                  ),
                );
                forget();
              }}
            >
              {t("Déconnexion")}
            </button>
          </header>
          {data && (
            <>
              {response.children && (
                <label>
                  {t("Solde familial")} ·{" "}
                  {money(
                    response.children
                      .flatMap((c) => c.bills)
                      .reduce((n, b) => n + b.remaining, 0),
                  )}
                  <select
                    value={child}
                    onChange={(e) => {
                      selectChild(+e.target.value);
                      change(0);
                    }}
                  >
                    {response.children.map((c, i) => (
                      <option key={i} value={i}>
                        {c.name} ·{" "}
                        {money(c.bills.reduce((n, b) => n + b.remaining, 0))}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="familyHero">
                <small>
                  {t(data.audience)} · {date(data.day)}
                </small>
                <h1>{data.name}</h1>
                <button onClick={() => change(3)}>
                  {t("Reste")} ·{" "}
                  {money(data.bills.reduce((sum, b) => sum + b.remaining, 0))}
                </button>
              </div>
              {localStorage[key] && (
                <small>
                  {t(
                    "Ajoutez cette page aux favoris pour revenir sur cet appareil.",
                  )}
                </small>
              )}
              <FamilyJournal data={data} />
              <FamilyAlerts data={data} change={change} money={money} />
              {data.news.length > 0 && (
                <section>
                  <h2>{t("Annonces")}</h2>
                  {data.news.map((n, i) => (
                    <div key={i} className="row">
                      <span>
                        {n.body}
                        <small>
                          {n.title
                            ? n.title + " · " + n.level
                            : t("Tout le centre")}{" "}
                          · {date(n.day)}
                        </small>
                      </span>
                    </div>
                  ))}
                </section>
              )}
              <div className="familyTabs">
                {tabs.map(([Icon, x], i) => (
                  <button
                    key={x}
                    aria-pressed={tab === i}
                    onClick={() => change(i)}
                  >
                    <Icon />
                    {t(x)}
                  </button>
                ))}
              </div>
              <section>
                <h2>
                  {t(
                    ["14 prochains jours", "Présences", "Notes", "Échéances"][
                      tab
                    ],
                  )}
                </h2>
                {![data.agenda, data.attendance, data.grades, data.bills][tab]
                  .length && (
                  <p>{t(tab === 3 ? "Aucun impayé" : "Aucune donnée")}</p>
                )}
                {tab === 0 &&
                  data.agenda.map((g, i) => (
                    <div key={i} className="row">
                      <span className="grow">
                        <small>{date(g.date)}</small>
                        {g.title} · {g.level}
                        {g.exam && (
                          <small className="examLabel">
                            {t("Examen")} · {g.exam}
                          </small>
                        )}
                        <small>
                          {!g.cancelled &&
                            g.teacher + " · " + t("Salle") + " " + g.room}
                        </small>
                      </span>
                      <b>
                        {g.cancelled ? (
                          t("Annulé")
                        ) : (
                          <>
                            <bdi dir="ltr">
                              {g.time} – {finish(g)}
                            </bdi>
                            {g.changed && (
                              <small>
                                {t(g.makeup ? "Rattrapage" : "Modifié")}
                              </small>
                            )}
                          </>
                        )}
                      </b>
                    </div>
                  ))}
                {tab === 1 &&
                  data.attendance.map((r, i) => (
                    <div key={i} className="row">
                      <span className="grow">
                        {r.title} · {r.level}
                        <small>{date(r.day)}</small>
                      </span>
                      <b className={r.value === "A" ? "danger" : ""}>
                        {t({ P: "Présent", A: "Absent", R: "Retard" }[r.value])}
                      </b>
                    </div>
                  ))}
                {tab === 2 && <FamilyProgress key={child} data={data} />}
                {tab === 2 && !!data.grades.length && (
                  <Results years={data.years} rows={data.grades} />
                )}
                {tab === 3 && (
                  <>
                    {data.credit > 0 && (
                      <p>
                        {t("Crédit disponible")} · {money(data.credit)}
                      </p>
                    )}
                    {data.bills.map((b) => (
                      <div key={b.month + b.due} className="row">
                        <span className="grow">
                          {b.month}
                          <small>
                            {t("Échéance")} · {date(b.due)}
                          </small>
                        </span>
                        <b>{money(b.remaining)}</b>
                      </div>
                    ))}
                    {!!response.receipts?.length && response.children && (
                      <>
                        <h2>{t("Reçus familiaux")}</h2>
                        {[
                          ...new Set(response.receipts.map((p) => p.receipt)),
                        ].map((id) => {
                          const lines = response.receipts.filter(
                            (p) => p.receipt === id,
                          );
                          return (
                            <details key={id}>
                              <summary>
                                {t("Reçu familial")} #{id} ·{" "}
                                {money(lines.reduce((n, p) => n + p.amount, 0))}
                              </summary>
                              <p>
                                {data.centre} · {date(lines[0].day)} ·{" "}
                                {t(lines[0].method)}
                              </p>
                              {lines.map((p) => (
                                <p key={p.id}>
                                  {p.payer} · {p.month} · #{p.id} ·{" "}
                                  {money(p.amount)}
                                </p>
                              ))}
                              <button
                                onClick={(e) => {
                                  document
                                    .querySelectorAll(".familyHome details")
                                    .forEach(
                                      (d) =>
                                        (d.open =
                                          d === e.target.closest("details")),
                                    );
                                  window.print();
                                }}
                              >
                                {t("Imprimer")}
                              </button>
                            </details>
                          );
                        })}
                      </>
                    )}
                    <h2>{t("Reçus")}</h2>
                    {data.receipts.map((p) => (
                      <details key={p.id}>
                        <summary>
                          {t("Reçu n°")} {String(p.id).padStart(4, "0")} ·{" "}
                          {money(p.amount)}
                        </summary>
                        <p>
                          {data.centre} · {data.name}
                        </p>
                        <p>
                          {p.day || p.month} · {t(p.method || "Non précisé")}
                        </p>
                        <p>
                          {p.product ||
                            t(
                              p.advance
                                ? "Avance"
                                : p.quantity
                                  ? "Pack prépayé"
                                  : "Tarif mensuel",
                            )}{" "}
                          · {p.month}
                        </p>
                        <button
                          className="link"
                          onClick={(e) => {
                            document
                              .querySelectorAll(".familyHome details")
                              .forEach(
                                (d) =>
                                  (d.open = d === e.target.closest("details")),
                              );
                            window.print();
                          }}
                        >
                          {t("Imprimer")}
                        </button>
                      </details>
                    ))}
                  </>
                )}
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}

function FamilyAlerts({ data, change, money }) {
  const { t } = useLocale();
  const tomorrow = addDays(data.day, 1);
  const due = data.bills
    .filter((x) => x.due <= data.day)
    .reduce((n, b) => n + b.remaining, 0);
  const absences = data.attendance.filter(
    (a) => a.day === data.day && a.value === "A",
  );
  const next = data.agenda.filter((g) => g.date === tomorrow && !g.cancelled);
  const changes = data.agenda.filter(
    (g) => g.date <= tomorrow && (g.changed || g.cancelled),
  );
  if (
    !due &&
    !absences.length &&
    !next.length &&
    !changes.length &&
    !data.packDeadlines.length
  )
    return null;
  return (
    <section className="familyAlerts">
      <h2>{t("Rappels")}</h2>
      {due > 0 && (
        <button onClick={() => change(3)}>
          {t("Solde exigible")} · {money(due)}
        </button>
      )}
      {absences.length > 0 && (
        <button onClick={() => change(1)}>
          {t("Absences du jour")} · {absences.map((a) => a.title).join(", ")}
        </button>
      )}
      {changes.length > 0 && (
        <button onClick={() => change(0)}>
          {t("Changements de planning")} · {changes.length}
        </button>
      )}
      {next.length > 0 && (
        <button onClick={() => change(0)}>
          {t("Cours de demain")} · {next.length} · {next[0].time}
        </button>
      )}
      {data.packDeadlines.map((p, i) => (
        <p key={i}>
          {t("Fin de pack")} · {p.title} · {p.level} · <bdi>{p.deadline}</bdi>
        </p>
      ))}
    </section>
  );
}
