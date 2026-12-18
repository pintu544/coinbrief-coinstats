import { NextResponse } from "next/server";
import { getMarketPulse } from "../../../lib/brief-service.js";
import { allowsBriefRequest } from "../../../lib/rate-limit.js";

export const runtime = "nodejs";

export async function GET(request) {
	const ip =
		request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
		request.headers.get("x-real-ip") ||
		"unknown";
	if (!allowsBriefRequest(ip))
		return NextResponse.json({ error: "Too many requests." }, { status: 429 });
	return NextResponse.json(await getMarketPulse());
}
