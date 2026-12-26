import React, { useEffect, useState, useRef } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { LanguageSwitch, useLocale } from "./Locale";

async function request(action, fields = {}, phone = false) {
  const r = await fetch("/api", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(!phone && sessionStorage.eduToken
        ? { Authorization: sessionStorage.eduToken }
        : {}),
    },
    body: JSON.stringify({ action, ...fields }),
    signal: AbortSignal.timeout(7000),
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}
function usePoll(active, callback) {
  useEffect(() => {
    if (!active) return;
    let done = false,
      timer;
    async function tick() {
      try {
        await callback(() => done);
      } finally {
        if (!done) timer = setTimeout(tick, 1400);
      }
    }
    timer = setTimeout(tick, 500);
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, [active]);
}
function errorText(e) {
  return e instanceof TypeError || e.name === "TimeoutError"
    ? "Connexion interrompue. Réessayez."
    : e.message;
}

export function PairDesktop() {
  const { t } = useLocale();
  const [ticket, set] = useState(null),
    [info, update] = useState({}),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const invite = ticket?.invite;
  const approved = useRef(null);
  useEffect(
    () => () => {
      if (invite && approved.current !== invite)
        request("pairCancel", { invite }).catch(() => {});
    },
    [invite],
  );
  usePoll(invite && !info.approved ? invite : null, async (stopped) => {
    try {
      const result = await request("pairStatus", { invite });
      if (!stopped() && approved.current !== invite) update(result);
    } catch (e) {
      if (!stopped()) {
        set(null);
        fail(errorText(e));
      }
    }
  });
  async function run(action, fields, success) {
    wait(true);
    fail("");
    try {
      success(await request(action, fields));
    } catch (e) {
      fail(errorText(e));
    } finally {
      wait(false);
    }
  }
  if (location.protocol !== "https:")
    return (
      <details className="pairBox">
        <summary>{t("Associer mon téléphone")}</summary>
        <p>
          {t(
            "Le pilote local est limité à cet ordinateur. Lancez le pilote mobile HTTPS puis ouvrez son adresse sur cet ordinateur.",
          )}
        </p>
      </details>
    );
  return (
    <div className="pairBox">
      {!ticket ? (
        <button
          className="link"
          disabled={busy}
          onClick={() =>
            run("pairStart", {}, (r) => {
              set(r);
              update({});
            })
          }
        >
          {t("Associer mon téléphone")}
        </button>
      ) : info.approved ? (
        <>
          <p className="green">
            {t(
              "Association autorisée. Vérifiez la connexion sur votre téléphone.",
            )}
          </p>
          <button
            className="link"
            onClick={() => {
              set(null);
              update({});
            }}
          >
            {t("Nouvelle association")}
          </button>
        </>
      ) : (
        <>
          {!info.code ? (
            <>
              <p>
                {t(
                  "Scannez ce QR avec votre téléphone. Il expire dans deux minutes.",
                )}
              </p>
              <QRCodeCanvas
                size={240}
                marginSize={4}
                value={location.origin + "/#pair=" + invite}
              />
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  "pairApprove",
                  {
                    invite,
                    code: info.code,
                    current: e.currentTarget.elements.current.value,
                  },
                  (r) => {
                    approved.current = invite;
                    update(r);
                  },
                );
              }}
            >
              <bdi>{info.label}</bdi>
              <strong className="pairCode" dir="ltr">
                {info.code}
              </strong>
              <p>
                {t(
                  "Autorisez uniquement si ce code apparaît sur votre téléphone. Il aura accès à votre compte.",
                )}
              </p>
              <label>
                {t("Mot de passe actuel")}
                <input
                  required
                  type="password"
                  name="current"
                  autoComplete="current-password"
                />
              </label>
              <button className="primary" disabled={busy}>
                {t("Le code correspond, autoriser")}
              </button>
            </form>
          )}
          <button
            disabled={busy}
            className="link"
            onClick={() => run("pairCancel", { invite }, () => set(null))}
          >
            {t("Annuler l’association")}
          </button>
        </>
      )}
      {error && <p role="alert">{t(error)}</p>}
    </div>
  );
}
export function PairPhone({ invite }) {
  const { t } = useLocale();
  const [ticket, set] = useState(null),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  usePoll(ticket?.claim, async (stopped) => {
    try {
      const result = await request(
        "pairCollect",
        { invite, claim: ticket.claim },
        true,
      );
      if (stopped()) return;
      if (result.token) {
        sessionStorage.eduToken = result.token;
        location.replace("/");
        return;
      }
      fail("");
    } catch (e) {
      if (!stopped()) {
        fail(errorText(e));
        if (!(e instanceof TypeError) && e.name !== "TimeoutError") set(null);
      }
    }
  });
  return (
    <div className="login">
      <section>
        <div className="brand">
          EduMate <LanguageSwitch />
        </div>
        <h2>{t("Associer mon téléphone")}</h2>
        <small>{location.host}</small>
        {sessionStorage.eduToken ? (
          <p>
            {t(
              "Déconnectez le compte ouvert sur cet appareil avant de scanner le QR.",
            )}
          </p>
        ) : ticket ? (
          <>
            <strong className="pairCode" dir="ltr">
              {ticket.code}
            </strong>
            <p>
              {t(
                "Comparez le code et confirmez sur votre ordinateur. Gardez cette page ouverte.",
              )}
            </p>
          </>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              wait(true);
              fail("");
              try {
                set(
                  await request(
                    "pairClaim",
                    { invite, device: e.currentTarget.elements.device.value },
                    true,
                  ),
                );
              } catch (e) {
                fail(errorText(e));
              } finally {
                wait(false);
              }
            }}
          >
            <label>
              {t("Nom du téléphone")}
              <input name="device" minLength={2} maxLength={50} required />
            </label>
            <button className="primary" disabled={busy}>
              {t("Demander l’accès")}
            </button>
          </form>
        )}
        {error && <p role="alert">{t(error)}</p>}
        <button className="link" onClick={() => location.replace("/")}>
          {t("Retour à la connexion")}
        </button>
      </section>
    </div>
  );
}
