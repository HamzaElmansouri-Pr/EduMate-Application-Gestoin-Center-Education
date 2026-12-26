import { PathFields, PathLabel } from "./Pathways";
import { profiles } from "./pathways.mjs";
import { OfferButton } from "./Packs";
import React, { useState } from "react";
import { ClassReport } from "./ClassReport";
import {
  ChartColumn,
  DoorOpen,
  GraduationCap,
  BookOpen,
  Plus,
} from "lucide-react";
import { ScheduleFields, repeat } from "./Academic";
import {
  roomKey,
  roomUsage,
  minutes,
  finish,
  firstCollision,
} from "./calendar.mjs";
import { useLocale } from "./Locale";
import { hours, scheme } from "./Teaching";

export function RoomList({ data, show }) {
  const { t } = useLocale();
  const [date, setDate] = useState(data.day);
  const [time, setTime] = useState(() =>
    new Intl.DateTimeFormat("fr-FR", {
      timeZone: "Africa/Casablanca",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(new Date()),
  );
  const [duration, setDuration] = useState(() =>
    String(Math.max(15, Math.min(60, 1440 - minutes(time)))),
  );
  const valid =
    date >= data.day &&
    time &&
    Number.isInteger(+duration) &&
    +duration >= 15 &&
    +duration <= 720 &&
    minutes(time) + Number(duration) <= 1440;
  const closed = data.closures.includes(date);
  const usage = valid
    ? roomUsage(data.groups, data.closures, date, time, +duration)
    : new Map();
  const free = data.rooms.filter((r) => r.enabled && !usage.has(r.code)).length;
  return (
    <>
      <div className="slot">
        <label>
          {t("Date")}
          <input
            type="date"
            min={data.day}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label>
          {t("Début")}
          <input
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
        </label>
        <label>
          {t("Durée (min)")}
          <input
            type="number"
            min={15}
            max={720}
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
          />
        </label>
      </div>
      <p>
        {!valid ? (
          t("Vérifiez le créneau.")
        ) : closed ? (
          t("Centre fermé")
        ) : (
          <>
            {free}/{data.rooms.length} {t("salles libres")} ·{" "}
            <bdi dir="ltr">
              {time} – {finish({ time, duration: +duration })}
            </bdi>
          </>
        )}
      </p>
      {data.rooms.map((r) => {
        const list = usage.get(r.code) || [];
        const available = r.enabled && valid && !closed && !list.length;
        return (
          <div key={r.code} className="row resourceRow">
            <span className="grow">
              <b>
                {t("Salle")} {r.name}
              </b>
              <small>
                {r.capacity} {t("places")}
              </small>
              {list.map((g) => (
                <small key={g.id}>
                  {g.title} · {g.level} · {g.teacher} ·{" "}
                  <bdi dir="ltr">
                    {g.time} – {finish(g)}
                  </bdi>
                </small>
              ))}
            </span>
            <span className={available ? "tag done" : "tag"}>
              {!r.enabled
                ? t("Hors service")
                : !valid
                  ? "—"
                  : closed
                    ? t("Fermé")
                    : list.length
                      ? t("Occupée")
                      : t("Libre")}
            </span>
            {show && (
              <div className="roomTools">
                {available && (
                  <button
                    className="link"
                    onClick={() =>
                      show({
                        action: "group",
                        slot: { date, time, duration: +duration, room: r },
                      })
                    }
                  >
                    {t("Réserver")}
                  </button>
                )}
                <button
                  className="link"
                  onClick={() => show({ action: "room", room: r })}
                >
                  {t("Modifier")}
                </button>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
export function Resources({ data, show }) {
  const { t } = useLocale();
  const [tab, setTab] = useState(0);
  const [query, setQuery] = useState("");
  const tabs = [
    [GraduationCap, "Professeurs", data.team, "staff", "Professeur"],
    [DoorOpen, "Salles", data.rooms, "room", "Salle"],
    [BookOpen, "Classes", data.groups, "group", "Classe"],
    [ChartColumn, "Bilan", null],
  ];
  const [, , items, action, label] = tabs[tab];
  const matches = (value) =>
    value.toLowerCase().includes(query.trim().toLowerCase());
  const disabled = new Set(
    data.rooms.filter((r) => !r.enabled).map((r) => r.code),
  );
  const affected = data.groups.filter(
    (g) =>
      g.end >= data.day &&
      (disabled.has(roomKey(g.room)) ||
        Object.values(g.changes).some(
          (c) => c.room && disabled.has(roomKey(c.room)),
        )),
  );
  return (
    <div className="finance resources">
      <button
        className="profileChoice"
        onClick={() =>
          show({
            action: "centreProfile",
            revision: data.centreProfile.revision,
          })
        }
      >
        {t("Profil du centre")} · {t(profiles[data.centreProfile.kind])}
      </button>
      <div className="tabs">
        {tabs.map(([Icon, name, list], i) => (
          <button
            key={name}
            className={tab === i ? "active" : ""}
            aria-pressed={tab === i}
            onClick={() => {
              setTab(i);
              setQuery("");
            }}
          >
            <Icon />
            {t(name)}
            {list && " · " + list.length}
          </button>
        ))}
      </div>
      {affected.length > 0 && (
        <p role="alert">
          {t("Salle hors service · vérifier le planning")} ·{" "}
          {affected
            .map(
              (g) =>
                g.title +
                " " +
                g.level +
                " (" +
                [
                  ...new Set(
                    [
                      g.room,
                      ...Object.values(g.changes).map((c) => c.room),
                    ].filter((name) => name && disabled.has(roomKey(name))),
                  ),
                ].join(", ") +
                ")",
            )
            .join(", ")}
        </p>
      )}
      {tab === 3 ? (
        <ClassReport data={data} />
      ) : (
        <section>
          <header>
            <h2>{t(tabs[tab][1])}</h2>
            <button
              className="primary"
              onClick={() => show({ action, professor: action === "staff" })}
            >
              <Plus />
              {t(label)}
            </button>
          </header>
          {tab === 1 ? (
            <RoomList data={data} show={show} />
          ) : (
            <>
              <input
                type="search"
                aria-label={t("Rechercher")}
                placeholder={t("Rechercher")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {tab === 0
                ? data.team
                    .filter((p) => matches(p.name))
                    .map((person) => {
                      const st = data.statements.find(
                        (s) =>
                          s.month === data.day.slice(0, 7) &&
                          s.teacher === person.id,
                      );
                      const groups = data.groups.filter(
                        (g) => g.teacherId === person.id && g.end >= data.day,
                      );
                      return (
                        <div key={person.id} className="row resourceRow">
                          <span className="grow">
                            <b>{person.name}</b>
                            {!person.enabled && (
                              <small>{t("Accès suspendu")}</small>
                            )}
                            <small>
                              {groups
                                .map((g) => g.title + " " + g.level)
                                .join(" · ") || t("Aucune classe")}
                            </small>
                            <small>
                              {hours(st.duration)} · {t("À payer")}{" "}
                              {st.remaining} DH
                            </small>
                          </span>
                          <button
                            className="link"
                            disabled={!!st.approved}
                            onClick={() =>
                              show({ action: "contract", person, st })
                            }
                          >
                            {st.agreement
                              ? scheme(st.agreement)
                              : t("Définir le tarif")}
                          </button>
                        </div>
                      );
                    })
                : data.groups
                    .filter((g) =>
                      matches(
                        [
                          g.title,
                          g.level,
                          g.room,
                          g.teacher,
                          g.path?.detail,
                          g.path?.cefr,
                        ].join(" "),
                      ),
                    )
                    .map((g) => (
                      <div className="row resourceRow" key={g.id}>
                        <span className="grow">
                          <b>
                            {g.title} · {g.level}
                          </b>
                          <small>
                            {g.teacher} · {t("Salle")} {g.room} · {g.count}/
                            {g.capacity} {t("places")}
                          </small>
                          <small>
                            {g.time} · {g.duration} min · {repeat(g, t)}
                          </small>
                          <PathLabel g={g} />
                          {!data.progress.some((h) => h.g === g.id) && (
                            <button
                              className="link"
                              onClick={() => show({ action: "pathway", g })}
                            >
                              {t(
                                g.path
                                  ? "Modifier le parcours"
                                  : "Définir le parcours",
                              )}
                            </button>
                          )}
                          {g.end < data.day && <small>{t("· Terminé")}</small>}
                          {g.nextFee != null && (
                            <small>
                              {data.priceMonth} · {g.nextFee} DH
                            </small>
                          )}
                        </span>
                        <div className="roomTools">
                          <button
                            className="link"
                            disabled={g.end.slice(0, 7) < data.priceMonth}
                            onClick={() =>
                              show({
                                action: "price",
                                g,
                                month: data.priceMonth,
                              })
                            }
                          >
                            {g.fee} {t("DH/mois")}
                          </button>
                          <OfferButton data={data} g={g} show={show} />
                        </div>
                      </div>
                    ))}
            </>
          )}
          {!items.length && <p>{t("Aucun élément pour le moment.")}</p>}
        </section>
      )}
    </div>
  );
}
export function ResourceForm({ m, busy, save }) {
  const { t } = useLocale();
  const r = m.room;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const d = Object.fromEntries(new FormData(e.target));
        save(
          m.action === "room"
            ? {
                action: "room",
                name: r?.name ?? d.name,
                capacity: +d.capacity,
                enabled: !!d.enabled,
                revision: r?.revision,
              }
            : {
                action: "price",
                month: m.month,
                g: m.g.id,
                previous: m.g.nextFee ?? null,
                fee: +d.fee,
              },
        );
      }}
    >
      {m.action === "room" ? (
        <>
          <label>
            {t("Nom de la salle")}
            <input
              name="name"
              defaultValue={r?.name}
              readOnly={!!r}
              required
              maxLength={40}
            />
          </label>
          <label>
            {t("Places")}
            <input
              name="capacity"
              type="number"
              defaultValue={r?.capacity}
              min={1}
              max={1000}
              required
            />
          </label>
          {r && (
            <>
              <label className="choice">
                <input
                  name="enabled"
                  type="checkbox"
                  defaultChecked={!!r.enabled}
                />
                {t("En service")}
              </label>
              <small>
                {t(
                  "La mise hors service bloque les nouvelles réservations. Déplacez les séances existantes dans Planning.",
                )}
              </small>
            </>
          )}
        </>
      ) : (
        <>
          <b>
            {m.g.title} · {m.g.level} · {m.g.fee} {t("DH/mois")}
          </b>
          <label>
            {t("Tarif par élève en DH")} · {m.month}
            <input
              name="fee"
              type="number"
              min={1}
              max={100000}
              required
              defaultValue={m.g.nextFee ?? m.g.fee}
            />
          </label>
          <small>
            {t(
              "Applicable dès le mois prochain. Les factures déjà émises restent inchangées.",
            )}
          </small>
        </>
      )}
      <button className="primary" disabled={busy}>
        {t("Enregistrer")}
      </button>
    </form>
  );
}

export function ClassForm({ data, save, busy, slot }) {
  const { t } = useLocale();
  const [draft, set] = useState({});
  const read = (form) => {
    const fields = new FormData(form);
    const d = Object.fromEntries(fields);
    return {
      ...d,
      teacher: +d.teacher,
      duration: +d.duration,
      days: fields.getAll("days").map(Number),
      capacity: +d.capacity,
      fee: +d.fee,
      end: d.end || "2099-12-31",
      changes: {},
    };
  };
  const room = data.rooms.find((r) => r.code === roomKey(draft.room || ""));
  const ready =
    draft.time &&
    draft.start &&
    draft.days.length &&
    draft.duration >= 15 &&
    draft.duration <= 720 &&
    minutes(draft.time) + draft.duration <= 1440 &&
    draft.start <= draft.end;
  const conflicts = new Map();
  if (ready)
    for (const g of data.groups) {
      const collision = firstCollision(
        draft,
        g,
        data.day,
        data.closures,
        (x, y) =>
          x.teacher === y.teacherId || roomKey(x.room) === roomKey(y.room),
      );
      if (collision)
        conflicts.set(g.id, g.title + " · " + g.level + " · " + collision);
    }
  if (ready)
    for (const block of data.blocks || []) {
      if (block.teacher !== draft.teacher) continue;
      const date = firstCollision(draft, block, data.day, data.closures);
      if (date) conflicts.set("block" + block.id, block.kind + " · " + date);
    }
  const invalid = room && (!room.enabled || room.capacity < draft.capacity);
  return (
    <form
      onChange={(e) => set(read(e.currentTarget))}
      onSubmit={(e) => {
        e.preventDefault();
        const { changes, ...fields } = read(e.currentTarget);
        save({
          ...fields,
          detail: fields.detail ?? fields.level,
          pathRevision: 0,
          hours: +fields.hours || 0,
          packPrice: +fields.packPrice || 0,
          action: "group",
        });
      }}
    >
      <PathFields data={data} />
      <label>
        {t("Professeur")}
        <select name="teacher" required>
          <option value="">{t("Sélectionner")}</option>
          {data.team
            .filter((s) => s.enabled)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · #{s.id}
              </option>
            ))}
        </select>
      </label>
      <div className="pair">
        <label>
          {t("Salle")}
          {data.rooms.length ? (
            <select
              name="room"
              defaultValue={slot?.room.name}
              required
              onChange={(e) => {
                const r = data.rooms.find((r) => r.name === e.target.value);
                if (r)
                  e.target.form.elements.capacity.value = Math.min(
                    r.capacity,
                    +e.target.form.elements.capacity.value || r.capacity,
                  );
              }}
            >
              <option value="">{t("Sélectionner")}</option>
              {data.rooms.map((r) => (
                <option key={r.code} value={r.name} disabled={!r.enabled}>
                  {r.name} · {r.capacity} {t("places")}
                  {!r.enabled ? " · " + t("Hors service") : ""}
                </option>
              ))}
            </select>
          ) : (
            <input name="room" required maxLength={40} />
          )}
        </label>
        <label>
          {t("Heure de début")}
          <input type="time" name="time" defaultValue={slot?.time} required />
        </label>
      </div>
      {!data.rooms.length && (
        <small>
          {t("La première salle sera créée avec la capacité de la classe.")}
        </small>
      )}
      <ScheduleFields day={data.day} slot={slot} />
      <label>
        {t("Tarif mensuel par élève en DH")}
        <input type="number" name="fee" min={1} max={100000} required />
      </label>
      {invalid && (
        <small role="alert">
          {t("Vérifiez la capacité et la disponibilité de la salle.")}
        </small>
      )}
      {[...conflicts].map(([id, msg]) => (
        <small role="alert" key={id}>
          {t("Conflit")} · {msg}
        </small>
      ))}
      {ready &&
        draft.room &&
        !!draft.teacher &&
        !invalid &&
        !conflicts.size && (
          <small className="green">{t("Créneau disponible")}</small>
        )}
      <button
        className="primary"
        disabled={busy || !!invalid || conflicts.size > 0}
      >
        {t("Enregistrer")}
      </button>
    </form>
  );
}
