// A mixed recording preserves turn order, while each participant's own mic
// recording proves who said the words. Match only substantial, distinctive
// phrases found in one mic transcript; a roster alone is never evidence.
type NamedTrack = { name: string; text: string };

function spokenCharacters(text: string) {
  return Array.from(text
    .replace(/\[[^\]]*\]/g, "")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, ""));
}

function shingles(characters: string[], width = 7) {
  const values = new Set<string>();
  for (let index = 0; index + width <= characters.length; index += 1) {
    values.add(characters.slice(index, index + width).join(""));
  }
  return values;
}

export function attributeMixedSpeakerTurns(transcript: string, tracks: NamedTrack[]) {
  const byName = new Map<string, string[]>();
  for (const track of tracks) {
    const name = track.name.trim();
    if (!name) continue;
    byName.set(name, [...(byName.get(name) ?? []), track.text]);
  }
  const evidence = [...byName]
    .map(([name, texts]) => {
      const characters = spokenCharacters(texts.join("\n"));
      return { name, normalized: characters.join(""), grams: shingles(characters) };
    })
    .filter((track) => track.name && track.grams.size >= 8);
  if (!evidence.length) return transcript;

  return transcript.split("\n").map((line) => {
    const turn = line.match(/^(\s*)(?:Speaker\s+\d+|Unknown Speaker)\s*[:：]\s*(.+)$/i);
    if (!turn) return line;
    const words = spokenCharacters(turn[2]);
    // Brief replies and mostly unclear turns cannot identify a voice from
    // text. Keep their original generic label instead of assigning a name.
    if (words.length < 18) return line;
    const exact = evidence.filter((track) => track.normalized.includes(words.join("")));
    if (exact.length === 1) return `${turn[1]}${exact[0].name}: ${turn[2]}`;
    const grams = shingles(words);
    if (grams.size < 10) return line;
    const ranked = evidence.map((track) => ({
      name: track.name,
      coverage: [...grams].filter((gram) => track.grams.has(gram)).length / grams.size
    })).sort((a, b) => b.coverage - a.coverage);
    const [best, second] = ranked;
    if (!best || best.coverage < 0.72 || (second && best.coverage - second.coverage < 0.28)) return line;
    return `${turn[1]}${best.name}: ${turn[2]}`;
  }).join("\n");
}
