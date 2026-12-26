import { currentRoster } from "./business-day.mjs";
import { useLocale, LanguageSwitch } from "./Locale";
import React, { useState, useEffect } from "react";
import { CloudDownload, LockKeyhole } from "lucide-react";
import { schedule } from "./calendar.mjs";
import { enqueue } from "./Pending";

const slot = "edu:attendance:v1";
const bytes = new TextEncoder();
function cached() {
  try {
    const item = JSON.parse(localStorage.getItem(slot));
    if (currentRoster(item)) return item;
    if (item) localStorage.removeItem(slot);
  } catch {}
  return null;
}
export function forget(scope) {
  if (!scope || cached()?.scope === scope) localStorage.removeItem(slot);
}
export function reconcile(data) {
  const item = cached();
  if (
    item &&
    (data.scope !== item.scope ||
      data.user?.sid !== item.sid ||
      data.day !== item.day)
  )
    forget();
}
async function secret(pass, salt) {
  const key = await crypto.subtle.importKey(
    "raw",
    bytes.encode(pass),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600000 },
    key,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
async function prepare(data, pass) {
  if (!navigator.serviceWorker || !crypto.subtle) throw Error();
  const registration = await navigator.serviceWorker.register("/worker.js", {
    updateViaCache: "none",
  });
  await Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, reject) => setTimeout(reject, 15000)),
  ]);
  if (!registration.active) throw Error();
  const groups = schedule(data.groups, data.day, data.closures).map(
    ({ id, time, title, level, room, version, marks }) => ({
      id,
      time,
      title,
      level,
      room,
      version,
      marks,
      list: data.students
        .filter((s) => s.ids.includes(id))
        .map(({ id, name }) => ({ id, name })),
    }),
  );
  const item = {
    scope: data.scope,
    day: data.day,
    sid: data.user.sid,
    expires: data.user.expires,
    startsAt: data.attendanceWindow?.startsAt,
    endsAt: data.attendanceWindow?.endsAt,
  };
  if (!currentRoster(item) || !groups.length) throw Error();
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await secret(pass, salt),
    bytes.encode(JSON.stringify({ ...item, groups })),
  );
  localStorage.setItem(
    slot,
    JSON.stringify({
      ...item,
      salt: [...salt],
      iv: [...iv],
      cipher: [...new Uint8Array(cipher)],
    }),
  );
}
export function Prepare({ data }) {
  const { t } = useLocale();
  const [open, toggle] = useState(false),
    [saved, set] = useState(() => !!cached()),
    [busy, wait] = useState(false),
    [message, info] = useState("");
  return (
    <section className="prepare">
      <button className="row" onClick={() => toggle(!open)}>
        <CloudDownload />
        <span className="grow">
          {saved
            ? t("Appel hors connexion préparé")
            : t("Préparer l’appel hors connexion")}
          <small>
            {saved
              ? t("Copie du jour · actualiser ou retirer")
              : t("Télécharger les listes du jour sur cet appareil")}
          </small>
        </span>
      </button>
      {open && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const pass = e.target.elements.pass.value;
            wait(true);
            try {
              await prepare(data, pass);
              set(true);
              toggle(false);
              info("");
            } catch {
              info(
                "Préparation impossible. Vérifiez la connexion, la date et le stockage du navigateur.",
              );
            } finally {
              wait(false);
            }
          }}
        >
          <small>
            {t(
              "Sur un appareil personnel uniquement. Créez une phrase distincte du mot de passe du centre. La copie expire à la fin de la session ou à minuit.",
            )}
          </small>
          <label>
            {t("Phrase hors connexion")}
            <input
              name="pass"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              placeholder={t("12 caractères minimum")}
              required
            />
          </label>
          {message && <small role="alert">{t(message)}</small>}
          <button disabled={busy} className="primary">
            {busy ? t("Préparation…") : t("Télécharger pour aujourd’hui")}
          </button>
          {saved && (
            <button
              type="button"
              className="danger"
              disabled={busy}
              onClick={() => {
                forget();
                set(false);
                toggle(false);
              }}
            >
              {t("Retirer les listes")}
            </button>
          )}
        </form>
      )}
    </section>
  );
}
export function Offline({ Roll }) {
  const { t } = useLocale();
  const [snapshot, set] = useState(null),
    [lesson, choose] = useState(null),
    [message, info] = useState(""),
    [busy, wait] = useState(false);
  const item = cached();
  useEffect(() => {
    const timer = setInterval(() => {
      if (!cached() || cached()?.sid !== snapshot?.sid) {
        set(null);
        choose(null);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [snapshot?.sid]);
  const valid = currentRoster(snapshot) && item && snapshot.sid === item.sid;
  const pending = (id) =>
    Object.keys(localStorage).some((k) => {
      if (!k.startsWith("edu:roll:" + item.scope + ":")) return false;
      try {
        const body = JSON.parse(localStorage.getItem(k))?.body;
        return body?.g === id && body.day === item.day;
      } catch {
        return false;
      }
    });
  return (
    <div className="login">
      <section>
        <div className="brand">
          <span>
            <LockKeyhole />
          </span>
          EduMate
          <LanguageSwitch />
        </div>
        <h2>{t("Appel hors connexion")}</h2>
        {!item ? (
          <p>
            {t(
              "Aucune liste disponible. Reconnectez-vous pour préparer les cours du jour.",
            )}
          </p>
        ) : !valid ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              wait(true);
              try {
                const key = await secret(
                  e.target.elements.pass.value,
                  new Uint8Array(item.salt),
                );
                const plain = await crypto.subtle.decrypt(
                  { name: "AES-GCM", iv: new Uint8Array(item.iv) },
                  key,
                  new Uint8Array(item.cipher),
                );
                const result = JSON.parse(new TextDecoder().decode(plain));
                if (
                  ![
                    "scope",
                    "sid",
                    "expires",
                    "day",
                    "startsAt",
                    "endsAt",
                  ].every((k) => result[k] === item[k]) ||
                  !currentRoster(result) ||
                  cached()?.sid !== result.sid
                )
                  throw Error();
                set(result);
                info("");
              } catch {
                info("Phrase incorrecte ou copie expirée.");
              } finally {
                wait(false);
              }
            }}
          >
            <label>
              {t("Phrase hors connexion")}
              <input required name="pass" type="password" autoComplete="off" />
            </label>
            <button disabled={busy} className="primary">
              {t("Ouvrir les listes")}
            </button>
          </form>
        ) : lesson ? (
          <>
            <button className="link" onClick={() => choose(null)}>
              {t("← Mes cours")}
            </button>
            <h3>{lesson.g.title}</h3>
            <Roll
              m={lesson}
              busy={busy}
              save={(body) => {
                try {
                  if (cached()?.sid !== snapshot.sid) throw Error();
                  if (!pending(body.g))
                    enqueue({
                      ...body,
                      scope: snapshot.scope,
                      token: crypto.randomUUID(),
                    });
                  localStorage.removeItem(lesson.key);
                  choose(null);
                  info("Appel conservé sur cet appareil");
                } catch {
                  info(
                    "Enregistrement impossible. Vérifiez la validité de la copie et le stockage.",
                  );
                }
              }}
            />
          </>
        ) : (
          <>
            <p>
              {snapshot.day} ·{" "}
              {t("Reconnectez le même compte pour synchroniser.")}
            </p>
            {snapshot.groups.map((g) => (
              <button
                key={g.id}
                className="row"
                disabled={!g.list.length || pending(g.id)}
                onClick={() => {
                  const key =
                    snapshot.scope +
                    "-roll-" +
                    snapshot.day +
                    "-" +
                    g.id +
                    "-" +
                    g.version;
                  const marks =
                    JSON.parse(localStorage.getItem(key) || "null") || g.marks;
                  choose({
                    key,
                    g,
                    list: g.list,
                    day: snapshot.day,
                    marks: Object.fromEntries(
                      g.list
                        .filter((s) => marks[s.id])
                        .map((s) => [s.id, marks[s.id]]),
                    ),
                  });
                  info("");
                }}
              >
                <span className="grow">
                  {g.title} · {g.level}
                  <small>
                    {g.time} · {t("Salle")} {g.room}
                  </small>
                </span>
                {pending(g.id) ? t("En attente") : t("Faire l’appel")}
              </button>
            ))}
            <button
              className="link"
              onClick={() => {
                set(null);
                info("");
              }}
            >
              {t("Verrouiller")}
            </button>
          </>
        )}
        {message && <p role="alert">{t(message)}</p>}
        <p>
          <button className="link" onClick={() => location.reload()}>
            {t("Réessayer la connexion")}
          </button>
        </p>
      </section>
    </div>
  );
}
