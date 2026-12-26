import React, { useState } from "react";
import { useLocale } from "./Locale";
import { addDays, occurrence, validDate } from "./calendar.mjs";
import { alternatives, seriesDates, stamp, trials } from "./scheduling.mjs";

export function Makeups({ data, date, show }) {
  const { t } = useLocale();
  const pending = data.makeups?.filter((x) => !x.target) || [];
  if (!pending.length) return null;
  return (
    <section className="desk">
      <header>
        <h2>
          {t("Séances à rattraper")} · {pending.length}
        </h2>
      </header>
      {pending.map((x) => {
        const g = data.groups.find((v) => v.id === x.g);
        return (
          g && (
            <div key={x.id} className="row">
              <span className="grow">
                <b>
                  {g.title} · {g.level}
                </b>
                <small>
                  {t("Séance annulée")} · {x.origin}
                </small>
              </span>
              <button
                className="link"
                onClick={() =>
                  show({
                    action: "makeup",
                    id: x.id,
                    g,
                    date: x.origin,
                    selected: date,
                  })
                }
              >
                {t("Planifier un rattrapage")}
              </button>
            </div>
          )
        );
      })}
    </section>
  );
}

function openDate(g, d, data, source) {
  return (
    validDate(d) &&
    d >= data.day &&
    d >= g.start &&
    d <= g.end &&
    !data.closures.includes(d) &&
    !(d === data.day && g.version) &&
    (d === source || !occurrence(g, d, data.closures))
  );
}
export function LessonEditor({ m, data, busy, save }) {
  const { t } = useLocale(),
    makeup = m.action === "makeup";
  const g = data.groups.find((x) => x.id === m.g.id);
  const [cancel, setCancel] = useState(false),
    [weeks, repeat] = useState(1);
  const [time, setTime] = useState(m.g.time),
    [room, setRoom] = useState(m.g.room);
  const source = makeup ? null : m.date;
  const [target, setTarget] = useState(() => (makeup ? m.selected : m.date));
  if (!g) return <p>{t("Classe introuvable.")}</p>;
  const dates = weeks > 1 ? seriesDates(data, g, m.date, weeks) : [target];
  const possible = openDate(g, target, data, source);
  const fixed = dates.some(
    (d) =>
      trials(data, g.id, d).length &&
      occurrence(g, d, data.closures)?.time !== time,
  );
  const held = !makeup && trials(data, g.id, m.date).length > 0;
  const exam =
    !makeup &&
    data.grades.some((a) => a.g === g.id && a.scheduled && a.day === m.date);
  const blocked = (held || exam) && (cancel || target !== m.date);
  const proposed =
    possible && !fixed
      ? alternatives(data, m.g, dates, time, room, makeup || target !== source)
      : [];
  const fits = proposed.some((x) => x.time === time && x.room === room);
  const options = proposed
    .filter((x) => x.time !== time || x.room !== room)
    .slice(0, 3);
  const more = [];
  if (
    !cancel &&
    weeks === 1 &&
    !held &&
    !exam &&
    (makeup || !fits) &&
    validDate(target)
  ) {
    for (let i = 1; i <= 28 && more.length < 3; i++) {
      const d = addDays(target, i);
      if (!openDate(g, d, data, source)) continue;
      const best = alternatives(data, m.g, [d], time, room, true)[0];
      if (best) more.push({ ...best, date: d });
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const base = {
          g: g.id,
          date: m.date,
          expected: makeup ? undefined : stamp(m.g, m.date),
        };
        if (cancel) return save({ ...base, action: "lesson" });
        save({
          ...base,
          action: makeup ? "makeup" : weeks > 1 ? "series" : "lesson",
          target,
          time,
          room,
          ...(makeup ? { id: m.id } : weeks > 1 ? { weeks, dates } : {}),
        });
      }}
    >
      <b>
        {g.title} · {g.level} · {m.date}
      </b>
      {!makeup && (
        <label className="choice">
          <input
            type="checkbox"
            checked={cancel}
            onChange={(e) => setCancel(e.target.checked)}
          />
          {t("Annuler uniquement cette séance")}
        </label>
      )}
      {cancel ? (
        <small>{t("Cette séance apparaîtra dans les rattrapages.")}</small>
      ) : (
        <>
          {!makeup && (
            <label>
              {t("Répéter chaque semaine")}
              <select
                name="weeks"
                value={weeks}
                onChange={(e) => {
                  repeat(+e.target.value);
                  setTarget(m.date);
                }}
              >
                <option value="1">{t("Cette séance uniquement")}</option>
                {Array.from({ length: 11 }, (_, i) => (
                  <option key={i} value={i + 2}>
                    {i + 2} {t("semaines")}
                  </option>
                ))}
              </select>
            </label>
          )}
          {weeks === 1 ? (
            <label>
              {t("Date")}
              <input
                type="date"
                name="target"
                min={data.day}
                max={g.end}
                required
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              />
            </label>
          ) : (
            <div className="seriesPreview">
              <b>
                {t("Séances concernées")} · {dates.length}
              </b>
              <p>
                <bdi>{dates.join(" · ")}</bdi>
              </p>
              <small>
                {t(
                  "Les semaines suivantes excluent les fermetures, exceptions, examens et remplacements.",
                )}
              </small>
              {dates.length < 2 && <p>{t("Série modifiée ou trop courte.")}</p>}
            </div>
          )}
          <div className="pair">
            <label>
              {t("Heure")}
              <input
                type="time"
                name="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
              />
            </label>
            <label>
              {t("Salle")}
              <select
                name="room"
                required
                value={room}
                onChange={(e) => setRoom(e.target.value)}
              >
                {data.rooms.map((r) => (
                  <option
                    key={r.code}
                    value={r.name}
                    disabled={!r.enabled || r.capacity < g.capacity}
                  >
                    {r.name} · {r.capacity} {t("places")}
                    {!r.enabled ? " · " + t("Hors service") : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {!fits && !fixed && !blocked && (
            <b className="lowText">{t("Créneau indisponible")}</b>
          )}
          {!blocked && !fixed && (options.length > 0 || more.length > 0) && (
            <div>
              <small>{t("Créneaux disponibles")}</small>
              <div className="slotChoices">
                {[...options, ...more].map((x) => (
                  <button
                    type="button"
                    key={[x.date, x.time, x.room].join("/")}
                    onClick={() => {
                      if (x.date) setTarget(x.date);
                      setTime(x.time);
                      setRoom(x.room);
                    }}
                  >
                    <bdi>
                      {x.date ? x.date + " · " : ""}
                      {x.time}
                    </bdi>{" "}
                    · {t("Salle")} {x.room}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
      {(blocked || (!cancel && fixed)) && (
        <p>
          {t(
            blocked && exam
              ? "Un examen est prévu. Retirez-le avant de déplacer ou fermer la séance."
              : "Déplacez les essais réservés avant de modifier la séance.",
          )}
        </p>
      )}
      <button
        disabled={
          busy ||
          blocked ||
          (!cancel && (!fits || (weeks > 1 && dates.length < 2)))
        }
        className="primary"
      >
        {t(cancel ? "Confirmer l’annulation" : "Enregistrer")}
      </button>
    </form>
  );
}
