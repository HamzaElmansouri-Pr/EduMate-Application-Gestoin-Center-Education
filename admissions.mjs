export const sources = [
  "Sur place",
  "WhatsApp",
  "Facebook",
  "Instagram",
  "Recommandation",
  "Autre",
];
export const stages = [
  "Nouveau",
  "Contacté",
  "Test de niveau",
  "Séance d’essai",
  "Liste d’attente",
  "Sans suite",
];
export const dueToday = (l, day) =>
  !l.student && l.stage !== "Sans suite" && l.follow && l.follow <= day;

export const lossReasons = [
  "Tarif",
  "Horaires",
  "Distance",
  "Classe complète",
  "Sans réponse",
  "Autre",
];
export function mobile(value) {
  const digits = value.replace(/\s/g, "").replace(/^(?:\+212|00212|212)/, "0");
  return /^0[67]\d{8}$/.test(digits) ? "212" + digits.slice(1) : null;
}

// A cohort is defined by first enquiry, not the month of the payment.
export function campaignReport(leads, payments, month = "") {
  const receipts = new Map(),
    campaigns = new Map(),
    losses = new Map();
  for (const p of payments)
    if (!p.reason && !p.productName && p.s)
      receipts.set(p.s, (receipts.get(p.s) || 0) + p.amount);
  for (const l of leads) {
    if (month && !l.created?.startsWith(month + "-")) continue;
    const key = JSON.stringify([
      l.source,
      l.campaign?.trim().toLowerCase() || "",
    ]);
    if (!campaigns.has(key))
      campaigns.set(key, {
        source: l.source,
        campaign: l.campaign || "",
        total: 0,
        enrolled: 0,
        paid: 0,
        lost: 0,
        amount: 0,
      });
    const r = campaigns.get(key);
    r.total++;
    if (l.student) {
      r.enrolled++;
      const sum = receipts.get(l.student) || 0;
      if (sum > 0) r.paid++;
      r.amount += sum;
    } else if (l.stage === "Sans suite") {
      r.lost++;
      const reason = l.lossReason || "Non précisé";
      losses.set(reason, (losses.get(reason) || 0) + 1);
    }
  }
  return {
    campaigns: [...campaigns.values()].sort(
      (a, b) => b.enrolled - a.enrolled || b.total - a.total,
    ),
    losses: [...losses].sort((a, b) => b[1] - a[1]),
  };
}
