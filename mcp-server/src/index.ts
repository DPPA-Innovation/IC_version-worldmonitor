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
      "Then register it in WORLDMONITOR_VALID_KEYS on your deployment.\n" +
      "Finally: export WORLDMONITOR_API_KEY=wm_<your_key>"
  );
  process.exit(1);
}

const UA = "worldmonitor-mcp-standalone/1.0";

// ---------------------------------------------------------------------------
// Category definitions
// ---------------------------------------------------------------------------
const TOOL_CATEGORIES: Record<string, string[]> = {
  geopolitics_and_conflict: [
    "get_conflict_events",
    "get_news_intelligence",
    "get_military_posture",
    "get_cyber_threats",
    "get_sanctions_data",
    "get_prediction_markets",
    "get_economic_data",
    "get_social_velocity",
    "get_country_risk",
    "get_country_brief",
    "get_world_brief",
    "analyze_situation",
    "generate_forecasts",
    "get_forecast_predictions",
    "get_positive_events",
  ],
  environment_and_disasters: [
    "get_natural_disasters",
    "get_climate_data",
    "get_radiation_data",
    "get_infrastructure_status",
  ],
  aviation_and_travel: [
    "get_aviation_status",
    "get_airspace",
    "search_flights",
    "search_flight_prices_by_date",
  ],
  markets_and_trade: [
    "get_market_data",
    "get_supply_chain_data",
    "get_maritime_activity",
    "get_commodity_geo",
  ],
  research: [
    "get_research_signals",
  ],
};

// ---------------------------------------------------------------------------
// Resolve which tool names to enable
// ---------------------------------------------------------------------------
function resolveEnabledTools(): Set<string> | null {
  // Priority 1: explicit tool list
  const toolsEnv = process.env.WORLDMONITOR_TOOLS?.trim();
  if (toolsEnv) {
    return new Set(toolsEnv.split(",").map((t) => t.trim()).filter(Boolean));
  }

  // Priority 2: category filter
  const catsEnv = process.env.WORLDMONITOR_CATEGORIES?.trim();
  if (catsEnv) {
    const cats = catsEnv.split(",").map((c) => c.trim()).filter(Boolean);
    const tools = new Set<string>();
    for (const cat of cats) {
      const group = TOOL_CATEGORIES[cat];
      if (!group) {
        console.error(
          `WARNING: Unknown category "${cat}". Available: ${Object.keys(TOOL_CATEGORIES).join(", ")}`
        );
        continue;
      }
      for (const t of group) tools.add(t);
    }
    return tools;
  }

  // No filter — all tools
  return null;
}

const enabledTools = resolveEnabledTools();

function isEnabled(name: string): boolean {
  return enabledTools === null || enabledTools.has(name);
}

// ---------------------------------------------------------------------------
// MCP proxy helper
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
  if (rpc.error)
    throw new Error(`MCP error ${rpc.error.code}: ${rpc.error.message}`);
  const text = rpc.result?.content?.[0]?.text;
  return text ? JSON.parse(text) : rpc.result;
}

function textResult(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
}

// ---------------------------------------------------------------------------
// MCP Server
// ---------------------------------------------------------------------------
const server = new McpServer({
  name: "worldmonitor",
  version: "1.0.0",
});

