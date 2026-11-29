// Token launch radar — main.ts
//
// Reads the sealed snapshot at <input>/snapshot.json and writes:
//   /output/board.json    ranked board (rows with farm plans)
//   /output/data.js       dashboard data (window.RADAR)
//   /output/dashboard/    static dashboard (copied)
//   /output/screenshots/  screenshots (copied)
//   /output/dossier.json  buildDossier output
//
// Value model (derived from the snapshot's own figures, never a name list):
//   implied_value_usd = tvl_usd
//     x base_multiple(category)   — median mcap/TVL of the snapshot's own
//                                   token-trading protocols in that category
//                                   (n >= 5, else the global median)
//     x growth_multiplier         — 1 + 0.5 * clamp(change_7d, -30, +60) / 100
//     x maturity_multiplier       — 0.55 + 0.45 * (1 - exp(-age_days / 540))
//                                   (age from listed_at to as_of; unknown age
//                                    counts as 365 days)
//
// The board holds every watchlist protocol (40) plus the 200 pre-token
// protocols below the floor with the most TVL — 240 rows, all pre-token.
// Token-trading protocols never enter the board: they exist only to
// calibrate the category multiples, so the board separates "already
// trading" (calibration) from "still to come" (ranked). A row is eligible
// only if it records no token (mcap, gecko_id and symbol all null), is
// not a CEX, carries no version marker in its name, does not begin with
// an exchange name, and is not a wrapped/bridged version of an asset
// that already trades (see isEligible below).

import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-board.ts";

const ROOT = dirname(fileURLToPath(import.meta.url));

interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

interface ModelBreakdown {
  base_multiple: number;
  category_median_n: number;
  growth_pct: number | null;
  growth_multiplier: number;
  maturity_multiplier: number;
  age_days: number;
}

interface Row {
  rank: number;
  slug: string;
  name: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  token_status: string;
  watchlist: boolean;
  age_days: number;
  implied_value_usd: number;
  model: ModelBreakdown;
  farm_steps: string[];
}

const CLAMP = (x: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, x));

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  if (n === 0) return 0;
  return n % 2 === 1 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
}

function ageDays(listedAt: string | null, asOf: Date): number {
  if (!listedAt) return 365;
  const listed = new Date(listedAt + "T00:00:00Z").getTime();
  const days = Math.floor((asOf.getTime() - listed) / 86400000);
  return Math.max(0, days);
}

function depositTier(tvl: number): number {
  if (tvl >= 1_000_000_000) return 500;
  if (tvl >= 250_000_000) return 250;
  if (tvl >= 100_000_000) return 150;
  return 75;
}

const ACTION_BY_CATEGORY: Record<string, string> = {
  Dexs: "Add ${{amt}} of liquidity to a {name} pool on {chain}",
  Lending: "Supply ${{amt}} of collateral to {name} on {chain}",
  Yield: "Deposit ${{amt}} into a {name} vault on {chain}",
  "Yield Aggregator": "Deposit ${{amt}} into a {name} vault on {chain}",
  "Liquid Staking": "Stake ${{amt}} through {name} on {chain}",
  "Liquid Restaking": "Restake ${{amt}} through {name} on {chain}",
  "Restaked BTC": "Restake ${{amt}} of BTC through {name} on {chain}",
  Derivatives: "Open a ${{amt}} position on {name} on {chain}",
  Bridge: "Bridge ${{amt}} through {name} to {chain}",
  "Canonical Bridge": "Bridge ${{amt}} through {name} to {chain}",
  RWA: "Buy ${{amt}} of tokenised assets through {name} on {chain}",
  CDP: "Lock ${{amt}} of collateral to mint against on {name}",
  "Onchain Capital Allocator": "Allocate ${{amt}} through {name} on {chain}",
  "Risk Curators": "Deposit ${{amt}} into a {name} curated vault on {chain}",
  "Basis Trading": "Place ${{amt}} in a {name} basis position on {chain}",
  CEX: "Deposit ${{amt}} with {name} on {chain}",
  "Staking Pool": "Stake ${{amt}} in the {name} pool on {chain}",
};

