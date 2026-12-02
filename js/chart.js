// SVG 직접 구현 차트. 실제 픽셀 폭으로 그려 글자가 늘어나지 않게 한다.
import { h, s } from "./dom.js";
import { comma, mmdd, dir, eok, shares } from "./format.js";

const COUNTS = { "1m": 22, "3m": 66, "1y": Infinity };

// 폭이 바뀔 때만 다시 그린다. 높이는 호출하는 쪽이 정해 레이아웃이 밀리지 않는다.
function mount(host, height, draw) {
  host.style.height = `${height}px`;
  host.classList.add("chart-host");
  let last = 0;
  const run = () => {
    const w = Math.floor(host.clientWidth);
    if (w < 80 || w === last) return;
    last = w;
    const tip = h("div", { class: "ch-tip", hidden: true });
    host.replaceChildren();
    const svg = s("svg", { width: w, height, viewBox: `0 0 ${w} ${height}` });
    host.append(svg, tip);
    draw({ svg, w, tip });
  };
  run();
  new ResizeObserver(run).observe(host);
}

// 가장 가까운 칸에 붙는 세로선과 툴팁
function hover({ svg, w, tip }, { n, xOf, y0, y1, title, rows }) {
  const guide = s("line", { y1: y0, y2: y1, class: "ch-guide", visibility: "hidden" });
  const pad = s("rect", { x: 0, y: 0, width: w, height: svg.getAttribute("height"), fill: "transparent" });
  svg.append(guide, pad);
  pad.addEventListener("pointermove", (e) => {
    const x = e.clientX - svg.getBoundingClientRect().left;
    let i = 0;
    for (let k = 1; k < n; k++) if (Math.abs(xOf(k) - x) < Math.abs(xOf(i) - x)) i = k;
    const gx = xOf(i);
    guide.setAttribute("x1", gx); guide.setAttribute("x2", gx); guide.setAttribute("visibility", "visible");
    tip.replaceChildren(h("div", { class: "tip-date" }, title(i)), ...rows(i).map(([k, v]) => h("div", { class: "tip-row" }, h("span", null, k), h("b", null, v))));
    tip.hidden = false;
    const tw = tip.offsetWidth;
    tip.style.left = `${gx + 14 + tw > w ? gx - 14 - tw : gx + 14}px`;
    tip.style.top = `${y0}px`;
  });
  pad.addEventListener("pointerleave", () => { guide.setAttribute("visibility", "hidden"); tip.hidden = true; });
}

function niceTicks(lo, hi, n = 4) {
  const raw = (hi - lo) / n || 1;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw);
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-6 ? 0 : v);
  return out;
}

const path = (pts) => pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

// 끝이 둥글고 기준선 쪽은 각진 막대. 음수면 아래로 자란다
function bar(x, w, yBase, yVal, cls) {
  const up = yVal <= yBase;
  const ht = Math.max(1, Math.abs(yBase - yVal));
  const r = Math.min(3, w / 2, ht);
  const e = up ? yBase - ht : yBase + ht;
  const k = up ? r : -r;
  return s("path", { class: cls, d: `M${x} ${yBase}V${e + k}Q${x} ${e} ${x + r} ${e}H${x + w - r}Q${x + w} ${e} ${x + w} ${e + k}V${yBase}Z` });
}

export function movingAverage(closes, n) {
  const out = new Array(closes.length).fill(null);
  let sum = 0;
  for (let i = 0; i < closes.length; i++) {
    sum += closes[i];
    if (i >= n) sum -= closes[i - n];
    if (i >= n - 1) out[i] = sum / n;
  }
  return out;
}

