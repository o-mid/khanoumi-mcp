import { callTool, tools } from "./server.js";

export const SERVER = { name: "khanoumi-mcp", version: "0.1.0" };

export function rpcResult(id, result) {
  return { jsonrpc: "2.0", id, result };
}

export function rpcError(id, code, message) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

export function parseMessage(body) {
  let msg;
  try {
    msg = JSON.parse(body);
  } catch {
    return { error: rpcError(null, -32700, "Parse error") };
  }
  if (msg == null || typeof msg !== "object" || Array.isArray(msg)) {
    return { error: rpcError(null, -32600, "Invalid Request") };
  }
  return { msg };
}

export async function handle(msg) {
  if (msg == null || typeof msg !== "object" || Array.isArray(msg)) {
    return rpcError(null, -32600, "Invalid Request");
  }
  const { id, method, params } = msg;
  if (method === "initialize") {
    return rpcResult(id, {
      protocolVersion: "2024-11-05",
      capabilities: { tools: {} },
      serverInfo: SERVER,
    });
  }
  if (method === "notifications/initialized" || method === "ping") {
    return id == null ? null : rpcResult(id, {});
  }
  if (method === "tools/list") {
    return rpcResult(id, { tools });
  }
  if (method === "tools/call") {
    const result = await callTool(params?.name, params?.arguments ?? {});
    return rpcResult(id, result);
  }
  if (id == null) return null;
  return rpcError(id, -32601, `Method not found: ${method}`);
}
