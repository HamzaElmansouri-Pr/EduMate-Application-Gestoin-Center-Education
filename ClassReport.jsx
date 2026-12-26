import React, { useState } from "react";
import { Download } from "lucide-react";
import { classReport } from "./class-report.mjs";
import { downloadCsv } from "./csv.mjs";
import { useLocale } from "./Locale";
import { hours } from "./Teaching";
export function ClassReport({ data }) {
  const { t, locale } = useLocale();
  const [period, change] = useState("");
  const month = period || data.day.slice(0, 7);
  const report = classReport(data, month);
  const amount = (value) =>
    value == null ? "—" : value.toLocaleString(locale) + " " + t("DH");
  const badges = (r) =>
    [
      r.pending ? String(r.pending) + " " + t("séances à confirmer") : "",
      r.missing ? t("Accord manquant") : "",
      r.estimated ? t("Fixe réparti au prorata") : "",
    ]
      .filter(Boolean)
      .join(" · ");
  function exportReport() {
    downloadCsv("EduMate-classes-" + month, [
      [
        "Mois",
        "Classe",
        "Niveau",
        "Minutes confirmées",
        "Encaissé attribué DH",
        "Coût enseignant connu DH",
        "Écart avant charges DH",
        "Observations",
      ],
      ...report.classes.map((r) => [
        month,
        r.group.title,
        r.group.level,
        r.minutes,
        r.received,
        r.cost,
        r.balance,
        badges(r),
      ]),
      [
        month,
        "Non affecté",
        "",
        "",
        report.otherReceipts,
        report.unassigned,
        null,
        "Hors calcul des écarts",
      ],
    ]);
  }
  return (
    <section className="classReport">
      <header>
        <h2>{t("Bilan par classe")}</h2>
        <select
          aria-label={t("Mois")}
          value={month}
          onChange={(e) => change(e.target.value)}
        >
          {data.payMonths.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </header>
      <div className="reportTotals">
        <span>
          <small>{t("Encaissements attribués")}</small>
          <b>{amount(report.collected)}</b>
        </span>
        <span>
          <small>{t("Coût enseignant connu")}</small>
          <b>{amount(report.cost)}</b>
        </span>
      </div>
      {!!report.creditChange && (
        <p>
          {t("Variation des avances")} · {amount(report.creditChange)}
        </p>
      )}
      {(report.unassigned !== 0 || report.otherReceipts !== 0) && (
        <p>
          {t("Non affecté")} · {t("Encaissements")}{" "}
          {amount(report.otherReceipts)} · {t("Rémunération")}{" "}
          {amount(report.unassigned)}
        </p>
      )}
      <p>
        {t(
          "Écart avant charges : encaissements attribués moins rémunération calculée. Les salaires fixes sont répartis selon les minutes confirmées.",
        )}
      </p>
      <small>
        {t(
          "Les reçus sans date et les frais généraux sont exclus. Un accord manquant ou une séance à confirmer masque l’écart.",
        )}
      </small>
      <button onClick={exportReport} className="link">
        <Download />
        {t("Exporter le bilan")}
      </button>
      {report.classes.map((r) => (
        <div key={r.group.id} className="classLine">
          <b>
            {r.group.title} · {r.group.level}
          </b>
          <small>
            {hours(r.minutes)} · {t("Heures confirmées")}
          </small>
          <div className="payNumbers">
            <span>
              <small>{t("Encaissé")}</small>
              {amount(r.received)}
            </span>
            <span>
              <small>{t("Enseignement")}</small>
              {amount(r.cost)}
            </span>
            <span>
              <small>{t("Écart")}</small>
              <b
                className={
                  r.balance == null ? "" : r.balance >= 0 ? "green" : "negative"
                }
              >
                {amount(r.balance)}
              </b>
            </span>
          </div>
          {badges(r) && <small>{badges(r)}</small>}
        </div>
      ))}
      {!report.classes.length && <p>{t("Aucune classe")}</p>}
    </section>
  );
}
