import {
  brandProfile,
  productDetails,
  searchBrands,
  searchFilters,
  searchProducts,
} from "./khanoumi.js";

const sorts = ["relevance", "popular", "cheapest", "expensive", "newest"];

export const tools = [
  {
    name: "search_khanoumi",
    description:
      "Search the Khanoumi catalog. Prices are in Toman. Filter with brand slug, category key from search_filters, price, stock, and sort.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Product words. Optional when brand or category is set." },
        brand: { type: "string", description: "Brand slug, for example sheglam." },
        category: { type: "string", description: "Category key from search_filters, for example cat1Key:skincare." },
        min_price: { type: "integer" },
        max_price: { type: "integer" },
        in_stock: { type: "boolean" },
        sort: { type: "string", enum: sorts },
        page: { type: "integer", minimum: 1 },
        limit: { type: "integer", minimum: 1, maximum: 10 },
      },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "search_filters",
    description: "Categories, brands, and the Toman price span for a query. Use a category key in search_khanoumi.",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"],
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "search_brands",
    description: "Best-selling brands, or brands matching a name. Returns the slug to pass as brand.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        limit: { type: "integer", minimum: 1, maximum: 10 },
      },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "brand_profile",
    description: "One brand: short description and a few products.",
    inputSchema: {
      type: "object",
      properties: {
        slug: { type: "string" },
        limit: { type: "integer", minimum: 1, maximum: 8 },
      },
      required: ["slug"],
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "product_details",
    description: "One product: price, stock, rating, description, and each color with its own price.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "Product slug from search." } },
      required: ["id"],
    },
    annotations: { readOnlyHint: true },
  },
];

function textResult(data, isError = false) {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }], isError };
}

function limitOf(value, fallback, max) {
  return Math.min(max, Math.max(1, Number(value) || fallback));
}

function money(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export async function callTool(name, args = {}) {
  try {
    if (name === "search_khanoumi") {
      const query = String(args.query ?? "").trim();
      const brand = String(args.brand ?? "").trim();
      const category = String(args.category ?? "").trim();
      if (!query && !brand && !category) {
        return textResult({ error: "query, brand, or category is required" }, true);
      }
      const result = await searchProducts({
        query,
        brand,
        category,
        inStock: args.in_stock === true,
        minPrice: money(args.min_price),
        maxPrice: money(args.max_price),
        sort: args.sort,
        page: Math.max(1, Number(args.page) || 1),
        limit: limitOf(args.limit, 5, 10),
      });
      return textResult(result);
    }
    if (name === "search_filters") {
      const query = String(args.query ?? "").trim();
      if (!query) return textResult({ error: "query is required" }, true);
      return textResult(await searchFilters(query));
    }
    if (name === "search_brands") {
      return textResult({
        brands: await searchBrands(String(args.query ?? "").trim(), limitOf(args.limit, 8, 10)),
      });
    }
    if (name === "brand_profile") {
      const slug = String(args.slug ?? "").trim();
      if (!slug) return textResult({ error: "slug is required" }, true);
      return textResult(await brandProfile(slug, limitOf(args.limit, 4, 8)));
    }
    if (name === "product_details") {
      const id = String(args.id ?? "").trim();
      if (!id) return textResult({ error: "id is required" }, true);
      return textResult(await productDetails(id));
    }
    return textResult({ error: `Unknown tool: ${name}` }, true);
  } catch (err) {
    return textResult({ error: err.message }, true);
  }
}
