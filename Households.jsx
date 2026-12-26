import React, { useState } from "react";
import { useLocale } from "./Locale";
import { matchesPerson } from "./Productivity";
const sum = (rows, key) => rows.reduce((n, x) => n + x[key], 0);
const person = (data, id) => data.students.find((s) => s.id === id);
export function Households({ data, show, director }) {
  const { t, locale } = useLocale();
  const [query, search] = useState("");
  const money = (n) => n.toLocaleString(locale) + " " + t("DH");
  const families = data.households
    .map((h) => ({ ...h, people: h.ids.map((id) => person(data, id)) }))
    .filter((h) => h.people.some((s) => matchesPerson(s, query)));
  const receipts = [
    ...new Set(
      data.payments
        .filter(
          (p) => p.receiptGroup && matchesPerson(person(data, p.s), query),
        )
        .map((p) => p.receiptGroup),
    ),
  ];
  return (
    <section className="siblings">
      <header>
        <h2>
          {t("Familles")} · {families.length}
        </h2>
        {director && (
          <button
            className="primary"
            onClick={() => show({ action: "linkSiblings" })}
          >
            {t("Relier des élèves")}
          </button>
        )}
      </header>
      <input
        type="search"
        aria-label={t("Rechercher un élève")}
        placeholder={t("Rechercher un élève")}
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      {!families.length && <p>{t("Aucune famille liée.")}</p>}
      {families.map(({ id, people }) => {
        const total = sum(people, "outstanding");
        const open = (action, fields = {}) =>
          show({
            action,
            h: id,
            day: data.day,
            token: crypto.randomUUID(),
            ...fields,
          });
        return (
          <section key={id}>
            <header>
              <b>
                {t("Famille")} #{id}
              </b>
              <strong>
                {t("Reste")} · {money(total)}
              </strong>
            </header>
            {people.map((s) => (
              <div className="row" key={s.id}>
                <span className="grow">
                  {s.name} · #{s.id}
                  <small>
                    {s.guardian} {s.phone}
                  </small>
                </span>
                <b>{money(s.outstanding)}</b>
              </div>
            ))}
            <div className="actions">
              <button
                className="primary"
                disabled={!total || !!data.closed}
                onClick={() => open("householdPay")}
              >
                {t("Encaisser en famille")}
              </button>
              <button disabled={!total} onClick={() => open("householdCheck")}>
                WhatsApp
              </button>
              {director && (
                <>
                  <button
                    disabled={!!data.closed}
                    onClick={() => open("siblingDiscount")}
                  >
                    {t("Remise fratrie")}
                  </button>
                  <button
                    onClick={() => show({ action: "family", s: people[0].id })}
                  >
                    {t("Espace familles")}
                  </button>
                  <button
                    className="danger"
                    onClick={() => open("unlinkSiblings")}
                  >
                    {t("Dissocier")}
                  </button>
                </>
              )}
            </div>
          </section>
        );
      })}
      <h3>{t("Reçus familiaux")}</h3>
      {receipts.map((id) => {
        const lines = data.payments.filter((p) => p.receiptGroup === id);
        return (
          <button
            className="row"
            key={id}
            onClick={() => show({ action: "householdReceipt", id })}
          >
            <span className="grow">
              #{id} · {lines[0].day}
              <small>
                {[...new Set(lines.map((p) => p.name))].join(" · ")}
              </small>
            </span>
            {money(
              sum(
                lines.filter((p) => !p.reason),
                "amount",
              ),
            )}
          </button>
        );
      })}
    </section>
  );
}
export function HouseholdForm({ data, m, save, busy }) {
  const { t, locale, ar } = useLocale();
  const [query, search] = useState(""),
    [members, pick] = useState([]),
    [amounts, change] = useState({}),
    [selected, choose] = useState(0),
    [lang, language] = useState(ar ? "ar" : "fr");
  const money = (n) => n.toLocaleString(locale) + " " + t("DH");
  if (m.action === "householdReceipt") {
    const lines = data.payments.filter((p) => p.receiptGroup === m.id);
    if (!lines.length) return null;
    return (
      <>
        <div className="receipt">
          <h2>{data.centre || "Centre Atlas"}</h2>
          <h3>
            {t("Reçu familial")} #{m.id}
          </h3>
          <p>
            {lines[0].day} · {t(lines[0].method)} · {lines[0].cashier}
          </p>
          {lines.map((p) => (
            <div className="row" key={p.id}>
              <span className="grow">
                {p.name}
                <small>
                  {p.month} · {t("Reçu")} #{p.id}
                </small>
              </span>
              <b>{p.reason ? t("Annulé") : money(p.amount)}</b>
            </div>
          ))}
          <h3>
            {t("Total")} ·{" "}
            {money(
              sum(
                lines.filter((p) => !p.reason),
                "amount",
              ),
            )}
          </h3>
        </div>
        <button onClick={() => window.print()}>{t("Imprimer")}</button>
      </>
    );
  }
  if (m.action === "linkSiblings") {
    const used = new Set(data.households.flatMap((h) => h.ids));
    const options = data.students.filter(
      (s) =>
        !s.archived &&
        !used.has(s.id) &&
        !members.some((x) => x.s === s.id) &&
        matchesPerson(s, query),
    );
    return (
      <div className="siblings">
        <p>
          {t(
            "Vérifiez le responsable légal de chaque élève avant de les relier.",
          )}
        </p>
        {members.map((x) => (
          <button
            key={x.s}
            onClick={() => pick(members.filter((y) => y !== x))}
          >
            {person(data, x.s)?.name} · #{x.s} ×
          </button>
        ))}
        <input
          autoFocus
          type="search"
          aria-label={t("Rechercher un élève")}
          placeholder={t("Rechercher un élève")}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        {options.slice(0, 6).map((s) => (
          <button
            className="row"
            key={s.id}
            disabled={members.length >= 12}
            onClick={() => {
              pick([...members, { s: s.id, revision: s.revision }]);
              search("");
            }}
          >
            <span className="grow">
              {s.name} · #{s.id}
              <small>
                {s.guardian} {s.phone}
              </small>
            </span>
            ＋
          </button>
        ))}
        <button
          className="primary"
          disabled={busy || members.length < 2}
          onClick={() => save({ action: m.action, members })}
        >
          {t("Relier des élèves")} ({members.length})
        </button>
      </div>
    );
  }
  const h = data.households.find((x) => x.id === m.h);
  if (!h) return <p>{t("Famille modifiée. Actualisez la liste.")}</p>;
  const people = h.ids.map((id) => person(data, id));
  const bills = data.bills.filter(
    (b) => h.ids.includes(b.s) && b.remaining > 0,
  );
  if (m.action === "unlinkSiblings")
    return (
      <>
        <p>{people.map((s) => s.name).join(" · ")}</p>
        <p>
          {t("Les accès partagés seront révoqués. Les reçus seront conservés.")}
        </p>
        <button disabled={busy} className="danger" onClick={() => save(m)}>
          {t("Dissocier")}
        </button>
      </>
    );
  if (m.action === "householdCheck") {
    const mobile = people[0].contact.mobile;
    if (
      !mobile ||
      !people.every((s) => s.contact.allowed && s.contact.mobile === mobile)
    )
      return (
        <p>
          {t("Un même numéro WhatsApp autorisé est requis pour chaque élève.")}
        </p>
      );
    const total = sum(people, "outstanding");
    const text = [
      data.centre || "Centre Atlas",
      lang === "ar"
        ? "السلام عليكم، تذكير بالمبالغ المتبقية"
        : lang === "ma"
          ? "السلام عليكم، هادي المبالغ اللي باقية"
          : "Bonjour, voici les soldes restants.",
      ...people.map((s) => s.name + " · " + s.outstanding + " DH"),
      (lang === "fr" ? "Total" : "المجموع") + " · " + total + " DH",
    ].join("\n");
    async function launch() {
      const win = window.open("about:blank", "_blank");
      if (!win) return alert(t("Autorisez les fenêtres contextuelles."));
      win.opener = null;
      if (
        !(await save({
          ...m,
          mobile,
          summary: people.map((s) => [s.id, s.contact.revision, s.outstanding]),
        }))
      )
        return win.close();
      win.location.replace(
        "https://wa.me/" + mobile + "?text=" + encodeURIComponent(text),
      );
    }
    return (
      <div className="siblings">
        <bdi>+{mobile}</bdi>
        <select
          aria-label={t("Langue du message")}
          value={lang}
          onChange={(e) => language(e.target.value)}
        >
          <option value="fr">Français</option>
          <option value="ar">العربية</option>
          <option value="ma">الدارجة</option>
        </select>
        <p dir="auto" style={{ whiteSpace: "pre-line" }}>
          {text}
        </p>
        <button className="primary" disabled={busy || !total} onClick={launch}>
          {t("Ouvrir WhatsApp")}
        </button>
      </div>
    );
  }
  if (m.action === "siblingDiscount") {
    const options = bills.filter(
      (b) =>
        data.day.startsWith(b.month) && b.kind === "Standard" && b.base > 0,
    );
    const bill = options.find((b) => b.s === selected) || options[0];
    if (!bill) return <p>{t("Remise indisponible.")}</p>;
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save({
            ...m,
            s: bill.s,
            revision: bill.revision,
            value: +e.target.elements.valueDH.value,
          });
        }}
      >
        <label>
          {t("Élève")} · {bill.month}
          <select value={bill.s} onChange={(e) => choose(+e.target.value)}>
            {options.map((b) => (
              <option key={b.s} value={b.s}>
                {person(data, b.s).name} · {money(b.remaining)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Remise du mois en DH")}
          <input
            key={bill.s}
            required
            name="valueDH"
            type="number"
            min="1"
            max={Math.min(bill.base, bill.remaining)}
          />
        </label>
        <button disabled={busy} className="primary">
          {t("Appliquer")}
        </button>
      </form>
    );
  }
  const lines = bills.map(({ s, month, remaining }) => ({
    s,
    month,
    amount: +(amounts[s + "/" + month] ?? remaining),
    expectedBalance: remaining,
  }));
  const total = sum(lines, "amount");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save({
          ...m,
          lines: lines.filter((l) => l.amount > 0),
          method: e.target.elements.method.value,
        });
      }}
    >
      <h3>
        {t("Reste")} · {money(sum(bills, "remaining"))}
      </h3>
      {lines.map((l) => {
        const key = l.s + "/" + l.month;
        return (
          <label key={key}>
            {person(data, l.s).name} · {l.month} · {money(l.expectedBalance)}
            <input
              type="number"
              min="0"
              max={l.expectedBalance}
              value={amounts[key] ?? l.expectedBalance}
              onChange={(e) => change({ ...amounts, [key]: e.target.value })}
            />
          </label>
        );
      })}
      <select name="method" aria-label={t("Mode de paiement")}>
        {data.methods.map((x) => (
          <option key={x} value={x}>
            {t(x)}
          </option>
        ))}
      </select>
      <button className="primary" disabled={busy || !total}>
        {t("Encaisser")} · {money(total)}
      </button>
    </form>
  );
}
