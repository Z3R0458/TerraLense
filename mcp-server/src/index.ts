import { createServer } from "node:http";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { NodeStreamableHTTPServerTransport } from "@modelcontextprotocol/node";
import { loadConfig } from "./config.js";
import { createMcpServer, validBearer } from "./server.js";

const config = loadConfig();

if (config.mode === "stdio") {
  const server = createMcpServer();
  await server.connect(new StdioServerTransport());
} else if (config.mode === "http") {
  const clients = new Map<string, { start: number; count: number }>();
  const http = createServer(async (req, res) => {
    let url: URL;
    try { url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`); }
    catch { res.writeHead(400); res.end("Invalid request"); return; }
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("cache-control", "no-store");
    if (req.method === "GET" && url.pathname === "/healthz") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ status: "ok", service: "terralens-mcp" }));
      return;
    }
    if (url.pathname !== "/mcp") { res.writeHead(404); res.end(); return; }
    const hostname = new URL(`http://${req.headers.host || "localhost"}`).hostname.toLowerCase();
    if (!config.allowedHosts.map((host) => host.toLowerCase()).includes(hostname)) { res.writeHead(403); res.end("Forbidden"); return; }
    const origin = req.headers.origin;
    if (origin && (config.allowedOrigins.length === 0 || !config.allowedOrigins.includes(origin))) { res.writeHead(403); res.end("Forbidden"); return; }
    if (origin) {
      res.setHeader("access-control-allow-origin", origin);
      res.setHeader("vary", "Origin");
      if (req.method === "OPTIONS") {
        res.setHeader("access-control-allow-methods", "GET, POST, DELETE, OPTIONS");
        res.setHeader("access-control-allow-headers", "Authorization, Content-Type, Mcp-Session-Id, Mcp-Protocol-Version");
        res.writeHead(204); res.end(); return;
      }
    }
    if (!validBearer(req.headers.authorization, config.token)) { res.writeHead(401, { "www-authenticate": "Bearer" }); res.end("Unauthorized"); return; }
    const lengthHeader = req.headers["content-length"];
    const length = Number(lengthHeader || 0);
    if (req.method === "POST" && (!lengthHeader || req.headers["transfer-encoding"] || !Number.isSafeInteger(length))) { res.writeHead(411); res.end("Content-Length required"); return; }
    if (length > 65536) { res.writeHead(413); res.end("Request too large"); return; }
    const address = req.socket.remoteAddress || "unknown";
    const now = Date.now();
    let entry = clients.get(address);
    if (!entry || now - entry.start >= 60_000) { entry = { start: now, count: 0 }; clients.set(address, entry); }
    entry.count += 1;
    if (entry.count > config.rateLimit) { res.writeHead(429, { "retry-after": "60" }); res.end("Rate limit exceeded"); return; }
    if (clients.size > 5000) clients.delete(clients.keys().next().value!);
    try {
      const mcp = createMcpServer();
      const transport = new NodeStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      await mcp.connect(transport);
      await transport.handleRequest(req, res);
    } catch {
      if (!res.headersSent) { res.writeHead(500); res.end("MCP request failed"); }
      else res.destroy();
    }
  });
  http.requestTimeout = 30_000;
  http.headersTimeout = 10_000;
  http.listen(config.port, config.host, () => console.error(`TerraLens MCP listening at http://${config.host}:${config.port}/mcp`));
} else {
  throw new Error("Use `stdio` or `http` mode.");
}
