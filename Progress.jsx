import React, { useMemo, useState } from "react";
import { useLocale } from "./Locale";
import { comparison, progress } from "./progress.mjs";
import { matchesPerson } from "./Productivity";
import { Paged } from "./Paged";

const mark = (n, locale) =>
  n == null
    ? "—"
    : n.toLocaleString(locale, { maximumFractionDigits: 2 }) + " / 20";
const rate = (x) =>
  x.total ? Math.round((x.attended * 100) / x.total) + "%" : "—";
function Comparison({ row }) {
  const { t, locale } = useLocale();
  return (
    <div className="monthComparison">
      {[row.before, row.now].map((x) => (
        <div key={x.month}>
          <bdi>{x.month}</bdi>
          <small>
            {t("Moyenne pondérée")} · {x.results.length} {t("notes saisies")}
          </small>
          <bdi>{mark(x.average, locale)}</bdi>
          <progress
            max="20"
            value={x.average ?? 0}
            aria-label={t("Moyenne pondérée") + " " + x.month}
          />
          <small>
            {t("Présences")} · {rate(x)} ({x.attended}/{x.total})
          </small>
          <small>
            {t("Absences")} · {x.absent} · {t("Retards")} · {x.late}
          </small>
        </div>
      ))}
    </div>
  );
}
function Summary({ row }) {
  const { t, locale } = useLocale();
  return (
    <>
      <Comparison row={row} />
      {row.change !== null && (
        <p>
          {t("Évolution de la moyenne")} ·{" "}
          <bdi>
            {row.change > 0 ? "+" : ""}
            {row.change.toLocaleString(locale, { maximumFractionDigits: 2 })}
          </bdi>
        </p>
      )}
      {row.now.results.map((r, i) => (
        <div key={i} className="row">
          <span className="grow">
            {r.title} · {r.level}
            <small>
              {r.assessment} · {r.day} · ×{r.weight ?? 1}
            </small>
          </span>
          <bdi>{mark(r.value, locale)}</bdi>
        </div>
      ))}
      <small>
        {t(
          "Les retards comptent comme présences. Les notes manquantes sont exclues.",
        )}
      </small>
    </>
  );
}
export function FamilyProgress({ data }) {
  const { t } = useLocale();
  const [month, select] = useState(data.day.slice(0, 7));
  const months = [
    ...new Set(
      [
        data.day,
        ...data.grades.map((r) => r.day),
        ...data.attendance.map((r) => r.day),
      ].map((d) => d.slice(0, 7)),
    ),
  ]
    .sort()
    .reverse();
  return (
    <div className="familyProgress">
      <label>
        {t("Bilan mensuel")}
        <select value={month} onChange={(e) => select(e.target.value)}>
          {months.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <Summary row={comparison(month, data.grades, data.attendance)} />
    </div>
  );
}
export function ProgressReport({ data, m }) {
  const { t } = useLocale();
  const row = progress(data, m.month, m.group).rows.find(
    (r) => r.student.id === m.s,
  );
  if (!row) return <p>{t("Aucune donnée")}</p>;
  const group = data.groups.find((g) => g.id === m.group);
  return (
    <>
      <div className="receipt paper monthlyPaper">
        {data.branding?.logo && (
          <img className="centreLogo" src={data.branding.logo} alt="Logo" />
        )}
        <b>
          {data.branding?.legal || data.centre || "Centre Atlas"} · {data.day}
        </b>
        <h2>
          {t("Bilan mensuel")} · {m.month}
        </h2>
        <h3>
          {row.student.name} · #{m.s}
        </h3>
        <p>
          {group ? group.title + " · " + group.level : t("Groupes actuels")}
        </p>
        <Summary row={row} />
      </div>
      <button className="primary" onClick={() => window.print()}>
        {t("Imprimer")}
      </button>
    </>
  );
}
export function ProgressDashboard({ data, month, group, director, show }) {
  const { t, locale } = useLocale();
  const [query, search] = useState(""),
    [mode, filter] = useState("all");
  const { rows, teachers } = useMemo(
    () => progress(data, month, group),
    [data, month, group],
  );
  const modes = [
    ["all", "Élèves", () => true],
    ["alert", "À suivre", (r) => r.alert],
    ["priority", "Prioritaires", (r) => r.priority],
    ["repeated", "Absences répétées", (r) => r.repeated],
    ["low", "Sous 10 / 20", (r) => r.weak.length],
    ["drop", "Baisse de moyenne", (r) => r.decline],
  ];
  const list = rows
    .filter(modes.find((x) => x[0] === mode)[2])
    .filter((r) => matchesPerson(r.student, query));
  return (
    <section className="progressDesk">
      <h2>
        {t("Suivi pédagogique")} · {month}
      </h2>
      <div className="signalFilters">
        {modes.map(([key, label, test]) => (
          <button
            key={key}
            aria-pressed={mode === key}
            onClick={() => filter(key)}
          >
            {t(label)} <b>{rows.filter(test).length}</b>
          </button>
        ))}
      </div>
      <details>
        <summary>{t("Critères de suivi")}</summary>
        <p>
          {t(
            "À suivre dès deux absences, une moyenne de groupe sous 10/20 ou une baisse de 3 points par rapport au mois précédent.",
          )}
        </p>
        <p>
          {t(
            "Priorité dès trois absences ou deux absences avec une difficulté scolaire. Vérifiez le contexte avec la famille.",
          )}
        </p>
        <small>
          {t(
            "Les retards comptent comme présences. Les notes manquantes sont exclues.",
          )}
        </small>
      </details>
      {director && (
        <details>
          <summary>{t("Activité des professeurs")}</summary>
          <small>
            {t(
              "Présence des élèves sur les séances confirmées, remplacements inclus.",
            )}
          </small>
          {!teachers.length && <p>{t("Aucune donnée")}</p>}
          {teachers.map((x) => (
            <div className="row" key={x.id}>
              <span className="grow">
                <b>{x.name}</b>
                <small>
                  {x.confirmed} {t("confirmées")} · {x.minutes} min ·{" "}
                  {x.pending} {t("à confirmer")}
                </small>
              </span>
              <span>
                {rate(x)}
                <small>
                  {x.attended}/{x.total}
                </small>
              </span>
            </div>
          ))}
        </details>
      )}
      <input
        type="search"
        value={query}
        onChange={(e) => search(e.target.value)}
        placeholder={t("Rechercher un élève")}
        aria-label={t("Rechercher un élève")}
      />
      {!list.length && <p>{t("Aucune donnée")}</p>}
      <Paged key={mode + query} items={list} size={25}>
        {(r) => (
          <article className="progressStudent" key={r.student.id}>
            <header>
              <b>
                {r.student.name} · #{r.student.id}
              </b>
              {r.alert && (
                <strong className={r.priority ? "danger" : ""}>
                  {t(r.priority ? "Prioritaire" : "À suivre")}
                </strong>
              )}
            </header>
            <small>
              {t("Moyenne pondérée")} · <bdi>{mark(r.now.average, locale)}</bdi>{" "}
              · {t("Présences")} · {rate(r.now)} · {t("Absences")} ·{" "}
              {r.now.absent}
            </small>
            {r.weak.map((g) => (
              <small key={g.id} className="danger">
                {g.title} · {g.level} · <bdi>{mark(g.score, locale)}</bdi>
              </small>
            ))}
            {r.change !== null && (
              <small className={r.decline ? "danger" : ""}>
                {t("Évolution de la moyenne")} ·{" "}
                <bdi>
                  {r.change > 0 ? "+" : ""}
                  {r.change.toLocaleString(locale, {
                    maximumFractionDigits: 2,
                  })}
                </bdi>
              </small>
            )}
            <div className="actions">
              <button
                className="link"
                onClick={() =>
                  show({
                    action: "progressReport",
                    month,
                    group,
                    s: r.student.id,
                  })
                }
              >
                {t("Bilan mensuel")}
              </button>
              {director && r.pending.length > 0 && (
                <button
                  className="link"
                  onClick={() =>
                    show({
                      action: "follow",
                      day: data.day,
                      a: r.pending[0],
                      student: r.student,
                    })
                  }
                >
                  {t("Suivi de l’absence")} · {r.pending[0].date}
                </button>
              )}
            </div>
          </article>
        )}
      </Paged>
    </section>
  );
}
