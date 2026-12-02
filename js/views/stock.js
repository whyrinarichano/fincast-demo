import { h } from "../dom.js";
import { getApp, getStock, getStocks } from "../store.js";
import { comma, chgText, dir, hm, mmdd, pct, arrow } from "../format.js";
import { renderSentence, makeNotes, noteTag, setFocusHandler, flash, markPressed, pinPop } from "../evidence.js";
import { priceChart, quarterChart, flowChart } from "../chart.js";
import { buildStockScript, scriptFileName, sectionOf, factsIn } from "../script.js";
import { mountAudioSlot, audioName } from "../audio.js";

// 종목을 바꿔도 사용자가 고른 보기 설정은 유지한다
const state = { range: "3m", ma20: true, ma60: false, appendix: true, tables: true };
const NOTICE = "해석은 개발 단계에서 Claude가 수치와 기사 제목만 보고 작성했습니다. 기사 본문은 읽지 않았고 투자 판단은 담지 않습니다.";
const STEPS = ["news", "price", "fundamental", "watch"];
const PRICE_KEYS = ["chg5d", "chg20d", "gap_ma20", "rsi14", "vol_ratio", "from_high52"];
const FUND_KEYS = ["q_op_yoy", "q_rev_yoy", "roe", "debt", "per", "pbr"];
const SIGNED = new Set(["chg5d", "chg20d", "gap_ma20", "from_high52", "q_op_yoy", "q_rev_yoy"]);
const SHORT = { q_op_yoy: "영업이익 전년비", q_rev_yoy: "매출 전년비" };

const scroller = () => document.getElementById("content");

const seg = (items, current, onPick, label) => h("div", { class: "seg", role: "group", "aria-label": label }, items.map(([k, t]) =>
  h("button", { type: "button", "aria-pressed": String(current === k), onclick: () => onPick(k) }, t)));

function notFound(root) {
  root.append(h("div", { class: "state" }, h("p", null, "수집 대상이 아닌 종목입니다"),
    h("p", { class: "state-links" }, getStocks().map((s) => h("a", { href: `#/stock/${s.code}` }, s.name)))));
}

function rail(stock, script) {
  return h("aside", { class: "rail" },
    h("h2", null, "종목"),
    h("nav", { class: "rail-list", "aria-label": "종목 선택" }, getStocks().map((s) => h("a", { href: `#/stock/${s.code}${script ? "?tab=script" : ""}`, "aria-current": s.code === stock.code ? "true" : null },
      h("span", { class: "rl-name" }, s.name), h("span", { class: "rl-price" }, comma(s.close)), h("span", { class: `rl-chg ${dir(s.chg)}` }, `${arrow(s.chg)} ${pct(s.chg_pct)}`)))),
    stock.analysis ? h("p", { class: "fine" }, NOTICE) : null);
}

function metrics(stock, keys, notes) {
  const F = new Map(stock.facts.map((f) => [f.key, f]));
  const list = keys.map((k) => F.get(k)).filter(Boolean);
  if (!list.length) return null;
  return h("dl", { class: "metrics" }, list.map((f) => h("div", { class: "metric", "data-ev": f.id, title: f.basis },
    h("dt", null, SHORT[f.key] || f.label, noteTag(f.id, notes)), h("dd", { class: SIGNED.has(f.key) ? dir(f.value) : null }, f.display))));
}

function newsCounts(stock, notes) {
  if (!stock.news.length) return null;
  const cells = [["수집 기사", `${stock.news.length}건`], ["인용", `${stock.news.filter((n) => notes.has(n.id)).length}건`], ["언론사", `${new Set(stock.news.map((n) => n.publisher)).size}곳`]];
  return h("dl", { class: "metrics three" }, cells.map(([a, b]) => h("div", { class: "metric" }, h("dt", null, a), h("dd", null, b))));
}

