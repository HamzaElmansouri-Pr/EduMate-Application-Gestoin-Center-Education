import { trialSeats, trials } from "./scheduling.mjs";
import { occurrence } from "./calendar.mjs";
import React, { useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import {
  ScanLine,
  ContactRound,
  Printer,
  Plus,
  ArrowRight,
} from "lucide-react";
import { useLocale } from "./Locale";
import { schedule, finish, addDays } from "./calendar.mjs";
import { PackButton } from "./Packs";
import {
  sources,
  stages,
  dueToday,
  campaignReport,
  mobile,
  lossReasons,
} from "./admissions.mjs";
const title = (g) => g.title + " · " + g.level;
const match = (s, q) =>
  [s.name, s.guardian, s.phone, "#" + s.id]
    .filter(Boolean)
    .some((v) => v.toLowerCase().includes(q.toLowerCase())) ||
  (/^\+?[\d ]+$/.test(q) &&
    s.phone?.replaceAll(" ", "").includes(q.replaceAll(" ", "")));
export function Desk({ data, show, busy, save }) {
  const { t } = useLocale();
  const [query, type] = useState(""),
    [id, pick] = useState(null);
  const input = useRef(null);
  const list = data.students.filter((s) => !s.archived);
  const q = query.trim();
  const scan = /^EM[A-F0-9]{20}$/i.test(q);
  const results = q
    ? list
        .filter((s) =>
          scan
            ? s.card === q.toUpperCase()
            : /^#\d+$/.test(q)
              ? s.id === Number(q.slice(1))
              : match(s, q),
        )
        .slice(0, 12)
    : [];
  const s = list.find((s) => s.id === id);
  function select(student) {
    pick(student?.id);
    type("");
    input.current.focus();
  }
  const lessons = s
    ? schedule(data.groups, data.day, data.closures).filter((g) =>
        s.ids.includes(g.id),
      )
    : [];
  const arrived = new Set(data.groups.flatMap((g) => g.arrivals));
  return (
    <section className="desk">
      <header>
        <h2>{t("Réception")}</h2>
        <small>
          {arrived.size} · {t("Arrivées du jour")}
        </small>
      </header>
      <form
        className="scanBox"
        onSubmit={(e) => {
          e.preventDefault();
          if (results.length === 1) select(results[0]);
        }}
      >
        <ScanLine />
        <input
          autoFocus
          ref={input}
          type="search"
          autoComplete="off"
          aria-label={t("Scanner une carte")}
          placeholder={t("QR, nom ou tél.")}
          value={query}
          onChange={(e) => {
            type(e.target.value);
            pick(null);
          }}
        />
        <button
          className="primary"
          disabled={results.length !== 1}
          aria-label={t("Ouvrir")}
        >
          <ArrowRight />
        </button>
      </form>
      {q && !results.length && (
        <p role="alert">{t("Aucun élève actif trouvé.")}</p>
      )}
      {results.map((x) => (
        <button className="row" key={x.id} onClick={() => select(x)}>
          <b className="grow">
            {x.name} · #{x.id}
          </b>
          <bdi>{x.phone}</bdi>
        </button>
      ))}
      {!q && !s && (
        <p>
          {t("Scannez la carte avec un lecteur QR USB ou recherchez un élève.")}
        </p>
      )}
      {s && (
        <>
          <header>
            <h2>
              {s.name} · #{s.id}
            </h2>
            <button
              className="link"
              onClick={() => show({ action: "card", s })}
            >
              <ContactRound />
              {t("Carte élève")}
            </button>
          </header>
          <div className="deskMoney">
            <span className="grow">
              {t("Reste")}
              <b>
                {s.outstanding} {t("DH")}
              </b>
            </span>
            <PackButton data={data} student={s} show={show} />
            {s.outstanding > 0 && (
              <button
                className="primary"
                disabled={!!data.closed}
                onClick={() =>
                  show({
                    action: "pay",
                    s: s.id,
                    token: crypto.randomUUID(),
                    day: data.day,
                    desk: true,
                  })
                }
              >
                {t("Encaisser")}
              </button>
            )}
          </div>
          <p>
            {t(
              "Le pointage prépare l’appel. Le professeur confirme les présences.",
            )}
          </p>
          {!lessons.length && <p>{t("Aucune séance prévue aujourd’hui.")}</p>}
          {lessons.map((g) => {
            const marked = g.marks[id],
              checked = g.arrivals.includes(id);
            return (
              <div className="row" key={g.id}>
                <span className="grow">
                  <b>{title(g)}</b>
                  <small>
                    <bdi>
                      {g.time} – {finish(g)}
                    </bdi>{" "}
                    · {t("Salle")} {g.room}
                  </small>
                  <small>{g.teacher}</small>
                </span>
                {marked ? (
                  <b>{t({ P: "Présent", A: "Absent", R: "Retard" }[marked])}</b>
                ) : (
                  <button
                    disabled={busy}
                    className={checked ? "link" : "primary"}
                    onClick={() => {
                      input.current.focus();
                      save({
                        action: "arrival",
                        g: g.id,
                        s: id,
                        card: s.card,
                        undo: checked,
                      });
                    }}
                  >
                    {t(checked ? "Annuler l’entrée" : "Pointer")}
                  </button>
                )}
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
export function Card({ m, data, save, busy }) {
  const { t } = useLocale();
  const s = data.students.find((x) => x.id === m.s.id);
  if (!s?.card) return <p>{t("Carte indisponible")}</p>;
  return (
    <>
      <div className="receipt studentCard">
        <div className="grow">
          <strong>EduMate</strong>
          <small>{data.centre || "Centre Atlas"}</small>
          <h3>{s.name}</h3>
          <bdi>#{String(s.id).padStart(5, "0")}</bdi>
        </div>
        <QRCodeCanvas
          value={s.card}
          size={320}
          level="M"
          marginSize={4}
          title={t("Carte élève")}
        />
      </div>
      <button className="primary" onClick={() => window.print()}>
        <Printer />
        {t("Imprimer la carte")}
      </button>
      <details>
        <summary>{t("Carte perdue ?")}</summary>
        <p>{t("Le remplacement invalide immédiatement l’ancien code.")}</p>
        <button
          className="danger"
          disabled={busy}
          onClick={() => save({ action: "replaceCard", s: s.id, card: s.card })}
        >
          {t("Remplacer la carte")}
        </button>
      </details>
    </>
  );
}
export function Prospects({ data, show }) {
  const { t } = useLocale();
  const [q, type] = useState(""),
    [filter, choose] = useState("all");
  const { leads, day, groups, payments } = data;
  const paid = new Set(
    payments.filter((p) => !p.reason && !p.productName).map((p) => p.s),
  );
  const stage = (l) =>
    l.student ? (paid.has(l.student) ? "Payé" : "Inscrit") : l.stage;
  const meetingToday = (l) => !l.student && l.appointment?.startsWith(day);
  const due = leads.filter((l) => dueToday(l, day));
  const rows = leads
    .filter(
      (l) =>
        (filter === "all" ||
          (filter === "meet"
            ? meetingToday(l)
            : filter === "due"
              ? dueToday(l, day)
              : stage(l) === filter)) &&
        (!q ||
          match(l, q) ||
          l.interest.toLowerCase().includes(q.toLowerCase()) ||
          l.campaign?.toLowerCase().includes(q.toLowerCase())),
    )
    .sort(
      (a, b) =>
        Number(!!dueToday(b, day)) - Number(!!dueToday(a, day)) ||
        (a.follow || "9999").localeCompare(b.follow || "9999"),
    );
  return (
    <section className="desk">
      <header>
        <h2>
          {t("Prospects")} · {leads.length}
        </h2>
        <button className="primary" onClick={() => show({ action: "lead" })}>
          <Plus />
          {t("Prospect")}
        </button>
      </header>
      <div className="deskMoney">
        <button className="link" onClick={() => choose("due")}>
          {t("À relancer")} · {due.length}
        </button>
        <button className="link" onClick={() => choose("meet")}>
          {t("Rendez-vous du jour")} · {leads.filter(meetingToday).length}
        </button>
        <span>
          {t("Inscrits")} · {leads.filter((l) => l.student).length}
        </span>
        <span>
          {t("Payés")} · {leads.filter((l) => paid.has(l.student)).length}
        </span>
      </div>
      <div className="pair">
        <input
          type="search"
          aria-label={t("Recherche prospect")}
          placeholder={t("Rechercher")}
          value={q}
          onChange={(e) => type(e.target.value)}
        />
        <select
          aria-label={t("Statut")}
          value={filter}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="all">{t("Tous")}</option>
          <option value="meet">{t("Rendez-vous du jour")}</option>
          <option value="due">{t("À relancer")}</option>
          {[...stages, "Inscrit", "Payé"].map((x) => (
            <option key={x} value={x}>
              {t(x)}
            </option>
          ))}
        </select>
      </div>
      {leads.length > 0 && <Campaigns data={data} />}
      {!rows.length && <p>{t("Aucun prospect dans cette liste.")}</p>}
      {rows.map((l) => {
        const g = groups.find((g) => g.id === l.g);
        return (
          <div className="row" key={l.id}>
            <button
              className="grow dossier"
              onClick={() => show({ action: "lead", lead: l })}
            >
              <b>
                {l.name} · {t(stage(l))}
              </b>
              <small>
                <bdi>{l.phone}</bdi> · {t(l.source)}
              </small>
              <small>
                {l.interest}
                {l.campaign && " · " + l.campaign}
                {l.lossReason && " · " + t(l.lossReason)}
                {g && " · " + title(g)}
                {l.student && " · #" + l.student}
              </small>
              {l.appointment && !l.student && (
                <small>
                  {l.trialSeat && l.appointment >= day
                    ? t("Essai réservé")
                    : t("Rendez-vous")}{" "}
                  · <bdi>{l.appointment.replace("T", " ")}</bdi>
                </small>
              )}
              {l.follow && !l.student && l.stage !== "Sans suite" && (
                <small className={dueToday(l, day) ? "lowText" : ""}>
                  {t("Relance")} · {l.follow}
                </small>
              )}
              {l.stage === "Liste d’attente" && !l.student && g && (
                <small>
                  {g.capacity - g.count - trialSeats(leads, g.id, day)}{" "}
                  {t("places libres")}
                </small>
              )}
            </button>
            {!l.student && l.stage !== "Sans suite" && l.waConsent === 1 && (
              <button
                className="link"
                disabled={l.lastMessage === day}
                onClick={() => show({ action: "leadMessage", lead: l })}
              >
                {l.lastMessage === day ? t("Envoi enregistré") : "WhatsApp"}
              </button>
            )}
            {!l.student && l.stage !== "Sans suite" && (
              <button
                disabled={
                  !groups.length ||
                  !!(
                    l.stage === "Liste d’attente" &&
                    g &&
                    g.count + trialSeats(leads, g.id, day) >= g.capacity
                  )
                }
                className="link"
                onClick={() => show({ action: "add", lead: l })}
              >
                {t("Inscrire")} <ArrowRight />
              </button>
            )}
          </div>
        );
      })}
      {leads.length > 0 && (
        <details>
          <summary>{t("Conversions par source")}</summary>
          {sources.map((source) => {
            const list = leads.filter((l) => l.source === source);
            const n = list.filter((l) => l.student).length;
            return list.length ? (
              <div className="row" key={source}>
                <b className="grow">{t(source)}</b>
                <span>
                  {n}/{list.length} · {Math.round((100 * n) / list.length)}%
                  <small>
                    {list.filter((l) => paid.has(l.student)).length}{" "}
                    {t("Payés")}
                  </small>
                </span>
              </div>
            ) : null;
          })}
        </details>
      )}
    </section>
  );
}
export function LeadForm({ m, data, save, busy }) {
  const { t } = useLocale();
  const l = m.lead;
  const [stage, choose] = useState(l?.stage || stages[0]);
  const [group, pick] = useState(l?.g || "");
  const [when, setWhen] = useState(l?.appointment || "");
  const [reserve, hold] = useState(!!l?.trialSeat && l.appointment >= data.day);
  const selected = data.groups.find((g) => g.id === Number(group));
  const [consent, allow] = useState(!!l?.waConsent);
  const history = l && (
    <details>
      <summary>{t("Historique")}</summary>
      {data.leadHistory
        .filter((h) => h.lead === l.id)
        .map((h) => (
          <div key={h.id} className="row">
            <span className="grow">
              {t(h.stage)} · {h.note}
              <small>
                {h.day} · {h.actor}
              </small>
            </span>
          </div>
        ))}
    </details>
  );
  if (l?.student)
    return (
      <>
        <b>
          {l.name} · #{l.student}
        </b>
        <p>
          {l.interest} · {t(l.source)}
        </p>
        {history}
      </>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const d = Object.fromEntries(new FormData(e.target));
        save({
          ...d,
          action: "lead",
          waConsent: consent,
          trialSeat: stage === "Séance d’essai" && reserve,
          id: l?.id,
          revision: l?.revision,
          g: +d.g || null,
        });
      }}
    >
      <label>
        {t("Nom complet")}
        <input
          name="name"
          minLength={2}
          maxLength={80}
          required
          defaultValue={l?.name}
        />
      </label>
      <label>
        {t("Téléphone")}
        <input
          type="tel"
          name="phone"
          required
          minLength={8}
          maxLength={20}
          onChange={() => allow(false)}
          defaultValue={l?.phone}
        />
      </label>
      <label className="choice">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => allow(e.target.checked)}
        />
        {t("Accord WhatsApp obtenu pour ce numéro")}
      </label>
      <label>
        {t("Formation souhaitée")}
        <input
          name="interest"
          required
          maxLength={100}
          defaultValue={l?.interest}
        />
      </label>
      <div className="pair">
        <label>
          {t("Source")}
          <select name="source" defaultValue={l?.source}>
            {sources.map((x) => (
              <option key={x} value={x}>
                {t(x)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Statut")}
          <select
            name="stage"
            value={stage}
            onChange={(e) => choose(e.target.value)}
          >
            {stages.map((x) => (
              <option key={x} value={x}>
                {t(x)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        {t("Campagne")}
        <input
          name="campaign"
          list="leadCampaigns"
          defaultValue={l?.campaign}
          maxLength={80}
          placeholder={t("Ex. Rentrée septembre")}
        />
      </label>
      <datalist id="leadCampaigns">
        {[...new Set(data.leads.map((x) => x.campaign).filter(Boolean))].map(
          (x) => (
            <option key={x} value={x} />
          ),
        )}
      </datalist>
      <label>
        {t("Classe")}
        <select
          name="g"
          value={group}
          onChange={(e) => {
            pick(e.target.value);
            hold(false);
            setWhen("");
          }}
        >
          <option value="">{t("À préciser")}</option>
          {data.groups
            .filter((g) => g.end >= data.day || g.id === l?.g)
            .map((g) => (
              <option key={g.id} value={g.id}>
                {title(g)} · {g.time} · {g.count}/{g.capacity}
              </option>
            ))}
        </select>
      </label>
      {["Test de niveau", "Séance d’essai"].includes(stage) && (
        <>
          <label>
            {t("Rendez-vous")}
            <input
              type="datetime-local"
              required
              name="appointment"
              value={when}
              onChange={(e) => setWhen(e.target.value)}
            />
            {(!reserve || stage !== "Séance d’essai") && (
              <small>{t("Rappel interne, sans réservation de place.")}</small>
            )}
          </label>
          {stage === "Séance d’essai" && selected && (
            <>
              <div className="slotChoices">
                {Array.from({ length: 28 }, (_, i) => addDays(data.day, i))
                  .map((d) => {
                    const slot = occurrence(selected, d, data.closures);
                    if (!slot || (d === data.day && selected.version))
                      return null;
                    const n =
                      selected.capacity -
                      selected.count -
                      trials(data, selected.id, d).filter((x) => x.id !== l?.id)
                        .length;
                    if (n <= 0) return null;
                    return (
                      <button
                        type="button"
                        key={d}
                        onClick={() => {
                          setWhen(d + "T" + slot.time);
                          hold(true);
                        }}
                      >
                        <bdi>
                          {d} · {slot.time}
                        </bdi>{" "}
                        · {n} {t("places libres")}
                      </button>
                    );
                  })
                  .filter(Boolean)
                  .slice(0, 3)}
              </div>
              <label className="choice">
                <input
                  type="checkbox"
                  checked={reserve}
                  onChange={(e) => hold(e.target.checked)}
                />
                {t("Réserver une place pour cet essai")}
              </label>
            </>
          )}
        </>
      )}
      {stage === "Sans suite" ? (
        <label>
          {t("Motif de clôture")}
          <select name="lossReason" required defaultValue={l?.lossReason || ""}>
            <option value="">{t("À préciser")}</option>
            {lossReasons.map((x) => (
              <option value={x} key={x}>
                {t(x)}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label>
          {t("Relance")}
          <input name="follow" type="date" defaultValue={l?.follow} />
        </label>
      )}
      <label>
        {t("Note")}
        <input name="note" maxLength={500} defaultValue={l?.note} />
      </label>
      {history}
      <button className="primary" disabled={busy}>
        {t("Enregistrer")}
      </button>
    </form>
  );
}

function Campaigns({ data }) {
  const { t, locale } = useLocale();
  const [month, setMonth] = useState("");
  const { campaigns, losses } = campaignReport(
    data.leads,
    data.payments,
    month,
  );
  return (
    <details className="campaigns">
      <summary>{t("Campagnes et motifs de clôture")}</summary>
      <label>
        {t("Mois du premier contact")}
        <select value={month} onChange={(e) => setMonth(e.target.value)}>
          <option value="">{t("Tous")}</option>
          {[...new Set(data.leads.map((l) => l.created.slice(0, 7)))]
            .sort()
            .reverse()
            .map((x) => (
              <option key={x}>{x}</option>
            ))}
        </select>
      </label>
      <small>
        {t(
          "Encaissements cumulés des inscrits, hors ventes et paiements annulés.",
        )}
      </small>
      {campaigns.map((r) => (
        <div key={JSON.stringify([r.source, r.campaign])} className="campaign">
          <b>
            {r.campaign || t("Sans campagne")} · {t(r.source)}
          </b>
          <span>
            {t("Inscrits")}{" "}
            <bdi>
              {r.enrolled}/{r.total} ·{" "}
              {Math.round((100 * r.enrolled) / r.total)}%
            </bdi>
          </span>
          <progress
            aria-label={t("Inscrits")}
            max={r.total}
            value={r.enrolled}
          />
          <small>
            {t("Payés")} · {r.paid}　
            <bdi>
              {r.amount.toLocaleString(locale)} {t("DH")}
            </bdi>
            　{t("Sans suite")} · {r.lost}
          </small>
        </div>
      ))}
      {losses.length > 0 && (
        <>
          <b>{t("Motifs de clôture")}</b>
          {losses.map(([k, n]) => (
            <div className="row" key={k}>
              <span className="grow">{t(k)}</span>
              <b>{n}</b>
            </div>
          ))}
        </>
      )}
    </details>
  );
}

export function LeadMessage({ m, data, save, busy }) {
  const { ar, t } = useLocale(),
    l = m.lead;
  const centre = data.branding?.legal || data.centre || "Centre Atlas";
  const [text, edit] = useState(
    ar
      ? "مرحباً " +
          l.name +
          "، معكم " +
          centre +
          ". هل ترغبون في معلومات إضافية حول " +
          l.interest +
          "؟"
      : "Bonjour " +
          l.name +
          ", ici " +
          centre +
          ". Souhaitez-vous plus de renseignements sur " +
          l.interest +
          " ?",
  );
  const [reviewed, review] = useState(false),
    [opened, mark] = useState(false);
  const [follow, setFollow] = useState(l.follow > data.day ? l.follow : "");
  const base = { id: l.id, revision: l.revision, mobile: mobile(l.phone) };
  async function launch() {
    const tab = window.open("about:blank", "_blank");
    if (!tab) return alert(t("Autorisez les fenêtres contextuelles."));
    tab.opener = null;
    if (!(await save({ ...base, action: "leadCheck" }))) {
      tab.close();
      return;
    }
    if (tab.closed) return;
    tab.location.replace(
      "https://wa.me/" +
        base.mobile +
        "?text=" +
        encodeURIComponent(text.trim()),
    );
    mark(true);
  }
  return (
    <div className="compose">
      <b>
        {l.name} · <bdi>{l.phone}</bdi>
      </b>
      <textarea
        dir="auto"
        aria-label={t("Message")}
        maxLength={1200}
        rows={5}
        value={text}
        disabled={busy}
        onChange={(e) => {
          edit(e.target.value);
          review(false);
          mark(false);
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
          checked={reviewed}
          disabled={busy}
          onChange={(e) => review(e.target.checked)}
        />
        {t("Numéro et message vérifiés")}
      </label>
      <button
        className="primary"
        disabled={busy || !reviewed || !text.trim()}
        onClick={launch}
      >
        {t("Ouvrir WhatsApp")}
      </button>
      {opened && (
        <>
          <label>
            {t("Prochaine relance")}
            <input
              type="date"
              min={addDays(data.day, 1)}
              value={follow}
              onChange={(e) => setFollow(e.target.value)}
            />
          </label>
          <small>{t("Laissez vide pour terminer la relance.")}</small>
          <button
            className="link"
            disabled={busy || !reviewed}
            onClick={() => save({ ...base, action: "leadSent", follow })}
          >
            {t("Je confirme avoir envoyé le message")}
          </button>
        </>
      )}
    </div>
  );
}
