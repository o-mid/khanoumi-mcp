import {
  brandProfile,
  productDetails,
  searchBrands,
  searchFilters,
  searchProducts,
} from "./khanoumi.js";

const sorts = ["relevance", "popular", "cheapest", "expensive", "newest"];
const MAX_TEXT = 200;

export const tools = [
  {
    name: "search_khanoumi",
    description:
      "Search the Khanoumi catalog. Prices are in Toman. Filter with brand slug, category key from search_filters, price, stock, and sort.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", maxLength: MAX_TEXT, description: "Product words. Optional when brand or category is set." },
        brand: { type: "string", maxLength: MAX_TEXT, description: "Brand slug, for example sheglam." },
        category: { type: "string", maxLength: MAX_TEXT, description: "Category key from search_filters, for example cat1Key:skincare." },
        min_price: { type: "integer", minimum: 0 },
        max_price: { type: "integer", minimum: 0 },
        in_stock: { type: "boolean" },
        sort: { type: "string", enum: sorts },
        page: { type: "integer", minimum: 1 },
        limit: { type: "integer", minimum: 1, maximum: 10 },
      },
      anyOf: [{ required: ["query"] }, { required: ["brand"] }, { required: ["category"] }],
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "search_filters",
    description: "Categories, brands, and the Toman price span for a query. Use a category key in search_khanoumi.",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string", minLength: 1, maxLength: MAX_TEXT } },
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
        query: { type: "string", maxLength: MAX_TEXT },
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
        slug: { type: "string", minLength: 1, maxLength: MAX_TEXT },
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
      properties: { id: { type: "string", minLength: 1, maxLength: MAX_TEXT, description: "Product slug from search." } },
      required: ["id"],
    },
    annotations: { readOnlyHint: true },
  },
];

function textResult(data, isError = false) {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }], isError };
}

function asObject(args) {
  if (args == null) return {};
  if (typeof args !== "object" || Array.isArray(args)) {
    throw new Error("arguments must be an object");
  }
  return args;
}

function optionalString(args, key) {
  if (!(key in args) || args[key] == null) return "";
  if (typeof args[key] !== "string") throw new Error(`${key} must be a string`);
  const value = args[key].trim();
  if (value.length > MAX_TEXT) throw new Error(`${key} must be at most ${MAX_TEXT} characters`);
  return value;
}

function requiredString(args, key) {
  const value = optionalString(args, key);
  if (!value) throw new Error(`${key} is required`);
  return value;
}

function optionalInt(args, key, { min, max, fallback }) {
  if (!(key in args) || args[key] == null || args[key] === "") return fallback;
  if (typeof args[key] !== "number" || !Number.isInteger(args[key])) {
    throw new Error(`${key} must be an integer`);
  }
  if (args[key] < min || (max != null && args[key] > max)) {
    throw new Error(max == null ? `${key} must be >= ${min}` : `${key} must be between ${min} and ${max}`);
  }
  return args[key];
}

function optionalBool(args, key) {
  if (!(key in args) || args[key] == null) return false;
  if (typeof args[key] !== "boolean") throw new Error(`${key} must be a boolean`);
  return args[key];
}

function optionalSort(args) {
  if (!("sort" in args) || args.sort == null || args.sort === "") return undefined;
  if (typeof args.sort !== "string") throw new Error("sort must be a string");
  if (!sorts.includes(args.sort)) throw new Error(`Unknown sort: ${args.sort}`);
  return args.sort;
}

export async function callTool(name, args = {}) {
  try {
    const input = asObject(args);
    if (name === "search_khanoumi") {
      const query = optionalString(input, "query");
      const brand = optionalString(input, "brand");
      const category = optionalString(input, "category");
      if (!query && !brand && !category) {
        return textResult({ error: "query, brand, or category is required" }, true);
      }
      const minPrice = optionalInt(input, "min_price", { min: 0, fallback: null });
      const maxPrice = optionalInt(input, "max_price", { min: 0, fallback: null });
      if (minPrice != null && maxPrice != null && minPrice > maxPrice) {
        return textResult({ error: "min_price must be <= max_price" }, true);
      }
      const result = await searchProducts({
        query,
        brand,
        category,
        inStock: optionalBool(input, "in_stock"),
        minPrice,
        maxPrice,
        sort: optionalSort(input),
        page: optionalInt(input, "page", { min: 1, fallback: 1 }),
        limit: optionalInt(input, "limit", { min: 1, max: 10, fallback: 5 }),
      });
      return textResult(result);
    }
    if (name === "search_filters") {
      return textResult(await searchFilters(requiredString(input, "query")));
    }
    if (name === "search_brands") {
      return textResult({
        brands: await searchBrands(optionalString(input, "query"), optionalInt(input, "limit", { min: 1, max: 10, fallback: 8 })),
      });
    }
    if (name === "brand_profile") {
      return textResult(
        await brandProfile(requiredString(input, "slug"), optionalInt(input, "limit", { min: 1, max: 8, fallback: 4 })),
      );
    }
    if (name === "product_details") {
      return textResult(await productDetails(requiredString(input, "id")));
    }
    return textResult({ error: `Unknown tool: ${name}` }, true);
  } catch (err) {
    return textResult({ error: err.message }, true);
  }
}
