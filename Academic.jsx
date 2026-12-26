import { LessonEditor, Makeups } from "./LessonEditor";
import { trials, trialSeats } from "./scheduling.mjs";
import { ExamBadge } from "./School";
import { agreementSource } from "./document-data.mjs";
import { PlanningTools } from "./Planning";
import { PathLabel } from "./Pathways";
import { packAmount } from "./pack-units.mjs";
import { useLocale } from "./Locale";
import React, { useState } from "react";
import { ChevronLeft, ChevronRight, CalendarDays, Clock3 } from "lucide-react";
import {
  schedule,
  week,
  weekdays,
  addDays,
  finish,
  firstCollision,
} from "./calendar.mjs";

export function ScheduleFields({ day, slot }) {
  const { t } = useLocale();
  return (
    <>
      <div className="pair">
        <label>
          {t("Durée (minutes)")}
          <input
            type="number"
            min={15}
            max={720}
            name="duration"
            defaultValue={slot?.duration ?? 60}
            required
          />
        </label>
        <label>
          {t("Places")}
          <input
            type="number"
            min={1}
            max={1000}
            name="capacity"
            defaultValue={slot?.room.capacity ?? 30}
            required
          />
        </label>
      </div>
      <div>
        {t("Jours de cours")}
        <div className="weekday">
          {week.map((w) => (
            <label key={w}>
              <input
                type="checkbox"
                defaultChecked={!slot || new Date(slot.date).getUTCDay() === w}
                value={w}
                name="days"
              />
              <span>{t(weekdays[w])}</span>
            </label>
          ))}
        </div>
      </div>
      <div className="pair">
        <label>
          {t("Début")}
          <input
            type="date"
            min={day}
            name="start"
            defaultValue={slot?.date ?? day}
            required
          />
        </label>
        <label>
          {t("Fin (facultatif)")}
          <input type="date" min={day} defaultValue={slot?.date} name="end" />
        </label>
      </div>
    </>
  );
}
export const repeat = (g, translate = (x) => x) =>
  g.days.length === 7
    ? translate("Tous les jours")
    : g.days.map((d) => translate(weekdays[d])).join(" · ");
