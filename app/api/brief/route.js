import { NextResponse } from 'next/server';
import { briefProvenance, capParams, normalizeCoin, parseIntent, responseList, riskFlags, syntheticDataShown, validateWatchlist } from '../../../lib/agent.js';
import { allowsBriefRequest } from '../../../lib/rate-limit.js';

const demoCoins = [
  { id:'bitcoin', name:'Bitcoin', symbol:'BTC', rank:1, price:67420, priceChange1d:2.8, marketCap:1330000000000, volume:28500000000 },
  { id:'ethereum', name:'Ethereum', symbol:'ETH', rank:2, price:3520, priceChange1d:-1.4, marketCap:422000000000, volume:12100000000 },
  { id:'solana', name:'Solana', symbol:'SOL', rank:5, price:168.4, priceChange1d:12.2, marketCap:76000000000, volume:510000000 },
  { id:'dogecoin', name:'Dogecoin', symbol:'DOGE', rank:9, price:0.16, priceChange1d:-11.1, marketCap:23000000000, volume:75000000 }
];
const demoNews = [{ title:'Demo dataset: crypto market news example', source:'CoinBrief demo', description:'Illustrative placeholder article; no live news feed is connected.' }];
const demoMarkets = [{ name:'Demo market overview', exchange:'CoinBrief demo', volume:0, base:'Sample market record' }];
const cash = n => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:n<1?4:2}).format(n);
function getIp(request) { return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown'; }
function coinFinding(c) { return `${c.name} (${c.symbol}): ${cash(Number(c.price))}, ${Number(c.priceChange1d||0)>=0?'+':''}${Number(c.priceChange1d||0).toFixed(1)}% over 24h; market cap ${cash(Number(c.marketCap)||0)}.`; }
function itemFinding(item) { return [item.title || item.name || item.headline, item.source || item.exchange, item.description || item.summary].filter(Boolean).join(' — '); }

export async function POST(request) {
  if (!allowsBriefRequest(getIp(request))) return NextResponse.json({error:'Too many brief requests. Try again in a minute.'},{status:429});
  let body;
  try { body = await request.json(); } catch { return NextResponse.json({error:'Send a question as JSON.'},{status:400}); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({error:'Send a question as JSON.'},{status:400});
  const question = typeof body.question === 'string' ? body.question.slice(0,500) : '';
  if (!question.trim()) return NextResponse.json({error:'Enter a question to build a brief.'},{status:400});
  const plan = parseIntent(question), params = capParams(plan.params), watchIds = validateWatchlist(body.watchlist);
  const key = process.env.COINSTATS_API_KEY;
  let synthetic = false, coins = [], items = [], trace = [];
  const makeDemo = () => {
    synthetic = true;
    if (plan.intent === 'coin-lookup' || plan.intent === 'compare') coins = demoCoins.filter(c => params.ids.includes(c.id));
    else if (plan.intent === 'watchlist-risk') coins = demoCoins.filter(c => watchIds.includes(c.id));
    else if (plan.intent === 'top-movers') coins = [...demoCoins].sort((a,b)=>Math.abs(b.priceChange1d)-Math.abs(a.priceChange1d)).slice(0,5);
    else if (plan.intent === 'news') items = demoNews;
    else if (plan.intent === 'market-overview') items = demoMarkets;
    synthetic = syntheticDataShown({coins,items});
  };
  if (plan.tools.length && key) {
    let failed = false;
    const requests = plan.intent === 'coin-lookup' ? params.ids.map(id => [`coins:${id}`, `/v1/coins/${encodeURIComponent(id)}`])
      : plan.intent === 'compare' ? params.ids.map(id => [`coins:${id}`, `/v1/coins/${encodeURIComponent(id)}`])
      : plan.intent === 'watchlist-risk' ? watchIds.map(id => [`coins:${id}`, `/v1/coins/${encodeURIComponent(id)}`])
      : [[plan.tools[0], `/v1/${plan.tools[0]}`]];
    if (plan.intent === 'watchlist-risk' && !watchIds.length) requests.length = 0;
    if ((plan.intent === 'coin-lookup' || plan.intent === 'compare') && !params.ids.length) requests.length = 0;
    for (const [tool, endpoint] of requests) {
      const started = Date.now();
      let status = 'ok';
      try {
        const query = new URLSearchParams({limit:String(params.limit),currency:params.currency});
        const url = endpoint.startsWith('/v1/coins/') ? `https://api.coinstats.app${endpoint}` : `https://api.coinstats.app${endpoint}?${query}`;
        const res = await fetch(url, {headers:{'X-API-KEY':key}, signal:AbortSignal.timeout(7000), cache:'no-store'});
        if (!res.ok) throw new Error('upstream');
        const payload = await res.json();
        if (tool.startsWith('coins:')) {
          const coin = normalizeCoin(payload);
          if (!coin || coin.id !== endpoint.split('/').pop()) throw new Error('unexpected coin shape');
          coins.push(coin);
        } else if (tool === 'coins') {
          const list = responseList(payload, 'coins');
          if (!list || list.some(c => !normalizeCoin(c))) throw new Error('unexpected coins shape');
          coins = list;
        } else {
          const list = responseList(payload, tool);
          if (!list || list.some(item => !item || typeof item !== 'object' || !(item.title || item.name || item.headline))) throw new Error('unexpected response shape');
          items = list;
        }
      } catch { failed = true; status = 'demo fallback'; }
      trace.push({tool,endpoint,status,latencyMs:Date.now()-started,credits:'CoinStats plan dependent'});
      if (failed) break;
    }
    if (failed) { coins = []; items = []; makeDemo(); }
  } else if (plan.tools.length) {
    makeDemo();
    trace = plan.tools.map(tool => ({tool,endpoint:`/v1/${tool}`,status:'demo',latencyMs:0,credits:'CoinStats plan dependent'}));
  }
  const findings = plan.intent === 'news' || plan.intent === 'market-overview' ? items.map(itemFinding) : coins.map(coinFinding);
  let honestEmpty = '';
  if (plan.intent === 'unsupported-coin') honestEmpty = 'I could not identify that asset. CoinBrief supports its recognised coin list for lookups; no unrelated market data was substituted.';
  else if (plan.intent === 'unsupported') honestEmpty = 'I could not match that question to a supported market brief. Try a coin name or symbol, top movers, market overview, news, compare, or watchlist risk.';
  else if (plan.intent === 'watchlist-risk' && !watchIds.length) honestEmpty = 'Your watchlist is empty. Add a recognised coin from a brief before requesting watchlist risk.';
  else if (!findings.length) honestEmpty = 'No matching data was returned for this request.';
  const now = new Date().toISOString();
  const fallbackFinding = honestEmpty || 'No matching data was returned for this request.';
  const provenance = briefProvenance(synthetic, now);
  if (!synthetic && !trace.some(entry => entry.status === 'ok')) {
    provenance.source = 'No external data used';
    provenance.freshness = 'No external data fetched';
  }
  const headline = synthetic ? provenance.headline : `${plan.intent.replaceAll('-',' ')} — CoinStats data`;
  const brief = {intent:plan.intent,synthetic,liveData:!synthetic&&trace.some(entry=>entry.status==='ok'),coins:coins.slice(0,10).map(({id,name,symbol})=>({id,name,symbol})),headline,findings:findings.length?findings:[fallbackFinding],risks:coins.flatMap(riskFlags),sources:[provenance.source],freshness:provenance.freshness,disclaimer:'For information only. Not financial advice.',trace};
  return NextResponse.json(brief);
}
