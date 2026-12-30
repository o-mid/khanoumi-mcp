const SITE = "https://www.khanoumi.com";
const API = `${SITE}/api/ntl/v1`;
const ALLOWED_HOST = "www.khanoumi.com";
const UA = "khanoumi-mcp/0.1 (+read-only catalog demo)";
const GAP_MS = 400;
const CACHE_MS = 3 * 60 * 1000;
const CACHE_MAX = 64;
const FETCH_TIMEOUT_MS = 15000;
const MAX_RESPONSE_BYTES = 1_000_000;

const SORTS = {
  relevance: "",
  popular: "MostVisited",
  cheapest: "Cheapest",
  expensive: "MostExpensive",
  newest: "Newest",
};

const cache = new Map();
let lastCall = 0;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toman(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function fold(value) {
  return String(value)
    .toLowerCase()
    .replace(/[يی]/g, "ی")
    .replace(/[كک]/g, "ک")
    .replace(/\u200c/g, " ");
}

export function plainText(value, max = 900) {
  const text = String(value || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&zwnj;/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#\d+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max).trim()}…` : text;
}

export function clearCache() {
  cache.clear();
  lastCall = 0;
}

function cacheGet(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.exp) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}

function cacheSet(key, value) {
  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }
  cache.set(key, { exp: Date.now() + CACHE_MS, value });
}

function api(path, params) {
  const url = new URL(`${API}${path}`);
  for (const [key, value] of Object.entries(params || {})) {
    if (value != null && value !== "") url.searchParams.set(key, String(value));
  }
  return url;
}

export function assertAllowedUrl(url) {
  let parsed;
  try {
    parsed = new URL(String(url));
  } catch {
    throw new Error("Blocked outbound URL");
  }
  if (parsed.protocol !== "https:" || parsed.hostname !== ALLOWED_HOST) {
    throw new Error("Blocked outbound host");
  }
  return parsed;
}

async function readBody(res) {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) {
    throw new Error("Upstream response too large");
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_RESPONSE_BYTES) {
    throw new Error("Upstream response too large");
  }
  return buf.toString("utf8");
}

function upstreamError(status, json, text) {
  const message = json?.errors?.[0]?.message || String(text || "").slice(0, 160);
  const err = new Error(`HTTP ${status}: ${message}`);
  err.status = status;
  err.code = json?.errors?.[0]?.code || null;
  return err;
}

