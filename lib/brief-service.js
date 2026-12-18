import {
	briefProvenance,
	breadthStats,
	capParams,
	chartSeries,
	exchangeBreadth,
	normalizeCoin,
	normalizeFearGreed,
	normalizeMarkets,
	parseIntent,
	responseList,
	responseMode,
	regimeLabel,
	riskFlags,
	sentimentBalance,
	STABLECOIN_SYMBOLS,
	truncateAddress,
	validateWalletAddress,
	validateWatchlist,
	walletAllocations,
} from "./agent.js";

const API = "https://api.coinstats.app/v1";
const DEMO_COINS = [
	{
		id: "bitcoin",
		name: "Bitcoin",
		symbol: "BTC",
		rank: 1,
		price: 67420,
		priceChange1d: 2.8,
		marketCap: 1330000000000,
		volume: 28500000000,
	},
	{
		id: "ethereum",
		name: "Ethereum",
		symbol: "ETH",
		rank: 2,
		price: 3520,
		priceChange1d: -1.4,
		marketCap: 422000000000,
		volume: 12100000000,
	},
	{
		id: "solana",
		name: "Solana",
		symbol: "SOL",
		rank: 5,
		price: 168.4,
		priceChange1d: 12.2,
		marketCap: 76000000000,
		volume: 510000000,
	},
	{
		id: "dogecoin",
		name: "Dogecoin",
		symbol: "DOGE",
		rank: 9,
		price: 0.16,
		priceChange1d: -11.1,
		marketCap: 23000000000,
		volume: 75000000,
	},
	{
		id: "cardano",
		name: "Cardano",
		symbol: "ADA",
		rank: 10,
		price: 0.62,
		priceChange1d: 1.1,
		marketCap: 20000000000,
		volume: 450000000,
	},
];
const DEMO_MARKET = {
	marketCap: 2450000000000,
	volume24h: 82000000000,
	btcDominance: 53.2,
	marketCapChange: 1.4,
};
const DEMO_FEAR = {
	value: 62,
	classification: "Greed",
	yesterday: 59,
	lastWeek: 55,
};
const DEMO_HEADLINE = {
	title: "Demo dataset: crypto market news example",
	source: "CoinBrief demo",
	description:
		"Illustrative placeholder article; no live news feed is connected.",
};
const DISCLAIMER = "For information only. Not financial advice.";
const pulseCache = { value: null, at: 0 };
const liveRequestCache = new Map();
export function clearLiveRequestCache() { liveRequestCache.clear(); }
const unwrapRows = (v, keys = []) => {
	if (Array.isArray(v)) return v;
	for (const x of [v?.data, v?.result, v]) {
		if (Array.isArray(x)) return x;
		for (const k of keys) if (Array.isArray(x?.[k])) return x[k];
	}
	return [];
};
const num = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null;
function predictionRows(payload) {
	for (const value of [payload, payload?.data, payload?.result]) {
		if (Array.isArray(value)) return value;
		if (Array.isArray(value?.events)) return value.events;
	}
	return [];
}
function probability(value) {
	const raw = num(value?.price ?? value?.probability ?? value?.yesPrice ?? value?.yes_price ?? value?.lastPrice ?? value);
	if (raw === null || raw < 0 || raw > 100) return null;
	return raw > 1 ? raw / 100 : raw;
}
function venueRows(source) {
	const known = ["polymarket", "polymarket-us", "kalshi"];
	const explicit = source?.legs ?? source?.pairs ?? source?.venues;
	if (Array.isArray(explicit)) return explicit.map((x) => ({ ...(x || {}), venue: x?.venue ?? x?.exchange ?? x?.source ?? x?.name }));
	if (explicit && typeof explicit === "object") return Object.entries(explicit).map(([venue, value]) => ({ ...(typeof value === "object" && value !== null ? value : { price: value }), venue }));
	const named = known.filter((key) => source?.[key] !== undefined || source?.[key.replace("-", "")] !== undefined).map((key) => {
		const value = source[key] ?? source[key.replace("-", "")];
		return { ...(typeof value === "object" && value !== null ? value : { price: value }), venue: key };
	});
	return named.length ? named : (Array.isArray(source?.markets) ? source.markets : []).map((x) => ({ ...(x || {}), venue: x?.venue ?? x?.exchange ?? x?.source }));
}
export function normalizePredictionEvents(payload) {
	const normalized = [];
	for (const event of predictionRows(payload)) {
		const pairs = Array.isArray(event?.pairs) ? event.pairs : [event?.pair ?? event?.crossVenue ?? event];
		for (const pair of pairs) {
			const venues = venueRows(pair || {});
			if (venues.length < 2 || !venues[0].venue || !venues[1].venue || String(venues[0].venue).toLowerCase() === String(venues[1].venue).toLowerCase()) continue;
			const [left, right] = venues;
			const price1 = probability(left), price2 = probability(right);
			if (price1 === null || price2 === null) continue;
			const aggregateSpread = num(pair?.aggregate?.spread);
			normalized.push({
				title: String(pair?.question || event?.title || event?.name || pair?.title || "Untitled event"),
				venue1: String(left?.venue ?? left?.exchange ?? left?.name ?? "Venue 1"),
				venue2: String(right?.venue ?? right?.exchange ?? right?.name ?? "Venue 2"),
				price1, price2, gapPp: (aggregateSpread === null ? Math.abs(price1 - price2) : aggregateSpread) * 100,
				volume24hr: num(pair?.volume24hr ?? pair?.volume24h ?? pair?.volume24Hr ?? event?.volume24hr ?? event?.volume24h),
				endDate: pair?.endDate ?? pair?.end_date ?? event?.endDate ?? event?.end_date ?? null,
				liquidity: num(pair?.liquidity ?? event?.liquidity),
			});
		}
	}
	return normalized.filter((row) => row.gapPp > 0).sort((a, b) => b.gapPp - a.gapPp).slice(0, 12);
}
function assetsFromHistorical(payload) {
	const root = payload?.data ?? payload?.result ?? payload;
	return unwrapRows(root, ["assets", "coins", "balances", "items"]);
}
function totalUsd(value) {
	if (Array.isArray(value)) return num(value[1]);
	if (typeof value === "number" || typeof value === "string") return num(value);
	if (!value || typeof value !== "object") return null;
	for (const key of ["totalUsd", "totalUSD", "valueUsd", "usdValue", "totalValue", "balanceUsd", "balance", "USD", "usd", "value"]) {
		const found = num(value[key]);
		if (found !== null) return found;
	}
	return null;
}
export function computeWalletDelta(historical, chart) {
	const thenUsd = totalUsd(historical?.data ?? historical?.result ?? historical);
	const rows = unwrapRows(chart, ["chart", "history", "points"]);
	const last = rows.at(-1);
	const rowUsd = Array.isArray(last)
		? num(last[1]) ?? last.slice(2).map(num).find((value) => value !== null) ?? num(last[0])
		: null;
	const nowUsd = rowUsd ?? totalUsd(last ?? chart?.current ?? chart?.currentBalance ?? chart?.balance);
	return { thenUsd, currentUsd: nowUsd, deltaUsd: thenUsd === null || nowUsd === null ? null : nowUsd - thenUsd, deltaPct: thenUsd === null || !thenUsd || nowUsd === null ? null : (nowUsd - thenUsd) / Math.abs(thenUsd) * 100 };
}
export function summarizeDefi(protocols = []) {
	const rows = (Array.isArray(protocols) ? protocols : []).map((protocol) => {
		const investments = unwrapRows(protocol, ["investments"]);
		const value = investments.reduce((sum, investment) => sum + unwrapRows(investment, ["assets"]).reduce((assetSum, asset) => {
			const explicit = num(asset?.valueUsd ?? asset?.usdValue ?? asset?.value ?? asset?.amountUsd);
			const computed = num(asset?.amount) !== null && num(asset?.priceUsd ?? asset?.price) !== null ? num(asset.amount) * num(asset.priceUsd ?? asset.price) : 0;
			return assetSum + (explicit ?? computed);
		}, 0), 0);
		return { name: String(protocol?.name ?? protocol?.protocol ?? protocol?.title ?? "Unknown protocol"), value };
	}).filter((row) => row.value > 0).sort((a, b) => b.value - a.value);
	const total = rows.reduce((sum, row) => sum + row.value, 0);
	return { totalUsd: total, topProtocolPct: total ? rows[0].value / total * 100 : 0, protocols: rows.map((row) => ({ ...row, pct: total ? row.value / total * 100 : 0 })) };
}
const numeric = (value) =>
	value !== null &&
	value !== undefined &&
	value !== "" &&
	Number.isFinite(Number(value))
		? Number(value)
		: null;
	const money = (value) => value === null || value === undefined || value === "" || !Number.isFinite(Number(value))
		? "Unavailable"
		: new Intl.NumberFormat("en-US", {
		style: "currency",
		currency: "USD",
		maximumFractionDigits: Number(value) < 1 ? 4 : 2,
		}).format(Number(value));

