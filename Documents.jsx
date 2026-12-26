import React, { useState } from "react";
import { useLocale } from "./Locale";
import {
  identityFields,
  brand,
  invoiceSource,
  docNumber,
} from "./document-data.mjs";
import { packLabel } from "./pack-units.mjs";
import { weekdays } from "./calendar.mjs";

export const docTitles = {
  identity: "Identité du centre",
  invoice: "Créer une facture",
  agreement: "Contrat d’inscription",
  printDoc: "Document",
};
export function Letterhead({ data, kind, id }) {
  const b = brand(data, kind, id);
  return (
    <div className="letterhead">
      {b.logo && <img src={b.logo} alt="" />}
      <div>
        <b>{b.legal}</b>
        {data.branch > 0 && (
          <small>
            {data.centre} · S{data.branch}
          </small>
        )}
        <small dir="auto">{b.address}</small>
        <small dir="ltr">
          {[b.phone, b.email].filter(Boolean).join(" · ")}
        </small>
        <small dir="ltr">
          {[
            ["ICE", b.ice],
            ["IF", b.fiscal],
            ["RC", b.rc],
            ["TP", b.tp],
            ["CNSS", b.cnss],
          ]
            .filter((x) => x[1])
            .map((x) => x.join(" "))
            .join(" · ")}
        </small>
      </div>
    </div>
  );
}
function Identity({ m, save, busy }) {
  const { t } = useLocale();
  const [logo, setLogo] = useState(m.b.logo || ""),
    [error, fail] = useState(""),
    [loading, load] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save({
          action: "identity",
          edition: m.b.id,
          ...Object.fromEntries(new FormData(e.currentTarget)),
          logo,
        });
      }}
    >
      <label>
        {t("Logo PNG ou JPEG · 47 Ko maximum")}
        <input
          type="file"
          accept="image/png,image/jpeg"
          onChange={async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            fail("");
            load(true);
            try {
              if (
                file.size > 48000 ||
                !["image/png", "image/jpeg"].includes(file.type)
              )
                throw Error();
              const img = await createImageBitmap(file);
              img.close();
              const r = new FileReader();
              const value = await new Promise((resolve, reject) => {
                r.onload = () => resolve(r.result);
                r.onerror = reject;
                r.readAsDataURL(file);
              });
              setLogo(value);
            } catch {
              fail(t("Choisissez un logo PNG ou JPEG de 47 Ko maximum."));
            } finally {
              load(false);
            }
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {logo && (
        <div className="letterhead">
          <img src={logo} alt="Logo" />
          <button
            type="button"
            className="link"
            onClick={() => {
              setLogo("");
              fail("");
            }}
          >
            {t("Retirer")}
          </button>
        </div>
      )}
      {Object.entries(identityFields).map(([k, label]) => (
        <label key={k}>
          {t(label)}
          {k === "terms" ? (
            <textarea
              name={k}
              rows="5"
              maxLength={2500}
              defaultValue={m.b[k]}
            />
          ) : (
            <input
              required={["legal", "address"].includes(k)}
              type={k === "email" ? "email" : "text"}
              name={k}
              dir="auto"
              maxLength={180}
              defaultValue={m.b[k]}
            />
          )}
        </label>
      ))}
      <small>
        {t(
          "Le nom et le logo apparaissent dans l’application et le portail familial. Les documents déjà émis restent inchangés.",
        )}
      </small>
      <button className="primary" disabled={busy || loading || !!error}>
        {t("Enregistrer")}
      </button>
    </form>
  );
}
export function DocumentList({ data, show, director }) {
  const { t } = useLocale();
  const [query, search] = useState(""),
    [type, choose] = useState("all");
  const reversed = new Set(
    data.payments.filter((p) => p.reason).map((p) => p.id),
  );
  const rows = [
    ...data.issued.map((d) => ({
      kind: d.kind,
      label: docNumber(d),
      review: d.payments?.some(
        (x) =>
          reversed.has(x.id) ||
          data.creditUses.some((u) => u.id === x.useId && u.voided),
      ),
      name: d.student,
      day: d.day,
      s: d.s,
      modal: { action: "printDoc", id: d.id },
    })),
    ...data.progress
      .filter((h) => h.event === "complete")
      .map((entry) => ({
        kind: "certificate",
        label: "EM-" + String(entry.id).padStart(6, "0"),
        day: entry.day,
        name: entry.student,
        s: entry.s,
        modal: {
          action: "certificate",
          entry,
          g: data.groups.find((g) => g.id === entry.g),
        },
      })),
    ...data.payments.map((p) => ({
      kind: "receipt",
      label: t("Reçu n°") + " " + String(p.id).padStart(4, "0"),
      day: p.day || p.month,
      name: p.name,
      s: p.s,
      modal: { action: "receipt", p },
      void: p.reason,
    })),
  ]
    .filter(
      (x) =>
        (type === "all" || type === x.kind) &&
        [x.name, x.label, x.day, "#" + x.s]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => b.day.localeCompare(a.day));
  return (
    <section className="docList">
      <header>
        <h2>{t("Documents")}</h2>
        {director && (
          <button
            className="link"
            onClick={() =>
              show({
                action: "identity",
                b: data.identities[0] || brand(data, "edition", 0),
              })
            }
          >
            {t("Identité du centre")}
          </button>
        )}
      </header>
      <p>
        {t(
          "Ouvrez un reçu soldé pour créer une facture. Les contrats se préparent dans le dossier élève.",
        )}
      </p>
      <div className="pair">
        <input
          type="search"
          placeholder={t("Nom, numéro ou date")}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label={t("Type de document")}
          value={type}
          onChange={(e) => choose(e.target.value)}
        >
          {Object.entries({
            all: "Tous",
            invoice: "Factures",
            agreement: "Contrats",
            receipt: "Reçus",
            certificate: "Attestations",
          }).map(([k, v]) => (
            <option key={k} value={k}>
              {t(v)}
            </option>
          ))}
        </select>
      </div>
      {rows.map((x) => (
        <button key={x.label} className="row" onClick={() => show(x.modal)}>
          <span className="grow">
            <b>
              {x.label}{" "}
              {x.void
                ? t("Annulé")
                : x.review
                  ? t("Reçu annulé · à régulariser")
                  : ""}
            </b>
            <small>
              {x.name} · #{x.s}
            </small>
          </span>
          <bdi>{x.day}</bdi>
        </button>
      ))}
      {!rows.length && <p>{t("Aucun résultat.")}</p>}
    </section>
  );
}
export function InvoiceButton({ p, data, show }) {
  const { t } = useLocale();
  if (p.advance) return null;
  const existing = data.issued.find(
    (d) =>
      d.payments?.some((x) => x.id === p.id) ||
      (!p.advance &&
        !p.productName &&
        !p.packId &&
        d.source === "M" + p.s + "/" + p.month),
  );
  if (existing)
    return (
      <button
        className="link"
        onClick={() => show({ action: "printDoc", id: existing.id })}
      >
        {docNumber(existing)}
      </button>
    );
  if (!data.team || p.reason) return null;
  const info = invoiceSource(data, p.id);
  return info ? (
    <button
      className="link"
      onClick={() =>
        show({
          action: "invoice",
          ref: p.id,
          info,
          edition: data.identities[0]?.id,
        })
      }
    >
      {t("Créer une facture")}
    </button>
  ) : (
    <small>
      {t(
        "Facturation après règlement complet, avec reçus datés et sans report.",
      )}
    </small>
  );
}
const dh = (c) => (c / 100).toFixed(2) + " MAD";
function Detail({ d }) {
  const { t } = useLocale();
  if (d.courses)
    return d.courses.map((c, i) => (
      <div className="docLine" key={i}>
        <b>
          {c.title} · {c.level}
        </b>
        <small>
          {c.start} {c.end !== "2099-12-31" && " – " + c.end} ·{" "}
          {c.days.map((w) => t(weekdays[w])).join(" ")} · {c.time} ·{" "}
          {c.duration} {t("min")}
        </small>
        <span>
          {c.fee == null ? t("Pack prépayé") : c.fee + " " + t("DH/mois")}
        </span>
      </div>
    ));
  return (
    <div className="docLine">
      <b>
        {d.product
          ? d.product + " · " + d.sku
          : d.pack
            ? d.pack.title + " · " + d.pack.level + " · " + packLabel(d.pack, t)
            : t("Mensualité") + " " + d.month + " · " + d.classes.join(", ")}
      </b>
      <p dir="ltr">
        {d.qty} × {dh((d.amount * 100) / d.qty)} = {dh(d.amount * 100)}
      </p>
      {d.payments.map((x) => (
        <small key={x.useId ? "credit:" + x.useId : x.id}>
          {t("Reçu n°")} {x.id} · {x.day} · {t(x.method)} · {dh(x.amount * 100)}
        </small>
      ))}
    </div>
  );
}
export function DocumentForm({ m, data, busy, save, show }) {
  const { t } = useLocale();
  if (m.action === "identity")
    return <Identity m={m} busy={busy} save={save} />;
  if (m.action === "printDoc") {
    const d = data.issued.find((x) => x.id === m.id);
    const invoice = d.kind === "invoice";
    const cancelled = d.payments?.some(
      (x) =>
        data.payments.find((p) => p.id === x.id)?.reason ||
        data.creditUses.some((u) => u.id === x.useId && u.voided),
    );
    return (
      <>
        <div className="receipt paper">
          <Letterhead data={data} kind="edition" id={d.edition} />
          <h2>
            {t(invoice ? "Facture" : "Contrat d’inscription")} ·{" "}
            <bdi>{docNumber(d)}</bdi>
          </h2>
          <small>
            {t("Émis le")} {d.day} · {d.actor}
          </small>
          {cancelled && (
            <p className="danger">{t("Reçu annulé · à régulariser")}</p>
          )}
          <p>
            {t("Élève")} · {d.student} #{d.s}
          </p>
          {invoice ? (
            <p>
              {t("Client")} · <bdi>{d.buyer}</bdi>
              <br />
              {d.address} {d.ice && " · ICE " + d.ice}
            </p>
          ) : (
            <p>
              {t("Inscrit le")} {d.joined} · {d.guardian || d.student}
            </p>
          )}
          <Detail d={d} />
          {invoice ? (
            <>
              <p>
                {t("Total HT")} · {dh(d.amount * 100 - d.vat)}
                <br />
                {t("TVA")} · {dh(d.vat)} · {d.tax}
              </p>
              <h3>
                {t("Total TTC")} · {dh(d.amount * 100)}
              </h3>
              {d.reference && (
                <p>
                  {t("Référence du paiement")} · {d.reference}
                </p>
              )}
            </>
          ) : (
            <>
              <h3>{t("Conditions d’inscription")}</h3>
              <p className="docTerms" dir="auto">
                {brand(data, "edition", d.edition).terms}
              </p>
              <div className="pair signLine">
                <b>{t("Signature du responsable")}</b>
                <b>{t("Cachet et signature de la direction")}</b>
              </div>
            </>
          )}
        </div>
        <button className="primary" onClick={() => window.print()}>
          {t("Imprimer")}
        </button>
      </>
    );
  }
  const d = m.info,
    b = data.identities[0],
    invoice = m.action === "invoice";
  if (!d) return <p>{t("Aucune classe active.")}</p>;
  if (!b || (invoice ? !(b.ice && b.fiscal && b.tp) : !b.terms))
    return (
      <>
        <p>
          {invoice
            ? "Complétez la raison sociale, l’adresse, l’ICE, l’IF et la taxe professionnelle."
            : "La direction doit compléter les conditions d’inscription."}
        </p>
        {data.team && (
          <button
            className="link"
            onClick={() =>
              show({ action: "identity", b: b || brand(data, "edition", 0) })
            }
          >
            {t("Identité du centre")}
          </button>
        )}
      </>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.currentTarget));
        save({
          action: m.action,
          ref: m.ref,
          edition: m.edition,
          snapshot: JSON.stringify(d),
          ...f,
          vat: invoice ? Math.round(Number(f.vat) * 100) : undefined,
          confirm: true,
        });
      }}
    >
      <b>
        {d.student} · #{d.s}
      </b>
      <Detail d={d} />
      {invoice ? (
        <>
          <label>
            {t("Client")}
            <input
              name="buyer"
              defaultValue={d.student}
              minLength={2}
              maxLength={180}
              required
            />
          </label>
          <label>
            {t("Adresse du client")}
            <input name="address" minLength={2} maxLength={180} required />
          </label>
          <label>
            ICE
            <input name="ice" maxLength={15} />
          </label>
          <label>
            {t("Référence du paiement")}
            <input name="reference" maxLength={180} />
          </label>
          <label>
            {t("TVA incluse en DH")}
            <input
              type="number"
              name="vat"
              min={0}
              max={d.amount - 0.01}
              step="0.01"
              required
            />
          </label>
          <label>
            {t("Taux ou mention fiscale")}
            <input required minLength={2} maxLength={180} name="tax" />
          </label>
        </>
      ) : (
        <p className="docTerms" dir="auto">
          {b.terms}
        </p>
      )}
      <label className="choice">
        <input type="checkbox" required />
        {t("Je confirme les informations. L’émission est définitive.")}
      </label>
      <button className="primary" disabled={busy}>
        {t("Émettre et afficher")}
      </button>
    </form>
  );
}
