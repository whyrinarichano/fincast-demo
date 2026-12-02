import { h } from "../dom.js";
import { getApp } from "../store.js";
import { comma, chgText, dir, hm, pct, arrow, shares } from "../format.js";
import { renderSentence, makeNotes, noteTag, setFocusHandler, flash, markPressed, pinPop } from "../evidence.js";
import { sparkline, areaChart } from "../chart.js";
import { detectAudio } from "../audio.js";

const NOTICE = "해석은 개발 단계에서 Claude가 수치와 기사 제목만 보고 작성했습니다. 기사 본문은 읽지 않았고 투자 판단은 담지 않습니다.";

function marketPanel(app, notes) {
  const host = h("div");
  const tabs = h("div", { class: "mk-tabs", role: "group", "aria-label": "시장 지표 선택" });
  const pick = (id) => {
    const m = app.market.find((x) => x.id === id);
    for (const b of tabs.children) b.setAttribute("aria-pressed", String(b.dataset.id === id));
    host.replaceChildren();
    const inner = h("div");
    host.append(inner);
    areaChart(inner, m, 188);
  };
  tabs.append(...app.market.map((m) => h("button", { type: "button", class: "mk-tab", "data-id": m.id, "data-ev": m.facts.map((f) => f.id).join(" "), "aria-pressed": "false", onclick: () => pick(m.id) },
    h("span", { class: "mk-name" }, m.name, m.facts.map((f) => noteTag(f.id, notes))),
    h("span", { class: "mk-val" }, comma(m.close, 2)),
    h("span", { class: `mk-chg ${dir(m.chg)}` }, chgText(m.chg, m.chg_pct, 2)),
  )));
  const el = h("section", { class: "panel market-panel", "aria-label": "시장 지표" }, tabs, host);
  return { el, pick };
}

function episodeCard(app) {
  const row = (st, i) => {
    const state = h("span", { class: "ep-state" }, "원고");
    detectAudio(app, st.code).then((url) => { if (url) { state.textContent = "듣기"; state.classList.add("on"); } });
    return h("li", null, h("a", { href: `#/stock/${st.code}?tab=script` },
      h("span", { class: "ep-no" }, String(i + 1).padStart(2, "0")),
      h("span", { class: "ep-body" }, h("b", null, st.name), h("span", null, st.analysis ? st.analysis.headline : st.brief[0].text)),
      state));
  };
  const status = h("p", { class: "ep-status" }, `종목별 ${app.stocks.length}편, 원고 완성`);
  Promise.all(app.stocks.map((s) => detectAudio(app, s.code))).then((r) => {
    const n = r.filter(Boolean).length;
    status.textContent = `종목별 ${app.stocks.length}편, 원고 완성, ${n ? `오디오 ${n}편` : "오디오 준비 중"}`;
  });
  return h("section", { class: "panel episode" },
    h("div", { class: "ep-head" }, h("h2", null, "오늘의 에피소드"), status),
    h("ol", { class: "ep-list" }, app.stocks.map(row)),
    app.stocks.length ? h("a", { class: "btn btn-line", href: `#/stock/${app.stocks[0].code}` }, "첫 종목부터 읽기") : null);
}

// 헤드라인 안의 시장 이름 하나만 강조색으로 쓴다
function headline(text, names) {
  const n = names.find((x) => text.includes(x));
  if (!n) return h("h1", null, text);
  const i = text.indexOf(n);
  return h("h1", null, text.slice(0, i), h("em", null, n), text.slice(i + n.length));
}

