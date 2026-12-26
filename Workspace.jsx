import React, { useState } from "react";
import {
  ArrowRight,
  ArrowLeft,
  CirclePlay,
  X,
  NotebookPen,
  Banknote,
  HandCoins,
  ContactRound,
  BookOpen,
  CalendarDays,
  ClipboardList,
  FileText,
  UserRoundPlus,
} from "lucide-react";
import { useLocale } from "./Locale";
import { brand } from "./document-data.mjs";

export function identityDialog(data) {
  return {
    action: "identity",
    b: data.identities[0] || brand(data, "edition", 0),
  };
}
export function roleLinks(role) {
  if (role === "Professeur")
    return [
      [CalendarDays, "Mon planning", 2, 0],
      [NotebookPen, "Mes évaluations", 5, 1],
      [ClipboardList, "Mes absences à suivre", 5, 2],
    ];
  if (role === "Secrétariat")
    return [
      [ContactRound, "Accueillir un élève", 1, 1],
      [UserRoundPlus, "Suivre les prospects", 1, 2],
      [HandCoins, "Paiements en attente", 3, 1, true],
    ];
  return [
    [Banknote, "Caisse du jour", 3, 3],
    [BookOpen, "Paie des professeurs", 5, 3],
    [FileText, "Documents du centre", 3, 6],
  ];
}
export function Shortcuts({ role, navigate }) {
  const { t } = useLocale();
  return (
    <div className="roleLinks">
      <small>
        {t("Raccourcis")} · {t(role)}
      </small>
      {roleLinks(role).map(([Icon, label, page, tab, due]) => (
        <button key={label} onClick={() => navigate(page, due, tab)}>
          <Icon />
          {t(label)}
        </button>
      ))}
    </div>
  );
}

const planning = [
  "Organiser les cours",
  "Ouvrez une séance pour voir la liste des élèves et préparer l’appel.",
  2,
  0,
];
const marks = [
  "Suivre les progrès",
  "Consultez les évaluations ou sélectionnez un groupe pour saisir les notes.",
  5,
  1,
];
const desk = [
  "Accueillir un élève",
  "Recherchez un nom ou scannez une carte pour retrouver le dossier et les séances du jour.",
  1,
  1,
];
const due = [
  "Repérer les impayés",
  "Filtrez les échéances et ouvrez un solde pour préparer un règlement.",
  3,
  1,
  true,
];
const reminders = [
  "Préparer les relances",
  "Séparez les messages prêts à vérifier des contacts à compléter.",
  1,
  3,
];
const tours = {
  Direction: [
    desk,
    planning,
    due,
    reminders,
    [
      "Personnaliser le centre",
      "Retrouvez les salles, les professeurs, les groupes et le logo du centre.",
      4,
      0,
    ],
  ],
  Secrétariat: [
    desk,
    [
      "Convertir un prospect",
      "Filtrez les prospects à relancer et consultez les essais prévus.",
      1,
      2,
    ],
    due,
    reminders,
  ],
  Professeur: [
    planning,
    marks,
    [
      "Vérifier mes heures",
      "Consultez les séances confirmées et votre relevé mensuel.",
      5,
      3,
    ],
  ],
};

export function DemoGuide({ role, navigate, page }) {
  const { t, ar } = useLocale();
  const [index, set] = useState(-1);
  const steps = tours[role];
  function move(i) {
    if (i >= steps.length) {
      set(-1);
      navigate(0);
      return;
    }
    set(i);
    const [, , p, tab, onlyDue] = steps[i];
    navigate(p, onlyDue, tab);
  }
  if (index < 0)
    return page === 0 ? (
      <button className="tourStart" onClick={() => move(0)}>
        <CirclePlay />
        {t("Visite guidée")}
      </button>
    ) : null;
  const [title, hint] = steps[index];
  const Next = ar ? ArrowLeft : ArrowRight;
  return (
    <section className="demoGuide">
      <div className="grow">
        <small>
          {t("Visite guidée")} · {t(role)} · {index + 1}/{steps.length}
        </small>
        <h2>{t(title)}</h2>
        <p>{t(hint)}</p>
      </div>
      <button
        className="link"
        disabled={!index}
        onClick={() => move(index - 1)}
      >
        {t("Précédent")}
      </button>
      <button className="primary" onClick={() => move(index + 1)}>
        {t(index === steps.length - 1 ? "Terminer" : "Suivant")}
        <Next />
      </button>
      <button aria-label={t("Quitter la visite")} onClick={() => set(-1)}>
        <X />
      </button>
    </section>
  );
}
