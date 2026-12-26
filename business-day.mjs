import { addDays } from "./calendar.mjs";

const calendar = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Africa/Casablanca",
});
export const businessDay = (instant = Date.now()) => calendar.format(instant);

// Resolve calendar boundaries on the server. Devices may have different zone
// database versions, and a local day need not be exactly 24 hours long.
function startOf(day) {
  const noon = Date.parse(day + "T12:00:00Z");
  let left = noon - 86400000,
    right = noon;
  while (left < right) {
    const mid = Math.floor((left + right) / 2);
    if (businessDay(mid) < day) left = mid + 1;
    else right = mid;
  }
  return left;
}
let last;
export function attendanceWindow(day) {
  if (last?.day !== day)
    last = { day, startsAt: startOf(day), endsAt: startOf(addDays(day, 1)) };
  return last;
}
export function currentRoster(item, now = Date.now()) {
  if (!item || !(now < item.expires)) return false;
  // Existing same-day downloads used the browser's local calendar.
  if (item.startsAt === undefined && item.endsAt === undefined)
    return item.day === businessDay(now);
  return item.startsAt <= now && now < item.endsAt;
}
