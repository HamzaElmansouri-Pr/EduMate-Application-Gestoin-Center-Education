import { useLocale } from "./Locale";
import React, { useState } from "react";
import { downloadCsv } from "./csv.mjs";

export const stockTitles = {
  supplier: "Nouveau fournisseur",
  product: "Nouvel article",
  productPrice: "Prix et seuil",
  purchase: "Réception de stock",
  supplierPay: "Régler le fournisseur",
  adjustStock: "Mouvement de stock",
  sale: "Vente à un élève",
};
const money = (x) => x.toLocaleString("fr-FR") + " DH";
const due = (x) => x.qty * x.cost - x.paid;
export function Inventory({ data, director, show }) {
  const { t } = useLocale();
  const [view, select] = useState("Articles"),
    [query, search] = useState(""),
    [low, toggle] = useState(false);
  const { products, suppliers = [], purchases = [], stockMoves = [] } = data;
  const items = new Map(products.map((p) => [p.id, p]));
  const vendors = new Map(suppliers.map((s) => [s.id, s]));
  const debts = new Map();
  for (const x of purchases)
    debts.set(x.supplier, (debts.get(x.supplier) || 0) + due(x));
  const open = (action, props = {}) =>
    show({ action, token: crypto.randomUUID(), day: data.day, ...props });
  const matches = (...values) =>
    values.join(" ").toLowerCase().includes(query.trim().toLowerCase());
  const alerts = products.filter((p) => p.stock <= p.minimum);
  const list =
    view === "Articles"
      ? products.filter(
          (p) =>
            (!low || p.stock <= p.minimum) &&
            matches(p.name, p.sku, p.category),
        )
      : view === "Fournisseurs"
        ? suppliers.filter((s) => matches(s.name, s.phone))
        : view === "Achats"
          ? purchases.filter((x) =>
              matches(
                x.ref,
                vendors.get(x.supplier).name,
                items.get(x.product).name,
                items.get(x.product).sku,
              ),
            )
          : stockMoves.filter((x) =>
              matches(
                x.reason,
                x.day,
                items.get(x.product).name,
                items.get(x.product).sku,
              ),
            );
  return (
    <section className="inventory">
      <header>
        <h2>
          {t("Stock")} · {products.length}
        </h2>
        {director && (
          <button
            className="link"
            onClick={() =>
              downloadCsv("EduMate-stock-" + data.day, [
                [
                  "Référence",
                  "Article",
                  "Catégorie",
                  "Stock",
                  "Seuil",
                  "Prix DH",
                ],
                ...products.map((p) => [
                  p.sku,
                  p.name,
                  p.category,
                  p.stock,
                  p.minimum,
                  p.price,
                ]),
              ])
            }
          >
            {t("Inventaire CSV")}
          </button>
        )}
      </header>
      {director && (
        <>
          <p>
            Solde fournisseurs ·{" "}
            <b>{money(purchases.reduce((n, x) => n + due(x), 0))}</b>
          </p>
          <div className="stockTools">
            <button className="primary" onClick={() => open("product")}>
              {t("+ Article")}
            </button>
            <button onClick={() => open("supplier")}>
              {t("+ Fournisseur")}
            </button>
          </div>
          <div className="stockTools">
            {["Articles", "Fournisseurs", "Achats", "Mouvements"].map((v) => (
              <button
                key={v}
                aria-pressed={view === v}
                onClick={() => {
                  select(v);
                  search("");
                }}
              >
                {t(v)}
              </button>
            ))}
          </div>
        </>
      )}
      <input
        type="search"
        aria-label={t("Rechercher dans le stock")}
        placeholder={t("Rechercher…")}
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      {view === "Achats" && (
        <button
          className="link"
          onClick={() =>
            downloadCsv("EduMate-achats-" + data.day, [
              [
                "Date",
                "Achat",
                "Fournisseur",
                "Facture",
                "Article",
                "Quantité",
                "Coût unitaire DH",
                "Total DH",
                "Payé DH",
                "Reste DH",
              ],
              ...list.map((x) => [
                x.day,
                x.id,
                vendors.get(x.supplier).name,
                x.ref,
                items.get(x.product).sku,
                x.qty,
                x.cost,
                x.qty * x.cost,
                x.paid,
                due(x),
              ]),
            ])
          }
        >
          {t("Achats CSV")}
        </button>
      )}
      {view === "Articles" && (
        <label className="choice">
          <input
            type="checkbox"
            checked={low}
            onChange={(e) => toggle(e.target.checked)}
          />
          {t("Stock faible")} · {alerts.length}
        </label>
      )}
      {!list.length && (
        <p>
          {!products.length && director
            ? t(
                "Créez un article et un fournisseur, puis choisissez Réception sur l’article.",
              )
            : t("Aucun résultat.")}
        </p>
      )}
      {list.map((x) => {
        if (view === "Articles")
          return (
            <div className="stockLine" key={x.id}>
              <b>
                {x.name} · {x.sku}
              </b>
              <small>
                {x.category} · {x.price ? money(x.price) : t("Usage interne")}
              </small>
              <strong className={x.stock <= x.minimum ? "danger" : "green"}>
                {t("Stock")} {x.stock} · {t("seuil")} {x.minimum}
              </strong>
              <div className="stockTools">
                {x.price > 0 && (
                  <button
                    disabled={!x.stock || !!data.closed}
                    onClick={() => open("sale", { p: x })}
                  >
                    {t("Vendre")}
                  </button>
                )}
                {director && (
                  <>
                    <button
                      disabled={!suppliers.length}
                      onClick={() => open("purchase", { p: x })}
                    >
                      {t("Réception")}
                    </button>
                    <button onClick={() => open("adjustStock", { p: x })}>
                      {t("Entrée / sortie")}
                    </button>
                    <button onClick={() => open("productPrice", { p: x })}>
                      {t("Prix et seuil")}
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        if (view === "Fournisseurs")
          return (
            <div className="stockLine" key={x.id}>
              <b>
                {x.name} · {x.phone}
              </b>
              <small>Reste à payer · {money(debts.get(x.id) || 0)}</small>
            </div>
          );
        const p = items.get(x.product);
        if (view === "Achats")
          return (
            <div className="stockLine" key={x.id}>
              <b>
                {vendors.get(x.supplier).name} · {x.ref}
              </b>
              <small>
                #{x.id} · {x.day} · {p.name} · {x.qty} × {money(x.cost)}
              </small>
              <p>
                Payé {money(x.paid)} · Reste {money(due(x))}
              </p>
              {due(x) > 0 && (
                <button
                  className="link"
                  disabled={!!data.closed}
                  onClick={() => open("supplierPay", { order: x, p })}
                >
                  {t("Régler le fournisseur")}
                </button>
              )}
            </div>
          );
        return (
          <div className="stockLine" key={x.id}>
            <b>
              {p.name} ·{" "}
              {x.cancelled ? "Annulé" : (x.qty > 0 ? "+" : "") + x.qty}
            </b>
            <small>
              {x.day} · {x.actor} · {x.reason} {x.cancelled}
            </small>
            {x.payment && (
              <button
                className="link"
                onClick={() =>
                  show({ action: "receipt", p: { id: x.payment } })
                }
              >
                {t("Voir le reçu")}
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}
export function StockForm({ m, data, save, busy }) {
  const { t } = useLocale();
  const { action, p, order } = m;
  const [qty, setQty] = useState(1),
    [cost, setCost] = useState(0),
    [term, search] = useState("");
  const sale = action === "sale",
    purchase = action === "purchase",
    pay = action === "supplierPay",
    adjust = action === "adjustStock";
  const people = data.students.filter(
    (s) =>
      !s.archived &&
      (s.name + " #" + s.id + " " + s.phone)
        .toLowerCase()
        .includes(term.trim().toLowerCase()),
  );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fields = Object.fromEntries(new FormData(e.currentTarget));
        for (const k of [
          "price",
          "minimum",
          "supplier",
          "cost",
          "amount",
          "qty",
          "s",
        ])
          if (k in fields) fields[k] = Number(fields[k]);
        if (sale) {
          fields.amount = p.price * qty;
          fields.revision = people.find((s) => s.id === fields.s)?.revision;
        }
        save({
          ...fields,
          action,
          day: m.day,
          token: m.token,
          product: p?.id,
          previousPrice: action === "productPrice" ? p.price : undefined,
          previousMinimum: action === "productPrice" ? p.minimum : undefined,
          stock: adjust ? p.stock : undefined,
          purchase: order?.id,
          paid: order?.paid,
        });
      }}
    >
      {p && (
        <b>
          {p.name} · {p.sku} · Stock {p.stock}
        </b>
      )}
      {action === "supplier" && (
        <>
          <label>
            {t("Nom du fournisseur")}
            <input name="name" required minLength={2} maxLength={80} />
          </label>
          <label>
            {t("Téléphone")}
            <input name="phone" type="tel" maxLength={25} />
          </label>
        </>
      )}
      {action === "product" && (
        <>
          <label>
            {t("Article")}
            <input name="name" required minLength={2} maxLength={80} />
          </label>
          <label>
            {t("Référence article")}
            <input name="sku" required maxLength={32} />
          </label>
          <label>
            {t("Catégorie")}
            <select name="category">
              {["Livre", "Fourniture", "Équipement", "Autre"].map((x) => (
                <option key={x} value={x}>
                  {t(x)}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {["product", "productPrice"].includes(action) && (
        <>
          <label>
            {t("Prix de vente en DH")}
            <input
              type="number"
              name="price"
              defaultValue={p?.price}
              min={0}
              max={100000000}
              required
            />
          </label>
          <small>0 pour un article réservé à l’usage interne.</small>
          <label>
            {t("Seuil d’alerte")}
            <input
              type="number"
              name="minimum"
              min={0}
              max={1000000}
              defaultValue={p?.minimum ?? 2}
              required
            />
          </label>
        </>
      )}
      {sale && (
        <>
          <label>
            {t("Nom, numéro ou téléphone")}
            <input
              type="search"
              value={term}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <label>
            {t("Élève")}
            <select key={term} name="s" required defaultValue="">
              <option value="">{t("Sélectionner")}</option>
              {people.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · #{s.id}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {purchase && (
        <>
          <label>
            {t("Fournisseur")}
            <select name="supplier" required defaultValue="">
              <option value="">{t("Sélectionner")}</option>
              {data.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Référence facture")}
            <input name="ref" required maxLength={60} />
          </label>
          <label>
            {t("Coût unitaire en DH")}
            <input
              name="cost"
              type="number"
              min={1}
              required
              onChange={(e) => setCost(+e.target.value)}
            />
          </label>
        </>
      )}
      {adjust && (
        <>
          <label>
            {t("Mouvement")}
            <select name="direction">
              <option value="out">{t("Sortie")}</option>
              <option value="in">{t("Entrée")}</option>
            </select>
          </label>
          <label>
            {t("Motif")}
            <input name="reason" required minLength={2} maxLength={200} />
          </label>
          <small>
            Pour inventaire initial, correction ou usage interne. Aucun
            paiement.
          </small>
        </>
      )}
      {(sale || purchase || adjust) && (
        <label>
          {t("Quantité")}
          <input
            type="number"
            name="qty"
            min={1}
            max={sale ? p.stock : 1000000}
            defaultValue={1}
            required
            onChange={(e) => setQty(+e.target.value)}
          />
        </label>
      )}
      {purchase && (
        <p>Total · {money(qty * cost)} · Saisissez 0 pour payer plus tard.</p>
      )}
      {pay && (
        <p>
          {data.suppliers.find((s) => s.id === order.supplier).name} ·{" "}
          {order.ref} · Reste {money(due(order))}
        </p>
      )}
      {(purchase || pay) && (
        <label>
          {t("Montant payé en DH")}
          <input
            type="number"
            name="amount"
            min={pay ? 1 : 0}
            max={pay ? due(order) : data.closed ? 0 : qty * cost}
            defaultValue={pay ? due(order) : 0}
            required
          />
        </label>
      )}
      {(purchase || pay || sale) && (
        <label>
          {t("Mode de paiement")}
          <select name="method">
            {data.methods.map((x) => (
              <option key={x} value={x}>
                {t(x)}
              </option>
            ))}
          </select>
        </label>
      )}
      <button
        disabled={busy || ((sale || pay) && !!data.closed)}
        className="primary"
      >
        {sale
          ? t("Encaisser") + " · " + money(p.price * qty)
          : t("Enregistrer")}
      </button>
    </form>
  );
}
