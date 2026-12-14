import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { createMcpServer } from "./server.js";

const sample = {
  location: "Test Valley", coordinates: { latitude: 7.5, longitude: 125.0 },
  dateRange: { start: "2020-01-01", end: "2022-12-31" }, temporalResolution: "monthly",
  source: "NASA POWER monthly point API", sourceUrl: "https://power.larc.nasa.gov/api/temporal/monthly/point?test=1", retrievedAt: "2026-01-01T00:00:00.000Z",
  limitations: ["Mock data used only by isolated protocol tests."],
};
const getData = async (_input: unknown, parameters: string[]) => ({
  ...sample,
  series: Object.fromEntries(parameters.map((id) => [id, {
    label: id === "PRECTOTCORR" ? "Corrected precipitation" : "Air temperature at 2 meters",
  units: id === "PRECTOTCORR" ? "mm/day" : "°C", parameter: id, parameterInfo: { id, units: id === "PRECTOTCORR" ? "mm/day" : "°C" }, validCount: 36, missingCount: 0,
    observations: Array.from({ length: 36 }, (_, index) => {
      const year = 2020 + Math.floor(index / 12), month = index % 12 + 1;
      return { key: `${year}${String(month).padStart(2, "0")}`, date: `${year}-${String(month).padStart(2, "0")}`, year, month, yearDecimal: year + (month - 0.5) / 12, value: id === "PRECTOTCORR" ? 5 : 27 + year - 2020 };
    }),
  }])),
});
await createMcpServer(getData).connect(new StdioServerTransport());
