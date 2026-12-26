import { Letterhead } from "./Documents";
import React, { useState } from "react";
import { profiles, levels, documents, labels } from "./pathways.mjs";
import { useLocale } from "./Locale";

export function PathFields({ data, g, defaultOnly = false }) {
  const { t } = useLocale();
  const [kind, choose] = useState(g?.path?.kind ?? data.centreProfile.kind);
  const create = !defaultOnly && !g;
  return (
    <>
      <label>
        {t(defaultOnly ? "Profil par défaut" : "Type de classe")}
        <select
          name="kind"
          value={kind}
          onChange={(e) => choose(e.target.value)}
        >
          {Object.entries(profiles).map(([k, label]) => (
            <option key={k} value={k}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      {defaultOnly ? (
        <small>
          {t(
            "Ce choix s’applique aux nouvelles classes. Les tarifs et inscriptions restent inchangés.",
          )}
        </small>
      ) : (
        <div key={kind}>
          {create && (
            <div className="pair">
              <label>
                {t(
                  {
                    school: "Matière",
                    language: "Langue enseignée",
                    training: "Module",
                  }[kind],
                )}
                <input name="title" required minLength={2} maxLength={80} />
              </label>
              <label>
                {t(kind === "school" ? "Niveau et groupe" : "Groupe")}
                <input
                  name="level"
                  required
                  minLength={2}
                  maxLength={80}
                  list={kind === "school" ? "schoolLevels" : undefined}
                />
              </label>
              <datalist id="schoolLevels">
                {[
                  "6e primaire",
                  "1re collège",
                  "2e collège",
                  "3e collège",
                  "Tronc commun",
                  "1re Bac",
                  "2e Bac",
                ].map((x) => (
                  <option key={x} value={x} />
                ))}
              </datalist>
            </div>
          )}
          {(!create || kind !== "school") && (
            <label>
              {t(labels[kind])}
              <input
                name="detail"
                defaultValue={
                  kind === g?.path?.kind
                    ? g.path.detail
                    : kind === "school"
                      ? g?.level
                      : ""
                }
                required
                minLength={2}
                maxLength={80}
              />
            </label>
          )}
          {kind === "language" && (
            <label>
              {t("Niveau cible")}
              <select name="cefr" required defaultValue={g?.path?.cefr || ""}>
                <option value="">{t("Sélectionner")}</option>
                {levels.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </label>
          )}
          {create && kind === "training" && (
            <>
              <small>
                {t(
                  "Offre horaire facultative à sélectionner lors de l’inscription. Sinon, le tarif mensuel s’applique.",
                )}
              </small>
              <div className="pair">
                <label>
                  {t("Heures du pack")}
                  <input name="hours" type="number" min="1" max="500" />
                </label>
                <label>
                  {t("Prix du pack (DH)")}
                  <input name="packPrice" type="number" min="1" max="1000000" />
                </label>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}

export function PathLabel({ g }) {
  const { t } = useLocale();
  return g.path ? (
    <small>
      {t(profiles[g.path.kind])} · {g.path.detail} {g.path.cefr}
    </small>
  ) : null;
}

export function PathForm({ m, data, save, show, busy, director }) {
  const { t } = useLocale();
  if (m.action === "centreProfile" || m.action === "pathway") {
    const g = m.g;
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save({
            ...Object.fromEntries(new FormData(e.currentTarget)),
            action: m.action,
            g: g?.id,
            pathRevision: g?.path?.revision ?? 0,
            revision: m.revision,
          });
        }}
      >
        {g && (
          <b>
            {g.title} · {g.level}
          </b>
        )}
        <PathFields data={data} g={g} defaultOnly={!g} />
        <button className="primary" disabled={busy}>
          {t("Enregistrer")}
        </button>
      </form>
    );
  }
  if (m.action === "certificate") {
    const { entry, g } = m;
    return (
      <>
        <div className="receipt diploma">
          <Letterhead data={data} kind="certificate" id={entry.id} />
          <h2>{t(documents[g.path.kind])}</h2>
          <p>{t("La direction atteste que")}</p>
          <h2>
            <bdi>{entry.student}</bdi>
          </h2>
          <p>{t("a suivi les cours suivants")}</p>
          <strong>
            {g.title} · {g.level}
          </strong>
          <PathLabel g={g} />
          <p>
            EM-{String(entry.id).padStart(6, "0")} · {entry.day}
          </p>
          <p>{t("Cachet et signature de la direction")}</p>
        </div>
        <button className="primary" onClick={() => window.print()}>
          {t("Imprimer")}
        </button>
      </>
    );
  }
  const s = data.students.find((x) => x.id === m.s);
  const history = data.progress.filter((x) => x.s === s.id);
  return (
    <div className="pathList">
      <b>
        {s.name} · #{s.id}
      </b>
      {data.groups
        .filter(
          (g) =>
            g.path &&
            (s.ids.includes(g.id) || history.some((h) => h.g === g.id)),
        )
        .map((g) => {
          const entries = history.filter((h) => h.g === g.id),
            last = entries[0];
          const base = {
            s: s.id,
            g: g.id,
            revision: s.revision,
            pathRevision: g.path.revision,
            last: last?.id ?? 0,
          };
          const active =
            !s.archived && s.ids.includes(g.id) && last?.event !== "complete";
          const next = levels[levels.indexOf(g.path.cefr) + 1];
          return (
            <section
              key={[g.id, g.path.revision, s.revision, last?.id].join("-")}
            >
              <b>
                {g.title} · {g.level}
              </b>
              <PathLabel g={g} />
              {entries.map((h) => (
                <small key={h.id}>
                  {h.day} ·{" "}
                  {t(
                    h.event === "complete" ? "Suivi validé" : "Test de niveau",
                  )}{" "}
                  {h.level} · {h.actor}
                </small>
              ))}
              {active && g.path.kind === "language" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    save({
                      ...base,
                      action: "placement",
                      level: e.currentTarget.elements.level.value,
                    });
                  }}
                >
                  <label>
                    {t("Résultat du test")}
                    <select required name="level" defaultValue="">
                      <option value="">{t("Sélectionner")}</option>
                      {levels.map((l) => (
                        <option disabled={last?.level === l} key={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button disabled={busy}>{t("Enregistrer le niveau")}</button>
                </form>
              )}
              {active && director && g.start <= data.day && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    save({ ...base, action: "complete", confirm: true });
                  }}
                >
                  <label className="choice">
                    <input type="checkbox" required />
                    {t(
                      "Je confirme le suivi de cette classe. La validation est définitive.",
                    )}
                  </label>
                  <button disabled={busy} className="primary">
                    {t("Valider et créer l’attestation")}
                  </button>
                </form>
              )}
              {last?.event === "complete" && (
                <>
                  {g.path.cefr && next && (
                    <>
                      <small>
                        {t("Niveau suivant")} · {next}
                      </small>
                      {data.groups
                        .filter(
                          (x) =>
                            x.path?.cefr === next &&
                            x.title.trim().toLowerCase() ===
                              g.title.trim().toLowerCase() &&
                            x.end >= data.day &&
                            x.count < x.capacity &&
                            !s.ids.includes(x.id),
                        )
                        .map((x) => (
                          <small key={x.id}>
                            {x.path.detail} · {x.level} · {x.time} ·{" "}
                            {t("Places disponibles")} · {x.capacity - x.count}
                          </small>
                        ))}
                    </>
                  )}
                  <button
                    className="link"
                    onClick={() =>
                      show({ action: "certificate", entry: last, g })
                    }
                  >
                    {t("Attestation")} · #{last.id}
                  </button>
                </>
              )}
            </section>
          );
        })}
    </div>
  );
}
