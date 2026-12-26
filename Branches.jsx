import React, { useState } from "react";
import { downloadCsv } from "./csv.mjs";
import { useLocale } from "./Locale";

const money = (n) => n.toLocaleString("fr-FR") + " DH";
const switchSite = (id) => {
  sessionStorage.eduSite = String(id);
  location.reload();
};
export const branchTitles = {
  branches: "Sites et bilan",
  createSite: "Nouveau site",
  transferSite: "Transfert d’élève",
};
export function SiteMenu({ data, show }) {
  const { t } = useLocale();
  if (!data.branches) return data.branch ? <small>{data.centre}</small> : null;
  return (
    <div className="siteBar">
      {data.branches.length > 1 && (
        <select
          aria-label={t("Site actif")}
          value={data.branch}
          onChange={(e) => switchSite(e.target.value)}
        >
          {data.branches.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      )}
      <button className="link" onClick={() => show({ action: "branches" })}>
        {t("Sites et bilan")}
      </button>
    </div>
  );
}
export function SiteForm({ data, m, busy, save, show, error }) {
  const { t } = useLocale();
  const [month, choose] = useState(m.report?.month || data.day.slice(0, 7));
  const [dest, pick] = useState("");
  const [group, select] = useState("");
  if (m.action === "createSite")
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save({
            action: "createSite",
            name: e.currentTarget.elements.name.value,
          });
        }}
      >
        <label>
          {t("Nom du site")}
          <input name="name" required minLength={2} maxLength={80} />
        </label>
        <small>
          {t(
            "Le nouveau site démarre vide. Créez son équipe, ses salles et ses classes dans Centre.",
          )}
        </small>
        <button className="primary" disabled={busy}>
          {t("Créer le site")}
        </button>
      </form>
    );
  const report = m.report;
  const sites = report?.rows || [];
  const names = (id) => data.branches.find((s) => s.id === id)?.name;
  if (m.action === "transferSite") {
    const s = m.student;
    if (!report)
      return (
        <>
          <p>
            {s.name} · {names(data.branch)}
          </p>
          <button
            className="primary"
            disabled={busy}
            onClick={() =>
              save({ action: "siteReport", month: data.day.slice(0, 7) })
            }
          >
            {t("Voir les classes disponibles")}
          </button>
        </>
      );
    const target = sites.find((x) => x.id === Number(dest) && dest !== "");
    const g = target?.groups.find((g) => g.id === Number(group));
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save({
            action: "transferSite",
            s: s.id,
            revision: s.revision,
            destination: target.id,
            g: g.id,
            fee: g.fee,
            day: m.day,
            confirm: true,
            confirmDuplicate: !!e.currentTarget.elements.duplicate?.checked,
          });
        }}
      >
        <b>
          {s.name} · #{s.id} · {names(data.branch)}
        </b>
        <p>Solde au départ · {money(s.outstanding)}</p>
        <label>
          {t("Site de destination")}
          <select
            required
            name="destination"
            value={dest}
            onChange={(e) => {
              pick(e.target.value);
              select("");
            }}
          >
            <option value="">{t("Sélectionner")}</option>
            {sites
              .filter((x) => x.id !== data.branch)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
          </select>
        </label>
        {target && (
          <label>
            {t("Classe de destination")}
            <select
              required
              name="group"
              value={group}
              onChange={(e) => select(e.target.value)}
            >
              <option value="">{t("Sélectionner")}</option>
              {target.groups.map((g) => (
                <option
                  key={g.id}
                  value={g.id}
                  disabled={g.occupied >= g.capacity}
                >
                  {g.title} · {g.level} · {g.time} · {g.capacity - g.occupied}{" "}
                  places · {money(g.fee)}
                </option>
              ))}
            </select>
          </label>
        )}
        {target && !target.groups.length && (
          <p>{t("Aucune classe disponible dans ce site.")}</p>
        )}
        <p>
          {t(
            "Le dossier d’origine sera archivé. Les paiements et les dettes restent au départ. Le nouveau site ne facture pas le mois en cours. Une nouvelle carte sera créée. L’accord WhatsApp devra être recueilli à nouveau.",
          )}
        </p>
        {error.startsWith("Doublon") && (
          <label className="choice">
            <input type="checkbox" name="duplicate" required />
            {t("Dossier vérifié, confirmer malgré la similitude")}
          </label>
        )}
        <label className="choice">
          <input type="checkbox" required />
          {t("Je confirme la destination et les conditions du transfert.")}
        </label>
        <button className="primary" disabled={!g || busy}>
          {t("Confirmer le transfert")}
        </button>
      </form>
    );
  }
  const totals = sites.reduce(
    (a, x) => ({
      income: a.income + x.income,
      spent: a.spent + x.spent,
      active: a.active + x.active,
      outstanding: a.outstanding + x.outstanding,
    }),
    { income: 0, spent: 0, active: 0, outstanding: 0 },
  );
  return (
    <div className="siteReport">
      <button
        className="primary"
        onClick={() => show({ action: "createSite" })}
      >
        {t("Nouveau site")}
      </button>
      {data.branches.map((x) => (
        <div className="row" key={x.id}>
          <b className="grow">{x.name}</b>
          {x.id === data.branch ? (
            <span className="tag">{t("Site actif")}</span>
          ) : (
            <button className="link" onClick={() => switchSite(x.id)}>
              {t("Ouvrir")}
            </button>
          )}
        </div>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save({ action: "siteReport", month });
        }}
      >
        <label>
          {t("Bilan mensuel")}
          <input
            type="month"
            max={data.day.slice(0, 7)}
            required
            value={month}
            onChange={(e) => choose(e.target.value)}
          />
        </label>
        <button disabled={busy}>{t("Comparer les sites")}</button>
      </form>
      {report && (
        <>
          <h3>
            {report.month} · {t("Flux net")} ·{" "}
            {money(totals.income - totals.spent)}
          </h3>
          <small>
            Encaissements datés et dépenses payées du mois. Les effectifs sont
            ceux d’aujourd’hui.
          </small>
          {[...sites, { ...totals, id: "total", name: "Total" }].map((x) => (
            <div className="row" key={x.id}>
              <div className="grow">
                <b>
                  {x.name} · {x.active} élèves
                </b>
                <small>
                  + {money(x.income)} · − {money(x.spent)}
                  <br />
                  {t("Reste du mois")} · {money(x.outstanding)}
                </small>
              </div>
              <b>{money(x.income - x.spent)}</b>
            </div>
          ))}
          <button
            className="link"
            onClick={() =>
              downloadCsv("EduMate-sites-" + report.month, [
                [
                  "Mois",
                  "Site",
                  "Inscrits actifs au " + data.day,
                  "Entrées DH",
                  "Sorties DH",
                  "Flux net DH",
                  "Reste du mois DH",
                ],
                ...[...sites, { ...totals, name: "Total" }].map((x) => [
                  report.month,
                  x.name,
                  x.active,
                  x.income,
                  x.spent,
                  x.income - x.spent,
                  x.outstanding,
                ]),
              ])
            }
          >
            {t("Exporter le bilan des sites")}
          </button>
          {report.history.length > 0 && (
            <details>
              <summary>{t("Transferts récents")}</summary>
              {report.history.map((x) => (
                <p key={x.id}>
                  {x.day} · {x.student}
                  <br />
                  {names(x.origin)} #{x.oldId} → {names(x.destination)} #
                  {x.newId} · {x.actor}
                </p>
              ))}
            </details>
          )}
        </>
      )}
    </div>
  );
}
