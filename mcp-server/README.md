# TerraLens MCP server

An independent, read-only MCP service exposing verified TerraLens climate capabilities. It imports the existing NASA POWER adapter and climate analysis functions from the repository root. It does not access Gemini, Redis, or browser assistant session data.

## Requirements and install

Node.js 22 or newer. From the repository root:

```sh
npm install --prefix mcp-server
npm run build --prefix mcp-server
```

The package uses the official Model Context Protocol TypeScript SDK v2, Node Streamable HTTP adapter, TypeScript, and Zod 4. The current SDK API was verified against its official v2 documentation and package metadata on 2026-12-14.

## Configuration

Copy `.env.example` into a private environment file or set environment variables directly. Never commit a real token.

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `MCP_AUTH_TOKEN` | HTTP only | none | Bearer token, at least 32 characters |
| `MCP_HOST` | no | `127.0.0.1` | Bind address; use a protected proxy before public exposure |
| `MCP_PORT` | no | `8788` | HTTP listen port |
| `MCP_ALLOWED_HOSTS` | no | localhost names | Comma-separated exact Host header hostnames |
| `MCP_ALLOWED_ORIGINS` | no | empty | Exact browser Origin allowlist. Browser-origin requests are denied unless listed; requests without Origin are allowed for native clients |
| `MCP_RATE_LIMIT` | no | `60` | Requests per client IP per minute |

Only the standalone MCP auth token is consumed. The existing Gemini and Upstash secrets are not read by the MCP process.

## Local stdio connection

Build first. MCP client configuration (adjust absolute paths for your checkout):

```json
{
  "mcpServers": {
    "terralens": {
      "command": "node",
      "args": ["C:/Apache24/htdocs/Terralens/mcp-server/dist/mcp-server/src/index.js", "stdio"]
    }
  }
}
```

Stdio is a local process connection and assumes the operating system user controls the client process. Keep stdout reserved for protocol messages; diagnostics go to stderr.

## Remote Streamable HTTP

Set a private token, configure `MCP_ALLOWED_HOSTS`, then run:

```sh
npm run build --prefix mcp-server
npm run start:http --prefix mcp-server
```

MCP endpoint: `http://127.0.0.1:8788/mcp`; health check: `http://127.0.0.1:8788/healthz`. Requests to `/mcp` require `Authorization: Bearer <MCP_AUTH_TOKEN>`, a permitted Host value, and (if configured) a permitted Origin. Browser preflight is allowed only for exact configured origins. POST requests with a declared content length above 64 KiB are rejected; POST requires Content-Length. Use TLS at a trusted reverse proxy for remote connections, keep the token secret, set the allowed host/origin values, and restrict the service to intended clients. Do not expose the default loopback process directly to the internet.

Compatible client settings vary. For clients that accept a remote MCP URL and bearer header, use the `/mcp` URL and configure the `Authorization` header securely in that client's secret store. The app's current Vercel configuration deploys static assets and serverless functions; it does not deploy this persistent Node process. Deploy this package separately to a Node host that supports HTTP requests. Stdio is not hosted by Vercel.

## Tools

- `get_climate_data`: monthly NASA POWER observations for one to five supported parameter IDs and an inclusive date range.
- `get_rainfall_trends`: corrected precipitation in monthly totals or complete-year totals, plus an annual Theil-Sen/Mann-Kendall trend when coverage permits.
- `compare_temperature`: compare monthly 2-meter temperature means for two periods at one coordinate.
- `get_agricultural_climate_analysis`: measured temperature, precipitation, humidity, solar radiation, and wind summaries with conservative general considerations. No crop predictions.

For example, `get_climate_data` accepts `location: "Kadingilan, Bukidnon"`, coordinates, `start_date: "2001-01-01"`, `end_date: "2020-12-31"`, and `parameters: ["T2M", "PRECTOTCORR"]`. The location label is not geocoded; the supplied coordinates select the NASA point. Values are monthly. A partial date month still includes its complete monthly POWER value.

NASA GIBS/satellite metadata and server-side report retrieval are not implemented and therefore have no tools. Supported parameters and source limitations are also exposed through `terralens://climate/available-parameters`, `terralens://data/sources`, and `terralens://system/info`. Reusable prompts: `climate_trend_analysis`, `rainfall_assessment`, and `agricultural_climate_interpretation`.

## Tests

Run `npm test --prefix mcp-server`. The tests exercise the MCP handshake and tool/resource/prompt discovery over stdio, input validation, tool calls using an explicitly isolated mock dataset, bearer authentication, and Streamable HTTP authentication and connection. A separate live NASA smoke check successfully fetched all five existing POWER parameters for a point coordinate and 2022, with 12 valid monthly observations for each. Production tool calls use the same real existing NASA adapter.

## Troubleshooting

- HTTP mode refuses to start if the token is missing or shorter than 32 characters.
- A `401` indicates a missing or invalid bearer token.
- A `403` indicates a Host or Origin value outside the configured allowlist.
- NASA errors are reported as tool errors; the MCP service does not fabricate data or silently substitute a mock.
- Dates before 1981, beyond the previous completed UTC year, malformed dates, and invalid coordinates are rejected.
- Build the root app separately with `npm run build`; MCP does not change the Vercel frontend build.
