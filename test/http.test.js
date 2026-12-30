import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { installFixtureFetch, resetNetwork } from "./helpers.js";

const port = 8791;
let child;

async function waitForHealth() {
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`);
      if (res.ok) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  throw new Error("server did not start");
}

async function rpc(body, headers = {}) {
  const res = await fetch(`http://127.0.0.1:${port}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  const text = await res.text();
  return { res, text, json: text ? JSON.parse(text) : null };
}

describe("http transport", () => {
  before(async () => {
    child = spawn(process.execPath, ["src/index.js", "--http", String(port)], {
      cwd: new URL("..", import.meta.url).pathname,
      stdio: ["ignore", "ignore", "pipe"],
    });
    await waitForHealth();
  });

  after(async () => {
    if (!child) return;
    child.kill("SIGTERM");
    await once(child, "exit").catch(() => {});
  });

  it("returns health", async () => {
    const res = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, name: "khanoumi-mcp", version: "0.1.0" });
  });

  it("lists tools as JSON when the client asks for JSON", async () => {
    const { res, json } = await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /application\/json/);
    assert.equal(json.result.tools.length, 5);
  });

  it("keeps serving after a null JSON body", async () => {
    const crashed = await rpc("null");
    assert.equal(crashed.res.status, 400);
    assert.equal(crashed.json.error.code, -32600);
    const health = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(health.status, 200);
  });

  it("returns 202 for a notification", async () => {
    const res = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
    });
    assert.equal(res.status, 202);
    assert.equal(await res.text(), "");
  });

  it("returns 405 for GET /mcp", async () => {
    const res = await fetch(`http://127.0.0.1:${port}/mcp`);
    assert.equal(res.status, 405);
  });

  it("returns 413 for a body over 1 MB and stays up", async () => {
    const pad = "a".repeat(1_000_010);
    const res = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: `{"jsonrpc":"2.0","id":1,"method":"ping","pad":"${pad}"}`,
    });
    assert.equal(res.status, 413);
    const health = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(health.status, 200);
  });
});

describe("outbound limits", () => {
  it("refuses a non-Khanoumi URL", async () => {
    const { assertAllowedUrl } = await import("../src/khanoumi.js");
    assert.throws(() => assertAllowedUrl("https://example.com/api"), /Blocked outbound host/);
    assert.throws(() => assertAllowedUrl("http://www.khanoumi.com/api/ntl/v1/products"), /Blocked outbound host/);
    assert.equal(assertAllowedUrl("https://www.khanoumi.com/api/ntl/v1/products").hostname, "www.khanoumi.com");
  });

  it("caps an oversized upstream body", async () => {
    resetNetwork();
    globalThis.fetch = async () =>
      new Response("x".repeat(1_000_001), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    const { searchFilters } = await import("../src/khanoumi.js");
    await assert.rejects(() => searchFilters("کرم"), /Upstream response too large/);
  });
});
