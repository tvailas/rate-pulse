/* Daily update for Canada Rate Pulse. Run with Node 20+: node scripts/update.mjs
   Pulls Bank of Canada and Statistics Canada data, writes data/latest.json,
   appends today's odds and Rate Lean Index to data/history.json, and scores any decision that has just happened. */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
createRequire(import.meta.url)(join(root, 'engine.js'));
const RP = globalThis.RP;
const DAY = RP.DAY, iso = t => new Date(t).toISOString().slice(0, 10);
const P = { amount: 500000, amort: 25, fspread: 1.45, disc: 0.45, vol: 0.18, tp: 0.3, payType: 'adjust', breakProb: 0, breakYear: 3, ird: 'posted' };

const latestPath = join(root, 'data/latest.json'), histPath = join(root, 'data/history.json');
const previous = existsSync(latestPath) ? JSON.parse(readFileSync(latestPath, 'utf8')) : null;

const L = await RP.fetchLatest(process.env.FIXTURE ? { fetch: (await import(process.env.FIXTURE)).default } : {});
for (const k of ['unemp', 'employ', 'wages', 'gdp', 'energy']) if (!L.macro[k] && previous?.macro?.[k]) { L.macro[k] = previous.macro[k]; console.warn('kept saved', k); }
L.updated = new Date().toISOString();
writeFileSync(latestPath, JSON.stringify(L));

const D = RP.adapt(L);
const H = existsSync(histPath) ? JSON.parse(readFileSync(histPath, 'utf8')) : { backtest: [], daily: [] };

/* today's entry */
const M = RP.marketPath(D, P), O = RP.nextOdds(M), S = RP.simulate(M, P, 500), Lb = RP.lab(M, S, P, D);
const today = iso(M.t0);
H.daily = H.daily.filter(r => r[0] !== today);
/* On a decision day the market has already reacted but the new rate only takes effect tomorrow, so skip it. */
if (!RP.MEET.some(m => iso(m.t) === today)) H.daily.push([today, Math.round(O.hike * 100), Math.round(O.cut * 100), Lb.index]);
H.daily.sort((a, b) => a[0] < b[0] ? -1 : 1);
H.daily = H.daily.filter(r => RP.T(r[0]) > M.t0 - 400 * DAY);

/* score decisions that have happened and are not yet in the record */
const done = new Set(H.backtest.map(r => r.date));
for (const m of RP.MEET) {
  const d = iso(m.t);
  if (m.est || done.has(d) || m.t < RP.T('2022-01-01') || m.t + DAY > M.t0) continue;
  const prior = D.daily.filter(r => r.t < m.t); if (prior.length < 30) continue;
  const Mm = RP.marketPath(Object.assign({}, D, { basisOverride: null }), P, prior[prior.length - 1].t), o = RP.nextOdds(Mm);
  H.backtest.push({ date: d, expected: +o.E.toFixed(3), before: Mm.p0, actual: RP.policyAt(D, m.t + DAY), hike: Math.round(o.hike * 100), hold: Math.round(o.hold * 100), cut: Math.round(o.cut * 100) });
  console.log('scored decision', d);
}
H.backtest.sort((a, b) => a.date < b.date ? -1 : 1);
writeFileSync(histPath, JSON.stringify(H));
console.log(`${today}: hike ${Math.round(O.hike * 100)}% cut ${Math.round(O.cut * 100)}% index ${Lb.index}`);
