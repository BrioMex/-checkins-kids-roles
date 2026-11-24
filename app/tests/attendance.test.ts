import { describe, expect, it } from "vitest";
import { computeAttendance } from "../src/attendance";
import { allowedPages, canRecordAttendanceDate, canViewAttendance, monthBounds, type Snapshot } from "../src/schema";

const ids = {
  ana: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  svc1: "10000000-0000-4000-8000-000000000001",
  svc2: "10000000-0000-4000-8000-000000000002",
  posCheckin: "20000000-0000-4000-8000-000000000001",
  posBabies: "20000000-0000-4000-8000-000000000002",
  occJan1: "30000000-0000-4000-8000-000000000001",
  occJan2: "30000000-0000-4000-8000-000000000002",
  occFeb1: "30000000-0000-4000-8000-000000000003"
};

const baseSnapshot: Snapshot = {
  revision: 1,
  actor: { id: "11111111-1111-4111-8111-111111111111", role: "admin", areas: [], volunteerId: null },
  settings: { name: "Comunidad Kids", timezone: "America/Mexico_City", version: 1 },
  volunteers: [
    { id: ids.ana, name: "Ana Checkin", active: true, areas: ["checkin", "babies"], note: "", version: 1 }
  ],
  services: [
    { id: ids.svc1, name: "Primero", day: 0, time: "09:00", active: true, version: 1 },
    { id: ids.svc2, name: "Segundo", day: 0, time: "10:40", active: true, version: 1 }
  ],
  positions: [
    { id: ids.posCheckin, areaId: "checkin", name: "Check-in 1", active: true, version: 1 },
    { id: ids.posBabies, areaId: "babies", name: "Maestro/a", active: true, version: 1 }
  ],
  occurrences: [
    { id: ids.occJan1, serviceId: ids.svc1, date: "2026-01-04", time: "09:00", name: "Primero" },
    { id: ids.occJan2, serviceId: ids.svc2, date: "2026-01-04", time: "10:40", name: "Segundo" },
    { id: ids.occFeb1, serviceId: ids.svc1, date: "2026-02-01", time: "09:00", name: "Primero" }
  ],
  assignments: [
    { id: "40000000-0000-4000-8000-000000000001", occurrenceId: ids.occJan1, areaId: "checkin", positionId: ids.posCheckin, volunteerId: ids.ana, note: "", version: 1 },
    { id: "40000000-0000-4000-8000-000000000002", occurrenceId: ids.occFeb1, areaId: "babies", positionId: ids.posBabies, volunteerId: ids.ana, note: "", version: 1 }
  ],
  attendance: [
    // Histórico sin occurrenceId (año anterior 2025)
    { id: "50000000-0000-4000-8000-000000000000", occurrenceId: null, date: "2025-11-02", time: "09:00", serviceName: "Primero", babies: 8, kinder: 12, kids: 20, preteens: 10, note: "Histórico", version: 1 }, // 50
    { id: "50000000-0000-4000-8000-000000000001", occurrenceId: ids.occJan1, date: "2026-01-04", time: "09:00", serviceName: "Primero", babies: 4, kinder: 8, kids: 12, preteens: 6, note: "", version: 1 }, // 30
    { id: "50000000-0000-4000-8000-000000000002", occurrenceId: ids.occJan2, date: "2026-01-04", time: "10:40", serviceName: "Segundo", babies: 6, kinder: 12, kids: 18, preteens: 14, note: "", version: 1 }, // 50
    { id: "50000000-0000-4000-8000-000000000003", occurrenceId: ids.occFeb1, date: "2026-02-01", time: "09:00", serviceName: "Primero", babies: 5, kinder: 10, kids: 15, preteens: 10, note: "", version: 1 } // 40
  ],
  activity: [],
  grants: []
};

describe("asistencia Kids: cálculos históricos y permisos temporales", () => {
  it("integra registros históricos sin periodo y calcula promedios por reunión, día, mes, año y horario", () => {
    const res = computeAttendance(baseSnapshot, { year: "all", month: "all", time: "all", group: "all" });
    expect(res.allYears).toEqual(["2025", "2026"]);
    expect(res.recordedMeetings).toBe(4);
    expect(res.recordedDays).toBe(3);
    expect(res.recordedMonths).toBe(3);
    expect(res.recordedYears).toBe(2);
    expect(res.totalValue).toBe(170);
    expect(res.avgPerMeeting).toBe(42.5);
    expect(res.avgPerYear).toBe(85);
    expect(res.byYear.map((y) => [y.year, y.total, y.avgPerMeeting])).toEqual([["2025", 50, 50], ["2026", 120, 40]]);
    expect(res.byTime.map((t) => [t.label, t.avgPerMeeting])).toEqual([["Primero · 09:00", 40], ["Segundo · 10:40", 50]]);
  });

  it("filtra por grupo, año, mes y horario", () => {
    const kids2026 = computeAttendance(baseSnapshot, { year: "2026", month: "all", time: "all", group: "kids" });
    expect(kids2026.totalValue).toBe(45);
    expect(kids2026.avgPerMeeting).toBe(15);
    expect(kids2026.peakValue).toBe(18);
  });

  it("aplica ventanas por perfil: admin cualquier fecha, coordinador mes corriente, voluntario Check-in día corriente, observador solo lectura", () => {
    const currentDate = "2026-01-04";
    expect(monthBounds("2026-02-15")).toEqual({ start: "2026-02-01", end: "2026-02-28" });

    // Admin: cualquier fecha (incluso años anteriores)
    expect(canRecordAttendanceDate(baseSnapshot, "2023-05-07", currentDate)).toBe(true);

    // Coordinador: solo mes corriente
    const coordSnap: Snapshot = { ...baseSnapshot, actor: { id: "22222222-2222-4222-8222-222222222222", role: "coordinator", areas: ["kinder"], volunteerId: null } };
    expect(canRecordAttendanceDate(coordSnap, "2026-01-25", currentDate)).toBe(true);
    expect(canRecordAttendanceDate(coordSnap, "2025-12-28", currentDate)).toBe(false);
    expect(canRecordAttendanceDate(coordSnap, "2026-02-01", currentDate)).toBe(false);

    // Voluntario rolado en Check-in HOY (2026-01-04): solo hoy
    const volSnap: Snapshot = { ...baseSnapshot, actor: { id: "33333333-3333-4333-8333-333333333333", role: "volunteer", areas: [], volunteerId: ids.ana } };
    expect(canViewAttendance(volSnap, currentDate)).toBe(true);
    expect(canRecordAttendanceDate(volSnap, "2026-01-04", currentDate)).toBe(true);
    expect(canRecordAttendanceDate(volSnap, "2026-01-11", currentDate)).toBe(false);
    // Otro día en que NO sirve en Check-in (2026-02-01): sin acceso
    expect(canViewAttendance(volSnap, "2026-02-01")).toBe(false);
    expect(canRecordAttendanceDate(volSnap, "2026-02-01", "2026-02-01")).toBe(false);

    // Observador: ve todo, no registra nada, solo 3 páginas
    const obsSnap: Snapshot = { ...baseSnapshot, actor: { id: "44444444-4444-4444-8444-444444444444", role: "observer", areas: [], volunteerId: null } };
    expect(canViewAttendance(obsSnap, currentDate)).toBe(true);
    expect(canRecordAttendanceDate(obsSnap, currentDate, currentDate)).toBe(false);
    expect(allowedPages(obsSnap)).toEqual(["schedule", "stats", "attendance"]);
  });
});