// 주가: 1개월과 3개월은 봉, 1년은 종가 선. 아래는 거래량
export function priceChart(host, stock, { range = "3m", ma20 = true, ma60 = false } = {}, height = 320) {
  const all = stock.prices, total = all.length;
  const count = Math.min(total, COUNTS[range] ?? 66), start = total - count;
  const vis = all.slice(start);
  const candle = range !== "1y";
  const closes = all.map((p) => p[4]);
  // 이동평균은 전체 배열로 계산하고 보이는 구간만 자른다
  const mas = [];
  if (ma60) mas.push(["60일선", movingAverage(closes, 60).slice(start), "ch-ma60"]);
  if (ma20) mas.push(["20일선", movingAverage(closes, 20).slice(start), "ch-ma20"]);
  const vals = vis.flatMap((p) => (candle ? [p[2], p[3]] : [p[4]]));
  for (const [, arr] of mas) for (const v of arr) if (v !== null) vals.push(v);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo) * 0.06 || hi * 0.01;
  lo -= pad; hi += pad;

  mount(host, height, (c) => {
    const { svg, w } = c;
    const x1 = w - 70, py0 = 8, py1 = height - 84, vy1 = height - 24, vy0 = vy1 - 44;
    const band = x1 / count;
    const xOf = (i) => band * (i + 0.5);
    const yOf = (v) => py1 - ((v - lo) / (hi - lo)) * (py1 - py0);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `${stock.name} 최근 ${count}거래일 주가 차트`);
    for (const t of niceTicks(lo, hi, 6)) {
      if (Math.abs(yOf(t) - yOf(stock.close)) < 16) continue;
      svg.append(s("line", { x1: 0, x2: x1, y1: yOf(t), y2: yOf(t), class: "ch-grid" }), s("text", { x: w, y: yOf(t) + 4, class: "ch-axis", "text-anchor": "end" }, comma(t)));
    }
    const maxVol = Math.max(...vis.map((p) => p[5])) || 1;
    const bw = Math.max(1, Math.min(14, band * 0.62));
    vis.forEach((p, i) => {
      const prev = all[start + i - 1] ? all[start + i - 1][4] : p[1];
      const vh = Math.max(0.5, (p[5] / maxVol) * (vy1 - vy0));
      svg.append(s("rect", { x: xOf(i) - bw / 2, y: vy1 - vh, width: bw, height: vh, class: p[4] >= prev ? "vol-up" : "vol-down" }));
      if (candle) {
        const cls = p[4] >= p[1] ? "cd-up" : "cd-down";
        const a = yOf(Math.max(p[1], p[4])), b = yOf(Math.min(p[1], p[4]));
        svg.append(s("line", { x1: xOf(i), x2: xOf(i), y1: yOf(p[2]), y2: yOf(p[3]), class: cls }), s("rect", { x: xOf(i) - bw / 2, y: a, width: bw, height: Math.max(1, b - a), class: cls }));
      }
    });
    if (!candle) svg.append(s("path", { d: path(vis.map((p, i) => [xOf(i), yOf(p[4])])), class: "ch-close" }));
    for (const [, arr, cls] of mas) {
      const pts = arr.map((v, i) => (v === null ? null : [xOf(i), yOf(v)])).filter(Boolean);
      if (pts.length) svg.append(s("path", { d: path(pts), class: cls }));
    }
    // 현재가 표시
    const ly = yOf(stock.close), d = dir(stock.chg);
    svg.append(s("line", { x1: 0, x2: x1, y1: ly, y2: ly, class: `now-line now-${d}` }),
      s("rect", { x: x1 + 4, y: ly - 10, width: w - x1 - 4, height: 20, rx: 4, class: `now-box now-${d}` }),
      s("text", { x: w - 5, y: ly + 4, class: "now-text", "text-anchor": "end" }, comma(stock.close)));
    const n = w < 420 ? 4 : 6;
    for (let k = 0; k < n; k++) {
      const i = Math.round((k * (count - 1)) / (n - 1));
      svg.append(s("text", { x: k === 0 ? 0 : k === n - 1 ? x1 : xOf(i), y: height - 5, class: "ch-axis", "text-anchor": k === 0 ? "start" : k === n - 1 ? "end" : "middle" }, mmdd(vis[i][0])));
    }
    hover(c, { n: count, xOf, y0: py0, y1: vy1, title: (i) => vis[i][0], rows: (i) => [["시가", comma(vis[i][1])], ["고가", comma(vis[i][2])], ["저가", comma(vis[i][3])], ["종가", comma(vis[i][4])], ["거래량", comma(vis[i][5])]] });
  });
}

