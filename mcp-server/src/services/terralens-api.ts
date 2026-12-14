import { fetchMonthlyPowerData, POWER_PARAMETERS } from "../../../src/nasaPower.js";

export type ClimateRequest = {
  location: string;
  latitude: number;
  longitude: number;
  start_date: string;
  end_date: string;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function validateRequest(input: ClimateRequest) {
  if (!DATE.test(input.start_date) || !DATE.test(input.end_date)) throw new Error("Dates must use YYYY-MM-DD format.");
  const start = new Date(`${input.start_date}T00:00:00Z`);
  const end = new Date(`${input.end_date}T00:00:00Z`);
  if (!Number.isFinite(start.valueOf()) || start.toISOString().slice(0, 10) !== input.start_date || !Number.isFinite(end.valueOf()) || end.toISOString().slice(0, 10) !== input.end_date || start > end) throw new Error("Provide a valid inclusive date range.");
  if (!input.location.trim() || input.location.length > 120) throw new Error("Location must contain 1 to 120 characters.");
  if (!Number.isFinite(input.latitude) || Math.abs(input.latitude) > 90 || !Number.isFinite(input.longitude) || Math.abs(input.longitude) > 180) throw new Error("Coordinates are outside valid latitude/longitude ranges.");
  const latest = new Date().getUTCFullYear() - 1;
  if (start.getUTCFullYear() < 1981 || end.getUTCFullYear() > latest) throw new Error(`NASA POWER monthly history is supported from 1981 through ${latest}.`);
  return { startYear: start.getUTCFullYear(), endYear: end.getUTCFullYear(), start, end };
}

export async function getMonthlyClimate(input: ClimateRequest, parameters: string[]) {
  const range = validateRequest(input);
  const unknown = parameters.filter((parameter) => !Object.hasOwn(POWER_PARAMETERS, parameter));
  if (unknown.length) throw new Error(`Unsupported parameters: ${unknown.join(", ")}.`);
  if (!parameters.length || parameters.length > Object.keys(POWER_PARAMETERS).length) throw new Error("Choose between 1 and 5 supported parameters.");
  const dataset = await fetchMonthlyPowerData({ latitude: input.latitude, longitude: input.longitude, startYear: range.startYear, endYear: range.endYear, parameter: "T2M" });
  const series = Object.fromEntries(parameters.map((parameter) => {
    const item = dataset.series[parameter];
    const observations = item.observations.filter((row: any) => {
      const date = new Date(`${row.date}-01T00:00:00Z`);
      return date >= range.start && date <= range.end;
    });
    return [parameter, { label: item.parameterInfo.label, units: item.parameterInfo.units, observations, validCount: observations.filter((row: any) => row.value !== null).length, missingCount: observations.filter((row: any) => row.value === null).length }];
  }));
  return {
    location: input.location.trim(), coordinates: { latitude: input.latitude, longitude: input.longitude },
    dateRange: { start: input.start_date, end: input.end_date }, temporalResolution: "monthly",
    source: "NASA POWER monthly point API", sourceUrl: dataset.sourceUrl,
    retrievedAt: dataset.retrievedAt, series,
    limitations: ["Monthly point estimates from NASA POWER, not local station observations.", "Missing months are null and are not interpreted as zero.", "Dates are inclusive at monthly resolution; a partial month includes its full monthly value."],
  };
}

export const supportedParameters = POWER_PARAMETERS;
