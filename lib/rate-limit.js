const hits = new Map();
const windowMs = 60_000;
const maxHits = 20;

export function allowsBriefRequest(ip, now = Date.now()) {
  const recent = (hits.get(ip) || []).filter(time => now - time < windowMs);
  if (recent.length >= maxHits) { hits.set(ip, recent); return false; }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 1000) {
    for (const [key, times] of hits) if (!times.some(time => now - time < windowMs)) hits.delete(key);
  }
  return true;
}
