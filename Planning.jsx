import { useLocale } from "./Locale";
import React, { useState } from "react";
import {
  addDays,
  week,
  weekdays,
  schedule,
  finish,
  occurrence,
  overlap,
  roomKey,
  minutes,
} from "./calendar.mjs";

export const planningTitles = {
  block: "Congé ou indisponibilité",
  requestLeave: "Nouvelle demande",
  removeBlock: "Rétablir la disponibilité",
  cover: "Remplacement",
  weekly: "Planning hebdomadaire",
};
const hours = (n) =>
  Math.floor(n / 60) + " h " + String(n % 60).padStart(2, "0");
const name = (d, id) => d.team.find((x) => x.id === id)?.name || "#" + id;
function available(data, teacher, date, slot) {
  return (
    !data.blocks.some(
      (b) =>
        b.teacher === teacher && occurrence(b, date, []) && overlap(b, slot),
    ) &&
    !schedule(data.groups, date, data.closures).some(
      (x) => x.id !== slot.id && x.teacherId === teacher && overlap(x, slot),
    )
  );
}
export function PlanningTools({ data, date, base, show }) {
  const { t } = useLocale();
  const [time, set] = useState("09:00"),
    [duration, change] = useState("60");
  const slot = { time, duration: +duration };
  const busy = schedule(data.groups, date, data.closures).filter(
    (g) => time && overlap(g, slot),
  );
  const teachers = data.team.filter(
    (t) => t.enabled && time && available(data, t.id, date, slot),
  );
  const rooms = data.rooms.filter(
    (r) => r.enabled && !busy.some((g) => roomKey(g.room) === r.code),
  );
  return (
    <section className="planTools">
      <div className="stockTools">
        <button onClick={() => show({ action: "weekly", base })}>
          {t("Planning hebdomadaire")}
        </button>
        <button onClick={() => show({ action: "block", date })}>
          {t("+ Indisponibilité")}
        </button>
      </div>
      <details>
        <summary>
          {t("Disponibilités")} · {date}
        </summary>
        {data.closures.includes(date) ? (
          <p>{t("Centre fermé")}</p>
        ) : (
          <>
            <div className="pair">
              <label>
                {t("Début")}
                <input
                  aria-label={t("Début du créneau")}
                  type="time"
                  value={time}
                  onChange={(e) => set(e.target.value)}
                />
              </label>
              <label>
                {t("Durée en minutes")}
                <input
                  type="number"
                  min={15}
                  max={720}
                  value={duration}
                  onChange={(e) => change(e.target.value)}
                />
              </label>
            </div>
            {time &&
            Number.isInteger(+duration) &&
            duration >= 15 &&
            duration <= 720 &&
            minutes(time) + +duration <= 1440 ? (
              <>
                <p>
                  {t("Professeurs libres")} ·{" "}
                  {teachers.map((t) => t.name).join(", ") || t("Aucun")}
                </p>
                <p>
                  {t("Salles libres")} ·{" "}
                  {rooms
                    .map((r) => r.name + " (" + r.capacity + ")")
                    .join(", ") || t("Aucune")}
                </p>
              </>
            ) : (
              <p>{t("Créneau invalide")}</p>
            )}
          </>
        )}
      </details>
      {data.blocks.length > 0 && (
        <details>
          <summary>
            {t("Indisponibilités")} · {data.blocks.length}
          </summary>
          {data.blocks.map((b) => (
            <div className="row" key={b.id}>
              <span className="grow">
                <b>
                  {name(data, b.teacher)} · {t(b.kind)}
                </b>
                <small>
                  {b.start} – {b.end} · {b.time} – {finish(b)}
                </small>
                <small>{b.days.map((d) => t(weekdays[d])).join(" ")}</small>
              </span>
              <button
                className="link"
                onClick={() => show({ action: "removeBlock", b })}
              >
                {t("Retirer")}
              </button>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}
function Weekly({ data, base }) {
  const { t } = useLocale();
  const [filter, set] = useState("");
  const days = week.map((w, i) => {
    const d = addDays(base, i);
    return {
      d,
      w,
      slots: schedule(data.groups, d, data.closures).filter(
        (g) =>
          !filter ||
          filter === "t" + g.teacherId ||
          filter === "r" + roomKey(g.room),
      ),
    };
  });
  const all = days.flatMap((x) => x.slots);
  const total = (list) => list.reduce((s, g) => s + g.duration, 0);
  const resources = [
    ...data.team.map((x) => ({
      key: "t" + x.id,
      label: x.name,
      slots: all.filter((g) => g.teacherId === x.id),
    })),
    ...data.rooms.map((x) => ({
      key: "r" + x.code,
      label: t("Salle") + " " + x.name,
      slots: all.filter((g) => roomKey(g.room) === x.code),
      capacity: x.capacity,
    })),
  ];
  return (
    <>
      <label>
        {t("Filtrer le planning")}
        <select value={filter} onChange={(e) => set(e.target.value)}>
          <option value="">{t("Tout le centre")}</option>
          {resources.map((x) => (
            <option key={x.key} value={x.key}>
              {x.label}
            </option>
          ))}
        </select>
      </label>
      <button className="primary" onClick={() => window.print()}>
        {t("Imprimer la semaine")}
      </button>
      <div className="receipt weekPrint">
        <h2>
          {data.centre || "Centre Atlas"} ·{" "}
          {resources.find((x) => x.key === filter)?.label || t("Planning")}
        </h2>
        <p>
          {base} – {days.at(-1).d} · {all.length} {t("séances")} ·{" "}
          {hours(total(all))}
        </p>
        {days.map(({ w, d, slots }) => (
          <div className="weekDay" key={d}>
            <b>
              {t(weekdays[w])} {d.slice(5)}
            </b>
            {!slots.length && (
              <small>
                {data.closures.includes(d) ? t("Fermé") : t("Aucune séance")}
              </small>
            )}
            {slots.map((g) => (
              <div key={g.id}>
                <b>
                  {g.time} – {finish(g)}
                </b>{" "}
                · {g.title} {g.level} · {g.teacher}
                {g.substitute ? " (" + t("rempl.") + ")" : ""} · {t("Salle")}{" "}
                {g.room}
              </div>
            ))}
          </div>
        ))}
        <h3>{t("Charge prévue et occupation")}</h3>
        <small>
          {t(
            "Heures planifiées et places occupées par les inscrits, pondérées par la durée.",
          )}
        </small>
        {resources
          .filter((x) => !filter || x.key === filter || x.slots.length)
          .map((x) => (
            <div className="weekStat" key={x.key}>
              <span>{x.label}</span>
              <b>
                {hours(total(x.slots))}{" "}
                {x.capacity && total(x.slots) > 0
                  ? " · " +
                    Math.round(
                      (100 *
                        x.slots.reduce((s, g) => s + g.count * g.duration, 0)) /
                        (x.capacity * total(x.slots)),
                    ) +
                    " %"
                  : ""}
              </b>
            </div>
          ))}
      </div>
    </>
  );
}
export function PlanForm({ m, data, busy, save }) {
  const { t } = useLocale();
  const [full, toggle] = useState(true);
  if (m.action === "weekly") return <Weekly data={data} base={m.base} />;
  if (m.action === "removeBlock")
    return (
      <>
        <p>
          {name(data, m.b.teacher)} · {m.b.start} – {m.b.end}
        </p>
        <button
          disabled={busy}
          className="primary"
          onClick={() => save({ action: m.action, id: m.b.id })}
        >
          {t("Confirmer le retrait")}
        </button>
      </>
    );
  const request = m.action === "requestLeave";
  const cover = m.action === "cover";
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget),
          teacher = Number(f.get("teacher"));
        if (cover)
          return save({
            action: m.action,
            teacher,
            g: m.g.id,
            previous: m.g.teacherId,
            date: m.date,
            time: m.g.time,
          });
        save({
          action: m.action,
          teacher,
          note: f.get("note"),
          kind: f.get("kind"),
          start: f.get("start"),
          end: f.get("end"),
          time: full ? "00:00" : f.get("time"),
          until: full ? "24:00" : f.get("until"),
          days: f.getAll("days").map(Number),
        });
      }}
    >
      {cover && (
        <p>
          {m.g.title} · {m.g.level} · {m.date} · {m.g.time} – {finish(m.g)}
          <br />
          {t("Professeur prévu")} · {m.g.teacher}
        </p>
      )}
      {!request && (
        <label>
          {t("Professeur")}
          <select required name="teacher" defaultValue="">
            <option value="">{t("Sélectionner")}</option>
            {data.team
              .filter((x) => x.enabled && (!cover || x.id !== m.g.teacherId))
              .map((x) => {
                const free = !cover || available(data, x.id, m.date, m.g);
                return (
                  <option key={x.id} value={x.id} disabled={!free}>
                    {x.name}
                    {free ? "" : " · " + t("indisponible")}
                  </option>
                );
              })}
          </select>
        </label>
      )}
      {!cover && (
        <>
          <label>
            {t("Type")}
            <select name="kind">
              <option value="Congé">{t("Congé")}</option>
              <option value="Indisponibilité">{t("Indisponibilité")}</option>
            </select>
          </label>
          <div className="pair">
            {["start", "end"].map((k) => (
              <label key={k}>
                {k === "start" ? t("Du") : t("Au")}
                <input
                  type="date"
                  name={k}
                  min={data.day}
                  defaultValue={m.date}
                  required
                />
              </label>
            ))}
          </div>
          <div className="weekday">
            {week.map((w) => (
              <label key={w}>
                <input type="checkbox" name="days" value={w} defaultChecked />
                <span>{t(weekdays[w])}</span>
              </label>
            ))}
          </div>
          <label className="choice">
            <input
              type="checkbox"
              checked={full}
              onChange={(e) => toggle(e.target.checked)}
            />
            {t("Journée entière")}
          </label>
          {!full && (
            <div className="pair">
              <label>
                {t("Début")}
                <input type="time" name="time" required />
              </label>
              <label>
                {t("Fin")}
                <input type="time" name="until" required />
              </label>
            </div>
          )}
          {request ? (
            <label>
              {t("Note à la direction")}
              <textarea name="note" maxLength={300} />
            </label>
          ) : (
            <small>
              {t(
                "Réaffectez ou déplacez les séances concernées avant d’enregistrer.",
              )}
            </small>
          )}
        </>
      )}
      <button className="primary" disabled={busy}>
        {t("Enregistrer")}
      </button>
    </form>
  );
}
