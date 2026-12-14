import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { validBearer } from "../dist/mcp-server/src/server.js";
import { validateRequest } from "../dist/mcp-server/src/services/terralens-api.js";

const fixture = fileURLToPath(new URL("../dist/mcp-server/src/fixture.js", import.meta.url));
async function stdioClient() {
  const client = new Client({ name: "terralens-mcp-tests", version: "1.0.0" });
  const transport = new StdioClientTransport({ command: process.execPath, args: [fixture], stderr: "pipe" });
  await client.connect(transport);
  return { client, transport };
}

test("validates authentication without leaking token comparison timing", () => {
  assert.equal(validBearer("Bearer " + "a".repeat(32), "a".repeat(32)), true);
  assert.equal(validBearer("Bearer " + "b".repeat(32), "a".repeat(32)), false);
  assert.equal(validBearer(undefined, "a".repeat(32)), false);
  assert.equal(validBearer("Basic abc", "a".repeat(32)), false);
});

test("rejects malformed dates and coordinates before NASA access", () => {
  const base = { location: "Test Valley", latitude: 7.5, longitude: 125, start_date: "2020-01-01", end_date: "2020-12-31" };
  assert.equal(validateRequest(base).startYear, 2020);
  assert.throws(() => validateRequest({ ...base, start_date: "2020-02-30" }), /valid inclusive date range/);
  assert.throws(() => validateRequest({ ...base, latitude: 91 }), /Coordinates/);
});

test("discovers and executes climate tools, resources, and prompts over stdio", async (t) => {
  const { client, transport } = await stdioClient();
  t.after(async () => { await client.close(); await transport.close(); });
  const tools = await client.listTools();
  assert.deepEqual(tools.tools.map((item) => item.name).sort(), ["compare_temperature", "get_agricultural_climate_analysis", "get_climate_data", "get_rainfall_trends"].sort());
  assert.equal((await client.listResources()).resources.length, 3);
  assert.equal((await client.listPrompts()).prompts.length, 3);
  const climate = await client.callTool({ name: "get_climate_data", arguments: { location: "Test Valley", latitude: 7.5, longitude: 125, start_date: "2020-01-01", end_date: "2022-12-31", parameters: ["T2M"] } });
  assert.equal(climate.isError, undefined);
  assert.match(climate.content[0].text, /NASA POWER monthly point API/);
  const rainfall = await client.callTool({ name: "get_rainfall_trends", arguments: { location: "Test Valley", latitude: 7.5, longitude: 125, start_date: "2020-01-01", end_date: "2022-12-31", aggregation_period: "annual" } });
  assert.match(rainfall.content[0].text, /mm\/year/);
  const annualRain = JSON.parse(rainfall.content[0].text).values;
  assert.equal(annualRain[0].value, 1830);
  const compare = await client.callTool({ name: "compare_temperature", arguments: { location: "Test Valley", latitude: 7.5, longitude: 125, first_period: { start_date: "2020-01-01", end_date: "2020-12-31" }, second_period: { start_date: "2022-01-01", end_date: "2022-12-31" } } });
  assert.match(compare.content[0].text, /difference/);
  const agriculture = await client.callTool({ name: "get_agricultural_climate_analysis", arguments: { location: "Test Valley", latitude: 7.5, longitude: 125, start_date: "2020-01-01", end_date: "2022-12-31" } });
  assert.match(agriculture.content[0].text, /no crop suitability/);
  assert.equal(JSON.parse(agriculture.content[0].text).measurements.PRECTOTCORR.total, 5480);
  const invalid = await client.callTool({ name: "get_climate_data", arguments: { location: "Test Valley", latitude: 100, longitude: 125, start_date: "2020-01-01", end_date: "2020-12-31", parameters: ["T2M"] } });
  assert.ok(invalid.isError);
  const resource = await client.readResource({ uri: "terralens://data/sources" });
  assert.match(resource.contents[0].text, /NASA GIBS imagery integration/);
  const prompt = await client.getPrompt({ name: "agricultural_climate_interpretation", arguments: { question: "Assess this data." } });
  assert.match(prompt.messages[0].content.text, /Do not predict yield/);
});

test("remote HTTP requires authentication and speaks Streamable HTTP", async (t) => {
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  const token = "x".repeat(48);
  const child = spawn(process.execPath, [fileURLToPath(new URL("../dist/mcp-server/src/index.js", import.meta.url)), "http"], {
    env: { ...process.env, MCP_AUTH_TOKEN: token, MCP_HOST: "127.0.0.1", MCP_PORT: String(port), MCP_ALLOWED_HOSTS: "127.0.0.1" },
    stdio: "ignore",
  });
  t.after(() => child.kill());
  const base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 50; i += 1) {
    try { if ((await fetch(`${base}/healthz`)).ok) { ready = true; break; } } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(ready, true, "HTTP MCP process starts");
  const denied = await fetch(`${base}/mcp`, { method: "POST", headers: { "content-type": "application/json", "content-length": "2" }, body: "{}" });
  assert.equal(denied.status, 401);
  const client = new Client({ name: "terralens-http-test", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } });
  t.after(async () => { await client.close(); await transport.close(); });
  await client.connect(transport);
  assert.equal((await client.listTools()).tools.length, 4);
});
