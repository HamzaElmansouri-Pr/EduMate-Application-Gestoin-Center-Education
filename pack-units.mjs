// Hour bundles are stored and reconciled in integer minutes.
export function packAmount(unit, value, t = (x) => x) {
  if (unit !== "minute") return value + " " + t("séances");
  const n = Math.abs(value);
  return (
    (value < 0 ? "−" : "") +
    Math.floor(n / 60) +
    " " +
    t("h") +
    (n % 60 ? " " + String(n % 60).padStart(2, "0") + " " + t("min") : "")
  );
}
export const remainingLessons = (a) =>
  a.unit === "minute" ? a.left / a.duration : a.left;
export const packLabel = (p, t = (x) => x) =>
  p.unit === "minute"
    ? t("Pack horaire") + " · " + packAmount(p.unit, p.quantity, t)
    : t("Pack de séances") + " × " + p.quantity;
