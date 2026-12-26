import { roleLinks, identityDialog } from "./Workspace";
import React, { useEffect, useRef, useState } from "react";
import { Search, ArrowRight, CheckCircle2, ClipboardList } from "lucide-react";
import { useLocale } from "./Locale";

function normalize(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}
function phone(value) {
  return String(value ?? "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[\s().+-]/g, "")
    .replace(/^(?:00)?212(?=[567])/, "0");
}
export function matchesPerson(s, query) {
  if (!query) return true;
  if (/^#\d+$/.test(query.trim())) return query.trim() === "#" + s.id;
  const digits = phone(query);
  return (
    normalize(
      [s.name, s.guardian, s.phone, "#" + s.id, s.card].join(" "),
    ).includes(normalize(query)) ||
    (/^\d{3,}$/.test(digits) && phone(s.phone).includes(digits))
  );
}
export function QuickButton({ show, blocked }) {
  const { t } = useLocale();
  useEffect(() => {
    function key(e) {
      if (
        !(e.ctrlKey || e.metaKey) ||
        e.altKey ||
        e.shiftKey ||
        e.key.toLowerCase() !== "k"
      )
        return;
      e.preventDefault();
      if (!blocked && !e.repeat) show({ action: "quick" });
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [blocked, show]);
  return (
    <button
      className="quickTrigger"
      aria-label={t("Recherche rapide")}
      aria-keyshortcuts="Control+k Meta+k"
      onClick={() => show({ action: "quick" })}
    >
      <Search />
      <span>
        {t("Rechercher")} <kbd>Ctrl K</kbd>
      </span>
    </button>
  );
}

export function QuickSearch({
  data,
  teacher,
  director,
  navigate,
  show,
  available,
  roll,
  payment,
  search,
}) {
  const { t } = useLocale();
  const [value, set] = useState("");
  const field = useRef(null);
  useEffect(() => {
    field.current.focus();
  }, []);
  const q = normalize(value);
  const rows = [];
  function go(page, tab = 0, due = false) {
    show(null);
    navigate(page, due, tab);
  }
  function shortcut(label, run) {
    if (normalize(t(label)).includes(q)) rows.push([t(label), "", run]);
  }
  if (!teacher) {
    if (data.groups.some((g) => g.count < g.capacity && g.end >= data.day))
      shortcut("Nouvel élève", () => show({ action: "add" }));
    if (!data.closed && data.students.some((s) => s.outstanding > 0))
      shortcut("Encaisser", () => payment(null, true));
    shortcut("Réception", () => go(1, 1));
    shortcut("Nouveau prospect", () => show({ action: "lead" }));
    shortcut("Messages", () => go(1, 3));
    shortcut("Échéances", () => go(3, 1, true));
    shortcut("Stock", () => go(3, director ? 5 : 4));
    shortcut("Documents", () => go(3, director ? 6 : 5));
    shortcut("Centre", () => go(4));
  }
  for (const [, title, page, tab, due] of roleLinks(
    teacher ? "Professeur" : director ? "Direction" : "Secrétariat",
  ))
    shortcut(title, () => go(page, tab, due));
  if (director) shortcut("Logo et identité", () => show(identityDialog(data)));
  shortcut("Bulletin de notes", () => show({ action: "reportCard" }));
  shortcut("Année scolaire", () => go(5, 1));
  shortcut("Planning", () => go(2));
  shortcut("Élèves", () => go(1));
  shortcut("Suivi", () => go(5));
  shortcut("Vue d’ensemble", () => go(0));
  if (q) {
    const groups = new Map(
      data.groups.map((g) => [g.id, g.title + " " + g.level]),
    );
    for (const g of data.groups) {
      const today = available.find((x) => x.id === g.id);
      const slot = today || g;
      if (
        !normalize(
          [g.title, g.level, slot.teacher, t("Salle"), slot.room].join(" "),
        ).includes(q)
      )
        continue;
      const detail = [
        g.title,
        g.level,
        slot.teacher,
        t("Salle") + " " + slot.room,
      ].join(" · ");
      if (today)
        rows.push([t("Appel") + " · " + today.time, detail, () => roll(today)]);
      if (!teacher && g.count < g.capacity && g.end >= data.day)
        rows.push([
          t("Inscrire dans ce groupe") + " · " + g.fee + " " + t("DH"),
          detail,
          () => show({ action: "add", groupId: g.id }),
        ]);
      if (!today) rows.push([t("Planning"), detail, () => go(2)]);
    }
    for (const s of data.students) {
      if (!matchesPerson(s, value)) continue;
      const label = s.name + " #" + s.id;
      const detail = s.ids
        .map((id) => groups.get(id))
        .filter(Boolean)
        .join(", ");
      rows.push([
        label,
        detail,
        () => {
          if (!teacher) return show({ action: "edit", student: s });
          go(1);
          search("#" + s.id);
        },
      ]);
      if (!teacher && !data.closed && s.outstanding > 0)
        rows.push([
          t("Encaisser") + " · " + label,
          t("Reste") + " " + s.outstanding + " " + t("DH"),
          () => payment(s, true),
        ]);
    }
    if (!teacher) {
      for (const l of data.leads)
        if (matchesPerson(l, value))
          rows.push([
            t("Prospect") + " · " + l.name,
            l.phone,
            () => show({ action: "lead", lead: l }),
          ]);
      for (const p of data.payments) {
        const label = t("Reçu n°") + " " + String(p.id).padStart(4, "0");
        if (normalize(label + " " + p.name).includes(q) || q === "#" + p.id)
          rows.push([
            label + " · " + p.name,
            (p.reason
              ? t("Reçu annulé · à régulariser")
              : p.amount + " " + t("DH")) +
              " · " +
              (p.day || p.month),
            () => show({ action: "receipt", p }),
          ]);
      }
    }
  }
  const [limit, expand] = useState(20);
  function keys(e) {
    const items = [...e.currentTarget.querySelectorAll("input,button")];
    const i = items.indexOf(e.target);
    if (e.key === "Enter" && i === 0 && !e.nativeEvent.isComposing) {
      e.preventDefault();
      rows[0]?.[2]();
    }
    if (["ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      items[
        (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length
      ].focus();
    }
  }
  return (
    <div className="quickSearch" onKeyDown={keys}>
      <input
        ref={field}
        type="text"
        inputMode="search"
        aria-label={t("Rechercher")}
        placeholder={
          teacher
            ? t("Élève, groupe, salle…")
            : t("Nom, téléphone, groupe, reçu…")
        }
        value={value}
        onChange={(e) => {
          set(e.target.value);
          expand(20);
          e.currentTarget.nextElementSibling.scrollTop = 0;
        }}
      />
      <div className="quickResults">
        <small role="status">
          {q ? rows.length + " " + t("résultats") : t("Actions rapides")}
        </small>
        {rows.slice(0, limit).map(([label, detail, run], i) => (
          <button className="row" key={i} onClick={run}>
            <span className="grow">
              {label}
              {detail && <small>{detail}</small>}
            </span>
            <ArrowRight />
          </button>
        ))}
        {rows.length > limit && (
          <button className="link" onClick={() => expand(limit + 20)}>
            {t("Afficher plus")}
          </button>
        )}
      </div>
    </div>
  );
}

export function StartCentre({ data, show }) {
  const { t } = useLocale();
  if (!data.team) return null;
  const steps = [
    [
      data.team.some((p) => p.enabled),
      "Ajouter un professeur",
      { action: "staff", professor: true },
    ],
    [
      data.rooms.some((r) => r.enabled),
      "Ajouter une salle",
      { action: "room" },
    ],
    [data.groups.length, "Créer un groupe", { action: "group" }],
    [data.students.length, "Première inscription", { action: "add" }],
  ];
  const next = steps.find(([done]) => !done);
  if (!next) return null;
  return (
    <section className="startCentre">
      <header>
        <h2>{t("Démarrage du centre")}</h2>
        <b>{steps.filter(([done]) => done).length}/4</b>
      </header>
      <progress
        value={steps.filter(([done]) => done).length}
        max="4"
        aria-label={t("Démarrage du centre")}
      />
      <p>
        {t(
          [
            "Renseignez le professeur et son tarif horaire.",
            "Indiquez la salle et le nombre de places.",
            "Associez le professeur, la salle, les horaires et le tarif.",
            "Inscrivez un élève dans le premier groupe.",
          ][steps.indexOf(next)],
        )}
      </p>
      {steps.map((step) => (
        <button
          key={step[1]}
          className="row"
          disabled={step !== next}
          onClick={() => show(step[2])}
        >
          <CheckCircle2 color={step[0] ? "#18815a" : "#b7bac7"} />
          <span className="grow">{t(step[1])}</span>
          {step === next && <ArrowRight />}
        </button>
      ))}
      <div className="setupOptions">
        <button
          className="link"
          onClick={() =>
            show({
              action: "centreProfile",
              revision: data.centreProfile.revision,
            })
          }
        >
          {t("Profil du centre")}
        </button>
        <button className="link" onClick={() => show(identityDialog(data))}>
          {t("Logo et identité")}
        </button>
      </div>
    </section>
  );
}
export function RollShortcut({ remaining, roll }) {
  const { t } = useLocale();
  if (!remaining.length) return null;
  return (
    <button className="rollShortcut" onClick={() => roll(remaining[0])}>
      <ClipboardList />
      {t("Appels à faire")} · {remaining.length}
      <span>{remaining[0].time}</span>
      <ArrowRight />
    </button>
  );
}
