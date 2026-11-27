/* Canada Rate Pulse engine: shared by the web page, the daily update job and the backtest. Plain script, sets globalThis.RP. */
(function (G) {
  const DAY = 864e5;
  const T = s => { const p = s.split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2] || 1); };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

  /* Bank of Canada fixed announcement dates. Update FUTURE each summer when the Bank publishes the next year. */
  const PAST = ['2022-01-26','2022-03-02','2022-04-13','2022-06-01','2022-07-13','2022-09-07','2022-10-26','2022-12-07',
    '2023-01-25','2023-03-08','2023-04-12','2023-06-07','2023-07-12','2023-09-06','2023-10-25','2023-12-06',
    '2024-01-24','2024-03-06','2024-04-10','2024-06-05','2024-07-24','2024-09-04','2024-10-23','2024-12-11',
    '2025-01-29','2025-03-12','2025-04-16','2025-06-04','2025-07-30','2025-09-17','2025-10-29','2025-12-10',
    '2026-01-28','2026-03-18','2026-04-29','2026-06-10','2026-07-15','2026-09-02','2026-10-28'];
  const FUTURE = ['2026-12-09','2027-01-27','2027-03-03','2027-04-28','2027-06-02','2027-07-21','2027-09-08','2027-10-27','2027-12-08'];
  const MPR = new Set(['2027-01-27','2027-04-28','2027-07-21','2027-10-27'].map(T));
  const MEET = PAST.concat(FUTURE).map(s => ({ t: T(s), est: false }));
  for (let t = MEET[MEET.length - 1].t + 46 * DAY; t < T('2033-01-01'); t += 46 * DAY) MEET.push({ t, est: true });
  const lastConfirmed = T(FUTURE[FUTURE.length - 1]);

  function policyAt(D, t) { let r = D.policy[0][1]; for (const [d, v] of D.policy) { if (d <= t) r = v; else break; } return r; }
  function rowAt(rows, t) { let b = rows[0]; for (const r of rows) { if (r.t <= t) b = r; else break; } return b; }

  /* Market-implied path: solve post-meeting policy rates so expected overnight averages match bill and bond yields. */
  function marketPath(D, P, asOf) {
    const rows = asOf == null ? D.daily : D.daily.filter(r => r.t <= asOf);
    const last = rows[rows.length - 1], t0 = last.t, p0 = policyAt(D, t0);
    const diffs = [];
    for (const r of rows) { if (r.t + 45 * DAY > t0 || r.t < t0 - 730 * DAY) continue; const a = policyAt(D, r.t); if (policyAt(D, r.t + 45 * DAY) !== a) continue; diffs.push(r.tb1 - a); }
    const basis = asOf == null && D.basisOverride != null ? D.basisOverride : clamp(diffs.length > 4 ? median(diffs) : -0.05, -0.25, 0.15);
    const tail = rows.slice(-5), av = k => tail.reduce((s, r) => s + r[k], 0) / tail.length;
    const ten = [[30, av('tb1') - basis], [91, av('tb3') - basis], [182, av('tb6') - basis], [365, av('tb12') - basis], [730, av('y2') - basis - P.tp * 0.35], [1826, av('y5') - basis - P.tp]];
    const meets = MEET.filter(m => m.t > t0);
    const eff = meets.map(m => Math.round((m.t - t0) / DAY) + 1);
    const steps = [[0, p0]];
    const integ = to => { let s = 0; for (let i = 0; i < steps.length; i++) { const a = steps[i][0], b = i + 1 < steps.length ? Math.min(steps[i + 1][0], to) : to; if (b > a) s += steps[i][1] * (b - a); } return s; };
    let used = 0;
    for (const [Td, e] of ten) {
      const nm = eff.slice(used).filter(d => d < Td); if (!nm.length) continue;
      /* A tenor that only sees a few days after its first new meeting says almost nothing about that meeting: let the next tenor solve it. */
      if (Td - nm[0] < 14 && Td < 1826) continue;
      const L = steps[steps.length - 1][1], n = nm.length, known = integ(nm[0]);
      let A = 0, C = 0;
      nm.forEach((d, j) => { const end = j + 1 < n ? nm[j + 1] : Td, seg = end - d, w = (j + 1) / n; A += seg * w; C += seg * L * (1 - w); });
      const x = clamp((e * Td - known - C) / A, 0.25, 9);
      nm.forEach((d, j) => steps.push([d, L + (x - L) * (j + 1) / n]));
      used += n;
    }
    const rateAt = d => { let r = p0; for (const [sd, v] of steps) { if (sd <= d) r = v; else break; } return r; };
    return { t0, p0, basis, meets, eff, exp: eff.map(rateAt), rateAt, last, y: { y2: av('y2'), y3: av('y3'), y5: av('y5') } };
  }

  function twoPoint(E) { const lo = Math.floor(E / 0.25 + 1e-9) * 0.25, w = (E - lo) / 0.25; const m = new Map(); m.set(+lo.toFixed(2), 1 - w); if (w > 1e-6) m.set(+(lo + 0.25).toFixed(2), w); return m; }
  function nextOdds(M) { const dist = twoPoint(M.exp[0]); let cut = 0, hold = 0, hike = 0; dist.forEach((p, l) => { if (l > M.p0 + 1e-6) hike += p; else if (l < M.p0 - 1e-6) cut += p; else hold += p; }); return { cut, hold, hike, E: M.exp[0], dist, t: M.meets[0].t }; }

  function rng(seed) { let s = seed; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function simulate(M, P, N) {
    N = N || 2500; const Mo = 60, r = rng(20261126), L = Mo + 1;
    let spare = null; const g = () => { if (spare != null) { const s = spare; spare = null; return s; } let u = 0; while (!u) u = r(); const v = r(), R = Math.sqrt(-2 * Math.log(u)); spare = R * Math.sin(2 * Math.PI * v); return R * Math.cos(2 * Math.PI * v); };
    const mean = []; for (let m = 0; m <= Mo; m++) mean.push(M.rateAt(Math.round(m * 30.44)));
    const paths = new Float32Array(N * L);
    for (let i = 0; i < N; i++) { let z = 0; for (let m = 0; m <= Mo; m++) { if (m > 0) z = 0.985 * z + P.vol * Math.min(1, 0.3 + m / 12) * g(); paths[i * L + m] = m === 0 ? M.p0 : Math.max(0.25, Math.round((mean[m] + z) / 0.25) * 0.25); } }
    const q = []; for (let m = 0; m <= Mo; m++) { const col = new Float32Array(N); for (let i = 0; i < N; i++) col[i] = paths[i * L + m]; col.sort(); q.push([0.1, 0.25, 0.5, 0.75, 0.9].map(p => col[Math.floor(p * (N - 1))])); }
    return { N, Mo, L, paths, mean, q };
  }

  /* Mortgage math, Canadian semi-annual compounding. */
  const mcache = new Map();
  const mrate = a => { const k = Math.round(a * 1e4); let v = mcache.get(k); if (v === undefined) { v = Math.pow(1 + a / 200, 1 / 6) - 1; mcache.set(k, v); } return v; };
  const pmt = (i, n, B) => i <= 0 ? B / n : B * i / (1 - Math.pow(1 + i, -n));

  /* Runs one option over 60 months. rate(m) gives the annual rate for month m; resetAt lists months where payment is recalculated. */
  function runOption(P, rate, mode, breakM) {
    const n0 = P.amort * 12; let B = P.amount, interest = 0, toBreak = 0, balBreak = 0, pay = pmt(mrate(rate(0)), n0, B), maxPay = pay, trig = false;
    for (let m = 0; m < 60; m++) {
      if (m === breakM) { toBreak = interest; balBreak = B; }
      const i = mrate(rate(m));
      if (mode === 'adjust' || (mode && mode.resets && mode.resets.includes(m))) pay = pmt(i, n0 - m, B);
      const it = B * i; interest += it;
      if (it >= pay) trig = true;
      B -= pay - it; if (pay > maxPay) maxPay = pay;
    }
    if (breakM >= 60) { toBreak = interest; balBreak = B; }
    return { interest, toBreak, balBreak, startPay: pmt(mrate(rate(0)), n0, P.amount), maxPay, trig };
  }

  function lab(M, S, P, D) {
    const primeSpr = D.primeSpread != null ? D.primeSpread : 2.2;
    const spr = primeSpr - P.disc, f5 = M.y.y5 + P.fspread, f3 = M.y.y3 + P.fspread;
    const avgMkt = (a, b) => { let s = 0; for (let m = a; m < b; m++) s += S.mean[m]; return s / (b - a); };
    const s2 = (M.y.y2 + P.fspread) - avgMkt(0, 24); /* fixed spread over expected policy for a short term */
    const breakM = Math.round((P.breakYear || 3) * 12), pBreak = P.breakProb || 0, postedGap = P.ird === 'posted' ? (P.postedGap || 1.6) : 0;
    const remRate = (pol, monthsLeft) => pol + s2 + (monthsLeft > 30 ? (f5 - f3) * 0.5 : 0);
    const N = S.N, save = new Float64Array(N), cost = { v: new Float64Array(N), f5: new Float64Array(N), f3: new Float64Array(N) };
    let trig = 0; const maxPays = new Float64Array(N);
    const F5 = runOption(P, () => f5, 'fixed', breakM);
    const vMode = P.payType === 'static' ? 'static' : 'adjust';
    for (let s = 0; s < N; s++) {
      const pol = m => S.paths[s * S.L + m];
      const V = runOption(P, m => pol(m) + spr, vMode, breakM);
      const r2 = Math.max(0.5, pol(36) + s2);
      const F3 = runOption(P, m => m < 36 ? f3 : r2, { resets: [36] }, breakM);
      if (V.trig) trig++; maxPays[s] = V.maxPay;
      let cv = V.interest, c5 = F5.interest, c3 = F3.interest;
      if (pBreak > 0 && breakM < 60) {
        const polB = pol(breakM), left = 60 - breakM;
        const penV = V.balBreak * (polB + spr) / 100 / 4;
        const ird = (bal, contract, monthsLeft) => Math.max(bal * contract / 100 / 4, bal * Math.max(0, contract - (remRate(polB, monthsLeft) - postedGap)) / 100 * monthsLeft / 12);
        const pen5 = ird(F5.balBreak, f5, left);
        const pen3 = breakM < 36 ? ird(F3.balBreak, f3, 36 - breakM) : ird(F3.balBreak, r2, left);
        cv = (1 - pBreak) * V.interest + pBreak * (V.toBreak + penV);
        c5 = (1 - pBreak) * F5.interest + pBreak * (F5.toBreak + pen5);
        c3 = (1 - pBreak) * F3.interest + pBreak * (F3.toBreak + pen3);
      }
      cost.v[s] = cv; cost.f5[s] = c5; cost.f3[s] = c3; save[s] = c5 - cv;
    }
    const sorted = Array.from(save).sort((a, b) => a - b);
    let wv = 0, w5 = 0, w3 = 0; for (let s = 0; s < N; s++) { const a = cost.v[s], b = cost.f5[s], c = cost.f3[s]; if (a <= b && a <= c) wv++; else if (b <= c) w5++; else w3++; }
    const med = arr => { const x = Array.from(arr).sort((a, b) => a - b); return x[N >> 1]; };
    const pVar = sorted.filter(v => v > 0).length / N;
    const f = c => F5.interest - runOption(P, m => Math.max(0.25, S.mean[m] + c) + spr, vMode, 60).interest;
    let lo = -4, hi = 6; for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (f(mid) > 0) lo = mid; else hi = mid; }
    const mp = Array.from(maxPays).sort((a, b) => a - b);
    return { f5, f3, varNow: M.p0 + spr, primeSpr, gap5: f5 - (M.p0 + spr), gap3: f3 - (M.p0 + spr), save: sorted, pVar, med: sorted[N >> 1], p10: sorted[Math.floor(.1 * N)], p90: sorted[Math.floor(.9 * N)],
      shift: lo, avgPath: avgMkt(0, 60), index: Math.round((pVar - 0.5) * 200), share: { v: wv / N, f5: w5 / N, f3: w3 / N }, median: { v: med(cost.v), f5: med(cost.f5), f3: med(cost.f3) },
      trigShare: trig / N, startPay: F5.startPay, varStartPay: runOption(P, () => M.p0 + spr, 'adjust', 60).startPay, payP90: mp[Math.floor(.9 * N)] };
  }

  function taylor(c, unemp) { const core = (c.trim + c.median) / 2; return 2.75 + 1.0 * (core - 2) + 0.25 * (c.total - 2) - 0.5 * ((unemp == null ? 6.5 : unemp) - 6.5); }

  /* ---------- data: fetch public sources into the latest.json shape, and adapt it for the engine ---------- */
  const VALET = 'https://www.bankofcanada.ca/valet/observations/';
  const DAILY_IDS = ['AVG.INTWO','V80691342','V80691344','V80691345','V80691346','BD.CDN.2YR.DQ.YLD','BD.CDN.3YR.DQ.YLD','BD.CDN.5YR.DQ.YLD','BD.CDN.10YR.DQ.YLD','FXUSDCAD'];
  const MONTHLY_IDS = ['BD.CDN.2YR.DQ.YLD','BD.CDN.5YR.DQ.YLD','BD.CDN.10YR.DQ.YLD','V80691311','V80691335'];
  const STATCAN = { unemp: 2062815, employ: 2062811, wages: 2132579, gdp: 65201210 };
  async function fetchLatest(opts) {
    opts = opts || {}; const f = opts.fetch || fetch, signal = opts.signal;
    const get = p => f(VALET + p, { signal }).then(r => { if (!r.ok) throw new Error('Valet ' + r.status); return r.json(); });
    const num = o => o && o.v !== '' && o.v != null && !isNaN(+o.v) ? +o.v : null;
    const iso = t => new Date(t).toISOString().slice(0, 10);
    const start = iso(Date.now() - 800 * DAY);
    const [pol, mon, day, cpi, en] = await Promise.all([get('V39079/json?start_date=2009-01-01'), get(MONTHLY_IDS.join(',') + '/json?start_date=2015-01-01'), get(DAILY_IDS.join(',') + '/json?start_date=' + start), get('group/CPI_MONTHLY/json?start_date=2019-01-01'), get('W.ENER/json?start_date=2022-01-01')]);
    const out = { source: 'live', policy: [], monthly: [], daily: [], cpi: [], macro: {} };
    let last = null; for (const o of pol.observations) { const v = num(o.V39079); if (v == null) continue; if (v !== last) { out.policy.push([o.d, v]); last = v; } }
    const cur = {}, mm = new Map();
    for (const o of mon.observations) { MONTHLY_IDS.forEach((id, i) => { const v = num(o[id]); if (v != null) cur[i] = v; }); mm.set(o.d.slice(0, 7), [o.d.slice(0, 7), cur[0], cur[1], cur[2], cur[3], cur[4]]); }
    out.monthly = [...mm.values()].filter(r => r.every(x => x != null));
    const dc = {};
    for (const o of day.observations) { DAILY_IDS.forEach((id, i) => { const v = num(o[id]); if (v != null) dc[i] = v; }); const row = [o.d].concat(DAILY_IDS.map((_, i) => dc[i])); if (row.every(x => x != null)) out.daily.push(row); }
    out.cpi = cpi.observations.map(o => [o.d.slice(0, 7), num(o.STATIC_TOTALCPICHANGE), num(o.CPI_TRIM), num(o.CPI_MEDIAN)]).filter(r => r.every(x => x != null));
    out.macro.energy = en.observations.map(o => [o.d, num(o['W.ENER'])]).filter(r => r[1] != null);
    try {
      const r = await f('https://www150.statcan.gc.ca/t1/wds/rest/getDataFromVectorsAndLatestNPeriods', { method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.values(STATCAN).map(v => ({ vectorId: v, latestN: 30 }))) });
      const j = await r.json(); const byId = {}; for (const x of j) if (x.object) byId[x.object.vectorId] = x.object.vectorDataPoint.map(p => [p.refPer.slice(0, 7), +p.value]);
      for (const [k, v] of Object.entries(STATCAN)) if (byId[v]) out.macro[k] = byId[v];
    } catch (e) { /* StatCan unavailable: caller keeps its saved macro data */ }
    if (out.daily.length < 30 || out.policy.length < 5 || out.monthly.length < 24 || out.cpi.length < 12) throw new Error('thin data');
    out.asOf = out.daily[out.daily.length - 1][0];
    out.primeSpread = +(out.monthly[out.monthly.length - 1][4] - out.policy[out.policy.length - 1][1]).toFixed(2);
    return out;
  }
  function adapt(L) {
    const mEnd = s => { const p = s.split('-').map(Number); return Date.UTC(p[0], p[1], 0); };
    const K = ['corra','tb1','tb3','tb6','tb12','y2','y3','y5','y10','fx'];
    return { src: L.source, asOf: T(L.asOf), basisOverride: L.basisOverride, primeSpread: L.primeSpread,
      policy: L.policy.map(r => [T(r[0]), r[1]]),
      monthly: L.monthly.map(r => ({ t: mEnd(r[0]), y2: r[1], y5: r[2], y10: r[3], prime: r[4], posted5: r[5] })),
      daily: L.daily.map(r => { const o = { t: T(r[0]) }; K.forEach((k, i) => o[k] = r[i + 1]); return o; }).sort((a, b) => a.t - b.t),
      cpi: L.cpi.map(r => ({ t: T(r[0]), total: r[1], trim: r[2], median: r[3] })),
      macro: Object.fromEntries(Object.entries(L.macro || {}).map(([k, v]) => [k, v.map(r => [T(r[0]), r[1]])])) };
  }

  G.RP = { fetchLatest, adapt, DAY, T, clamp, median, MEET, MPR, lastConfirmed, policyAt, rowAt, marketPath, twoPoint, nextOdds, simulate, lab, taylor, mrate, pmt };
})(typeof globalThis !== 'undefined' ? globalThis : window);
