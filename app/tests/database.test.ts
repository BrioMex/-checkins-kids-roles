import { beforeAll, afterAll, beforeEach, afterEach, describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { snapshotSchema } from "../src/schema";

let db: PGlite;
const admin = "11111111-1111-4111-8111-111111111111";
const coordinator = "22222222-2222-4222-8222-222222222222";
const viewer = "33333333-3333-4333-8333-333333333333";
const outsider = "44444444-4444-4444-8444-444444444444";
const ana = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const bea = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

async function rpc<T = unknown>(actor: string, name: string, args: unknown[] = []) {
  await db.exec("savepoint rpc_attempt");
  try {
    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [actor]);
    const result = await db.query<{ value: T }>(`select public.${name}(${args.map((_, i) => `$${i + 1}`).join(",")}) as value`, args);
    await db.exec("reset role; release savepoint rpc_attempt");
    return result.rows[0].value;
  } catch (error) {
    await db.exec("rollback to savepoint rpc_attempt; reset role; release savepoint rpc_attempt");
    throw error;
  }
}
async function snapshot(actor = admin) {
  return snapshotSchema.parse(await rpc(actor, "read_workspace"));
}
async function generate() { return rpc<number>(admin, "generate_schedule", ["2099-01-04", "2099-01-04"]); }

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create table auth.users(id uuid primary key);
    create table auth.identities(user_id uuid references auth.users, provider text, identity_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;
    $$;
    grant usage on schema auth to authenticated;
  `);
  await db.exec(await readFile(new URL("../supabase/migrations/202611030001_workspace.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/202611030002_import_safe_delete.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/202611240001_kids_attendance.sql", import.meta.url), "utf8"));
});
afterAll(async () => { await db?.close(); });
beforeEach(async () => {
  await db.exec("begin");
  for (const [id, email] of [[admin, "admin@example.test"], [coordinator, "coord@example.test"], [viewer, "viewer@example.test"], [outsider, "outside@example.test"]]) {
    await db.query("insert into auth.users values($1)", [id]);
    await db.query("insert into auth.identities values($1,'google',$2)", [id, JSON.stringify({ email, email_verified: true })]);
  }
  await db.query("insert into public.volunteers(id,name,area_ids) values($1,'Ana Ejemplo',array['kinder','babies']),($2,'Bea Ejemplo',array['kinder'])", [ana, bea]);
  await db.exec(`
    insert into public.access_grants(email,role,area_ids) values
      ('admin@example.test','admin','{}'),('coord@example.test','coordinator',array['kinder']),('viewer@example.test','volunteer','{}');
  `);
  await rpc(admin, "enter_workspace");
  await rpc(coordinator, "enter_workspace");
  await rpc(viewer, "enter_workspace");
});
afterEach(async () => { await db.exec("rollback"); });

describe("PostgreSQL: acceso y persistencia", () => {
  it("rechaza Google sin autorización y no confía en un correo no verificado", async () => {
    await expect(rpc(outsider, "enter_workspace")).rejects.toThrow("no está autorizado");
    await db.query("update auth.identities set identity_data=jsonb_set(identity_data,'{email_verified}','false') where user_id=$1", [admin]);
    await expect(rpc(admin, "enter_workspace")).rejects.toThrow("correo verificado");
    await expect(rpc(outsider, "read_workspace")).rejects.toThrow("no tiene acceso");
  });
  it("solo administración recibe correos de acceso y los datos cumplen el contrato tipado", async () => {
    expect((await snapshot()).grants).toHaveLength(3);
    expect((await snapshot(viewer)).grants).toEqual([]);
    expect((await snapshot()).assignments).toEqual([]);
  });
  it("RLS impide leer datos a un extraño y no hay escritura directa", async () => {
    await db.exec("savepoint permission_check; set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [outsider]);
    expect((await db.query("select * from public.volunteers")).rows).toEqual([]);
    await expect(db.query("insert into public.volunteers(name,area_ids) values('Intruso',array['kinder'])")).rejects.toThrow("permission denied");
    await db.exec("rollback to savepoint permission_check; reset role; release savepoint permission_check");
  });
  it("un coordinador no puede invitar usuarios ni editar otras áreas", async () => {
    await generate();
    const state = await snapshot();
    const baby = state.assignments.find((a) => a.areaId === "babies")!;
    const kinder = state.assignments.find((a) => a.areaId === "kinder")!;
    await expect(rpc(coordinator, "write_assignment", [baby.id, ana, "", 1])).rejects.toThrow("permiso");
    await expect(rpc(viewer, "write_assignment", [kinder.id, ana, "", 1])).rejects.toThrow("permiso");
    await expect(rpc(coordinator, "save_grant", [null, "new@example.test", "admin", [], null, true, 0])).rejects.toThrow("administración");
    await rpc(coordinator, "write_assignment", [kinder.id, ana, "Llevar material", 1]);
    expect((await snapshot()).assignments.find((a) => a.id === kinder.id)?.note).toBe("Llevar material");
  });
  it("el servidor impide duplicados incluso entre áreas y detecta versiones antiguas", async () => {
    await generate();
    const state = await snapshot();
    const kinder = state.assignments.find((a) => a.areaId === "kinder")!;
    const baby = state.assignments.find((a) => a.areaId === "babies" && a.occurrenceId === kinder.occurrenceId)!;
    await rpc(admin, "write_assignment", [kinder.id, ana, "", 1]);
    await expect(rpc(admin, "write_assignment", [baby.id, ana, "", 1])).rejects.toThrow("otro puesto");
    await expect(rpc(admin, "write_assignment", [kinder.id, bea, "", 1])).rejects.toThrow("cambió");
    await expect(rpc(admin, "write_assignment", [kinder.id, bea, "", null])).rejects.toThrow("cambió");
    const current = await snapshot();
    expect(current.assignments.find((a) => a.id === kinder.id)?.volunteerId).toBe(ana);
    expect(current.activity[0].actor).toContain("admin");
  });
  it("valida elegibilidad e impide retirar áreas con participaciones futuras", async () => {
    await generate();
    const baby = (await snapshot()).assignments.find((a) => a.areaId === "babies")!;
    await expect(rpc(admin, "write_assignment", [baby.id, bea, "", 1])).rejects.toThrow("pertenezca");
    await rpc(admin, "write_assignment", [baby.id, ana, "", 1]);
    await expect(rpc(admin, "save_volunteer", [ana, "Ana Ejemplo", ["kinder"], true, "", 1])).rejects.toThrow("Libera primero");
    await rpc(admin, "write_assignment", [baby.id, null, "", 2]);
    await expect(rpc(admin, "save_volunteer", [ana, "Ana Ejemplo", ["kinder"], true, "", 1])).resolves.toBe(ana);
  });
  it("genera periodos sin borrar personas, notas ni versiones", async () => {
    expect(await generate()).toBe(42);
    const slot = (await snapshot()).assignments.find((a) => a.areaId === "kinder")!;
    await rpc(admin, "write_assignment", [slot.id, ana, "Conservar", 1]);
    expect(await generate()).toBe(0);
    expect((await snapshot()).assignments.find((a) => a.id === slot.id)).toMatchObject({ volunteerId: ana, note: "Conservar", version: 2 });
  });
  it("mantiene el orden de los puestos independientemente de sus identificadores", async () => {
    await db.exec(`update public.positions set id=(case name
      when 'Maestro/a' then 'ffffffff-ffff-4fff-8fff-ffffffffffff'
      when 'Ayuda' then 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
      else 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' end)::uuid where area_id='babies'`);
    await generate();
    const state = await snapshot();
    const occurrence = state.occurrences[0].id;
    expect(state.assignments.filter((a) => a.areaId === "babies" && a.occurrenceId === occurrence)
      .map((a) => state.positions.find((p) => p.id === a.positionId)?.name)).toEqual(["Maestro/a", "Ayuda", "Asistente 1"]);
  });
  it("la generación respeta los sábados activos, no solo domingos", async () => {
    await rpc(admin, "save_service", [null, "Sábado", 6, "17:00", true, 0]);
    expect(await rpc(admin, "generate_schedule", ["2099-01-03", "2099-01-04"])).toBe(56);
    const state = await snapshot();
    expect(state.occurrences.map((o) => o.date)).toContain("2099-01-03");
    await expect(rpc(admin, "generate_schedule", ["2099-01-01", "2100-01-01"])).rejects.toThrow("periodo");
  });
  it("conserva inactivos sin área y no genera puestos nuevos en servicios desactivados", async () => {
    await rpc(admin, "save_volunteer", [null, "Sin área", [], false, "", 0]);
    expect((await snapshot()).volunteers.find((v) => v.name === "Sin área")?.areas).toEqual([]);
    await generate();
    const state = await snapshot();
    for (const service of state.services) await rpc(admin, "save_service", [service.id, service.name, service.day, service.time, false, service.version]);
    await rpc(admin, "save_position", [null, "kinder", "Puesto nuevo", true, 0]);
    expect(await generate()).toBe(0);
    expect((await snapshot()).assignments).toHaveLength(42);
  });
  it("no permite eliminar el último administrador y la revocación se aplica en el servidor", async () => {
    const state = await snapshot();
    const grant = state.grants.find((g) => g.role === "admin")!;
    await expect(rpc(admin, "save_grant", [grant.id, grant.email, "volunteer", [], null, true, 1])).rejects.toThrow("al menos un administrador");
    const target = state.grants.find((g) => g.role === "coordinator")!;
    await rpc(admin, "save_grant", [target.id, target.email, target.role, target.areas, null, false, 1]);
    await expect(rpc(coordinator, "get_revision")).rejects.toThrow("no tiene acceso");
  });
  it("solo permite zonas horarias reales y conserva los servicios ya generados", async () => {
    await expect(rpc(admin, "save_settings", ["Equipo", "Inexistente/Zona", 1])).rejects.toThrow("zona horaria");
    await generate();
    const initial = await snapshot();
    const service = initial.services[0];
    await rpc(admin, "save_service", [service.id, "Nuevo nombre", 0, "08:00", false, 1]);
    const current = await snapshot();
    expect(current.occurrences).toEqual(initial.occurrences);
  });
  it("importa el libro en una transacción y no permite sobrescribir una agenda", async () => {
    await db.exec("delete from public.volunteers");
    const payload = importPayload();
    expect(await rpc(admin, "import_workbook", [JSON.stringify(payload)])).toBe(1);
    const current = await snapshot();
    expect(current.volunteers.map((v) => v.name)).toEqual(["Persona Importada"]);
    expect(current.services.map((s) => s.name)).toEqual(["Servicio"]);
    expect(current.positions.map((p) => p.name)).toEqual(["Maestro/a"]);
    expect(current.assignments[0].note).toBe("Nota importada");
    expect(current.volunteers[0].id).toBe(current.assignments[0].volunteerId);
    await expect(rpc(admin, "import_workbook", [JSON.stringify(payload)])).rejects.toThrow("No sobrescribe");
    expect((await snapshot()).assignments).toEqual(current.assignments);
  });
  it("un fallo de importación revierte incluso plantillas y voluntarios ya insertados", async () => {
    await db.exec("delete from public.volunteers");
    const before = await snapshot();
    const payload = importPayload();
    payload.assignments.push({ ...payload.assignments[0] });
    await expect(rpc(admin, "import_workbook", [JSON.stringify(payload)])).rejects.toThrow("duplicate key");
    const after = await snapshot();
    expect(after.volunteers).toEqual([]);
    expect(after.services).toEqual(before.services);
    expect(after.positions).toEqual(before.positions);
    expect(after.revision).toBe(before.revision);
  });
  it("asistencia Kids: admin cualquier fecha histórica, coordinador mes corriente, voluntario Check-in hoy y observador solo consulta", async () => {
    const todayDate = (await db.query<{ d: string }>("select (now() at time zone 'America/Mexico_City')::date::text as d")).rows[0].d;
    const prevMonthDate = (await db.query<{ d: string }>("select (((date_trunc('month', (now() at time zone 'America/Mexico_City')::date) - interval '5 days'))::date)::text as d")).rows[0].d;
    const otherDaySameMonth = todayDate.endsWith("-01") ? `${todayDate.slice(0, 7)}-02` : `${todayDate.slice(0, 7)}-01`;
    const todayDow = (await db.query<{ w: number }>("select extract(dow from $1::date)::integer as w", [todayDate])).rows[0].w;

    // Creamos un servicio para el día de hoy y generamos hoy + la próxima semana
    await rpc(admin, "save_service", [null, "Reunión Hoy", todayDow, "09:30", true, 0]);
    const nextWeekDate = (await db.query<{ d: string }>("select ($1::date + 7)::text as d", [todayDate])).rows[0].d;
    await rpc<number>(admin, "generate_schedule", [todayDate, nextWeekDate]);
    await rpc(admin, "save_volunteer", [ana, "Ana Ejemplo", ["kinder", "babies", "checkin"], true, "", 1]);
    const initial = await snapshot();
    const viewerGrant = initial.grants.find((g) => g.email === "viewer@example.test")!;
    await rpc(admin, "save_grant", [viewerGrant.id, viewerGrant.email, "volunteer", [], ana, true, viewerGrant.version]);

    const todayOcc = initial.occurrences.find((o) => o.date === todayDate && o.time === "09:30")!;
    const nextWeekOcc = initial.occurrences.find((o) => o.date === nextWeekDate && o.time === "09:30")!;

    // 1. Admin puede registrar fechas históricas de años anteriores sin periodo generado
    await rpc(admin, "save_attendance", ["2024-06-09", "09:00", "Primero", 10, 15, 20, 12, "Histórico 2024", 0]);
    // 2. Coordinador puede registrar/editar fechas del mes corriente, pero NO meses anteriores ni futuros
    await expect(rpc(coordinator, "save_attendance", ["2024-06-09", "09:00", "Primero", 11, 15, 20, 12, "", 1])).rejects.toThrow("mes corriente");
    await expect(rpc(coordinator, "save_attendance", [prevMonthDate, "09:00", "Primero", 5, 5, 5, 5, "", 0])).rejects.toThrow("mes corriente");
    await rpc(coordinator, "save_attendance", [otherDaySameMonth, "10:40", "Segundo", 6, 11, 16, 8, "Mes corriente", 0]);
    await expect(rpc(coordinator, "save_attendance", [otherDaySameMonth, "10:40", "Segundo", 7, 11, 16, 8, "", 0])).rejects.toThrow("cambió");
    await rpc(coordinator, "save_attendance", [otherDaySameMonth, "10:40", "Segundo", 7, 11, 16, 8, "Ajuste mes", 1]);

    // 3. Voluntario NO rolado en Check-in hoy: no puede registrar ni ver asistencia
    await expect(rpc(viewer, "save_attendance", [todayDate, "09:30", "Reunión Hoy", 5, 10, 15, 8, "", 0])).rejects.toThrow("Check-in hoy");
    expect((await snapshot(viewer)).attendance).toEqual([]);

    // Rolado en Check-in la próxima semana (no hoy): sigue sin acceso hoy
    const checkinNextWeek = initial.assignments.find((a) => a.areaId === "checkin" && a.occurrenceId === nextWeekOcc.id)!;
    await rpc(admin, "write_assignment", [checkinNextWeek.id, ana, "", checkinNextWeek.version]);
    await expect(rpc(viewer, "save_attendance", [nextWeekDate, "09:30", "Reunión Hoy", 5, 10, 15, 8, "", 0])).rejects.toThrow("Check-in hoy");
    expect((await snapshot(viewer)).attendance).toEqual([]);

    // Rolado en Check-in HOY: puede registrar y ver SOLO la asistencia de HOY
    const checkinToday = initial.assignments.find((a) => a.areaId === "checkin" && a.occurrenceId === todayOcc.id)!;
    await rpc(admin, "write_assignment", [checkinToday.id, ana, "", checkinToday.version]);
    await rpc(viewer, "save_attendance", [todayDate, "09:30", "Reunión Hoy", 4, 9, 13, 7, "Hoy en Check-in", 0]);
    await expect(rpc(viewer, "save_attendance", [otherDaySameMonth, "10:40", "Segundo", 1, 1, 1, 1, "", 2])).rejects.toThrow("Check-in hoy");
    const viewerSnap = await snapshot(viewer);
    expect(viewerSnap.attendance).toHaveLength(1);
    expect(viewerSnap.attendance[0]).toMatchObject({ date: todayDate, time: "09:30", babies: 4, kinder: 9, kids: 13, preteens: 7 });

    // Validación de rangos y ausencia de escritura directa
    await expect(rpc(admin, "save_attendance", ["2024-06-09", "09:00", "Primero", -1, 0, 0, 0, "", 1])).rejects.toThrow("entre 0 y 500");
    await db.exec("savepoint att_direct; set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [admin]);
    await expect(db.query("insert into public.kids_attendance(service_date,start_time,service_name,babies) values('2024-01-01','09:00','Test',1)")).rejects.toThrow("permission denied");
    await db.exec("rollback to savepoint att_direct; reset role; release savepoint att_direct");

    // 4. Observador: lee TODO el historial (incluyendo 2024), no recibe actividad ni accesos, no edita nada
    const obsId = "55555555-5555-4555-8555-555555555555";
    await db.query("insert into auth.users values($1)", [obsId]);
    await db.query("insert into auth.identities values($1,'google',$2)", [obsId, JSON.stringify({ email: "obs@example.test", email_verified: true })]);
    await rpc(admin, "save_grant", [null, "obs@example.test", "observer", [], null, true, 0]);
    await rpc(obsId, "enter_workspace");
    const obsSnap = await snapshot(obsId);
    expect(obsSnap.actor.role).toBe("observer");
    expect(obsSnap.attendance).toHaveLength(3);
    expect(obsSnap.attendance[0]).toMatchObject({ date: "2024-06-09", occurrenceId: null, babies: 10 });
    expect(obsSnap.activity).toEqual([]);
    expect(obsSnap.grants).toEqual([]);
    await expect(rpc(obsId, "save_attendance", [todayDate, "09:30", "Reunión Hoy", 1, 1, 1, 1, "", 1])).rejects.toThrow("Check-in hoy");
    await expect(rpc(obsId, "write_assignment", [checkinToday.id, null, "", checkinToday.version + 1])).rejects.toThrow("permiso");
    await expect(rpc(obsId, "save_grant", [null, "x@example.test", "volunteer", [], null, true, 0])).rejects.toThrow("administración");
  });
});

function importPayload() {
  return {
    format: "area-excel-v1",
    volunteers: [{ ref: "one", name: "Persona Importada", active: true, areas: ["kinder"], note: "" }],
    services: [{ ref: "service", name: "Servicio", day: 0, time: "09:00", active: true }],
    positions: [{ ref: "position", areaId: "kinder", name: "Maestro/a", active: true }],
    occurrences: [{ ref: "occurrence", serviceRef: "service", date: "2099-01-04", time: "09:00", name: "Servicio" }],
    assignments: [{ occurrenceRef: "occurrence", areaId: "kinder", positionRef: "position", volunteerRef: "one", note: "Nota importada" }]
  };
}
