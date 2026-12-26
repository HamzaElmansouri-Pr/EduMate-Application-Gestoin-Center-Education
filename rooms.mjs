import { roomKey } from "./calendar.mjs";
import { validate as check } from "./staff.mjs";
export function rooms(db, all, run) {
  db.exec(`CREATE TABLE IF NOT EXISTS rooms(
 code TEXT PRIMARY KEY, name TEXT NOT NULL, capacity INTEGER NOT NULL,
 enabled INTEGER NOT NULL DEFAULT 1, revision INTEGER NOT NULL DEFAULT 0)`);
  // Existing installations used free text. Include one-off moves as well as weekly bookings.
  const assignments =
    all(`SELECT room,capacity FROM classes JOIN timetable ON g=id
 UNION ALL SELECT room,capacity FROM changes JOIN timetable USING(g) WHERE room IS NOT NULL`);
  const existing = new Set(all("SELECT code FROM rooms").map((r) => r.code));
  for (const { room, capacity } of assignments) {
    const code = roomKey(room);
    if (!existing.has(code))
      run(
        "INSERT INTO rooms(code,name,capacity) VALUES(?,?,?) ON CONFLICT(code) DO UPDATE SET capacity=max(capacity,excluded.capacity)",
        code,
        room,
        capacity,
      );
  }
  function nameOf(name) {
    check(
      typeof name === "string" && name.length <= 40 && roomKey(name),
      "Nom de salle invalide.",
    );
    return name.trim().replace(/\s+/g, " ");
  }
  function book(name, capacity) {
    const value = nameOf(name);
    const code = roomKey(value);
    const room = all("SELECT * FROM rooms WHERE code=?", code)[0];
    if (!room) {
      // Keep first-run and legacy clients compatible. Transaction rolls back on any class conflict.
      run(
        "INSERT INTO rooms(code,name,capacity) VALUES(?,?,?)",
        code,
        value,
        capacity,
      );
      return value;
    }
    check(room.enabled, "Salle hors service. Choisissez une autre salle.");
    check(
      capacity <= room.capacity,
      "Salle trop petite · " + room.capacity + " places disponibles.",
    );
    return room.name;
  }
  function save(b, { groups, day }) {
    const name = nameOf(b.name),
      code = roomKey(name);
    check(
      Number.isInteger(b.capacity) && b.capacity >= 1 && b.capacity <= 1000,
      "Capacité invalide.",
    );
    const old = all("SELECT * FROM rooms WHERE code=?", code)[0];
    if (b.revision === undefined) {
      check(!old, "Cette salle existe déjà.");
      run(
        "INSERT INTO rooms(code,name,capacity) VALUES(?,?,?)",
        code,
        name,
        b.capacity,
      );
    } else {
      check(
        old && old.revision === b.revision && typeof b.enabled === "boolean",
        "Salle modifiée. Actualisez la liste.",
      );
      for (const g of groups) {
        if (g.end < day) continue;
        if (
          roomKey(g.room) === code ||
          Object.values(g.changes).some(
            (c) => c.room && roomKey(c.room) === code,
          )
        )
          check(
            g.capacity <= b.capacity,
            "Capacité insuffisante pour " + g.title + " · " + g.level,
          );
      }
      run(
        "UPDATE rooms SET capacity=?,enabled=?,revision=revision+1 WHERE code=?",
        b.capacity,
        Number(b.enabled),
        code,
      );
    }
    return (
      "Salle " +
      name +
      " · " +
      b.capacity +
      " places" +
      (b.enabled === false ? " · hors service" : " · en service")
    );
  }
  return { book, save, list: () => all("SELECT * FROM rooms ORDER BY code") };
}