async function requestJson(path, key) {
	const cacheKey = path;
	const privatePath = /\/wallet\/balance\b/i.test(path) || /\b(?:address|balance)\s*=/.test(path);
	if (!privatePath) {
		const cached = liveRequestCache.get(cacheKey);
		if (cached && Date.now() - cached.at < 60_000) return cached.value;
	}
	const response = await fetch(`${API}${path}`, {
		headers: { "X-API-KEY": key },
		signal: AbortSignal.timeout(7000),
		cache: "no-store",
	});
	if (!response.ok) throw new Error(`CoinStats returned ${response.status}`);
	const value = await response.json();
	if (response.ok && !privatePath) {
		liveRequestCache.set(cacheKey, { value, at: Date.now() });
		if (liveRequestCache.size > 500) {
			for (const [cachedPath, entry] of liveRequestCache)
				if (Date.now() - entry.at >= 60_000) liveRequestCache.delete(cachedPath);
		}
	}
	return value;
}
function endpoint(path) {
	const pathname = path
		.split("?")[0]
		.replace(/^https:\/\/api\.coinstats\.app/, "");
	return pathname.startsWith("/v1/") ? pathname : `/v1${pathname}`;
}
function traceEntry(tool, path, status, latencyMs) {
	return {
		tool,
		endpoint: endpoint(path),
		status,
		latencyMs,
		credits: "CoinStats plan dependent",
	};
}
async function capture(tool, path, key, parse = (value) => value) {
	const started = Date.now();
	try {
		const data = parse(await requestJson(path, key));
		if (data === null || data === undefined)
			throw new Error("Unexpected response shape");
		return { data, trace: traceEntry(tool, path, "ok", Date.now() - started) };
	} catch {
		return {
			data: null,
			trace: traceEntry(tool, path, "unavailable", Date.now() - started),
		};
	}
}
function parseCoinList(payload) {
	const list = responseList(payload, "coins");
	return list && list.every((value) => normalizeCoin(value)) ? list : null;
}
function parseMarkets(payload) {
	const market = normalizeMarkets(payload);
	return market && Object.values(market).some((value) => value !== null)
		? market
		: null;
}
function parseFear(payload) {
	const fear = normalizeFearGreed(payload);
	return fear && fear.value !== null ? fear : null;
}
function newsList(payload) {
	const rows = responseList(payload, "news");
	return rows &&
		rows.every(
			(item) =>
				item &&
				typeof item === "object" &&
				(item.title || item.name || item.headline),
		)
		? rows
		: null;
}
function base({
	intent,
	synthetic = false,
	liveData = false,
	headline,
	findings = [],
	risks = [],
	coins = [],
	trace = [],
	sources = [],
	freshness,
	metrics = [],
	series = null,
	allocations = null,
	gauge = null,
	events,
	timeline,
	holdings,
	defi,
	requestedDate,
}) {
	const mode = responseMode({ synthetic, liveData, trace });
	if (mode.liveData) {
		const missing = [...new Set(trace.filter((row) => row.status === "unavailable").map((row) => row.tool))];
		if (missing.length) findings = [...findings, `Partial live data: ${missing.map((tool) => `${tool} unavailable`).join(", ")}.`];
	}
	return {
		intent,
		...mode,
		coins: coins.map(({ id, name, symbol }) => ({ id, name, symbol })),
		headline,
		findings,
		risks,
		sources,
		freshness,
		trace,
		metrics,
		series,
		allocations,
		gauge,
	...(events !== undefined ? { events } : {}),
	...(timeline !== undefined ? { timeline } : {}),
	...(holdings !== undefined ? { holdings } : {}),
	...(defi !== undefined ? { defi } : {}),
	...(requestedDate !== undefined ? { requestedDate } : {}),
		disclaimer: DISCLAIMER,
	};
}
function metric(label, value, sub) {
	return { label, value, ...(sub ? { sub } : {}) };
}
function coinText(coin) {
	const change = numeric(coin.priceChange1d ?? coin.priceChange1dPercent);
	return `${coin.name} (${coin.symbol}): ${money(coin.price)}, ${change === null ? "Unavailable" : `${change >= 0 ? "+" : ""}${change.toFixed(1)}%`} over 24h; market cap ${money(coin.marketCap)}.`;
}
const NEWS_ENTITIES = {
	amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " ",
};
function decodeNewsEntities(value) {
	return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|#39|apos|nbsp);/gi, (entity, key) => {
		if (key[0] === "#") {
			const point = key[1]?.toLowerCase() === "x"
				? Number.parseInt(key.slice(2), 16)
				: Number.parseInt(key.slice(1), 10);
			return Number.isFinite(point) && point >= 0 && point <= 0x10ffff
				? String.fromCodePoint(point)
				: "�";
		}
		return NEWS_ENTITIES[key.toLowerCase()] ?? entity;
	});
}
export function cleanNewsText(value, maxLength = 240) {
	let plain = String(value ?? "");
	for (let pass = 0; pass < 3; pass++) {
		plain = decodeNewsEntities(plain).replace(/<[^>]*>/g, " ");
	}
	plain = plain.replace(/\s+/g, " ").trim();
	if (plain.length <= maxLength) return plain;
	return `${plain.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}
function newsText(item) {
	return [
		item.title || item.name || item.headline,
		item.source || item.feedName,
		item.description || item.summary,
	]
		.filter((value) => value !== null && value !== undefined && String(value).trim())
		.map((value) => cleanNewsText(value))
		.join(" — ");
}
function statusFor(trace) {
	return trace.some((row) => row.status === "ok");
}
function syntheticTrace(tools) {
	return tools.map((tool) => traceEntry(tool, `/v1/${tool}`, "demo", 0));
}
function demoBase(intent, tools, findings, extra = {}) {
	const provenance = briefProvenance(true);
	return base({
		intent,
		synthetic: true,
		liveData: false,
		headline: provenance.headline,
		findings,
		trace: syntheticTrace(tools),
		sources: [provenance.source],
		freshness: provenance.freshness,
		...extra,
	});
}

async function pulse(key) {
	if (
		Date.now() - pulseCache.at < 60_000 &&
		pulseCache.value &&
		pulseCache.value.synthetic === !key
	)
		return pulseCache.value;
	if (!key) {
		const result = demoPulse();
		pulseCache.value = result;
		pulseCache.at = Date.now();
		return result;
	}
	const [markets, fear, coins] = await Promise.all([
		capture("markets", "/markets", key, parseMarkets),
		capture("fear-and-greed", "/insights/fear-and-greed", key, parseFear),
		capture("coins", "/coins?limit=50&currency=USD", key, parseCoinList),
	]);
	const trace = [markets.trace, fear.trace, coins.trace];
	if (!trace.some((row) => row.status === "ok")) {
		const result = demoPulse(trace);
		pulseCache.value = result;
		pulseCache.at = Date.now();
		return result;
	}
	const market = markets.data,
		fg = fear.data,
		list = coins.data;
	const breadth = list ? breadthStats(list) : null;
	const candidates =
		list?.filter(
			(coin) =>
			!STABLECOIN_SYMBOLS.has(String(coin.symbol).toUpperCase()) &&
				numeric(coin.priceChange1d ?? coin.priceChange1dPercent) !== null,
		) || [];
	const sorted = [...candidates].sort(
		(a, b) =>
			numeric(b.priceChange1d ?? b.priceChange1dPercent) -
			numeric(a.priceChange1d ?? a.priceChange1dPercent),
	);
	const result = {
		synthetic: false,
		liveData: true,
		freshness: new Date().toISOString(),
		marketCap: market?.marketCap ?? null,
		volume24h: market?.volume24h ?? null,
		btcDominance: market?.btcDominance ?? null,
		marketCapChange: market?.marketCapChange ?? null,
		fearGreed: fg
			? {
					value: fg.value,
					classification: fg.classification,
					deltaYesterday:
						fg.yesterday === null ? null : fg.value - fg.yesterday,
				}
			: null,
		breadth,
		topGainer: sorted[0]
			? {
					symbol: sorted[0].symbol,
					change: numeric(
						sorted[0].priceChange1d ?? sorted[0].priceChange1dPercent,
					),
				}
			: null,
		topLoser: sorted.at(-1)
			? {
					symbol: sorted.at(-1).symbol,
					change: numeric(
						sorted.at(-1).priceChange1d ?? sorted.at(-1).priceChange1dPercent,
					),
				}
			: null,
		trace,
	};
	pulseCache.value = result;
	pulseCache.at = Date.now();
	return result;
}
function demoPulse(trace = []) {
	return {
		synthetic: true,
		liveData: false,
		freshness: "Demo dataset · fixed sample values, not current market data",
		marketCap: 2450000000000,
		volume24h: 82000000000,
		btcDominance: 53.2,
		marketCapChange: 1.4,
		fearGreed: { value: 62, classification: "Greed", deltaYesterday: 3 },
		breadth: { advancers: 3, decliners: 2, flat: 0, medianChange1d: 1.1 },
		topGainer: { symbol: "SOL", change: 12.2 },
		topLoser: { symbol: "DOGE", change: -11.1 },
		trace: trace.length
			? trace
			: syntheticTrace(["markets", "insights/fear-and-greed", "coins"]),
	};
}

export async function getMarketPulse() {
	return pulse(process.env.COINSTATS_API_KEY || "");
}

async function walletBrief(address, chain, key) {
	const checked = validateWalletAddress(address, chain || "auto");
	if (checked.reason === "secret")
		return base({
			intent: "wallet-xray",
			headline: "Wallet input rejected",
			findings: ["Never enter seed phrases or private keys. Only a public wallet address is accepted."],
			sources: ["No external data used"],
			freshness: "No external data fetched",
		});
	if (typeof address !== "string" || !address.trim())
		return base({
			intent: "wallet-xray",
			headline: "Wallet X-ray",
			findings: [
				"Enter a public wallet address to request balances. Never enter a seed phrase or private key.",
			],
			sources: ["No external data used"],
			freshness: "No external data fetched",
		});
	if (!checked.valid)
		return base({
			intent: "wallet-xray",
			headline: "Wallet address not recognized",
			findings: [
				"The address does not match the selected chain format. No upstream request was made.",
			],
			risks: [
				"Use a public address only; never enter a seed phrase or private key.",
			],
			sources: ["No external data used"],
			freshness: "No external data fetched",
		});
	address = address.trim();
	const label = truncateAddress(address);
	if (!key)
		return base({
			intent: "wallet-xray",
			headline: `Wallet X-ray · ${label}`,
			findings: [
				"Could not fetch this wallet: CoinStats credentials are not configured. No demo holdings were substituted.",
			],
			sources: ["No external data used"],
			freshness: "No external data fetched",
			trace: [
				traceEntry("wallet/balance", "/v1/wallet/balance", "unavailable", 0),
			],
		});
	const path = `/wallet/balance?address=${encodeURIComponent(address)}&connectionId=${encodeURIComponent(checked.chain)}`;
	const started = Date.now();
	let payload;
	try {
		payload = await requestJson(path, key);
	} catch {
		return base({
			intent: "wallet-xray",
			headline: `Wallet X-ray · ${label}`,
			findings: [
				"Could not fetch wallet balances from CoinStats. No demo holdings were substituted.",
			],
			sources: ["CoinStats REST API"],
			freshness: new Date().toISOString(),
			trace: [
				traceEntry(
					"wallet/balance",
					"/v1/wallet/balance",
					"unavailable",
					Date.now() - started,
				),
			],
		});
	}
	const rows =
		responseList(payload, "balances") || responseList(payload, "wallets");
	const data = rows ? walletAllocations(rows) : null;
	if (!data?.allocations.length)
		return base({
			intent: "wallet-xray",
			headline: `Wallet X-ray · ${label}`,
			findings: [
				"CoinStats returned no usable wallet balance values. No demo holdings were substituted.",
			],
			sources: ["CoinStats REST API"],
			freshness: new Date().toISOString(),
			trace: [
				traceEntry(
					"wallet/balance",
					"/v1/wallet/balance",
					"unavailable",
					Date.now() - started,
				),
			],
		});
	const risks = [];
	if (data.top1Pct > 60)
		risks.push(
			"One asset exceeds 60% of the reported wallet value (concentration observation).",
		);
	if (data.stableSharePct < 5)
		risks.push(
			"Stablecoin share is below 5% of the reported wallet value (allocation observation).",
		);
	if (data.stableSharePct > 95)
		risks.push(
			"Stablecoin share exceeds 95% of the reported wallet value (allocation observation).",
		);
	return base({
		intent: "wallet-xray",
		liveData: true,
		headline: `Wallet X-ray · ${label}`,
		findings: [
			`Reported total: ${money(data.totalUsd)} across ${data.holdingCount} valued holdings.`,
			`Top 1 concentration: ${data.top1Pct.toFixed(1)}%; top 3: ${data.top3Pct.toFixed(1)}%. HHI: ${data.hhi.toFixed(3)}.`,
			`Stablecoin share: ${data.stableSharePct.toFixed(1)}%; dust holdings under $1: ${data.dustCount}.`,
		],
		risks,
		allocations: data.allocations,
		sources: ["CoinStats REST API"],
		freshness: new Date().toISOString(),
		trace: [
			traceEntry(
				"wallet/balance",
				"/v1/wallet/balance",
				"ok",
				Date.now() - started,
			),
		],
		metrics: [
			metric("Total value", money(data.totalUsd)),
			metric("Top 1 concentration", `${data.top1Pct.toFixed(1)}%`),
			metric("Stablecoin share", `${data.stableSharePct.toFixed(1)}%`),
		],
	});
}

async function sentimentBrief(key) {
	const tools = [
		"insights/fear-and-greed",
		"news/type/bullish",
		"news/type/bearish",
		"news/type/trending",
	];
	if (!key)
		return demoBase(
			"sentiment",
			tools,
			[
				`Fear & Greed: ${DEMO_FEAR.value} (${DEMO_FEAR.classification}), yesterday ${DEMO_FEAR.yesterday}, last week ${DEMO_FEAR.lastWeek}.`,
				`Demo sample: 2 bullish vs 1 bearish headlines (illustrative demo counts, not a measured balance).`,
				`Trending: ${DEMO_HEADLINE.title}`,
			],
			{
				metrics: [
					metric("Fear & Greed", DEMO_FEAR.value, DEMO_FEAR.classification),
					metric("Demo headline sample", "2 / 1", "illustrative sample counts; no measured balance"),
				],
				gauge: {
					value: DEMO_FEAR.value,
					classification: DEMO_FEAR.classification,
				},
			},
		);
	const paths = [
		"/insights/fear-and-greed",
		"/news/type/bullish?limit=50",
		"/news/type/bearish?limit=50",
		"/news/type/trending?limit=5",
	];
	const parsers = [parseFear, newsList, newsList, newsList];
	const results = await Promise.all(
		paths.map((path, index) =>
			capture(tools[index], path, key, parsers[index]),
		),
	);
	const [fear, bull, bear, trending] = results.map((x) => x.data);
	const trace = results.map((x) => x.trace);
	const liveData = statusFor(trace);
	if (!liveData)
		return demoBase(
			"sentiment",
			tools,
			[
				`Fear & Greed: ${DEMO_FEAR.value} (${DEMO_FEAR.classification}), yesterday ${DEMO_FEAR.yesterday}, last week ${DEMO_FEAR.lastWeek}.`,
				`Demo sample: 2 bullish vs 1 bearish headlines (illustrative demo counts, not a measured balance).`,
				`Trending: ${DEMO_HEADLINE.title}`,
			],
			{
				trace,
				metrics: [
					metric("Fear & Greed", DEMO_FEAR.value, DEMO_FEAR.classification),
				],
				gauge: {
					value: DEMO_FEAR.value,
					classification: DEMO_FEAR.classification,
				},
			},
		);
		const balance = bull && bear ? recentSentimentBalance(bull, bear) : null;
	const findings = [];
	const risks = [];
	const metrics = [];
	if (fear) {
		findings.push(
			`Fear & Greed is ${fear.value} (${fear.classification || "classification unavailable"}); yesterday ${fear.yesterday ?? "unavailable"}, last week ${fear.lastWeek ?? "unavailable"}.`,
		);
		metrics.push(metric("Fear & Greed", fear.value, fear.classification));
	}
	if (balance) {
		findings.push(
			`${balance.bullish} bullish vs ${balance.bearish} bearish headlines in the last 24h; balance ${balance.balancePct > 0 ? "+" : ""}${balance.balancePct}%.`,
		);
		metrics.push(
			metric(
				"Headline balance",
				`${balance.balancePct > 0 ? "+" : ""}${balance.balancePct}%`,
				`${balance.bullish} bullish / ${balance.bearish} bearish in the last 24h`,
			),
		);
		if ((balance.bullish === 0) !== (balance.bearish === 0))
			findings.push("A one-sided headline count may reflect feed cadence or classification, rather than market sentiment alone.");
	}
	else findings.push("Headline balance unavailable: both timestamped bullish and bearish news lists are required.");
	if (trending?.[0])
		findings.push(`Top trending headline: ${newsText(trending[0])}`);
	if (fear && balance && fear.value >= 65 && balance.bearish > balance.bullish)
		risks.push(
			"Observation: Fear & Greed is elevated while bearish headline count is higher.",
		);
	if (fear && balance && fear.value <= 35 && balance.bullish > balance.bearish)
		risks.push(
			"Observation: Fear & Greed is low while bullish headline count is higher.",
		);
	return base({
		intent: "sentiment",
		liveData,
		headline: "Market sentiment",
		findings: findings.length
			? findings
			: ["CoinStats returned no usable sentiment fields."],
		risks,
		trace,
		sources: ["CoinStats REST API"],
		freshness: new Date().toISOString(),
		metrics,
		gauge: fear
			? { value: fear.value, classification: fear.classification }
			: null,
	});
}

function publishedAt(item) {
	for (const key of ["publishedAt", "feedDate", "date", "timestamp"]) {
		const raw = item?.[key];
		if (raw === null || raw === undefined || raw === "") continue;
		let milliseconds = typeof raw === "number" || /^\d{9,13}$/.test(String(raw).trim())
			? Number(raw)
			: Date.parse(raw);
		if (!Number.isFinite(milliseconds)) continue;
		if (milliseconds < 1e12) milliseconds *= 1000;
		return milliseconds;
	}
	return null;
}
function recentSentimentBalance(bull, bear, now = Date.now()) {
	if (!Array.isArray(bull) || !Array.isArray(bear)) return null;
	const lists = [bull, bear].map((rows) => rows.map(publishedAt));
	if (lists.some((times) => times.some((time) => time === null))) return null;
	const recent = lists.map((times) => times.filter((time) => time <= now && now - time <= 24 * 60 * 60 * 1000).length);
	return sentimentBalance(Array(recent[0]).fill(null), Array(recent[1]).fill(null));
}

async function overviewBrief(key) {
	const tools = ["markets", "insights/fear-and-greed", "coins"];
	if (!key) return demoOverview();
	const paths = [
		"/markets",
		"/insights/fear-and-greed",
		"/coins?limit=50&currency=USD",
	];
	const parsers = [parseMarkets, parseFear, parseCoinList];
	const results = await Promise.all(
		paths.map((path, index) =>
			capture(tools[index], path, key, parsers[index]),
		),
	);
	const [market, fear, list] = results.map((x) => x.data),
		trace = results.map((x) => x.trace);
	if (!statusFor(trace)) return demoOverview(trace);
	const breadth = list ? breadthStats(list) : null;
	const regime = regimeLabel(market, breadth, fear);
	const findings = [
		`Regime label: ${regime}. Rule: positive votes are market cap change > 0%, advancers > decliners, and Fear & Greed >= 55; a positive majority is Risk-on, a negative majority is Risk-off, and a tie/no inputs is Mixed. Inputs: market cap change ${market?.marketCapChange === null || market?.marketCapChange === undefined ? "unavailable" : `${market.marketCapChange}%`}, breadth ${breadth ? `${breadth.advancers} advancing / ${breadth.decliners} declining / ${breadth.flat} flat` : "unavailable"}, Fear & Greed ${fear?.value ?? "unavailable"}. This label is not a prediction.`,
	];
	const metrics = [];
	if (market) {
		metrics.push(
			metric("Market cap", money(market.marketCap)),
			metric("24h volume", money(market.volume24h)),
			metric(
				"BTC dominance",
				market.btcDominance === null
					? "Unavailable"
					: `${market.btcDominance}%`,
			),
		);
	}
	if (breadth)
		metrics.push(
			metric(
				"Breadth",
				`${breadth.advancers} advancing / ${breadth.decliners} declining`,
			),
		);
	if (fear)
		metrics.push(metric("Fear & Greed", fear.value, fear.classification));
	return base({
		intent: "market-overview",
		liveData: true,
		headline: "Market overview",
		findings,
		trace,
		sources: ["CoinStats REST API"],
		freshness: new Date().toISOString(),
		metrics,
		gauge: fear
			? { value: fear.value, classification: fear.classification }
			: null,
	});
}
function demoOverview(trace = []) {
	const breadth = breadthStats(DEMO_COINS);
	const regime = regimeLabel(DEMO_MARKET, breadth, DEMO_FEAR);
	const p = briefProvenance(true);
	return base({
		intent: "market-overview",
		synthetic: true,
		headline: p.headline,
		findings: [
			`Demo regime label: ${regime}. Rule: positive votes are market cap change > 0%, advancers > decliners, and Fear & Greed >= 55; a positive majority is Risk-on, a negative majority is Risk-off, and a tie/no inputs is Mixed. Sample inputs: market cap change 1.4%, breadth 3 advancing / 2 declining / 0 flat, Fear & Greed 62. These fixed values are not current or predictive.`,
		],
		trace: trace.length
			? trace
			: syntheticTrace(["markets", "insights/fear-and-greed", "coins"]),
		sources: [p.source],
		freshness: p.freshness,
		metrics: [
			metric("Market cap", money(DEMO_MARKET.marketCap)),
			metric("24h volume", money(DEMO_MARKET.volume24h)),
			metric("BTC dominance", "53.2%"),
			metric("Breadth", "3 advancing / 2 declining"),
		],
		gauge: { value: 62, classification: "Greed" },
	});
}

async function moversBrief(key, question) {
	const onlyGain =
		/\b(gainers?|winners?)\b/.test(question.toLowerCase()) &&
		!/losers?/.test(question.toLowerCase());
	const onlyLoss =
		/\blosers?\b/.test(question.toLowerCase()) &&
		!/gainers?/.test(question.toLowerCase());
	const trace = [];
	let list;
	if (key) {
		const result = await capture(
			"coins",
			"/coins?limit=50&currency=USD",
			key,
			parseCoinList,
		);
		list = result.data;
		trace.push(result.trace);
	}
	if (!list) {
		list = DEMO_COINS;
		if (!trace.length) trace.push(...syntheticTrace(["coins"]));
	}
	const breadth = breadthStats(list);
	const usable = list.filter(
		(c) =>
			!STABLECOIN_SYMBOLS.has(String(c.symbol).toUpperCase()) &&
			numeric(c.priceChange1d ?? c.priceChange1dPercent) !== null,
	);
	const gainers = [...usable]
		.sort(
			(a, b) =>
				numeric(b.priceChange1d ?? b.priceChange1dPercent) -
				numeric(a.priceChange1d ?? a.priceChange1dPercent),
		)
		.slice(0, 5);
	const losers = [...usable]
		.sort(
			(a, b) =>
				numeric(a.priceChange1d ?? a.priceChange1dPercent) -
				numeric(b.priceChange1d ?? b.priceChange1dPercent),
		)
		.slice(0, 5);
	const synthetic = !key || trace[0]?.status !== "ok";
	const positiveGainers = gainers.filter(
		(c) => numeric(c.priceChange1d ?? c.priceChange1dPercent) > 0,
	);
	const negativeLosers = losers.filter(
		(c) => numeric(c.priceChange1d ?? c.priceChange1dPercent) < 0,
	);
	const picks = onlyGain
		? positiveGainers
		: onlyLoss
			? negativeLosers
			: [...positiveGainers, ...negativeLosers];
	const findings = [
		...(onlyLoss
			? []
			: positiveGainers.map(
					(c) =>
						`Gainer: ${c.symbol} +${numeric(c.priceChange1d ?? c.priceChange1dPercent).toFixed(2)}%`,
				)),
		...(onlyGain
			? []
			: negativeLosers.map(
					(c) =>
						`Loser: ${c.symbol} ${numeric(c.priceChange1d ?? c.priceChange1dPercent).toFixed(2)}%`,
				)),
		`Breadth: ${breadth.advancers} advancers, ${breadth.decliners} decliners, ${breadth.flat} flat; median 24h change ${breadth.medianChange1d ?? "unavailable"}%.`,
	];
	const provenance = briefProvenance(synthetic);
	return base({
		intent: "top-movers",
		synthetic,
		liveData: !synthetic,
		headline: synthetic ? provenance.headline : "Top market movers",
		findings,
		coins: picks,
		sources: [provenance.source],
		freshness: provenance.freshness,
		trace: synthetic && !key ? syntheticTrace(["coins"]) : trace,
		metrics: [
			metric(
				"Breadth",
				`${breadth.advancers} advancers / ${breadth.decliners} decliners`,
			),
			metric("Median 24h change", `${breadth.medianChange1d ?? "—"}%`),
		],
	});
}

async function coinBrief(plan, key, params) {
	const trace = [];
	const selected = [];
	let synthetic = false;
	if (key && params.ids.length) {
		const results = await Promise.all(
			params.ids.map((id) =>
				capture(
					`coins:${id}`,
					`/coins/${encodeURIComponent(id)}`,
					key,
					normalizeCoin,
				),
			),
		);
		for (let i = 0; i < results.length; i++) {
			trace.push(results[i].trace);
			if (results[i].data && results[i].data.id === params.ids[i])
				selected.push(results[i].data);
		}
	}
	if (!selected.length) {
		synthetic = true;
		selected.push(...DEMO_COINS.filter((c) => params.ids.includes(c.id)));
		if (!selected.length)
			return base({
				intent: plan.intent,
				headline: "No matching coin data",
				findings: ["No matching asset data was returned."],
				sources: ["No external data used"],
				freshness: "No external data fetched",
			});
		if (!trace.length) trace.push(...syntheticTrace(["coins"]));
	}
	let series = null,
		exchange = null;
	if (!synthetic && selected[0]) {
		const coin = selected[0];
		const [chart, tickers] = await Promise.all([
			capture(
				"charts",
				`/coins/${encodeURIComponent(coin.id)}/charts?period=1w`,
				key,
				(value) => {
					const rows = Array.isArray(value)
						? value
						: responseList(value, "charts");
					return rows ? chartSeries(rows) : null;
				},
			),
			capture(
				"tickers",
				`/tickers/markets?coinId=${encodeURIComponent(coin.id)}&onlyVerified=true&limit=50`,
				key,
				(value) => responseList(value, "result"),
			),
		]);
		trace.push(chart.trace, tickers.trace);
		if (chart.data?.length) series = chart.data;
		exchange = tickers.data?.length ? exchangeBreadth(tickers.data) : null;
	}
	const findings = selected.map(coinText);
	const metrics = selected.map((c) => {
		const change = numeric(c.priceChange1d ?? c.priceChange1dPercent);
		return metric(`${c.symbol} 24h change`, change === null ? "Unavailable" : `${change}%`);
	});
	if (series?.length > 1) {
		const start = series[0].price,
			end = series.at(-1).price;
		if (start)
			metrics.push(
				metric("7d change", `${(((end - start) / start) * 100).toFixed(2)}%`),
			);
	}
	if (exchange) {
		metrics.push(
			metric(
				"Verified exchanges",
				exchange.exchanges,
				exchange.spreadPct === null
					? "Price spread unavailable"
					: `${exchange.spreadPct.toFixed(2)}% spread`,
			),
		);
	}
	if (
		!synthetic &&
		trace.some(
			(x) =>
				(x.tool === "charts" && x.status !== "ok") ||
				(x.tool === "tickers" && x.status !== "ok"),
		)
	)
		findings.push(
			"One or more optional chart or exchange enrichment sources were unavailable; the core coin brief remains available.",
		);
	const p = briefProvenance(synthetic);
	return base({
		intent: plan.intent,
		synthetic,
		liveData: !synthetic,
		headline: synthetic
			? p.headline
			: `${plan.intent === "compare" ? "Coin comparison" : "Coin brief"} — CoinStats data`,
		findings,
		risks: selected.flatMap(riskFlags),
		coins: selected,
		sources: [p.source],
		freshness: p.freshness,
		trace,
		metrics,
		series,
	});
}

async function genericBrief(plan, key, body, params) {
	const watchIds = validateWatchlist(body.watchlist);
	const intent = plan.intent;
	if (intent === "unsupported")
		return base({
			intent,
			headline: "Unsupported request",
			findings: [
				"I could not match that question. Try sentiment, trending news, market overview, top movers, a coin, compare, or watchlist risk.",
			],
			sources: ["No external data used"],
			freshness: "No external data fetched",
		});
	if (intent === "unsupported-coin")
		return base({
			intent,
			headline: "Unsupported coin",
			findings: [
				"I could not identify that asset in CoinBrief’s recognized coin list.",
			],
			sources: ["No external data used"],
			freshness: "No external data fetched",
		});
	if (intent === "watchlist-risk" && !watchIds.length)
		return base({
			intent,
			headline: "Watchlist risk",
			findings: [
				"Your watchlist is empty. Add a recognized coin before requesting watchlist risk.",
			],
			sources: ["No external data used"],
			freshness: "No external data fetched",
		});
	if (intent === "watchlist-risk") {
		const truncated = watchIds.length > 8;
		const requestedIds = watchIds.slice(0, 8);
		let selected = [];
		let trace = [];
		if (key) {
			const results = await Promise.all(
				requestedIds.map((id) =>
					capture(
						`coins:${id}`,
						`/coins/${encodeURIComponent(id)}`,
						key,
						normalizeCoin,
					),
				),
			);
			trace = results.map((x) => x.trace);
			selected = results.map((x) => x.data).filter(Boolean);
		}
		const synthetic = selected.length === 0;
		if (synthetic) {
			selected = DEMO_COINS.filter((coin) => requestedIds.includes(coin.id));
			if (!selected.length)
				return base({
					intent,
					headline: "Watchlist risk",
					findings: [
						"No matching recognized coins were available for this watchlist.",
					],
					sources: ["No external data used"],
					freshness: "No external data fetched",
					trace,
				});
			if (!trace.length) trace = syntheticTrace(["coins"]);
		}
		const provenance = briefProvenance(synthetic);
		return base({
			intent,
			synthetic,
			liveData: !synthetic,
			headline: synthetic ? provenance.headline : "Watchlist risk",
			findings: [...selected.map(coinText), ...(truncated ? ["Watchlist truncated to the first 8 coins to limit upstream requests."] : [])],
			risks: selected.flatMap(riskFlags),
			coins: selected,
			sources: [provenance.source],
			freshness: provenance.freshness,
			trace,
		});
	}
	let path =
		intent === "trending-news"
			? "/news/type/trending?limit=10"
			: intent === "news"
				? "/news?limit=10"
				: "";
	let rows = null;
	let trace = [];
	if (key && path) {
		const result = await capture(
			intent === "trending-news" ? "news/type/trending" : "news",
			path,
			key,
			newsList,
		);
		rows = result.data;
		trace = [result.trace];
	}
	if (!rows) {
		const p = briefProvenance(true);
		return base({
			intent,
			synthetic: true,
			headline: p.headline,
			findings: [
				DEMO_HEADLINE.title,
				"Illustrative placeholder article; no live news feed is connected.",
			],
			sources: [p.source],
			freshness: p.freshness,
			trace: trace.length
				? trace
				: syntheticTrace([
						intent === "trending-news" ? "news/type/trending" : "news",
					]),
		});
	}
	return base({
		intent,
		liveData: true,
		headline:
			intent === "trending-news" ? "Trending headlines" : "Latest headlines",
		findings: rows.slice(0, 10).map(newsText),
		sources: ["CoinStats REST API"],
		freshness: new Date().toISOString(),
		trace,
	});
}

function requestedPastDate(value) {
	if (value === undefined || value === null || value === "") {
		const date = new Date();
		date.setUTCDate(date.getUTCDate() - 90);
		return date.toISOString().slice(0, 10);
	}
	if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
	const parsed = new Date(`${value}T00:00:00.000Z`);
	if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value || parsed.getTime() < Date.parse("2015-07-30T00:00:00.000Z") || parsed.getTime() > Date.now()) return null;
	return value;
}
function payloadRoot(value) { return value?.data ?? value?.result ?? value ?? {}; }
function transactionRows(value) { return unwrapRows(value, ["transactions", "items", "history"]); }
async function timelineBrief(body, plan, key) {
	const address = String(body.address || plan.params.address || "").trim();
	const checked = validateWalletAddress(address, "ethereum");
	const headline = `Wallet Time Machine · ${truncateAddress(address)}`;
	if (!checked.valid) return base({ intent: plan.intent, headline: "Wallet Time Machine unavailable", findings: [checked.reason === "secret" ? "Never enter a seed phrase or private key. Use a public EVM address only." : "Provide a valid public Ethereum address."], sources: [] });
	const date = requestedPastDate(body.date);
	if (!date) return base({ intent: plan.intent, headline, findings: ["Choose a valid date that is not in the future. No upstream request was made."], sources: ["No external data used"], freshness: "No external data fetched" });
	const addressQuery = `address=${encodeURIComponent(address)}&connectionId=ethereum`;
	const historicalPath = `/wallet/balance/historical?${addressQuery}&timestamp=${encodeURIComponent(`${date}T00:00:00.000Z`)}`;
	const paths = [historicalPath, `/wallet/chart?${addressQuery}&type=all`, `/wallet/pl/history?${addressQuery}&interval=daily&range=${(Date.now() - Date.parse(date)) / 86400000 <= 30 ? "1m" : (Date.now() - Date.parse(date)) / 86400000 <= 90 ? "3m" : (Date.now() - Date.parse(date)) / 86400000 <= 180 ? "6m" : (Date.now() - Date.parse(date)) / 86400000 <= 365 ? "1y" : "all"}`, `/wallet/transactions?${addressQuery}&excludeDetectedSpam=true&limit=100`, `/wallet/status?${addressQuery}`];
	const names = ["wallet/balance/historical", "wallet/chart", "wallet/pl/history", "wallet/transactions", "wallet/status"];
	const credits = ["200 credits / chain", "40 credits / request", "25 credits / request", "30 credits / request", "Plan dependent"];
	if (!key) return base({ intent: plan.intent, headline, findings: ["Live historical wallet data unavailable: API credentials are not configured. No demo holdings substituted."], sources: ["No external data used"], freshness: "No external data fetched", trace: paths.map((path, i) => ({ ...traceEntry(names[i], path, "unavailable", 0), credits: credits[i] })) });
	const results = await Promise.all(paths.map((path, i) => capture(names[i], path, key)));
	const trace = results.map((result, i) => ({ ...result.trace, credits: credits[i] }));
	const historyRoot = payloadRoot(results[0].data);
	if (!results[0].data) return base({ intent: plan.intent, headline, findings: [`Historical balance for ${date} could not be loaded. Other timeline endpoints were checked; no demo holdings substituted.`], sources: ["CoinStats REST API"], freshness: new Date().toISOString(), trace, timeline: null, requestedDate: date });
	const assets = assetsFromHistorical(results[0].data);
	const holdings = walletAllocations(assets).allocations.slice(0, 5);
	const delta = computeWalletDelta(results[0].data, results[1].data);
	const txs = transactionRows(results[3].data);
	const protocols = new Set(txs.map((tx) => tx?.protocol?.name ?? tx?.protocol ?? tx?.dapp?.name).filter((x) => typeof x === "string" && x.trim()));
	const spamCount = txs.filter((tx) => tx?.isSpam === true || tx?.spam === true || tx?.detectedSpam === true || tx?.isDetectedSpam === true).length;
	const totalThenUsd = walletAllocations(assets).totalUsd || totalUsd(historyRoot);
	const bounded = (value) => {
		const rows = unwrapRows(value, ["history", "items", "data", "result"]);
		return rows.slice(0, 100).map((row) => Array.isArray(row)
			? row.slice(0, 12).map((value) => ["string", "number", "boolean"].includes(typeof value) ? value : null)
			: Object.fromEntries(Object.entries(row || {}).filter(([, v]) => ["string", "number", "boolean"].includes(typeof v)).slice(0, 12)));
	};
	const statusRoot = payloadRoot(results[4].data);
	const data = { requestedDate: date, holdings, totalThenUsd, ...delta, deltaUsd: delta.deltaUsd ?? (totalThenUsd !== null && delta.currentUsd !== null ? delta.currentUsd - totalThenUsd : null), transactionCount: results[3].data ? txs.length : null, protocolCount: results[3].data ? protocols.size : null, protocols: [...protocols], spamFlagCount: spamCount, profitLossHistory: bounded(results[2].data), status: Object.fromEntries(Object.entries(statusRoot).filter(([, v]) => ["string", "number", "boolean"].includes(typeof v)).slice(0, 20)) };
	return base({ intent: plan.intent, liveData: trace.some((row) => row.status === "ok"), headline, findings: [`Historical snapshot requested for ${date} on Ethereum.`, data.transactionCount === null ? "Transaction count unavailable." : `${data.transactionCount} transactions returned (capped) after spam exclusion.`, data.protocolCount === null ? "Protocol summary unavailable." : `${data.protocolCount} protocols seen in returned transactions.`, "Only live public wallet data is shown; no demo holdings substituted."], sources: ["CoinStats REST API"], freshness: new Date().toISOString(), trace, timeline: data, holdings });
}
async function defiBrief(body, plan, key) {
	const address = String(body.address || plan.params.address || "").trim(), checked = validateWalletAddress(address, "ethereum");
	if (!checked.valid) return base({ intent: plan.intent, headline: "DeFi X-ray unavailable", findings: [checked.reason === "secret" ? "Never enter a seed phrase or private key. Use a public EVM address only." : "Provide a valid public Ethereum address."], sources: [] });
	const path = `/wallet/defi?address=${encodeURIComponent(address)}&connectionId=ethereum`;
	if (!key) return base({ intent: plan.intent, headline: `DeFi X-ray · ${truncateAddress(address)}`, findings: ["Live DeFi data unavailable: API credentials are not configured. No demo positions substituted."], sources: ["No external data used"], freshness: "No external data fetched", trace: [{ ...traceEntry("wallet/defi", path, "unavailable", 0), credits: "400 credits / network" }] });
	const result = await capture("wallet/defi", path, key);
	const root = payloadRoot(result.data);
	const summary = summarizeDefi(root.protocols);
	const failedChains = Array.isArray(root.failedChains) ? root.failedChains : [];
	return base({ intent: plan.intent, liveData: result.trace.status === "ok", headline: `DeFi X-ray · ${truncateAddress(address)}`, findings: [`Ethereum DeFi value: ${money(summary.totalUsd)} across ${summary.protocols.length} protocols.`, summary.protocols.length ? `Largest protocol concentration: ${summary.topProtocolPct.toFixed(1)}% (${summary.protocols[0].name}).` : "No priced protocol positions were returned.", ...failedChains.map((chain) => `Chain failed: ${typeof chain === "string" ? chain : chain?.chain ?? chain?.connectionId ?? "unknown"}.`), "DeFi endpoint costs 400 credits per network."], risks: ["Position values are reported by the upstream API and may be incomplete or delayed."], sources: ["CoinStats REST API"], freshness: new Date().toISOString(), trace: [{ ...result.trace, credits: "400 credits / network" }], defi: { ...summary, failedChains } });
}
export async function buildBrief(body = {}) {
	const question =
		typeof body.question === "string" ? body.question.slice(0, 500) : "";
	if (!question.trim()) throw new Error("Enter a question to build the brief.");
	const plan = parseIntent(question),
		params = capParams(plan.params),
		key = process.env.COINSTATS_API_KEY || "";
	if (plan.intent === "prediction-gaps") {
		const path = "/prediction/events?pairs=only&sort=gap&include=prices&limit=12&active=true";
		const demoEvents = [
			{ title: "Illustrative event A", venue1: "Polymarket", venue2: "Kalshi", price1: 0.58, price2: 0.53, gapPp: 5, volume24hr: null, endDate: null },
			{ title: "Illustrative event B", venue1: "Polymarket US", venue2: "Kalshi", price1: 0.41, price2: 0.44, gapPp: 3, volume24hr: null, endDate: null },
		];
		const result = key ? await capture("prediction/events", path, key, normalizePredictionEvents) : { data: null, trace: traceEntry("prediction/events", path, "unavailable", 0) };
		const liveEvents = result.data;
		const failed = !key || result.trace.status !== "ok";
		const synthetic = failed;
		const events = failed ? demoEvents : (liveEvents || []);
		const trace = { ...result.trace, status: failed ? (key ? result.trace.status : "unavailable") : result.trace.status, credits: "2 credits" };
		return base({ intent: plan.intent, synthetic, liveData: !failed && result.trace.status === "ok", headline: "Prediction Gap Scout", findings: [...(failed ? ["Synthetic demo rows shown because live prediction events were unavailable."] : events.map((event) => `${event.title}: ${event.venue1} ${(event.price1 * 100).toFixed(1)}% vs ${event.venue2} ${(event.price2 * 100).toFixed(1)}% · gap ${event.gapPp.toFixed(1)} pp`)), "Cross-venue price differences are descriptive only; this is not arbitrage advice."], risks: ["Fees, available liquidity, market rules, and event resolution terms can differ across venues."], sources: [failed ? "Synthetic demo dataset" : "CoinStats REST API"], freshness: failed ? "Demo dataset · illustrative values, not current market data" : new Date().toISOString(), trace: [trace], events });
	}
	if (plan.intent === "wallet-timeline") return timelineBrief(body, plan, key);
	if (plan.intent === "defi-xray") return defiBrief(body, plan, key);
	if (plan.intent === "wallet-xray")
		return walletBrief(
		body.address ?? plan.params.address ?? "",
			body.chain || "auto",
			key,
		);
	if (plan.intent === "sentiment") return sentimentBrief(key);
	if (plan.intent === "market-overview") return overviewBrief(key);
	if (plan.intent === "top-movers") return moversBrief(key, question);
	if (plan.intent === "coin-lookup" || plan.intent === "compare")
		return coinBrief(plan, key, params);
	return genericBrief(plan, key, body, params);
}
