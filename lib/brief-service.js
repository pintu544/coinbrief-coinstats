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

export async function buildBrief(body = {}) {
	const question =
		typeof body.question === "string" ? body.question.slice(0, 500) : "";
	if (!question.trim()) throw new Error("Enter a question to build the brief.");
	const plan = parseIntent(question),
		params = capParams(plan.params),
		key = process.env.COINSTATS_API_KEY || "";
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
