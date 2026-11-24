import type { AttendanceRecord, KidGroupId, Snapshot } from "./schema";

export type AttendanceGranularity = "meeting" | "day" | "month";

export type GroupCounts = Record<KidGroupId, number>;

export type MeetingSlot = {
  key: string; // "YYYY-MM-DD|HH:MM"
  occurrenceId: string | null;
  date: string;
  time: string;
  name: string;
};

export type MeetingAttendanceRow = {
  slot: MeetingSlot;
  record: AttendanceRecord | null;
  counts: GroupCounts;
  total: number;
};

export type AttendanceBucket = {
  key: string;
  label: string;
  sublabel: string;
  meetings: number;
  days: number;
  counts: GroupCounts;
  total: number;
  avgPerMeeting: number;
  avgCounts: GroupCounts;
};

export type AttendanceTimeStat = {
  key: string;
  label: string;
  meetings: number;
  total: number;
  avgPerMeeting: number;
  avgCounts: GroupCounts;
};

export type AttendanceYearStat = {
  year: string;
  meetings: number;
  days: number;
  months: number;
  total: number;
  avgPerMeeting: number;
  avgPerDay: number;
  avgPerMonth: number;
  avgCounts: GroupCounts;
};

export type AttendanceAnalytics = {
  allYears: string[];
  availableMonths: string[];
  availableTimes: { key: string; label: string }[];
  rows: MeetingAttendanceRow[];
  recordedRows: MeetingAttendanceRow[];
  totalMeetings: number;
  recordedMeetings: number;
  recordedDays: number;
  recordedMonths: number;
  recordedYears: number;
  totalValue: number;
  avgPerMeeting: number;
  avgPerDay: number;
  avgPerMonth: number;
  avgPerYear: number;
  peakValue: number;
  peakRow: MeetingAttendanceRow | null;
  groupTotals: GroupCounts;
  groupAverages: GroupCounts;
  byMeeting: AttendanceBucket[];
  byDay: AttendanceBucket[];
  byMonth: AttendanceBucket[];
  byTime: AttendanceTimeStat[];
  byYear: AttendanceYearStat[];
};

const zeroCounts = (): GroupCounts => ({ babies: 0, kinder: 0, kids: 0, preteens: 0 });

function valueForGroup(counts: GroupCounts, group: "all" | KidGroupId) {
  return group === "all" ? counts.babies + counts.kinder + counts.kids + counts.preteens : counts[group];
}

export function buildMeetingSlots(s: Snapshot): MeetingSlot[] {
  const byKey = new Map<string, MeetingSlot>();
  for (const o of s.occurrences) {
    const key = `${o.date}|${o.time}`;
    byKey.set(key, { key, occurrenceId: o.id, date: o.date, time: o.time, name: o.name });
  }
  for (const r of s.attendance) {
    const key = `${r.date}|${r.time}`;
    if (!byKey.has(key)) {
      byKey.set(key, { key, occurrenceId: r.occurrenceId, date: r.date, time: r.time, name: r.serviceName });
    }
  }
  return [...byKey.values()].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
}

