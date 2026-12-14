# MCP tool inventory

All tools are read-only and use bearer authentication over HTTP. Local stdio is intended for the local user. Climate measurements come from NASA POWER monthly point data using the existing TerraLens service module. Inputs are validated and constrained to 1981 through the previous UTC calendar year.

| Tool | Input and output | Existing service / data | Permission | Test status |
|---|---|---|---|---|
| `get_climate_data` | location, latitude, longitude, start/end dates, optional parameter IDs → monthly values, units, source, missing counts | `src/nasaPower.js::fetchMonthlyPowerData`; NASA POWER | Read-only | Unit/integration tests included; live NASA call depends on network |
| `get_rainfall_trends` | location, coordinates, date range, monthly/annual aggregation → rainfall series and annual Mann-Kendall/Theil-Sen statistics | `src/nasaPower.js`, `src/climateData.js::rainfallMonths/annualSeries`, `src/analysis.js::analyzeSeries` | Read-only | Unit/integration tests included; live NASA call depends on network |
| `compare_temperature` | location, coordinates, two date windows → monthly mean/min/max, difference and counts | `src/nasaPower.js::fetchMonthlyPowerData` | Read-only | Unit/integration tests included; live NASA call depends on network |
| `get_agricultural_climate_analysis` | location, coordinates, date range → measurements, cautious implications, uncertainty and general considerations | Existing NASA POWER service; no crop model | Read-only | Unit/integration tests included; no crop suitability or yield claims |

No satellite tool is registered because NASA GIBS support is absent from the repository. No climate-report tool is registered because the app has no persisted report retrieval endpoint. The frontend's generated scientific report is a client-side artifact and is not a server-side report service.

## MCP resources and prompts

- `terralens://system/info`: verified implementation and runtime metadata.
- `terralens://data/sources`: NASA POWER source and explicitly unimplemented sources.
- `terralens://climate/available-parameters`: parameter IDs, descriptions, units as supplied at retrieval, and temporal resolution.
- `climate_trend_analysis`, `rainfall_assessment`, `agricultural_climate_interpretation`: reusable prompts that ask the client to use returned data and surface missing values and limitations.

Protocol discovery and tool calls are covered by the MCP protocol tests in `mcp-server/tests/`.
