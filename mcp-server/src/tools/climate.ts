import * as z from "zod/v4";
import { annualSeries, rainfallMonths } from "../../../src/climateData.js";
import { analyzeSeries, mean } from "../../../src/analysis.js";
import { getMonthlyClimate, type ClimateRequest } from "../services/terralens-api.js";

const base = {
  location: z.string().min(1).max(120).describe("Human-readable place label; coordinates determine the NASA point."),
  latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180),
  start_date: z.iso.date(), end_date: z.iso.date(),
};
const requestSchema = z.object(base).strict();
const output = (value: unknown) => ({ structuredContent: value as Record<string, unknown>, content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] });
const read = async (input: ClimateRequest, parameters: string[]) => getMonthlyClimate(input, parameters);

export function registerClimateTools(server: any, getData = getMonthlyClimate) {
  server.registerTool("get_climate_data", {
    description: "Retrieve actual monthly NASA POWER climate data and coverage for a coordinate point. Dates are inclusive at monthly resolution.",
    inputSchema: { ...base, parameters: z.array(z.enum(["T2M", "PRECTOTCORR", "RH2M", "ALLSKY_SFC_SW_DWN", "WS2M"])).min(1).max(5) },
    outputSchema: z.object({ location: z.string(), coordinates: z.object({ latitude: z.number(), longitude: z.number() }), dateRange: z.object({ start: z.string(), end: z.string() }), temporalResolution: z.string(), source: z.string(), sourceUrl: z.string().nullable(), retrievedAt: z.string(), series: z.record(z.string(), z.unknown()), limitations: z.array(z.string()) }),
  }, async ({ parameters, ...input }: any) => output(await getData(input, parameters)));

  server.registerTool("get_rainfall_trends", {
    description: "Retrieve NASA POWER rainfall and calculate monthly or complete-year rainfall totals and a cautious annual trend.",
    inputSchema: { ...base, aggregation_period: z.enum(["monthly", "annual"]).default("monthly") },
  }, async ({ aggregation_period, ...input }: any) => {
    const data = await getData(input, ["PRECTOTCORR"]);
    const series = data.series.PRECTOTCORR;
    const raw = { parameter: "PRECTOTCORR", parameterInfo: { id: "PRECTOTCORR", units: series.units }, observations: series.observations };
    const monthly = rainfallMonths(raw);
    const annual = annualSeries(raw);
    const validAnnual = annual.observations.filter((row: any) => Number.isFinite(row.value));
    const trend = analyzeSeries(annual.observations, { units: annual.units }, "yearly");
    return output({ ...data, aggregationPeriod: aggregation_period, values: aggregation_period === "annual" ? annual.observations : monthly,
      annualTrend: { method: "Theil-Sen slope with Mann-Kendall test", slopePerYear: trend.slope, units: `${annual.units}/year`, pValue: trend.pValue, significantAt005: trend.significant, validYears: validAnnual.length, caveat: trend.caveat },
      valueUnits: aggregation_period === "annual" ? annual.units : "mm/month",
      limitations: [...data.limitations, "Annual rainfall totals are returned only for complete years; years with a missing month are null.", "Trend significance does not adjust for serial correlation."],
    });
  });

  server.registerTool("compare_temperature", {
    description: "Compare monthly NASA POWER 2-meter air-temperature values between two inclusive date windows at the same coordinate.",
    inputSchema: {
      location: base.location, latitude: base.latitude, longitude: base.longitude,
      first_period: z.object({ start_date: z.iso.date(), end_date: z.iso.date() }).strict(),
      second_period: z.object({ start_date: z.iso.date(), end_date: z.iso.date() }).strict(),
    },
  }, async ({ location, latitude, longitude, first_period, second_period }: any) => {
    const data = await getData({ location, latitude, longitude, start_date: first_period.start_date < second_period.start_date ? first_period.start_date : second_period.start_date, end_date: first_period.end_date > second_period.end_date ? first_period.end_date : second_period.end_date }, ["T2M"]);
    const calculate = (period: { start_date: string; end_date: string }) => {
      const values = data.series.T2M.observations.filter((row: any) => row.date >= period.start_date.slice(0, 7) && row.date <= period.end_date.slice(0, 7)).map((row: any) => row.value).filter(Number.isFinite);
      return { ...period, monthlyValues: values.length, average: mean(values), minimumMonthlyMean: values.length ? Math.min(...values) : null, maximumMonthlyMean: values.length ? Math.max(...values) : null };
    };
    const first = calculate(first_period), second = calculate(second_period);
    return output({ location, coordinates: { latitude, longitude }, units: data.series.T2M.units, first, second, difference: first.average === null || second.average === null ? null : second.average - first.average,
      source: data.source, sourceUrl: data.sourceUrl, limitations: [...data.limitations, "Statistics summarize monthly means; minimum and maximum are the lowest and highest monthly means, not daily extremes."] });
  });

  server.registerTool("get_agricultural_climate_analysis", {
    description: "Summarize measured climate conditions relevant to agriculture without crop suitability or yield predictions.", inputSchema: requestSchema,
  }, async (input: ClimateRequest) => {
    const data = await getData(input, ["T2M", "PRECTOTCORR", "RH2M", "ALLSKY_SFC_SW_DWN", "WS2M"]);
    const measurements = Object.fromEntries(Object.entries(data.series).map(([id, item]: [string, any]) => {
      const valid = item.observations.map((row: any) => row.value).filter(Number.isFinite);
      const precipitation = id === "PRECTOTCORR"
        ? rainfallMonths({ parameter: id, parameterInfo: { id, units: item.units }, observations: item.observations })
        : [];
      return [id, { label: item.label, mean: mean(valid), units: item.units, validMonths: valid.length, missingMonths: item.missingCount,
        total: id === "PRECTOTCORR" ? precipitation.reduce((sum: number, row: any) => sum + (row.value ?? 0), 0) : undefined,
        totalUnits: id === "PRECTOTCORR" ? "mm across available months; partial if data are missing" : undefined }];
    }));
    return output({ location: data.location, coordinates: data.coordinates, dateRange: data.dateRange, measurements,
      observedConditions: "The measurements above are NASA POWER monthly point estimates; see their counts and units for coverage.",
      potentialImplications: ["Temperature, rainfall, humidity, solar radiation, and wind can inform seasonal planning when interpreted with local soil, crop, and field observations."],
      recommendations: ["Use these regional estimates alongside local station readings and field conditions before making operational decisions."],
      uncertainty: [...data.limitations, "No crop-specific model, soil data, field observations, or forecast is included; no crop suitability or yield inference is made."], source: data.source, sourceUrl: data.sourceUrl });
  });
}
