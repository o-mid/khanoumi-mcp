#!/usr/bin/env node
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { handle, parseMessage, rpcError, SERVER } from "./protocol.js";

const MAX_BODY_BYTES = 1_000_000;
const REQUEST_TIMEOUT_MS = 30_000;
const HEADERS_TIMEOUT_MS = 10_000;

function startStdio() {
  let buf = Buffer.alloc(0);
  process.stdin.on("data", (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      const headerEnd = buf.indexOf("\r\n\r\n");
      if (headerEnd === -1) {
        const lineEnd = buf.indexOf("\n");
        if (lineEnd === -1) return;
        const line = buf.slice(0, lineEnd).toString("utf8").trim();
        buf = buf.slice(lineEnd + 1);
        if (!line.startsWith("{") && !line.startsWith("[") && line !== "null" && line !== "true" && line !== "false" && !/^-?\d/.test(line) && !line.startsWith('"')) {
          continue;
        }
        void dispatch(line);
        continue;
      }
      const header = buf.slice(0, headerEnd).toString("utf8");
      const match = /content-length:\s*(\d+)/i.exec(header);
      if (!match) {
        buf = buf.slice(headerEnd + 4);
        continue;
      }
      const len = Number(match[1]);
      if (!Number.isFinite(len) || len > MAX_BODY_BYTES) {
        buf = Buffer.alloc(0);
        writeStdio(rpcError(null, -32600, "Request too large"));
        return;
      }
      const start = headerEnd + 4;
      if (buf.length < start + len) return;
      const body = buf.slice(start, start + len).toString("utf8");
      buf = buf.slice(start + len);
      void dispatch(body);
    }
  });
}

function writeStdio(response) {
  if (!response) return;
  const payload = Buffer.from(JSON.stringify(response), "utf8");
  process.stdout.write(`Content-Length: ${payload.length}\r\n\r\n`);
  process.stdout.write(payload);
}

async function dispatch(body) {
  const parsed = parseMessage(body);
  if (parsed.error) {
    writeStdio(parsed.error);
    return;
  }
  try {
    const response = await handle(parsed.msg);
    writeStdio(response);
  } catch (err) {
    writeStdio(rpcError(parsed.msg?.id, -32603, err.message || "Internal error"));
  }
}

function wantsJson(req) {
  const accept = String(req.headers.accept || "");
  return accept.includes("application/json") && !accept.includes("text/event-stream");
}

function sendRpc(req, res, status, payload) {
  const body = JSON.stringify(payload);
  if (wantsJson(req)) {
    res.writeHead(status, {
      "content-type": "application/json",
      "access-control-allow-origin": "*",
    });
    res.end(body);
    return;
  }
  res.writeHead(status, {
    "content-type": "text/event-stream",
    "access-control-allow-origin": "*",
    "cache-control": "no-cache",
  });
  res.end(`data: ${body}\n\n`);
}

function startHttp(port) {
  const server = createServer(async (req, res) => {
    try {
      const path = (req.url || "").split("?")[0];
      if (req.method === "GET" && path === "/health") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true, ...SERVER }));
        return;
      }
      if (req.method === "OPTIONS" && path === "/mcp") {
        res.writeHead(204, {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "POST, OPTIONS",
          "access-control-allow-headers": "content-type, accept",
        });
        res.end();
        return;
      }
      if (path === "/mcp" && req.method !== "POST") {
        res.writeHead(405, { "content-type": "application/json", allow: "POST, OPTIONS" });
        res.end(JSON.stringify({ error: "method not allowed" }));
        return;
      }
      if (req.method !== "POST" || path !== "/mcp") {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "not found" }));
        return;
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) {
          res.writeHead(413, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "body too large" }));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      }
      const parsed = parseMessage(Buffer.concat(chunks).toString("utf8"));
      if (parsed.error) {
        sendRpc(req, res, 400, parsed.error);
        return;
      }
      const response = await handle(parsed.msg);
      if (!response) {
        res.writeHead(202, { "access-control-allow-origin": "*" });
        res.end();
        return;
      }
      sendRpc(req, res, 200, response);
    } catch (err) {
      if (!res.headersSent) {
        sendRpc(req, res, 500, rpcError(null, -32603, err.message || "Internal error"));
      }
    }
  });
  server.requestTimeout = REQUEST_TIMEOUT_MS;
  server.headersTimeout = HEADERS_TIMEOUT_MS;
  server.listen(port, "0.0.0.0", () => {
    process.stderr.write(`khanoumi-mcp listening on http://0.0.0.0:${port}/mcp\n`);
  });
  return server;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const httpFlag = process.argv.indexOf("--http");
  if (httpFlag !== -1) {
    const port = Number(process.argv[httpFlag + 1] || process.env.PORT) || 8787;
    startHttp(port);
  } else {
    startStdio();
  }
}

export { startHttp, startStdio, MAX_BODY_BYTES, REQUEST_TIMEOUT_MS, HEADERS_TIMEOUT_MS };
