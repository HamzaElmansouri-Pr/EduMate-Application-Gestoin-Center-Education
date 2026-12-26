import { useLocale } from "./Locale";
import React, { useState } from "react";
import { monthlyReport, accountantRows } from "./accounting.mjs";
import { downloadCsv } from "./csv.mjs";
const money = (n) =>
  n == null
    ? "À vérifier"
    : n.toLocaleString("fr-FR", { maximumFractionDigits: 2 }) + " DH";
const cents = (value) => Math.round(Number(value) * 100);

export function BankForm({ m, save, busy }) {
  const { t } = useLocale();
  const x = m.stream;
  const [credit, setCredit] = useState(""),
    [debit, setDebit] = useState("");
  const a = cents(credit) - 100 * x.income,
    b = cents(debit) - 100 * x.spent;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save({
          action: "reconcile",
          month: x.month,
          method: x.method,
          last: x.last,
          signature: x.signature,
          credit: cents(credit),
          debit: cents(debit),
          reason: e.currentTarget.elements.reason.value,
        });
      }}
    >
      <b>
        {x.method} · {x.month}
      </b>
      <p>
        {t(
          "Recopiez les mouvements du relevé pour ce mode uniquement. Saisissez 0 si aucun mouvement.",
        )}
      </p>
      {[
        [credit, setCredit, "Crédits du relevé en DH", x.income, a],
        [debit, setDebit, "Débits du relevé en DH", x.spent, b],
      ].map(([value, set, label, total, diff]) => (
        <label key={label}>
          {t(label)}
          <input
            aria-label={t(label)}
            type="number"
            step="0.01"
            min="0"
            max="10000000000"
            required
            value={value}
            onChange={(e) => set(e.target.value)}
          />
          <small>
            {t("Registre")} · {money(total)}{" "}
            {value !== "" && " · Écart " + money(diff / 100)}
          </small>
        </label>
      ))}
      <label>
        {t("Justification des écarts")}
        <input
          name="reason"
          required={!!(a || b)}
          minLength={2}
          maxLength={200}
        />
      </label>
      <button className="primary" disabled={busy}>
        {t("Enregistrer le rapprochement")}
      </button>
    </form>
  );
}
function Row({ label, value, note, children }) {
  return (
    <div className="row">
      <div className="grow">
        <b>{label}</b>
        {note && <small>{note}</small>}
      </div>
      {children ?? <b>{money(value)}</b>}
    </div>
  );
}
export function Accounting({ data, month, show }) {
  const { t } = useLocale();
  const r = monthlyReport(data, month);
  const checks = data.bankChecks.filter((x) => x.month === month);
  const streams = data.streams.filter((x) => x.month === month);
  return (
    <div className="accounting">
      <section>
        <header>
          <h2>{t("Résultat mensuel")}</h2>
          <button
            className="link"
            onClick={() =>
              downloadCsv("EduMate-synthese-" + month, accountantRows(data, r))
            }
          >
            {t("Synthèse CSV")}
          </button>
        </header>
        <Row label={t("Encaissements datés")} value={r.income} />
        <Row label={t("Dépenses payées")} value={r.spent} />
        <Row label={t("Flux net")} value={r.income - r.spent} />
        {r.legacy > 0 && (
          <p>Reçus sans date exclus du calcul · {money(r.legacy)}</p>
        )}
        <details open>
          <summary>{t("Charges par catégorie")}</summary>
          {r.breakdown.map(([label, total]) => (
            <Row key={label} label={t(label)} value={total} />
          ))}
          {!r.breakdown.length && <p>{t("Aucune dépense.")}</p>}
        </details>
        <Row
          label={t("Résultat de gestion estimé")}
          value={r.estimate}
          note={
            "Flux net + paie professeurs versée (" +
            money(r.payroll) +
            ") − rémunérations acquises (" +
            money(r.classes.cost) +
            ")"
          }
        />
        <small>
          {r.estimate === null
            ? "Vérifiez les contrats et les séances non confirmées. "
            : ""}
          Estimation sur encaissements avant impôts. Les autres charges restent
          à leur date de paiement.
        </small>
      </section>
      <section>
        <h2>{t("Caisse et banque")}</h2>
        {r.byMethod.map((x) => {
          const stream = streams.find((y) => y.method === x.method);
          const last = checks.find((b) => b.id === stream?.last);
          return (
            <div key={x.method}>
              <Row
                label={t(x.method)}
                note={
                  "Entrées " + money(x.income) + " · Sorties " + money(x.spent)
                }
                value={x.income - x.spent}
              />
              {stream && (
                <div className="bankAction">
                  <small>{last?.status ?? "Non vérifié"}</small>
                  <button
                    className="link"
                    onClick={() => show({ action: "reconcile", stream })}
                  >
                    {t("Rapprocher")} · {t(x.method)}
                  </button>
                </div>
              )}
              {x.method === "Espèces" && (
                <>
                  <small>
                    {r.closes.length} clôture(s) ·{" "}
                    {r.closes.filter((c) => c.counted !== c.expected).length}{" "}
                    avec écart
                  </small>
                  {r.closes
                    .filter((c) => c.counted !== c.expected)
                    .map((c) => (
                      <Row
                        key={c.day}
                        label={c.day}
                        note={c.reason}
                        value={c.counted - c.expected}
                      />
                    ))}
                  {!!r.open.length && (
                    <p>Espèces sans clôture · {r.open.join(" · ")}</p>
                  )}
                </>
              )}
            </div>
          );
        })}
        {!!checks.length && (
          <details>
            <summary>Historique des rapprochements · {checks.length}</summary>
            {checks.map((c) => (
              <div className="bankEntry" key={c.id}>
                <b>
                  {c.method} · {c.status}
                </b>
                <small>
                  {c.actor} · {c.stamp} UTC
                </small>
                <p>
                  Crédits {money(c.credit / 100)} · écart{" "}
                  {money(c.credit / 100 - c.income)}
                  <br />
                  Débits {money(c.debit / 100)} · écart{" "}
                  {money(c.debit / 100 - c.spent)}
                </p>
                {c.reason}
              </div>
            ))}
          </details>
        )}
      </section>
      <section>
        <h2>{t("Contribution par classe")}</h2>
        <small>
          {t("Recettes affectées − coût pédagogique, hors charges communes.")}
        </small>
        {r.classes.classes.map((x) => (
          <Row
            key={x.group.id}
            label={x.group.title + " · " + x.group.level}
            value={x.balance}
            note={
              money(x.received) +
              " − " +
              money(x.missing ? null : x.cost) +
              (x.pending ? " · séances à confirmer" : "") +
              (x.estimated ? " · fixe réparti" : "")
            }
          />
        ))}
        <Row
          label={t("Recettes non affectées")}
          value={r.classes.otherReceipts}
        />
        {!!r.classes.creditChange && (
          <Row
            label={t("Variation des avances")}
            value={r.classes.creditChange}
          />
        )}
        <Row label={t("Paie non répartie")} value={r.classes.unassigned} />
      </section>
      <section>
        <h2>{t("Par professeur")}</h2>
        {r.teachers.map((x) => (
          <Row
            key={x.teacher}
            label={x.name}
            value={x.agreement ? x.collected - x.earned : null}
            note={
              money(x.collected) +
              " − " +
              money(x.agreement ? x.earned : null) +
              " · " +
              (!x.agreement
                ? "Contrat manquant"
                : x.approved
                  ? "Validé"
                  : "Provisoire")
            }
          />
        ))}
        {!r.teachers.length && <p>{t("Aucune activité.")}</p>}
      </section>
    </div>
  );
}
