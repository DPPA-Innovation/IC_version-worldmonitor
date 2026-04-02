#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------
const API_BASE =
  process.env.WORLDMONITOR_API_BASE ?? "https://api.worldmonitor.app";
const API_KEY = process.env.WORLDMONITOR_API_KEY ?? "";

if (!API_KEY) {
  console.error(
    "ERROR: WORLDMONITOR_API_KEY environment variable is required.\n" +
      "Generate one with: openssl rand -hex 24 | sed 's/^/wm_/'\n" +
      "Then export WORLDMONITOR_API_KEY=wm_<your_key>"
  );
  process.exit(1);
}

const UA = "worldmonitor-mcp-standalone/1.0";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
async function wmFetch(
  path: string,
  opts: { method?: string; body?: unknown; timeoutMs?: number } = {}
): Promise<unknown> {
  const { method = "GET", body, timeoutMs = 15_000 } = opts;
  const headers: Record<string, string> = {
    "X-WorldMonitor-Key": API_KEY,
    "User-Agent": UA,
  };
  if (body) headers["Content-Type"] = "application/json";

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`World Monitor API error: HTTP ${res.status} ${text}`);
  }
  return res.json();
}

// Country bounding boxes for airspace / maritime lookups.
// This is a minimal subset — the edge function uses a full set from shared/country-bboxes.js.
// At runtime, airspace and maritime tools call the API which handles bbox resolution server-side.

// ---------------------------------------------------------------------------
// MCP Server Setup
// ---------------------------------------------------------------------------
const server = new McpServer({
  name: "worldmonitor",
  version: "1.0.0",
});

// ---------------------------------------------------------------------------
// Cache-read tools (Redis-backed data accessed via the MCP edge endpoint)
// These call the existing MCP endpoint's tools/call method to read cached data.
// ---------------------------------------------------------------------------