export function Agenda({ data, show, manage, lessons }) {
  const { t } = useLocale();
  const { groups, closures, day } = data;
  const [selected, set] = useState(day);
  const date = selected < day ? day : selected;
  const base = addDays(date, -((new Date(date).getUTCDay() + 6) % 7));
  const list = schedule(groups, date, closures);
  const closed = closures.includes(date);
  return (
    <>
      <section className="agenda">
        <header>
          <button
            aria-label={t("Semaine précédente")}
            disabled={base <= day}
            onClick={() => set(addDays(date, -7))}
          >
            <ChevronLeft />
          </button>
          <input
            aria-label={t("Date du planning")}
            type="date"
            min={day}
            value={date}
            onChange={(e) => set(e.target.value || day)}
          />
          <button
            aria-label={t("Semaine suivante")}
            onClick={() => set(addDays(date, 7))}
          >
            <ChevronRight />
          </button>
        </header>
        <div className="weekday">
          {week.map((w, i) => {
            const d = addDays(base, i);
            return (
              <button
                disabled={d < day}
                key={w}
                className={d === date ? "selected" : ""}
                onClick={() => set(d)}
              >
                {t(weekdays[w])}
                <b>{d.slice(8)}</b>
                <small>
                  {closures.includes(d)
                    ? t("Fermé")
                    : schedule(groups, d, closures).length}
                </small>
              </button>
            );
          })}
        </div>
        <header>
          <button className="link" onClick={() => set(day)}>
            {t("Aujourd’hui")}
          </button>
          {manage && (
            <button
              className="link"
              onClick={() => show({ action: "closure", date, closed: !closed })}
            >
              {closed ? t("Rouvrir le centre") : t("Marquer jour de fermeture")}
            </button>
          )}
        </header>
      </section>
      {manage && (
        <PlanningTools data={data} date={date} base={base} show={show} />
      )}
      {manage && <Makeups data={data} show={show} date={date} />}
      {date === day && lessons}
      {(date !== day || manage) && (
        <section>
          <header>
            <h2>
              {manage ? t("Organisation des séances") : t("Séances prévues")}
            </h2>
          </header>
          {!list.length && (
            <p>{closed ? t("Centre fermé") : t("Aucune séance prévue.")}</p>
          )}
          {list.map((g) => (
            <div key={g.id} className="row planLesson">
              <Clock3 />
              <span className="grow">
                <b>
                  {g.title} · {g.level}
                </b>
                {data.makeups?.some(
                  (x) => x.g === g.id && x.target === date,
                ) && <small>{t("Rattrapage")}</small>}
                {trials(data, g.id, date).length > 0 && (
                  <small>
                    {t("Essais réservés")} · {trials(data, g.id, date).length}
                  </small>
                )}
                <ExamBadge data={data} group={g.id} day={date} />
                <small>
                  <bdi dir="ltr">
                    {g.time} – {finish(g)}
                  </bdi>{" "}
                  · {g.teacher} · {t("Salle")} {g.room}
                </small>
              </span>
              {manage && !(date === day && g.version > 0) && (
                <button
                  className="link"
                  onClick={() => show({ action: "cover", date, g })}
                >
                  {t("Remplacer")}
                </button>
              )}
              {manage && (
                <button
                  className="link"
                  disabled={date === day && !!g.version}
                  onClick={() => show({ action: "lesson", date, g })}
                >
                  {date === day && g.version ? t("Appel fait") : t("Modifier")}
                </button>
              )}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
function Student({ m, data, busy, save, error, show }) {
  const { t } = useLocale();
  const { groups, closures, day } = data,
    s = m.student;
  const [ids, select] = useState(
    s?.ids ||
      (m.groupId ? [m.groupId] : null) ||
      (m.lead?.g ? [m.lead.g] : null) ||
      [
        groups.find(
          (g) =>
            g.count + trialSeats(data.leads, g.id, day) < g.capacity &&
            g.end >= day,
        )?.id,
      ].filter(Boolean),
  );
  const [archive, setArchive] = useState(!!s?.archived);
  const chosen = groups.filter((g) => ids.includes(g.id));
  const month = day.slice(0, 7);
  const packIds = data.balances.filter((a) => a.s === s?.id).map((a) => a.g);
  const [offers] = useState(data.offers);
  const [token] = useState(() => crypto.randomUUID());
  const [packId, setPack] = useState(0);
  const options = s ? [] : offers.filter((o) => ids.includes(o.g));
  const pack = options.find((o) => o.g === packId);
  if (pack) packIds.push(pack.g);
  const fee = chosen
    .filter((g) => !packIds.includes(g.id))
    .filter((g) => g.start.slice(0, 7) <= month && g.end.slice(0, 7) >= month)
    .reduce((v, g) => v + g.fee, 0);
  let warning;
  for (const [i, a] of chosen.entries())
    for (const b of chosen.slice(i + 1)) {
      const d = firstCollision(a, b, day, closures);
      if (d)
        warning = a.title + t(" et ") + b.title + t(" se chevauchent le ") + d;
    }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const d = Object.fromEntries(new FormData(e.target));
        save({
          ...d,
          action: m.action,
          id: s?.id,
          lead: m.lead?.id,
          leadRevision: m.lead?.revision,
          revision: s?.revision,
          ids,
          archived: archive,
          pack: pack
            ? {
                g: pack.g,
                amount: pack.price,
                quantity: pack.quantity,
                unit: pack.unit,
                revision: pack.revision,
                method: d.packMethod,
                token,
              }
            : undefined,
          confirmDuplicate: !!d.confirmDuplicate,
        });
      }}
    >
      {s && (
        <small>
          {t("Dossier")} #{s.id} · {t("Inscrit le")} {s.joined} · {s.paid}{" "}
          {t("DH encaissés ce mois")}
        </small>
      )}
      {s && (
        <button
          type="button"
          className="link"
          onClick={() => show({ action: "reportCard", s: s.id })}
        >
          {t("Bulletin de notes")}
        </button>
      )}
      {s && !s.archived && data.branches && (
        <button
          type="button"
          className="link"
          onClick={() => show({ action: "family", s: s.id })}
        >
          {t("Espace familles")}
        </button>
      )}
      {s && !s.archived && data.branches?.length > 1 && (
        <button
          type="button"
          className="link"
          onClick={() =>
            show({ action: "transferSite", student: s, day: data.day })
          }
        >
          {t("Transférer vers un site")}
        </button>
      )}
      {s && !s.archived && (
        <button
          className="link"
          type="button"
          onClick={() =>
            show({
              action: "agreement",
              ref: s.id,
              info: agreementSource(data, s.id),
              edition: data.identities[0]?.id,
            })
          }
        >
          {t("Contrat d’inscription")}
        </button>
      )}
      {s &&
        (groups.some((g) => g.path && s.ids.includes(g.id)) ||
          data.progress.some((h) => h.s === s.id)) && (
          <button
            type="button"
            className="link"
            onClick={() => show({ action: "progress", s: s.id })}
          >
            {t("Parcours et attestations")}
          </button>
        )}
      <label>
        {t("Nom et prénom")}
        <input
          name="name"
          required
          defaultValue={s?.name ?? m.lead?.name}
          minLength={2}
          maxLength={80}
        />
      </label>
      <div className="pair">
        <label>
          {t("Parent ou tuteur")}
          <input name="guardian" maxLength={80} defaultValue={s?.guardian} />
        </label>
        <label>
          {t("Téléphone")}
          <input
            type="tel"
            name="phone"
            maxLength={20}
            defaultValue={s?.phone ?? m.lead?.phone}
          />
        </label>
      </div>
      <div>
        <header>
          <b>
            {t("Groupes")} ({ids.length})
          </b>
          <b className="green">
            {fee} {t("DH")} {s ? t("de base") : t("ce mois")}
          </b>
        </header>
        <div className="choices">
          {groups.map((g) => {
            const checked = ids.includes(g.id);
            const held = trialSeats(data.leads, g.id, day, m.lead?.id);
            const full =
              g.count + held >= g.capacity &&
              !(!s?.archived && s?.ids.includes(g.id));
            return (
              <label key={g.id} className="choice">
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={archive || (!checked && (full || g.end < day))}
                  onChange={() =>
                    select(
                      checked
                        ? ids.filter((id) => id !== g.id)
                        : [...ids, g.id],
                    )
                  }
                />
                <span className="grow">
                  {g.title} · {g.level}
                  <PathLabel g={g} />
                  <small>
                    {repeat(g, t)} ·{" "}
                    <bdi dir="ltr">
                      {g.time} – {finish(g)}
                    </bdi>
                  </small>
                  <small>
                    {g.teacher} · {g.count}/{g.capacity}
                    {held > 0 &&
                      " · " +
                        t("Places réservées aux essais") +
                        " " +
                        held}{" "}
                    {t("places")}{" "}
                    {g.end < day ? t("· Terminé") : full ? t("· Complet") : ""}
                  </small>
                </span>
                <b>
                  {packIds.includes(g.id) ? t("Pack") : g.fee + " " + t("DH")}
                </b>
              </label>
            );
          })}
        </div>
      </div>
      {options.length > 0 && (
        <>
          <label>
            {t("Pack à l’inscription")}
            <select
              name="packChoice"
              value={pack?.g ?? 0}
              onChange={(e) => setPack(+e.target.value)}
            >
              <option value={0}>{t("Tarif mensuel uniquement")}</option>
              {options.map((o) => {
                const g = groups.find((x) => x.id === o.g);
                return (
                  <option key={o.g} value={o.g}>
                    {g.title} · {g.level} · {packAmount(o.unit, o.quantity, t)}{" "}
                    · {o.price} {t("DH")}
                  </option>
                );
              })}
            </select>
          </label>
          {pack && (
            <>
              <small>
                {t(
                  "Ce pack remplace la mensualité de cette classe dès ce mois et les mois suivants. Les autres classes restent inchangées.",
                )}
              </small>
              <label>
                {t("Règlement")}
                <select name="packMethod">
                  {data.methods.map((x) => (
                    <option key={x} value={x}>
                      {t(x)}
                    </option>
                  ))}
                </select>
              </label>
              {data.closed && (
                <small role="alert">{t("Caisse clôturée")}</small>
              )}
            </>
          )}
        </>
      )}
      {s && (
        <label className="choice">
          <input
            type="checkbox"
            checked={archive}
            onChange={(e) => setArchive(e.target.checked)}
          />
          {t("Archiver et conserver le solde du mois")}
        </label>
      )}
      {warning && !archive && <small role="alert">{warning}</small>}
      {error.startsWith("Doublon") && (
        <label className="choice">
          <input type="checkbox" name="confirmDuplicate" required />
          {t("Dossier vérifié, confirmer malgré la similitude")}
        </label>
      )}
      <button
        disabled={
          busy ||
          !ids.length ||
          (!!warning && !archive) ||
          !!(pack && data.closed)
        }
        className="primary"
      >
        {s
          ? t("Enregistrer")
          : pack
            ? t("Inscrire et encaisser") + " · " + pack.price + " " + t("DH")
            : t("Inscrire")}
      </button>
    </form>
  );
}
function Import({ data, save, busy }) {
  const { t } = useLocale();
  const [text, set] = useState("");
  const rows = text.trim()
    ? text
        .trim()
        .split(/\r?\n/)
        .map((line) => {
          const [name, guardian, phone, raw, ...extra] = line
            .split(/[;\t]/)
            .map((x) => x.trim());
          const ids = raw?.split(",").map(Number) || [];
          const groups = ids.map((id) => data.groups.find((g) => g.id === id));
          const invalid =
            name.length < 2 ||
            extra.length ||
            !groups.length ||
            groups.includes(undefined);
          return { name, guardian, phone, ids, invalid };
        })
    : [];
  return (
    <>
      <p>
        {t(
          "Collez jusqu’à 100 lignes sans en-tête depuis un tableur. Utilisez des tabulations ou des points-virgules.",
        )}
      </p>
      <small>{t("Nom ; parent ; téléphone ; numéros des groupes")}</small>
      <textarea
        rows={5}
        value={text}
        placeholder="Élève Test;Parent Test;0600000000;1,2"
        onChange={(e) => set(e.target.value)}
      />
      <details>
        <summary>{t("Numéros des groupes")}</summary>
        {data.groups.map((g) => (
          <p key={g.id}>
            #{g.id} · {g.title} · {g.level}
          </p>
        ))}
      </details>
      {rows.map((r, i) => (
        <div className="row" key={i}>
          <b>{i + 1}</b>
          <span className="grow">
            {r.name}
            <small>
              {r.guardian} · {r.phone}
            </small>
          </span>
          {r.invalid
            ? t("À corriger")
            : r.ids
                .map((id) => data.groups.find((g) => g.id === id).title)
                .join(", ")}
        </div>
      ))}
      <button
        className="primary"
        disabled={
          busy ||
          !rows.length ||
          rows.length > 100 ||
          rows.some((r) => r.invalid)
        }
        onClick={() => save({ action: "import", rows })}
      >
        {t("Importer")} ({rows.length})
      </button>
    </>
  );
}
export const academicTitles = {
  edit: "Dossier élève",
  add: "Nouvel élève",
  lesson: "Modifier une séance",
  makeup: "Planifier un rattrapage",
  closure: "Calendrier du centre",
  import: "Importer des élèves",
};
export function AcademicForm(props) {
  const { t } = useLocale();
  const { data, m, save, busy } = props;

  if (m.action === "import") return <Import {...props} />;
  if (m.action === "closure")
    return (
      <>
        <p>
          {m.closed
            ? t("Suspendre toutes les séances du")
            : t("Rétablir les séances du")}{" "}
          {m.date} ?
        </p>
        <button disabled={busy} className="primary" onClick={() => save(m)}>
          {t("Confirmer")}
        </button>
      </>
    );
  if (!["lesson", "makeup"].includes(m.action)) return <Student {...props} />;
  return <LessonEditor {...props} />;
}
