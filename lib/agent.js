const coins = [
	["bitcoin", "btc"],
	["ethereum", "eth"],
	["tether", "usdt"],
	["binancecoin", "bnb"],
	["solana", "sol"],
	["usd-coin", "usdc"],
	["xrp", "xrp"],
	["staked-ether", "steth"],
	["dogecoin", "doge"],
	["toncoin", "ton"],
	["cardano", "ada"],
	["avalanche-2", "avax"],
	["shiba-inu", "shib"],
	["tron", "trx"],
	["wrapped-bitcoin", "wbtc"],
	["chainlink", "link"],
	["polkadot", "dot"],
	["bitcoin-cash", "bch"],
	["near", "near"],
	["uniswap", "uni"],
	["litecoin", "ltc"],
	["internet-computer", "icp"],
	["dai", "dai"],
	["ethereum-classic", "etc"],
	["aptos", "apt"],
	["render-token", "render"],
	["cosmos", "atom"],
	["stellar", "xlm"],
	["filecoin", "fil"],
	["hedera-hashgraph", "hbar"],
];
const aliases = new Map(
	coins.flatMap(([id, symbol]) => [
		[id, id],
		[symbol, id],
	]),
);
for (const [name, id] of Object.entries({
	"binance coin": "binancecoin",
	"usd coin": "usd-coin",
	"staked ether": "staked-ether",
	avalanche: "avalanche-2",
	"shiba inu": "shiba-inu",
	"wrapped bitcoin": "wrapped-bitcoin",
	"internet computer": "internet-computer",
	render: "render-token",
	"cosmos hub": "cosmos",
	hedera: "hedera-hashgraph",
	"near protocol": "near",
	ton: "toncoin",
	polkadot: "polkadot",
	"bitcoin cash": "bitcoin-cash",
}))
	aliases.set(name, id);
const knownPattern = new RegExp(
	`\\b(${[...aliases.keys()].sort((a, b) => b.length - a.length).join("|")})\\b`,
	"g",
);
const coinish =
	/\b(?:price|market cap|cap|overview|coin|token|of|for)\s+(?:of\s+)?([a-z][a-z0-9-]{1,30})\b|\b([a-z][a-z0-9-]{1,30})\s+(?:price|market cap|overview)\b/i;
const evmPattern = /^0x[a-fA-F0-9]{40}$/;
const btcPattern = /^(bc1[a-z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,39})$/;
const solPattern = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const STABLECOIN_SYMBOLS = new Set([
	"USDT", "USDC", "DAI", "USDE", "FDUSD", "TUSD", "PYUSD", "USDS",
	"USDF", "USDG", "USD1", "EURC", "BUSD", "GUSD", "LUSD", "FRAX",
]);

