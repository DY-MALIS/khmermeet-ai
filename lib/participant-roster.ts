// Preserve the number of people with the same display name. The roster is a
// participant list, not a set of unique strings.
export function mergeParticipantRoster(existing: string[], observed: string[], limit = 100) {
  const roster = existing.map((name) => name.trim()).filter(Boolean).slice(0, limit);
  const have = new Map<string, number>();
  for (const name of roster) have.set(name, (have.get(name) ?? 0) + 1);
  const seen = new Map<string, number>();
  for (const rawName of observed) {
    const name = rawName.trim();
    if (!name) continue;
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    if (count > (have.get(name) ?? 0) && roster.length < limit) {
      roster.push(name);
      have.set(name, count);
    }
  }
  return roster;
}

export function preferCompleteParticipantRoster(clientNames: string[], serverNames: string[]) {
  return serverNames.length >= clientNames.length ? serverNames : clientNames;
}