// 기사: 주제별로 묶고, 인용된 기사에는 본문과 같은 각주 번호를 붙인다
function newsPane(stock, notes) {
  if (!stock.news.length) return h("p", { class: "empty" }, "최근 2일 동안 수집된 기사 제목이 없습니다.");
  const byId = new Map(stock.news.map((n) => [n.id, n]));
  const grouped = new Set();
  const row = (n) => h("li", { "data-ev": n.id }, noteTag(n.id, notes) || h("span", { class: "fn-tag none" }),
    h("a", { href: n.url, target: "_blank", rel: "noopener noreferrer", title: n.title }, n.title), h("span", { class: "news-meta" }, n.publisher), h("span", { class: "news-time" }, hm(n.published_at).slice(6)));
  const groups = stock.topics.map((t) => [t.label, t.evidence.filter((id) => byId.has(id) && !grouped.has(id)).map((id) => { grouped.add(id); return byId.get(id); })]);
  const rest = stock.news.filter((n) => !grouped.has(n.id));
  if (rest.length) groups.push([stock.topics.length ? "그 밖의 보도" : "기사", rest]);
  return h("div", { class: "news" }, groups.filter(([, l]) => l.length).map(([label, l]) => h("div", { class: "news-group" }, h("h4", null, label), h("ul", null, l.map(row)))));
}

function pricePane(stock, notes) {
  const host = h("div"), ctrl = h("div", { class: "pane-ctrl" });
  let ht = 360;
  const draw = () => {
    const inner = h("div");
    host.replaceChildren(inner);
    priceChart(inner, stock, state, ht);
    const check = (k, cls, t) => h("label", { class: "check" }, h("input", { type: "checkbox", checked: state[k], onchange: (e) => { state[k] = e.target.checked; draw(); } }), h("i", { class: `key ${cls}` }), t);
    ctrl.replaceChildren(seg([["1m", "1개월"], ["3m", "3개월"], ["1y", "1년"]], state.range, (k) => { state.range = k; draw(); }, "차트 기간"),
      h("div", { class: "checks" }, check("ma20", "key-20", "20일선"), check("ma60", "key-60", "60일선")));
  };
  return { el: h("div", null, ctrl, host), draw: (avail) => { ht = Math.max(360, avail - 48); draw(); } };
}

function fundPane(stock, notes) {
  const fd = stock.fundamentals;
  const qs = fd && fd.quarters ? [...fd.quarters].sort((a, b) => (a.key < b.key ? -1 : 1)) : [];
  const fl = fd && fd.flows ? [...fd.flows].sort((a, b) => (a.date < b.date ? -1 : 1)) : [];
  if (!qs.length && !fl.length && !factsIn(stock, "fundamental").length) return { el: h("p", { class: "empty" }, "수집된 펀더멘털 데이터가 없습니다.") };
  const F = new Map(stock.facts.map((f) => [f.key, f]));
  const tags = (keys) => keys.map((k) => F.get(k)).filter(Boolean).map((f) => noteTag(f.id, notes));
  const evs = (keys) => keys.map((k) => F.get(k)).filter(Boolean).map((f) => f.id).join(" ");
  const out = [], draws = [];
  if (qs.length) {
    const host = h("div");
    draws.push((ht) => quarterChart(host, qs, stock.name, ht));
    const keys = ["q_revenue", "q_op", "q_opm", "q_net"];
    out.push(h("div", { class: "fig", "data-ev": evs(keys) },
      h("div", { class: "fig-head" }, h("h4", null, "분기 실적(연결)", tags(keys)), h("div", { class: "legend" }, h("span", null, h("i", { class: "sw sw-rev" }), "매출"), h("span", null, h("i", { class: "sw sw-op" }), "영업이익"), qs.some((q) => q.consensus) ? h("span", null, h("i", { class: "sw sw-est" }), "추정") : null)), host));
  }
  if (fl.length) {
    const host = h("div");
    draws.push((ht) => flowChart(host, fl, stock.name, ht));
    const keys = ["flow_foreign5", "flow_org5"];
    out.push(h("div", { class: "fig", "data-ev": evs(keys) },
      h("div", { class: "fig-head" }, h("h4", null, "외국인과 기관 순매수", tags(keys)), h("span", { class: "fig-sub" }, `${mmdd(fl[0].date)}~${mmdd(fl[fl.length - 1].date)}`)), host));
  }
  return { el: out.length ? h("div", { class: `figs${out.length === 1 ? " one" : ""}` }, out) : h("p", { class: "empty" }, "분기 실적 차트 데이터가 없습니다."), draw: (avail) => draws.forEach((d) => d(Math.max(390, avail - 34))) };
}

