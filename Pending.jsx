import { useLocale } from "./Locale";
import React, { useState, useEffect } from "react";
const prefix = "edu:roll:";
const refresh = () => window.dispatchEvent(new Event("eduqueue"));
const key = (body) => prefix + body.scope + ":" + body.token;
export function enqueue(body) {
  localStorage.setItem(key(body), JSON.stringify({ body }));
  refresh();
}
export function remove(body) {
  localStorage.removeItem(key(body));
  refresh();
}
export function usePending(scope, url, auth, busy, set, notify, lost) {
  const [entries, list] = useState([]);
  useEffect(() => {
    if (!scope) {
      list([]);
      return;
    }
    let active = true,
      running = false;
    function read() {
      const values = [];
      for (const k of Object.keys(localStorage)) {
        if (!k.startsWith(prefix + scope + ":")) continue;
        try {
          const e = JSON.parse(localStorage.getItem(k));
          if (e.body.scope === scope && key(e.body) === k) values.push(e);
        } catch {}
      }
      if (active) list(values);
      return values;
    }
    async function sync() {
      if (!active || running || busy) return;
      running = true;
      try {
        for (const { body, error } of read()) {
          if (error || !active || body.action !== "roll") continue;
          const response = await fetch(url, {
            method: "POST",
            headers: { ...auth(), "Content-Type": "application/json" },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(8000),
          });
          if (!active || response.status === 401) return;
          if (response.ok) {
            const fresh = await response.json();
            if (!active || fresh.scope !== scope) return;
            set(fresh);
            remove(body);
            lost(false);
            notify("Appel synchronisé");
          } else if (response.status === 400) {
            const message = await response.text();
            const latest = await fetch(url, {
              headers: auth(),
              signal: AbortSignal.timeout(8000),
            });
            if (!active || !latest.ok) return;
            const snapshot = await latest.json();
            if (!active || snapshot.scope !== scope) return;
            set(snapshot);
            lost(false);
            if (localStorage.getItem(key(body)))
              localStorage.setItem(
                key(body),
                JSON.stringify({ body, error: message }),
              );
            read();
          }
        }
      } catch {
        if (active) lost(true);
      } finally {
        running = false;
      }
    }
    read();
    sync();
    const timer = setInterval(sync, 4000);
    window.addEventListener("online", sync);
    window.addEventListener("storage", read);
    window.addEventListener("eduqueue", read);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("online", sync);
      window.removeEventListener("storage", read);
      window.removeEventListener("eduqueue", read);
    };
  }, [scope, url, busy]);
  return entries.filter((e) => e.body.scope === scope);
}
export function Pending({ entries, data, show }) {
  const { t } = useLocale();
  return entries.map(({ body, error }) => {
    const group = data.groups.find((g) => g.id === body.g);
    return (
      <section className="queued" key={body.token}>
        <div className="row">
          <span className="grow">
            <b>
              {group?.title || "Groupe #" + body.g} · {body.day}
            </b>
            <small>{t(error) || t("Appel en attente de connexion")}</small>
          </span>
          {error && (
            <button
              className="link"
              onClick={() => show({ action: "review", body })}
            >
              {t("Comparer")}
            </button>
          )}
        </div>
      </section>
    );
  });
}
export function Review({ data, m, show, save, busy }) {
  const { t } = useLocale();
  const { body } = m,
    g = data.groups.find((x) => x.id === body.g);
  const rows = data.students.filter(
    (s) => !s.archived && s.ids.includes(body.g),
  );
  const current = g && data.day === body.day;
  const canMerge =
    current &&
    rows.length &&
    rows.every((s) => body.marks[s.id]) &&
    rows.length === Object.keys(body.marks).length;
  const version = g?.version;
  const [confirm, ask] = useState(false);
  const labels = { P: t("Présent"), A: t("Absent"), R: t("Retard") };
  return (
    <>
      <p>
        {t("Appel local du")} {body.day} · {t("groupe")} #{body.g}
      </p>
      <div className="scroll">
        {Object.entries(body.marks).map(([id, status]) => (
          <div className="row" key={id}>
            <span className="grow">
              {rows.find((s) => s.id === Number(id))?.name || "#" + id}
            </span>
            <span>
              {t("Local")} · {labels[status]}
              <small>
                {t("Centre")} · {current ? labels[g.marks[id]] || "—" : "—"}
              </small>
            </span>
          </div>
        ))}
      </div>
      {canMerge && version > body.version ? (
        <button
          disabled={busy}
          className="primary"
          onClick={() => save({ ...body, token: crypto.randomUUID(), version })}
        >
          {t("Remplacer l’appel du centre")}
        </button>
      ) : (
        <p>
          {t(
            "La date, la liste ou la version a changé. Vérifiez les données avec le secrétariat.",
          )}
        </p>
      )}
      <button
        className="danger"
        disabled={busy}
        onClick={() => {
          if (!confirm) return ask(true);
          remove(body);
          show(null);
        }}
      >
        {confirm
          ? t("Confirmer la suppression locale")
          : t("Abandonner ma copie locale")}
      </button>
    </>
  );
}
