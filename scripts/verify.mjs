const base = process.env.KHANOUMI_MCP_URL || "http://127.0.0.1:8794";
let id = 0;

async function rpc(method, params) {
  const res = await fetch(`${base}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
  });
  const raw = await res.text();
  const line = raw.replace(/^data:\s*/, "").trim();
  const msg = JSON.parse(line);
  if (msg.error) throw new Error(msg.error.message);
  return msg.result;
}

function payload(result) {
  const text = result?.content?.[0]?.text;
  return JSON.parse(text);
}

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

const listed = await rpc("tools/list");
const names = listed.tools.map((tool) => tool.name).sort();
assert(
  JSON.stringify(names) ===
    JSON.stringify(["brand_profile", "product_details", "search_brands", "search_filters", "search_khanoumi"]),
  `tools ${names.join(",")}`,
);

const cream = payload(await rpc("tools/call", { name: "search_khanoumi", arguments: { query: "کرم", limit: 5 } }));
assert(cream.products.length >= 3, "cream search short");
assert(new Set(cream.products.map((item) => item.brand_slug)).size >= 2, "cream should span brands");
assert(cream.products.every((item) => item.price_toman > 0 && item.url.includes("/products/")), "cream cards");

const sheglam = payload(
  await rpc("tools/call", {
    name: "search_khanoumi",
    arguments: { query: "رژ", brand: "sheglam", limit: 5 },
  }),
);
assert(sheglam.products.length >= 1, "sheglam lipstick empty");
assert(sheglam.products.every((item) => item.brand_slug === "sheglam"), "brand leak");

const none = payload(
  await rpc("tools/call", { name: "search_khanoumi", arguments: { query: "xyzzyplugh-not-a-product", limit: 5 } }),
);
assert(none.products.length === 0, "nonsense query returned products");

const cheap = payload(
  await rpc("tools/call", {
    name: "search_khanoumi",
    arguments: { brand: "sheglam", in_stock: true, sort: "cheapest", limit: 4 },
  }),
);
const prices = cheap.products.map((item) => item.price_toman);
assert(prices.length >= 2 && prices.every((n, i) => i === 0 || n >= prices[i - 1]), `not sorted ${prices}`);

const windowed = payload(
  await rpc("tools/call", {
    name: "search_khanoumi",
    arguments: { query: "کرم", in_stock: true, min_price: 1000000, max_price: 2000000, limit: 5 },
  }),
);
assert(
  windowed.products.length >= 1 &&
    windowed.products.every((item) => item.in_stock && item.price_toman >= 1000000 && item.price_toman <= 2000000),
  "price window",
);

const filters = payload(await rpc("tools/call", { name: "search_filters", arguments: { query: "کرم" } }));
const skin = filters.categories.find((cat) => cat.key === "cat1Key:skincare");
assert(skin, "missing skincare key");
assert(filters.brands.some((brand) => brand.slug), "brand facets");

const category = payload(
  await rpc("tools/call", {
    name: "search_khanoumi",
    arguments: { category: "cat1Key:skincare", limit: 3 },
  }),
);
assert(category.products.length >= 1, "category browse empty");

const brands = payload(await rpc("tools/call", { name: "search_brands", arguments: { query: "sheglam", limit: 3 } }));
assert(brands.brands.some((brand) => brand.slug === "sheglam"), "brand search");

const top = payload(await rpc("tools/call", { name: "search_brands", arguments: { limit: 4 } }));
assert(top.brands.length >= 1 && top.brands[0].slug, "top brands");

const profile = payload(await rpc("tools/call", { name: "brand_profile", arguments: { slug: "sheglam", limit: 3 } }));
assert(profile.slug === "sheglam" && profile.products.every((item) => item.brand_slug === "sheglam"), "profile");

const sample = sheglam.products[0];
const detail = payload(await rpc("tools/call", { name: "product_details", arguments: { id: sample.id } }));
assert(detail.price_toman > 0 && detail.url.includes(sample.id), "detail price");
assert(Array.isArray(detail.variants) && detail.variants.length >= 1, "variants");
assert(detail.variants[0].price_toman > 0, "variant price");

const missing = payload(
  await rpc("tools/call", { name: "product_details", arguments: { id: "not-a-real-slug-000" } }),
);
assert(missing.error, "bad slug should error");

const badSort = payload(
  await rpc("tools/call", { name: "search_khanoumi", arguments: { query: "کرم", sort: "banana" } }),
);
assert(badSort.error, "bad sort should error");

console.log("ok", {
  cream: cream.products.length,
  sheglam: sheglam.products.length,
  cheapest: prices,
  category: category.products[0]?.title,
  detail: { price: detail.price_toman, rating: detail.rating, colors: detail.variants.length },
});
