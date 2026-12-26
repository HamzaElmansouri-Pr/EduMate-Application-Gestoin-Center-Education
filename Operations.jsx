import React, { useState } from "react";
import { ClipboardList, Printer } from "lucide-react";
import { useLocale } from "./Locale";
import { dueToday } from "./admissions.mjs";
import { schedule } from "./calendar.mjs";

export function ReminderSettings({ m, save, busy }) {
  const { t } = useLocale();
  const { rules } = m;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const d = Object.fromEntries(new FormData(e.target));
        save({
          action: "reminders",
          revision: rules.revision,
          advance: +d.advance,
          cadence: +d.cadence,
          expiryDays: +d.expiryDays,
          upcoming: !!d.upcoming,
        });
      }}
    >
      <small>
        {t("Règles de ce site. Les envois WhatsApp restent manuels.")}
      </small>
      {[
        ["advance", "Paiement · jours avant échéance", 14],
        ["cadence", "Impayés · intervalle en jours", 90],
        ["expiryDays", "Pack · jours avant expiration", 60],
      ].map(([name, label, max]) => (
        <label key={name}>
          {t(label)}
          <input
            type="number"
            name={name}
            required
            min="0"
            max={max}
            defaultValue={rules[name]}
          />
          {name === "cadence" && (
            <small>{t("0 désactive les relances répétées.")}</small>
          )}
        </label>
      ))}
      <label className="choice">
        <input
          name="upcoming"
          type="checkbox"
          defaultChecked={rules.upcoming}
        />
        {t("Préparer les rappels des cours de demain")}
      </label>
      <small>
        {t(
          "Les absences et les changements de planning sont suivis automatiquement.",
        )}
      </small>
      <button className="primary" disabled={busy}>
        {t("Enregistrer")}
      </button>
    </form>
  );
}

export function DeadlineForm({ m, save, busy }) {
  const { t } = useLocale();
  const a = m.account;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save({
          action: "packDeadline",
          account: a.id,
          s: a.s,
          payment: a.expiry.payment,
          revision: a.expiry.revision,
          deadline: e.target.elements.deadline.value || null,
        });
      }}
    >
      <b>
        {m.name} · {a.expiry.title} · {a.expiry.level}
      </b>
      <label>
        {t("Date de fin du pack")}
        <input
          type="date"
          name="deadline"
          min={a.started}
          defaultValue={a.expiry.deadline || ""}
        />
      </label>
      <small>
        {t(
          "Date de rappel uniquement. Les crédits sont conservés. Effacez la date pour retirer le rappel.",
        )}
      </small>
      <button disabled={busy} className="primary">
        {t("Enregistrer")}
      </button>
    </form>
  );
}

export function DailyReport({ data }) {
  const { t, locale } = useLocale();
  const [feedback, notify] = useState("");
  const { day, students, groups, messages } = data;
  const money = (n) => n.toLocaleString(locale) + " " + t("DH");
  const total = (rows) =>
    rows
      .filter((x) => x.day === day && !x.reason)
      .reduce((n, x) => n + x.amount, 0);
  const received = total(data.payments),
    spent = total(data.expenses);
  const due = data.bills.filter((b) => b.remaining > 0 && b.due <= day);
  const today = schedule(groups, day, data.closures);
  const roster = students.filter((s) => !s.archived);
  const open = today.filter((g) =>
    roster.some((s) => s.ids.includes(g.id) && !g.marks[s.id]),
  ).length;
  const marks = today.flatMap((g) => Object.values(g.marks));
  const ready = messages.filter((m) => m.ready).length;
  const pending = messages.filter((m) => m.pending);
  const sections = [
    [
      t(data.closed ? "Caisse clôturée" : "Caisse ouverte"),
      [
        ["Encaissements", money(received)],
        ["Dépenses", money(spent)],
        ["Flux net du jour", money(received - spent)],
        [
          "Solde exigible",
          money(
            due
              .flatMap((b) => b.parts)
              .filter((r) => r.due <= day)
              .reduce((n, b) => n + b.remaining, 0),
          ),
        ],
        ["Élèves avec impayés", new Set(due.map((b) => b.s)).size],
      ],
    ],
    [
      t("Activité"),
      [
        [
          "Inscriptions du jour",
          students.filter((s) => s.joined === day).length,
        ],
        ["Cours du jour", today.length],
        ["Appels à faire", open],
        ["Absences", marks.filter((m) => m === "A").length],
        ["Retards", marks.filter((m) => m === "R").length],
        [
          "Prospects à relancer",
          data.leads.filter((l) => dueToday(l, day)).length,
        ],
      ],
    ],
    [
      t("Messages"),
      [
        ["Prêts à vérifier", ready],
        ["Contacts à vérifier", pending.length - ready],
        ["Envois déclarés", data.sentToday],
        [
          "Rappels de packs",
          pending.filter((m) => ["expiry", "renewal"].includes(m.kind)).length,
        ],
      ],
    ],
  ];
  const heading = (data.centre || "Centre Atlas") + " · " + day;
  const text = [
    heading,
    ...sections.flatMap(([title, rows]) => [
      "",
      title,
      ...rows.map(([name, value]) => t(name) + " · " + value),
    ]),
  ].join("\n");
  return (
    <>
      <div className="receipt paper dailyReport">
        <b>
          {t("Bilan du jour")} · {heading}
        </b>
        {sections.map(([title, rows]) => (
          <div key={title}>
            <h3>{title}</h3>
            {rows.map(([name, value]) => (
              <div key={name}>
                <span>{t(name)}</span>
                <b>{value}</b>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="actions">
        <button onClick={() => window.print()}>
          <Printer />
          {t("Imprimer")}
        </button>
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              notify("Copié");
            } catch {
              notify("Copie indisponible");
            }
          }}
        >
          <ClipboardList />
          {t("Copier le bilan")}
        </button>
      </div>
      {feedback && <small role="status">{t(feedback)}</small>}
    </>
  );
}
