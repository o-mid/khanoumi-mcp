import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { callTool } from "../src/server.js";
import { handle, parseMessage } from "../src/protocol.js";
import { installFixtureFetch, payload, resetNetwork } from "./helpers.js";

describe("input validation", () => {
  beforeEach(() => {
    resetNetwork();
    installFixtureFetch();
  });

  it("rejects a search with no query, brand, or category", async () => {
    const result = payload(await callTool("search_khanoumi", {}));
    assert.equal(result.error, "query, brand, or category is required");
  });

  it("rejects page 1.5 instead of forwarding it upstream", async () => {
    const calls = installFixtureFetch();
    const result = await callTool("search_khanoumi", { query: "کرم", page: 1.5, limit: 2 });
    assert.equal(result.isError, true);
    assert.match(payload(result).error, /page must be an integer/);
    assert.equal(calls.length, 0);
  });

  it("rejects limit 0 instead of substituting the default", async () => {
    const result = await callTool("search_khanoumi", { query: "کرم", limit: 0 });
    assert.equal(result.isError, true);
    assert.match(payload(result).error, /limit must be between 1 and 10/);
  });

  it("rejects a string in_stock flag", async () => {
    const result = await callTool("search_khanoumi", { query: "کرم", in_stock: "true", limit: 3 });
    assert.equal(result.isError, true);
    assert.match(payload(result).error, /in_stock must be a boolean/);
  });

  it("rejects min_price above max_price", async () => {
    const result = await callTool("search_khanoumi", { query: "کرم", min_price: 2000000, max_price: 1000000 });
    assert.equal(result.isError, true);
    assert.equal(payload(result).error, "min_price must be <= max_price");
  });

  it("rejects a query longer than 200 characters", async () => {
    const result = await callTool("search_khanoumi", { query: "a".repeat(201), limit: 1 });
    assert.equal(result.isError, true);
    assert.match(payload(result).error, /query must be at most 200 characters/);
  });

  it("rejects an unknown sort", async () => {
    const result = await callTool("search_khanoumi", { query: "کرم", sort: "banana" });
    assert.equal(result.isError, true);
    assert.equal(payload(result).error, "Unknown sort: banana");
  });

  it("maps a missing product to Product not found", async () => {
    const result = await callTool("product_details", { id: "not-a-real-slug-000" });
    assert.equal(result.isError, true);
    assert.equal(payload(result).error, "Product not found");
  });

  it("maps a missing brand to Brand not found", async () => {
    const result = await callTool("brand_profile", { slug: "not-a-real-brand-000" });
    assert.equal(result.isError, true);
    assert.equal(payload(result).error, "Brand not found");
  });
});

describe("json-rpc envelope", () => {
  it("rejects a null body as an invalid request", () => {
    const parsed = parseMessage("null");
    assert.equal(parsed.error.error.code, -32600);
  });

  it("rejects a batch array as an invalid request", () => {
    const parsed = parseMessage('[{"jsonrpc":"2.0","id":1,"method":"ping"}]');
    assert.equal(parsed.error.error.code, -32600);
  });

  it("returns a parse error for invalid JSON", () => {
    const parsed = parseMessage("{nope");
    assert.equal(parsed.error.error.code, -32700);
  });

  it("does not throw when handle receives null", async () => {
    const response = await handle(null);
    assert.equal(response.error.code, -32600);
  });
});
