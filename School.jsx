import { ProgressReport } from "./Progress.jsx";
import { trialSeats } from "./scheduling.mjs";
import React, { useState } from "react";
import { Printer, CalendarPlus, GraduationCap } from "lucide-react";
import { useLocale } from "./Locale";
import { occurrence } from "./calendar.mjs";
import { weightedAverage, inPeriod, studentResults } from "./results.mjs";
import { matchesPerson } from "./Productivity";

export const schoolTitles = {
  schoolYear: "Année scolaire",
  exam: "Planifier un examen",
  cancelExam: "Retirer l’examen",
  reportCard: "Bulletin de notes",
  progressReport: "Bilan mensuel",
  promote: "Réinscription groupée",
};
const groupName = (g) => g.title + " · " + g.level;
function average(rows, locale) {
  const n = weightedAverage(rows);
  return n === null
    ? "—"
    : n.toLocaleString(locale, { maximumFractionDigits: 2 }) + " / 20";
}

export function SchoolTools({ data, role, show, group }) {
  const { t } = useLocale();
  const active = data.years.find(
    (y) => y.start <= data.day && data.day <= y.end,
  );
  const previous = active && data.years.find((y) => y.end < active.start);
  return (
    <section className="schoolTools">
      <header>
        <h2>{t("Année scolaire")}</h2>
        <b>{active?.label || t("Aucune année active")}</b>
      </header>
      <div className="links">
        {role === "Direction" && (
          <button
            className="link"
            onClick={() => show({ action: "schoolYear" })}
          >
            <CalendarPlus />
            {t("Ajouter une année")}
          </button>
        )}
        {role !== "Secrétariat" && (
          <button
            disabled={!group || !data.years.length}
            className="link"
            onClick={() => show({ action: "exam", g: group.id })}
          >
            {t("Planifier un examen")}
          </button>
        )}
        <button
          className="link"
          disabled={!data.students.length}
          onClick={() => show({ action: "reportCard" })}
        >
          <GraduationCap />
          {t("Bulletins")}
        </button>
        {role === "Direction" && previous && (
          <button
            className="link"
            onClick={() => show({ action: "promote", year: active, previous })}
          >
            {t("Réinscription groupée")}
          </button>
        )}
      </div>
      {data.years.length > 0 && (
        <details>
          <summary>{t("Calendrier scolaire")}</summary>
          {data.years.map((y) => (
            <p key={y.id}>
              <b>{y.label}</b> ·{" "}
              <bdi>
                {y.start} – {y.end}
              </bdi>
              <small>
                {t("Début du semestre 2")} · {y.split}
              </small>
            </p>
          ))}
        </details>
      )}
    </section>
  );
}

function YearForm({ data, save, busy }) {
  const { t } = useLocale();
  const year = +data.day.slice(0, 4) - (data.day.slice(5, 7) < "09" ? 1 : 0);
  const [base, set] = useState(
    data.years.length ? +data.years[0].end.slice(0, 4) : year,
  );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save({
          action: "schoolYear",
          ...Object.fromEntries(new FormData(e.target)),
        });
      }}
    >
      <label>
        {t("Année de début")}
        <input
          type="number"
          value={base}
          min="2000"
          max="2098"
          required
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <div className="yearDates" key={base}>
        <label>
          {t("Nom de l’année")}
          <input
            name="label"
            required
            maxLength={60}
            defaultValue={base + " / " + (+base + 1)}
          />
        </label>
        {[
          ["start", "Début du semestre 1", base + "-09-01"],
          ["split", "Début du semestre 2", +base + 1 + "-02-01"],
          ["end", "Fin de l’année", +base + 1 + "-08-31"],
        ].map(([name, label, date]) => (
          <label key={name}>
            {t(label)}
            <input type="date" name={name} required defaultValue={date} />
          </label>
        ))}
      </div>
      <small>
        {t(
          "Vérifiez les dates avant validation. Les années ne peuvent pas se chevaucher.",
        )}
      </small>
      <button className="primary" disabled={busy}>
        {t("Créer l’année")}
      </button>
    </form>
  );
}
function ExamForm({ data, m, save, busy }) {
  const { t } = useLocale();
  const [group, pick] = useState(m.g),
    [date, set] = useState(data.day);
  const g = data.groups.find((x) => x.id === group);
  const slot = date && g && occurrence(g, date, data.closures);
  const year = data.years.find((y) => y.start <= date && date <= y.end);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = e.target.elements;
        save({
          action: "exam",
          g: group,
          date,
          title: f.title.value,
          weight: +f.weight.value,
        });
      }}
    >
      <label>
        {t("Groupe")}
        <select value={group} onChange={(e) => pick(+e.target.value)}>
          {data.groups
            .filter((x) => !x.temporary)
            .map((x) => (
              <option key={x.id} value={x.id}>
                {groupName(x)}
              </option>
            ))}
        </select>
      </label>
      <label>
        {t("Date")}
        <input
          type="date"
          min={data.day}
          value={date}
          onChange={(e) => set(e.target.value)}
          required
        />
      </label>
      <small>
        {!year
          ? t("Date hors année scolaire")
          : slot
            ? [
                year.label,
                slot.time,
                slot.teacher,
                t("Salle") + " " + slot.room,
              ].join(" · ")
            : t("Aucune séance prévue.")}
      </small>
      <label>
        {t("Intitulé")}
        <input name="title" required minLength={2} maxLength={160} />
      </label>
      <Weight />
      <button disabled={busy || !slot || !year} className="primary">
        {t("Planifier")}
      </button>
    </form>
  );
}
export function Weight({ value = 1, readOnly }) {
  const { t } = useLocale();
  return (
    <label>
      {t("Coefficient")}
      <input
        type="number"
        min="1"
        max="100"
        name="weight"
        defaultValue={value}
        required
        readOnly={readOnly}
      />
    </label>
  );
}

