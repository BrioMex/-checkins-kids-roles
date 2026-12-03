import { areas, escapeHtml as e, visibleAssignments, type Snapshot } from "./schema";
import { matchesAssignment, prettyDate, shortDate, type ViewState } from "./view";

export function printView(s: Snapshot, ui: ViewState, range: { start: string; end: string }) {
  if (!range.start || !range.end) throw new Error("Selecciona la fecha inicial y final para imprimir.");
  if (range.start > range.end) throw new Error("La fecha inicial no puede ser posterior a la fecha final.");
  const activeArea = ui.page === "my-area" ? ui.myArea : ui.area;
  const slots = visibleAssignments(s).filter((a) => (activeArea === "all" || a.areaId === activeArea) && matchesAssignment(s, a, ui));
  const byPosition = new Map(slots.map((a) => [`${a.occurrenceId}:${a.positionId}`, a]));
  const included = new Set(slots.map((a) => a.occurrenceId));
  const dates = [...new Set(s.occurrences.filter((o) => included.has(o.id) && o.date >= range.start && o.date <= range.end).map((o) => o.date))].sort();
  if (!dates.length) throw new Error("No hay puestos que coincidan con los filtros para las fechas elegidas.");
  const people = new Map(s.volunteers.map((v) => [v.id, v.name]));
  const filters = [
    activeArea !== "all" ? areas.find((a) => a.id === activeArea)?.name : "",
    ui.query ? `Nombre: ${ui.query}` : "",
    ui.pendingOnly ? "Solo pendientes" : "",
    ui.page === "mine" ? "Mi participación" : ""
  ].filter(Boolean).join(" · ") || "Todas las áreas y puestos";
  const lastRead = `${ui.lastRead}${ui.editable ? "" : " · Sin conexión verificada"}`;

  const blocks = dates.map((date) => {
    const services = s.occurrences.filter((o) => o.date === date).sort((a, b) => a.time.localeCompare(b.time));
    const tables = areas.map((area) => {
      const positions = s.positions.filter((p) => p.areaId === area.id && services.some((o) => byPosition.has(`${o.id}:${p.id}`)));
      if (!positions.length) return "";
      return `<table class="print-area"><caption>${area.name}</caption><thead><tr><th scope="col">Puesto</th>${services.map((o) => `<th scope="col">${e(o.time)}<small>${e(o.name)}</small></th>`).join("")}</tr></thead><tbody>${positions.map((p) => `<tr><th scope="row">${e(p.name)}${p.active ? "" : " (inactivo)"}</th>${services.map((o) => {
        const a = byPosition.get(`${o.id}:${p.id}`);
        return a ? `<td>${a.volunteerId ? e(people.get(a.volunteerId)) : '<span class="print-vacant">Sin asignar</span>'}${a.note ? `<small class="print-note">${e(a.note)}</small>` : ""}</td>` : '<td class="print-excluded">—</td>';
      }).join("")}</tr>`).join("")}</tbody></table>`;
    }).join("");
    return `<section class="print-day-block" data-date="${date}" data-label="${e(prettyDate(date))}" data-short="${e(shortDate(date))}"><h2 class="print-date-heading">${e(prettyDate(date))}</h2>${tables}</section>`;
  }).join("");

  return `<div class="print-doc" data-community="${e(s.settings.name)}" data-filters="${e(filters)}" data-read="${e(lastRead)}">${blocks}</div>`;
}

export function fitPrintPages(root: HTMLElement) {
  const doc = root.querySelector<HTMLElement>(".print-doc");
  const community = doc?.dataset.community ?? root.dataset.printCommunity ?? "";
  const filters = doc?.dataset.filters ?? root.dataset.printFilters ?? "";
  const read = doc?.dataset.read ?? root.dataset.printRead ?? "";
  const blocks = [...root.querySelectorAll<HTMLElement>(".print-day-block")];
  if (!blocks.length) return;
  root.dataset.printCommunity = community;
  root.dataset.printFilters = filters;
  root.dataset.printRead = read;

  root.replaceChildren();
  const makeSheet = () => {
    const sheet = document.createElement("article");
    sheet.className = "print-sheet";
    sheet.innerHTML = `<div class="print-day-content">
      <header class="print-day-header"><p>${e(community)}</p><h1>Rol por área</h1><p>${e(filters)} · Todos los servicios</p><p>Última lectura: ${e(read)}</p></header>
      <div class="print-blocks"></div>
      <p class="print-legend">Sin asignar: puesto pendiente. —: no corresponde o no coincide con los filtros.</p>
    </div>`;
    root.append(sheet);
    return sheet;
  };

  let sheet = makeSheet();
  const sheetWidth = sheet.clientWidth - 2;
  const maxHeight = sheet.clientHeight - 2;

  const updateSheetHeader = (target: HTMLElement) => {
    const items = [...target.querySelectorAll<HTMLElement>(".print-day-block")];
    const h1 = target.querySelector<HTMLElement>(".print-day-header h1")!;
    if (items.length === 1) {
      target.dataset.date = items[0].dataset.date ?? "";
      h1.textContent = `Rol por área · ${items[0].dataset.label ?? ""}`;
      target.classList.add("single-day-sheet");
    } else {
      target.dataset.date = items.map((b) => b.dataset.date ?? "").join(",");
      const first = items[0].dataset.short ?? "";
      const last = items[items.length - 1].dataset.short ?? "";
      h1.textContent = `Rol por área · ${first} a ${last}`;
      target.classList.remove("single-day-sheet");
    }
  };

  for (const block of blocks) {
    const blocksWrap = sheet.querySelector<HTMLElement>(".print-blocks")!;
    const content = sheet.querySelector<HTMLElement>(".print-day-content")!;
    blocksWrap.append(block);
    updateSheetHeader(sheet);
    if (content.getBoundingClientRect().height > maxHeight && blocksWrap.children.length > 1) {
      block.remove();
      updateSheetHeader(sheet);
      sheet = makeSheet();
      sheet.querySelector<HTMLElement>(".print-blocks")!.append(block);
      updateSheetHeader(sheet);
    }
  }

  for (const pageSheet of root.querySelectorAll<HTMLElement>(".print-sheet")) {
    const content = pageSheet.querySelector<HTMLElement>(".print-day-content")!;
    const fits = (scale: number) => {
      content.style.zoom = String(scale);
      content.style.width = `${sheetWidth / scale}px`;
      return content.getBoundingClientRect().height <= maxHeight;
    };
    if (!fits(1)) {
      let low = 0, high = 1;
      for (let attempt = 0; attempt < 10; attempt++) {
        const scale = (low + high) / 2;
        if (fits(scale)) low = scale;
        else high = scale;
      }
      if (!low) throw new Error("El contenido de un día es demasiado extenso para una sola hoja. Acota la impresión con los filtros o reduce las notas.");
      fits(low);
    }
    pageSheet.style.height = "auto";
  }
}
