const PROTOCOL_VERSION = "2025-06-18";
const SUPPORTED_PROTOCOLS = new Set(["2025-03-26", "2025-06-18", "2024-11-05"]);

export const MCP_TOOLS = [
	{
		name: "market_pulse",
		description: "Current market pulse, breadth, and Fear & Greed summary.",
		inputSchema: {
			type: "object",
			properties: {},
			additionalProperties: false,
		},
	},
	{
		name: "market_sentiment",
		description:
			"Fear & Greed and bullish, bearish, and trending headline summary.",
		inputSchema: {
			type: "object",
			properties: {},
			additionalProperties: false,
		},
	},
	{
		name: "coin_brief",
		description: "Build a CoinBrief from a plain language market question.",
		inputSchema: {
			type: "object",
			properties: { question: { type: "string" } },
			required: ["question"],
			additionalProperties: false,
		},
	},
	{
		name: "wallet_xray",
		description:
			"Summarize public wallet balances. Never provide a seed phrase or private key.",
		inputSchema: {
			type: "object",
			properties: {
				address: { type: "string" },
				chain: {
					type: "string",
					enum: [
						"auto",
						"ethereum",
						"solana",
						"bitcoin",
						"binancesmartchain",
						"polygon-wallet",
						"arbitrum-wallet",
						"base-wallet",
					],
				},
			},
			required: ["address"],
			additionalProperties: false,
		},
	},
];

const protocolError = (id, code, message) => ({
	jsonrpc: "2.0",
	id,
	error: { code, message },
});
function validArgs(name, args) {
	if (!args || typeof args !== "object" || Array.isArray(args)) return false;
	if (name === "market_pulse" || name === "market_sentiment")
		return Object.keys(args).length === 0;
	if (name === "coin_brief")
		return (
			typeof args.question === "string" &&
			args.question.trim().length > 0 &&
			args.question.length <= 500 &&
			Object.keys(args).every((key) => key === "question")
		);
	if (name === "wallet_xray")
		return (
			typeof args.address === "string" &&
			args.address.trim().length > 0 &&
			args.address.length <= 100 &&
			!looksLikeSecret(args.address) &&
			(args.chain === undefined ||
				[
					"auto",
					"ethereum",
					"solana",
					"bitcoin",
					"binancesmartchain",
					"polygon-wallet",
					"arbitrum-wallet",
					"base-wallet",
				].includes(args.chain)) &&
			Object.keys(args).every((key) => ["address", "chain"].includes(key))
		);
	return false;
}
function looksLikeSecret(value) {
	const input = value.trim();
	return input.split(/\s+/).length >= 12 || /^(?:0x)?[a-f0-9]{64}$/i.test(input);
}

export async function dispatchMcp(message, runTool) {
	if (!message || typeof message !== "object" || Array.isArray(message))
		return protocolError(null, -32600, "Invalid Request");
	const id = Object.hasOwn(message, "id") ? message.id : null;
	if (message.jsonrpc !== "2.0" || typeof message.method !== "string")
		return protocolError(id, -32600, "Invalid Request");
	if (!Object.hasOwn(message, "id")) return null;
	const params = message.params ?? {};
	if (!params || typeof params !== "object" || Array.isArray(params))
		return protocolError(id, -32602, "Invalid params");
	if (message.method === "notifications/initialized") return null;
	if (message.method === "ping") return { jsonrpc: "2.0", id, result: {} };
	if (message.method === "initialize") {
		const requested = params.protocolVersion;
		const version = SUPPORTED_PROTOCOLS.has(requested) ? requested : PROTOCOL_VERSION;
		return {
			jsonrpc: "2.0",
			id,
			result: {
				protocolVersion: version,
				capabilities: { tools: {} },
				serverInfo: { name: "coinbrief", version: "1.1.0" },
			},
		};
	}
	if (message.method === "tools/list")
		return { jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } };
	if (message.method === "tools/call") {
		const name = params.name,
			args = params.arguments ?? {};
		if (
			typeof name !== "string" ||
			!args ||
			typeof args !== "object" ||
			Array.isArray(args)
		)
			return protocolError(id, -32602, "Invalid params");
		if (!MCP_TOOLS.some((tool) => tool.name === name))
			return {
				jsonrpc: "2.0",
				id,
				result: {
					content: [{ type: "text", text: `Unknown tool: ${name}` }],
					isError: true,
				},
			};
		if (name === "wallet_xray" && looksLikeSecret(args.address))
			return protocolError(id, -32602, "Never enter a seed phrase or private key. Provide a public wallet address only.");
		if (!validArgs(name, args))
			return protocolError(id, -32602, "Invalid params");
		try {
			const result = await runTool(name, args);
			return {
				jsonrpc: "2.0",
				id,
				result: {
					content: [{ type: "text", text: JSON.stringify(result) }],
					structuredContent: result,
					isError: false,
				},
			};
		} catch (error) {
			const message =
				error instanceof Error ? error.message : "Tool execution failed";
			return {
				jsonrpc: "2.0",
				id,
				result: { content: [{ type: "text", text: message }], isError: true },
			};
		}
	}
	return protocolError(id, -32601, "Method not found");
}