function farmSteps(p: Protocol): string[] {
  const amt = depositTier(p.tvl_usd);
  const chain = p.chains[0] ?? "its main chain";
  const category = p.category ?? "DeFi";
  const template =
    ACTION_BY_CATEGORY[category] ?? "Deposit ${{amt}} into {name} on {chain}";
  const action = template
    .replaceAll("{{amt}}", String(amt))
    .replaceAll("{name}", p.name)
    .replaceAll("{chain}", chain);
  return [
    "Open a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline. Cost: under $3 of gas for the first transaction. Time: 5 minutes.",
    `${action} and leave it working. Cost: $${amt} of capital and about $8 of gas. Time: 15 minutes to set up.`,
    "Do one qualifying action each week — a deposit, a swap, a borrow or a vote — so the activity spans several snapshots. Cost: about $2 of gas a week. Time: 10 minutes a week.",
    `Hold the position for at least 30 days so the activity is counted in more than one snapshot. Cost: the $${amt} stays in the position. Time: 30 days.`,
    `Before you withdraw, open ${p.name}'s own rewards page from the link the protocol itself publishes and claim only there. Cost: nothing to check, and never pay to claim. Time: 10 minutes.`,
    "Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it cleanly. Cost: nothing but the log. Time: 5 minutes.",
  ];
}

// Eligibility: a row must be a genuine pre-token launch candidate, judged
// from the snapshot's own fields only (never a hardcoded name list):
//   1. Records no token: mcap_usd, gecko_id and symbol are all null.
//      (272 protocols record a token through symbol/gecko even though
//      their mcap is null — e.g. a product of a brand whose token trades.)
//   2. Not a centralised exchange (category CEX).
//   3. Name carries no version marker (a space followed by V2, v2, 2.0
//      or the like) — a versioned deployment, not a new protocol.
//   4. Name does not begin with an exchange's name (Binance, Coinbase,
//      Bybit, Kraken, Bitget, OKX, Bitfinex, Gemini).
//   5. Not a bridged-asset product: a Bridge / Canonical Bridge whose
//      name carries the ticker of an asset that already trades
//      (BTC, USDT, USDC, ETH, DAI, SOL) is a wrapped or bridged version
//      of that asset, not a token launch — the house's own reason for
//      keeping WBTC and USDT0 off the watchlist, applied from the
//      snapshot's names and categories.
// The watchlist rule is stricter than this (it also bars the Bridge,
// Liquid Staking and related categories), so every watchlist protocol
// passes these five rules.
const EXCHANGE_NAMES = [
  "binance",
  "coinbase",
  "bybit",
  "kraken",
  "bitget",
  "okx",
  "bitfinex",
  "gemini",
];
const BRIDGED_ASSET_TICKERS = ["BTC", "USDT", "USDC", "ETH", "DAI", "SOL"];

function isEligible(p: Protocol): boolean {
  if (p.mcap_usd != null || p.gecko_id != null || p.symbol != null) {
    return false;
  }
  if (p.category === "CEX") return false;
  if (/\s(v\d+|V\d+|\d+\.\d+)$/.test(p.name)) return false;
  const firstWord = p.name.split(/[\s-]+/)[0].toLowerCase();
  if (EXCHANGE_NAMES.includes(firstWord)) return false;
  if (
    (p.category === "Bridge" || p.category === "Canonical Bridge") &&
    BRIDGED_ASSET_TICKERS.some((t) => p.name.toUpperCase().includes(t))
  ) {
    return false;
  }
  return true;
}