// ---------------------------------------------------------------------------
// Simple tools (no parameters)
// ---------------------------------------------------------------------------
const SIMPLE_TOOLS: { name: string; description: string }[] = [
  { name: "get_market_data", description: "Real-time equity quotes, commodity prices (including gold futures GC=F), crypto prices, forex FX rates (USD/EUR, USD/JPY etc.), sector performance, ETF flows, and Gulf market quotes." },
  { name: "get_conflict_events", description: "Active armed conflict events (UCDP, Iran), unrest events with geo-coordinates, and country risk scores worldwide." },
  { name: "get_aviation_status", description: "Airport delays, NOTAM airspace closures, and tracked military aircraft. Covers FAA delay data and active airspace restrictions." },
  { name: "get_news_intelligence", description: "AI-classified geopolitical threat news summaries, GDELT intelligence signals, cross-source signals, and security advisories." },
  { name: "get_natural_disasters", description: "Recent earthquakes (USGS), active wildfires (NASA FIRMS), and natural hazard events with magnitude, location, and threat severity." },
  { name: "get_military_posture", description: "Theater posture assessment and military risk scores. Aggregated military positioning and escalation signals across global theaters." },
  { name: "get_cyber_threats", description: "Active cyber threat intelligence: malware IOCs (URLhaus, Feodotracker), CISA known exploited vulnerabilities, and C2 infrastructure." },
  { name: "get_economic_data", description: "Macro economic indicators: Fed Funds rate (FRED), economic calendar, fuel prices, ECB FX rates, EU yield curve, earnings calendar, COT positioning." },
  { name: "get_prediction_markets", description: "Active Polymarket event contracts with current probabilities. Covers geopolitical, economic, and election prediction markets." },
  { name: "get_sanctions_data", description: "OFAC SDN sanctioned entities list and sanctions pressure scores by country. Useful for compliance screening and geopolitical pressure analysis." },
  { name: "get_climate_data", description: "Climate anomalies, NOAA atmospheric greenhouse gas monitoring (CO2 ppm, methane ppb, N2O ppb), weather alerts, and environmental events." },
  { name: "get_infrastructure_status", description: "Internet infrastructure health: Cloudflare Radar outages and service status for major cloud providers and internet services." },
  { name: "get_supply_chain_data", description: "Dry bulk shipping stress index, customs revenue flows, and COMTRADE bilateral trade data. Tracks global supply chain pressure." },
  { name: "get_positive_events", description: "Positive geopolitical events: diplomatic agreements, humanitarian aid, development milestones, and peace initiatives worldwide." },
  { name: "get_radiation_data", description: "Radiation observation levels from global monitoring stations. Flags anomalous readings that may indicate nuclear incidents." },
  { name: "get_research_signals", description: "Tech and research event signals: emerging technology events from curated research feeds." },
  { name: "get_forecast_predictions", description: "Pre-computed AI geopolitical and economic forecasts. Covers upcoming risk events and probability assessments." },
  { name: "get_social_velocity", description: "Reddit geopolitical social velocity: top posts from worldnews, geopolitics, and related subreddits with engagement scores and trend signals." },
];

for (const tool of SIMPLE_TOOLS) {
  if (!isEnabled(tool.name)) continue;
  server.tool(tool.name, tool.description, {}, async () => {
    const data = await callMcpTool(tool.name);
    return textResult(data);
  });
}

// ---------------------------------------------------------------------------
// Parameterized tools
// ---------------------------------------------------------------------------

if (isEnabled("get_world_brief")) {
  server.tool(
    "get_world_brief",
    "AI-generated world intelligence brief. Fetches the latest geopolitical headlines and produces an LLM-summarized brief.",
    { geo_context: z.string().optional().describe('Optional focus context (e.g. "Middle East tensions", "US-China trade war")') },
    async ({ geo_context }) => {
      const data = await callMcpTool("get_world_brief", {
        ...(geo_context ? { geo_context } : {}),
      });
      return textResult(data);
    }
  );
}

if (isEnabled("get_country_brief")) {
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
      return textResult(data);
    }
  );
}

if (isEnabled("get_country_risk")) {
  server.tool(
    "get_country_risk",
    'Structured risk intelligence for a specific country: Composite Instability Index (CII) score 0-100, component breakdown, travel advisory, and OFAC sanctions exposure.',
    {
      country_code: z.string().describe('ISO 3166-1 alpha-2 country code, e.g. "RU", "IR", "CN", "UA"'),
    },
    async ({ country_code }) => {
      const data = await callMcpTool("get_country_risk", { country_code });
      return textResult(data);
    }
  );
}

if (isEnabled("get_airspace")) {
  server.tool(
    "get_airspace",
    'Live ADS-B aircraft over a country. Returns civilian flights (OpenSky) and identified military aircraft.',
    {
      country_code: z.string().describe('ISO 3166-1 alpha-2 country code (e.g. "AE", "US", "GB", "JP")'),
      type: z.enum(["all", "civilian", "military"]).optional().describe("Filter: all (default), civilian only, or military only"),
    },
    async ({ country_code, type }) => {
      const data = await callMcpTool("get_airspace", {
        country_code,
        ...(type ? { type } : {}),
      });
      return textResult(data);
    }
  );
}