// 시장 지표: 60거래일 면 차트
export function areaChart(host, m, height = 220) {
  const data = m.series, vals = data.map((x) => x[1]);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const p = (hi - lo) * 0.1 || 1;
  lo -= p; hi += p;
  mount(host, height, (c) => {
    const { svg, w } = c;
    const x1 = w - 64, y0 = 8, y1 = height - 26;
    const xOf = (i) => 2 + (i * (x1 - 12)) / (data.length - 1);
    const yOf = (v) => y1 - ((v - lo) / (hi - lo)) * (y1 - y0);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `${m.name} 최근 ${data.length}거래일 종가 차트`);
    svg.append(s("defs", null, s("linearGradient", { id: "area-fade", x1: 0, x2: 0, y1: 0, y2: 1 }, s("stop", { offset: "0", class: "fade-a" }), s("stop", { offset: "1", class: "fade-b" }))));
    for (const t of niceTicks(lo, hi, 4)) svg.append(s("line", { x1: 0, x2: x1, y1: yOf(t), y2: yOf(t), class: "ch-grid" }), s("text", { x: w, y: yOf(t) + 4, class: "ch-axis", "text-anchor": "end" }, comma(t)));
    const pts = vals.map((v, i) => [xOf(i), yOf(v)]);
    const last = pts[pts.length - 1];
    svg.append(s("path", { d: `${path(pts)}L${last[0]} ${y1}L${pts[0][0]} ${y1}Z`, fill: "url(#area-fade)" }), s("path", { d: path(pts), class: "ch-area" }), s("circle", { cx: last[0], cy: last[1], r: 4.5, class: "ch-dot" }));
    const n = 5;
    for (let k = 0; k < n; k++) {
      const i = Math.round((k * (data.length - 1)) / (n - 1));
      svg.append(s("text", { x: xOf(i), y: height - 6, class: "ch-axis", "text-anchor": k === 0 ? "start" : k === n - 1 ? "end" : "middle" }, mmdd(data[i][0])));
    }
    hover(c, { n: data.length, xOf, y0, y1, title: (i) => data[i][0], rows: (i) => [["종가", `${comma(vals[i], 2)}${m.unit}`]] });
  });
}

// 분기 매출과 영업이익(같은 축), 그 아래 영업이익률을 같은 분기 칸에 맞춰 따로 그린다(이중 축을 쓰지 않는다)
export function quarterChart(host, quarters, name, height = 404) {
  const qs = quarters;
  mount(host, height, (c) => {
    const { svg, w } = c;
    const x0 = 4, x1 = w - 52, band = (x1 - x0) / qs.length;
    const xOf = (i) => x0 + band * (i + 0.5);
    const top = 24, base = height - 150, my0 = height - 96, my1 = height - 46;
    const amounts = qs.flatMap((q) => [q.revenue, q.op]).filter((v) => v !== null && v !== undefined);
    if (!amounts.length) return;
    const hi = Math.max(...amounts, 1) * 1.04, lo = Math.min(0, ...amounts) * 1.1;
    const yOf = (v) => base - ((v - lo) / (hi - lo)) * (base - top);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `${name} 분기 매출과 영업이익, 영업이익률 차트`);
    for (const t of niceTicks(lo, hi, 4)) svg.append(s("line", { x1: 0, x2: x1, y1: yOf(t), y2: yOf(t), class: t === 0 ? "ch-base" : "ch-grid" }), s("text", { x: w, y: yOf(t) + 4, class: "ch-axis", "text-anchor": "end" }, t === 0 ? "0" : eok(t, "").replace(".0조", "조")));
    const bw = Math.min(22, band * 0.27);
    const strong = qs.reduce((a, q, i) => (q.consensus ? a : i), 0);
    qs.forEach((q, i) => {
      const x = xOf(i), est = q.consensus ? " est" : "";
      if (q.revenue != null) svg.append(bar(x - bw - 1, bw, yOf(0), yOf(q.revenue), `bar-rev${est}`));
      if (q.op != null) {
        svg.append(bar(x + 1, bw, yOf(0), yOf(q.op), `bar-op${est}`));
        svg.append(s("text", { x: x + 1, y: q.op >= 0 ? yOf(q.op) - 6 : yOf(q.op) + 14, class: `ch-val${i === strong ? " strong" : ""}` }, eok(q.op, "")));
      }
    });
    // 영업이익률
    svg.append(s("text", { x: 0, y: my0 - 22, class: "ch-cap" }, "영업이익률"));
    const ms = qs.map((q, i) => ({ i, v: q.opm, est: q.consensus })).filter((x) => x.v != null);
    if (ms.length) {
      const a = Math.min(...ms.map((x) => x.v)), b = Math.max(...ms.map((x) => x.v));
      const my = (v) => my1 - ((v - a) / (b - a || 1)) * (my1 - my0 - 8);
      const solid = ms.filter((x) => !x.est), est = ms.find((x) => x.est);
      if (solid.length) svg.append(s("path", { d: path(solid.map((x) => [xOf(x.i), my(x.v)])), class: "opm-line" }));
      if (est && solid.length) svg.append(s("path", { d: path([solid[solid.length - 1], est].map((x) => [xOf(x.i), my(x.v)])), class: "opm-line est" }));
      // 선이 위에서 내려오는 점은 값을 아래에 적어 선과 겹치지 않게 한다
      ms.forEach((x, k) => svg.append(s("circle", { cx: xOf(x.i), cy: my(x.v), r: 4, class: `opm-dot${x.est ? " est" : ""}` }), s("text", { x: xOf(x.i), y: k > 0 && ms[k - 1].v > x.v ? my(x.v) + 18 : my(x.v) - 9, class: `ch-val${x.i === strong ? " strong" : ""}`, "text-anchor": "middle" }, `${x.v.toFixed(1)}%`)));
    }
    qs.forEach((q, i) => svg.append(s("text", { x: xOf(i), y: height - 6, class: `ch-axis${i === strong ? " strong" : ""}`, "text-anchor": "middle" }, q.label.replace(/\(E\)$/, "") + (q.consensus ? " 추정" : ""))));
    hover(c, { n: qs.length, xOf, y0: 4, y1: my1 + 6, title: (i) => `${qs[i].label}${qs[i].consensus ? " 추정(컨센서스)" : ""}`, rows: (i) => { const q = qs[i]; return [["매출", eok(q.revenue)], ["영업이익", eok(q.op)], ["순이익", eok(q.net)], ["영업이익률", q.opm == null ? "-" : `${q.opm.toFixed(2)}%`]]; } });
  });
}

