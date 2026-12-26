import { validate as check } from "./staff.mjs";

const valid = (v, min = 1, max = 100000000) =>
  Number.isSafeInteger(v) && v >= min && v <= max;
const label = (v, min = 2, max = 80) =>
  typeof v === "string" && v.trim().length >= min && v.length <= max;
export const inventoryActions = [
  "supplier",
  "product",
  "productPrice",
  "purchase",
  "supplierPay",
  "adjustStock",
  "sale",
];

export function inventory(db, all, run, accounts, record) {
  db.exec(`
 CREATE TABLE IF NOT EXISTS suppliers(id INTEGER PRIMARY KEY,name TEXT,phone TEXT);
 CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY,sku TEXT UNIQUE,name TEXT,category TEXT,price INTEGER,minimum INTEGER);
 CREATE TABLE IF NOT EXISTS purchases(id INTEGER PRIMARY KEY,supplier INTEGER REFERENCES suppliers,ref TEXT,product INTEGER REFERENCES products,qty INTEGER,cost INTEGER,day TEXT,UNIQUE(supplier,ref,product));
 CREATE TABLE IF NOT EXISTS supplier_payments(expense INTEGER PRIMARY KEY REFERENCES expenses,purchase INTEGER REFERENCES purchases);
 CREATE TABLE IF NOT EXISTS stock_moves(id INTEGER PRIMARY KEY,product INTEGER REFERENCES products,qty INTEGER,day TEXT,actor TEXT,reason TEXT,purchase INTEGER UNIQUE REFERENCES purchases,payment INTEGER UNIQUE REFERENCES payments);
 CREATE TABLE IF NOT EXISTS stock_requests(token TEXT PRIMARY KEY,payload TEXT);
 `);
  function read(director) {
    const products =
      all(`SELECT p.*,coalesce(sum(CASE WHEN c.payment IS NULL THEN m.qty ELSE 0 END),0) stock
 FROM products p LEFT JOIN stock_moves m ON m.product=p.id LEFT JOIN cancellations c ON c.payment=m.payment GROUP BY p.id ORDER BY p.name`);
    if (!director) return { products };
    const suppliers = all("SELECT * FROM suppliers ORDER BY name");
    const purchases = all(
      `SELECT b.*,coalesce(sum(CASE WHEN v.expense IS NULL THEN e.amount ELSE 0 END),0) paid FROM purchases b LEFT JOIN supplier_payments l ON l.purchase=b.id LEFT JOIN expenses e ON e.id=l.expense LEFT JOIN expense_voids v ON v.expense=e.id GROUP BY b.id ORDER BY b.id DESC`,
    );
    const stockMoves = all(
      "SELECT m.*,c.reason cancelled FROM stock_moves m LEFT JOIN cancellations c ON c.payment=m.payment ORDER BY m.id DESC",
    );
    return { products, suppliers, purchases, stockMoves };
  }
  function save(u, b, data) {
    const { day, products, methods } = data;
    check(
      u.role === "Direction" ||
        (u.role === "Secrétariat" && b.action === "sale"),
      "Accès refusé.",
    );
    check(label(b.token, 10, 128));
    const payload = JSON.stringify([
      u.id ?? u.role,
      Object.keys(b)
        .sort()
        .map((k) => [k, b[k]]),
    ]);
    const previous = all(
      "SELECT payload FROM stock_requests WHERE token=?",
      b.token,
    )[0];
    if (previous) {
      check(
        previous.payload === payload,
        "Opération différente déjà enregistrée.",
      );
      return;
    }
    run("INSERT INTO stock_requests VALUES(?,?)", b.token, payload);
    const actor = u.name || u.role;
    function log(note) {
      if (u.id) record(u.id, note);
    }
    if (b.action === "supplier") {
      check(
        label(b.name) &&
          label(b.phone, 0, 25) &&
          !data.suppliers.some(
            (s) => s.name.toLowerCase() === b.name.trim().toLowerCase(),
          ),
        "Nom fournisseur invalide ou déjà utilisé.",
      );
      run(
        "INSERT INTO suppliers(name,phone) VALUES(?,?)",
        b.name.trim(),
        b.phone.trim(),
      );
      return log("Fournisseur · " + b.name.trim());
    }
    if (b.action === "product") {
      check(
        label(b.name) &&
          label(b.sku, 1, 32) &&
          ["Livre", "Fourniture", "Équipement", "Autre"].includes(b.category) &&
          valid(b.price, 0) &&
          valid(b.minimum, 0, 1000000),
        "Vérifiez la fiche article.",
      );
      const sku = b.sku.trim().toUpperCase();
      check(!products.some((x) => x.sku === sku), "Référence déjà utilisée.");
      run(
        "INSERT INTO products(sku,name,category,price,minimum) VALUES(?,?,?,?,?)",
        sku,
        b.name.trim(),
        b.category,
        b.price,
        b.minimum,
      );
      return log("Article · " + sku);
    }
    function settle(id, supplier, ref, remaining) {
      check(
        valid(b.amount) && b.amount <= remaining && methods.includes(b.method),
        "Vérifiez le montant et le mode de règlement.",
      );
      check(
        !all("SELECT 1 FROM expenses WHERE token=?", b.token).length,
        "Référence de paiement déjà utilisée.",
      );
      accounts.save(
        u,
        {
          day,
          action: "expense",
          category: "Achats de stock",
          label: ("Achat #" + id + " · " + supplier.name + " · " + ref).slice(
            0,
            200,
          ),
          method: b.method,
          token: b.token,
          amount: b.amount,
        },
        data,
        null,
        true,
      );
      run(
        "INSERT INTO supplier_payments SELECT id,? FROM expenses WHERE token=?",
        id,
        b.token,
      );
    }
    if (b.action === "supplierPay") {
      const order = data.purchases.find((x) => x.id === b.purchase);
      check(order && order.paid === b.paid, "Solde modifié. Rouvrez l’achat.");
      return settle(
        order.id,
        data.suppliers.find((x) => x.id === order.supplier),
        order.ref,
        order.qty * order.cost - order.paid,
      );
    }
    const p = products.find((x) => x.id === b.product);
    if (b.action === "productPrice") {
      check(
        p &&
          p.price === b.previousPrice &&
          p.minimum === b.previousMinimum &&
          valid(b.price, 0) &&
          valid(b.minimum, 0, 1000000),
        "Prix ou seuil modifié. Vérifiez l’article.",
      );
      run(
        "UPDATE products SET price=?,minimum=? WHERE id=?",
        b.price,
        b.minimum,
        p.id,
      );
      return log(p.sku + " · " + b.price + " DH · seuil " + b.minimum);
    }
    check(p && valid(b.qty, 1, 1000000), "Article ou quantité invalide.");
    function move(qty, reason, purchase = null, payment = null) {
      check(p.stock + qty >= 0, "Stock insuffisant.");
      run(
        "INSERT INTO stock_moves(product,qty,day,actor,reason,purchase,payment) VALUES(?,?,?,?,?,?,?)",
        p.id,
        qty,
        day,
        actor,
        reason,
        purchase,
        payment,
      );
      log(p.sku + " · " + qty + " · " + reason);
    }
    if (b.action === "adjustStock") {
      check(
        label(b.reason, 2, 200) &&
          ["in", "out"].includes(b.direction) &&
          p.stock === b.stock,
        "Stock modifié ou motif manquant.",
      );
      return move(b.direction === "in" ? b.qty : -b.qty, b.reason.trim());
    }
    if (b.action === "purchase") {
      const supplier = data.suppliers.find((x) => x.id === b.supplier);
      check(
        supplier &&
          label(b.ref, 1, 60) &&
          valid(b.cost) &&
          valid(b.cost * b.qty) &&
          valid(b.amount, 0),
        "Vérifiez la référence et les montants.",
      );
      const ref = b.ref.trim().toUpperCase();
      check(
        !data.purchases.some(
          (x) =>
            x.supplier === supplier.id && x.ref === ref && x.product === p.id,
        ),
        "Article déjà reçu pour cette facture.",
      );
      const id = run(
        "INSERT INTO purchases(supplier,ref,product,qty,cost,day) VALUES(?,?,?,?,?,?)",
        supplier.id,
        ref,
        p.id,
        b.qty,
        b.cost,
        day,
      ).lastInsertRowid;
      move(b.qty, "Achat #" + id + " · " + ref, id);
      if (b.amount) settle(id, supplier, ref, b.qty * b.cost);
      return;
    }
    const student = data.students.find((x) => x.id === b.s && !x.archived);
    check(
      student &&
        student.revision === b.revision &&
        methods.includes(b.method) &&
        !data.closed &&
        valid(p.price * b.qty) &&
        p.price * b.qty === b.amount,
      "Vérifiez l’élève, le prix et la caisse.",
    );
    check(
      !all("SELECT 1 FROM payments WHERE token=?", b.token).length,
      "Référence de reçu déjà utilisée.",
    );
    const id = run(
      "INSERT INTO payments(s,amount,month,token) VALUES(?,?,?,?)",
      student.id,
      b.amount,
      day.slice(0, 7),
      b.token,
    ).lastInsertRowid;
    run("INSERT INTO tender VALUES(?,?,?,?)", id, day, b.method, student.name);
    run("INSERT INTO collections(payment,actor) VALUES(?,?)", id, u.id ?? null);
    move(-b.qty, "Vente · reçu #" + id, null, id);
  }
  return { read, save };
}
