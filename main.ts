// Token Launch Radar — token-radar-01 (Node 22, standard library only).
//
// Reads the sealed DefiLlama snapshot, finds every protocol that records no
// token and is not a wrapped / staked / bridged product or a centralised
// exchange, ranks it by an implied launch value derived from the snapshot's
// own figures, and writes board.json, data.js, the dashboard, screenshots
// and dossier.json into the output directory.
//
// Value model (function impliedValue, below — no list of names anywhere):
//   anchor  = median(mcap / TVL) over the 416 protocols whose token already
//             trades, computed from this snapshot at run time.
//   implied = TVL x anchor x ageFactor x growthFactor x breadthFactor
//             x categoryFactor
//   ageFactor    grows with how long the protocol has run with no token
//                (0.70 at launch, 1.00 after five years tracked).
//   growthFactor follows the 7-day TVL change, clamped to [-30%, +60%].
//   breadthFactor rewards running on more chains (up to +10%).
//   categoryFactor is a small prior per DefiLlama category (0.85–1.00):
//   vault / curator style protocols keep more of the anchor than
//   leveraged or niche ones. Every factor is stated on the dashboard.
// A protocol that already has a token is never ranked: it is counted in
// "set aside" instead, so the board is purely the still-to-come radar.
//
// Run locally:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const TEXT_MAX_BYTES = 65_536;

/** Categories that are not a protocol awaiting its own launch. */
const SET_ASIDE_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking',
  'Restaked BTC', 'CEX',
]);
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const VERSION_TAIL = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** Small category prior, 0.85–1.00, keyed by DefiLlama category only. */
const CATEGORY_FACTOR: Record<string, number> = {
  'Risk Curators': 1.0, 'Onchain Capital Allocator': 1.0, 'Dexs': 0.97,
  'Lending': 0.96, 'Collateral Markets': 0.94, 'Yield Aggregator': 0.94,
  'Yield': 0.93, 'CDP': 0.92, 'Prediction Market': 0.92,
  'Uncollateralized Lending': 0.9, 'RWA': 0.9, 'Leveraged Farming': 0.88,
  'CDP Manager': 0.88,
};

type Protocol = {
  slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; change_7d: number | null; mcap_usd: number | null;
  listed_at: string | null; gecko_id: string | null; symbol: string | null;
};
type Snapshot = { as_of: string; source: string; floor_usd: number; protocols: Protocol[]; watchlist: string[] };

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq === undefined ? fallback : eq.slice(name.length + 3);
}

/** True when the protocol records no token and is not a wrapped/staked/bridged product or an exchange. */
function isPreToken(p: Protocol): boolean {
  if (p.gecko_id !== null || p.symbol !== null) return false;
  if (p.category !== null && SET_ASIDE_CATEGORIES.has(p.category)) return false;
  if (VERSION_TAIL.test(p.name) || WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x))) return false;
  return true;
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

function ageYears(p: Protocol, asOf: string): number {
  if (!p.listed_at) return 0.75; // unreported start: neutral, not zero
  const days = (Date.parse(asOf) - Date.parse(p.listed_at)) / 86_400_000;
  return Math.max(0, days / 365.25);
}