export function parseIntent(question = "") {
	const original = String(question).trim();
	const q = original.toLowerCase();
	let ids = extractIds(q);
	const ambiguous = new Set(["near", "link", "uni", "dot", "toncoin", "render-token", "ethereum-classic"]);
	if (/\b(movers?|gainers?|losers?|winners?|news|headlines?|trending)\b/.test(q) && !/\b(?:near|link|uni|dot|ton|render)\s+(?:price|market cap|overview)\b/.test(q))
		ids = ids.filter((id) => !ambiguous.has(id));
	const address =
		original.match(
			/0x[a-f0-9]{40}|bc1[a-z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,39}|[1-9A-HJ-NP-Za-km-z]{32,44}/,
		)?.[0] || "";
	if (/defi x[- ]?ray|defi positions/.test(q))
		return { intent: "defi-xray", tools: ["wallet/defi"], params: { address } };
	if ((address || /wallet/.test(q)) && /timeline|time machine|historical balance|wallet history/.test(q))
		return { intent: "wallet-timeline", tools: ["wallet/balance/historical", "wallet/chart", "wallet/pl/history", "wallet/transactions", "wallet/status"], params: { address } };
	if (/prediction gap|polymarket|kalshi|cross[- ]venue|event gap|prediction market/.test(q)) return { intent: "prediction-gaps", tools: ["prediction/events"], params: {} };
	if (address || /wallet|x-ray|xray/.test(q))
		return {
			intent: "wallet-xray",
			tools: ["wallet/balance"],
			params: { address },
		};
	if (/sentiment|fear and greed|market mood|bullish or bearish/.test(q))
		return {
			intent: "sentiment",
			tools: [
				"insights/fear-and-greed",
				"news/type/bullish",
				"news/type/bearish",
				"news/type/trending",
			],
			params: { ids },
		};
	if (/\btrending\b.*\b(news|headlines?)\b/.test(q))
		return {
			intent: "trending-news",
			tools: ["news/type/trending"],
			params: { limit: 10 },
		};
	if (/\b(compare|versus|\bvs\.?\b)/.test(q))
		return {
			intent: "compare",
			tools: ["coins"],
			params: { ids: ids.slice(0, 5), limit: 5 },
		};
	if (ids.length)
		return {
			intent: "coin-lookup",
			tools: ["coins"],
			params: { ids, limit: 1 },
		};
	if (/watchlist|my coins|portfolio risk/.test(q))
		return {
			intent: "watchlist-risk",
			tools: ["coins"],
			params: { ids: [], limit: 20 },
		};
	if (/\b(movers?|gainers?|losers?|winners?)\b/.test(q))
		return {
			intent: "top-movers",
			tools: ["coins"],
			params: { ids: [], limit: 50 },
		};
	if (coinish.test(q) && !/\bmarket overview\b|\bmarket today\b|\btotal market cap\b|\blatest headlines?\b/.test(q))
		return {
			intent: "unsupported-coin",
			tools: [],
			params: { ids: [], limit: 0 },
		};
	if (/\b(news|headlines?)\b|\blatest\b/.test(q))
		return { intent: "news", tools: ["news"], params: { limit: 10 } };
	if (
		/\bmarket overview\b|\bmarket today\b|\bmarket cap\b|\boverview\b/.test(q)
	)
		return {
			intent: "market-overview",
			tools: ["markets", "insights/fear-and-greed", "coins"],
			params: {},
		};
	return { intent: "unsupported", tools: [], params: { ids: [], limit: 0 } };
}
function extractIds(q) {
	return [
		...new Set([...q.matchAll(knownPattern)].map((m) => aliases.get(m[1]))),
	];
}
export function capParams(input = {}) {
	const ids = Array.isArray(input.ids)
		? input.ids
				.filter((x) => typeof x === "string" && /^[a-z0-9-]{1,40}$/i.test(x))
				.slice(0, 5)
		: [];
	const limit = Math.max(
		1,
		Math.min(50, Number.parseInt(input.limit, 10) || 20),
	);
	const currency = ["USD", "EUR", "INR", "GBP"].includes(
		String(input.currency || "USD").toUpperCase(),
	)
		? String(input.currency || "USD").toUpperCase()
		: "USD";
	return { limit, currency, ids };
}
export function riskFlags(coin) {
	const flags = [];
	const change = Number(coin.priceChange1d ?? coin.priceChange1dPercent ?? 0);
	if (Math.abs(change) >= 10)
		flags.push(`Large 24h move: ${change.toFixed(1)}%`);
	const volume = Number(coin.volume ?? coin.volume24h ?? 0),
		cap = Number(coin.marketCap ?? 0);
	if (cap > 0 && volume / cap < 0.01)
		flags.push("Thin 24h volume relative to market cap");
	if (Number(coin.rank) > 100) flags.push(`Lower market rank: #${coin.rank}`);
	return flags;
}
export function toMarkdown(brief) {
	const metrics = brief.metrics?.length
		? `## Metrics\n${brief.metrics.map((x) => `- ${x.label}: ${x.value}${x.sub ? ` (${x.sub})` : ""}`).join("\n")}\n\n`
		: "";
	const allocations = brief.allocations?.length
		? `## Allocations\n${brief.allocations.map((x) => `- ${x.symbol} (${x.name}): $${Number(x.valueUsd).toFixed(2)} — ${Number(x.pct).toFixed(2)}%`).join("\n")}\n\n`
		: "";
	return `# ${brief.headline}\n\n${metrics}${allocations}${brief.findings.map((x) => `- ${x}`).join("\n")}\n\n${brief.risks.length ? `## Risk flags\n${brief.risks.map((x) => `- ${x}`).join("\n")}\n\n` : ""}Sources: ${brief.sources.join(", ")}\n\n${brief.synthetic ? brief.freshness : `As of ${brief.freshness}`}. ${brief.disclaimer}`;
}
export function updateWatchlist(list, coin) {
	const found = list.some((x) => x.id === coin.id);
	return found
		? list.filter((x) => x.id !== coin.id)
		: [...list, { id: coin.id, name: coin.name, symbol: coin.symbol }];
}
export function validateWatchlist(value) {
	if (!Array.isArray(value)) return [];
	return value
		.map((x) => (typeof x === "string" ? x : x?.id))
		.filter((id) => typeof id === "string" && /^[a-z0-9-]{1,40}$/i.test(id))
		.slice(0, 20);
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
	return coin &&
		typeof coin === "object" &&
		!Array.isArray(coin) &&
		typeof coin.id === "string" &&
		typeof coin.name === "string" &&
		typeof coin.symbol === "string" &&
		(coin.price === null || numeric(coin.price) !== null)
		? coin
		: null;
}
const numeric = (value) =>
	value !== null &&
	value !== undefined &&
	value !== "" &&
	Number.isFinite(Number(value))
		? Number(value)
		: null;