async function callMcpTool(
  toolName: string,
  args: Record<string, unknown> = {}
): Promise<unknown> {
  const body = {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: toolName, arguments: args },
  };
  const res = await fetch(`${API_BASE}/api/mcp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-WorldMonitor-Key": API_KEY,
      "User-Agent": UA,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`MCP endpoint error: HTTP ${res.status} ${text}`);
  }
  const rpc = (await res.json()) as {
    result?: { content?: { type: string; text: string }[] };
    error?: { code: number; message: string };
  };
  if (rpc.error) throw new Error(`MCP error ${rpc.error.code}: ${rpc.error.message}`);
  const text = rpc.result?.content?.[0]?.text;
  return text ? JSON.parse(text) : rpc.result;
}

// ---------------------------------------------------------------------------
// Tool: Market Data
// ---------------------------------------------------------------------------
server.tool(
  "get_market_data",
  "Real-time equity quotes, commodity prices (including gold futures GC=F), crypto prices, forex FX rates (USD/EUR, USD/JPY etc.), sector performance, ETF flows, and Gulf market quotes.",
  {},
  async () => {
    const data = await callMcpTool("get_market_data");
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Conflict Events
// ---------------------------------------------------------------------------
server.tool(
  "get_conflict_events",
  "Active armed conflict events (UCDP, Iran), unrest events with geo-coordinates, and country risk scores worldwide.",
  {},
  async () => {
    const data = await callMcpTool("get_conflict_events");
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Aviation Status
// ---------------------------------------------------------------------------
server.tool(
  "get_aviation_status",
  "Airport delays, NOTAM airspace closures, and tracked military aircraft. Covers FAA delay data and active airspace restrictions.",
  {},
  async () => {
    const data = await callMcpTool("get_aviation_status");
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: News Intelligence
// ---------------------------------------------------------------------------
server.tool(
  "get_news_intelligence",
  "AI-classified geopolitical threat news summaries, GDELT intelligence signals, cross-source signals, and security advisories.",
  {},
  async () => {
    const data = await callMcpTool("get_news_intelligence");
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Natural Disasters
// ---------------------------------------------------------------------------
server.tool(
  "get_natural_disasters",
  "Recent earthquakes (USGS), active wildfires (NASA FIRMS), and natural hazard events with magnitude, location, and threat severity.",
  {},
  async () => {
    const data = await callMcpTool("get_natural_disasters");
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Military Posture
// ---------------------------------------------------------------------------
server.tool(
  "get_military_posture",
  "Theater posture assessment and military risk scores. Aggregated military positioning and escalation signals across global theaters.",
  {},
  async () => {
    const data = await callMcpTool("get_military_posture");
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Cyber Threats
// ---------------------------------------------------------------------------
server.tool(
  "get_cyber_threats",
  "Active cyber threat intelligence: malware IOCs (URLhaus, Feodotracker), CISA known exploited vulnerabilities, and C2 infrastructure.",
  {},
  async () => {
    const data = await callMcpTool("get_cyber_threats");
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Economic Data
// ---------------------------------------------------------------------------
server.tool(
  "get_economic_data",
  "Macro economic indicators: Fed Funds rate (FRED), economic calendar, fuel prices, ECB FX rates, EU yield curve, earnings calendar, COT positioning.",
  {},
  async () => {
    const data = await callMcpTool("get_economic_data");
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Prediction Markets
// ---------------------------------------------------------------------------
server.tool(
  "get_prediction_markets",
  "Active Polymarket event contracts with current probabilities. Covers geopolitical, economic, and election prediction markets.",
  {},
  async () => {
    const data = await callMcpTool("get_prediction_markets");
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Sanctions Data
// ---------------------------------------------------------------------------
server.tool(
  "get_sanctions_data",
  "OFAC SDN sanctioned entities list and sanctions pressure scores by country. Useful for compliance screening and geopolitical pressure analysis.",
  {},
  async () => {
    const data = await callMcpTool("get_sanctions_data");
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Climate Data
// ---------------------------------------------------------------------------
server.tool(
  "get_climate_data",
  "Climate anomalies, NOAA atmospheric greenhouse gas monitoring (CO2 ppm, methane ppb, N2O ppb), weather alerts, and environmental events.",
  {},
  async () => {
    const data = await callMcpTool("get_climate_data");
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Infrastructure Status
// ---------------------------------------------------------------------------
server.tool(
  "get_infrastructure_status",
  "Internet infrastructure health: Cloudflare Radar outages and service status for major cloud providers and internet services.",
  {},
  async () => {
    const data = await callMcpTool("get_infrastructure_status");
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Supply Chain Data
// ---------------------------------------------------------------------------
server.tool(
  "get_supply_chain_data",
  "Dry bulk shipping stress index, customs revenue flows, and COMTRADE bilateral trade data. Tracks global supply chain pressure.",
  {},
  async () => {
    const data = await callMcpTool("get_supply_chain_data");
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Positive Events
// ---------------------------------------------------------------------------
server.tool(
  "get_positive_events",
  "Positive geopolitical events: diplomatic agreements, humanitarian aid, development milestones, and peace initiatives worldwide.",
  {},
  async () => {
    const data = await callMcpTool("get_positive_events");
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Radiation Data
// ---------------------------------------------------------------------------
server.tool(
  "get_radiation_data",
  "Radiation observation levels from global monitoring stations. Flags anomalous readings that may indicate nuclear incidents.",
  {},
  async () => {
    const data = await callMcpTool("get_radiation_data");
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Research Signals
// ---------------------------------------------------------------------------
server.tool(
  "get_research_signals",
  "Tech and research event signals: emerging technology events from curated research feeds.",
  {},
  async () => {
    const data = await callMcpTool("get_research_signals");
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Forecast Predictions (cached)
// ---------------------------------------------------------------------------
server.tool(
  "get_forecast_predictions",
  "Pre-computed AI geopolitical and economic forecasts. Covers upcoming risk events and probability assessments.",
  {},
  async () => {
    const data = await callMcpTool("get_forecast_predictions");
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Social Velocity
// ---------------------------------------------------------------------------
server.tool(
  "get_social_velocity",
  "Reddit geopolitical social velocity: top posts from worldnews, geopolitics, and related subreddits with engagement scores and trend signals.",
  {},
  async () => {
    const data = await callMcpTool("get_social_velocity");
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: World Brief (AI-generated)
// ---------------------------------------------------------------------------
server.tool(
  "get_world_brief",
  "AI-generated world intelligence brief. Fetches the latest geopolitical headlines and produces an LLM-summarized brief. Supply optional geo_context to focus on a region or topic.",
  { geo_context: z.string().optional().describe('Optional focus context (e.g. "Middle East tensions", "US-China trade war")') },
  async ({ geo_context }) => {
    const data = await callMcpTool("get_world_brief", {
      ...(geo_context ? { geo_context } : {}),
    });
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Country Brief (AI-generated)
// ---------------------------------------------------------------------------
server.tool(
  "get_country_brief",
  "AI-generated per-country intelligence brief. Produces an LLM-analyzed geopolitical and economic assessment for the given country.",
  {
    country_code: z.string().describe('ISO 3166-1 alpha-2 country code, e.g. "US", "DE", "CN", "IR"'),
    framework: z.string().optional().describe("Optional analytical framework (e.g. Ray Dalio debt cycle, PMESII-PT)"),
  },
  async ({ country_code, framework }) => {
    const data = await callMcpTool("get_country_brief", {
      country_code,
      ...(framework ? { framework } : {}),
    });
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Country Risk
// ---------------------------------------------------------------------------
server.tool(
  "get_country_risk",
  'Structured risk intelligence for a specific country: Composite Instability Index (CII) score 0-100, component breakdown, travel advisory, and OFAC sanctions exposure. Use for "how risky is X right now?"',
  {
    country_code: z.string().describe('ISO 3166-1 alpha-2 country code, e.g. "RU", "IR", "CN", "UA"'),
  },
  async ({ country_code }) => {
    const data = await callMcpTool("get_country_risk", { country_code });
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Airspace
// ---------------------------------------------------------------------------
server.tool(
  "get_airspace",
  'Live ADS-B aircraft over a country. Returns civilian flights (OpenSky) and identified military aircraft. Answers "how many planes are over the UAE?" or "are there military aircraft over Taiwan?"',
  {
    country_code: z.string().describe('ISO 3166-1 alpha-2 country code (e.g. "AE", "US", "GB", "JP")'),
    type: z.enum(["all", "civilian", "military"]).optional().describe("Filter: all (default), civilian only, or military only"),
  },
  async ({ country_code, type }) => {
    const data = await callMcpTool("get_airspace", {
      country_code,
      ...(type ? { type } : {}),
    });
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Maritime Activity
// ---------------------------------------------------------------------------
server.tool(
  "get_maritime_activity",
  "Live vessel traffic and maritime disruptions for a country's waters. Returns AIS density zones, dark ship events, and chokepoint congestion.",
  {
    country_code: z.string().describe('ISO 3166-1 alpha-2 country code (e.g. "AE", "SA", "JP", "EG")'),
  },
  async ({ country_code }) => {
    const data = await callMcpTool("get_maritime_activity", { country_code });
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Analyze Situation (AI)
// ---------------------------------------------------------------------------
server.tool(
  "analyze_situation",
  "AI geopolitical situation analysis. Provide a query and optional context; returns an LLM-powered analytical deduction with confidence and supporting signals.",
  {
    query: z.string().describe('The question or situation to analyze, e.g. "What are the implications of the Taiwan strait escalation for semiconductor supply chains?"'),
    context: z.string().optional().describe("Optional additional geo-political context"),
    framework: z.string().optional().describe("Optional analytical framework (e.g. PMESII-PT, Porter's Five Forces)"),
  },
  async ({ query, context, framework }) => {
    const data = await callMcpTool("analyze_situation", {
      query,
      ...(context ? { context } : {}),
      ...(framework ? { framework } : {}),
    });
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Generate Forecasts (live AI)
// ---------------------------------------------------------------------------
server.tool(
  "generate_forecasts",
  "Generate live AI geopolitical and economic forecasts. Calls the forecasting model directly for fresh probability estimates. Slower than get_forecast_predictions (cached).",
  {
    domain: z.string().optional().describe('Forecast domain: "geopolitical", "economic", "military", "climate", or empty for all'),
    region: z.string().optional().describe('Geographic region filter, e.g. "Middle East", "Europe", "Asia Pacific"'),
  },
  async ({ domain, region }) => {
    const data = await callMcpTool("generate_forecasts", {
      ...(domain ? { domain } : {}),
      ...(region ? { region } : {}),
    });
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Search Flights
// ---------------------------------------------------------------------------
server.tool(
  "search_flights",
  "Search Google Flights for real-time flight options between two airports. Returns available flights with prices, stops, airline, and segment details. Use IATA airport codes.",
  {
    origin: z.string().describe('IATA code for departure airport, e.g. "JFK"'),
    destination: z.string().describe('IATA code for arrival airport, e.g. "LHR"'),
    departure_date: z.string().describe("Departure date in YYYY-MM-DD format"),
    return_date: z.string().optional().describe("Return date in YYYY-MM-DD for round trips"),
    cabin_class: z.enum(["economy", "premium_economy", "business", "first"]).optional().describe("Cabin class (default economy)"),
    max_stops: z.string().optional().describe('"0" or "non_stop" for nonstop, "1" or "one_stop" for max one stop'),
    passengers: z.number().optional().describe("Number of passengers (1-9, default 1)"),
    sort_by: z.enum(["price", "duration", "departure", "arrival"]).optional().describe("Sort order"),
  },
  async (params) => {
    const data = await callMcpTool("search_flights", params);
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Search Flight Prices by Date
// ---------------------------------------------------------------------------
server.tool(
  "search_flight_prices_by_date",
  "Search Google Flights date-grid pricing across a date range. Returns cheapest prices for each departure date. Useful for finding the cheapest day to fly.",
  {
    origin: z.string().describe('IATA code for departure airport, e.g. "JFK"'),
    destination: z.string().describe('IATA code for arrival airport, e.g. "LHR"'),
    start_date: z.string().describe("Start of date range in YYYY-MM-DD"),
    end_date: z.string().describe("End of date range in YYYY-MM-DD"),
    is_round_trip: z.boolean().optional().describe("Search round-trip prices (default false)"),
    trip_duration: z.number().optional().describe("Trip duration in days (required when is_round_trip is true)"),
    cabin_class: z.enum(["economy", "premium_economy", "business", "first"]).optional(),
    passengers: z.number().optional().describe("Number of passengers (1-9, default 1)"),
    sort_by_price: z.boolean().optional().describe("Sort by price ascending (default false, sorts by date)"),
  },
  async (params) => {
    const data = await callMcpTool("search_flight_prices_by_date", params);
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Tool: Commodity Geo (mining sites)
// ---------------------------------------------------------------------------
server.tool(
  "get_commodity_geo",
  "Global mining sites with coordinates, operator, mineral type, and production status. Covers 71 major mines spanning gold, silver, copper, lithium, uranium, coal.",
  {
    mineral: z.string().optional().describe('Filter by mineral type (e.g. "Gold", "Copper", "Lithium")'),
    country: z.string().optional().describe('Filter by country name (e.g. "Australia", "Chile")'),
  },
  async ({ mineral, country }) => {
    const data = await callMcpTool("get_commodity_geo", {
      ...(mineral ? { mineral } : {}),
      ...(country ? { country } : {}),
    });
    return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
  }
);

// ---------------------------------------------------------------------------
// Start server
// ---------------------------------------------------------------------------
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("World Monitor MCP server running on stdio");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