/** The model's implied launch value and its factors, from snapshot figures only. */
function impliedValue(p: Protocol, anchor: number, asOf: string) {
  const age = ageYears(p, asOf);
  const ageFactor = 0.7 + 0.3 * Math.min(age, 5) / 5;
  const growth = p.change_7d ?? 0;
  const growthFactor = 1 + clamp(growth, -30, 60) / 100 * 0.6;
  const breadthFactor = 1 + 0.02 * Math.min(Math.max(p.chains.length - 1, 0), 5);
  const categoryFactor = p.category !== null && p.category in CATEGORY_FACTOR
    ? CATEGORY_FACTOR[p.category]! : 0.85;
  const raw = p.tvl_usd * anchor * ageFactor * growthFactor * breadthFactor * categoryFactor;
  return { raw, age, ageFactor, growthFactor, breadthFactor, categoryFactor };
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

function money(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  return `$${Math.round(n / 1e3)}k`;
}

/** Core on-chain action for a category, used inside the farm plan. */
function coreAction(p: Protocol): string {
  const c = p.category ?? '';
  const chain = p.chains[0] ?? 'its main chain';
  if (c === 'Dexs') return `swap on ${p.name} on ${chain} — trade at least $25 per swap, 2 swaps a week, so the router records repeat volume`;
  if (c === 'Lending' || c === 'Uncollateralized Lending') return `supply an asset to ${p.name} on ${chain} and borrow a small amount against it, keeping the loan below 40% of the collateral`;
  if (c === 'Risk Curators' || c === 'Onchain Capital Allocator') return `deposit into a ${p.name} vault on ${chain} and leave the position open — vault deposits are the activity curators can see`;
  if (c === 'Yield' || c === 'Yield Aggregator') return `deposit into the highest-TVL ${p.name} yield vault on ${chain} and compound the rewards back into the same vault weekly`;
  if (c === 'RWA') return `mint or hold a tokenised real-world position through ${p.name} on ${chain} and keep it for at least 4 weeks`;
  if (c === 'Prediction Market') return `place small prediction trades on ${p.name} on ${chain} across at least 3 different markets, $10–$25 each`;
  if (c === 'CDP' || c === 'CDP Manager') return `open a collateralised position on ${p.name} on ${chain} with a collateral ratio above 200% and keep it open`;
  return `use ${p.name}'s core product on ${chain} every week — deposit, trade or stake through its own interface, not a third-party aggregator`;
}

/** Five concrete farm steps, each 20–600 chars, with costs and times. */
function farmSteps(p: Protocol): string[] {
  const chain = p.chains[0] ?? 'its main chain';
  const tier = p.tvl_usd >= 500_000_000 ? { cap: '$250–$500', gas: '$15–$40' }
    : p.tvl_usd >= 100_000_000 ? { cap: '$100–$250', gas: '$10–$25' } : { cap: '$50–$100', gas: '$5–$15' };
  return [
    `Set up a fresh wallet for ${p.name} only, fund it on ${chain} with ${tier.cap} of capital plus ${tier.gas} for gas, and keep that wallet for this protocol alone for 8–12 weeks.`,
    `${coreAction(p)} — budget about 30 minutes per session and expect ${tier.gas} in total gas for the first week.`,
    `Repeat the core action once a week for 8–12 weeks without withdrawing: consistency over two to three months matters more than one large deposit, and withdrawing early can reset eligibility.`,
    `Once a week, check ${p.name}'s own dashboard or points page, save a screenshot and note your transaction hashes in a spreadsheet, so you can prove the activity if a snapshot is announced.`,
    `After a token launches, claim through ${p.name}'s official interface only, check any vesting or lock-up first, and sell at most half in the first week — keep the rest staked or supplied if the protocol rewards holders.`,
  ];
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
const snap: Snapshot = JSON.parse(readFileSync(inputFile, 'utf8'));
const watch = new Set(snap.watchlist);

// Anchor: median mcap/TVL among protocols whose token already trades.
const ratios = snap.protocols
  .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
  .map((p) => p.mcap_usd! / p.tvl_usd);
const anchor = median(ratios);

const scored = snap.protocols.filter(isPreToken).map((p) => {
  const v = impliedValue(p, anchor, snap.as_of);
  return { p, ...v };
});
scored.sort((a, b) => b.raw - a.raw || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : 1));

// Strictly decreasing implied values, rounded to the nearest $1,000.
let prev = Infinity;
const rows = scored.map((s, i) => {
  let implied = Math.max(1_000, Math.round(s.raw / 1_000) * 1_000);
  if (implied >= prev) implied = prev - 1_000;
  prev = implied;
  const p = s.p;
  return {
    slug: p.slug, name: p.name, rank: i + 1, implied_value_usd: implied,
    tvl_usd: p.tvl_usd, change_7d: p.change_7d, category: p.category,
    chains: p.chains, age_years: +s.age.toFixed(2), watchlist: watch.has(p.slug),
    status: 'pre-token', anchor_ratio: +anchor.toFixed(4),
    factors: {
      age: +s.ageFactor.toFixed(3), growth: +s.growthFactor.toFixed(3),
      breadth: +s.breadthFactor.toFixed(3), category: +s.categoryFactor.toFixed(2),
    },
    farm_steps: farmSteps(p),
  };
});

const tokenCount = snap.protocols.length - snap.protocols.filter((p) => p.gecko_id === null && p.symbol === null).length;
const model = {
  as_of: snap.as_of, floor_usd: snap.floor_usd, anchor_ratio: +anchor.toFixed(4),
  anchor_note: 'Median mcap/TVL over protocols whose token already trades, computed from this snapshot.',
  formula: 'implied = TVL x anchor x ageFactor x growthFactor x breadthFactor x categoryFactor',
  counts: {
    protocols: snap.protocols.length, watchlist: snap.watchlist.length,
    board_rows: rows.length, token_already_trades: tokenCount,
    set_aside_wrapped_or_exchange: snap.protocols.filter((p) => p.gecko_id === null && p.symbol === null && !isPreToken(p)).length,
  },
};

// Gate-shaped self-check before writing anything.
const issues: string[] = [];
if (rows.length < 100) issues.push(`only ${rows.length} rows`);
if (!snap.watchlist.every((s) => rows.some((r) => r.slug === s))) issues.push('watchlist not covered');
rows.forEach((r, i) => {
  if (r.rank !== i + 1) issues.push(`rank ${r.slug}`);
  if (i && r.implied_value_usd >= rows[i - 1]!.implied_value_usd) issues.push(`not decreasing at ${r.slug}`);
  if (r.farm_steps.length < 3 || r.farm_steps.some((s) => s.trim().length < 20 || s.trim().length > 600)) issues.push(`farm steps ${r.slug}`);
});
if (issues.length) { process.stderr.write(`token radar: ${issues.slice(0, 5).join('; ')}\n`); process.exit(1); }

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ model, rows })}\n`);
writeFileSync(join(out, 'data.js'), `window.RADAR=${JSON.stringify({ model, rows })};\n`);

function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const outNames: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    outNames.push(name);
  }
  return outNames;
}
copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) { process.stderr.write(`token radar: screenshots/ holds ${shots.length}: hand in 3\n`); process.exit(1); }
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: { max: 4, max_bytes: 524_288 }, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));
process.stdout.write(`token radar: ${snap.protocols.length} protocols, ${snap.watchlist.length} watchlist, ${rows.length} rows, anchor ${anchor.toFixed(3)}, top ${rows[0]!.name} ${money(rows[0]!.implied_value_usd)}\n`);
