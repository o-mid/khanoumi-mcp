import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { callTool, tools } from "../src/server.js";
import { installFixtureFetch, payload, resetNetwork } from "./helpers.js";

describe("tools with recorded fixtures", () => {
  beforeEach(() => {
    resetNetwork();
    installFixtureFetch();
  });

  it("lists the five read-only tools", () => {
    assert.deepEqual(
      tools.map((tool) => tool.name).sort(),
      ["brand_profile", "product_details", "search_brands", "search_filters", "search_khanoumi"],
    );
    assert.ok(tools.every((tool) => tool.annotations?.readOnlyHint === true));
  });

  it("searches cream across brands", async () => {
    const cream = payload(await callTool("search_khanoumi", { query: "کرم", limit: 5 }));
    assert.equal(cream.products.length, 5);
    assert.ok(new Set(cream.products.map((item) => item.brand_slug)).size >= 2);
    assert.ok(cream.products.every((item) => item.price_toman > 0 && item.url.includes("/products/")));
  });

  it("keeps a Sheglam lipstick search on Sheglam", async () => {
    const sheglam = payload(await callTool("search_khanoumi", { query: "رژ", brand: "sheglam", limit: 5 }));
    assert.ok(sheglam.products.length >= 1);
    assert.ok(sheglam.products.every((item) => item.brand_slug === "sheglam"));
  });

  it("drops catalog hits that do not contain the query", async () => {
    const none = payload(await callTool("search_khanoumi", { query: "xyzzyplugh-not-a-product", limit: 5 }));
    assert.equal(none.products.length, 0);
  });

  it("returns cheapest in-stock Sheglam in price order", async () => {
    const cheap = payload(await callTool("search_khanoumi", { brand: "sheglam", in_stock: true, sort: "cheapest", limit: 4 }));
    const prices = cheap.products.map((item) => item.price_toman);
    assert.ok(prices.length >= 2);
    assert.ok(prices.every((n, i) => i === 0 || n >= prices[i - 1]));
  });

  it("honors the cream price window", async () => {
    const windowed = payload(
      await callTool("search_khanoumi", { query: "کرم", in_stock: true, min_price: 1000000, max_price: 2000000, limit: 5 }),
    );
    assert.ok(windowed.products.length >= 1);
    assert.ok(windowed.products.every((item) => item.in_stock && item.price_toman >= 1000000 && item.price_toman <= 2000000));
  });

  it("returns filters, category browse, brands, profile, and product details", async () => {
    const filters = payload(await callTool("search_filters", { query: "کرم" }));
    assert.ok(filters.categories.find((cat) => cat.key === "cat1Key:skincare"));
    assert.ok(filters.brands.some((brand) => brand.slug));

    const category = payload(await callTool("search_khanoumi", { category: "cat1Key:skincare", limit: 3 }));
    assert.ok(category.products.length >= 1);

    const brands = payload(await callTool("search_brands", { query: "sheglam", limit: 3 }));
    assert.ok(brands.brands.some((brand) => brand.slug === "sheglam"));

    const top = payload(await callTool("search_brands", { limit: 4 }));
    assert.ok(top.brands.length >= 1 && top.brands[0].slug);

    const profile = payload(await callTool("brand_profile", { slug: "sheglam", limit: 3 }));
    assert.equal(profile.slug, "sheglam");
    assert.ok(profile.products.every((item) => item.brand_slug === "sheglam"));

    const detail = payload(await callTool("product_details", { id: "sheglam-pout-lipstick-74940" }));
    assert.ok(detail.price_toman > 0);
    assert.ok(detail.url.includes("sheglam-pout-lipstick-74940"));
    assert.ok(Array.isArray(detail.variants) && detail.variants.length >= 1);
    assert.ok(detail.variants[0].price_toman > 0);
  });
});