function stockTable(app) {
  const F = (s, k) => s.facts.find((f) => f.key === k);
  const pctCell = (f) => h("td", { class: `r ${f ? dir(f.value) : ""}` }, f ? pct(f.value) : "-");
  const plain = (f) => h("td", { class: "r" }, f ? f.display : "-");
  const flow = (f) => h("td", { class: `r ${f ? dir(f.value) : ""}` }, f ? shares(f.value) : "-");
  const go = (s) => { location.hash = `#/stock/${s.code}`; };
  return h("div", { class: "panel table-wrap" }, h("table", { class: "stock-table" },
    h("thead", null, h("tr", null, [["종목"], ["종가", 1], ["전일 대비", 1], ["5거래일", 1], ["20거래일", 1], ["60거래일 추이", 2], ["영업이익률", 1], ["ROE", 1], ["PER", 1], ["외국인 5일", 1], ["기관 5일", 1], ["기사", 1]].map(([t, r]) => h("th", { class: r === 1 ? "r" : r === 2 ? "c" : null, scope: "col" }, t)))),
    h("tbody", null, app.stocks.map((s) => h("tr", { onclick: () => go(s) },
      h("td", null, h("a", { href: `#/stock/${s.code}`, onclick: (e) => e.stopPropagation() }, s.name), h("span", { class: "code" }, s.code)),
      h("td", { class: "r strong" }, comma(s.close)),
      h("td", { class: `r ${dir(s.chg)}` }, `${arrow(s.chg)} ${pct(s.chg_pct)}`),
      pctCell(F(s, "chg5d")), pctCell(F(s, "chg20d")),
      h("td", { class: "c" }, sparkline(s.prices.slice(-60).map((p) => p[4]), { w: 132, h: 34, cls: dir(F(s, "chg20d") ? F(s, "chg20d").value : 0) })),
      plain(F(s, "q_opm")), plain(F(s, "roe")), plain(F(s, "per")),
      flow(F(s, "flow_foreign5")), flow(F(s, "flow_org5")),
      h("td", { class: "r" }, String(s.news.length)),
    )))));
}

export function render(root, params) {
  const app = getApp();
  const an = app.market_analysis;
  const cols = an ? an.sections : [{ key: "brief", label: "시장 요약", sentences: app.market_brief }];
  const notes = makeNotes(cols.flatMap((c) => c.sentences));
  const market = marketPanel(app, notes);

  root.append(h("div", { class: "home" },
    h("div", { class: "hero" },
      h("div", { class: "hero-main" },
        an ? h("p", { class: "eyebrow" }, app.episode.title) : null,
        headline(an ? an.headline : app.episode.title, app.market.map((m) => m.name)),
        market.el,
      ),
      episodeCard(app),
    ),
    h("section", { class: "reads" }, cols.map((c) => h("div", { class: "read" }, h("h2", null, c.label), c.sentences.map((x) => renderSentence(x, { notes }))))),
    an ? h("p", { class: "fine" }, NOTICE) : null,
    h("section", { class: "block" },
      h("div", { class: "sec-head" }, h("h2", null, "오늘의 종목"), h("span", null, "행을 누르면 종목 스튜디오가 열립니다. 추이 색은 20거래일 등락 방향입니다.")),
      app.stocks.length ? stockTable(app) : h("p", { class: "state" }, "수집된 종목이 없습니다")),
    h("section", { class: "block" },
      h("div", { class: "sec-head" }, h("h2", null, "시장 기사"), h("span", null, `제목 ${app.market_news.length}건, 누르면 원문으로 이동합니다`)),
      app.market_news.length ? h("ul", { class: "panel mnews" }, app.market_news.map((n) => h("li", { "data-ev": n.id },
        noteTag(n.id, notes) || h("span", { class: "fn-tag none" }),
        h("div", null, h("a", { href: n.url, target: "_blank", rel: "noopener noreferrer" }, n.title), h("div", { class: "news-meta" }, `${n.publisher}, ${hm(n.published_at)}`))))) : h("p", { class: "state" }, "수집된 기사 제목이 없습니다.")),
  ));
  market.pick(app.market[0].id);

  const focus = ({ id, hold }) => {
    markPressed(id);
    const el = root.querySelector(`[data-ev~="${CSS.escape(id)}"]:not(.fn)`);
    const m = id.match(/^m-([a-z0-9]+)-/);
    if (m && app.market.some((x) => x.id === m[1])) market.pick(m[1]);
    if (el) { el.scrollIntoView({ block: "center" }); flash(el, hold); }
    if (hold) requestAnimationFrame(() => pinPop(id));
  };
  setFocusHandler(focus);
  if (params.ev) focus({ id: params.ev, hold: params.hold });
}
