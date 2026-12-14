const list = (value: string | undefined) =>
  (value || "").split(",").map((item) => item.trim()).filter(Boolean);

export function loadConfig() {
  const mode = process.argv[2] || "http";
  const token = process.env.MCP_AUTH_TOKEN || "";
  if (mode === "http" && token.length < 32) {
    throw new Error("MCP_AUTH_TOKEN must contain at least 32 characters for HTTP mode.");
  }
  const port = Number(process.env.MCP_PORT || 8788);
  const rateLimit = Number(process.env.MCP_RATE_LIMIT || 60);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("MCP_PORT must be a valid TCP port.");
  if (!Number.isInteger(rateLimit) || rateLimit < 1 || rateLimit > 1000) throw new Error("MCP_RATE_LIMIT must be from 1 to 1000 requests per minute.");
  return {
    mode,
    token,
    host: process.env.MCP_HOST || "127.0.0.1",
    port,
    allowedHosts: list(process.env.MCP_ALLOWED_HOSTS || "localhost,127.0.0.1,[::1]"),
    allowedOrigins: list(process.env.MCP_ALLOWED_ORIGINS),
    rateLimit,
  };
}

export function createLocalStdioConfig() {
  return { mode: "stdio", token: "", host: "127.0.0.1", port: 0, allowedHosts: [], allowedOrigins: [], rateLimit: 60 };
}

