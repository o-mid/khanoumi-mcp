# Khanoumi MCP

Read-only MCP server for the [Khanoumi](https://www.khanoumi.com/) catalog. An agent can search products, narrow by brand, category, price, and stock, and open a product page with the current Toman price, rating, and colors.

No API key. Nothing is written back to the shop. This project is not affiliated with Khanoumi.

## Use it

The server is already running. Add this URL in your agent.

```
https://khanoumi-mcp-production.up.railway.app/mcp
```

`GET https://khanoumi-mcp-production.up.railway.app/health` returns the version.

### Cursor

Open Cursor Settings, then MCP, and add a new server. Or put this in `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "khanoumi": {
      "url": "https://khanoumi-mcp-production.up.railway.app/mcp"
    }
  }
}
```

### Claude

On claude.ai or Claude Desktop: Customize, then Connectors, then Add custom connector. Paste the URL. Leave OAuth empty.

In Claude Code:

```bash
claude mcp add --transport http khanoumi https://khanoumi-mcp-production.up.railway.app/mcp
```

### ChatGPT

Open Settings, then Apps (or Connectors). Turn on Developer mode under Advanced. Create a connector, name it Khanoumi, paste the URL, and choose no authentication. Enable that connector in a new chat before you ask.

### Run it yourself

Node.js 18 or newer. No dependencies.

```bash
npm start
```

That listens on `PORT` (default 8787). Clients post JSON-RPC to `/mcp`.

```json
{
  "mcpServers": {
    "khanoumi": {
      "command": "node",
      "args": ["src/index.js"]
    }
  }
}
```

## Tools

| Tool | What it returns |
|---|---|
| `search_khanoumi` | Product cards: title, brand, Toman price, stock, link |
| `search_filters` | Category keys, brand slugs, and the price span for a query |
| `search_brands` | Best-selling brands, or brands matching a name |
| `brand_profile` | One brand and a few of its products |
| `product_details` | Price, stock, rating, short description, and each color with its own price |

`search_khanoumi` accepts `query`, `brand` (slug, for example `sheglam`), `category` (a key from `search_filters`, for example `cat1Key:skincare`), `min_price`, `max_price`, `in_stock`, `sort` (`relevance`, `popular`, `cheapest`, `expensive`, `newest`), `page`, and `limit` (1–10).

A brand filter is applied again on the result, so a Sheglam search stays Sheglam. A query has to appear in the product or brand name.

## How fresh the data is

![How a question reaches Khanoumi](assets/how-it-works.png)

Nothing is stored as a product database. Each call reads Khanoumi's public catalog. A response is kept in memory for 3 minutes so a follow-up question does not hit Khanoumi again immediately. After that, the next call reads Khanoumi again. Prices and stock change on Khanoumi's side whenever they change there.

Calls are spaced 400ms apart. The product link is the place to confirm a price. There is no cart, checkout, wishlist, or order tool. Review text is not included. The product page includes the rating and how many comments it shows.
