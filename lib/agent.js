const coins = [
  ['bitcoin','btc'],['ethereum','eth'],['tether','usdt'],['binancecoin','bnb'],['solana','sol'],['usd-coin','usdc'],['xrp','xrp'],['staked-ether','steth'],['dogecoin','doge'],['toncoin','ton'],['cardano','ada'],['avalanche-2','avax'],['shiba-inu','shib'],['tron','trx'],['wrapped-bitcoin','wbtc'],['chainlink','link'],['polkadot','dot'],['bitcoin-cash','bch'],['near','near'],['uniswap','uni'],['litecoin','ltc'],['internet-computer','icp'],['dai','dai'],['ethereum-classic','etc'],['aptos','apt'],['render-token','render'],['cosmos','atom'],['stellar','xlm'],['filecoin','fil'],['hedera-hashgraph','hbar']
];
const aliases = new Map(coins.flatMap(([id,symbol]) => [[id,id],[symbol,id]]));
for (const [name,id] of Object.entries({'binance coin':'binancecoin','usd coin':'usd-coin','staked ether':'staked-ether','avalanche':'avalanche-2','shiba inu':'shiba-inu','wrapped bitcoin':'wrapped-bitcoin','internet computer':'internet-computer','render':'render-token','cosmos hub':'cosmos','hedera':'hedera-hashgraph','near protocol':'near','ton':'toncoin','polkadot':'polkadot','bitcoin cash':'bitcoin-cash'})) aliases.set(name,id);
const knownPattern = new RegExp(`\\b(${[...aliases.keys()].sort((a,b)=>b.length-a.length).join('|')})\\b`, 'g');
const coinish = /\b(?:price|market cap|cap|overview|coin|token|of|for)\s+(?:of\s+)?([a-z][a-z0-9-]{1,30})\b|\b([a-z][a-z0-9-]{1,30})\s+(?:price|market cap|overview)\b/i;

export function parseIntent(question = '') {
  const q = question.trim().toLowerCase();
  const ids = extractIds(q);
  if (/watchlist|my coins|portfolio risk/.test(q)) return { intent: 'watchlist-risk', tools: ['coins'], params: { ids: [], limit: 20 } };
  if (/\b(compare|versus|\bvs\.?\b)/.test(q)) return { intent: 'compare', tools: ['coins'], params: { ids: ids.slice(0,5), limit: 5 } };
  if (ids.length) return { intent: 'coin-lookup', tools: ['coins'], params: { ids, limit: 1 } };
  if (/\bmarket overview\b|\bmarket today\b/.test(q)) return { intent: 'market-overview', tools: ['markets'], params: {} };
  if (coinish.test(q)) return { intent: 'unsupported-coin', tools: [], params: { ids: [], limit: 0 } };
  if (/\b(news|headlines?)\b|\blatest\b/.test(q)) return { intent: 'news', tools: ['news'], params: { limit: 10 } };
  if (/market overview|market today|market cap|\boverview\b/.test(q)) return { intent: 'market-overview', tools: ['markets'], params: {} };
  if (/\b(mover|movers|top gainers|top losers)\b/.test(q)) return { intent: 'top-movers', tools: ['coins'], params: { ids: [], limit: 20 } };
  return { intent: 'unsupported', tools: [], params: { ids: [], limit: 0 } };
}
function extractIds(q) { return [...new Set([...q.matchAll(knownPattern)].map(m => aliases.get(m[1])))]; }
export function capParams(input = {}) {
  const ids = Array.isArray(input.ids) ? input.ids.filter(x => typeof x === 'string' && /^[a-z0-9-]{1,40}$/i.test(x)).slice(0, 5) : [];
  const limit = Math.max(1, Math.min(50, Number.parseInt(input.limit, 10) || 20));
  const currency = ['USD','EUR','INR','GBP'].includes(String(input.currency || 'USD').toUpperCase()) ? String(input.currency || 'USD').toUpperCase() : 'USD';
  return { limit, currency, ids };
}
export function riskFlags(coin) {
  const flags = [];
  const change = Number(coin.priceChange1d ?? coin.priceChange1dPercent ?? 0);
  if (Math.abs(change) >= 10) flags.push(`Large 24h move: ${change.toFixed(1)}%`);
  const volume = Number(coin.volume ?? coin.volume24h ?? 0), cap = Number(coin.marketCap ?? 0);
  if (cap > 0 && volume / cap < 0.01) flags.push('Thin 24h volume relative to market cap');
  if (Number(coin.rank) > 100) flags.push(`Lower market rank: #${coin.rank}`);
  return flags;
}
export function toMarkdown(brief) {
  return `# ${brief.headline}\n\n${brief.findings.map(x => `- ${x}`).join('\n')}\n\n${brief.risks.length ? `## Risk flags\n${brief.risks.map(x=>`- ${x}`).join('\n')}\n\n` : ''}Sources: ${brief.sources.join(', ')}\n\n${brief.synthetic ? brief.freshness : `As of ${brief.freshness}`}. ${brief.disclaimer}`;
}
export function updateWatchlist(list, coin) { const found = list.some(x => x.id === coin.id); return found ? list.filter(x => x.id !== coin.id) : [...list, { id: coin.id, name: coin.name, symbol: coin.symbol }]; }
export function validateWatchlist(value) {
  if (!Array.isArray(value)) return [];
  return value.map(x => typeof x === 'string' ? x : x?.id).filter(id => typeof id === 'string' && /^[a-z0-9-]{1,40}$/i.test(id)).slice(0,20);
}
export function responseList(payload, key) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.result)) return payload.result;
  if (Array.isArray(payload?.[key])) return payload[key];
  if (Array.isArray(payload?.data)) return payload.data;
  return null;
}
export function normalizeCoin(payload) {
  const coin = payload?.coin || payload?.result || payload?.data || payload;
  return coin && typeof coin === 'object' && !Array.isArray(coin) && typeof coin.id === 'string' && typeof coin.name === 'string' && typeof coin.symbol === 'string' && Number.isFinite(Number(coin.price)) ? coin : null;
}
export function briefProvenance(synthetic, now = new Date().toISOString()) {
  return synthetic
    ? { headline: 'Demo dataset — synthetic data', source: 'Synthetic demo dataset', freshness: 'Demo dataset · fixed sample values, not current market data' }
    : { headline: null, source: 'CoinStats REST API', freshness: now };
}
export function syntheticDataShown({ coins = [], items = [] } = {}) { return coins.length > 0 || items.length > 0; }