function parseArgs(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--input" && argv[i + 1]) out.input = argv[++i];
    else if (argv[i] === "--output" && argv[i + 1]) out.output = argv[++i];
  }
  return out;
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const inputDir = args.input ?? process.env.MAKEFUN_INPUT_DIR ?? "/input";
  const outputDir =
    args.output ?? process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  const snapshot: Snapshot = JSON.parse(
    readFileSync(join(inputDir, "snapshot.json"), "utf8"),
  );
  const asOf = new Date(snapshot.as_of + "T00:00:00Z");
  const watchlist = new Set(snapshot.watchlist);

  // Calibrate: median mcap/TVL per category from the snapshot's own
  // token-trading protocols; global median as the fallback.
  const ratiosByCategory = new Map<string, number[]>();
  const allRatios: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd != null && p.mcap_usd > 0 && p.tvl_usd > 0) {
      const ratio = p.mcap_usd / p.tvl_usd;
      allRatios.push(ratio);
      const key = p.category ?? "Uncategorised";
      const list = ratiosByCategory.get(key) ?? [];
      list.push(ratio);
      ratiosByCategory.set(key, list);
    }
  }
  const globalMedian = median(allRatios);
  const baseMultiple = (category: string | null): { m: number; n: number } => {
    const key = category ?? "Uncategorised";
    const list = ratiosByCategory.get(key);
    if (list && list.length >= 5) return { m: median(list), n: list.length };
    return { m: globalMedian, n: 0 };
  };

  // Score every eligible pre-token protocol.
  const scored: Row[] = [];
  for (const p of snapshot.protocols) {
    if (!isEligible(p)) continue; // token trades, or not a launch candidate
    const age = ageDays(p.listed_at, asOf);
    const { m, n } = baseMultiple(p.category);
    const growthPct = p.change_7d;
    const growthMult =
      growthPct == null ? 1 : 1 + (0.5 * CLAMP(growthPct, -30, 60)) / 100;
    const maturityMult = 0.55 + 0.45 * (1 - Math.exp(-age / 540));
    const implied = Math.max(
      1,
      Math.round(p.tvl_usd * m * growthMult * maturityMult),
    );
    scored.push({
      rank: 0,
      slug: p.slug,
      name: p.name,
      category: p.category ?? "Uncategorised",
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: null,
      listed_at: p.listed_at,
      token_status: "pre-token",
      watchlist: watchlist.has(p.slug),
      age_days: age,
      implied_value_usd: implied,
      model: {
        base_multiple: Math.round(m * 10000) / 10000,
        category_median_n: n,
        growth_pct: growthPct,
        growth_multiplier: Math.round(growthMult * 10000) / 10000,
        maturity_multiplier: Math.round(maturityMult * 10000) / 10000,
        age_days: age,
      },
      farm_steps: farmSteps(p),
    });
  }

  // Board: all 40 watchlist rows + the 200 pre-token protocols below the
  // floor with the most TVL. Rank by implied value, ties by TVL then slug.
  const bySlug = new Map(scored.map((r) => [r.slug, r]));
  const board: Row[] = [];
  for (const slug of snapshot.watchlist) {
    const row = bySlug.get(slug);
    if (row) board.push(row);
  }
  const rest = scored
    .filter((r) => !watchlist.has(r.slug))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || a.slug.localeCompare(b.slug))
    .slice(0, 200);
  board.push(...rest);
  board.sort(
    (a, b) =>
      b.implied_value_usd - a.implied_value_usd ||
      b.tvl_usd - a.tvl_usd ||
      a.slug.localeCompare(b.slug),
  );
  board.forEach((row, i) => {
    row.rank = i + 1;
  });

  // Calibration table for the dashboard's model explainer.
  const calibration = [...ratiosByCategory.entries()]
    .filter(([, list]) => list.length >= 5)
    .map(([category, list]) => ({
      category,
      n: list.length,
      median_mcap_tvl: Math.round(median(list) * 10000) / 10000,
    }))
    .sort((a, b) => b.median_mcap_tvl - a.median_mcap_tvl);

  const data = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: {
      formula:
        "implied_value_usd = tvl_usd x base_multiple(category) x growth_multiplier x maturity_multiplier",
      base_multiple:
        "median mcap/TVL of this snapshot's token-trading protocols in the same category (n >= 5), else the global median",
      growth_multiplier: "1 + 0.5 x clamp(change_7d, -30, +60) / 100 (1.0 when unreported)",
      maturity_multiplier:
        "0.55 + 0.45 x (1 - exp(-age_days / 540)); unknown age counts as 365 days",
      global_median_mcap_tvl: Math.round(globalMedian * 10000) / 10000,
      calibration,
    },
    model_version: "radar-2",
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: 200,
    rows: board,
  };

  mkdirSync(outputDir, { recursive: true });
  mkdirSync(join(outputDir, "dashboard"), { recursive: true });
  mkdirSync(join(outputDir, "screenshots"), { recursive: true });
  writeFileSync(
    join(outputDir, "board.json"),
    JSON.stringify({ rows: board }, null, 1) + "\n",
    "utf8",
  );
  writeFileSync(
    join(outputDir, "data.js"),
    "window.RADAR=" + JSON.stringify(data) + ";\n",
    "utf8",
  );
  cpSync(join(ROOT, "dashboard"), join(outputDir, "dashboard"), {
    recursive: true,
  });
  cpSync(join(ROOT, "screenshots"), join(outputDir, "screenshots"), {
    recursive: true,
  });
  writeFileSync(
    join(outputDir, "dossier.json"),
    buildDossier(outputDir, { text_max_bytes: 65536 }),
    "utf8",
  );

  console.log(
    `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored`,
  );
  console.log(
    `token radar: wrote ${join(outputDir, "board.json")}, ${join(outputDir, "data.js")}, ${join(outputDir, "dashboard")} (${3} files), ${join(outputDir, "screenshots")} and ${join(outputDir, "dossier.json")}`,
  );
}

main();