export function Results({ years, rows }) {
  const { t, locale } = useLocale();
  const [id, select] = useState(0),
    [semester, set] = useState(0);
  const year = years.find((y) => y.id === id);
  const list = rows.filter((r) => inPeriod(r.day, year, semester));
  const groups = new Map();
  for (const row of list) {
    const key = row.g ?? groupName(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return (
    <>
      {!!years.length && (
        <div className="pair resultFilters">
          <select
            aria-label={t("Année scolaire")}
            value={id}
            onChange={(e) => {
              select(+e.target.value);
              set(0);
            }}
          >
            <option value="0">{t("Toutes les années")}</option>
            {years.map((y) => (
              <option key={y.id} value={y.id}>
                {y.label}
              </option>
            ))}
          </select>
          <select
            aria-label={t("Semestre")}
            value={semester}
            disabled={!year}
            onChange={(e) => set(+e.target.value)}
          >
            <option value="0">{t("Année complète")}</option>
            <option value="1">{t("Semestre")} 1</option>
            <option value="2">{t("Semestre")} 2</option>
          </select>
        </div>
      )}
      <p>
        {year?.label || t("Toutes les années")}
        {semester ? " · " + t("Semestre") + " " + semester : ""}
      </p>
      {list.length ? (
        <>
          <div className="averageLine">
            <b>{t("Moyenne pondérée")}</b>
            <bdi dir="ltr">{average(list, locale)}</bdi>
          </div>
          {[...groups.values()].map((entries, i) => (
            <div className="courseResults" key={i}>
              <header>
                <b>{groupName(entries[0])}</b>
                <bdi dir="ltr">{average(entries, locale)}</bdi>
              </header>
              {entries.map((r, j) => (
                <div className="row" key={j}>
                  <span className="grow">
                    {r.assessment}
                    <small>
                      {r.day} · {t("Coefficient")} {r.weight}
                    </small>
                  </span>
                  <bdi dir="ltr">{r.value} / 20</bdi>
                </div>
              ))}
            </div>
          ))}
        </>
      ) : (
        <p>{t("Aucune note pour cette sélection.")}</p>
      )}
    </>
  );
}
function ReportCard({ data, m }) {
  const { t } = useLocale();
  const [id, pick] = useState(m.s || 0),
    [query, search] = useState("");
  const s = data.students.find((x) => x.id === id);
  const history = data.promotions?.filter((p) => p.s === id) || [];
  const name = (id) => groupName(data.groups.find((g) => g.id === id));
  return (
    <>
      <input
        type="search"
        value={query}
        onChange={(e) => {
          search(e.target.value);
          pick(0);
        }}
        placeholder={t("Nom ou téléphone")}
      />
      <select
        aria-label={t("Élève")}
        value={id}
        onChange={(e) => pick(+e.target.value)}
      >
        <option value="0">{t("Choisir un élève")}</option>
        {data.students
          .filter((x) => matchesPerson(x, query))
          .map((x) => (
            <option key={x.id} value={x.id}>
              {x.name} #{x.id}
            </option>
          ))}
      </select>
      {s && (
        <>
          <div className="receipt paper reportCard">
            {data.branding?.logo && (
              <img className="centreLogo" src={data.branding.logo} alt="Logo" />
            )}
            <b>
              {data.branding?.legal || data.centre || "Centre Atlas"} ·{" "}
              {data.day}
            </b>
            <h2>{t("Bulletin de notes")}</h2>
            <b>
              {s.name} #{s.id}
            </b>
            <Results
              key={s.id}
              years={data.years}
              rows={studentResults(data, s.id)}
            />
          </div>
          <button className="primary" onClick={() => window.print()}>
            <Printer />
            {t("Imprimer")}
          </button>
          {history.length > 0 && (
            <>
              <h3>{t("Historique des réinscriptions")}</h3>
              {history.map((h) => (
                <p key={h.id}>
                  {h.day} · {name(h.origin)} → {name(h.destination)}
                  <small>
                    {h.actor} · {h.fee} {t("DH")}
                  </small>
                </p>
              ))}
            </>
          )}
        </>
      )}
    </>
  );
}

function Promote({ m, data, busy, save }) {
  const { t, locale } = useLocale();
  const [from, origin] = useState(0),
    [to, target] = useState(0),
    [ids, select] = useState([]);
  const g = data.groups.find((x) => x.id === to);
  const rows = data.students.filter(
    (s) =>
      !s.archived &&
      s.joined <= m.previous.end &&
      s.ids.includes(from) &&
      !s.ids.includes(to) &&
      !data.promotions.some(
        (p) => p.yearId === m.year.id && p.origin === from && p.s === s.id,
      ),
  );
  const selected = rows.filter((s) => ids.includes(s.id));
  const previousGrades = data.grades.filter(
    (a) => a.g === from && inPeriod(a.day, m.previous),
  );
  const max = g
    ? Math.min(
        100,
        g.capacity - g.count - trialSeats(data.leads, g.id, data.day),
      )
    : 0;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save({
          action: "promote",
          yearId: m.year.id,
          previousId: m.previous.id,
          origin: from,
          destination: to,
          fee: g.fee,
          rows: selected.map(({ id, revision }) => ({ s: id, revision })),
          confirm: true,
        });
      }}
    >
      <b>
        {m.previous.label} → {m.year.label}
      </b>
      <label>
        {t("Groupe de départ")}
        <select
          value={from}
          onChange={(e) => {
            origin(+e.target.value);
            target(0);
            select([]);
          }}
        >
          <option value="0">{t("Sélectionner")}</option>
          {data.groups
            .filter(
              (x) => x.start <= m.previous.end && x.end >= m.previous.start,
            )
            .map((x) => (
              <option key={x.id} value={x.id}>
                {groupName(x)}
              </option>
            ))}
        </select>
      </label>
      <label>
        {t("Groupe de destination")}
        <select
          disabled={!from}
          value={to}
          onChange={(e) => {
            target(+e.target.value);
            select([]);
          }}
        >
          <option value="0">{t("Sélectionner")}</option>
          {data.groups
            .filter(
              (x) => x.id !== from && x.end >= data.day && x.start <= data.day,
            )
            .map((x) => (
              <option key={x.id} value={x.id}>
                {groupName(x)}
              </option>
            ))}
        </select>
      </label>
      {g && (
        <>
          <b>
            {g.fee} {t("DH/mois")} ·{" "}
            {g.capacity - g.count - trialSeats(data.leads, g.id, data.day)}{" "}
            {t("places")}
          </b>
          <small>
            {t(
              "Moyenne du groupe de départ sur l’année précédente. Sélectionnez jusqu’à 100 élèves.",
            )}
          </small>
          <button
            type="button"
            className="link"
            onClick={() =>
              select(ids.length ? [] : rows.slice(0, max).map((s) => s.id))
            }
          >
            {t(
              ids.length
                ? "Tout désélectionner"
                : "Sélectionner les places disponibles",
            )}
          </button>
          {!rows.length && <p>{t("Aucun élève admissible.")}</p>}
          <div className="scroll">
            {rows.map((s) => (
              <label className="choice" key={s.id}>
                <input
                  type="checkbox"
                  checked={ids.includes(s.id)}
                  disabled={!ids.includes(s.id) && ids.length >= max}
                  onChange={(e) =>
                    select(
                      e.target.checked
                        ? [...ids, s.id]
                        : ids.filter((i) => i !== s.id),
                    )
                  }
                />
                <span className="grow">
                  {s.name} #{s.id}
                </span>
                <bdi dir="ltr">
                  {average(
                    previousGrades.map((a) => ({
                      weight: a.weight,
                      value: a.scores[s.id],
                    })),
                    locale,
                  )}
                </bdi>
              </label>
            ))}
          </div>
          <small>
            {t(
              "Le groupe sera remplacé et la mensualité recalculée. Les autres groupes sont conservés. Renouvelez les accès famille.",
            )}
          </small>
          <label
            className="choice"
            key={JSON.stringify([
              from,
              to,
              g.fee,
              selected.map((s) => [s.id, s.revision]),
            ])}
          >
            <input type="checkbox" required />
            {t("Je confirme les réinscriptions")}
          </label>
          <button
            className="primary"
            disabled={
              busy ||
              !selected.length ||
              selected.length > max ||
              selected.length !== ids.length
            }
          >
            {t("Réinscrire")} · {selected.length}
          </button>
        </>
      )}
    </form>
  );
}
export function SchoolForm(props) {
  const { t } = useLocale();
  const { m, save, busy } = props;
  if (m.action === "cancelExam")
    return (
      <>
        <p>
          {m.a.title} · {m.a.day}
        </p>
        <button
          className="primary"
          disabled={busy}
          onClick={() =>
            save({
              action: "cancelExam",
              id: m.a.id,
              version: m.a.version,
              g: m.a.g,
            })
          }
        >
          {t("Confirmer le retrait")}
        </button>
      </>
    );
  const Component = {
    schoolYear: YearForm,
    exam: ExamForm,
    reportCard: ReportCard,
    progressReport: ProgressReport,
    promote: Promote,
  }[m.action];
  return <Component {...props} />;
}

export function ExamBadge({ data, group, day }) {
  const { t } = useLocale();
  const exam = data.grades.find(
    (a) => a.g === group && a.day === day && a.scheduled,
  );
  return exam ? (
    <small className="examBadge">
      {t("Examen")} · {exam.title}
    </small>
  ) : null;
}
