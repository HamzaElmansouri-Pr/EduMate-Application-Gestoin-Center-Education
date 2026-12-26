import { Paged } from "./Paged";
import React, { useState } from "react";
import { useLocale } from "./Locale";
import { matchesPerson } from "./Productivity";
import { packAmount } from "./pack-units.mjs";
const kinds = {
  balance: "Paiements",
  absence: "Absences",
  renewal: "Renouvellements",
  expiry: "Fin de pack",
  upcoming: "Cours de demain",
  change: "Séance modifiée",
  cancelled: "Séance annulée",
  closure: "Fermeture",
};
const languages = { fr: "Français", ar: "العربية", ma: "الدارجة" };
const label = (m, t) =>
  t(kinds[m.kind]) +
  " · " +
  [m.info.subject, m.date, m.info.amount && m.info.amount + " " + t("DH")]
    .filter(Boolean)
    .join(" ");
function draft(item, s, lang, centre) {
  const { kind, date, info: i } = item;
  const name = s.name,
    course = i.subject;
  const left = packAmount(i.unit, Math.abs(i.left), (x) =>
    lang === "fr" ? x : { h: "س", min: "د", séances: "حصص" }[x],
  );
  const lessons = i.lessons
    ?.map(
      (l) =>
        l.time +
        " · " +
        l.title +
        " " +
        l.level +
        " · " +
        (lang === "fr" ? "Salle" : "القاعة") +
        " " +
        l.room,
    )
    .join("\n");
  const fr = {
    upcoming: `Cours de ${name} pour demain, le ${date} :\n${lessons}`,
    expiry: `Date de fin prévue pour le pack de ${name} en ${course} : ${date}. Contactez-nous pour le renouvellement.`,
    balance: `Le solde de ${name} pour ${i.month} est de ${i.amount} DH, échéance le ${date}. Merci de contacter le secrétariat pour le règlement.`,
    absence: `${name} a été noté(e) absent(e) en ${course} le ${date}. Pouvez-vous nous confirmer le motif ?`,
    renewal: `Pack de ${name} en ${course} · ${i.left < 0 ? "à régulariser" : "solde"} : ${left}${i.pending ? " (provisoire)" : ""}. Contactez-nous pour le renouvellement.`,
    change: `Pour ${name}, la séance de ${course} du ${date} est prévue à ${i.time}, salle ${i.room}.`,
    cancelled: `La séance de ${course} de ${name} du ${date} est annulée.`,
    closure: `Le centre sera fermé le ${date}. Les cours de ${name} sont suspendus ce jour-là.`,
  };
  const ar = {
    upcoming: `حصص ${name} ليوم غد ${date} :\n${lessons}`,
    expiry: `تاريخ انتهاء باقة ${name} في ${course} هو ${date}. يرجى التواصل معنا للتجديد.`,
    balance: `المبلغ المتبقي على ${name} لشهر ${i.month} هو ${i.amount} درهم. تاريخ الاستحقاق ${date}. يرجى التواصل مع الإدارة للأداء.`,
    absence: `سجلنا غياب ${name} عن حصة ${course} بتاريخ ${date}. هل يمكنكم إخبارنا بالسبب؟`,
    renewal: `باقة ${name} في ${course}، ${i.left < 0 ? "المستحق" : "المتبقي"} ${left}${i.pending ? " (مؤقت)" : ""}. يرجى التواصل معنا للتجديد.`,
    change: `حصة ${course} الخاصة بـ ${name} يوم ${date} على الساعة ${i.time} بالقاعة ${i.room}.`,
    cancelled: `ألغيت حصة ${course} الخاصة بـ ${name} يوم ${date}.`,
    closure: `المركز مغلق يوم ${date}. لن تكون هناك حصص لـ ${name} في هذا اليوم.`,
  };
  const ma = {
    upcoming: `حصص ${name} ديال غدا ${date} :\n${lessons}`,
    expiry: `تاريخ نهاية الباقة ديال ${name} فـ ${course} هو ${date}. تواصلو معانا باش تجددوها.`,
    balance: `باقي على ${name} مبلغ ${i.amount} درهم ديال شهر ${i.month}. تاريخ الأداء ${date}. عافاكم تواصلو مع الإدارة.`,
    absence: `سجلنا غياب ${name} فحصة ${course} نهار ${date}. واش ممكن تعلمونا بالسبب؟`,
    renewal: `باقة ${name} ديال ${course}، ${i.left < 0 ? "خاص يتسوّى" : "باقي"} ${left}${i.pending ? " (مؤقت)" : ""}. تواصلو معانا باش تجددو الباقة.`,
    change: `حصة ${name} ديال ${course} نهار ${date} غتكون مع ${i.time} فالقاعة ${i.room}.`,
    cancelled: `حصة ${name} ديال ${course} نهار ${date} تلغات.`,
    closure: `المركز غيكون مسدود نهار ${date}. ${name} ما عندوش الحصة فهاد النهار.`,
  };
  return (
    (lang === "fr" ? "Bonjour," : "السلام عليكم،") +
    "\n" +
    { fr, ar, ma }[lang][kind] +
    "\n" +
    centre
  );
}
export function Messages({ data, show }) {
  const { t } = useLocale();
  const [filter, choose] = useState("pending"),
    [query, type] = useState("");
  const people = new Map(data.students.map((s) => [s.id, s]));
  const matches = (s) => matchesPerson(s, query);
  const counts = { pending: 0, ready: 0, blocked: 0 };
  for (const m of data.messages)
    if (m.pending && matches(people.get(m.s))) {
      counts.pending++;
      counts[m.ready ? "ready" : "blocked"]++;
    }
  const visible = (m) =>
    filter === "pending"
      ? m.pending
      : filter === "ready"
        ? m.ready
        : filter === "blocked"
          ? m.pending && !m.ready
          : m.kind === filter;
  const rows = data.messages
    .filter((m) => matches(people.get(m.s)) && visible(m))
    .sort((a, b) => (a.date || data.day).localeCompare(b.date || data.day));
  return (
    <section className="desk">
      <header>
        <h2>{t("Messages")}</h2>
        {data.branches && (
          <button
            className="link"
            onClick={() => show({ action: "reminders", rules: data.reminders })}
          >
            {t("Règles de rappel")}
          </button>
        )}
      </header>
      <div className="queueCounts">
        {[
          ["pending", "À traiter"],
          ["ready", "Prêts à vérifier"],
          ["blocked", "Contacts à vérifier"],
        ].map(([key, label]) => (
          <button
            key={key}
            aria-pressed={filter === key}
            onClick={() => choose(key)}
          >
            <b>{counts[key]}</b>
            {t(label)}
          </button>
        ))}
      </div>
      <small>
        {t("Envoi manuel")} ·{" "}
        {t(
          data.reminders.upcoming
            ? "Rappels de demain activés"
            : "Rappels de demain en pause",
        )}
      </small>
      <div className="pair">
        <input
          type="search"
          aria-label={t("Destinataire")}
          placeholder={t("Nom ou téléphone")}
          value={query}
          onChange={(e) => type(e.target.value)}
        />
        <select
          aria-label={t("Type de message")}
          value={filter}
          onChange={(e) => choose(e.target.value)}
        >
          {Object.entries({
            pending: "À traiter",
            ready: "Prêts à vérifier",
            blocked: "Contacts à vérifier",
            ...kinds,
            contacts: "Contacts",
            history: "Historique",
          }).map(([k, v]) => (
            <option key={k} value={k}>
              {t(v)}
            </option>
          ))}
        </select>
      </div>
      {filter === "contacts" ? (
        <Paged
          key={query}
          items={data.students.filter((s) => !s.archived && matches(s))}
        >
          {(s) => (
            <button
              key={s.id}
              className="row"
              onClick={() => show({ action: "contact", s })}
            >
              <span className="grow">
                {s.name}
                <small>
                  {s.guardian} · <bdi>{s.phone}</bdi>
                </small>
              </span>
              <span className="link">
                {t(s.contact.allowed ? "Autorisé" : "Désactivé")}
              </span>
            </button>
          )}
        </Paged>
      ) : filter === "history" ? (
        <>
          <small>
            {t(
              "200 derniers envois déclarés par le personnel. Réception non vérifiée.",
            )}
          </small>
          {data.messageHistory
            .filter((h) => matches(people.get(h.s)))
            .map((h) => (
              <div className="row" key={h.id}>
                <span className="grow">
                  {people.get(h.s).name} · {t(kinds[h.kind])}
                  <small>
                    {h.day} · {h.actor} · {languages[h.lang]}
                  </small>
                </span>
              </div>
            ))}
        </>
      ) : (
        <>
          {!rows.length && <p>{t("Aucun message à préparer.")}</p>}
          <Paged key={JSON.stringify([filter, query])} items={rows}>
            {(m) => {
              const s = people.get(m.s);
              return (
                <button
                  key={m.key}
                  className="row"
                  onClick={() => show({ action: "message", item: m })}
                >
                  <span className="grow">
                    <b>{s.name}</b>
                    <small>{label(m, t)}</small>
                    {m.last && (
                      <small>
                        {t("Dernier envoi déclaré")} · {m.last}
                      </small>
                    )}
                  </span>
                  <span className="link">
                    {t(
                      !s.contact.mobile
                        ? "Téléphone"
                        : !s.contact.allowed
                          ? "Accord"
                          : m.last === data.day
                            ? "Traité"
                            : "Préparer",
                    )}
                  </span>
                </button>
              );
            }}
          </Paged>
        </>
      )}
    </section>
  );
}
export function Compose({ data, m, show, save, busy }) {
  const { ar, t } = useLocale();
  const item = m.item;
  const s = data.students.find((s) => s.id === (item?.s ?? m.s?.id));
  const [original] = useState(s);
  const [lang, choose] = useState(s?.contact.lang || (ar ? "ar" : "fr"));
  const [reviewed, review] = useState(false),
    [opened, mark] = useState(false),
    [copied, copy] = useState(false);
  const [edits, edit] = useState({});
  if (
    !s ||
    s.archived ||
    s.revision !== original.revision ||
    s.contact.revision !== original.contact.revision
  )
    return <p role="alert">{t("Contact modifié. Rouvrez la fiche.")}</p>;
  const current =
    item && data.messages.find((x) => x.signature === item.signature);
  if (item && (!current || current.last !== item.last))
    return <p role="alert">{t("Message périmé. Actualisez la liste.")}</p>;
  const contact = s.contact;
  const base = {
    s: s.id,
    profile: s.revision,
    revision: contact.revision,
    lang,
    signature: item?.signature,
  };
  const text = item
    ? (edits[lang] ?? draft(item, s, lang, data.centre || "Centre Atlas"))
    : "";
  function reset() {
    review(false);
    mark(false);
    copy(false);
  }
  async function launch() {
    const tab = window.open("about:blank", "_blank");
    if (!tab) return alert(t("Autorisez les fenêtres contextuelles."));
    tab.opener = null;
    if (!(await save({ ...base, action: "messageCheck" }))) {
      tab.close();
      return;
    }
    if (tab.closed) return;
    tab.location.replace(
      "https://wa.me/" +
        contact.mobile +
        "?text=" +
        encodeURIComponent(text.trim()),
    );
    mark(true);
  }
  return (
    <div className="compose">
      <b>
        {s.name} · #{s.id}
      </b>
      <p>
        {t("Destinataire")} · {s.guardian || s.name} ·{" "}
        <bdi>{s.phone || "—"}</bdi>
      </p>
      <label>
        {t("Langue du message")}
        <select
          disabled={busy}
          value={lang}
          onChange={(e) => {
            choose(e.target.value);
            reset();
          }}
        >
          {Object.entries(languages).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      {!contact.mobile ? (
        <>
          <p role="alert">{t("Numéro mobile marocain invalide.")}</p>
          <button
            className="primary"
            onClick={() => show({ action: "edit", student: s })}
          >
            {t("Dossier élève")}
          </button>
        </>
      ) : !item || !contact.allowed ? (
        <>
          <p>
            {t(
              "Vérifiez que ce numéro appartient au destinataire et que son accord pour WhatsApp a été obtenu.",
            )}
          </p>
          <button
            className="primary"
            disabled={busy}
            onClick={() => save({ ...base, action: "contact", allowed: true })}
          >
            {t(contact.allowed ? "Enregistrer" : "Confirmer l’accord")}
          </button>
          {contact.allowed && (
            <button
              className="danger"
              disabled={busy}
              onClick={() =>
                save({ ...base, action: "contact", allowed: false })
              }
            >
              {t("Désactiver WhatsApp")}
            </button>
          )}
        </>
      ) : current.last === data.day ? (
        <p>{t("Envoi déjà déclaré aujourd’hui.")}</p>
      ) : (
        <>
          <p>{label(item, t)}</p>
          <textarea
            dir={lang === "fr" ? "ltr" : "rtl"}
            rows={6}
            maxLength={1200}
            aria-label={t("Message")}
            disabled={busy}
            value={text}
            onChange={(e) => {
              edit({ ...edits, [lang]: e.target.value });
              reset();
            }}
          />
          <small>
            {t(
              "WhatsApp recevra le numéro et le texte à l’ouverture. Vérifiez la conversation avant d’envoyer.",
            )}
          </small>
          <label className="choice">
            <input
              type="checkbox"
              disabled={busy}
              checked={reviewed}
              onChange={(e) => review(e.target.checked)}
            />
            {t("Numéro et message vérifiés")}
          </label>
          <button
            disabled={busy || !reviewed || !text.trim()}
            className="primary"
            onClick={launch}
          >
            {t("Ouvrir WhatsApp")}
          </button>
          <button
            disabled={busy || !reviewed || !text.trim()}
            className="link"
            onClick={async () => {
              if (!(await save({ ...base, action: "messageCheck" }))) return;
              try {
                await navigator.clipboard.writeText(text);
                copy(true);
              } catch {
                alert(t("Sélectionnez et copiez le texte"));
              }
            }}
          >
            {t(copied ? "Copié" : "Copier le message")}
          </button>
          {(opened || copied) && (
            <button
              disabled={busy || !reviewed}
              className="link"
              onClick={() => save({ ...base, action: "messageSent" })}
            >
              {t("Je confirme avoir envoyé ce message")}
            </button>
          )}
        </>
      )}
    </div>
  );
}
