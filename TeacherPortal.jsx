import { progress } from "./progress.mjs";
import React, { useState } from "react";
import { useLocale } from "./Locale";
import { weekdays, firstCollision, minutes } from "./calendar.mjs";
import { Paged } from "./Paged";
import { BookOpen, CalendarClock, Wallet } from "lucide-react";

const states = {
  pending: "En attente",
  approved: "Approuvée",
  declined: "Refusée",
  withdrawn: "Retirée",
  removed: "Disponibilité rétablie",
};
export function PortalLinks({ data, teacher, navigate }) {
  const { t } = useLocale();
  const pending =
    data.requests?.filter((r) => r.status === "pending").length || 0;
  const today = data.lessons.filter(
    (l) =>
      l.date === data.day &&
      l.journalRoster &&
      !data.journals?.some((j) => j.g === l.g && j.day === l.date),
  ).length;
  const priority = React.useMemo(() => {
    const month = data.day.slice(0, 7);
    if (!data.absences.some((a) => a.date.startsWith(month))) return 0;
    return progress(data, month).rows.filter((r) => r.priority).length;
  }, [data]);
  if (!teacher && !pending && !priority) return null;
  return (
    <div className="portalLinks">
      {teacher && (
        <button onClick={() => navigate(5, false, 4)}>
          <BookOpen />
          {t("Cahier de textes")}
          {today > 0 && <b>{today}</b>}
        </button>
      )}
      {priority > 0 && (
        <button onClick={() => navigate(5, false, 6)}>
          {t("Suivi prioritaire")} <b>{priority}</b>
        </button>
      )}
      {(teacher || pending > 0) && (
        <button onClick={() => navigate(5, false, 5)}>
          <CalendarClock />
          {t(teacher ? "Mes demandes" : "Demandes de congé")}
          {pending > 0 && <b>{pending}</b>}
        </button>
      )}
      {teacher && (
        <button onClick={() => navigate(5, false, 3)}>
          <Wallet />
          {t("Mes versements")}
        </button>
      )}
    </div>
  );
}
function RequestInfo({ r, data }) {
  const { t } = useLocale();
  return (
    <span className="grow">
      <b>
        {data.team.find((x) => x.id === r.teacher)?.name} · {t(r.kind)}
      </b>
      <small>
        <bdi>
          {r.start} – {r.end}
        </bdi>
      </small>
      <small>
        {r.days.map((x) => t(weekdays[x])).join(" · ")} ·{" "}
        <bdi>
          {r.time} – {r.until}
        </bdi>
      </small>
      {r.note && <p dir="auto">{r.note}</p>}
      <small>
        {t(states[r.status])} {r.reviewed} {r.reviewer} {r.decision}
      </small>
    </span>
  );
}
export function Requests({ teacher, show, data }) {
  const { t } = useLocale();
  return (
    <section className="desk facultyPortal">
      <header>
        <h2>{t(teacher ? "Mes demandes" : "Demandes de congé")}</h2>
        {teacher && (
          <button
            className="primary"
            onClick={() => show({ action: "requestLeave", date: data.day })}
          >
            {t("Nouvelle demande")}
          </button>
        )}
      </header>
      <small>{t("Seule une approbation bloque le planning.")}</small>
      {!data.requests.length && <p>{t("Aucune demande.")}</p>}
      <Paged items={data.requests} size={12}>
        {(r) => (
          <div className="row" key={r.id}>
            <RequestInfo r={r} data={data} />
            {r.status === "pending" && (
              <button
                className="link"
                onClick={() =>
                  show({ action: teacher ? "withdrawLeave" : "decideLeave", r })
                }
              >
                {t(teacher ? "Retirer" : "Examiner")}
              </button>
            )}
          </div>
        )}
      </Paged>
    </section>
  );
}
export function ReviewLeave({ m, data, save, busy }) {
  const { t } = useLocale(),
    r = m.r,
    withdraw = m.action === "withdrawLeave";
  const [approve, pick] = useState(true);
  const conflicts = withdraw
    ? []
    : data.groups.flatMap((g) => {
        const d = firstCollision(
          g,
          { ...r, changes: {}, duration: minutes(r.until) - minutes(r.time) },
          data.day,
          data.closures,
          (x) => x.teacherId === r.teacher,
        );
        return d ? [g.title + " · " + g.level + " · " + d] : [];
      });
  return (
    <form
      className="facultyPortal"
      onSubmit={(e) => {
        e.preventDefault();
        save({
          action: m.action,
          id: r.id,
          approve,
          decision: e.currentTarget.elements.decision?.value,
        });
      }}
    >
      <RequestInfo r={r} data={data} />
      {!withdraw && (
        <>
          <label>
            {t("Décision")}
            <select
              value={approve ? "yes" : "no"}
              onChange={(e) => pick(e.target.value === "yes")}
            >
              <option value="yes">{t("Approuver")}</option>
              <option value="no">{t("Refuser")}</option>
            </select>
          </label>
          {approve && conflicts.length > 0 && (
            <div className="seriesPreview">
              <b>
                {t(
                  "Réaffectez ou déplacez les séances concernées avant d’enregistrer.",
                )}
              </b>
              {conflicts.map((v, i) => (
                <p key={i}>{v}</p>
              ))}
            </div>
          )}
          {approve && r.start < data.day && (
            <p>{t("La date de début est passée.")}</p>
          )}
          <label>
            {t(approve ? "Commentaire" : "Motif du refus")}
            <textarea name="decision" maxLength={300} required={!approve} />
          </label>
        </>
      )}
      <button
        className="primary"
        disabled={
          busy ||
          (!withdraw && approve && (conflicts.length > 0 || r.start < data.day))
        }
      >
        {t(withdraw ? "Confirmer le retrait" : "Confirmer la décision")}
      </button>
    </form>
  );
}
export function JournalList({ data, lessons, show }) {
  const { t } = useLocale();
  const entries = lessons.filter((l) => l.journalRoster);
  const [pending, only] = useState(false);
  const byLesson = new Map(data.journals.map((j) => [j.day + "/" + j.g, j]));
  const rows = entries
    .map((l) => ({
      l,
      j: byLesson.get(l.date + "/" + l.g),
    }))
    .filter(
      ({ l, j }) =>
        !pending || (j?.homework && j.done.length < l.journalRoster.length),
    );
  return (
    <section className="desk facultyPortal">
      <header>
        <h2>{t("Cahier de textes")}</h2>
      </header>
      <label className="choice">
        <input
          type="checkbox"
          checked={pending}
          onChange={(e) => only(e.target.checked)}
        />
        {t("Devoirs à vérifier")}
      </label>
      {!rows.length && (
        <p>
          {t(
            pending
              ? "Aucun devoir en attente."
              : "Enregistrez l’appel dans le planning pour retrouver une séance ici.",
          )}
        </p>
      )}
      <Paged items={rows} size={15}>
        {({ l, j }) => (
          <div className="row" key={l.date + "-" + l.g}>
            <span className="grow">
              <b>
                {l.title} · {l.level}
              </b>
              <small>
                {l.date} · {l.time} ·{" "}
                {t(j ? (j.published ? "Publié" : "Brouillon") : "À compléter")}
              </small>
              {j && <p dir="auto">{j.topic}</p>}
              {j?.homework && (
                <small
                  className={
                    j.due < data.day && j.done.length < l.journalRoster.length
                      ? "lowText"
                      : ""
                  }
                >
                  {t("À rendre le")} {j.due} · {j.done.length}/
                  {l.journalRoster.length} {t("remis")}
                </small>
              )}
            </span>
            <button
              className="link"
              onClick={() => show({ action: "journal", l, j })}
            >
              {t(j ? "Modifier" : "Compléter")}
            </button>
          </div>
        )}
      </Paged>
    </section>
  );
}
export function JournalForm({ m, data, busy, save }) {
  const { t } = useLocale(),
    { j, l } = m;
  const [work, setWork] = useState(j?.homework || "");
  const [done, mark] = useState(j?.done || []);
  const [publish, setPublish] = useState(!!j?.published);
  const names = new Map(data.students.map((s) => [s.id, s.name]));
  return (
    <form
      className="facultyPortal"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        save({
          action: "journal",
          g: l.g,
          date: l.date,
          revision: j?.revision || 0,
          topic: f.get("topic"),
          homework: work,
          due: f.get("due"),
          done: work.trim() ? done : [],
          published: publish,
        });
      }}
    >
      <b>
        {l.title} · {l.level} · {l.date}
      </b>
      <label>
        {t("Contenu de la séance")}
        <textarea
          name="topic"
          rows={4}
          required
          maxLength={1200}
          dir="auto"
          defaultValue={j?.topic}
        />
      </label>
      <label>
        {t("Travail à faire")}
        <textarea
          name="homework"
          rows={3}
          maxLength={1200}
          dir="auto"
          value={work}
          onChange={(e) => setWork(e.target.value)}
        />
      </label>
      {!!work.trim() && (
        <>
          <label>
            {t("À rendre le")}
            <input
              type="date"
              name="due"
              min={l.date}
              defaultValue={j?.due}
              required
            />
          </label>
          <details>
            <summary>
              {t("Devoirs remis")} · {done.length}/{l.journalRoster.length}
            </summary>
            {l.journalRoster.map((id) => (
              <label className="choice" key={id}>
                <input
                  type="checkbox"
                  checked={done.includes(id)}
                  onChange={(e) =>
                    mark(
                      e.target.checked
                        ? [...done, id]
                        : done.filter((x) => x !== id),
                    )
                  }
                />
                {names.get(id)} · #{id}
              </label>
            ))}
          </details>
        </>
      )}
      <label className="choice">
        <input
          type="checkbox"
          checked={publish}
          onChange={(e) => setPublish(e.target.checked)}
        />
        {t("Publier dans le portail famille")}
      </label>
      <small>
        {t(
          "Le contenu est commun au groupe. Chaque famille voit uniquement le statut de son enfant.",
        )}
      </small>
      <button className="primary" disabled={busy}>
        {t(publish ? "Enregistrer et publier" : "Enregistrer le brouillon")}
      </button>
    </form>
  );
}
export function FamilyJournal({ data }) {
  const { t } = useLocale();
  if (!data.journal?.length) return null;
  const pending = data.journal.filter((j) => j.homework && !j.done).length;
  const priority = (j) => (j.homework && !j.done ? j.due : "9999");
  const items = [...data.journal].sort((a, b) =>
    priority(a).localeCompare(priority(b)),
  );
  return (
    <section className="facultyPortal">
      <details>
        <summary>
          {t("Cahier de textes")} · {t("Devoirs à rendre")} · {pending}
        </summary>
        <Paged size={8} items={items}>
          {(j, i) => (
            <article key={i}>
              <b>
                {j.title} · {j.level} · {j.day}
              </b>
              <p dir="auto">{j.topic}</p>
              {j.homework && (
                <div className="seriesPreview">
                  <b>{t("Travail à faire")}</b>
                  <p dir="auto">{j.homework}</p>
                  <small
                    className={j.due < data.day && !j.done ? "lowText" : ""}
                  >
                    {t("À rendre le")} {j.due} ·{" "}
                    {t(j.done ? "Remis" : "Non remis")}
                  </small>
                </div>
              )}
            </article>
          )}
        </Paged>
      </details>
    </section>
  );
}
