# CoinBrief

[![CoinStats API](https://img.shields.io/badge/CoinStats-API%20docs-1f674e)](https://docs.coinstats.app/)

A rule-based market briefing prototype. Ask a plain language question, inspect the planned CoinStats tool calls, and export the resulting brief. This is synthetic demo output until `COINSTATS_API_KEY` is configured. Demo values are not live market data.

## Setup

Requires Node.js 20.9 or newer.

```sh
npm install
npm run dev
```

Optional live CoinStats data: set `COINSTATS_API_KEY` in the server environment. Create/manage keys at [openapi.coinstats.app](https://openapi.coinstats.app/). The browser never receives the key; `/api/brief` uses it as the `X-API-KEY` header. Missing credentials and upstream errors produce clearly labelled synthetic data.

```sh
npm test
npm run build
```

CoinStats REST API documentation: [docs.coinstats.app](https://docs.coinstats.app/). MCP endpoint: `https://mcp.coinstats.app/mcp` (OAuth). REST API usage, MCP, and x402 qualify as CoinStats usage through their respective access paths.

## Prototype status

Prepared in December 2026. The CoinStats hackathon research specifies a January 19–February 15, 2027 build window. This preparation prototype must be expanded or rebuilt in that window and disclosed as preparation; it must not be represented as in-window work.

CoinBrief provides information only and is not financial advice.
