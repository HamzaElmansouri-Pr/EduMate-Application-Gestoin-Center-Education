import { BillingTools } from "./Billing";
import { Households } from "./Households";
import { Paged } from "./Paged";
import { matchesPerson } from "./Productivity";
import { DocumentList, InvoiceButton } from "./Documents";
import { Inventory } from "./Inventory";
import { Accounting, BankForm } from "./Accounting";
import { categories, journalRows } from "./accounting.mjs";
import { packLabel } from "./pack-units.mjs";
import { downloadCsv } from "./csv.mjs";
import { useLocale } from "./Locale";
import React, { useState } from "react";
import { Download, Wallet, ArrowDownLeft, ArrowUpRight } from "lucide-react";
const money = (n) => n.toLocaleString("fr-FR") + " DH";
const sum = (rows, key = "amount") => rows.reduce((n, p) => n + p[key], 0);
export const financeTitles = {
  reconcile: "Rapprochement bancaire",
  pay: "Encaisser",
  expense: "Nouvelle dépense",
  voidExpense: "Annuler une dépense",
  close: "Clôture de caisse",
  adjust: "Tarif et échéance",
};
function csv(month, payments, expenses, closes) {
  const rows = [
    [
      "Opération",
      "Référence",
      "Date",
      "Période",
      "Nom ou libellé",
      "Mode",
      "Mouvement DH",
      "État",
      "Responsable",
      "Motif",
      "Fond",
      "Attendu",
      "Compté",
      "Écart",
    ],
    ...payments.map((p) => [
      p.productName
        ? p.productName + " × " + p.units
        : p.packId
          ? packLabel(p) + " · classe #" + p.packGroup
          : p.advance
            ? "Avance"
            : "Versement",
      p.id,
      p.day,
      p.month,
      p.name,
      p.method,
      p.reason ? 0 : p.amount,
      p.reason ? "Annulé" : "Validé",
      p.cashier,
      p.reason,
    ]),
    ...expenses.map((e) => [
      "Dépense",
      e.id,
      e.day,
      "",
      e.label,
      e.method,
      e.reason ? 0 : -e.amount,
      e.reason ? "Annulée · " + e.category : e.category,
      e.actor,
      e.reason
        ? e.reversedBy + " · " + e.reason + " · " + e.amount + " DH"
        : null,
    ]),
    ...closes.map((c) => [
      "Clôture",
      "",
      c.day,
      "",
      "",
      "",
      "",
      "Clôturé",
      c.actor,
      c.reason,
      c.opening,
      c.expected,
      c.counted,
      c.counted - c.expected,
    ]),
  ];
  downloadCsv("EduMate-" + month, rows);
}
export function Finance({ data, show, due, director, initialTab = 0 }) {
  const { t, locale } = useLocale();
  const money = (n) => n.toLocaleString(locale) + " " + t("DH");
  const [tab, setTab] = useState(due ? 1 : initialTab),
    [period, choose] = useState(""),
    [query, search] = useState(""),
    [late, lateOnly] = useState(false),
    [onlyDue, toggle] = useState(due);
  const { day, closed } = data,
    current = day.slice(0, 7),
    month = period || current;
  const payments = data.payments.filter((p) =>
      (p.day || p.month).startsWith(month),
    ),
    expenses = data.expenses.filter((e) => e.day.startsWith(month)),
    closes = data.closes.filter((c) => c.day.startsWith(month));
  const paid = sum(payments.filter((p) => !p.reason)),
    spent = sum(expenses.filter((e) => !e.reason));
  const students = new Map(data.students.map((s) => [s.id, s]));
  const overdue = (b) =>
    b.parts.filter((r) => r.due < day).reduce((n, r) => n + r.remaining, 0);
  const bills = data.bills.filter(
    (b) =>
      (late
        ? b.remaining > 0 && b.due < day
        : onlyDue
          ? b.remaining > 0
          : b.month === month) &&
      [students.get(b.s).name, b.s, students.get(b.s).phone]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const open = (action, fields = {}) =>
    show({ action, token: crypto.randomUUID(), day, ...fields });
  return (
    <div className="finance">
      <div className="tabs">
        {[
          "Versements",
          "Échéances",
          "Dépenses",
          "Caisse",
          ...(director ? ["Compta"] : []),
          "Stock",
          t("Documents"),
          "Familles",
        ].map((x, i) => (
          <button
            key={i}
            className={i === tab ? "active" : ""}
            onClick={() => setTab(i)}
          >
            {t(x)}
          </button>
        ))}
      </div>
      {tab === (director ? 7 : 6) ? (
        <Households data={data} director={director} show={show} />
      ) : tab === (director ? 6 : 5) ? (
        <DocumentList data={data} director={director} show={show} />
      ) : tab === (director ? 5 : 4) ? (
        <Inventory data={data} director={director} show={show} />
      ) : (
        <>
          <header>
            <select
              aria-label={t("Période du rapport")}
              value={month}
              onChange={(e) => {
                choose(e.target.value);
                toggle(false);
                lateOnly(false);
              }}
            >
              {[
                ...new Set([
                  ...data.periods,
                  ...data.payments.map((p) => p.month),
                ]),
              ]
                .sort()
                .reverse()
                .map((m) => (
                  <option key={m} value={m}>
                    {new Date(m + "-01T12:00:00").toLocaleDateString(locale, {
                      month: "long",
                      year: "numeric",
                    })}
                  </option>
                ))}
            </select>
            <button
              className="link"
              onClick={() =>
                tab === 4 && director
                  ? downloadCsv(
                      "EduMate-journal-" + month,
                      journalRows(data, month),
                    )
                  : csv(month, payments, expenses, closes)
              }
            >
              <Download />
              {tab === 4 && director ? t("Journal CSV") : t("Export CSV")}
            </button>
          </header>
          {tab === 4 && director ? (
            <Accounting data={data} month={month} show={show} />
          ) : (
            <div className="summary">
              {[
                [ArrowDownLeft, "Encaissé", paid],
                [ArrowUpRight, "Dépenses", spent],
                [Wallet, "Solde net", paid - spent],
              ].map(([Icon, k, n]) => (
                <section key={k}>
                  <small>
                    <Icon /> {t(k)}
                  </small>
                  <b>{money(n)}</b>
                </section>
              ))}
            </div>
          )}
        </>
      )}
      {closed && (
        <p className="tag done">
          {t("Caisse clôturée le")} {day} ·{" "}
          {t("saisie des mouvements verrouillée")}
        </p>
      )}
      {tab === 0 && (
        <section>
          <header>
            <h2>{t("Versements")}</h2>
            <button
              className="link"
              disabled={!!closed}
              onClick={() => open("pay")}
            >
              {t("+ Encaisser")}
            </button>
          </header>
          {payments.some((p) => !p.day) && (
            <p>
              {t(
                "Les anciens reçus sans mode de règlement sont exclus de la caisse journalière.",
              )}
            </p>
          )}
          <Paged key={month} items={payments}>
            {(p) => (
              <button
                className="row"
                key={p.id}
                onClick={() => open("receipt", { p })}
              >
                <span className="grow">
                  <b>{p.name}</b>
                  <small>Reçu n° {String(p.id).padStart(4, "0")}</small>
                  <small>
                    {p.day || p.month} · {t(p.method)} ·{" "}
                    {p.productName
                      ? p.productName + " × " + p.units
                      : p.packId
                        ? packLabel(p) + " · classe #" + p.packGroup
                        : p.advance
                          ? t("Avance")
                          : "frais " + p.month}
                  </small>
                </span>
                <b className={p.reason ? "danger" : "green"}>
                  {p.reason ? t("Annulé") : money(p.amount)}
                </b>
              </button>
            )}
          </Paged>
          {!payments.length && <p>{t("Aucun versement.")}</p>}
        </section>
      )}
      {tab === 1 && (
        <section>
          <header>
            <h2>{t("Échéances")}</h2>
            <b>
              {money(
                late
                  ? bills.reduce((n, b) => n + overdue(b), 0)
                  : sum(bills, "remaining"),
              )}{" "}
              {t(late ? "En retard" : "à régler")}
            </b>
          </header>
          <input
            aria-label={t("Recherche des échéances")}
            placeholder={t("Élève, numéro ou téléphone")}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <label className="choice">
            <input
              type="checkbox"
              checked={onlyDue}
              onChange={(e) => {
                toggle(e.target.checked);
                lateOnly(false);
              }}
            />
            {t("Soldes ouverts de tous les mois")}
          </label>
          <label className="choice">
            <input
              type="checkbox"
              checked={late}
              onChange={(e) => {
                lateOnly(e.target.checked);
                toggle(false);
              }}
            />
            {t("En retard uniquement")} ·{" "}
            {money(data.bills.reduce((n, b) => n + overdue(b), 0))}
          </label>
          <Paged
            key={JSON.stringify([month, query, onlyDue, late])}
            items={bills}
          >
            {(b) => {
              const s = students.get(b.s);
              return (
                <div className="bill" key={b.month + "-" + b.s}>
                  <div className="row">
                    <span className="grow">
                      <b>
                        {s.name} · #{s.id}
                      </b>
                      <small>
                        {b.due} · {t(b.kind)} · {b.paid} / {b.fee} DH
                      </small>
                      <small>
                        {b.lines.map((l) => l.title).join(" + ")}{" "}
                        {b.opening ? " · Report " + b.opening + " DH" : ""}
                      </small>
                    </span>
                    <b
                      className={
                        b.remaining && b.due < day ? "danger" : "green"
                      }
                    >
                      {b.remaining
                        ? money(late ? overdue(b) : b.remaining)
                        : t("Réglé")}
                    </b>
                  </div>
                  <BillingTools
                    data={data}
                    b={b}
                    s={s}
                    director={director}
                    open={open}
                  />
                  {director && !!b.applied && !b.remaining && (
                    <InvoiceButton
                      data={data}
                      show={show}
                      p={{
                        s: b.s,
                        month: b.month,
                        id:
                          "credit:" +
                          data.creditUses.find(
                            (x) =>
                              x.s === b.s && x.month === b.month && !x.voided,
                          ).id,
                      }}
                    />
                  )}
                  <div className="links">
                    {director &&
                      b.month === current &&
                      !b.cycle &&
                      !b.discount &&
                      !b.schedule && (
                        <button
                          className="link"
                          onClick={() => open("adjust", { b })}
                        >
                          {t("Tarif")}
                        </button>
                      )}
                    {b.remaining > 0 && (
                      <>
                        <button
                          className="link"
                          disabled={!!s.archived}
                          onClick={() =>
                            open("message", {
                              item: data.messages.find(
                                (m) =>
                                  m.key === "balance/" + s.id + "/" + b.month,
                              ),
                            })
                          }
                        >
                          {t("Rappel")}
                        </button>
                        <button
                          className="link"
                          disabled={!!closed}
                          onClick={() =>
                            open("pay", { s: b.s, month: b.month })
                          }
                        >
                          {t("Encaisser")}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            }}
          </Paged>
          {!bills.length && <p>{t("Aucune échéance.")}</p>}
        </section>
      )}
      {tab === 2 && (
        <section>
          <header>
            <h2>{t("Dépenses")}</h2>
            <button
              disabled={!!closed}
              className="link"
              onClick={() => open("expense")}
            >
              {t("+ Dépense")}
            </button>
          </header>
          {expenses.map((e) => (
            <div className="row" key={e.id}>
              <span className="grow">
                <b>{e.label}</b>
                <small>
                  {e.day} · {e.category} · {e.method} · {e.actor}
                </small>
                {e.reason && (
                  <small className="danger">
                    {t("Annulée par")} {e.reversedBy} · {e.reason}
                  </small>
                )}
              </span>
              {e.reason ? (
                <s>{money(e.amount)}</s>
              ) : (
                <div>
                  <b>− {money(e.amount)}</b>
                  {director && !closed && e.day === day && !e.payroll && (
                    <button
                      className="link"
                      onClick={() => open("voidExpense", { e })}
                    >
                      {t("Annuler")}
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
          {!expenses.length && <p>{t("Aucune dépense.")}</p>}
        </section>
      )}
      {tab === 3 && (
        <>
          <section>
            <header>
              <h2>{t("Espèces aujourd’hui")}</h2>
              <small>{day}</small>
            </header>
            <p>
              {t("Versements")} + {money(data.received)} · {t("Dépenses")} −{" "}
              {money(data.spent)}
            </p>
            <header>
              <b>
                {t("Mouvement net")} · {money(data.received - data.spent)}
              </b>
              {director && !closed && (
                <button
                  className="link"
                  onClick={() =>
                    open("close", {
                      received: data.received,
                      spent: data.spent,
                    })
                  }
                >
                  {t("Clôturer")}
                </button>
              )}
            </header>
          </section>
          <section>
            <header>
              <h2>
                {t("Clôtures")} · {month}
              </h2>
            </header>
            {closes.map((c) => (
              <div className="row" key={c.day}>
                <span className="grow">
                  <b>
                    {c.day} · {c.actor}
                  </b>
                  <small>
                    {t("Fond")} {c.opening} · {t("Attendu")} {c.expected} ·{" "}
                    {t("Compté")} {c.counted} DH
                  </small>
                  <small>{c.reason}</small>
                </span>
                <b>Écart {money(c.counted - c.expected)}</b>
              </div>
            ))}
            {!closes.length && <p>{t("Aucune clôture ce mois.")}</p>}
          </section>
        </>
      )}
    </div>
  );
}
export function FinanceForm({ m, data, save, busy }) {
  const { t, locale } = useLocale();
  const money = (n) => n.toLocaleString(locale) + " " + t("DH");
  const { action, b } = m;
  const [person, findPerson] = useState("");
  const [id, pick] = useState(m.s || ""),
    [period, choose] = useState(
      m.month ||
        data.bills.find((x) => x.s === m.s && x.remaining > 0)?.month ||
        "",
    ),
    [kind, change] = useState(b?.kind || "Standard");
  const [opening, setOpening] = useState(0),
    [counted, count] = useState("");
  const overdue = (b) =>
    b.parts.filter((r) => r.due < day).reduce((n, r) => n + r.remaining, 0);
  const bills = data.bills.filter((x) => x.s === id && x.remaining > 0);
  const bill = period ? bills.find((x) => x.month === period) : bills[0];
  const expected = opening + m.received - m.spent;
  if (action === "reconcile") return <BankForm m={m} save={save} busy={busy} />;
  if (action === "voidExpense")
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save({
            action,
            day: m.day,
            id: m.e.id,
            reason: e.target.elements.reason.value,
          });
        }}
      >
        <b>
          {m.e.label} · {money(m.e.amount)}
        </b>
        <small>
          {t(
            "La dépense sera conservée dans le journal et retirée des totaux. Saisissez ensuite la bonne dépense si nécessaire.",
          )}
        </small>
        <label>
          {t("Motif de l’annulation")}
          <input name="reason" minLength={2} maxLength={200} required />
        </label>
        <button className="danger" disabled={busy || !!data.closed}>
          {t("Confirmer l’annulation")}
        </button>
      </form>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const d = Object.fromEntries(new FormData(e.target));
        const body = { action, day: m.day, token: m.token };
        if (action === "pay")
          return save({
            ...body,
            s: id,
            month: bill.month,
            expectedBalance: bill.remaining,
            amount: Number(d.amount),
            method: d.method,
          });
        if (action === "expense")
          return save({ ...body, ...d, amount: Number(d.amount) });
        if (action === "adjust")
          return save({
            ...body,
            s: b.s,
            month: b.month,
            revision: b.revision,
            kind,
            value: Number(d.value || 0),
            opening: Number(d.opening || 0),
            due: d.due,
            reason: d.reason,
          });
        save({
          ...body,
          opening,
          counted: Number(counted),
          received: m.received,
          spent: m.spent,
          reason: d.reason,
        });
      }}
    >
      {action === "pay" && (
        <>
          {!m.s && (
            <input
              type="search"
              aria-label={t("Nom ou téléphone")}
              placeholder={t("Nom ou téléphone")}
              value={person}
              onChange={(e) => {
                findPerson(e.target.value);
                pick("");
                choose("");
              }}
            />
          )}
          <label>
            {t("Élève")}
            <select
              value={id}
              required
              onChange={(e) => {
                pick(Number(e.target.value));
                choose(
                  data.bills.find(
                    (x) => x.s === Number(e.target.value) && x.remaining > 0,
                  )?.month || "",
                );
              }}
            >
              <option value="">{t("Choisir un élève")}</option>
              {data.students
                .filter((s) => s.outstanding > 0 && matchesPerson(s, person))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} #{s.id} · {money(s.outstanding)}
                  </option>
                ))}
            </select>
          </label>
          {id !== "" && (
            <label>
              {t("Échéance")}
              <select
                value={bill?.month || ""}
                required
                onChange={(e) => choose(e.target.value)}
              >
                {bills.map((x) => (
                  <option value={x.month} key={x.month}>
                    {x.month} · {money(x.remaining)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      {action === "expense" && (
        <>
          <label>
            {t("Catégorie")}
            <select name="category">
              {categories.map((x) => (
                <option value={x} key={x}>
                  {t(x)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Libellé")}
            <input required name="label" minLength={2} maxLength={200} />
          </label>
        </>
      )}
      {(action === "expense" || bill) && (
        <>
          <label>
            {t("Montant en DH")}
            <input
              type="number"
              key={id + "-" + bill?.month + "-" + bill?.remaining}
              required
              name="amount"
              min={1}
              max={bill?.remaining || 100000000}
              defaultValue={
                bill?.schedule
                  ? bill.parts
                      .filter((r) => r.due <= data.day)
                      .reduce((n, r) => n + r.remaining, 0) ||
                    bill.parts.find((r) => r.remaining)?.remaining
                  : bill?.remaining
              }
            />
          </label>
          <label>
            {t("Règlement")}
            <select name="method">
              {data.methods.map((x) => (
                <option value={x} key={x}>
                  {t(x)}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {action === "adjust" && (
        <>
          <b>
            {t("Base")} · {money(b.base)} · {b.month}
          </b>
          <label>
            {t("Tarif du mois")}
            <select value={kind} onChange={(e) => change(e.target.value)}>
              {["Standard", "Remise", "Forfait", "Pause"].map((x) => (
                <option key={x} value={x}>
                  {t(x)}
                </option>
              ))}
            </select>
          </label>
          {["Remise", "Forfait"].includes(kind) && (
            <label>
              {t(kind)} {t("en DH")}
              <input
                name="value"
                type="number"
                min={0}
                required
                defaultValue={b.value}
              />
            </label>
          )}
          {data.bills.find((x) => x.s === b.s).month === b.month && (
            <label>
              {t("Dette initiale en DH")}
              <input
                name="opening"
                type="number"
                min={0}
                defaultValue={b.opening}
                required
              />
            </label>
          )}
          <label>
            {t("Échéance")}
            <input type="date" required name="due" defaultValue={b.due} />
          </label>
          <label>
            {t("Motif")}
            <input
              name="reason"
              required
              minLength={2}
              maxLength={200}
              defaultValue={b.reason}
            />
          </label>
        </>
      )}
      {action === "close" && (
        <>
          <label>
            {t("Fond initial en DH")}
            <input
              type="number"
              required
              min={0}
              defaultValue={0}
              onChange={(e) => setOpening(Number(e.target.value))}
            />
          </label>
          <b>
            {t("Espèces attendues")} · {money(expected)}
          </b>
          <label>
            {t("Espèces comptées en DH")}
            <input
              type="number"
              min={0}
              required
              value={counted}
              onChange={(e) => count(e.target.value)}
            />
          </label>
          {counted !== "" && Number(counted) !== expected && (
            <label>
              {t("Justifier l’écart de")} {money(Number(counted) - expected)}
              <input name="reason" minLength={2} maxLength={200} required />
            </label>
          )}
          <small>
            {t(
              "La clôture bloque tous les versements, annulations et dépenses de la journée.",
            )}
          </small>
        </>
      )}
      <button
        className="primary"
        disabled={
          busy ||
          (action === "pay" && !bill) ||
          (action !== "adjust" && !!data.closed)
        }
      >
        {
          {
            pay: t("Valider le paiement"),
            expense: t("Enregistrer la dépense"),
            adjust: t("Enregistrer le tarif"),
            close: t("Confirmer la clôture"),
          }[action]
        }
      </button>
    </form>
  );
}
