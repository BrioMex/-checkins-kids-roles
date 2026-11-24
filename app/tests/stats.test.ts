import { describe, expect, it } from "vitest";
import { computeStats, formatAvg } from "../src/stats";
import type { Snapshot } from "../src/schema";

const ids = {
  ana: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  beto: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  clara: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  diego: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  svc1: "10000000-0000-4000-8000-000000000001",
  svc2: "10000000-0000-4000-8000-000000000002",
  posBabies: "20000000-0000-4000-8000-000000000001",
  posKinder: "20000000-0000-4000-8000-000000000002",
  posInactive: "20000000-0000-4000-8000-000000000003",
  occJan1: "30000000-0000-4000-8000-000000000001",
  occJan2: "30000000-0000-4000-8000-000000000002",
  occFeb1: "30000000-0000-4000-8000-000000000003"
};

const sample: Snapshot = {
  revision: 1,
  actor: { id: "11111111-1111-4111-8111-111111111111", role: "admin", areas: [], volunteerId: null },
  settings: { name: "Comunidad Kids", timezone: "America/Mexico_City", version: 1 },
  volunteers: [
    { id: ids.ana, name: "Ana Ejemplo", active: true, areas: ["babies", "kinder"], note: "", version: 1 },
    { id: ids.beto, name: "Beto Ejemplo", active: true, areas: ["babies"], note: "", version: 1 },
    { id: ids.clara, name: "Clara Ejemplo", active: true, areas: ["kinder"], note: "", version: 1 },
    { id: ids.diego, name: "Diego Inactivo", active: false, areas: ["babies"], note: "", version: 1 }
  ],
  services: [
    { id: ids.svc1, name: "Primero", day: 0, time: "09:00", active: true, version: 1 },
    { id: ids.svc2, name: "Segundo", day: 0, time: "10:40", active: true, version: 1 }
  ],
  positions: [
    { id: ids.posBabies, areaId: "babies", name: "Maestro/a", active: true, version: 1 },
    { id: ids.posKinder, areaId: "kinder", name: "Maestro/a", active: true, version: 1 },
    { id: ids.posInactive, areaId: "babies", name: "Apoyo", active: false, version: 1 }
  ],
  occurrences: [
    { id: ids.occJan1, serviceId: ids.svc1, date: "2099-01-04", time: "09:00", name: "Primero" },
    { id: ids.occJan2, serviceId: ids.svc2, date: "2099-01-04", time: "10:40", name: "Segundo" },
    { id: ids.occFeb1, serviceId: ids.svc1, date: "2099-02-01", time: "09:00", name: "Primero" }
  ],
  assignments: [
    { id: "40000000-0000-4000-8000-000000000001", occurrenceId: ids.occJan1, areaId: "babies", positionId: ids.posBabies, volunteerId: ids.ana, note: "", version: 1 },
    { id: "40000000-0000-4000-8000-000000000002", occurrenceId: ids.occJan1, areaId: "kinder", positionId: ids.posKinder, volunteerId: ids.clara, note: "", version: 1 },
    { id: "40000000-0000-4000-8000-000000000003", occurrenceId: ids.occJan2, areaId: "babies", positionId: ids.posBabies, volunteerId: ids.ana, note: "", version: 1 },
    { id: "40000000-0000-4000-8000-000000000004", occurrenceId: ids.occJan2, areaId: "kinder", positionId: ids.posKinder, volunteerId: null, note: "", version: 1 },
    { id: "40000000-0000-4000-8000-000000000005", occurrenceId: ids.occFeb1, areaId: "babies", positionId: ids.posBabies, volunteerId: ids.ana, note: "", version: 1 },
    { id: "40000000-0000-4000-8000-000000000006", occurrenceId: ids.occFeb1, areaId: "kinder", positionId: ids.posKinder, volunteerId: null, note: "", version: 1 },
    // Puesto inactivo vacío: no debe contarse en totales ni cobertura
    { id: "40000000-0000-4000-8000-000000000007", occurrenceId: ids.occFeb1, areaId: "babies", positionId: ids.posInactive, volunteerId: null, note: "", version: 1 },
    // Puesto inactivo con persona histórica: sí se cuenta
    { id: "40000000-0000-4000-8000-000000000008", occurrenceId: ids.occJan1, areaId: "babies", positionId: ids.posInactive, volunteerId: ids.diego, note: "", version: 1 }
  ],
  activity: [],
  grants: []
};

describe("estadísticas de servicio", () => {
  it("calcula participaciones por mes, promedios, cobertura y excluye puestos inactivos vacíos", () => {
    const stats = computeStats(sample, { month: "all", area: "all", query: "", sort: "desc" });
    expect(stats.allMonths).toEqual(["2099-01", "2099-02"]);
    expect(stats.totalSlots).toBe(7);
    expect(stats.filledSlots).toBe(5);
    expect(stats.coveragePct).toBe(71);
    expect(stats.eligibleCount).toBe(3);
    expect(stats.participatingCount).toBe(3);
    expect(stats.idleCount).toBe(1); // Beto no ha servido
    expect(stats.maxCount).toBe(3);
    expect(stats.topNames).toEqual(["Ana Ejemplo"]);
    expect(formatAvg(stats.avgTeamPerMonth)).toBe("2.5");
    expect(stats.monthly).toEqual([
      { month: "2099-01", filled: 4, total: 5, coveragePct: 80, uniqueVolunteers: 3 },
      { month: "2099-02", filled: 1, total: 2, coveragePct: 50, uniqueVolunteers: 1 }
    ]);
    const ana = stats.volunteers.find((v) => v.id === ids.ana)!;
    expect(ana.total).toBe(3);
    expect(ana.avgPerMonth).toBe(1.5);
    expect(ana.byMonth).toEqual({ "2099-01": 2, "2099-02": 1 });
    expect(ana.byArea).toEqual({ babies: 3 });
    const beto = stats.volunteers.find((v) => v.id === ids.beto)!;
    expect(beto.total).toBe(0);
    expect(stats.volunteers.map((v) => v.name)).toEqual(["Ana Ejemplo", "Clara Ejemplo", "Diego Inactivo", "Beto Ejemplo"]);
  });

  it("filtra por mes, área, búsqueda y ordenamiento", () => {
    const janKinder = computeStats(sample, { month: "2099-01", area: "kinder", query: "", sort: "asc" });
    expect(janKinder.scopedMonths).toEqual(["2099-01"]);
    expect(janKinder.totalSlots).toBe(2);
    expect(janKinder.filledSlots).toBe(1);
    expect(janKinder.volunteers.map((v) => `${v.name}:${v.total}`)).toEqual(["Ana Ejemplo:0", "Clara Ejemplo:1"]);

    const byName = computeStats(sample, { month: "all", area: "all", query: "ejem", sort: "name" });
    expect(byName.volunteers.map((v) => v.name)).toEqual(["Ana Ejemplo", "Beto Ejemplo", "Clara Ejemplo"]);
  });
});
