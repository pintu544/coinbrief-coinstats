'use client';

import { useEffect, useState } from 'react';
import { toMarkdown, updateWatchlist } from '../lib/agent.js';

const examples = [
  { en: 'What are today’s top movers?', hi: 'आज के सबसे बड़े उतार-चढ़ाव क्या हैं?' },
  { en: 'Compare bitcoin vs ethereum', hi: 'Bitcoin और Ethereum की तुलना करें' },
  { en: 'Check my watchlist risk', hi: 'मेरी वॉचलिस्ट का जोखिम देखें' },
  { en: 'What is the market sentiment?', hi: 'बाज़ार का माहौल कैसा है?' },
  { en: 'Show trending crypto headlines', hi: 'लोकप्रिय क्रिप्टो सुर्खियां दिखाएं' },
  { en: 'Wallet X-ray', hi: 'वॉलेट एक्स-रे', wallet: true },
];
const labels = {
  en: {
    ask: 'Ask your market question', run: 'Build brief', watch: 'Watchlist', mcp: 'MCP connections', trace: 'Agent tool trace', sources: 'Sources & freshness', save: 'Add to watchlist', remove: 'Remove from watchlist', copy: 'Copy Markdown', download: 'Download brief', demo: 'DEMO DATA · NOT LIVE', live: 'LIVE COINSTATS DATA', noData: 'NO LIVE DATA', planner: 'Rule-based agent planner', disclaimer: 'For information only. Not financial advice.',
    pulse: 'Market pulse', loading: 'Loading market pulse…', pulseError: 'Market pulse is unavailable right now.', marketCap: 'Total market cap', volume: '24h volume', dominance: 'BTC dominance', capChange: 'Market cap change', fearGreed: 'Fear & Greed', yesterday: 'vs yesterday', breadth: 'Market breadth', advancers: 'Advancers', decliners: 'Decliners', median: 'Median 24h change', gainer: 'Top gainer', loser: 'Top loser', public: 'Public address only. Never enter a seed phrase or private key.', wallet: 'Wallet X-ray', address: 'Public wallet address', chain: 'Chain', inspect: 'Inspect wallet', auto: 'Auto detect', freshness: 'Updated', sentiment: 'Market sentiment', trending: 'Trending headlines', start: 'START WITH', coinStatsMcp: 'CoinStats MCP', mcpIntro: 'Connect an MCP client to the market tools.', mcpUsage: 'REST uses API credits. MCP uses OAuth. x402 enables qualifying paid requests.', coinBriefMcp: 'CoinBrief MCP', tools: 'Available tools', copyUrl: 'Copy URL', copied: 'Copied', copyFailed: 'Copy failed', read: 'THE READ', risks: 'RISK FLAGS', emptyWatch: 'Your list is empty. Add coins from any brief to keep an eye on them.', track: 'Track an asset from this brief', runWatch: 'Run watchlist risk brief', questionPlaceholder: 'Try: what moved today, and what should I watch?', language: 'Switch language', partial: 'Partial live data',
  },
  hi: {
    ask: 'बाज़ार के बारे में पूछें', run: 'ब्रीफ़ बनाएं', watch: 'वॉचलिस्ट', mcp: 'MCP कनेक्शन', trace: 'एजेंट टूल ट्रेस', sources: 'स्रोत और ताज़गी', save: 'वॉचलिस्ट में जोड़ें', remove: 'वॉचलिस्ट से हटाएं', copy: 'Markdown कॉपी करें', download: 'ब्रीफ़ डाउनलोड करें', demo: 'डेमो डेटा · लाइव नहीं', live: 'लाइव COINSTATS डेटा', noData: 'लाइव डेटा उपलब्ध नहीं', planner: 'नियम-आधारित एजेंट प्लानर', disclaimer: 'केवल जानकारी के लिए। वित्तीय सलाह नहीं।',
    pulse: 'बाज़ार की झलक', loading: 'बाज़ार की जानकारी लोड हो रही है…', pulseError: 'बाज़ार की जानकारी अभी उपलब्ध नहीं है।', marketCap: 'कुल बाज़ार मूल्य', volume: '24 घंटे का वॉल्यूम', dominance: 'BTC प्रभुत्व', capChange: 'बाज़ार मूल्य में बदलाव', fearGreed: 'डर और लालच', yesterday: 'कल से बदलाव', breadth: 'बाज़ार का रुझान', advancers: 'बढ़ने वाले', decliners: 'घटने वाले', median: 'माध्य 24 घंटे का बदलाव', gainer: 'सबसे बड़ा लाभ', loser: 'सबसे बड़ी गिरावट', public: 'केवल सार्वजनिक पता डालें। सीड फ़्रेज़ या निजी कुंजी कभी न डालें।', wallet: 'वॉलेट एक्स-रे', address: 'सार्वजनिक वॉलेट पता', chain: 'चेन', inspect: 'वॉलेट देखें', auto: 'अपने आप पहचानें', freshness: 'अपडेट', sentiment: 'बाज़ार का माहौल', trending: 'लोकप्रिय सुर्खियां', start: 'यहां से शुरू करें', coinStatsMcp: 'CoinStats MCP', mcpIntro: 'बाज़ार टूल से जुड़ने के लिए MCP क्लाइंट कनेक्ट करें।', mcpUsage: 'REST में API क्रेडिट लगते हैं। MCP में OAuth है। x402 योग्य सशुल्क अनुरोधों के लिए है।', coinBriefMcp: 'CoinBrief MCP', tools: 'उपलब्ध टूल', copyUrl: 'URL कॉपी करें', copied: 'कॉपी हो गया', copyFailed: 'कॉपी नहीं हुआ', read: 'बाज़ार का हाल', risks: 'जोखिम संकेत', emptyWatch: 'आपकी सूची खाली है। किसी ब्रीफ़ से कॉइन जोड़कर नज़र रखें।', track: 'इस ब्रीफ़ से एसेट ट्रैक करें', runWatch: 'वॉचलिस्ट जोखिम ब्रीफ़ चलाएं', questionPlaceholder: 'उदाहरण: आज क्या बदला और मुझे किस पर नज़र रखनी चाहिए?', language: 'भाषा बदलें', partial: 'आंशिक लाइव डेटा',
  },
};
const chains = [
  ['auto', 'Auto'], ['ethereum', 'Ethereum'], ['solana', 'Solana'], ['bitcoin', 'Bitcoin'],
  ['binancesmartchain', 'BNB Chain'], ['polygon-wallet', 'Polygon'], ['arbitrum-wallet', 'Arbitrum'], ['base-wallet', 'Base'],
];
const tools = ['market_pulse', 'market_sentiment', 'coin_brief', 'wallet_xray'];
const validWatchlist = value => Array.isArray(value) ? value.filter(x => x && typeof x === 'object' && !Array.isArray(x) && typeof x.id === 'string' && /^[a-z0-9-]{1,40}$/i.test(x.id) && typeof x.name === 'string' && typeof x.symbol === 'string').slice(0, 20) : [];
const compact = value => {
  const n = Number(value);
  if (value === null || value === undefined || value === '' || !Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  if (abs >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  return `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
};
const pct = value => value === null || value === undefined || !Number.isFinite(Number(value)) ? '—' : `${Number(value) > 0 ? '+' : ''}${Number(value).toFixed(1)}%`;
const dateLabel = value => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};
const allocationRows = values => {
  const rows = Array.isArray(values) ? values : [];
  return rows.filter(x => x && Number.isFinite(Number(x.pct))).map(x => ({ ...x, pct: Math.max(0, Math.min(100, Number(x.pct))) }));
};

function Gauge({ value, classification, delta, labels: t }) {
  const score = Number.isFinite(Number(value)) ? Math.max(0, Math.min(100, Number(value))) : null;
  const deltaValue = Number.isFinite(Number(delta)) ? Number(delta) : null;
  const translatedClass = t === labels.hi ? ({ Fear: 'डर', 'Extreme Fear': 'अत्यधिक डर', Neutral: 'तटस्थ', Greed: 'लालच', 'Extreme Greed': 'अत्यधिक लालच' }[classification] || classification) : classification;
  return <div className="gauge" aria-label={`${t.fearGreed}: ${score === null ? '—' : score}, ${translatedClass || '—'}`}>
    <div className={`gauge-track ${score === null ? 'is-empty' : ''}`}><span className="gauge-fill"/>{score !== null && <span className="gauge-marker" style={{ left: `${score}%` }}/>}</div>
    <div className="gauge-values"><strong>{score ?? '—'} <span>{translatedClass || '—'}</span></strong><span>{t.yesterday}: {deltaValue === null ? '—' : pct(deltaValue)}</span></div>
  </div>;
}

function Sparkline({ series, lang }) {
  const points = (Array.isArray(series) ? series : []).map(x => Number(x?.price ?? x?.value ?? x?.[1])).filter(Number.isFinite);
  if (points.length < 2) return null;
  const min = Math.min(...points), max = Math.max(...points), range = max - min || 1;
  const coords = points.map((v, i) => `${(i / (points.length - 1)) * 300},${42 - ((v - min) / range) * 34}`).join(' ');
  const change = points[0] === 0 ? null : ((points.at(-1) - points[0]) / Math.abs(points[0])) * 100;
  const hindi = lang === 'hi';
  return <div className="series-panel"><div className="series-label"><span>{hindi ? '7 दिन का मूल्य' : '7D PRICE SERIES'}</span><strong className={change === null ? '' : change >= 0 ? 'positive' : 'negative'}>{change === null ? '—' : pct(change)}</strong></div><svg className="sparkline" viewBox="0 0 300 48" role="img" aria-label={`${hindi ? 'सात दिन की मूल्य श्रृंखला' : 'Seven day price series'}. ${hindi ? 'न्यूनतम' : 'Min'} ${min}, ${hindi ? 'अधिकतम' : 'max'} ${max}.`} preserveAspectRatio="none"><polyline points={coords} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round"/></svg><div className="series-extremes"><span>{hindi ? 'न्यूनतम' : 'Min'} {min.toLocaleString('en-US', { maximumFractionDigits: 4 })}</span><span>{hindi ? 'अधिकतम' : 'Max'} {max.toLocaleString('en-US', { maximumFractionDigits: 4 })}</span></div></div>;
}

export default function Home() {
  const [q, setQ] = useState(''), [brief, setBrief] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [lang, setLang] = useState('en'), [watch, setWatch] = useState([]), [briefCopyState, setBriefCopyState] = useState(''), [urlCopyState, setUrlCopyState] = useState(''), [pulse, setPulse] = useState(null), [pulseLoading, setPulseLoading] = useState(true), [pulseError, setPulseError] = useState(false), [walletAddress, setWalletAddress] = useState(''), [walletChain, setWalletChain] = useState('auto'), [coinBriefMcpUrl, setCoinBriefMcpUrl] = useState('');
  const t = labels[lang];

  useEffect(() => {
    try { setWatch(validWatchlist(JSON.parse(localStorage.getItem('coinbrief-watchlist') || '[]'))); } catch { setWatch([]); }
    setCoinBriefMcpUrl(`${window.location.origin}/api/mcp`);
    let active = true;
    fetch('/api/pulse').then(res => { if (!res.ok) throw new Error('pulse'); return res.json(); }).then(data => { if (active) setPulse(data); }).catch(() => { if (active) setPulseError(true); }).finally(() => { if (active) setPulseLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  function save(list) {
    const valid = validWatchlist(list); setWatch(valid);
    try { localStorage.setItem('coinbrief-watchlist', JSON.stringify(valid)); } catch { setError('Could not save your watchlist in this browser.'); }
  }
  async function submit(question = q, extra = {}) {
    if (extra.address !== undefined && !extra.address.trim()) { setError(lang === 'hi' ? 'कृपया सार्वजनिक वॉलेट पता डालें।' : 'Enter a public wallet address.'); return; }
    setBusy(true); setError(''); setQ(question);
    try {
      const res = await fetch('/api/brief', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question, watchlist: watch.map(x => x.id), ...extra }) });
      const data = await res.json(); if (!res.ok) throw new Error(data.error || 'Could not build the brief.'); setBrief(data);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function copyText(value, target = 'url') {
    const setState = target === 'brief' ? setBriefCopyState : setUrlCopyState;
    try { await navigator.clipboard.writeText(value); setState(t.copied); } catch { setState(t.copyFailed); }
    window.setTimeout(() => setState(''), 2000);
  }
  async function copy() { await copyText(toMarkdown(brief), 'brief'); }

  const metrics = Array.isArray(brief?.metrics) ? brief.metrics.filter(Boolean) : [];
  const allocations = allocationRows(brief?.allocations);
  const gain = pulse?.topGainer, loss = pulse?.topLoser, breadth = pulse?.breadth;
  const pulseUnavailable = pulse?.liveData ? [...new Set((pulse.trace || []).filter(row => row.status === 'unavailable').map(row => row.tool))] : [];
  const pulseMetrics = [[t.marketCap, compact(pulse?.marketCap)], [t.volume, compact(pulse?.volume24h)], [t.dominance, pulse?.btcDominance == null ? '—' : `${pulse.btcDominance}%`], [t.capChange, pct(pulse?.marketCapChange)]];

  return <main className="shell"><header className="top"><a className="wordmark" href="#top"><span className="mark">C</span> coinbrief</a><div className="top-actions"><span className="planner">◉ {t.planner}</span><button className="lang" onClick={() => setLang(lang === 'en' ? 'hi' : 'en')} aria-label={t.language}>{lang === 'en' ? 'हिंदी' : 'English'}</button></div></header>
    <section className="intro" id="top"><div className="intro-copy"><h1>Less noise.<br/><em>More signal.</em></h1><p>A clear-eyed read on the crypto market, built from your question and backed by visible sources.</p></div><div className="stamp"><span>FIELD NOTE</span><b>01</b><small>MARKET DESK<br/>ALWAYS ON</small></div></section>

    <section className="pulse-panel" aria-labelledby="pulse-title"><div className="pulse-heading"><h2 id="pulse-title">{t.pulse}</h2>{pulse && <span className={`status ${pulse.synthetic ? 'demo' : ''}`}>{pulse.synthetic ? t.demo : pulse.liveData ? t.live : t.noData}</span>}</div>
      {pulseLoading ? <div className="pulse-skeleton" aria-label={t.loading}><span/><span/><span/><span/></div> : pulseError ? <p className="pulse-note" role="status">{t.pulseError}</p> : pulse && <>
        <div className="pulse-metrics">{pulseMetrics.map(([label, value]) => <div className="pulse-metric" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
        <div className="pulse-detail-grid"><section className="pulse-detail"><h3>{t.fearGreed}</h3>{pulse.fearGreed ? <Gauge value={pulse.fearGreed.value} classification={pulse.fearGreed.classification} delta={pulse.fearGreed.deltaYesterday} labels={t}/> : <p className="missing">—</p>}</section>
          <section className="pulse-detail"><h3>{t.breadth}</h3>{breadth ? <><div className="breadth-track" role="img" aria-label={`${t.advancers} ${breadth.advancers ?? '—'}, ${t.decliners} ${breadth.decliners ?? '—'}`}><span style={{ width: `${(Number(breadth.advancers) + Number(breadth.decliners)) ? Number(breadth.advancers) / (Number(breadth.advancers) + Number(breadth.decliners)) * 100 : 0}%` }}/></div><div className="breadth-values"><span>{t.advancers}: {breadth.advancers ?? '—'}</span><span>{t.decliners}: {breadth.decliners ?? '—'}</span></div><p className="median-value">{t.median}: {pct(breadth.medianChange1d)}</p></> : <p className="missing">—</p>}</section>
          <section className="pulse-detail movers"><h3>{t.gainer} / {t.loser}</h3><div className="mover-chips">{gain ? <span className="mover-chip positive">↑ {gain.symbol ?? '—'} {pct(gain.change)}</span> : <span className="mover-chip">↑ —</span>}{loss ? <span className="mover-chip negative">↓ {loss.symbol ?? '—'} {pct(loss.change)}</span> : <span className="mover-chip">↓ —</span>}</div></section>
        </div><p className="pulse-freshness">{pulse.synthetic ? pulse.freshness : `${t.freshness}: ${dateLabel(pulse.freshness)}`}{pulseUnavailable.length > 0 && <span> · {t.partial}: {pulseUnavailable.join(', ')} unavailable</span>}</p>
      </>}
    </section>

    <section className="workspace"><div className="ask-panel"><div className="section-head"><div><span className="eyebrow">YOUR BRIEFING</span><h2 id="ask-title">{t.ask}</h2></div><span className="step">01 / ASK</span></div><form aria-labelledby="ask-title" onSubmit={e => { e.preventDefault(); submit(); }}><label className="sr" htmlFor="question">{t.ask}</label><textarea id="question" name="question" value={q} onChange={e => setQ(e.target.value)} placeholder={t.questionPlaceholder} maxLength={500}/><div className="submit-row"><span>Plain language · No prompt engineering</span><button className="primary" disabled={busy}>{busy ? (lang === 'hi' ? 'पढ़ रहे हैं…' : 'Reading…') : t.run}<span aria-hidden="true">↗</span></button></div></form><div className="examples"><span>{t.start}</span>{examples.map(x => <button key={x.en} onClick={() => x.wallet ? (document.getElementById('wallet-address')?.focus(), document.getElementById('wallet-title')?.scrollIntoView({ behavior: 'smooth', block: 'center' })) : submit(x.en)}>{x[lang]}<span aria-hidden="true">↗</span></button>)}</div>{error && <p className="error" role="alert">{error}</p>}
      <section className="wallet-panel" aria-labelledby="wallet-title"><h2 id="wallet-title">{t.wallet}</h2><p id="wallet-help">{t.public}</p><form className="wallet-form" aria-labelledby="wallet-title" onSubmit={e => { e.preventDefault(); submit('wallet x-ray', { address: walletAddress, chain: walletChain }); }}><label htmlFor="wallet-address">{t.address}</label><input id="wallet-address" name="address" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck="false" aria-describedby="wallet-help" required value={walletAddress} onChange={e => setWalletAddress(e.target.value)} placeholder="0x… / bc1…"/><label htmlFor="wallet-chain">{t.chain}</label><select id="wallet-chain" name="chain" value={walletChain} onChange={e => setWalletChain(e.target.value)}>{chains.map(([value, name]) => <option key={value} value={value}>{value === 'auto' ? t.auto : name}</option>)}</select><button className="primary" disabled={busy}>{t.inspect}<span aria-hidden="true">↗</span></button></form></section>
    </div>
    <aside className="side"><div className="watch-panel"><div className="section-head"><h2>{t.watch}</h2><span className="count">{watch.length.toString().padStart(2, '0')}</span></div>{watch.length ? <ul>{watch.map(x => <li key={x.id}><span><b>{x.symbol}</b><small>{x.name}</small></span><button onClick={() => save(watch.filter(y => y.id !== x.id))} aria-label={`${t.remove} ${x.name}`}>×</button></li>)}</ul> : <p>{t.emptyWatch}</p>}<button className="text-button" onClick={() => submit('Check my watchlist risk')}>{t.runWatch} <span>↗</span></button></div>
      <div className="mcp-panel"><div className="mcp-orbit" aria-hidden="true">◎</div><h2>{t.mcp}</h2><p>{t.mcpIntro}</p><div className="mcp-config"><strong>{t.coinStatsMcp}</strong><code>https://mcp.coinstats.app/mcp</code><button onClick={() => copyText('https://mcp.coinstats.app/mcp')}>{t.copyUrl}</button></div><div className="mcp-config"><strong>{t.coinBriefMcp}</strong><code>{coinBriefMcpUrl || '…'}</code><button disabled={!coinBriefMcpUrl} onClick={() => copyText(coinBriefMcpUrl)}>{t.copyUrl}</button></div><h3>{t.tools}</h3><ul className="tool-list">{tools.map(tool => <li key={tool}><code>{tool}</code></li>)}</ul>{urlCopyState && <small role="status">{urlCopyState}</small>}<small>{t.mcpUsage}</small></div></aside></section>

    {brief && <section className="brief" aria-live="polite"><div className="brief-top"><div><span className={`status ${brief.synthetic ? 'demo' : ''}`}>{brief.synthetic ? t.demo : brief.liveData ? t.live : t.noData}</span><h2>{brief.headline}</h2></div><div className="exports"><button onClick={copy}>{briefCopyState || t.copy}</button><a href={`data:text/markdown;charset=utf-8,${encodeURIComponent(toMarkdown(brief))}`} download="coinbrief.md">{t.download}</a></div></div>
      {metrics.length > 0 && <section className="brief-metrics" aria-label="Brief metrics">{metrics.map((x, i) => <div className="brief-metric" key={`${x.label || 'metric'}-${i}`}><span>{x.label || '—'}</span><strong>{x.value ?? '—'}</strong>{x.sub && <small>{x.sub}</small>}</div>)}</section>}
      {brief.gauge && <section className="brief-gauge"><h3>{t.fearGreed}</h3><Gauge value={brief.gauge.value} classification={brief.gauge.classification} labels={t}/></section>}
      <div className="brief-grid"><div><h3>{t.read}</h3><ul className="findings">{(Array.isArray(brief.findings) ? brief.findings : []).map((x, i) => <li key={i}>{x}</li>)}</ul>{Array.isArray(brief.risks) && brief.risks.length > 0 && <div className="risks"><h3>{t.risks}</h3>{brief.risks.map((x, i) => <p key={i}>! &nbsp;{x}</p>)}</div>}<Sparkline series={brief.series} lang={lang}/>
        {allocations.length > 0 && <section className="allocations"><h3>{lang === 'hi' ? 'वॉलेट आवंटन' : 'WALLET ALLOCATION'}</h3>{allocations.map((x, i) => <div className="allocation-row" key={`${x.symbol || 'asset'}-${i}`}><div className="allocation-label"><strong>{x.symbol || '—'}</strong><span>{x.pct.toFixed(1)}%</span><small>{compact(x.valueUsd)}</small></div><div className="allocation-track" role="img" aria-label={`${x.symbol || 'Asset'}: ${x.pct.toFixed(1)}% · ${compact(x.valueUsd)}`}><span style={{ width: `${x.pct}%` }}/></div></div>)}</section>}
      </div><div className="trace"><h3>{t.trace}</h3>{(Array.isArray(brief.trace) ? brief.trace : []).map((x, i) => <div className="trace-row" key={i}><span className="trace-dot"/><b>{x.tool}</b><code>{x.endpoint}</code><span>{x.status}</span><small>{x.latencyMs}ms · {x.credits}</small></div>)}<h3>{t.sources}</h3><p>{(Array.isArray(brief.sources) ? brief.sources : []).join(', ') || '—'}</p><p>{brief.freshness || '—'}</p><p className="disclaimer">{t.disclaimer}</p></div></div><div className="coin-actions">{(brief.coins || []).length > 0 && <p>{t.track}</p>}{(brief.coins || []).map(x => <button key={x.id} onClick={() => save(updateWatchlist(watch, x))}>{watch.some(y => y.id === x.id) ? t.remove : t.save} {x.symbol}</button>)}</div></section>}
    <footer><span>COINBRIEF <i>·</i> MARKET NOTES WITH RECEIPTS</span><span>PREP PROTOTYPE · DEC 2026 <i>·</i> NOT FINANCIAL ADVICE</span></footer>
  </main>;
}