async function getJson(url) {
  const parsed = assertAllowedUrl(url);
  const key = parsed.toString();
  const cached = cacheGet(key);
  if (cached) return cached;
  const wait = GAP_MS - (Date.now() - lastCall);
  if (wait > 0) await sleep(wait);
  lastCall = Date.now();
  const res = await fetch(key, {
    headers: { accept: "application/json", "user-agent": UA },
    redirect: "error",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const finalUrl = res.url ? assertAllowedUrl(res.url) : parsed;
  if (finalUrl.hostname !== ALLOWED_HOST) {
    throw new Error("Blocked outbound host");
  }
  const text = await readBody(res);
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  if (!res.ok || json?.isSuccess === false) {
    throw upstreamError(res.status, json, text);
  }
  cacheSet(key, json);
  return json;
}

function brandOf(brand) {
  if (!brand || typeof brand === "string") return { name: brand || null, slug: null };
  return {
    name: brand.nameFa || brand.nameEn || null,
    slug: brand.slug || null,
  };
}

export function card(item) {
  const brand = brandOf(item.brand);
  const price = toman(item.effectivePrice ?? item.salesPrice);
  const regular = toman(item.basePrice);
  return {
    id: item.slug,
    title: item.nameFa || item.nameEn || null,
    title_en: item.nameEn || null,
    brand: brand.name,
    brand_slug: brand.slug,
    price_toman: price,
    regular_price_toman: regular,
    on_sale: Number(item.discountPercent) > 0 || (price != null && regular != null && price < regular),
    in_stock: item.hasStock === true || (item.hasStock == null && item.isSalable === true),
    url: item.slug ? `${SITE}/products/${item.slug}` : null,
    image_url: item.imageUrl || item.mainImageUrl || null,
  };
}

function matchesQuery(item, query) {
  const tokens = fold(query).split(/\s+/).filter((token) => token.length >= 2);
  if (!tokens.length) return true;
  const brand = brandOf(item.brand);
  const hay = fold([item.nameFa, item.nameEn, brand.name, brand.slug].filter(Boolean).join(" "));
  return tokens.every((token) => hay.includes(token));
}

function matchesBrand(item, brand) {
  if (!brand) return true;
  const needle = fold(brand);
  const info = brandOf(item.brand);
  return [info.slug, info.name, item.brand?.nameEn].filter(Boolean).some((value) => fold(value) === needle);
}

export function sortParam(sort) {
  if (!sort) return "";
  const key = String(sort).toLowerCase();
  if (!(key in SORTS)) throw new Error(`Unknown sort: ${sort}`);
  return SORTS[key];
}

export async function searchProducts(opts) {
  const limit = opts.limit;
  const sort = sortParam(opts.sort);
  const url = api("/products", {
    page_number: opts.page || 1,
    page_size: Math.min(20, Math.max(limit, limit * 4)),
    query: opts.query,
    brand: opts.brand,
    cat: opts.category,
    has_stock: opts.inStock ? "true" : "",
    from_price: opts.minPrice,
    to_price: opts.maxPrice,
    sort,
  });
  const json = await getJson(url);
  const products = json?.data?.products;
  const items = products?.items;
  if (!Array.isArray(items)) throw new Error("Unexpected product list");
  const cards = items
    .filter((item) => matchesBrand(item, opts.brand) && matchesQuery(item, opts.query || ""))
    .map(card)
    .filter((item) => {
      if (opts.inStock && !item.in_stock) return false;
      if (opts.minPrice != null && (item.price_toman == null || item.price_toman < opts.minPrice)) return false;
      if (opts.maxPrice != null && (item.price_toman == null || item.price_toman > opts.maxPrice)) return false;
      return true;
    })
    .slice(0, limit);
  return {
    total_count: products.totalCount ?? null,
    page: products.pageNumber ?? opts.page ?? 1,
    products: cards,
  };
}

function facetCategories(nodes, out = []) {
  if (!Array.isArray(nodes)) return out;
  for (const node of nodes) {
    out.push({
      name: node.displayNameFa || node.displayNameEn || null,
      key: node.key || null,
      count: node.count ?? null,
    });
    if (out.length >= 12) return out;
    facetCategories(node.children, out);
    if (out.length >= 12) return out;
  }
  return out;
}

export async function searchFilters(query) {
  const json = await getJson(api("/products", { query, page_size: 1, page_number: 1 }));
  const data = json?.data;
  const price = data?.facets?.priceFacet;
  const brands = (data?.facets?.brandFacets || []).slice(0, 8).map((brand) => ({
    name: brand.displayNameFa || brand.displayNameEn || null,
    slug: brand.key || null,
    count: brand.count ?? null,
  }));
  return {
    query,
    total_count: data?.products?.totalCount ?? null,
    price_toman: price
      ? {
          min: Number.isFinite(Number(price.fromPrice)) ? Number(price.fromPrice) : null,
          max: Number.isFinite(Number(price.toPrice)) ? Number(price.toPrice) : null,
        }
      : null,
    categories: facetCategories(data?.facets?.categories),
    brands,
  };
}

export async function searchBrands(query, limit) {
  if (!query) {
    const json = await getJson(api("/layout/menu"));
    const brands = json?.data?.brand?.bestSellingBrands || [];
    return brands.slice(0, limit).map((brand) => ({
      name: brand.nameFa || brand.nameEn || null,
      name_en: brand.nameEn || null,
      slug: brand.slug || null,
      url: brand.slug ? `${SITE}/brands/${brand.slug}` : null,
    }));
  }
  const json = await getJson(api("/catalog/brands", { query, page_number: 1, page_size: limit }));
  const items = json?.data?.items;
  if (!Array.isArray(items)) throw new Error("Unexpected brand list");
  return items.slice(0, limit).map((brand) => ({
    name: brand.nameFa || brand.nameEn || null,
    name_en: brand.nameEn || null,
    slug: brand.slug || null,
    url: brand.slug ? `${SITE}/brands/${brand.slug}` : null,
  }));
}

export async function brandProfile(slug, limit) {
  let meta;
  try {
    meta = await getJson(api(`/catalog/brands/slug/${encodeURIComponent(slug)}`));
  } catch (err) {
    if (err.status === 404) throw new Error("Brand not found");
    throw err;
  }
  const brand = meta?.data;
  if (!brand?.slug) throw new Error("Brand not found");
  const products = await searchProducts({ query: "", brand: brand.slug, limit, page: 1 });
  return {
    name: brand.nameFa || brand.nameEn || null,
    name_en: brand.nameEn || null,
    slug: brand.slug,
    url: `${SITE}/brands/${brand.slug}`,
    description: plainText(brand.description, 700),
    products: products.products,
  };
}

function variantRow(variant) {
  return {
    id: variant.id || null,
    color: variant.color?.name || null,
    price_toman: toman(variant.salesPrice),
    regular_price_toman: toman(variant.basePrice),
    in_stock: variant.isSalable === true,
    weight: variant.weight?.value != null ? `${variant.weight.value} ${variant.weight.unit || ""}`.trim() : null,
  };
}

export async function productDetails(slug) {
  let json;
  try {
    json = await getJson(api(`/products/slug/${encodeURIComponent(slug)}`));
  } catch (err) {
    if (err.status === 404 || err.status === 500) throw new Error("Product not found");
    throw err;
  }
  const item = json?.data;
  if (!item?.slug) throw new Error("Product not found");
  const base = card(item);
  const variants = Array.isArray(item.variants) ? item.variants.slice(0, 12).map(variantRow) : [];
  return {
    ...base,
    rating: item.rate ?? null,
    rating_count: item.ratesCount ?? null,
    comments_count: item.commentsCount ?? null,
    description: plainText(item.descriptionHtmlFa || item.descriptionMarkdown, 1200),
    how_to_use: plainText(item.howToUseHtml || item.howToUseMarkdown, 600),
    variants,
  };
}

export const limits = {
  allowedHost: ALLOWED_HOST,
  fetchTimeoutMs: FETCH_TIMEOUT_MS,
  maxResponseBytes: MAX_RESPONSE_BYTES,
  cacheMax: CACHE_MAX,
  cacheMs: CACHE_MS,
  gapMs: GAP_MS,
};
