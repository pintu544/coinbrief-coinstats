import { NextResponse } from "next/server";
import { buildBrief, getMarketPulse } from "../../../lib/brief-service.js";
import { dispatchMcp, MCP_TOOLS } from "../../../lib/mcp.js";
import { allowsBriefRequest } from "../../../lib/rate-limit.js";

export const runtime = "nodejs";

export async function GET() {
	return NextResponse.json(
		{
			message: "POST JSON-RPC 2.0 requests to this endpoint.",
			tools: MCP_TOOLS.map((tool) => tool.name),
		},
		{ status: 405 },
	);
}

export async function POST(request) {
	const ip =
		request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
		request.headers.get("x-real-ip") ||
		"unknown";
	let body;
	try {
		body = await request.json();
	} catch {
		return NextResponse.json({
			jsonrpc: "2.0",
			id: null,
			error: { code: -32700, message: "Parse error" },
		});
	}
	const isNotification = body && typeof body === "object" && !Object.hasOwn(body, "id");
	if (!isNotification) {
		const wallet = body?.method === "tools/call" && body?.params?.name === "wallet_xray";
		if (!allowsBriefRequest(ip, Date.now(), wallet ? 4 : 1))
			return NextResponse.json({ jsonrpc: "2.0", id: body?.id ?? null, error: { code: -32000, message: "Too many requests." } }, { status: 429 });
	}
	const response = await dispatchMcp(body, async (name, args) => {
		if (name === "market_pulse") return getMarketPulse();
		if (name === "market_sentiment")
			return buildBrief({ question: "market sentiment" });
		if (name === "coin_brief") return buildBrief({ question: args.question });
		if (name === "wallet_xray")
			return buildBrief({
				question: "wallet x-ray",
				address: args.address,
				chain: args.chain || "auto",
			});
		throw new Error("Tool execution failed");
	});
	if (response === null) return new NextResponse(null, { status: 202 });
	return NextResponse.json(response);
}