export function normalizeMarkets(value) {
	const x = value?.result || value?.data || value;
	if (!x || typeof x !== "object" || Array.isArray(x)) return null;
	return {
		marketCap: numeric(x.marketCap),
		volume24h: numeric(x.volume ?? x.volume24h),
		btcDominance: numeric(x.btcDominance),
		marketCapChange: numeric(x.marketCapChange),
	};
}
export function normalizeFearGreed(value) {
	const x = value?.result || value?.data || value;
	return x?.now
		? {
				value: numeric(x.now.value),
				classification:
					x.now.value_classification || x.now.classification || null,
				yesterday: numeric(x.yesterday?.value),
				lastWeek: numeric(x.lastWeek?.value),
			}
		: null;
}
export function breadthStats(values = []) {
	const changes = values
		.map((c) =>
			numeric(c.priceChange1d ?? c.priceChange1dPercent ?? c.change24h),
		)
		.filter((x) => x !== null);
	const sorted = [...changes].sort((a, b) => a - b);
	const middle = sorted.length
		? sorted.length % 2
			? sorted[Math.floor(sorted.length / 2)]
			: (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
		: null;
	return {
		advancers: changes.filter((x) => x > 0).length,
		decliners: changes.filter((x) => x < 0).length,
		flat: changes.filter((x) => x === 0).length,
		medianChange1d: middle,
	};
}
export function regimeLabel(market, breadth, fear) {
	const signals = [
		market?.marketCapChange === null || market?.marketCapChange === undefined
			? null
			: market.marketCapChange > 0,
		breadth?.advancers === undefined || breadth?.decliners === undefined
			? null
			: breadth.advancers > breadth.decliners,
		fear?.value === null || fear?.value === undefined ? null : fear.value >= 55,
	];
	const available = signals.filter((x) => x !== null);
	const positives = available.filter(Boolean).length;
	const negatives = available.length - positives;
	return !available.length || positives === negatives
		? "Mixed"
		: positives > negatives
			? "Risk-on"
			: "Risk-off";
}
export function sentimentBalance(bullish = [], bearish = []) {
	const total = bullish.length + bearish.length;
	return {
		bullish: bullish.length,
		bearish: bearish.length,
		balancePct: total
			? Math.round(((bullish.length - bearish.length) / total) * 100)
			: 0,
	};
}
export function detectChain(address = "") {
	return evmPattern.test(String(address))
		? "ethereum"
		: btcPattern.test(String(address))
			? "bitcoin"
			: solPattern.test(String(address))
				? "solana"
				: null;
}
export function validateWalletAddress(address, chain = "auto") {
	if (typeof address !== "string") return { valid: false, chain: chain === "auto" ? "ethereum" : chain };
	const trimmed = address.trim();
	const words = trimmed.split(/\s+/);
	if (words.length >= 12) return { valid: false, chain: chain === "auto" ? "ethereum" : chain, reason: "secret" };
	if (/^(?:0x)?[a-f0-9]{64}$/i.test(trimmed)) return { valid: false, chain: chain === "auto" ? "ethereum" : chain, reason: "secret" };
	const detected = detectChain(trimmed);
	const requested = chain === "auto" ? detected || "ethereum" : chain;
	const evmChains = [
		"ethereum",
		"binancesmartchain",
		"polygon-wallet",
		"arbitrum-wallet",
		"base-wallet",
	];
	const valid = evmChains.includes(requested)
		? !!detected &&
			evmChains.includes(detected === "ethereum" ? "ethereum" : "")
		: requested === "bitcoin"
			? detected === "bitcoin"
			: requested === "solana"
				? detected === "solana"
				: false;
	return { valid, chain: requested };
}
export function walletAllocations(items = []) {
	const rows = items
		.filter((item) => item && typeof item === "object" && !Array.isArray(item))
		.map((item) => {
			const amount = firstNumeric(item.amount, item.count, item.balance),
				price = firstNumeric(item.price, item.priceUsd),
				explicit = firstNumeric(item.valueUsd, item.usdValue, item.totalValue);
			const value =
				explicit !== null
					? explicit
					: amount !== null && price !== null
						? amount * price
						: null;
			return value === null
				? null
				: {
						symbol: String(
							item.symbol || item.coinId || item.id || "Unknown",
						).toUpperCase(),
						name: item.name || item.symbol || "Unknown",
						valueUsd: value,
					};
		})
		.filter((x) => x && Number.isFinite(x.valueUsd));
	const totalUsd = rows.reduce((sum, x) => sum + x.valueUsd, 0);
	const allAllocations = rows
		.map((x) => ({ ...x, pct: totalUsd ? (x.valueUsd / totalUsd) * 100 : 0 }))
		.sort((a, b) => b.valueUsd - a.valueUsd);
	const allocations = allAllocations.length > 10
		? [
			...allAllocations.slice(0, 10),
			{
				symbol: "OTHER",
				name: `Other holdings (${allAllocations.length - 10})`,
				valueUsd: allAllocations.slice(10).reduce((sum, x) => sum + x.valueUsd, 0),
				pct: allAllocations.slice(10).reduce((sum, x) => sum + x.pct, 0),
			},
		]
		: allAllocations;
	return {
		totalUsd,
		holdingCount: allAllocations.length,
		allocations,
		top1Pct: allAllocations[0]?.pct || 0,
		top3Pct: allAllocations.slice(0, 3).reduce((sum, x) => sum + x.pct, 0),
		hhi: allAllocations.reduce((sum, x) => sum + (x.pct / 100) ** 2, 0),
		stableSharePct: allAllocations
			.filter((x) => STABLECOIN_SYMBOLS.has(x.symbol.toUpperCase()))
			.reduce((sum, x) => sum + x.pct, 0),
		dustCount: allAllocations.filter((x) => x.valueUsd < 1).length,
	};
}
export function chartSeries(data, max = 48) {
	const rows = Array.isArray(data) ? data : responseList(data, "charts") || [];
	const points = rows
		.filter(Array.isArray)
		.map((row) => ({ t: Number(row[0]), price: Number(row[1]) }))
		.filter((x) => Number.isFinite(x.t) && Number.isFinite(x.price));
	if (points.length <= max) return points;
	if (max <= 1) return [points.at(-1)];
	return Array.from(
		{ length: max },
		(_, i) => points[Math.round((i * (points.length - 1)) / (max - 1))],
	);
}
export function exchangeBreadth(rows = []) {
	const values = rows
		.filter((row) => row && typeof row === "object" && !Array.isArray(row))
		.map((x) => ({ name: x.exchange || x.market, p: numeric(x.price) }));
	const named = values.filter((x) => x.name);
	const prices = named
		.filter((x) => x.p !== null)
		.map((x) => x.p)
		.sort((a, b) => a - b);
	const middle = prices.length
		? prices.length % 2
			? prices[Math.floor(prices.length / 2)]
			: (prices[prices.length / 2 - 1] + prices[prices.length / 2]) / 2
		: null;
	return {
		exchanges: new Set(named.map((x) => x.name)).size,
		spreadPct:
			prices.length >= 3 && middle
				? ((prices.at(-1) - prices[0]) / middle) * 100
				: null,
	};
}
function firstNumeric(...values) {
	return values.map(numeric).find((value) => value !== null) ?? null;
}
export function truncateAddress(address = "") {
	return address.length > 12
		? `${address.slice(0, 6)}…${address.slice(-4)}`
		: address;
}
export function briefProvenance(synthetic, now = new Date().toISOString()) {
	return synthetic
		? {
				headline: "Demo dataset — synthetic data",
				source: "Synthetic demo dataset",
				freshness:
					"Demo dataset · fixed sample values, not current market data",
			}
		: { headline: null, source: "CoinStats REST API", freshness: now };
}
export function syntheticDataShown({ coins: coinList = [], items = [] } = {}) {
	return coinList.length > 0 || items.length > 0;
}
export function responseMode({
	synthetic = false,
	liveData = false,
	trace = [],
} = {}) {
	const hasDemoTrace = trace.some((entry) => entry.status === "demo");
	const isSynthetic = Boolean(synthetic || hasDemoTrace);
	return {
		synthetic: isSynthetic,
		liveData: Boolean(
			!isSynthetic && liveData && trace.some((entry) => entry.status === "ok"),
		),
	};
}
