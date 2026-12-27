export const RECENT_SEARCH_LIMIT = 5;
export type SearchMode = "names" | "omni";
const normalize = (raw: string) => raw.trim().replace(/\s+/g, " ");
const key = (raw: string) => normalize(raw).toLocaleLowerCase();

/** Stored search history contains queries only, never result paths or content. */
export function readRecentSearches(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const recent: string[] = [];
  for (const raw of value) {
    if (typeof raw !== "string") continue;
    const query = normalize(raw);
    if (!query || query.length > 512 || seen.has(key(query))) continue;
    seen.add(key(query));
    recent.push(query);
    if (recent.length === RECENT_SEARCH_LIMIT) break;
  }
  return recent;
}

export function rememberSearch(previous: unknown, raw: string): string[] {
  const query = normalize(raw);
  const recent = readRecentSearches(previous);
  if (!query || query.length > 512) return recent;
  return [query, ...recent.filter(value => key(value) !== key(query))].slice(0, RECENT_SEARCH_LIMIT);
}

export function recentSearchKey(mode: SearchMode): string {
  return `fjg-vcc:recent-searches:v1:${mode}`;
}
