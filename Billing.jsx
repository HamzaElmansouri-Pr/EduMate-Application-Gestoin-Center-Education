import React, { useState } from "react";
import { useLocale } from "./Locale";
export const billingTitles = {
  subscription: "Abonnement et frais",
  instalments: "Échéancier",
  advance: "Avance",
  useCredit: "Utiliser le crédit",
  reverseCredit: "Annuler l’imputation",
  stopRenewal: "Arrêter le renouvellement",
};
const cycles = {
  0: "Tarif des classes",
  1: "Mensuel",
  3: "Trimestriel",
  12: "Annuel",
};
function plus(month, n) {
  const d = new Date(month + "-01T12:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
}
export function BillingTools({ data, b, s, open, director }) {
  const { t } = useLocale();
  const current = data.day.startsWith(b.month);
  const rule =
    current &&
    data.subscriptions.find((x) => x.s === s.id && x.untilMonth >= b.month);
  const elapsed = rule
    ? (Number(b.month.slice(0, 4)) - Number(rule.start.slice(0, 4))) * 12 +
      Number(b.month.slice(5)) -
      Number(rule.start.slice(5))
    : 0;
  const duration = rule?.cycle || 1;
  const offset = elapsed % duration;
  const uses = data.creditUses.filter(
    (x) => x.s === s.id && x.month === b.month,
  );
  const button = (action, fields = {}) => (
    <button
      className="link"
      disabled={!!data.closed}
      onClick={() => open(action, { b, s: s.id, ...fields })}
    >
      {t(billingTitles[action])}
    </button>
  );
  return (
    <div className="billingTools">
      {(!!b.registration || !!b.insurance || !!b.cycle || !!b.discount) && (
        <small>
          {[
            b.cycle && t(cycles[b.cycle]),
            b.registration && t("Inscription") + " " + b.registration + " DH",
            b.insurance && t("Assurance") + " " + b.insurance + " DH",
            b.discount && t("Remise fratrie") + " −" + b.discount + " DH",
          ]
            .filter(Boolean)
            .join(" · ")}
        </small>
      )}
      {b.schedule &&
        b.parts.map((r) => (
          <small
            key={r.due}
            className={r.remaining && r.due < data.day ? "danger" : ""}
          >
            {r.due} · {t("Reste")} {r.remaining} / {r.amount} DH
          </small>
        ))}
      {!!s.credit && (
        <small>
          {t("Crédit disponible")} · {s.credit} DH
        </small>
      )}
      <details>
        <summary>{t("Facturation et avances")}</summary>
        {rule && (
          <p>
            {t(cycles[rule.cycle])} · {rule.cycle ? rule.price + " DH · " : ""}
            {t("Fin incluse")} {rule.untilMonth}
          </p>
        )}
        <div className="actions">
          {director &&
          current &&
          !s.archived &&
          !b.paid &&
          !b.schedule &&
          (b.kind === "Standard" || b.cycle || b.discount) &&
          !offset
            ? button("subscription", { rule })
            : null}
          {director &&
            rule &&
            rule.untilMonth > plus(b.month, duration - 1 - offset) &&
            button("stopRenewal", { rule })}
          {director && !s.archived && b.fee > 0 && button("instalments")}
          {current && !s.archived && button("advance")}
          {!!s.credit && b.remaining > 0 && button("useCredit")}
        </div>
        {uses.map((x) => (
          <div key={x.id}>
            {t("Avance")} #{x.payment} · {x.day} · {x.amount} DH{" "}
            {x.voided
              ? t("Annulé")
              : director &&
                x.day === data.day &&
                button("reverseCredit", { id: x.id })}
          </div>
        ))}
      </details>
    </div>
  );
}
export function BillingForm({ data, m, save, busy }) {
  const { t } = useLocale();
  const { b, rule, action, s } = m;
  const h = data.households.find((x) => x.ids.includes(s));
  const [cycle, setCycle] = useState(rule?.cycle || 0),
    [price, setPrice] = useState(rule?.cycle ? rule.price : b.base),
    [discount, setDiscount] = useState(
      h && rule?.h === h.id ? rule.discount : 0,
    ),
    [registration, setReg] = useState(b.registration || 0),
    [insurance, setIns] = useState(b.insurance || 0),
    [rows, setRows] = useState(b.schedule || [{ due: b.due, amount: b.fee }]),
    [selected, pick] = useState(0);
  const deposits = data.payments.filter(
    (p) => p.s === s && p.advance && p.available > 0,
  );
  const p = deposits.find((p) => p.id === selected) || deposits[0];
  const total = rows.reduce((n, r) => n + Number(r.amount), 0);
  const net =
    (cycle ? +price : b.base) +
    +registration +
    +insurance -
    +discount +
    b.opening;
  const max =
    action === "useCredit"
      ? Math.min(p?.available || 0, b.remaining)
      : 100000000;
  const input = (label, v, set, min = 0, limit = 100000000) => (
    <label>
      {t(label)}
      <input
        type="number"
        min={min}
        max={limit}
        required
        value={v}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
  const send = (fields) =>
    save({
      action,
      s,
      day: m.day,
      token: m.token,
      month: b.month,
      revision: b.revision,
      paid: b.paid,
      ...fields,
    });
  function submit(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    if (action === "subscription")
      return send({
        cycle,
        price: +price,
        registration: +registration,
        insurance: +insurance,
        discount: +discount,
        h: h?.id,
        untilMonth: f.untilMonth || b.month,
      });
    if (action === "instalments")
      return send({ rows: rows.map((r) => ({ ...r, amount: +r.amount })) });
    if (action === "advance")
      return send({ amount: +f.amount, method: f.method });
    if (action === "useCredit")
      return send({
        amount: +f.amount,
        payment: p.id,
        available: p.available,
        expectedBalance: b.remaining,
      });
    send({ id: m.id });
  }
  return (
    <form onSubmit={submit}>
      <b>
        {data.students.find((x) => x.id === s)?.name} · #{s} · {b.month}
      </b>
      {action === "subscription" && (
        <>
          <label>
            {t("Cycle")}
            <select
              value={cycle}
              onChange={(e) => {
                const n = +e.target.value;
                setCycle(n);
                setPrice((n || 1) * b.base);
              }}
            >
              {Object.entries(cycles).map(([n, label]) => (
                <option key={n} value={n}>
                  {t(label)}
                </option>
              ))}
            </select>
          </label>
          {!!cycle && input("Prix par cycle en DH", price, setPrice, 1)}
          {h &&
            input(
              "Remise fratrie par cycle en DH",
              discount,
              setDiscount,
              0,
              cycle ? price : b.base,
            )}
          {(!!cycle || +discount > 0) && (
            <label>
              {t("Fin incluse")}
              <input
                type="month"
                key={cycle}
                name="untilMonth"
                min={plus(b.month, (cycle || 1) - 1)}
                step={cycle || 1}
                required
                defaultValue={
                  rule?.cycle === cycle ? rule.untilMonth : plus(b.month, 11)
                }
              />
            </label>
          )}
          <small>{t("Frais uniques ce mois")}</small>
          <div className="pair">
            {input("Inscription", registration, setReg)}
            {input("Assurance", insurance, setIns)}
          </div>
          <b>
            {t("Total du mois")} · {net} DH
          </b>
        </>
      )}
      {action === "instalments" && (
        <>
          <p>
            {t("Échéances par ordre de date")} · {total} / {b.fee} DH
          </p>
          {rows.map((r, i) => (
            <div className="pair" key={i}>
              <label>
                {t("Date")} {i + 1}
                <input
                  type="date"
                  min={b.month + "-01"}
                  required
                  value={r.due}
                  onChange={(e) =>
                    setRows(
                      rows.map((x, j) =>
                        i === j ? { ...x, due: e.target.value } : x,
                      ),
                    )
                  }
                />
              </label>
              {input(
                "Montant en DH",
                r.amount,
                (v) =>
                  setRows(
                    rows.map((x, j) => (i === j ? { ...x, amount: v } : x)),
                  ),
                1,
                b.fee,
              )}
            </div>
          ))}
          <div className="actions">
            <button
              type="button"
              disabled={rows.length >= 24}
              onClick={() =>
                setRows([
                  ...rows,
                  { due: "", amount: Math.max(0, b.fee - total) },
                ])
              }
            >
              {t("Ajouter une échéance")}
            </button>
            <button
              type="button"
              disabled={rows.length <= 1}
              onClick={() => setRows(rows.slice(0, -1))}
            >
              {t("Retirer")}
            </button>
          </div>
          {b.schedule && (
            <button
              type="button"
              disabled={busy}
              onClick={() => send({ rows: [] })}
            >
              {t("Supprimer l’échéancier")}
            </button>
          )}
        </>
      )}
      {action === "advance" && (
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
      )}
      {action === "useCredit" && (
        <label>
          {t("Avance")}
          <select value={p?.id} onChange={(e) => pick(+e.target.value)}>
            {deposits.map((x) => (
              <option key={x.id} value={x.id}>
                #{x.id} · {x.day} · {x.available} DH
              </option>
            ))}
          </select>
        </label>
      )}
      {["advance", "useCredit"].includes(action) && (
        <label>
          {t("Montant en DH")}
          <input
            key={p?.id}
            type="number"
            required
            name="amount"
            min={1}
            max={max}
            defaultValue={action === "useCredit" ? max : ""}
          />
        </label>
      )}
      {action === "stopRenewal" && (
        <p>
          {t(
            "Le cycle en cours reste couvert. Le tarif des classes reprendra ensuite.",
          )}
        </p>
      )}
      {action === "reverseCredit" && (
        <p>{t("Le montant reviendra au crédit de cet élève.")}</p>
      )}
      <button
        className="primary"
        disabled={
          busy ||
          (action === "instalments" && total !== b.fee) ||
          (action === "useCredit" && !p)
        }
      >
        {t("Confirmer")}
      </button>
    </form>
  );
}
