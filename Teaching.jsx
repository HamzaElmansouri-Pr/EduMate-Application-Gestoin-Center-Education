import { ProgressDashboard } from "./Progress.jsx";
import {
  Requests,
  ReviewLeave,
  JournalList,
  JournalForm,
} from "./TeacherPortal";
import { SchoolTools, Weight } from "./School";
import { useLocale } from "./Locale";
import React, { useState } from "react";
import { Printer, ChevronRight, Clock3, GraduationCap } from "lucide-react";
const money = (n) => n.toLocaleString("fr-FR") + " DH";
export const hours = (n) =>
  Math.floor(n / 60) + " h " + String(n % 60).padStart(2, "0");
const mean = (scores) => {
  const values = Object.values(scores);
  return values.length
    ? (values.reduce((n, v) => n + v, 0) / values.length).toLocaleString(
        "fr-FR",
        { maximumFractionDigits: 2 },
      ) + " / 20"
    : "—";
};
export const scheme = (a, t = (x) => x) =>
  !a
    ? t("Accord à définir")
    : t(a.kind) +
      " · " +
      a.rate +
      { Fixe: " DH/mois", Horaire: " DH/h", Pourcentage: " %" }[a.kind];
export const teachingTitles = {
  journal: "Cahier de textes",
  decideLeave: "Examiner la demande",
  withdrawLeave: "Retirer la demande",
  assess: "Évaluation",
  follow: "Suivi de l’absence",
  teach: "Confirmer la séance",
  contract: "Accord de rémunération",
  disburse: "Versement au professeur",
  statement: "Relevé mensuel",
  approve: "Valider le mois",
};
export function Teaching({ data, role, show, initialTab = 0 }) {
  const { t } = useLocale();
  const { groups, students, lessons, grades, absences, day, team, statements } =
    data;
  const director = role === "Direction",
    teacher = role === "Professeur";
  const [tab, change] = useState(initialTab),
    [month, select] = useState(day.slice(0, 7)),
    [filter, pick] = useState("");
  const gradable = groups.filter(
    (g) => !g.temporary && (!filter || g.id === Number(filter)),
  );
  const byGroup = new Map(groups.map((g) => [g.id, g]));
  const names = new Map(students.map((s) => [s.id, s.name]));
  const visible = (x) => !filter || x.g === Number(filter);
  const remaining = absences.filter((a) => !a.done && visible(a)).length;
  const open = (action, values = {}) => show({ day, action, ...values });
  const visibleClasses = lessons.filter(
    (x) => visible(x) && x.date.startsWith(month),
  );
  const periods = Array.from(
    new Set([
      day.slice(0, 7),
      ...(data.payMonths || []),
      ...lessons.map((l) => l.date.slice(0, 7)),
      ...grades.filter((a) => a.day <= day).map((a) => a.day.slice(0, 7)),
    ]),
  )
    .sort()
    .reverse();
  return (
    <div className="finance teaching">
      <div className="tabs">
        {[
          "Séances",
          "Notes",
          "Absences",
          ...(team
            ? ["Rémunération", "Cahier de textes", "Demandes", "Progression"]
            : []),
        ].map((title, i) => (
          <button
            key={t(title)}
            className={tab === i ? "active" : ""}
            onClick={() => {
              if (i === 6 && byGroup.get(+filter)?.temporary) pick("");
              change(i);
            }}
          >
            {t(title)}
          </button>
        ))}
      </div>
      <header>
        {tab !== 3 && tab !== 5 && (
          <select
            aria-label={t("Filtrer par groupe")}
            value={filter}
            onChange={(e) => pick(e.target.value)}
          >
            <option value="">{t("Tous les groupes")}</option>
            {groups
              .filter((g) => tab !== 6 || !g.temporary)
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title} · {g.level}
                </option>
              ))}
          </select>
        )}
        {(tab === 0 || tab === 3 || tab === 4 || tab === 6) && (
          <select
            aria-label={t("Mois du suivi")}
            value={month}
            onChange={(e) => select(e.target.value)}
          >
            {periods.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        )}
      </header>
      {tab === 6 && team && (
        <ProgressDashboard
          key={month + ":" + filter}
          data={data}
          month={month}
          group={Number(filter)}
          director={director}
          show={show}
        />
      )}
      {tab === 4 && team && (
        <JournalList data={data} lessons={visibleClasses} show={show} />
      )}
      {tab === 5 && team && (
        <Requests teacher={teacher} data={data} show={show} />
      )}
      {tab === 0 && (
        <section>
          <header>
            <h2>{t("Séances avec appel")}</h2>
            <small>
              {visibleClasses.filter((x) => x.confirmed).length}{" "}
              {t("confirmées")}
            </small>
          </header>
          {!visibleClasses.length && (
            <p>
              {t(
                "Enregistrez l’appel dans le planning pour retrouver une séance ici.",
              )}
            </p>
          )}
          {visibleClasses.map((l) => (
            <div className="row" key={l.date + "-" + l.g}>
              <span className="tile c0">
                <Clock3 />
              </span>
              <span className="grow">
                <b>
                  {l.title} · {l.level}
                </b>
                <small>
                  {l.date} · {l.time} · {l.duration} min
                </small>
                <small>
                  {l.teacherName}
                  {l.plannedCover || (l.confirmed && l.assigned !== l.confirmed)
                    ? " · Remplacement"
                    : ""}
                </small>
              </span>
              {l.confirmed ? (
                <span className="tag done">{t("Confirmée")}</span>
              ) : director ? (
                <button className="link" onClick={() => open("teach", { l })}>
                  {t("Confirmer")}
                </button>
              ) : (
                <small>{t("À confirmer")}</small>
              )}
            </div>
          ))}
        </section>
      )}
      {tab === 1 && (
        <SchoolTools data={data} role={role} show={show} group={gradable[0]} />
      )}
      {tab === 1 && (
        <section>
          <header>
            <h2>{t("Évaluations")}</h2>
            {(teacher || director) && (
              <button
                className="link"
                disabled={!gradable.length}
                onClick={() => open("assess", { g: gradable[0].id })}
              >
                {t("+ Évaluation")}
              </button>
            )}
          </header>
          {!grades.some(visible) && (
            <p>{t("Aucune note pour cette sélection.")}</p>
          )}
          {grades.filter(visible).map((a) => (
            <div key={a.id} className="examLine">
              <button
                disabled={a.day > day}
                key={a.id}
                className="row"
                onClick={() =>
                  open("assess", { g: a.g, a, readOnly: !director && !teacher })
                }
              >
                <span className="tile c1">
                  <GraduationCap />
                </span>
                <span className="grow">
                  <b>{a.title}</b>
                  <small>
                    {byGroup.get(a.g)?.title} · {byGroup.get(a.g)?.level} ·{" "}
                    {a.day}
                  </small>
                  <small>
                    {a.scheduled ? t("Examen") + " · " : ""}
                    {t("Coefficient")} {a.weight} ·{" "}
                    {Object.keys(a.scores).length} {t("notes")} · {a.actor}
                  </small>
                </span>
                <b>{a.day > day ? t("À venir") : mean(a.scores)}</b>
                {a.day <= day && <ChevronRight />}
              </button>
              {!!a.scheduled &&
                !Object.keys(a.scores).length &&
                (director || teacher) && (
                  <button
                    className="link"
                    onClick={() => show({ action: "cancelExam", a })}
                  >
                    {t("Retirer l’examen")}
                  </button>
                )}
            </div>
          ))}
        </section>
      )}
      {tab === 2 && (
        <section>
          <header>
            <h2>{t("Absences")}</h2>
            <small>
              {remaining} {t("à traiter")}
            </small>
          </header>
          {!absences.some(visible) && <p>{t("Aucune absence enregistrée.")}</p>}
          {absences
            .filter(visible)
            .sort((a, b) => Number(a.done) - Number(b.done))
            .map((a) => (
              <div key={[a.g, a.date, a.s].join("-")} className="row">
                <span className="grow">
                  <b>{names.get(a.s)}</b>
                  <small>
                    {byGroup.get(a.g)?.title} · {a.date}
                  </small>
                  {a.note && <small>{a.note}</small>}
                </span>
                {a.done ? (
                  <span className="tag done">{t("Traitée")}</span>
                ) : teacher ? (
                  <small>{t("À traiter")}</small>
                ) : (
                  <div className="roomTools">
                    {data.messages.some(
                      (m) =>
                        m.key === "absence/" + a.s + "/" + a.g + "/" + a.date,
                    ) && (
                      <button
                        className="link"
                        onClick={() =>
                          open("message", {
                            item: data.messages.find(
                              (m) =>
                                m.key ===
                                "absence/" + a.s + "/" + a.g + "/" + a.date,
                            ),
                          })
                        }
                      >
                        WhatsApp
                      </button>
                    )}
                    <button
                      className="link"
                      onClick={() =>
                        open("follow", {
                          a,
                          student: students.find((s) => s.id === a.s),
                        })
                      }
                    >
                      {t("Contacter")}
                    </button>
                  </div>
                )}
              </div>
            ))}
        </section>
      )}
      {tab === 3 && team && (
        <>
          {director && (
            <p>
              Seuls les reçus ventilés depuis la mise à jour entrent dans les
              commissions. Vérifiez séparément les anciens encaissements.
            </p>
          )}
          {!team.length && <p>Créez un professeur dans Centre.</p>}
          {statements
            .filter((st) => st.month === month)
            .map((st) => {
              const person = team.find((t) => t.id === st.teacher);
              const dialog = (action) =>
                open(action, { st, person, token: crypto.randomUUID() });
              return (
                <section key={st.teacher}>
                  <header>
                    <h2>{person.name}</h2>
                    <span className={st.approved ? "tag done" : "tag"}>
                      {st.approved ? t("Validé") : t("Provisoire")}
                    </span>
                  </header>
                  <small>
                    {scheme(st.agreement, t)} · {hours(st.duration)}{" "}
                    {t("confirmées")}
                  </small>
                  <div className="payNumbers">
                    {[
                      ["Calculé", st.earned],
                      ["Versé", st.earned - st.remaining],
                      ["Solde", st.remaining],
                    ].map(([title, value]) => (
                      <span key={t(title)}>
                        <small>{t(title)}</small>
                        <b>{money(value)}</b>
                      </span>
                    ))}
                  </div>
                  {teacher && (
                    <details className="facultyPortal">
                      <summary>
                        {t("Historique des versements")} · {st.payouts.length}
                      </summary>
                      {!st.payouts.length && (
                        <p>{t("Aucun versement ce mois-ci.")}</p>
                      )}
                      {st.payouts.map((p) => (
                        <div className="row" key={p.id}>
                          <span className="grow">
                            {t(p.kind)}
                            <small>
                              {p.day} · {t(p.method)}
                            </small>
                          </span>
                          <b>{money(p.amount)}</b>
                        </div>
                      ))}
                    </details>
                  )}
                  <div className="links">
                    <button
                      className="link"
                      onClick={() => dialog("statement")}
                    >
                      {t("Relevé")}
                    </button>
                    {director &&
                      !st.approved &&
                      (month === day.slice(0, 7) || !st.agreement) && (
                        <button
                          className="link"
                          onClick={() => dialog("contract")}
                        >
                          {t("Accord")}
                        </button>
                      )}
                    {director &&
                      st.agreement &&
                      !st.approved &&
                      month < day.slice(0, 7) && (
                        <button
                          className="link"
                          onClick={() => dialog("approve")}
                        >
                          {t("Valider le mois")}
                        </button>
                      )}
                    {director && st.remaining > 0 && (
                      <button
                        className="link"
                        disabled={!!data.closed}
                        onClick={() => dialog("disburse")}
                      >
                        {st.approved ? t("Régler") : t("Avance")}
                      </button>
                    )}
                  </div>
                </section>
              );
            })}
          {director && (
            <small>
              {t(
                "La validation définitive est disponible après la fin du mois. Les avances et règlements créent une dépense dans la caisse du jour.",
              )}
            </small>
          )}
        </>
      )}
    </div>
  );
}
export function TeachingForm({ m, data, busy, save }) {
  const { t } = useLocale();
  const { action, person, st, a, l } = m;
  const [group, set] = useState(m.g);
  const [kind, change] = useState(st?.agreement?.kind || "Horaire");

  const students = data.students.filter(
    (s) => (!s.archived && s.ids.includes(group)) || a?.scores?.[s.id] != null,
  );
  if (action === "journal")
    return <JournalForm m={m} data={data} busy={busy} save={save} />;
  if (["decideLeave", "withdrawLeave"].includes(action))
    return <ReviewLeave m={m} data={data} busy={busy} save={save} />;
  if (action === "statement")
    return (
      <>
        <div className="receipt">
          <h2>
            {person.name} · {st.month}
          </h2>
          <p>{scheme(st.agreement, t)}</p>
          <small>
            {st.approved
              ? t("Validé le") + " " + st.approved + " · " + st.by
              : t("Estimation provisoire")}
          </small>
          <h3>
            {t("Heures confirmées")} · {hours(st.duration)}
          </h3>
          {st.classes.map((x) => (
            <div className="row" key={x.g + x.day}>
              {x.day} · {x.title} · {x.duration} min
            </div>
          ))}
          {st.agreement?.kind === "Pourcentage" && (
            <>
              <h3>
                {t("Encaissements attribués")} · {money(st.collected)}
              </h3>
              {st.lines.map((x) => (
                <div className="row" key={x.payment + "-" + x.g}>
                  #{x.payment} · {x.title} · {x.day} · {money(x.amount)}
                </div>
              ))}
            </>
          )}
          <h3>
            {t("Total")} · {money(st.earned)}
          </h3>
          {st.payouts.map((p) => (
            <p key={p.id}>
              {p.day} · {t(p.kind)} · {t(p.method)} · − {money(p.amount)}
            </p>
          ))}
          <h3>
            {t("Solde")} · {money(st.remaining)}
          </h3>
        </div>
        <button className="primary" onClick={() => window.print()}>
          <Printer />
          {t("Imprimer")}
        </button>
      </>
    );
  function submit(e) {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.target));
    const base = { action, day: m.day };
    if (action === "assess") {
      const scores = Object.fromEntries(
        students
          .filter(
            (s) => !s.archived && s.ids.includes(group) && form["score" + s.id],
          )
          .map((s) => [s.id, Number(form["score" + s.id])]),
      );
      return save({
        ...base,
        g: group,
        title: form.title,
        weight: +form.weight,
        scores,
        id: a?.id,
        version: a?.version,
      });
    }
    if (action === "follow")
      return save({ ...base, s: a.s, g: a.g, date: a.date, note: form.note });
    if (action === "teach")
      return save({
        ...base,
        teacher: Number(form.teacher),
        date: l.date,
        month: l.date.slice(0, 7),
        duration: Number(form.duration),
        g: l.g,
      });
    save({
      ...base,
      month: st.month,
      teacher: person.id,
      kind,
      rate: Number(form.rate),
      version: st.agreement?.version || 0,
      from: st.agreement?.month || null,
      expected: st.remaining,
      earned: st.earned,
      token: m.token,
      amount: Number(form.amount),
      method: form.method,
    });
  }
  return (
    <form onSubmit={submit}>
      {action === "assess" && (
        <>
          <label>
            {t("Groupe")}
            <select
              value={group}
              disabled={!!a}
              onChange={(e) => set(Number(e.target.value))}
            >
              {data.groups
                .filter((g) => !g.temporary)
                .map((g) => (
                  <option value={g.id} key={g.id}>
                    {g.title} · {g.level}
                  </option>
                ))}
            </select>
          </label>
          <label>
            {t("Intitulé")}
            <input
              name="title"
              maxLength={160}
              required
              minLength={2}
              defaultValue={a?.title}
              readOnly={m.readOnly}
            />
          </label>
          <Weight value={a?.weight} readOnly={m.readOnly} />
          <small>
            {t("Notes sur 20 · champ vide pour une absence de note")}
          </small>
          <div className="scroll" key={group}>
            {students.map((s) => (
              <label className="row" key={s.id}>
                <span className="grow">{s.name}</span>
                <input
                  className="grade"
                  name={"score" + s.id}
                  type="number"
                  step="0.25"
                  min={0}
                  max={20}
                  readOnly={m.readOnly || s.archived || !s.ids.includes(group)}
                  defaultValue={a?.scores[s.id] ?? ""}
                />
              </label>
            ))}
          </div>
        </>
      )}
      {action === "follow" && (
        <>
          <b>
            {m.student.guardian || m.student.name} ·{" "}
            {m.student.phone || t("Téléphone manquant")}
          </b>
          <label>
            {t("Résultat du suivi")}
            <input name="note" required minLength={2} maxLength={160} />
          </label>
        </>
      )}
      {action === "teach" && (
        <>
          <b>
            {l.title} · {l.date} · {l.time}
          </b>
          <label>
            {t("Professeur ayant assuré le cours")}
            <select name="teacher" required defaultValue={l.assigned}>
              {data.team.map((p) => (
                <option key={p.id} disabled={!p.enabled} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Minutes réalisées")}
            <input
              name="duration"
              type="number"
              required
              min={1}
              max={l.duration}
              defaultValue={l.duration}
            />
          </label>
          <small>
            {t(
              "Confirmez uniquement un cours terminé. Cette validation fixe les heures et le professeur.",
            )}
          </small>
        </>
      )}
      {st && (
        <b>
          {person.name} · {st.month}
        </b>
      )}
      {action === "contract" && (
        <>
          <label>
            {t("Mode de rémunération")}
            <select value={kind} onChange={(e) => change(e.target.value)}>
              <option value="Fixe">{t("Fixe")}</option>
              <option value="Horaire">{t("Horaire")}</option>
              <option value="Pourcentage">{t("Pourcentage")}</option>
            </select>
          </label>
          <label>
            {t(
              kind === "Fixe"
                ? "DH par mois"
                : kind === "Horaire"
                  ? "DH par heure"
                  : "Part des encaissements (%)",
            )}
            <input
              type="number"
              name="rate"
              required
              min={1}
              max={kind === "Pourcentage" ? 100 : 1000000}
              key={kind}
              defaultValue={
                kind === st.agreement?.kind ? st.agreement.rate : ""
              }
            />
          </label>
          <small>
            {t(
              "Accord applicable dès ce mois et reconduit jusqu’à modification. Le remplaçant reçoit les heures, la commission reste attachée au groupe.",
            )}
          </small>
        </>
      )}
      {action === "approve" && (
        <p>
          Verrouiller le calcul de {money(st.earned)} avec un solde de{" "}
          {money(st.remaining)} ? Seuls les règlements resteront possibles.
        </p>
      )}
      {action === "disburse" && (
        <>
          <label>
            Montant en DH · solde {money(st.remaining)}
            <input
              name="amount"
              required
              type="number"
              min={1}
              max={st.remaining}
              defaultValue={st.approved ? st.remaining : ""}
            />
          </label>
          <label>
            {t("Mode de règlement")}
            <select name="method">
              {data.methods.map((x) => (
                <option key={x} value={x}>
                  {t(x)}
                </option>
              ))}
            </select>
          </label>
          <small>
            {t(
              "Cette opération sera enregistrée une seule fois dans les dépenses du jour.",
            )}
          </small>
        </>
      )}
      {!m.readOnly && (
        <button className="primary" disabled={busy}>
          {t(
            action === "teach"
              ? "Confirmer les heures"
              : action === "approve"
                ? "Verrouiller le relevé"
                : "Enregistrer",
          )}
        </button>
      )}
    </form>
  );
}
