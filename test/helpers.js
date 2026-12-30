import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { clearCache } from "../src/khanoumi.js";

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), "fixtures");

const routes = [
  { match: (url) => url.pathname === "/api/ntl/v1/products" && url.searchParams.get("query") === "کرم" && url.searchParams.get("page_size") === "20" && !url.searchParams.get("has_stock") && !url.searchParams.get("from_price"), file: "products-cream-p20.json", status: 200 },
  { match: (url) => url.pathname === "/api/ntl/v1/products" && url.searchParams.get("query") === "کرم" && url.searchParams.get("page_size") === "1", file: "products-cream-filters.json", status: 200 },
  { match: (url) => url.pathname === "/api/ntl/v1/products" && url.searchParams.get("query") === "رژ" && url.searchParams.get("brand") === "sheglam", file: "products-sheglam-lipstick.json", status: 200 },
  { match: (url) => url.pathname === "/api/ntl/v1/products" && url.searchParams.get("query") === "xyzzyplugh-not-a-product", file: "products-nonsense.json", status: 200 },
  { match: (url) => url.pathname === "/api/ntl/v1/products" && url.searchParams.get("brand") === "sheglam" && url.searchParams.get("sort") === "Cheapest", file: "products-sheglam-cheap.json", status: 200 },
  { match: (url) => url.pathname === "/api/ntl/v1/products" && url.searchParams.get("query") === "کرم" && url.searchParams.get("from_price") === "1000000", file: "products-cream-window.json", status: 200 },
  { match: (url) => url.pathname === "/api/ntl/v1/products" && url.searchParams.get("cat") === "cat1Key:skincare", file: "products-skincare.json", status: 200 },
  { match: (url) => url.pathname === "/api/ntl/v1/products" && url.searchParams.get("brand") === "sheglam" && !url.searchParams.get("query") && !url.searchParams.get("sort"), file: "products-sheglam-profile.json", status: 200 },
  { match: (url) => url.pathname === "/api/ntl/v1/catalog/brands" && url.searchParams.get("query") === "sheglam", file: "brands-sheglam.json", status: 200 },
  { match: (url) => url.pathname === "/api/ntl/v1/layout/menu", file: "menu.json", status: 200 },
  { match: (url) => url.pathname === "/api/ntl/v1/catalog/brands/slug/sheglam", file: "brand-sheglam.json", status: 200 },
  { match: (url) => url.pathname === "/api/ntl/v1/catalog/brands/slug/not-a-real-brand-000", file: "brand-missing.json", status: 404 },
  { match: (url) => url.pathname === "/api/ntl/v1/products/slug/sheglam-pout-lipstick-74940", file: "product-sheglam.json", status: 200 },
  { match: (url) => url.pathname === "/api/ntl/v1/products/slug/not-a-real-slug-000", file: "product-missing.json", status: 500 },
];

export function loadFixture(name) {
  return readFileSync(join(fixturesDir, name), "utf8");
}

export function installFixtureFetch() {
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    calls.push({ url: url.toString(), init });
    if (url.hostname !== "www.khanoumi.com") {
      throw new Error(`unexpected host ${url.hostname}`);
    }
    const route = routes.find((entry) => entry.match(url));
    if (!route) {
      throw new Error(`no fixture for ${url.pathname}${url.search}`);
    }
    const body = loadFixture(route.file);
    return new Response(body, {
      status: route.status,
      headers: { "content-type": "application/json", "content-length": String(Buffer.byteLength(body)) },
    });
  };
  return calls;
}

export function payload(result) {
  return JSON.parse(result.content[0].text);
}

export function resetNetwork() {
  clearCache();
}