function analysisView(stock, notes) {
  const F = new Map(stock.facts.map((f) => [f.key, f]));
  const watchN = sectionOf(stock, "watch") ? sectionOf(stock, "watch").sentences.length : 0;
  const opm = F.get("q_opm");
  const meta = {
    news: ["뉴스", `기사 ${stock.news.length}건`],
    price: ["주가", `20거래일 ${F.get("chg20d") ? F.get("chg20d").display : "-"}`],
    fundamental: ["펀더멘털", opm ? `영업이익률 ${opm.display}` : "데이터 없음"],
    watch: ["종합", watchN ? "확인할 변수" : "해석 없음"],
  };
  const secEls = {};
  const bar = h("nav", { class: "steps", "aria-label": "분석 단계" }, STEPS.map((k, i) => h("button", { type: "button", "data-step": k, onclick: () => secEls[k].scrollIntoView({ block: "start", behavior: "smooth" }) },
    h("span", { class: "st-no" }, String(i + 1)), h("span", { class: "st-name" }, meta[k][0]), h("span", { class: "st-sub" }, meta[k][1]))));
  // 해석이 없으면 규칙 문장으로 대신한다
  const FALLBACK = { news: ["news"], price: ["price", "trend", "ma"], fundamental: ["fundamental"], watch: [] };
  const sentences = (k) => (sectionOf(stock, k) ? sectionOf(stock, k).sentences : stock.brief.filter((b) => FALLBACK[k].includes(b.kind)));
  const pane = { news: { el: newsPane(stock, notes) }, price: pricePane(stock, notes), fundamental: fundPane(stock, notes) };
  const no = (k) => h("span", { class: "sec-no", "aria-hidden": "true" }, String(STEPS.indexOf(k) + 1));
  for (const k of ["news", "price", "fundamental"]) {
    const list = sentences(k);
    secEls[k] = h("section", { class: "panel step", id: `sec-${k}`, "aria-label": meta[k][0] },
      h("div", { class: "step-text" }, h("h2", null, no(k), meta[k][0]), list.length ? list.map((x) => renderSentence(x, { notes })) : h("p", { class: "empty" }, "이 단계의 해석 문장이 없습니다."),
        k === "news" ? newsCounts(stock, notes) : metrics(stock, k === "price" ? PRICE_KEYS : FUND_KEYS, notes)),
      h("div", { class: "step-data" }, pane[k].el));
  }
  const facts = [...factsIn(stock, "price"), ...factsIn(stock, "fundamental")];
  const all = h("details", { class: "all-ev" }, h("summary", null, `수치 근거 ${facts.length}개 모두 보기`),
    h("table", { class: "tbl" }, h("thead", null, h("tr", null, ["각주", "항목", "값", "기준", "ID"].map((t) => h("th", { scope: "col" }, t)))),
      h("tbody", null, facts.map((f) => h("tr", { "data-ev": f.id }, h("td", null, noteTag(f.id, notes)), h("td", null, f.label), h("td", { class: "strong" }, f.display), h("td", { class: "dim" }, f.basis), h("td", { class: "id" }, f.id))))));
  const ws = sentences("watch");
  secEls.watch = h("section", { class: "panel step wrap", id: "sec-watch", "aria-label": "종합과 확인할 변수" },
    h("div", { class: "wrap-head" }, h("h2", null, no("watch"), "종합과 확인할 변수"), h("a", { class: "btn btn-line", href: `#/stock/${stock.code}?tab=script` }, "이 분석으로 만든 원고")),
    h("div", { class: "wrap-body" }, ws.length ? ws.map((x) => renderSentence(x, { notes })) : h("p", { class: "empty" }, "확인할 변수 해석이 없습니다.")), all);

  // 지금 읽는 단계 표시
  const sc = scroller();
  const spy = () => {
    if (!bar.isConnected) { sc.removeEventListener("scroll", spy); return; }
    const line = bar.getBoundingClientRect().bottom + 120;
    const atEnd = sc.scrollTop > 0 && sc.clientHeight + sc.scrollTop >= sc.scrollHeight - 4;
    let cur = "news";
    for (const k of STEPS) if (secEls[k].getBoundingClientRect().top <= line) cur = k;
    if (atEnd) cur = "watch";
    for (const b of bar.children) if (b.dataset.step === cur) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
  };
  sc.addEventListener("scroll", spy, { passive: true });
  requestAnimationFrame(spy);
  // 글이 긴 종목은 차트를 글 높이에 맞춰 키워 빈 자리를 남기지 않는다
  const layout = () => {
    const hs = ["price", "fundamental"].map((k) => [k, secEls[k].querySelector(".step-text").offsetHeight - 40]);
    for (const [k, v] of hs) if (pane[k].draw) pane[k].draw(v);
  };
  return { el: h("div", { class: "steps-view" }, bar, STEPS.map((k) => secEls[k])), secEls, all, layout };
}

