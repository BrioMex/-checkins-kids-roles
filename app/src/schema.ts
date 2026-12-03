import { z } from "zod";

export const areaIds = ["babies", "kinder", "kids", "preteens", "checkin"] as const;
export const kidGroupIds = ["babies", "kinder", "kids", "preteens"] as const;
export const areaId = z.enum(areaIds);
export const kidGroupId = z.enum(kidGroupIds);
export const role = z.enum(["admin", "coordinator", "observer", "volunteer"]);
export const date = z.iso.date();
export const time = z.string().regex(/^\d{2}:\d{2}$/);
export const volunteerSchema = z.object({
  id: z.uuid(), name: z.string().min(1).max(80), active: z.boolean(),
  areas: z.array(areaId), note: z.string(), version: z.number().int()
});
export const serviceSchema = z.object({
  id: z.uuid(), name: z.string(), day: z.number().int().min(0).max(6),
  time, active: z.boolean(), version: z.number().int()
});
export const positionSchema = z.object({
  id: z.uuid(), areaId, name: z.string(), active: z.boolean(), version: z.number().int()
});
export const grantSchema = z.object({
  id: z.uuid(), email: z.email(), role, areas: z.array(areaId),
  volunteerId: z.uuid().nullable(), active: z.boolean(), version: z.number().int()
});
export const attendanceSchema = z.object({
  id: z.uuid(), occurrenceId: z.uuid().nullable().default(null),
  date, time, serviceName: z.string().min(1).max(60),
  babies: z.number().int().min(0).max(500),
  kinder: z.number().int().min(0).max(500),
  kids: z.number().int().min(0).max(500),
  preteens: z.number().int().min(0).max(500),
  note: z.string(), version: z.number().int()
});
export const snapshotSchema = z.object({
  revision: z.number().int(),
  actor: z.object({ id: z.uuid(), role, areas: z.array(areaId), volunteerId: z.uuid().nullable() }),
  settings: z.object({ name: z.string(), timezone: z.string(), version: z.number().int() }),
  volunteers: z.array(volunteerSchema),
  services: z.array(serviceSchema),
  positions: z.array(positionSchema),
  occurrences: z.array(z.object({ id: z.uuid(), serviceId: z.uuid(), date, time, name: z.string() })),
  assignments: z.array(z.object({
    id: z.uuid(), occurrenceId: z.uuid(), areaId, positionId: z.uuid(),
    volunteerId: z.uuid().nullable(), note: z.string(), version: z.number().int()
  })),
  attendance: z.array(attendanceSchema).default([]),
  activity: z.array(z.object({ id: z.string(), at: z.string(), actor: z.string(), text: z.string(), detail: z.string() })),
  grants: z.array(grantSchema)
});
export type Snapshot = z.infer<typeof snapshotSchema>;
export type Volunteer = Snapshot["volunteers"][number];
export type Assignment = Snapshot["assignments"][number];
export type AttendanceRecord = Snapshot["attendance"][number];
export type AreaId = z.infer<typeof areaId>;
export type KidGroupId = z.infer<typeof kidGroupId>;
export type AccessRole = z.infer<typeof role>;
export const areas: { id: AreaId; name: string; color: string; symbol: string }[] = [
  { id: "babies", name: "Babies", color: "peach", symbol: "✿" },
  { id: "kinder", name: "Kinder", color: "yellow", symbol: "☀" },
  { id: "kids", name: "Kids", color: "sage", symbol: "✧" },
  { id: "preteens", name: "Preteens", color: "lavender", symbol: "☆" },
  { id: "checkin", name: "Check-in", color: "blue", symbol: "✓" }
];
export const kidGroups: { id: KidGroupId; name: string; color: string; hex: string }[] = [
  { id: "babies", name: "Babies", color: "peach", hex: "#d89773" },
  { id: "kinder", name: "Kinder", color: "yellow", hex: "#cfaf53" },
  { id: "kids", name: "Kids", color: "sage", hex: "#7d965f" },
  { id: "preteens", name: "Preteens", color: "lavender", hex: "#9c86bf" }
];
export const roleNames: Record<AccessRole, string> = { admin: "Administrador", coordinator: "Coordinador", observer: "Observador", volunteer: "Voluntario" };
export const dayNames = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
export type PageId = "schedule" | "my-area" | "mine" | "volunteers" | "stats" | "attendance" | "activity" | "settings";
export function canEdit(snapshot: Snapshot, area: AreaId) {
  return snapshot.actor.role === "admin" || (snapshot.actor.role === "coordinator" && snapshot.actor.areas.includes(area));
}
export function manageableAreas(snapshot: Snapshot): AreaId[] {
  return snapshot.actor.role === "admin" ? [...areaIds] : snapshot.actor.role === "coordinator" ? [...snapshot.actor.areas] : [];
}
export function canViewMyArea(snapshot: Snapshot) {
  return manageableAreas(snapshot).length > 0;
}
export function canViewStats(snapshot: Snapshot) {
  return snapshot.actor.role === "admin" || snapshot.actor.role === "coordinator" || snapshot.actor.role === "observer";
}
export function isCheckinToday(snapshot: Snapshot, currentDate = today(snapshot.settings.timezone)) {
  if (snapshot.actor.role !== "volunteer" || !snapshot.actor.volunteerId) return false;
  const todayOccIds = new Set(snapshot.occurrences.filter((o) => o.date === currentDate).map((o) => o.id));
  return snapshot.assignments.some((a) => a.areaId === "checkin" && a.volunteerId === snapshot.actor.volunteerId && todayOccIds.has(a.occurrenceId));
}
export function canRecordAttendanceDate(snapshot: Snapshot, dateStr: string, currentDate = today(snapshot.settings.timezone)) {
  if (snapshot.actor.role === "admin") return true;
  if (snapshot.actor.role === "coordinator") return dateStr.slice(0, 7) === currentDate.slice(0, 7);
  if (snapshot.actor.role !== "volunteer") return false;
  return dateStr === currentDate && isCheckinToday(snapshot, currentDate);
}
export function canRecordAnyAttendance(snapshot: Snapshot, currentDate = today(snapshot.settings.timezone)) {
  return snapshot.actor.role === "admin" || snapshot.actor.role === "coordinator" || isCheckinToday(snapshot, currentDate);
}
export function canViewAttendance(snapshot: Snapshot, currentDate = today(snapshot.settings.timezone)) {
  return snapshot.actor.role === "admin" || snapshot.actor.role === "coordinator" || snapshot.actor.role === "observer" || isCheckinToday(snapshot, currentDate);
}
export function monthBounds(dateStr: string) {
  const [y, m] = dateStr.slice(0, 7).split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const ym = dateStr.slice(0, 7);
  return { start: `${ym}-01`, end: `${ym}-${String(lastDay).padStart(2, "0")}` };
}
function addDays(isoDate: string, days: number) {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function nextWeekendRange(currentDate: string, availableDates: string[] = []): { start: string; end: string } {
  const dow = new Date(`${currentDate}T12:00:00Z`).getUTCDay();
  const start = dow === 0 || dow === 6 ? currentDate : addDays(currentDate, 6 - dow);
  const end = dow === 0 ? currentDate : addDays(start, 1);
  if (!availableDates.length || availableDates.some((d) => d >= start && d <= end)) {
    return { start, end };
  }
  const next = availableDates.find((d) => d >= currentDate) ?? availableDates.at(-1)!;
  const nextDow = new Date(`${next}T12:00:00Z`).getUTCDay();
  if (nextDow === 6) return { start: next, end: addDays(next, 1) };
  if (nextDow === 0) return { start: addDays(next, -1), end: next };
  return { start: next, end: next };
}
export function allowedPages(snapshot: Snapshot): PageId[] {
  if (snapshot.actor.role === "observer") return ["schedule", "stats", "attendance"];
  return [
    "schedule",
    ...(canViewMyArea(snapshot) ? ["my-area" as const] : []),
    "mine",
    "volunteers",
    ...(canViewStats(snapshot) ? ["stats" as const] : []),
    ...(canViewAttendance(snapshot) ? ["attendance" as const] : []),
    "activity",
    "settings"
  ];
}
export function visibleAssignments(snapshot: Snapshot) {
  const active = new Set(snapshot.positions.filter((p) => p.active).map((p) => p.id));
  return snapshot.assignments.filter((a) => active.has(a.positionId) || a.volunteerId !== null);
}
export function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}
export function normalized(value: string) {
  return value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
export function today(timezone: string) {
  const parts = new Intl.DateTimeFormat("en", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
export function quarterEnd(start: string) {
  const d = new Date(`${start}T12:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 3);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
