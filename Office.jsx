import { Letterhead, InvoiceButton } from "./Documents";
import { PairDesktop } from "./Pairing";
import { packLabel } from "./pack-units.mjs";
import { useLocale, LanguageSwitch } from "./Locale";
import { Resources, ResourceForm, ClassForm, RoomList } from "./Resources";
import React, { useState } from "react";
import {
  HardDrive,
  GraduationCap,
  UserPlus,
  CalendarPlus,
  Printer,
} from "lucide-react";
import Landscape from "./Landscape";
function Credentials({ create }) {
  const { t } = useLocale();
  return (
    <>
      {create && (
        <label>
          {t("Nom complet")}
          <input name="name" required minLength={2} maxLength={80} />
        </label>
      )}
      <label>
        {t("Identifiant")}
        <input
          name="login"
          autoComplete="username"
          required
          pattern="[a-zA-Z0-9._\-]{3,40}"
          title={t("3 à 40 lettres, chiffres, points, tirets ou tirets bas")}
        />
      </label>
      <label>
        {t("Mot de passe")}
        <input
          name="password"
          autoComplete={create ? "new-password" : "current-password"}
          type="password"
          required
          minLength={12}
          maxLength={128}
        />
        {create && <small>{t("12 caractères minimum")}</small>}
      </label>
    </>
  );
}
export function Login({ setup }) {
  const { t } = useLocale();
  const [recover, mode] = useState(false);
  const [notice, announce] = useState("");
  const [error, fail] = useState(""),
    [busy, wait] = useState(false);
  return (
    <div className="login">
      <section>
        <div className="brand">
          <span>
            <GraduationCap />
          </span>
          EduMate
          <LanguageSwitch />
        </div>
        <div className="hero">
          <Landscape />
          <h2>{setup ? t("Bienvenue !") : t("Bon retour !")}</h2>
        </div>
        <h2>
          {setup
            ? t("Créer le compte de direction")
            : recover
              ? t("Récupération de la direction")
              : t("Connexion à votre centre")}
        </h2>
        <p>
          {setup
            ? t("Configurez votre centre pilote avec des données fictives.")
            : recover
              ? t(
                  "Utilisez le code créé dans Compte et appareils. Les autres collaborateurs peuvent contacter la direction.",
                )
              : t("Utilisez votre identifiant personnel.")}
        </p>
        {notice && <p className="green">{t(notice)}</p>}
        <form
          key={String(recover)}
          onSubmit={async (e) => {
            e.preventDefault();
            const d = Object.fromEntries(new FormData(e.target));
            wait(true);
            try {
              const r = await fetch("/api", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  ...d,
                  action: setup ? "setup" : recover ? "recover" : "login",
                }),
              });
              if (!r.ok) return fail(await r.text());
              if (recover) {
                mode(false);
                fail("");
                announce(
                  "Mot de passe modifié. Reconnectez-vous et créez un nouveau code de secours.",
                );
                return;
              }
              sessionStorage.eduToken = (await r.json()).token;
              location.reload();
            } catch {
              fail("Serveur indisponible.");
            } finally {
              wait(false);
            }
          }}
        >
          {setup && (
            <label>
              {t("Nom du centre")}
              <input name="centre" required minLength={2} maxLength={80} />
            </label>
          )}
          {recover ? (
            <>
              <label>
                {t("Identifiant")}
                <input required name="login" autoComplete="username" />
              </label>
              <label>
                {t("Code de secours")}
                <input
                  name="code"
                  type="password"
                  autoComplete="off"
                  required
                />
              </label>
              <label>
                {t("Nouveau mot de passe")}
                <input
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={128}
                  required
                />
              </label>
            </>
          ) : (
            <>
              <Credentials create={setup} />
              <label>
                {t("Nom de cet appareil")}
                <input
                  name="device"
                  maxLength={50}
                  placeholder={t("Ex. Bureau ou téléphone")}
                />
              </label>
            </>
          )}
          {error && <p role="alert">{t(error)}</p>}
          <button className="primary" disabled={busy}>
            {setup
              ? t("Créer le centre")
              : recover
                ? t("Réinitialiser le mot de passe")
                : t("Se connecter")}
          </button>
        </form>
        {!setup && (
          <p>
            <button
              className="link"
              disabled={busy}
              onClick={() => {
                mode(!recover);
                fail("");
                announce("");
              }}
            >
              {recover
                ? t("Retour à la connexion")
                : t("Mot de passe oublié ?")}
            </button>
          </p>
        )}
      </section>
    </div>
  );
}
export function Office({ data, show }) {
  const { t } = useLocale();
  const { staff, activity } = data;
  if (!data.team)
    return (
      <div className="finance resources">
        <section>
          <header>
            <h2>{t("Salles")}</h2>
          </header>
          <RoomList data={data} />
        </section>
      </div>
    );
  if (data.demo) return <Resources data={data} show={show} />;
  return (
    <>
      <Resources data={data} show={show} />
      <div className="actions">
        <button className="primary" onClick={() => show({ action: "staff" })}>
          <UserPlus />
          {t("Collaborateur")}
        </button>
        <button onClick={() => show({ action: "group" })}>
          <CalendarPlus />
          {t("Groupe")}
        </button>
      </div>
      {data.backup && (
        <section className="backupPanel">
          <header>
            <span className="tile c0">
              <HardDrive />
            </span>
            <h2 className="grow">{t("Sauvegardes")}</h2>
            <span className={data.backup.error ? "danger" : "tag done"}>
              {data.backup.error
                ? t("À vérifier")
                : data.backup.running
                  ? t("En cours…")
                  : data.backup.dirty
                    ? t("À actualiser")
                    : t("À jour")}
            </span>
          </header>
          {data.backup.error && <p role="alert">{data.backup.error}</p>}
          <b>
            {data.backup.last
              ? t("Dernière copie") +
                " · " +
                new Date(data.backup.last.time).toLocaleString("fr-FR", {
                  timeZone: "Africa/Casablanca",
                })
              : t("Première sauvegarde en attente")}
          </b>
          <small>
            {data.backup.count} archives · Après modification, contrôle toutes
            les {data.backup.minutes} min et copie à la clôture de caisse.
          </small>
          <details>
            <summary>{t("Récupération et stockage")}</summary>
            <p>
              {t(
                "Conservez une copie de la clé de sauvegarde séparément des fichiers .edu. Sans cette clé, vous ne pourrez pas restaurer les archives.",
              )}
            </p>
            {data.backup.last && (
              <code className="recovery">{data.backup.last.name}</code>
            )}
          </details>
          <button
            disabled={data.backup.running}
            className="link"
            onClick={() => show({ action: "backup" })}
          >
            {t("Sauvegarder maintenant")}
          </button>
        </section>
      )}
      <div className="columns">
        <div>
          <section>
            <header>
              <h2>
                {t("Équipe")} · {staff.length}
              </h2>
            </header>
            {staff.map((s) => (
              <div className="row" key={s.id}>
                <span className="grow">
                  <b>{s.name}</b>
                  <small>
                    {t(s.role)} · @{s.login}
                  </small>
                </span>
                {s.role !== "Direction" && (
                  <button
                    className="link"
                    onClick={() => show({ action: "account", s })}
                  >
                    {t("Accès")}
                  </button>
                )}
                {s.role !== "Direction" && (
                  <button
                    className="link"
                    onClick={() => show({ action: "enable", s })}
                  >
                    {s.enabled ? t("Suspendre") : t("Réactiver")}
                  </button>
                )}
              </div>
            ))}
          </section>
        </div>
        <section>
          <header>
            <h2>{t("Journal du centre")}</h2>
          </header>
          {activity.map((a) => (
            <div className="row" key={a.id}>
              <span className="grow">
                {a.label}
                <small>
                  {a.name} · {dateTime(a.stamp)}
                </small>
              </span>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
const dateTime = (stamp) =>
  new Date(stamp.replace(" ", "T") + "Z").toLocaleString("fr-FR", {
    timeZone: "Africa/Casablanca",
    dateStyle: "short",
    timeStyle: "short",
  });
export const titles = {
  backup: "Sauvegarde du centre",
  account: "Compte et appareils",
  room: "Salle",
  price: "Tarif de la classe",
  group: "Nouvelle classe",
  staff: "Nouveau collaborateur",
  enable: "Accès au centre",
  receipt: "Reçu de paiement",
};
function Recovery({ active }) {
  const { t } = useLocale();
  const [code, set] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  return (
    <details>
      <summary>
        {t("Code de secours")} · {active || code ? t("actif") : t("à créer")}
      </summary>
      {code ? (
        <>
          <p>
            {t(
              "Conservez ce code à usage unique hors de cet appareil. Il ne sera plus affiché à la fermeture.",
            )}
          </p>
          <code className="recovery">{code}</code>
          <button className="primary" onClick={() => set("")}>
            {t("Code sauvegardé")}
          </button>
        </>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const current = form.elements.current.value;
            wait(true);
            fail("");
            try {
              const result = await fetch("/api", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: sessionStorage.eduToken,
                },
                body: JSON.stringify({ action: "issue", current }),
              });
              if (!result.ok) return fail(await result.text());
              set((await result.json()).code);
              form.reset();
            } catch {
              fail("Connexion interrompue. Générez un nouveau code.");
            } finally {
              wait(false);
            }
          }}
        >
          <small>
            {t(
              "Le nouveau code remplacera le précédent. Tout changement de mot de passe annule le code actif.",
            )}
          </small>
          <label>
            {t("Mot de passe de direction")}
            <input
              name="current"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
          <button className="primary" disabled={busy}>
            {t("Créer un code de secours")}
          </button>
          {error && <p role="alert">{error}</p>}
        </form>
      )}
    </details>
  );
}
export function OfficeForm({ m, data, save, busy, show }) {
  const { t } = useLocale();
  const [role, selectRole] = useState("Professeur");
  if (m.action === "group")
    return <ClassForm slot={m.slot} data={data} save={save} busy={busy} />;
  if (["price", "room"].includes(m.action))
    return <ResourceForm m={m} busy={busy} save={save} />;
  if (m.action === "backup")
    return (
      <>
        <p>
          {t(
            "Créer une copie chiffrée de tout le centre et vérifier son intégrité ? Les copies précédentes seront conservées.",
          )}
        </p>
        <button
          disabled={busy || data.backup.running}
          className="primary"
          onClick={() => save({ action: "backup" })}
        >
          {t("Créer une copie")}
        </button>
      </>
    );
  if (m.action === "account") {
    const target = m.s || data.user;
    return (
      <>
        <h3>
          {target.name} · {t(target.role)}
        </h3>
        {target.id === data.user.id && <PairDesktop />}
        {data.devices
          .filter((d) => d.id === target.id)
          .map((d) => (
            <div className="row" key={d.sid}>
              <span className="grow">
                {d.label} {d.paired ? " · QR" : ""}
                <small>{new Date(d.started).toLocaleString("fr-FR")}</small>
              </span>
              {d.current ? (
                <span className="tag">{t("Ici")}</span>
              ) : (
                <button
                  disabled={busy}
                  className="danger"
                  onClick={() => save({ action: "revoke", sid: d.sid })}
                >
                  {t("Déconnecter")}
                </button>
              )}
            </div>
          ))}
        {target.role === "Direction" && <Recovery active={data.hasRecovery} />}
        <details>
          <summary>
            {target.id === data.user.id
              ? "Changer mon mot de passe"
              : "Réinitialiser le mot de passe"}
          </summary>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const d = Object.fromEntries(new FormData(e.target));
              if (d.password !== d.confirm) {
                e.target.elements.confirm.setCustomValidity(
                  "Les mots de passe diffèrent.",
                );
                e.target.reportValidity();
                return;
              }
              save({
                action: "password",
                id: target.id,
                current: d.current,
                password: d.password,
              });
            }}
          >
            <label>
              {t("Votre mot de passe actuel")}
              <input
                required
                type="password"
                name="current"
                autoComplete="current-password"
              />
            </label>
            <label>
              {t("Nouveau mot de passe · 12 caractères minimum")}
              <input
                required
                minLength={12}
                maxLength={128}
                type="password"
                name="password"
                autoComplete="new-password"
              />
            </label>
            <label>
              {t("Confirmer le nouveau mot de passe")}
              <input
                required
                type="password"
                name="confirm"
                autoComplete="new-password"
                onInput={(e) => e.target.setCustomValidity("")}
              />
            </label>
            <small>
              {t("Les autres sessions de ce compte seront déconnectées.")}
            </small>
            <button disabled={busy} className="primary">
              {t("Enregistrer le mot de passe")}
            </button>
          </form>
        </details>
      </>
    );
  }
  const p = m.p && data.payments.find((x) => x.id === m.p.id);
  if (m.action === "receipt") {
    if (!p) return <p>{t("Ce reçu n’est plus dans le mois courant.")}</p>;
    return (
      <>
        <div className="receipt">
          <Letterhead data={data} kind="receipt" id={p.id} />
          <p>
            {t("Reçu n°")} {String(p.id).padStart(4, "0")} · {p.month}
          </p>
          <p>
            {t(p.method)} · {p.day || t("Date non enregistrée")}
          </p>
          {!p.productName && !p.packId && (
            <p>
              {t(p.advance ? "Avance" : "Mensualité")} · {p.month}
            </p>
          )}
          {p.productName && (
            <p>
              {p.productName} · {p.sku} · {p.units} × {p.amount / p.units} DH
            </p>
          )}
          {p.packId && (
            <p>
              {packLabel(p, t)} ·{" "}
              {data.groups.find((g) => g.id === p.packGroup)?.title} ·{" "}
              {data.groups.find((g) => g.id === p.packGroup)?.level}
            </p>
          )}
          {p.stamp && (
            <p>
              {dateTime(p.stamp)} · {p.cashier}
            </p>
          )}
          <div className="row">
            <b className="grow">
              {p.name} · #{p.s}
            </b>
            <strong>{p.amount} DH</strong>
          </div>
          {p.reason && (
            <p role="alert">
              {t("Annulé")} · {p.reason}
            </p>
          )}
        </div>
        <button className="primary" onClick={() => window.print()}>
          <Printer />
          {t("Imprimer")}
        </button>
        <button
          className="link ticketPrint"
          onClick={() => {
            const el = document.querySelector("dialog .receipt");
            el.classList.add("ticket80");
            try {
              window.print();
            } finally {
              el.classList.remove("ticket80");
            }
          }}
        >
          {t("Ticket 80 mm")}
        </button>
        <InvoiceButton p={p} data={data} show={show} />
        {(data.staff || (data.demo && data.team)) &&
          !p.reason &&
          p.day === data.day &&
          !data.closed && (
            <details>
              <summary>{t("Annuler le versement")}</summary>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  save({
                    action: "cancel",
                    id: p.id,
                    reason: e.target.elements.reason.value,
                  });
                }}
              >
                <label>
                  {t("Motif de l’annulation")}
                  <input name="reason" required minLength={2} maxLength={240} />
                </label>
                <button disabled={busy} className="danger">
                  {t("Confirmer l’annulation de")} {p.amount} {t("DH")}
                </button>
              </form>
            </details>
          )}
      </>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const d = Object.fromEntries(new FormData(e.target));
        if (m.s)
          return save({ action: "enable", id: m.s.id, enabled: !m.s.enabled });
        if (d.rate) d.rate = Number(d.rate);
        else delete d.rate;
        d.role = role;
        save({ ...d, action: m.action });
      }}
    >
      {m.s ? (
        <p>
          {m.s.enabled
            ? "Suspendre l’accès et fermer les sessions de"
            : "Rétablir l’accès de"}{" "}
          {m.s.name} ?
        </p>
      ) : (
        <>
          {!m.professor && (
            <label>
              {t("Fonction")}
              <select
                name="role"
                value={role}
                onChange={(e) => selectRole(e.target.value)}
              >
                <option value="Professeur">{t("Professeur")}</option>
                <option value="Secrétariat">{t("Secrétariat")}</option>
              </select>
            </label>
          )}
          {data.demo ? (
            <label>
              {t("Nom complet")}
              <input name="name" required minLength={2} maxLength={80} />
            </label>
          ) : (
            <Credentials create />
          )}
          {role === "Professeur" && (
            <label>
              {t("Tarif horaire en DH")}
              <input
                name="rate"
                type="number"
                min={1}
                max={1000000}
                required={!!m.professor}
              />
              <small>{t("Calculé sur les minutes de cours confirmées.")}</small>
            </label>
          )}
        </>
      )}
      <button className="primary" disabled={busy}>
        {m.s ? "Confirmer" : t("Enregistrer")}
      </button>
    </form>
  );
}