// 외국인과 기관 순매수: 같은 눈금의 작은 차트 두 개. 순매수 빨강, 순매도 파랑
export function flowChart(host, flows, name, height = 404) {
  const rows = [["foreign", "외국인"], ["org", "기관"]];
  mount(host, height, (c) => {
    const { svg, w } = c;
    const x1 = w - 52, band = x1 / flows.length, bw = Math.min(16, band * 0.62);
    const xOf = (i) => band * (i + 0.5);
    const nums = flows.flatMap((f) => [f.foreign, f.org]).filter((v) => v != null);
    if (!nums.length) return;
    const hi = Math.max(0, ...nums), lo = Math.min(0, ...nums);
    const ph = (height - 26) / 2;
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `${name} 최근 ${flows.length}거래일 외국인과 기관 순매수 차트`);
    rows.forEach(([key, label], r) => {
      const y0 = r * ph + 44, y1 = (r + 1) * ph - 26;
      const yOf = (v) => y1 - ((v - lo) / (hi - lo || 1)) * (y1 - y0);
      const sum = flows.slice(-5).reduce((n, f) => n + (f[key] || 0), 0);
      svg.append(s("text", { x: 0, y: r * ph + 13, class: "ch-cap" }, label), s("text", { x: x1, y: r * ph + 13, class: "ch-cap dim", "text-anchor": "end" }, `5거래일 ${shares(sum)}`));
      const ticks = niceTicks(lo, hi, 4).filter((t) => t === 0 || yOf(t) > y0 - 2);
      for (const t of ticks) svg.append(s("line", { x1: 0, x2: x1, y1: yOf(t), y2: yOf(t), class: t === 0 ? "ch-base" : "ch-grid" }), s("text", { x: w, y: yOf(t) + 4, class: "ch-axis", "text-anchor": "end" }, t === 0 ? "0" : shares(t, false).replace("주", "").replace(".0만", "만")));
      flows.forEach((f, i) => {
        const v = f[key];
        if (!v) return;
        svg.append(bar(xOf(i) - bw / 2, bw, yOf(0), yOf(v), v > 0 ? "flow-up" : "flow-down"));
        if (band >= 36) svg.append(s("text", { x: xOf(i), y: v > 0 ? yOf(v) - 5 : yOf(v) + 13, class: "ch-val", "text-anchor": "middle" }, shares(v).replace("만주", "만").replace("주", "")));
      });
    });
    const step = Math.ceil(flows.length / Math.max(2, Math.floor(x1 / 48)));
    flows.forEach((f, i) => { if (i % step === 0) svg.append(s("text", { x: xOf(i), y: height - 6, class: "ch-axis", "text-anchor": "middle" }, mmdd(f.date))); });
    hover(c, { n: flows.length, xOf, y0: 4, y1: height - 26, title: (i) => flows[i].date, rows: (i) => [["외국인", shares(flows[i].foreign)], ["기관", shares(flows[i].org)], ["개인", shares(flows[i].indiv)]] });
  });
}

export function sparkline(values, { w = 120, h: ht = 32, cls = "flat" } = {}) {
  const lo = Math.min(...values), span = Math.max(...values) - lo || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * (w - 8) + 2, ht - 4 - ((v - lo) / span) * (ht - 8)]);
  const e = pts[pts.length - 1];
  return s("svg", { viewBox: `0 0 ${w} ${ht}`, width: w, height: ht, class: `spark ${cls}`, "aria-hidden": "true" }, s("path", { d: path(pts) }), s("circle", { cx: e[0], cy: e[1], r: 2.5 }));
}
