import * as z from "zod/v4";
import { supportedParameters } from "../services/terralens-api.js";

const sourceSummary = {
  primary: "NASA POWER monthly point API",
  endpoint: "https://power.larc.nasa.gov/api/temporal/monthly/point",
  resolution: "monthly",
  characteristics: "MERRA-2 meteorology and CERES solar products; point estimates, not local station observations.",
  unsupported: ["NASA GIBS imagery integration", "server-side climate report archive", "daily station observations"],
};

export function registerResources(server: any) {
  server.registerResource("system-info", "terralens://system/info", {
    title: "TerraLens MCP system information", description: "Verified TerraLens MCP capabilities and runtime mode.", mimeType: "application/json",
  }, async (uri: URL) => ({ contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify({ application: "TerraLens", mcp: true, tools: ["get_climate_data", "get_rainfall_trends", "compare_temperature", "get_agricultural_climate_analysis"], transports: ["stdio", "Streamable HTTP"], readOnly: true }) }] }));
  server.registerResource("data-sources", "terralens://data/sources", {
    title: "TerraLens data sources", description: "Implemented and unavailable environmental data sources.", mimeType: "application/json",
  }, async (uri: URL) => ({ contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(sourceSummary) }] }));
  server.registerResource("available-climate-parameters", "terralens://climate/available-parameters", {
    title: "Available climate parameters", description: "NASA POWER parameters exposed by TerraLens, with resolution and units supplied by NASA at retrieval.", mimeType: "application/json",
  }, async (uri: URL) => ({ contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify({ temporalResolution: "monthly", units: "Returned per dataset by NASA POWER", parameters: supportedParameters }) }] }));

  server.registerPrompt("climate_trend_analysis", {
    title: "Climate trend analysis", description: "Interpret returned TerraLens climate data and annual trend output.",
    argsSchema: { question: z.string().max(1000).optional() },
  }, ({ question }: { question?: string }) => ({ messages: [{ role: "user", content: { type: "text", text: `Analyze only the TerraLens data supplied in this conversation. Separate measured values from calculated statistics, report coverage and missing months, explain test and trend limitations, and do not extrapolate into a forecast. Identify missing information. ${question || "Summarize the climate trend."}` } }] }));
  server.registerPrompt("rainfall_assessment", {
    title: "Rainfall assessment", description: "Assess observed rainfall totals, completeness, seasonality, and trend limitations.",
    argsSchema: { question: z.string().max(1000).optional() },
  }, ({ question }: { question?: string }) => ({ messages: [{ role: "user", content: { type: "text", text: `Assess only the returned TerraLens NASA POWER rainfall values. Distinguish monthly values from complete-year totals, never treat missing months as zero, state coverage and limitations, and do not make a forecast. ${question || "Describe the rainfall pattern."}` } }] }));
  server.registerPrompt("agricultural_climate_interpretation", {
    title: "Agricultural climate interpretation", description: "Connect measured climate conditions to cautious general agricultural considerations.",
    argsSchema: { question: z.string().max(1000).optional() },
  }, ({ question }: { question?: string }) => ({ messages: [{ role: "user", content: { type: "text", text: `Use only the returned measurements as evidence. Separate observations from general agricultural knowledge. Discuss missing data and uncertainty. Do not predict yield, recommend a crop, or assert crop suitability without crop and field data. ${question || "Interpret the conditions for agricultural planning."}` } }] }));
}