// md를 줄 단위로 표시한다. 표는 표로, 텍스트는 textContent로만 넣는다
function renderMd(host, md) {
  host.replaceChildren();
  let list = null, table = null;
  for (const line of md.split("\n")) {
    if (!line.startsWith("|")) table = null;
    if (!line.startsWith("- ")) list = null;
    if (!line.trim()) continue;
    if (line.startsWith("|")) {
      const cells = line.split("|").slice(1, -1).map((x) => x.trim());
      if (cells.every((x) => /^-+$/.test(x))) continue;
      if (!table) { table = h("table", { class: "tbl" }); host.append(h("div", { class: "md-table" }, table)); table.append(h("tr", null, cells.map((x) => h("th", null, x)))); } else table.append(h("tr", null, cells.map((x) => h("td", null, x))));
    } else if (line.startsWith("- ")) {
      if (!list) { list = h("ul"); host.append(list); }
      list.append(h("li", null, line.slice(2)));
    } else if (line.startsWith("## ")) host.append(h("h3", null, line.slice(3)));
    else if (line.startsWith("# ")) host.append(h("h2", null, line.slice(2)));
    else if (line.startsWith("> ")) host.append(h("blockquote", null, line.slice(2)));
    else host.append(h("p", null, line));
  }
}

function scriptView(app, stock) {
  const fname = scriptFileName(app, stock.code);
  const doc = h("div", { class: "md", tabindex: "0", "aria-label": "원고 미리보기" });
  const count = h("span", { class: "dim" });
  let md = "";
  const update = () => {
    md = buildStockScript(app, stock.code, state);
    renderMd(doc, md);
    count.textContent = `${comma(md.length)}자`;
  };
  const dl = h("button", { class: "btn btn-primary wide", type: "button", onclick: () => {
    const url = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" }));
    const a = h("a", { href: url, download: fname });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } }, "원고 내려받기");
  const cp = h("button", { class: "btn btn-line wide", type: "button", onclick: async () => {
    let msg = "복사했습니다";
    try { await navigator.clipboard.writeText(md); } catch { msg = "복사하지 못했습니다. 내려받기를 쓰세요"; }
    cp.textContent = msg;
    setTimeout(() => { cp.textContent = "복사하기"; }, 1500);
  } }, "복사하기");
  const opt = (k, t) => h("label", { class: "toggle" }, h("span", null, t), h("input", { type: "checkbox", checked: state[k], onchange: (e) => { state[k] = e.target.checked; update(); } }));
  const audio = h("div");
  mountAudioSlot(audio, app, stock.code);
  update();
  return h("div", { class: "script-view" },
    h("div", { class: "script-side" },
      h("section", { class: "panel side-box" }, h("h3", null, "오디오"), audio),
      h("section", { class: "panel side-box" }, h("h3", null, "원고 구성"), opt("tables", "수치 표 넣기"), opt("appendix", "근거 대조표 넣기"), h("div", { class: "side-actions" }, dl, cp)),
      h("section", { class: "panel side-box" }, h("h3", null, "오디오 만드는 순서"),
        h("ol", { class: "how" },
          h("li", null, "원고를 내려받습니다."),
          h("li", null, "NotebookLM에 원고를 소스로 올리고 진행 지침을 맞춤 설정에 붙여 넣어 오디오 개요를 만듭니다."),
          h("li", null, "받은 파일을 audio 폴더에 ", h("code", null, audioName(app, stock.code)), " 이름으로 넣고 새로고침합니다.")),
        h("p", { class: "fine" }, "오디오는 NotebookLM이 원고를 바탕으로 만든 것이며 진행자 발화는 원고와 다를 수 있습니다."))),
    h("section", { class: "panel script-doc" }, h("div", { class: "doc-head" }, h("span", null, fname), count), doc));
}