export function computeAttendance(
  s: Snapshot,
  options: { year: string; month: string; time: string; group: "all" | KidGroupId }
): AttendanceAnalytics {
  const sortedSlots = buildMeetingSlots(s);
  const recordByKey = new Map(s.attendance.map((r) => [`${r.date}|${r.time}`, r]));

  const allYears = [...new Set(sortedSlots.map((o) => o.date.slice(0, 4)))].sort();
  const selectedYear = options.year !== "all" && allYears.includes(options.year) ? options.year : "all";

  const yearSlots = selectedYear === "all" ? sortedSlots : sortedSlots.filter((o) => o.date.slice(0, 4) === selectedYear);
  const availableMonths = [...new Set(yearSlots.map((o) => o.date.slice(0, 7)))].sort();
  const selectedMonth = options.month !== "all" && availableMonths.includes(options.month) ? options.month : "all";

  const timeMap = new Map<string, string>();
  for (const o of yearSlots) {
    const key = `${o.time}|${o.name}`;
    if (!timeMap.has(key)) timeMap.set(key, `${o.name} · ${o.time}`);
  }
  const availableTimes = [...timeMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, label]) => ({ key, label }));
  const selectedTime = options.time !== "all" && timeMap.has(options.time) ? options.time : "all";

  const scopedSlots = yearSlots.filter((o) =>
    (selectedMonth === "all" || o.date.slice(0, 7) === selectedMonth) &&
    (selectedTime === "all" || `${o.time}|${o.name}` === selectedTime)
  );

  const rows: MeetingAttendanceRow[] = scopedSlots.map((slot) => {
    const record = recordByKey.get(slot.key) ?? null;
    const counts: GroupCounts = record
      ? { babies: record.babies, kinder: record.kinder, kids: record.kids, preteens: record.preteens }
      : zeroCounts();
    return {
      slot,
      record,
      counts,
      total: counts.babies + counts.kinder + counts.kids + counts.preteens
    };
  });

  const recordedRows = rows.filter((r) => r.record !== null);
  const groupTotals = zeroCounts();
  for (const r of recordedRows) {
    groupTotals.babies += r.counts.babies;
    groupTotals.kinder += r.counts.kinder;
    groupTotals.kids += r.counts.kids;
    groupTotals.preteens += r.counts.preteens;
  }

  const recordedMeetings = recordedRows.length;
  const groupAverages: GroupCounts = recordedMeetings ? {
    babies: groupTotals.babies / recordedMeetings,
    kinder: groupTotals.kinder / recordedMeetings,
    kids: groupTotals.kids / recordedMeetings,
    preteens: groupTotals.preteens / recordedMeetings
  } : zeroCounts();

  const totalValue = valueForGroup(groupTotals, options.group);
  const dayKeys = [...new Set(recordedRows.map((r) => r.slot.date))].sort();
  const monthKeys = [...new Set(recordedRows.map((r) => r.slot.date.slice(0, 7)))].sort();
  const yearKeys = [...new Set(recordedRows.map((r) => r.slot.date.slice(0, 4)))].sort();

  const recordedDays = dayKeys.length;
  const recordedMonths = monthKeys.length;
  const recordedYears = yearKeys.length;

  const avgPerMeeting = recordedMeetings ? totalValue / recordedMeetings : 0;
  const avgPerDay = recordedDays ? totalValue / recordedDays : 0;
  const avgPerMonth = recordedMonths ? totalValue / recordedMonths : 0;
  const avgPerYear = recordedYears ? totalValue / recordedYears : 0;

  let peakValue = 0;
  let peakRow: MeetingAttendanceRow | null = null;
  for (const r of recordedRows) {
    const val = valueForGroup(r.counts, options.group);
    if (!peakRow || val > peakValue) {
      peakValue = val;
      peakRow = r;
    }
  }

  const byMeeting: AttendanceBucket[] = recordedRows.map((r) => ({
    key: r.slot.key,
    label: r.slot.date,
    sublabel: r.slot.time,
    meetings: 1,
    days: 1,
    counts: { ...r.counts },
    total: valueForGroup(r.counts, options.group),
    avgPerMeeting: valueForGroup(r.counts, options.group),
    avgCounts: { ...r.counts }
  }));

  const byDay: AttendanceBucket[] = dayKeys.map((day) => {
    const items = recordedRows.filter((r) => r.slot.date === day);
    const counts = zeroCounts();
    for (const item of items) {
      counts.babies += item.counts.babies;
      counts.kinder += item.counts.kinder;
      counts.kids += item.counts.kids;
      counts.preteens += item.counts.preteens;
    }
    const total = valueForGroup(counts, options.group);
    return {
      key: day,
      label: day,
      sublabel: `${items.length} ${items.length === 1 ? "reunión" : "reuniones"}`,
      meetings: items.length,
      days: 1,
      counts,
      total,
      avgPerMeeting: items.length ? total / items.length : 0,
      avgCounts: {
        babies: counts.babies / items.length,
        kinder: counts.kinder / items.length,
        kids: counts.kids / items.length,
        preteens: counts.preteens / items.length
      }
    };
  });

  const byMonth: AttendanceBucket[] = monthKeys.map((month) => {
    const items = recordedRows.filter((r) => r.slot.date.slice(0, 7) === month);
    const days = new Set(items.map((r) => r.slot.date)).size;
    const counts = zeroCounts();
    for (const item of items) {
      counts.babies += item.counts.babies;
      counts.kinder += item.counts.kinder;
      counts.kids += item.counts.kids;
      counts.preteens += item.counts.preteens;
    }
    const total = valueForGroup(counts, options.group);
    return {
      key: month,
      label: month,
      sublabel: `${items.length} ${items.length === 1 ? "reunión" : "reuniones"}`,
      meetings: items.length,
      days,
      counts,
      total,
      avgPerMeeting: items.length ? total / items.length : 0,
      avgCounts: {
        babies: counts.babies / items.length,
        kinder: counts.kinder / items.length,
        kids: counts.kids / items.length,
        preteens: counts.preteens / items.length
      }
    };
  });

  const timeScopeRows = yearSlots
    .filter((o) => selectedMonth === "all" || o.date.slice(0, 7) === selectedMonth)
    .map((slot) => ({ slot, rec: recordByKey.get(slot.key) ?? null }))
    .filter((item): item is { slot: MeetingSlot; rec: AttendanceRecord } => item.rec !== null);

  const byTimeMap = new Map<string, { label: string; meetings: number; counts: GroupCounts }>();
  for (const { slot, rec } of timeScopeRows) {
    const key = `${slot.time}|${slot.name}`;
    const entry = byTimeMap.get(key) ?? { label: `${slot.name} · ${slot.time}`, meetings: 0, counts: zeroCounts() };
    entry.meetings++;
    entry.counts.babies += rec.babies;
    entry.counts.kinder += rec.kinder;
    entry.counts.kids += rec.kids;
    entry.counts.preteens += rec.preteens;
    byTimeMap.set(key, entry);
  }
  const byTime: AttendanceTimeStat[] = [...byTimeMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => {
      const total = valueForGroup(item.counts, options.group);
      return {
        key,
        label: item.label,
        meetings: item.meetings,
        total,
        avgPerMeeting: item.meetings ? total / item.meetings : 0,
        avgCounts: {
          babies: item.counts.babies / item.meetings,
          kinder: item.counts.kinder / item.meetings,
          kids: item.counts.kids / item.meetings,
          preteens: item.counts.preteens / item.meetings
        }
      };
    });

  const allRecordedTime = sortedSlots
    .filter((o) => selectedTime === "all" || `${o.time}|${o.name}` === selectedTime)
    .map((slot) => ({ slot, rec: recordByKey.get(slot.key) ?? null }))
    .filter((item): item is { slot: MeetingSlot; rec: AttendanceRecord } => item.rec !== null);

  const recordedYearKeys = [...new Set(allRecordedTime.map((x) => x.slot.date.slice(0, 4)))].sort();
  const byYear: AttendanceYearStat[] = recordedYearKeys.map((year) => {
    const items = allRecordedTime.filter((x) => x.slot.date.slice(0, 4) === year);
    const days = new Set(items.map((x) => x.slot.date)).size;
    const months = new Set(items.map((x) => x.slot.date.slice(0, 7))).size;
    const counts = zeroCounts();
    for (const { rec } of items) {
      counts.babies += rec.babies;
      counts.kinder += rec.kinder;
      counts.kids += rec.kids;
      counts.preteens += rec.preteens;
    }
    const total = valueForGroup(counts, options.group);
    return {
      year,
      meetings: items.length,
      days,
      months,
      total,
      avgPerMeeting: items.length ? total / items.length : 0,
      avgPerDay: days ? total / days : 0,
      avgPerMonth: months ? total / months : 0,
      avgCounts: {
        babies: counts.babies / items.length,
        kinder: counts.kinder / items.length,
        kids: counts.kids / items.length,
        preteens: counts.preteens / items.length
      }
    };
  });

  return {
    allYears,
    availableMonths,
    availableTimes,
    rows,
    recordedRows,
    totalMeetings: rows.length,
    recordedMeetings,
    recordedDays,
    recordedMonths,
    recordedYears,
    totalValue,
    avgPerMeeting,
    avgPerDay,
    avgPerMonth,
    avgPerYear,
    peakValue,
    peakRow,
    groupTotals,
    groupAverages,
    byMeeting,
    byDay,
    byMonth,
    byTime,
    byYear
  };
}
