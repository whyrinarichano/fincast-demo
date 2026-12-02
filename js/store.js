// app.json 보관과 근거 인덱스. 브라우저는 data/app.json 하나만 읽는다.
let app = null;
const index = new Map();

export const route = { name: "home", code: null };

export async function load() {
  const res = await fetch("data/app.json", { cache: "no-store" });
  if (!res.ok) throw new Error(`app.json ${res.status}`);
  app = await res.json();
  index.clear();
  const sourceName = Object.fromEntries(app.meta.sources.map((x) => [x.id, x.name]));
  for (const m of app.market) {
    for (const f of m.facts) index.set(f.id, { id: f.id, type: "fact", scope: "market", market: m.id, item: f, source: sourceName[f.source] });
  }
  app.market_news.forEach((n, i) => index.set(n.id, { id: n.id, type: "news", scope: "market", no: String(i + 1).padStart(2, "0"), item: n }));
  for (const s of app.stocks) {
    for (const f of s.facts) index.set(f.id, { id: f.id, type: "fact", scope: "stock", code: s.code, item: f, source: sourceName[f.source] });
    s.news.forEach((n, i) => index.set(n.id, { id: n.id, type: "news", scope: "stock", code: s.code, no: String(i + 1).padStart(2, "0"), item: n }));
  }
  return app;
}

export const getApp = () => app;
export const getStocks = () => app.stocks;
export const getStock = (code) => app.stocks.find((s) => s.code === code) || null;
export const getMarket = (id) => app.market.find((m) => m.id === id) || null;
export const getEvidence = (id) => index.get(id) || null;
