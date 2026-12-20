# CoinBrief

**Live demo:** https://coinbrief-coinstats.vercel.app

[![CoinStats API](https://img.shields.io/badge/CoinStats-API%20docs-1f674e)](https://docs.coinstats.app/)

A rule-based market briefing prototype. Ask a plain language question, inspect the CoinStats tool trace, and export the resulting brief. Without `COINSTATS_API_KEY`, supported market briefs use labelled synthetic examples. Wallet lookups stay empty in demo mode and never substitute sample holdings for a real address.

## Setup

Requires Node.js 20.9 or newer.

```sh
npm install
npm run dev
```

Optional live CoinStats data: set `COINSTATS_API_KEY` in the server environment. Create/manage keys at [openapi.coinstats.app](https://openapi.coinstats.app/). The browser never receives the key; the server sends it only in the `X-API-KEY` header. Partial live results leave unavailable fields empty. Market briefs use a clearly labelled synthetic dataset only when no live source succeeds. Wallet lookups never invent holdings.

```sh
npm test
npm run build
```

CoinStats REST API documentation: [docs.coinstats.app](https://docs.coinstats.app/). MCP endpoint: `https://mcp.coinstats.app/mcp` (OAuth). REST API usage, MCP, and x402 qualify as CoinStats usage through their respective access paths.

## Backend endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/brief` | Plain-language sentiment, market overview, movers, coin lookup/compare, trending/latest news, watchlist, and wallet briefs. Send `{"question":"market sentiment"}`. Wallet requests can also include `address` and `chain`. |
| `GET` | `/api/pulse` | Cached market pulse: market totals, Fear & Greed, breadth, and non-stablecoin movers. In-memory cache duration is 60 seconds. |
| `POST` | `/api/mcp` | JSON-RPC 2.0 MCP endpoint with `market_pulse`, `market_sentiment`, `coin_brief`, and `wallet_xray` tools. |
| `GET` | `/api/mcp` | Human-readable endpoint help and tool names (HTTP 405). |

Each brief response includes `synthetic`, `liveData`, `trace`, `metrics`, `series`, `allocations`, and `gauge` fields. Synthetic output is always marked `synthetic: true` and uses a demo headline/freshness label. Partial successful upstream responses remain live and do not fill missing fields from demo values. Wallet traces omit the address.

### CoinBrief MCP client example

Configure an MCP client to use the app's own endpoint (replace the origin with the deployed app origin):

```json
{
  "mcpServers": {
    "coinbrief": {
      "url": "https://your-coinbrief-origin.example/api/mcp"
    }
  }
}
```

Initialize and list tools with JSON-RPC:

```sh
curl -sS https://your-coinbrief-origin.example/api/mcp \
  -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26"}}'

curl -sS https://your-coinbrief-origin.example/api/mcp \
  -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'
```

Available tool calls are `market_pulse` (no arguments), `market_sentiment` (no arguments), `coin_brief` (`question`), and `wallet_xray` (`address`, optional `chain`). Use public wallet addresses only; never send a seed phrase or private key.

## Prototype status

Prepared in December 2026. The CoinStats hackathon research specifies a January 19–February 15, 2027 build window. This preparation prototype must be expanded or rebuilt in that window and disclosed as preparation; it must not be represented as in-window work.

CoinBrief provides information only and is not financial advice.
