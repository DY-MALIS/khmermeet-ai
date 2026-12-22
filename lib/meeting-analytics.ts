type SpeakerDurationGroup = { speakerName: string | null; _sum: { startMs: number | null; endMs: number | null } };

// Deadlines are entered as calendar dates and stored at UTC midnight. A task
// due today stays on time until the next calendar day in Cambodia.
export function startOfTodayInCambodia(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Phnom_Penh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(now);
  const part = (type: "year" | "month" | "day") => parts.find((item) => item.type === type)?.value;
  return new Date(`${part("year")}-${part("month")}-${part("day")}T00:00:00.000Z`);
}

export function sumSpeakingTimeBySpeaker(groups: SpeakerDurationGroup[]) {
  const totals = new Map<string, number>();
  for (const group of groups) {
    const name = group.speakerName?.trim();
    if (!name) continue;
    const ms = Math.max(0, (group._sum.endMs ?? 0) - (group._sum.startMs ?? 0));
    totals.set(name, (totals.get(name) ?? 0) + ms);
  }
  return [...totals.entries()]
    .map(([name, ms]) => ({ name, seconds: Math.round(ms / 1000) }))
    .filter((group) => group.seconds > 0)
    .sort((a, b) => b.seconds - a.seconds);
}
