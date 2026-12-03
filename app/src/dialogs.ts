import { areas, dayNames, escapeHtml as e, kidGroups, monthBounds, nextWeekendRange, quarterEnd, roleNames, today, type Snapshot } from "./schema";
import { prettyDate, prettyMonth, icon, type Page } from "./view";
import type { WorkbookPayload } from "./importer";

export type DialogKind = "assignment" | "attendance" | "volunteer" | "service" | "position" | "grant" | "settings" | "generate" | "import" | "print";
export type EditContext = { kind: DialogKind; id: string | null; version: number };
function field(label: string, name: string, value: string, options = "") {
  return `<label class="form-field" for="field-${name}">${label}</label><input class="form-control" id="field-${name}" name="${name}" value="${e(value)}" ${options}>`;
}
function select(label: string, name: string, options: string, extra = "") {
  return `<label class="form-field" for="field-${name}">${label}</label><select class="form-control" id="field-${name}" name="${name}" ${extra}>${options}</select>`;
}
function checks(selected: string[]) {
  return `<fieldset class="area-checkboxes"><legend>Áreas</legend>${areas.map((a) => `<label><input type="checkbox" name="areas" value="${a.id}" ${selected.includes(a.id) ? "checked" : ""}>${a.name}</label>`).join("")}</fieldset>`;
}
const active = (value: boolean) => `<label class="active-checkbox"><input type="checkbox" name="active" ${value ? "checked" : ""}> Activo</label>`;
const note = (value: string, label = "Nota para el equipo (opcional)") => `<label class="form-field" for="field-note">${label}</label><textarea class="form-control" id="field-note" name="note" rows="3" maxlength="300">${e(value)}</textarea>`;
const option = (value: string, label: string, selected: boolean) => `<option value="${e(value)}" ${selected ? "selected" : ""}>${e(label)}</option>`;
export function dialogView(s: Snapshot, edit: EditContext, payload: WorkbookPayload | null = null, printContext?: { page: Page; date: string; month: string }) {
  let title = "", description = "", fields = "", submit = "Guardar cambios";
  if (edit.kind === "assignment") {
    const a = s.assignments.find((v) => v.id === edit.id);
    if (!a) throw new Error("La asignación ya no existe.");
    const occurrence = s.occurrences.find((o) => o.id === a.occurrenceId)!;
    const position = s.positions.find((p) => p.id === a.positionId)!;
    title = "Un lugar para sumar.";
    description = `${areas.find((v) => v.id === a.areaId)?.name} · ${position.name}${position.active ? "" : " (inactivo)"} · ${prettyDate(occurrence.date)} · ${occurrence.name} ${occurrence.time}`;
    fields = select("Voluntario", "volunteerId", option("", "Dejar sin asignar", !a.volunteerId) +
      s.volunteers.filter((v) => v.id === a.volunteerId || (v.active && v.areas.includes(a.areaId))).map((v) => {
        const busy = s.assignments.some((other) => other.id !== a.id && other.occurrenceId === a.occurrenceId && other.volunteerId === v.id);
        return `<option value="${v.id}" ${a.volunteerId === v.id ? "selected" : ""} ${busy ? "disabled" : ""}>${e(v.name)}${!v.active ? " (inactivo; asignación histórica)" : ""}${busy ? " (ya tiene puesto)" : ""}</option>`;
      }).join("")) + '<p class="field-help">Solo personas elegibles del área. El servidor impide puestos duplicados.</p>' +
      (position.active ? "" : '<p class="field-help">Puesto inactivo: se conserva esta participación. Si la dejas sin asignar, se ocultará hasta reactivar el puesto.</p>') + note(a.note);
  } else if (edit.kind === "volunteer") {
    const v = s.volunteers.find((p) => p.id === edit.id);
    title = v ? "Una persona del equipo." : "Una persona que suma.";
    description = "Las notas son visibles para los miembros autorizados. No registres datos sensibles.";
    fields = field("Nombre completo", "name", v?.name ?? "", 'required maxlength="80" autocomplete="off"') + checks(v?.areas ?? []) + active(v?.active ?? true) + note(v?.note ?? "", "Disponibilidad o nota del equipo");
  } else if (edit.kind === "service") {
    const v = s.services.find((p) => p.id === edit.id);
    title = "Un momento para servir.";
    description = "Los cambios afectan a las fechas nuevas; no modifican las que ya se generaron.";
    fields = field("Nombre", "name", v?.name ?? "", 'required maxlength="60"') +
      select("Día de la semana", "day", dayNames.map((day, i) => option(String(i), day, (v?.day ?? 0) === i)).join("")) +
      field("Hora local", "time", v?.time ?? "09:00", 'type="time" required') + active(v?.active ?? true);
  } else if (edit.kind === "position") {
    const v = s.positions.find((p) => p.id === edit.id);
    title = "Cada puesto cuenta.";
    description = "Desactivarlo oculta los puestos sin asignar. Las participaciones existentes se conservan marcadas como inactivas. Regenera el periodo para añadir puestos nuevos.";
    fields = select("Área", "areaId", areas.map((a) => option(a.id, a.name, (v?.areaId ?? "babies") === a.id)).join(""), v ? "disabled" : "") +
      field("Nombre del puesto", "name", v?.name ?? "", 'required maxlength="60"') + active(v?.active ?? true);
  } else if (edit.kind === "grant") {
    const v = s.grants.find((p) => p.id === edit.id);
    title = "Un acceso, su responsabilidad.";
    description = "Escribe el correo exacto de Google. Autorizar no envía correos: comparte después la dirección de la app.";
    fields = field("Correo de Google", "email", v?.email ?? "", `type="email" required maxlength="254" ${v ? "readonly" : ""}`) +
      select("Perfil", "role", (Object.keys(roleNames) as (keyof typeof roleNames)[]).map((role) => option(role, roleNames[role], (v?.role ?? "volunteer") === role)).join("")) +
      `<div id="coordinator-areas" ${v?.role === "coordinator" ? "" : "hidden"}>${checks(v?.areas ?? [])}</div>` +
      select("Vincular con un voluntario (para Mi participación)", "volunteerId", option("", "Sin vínculo", !v?.volunteerId) + s.volunteers.map((p) => option(p.id, p.name, v?.volunteerId === p.id)).join("")) +
      active(v?.active ?? true) + '<p class="field-help">Desmarcar Activo revoca la lectura y edición en el servidor. La pantalla de una sesión abierta se limpia en la siguiente comprobación, al volver a la app o como máximo tras 45 segundos con la pestaña visible.</p>';
  } else if (edit.kind === "settings") {
    title = "Tu comunidad, bien ubicada.";
    description = "Verifica la zona horaria antes de generar fechas. Se usa para la fecha actual y el historial.";
    fields = field("Nombre de la comunidad", "name", s.settings.name, 'required maxlength="80"') +
      field("Zona horaria IANA", "timezone", s.settings.timezone, 'required placeholder="America/Mexico_City"') +
      '<p class="field-help">Ejemplos: America/Mexico_City, America/Tijuana, America/Monterrey. Usa la que corresponda a tu comunidad.</p>';
  } else if (edit.kind === "generate") {
    title = "Preparemos el siguiente periodo.";
    description = "Solo añade fechas y puestos faltantes de las plantillas activas. No borra asignaciones ni reparte personas automáticamente.";
    const start = today(s.settings.timezone);
    fields = field("Desde", "start", start, 'type="date" required') + field("Hasta (incluido)", "end", quarterEnd(start), 'type="date" required') +
      '<p class="field-help">Máximo 121 días. Si vas a importar tu Excel, hazlo antes de generar el primer periodo.</p>';
    submit = "Generar sin borrar";
  } else if (edit.kind === "attendance") {
    const currentDay = today(s.settings.timezone);
    const serviceTemplates = s.services.length ? s.services : [{ id: "", name: "Primero", day: 0, time: "09:00", active: true, version: 1 }];
    const activeTemplates = serviceTemplates.filter((sv) => sv.active);
    const presets = activeTemplates.length ? activeTemplates : serviceTemplates;
    let slotDate = currentDay;
    let slotTime = presets[0]?.time ?? "09:00";
    let slotName = presets[0]?.name ?? "Reunión";
    let meetingFields = "";

    if (edit.id) {
      const [d, t] = edit.id.split("|");
      slotDate = d;
      slotTime = t;
      const existingRec = s.attendance.find((r) => r.date === slotDate && r.time === slotTime);
      const occ = s.occurrences.find((o) => o.date === slotDate && o.time === slotTime);
      slotName = existingRec?.serviceName ?? occ?.name ?? "Reunión";
      description = `${prettyDate(slotDate)} · ${slotName} ${slotTime}`;
      meetingFields = `<input type="hidden" id="field-date" name="date" value="${e(slotDate)}"><input type="hidden" id="field-time" name="time" value="${e(slotTime)}"><input type="hidden" id="field-serviceName" name="serviceName" value="${e(slotName)}">`;
    } else if (s.actor.role === "volunteer") {
      const todayOccs = s.occurrences.filter((o) => o.date === currentDay).sort((a, b) => a.time.localeCompare(b.time));
      const chosen = todayOccs.find((o) => !s.attendance.some((r) => r.date === o.date && r.time === o.time)) ?? todayOccs[0];
      if (!chosen) throw new Error("No hay reuniones programadas hoy para registrar asistencia.");
      slotDate = chosen.date;
      slotTime = chosen.time;
      slotName = chosen.name;
      description = `Reuniones de hoy (${prettyDate(currentDay)})`;
      meetingFields = select("Reunión de hoy", "slotKey", todayOccs.map((o) => {
        const hasRec = s.attendance.some((r) => r.date === o.date && r.time === o.time);
        return option(`${o.date}|${o.time}|${o.name}`, `${o.name} · ${o.time}${hasRec ? " (con registro)" : ""}`, o.id === chosen.id);
      }).join("")) + `<input type="hidden" id="field-date" name="date" value="${e(slotDate)}"><input type="hidden" id="field-time" name="time" value="${e(slotTime)}"><input type="hidden" id="field-serviceName" name="serviceName" value="${e(slotName)}">`;
    } else {
      const isAdmin = s.actor.role === "admin";
      const bounds = monthBounds(currentDay);
      const currentMonthOccs = s.occurrences.filter((o) => o.date.slice(0, 7) === currentDay.slice(0, 7)).sort((a, b) => b.date.localeCompare(a.date) || a.time.localeCompare(b.time));
      const suggested = currentMonthOccs.find((o) => o.date <= currentDay && !s.attendance.some((r) => r.date === o.date && r.time === o.time))
        ?? currentMonthOccs[0];
      if (suggested) {
        slotDate = suggested.date;
        slotTime = suggested.time;
        slotName = suggested.name;
      }
      const matchedPreset = presets.find((p) => p.time === slotTime && p.name === slotName);
      description = isAdmin
        ? "Puedes registrar asistencia de cualquier fecha, incluidos meses y años anteriores sin periodo generado."
        : `Coordinación puede registrar o modificar asistencia del mes corriente (${prettyMonth(currentDay.slice(0, 7))}).`;
      const dateAttrs = isAdmin ? 'type="date" required' : `type="date" required min="${bounds.start}" max="${bounds.end}"`;
      meetingFields = field("Fecha de la reunión", "date", slotDate, dateAttrs) +
        select("Horario predefinido", "preset", presets.map((p) => option(`${p.time}|${p.name}`, `${p.name} · ${p.time}`, matchedPreset?.id === p.id)).join("") + option("custom", "Otro horario personalizado", !matchedPreset)) +
        `<div class="attendance-inputs"><div>${field("Hora", "time", slotTime, 'type="time" required')}</div><div>${field("Nombre de reunión", "serviceName", slotName, 'required maxlength="60"')}</div></div>`;
    }

    const existing = s.attendance.find((r) => r.date === slotDate && r.time === slotTime);
    title = existing ? "Actualizar asistencia Kids." : "Registrar asistencia Kids.";
    const groupFields = `<div class="attendance-inputs">${kidGroups.map((g) => `<div><label class="form-field" for="field-${g.id}">${g.name}</label><input class="form-control" id="field-${g.id}" name="${g.id}" type="number" min="0" max="500" step="1" required value="${existing ? existing[g.id] : 0}"></div>`).join("")}</div>`;
    fields = meetingFields + `<input type="hidden" name="version" value="${existing?.version ?? 0}">` + groupFields +
      '<p class="field-help">Registra solo cantidades por grupo. No escribas nombres ni datos personales de menores.</p>' + note(existing?.note ?? "");
    submit = existing ? "Actualizar asistencia" : "Guardar asistencia";
  } else if (edit.kind === "print") {
    const isMyArea = printContext?.page === "my-area";
    const availableDates = [...new Set(s.occurrences.map((o) => o.date))].sort();
    const weekend = nextWeekendRange(today(s.settings.timezone), availableDates);
    title = "Imprimir rol.";
    description = isMyArea
      ? "Agrupa varias fechas del área seleccionada en la misma hoja cuando caben (sin dejar hojas vacías), con todos los horarios. Las fechas sin coincidencias se omiten."
      : "Agrupa fechas consecutivas en la misma hoja cuando caben para evitar espacios en blanco, con una tabla por área y todos los horarios. Las fechas sin coincidencias se omiten.";
    fields = select("Fechas a imprimir", "range",
      option("weekend", "Fin de semana siguiente", true) +
      (isMyArea
        ? option("month", `Todo el mes (${prettyMonth(printContext?.month ?? "") || "seleccionado"})`, false)
        : option("selected", "Solo el día seleccionado", false)) +
      option("all", "Todos los días", false) +
      option("custom", "Intervalo personalizado", false)
    ) +
      `<div class="attendance-inputs"><div>${field("Desde", "start", weekend.start, 'type="date" required')}</div><div>${field("Hasta (incluido)", "end", weekend.end, 'type="date" required')}</div></div>` +
      '<p class="field-help">De forma predefinida abarca el siguiente fin de semana; puedes ajustar la fecha inicial y final. El contenido se reduce si hace falta para que cada día quepa en una hoja tamaño Carta.</p>';
    submit = "Imprimir";
  } else {
    title = payload ? "Revisa antes de importar." : "Tu Excel, un nuevo comienzo.";
    description = "Importación inicial, completa y transaccional. No ejecuta el Office Script. No mezcla ni sobrescribe una agenda existente.";
    if (payload) {
      fields = `<div class="import-summary"><div><strong>${payload.volunteers.length}</strong><span>voluntarios</span></div><div><strong>${payload.occurrences.length}</strong><span>servicios con fecha</span></div><div><strong>${payload.assignments.filter((a) => a.volunteerRef).length}</strong><span>puestos cubiertos</span></div></div>
        <p class="field-help">${payload.assignments.length} puestos en total; ${payload.assignments.filter((a) => !a.volunteerRef).length} sin asignar. Se reemplazarán las plantillas iniciales vacías por las del libro.</p>
        <h3 class="preview-title">Muestra del directorio</h3><div class="import-sample">${payload.volunteers.slice(0, 10).map((v) => `<p>${e(v.name)} · ${v.areas.map((id) => areas.find((a) => a.id === id)?.name).join(", ")} · ${v.active ? "Activo" : "Inactivo"}</p>`).join("")}</div>
        <h3 class="preview-title">Servicios del libro</h3><div class="import-sample">${payload.services.map((v) => `<p>${e(v.name)} · ${dayNames[v.day]} ${v.time} · ${v.active ? "Activo" : "Inactivo"}</p>`).join("")}</div>
        <p class="field-help">Hasta confirmar, los datos permanecen solo en memoria de este dispositivo. Confirma únicamente si cuentas y horarios son correctos.</p>`;
      submit = "Confirmar importación";
    } else {
      fields = '<label class="form-field" for="field-file">Archivo Rol_x_area (.xlsx, hasta 5 MB)</label><input class="form-control" id="field-file" name="file" type="file" accept=".xlsx" required><p class="field-help">Se valida que las personas existan, pertenezcan al área y no ocupen dos puestos del mismo servicio. Corrige cualquier conflicto en el Excel antes de importarlo.</p>';
      submit = "Previsualizar archivo";
    }
  }
  return `<form id="edit-form"><div class="dialog-heading"><span class="area-icon sage">${icon(edit.kind === "assignment" ? "users" : edit.kind === "attendance" ? "kids" : "settings")}</span><button type="button" class="icon-button" data-action="close-dialog" aria-label="Cerrar">${icon("close")}</button></div><p class="eyebrow">JUNTOS LO HACEMOS POSIBLE</p><h2 id="dialog-title">${title}</h2><p class="dialog-description">${e(description)}</p>${fields}<p id="form-error" class="form-error" role="alert"></p><div class="dialog-footer"><button type="button" class="button secondary" data-action="close-dialog">Cancelar</button><button type="submit" class="button primary">${submit}</button></div><p class="dialog-local">${icon("shield")} ${edit.kind === "print" ? "Imprime la última lectura disponible. No modifica los datos." : edit.kind === "import" && !payload ? "El archivo se analiza localmente." : "El servidor valida tus permisos antes de guardar."}</p></form>`;
}
