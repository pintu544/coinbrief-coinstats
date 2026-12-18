import { NextResponse } from "next/server";
import { buildBrief } from "../../../lib/brief-service.js";
import { allowsBriefRequest } from "../../../lib/rate-limit.js";
import { parseIntent } from "../../../lib/agent.js";

export const runtime = "nodejs";

function clientIp(request) {
	return (
		request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
		request.headers.get("x-real-ip") ||
		"unknown"
	);
}

export async function POST(request) {
	let body;
	try {
		body = await request.json();
	} catch {
		return NextResponse.json(
			{ error: "Send a question as JSON." },
			{ status: 400 },
		);
	}
	if (!body || typeof body !== "object" || Array.isArray(body))
		return NextResponse.json(
			{ error: "Send a question as JSON." },
			{ status: 400 },
		);
	const intent = parseIntent(body.question || "").intent;
	const cost = intent === "defi-xray" ? 10 : intent === "wallet-timeline" ? 8 : body.address || intent === "wallet-xray" ? 4 : intent === "prediction-gaps" ? 2 : 1;
	if (!allowsBriefRequest(clientIp(request), Date.now(), cost))
		return NextResponse.json({ error: "Too many brief requests. Try again in a minute." }, { status: 429 });
	try {
		return NextResponse.json(await buildBrief(body));
	} catch (error) {
		return NextResponse.json(
			{
				error:
					error instanceof Error ? error.message : "Could not build the brief.",
			},
			{ status: 400 },
		);
	}
}
