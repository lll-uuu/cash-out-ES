// Temporary probe (removed after use). Prints no wallet addresses: targets are numbered in a
// fixed order that can be rebuilt from the public data files.
const fs = require("fs"), path = require("path"), L = require("../lib");
const API = "https://data-api.polymarket.com";
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(u) { for (let i = 0; i < 4; i++) { try { const r = await fetch(u); if (r.ok) return r.json(); console.log("http", r.status, u.split("?")[0]); } catch (e) {} await sleep(800 * (i + 1)); } return null; }

const dir = "data/extra", files = fs.readdirSync(dir).filter(f => f.endsWith(".json")).sort();
const ev = Object.fromEntries(files.map(f => [f.replace(".json", ""), JSON.parse(fs.readFileSync(path.join(dir, f)))]));
const PM = "next-prime-minister-of-spain-20260625005215443";

(async () => {
  // A. big post-election trades in the prime-minister market: buy or sell, which token, what price
  const big = ev[PM].trades.filter(t => t[0] >= 1795978800 && t[2] >= 20000).sort((a, b) => b[2] - a[2]);
  console.log("== A", big.length);
  for (let i = 0; i < big.length; i++) {
    const [ts, w, usd, outc, dir_, tx] = big[i];
    let found = null, cursor = null;
    for (let p = 0; p < 20 && !found; p++) {
      const j = await get(`${API}/v2/trades?user=${w}&limit=500` + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""));
      const rows = (j && j.data || []).map(L.fromV2);
      found = rows.find(r => r.transactionHash === tx) || null;
      cursor = L.nextCursor(j); if (!cursor || !rows.length || rows.at(-1).timestamp < ts - 86400) break;
      await sleep(150);
    }
    console.log("A", i, new Date(ts * 1000).toISOString().slice(0, 16), Math.round(usd), outc, dir_, found ? `${found.side} ${found.outcome} @${found.price} size=${Math.round(found.size)} title=${found.title}` : "not found");
  }

  // B. which sort parameter gives the oldest activity first
  const tops = new Map();
  for (const slug of Object.keys(ev)) for (const [ts, w, u] of ev[slug].trades) tops.set(w, (tops.get(w) || 0) + u);
  const order = [...tops.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 120);
  const test = order[0][0];
  const dflt = await get(`${API}/v2/activity?user=${test}&limit=500`);
  const oldestDefault = Math.min(...(dflt && dflt.data || []).map(x => Number(x.timestamp)));
  console.log("== B default page oldest", new Date(oldestDefault * 1000).toISOString());
  let param = null;
  for (const q of ["sort_direction=ASC", "sortDirection=ASC", "sort_direction=asc", "order=asc", "sort=asc", "sortBy=TIMESTAMP&sortDirection=ASC", "sort_by=timestamp&sort_direction=asc"]) {
    const j = await get(`${API}/v2/activity?user=${test}&limit=1&${q}`);
    const t = j && j.data && j.data[0] ? Number(j.data[0].timestamp) : null;
    console.log("B", q, t ? new Date(t * 1000).toISOString() : "none");
    if (t && t < oldestDefault && !param) param = q;
    await sleep(200);
  }
  console.log("B param", param);

  // C. first activity of the 120 biggest wallets across the extra markets
  console.log("== C");
  for (let i = 0; i < order.length; i++) {
    const [w, usd] = order[i];
    let first = null, how = "";
    if (param) {
      const j = await get(`${API}/v2/activity?user=${w}&limit=1&${param}`);
      first = j && j.data && j.data[0] ? Number(j.data[0].timestamp) : null; how = "asc";
    } else { // page through everything (bounded)
      let cursor = null, n = 0, min = Infinity;
      for (let p = 0; p < 60; p++) {
        const j = await get(`${API}/v2/activity?user=${w}&limit=500` + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""));
        const d = j && j.data || []; n += d.length; for (const x of d) min = Math.min(min, Number(x.timestamp));
        cursor = L.nextCursor(j); if (!cursor || !d.length) break; await sleep(120);
      }
      first = min === Infinity ? null : min; how = cursor ? `capped@${n}` : `full@${n}`;
    }
    // first bet in these markets
    let fb = Infinity; for (const slug of Object.keys(ev)) for (const t of ev[slug].trades) if (t[1] === w) fb = Math.min(fb, t[0]);
    console.log("C", i, Math.round(usd), first ? new Date(first * 1000).toISOString().slice(0, 10) : "?", new Date(fb * 1000).toISOString().slice(0, 16), first ? ((fb - first) / 86400).toFixed(1) : "?", how);
    await sleep(150);
  }
})();
