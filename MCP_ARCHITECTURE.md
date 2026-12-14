# TerraLens MCP architecture audit

## Existing system

TerraLens is a browser application built with Vite and plain JavaScript modules. The frontend lives in `app.js`, `pages/`, `components/`, and `src/`. The project has a separate Node HTTP server in `server/index.js`, an existing Vercel serverless API under `api/`, and deployment configuration in `vercel.json`.

## Components and responsibilities

- `src/nasaPower.js` validates requests, retrieves NASA POWER monthly point data, normalizes fill values to `null`, includes units and retrieval metadata, and caches responses in-process.
- `src/climateData.js` provides rainfall month conversion, calendar weighted means, annual aggregation, monthly climatology, and dataset filtering.
- `src/analysis.js` provides descriptive statistics, Theil-Sen trend slopes, Mann-Kendall significance estimates, and period comparisons.
- `server/api.js` and `server/vercelApi.js` implement browser assistant session/CSRF handling, dataset scoping, rate limits, and Gemini calls. They do not expose a general-purpose authenticated climate-data API.
- `server/storage.js` stores browser assistant sessions/datasets in memory or Upstash Redis. It is private to the assistant and is not a general climate archive.
- `server/gemini.js` sends grounded evidence to Gemini and filters its answer. It is used for browser chat, not required for deterministic MCP climate tools.
- `src/locations.js` lists the application's built-in Philippine map locations. The configured default is Metro Manila; Kadingilan is not in that list.
- `vercel.json` deploys the frontend and `api/` functions. Vercel functions are request scoped and are not the target for a persistent stdio server.

## API endpoint inventory

| Endpoint | Method | Purpose | Access |
|---|---|---|---|
| `/api/assistant/status` | GET | Reports Gemini and storage configuration | Public status only; origin checks |
| `/api/assistant/session` | POST | Creates browser session and CSRF token | Origin checks, rate limited |
| `/api/datasets` | POST | Fetches NASA POWER for a browser session | Session cookie + CSRF, rate limited |
| `/api/assistant/chat` | POST | Grounded Gemini answers on session-owned dataset | Session cookie + CSRF, rate limited |
| `/api/assistant/clear` | POST | Clears a session-owned chat history | Session cookie + CSRF |

No satellite, report archive, or general climate read API is implemented.

## External services and data flow

The frontend requests NASA POWER monthly point data through `/api/datasets`; the server calls the same `fetchMonthlyPowerData` module used by the MCP adapter, then stores the session-owned dataset. Browser assistant requests select verified evidence from that dataset and send it to Gemini. The MCP server directly reuses `fetchMonthlyPowerData`, `rainfallMonths`, `annualSeries`, and `analyzeSeries`; it does not use browser session endpoints, the private assistant store, Gemini, or database credentials.

NASA POWER monthly parameters currently supported are `T2M`, `PRECTOTCORR`, `RH2M`, `ALLSKY_SFC_SW_DWN`, and `WS2M`. They are monthly model/reanalysis and satellite-product-derived values, not local station observations. The existing adapter enforces coordinates, 1981 through the last completed year, source-provided units, missing-value handling, and a 60-second timeout.

## Authentication and configuration

The browser APIs use same-origin checks, short-lived HttpOnly session cookies, CSRF headers, rate limits, and per-session dataset ownership. The MCP HTTP process is separately protected by an environment-configured bearer token, exact allowed Host values, optional exact Origin allowlisting, loopback default binding, input schemas, request-size checks, timeouts, and in-memory per-client rate limits. Stdio mode is intended only for a local MCP client and does not use HTTP bearer authentication.

Server secrets are read by `server/config.js` from the process environment or a private OS config file. `mcp-server` reads only its own settings and never reads Gemini or Redis credentials.

## MCP integration and limitations

The independent `mcp-server/` package provides stdio for local clients and stateless Streamable HTTP at `/mcp` for a separately hosted Node process. Its climate service imports the existing JavaScript NASA and analysis modules instead of duplicating their calculations. MCP tools are read-only.

Satellite imagery/GIBS, persisted climate reports, user accounts for general datasets, daily/hourly observations, and direct Kadingilan location presets are not implemented. Users may provide coordinates, including Kadingilan's, but the MCP service does not geocode or verify place names. Period means are based on the available monthly POWER values; they are not daily station observations. Remote deployment requires a host that supports a persistent Node process or an independently configured HTTP-capable service; this project does not deploy the MCP process through its current Vercel static/serverless configuration.
