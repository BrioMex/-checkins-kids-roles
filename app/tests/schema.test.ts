import { afterEach, describe, it, expect, vi } from "vitest";
import { configuration, WorkspaceApi } from "../src/api";
import { quarterEnd, escapeHtml, allowedPages, canViewAttendance, canViewMyArea, canViewStats, manageableAreas, nextWeekendRange, type Snapshot } from "../src/schema";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("configuración y fechas", () => {
  it.each(["/", "/checkins-kids-roles/"])("Google regresa a la ruta publicada %s", async (base) => {
    const api = new WorkspaceApi({ url: "https://area-test.supabase.co", key: "sb_publishable_test" });
    const signIn = vi.spyOn(api.client.auth, "signInWithOAuth").mockResolvedValue({
      data: { provider: "google", url: "https://area-test.supabase.co/auth/v1/authorize" }, error: null
    });
    vi.stubEnv("BASE_URL", base);
    vi.stubGlobal("window", { location: { origin: "https://example.github.io" } });
    await api.login();
    expect(signIn).toHaveBeenCalledWith({
      provider: "google",
      options: { redirectTo: `https://example.github.io${base}`, queryParams: { prompt: "select_account" } }
    });
  });
  it("no activa datos ficticios cuando falta configuración", () => {
    expect(configuration({})).toBeNull();
    expect(() => configuration({ VITE_SUPABASE_URL: "https://test.supabase.co" })).toThrow("Completa");
  });
  it("rechaza claves secretas y destinos distintos al proyecto Supabase", () => {
    expect(() => configuration({ VITE_SUPABASE_URL: "https://test.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_no" })).toThrow("secreta");
    expect(() => configuration({ VITE_SUPABASE_URL: "http://example.test", VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fake" })).toThrow("HTTPS");
    const token = `x.${btoa(JSON.stringify({ role: "service_role" }))}.x`;
    expect(() => configuration({ VITE_SUPABASE_URL: "https://test.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: token })).toThrow("nunca service_role");
  });
  it("calcula tres meses sin desbordar meses cortos", () => {
    expect(quarterEnd("2026-11-03")).toBe("2027-02-02");
    expect(quarterEnd("2026-11-30")).toBe("2027-02-27");
  });
  it("calcula el fin de semana siguiente como rango predefinido para impresión", () => {
    // Jueves 3 dic 2026 -> sábado 5 a domingo 6 dic 2026
    expect(nextWeekendRange("2026-12-03")).toEqual({ start: "2026-12-05", end: "2026-12-06" });
    // Lunes 30 nov 2026 -> sábado 5 a domingo 6 dic 2026
    expect(nextWeekendRange("2026-11-30")).toEqual({ start: "2026-12-05", end: "2026-12-06" });
    // Sábado 5 dic 2026 -> sábado 5 a domingo 6 dic 2026
    expect(nextWeekendRange("2026-12-05")).toEqual({ start: "2026-12-05", end: "2026-12-06" });
    // Domingo 6 dic 2026 -> domingo 6 dic 2026
    expect(nextWeekendRange("2026-12-06")).toEqual({ start: "2026-12-06", end: "2026-12-06" });
    // Si no hay fechas en ese fin de semana, toma el siguiente fin de semana disponible en el calendario
    expect(nextWeekendRange("2026-12-03", ["2099-01-04", "2099-01-11"])).toEqual({ start: "2099-01-03", end: "2099-01-04" });
  });
  it("escapa valores introducidos por las personas antes de mostrarlos", () => {
    expect(escapeHtml('<img src=x onerror="alert(1)">')).toBe("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
  });
  it("restringe páginas y permisos por perfil (admin, coordinador, observador y voluntario)", () => {
    const baseSnapshot = {
      revision: 1,
      settings: { name: "Test", timezone: "America/Mexico_City", version: 1 },
      volunteers: [], services: [], positions: [], occurrences: [], assignments: [], attendance: [], activity: [], grants: []
    };
    const admin = { ...baseSnapshot, actor: { id: "11111111-1111-4111-8111-111111111111", role: "admin" as const, areas: [], volunteerId: null } } as Snapshot;
    const coord = { ...baseSnapshot, actor: { id: "22222222-2222-4222-8222-222222222222", role: "coordinator" as const, areas: ["kinder" as const], volunteerId: null } } as Snapshot;
    const obs = { ...baseSnapshot, actor: { id: "44444444-4444-4444-8444-444444444444", role: "observer" as const, areas: [], volunteerId: null } } as Snapshot;
    const vol = { ...baseSnapshot, actor: { id: "33333333-3333-4333-8333-333333333333", role: "volunteer" as const, areas: [], volunteerId: null } } as Snapshot;
    expect(canViewMyArea(admin)).toBe(true);
    expect(canViewStats(admin)).toBe(true);
    expect(canViewAttendance(admin)).toBe(true);
    expect(manageableAreas(admin)).toEqual(["babies", "kinder", "kids", "preteens", "checkin"]);
    expect(canViewMyArea(coord)).toBe(true);
    expect(canViewStats(coord)).toBe(true);
    expect(canViewAttendance(coord)).toBe(true);
    expect(manageableAreas(coord)).toEqual(["kinder"]);
    expect(canViewMyArea(obs)).toBe(false);
    expect(canViewStats(obs)).toBe(true);
    expect(canViewAttendance(obs)).toBe(true);
    expect(allowedPages(obs)).toEqual(["schedule", "stats", "attendance"]);
    expect(canViewMyArea(vol)).toBe(false);
    expect(canViewStats(vol)).toBe(false);
    expect(canViewAttendance(vol)).toBe(false);
    expect(allowedPages(vol)).toEqual(["schedule", "mine", "volunteers", "activity", "settings"]);
    expect(manageableAreas(vol)).toEqual([]);
  });
});
