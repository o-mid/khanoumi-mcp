# Khanoumi MCP

Read-only MCP server for the [Khanoumi](https://www.khanoumi.com/) catalog. A client can search products, narrow by brand, category, price, and stock, and open a product with the current Toman price, rating, and colors.

No API key. Nothing is written back to the shop. This project is not affiliated with Khanoumi.

The framework version of this idea lives in [mcp-connector-kit](https://github.com/o-mid/mcp-connector-kit).

## Quickstart

Node.js 18 or newer. This repo has no package dependencies.

```bash
git clone https://github.com/o-mid/khanoumi-mcp.git
cd khanoumi-mcp
npm start
```

`npm start` listens on `PORT` (default 8787). These commands were run against that process:

```bash
curl -sS http://127.0.0.1:8787/health
# {"ok":true,"name":"khanoumi-mcp","version":"0.1.0"}

curl -sS -X POST http://127.0.0.1:8787/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

That list call returned the five tools below. A follow-up `search_khanoumi` call with `query` `کرم` and `limit` 2 returned two product cards.

Stdio clients can launch `node src/index.js` with no `--http` flag. `examples/mcp.json` is that stdio config.

```bash
npm test
```

`npm test` replays recorded Khanoumi responses from `test/fixtures`. It does not call the shop.

A public HTTP deployment answered `GET https://khanoumi-mcp-production.up.railway.app/health` with `{"ok":true,"name":"khanoumi-mcp","version":"0.1.0"}` while this README was written. That host is a separate deploy of earlier code. Run this repo locally to get the checks described here.

## Tools

| Tool | What it returns |
|---|---|
| `search_khanoumi` | Product cards: title, brand, Toman price, stock, link |
| `search_filters` | Category keys, brand slugs, and the price span for a query |
| `search_brands` | Best-selling brands, or brands matching a name |
| `brand_profile` | One brand and a few of its products |
| `product_details` | Price, stock, rating, short description, and each color with its own price |

`search_khanoumi` needs `query`, `brand`, or `category`. Other fields: `brand` (slug, for example `sheglam`), `category` (a key from `search_filters`, for example `cat1Key:skincare`), `min_price`, `max_price`, `in_stock`, `sort` (`relevance`, `popular`, `cheapest`, `expensive`, `newest`), `page` (integer ≥ 1), and `limit` (integer 1–10).

A brand filter is applied again on the result, so a Sheglam search stays Sheglam. Query tokens of two or more characters have to appear in the product or brand name.

## Data path

![How a question reaches Khanoumi](assets/how-it-works.png)

Nothing is stored as a product database. Each uncached call reads Khanoumi's public catalog at `https://www.khanoumi.com`. A successful response is kept in memory for 3 minutes, up to 64 entries. After that, the next call reads Khanoumi again. Prices and stock change on Khanoumi's side whenever they change there.

Uncached calls are spaced 400ms apart. Each outbound request times out after 15 seconds and is refused if the URL is not `https://www.khanoumi.com`. Redirects are not followed. The product link is the place to confirm a price.

## Known limits

- HTTP accepts `POST /mcp` and `OPTIONS /mcp`. `GET /mcp` returns 405. There is no server-sent event stream for server-initiated messages.
- JSON-RPC batches are rejected. A JSON `null` body is an invalid request; it used to crash the HTTP process.
- Request bodies and upstream responses are capped at 1,000,000 bytes. HTTP requests time out after 30 seconds; headers after 10 seconds.
- String arguments are capped at 200 characters. `page`, `limit`, and prices must be integers. `in_stock` must be a boolean.
- Khanoumi currently answers an unknown product slug with HTTP 500. This server maps that, and a 404, to `Product not found`. A real Khanoumi outage on that path can look the same.
- There is no cart, checkout, wishlist, or order tool. Review text is not included. The product page includes the rating and how many comments it shows.
- `scripts/verify.mjs` is a live check against a running server and the shop. CI runs `npm test` only.
