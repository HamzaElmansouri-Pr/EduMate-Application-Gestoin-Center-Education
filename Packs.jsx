import { packAmount, remainingLessons } from "./pack-units.mjs";
import React, { useState } from "react";
import { useLocale } from "./Locale";

export function OfferButton({ data, g, show }) {
  const { t } = useLocale();
  const offer = data.offers.find((o) => o.g === g.id);
  return (
    <button
      className="link"
      disabled={g.end < data.day}
      onClick={() => show({ action: "offer", g, offer })}
    >
      {offer ? (
        <>
          {packAmount(offer.unit, offer.quantity, t)} · {offer.price} {t("DH")}
        </>
      ) : (
        t("Ajouter un pack")
      )}
    </button>
  );
}
export function PackButton({ data, student, show }) {
  const { t } = useLocale();
  const offers = data.offers.filter((o) => student.ids.includes(o.g));
  if (student.archived || !offers.length) return null;
  const accounts = data.balances.filter((a) => a.s === student.id);
  const lowest = accounts.sort(
    (a, b) => remainingLessons(a) - remainingLessons(b),
  )[0];
  return (
    <button
      className={
        "link packButton" +
        (lowest && remainingLessons(lowest) <= 2 ? " low" : "")
      }
      onClick={() =>
        show({
          action: "pack",
          s: student.id,
          g: lowest?.g ?? offers[0].g,
          offers,
          accounts,
          token: crypto.randomUUID(),
          day: data.day,
        })
      }
    >
      {lowest ? (
        lowest.left < 0 ? (
          <>
            {packAmount(lowest.unit, -lowest.left, t)} · {t("À régulariser")}
          </>
        ) : (
          <>{packAmount(lowest.unit, lowest.left, t)}</>
        )
      ) : (
        t("Pack")
      )}
    </button>
  );
}
export function PackForm({ data, m, busy, save, show }) {
  const { t } = useLocale();
  const [id, pick] = useState(m.g);
  const [statement, view] = useState(false);
  const [unit, setUnit] = useState(m.offer?.unit ?? "session");
  if (m.action === "offer")
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const fields = new FormData(e.target);
          save({
            action: "offer",
            g: m.g.id,
            unit,
            quantity:
              Number(fields.get("quantity")) * (unit === "minute" ? 60 : 1),
            price: Number(fields.get("price")),
            revision: m.offer?.revision ?? 0,
          });
        }}
      >
        <b>
          {m.g.title} · {m.g.level}
        </b>
        <label>
          {t("Unité du pack")}
          <select
            name="unit"
            value={unit}
            disabled={data.balances.some((a) => a.g === m.g.id)}
            onChange={(e) => setUnit(e.target.value)}
          >
            <option value="session">{t("Séances")}</option>
            <option value="minute">{t("Heures")}</option>
          </select>
        </label>
        <label>
          {t(unit === "minute" ? "Nombre d’heures" : "Nombre de séances")}
          <input
            type="number"
            min={1}
            max={500}
            name="quantity"
            required
            defaultValue={
              m.offer
                ? m.offer.quantity / (m.offer.unit === "minute" ? 60 : 1)
                : 10
            }
          />
        </label>
        <label>
          {t("Prix total du pack en DH")}
          <input
            type="number"
            min={1}
            max={1000000}
            name="price"
            required
            defaultValue={m.offer?.price}
          />
        </label>
        <small>
          {t(
            "Option en plus du tarif mensuel. Les packs déjà vendus restent inchangés.",
          )}
        </small>
        <button className="primary" disabled={busy}>
          {t("Enregistrer")}
        </button>
      </form>
    );
  const s = data.students.find((x) => x.id === m.s);
  const group = data.groups.find((x) => x.id === id);
  const offer = m.offers.find((x) => x.g === id);
  const account = data.balances.find((x) => x.s === m.s && x.g === id);
  const previous = m.accounts.find((x) => x.g === id);
  const hourly = offer.unit === "minute";
  const duration =
    data.lessons.find((l) => l.g === id && l.date === data.day)?.duration ??
    group.duration;
  const format = (value) => packAmount(offer.unit, value, t);
  const monthly = data.bills.find(
    (b) => b.s === m.s && b.month === data.day.slice(0, 7),
  );
  const blocked = !account && (monthly?.paid || monthly?.kind !== "Standard");
  const left =
    (account?.left ?? 0) +
    offer.quantity -
    (!account && ["P", "R"].includes(group.marks[m.s])
      ? hourly
        ? duration
        : 1
      : 0);
  if (statement && account)
    return (
      <>
        <div className="receipt packStatement">
          <h2>{data.centre || "Centre Atlas · Démo"}</h2>
          <p>
            {t("Relevé du pack")} · <bdi>{data.day}</bdi>
          </p>
          <b>
            {s.name} · #{s.id}
          </b>
          <p>
            {group.title} · {group.level}
          </p>
          <h3>
            {t("Solde")} · <bdi>{format(account.left)}</bdi>
          </h3>
          <small>
            {t("Achetées")} · {format(account.bought)} · {t("Utilisées")} ·{" "}
            {format(account.used)}
          </small>
          {!!account.pending && (
            <p>
              {t("Durées en attente de confirmation")} · {account.pending}
            </p>
          )}
          <h3>{t("Achats")}</h3>
          {data.payments
            .filter((p) => p.packId === account.id)
            .map((p) => (
              <div className="row" key={p.id}>
                <span className="grow">
                  <bdi>{p.day}</bdi> · #{p.id}
                  <small>{format(p.quantity)}</small>
                </span>
                <span>
                  {p.amount} {t("DH")}
                  {p.reason && <small>{t("Annulé")}</small>}
                </span>
              </div>
            ))}
          <h3>{t("Historique des déductions")}</h3>
          {account.usage.map((u) => (
            <div className="row" key={u.day}>
              <span className="grow">
                <bdi>{u.day}</bdi>
                {u.pending && <small>{t("Provisoire")}</small>}
              </span>
              <bdi>{format(u.amount)}</bdi>
            </div>
          ))}
          {!account.usage.length && <small>{t("Aucune déduction")}</small>}
        </div>
        <button className="primary" onClick={() => window.print()}>
          {t("Imprimer le relevé")}
        </button>
        <button className="link" onClick={() => view(false)}>
          {t("Retour au pack")}
        </button>
      </>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save({
          action: "pack",
          day: m.day,
          s: m.s,
          g: id,
          unit: offer.unit,
          quantity: offer.quantity,
          amount: offer.price,
          revision: offer.revision,
          method: e.target.elements.method.value,
          token: m.token,
          account: previous?.id ?? null,
          bought: previous?.bought ?? 0,
        });
      }}
    >
      <b>
        {s.name} · #{s.id}
      </b>
      <label>
        {t("Classe")}
        <select value={id} onChange={(e) => pick(+e.target.value)}>
          {m.offers.map((o) => {
            const g = data.groups.find((g) => g.id === o.g);
            return (
              <option key={o.g} value={o.g}>
                {g.title} · {g.level}
              </option>
            );
          })}
        </select>
      </label>
      {account ? (
        <div className="payNumbers">
          {[
            [t("Achetées"), account.bought],
            [t("Utilisées"), account.used],
            [t("Solde"), account.left],
          ].map(([k, v]) => (
            <span key={k}>
              <small>{k}</small>
              <b>{hourly ? format(v) : v}</b>
            </span>
          ))}
        </div>
      ) : (
        <small>
          {t(
            "Ce pack remplace la mensualité de cette classe dès ce mois et les mois suivants. Les autres classes restent inchangées.",
          )}
        </small>
      )}
      {account && (
        <button type="button" className="link" onClick={() => view(true)}>
          {t("Relevé du pack")} · {account.usage.length} {t("séances")}
        </button>
      )}
      {account?.expiry && (
        <button
          type="button"
          className="link"
          onClick={() =>
            show({ action: "packDeadline", account, name: s.name })
          }
        >
          {t("Date de fin du pack")} · {account.expiry.deadline || t("Définir")}
        </button>
      )}
      {!!account?.pending && (
        <small>
          {t("Durées en attente de confirmation")} · {account.pending}
        </small>
      )}
      <b>
        {format(offer.quantity)} · {offer.price} {t("DH")}
      </b>
      <small>
        {t("Solde après achat")} · {format(left)}
      </small>
      <small>
        {t(
          hourly
            ? "Présence ou retard : durée prévue, puis minutes confirmées. Absence : aucune déduction."
            : "Présence ou retard : une séance. Absence : aucune. Les séances à régulariser sont déduites du prochain achat.",
        )}
      </small>
      <label>
        {t("Règlement")}
        <select name="method">
          {data.methods.map((x) => (
            <option key={x} value={x}>
              {t(x)}
            </option>
          ))}
        </select>
      </label>
      {blocked ? (
        <small role="alert">
          {t(
            "Passage au pack possible avant le premier paiement mensuel, au tarif standard.",
          )}
        </small>
      ) : null}
      {data.closed && <small role="alert">{t("Caisse clôturée")}</small>}
      {group.end < data.day && <small role="alert">{t("· Terminé")}</small>}
      <button
        disabled={busy || !!blocked || !!data.closed || group.end < data.day}
        className="primary"
      >
        {t("Encaisser le pack")} · {offer.price} {t("DH")}
      </button>
    </form>
  );
}
