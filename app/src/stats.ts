import { areas, normalized, visibleAssignments, type AreaId, type Snapshot } from "./schema";

export type StatsSort = "desc" | "asc" | "name";

export type VolunteerStat = {
  id: string;
  name: string;
  active: boolean;
  eligibleAreas: AreaId[];
  total: number;
  avgPerMonth: number;
  byMonth: Record<string, number>;
  byArea: Partial<Record<AreaId, number>>;
};

export type MonthStat = {
  month: string;
  filled: number;
  total: number;
  coveragePct: number;
  uniqueVolunteers: number;
};

export type AreaStat = {
  id: AreaId;
  name: string;
  color: string;
  filled: number;
  total: number;
  coveragePct: number;
};

export type ServiceTimeStat = {
  key: string;
  label: string;
  filled: number;
  total: number;
  sharePct: number;
};

export type WorkspaceStats = {
  allMonths: string[];
  scopedMonths: string[];
  totalSlots: number;
  filledSlots: number;
  pendingSlots: number;
  coveragePct: number;
  eligibleCount: number;
  participatingCount: number;
  idleCount: number;
  avgPerParticipant: number;
  avgPerMonthPerParticipant: number;
  avgPerEligible: number;
  avgTeamPerMonth: number;
  avgVolunteersPerMonth: number;
  maxCount: number;
  topNames: string[];
  monthly: MonthStat[];
  byArea: AreaStat[];
  byTime: ServiceTimeStat[];
  volunteers: VolunteerStat[];
};

