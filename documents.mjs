import { validate as check } from "./staff.mjs";
import {
  identityFields,
  invoiceSource,
  agreementSource,
  docNumber,
} from "./document-data.mjs";

const field = (v, min = 0, max = 180) => {
  check(
    typeof v === "string" && v.trim().length >= min && v.length <= max,
    "Champ manquant ou trop long.",
  );
  return v.trim();
};
function ice(v) {
  const value = field(v);
  check(!value || /^\d{15}$/.test(value), "ICE attendu sur 15 chiffres.");
  return value;
}
export function paperwork(db, all, run, record) {
  db.exec(`
 CREATE TABLE IF NOT EXISTS identities(id INTEGER PRIMARY KEY,receipt INTEGER,certificate INTEGER,details TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS issued_docs(id INTEGER PRIMARY KEY,kind TEXT,num INTEGER,source TEXT,edition INTEGER REFERENCES identities,day TEXT,actor TEXT,details TEXT,UNIQUE(kind,num),UNIQUE(kind,source));
 `);
  function read() {
    const identities = all("SELECT * FROM identities ORDER BY id DESC").map(
      ({ details, ...row }) => ({ ...row, ...JSON.parse(details) }),
    );
    const issued = all("SELECT * FROM issued_docs ORDER BY id DESC").map(
      ({ details, ...row }) => ({ ...row, ...JSON.parse(details) }),
    );
    return { identities, issued };
  }
  function save(u, b, data) {
    const director = u.role === "Direction";
    check(
      director || (b.action === "agreement" && u.role === "Secrétariat"),
      "Accès réservé à la direction.",
    );
    const current = data.identities[0];
    check(
      (current?.id ?? 0) === b.edition,
      "Identité modifiée. Rouvrez le formulaire.",
    );
    const log = (label) => {
      if (u.id) record(u.id, label);
    };
    if (b.action === "identity") {
      const fields = {};
      for (const k of Object.keys(identityFields))
        fields[k] = field(
          b[k] ?? "",
          ["legal", "address"].includes(k) ? 2 : 0,
          k === "terms" ? 2500 : 180,
        );
      fields.ice = ice(fields.ice);
      const logo = field(b.logo ?? "", 0, 65000);
      check(
        !logo ||
          /^data:image\/(png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/)[A-Za-z0-9+/]+={0,2}$/.test(
            logo,
          ),
        "Logo invalide.",
      );
      run(
        "INSERT INTO identities(receipt,certificate,details) SELECT coalesce((SELECT max(id) FROM payments),0),coalesce((SELECT max(id) FROM progress_log),0),?",
        JSON.stringify({ ...fields, logo }),
      );
      log("Identité documentaire · " + fields.legal);
      return;
    }
    check(
      current && b.confirm === true,
      "Vérifiez le document et les coordonnées du centre.",
    );
    const invoice = b.action === "invoice";
    const info = invoice
      ? invoiceSource(data, b.ref)
      : agreementSource(data, b.ref);
    check(
      info && JSON.stringify(info) === b.snapshot,
      "Données modifiées ou document indisponible. Rouvrez la fiche.",
    );
    let key;
    if (invoice) {
      check(
        current.ice && current.fiscal && current.tp,
        "Complétez ICE, IF et taxe professionnelle dans l’identité du centre.",
      );
      key = info.source;
      check(
        !data.issued.some((x) => x.kind === "invoice" && x.source === key),
        "Facture déjà émise.",
      );
      info.buyer = field(b.buyer, 2);
      info.address = field(b.address, 2);
      info.ice = ice(b.ice ?? "");
      info.reference = field(b.reference ?? "");
      check(
        Number.isSafeInteger(b.vat) && b.vat >= 0 && b.vat < info.amount * 100,
        "Vérifiez la TVA incluse.",
      );
      info.vat = b.vat;
      info.tax = field(b.tax, 2);
    } else {
      check(
        current.terms,
        "Ajoutez les conditions d’inscription dans l’identité du centre.",
      );
      key = JSON.stringify([info.s, info.revision, current.id, info.courses]);
      check(
        !data.issued.some((x) => x.kind === "agreement" && x.source === key),
        "Contrat déjà émis. Consultez les documents.",
      );
    }
    const num = all(
      "SELECT coalesce(max(num),0)+1 n FROM issued_docs WHERE kind=?",
      b.action,
    )[0].n;
    const id = run(
      "INSERT INTO issued_docs(kind,num,source,edition,day,actor,details) VALUES(?,?,?,?,?,?,?)",
      b.action,
      num,
      key,
      current.id,
      data.day,
      u.name || u.role,
      JSON.stringify(info),
    ).lastInsertRowid;
    log("Émission · " + docNumber({ kind: b.action, num }) + " · #" + info.s);
    return id;
  }
  function publicBrand() {
    const row = all(
      "SELECT details FROM identities ORDER BY id DESC LIMIT 1",
    )[0];
    if (!row) return null;
    const { legal, logo } = JSON.parse(row.details);
    return { legal, logo };
  }
  return { read, save, publicBrand };
}
