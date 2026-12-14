export const HISTORY_KEY = 'flightsim.recentWorlds';
export const HISTORY_LIMIT = 8;

export function readHistory(storage) {
  if (!storage) return [];
  try {
    const parsed = JSON.parse(storage.getItem(HISTORY_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.seed === 'string' && item.seed.length > 0 && item.seed !== 'built-in')
      .slice(0, HISTORY_LIMIT)
      .map((item) => ({
        seed: item.seed,
        name: typeof item.name === 'string' && item.name ? item.name : item.seed,
        id: typeof item.id === 'string' && item.id ? item.id : `seed:${item.seed}`,
      }));
  } catch {
    return [];
  }
}

export function rememberWorld(storage, world) {
  if (!storage || !world || world.seed === 'built-in') return readHistory(storage);
  const next = [
    { seed: String(world.seed), name: world.name, id: world.id },
    ...readHistory(storage).filter((item) => item.seed !== String(world.seed)),
  ].slice(0, HISTORY_LIMIT);
  try {
    storage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    return next;
  }
  return next;
}