export function formatAvg(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0";
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function computeStats(
  s: Snapshot,
  options: { month: string; area: string; query: string; sort: StatsSort }
): WorkspaceStats {
  const allMonths = [...new Set(s.occurrences.map((o) => o.date.slice(0, 7)))].sort();
  const selectedMonth = options.month !== "all" && allMonths.includes(options.month) ? options.month : "all";
  const scopedMonths = selectedMonth === "all" ? allMonths : [selectedMonth];
  const occById = new Map(s.occurrences.map((o) => [o.id, o]));
  const visible = visibleAssignments(s);

  const areaFiltered = visible.filter((a) => options.area === "all" || a.areaId === options.area);
  const scopedSlots = areaFiltered.filter((a) => {
    const occ = occById.get(a.occurrenceId);
    return occ ? (selectedMonth === "all" || occ.date.slice(0, 7) === selectedMonth) : false;
  });

  const totalSlots = scopedSlots.length;
  const filledSlots = scopedSlots.filter((a) => a.volunteerId !== null).length;
  const pendingSlots = totalSlots - filledSlots;
  const coveragePct = totalSlots ? Math.round((filledSlots / totalSlots) * 100) : 0;

  const monthly: MonthStat[] = allMonths.map((month) => {
    const slots = areaFiltered.filter((a) => occById.get(a.occurrenceId)?.date.slice(0, 7) === month);
    const filled = slots.filter((a) => a.volunteerId !== null);
    const uniqueVolunteers = new Set(filled.map((a) => a.volunteerId!)).size;
    return {
      month,
      filled: filled.length,
      total: slots.length,
      coveragePct: slots.length ? Math.round((filled.length / slots.length) * 100) : 0,
      uniqueVolunteers
    };
  });

  const scopedMonthly = selectedMonth === "all" ? monthly : monthly.filter((m) => m.month === selectedMonth);
  const monthCount = Math.max(1, scopedMonths.length);
  const avgTeamPerMonth = scopedMonths.length ? filledSlots / scopedMonths.length : 0;
  const avgVolunteersPerMonth = scopedMonthly.length
    ? scopedMonthly.reduce((sum, m) => sum + m.uniqueVolunteers, 0) / scopedMonthly.length
    : 0;

  const byArea: AreaStat[] = areas.map((area) => {
    const slots = visible.filter((a) => {
      const occ = occById.get(a.occurrenceId);
      return a.areaId === area.id && occ && (selectedMonth === "all" || occ.date.slice(0, 7) === selectedMonth);
    });
    const filled = slots.filter((a) => a.volunteerId !== null).length;
    return {
      id: area.id,
      name: area.name,
      color: area.color,
      filled,
      total: slots.length,
      coveragePct: slots.length ? Math.round((filled / slots.length) * 100) : 0
    };
  });

  const timeMap = new Map<string, { label: string; filled: number; total: number }>();
  for (const a of scopedSlots) {
    const occ = occById.get(a.occurrenceId);
    if (!occ) continue;
    const key = `${occ.time}|${occ.name}`;
    const entry = timeMap.get(key) ?? { label: `${occ.name} · ${occ.time}`, filled: 0, total: 0 };
    entry.total++;
    if (a.volunteerId) entry.filled++;
    timeMap.set(key, entry);
  }
  const byTime: ServiceTimeStat[] = [...timeMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => ({
      key,
      label: item.label,
      filled: item.filled,
      total: item.total,
      sharePct: filledSlots ? Math.round((item.filled / filledSlots) * 100) : 0
    }));

  const statsByVolunteer = new Map<string, VolunteerStat>();
  for (const v of s.volunteers) {
    const isEligible = v.active && (options.area === "all" || v.areas.includes(options.area as AreaId));
    if (isEligible) {
      statsByVolunteer.set(v.id, {
        id: v.id,
        name: v.name,
        active: v.active,
        eligibleAreas: [...v.areas],
        total: 0,
        avgPerMonth: 0,
        byMonth: Object.fromEntries(scopedMonths.map((m) => [m, 0])),
        byArea: {}
      });
    }
  }

  for (const a of scopedSlots) {
    if (!a.volunteerId) continue;
    const occ = occById.get(a.occurrenceId);
    if (!occ) continue;
    let stat = statsByVolunteer.get(a.volunteerId);
    if (!stat) {
      const person = s.volunteers.find((v) => v.id === a.volunteerId);
      if (!person) continue;
      stat = {
        id: person.id,
        name: person.name,
        active: person.active,
        eligibleAreas: [...person.areas],
        total: 0,
        avgPerMonth: 0,
        byMonth: Object.fromEntries(scopedMonths.map((m) => [m, 0])),
        byArea: {}
      };
      statsByVolunteer.set(person.id, stat);
    }
    const m = occ.date.slice(0, 7);
    stat.total++;
    stat.byMonth[m] = (stat.byMonth[m] ?? 0) + 1;
    stat.byArea[a.areaId] = (stat.byArea[a.areaId] ?? 0) + 1;
  }

  const allVolunteerStats = [...statsByVolunteer.values()].map((v) => ({
    ...v,
    avgPerMonth: scopedMonths.length ? v.total / monthCount : 0
  }));

  const eligibleVolunteers = allVolunteerStats.filter((v) => v.active && (options.area === "all" || v.eligibleAreas.includes(options.area as AreaId)));
  const eligibleCount = eligibleVolunteers.length;
  const participating = allVolunteerStats.filter((v) => v.total > 0);
  const participatingCount = participating.length;
  const idleCount = eligibleVolunteers.filter((v) => v.total === 0).length;
  const avgPerParticipant = participatingCount ? filledSlots / participatingCount : 0;
  const avgPerMonthPerParticipant = participatingCount && scopedMonths.length ? avgPerParticipant / monthCount : 0;
  const avgPerEligible = eligibleCount ? filledSlots / eligibleCount : 0;

  const maxCount = participating.reduce((max, v) => Math.max(max, v.total), 0);
  const topNames = maxCount > 0 ? participating.filter((v) => v.total === maxCount).map((v) => v.name) : [];

  const queryNorm = normalized(options.query);
  const filteredVolunteers = allVolunteerStats
    .filter((v) => !queryNorm || normalized(v.name).includes(queryNorm))
    .sort((a, b) => {
      if (options.sort === "name") return a.name.localeCompare(b.name, "es");
      if (options.sort === "asc") return a.total - b.total || a.name.localeCompare(b.name, "es");
      return b.total - a.total || a.name.localeCompare(b.name, "es");
    });

  return {
    allMonths,
    scopedMonths,
    totalSlots,
    filledSlots,
    pendingSlots,
    coveragePct,
    eligibleCount,
    participatingCount,
    idleCount,
    avgPerParticipant,
    avgPerMonthPerParticipant,
    avgPerEligible,
    avgTeamPerMonth,
    avgVolunteersPerMonth,
    maxCount,
    topNames,
    monthly,
    byArea,
    byTime,
    volunteers: filteredVolunteers
  };
}
