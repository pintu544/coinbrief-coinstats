import { NextResponse } from "next/server";
import { buildBrief, getMarketPulse } from "../../../lib/brief-service.js";
import { dispatchMcp, MCP_TOOLS } from "../../../lib/mcp.js";
import { allowsBriefRequest } from "../../../lib/rate-limit.js";
import { parseIntent } from "../../../lib/agent.js";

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
		const tool = body?.method === "tools/call" ? body?.params?.name : "";
		const question = body?.params?.arguments?.question || "";
		const intent = parseIntent(question).intent;
		const cost = tool === "defi_xray" || intent === "defi-xray" ? 10 : tool === "wallet_timeline" || intent === "wallet-timeline" ? 8 : tool === "prediction_gaps" || intent === "prediction-gaps" ? 2 : tool === "wallet_xray" || intent === "wallet-xray" ? 4 : 1;
		if (!allowsBriefRequest(ip, Date.now(), cost))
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
		if (name === "prediction_gaps") return buildBrief({ question: "prediction gaps" });
		if (name === "wallet_timeline") return buildBrief({ question: "wallet timeline history", address: args.address, date: args.date });
		if (name === "defi_xray") return buildBrief({ question: "defi xray", address: args.address });
		throw new Error("Tool execution failed");
	});
	if (response === null) return new NextResponse(null, { status: 202 });
	return NextResponse.json(response);
}
