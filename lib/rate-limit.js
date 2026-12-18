const hits = new Map();
const windowMs = 60_000;
const maxHits = 20;

export function allowsBriefRequest(ip, now = Date.now(), cost = 1) {
  const recent = (hits.get(ip) || []).filter(entry => now - entry.at < windowMs);
  const used = recent.reduce((sum, entry) => sum + entry.cost, 0);
  if (used + cost > maxHits) { hits.set(ip, recent); return false; }
  recent.push({ at: now, cost });
  hits.set(ip, recent);
  if (hits.size > 1000) {
    for (const [key, times] of hits) if (!times.some(entry => now - entry.at < windowMs)) hits.delete(key);
  }
  return true;
}