if (isEnabled("get_maritime_activity")) {
  server.tool(
    "get_maritime_activity",
    "Live vessel traffic and maritime disruptions for a country's waters. Returns AIS density zones, dark ship events, and chokepoint congestion.",
    {
      country_code: z.string().describe('ISO 3166-1 alpha-2 country code (e.g. "AE", "SA", "JP", "EG")'),
    },
    async ({ country_code }) => {
      const data = await callMcpTool("get_maritime_activity", { country_code });
      return textResult(data);
    }
  );
}

if (isEnabled("analyze_situation")) {
  server.tool(
    "analyze_situation",
    "AI geopolitical situation analysis. Provide a query and optional context; returns an LLM-powered analytical deduction with confidence and supporting signals.",
    {
      query: z.string().describe('The question or situation to analyze'),
      context: z.string().optional().describe("Optional additional geo-political context"),
      framework: z.string().optional().describe("Optional analytical framework (e.g. PMESII-PT, Porter's Five Forces)"),
    },
    async ({ query, context, framework }) => {
      const data = await callMcpTool("analyze_situation", {
        query,
        ...(context ? { context } : {}),
        ...(framework ? { framework } : {}),
      });
      return textResult(data);
    }
  );
}

if (isEnabled("generate_forecasts")) {
  server.tool(
    "generate_forecasts",
    "Generate live AI geopolitical and economic forecasts. Calls the forecasting model directly for fresh probability estimates.",
    {
      domain: z.string().optional().describe('Forecast domain: "geopolitical", "economic", "military", "climate", or empty for all'),
      region: z.string().optional().describe('Geographic region filter, e.g. "Middle East", "Europe", "Asia Pacific"'),
    },
    async ({ domain, region }) => {
      const data = await callMcpTool("generate_forecasts", {
        ...(domain ? { domain } : {}),
        ...(region ? { region } : {}),
      });
      return textResult(data);
    }
  );
}

if (isEnabled("search_flights")) {
  server.tool(
    "search_flights",
    "Search Google Flights for real-time flight options between two airports.",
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
      return textResult(data);
    }
  );
}

if (isEnabled("search_flight_prices_by_date")) {
  server.tool(
    "search_flight_prices_by_date",
    "Search Google Flights date-grid pricing across a date range. Returns cheapest prices for each departure date.",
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
      return textResult(data);
    }
  );
}

if (isEnabled("get_commodity_geo")) {
  server.tool(
    "get_commodity_geo",
    "Global mining sites with coordinates, operator, mineral type, and production status.",
    {
      mineral: z.string().optional().describe('Filter by mineral type (e.g. "Gold", "Copper", "Lithium")'),
      country: z.string().optional().describe('Filter by country name (e.g. "Australia", "Chile")'),
    },
    async ({ mineral, country }) => {
      const data = await callMcpTool("get_commodity_geo", {
        ...(mineral ? { mineral } : {}),
        ...(country ? { country } : {}),
      });
      return textResult(data);
    }
  );
}

// ---------------------------------------------------------------------------
// --list-tools flag: print enabled tools and exit (for verification)
// ---------------------------------------------------------------------------
if (process.argv.includes("--list-tools")) {
  const allNames = [
    ...SIMPLE_TOOLS.map((t) => t.name),
    "get_world_brief", "get_country_brief", "get_country_risk",
    "get_airspace", "get_maritime_activity", "analyze_situation",
    "generate_forecasts", "search_flights", "search_flight_prices_by_date",
    "get_commodity_geo",
  ];
  const enabled = allNames.filter(isEnabled);
  console.log(`Enabled tools (${enabled.length}/${allNames.length}):\n`);
  for (const name of enabled) console.log(`  - ${name}`);
  if (enabledTools !== null) {
    console.log(`\nFiltered by: ${process.env.WORLDMONITOR_CATEGORIES ? "WORLDMONITOR_CATEGORIES" : "WORLDMONITOR_TOOLS"}`);
  }
  console.log("\nAvailable categories:");
  for (const [cat, tools] of Object.entries(TOOL_CATEGORIES)) {
    console.log(`  ${cat} (${tools.length} tools)`);
  }
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Start server
// ---------------------------------------------------------------------------
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  const count = enabledTools ? enabledTools.size : "all";
  console.error(`World Monitor MCP server running on stdio (${count} tools enabled)`);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
