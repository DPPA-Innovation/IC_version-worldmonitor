# World Monitor MCP Server

Standalone [Model Context Protocol](https://modelcontextprotocol.io/) server that exposes all World Monitor API endpoints as MCP tools. Use it with Claude Desktop, Claude Code, Cursor, or any MCP-compatible client.

## Prerequisites

- Node.js 18+
- A World Monitor PRO API key

Generate a key:

```bash
openssl rand -hex 24 | sed 's/^/wm_/'
```

Add it to the `WORLDMONITOR_VALID_KEYS` environment variable on your World Monitor deployment, then use it below.

## Install and Build

```bash
cd mcp-server
npm install
npm run build
```

## Configuration

| Environment Variable | Required | Default | Description |
|---|---|---|---|
| `WORLDMONITOR_API_KEY` | Yes | — | Your World Monitor PRO API key (`wm_...`) |
| `WORLDMONITOR_API_BASE` | No | `https://api.worldmonitor.app` | API base URL (override for self-hosted) |

## Usage with Claude Desktop

Add this to your Claude Desktop config (`~/Library/Application Support/Claude/claude_desktop_config.json` on macOS):

```json
{
  "mcpServers": {
    "worldmonitor": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-server/dist/index.js"],
      "env": {
        "WORLDMONITOR_API_KEY": "wm_your_key_here"
      }
    }
  }
}
```

## Usage with Claude Code

```bash
claude mcp add worldmonitor -- node /absolute/path/to/mcp-server/dist/index.js
```

Set the env var in your shell before running Claude Code:

```bash
export WORLDMONITOR_API_KEY=wm_your_key_here
```

## Usage with Cursor

Add to `.cursor/mcp.json` in your project:

```json
{
  "mcpServers": {
    "worldmonitor": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-server/dist/index.js"],
      "env": {
        "WORLDMONITOR_API_KEY": "wm_your_key_here"
      }
    }
  }
}
```

## Development

Run directly without building:

```bash
WORLDMONITOR_API_KEY=wm_your_key npm run dev
```

## Available Tools (28)

### Cache-read tools (instant, Redis-backed)

| Tool | Description |
|---|---|
| `get_market_data` | Equity, commodity, crypto, forex quotes, sector performance, ETF flows |
| `get_conflict_events` | Armed conflict events (UCDP), unrest events, country risk scores |
| `get_aviation_status` | Airport delays, NOTAMs, military aircraft tracking |
| `get_news_intelligence` | AI-classified geopolitical news, GDELT signals, security advisories |
| `get_natural_disasters` | Earthquakes (USGS), wildfires (NASA FIRMS), natural hazards |
| `get_military_posture` | Theater posture assessment and military risk scores |
| `get_cyber_threats` | Malware IOCs, CISA vulnerabilities, C2 infrastructure |
| `get_economic_data` | FRED indicators, economic calendar, fuel prices, ECB FX, yield curves |
| `get_prediction_markets` | Polymarket event contracts with probabilities |
| `get_sanctions_data` | OFAC SDN entities, sanctions pressure scores |
| `get_climate_data` | Climate anomalies, CO2/methane monitoring, weather alerts |
| `get_infrastructure_status` | Cloudflare Radar outages, cloud provider status |
| `get_supply_chain_data` | Shipping stress index, customs revenue, trade data |
| `get_positive_events` | Diplomatic agreements, humanitarian aid, peace initiatives |
| `get_radiation_data` | Global radiation monitoring station observations |
| `get_research_signals` | Emerging technology event signals |
| `get_forecast_predictions` | Pre-computed AI geopolitical/economic forecasts |
| `get_social_velocity` | Reddit geopolitical social velocity and trend signals |

### AI-powered tools (LLM-generated, slower)

| Tool | Description |
|---|---|
| `get_world_brief` | AI-generated world intelligence brief |
| `get_country_brief` | AI-generated per-country intelligence assessment |
| `analyze_situation` | AI geopolitical situation analysis with analytical frameworks |
| `generate_forecasts` | Live AI forecast generation (fresh, not cached) |

### Computed tools (live API queries)

| Tool | Description |
|---|---|
| `get_country_risk` | Composite Instability Index (CII) score 0-100 for a country |
| `get_airspace` | Live ADS-B aircraft over a country (civilian + military) |
| `get_maritime_activity` | Vessel traffic, dark ships, chokepoint congestion |
| `search_flights` | Google Flights search with prices and details |
| `search_flight_prices_by_date` | Date-grid pricing for cheapest flight days |
| `get_commodity_geo` | Global mining sites with coordinates and production data |

## Rate Limits

The World Monitor MCP endpoint enforces 60 requests per minute per API key.

## License

AGPL-3.0-only