export function render(root, params) {
  const stock = getStock(params.code);
  if (!stock) return notFound(root);
  const app = getApp();
  if (["1m", "3m", "1y"].includes(params.range)) state.range = params.range;
  const script = params.tab === "script" && !params.ev;
  const notes = makeNotes(stock.analysis ? STEPS.flatMap((k) => (sectionOf(stock, k) ? sectionOf(stock, k).sentences : [])) : stock.brief);
  const F = new Map(stock.facts.map((f) => [f.key, f]));
  const ev = (k) => (F.get(k) ? F.get(k).id : null);

  const view = script ? null : analysisView(stock, notes);
  root.append(h("div", { class: "studio" }, rail(stock, script),
    h("div", { class: "work" },
      h("header", { class: "work-head" },
        h("div", { class: "wh-line" },
          h("div", { class: "wh-id" }, h("b", null, stock.name), h("span", { class: "code" }, stock.code)),
          h("div", { class: "wh-price" }, h("b", { "data-ev": ev("close") }, comma(stock.close), h("small", null, "원")), h("span", { class: dir(stock.chg), "data-ev": ev("chg1d") }, chgText(stock.chg, stock.chg_pct), noteTag(ev("chg1d"), notes))),
          h("div", { class: "seg mode", role: "group", "aria-label": "보기" },
            h("a", { href: `#/stock/${stock.code}`, "aria-current": script ? null : "true" }, "분석"), h("a", { href: `#/stock/${stock.code}?tab=script`, "aria-current": script ? "true" : null }, "원고와 오디오"))),
        h("h1", null, stock.analysis ? stock.analysis.headline : `${stock.name} 브리핑`)),
      script ? scriptView(app, stock) : view.el)));
  if (view) view.layout();

  if (script) { setFocusHandler(null); scroller().scrollTop = 0; return; }

  const focus = ({ id, hold }) => {
    markPressed(id);
    const esc = CSS.escape(id);
    let els = [...root.querySelectorAll(`[data-ev~="${esc}"]:not(.fn)`)].filter((e) => !e.closest(".all-ev"));
    if (!els.length) { view.all.open = true; els = [...view.all.querySelectorAll(`[data-ev~="${esc}"]`)]; }
    if (!els.length) return;
    const sec = els[0].closest(".step");
    // 근거 데이터와 그 문장이 함께 보이도록 단계 단위로 움직인다
    if (sec) (els[0].closest(".all-ev") ? els[0] : sec).scrollIntoView({ block: els[0].closest(".all-ev") ? "center" : "start" });
    else scroller().scrollTop = 0;
    els.forEach((e) => flash(e, hold));
    for (const p of root.querySelectorAll(".sent")) if (p.dataset.evidence.split(" ").includes(id)) flash(p, hold, "hl-sent");
    if (hold) requestAnimationFrame(() => pinPop(id));
  };
  setFocusHandler(focus);
  const go = () => {
    if (params.ev) focus({ id: params.ev, hold: params.hold });
    else if (view.secEls[params.tab]) view.secEls[params.tab].scrollIntoView({ block: "start" });
  };
  go();
  // 웹폰트가 늦게 들어와 줄 수가 바뀌면 위치를 한 번 더 맞춘다
  if ((params.ev || params.tab) && document.fonts.status !== "loaded") document.fonts.ready.then(() => { if (root.contains(view.el)) go(); });
}
