import { allowedPages, areas, canEdit, canRecordAnyAttendance, canRecordAttendanceDate, dayNames, escapeHtml as e, kidGroups, manageableAreas, normalized, roleNames, today, visibleAssignments, type AreaId, type KidGroupId, type PageId, type Snapshot, type Assignment, type Volunteer } from "./schema";
import { computeStats, formatAvg, type StatsSort } from "./stats";
import { computeAttendance, type AttendanceGranularity } from "./attendance";

const base = import.meta.env.BASE_URL;

export type Page = PageId;
export type ViewState = {
  page: Page; mode: "simple" | "advanced"; date: string; occurrenceId: string; month: string; myArea: AreaId; area: string;
  statsMonth: string; statsSort: StatsSort;
  attYear: string; attMonth: string; attTime: string; attGroup: "all" | KidGroupId; attGranularity: AttendanceGranularity;
  query: string; pendingOnly: boolean; editable: boolean; status: string; lastRead: string; update: boolean;
};
const paths: Record<string, string> = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  board: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 10h18M9 10v10M15 10v10"/>',
  chart: '<path d="M4 20h16M7 16v-5M12 16V7M17 16v-8"/>',
  kids: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4 4 0 0 0 7 0M9 10h.01M15 10h.01"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 11h18"/>',
  users: '<circle cx="9" cy="7" r="4"/><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 3a4 4 0 0 1 0 8m6 10v-2a4 4 0 0 0-3-4"/>',
  settings: '<path d="M4 7h16M4 17h16"/><circle cx="8" cy="7" r="3" fill="currentColor"/><circle cx="16" cy="17" r="3" fill="currentColor"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrow: '<path d="m9 5 7 7-7 7"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  leaf: '<path d="M20 3C10 2 3 6 4 13c1 6 11 8 15 0 2-4 1-10 1-10ZM4 21l10-11"/>',
  shield: '<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z"/><path d="m8 12 3 3 5-6"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>'
};
export const icon = (name: string) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] ?? paths.grid}</svg>`;
export const prettyDate = (value: string) => value ? new Date(`${value}T12:00:00`).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "";
export const prettyMonth = (value: string) => value ? new Date(`${value}-15T12:00:00`).toLocaleDateString("es-MX", { month: "long", year: "numeric" }) : "";
export const shortMonth = (value: string) => value ? new Date(`${value}-15T12:00:00`).toLocaleDateString("es-MX", { month: "short", year: "2-digit" }) : "";
export const shortDate = (value: string) => value ? new Date(`${value}T12:00:00`).toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" }) : "";
export const avatar = (v: Volunteer, color: string) => `<span class="avatar ${color}" aria-hidden="true">${e(v.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join(""))}</span>`;
const button = (action: string, label: string, primary = false, symbol = "plus") => `<button class="button ${primary ? "primary" : "secondary"}" data-action="${action}">${icon(symbol)} ${label}</button>`;
const heading = (eyebrow: string, title: string, description: string, actions = "") => `<div class="page-heading"><div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p class="page-description">${description}</p></div><div class="heading-actions">${actions}</div></div>`;
const areaFilter = (selected: string) => `<label><span class="sr-only">Filtrar por área</span><select id="area" aria-label="Filtrar por área"><option value="all">Todas las áreas</option>${areas.map((a) => `<option value="${a.id}" ${selected === a.id ? "selected" : ""}>${a.name}</option>`).join("")}</select></label>`;
const search = (value: string) => `<label class="search-box">${icon("search")}<input type="search" id="search" aria-label="Buscar voluntario" placeholder="Buscar voluntario…" maxlength="80" value="${e(value)}"></label>`;
const empty = (title: string, message: string, action = "") => `<div class="empty-state">${icon("leaf")}<h3>${title}</h3><p>${message}</p>${action}</div>`;
const roleLabel = (s: Snapshot, a: Assignment) => {
  const position = s.positions.find((p) => p.id === a.positionId);
  return `${position?.name ?? "Puesto"}${position && !position.active ? " (inactivo)" : ""}`;
};

export function matchesAssignment(s: Snapshot, a: Assignment, ui: Pick<ViewState, "page" | "pendingOnly" | "query">) {
  return (ui.page !== "mine" || (!!s.actor.volunteerId && a.volunteerId === s.actor.volunteerId)) &&
    (!ui.pendingOnly || !a.volunteerId) && (!ui.query || normalized(s.volunteers.find((v) => v.id === a.volunteerId)?.name ?? "").includes(normalized(ui.query)));
}

export function workspaceView(s: Snapshot, ui: ViewState) {
  const allowed = allowedPages(s);
  const allNav: [Page, string, string][] = [
    ["schedule", "Roles por área", "grid"],
    ["my-area", "Roles de mi área", "board"],
    ["mine", "Mi participación", "calendar"],
    ["volunteers", "Voluntarios", "users"],
    ["stats", "Estadísticas", "chart"],
    ["attendance", "Asistencia Kids", "kids"],
    ["activity", "Actividad", "clock"],
    ["settings", "Configuración", "settings"]
  ];
  const nav = allNav.filter(([id]) => allowed.includes(id));
  const activePage = allowed.includes(ui.page) ? ui.page : "schedule";
  const content = activePage === "schedule" || activePage === "mine" ? schedule(s, ui)
    : activePage === "my-area" ? myAreaView(s, ui)
    : activePage === "volunteers" ? volunteers(s, ui)
    : activePage === "stats" ? statsView(s, ui)
    : activePage === "attendance" ? attendanceView(s, ui)
    : activePage === "activity" ? activity(s)
    : settings(s, ui);
  return `<aside class="sidebar" aria-label="Navegación principal"><a class="brand" href="#main" data-action="navigate" data-page="schedule"><img src="${base}icon.svg" width="39" height="39" alt=""><span>área<span class="brand-dot">.</span></span></a><p class="brand-caption">UN EQUIPO, UN PROPÓSITO</p>
    <div class="workspace">${icon("leaf")}<div><strong>${e(s.settings.name)}</strong><span>Un solo equipo, siempre al día</span></div></div><p class="nav-label">ORGANIZACIÓN</p><nav>${nav.map(([id, label, name]) => `<button class="nav-item ${ui.page === id ? "active" : ""}" data-action="navigate" data-page="${id}" ${ui.page === id ? 'aria-current="page"' : ""}>${icon(name)}<span>${label}</span></button>`).join("")}</nav>
    <div class="sidebar-bottom"><div class="sidebar-note">${icon("leaf")}<strong>Lo que hacemos juntos<br>deja huella.</strong><p>Menos hojas de cálculo.<br>Más tiempo para las personas.</p></div><button class="profile" data-action="logout"><span class="avatar sage">${icon("shield")}</span><span><strong>${roleNames[s.actor.role]}</strong><small>Cerrar sesión ${icon("arrow")}</small></span></button></div></aside>
    <div class="main-shell"><header class="topbar"><span class="breadcrumb">${e(s.settings.name)} <span>/</span><strong>${nav.find(([id]) => id === ui.page)?.[1] ?? nav[0][1]}</strong></span><div class="topbar-actions"><span class="local-status" role="status"><span class="status-dot ${ui.editable ? "" : "disconnected"}"></span>${e(ui.status)}</span><button class="text-button" data-action="refresh">Actualizar</button><button class="mobile-logout text-button" data-action="logout">Salir</button></div></header>
    <main id="main" tabindex="-1">${!ui.editable ? `<div class="error-banner" role="alert">La edición está desactivada hasta verificar la conexión. ${ui.lastRead ? `Última lectura: ${e(ui.lastRead)}.` : ""} No se envían cambios sin conexión.</div>` : ""}
    ${ui.update ? `<div class="prototype-note"><span>Hay una nueva versión de Área.</span><button data-action="update-app">Actualizar app ${icon("arrow")}</button></div>` : ""}
    ${content}<footer class="page-footer"><span>Hecho para servir mejor, juntos.</span><span>${e(s.settings.timezone)} · Datos compartidos</span></footer></main></div>`;
}
function schedule(s: Snapshot, ui: ViewState) {
  const isMine = ui.page === "mine";
  const isAdmin = s.actor.role === "admin";
  const myId = s.actor.volunteerId;
  const dates = [...new Set(s.occurrences.map((o) => o.date))].sort();
  const occurrences = s.occurrences.filter((o) => o.date === ui.date);
  const selectedOccurrence = occurrences.find((o) => o.id === ui.occurrenceId);
  const visible = visibleAssignments(s);
  const daySlots = visible.filter((a) => occurrences.some((o) => o.id === a.occurrenceId));
  const pending = daySlots.filter((a) => !a.volunteerId).length;
  const filled = daySlots.length - pending;
  const availableSlots = visible.filter((a) => a.occurrenceId === ui.occurrenceId);
  const matches = (a: Assignment) => matchesAssignment(s, a, ui);
  const shown = areas.filter((a) => (ui.area === "all" || ui.area === a.id) && availableSlots.some((slot) => slot.areaId === a.id && matches(slot)));
  const actions = `${button("print", "Imprimir rol", false, "calendar")}${button("export", "Exportar datos", true, "download")}`;
  const title = heading(isMine ? "TU TIEMPO TAMBIÉN TRANSFORMA" : "ORGANIZARNOS TAMBIÉN ES CUIDARNOS", isMine ? "Tu lugar en el equipo." : "Cada persona, en su lugar.",
    isMine ? myId ? "Tus participaciones, con el calendario actualizado del equipo." : "Administración debe vincular tu cuenta con un voluntario para mostrar tus participaciones." : "Organiza los roles, acompaña a tu equipo y enfócate en lo que importa.", actions);
  if (!dates.length) return title + `<section class="content-panel">${empty("El equipo empieza aquí", isAdmin ? "Importa tu Excel antes de generar el primer periodo, o comienza con un directorio nuevo." : "Administración aún no ha generado el calendario.",
    isAdmin ? `<div class="empty-actions">${button("import", "Importar Excel", true, "download")}${button("generate", "Generar periodo")}${button("navigate-settings", "Configurar servicios", false, "settings")}</div>` : "")}</section>`;
  const slot = (a: Assignment, area: typeof areas[number]) => {
    const v = s.volunteers.find((p) => p.id === a.volunteerId);
    const edit = ui.editable && canEdit(s, area.id);
    const label = `${v ? "Cambiar" : "Asignar"} ${roleLabel(s, a)} en ${area.name}${v ? `: ${v.name}` : ""}`;
    const content = `${v ? avatar(v, area.color) : `<span class="avatar vacant">${icon("plus")}</span>`}<span class="slot-text"><span class="role-label">${e(roleLabel(s, a))}</span><strong class="${v ? "" : "vacant-name"}">${v ? e(v.name) : "Asignar voluntario"}</strong>${a.note ? `<span class="slot-note">${e(a.note)}</span>` : ""}</span>${edit ? icon("arrow") : ""}`;
    return edit ? `<button class="slot ${v ? "" : "empty-slot"}" data-action="edit-assignment" data-id="${a.id}" aria-label="${e(label)}">${content}</button>` : `<div class="slot ${v ? "" : "empty-slot"}">${content}</div>`;
  };
  return title + `<section class="summary-grid" aria-label="Resumen de la fecha">
    <article class="summary-card"><span class="stat-icon sage">${icon("users")}</span><div><span class="stat-label">Voluntarios activos</span><strong>${s.volunteers.filter((v) => v.active).length}<small>personas que suman</small></strong></div></article>
    <article class="summary-card"><span class="stat-icon lavender">${icon("grid")}</span><div><span class="stat-label">Áreas de servicio</span><strong>5<small>un mismo propósito</small></strong></div></article>
    <article class="summary-card"><span class="stat-icon peach">${icon("check")}</span><div><span class="stat-label">Puestos cubiertos</span><strong>${filled}<span class="stat-denominator">/ ${daySlots.length}</span><small>en ${occurrences.length} servicios del día</small></strong></div></article>
    <button class="summary-card actionable ${ui.pendingOnly ? "selected" : ""}" data-action="pending" aria-pressed="${ui.pendingOnly}"><span class="stat-icon yellow">${icon("clock")}</span><div><span class="stat-label">Por asignar</span><strong>${pending}<small>Ver puestos disponibles</small></strong></div></button></section>
    <section class="schedule-panel" aria-label="Programación de roles"><div class="section-top"><h2>${isMine ? "Mis participaciones" : "El equipo de este servicio"}<span class="subtle">Cada rol cuenta. Cada persona también.</span></h2><div class="mode-switch" role="group" aria-label="Modo de visualización">${(["simple", "advanced"] as const).map((m) => `<button data-action="mode" data-mode="${m}" class="${ui.mode === m ? "active" : ""}" aria-pressed="${ui.mode === m}">${icon(m === "simple" ? "grid" : "settings")} ${m === "simple" ? "Sencillo" : "Avanzado"}</button>`).join("")}</div></div>
    <div class="schedule-toolbar"><div class="date-navigation"><button class="icon-button" data-action="previous" aria-label="Fecha anterior" ${dates.indexOf(ui.date) <= 0 ? "disabled" : ""}>${icon("left")}</button><label class="date-select">${icon("calendar")}<span class="sr-only">Fecha del servicio</span><select id="date" aria-label="Fecha del servicio">${dates.map((d) => `<option value="${d}" ${d === ui.date ? "selected" : ""}>${e(prettyDate(d))}</option>`).join("")}</select></label><button class="icon-button" data-action="next" aria-label="Fecha siguiente" ${dates.indexOf(ui.date) >= dates.length - 1 ? "disabled" : ""}>${icon("arrow")}</button></div><div class="filter-group">${areaFilter(ui.area)}${search(ui.query)}</div></div>
    <div class="service-bar"><div class="service-tabs" role="group" aria-label="Servicio">${occurrences.map((o) => `<button data-action="service" data-id="${o.id}" class="${o.id === ui.occurrenceId ? "active" : ""}" aria-pressed="${o.id === ui.occurrenceId}">${e(o.name)} <span>${o.time}</span></button>`).join("")}</div><span class="service-hint">${icon("clock")} ${selectedOccurrence?.time ?? ""} h</span></div>
    ${s.actor.role !== "admin" ? `<div class="permission-note">${icon("shield")}${s.actor.role === "coordinator" ? `Puedes editar ${s.actor.areas.map((id) => areas.find((a) => a.id === id)?.name).join(", ")}. El resto es de consulta.` : "Puedes consultar los roles; solo administración y coordinación pueden modificarlos."}</div>` : ""}
    ${ui.pendingOnly || ui.query || ui.area !== "all" ? '<div class="active-filters"><span>Filtros activos</span><button data-action="clear">Limpiar filtros</button></div>' : ""}
    ${shown.length ? ui.mode === "simple" ? `<div class="area-grid">${shown.map((area) => {
      const all = availableSlots.filter((a) => a.areaId === area.id);
      const missing = all.filter((a) => !a.volunteerId).length;
      return `<article class="area-card ${area.color}"><div class="area-card-head"><span class="area-icon ${area.color}" aria-hidden="true">${area.symbol}</span><div><h3>${area.name}</h3><p>${all.length} puestos en este servicio</p></div><span class="completion ${missing ? "incomplete" : ""}">${missing ? `${all.length - missing}/${all.length}` : icon("check")}</span></div><div class="slot-list">${all.filter(matches).map((a) => slot(a, area)).join("")}</div><div class="area-card-footer"><span class="tiny-dot ${missing ? "amber" : ""}"></span>${missing ? `${missing} por cubrir` : "Equipo completo"}<span>${canEdit(s, area.id) ? "Tu equipo cuenta contigo" : "Solo consulta"}</span></div></article>`;
    }).join("")}</div>` : `<div class="table-wrap"><table class="assignments-table"><caption class="sr-only">Asignaciones detalladas</caption><thead><tr><th>Área / puesto</th><th>Voluntario</th><th>Estado</th><th>Notas</th><th>Acción</th></tr></thead><tbody>${shown.map((area) => availableSlots.filter((a) => a.areaId === area.id && matches(a)).map((a) => {
      const v = s.volunteers.find((p) => p.id === a.volunteerId);
      return `<tr><td><span class="table-area ${area.color}">${area.name}</span><strong>${e(roleLabel(s, a))}</strong></td><td>${v ? `<span class="person-cell">${avatar(v, area.color)}${e(v.name)}</span>` : "Sin asignar"}</td><td><span class="badge ${v ? "complete" : "pending"}">${v ? "Cubierto" : "Pendiente"}</span></td><td class="notes-cell">${e(a.note) || "—"}</td><td>${ui.editable && canEdit(s, area.id) ? `<button class="text-button" data-action="edit-assignment" data-id="${a.id}" aria-label="Editar ${e(roleLabel(s, a))} en ${area.name}">Editar ${icon("arrow")}</button>` : "Consulta"}</td></tr>`;
    }).join("")).join("")}</tbody></table></div>` : empty(isMine ? "No tienes participaciones en este servicio" : "No encontramos coincidencias", "Prueba con otra fecha, servicio o filtro.")}
    <div class="schedule-bottom"><span>${icon("info")} Los cambios confirmados se guardan en la base de datos compartida.</span><span>${icon("check")} ${e(ui.lastRead)}</span></div></section>`;
}
function myAreaView(s: Snapshot, ui: ViewState) {
  const isAdmin = s.actor.role === "admin";
  const allowed = manageableAreas(s);
  const area = areas.find((a) => a.id === ui.myArea && allowed.includes(a.id)) ?? areas.find((a) => a.id === allowed[0]) ?? areas[0];
  const months = [...new Set(s.occurrences.map((o) => o.date.slice(0, 7)))].sort();
  const selectedMonth = months.includes(ui.month) ? ui.month : (months[0] ?? "");
  const monthIndex = months.indexOf(selectedMonth);
  const actions = `${button("print", "Imprimir rol", false, "calendar")}${button("export", "Exportar datos", true, "download")}`;
  const title = heading(
    "VISTA MENSUAL DEL ÁREA",
    months.length ? `Roles de ${area.name}.` : "Roles de mi área.",
    isAdmin ? "Selecciona un área y revisa o asigna todos los horarios del mes desde un solo lugar." : "Todos los horarios del mes de tu área, listos para asignar o modificar.",
    actions
  );
  if (!months.length) {
    return title + `<section class="content-panel">${empty("El equipo empieza aquí", isAdmin ? "Importa tu Excel antes de generar el primer periodo, o comienza con un directorio nuevo." : "Administración aún no ha generado el calendario.",
      isAdmin ? `<div class="empty-actions">${button("import", "Importar Excel", true, "download")}${button("generate", "Generar periodo")}${button("navigate-settings", "Configurar servicios", false, "settings")}</div>` : "")}</section>`;
  }
  const monthOccurrences = s.occurrences.filter((o) => o.date.slice(0, 7) === selectedMonth).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  const monthDates = [...new Set(monthOccurrences.map((o) => o.date))];
  const monthOccIds = new Set(monthOccurrences.map((o) => o.id));
  const monthSlots = visibleAssignments(s).filter((a) => a.areaId === area.id && monthOccIds.has(a.occurrenceId));
  const pending = monthSlots.filter((a) => !a.volunteerId).length;
  const filled = monthSlots.length - pending;
  const areaVolunteers = s.volunteers.filter((v) => v.active && v.areas.includes(area.id)).length;
  const matches = (a: Assignment) => matchesAssignment(s, a, ui);
  const matchedSlots = monthSlots.filter(matches);
  const editable = ui.editable && canEdit(s, area.id);
  const areaPicker = allowed.length > 1
    ? `<label><span class="sr-only">Seleccionar área</span><select id="my-area" aria-label="Seleccionar área">${allowed.map((id) => {
      const item = areas.find((x) => x.id === id)!;
      return `<option value="${item.id}" ${item.id === area.id ? "selected" : ""}>${item.name}</option>`;
    }).join("")}</select></label>`
    : "";
  const monthLabel = prettyMonth(selectedMonth);
  const slotButton = (a: Assignment, occ: Snapshot["occurrences"][number]) => {
    const v = s.volunteers.find((p) => p.id === a.volunteerId);
    const label = `${v ? "Cambiar" : "Asignar"} ${roleLabel(s, a)} en ${area.name}, ${shortDate(occ.date)} ${occ.time}${v ? `: ${v.name}` : ""}`;
    const content = `${v ? avatar(v, area.color) : `<span class="avatar vacant">${icon("plus")}</span>`}<span class="slot-text"><span class="role-label">${e(roleLabel(s, a))}</span><strong class="${v ? "" : "vacant-name"}">${v ? e(v.name) : "Asignar voluntario"}</strong>${a.note ? `<span class="slot-note">${e(a.note)}</span>` : ""}</span>${editable ? icon("arrow") : ""}`;
    return editable ? `<button class="slot ${v ? "" : "empty-slot"}" data-action="edit-assignment" data-id="${a.id}" aria-label="${e(label)}">${content}</button>` : `<div class="slot ${v ? "" : "empty-slot"}">${content}</div>`;
  };
  let body = "";
  if (!matchedSlots.length) {
    body = empty("No encontramos coincidencias", "Prueba con otro mes, área o filtro.");
  } else if (ui.mode === "simple") {
    body = monthDates.map((d) => {
      const dayOccurrences = monthOccurrences.filter((o) => o.date === d);
      const shownOccurrences = dayOccurrences.filter((o) => monthSlots.some((a) => a.occurrenceId === o.id && matches(a)));
      if (!shownOccurrences.length) return "";
      const dayAll = monthSlots.filter((a) => dayOccurrences.some((o) => o.id === a.occurrenceId));
      const dayMissing = dayAll.filter((a) => !a.volunteerId).length;
      const dayFilled = dayAll.length - dayMissing;
      return `<section class="month-day" data-date="${d}"><div class="month-day-head"><h3>${e(prettyDate(d))}</h3><span class="badge ${dayMissing ? "pending" : "complete"}">${dayMissing ? `${dayFilled}/${dayAll.length} cubiertos · ${dayMissing} por cubrir` : `${dayFilled}/${dayAll.length} · Completo`}</span></div><div class="area-grid">${shownOccurrences.map((occ) => {
        const occAll = monthSlots.filter((a) => a.occurrenceId === occ.id);
        const occMissing = occAll.filter((a) => !a.volunteerId).length;
        return `<article class="area-card ${area.color}" data-occurrence="${occ.id}"><div class="area-card-head"><span class="area-icon ${area.color}" aria-hidden="true">${icon("clock")}</span><div><h3>${e(occ.name)} · ${e(occ.time)}</h3><p>${occAll.length} ${occAll.length === 1 ? "puesto" : "puestos"} en este horario</p></div><span class="completion ${occMissing ? "incomplete" : ""}">${occMissing ? `${occAll.length - occMissing}/${occAll.length}` : icon("check")}</span></div><div class="slot-list">${occAll.filter(matches).map((a) => slotButton(a, occ)).join("")}</div><div class="area-card-footer"><span class="tiny-dot ${occMissing ? "amber" : ""}"></span>${occMissing ? `${occMissing} por cubrir` : "Horario completo"}<span>${area.name}</span></div></article>`;
      }).join("")}</div></section>`;
    }).join("");
  } else {
    const monthPositions = s.positions.filter((p) => p.areaId === area.id && matchedSlots.some((a) => a.positionId === p.id));
    const byOccPos = new Map(monthSlots.map((a) => [`${a.occurrenceId}:${a.positionId}`, a]));
    const shownOccurrences = monthOccurrences.filter((o) => monthPositions.some((p) => {
      const a = byOccPos.get(`${o.id}:${p.id}`);
      return a && matches(a);
    }));
    let previousDate = "";
    body = `<div class="table-wrap"><table class="assignments-table month-matrix"><caption class="sr-only">Roles mensuales de ${area.name} en ${e(monthLabel)}</caption><thead><tr><th scope="col">Fecha</th><th scope="col">Horario</th>${monthPositions.map((p) => `<th scope="col">${e(p.name)}${p.active ? "" : " (inactivo)"}</th>`).join("")}</tr></thead><tbody>${shownOccurrences.map((occ) => {
      const isNewDate = occ.date !== previousDate;
      previousDate = occ.date;
      return `<tr class="${isNewDate ? "month-date-start" : ""}" data-date="${occ.date}" data-occurrence="${occ.id}"><th scope="row" class="matrix-date">${isNewDate ? e(shortDate(occ.date)) : `<span class="sr-only">${e(shortDate(occ.date))}</span>`}</th><td class="matrix-service"><strong>${e(occ.name)}</strong><span>${e(occ.time)}</span></td>${monthPositions.map((p) => {
        const a = byOccPos.get(`${occ.id}:${p.id}`);
        if (!a || !matches(a)) return '<td class="matrix-empty">—</td>';
        const v = s.volunteers.find((person) => person.id === a.volunteerId);
        const label = `${v ? "Cambiar" : "Asignar"} ${roleLabel(s, a)} en ${area.name}, ${shortDate(occ.date)} ${occ.time}${v ? `: ${v.name}` : ""}`;
        const inner = `<span class="matrix-person">${v ? `${avatar(v, area.color)}<span>${e(v.name)}</span>` : '<span class="vacant-name">+ Asignar</span>'}</span>${a.note ? `<span class="matrix-note">${e(a.note)}</span>` : ""}`;
        return `<td>${editable ? `<button class="matrix-slot ${v ? "" : "empty-slot"}" data-action="edit-assignment" data-id="${a.id}" aria-label="${e(label)}">${inner}</button>` : `<div class="matrix-slot ${v ? "" : "empty-slot"}">${inner}</div>`}</td>`;
      }).join("")}</tr>`;
    }).join("")}</tbody></table></div>`;
  }
  return title + `<section class="summary-grid" aria-label="Resumen mensual del área">
    <article class="summary-card"><span class="stat-icon sage">${icon("users")}</span><div><span class="stat-label">Voluntarios en ${area.name}</span><strong>${areaVolunteers}<small>activos en el área</small></strong></div></article>
    <article class="summary-card"><span class="stat-icon ${area.color}">${icon("calendar")}</span><div><span class="stat-label">Horarios del mes</span><strong>${monthOccurrences.length}<small>en ${monthDates.length} ${monthDates.length === 1 ? "fecha" : "fechas"}</small></strong></div></article>
    <article class="summary-card"><span class="stat-icon peach">${icon("check")}</span><div><span class="stat-label">Puestos cubiertos</span><strong>${filled}<span class="stat-denominator">/ ${monthSlots.length}</span><small class="capitalize-text">${e(monthLabel)}</small></strong></div></article>
    <button class="summary-card actionable ${ui.pendingOnly ? "selected" : ""}" data-action="pending" aria-pressed="${ui.pendingOnly}"><span class="stat-icon yellow">${icon("clock")}</span><div><span class="stat-label">Por asignar</span><strong>${pending}<small>Ver puestos disponibles</small></strong></div></button></section>
    <section class="schedule-panel" aria-label="Programación mensual del área"><div class="section-top"><div class="month-heading"><span class="area-icon ${area.color}" aria-hidden="true">${area.symbol}</span><h2>${area.name} · <span class="capitalize-text">${e(monthLabel)}</span><span class="subtle">${monthDates.length} ${monthDates.length === 1 ? "fecha" : "fechas"} · ${monthOccurrences.length} ${monthOccurrences.length === 1 ? "horario" : "horarios"} en el mes</span></h2></div><div class="mode-switch" role="group" aria-label="Modo de visualización">${(["simple", "advanced"] as const).map((m) => `<button data-action="mode" data-mode="${m}" class="${ui.mode === m ? "active" : ""}" aria-pressed="${ui.mode === m}">${icon(m === "simple" ? "grid" : "settings")} ${m === "simple" ? "Sencillo" : "Avanzado"}</button>`).join("")}</div></div>
    <div class="schedule-toolbar"><div class="date-navigation"><button class="icon-button" data-action="prev-month" aria-label="Mes anterior" ${monthIndex <= 0 ? "disabled" : ""}>${icon("left")}</button><label class="date-select">${icon("calendar")}<span class="sr-only">Mes del rol</span><select id="month" aria-label="Mes del rol">${months.map((m) => `<option value="${m}" ${m === selectedMonth ? "selected" : ""}>${e(prettyMonth(m))}</option>`).join("")}</select></label><button class="icon-button" data-action="next-month" aria-label="Mes siguiente" ${monthIndex >= months.length - 1 ? "disabled" : ""}>${icon("arrow")}</button></div><div class="filter-group">${areaPicker}${search(ui.query)}</div></div>
    ${!isAdmin ? `<div class="permission-note">${icon("shield")}Coordinas ${s.actor.areas.map((id) => areas.find((a) => a.id === id)?.name).join(", ")}. Puedes asignar o modificar cualquier horario del mes en ${s.actor.areas.length > 1 ? "tus áreas" : "tu área"}.</div>` : ""}
    ${ui.pendingOnly || ui.query ? '<div class="active-filters"><span>Filtros activos</span><button data-action="clear">Limpiar filtros</button></div>' : ""}
    ${body}
    <div class="schedule-bottom"><span>${icon("info")} Los cambios confirmados se guardan en la base de datos compartida.</span><span>${icon("check")} ${e(ui.lastRead)}</span></div></section>`;
}
function volunteers(s: Snapshot, ui: ViewState) {
  const shown = s.volunteers.filter((v) => (ui.area === "all" || v.areas.includes(ui.area as typeof v.areas[number])) && normalized(v.name).includes(normalized(ui.query)));
  return heading("LAS PERSONAS PRIMERO", "Un equipo que deja huella.", "Una sola lista de voluntarios, con sus áreas y disponibilidad.",
    s.actor.role === "admin" && ui.editable ? button("add-volunteer", "Añadir voluntario", true) : "") +
    `<section class="content-panel"><div class="section-top"><h2>Voluntarios <span class="count-pill">${s.volunteers.length}</span></h2><span class="subtle">Datos visibles para los miembros autorizados</span></div><div class="roster-toolbar">${search(ui.query)}${areaFilter(ui.area)}</div><div class="volunteer-grid">${shown.length ? shown.map((v) => `<article class="volunteer-card">${avatar(v, areas.find((a) => a.id === v.areas[0])?.color ?? "sage")}<div><h3>${e(v.name)}</h3><p>${v.areas.map((id) => areas.find((a) => a.id === id)?.name).join(" · ") || "Sin área"}</p>${v.note ? `<p>${e(v.note)}</p>` : ""}</div><div class="person-actions"><span class="badge ${v.active ? "complete" : "neutral"}">${v.active ? "Activo" : "Inactivo"}</span>${s.actor.role === "admin" && ui.editable ? `<button class="text-button" data-action="edit-volunteer" data-id="${v.id}" aria-label="Editar a ${e(v.name)}">Editar</button>` : ""}</div></article>`).join("") : empty("El directorio está vacío", "Añade una persona o ajusta los filtros.")}</div><div class="panel-note">${icon("shield")} No registres datos de menores ni información sensible en nombres o notas.</div></section>`;
}
function statsView(s: Snapshot, ui: ViewState) {
  const isAdmin = s.actor.role === "admin";
  const stats = computeStats(s, { month: ui.statsMonth, area: ui.area, query: ui.query, sort: ui.statsSort });
  const title = heading(
    "ACOMPAÑAR CON CLARIDAD",
    "Estadísticas de servicio.",
    "Frecuencia mensual de voluntarios, promedios de participación y cobertura por área y horario.",
    button("export", "Exportar datos", true, "download")
  );
  if (!stats.allMonths.length) {
    return title + `<section class="content-panel">${empty("Aún no hay datos para estadísticas", isAdmin ? "Importa tu Excel o genera un periodo para ver gráficas y promedios de servicio." : "Administración aún no ha generado el calendario.",
      isAdmin ? `<div class="empty-actions">${button("import", "Importar Excel", true, "download")}${button("generate", "Generar periodo")}</div>` : "")}</section>`;
  }
  const selectedMonth = ui.statsMonth !== "all" && stats.allMonths.includes(ui.statsMonth) ? ui.statsMonth : "all";
  const multiMonth = stats.scopedMonths.length > 1;
  const periodLabel = selectedMonth === "all"
    ? `Todos los meses (${stats.allMonths.length})`
    : prettyMonth(selectedMonth);
  const scaleMax = Math.max(1, stats.maxCount);
  const avgPct = stats.maxCount > 0 ? Math.min(100, (stats.avgPerParticipant / scaleMax) * 100) : 0;
  const topCaption = stats.topNames.length === 1
    ? stats.topNames[0]
    : stats.topNames.length > 1
      ? `${stats.topNames.length} personas empatadas`
      : "Sin participaciones";
  const monthSelect = `<label class="date-select">${icon("calendar")}<span class="sr-only">Periodo</span><select id="stats-month" aria-label="Periodo"><option value="all" ${selectedMonth === "all" ? "selected" : ""}>Todos los meses (${stats.allMonths.length})</option>${stats.allMonths.map((m) => `<option value="${m}" ${selectedMonth === m ? "selected" : ""}>${e(prettyMonth(m))}</option>`).join("")}</select></label>`;

  const monthlyMax = Math.max(1, ...stats.monthly.map((m) => m.total));
  const colW = Math.max(58, Math.min(96, Math.floor(420 / Math.max(1, stats.monthly.length))));
  const svgW = Math.max(300, stats.monthly.length * colW + 32);
  const chartTop = 28;
  const chartH = 128;
  const chartBottom = chartTop + chartH;
  const barW = Math.min(36, colW - 20);
  const monthBars = stats.monthly.map((m, i) => {
    const xCenter = 16 + i * colW + colW / 2;
    const x = xCenter - barW / 2;
    const totalH = Math.max(4, Math.round((m.total / monthlyMax) * chartH));
    const filledH = m.filled > 0 ? Math.max(4, Math.round((m.filled / monthlyMax) * chartH)) : 0;
    const isSelected = selectedMonth === m.month;
    return `<g>
      <rect x="${x}" y="${chartBottom - totalH}" width="${barW}" height="${totalH}" rx="5" fill="#edf0e7"/>
      ${filledH ? `<rect x="${x}" y="${chartBottom - filledH}" width="${barW}" height="${filledH}" rx="5" fill="${isSelected ? "#4a5b38" : "#65764f"}"/>` : ""}
      <text x="${xCenter}" y="${chartBottom - Math.max(totalH, filledH) - 7}" text-anchor="middle" class="svg-val">${m.filled}/${m.total}</text>
      <text x="${xCenter}" y="${chartBottom + 16}" text-anchor="middle" class="svg-axis ${isSelected ? "svg-axis-active" : ""}">${e(shortMonth(m.month))}</text>
      <text x="${xCenter}" y="${chartBottom + 30}" text-anchor="middle" class="svg-pct">${m.coveragePct}%</text>
    </g>`;
  }).join("");

  const sortOptions: [StatsSort, string][] = [["desc", "Más frecuentes"], ["asc", "Menos"], ["name", "A–Z"]];
  const volunteerBars = stats.volunteers.length ? `<div class="bar-chart" role="list" aria-label="Participaciones por voluntario">${stats.volunteers.map((v) => {
    const color = areas.find((a) => a.id === v.eligibleAreas[0])?.color ?? "sage";
    const totalWidth = stats.maxCount > 0 ? (v.total / scaleMax) * 100 : 0;
    const segments = v.total > 0 ? areas.filter((a) => (v.byArea[a.id] ?? 0) > 0).map((a) => {
      const count = v.byArea[a.id] ?? 0;
      const segPct = (count / v.total) * 100;
      return `<span class="bar-seg seg-${a.color}" style="width:${segPct.toFixed(2)}%" title="${a.name}: ${count}"></span>`;
    }).join("") : "";
    const barLabel = `${v.name}: ${v.total} ${v.total === 1 ? "participación" : "participaciones"}${multiMonth ? `, promedio ${formatAvg(v.avgPerMonth)} por mes` : ""}`;
    return `<div class="bar-row" role="listitem">
      <div class="bar-row-person">${avatar({ id: v.id, name: v.name, active: v.active, areas: v.eligibleAreas, note: "", version: 1 }, color)}<div><strong>${e(v.name)}</strong>${!v.active ? ' <span class="badge neutral">Inactivo</span>' : ""}<span>${v.eligibleAreas.map((id) => areas.find((a) => a.id === id)?.name).join(" · ") || "Sin área"}</span></div></div>
      <div class="bar-track" role="img" aria-label="${e(barLabel)}">
        ${avgPct > 0 ? `<span class="bar-avg-line" style="left:${avgPct.toFixed(1)}%" aria-hidden="true"></span>` : ""}
        ${v.total > 0 ? `<span class="bar-fill" style="width:${totalWidth.toFixed(1)}%">${segments}</span>` : '<span class="bar-zero">Sin participaciones</span>'}
      </div>
      <div class="bar-row-value"><strong>${v.total}</strong>${multiMonth ? `<small>${formatAvg(v.avgPerMonth)}/mes</small>` : `<small>${v.total === 1 ? "vez" : "veces"}</small>`}</div>
    </div>`;
  }).join("")}</div>` : empty("No encontramos voluntarios", "Prueba con otro nombre, área o periodo.");

  const tableRows = stats.volunteers.map((v) => {
    const color = areas.find((a) => a.id === v.eligibleAreas[0])?.color ?? "sage";
    const servedAreas = areas.filter((a) => (v.byArea[a.id] ?? 0) > 0).map((a) => `${a.name} (${v.byArea[a.id]})`).join(", ");
    return `<tr>
      <td><span class="person-cell">${avatar({ id: v.id, name: v.name, active: v.active, areas: v.eligibleAreas, note: "", version: 1 }, color)}<span>${e(v.name)}${!v.active ? ' <span class="badge neutral">Inactivo</span>' : ""}</span></span></td>
      ${stats.scopedMonths.map((m) => {
        const count = v.byMonth[m] ?? 0;
        return `<td class="num-cell ${count ? "" : "muted-num"}">${count}</td>`;
      }).join("")}
      <td class="num-cell"><strong>${v.total}</strong></td>
      <td class="num-cell">${formatAvg(v.avgPerMonth)}</td>
      <td class="notes-cell">${e(servedAreas) || "—"}</td>
    </tr>`;
  }).join("");

  return title + `<section class="summary-grid" aria-label="Resumen de estadísticas">
    <article class="summary-card"><span class="stat-icon peach">${icon("check")}</span><div><span class="stat-label">Participaciones</span><strong>${stats.filledSlots}<span class="stat-denominator">/ ${stats.totalSlots}</span><small>${stats.coveragePct}% de cobertura</small></strong></div></article>
    <article class="summary-card"><span class="stat-icon sage">${icon("chart")}</span><div><span class="stat-label">Promedio por voluntario</span><strong>${formatAvg(stats.avgPerParticipant)}<small>${multiMonth ? `${formatAvg(stats.avgPerMonthPerParticipant)} / mes por persona` : "entre quienes sirvieron"}</small></strong></div></article>
    <article class="summary-card"><span class="stat-icon lavender">${icon("users")}</span><div><span class="stat-label">Voluntarios activos</span><strong>${stats.participatingCount}<span class="stat-denominator">/ ${stats.eligibleCount}</span><small>${stats.idleCount ? `${stats.idleCount} sin participaciones` : "Todos han participado"}</small></strong></div></article>
    <article class="summary-card"><span class="stat-icon yellow">${icon("clock")}</span><div><span class="stat-label">Mayor frecuencia</span><strong>${stats.maxCount}<small>${e(topCaption)}</small></strong></div></article></section>

    <section class="content-panel stats-main" aria-label="Gráfica de participaciones por voluntario">
      <div class="section-top">
        <h2>Servicios por voluntario<span class="subtle capitalize-text">${e(periodLabel)} · Promedio: ${formatAvg(stats.avgPerParticipant)} ${stats.avgPerParticipant === 1 ? "vez" : "veces"}${multiMonth ? ` (${formatAvg(stats.avgPerMonthPerParticipant)}/mes)` : ""}</span></h2>
        <div class="mode-switch" role="group" aria-label="Ordenar voluntarios">${sortOptions.map(([key, label]) => `<button data-action="stats-sort" data-sort="${key}" class="${ui.statsSort === key ? "active" : ""}" aria-pressed="${ui.statsSort === key}">${label}</button>`).join("")}</div>
      </div>
      <div class="schedule-toolbar stats-toolbar"><div class="date-navigation">${monthSelect}</div><div class="filter-group">${areaFilter(ui.area)}${search(ui.query)}</div></div>
      ${selectedMonth !== "all" || ui.area !== "all" || ui.query ? '<div class="active-filters"><span>Filtros activos</span><button data-action="clear">Limpiar filtros</button></div>' : ""}
      <div class="stats-legend" aria-label="Leyenda de áreas y promedio">
        ${areas.map((a) => `<span><i class="legend-dot seg-${a.color}"></i>${a.name}</span>`).join("")}
        ${avgPct > 0 ? `<span><i class="legend-avg"></i>Promedio (${formatAvg(stats.avgPerParticipant)})</span>` : ""}
      </div>
      ${volunteerBars}
    </section>

    <div class="stats-grid">
      <section class="content-panel" aria-label="Participaciones por mes">
        <div class="section-top"><h2>${icon("calendar")} Evolución mensual<span class="subtle">Promedio: ${formatAvg(stats.avgTeamPerMonth)} puestos/mes · ${formatAvg(stats.avgVolunteersPerMonth)} voluntarios/mes</span></h2><span class="badge complete">${stats.allMonths.length} ${stats.allMonths.length === 1 ? "mes" : "meses"}</span></div>
        <div class="svg-chart-wrap"><svg class="month-svg-chart" viewBox="0 0 ${svgW} 200" role="img" aria-label="Gráfica de puestos cubiertos y totales por mes">
          <line x1="12" y1="${chartTop}" x2="${svgW - 12}" y2="${chartTop}" stroke="#edf0e7" stroke-width="1"/>
          <line x1="12" y1="${chartTop + chartH / 2}" x2="${svgW - 12}" y2="${chartTop + chartH / 2}" stroke="#edf0e7" stroke-width="1" stroke-dasharray="3 3"/>
          <line x1="12" y1="${chartBottom}" x2="${svgW - 12}" y2="${chartBottom}" stroke="#dfe4d6" stroke-width="1"/>
          ${monthBars}
        </svg></div>
        <div class="stats-legend compact"><span><i class="legend-dot seg-olive"></i>Cubiertos</span><span><i class="legend-dot seg-track"></i>Total de puestos</span></div>
      </section>

      <section class="content-panel" aria-label="Distribución por área y horario">
        <div class="section-top"><h2>${icon("grid")} Cobertura por área y horario</h2><span class="subtle capitalize-text">${e(periodLabel)}</span></div>
        <div class="breakdown-body">
          <h3 class="breakdown-title">Por área</h3>
          <div class="mini-bars">${stats.byArea.map((a) => `<div class="mini-bar-row"><div class="mini-bar-head"><span>${a.name}</span><strong>${a.filled}/${a.total} <small>(${a.coveragePct}%)</small></strong></div><div class="progress-track"><span class="seg-${a.color}" style="width:${a.coveragePct}%"></span></div></div>`).join("")}</div>
          <h3 class="breakdown-title">Por horario de servicio</h3>
          <div class="mini-bars">${stats.byTime.length ? stats.byTime.map((t) => `<div class="mini-bar-row"><div class="mini-bar-head"><span>${e(t.label)}</span><strong>${t.filled} <small>(${t.sharePct}%)</small></strong></div><div class="progress-track"><span class="seg-olive" style="width:${t.sharePct}%"></span></div></div>`).join("") : '<p class="subtle">Sin horarios en este periodo.</p>'}</div>
        </div>
      </section>
    </div>

    <section class="content-panel stats-table-panel" aria-label="Detalle mensual por voluntario">
      <div class="section-top"><h2>${icon("board")} Detalle mensual por voluntario <span class="count-pill">${stats.volunteers.length}</span></h2><span class="subtle">Participaciones por mes y promedio mensual</span></div>
      ${stats.volunteers.length ? `<div class="table-wrap"><table class="assignments-table stats-table"><caption class="sr-only">Detalle mensual de servicio por voluntario</caption><thead><tr><th scope="col">Voluntario</th>${stats.scopedMonths.map((m) => `<th scope="col" class="num-cell capitalize-text">${e(shortMonth(m))}</th>`).join("")}<th scope="col" class="num-cell">Total</th><th scope="col" class="num-cell">Promedio / mes</th><th scope="col">Áreas servidas</th></tr></thead><tbody>${tableRows}</tbody></table></div>` : empty("Sin registros para mostrar", "Ajusta los filtros para ver el detalle.")}
      <div class="panel-note">${icon("info")} El promedio por mes se calcula sobre ${stats.scopedMonths.length === 1 ? "el mes seleccionado" : `los ${stats.scopedMonths.length} meses del calendario`}.</div>
    </section>`;
}
function attendanceView(s: Snapshot, ui: ViewState) {
  const isAdmin = s.actor.role === "admin";
  const isCoordinator = s.actor.role === "coordinator";
  const isVolunteer = s.actor.role === "volunteer";
  const isObserver = s.actor.role === "observer";
  const currentDay = today(s.settings.timezone);
  const canAddAny = ui.editable && canRecordAnyAttendance(s, currentDay);
  const scopedSnapshot: Snapshot = isVolunteer
    ? { ...s, occurrences: s.occurrences.filter((o) => o.date === currentDay), attendance: s.attendance.filter((r) => r.date === currentDay) }
    : s;
  const data = computeAttendance(scopedSnapshot, { year: ui.attYear, month: ui.attMonth, time: ui.attTime, group: ui.attGroup });
  const actions = `${canAddAny ? button("add-attendance", "Registrar asistencia", true, "plus") : ""}${button("export", "Exportar datos", !canAddAny, "download")}`;
  const title = heading(
    "CADA NIÑO CUENTA",
    "Asistencia Kids.",
    "Conteo por reunión en Babies, Kinder, Kids y Preteens, con promedios y tendencias por horario, día, mes y año.",
    actions
  );
  if (!scopedSnapshot.occurrences.length && !scopedSnapshot.attendance.length && !canAddAny) {
    return title + `<section class="content-panel">${empty("Aún no hay reuniones en el calendario", "Administración aún no ha generado el calendario ni registrado asistencias.")}</section>`;
  }

  const selectedYear = ui.attYear !== "all" && data.allYears.includes(ui.attYear) ? ui.attYear : "all";
  const selectedMonth = ui.attMonth !== "all" && data.availableMonths.includes(ui.attMonth) ? ui.attMonth : "all";
  const selectedTime = ui.attTime !== "all" && data.availableTimes.some((t) => t.key === ui.attTime) ? ui.attTime : "all";
  const activeGroups = ui.attGroup === "all" ? kidGroups : kidGroups.filter((g) => g.id === ui.attGroup);
  const groupTitle = ui.attGroup === "all" ? "Todos los grupos" : kidGroups.find((g) => g.id === ui.attGroup)?.name ?? "Grupo";

  const buckets = ui.attGranularity === "meeting" ? data.byMeeting : ui.attGranularity === "day" ? data.byDay : data.byMonth;
  const formatBucketAxis = (label: string) => ui.attGranularity === "month" ? shortMonth(label) : shortDate(label);
  const granularityOptions: [AttendanceGranularity, string][] = [["meeting", "Por reunión"], ["day", "Por día"], ["month", "Por mes"]];

  // Stacked vertical bar chart SVG
  let stackedChart = empty("Aún no hay registros de asistencia", canAddAny ? "Registra la primera reunión para ver las gráficas, promedios y tendencias." : "Cuando coordinación o Check-in registren una reunión, aparecerá aquí.", canAddAny ? button("add-attendance", "Registrar asistencia", true) : "");
  if (buckets.length) {
    const maxVal = Math.max(1, ...buckets.map((b) => b.total));
    const avgVal = buckets.reduce((sum, b) => sum + b.total, 0) / buckets.length;
    const colW = Math.max(60, Math.min(92, Math.floor(680 / Math.max(1, buckets.length))));
    const svgW = Math.max(320, buckets.length * colW + 44);
    const chartTop = 28;
    const chartH = 142;
    const chartBottom = chartTop + chartH;
    const barW = Math.min(36, colW - 20);
    const avgY = chartBottom - (avgVal / maxVal) * chartH;
    const columns = buckets.map((b, i) => {
      const xCenter = 22 + i * colW + colW / 2;
      const x = xCenter - barW / 2;
      let yCursor = chartBottom;
      const rects = activeGroups.map((g) => {
        const val = b.counts[g.id];
        if (!val) return "";
        const h = Math.max(2, (val / maxVal) * chartH);
        yCursor -= h;
        return `<rect x="${x}" y="${yCursor.toFixed(1)}" width="${barW}" height="${h.toFixed(1)}" rx="2" fill="${g.hex}"><title>${g.name}: ${val}</title></rect>`;
      }).join("");
      const topY = b.total > 0 ? Math.min(yCursor, chartBottom - 4) : chartBottom;
      return `<g>${rects}
        <text x="${xCenter}" y="${(topY - 7).toFixed(1)}" text-anchor="middle" class="svg-val">${b.total}</text>
        <text x="${xCenter}" y="${chartBottom + 16}" text-anchor="middle" class="svg-axis">${e(formatBucketAxis(b.label))}</text>
        <text x="${xCenter}" y="${chartBottom + 30}" text-anchor="middle" class="svg-pct">${e(b.sublabel)}</text>
      </g>`;
    }).join("");
    stackedChart = `<div class="svg-chart-wrap"><svg class="month-svg-chart" viewBox="0 0 ${svgW} 214" role="img" aria-label="Gráfica apilada de asistencia Kids ${e(groupTitle)}">
      <line x1="16" y1="${chartTop}" x2="${svgW - 16}" y2="${chartTop}" stroke="#edf0e7" stroke-width="1"/>
      <line x1="16" y1="${chartTop + chartH / 2}" x2="${svgW - 16}" y2="${chartTop + chartH / 2}" stroke="#edf0e7" stroke-width="1" stroke-dasharray="3 3"/>
      <line x1="16" y1="${chartBottom}" x2="${svgW - 16}" y2="${chartBottom}" stroke="#dfe4d6" stroke-width="1"/>
      ${columns}
      ${avgVal > 0 ? `<line x1="16" y1="${avgY.toFixed(1)}" x2="${svgW - 16}" y2="${avgY.toFixed(1)}" stroke="#4a5b38" stroke-width="1.5" stroke-dasharray="4 4"/><text x="${svgW - 18}" y="${Math.max(14, avgY - 5).toFixed(1)}" text-anchor="end" class="svg-avg-label">Prom. ${formatAvg(avgVal)}</text>` : ""}
    </svg></div>`;
  }

  // Multi-line SVG trend chart by group
  let trendChart = `<div class="breakdown-body"><p class="subtle">Registra al menos una reunión para ver la tendencia por grupo.</p></div>`;
  if (buckets.length) {
    const trendMax = Math.max(1, ...buckets.flatMap((b) => activeGroups.map((g) => b.counts[g.id])));
    const stepW = Math.max(58, Math.min(110, Math.floor(660 / Math.max(1, buckets.length))));
    const padL = 38;
    const padR = 24;
    const svgW = Math.max(340, padL + padR + Math.max(1, buckets.length - 1) * stepW + (buckets.length === 1 ? 120 : 0));
    const chartTop = 24;
    const chartH = 140;
    const chartBottom = chartTop + chartH;
    const xAt = (idx: number) => buckets.length === 1 ? svgW / 2 : padL + idx * stepW;
    const yAt = (val: number) => chartBottom - (val / trendMax) * chartH;
    const lines = activeGroups.map((g) => {
      const pts = buckets.map((b, i) => ({ x: xAt(i), y: yAt(b.counts[g.id]), val: b.counts[g.id] }));
      const polyline = pts.length >= 2
        ? `<polyline fill="none" stroke="${g.hex}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" points="${pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")}"/>`
        : "";
      const dots = pts.map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="white" stroke="${g.hex}" stroke-width="2.2"><title>${g.name}: ${p.val}</title></circle>${activeGroups.length === 1 ? `<text x="${p.x.toFixed(1)}" y="${(p.y - 9).toFixed(1)}" text-anchor="middle" class="svg-val">${p.val}</text>` : ""}`).join("");
      return `<g>${polyline}${dots}</g>`;
    }).join("");
    const xLabels = buckets.map((b, i) => `<text x="${xAt(i).toFixed(1)}" y="${chartBottom + 18}" text-anchor="middle" class="svg-axis">${e(formatBucketAxis(b.label))}</text><text x="${xAt(i).toFixed(1)}" y="${chartBottom + 31}" text-anchor="middle" class="svg-pct">${e(b.sublabel)}</text>`).join("");
    trendChart = `<div class="svg-chart-wrap"><svg class="month-svg-chart" viewBox="0 0 ${svgW} 206" role="img" aria-label="Tendencia de asistencia por grupo">
      <line x1="${padL}" y1="${chartTop}" x2="${svgW - padR}" y2="${chartTop}" stroke="#edf0e7" stroke-width="1"/>
      <text x="${padL - 8}" y="${chartTop + 3}" text-anchor="end" class="svg-pct">${trendMax}</text>
      <line x1="${padL}" y1="${chartTop + chartH / 2}" x2="${svgW - padR}" y2="${chartTop + chartH / 2}" stroke="#edf0e7" stroke-width="1" stroke-dasharray="3 3"/>
      <text x="${padL - 8}" y="${chartTop + chartH / 2 + 3}" text-anchor="end" class="svg-pct">${formatAvg(trendMax / 2)}</text>
      <line x1="${padL}" y1="${chartBottom}" x2="${svgW - padR}" y2="${chartBottom}" stroke="#dfe4d6" stroke-width="1"/>
      <text x="${padL - 8}" y="${chartBottom + 3}" text-anchor="end" class="svg-pct">0</text>
      ${lines}
      ${xLabels}
    </svg></div>`;
  }

  const timeMax = Math.max(1, ...data.byTime.map((t) => t.avgPerMeeting));
  const timeBars = data.byTime.length ? `<div class="mini-bars">${data.byTime.map((t) => {
    const pct = (t.avgPerMeeting / timeMax) * 100;
    const sumGroups = activeGroups.reduce((sum, g) => sum + t.avgCounts[g.id], 0);
    const segs = sumGroups > 0 ? activeGroups.map((g) => {
      const w = (t.avgCounts[g.id] / sumGroups) * 100;
      return w > 0 ? `<span class="bar-seg seg-${g.color}" style="width:${w.toFixed(2)}%" title="${g.name}: prom. ${formatAvg(t.avgCounts[g.id])}"></span>` : "";
    }).join("") : "";
    return `<div class="mini-bar-row">
      <div class="mini-bar-head"><span>${e(t.label)} <small>(${t.meetings} ${t.meetings === 1 ? "reunión" : "reuniones"})</small></span><strong>prom. ${formatAvg(t.avgPerMeeting)} / reunión</strong></div>
      <div class="bar-track compact-track">${t.avgPerMeeting > 0 ? `<span class="bar-fill" style="width:${pct.toFixed(1)}%">${segs}</span>` : '<span class="bar-zero">0</span>'}</div>
      <p class="group-breakdown-line">${activeGroups.map((g) => `${g.name}: <strong>${formatAvg(t.avgCounts[g.id])}</strong>`).join(" · ")}</p>
    </div>`;
  }).join("")}</div>` : '<p class="subtle">Aún no hay reuniones registradas en este periodo.</p>';

  const monthMax = Math.max(1, ...data.byMonth.map((m) => m.total));
  const yearSection = data.byYear.length ? `<div class="year-cards">${data.byYear.map((y) => `<div class="year-card">
    <div class="year-card-head"><strong>Año ${y.year}</strong><span class="badge complete">${y.meetings} ${y.meetings === 1 ? "reunión" : "reuniones"}</span></div>
    <div class="year-metrics">
      <div><span>Prom. / reunión</span><strong>${formatAvg(y.avgPerMeeting)}</strong></div>
      <div><span>Prom. / día</span><strong>${formatAvg(y.avgPerDay)}</strong></div>
      <div><span>Prom. / mes</span><strong>${formatAvg(y.avgPerMonth)}</strong></div>
      <div><span>Acumulado</span><strong>${y.total}</strong></div>
    </div>
    <p class="group-breakdown-line">${activeGroups.map((g) => `${g.name}: <strong>${formatAvg(y.avgCounts[g.id])}</strong>/reunión`).join(" · ")}</p>
  </div>`).join("")}</div>` : '<p class="subtle">Sin registros anuales aún.</p>';

  const monthAvgBars = data.byMonth.length ? `<div class="mini-bars">${data.byMonth.map((m) => `<div class="mini-bar-row">
    <div class="mini-bar-head"><span class="capitalize-text">${e(prettyMonth(m.label))}</span><strong>prom. ${formatAvg(m.avgPerMeeting)}/reunión <small>· ${formatAvg(m.total / Math.max(1, m.days))}/día · ${m.total} total</small></strong></div>
    <div class="progress-track"><span class="seg-olive" style="width:${((m.total / monthMax) * 100).toFixed(1)}%"></span></div>
  </div>`).join("")}</div>` : '<p class="subtle">Sin registros mensuales aún.</p>';

  const tableRows = [...data.rows].reverse().map((row) => {
    const canEditRow = ui.editable && canRecordAttendanceDate(s, row.slot.date, currentDay);
    const hasRec = row.record !== null;
    const actionLabel = `${hasRec ? "Editar" : "Registrar"} asistencia del ${shortDate(row.slot.date)} ${row.slot.time}`;
    return `<tr>
      <td class="capitalize-text"><strong>${e(shortDate(row.slot.date))}</strong>${row.slot.occurrenceId ? "" : ' <span class="badge neutral">Histórico</span>'}</td>
      <td>${e(row.slot.name)} · ${e(row.slot.time)}</td>
      <td class="num-cell ${hasRec ? "" : "muted-num"}">${hasRec ? row.counts.babies : "—"}</td>
      <td class="num-cell ${hasRec ? "" : "muted-num"}">${hasRec ? row.counts.kinder : "—"}</td>
      <td class="num-cell ${hasRec ? "" : "muted-num"}">${hasRec ? row.counts.kids : "—"}</td>
      <td class="num-cell ${hasRec ? "" : "muted-num"}">${hasRec ? row.counts.preteens : "—"}</td>
      <td class="num-cell">${hasRec ? `<strong>${row.total}</strong>` : '<span class="badge pending">Pendiente</span>'}</td>
      <td class="notes-cell">${e(row.record?.note) || "—"}</td>
      <td>${canEditRow ? `<button class="text-button" data-action="edit-attendance" data-id="${e(row.slot.key)}" aria-label="${e(actionLabel)}">${hasRec ? "Editar" : "Registrar"} ${icon("arrow")}</button>` : "Consulta"}</td>
    </tr>`;
  }).join("");

  const hasFilters = selectedYear !== "all" || selectedMonth !== "all" || selectedTime !== "all" || ui.attGroup !== "all";
  const peakSubtitle = data.peakRow ? `${shortDate(data.peakRow.slot.date)} · ${data.peakRow.slot.time}` : "Sin registros aún";

  return title + `<section class="summary-grid" aria-label="Resumen de asistencia Kids">
    <article class="summary-card"><span class="stat-icon peach">${icon("kids")}</span><div><span class="stat-label">Promedio por reunión</span><strong>${formatAvg(data.avgPerMeeting)}<small>${data.recordedMeetings} de ${data.totalMeetings} reuniones con dato</small></strong></div></article>
    <article class="summary-card"><span class="stat-icon sage">${icon("calendar")}</span><div><span class="stat-label">Promedio por día</span><strong>${formatAvg(data.avgPerDay)}<small>en ${data.recordedDays} ${data.recordedDays === 1 ? "día registrado" : "días registrados"}</small></strong></div></article>
    <article class="summary-card"><span class="stat-icon lavender">${icon("chart")}</span><div><span class="stat-label">Promedio por mes</span><strong>${formatAvg(data.avgPerMonth)}<small>${data.recordedYears > 1 ? `${formatAvg(data.avgPerYear)} / año` : `${data.totalValue} acumulado`}</small></strong></div></article>
    <article class="summary-card"><span class="stat-icon yellow">${icon("clock")}</span><div><span class="stat-label">Mayor asistencia</span><strong>${data.peakValue}<small class="capitalize-text">${e(peakSubtitle)}</small></strong></div></article></section>

    <section class="content-panel stats-main" aria-label="Gráfica de asistencia por reunión">
      <div class="section-top">
        <h2>Asistencia Kids · ${e(groupTitle)}<span class="subtle">Distribución de Babies, Kinder, Kids y Preteens</span></h2>
        <div class="mode-switch" role="group" aria-label="Agrupar gráficas">${granularityOptions.map(([key, label]) => `<button data-action="att-granularity" data-granularity="${key}" class="${ui.attGranularity === key ? "active" : ""}" aria-pressed="${ui.attGranularity === key}">${label}</button>`).join("")}</div>
      </div>
      <div class="schedule-toolbar attendance-toolbar">
        <div class="attendance-filters">
          <label><span class="sr-only">Año</span><select id="att-year" aria-label="Año"><option value="all" ${selectedYear === "all" ? "selected" : ""}>Todos los años</option>${data.allYears.map((y) => `<option value="${y}" ${selectedYear === y ? "selected" : ""}>${y}</option>`).join("")}</select></label>
          <label><span class="sr-only">Mes</span><select id="att-month" aria-label="Mes"><option value="all" ${selectedMonth === "all" ? "selected" : ""}>Todos los meses</option>${data.availableMonths.map((m) => `<option value="${m}" ${selectedMonth === m ? "selected" : ""}>${e(prettyMonth(m))}</option>`).join("")}</select></label>
          <label><span class="sr-only">Horario</span><select id="att-time" aria-label="Horario"><option value="all" ${selectedTime === "all" ? "selected" : ""}>Todos los horarios</option>${data.availableTimes.map((t) => `<option value="${e(t.key)}" ${selectedTime === t.key ? "selected" : ""}>${e(t.label)}</option>`).join("")}</select></label>
          <label><span class="sr-only">Grupo</span><select id="att-group" aria-label="Grupo"><option value="all" ${ui.attGroup === "all" ? "selected" : ""}>Todos los grupos</option>${kidGroups.map((g) => `<option value="${g.id}" ${ui.attGroup === g.id ? "selected" : ""}>${g.name}</option>`).join("")}</select></label>
        </div>
      </div>
      ${isVolunteer ? `<div class="permission-note">${icon("shield")}Como voluntario en Check-in hoy, ves y registras únicamente la asistencia del día corriente (${e(prettyDate(currentDay))}).</div>` : isCoordinator ? `<div class="permission-note">${icon("shield")}Puedes consultar todo el historial y registrar o modificar asistencia del mes corriente (${e(prettyMonth(currentDay.slice(0, 7)))}).</div>` : isObserver ? `<div class="permission-note">${icon("shield")}Perfil de observador: puedes consultar las gráficas y registros de asistencia sin modificar datos.</div>` : isAdmin ? `<div class="permission-note">${icon("shield")}Como administrador puedes registrar asistencia de cualquier fecha, incluidos meses o años anteriores sin calendario generado.</div>` : ""}
      ${hasFilters ? '<div class="active-filters"><span>Filtros activos</span><button data-action="clear">Limpiar filtros</button></div>' : ""}
      <div class="stats-legend" aria-label="Leyenda de grupos">
        ${activeGroups.map((g) => `<span><i class="legend-dot seg-${g.color}"></i>${g.name} (prom. ${formatAvg(data.groupAverages[g.id])}/reunión)</span>`).join("")}
        ${buckets.length ? `<span><i class="legend-avg"></i>Promedio del periodo</span>` : ""}
      </div>
      ${stackedChart}
    </section>

    <section class="content-panel stats-main" aria-label="Tendencia de asistencia por grupo">
      <div class="section-top">
        <h2>${icon("chart")} Tendencia por grupo<span class="subtle">Evolución de Babies, Kinder, Kids y Preteens (${ui.attGranularity === "meeting" ? "por reunión" : ui.attGranularity === "day" ? "por día" : "por mes"})</span></h2>
        <div class="mode-switch" role="group" aria-label="Escala de tendencia">${granularityOptions.map(([key, label]) => `<button data-action="att-granularity" data-granularity="${key}" class="${ui.attGranularity === key ? "active" : ""}" aria-pressed="${ui.attGranularity === key}">${label}</button>`).join("")}</div>
      </div>
      <div class="stats-legend">${activeGroups.map((g) => `<span><i class="legend-dot seg-${g.color}"></i>${g.name}: ${data.groupTotals[g.id]} total</span>`).join("")}</div>
      ${trendChart}
    </section>

    <div class="stats-grid">
      <section class="content-panel" aria-label="Promedios por horario">
        <div class="section-top"><h2>${icon("clock")} Promedios por horario</h2><span class="subtle">Por reunión y grupo</span></div>
        <div class="breakdown-body">${timeBars}</div>
      </section>

      <section class="content-panel" aria-label="Promedios por mes y por año">
        <div class="section-top"><h2>${icon("calendar")} Promedios por mes y año</h2><span class="subtle">${e(groupTitle)}</span></div>
        <div class="breakdown-body">
          <h3 class="breakdown-title">Resumen anual</h3>
          ${yearSection}
          <h3 class="breakdown-title">Promedio por mes</h3>
          ${monthAvgBars}
        </div>
      </section>
    </div>

    <section class="content-panel stats-table-panel" aria-label="Registro de asistencia por reunión">
      <div class="section-top"><h2>${icon("board")} Reuniones y registros <span class="count-pill">${data.recordedMeetings}/${data.totalMeetings}</span></h2>${canAddAny ? button("add-attendance", "Registrar asistencia", false, "plus") : '<span class="subtle">Solo consulta</span>'}</div>
      ${data.rows.length ? `<div class="table-wrap"><table class="assignments-table stats-table"><caption class="sr-only">Asistencia Kids por reunión</caption><thead><tr><th scope="col">Fecha</th><th scope="col">Horario</th><th scope="col" class="num-cell">Babies</th><th scope="col" class="num-cell">Kinder</th><th scope="col" class="num-cell">Kids</th><th scope="col" class="num-cell">Preteens</th><th scope="col" class="num-cell">Total</th><th scope="col">Notas</th><th scope="col">Acción</th></tr></thead><tbody>${tableRows}</tbody></table></div>` : empty("Sin reuniones con estos filtros", "Ajusta el año, mes u horario para ver las reuniones.")}
      <div class="panel-note">${icon("shield")} Solo se registran cantidades por grupo; no anotes nombres ni información personal de menores.</div>
    </section>`;
}
function activity(s: Snapshot) {
  return heading("CAMBIOS CLAROS, EQUIPOS TRANQUILOS", "Lo que ha cambiado.", "Movimientos registrados por el servidor, con fecha y responsable.") +
    `<section class="content-panel"><div class="section-top"><h2>Los últimos 100 movimientos</h2><span class="badge complete">Compartido</span></div>${s.activity.length ? `<ol class="activity-list">${s.activity.map((a) => `<li><span class="activity-symbol">${icon("check")}</span><div><strong>${e(a.text)}</strong><p>${e(a.detail)}</p><time datetime="${e(a.at)}">${e(new Date(a.at).toLocaleString("es-MX", { timeZone: s.settings.timezone, dateStyle: "medium", timeStyle: "short" }))} · ${e(a.actor)}</time></div></li>`).join("")}</ol>` : empty("Aquí empieza la historia", "Los cambios aparecerán al empezar a organizar el equipo.")}</section>`;
}
function settings(s: Snapshot, ui: ViewState) {
  const admin = s.actor.role === "admin" && ui.editable;
  return heading("SIMPLE POR FUERA, BIEN PENSADO POR DENTRO", "Un espacio a tu medida.", "Los cambios de configuración conservan las participaciones ya generadas.") +
    `<div class="settings-grid"><section class="content-panel"><div class="section-top"><h2>${icon("leaf")} Tu comunidad</h2>${admin ? button("edit-settings", "Editar", false, "settings") : ""}</div><div class="settings-body"><h3>${e(s.settings.name)}</h3><p>Zona horaria: <strong>${e(s.settings.timezone)}</strong></p><p>Tu perfil: <strong>${roleNames[s.actor.role]}</strong>. Los permisos se verifican en el servidor.</p><div class="empty-actions">${admin ? button("generate", "Generar periodo", true) : ""}${button("logout", "Cerrar sesión", false, "shield")}</div></div></section>
    <section class="content-panel"><div class="section-top"><h2>${icon("calendar")} Servicios</h2>${admin ? button("add-service", "Añadir") : ""}</div><div class="settings-body"><p>Las plantillas definen los servicios nuevos. Las fechas ya creadas conservan su nombre y horario originales.</p><div class="service-list">${s.services.map((v) => `<div><span class="stat-icon ${v.active ? "sage" : "neutral"}">${icon("clock")}</span><div><strong>${e(v.name)}</strong><p>${dayNames[v.day]} · ${v.time} · ${v.active ? "Activo" : "Inactivo"}</p></div>${admin ? `<button class="text-button" data-action="edit-service" data-id="${v.id}">Editar ${icon("arrow")}</button>` : ""}</div>`).join("")}</div></div></section>
    <section class="content-panel"><div class="section-top"><h2>${icon("grid")} Puestos por área</h2>${admin ? button("add-position", "Añadir") : ""}</div><div class="settings-body"><p>Los puestos inactivos sin asignar se ocultan del calendario. Las asignaciones existentes se conservan marcadas como inactivas. Al regenerar se añaden los puestos activos que falten.</p>${areas.map((a) => `<h3 class="positions-area">${a.name}</h3><div class="position-list">${s.positions.filter((p) => p.areaId === a.id).map((p) => `<div><span>${e(p.name)}${!p.active ? ' <span class="badge neutral">Inactivo</span>' : ""}</span>${admin ? `<button class="text-button" data-action="edit-position" data-id="${p.id}">Editar</button>` : ""}</div>`).join("")}</div>`).join("")}</div></section>
    ${s.actor.role === "admin" ? `<section class="content-panel"><div class="section-top"><h2>${icon("shield")} Acceso del equipo</h2>${admin ? button("add-grant", "Autorizar") : ""}</div><div class="settings-body"><p>Autorizar un correo no envía una invitación. Comparte la dirección de la app; cada persona entra con la cuenta de Google autorizada.</p><div class="grant-list">${s.grants.map((g) => `<article><div><strong>${e(g.email)}</strong><p>${roleNames[g.role]} · ${g.active ? "Activo" : "Revocado"}${g.areas.length ? ` · ${g.areas.map((id) => areas.find((a) => a.id === id)?.name).join(", ")}` : ""}</p><p>${g.volunteerId ? e(s.volunteers.find((v) => v.id === g.volunteerId)?.name) : "Sin vínculo a un voluntario"}</p></div>${admin ? `<button class="text-button" data-action="edit-grant" data-id="${g.id}" aria-label="Editar acceso ${e(g.email)}">Editar</button>` : ""}</article>`).join("")}</div></div></section>
    <section class="content-panel"><div class="section-top"><h2>${icon("download")} Datos y migración</h2></div><div class="settings-body"><p>Importación inicial del formato Rol_x_area. Solo se permite si no hay voluntarios ni calendario. La previsualización no envía el archivo a ningún servidor.</p><div class="empty-actions">${admin && !s.volunteers.length && !s.occurrences.length ? button("import", "Importar Excel", true, "download") : ""}${button("export", "Exportar JSON", false, "download")}</div><p>El JSON es una copia legible de la agenda y configuración que puedes consultar, no un respaldo completo de Supabase ni un formato de restauración automática. Guárdalo en un lugar privado.</p><a class="text-link" href="${base}CONFIGURAR.md" target="_blank" rel="noopener">Configuración, publicación y respaldos ↗</a></div></section>` : ""}
    <section class="content-panel"><div class="section-top"><h2>${icon("info")} Uso sin costos añadidos</h2></div><div class="settings-body"><p>Usa Supabase Free y Cloudflare Pages Free, sin activar planes de pago. Free tiene límites y puede pausarse tras una semana de inactividad. Administración debe supervisar las cuotas y realizar respaldos.</p><p>La app se puede instalar desde el navegador bajo HTTPS. Sin conexión conserva la pantalla ya cargada en modo consulta; después de cerrarla necesita internet para recuperar datos privados.</p><a class="text-link" href="https://supabase.com/pricing" target="_blank" rel="noopener">Límites oficiales de Supabase ↗</a></div></section></div>`;
}
export function gateView(kind: "setup" | "loading" | "login" | "blocked", message = "") {
  const title = { setup: "Tu equipo, a un paso.", loading: "Preparando tu espacio…", login: "Un equipo, un propósito.", blocked: "Revisemos tu acceso." }[kind];
  return `<main id="main" class="auth-shell"><a class="brand" href="${base}"><img src="${base}icon.svg" width="42" height="42" alt=""><span>área<span class="brand-dot">.</span></span></a><section class="auth-layout"><div class="auth-intro"><p class="eyebrow">MÁS TIEMPO PARA LAS PERSONAS</p><h1>Cada persona,<br>en su lugar.</h1><p>Los roles de tu equipo, organizados por área y actualizados para todos. Desde el celular o la computadora.</p><div class="auth-area-list">${areas.map((a) => `<span class="${a.color}">${a.symbol} ${a.name}</span>`).join("")}</div><p class="auth-caption">Menos hojas de cálculo. Más momentos que importan.</p></div><div class="auth-card"><span class="stat-icon sage">${icon(kind === "loading" ? "clock" : "leaf")}</span><h2>${title}</h2>
    ${kind === "setup" ? `<p>Esta es la app compartida, no una demo. Falta conectar tu proyecto gratuito de Supabase; no se cargarán nombres ficticios ni se guardarán roles solo en este dispositivo.</p><div class="setup-steps"><p><strong>1.</strong> Crea Supabase Free y ejecuta la migración.</p><p><strong>2.</strong> Configura Google y autoriza tu primer correo.</p><p><strong>3.</strong> Copia .env.example como .env.local y completa las dos variables públicas.</p></div><a class="button primary" href="${base}CONFIGURAR.md" target="_blank" rel="noopener">Abrir guía de configuración ${icon("arrow")}</a>` :
    kind === "loading" ? '<p role="status">Comprobando sesión, permisos y datos compartidos.</p>' :
    kind === "login" ? `<p>Entra con la cuenta de Google que administración autorizó. Tus permisos y los cambios se verifican en el servidor.</p>${button("login", "Continuar con Google", true, "shield")}<p class="field-help">No necesitas crear otra contraseña. Una cuenta de Google por sí sola no concede acceso a los datos.</p>` :
    `<p>La cuenta debe estar autorizada y Supabase debe estar disponible. No se mostrarán datos privados mientras no podamos verificar el acceso.</p><div class="empty-actions">${button("retry", "Volver a comprobar", true, "check")}${button("logout", "Usar otra cuenta", false, "shield")}</div>`}
    ${message ? `<div class="error-banner" role="alert">${e(message)}</div>` : ""}</div></section><footer class="auth-footer">Área · Acceso privado · <a href="${base}CONFIGURAR.md" target="_blank" rel="noopener">Guía de configuración</a></footer></main>`;
}
