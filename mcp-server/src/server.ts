import { timingSafeEqual } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/server";
import { registerClimateTools } from "./tools/climate.js";
import { registerResources } from "./resources/system-info.js";
import { getMonthlyClimate } from "./services/terralens-api.js";

export function createMcpServer(getData = getMonthlyClimate) {
  const server = new McpServer({ name: "terralens", version: "1.0.0" });
  registerClimateTools(server, getData);
  registerResources(server);
  return server;
}

export function validBearer(header: string | undefined, expected: string) {
  const match = header?.match(/^Bearer ([\x21-\x7E]+)$/);
  if (!match) return false;
  const provided = Buffer.from(match[1]);
  const wanted = Buffer.from(expected);
  return provided.length === wanted.length && timingSafeEqual(provided, wanted);
}
