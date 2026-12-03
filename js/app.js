// app.json 로드, 해시 라우터, 티커, 상단바와 채팅 토글
import { h } from "./dom.js";
import { load, getApp, route } from "./store.js";
import { comma, pct, dir, arrow } from "./format.js";
import { setFocusHandler } from "./evidence.js";
import { detectAudio } from "./audio.js";
import { initChat, setChatOpen, toggleChat, isOpenSaved, setChatContext, ask } from "./chat-panel.js";
import { startTour, welcome } from "./tour.js";

const main = document.getElementById("main");

function parseHash() {
  const raw = location.hash.replace(/^#/, "") || "/";
  // 질문 문장에 물음표가 들어올 수 있어 첫 번째 물음표에서만 나눈다
  const at = raw.indexOf("?");
  const path = at < 0 ? raw : raw.slice(0, at), query = at < 0 ? "" : raw.slice(at + 1);
  const params = Object.fromEntries(new URLSearchParams(query));
  return { seg: path.split("/").filter(Boolean), params };
}

function renderTicker(app) {
  const chg = (v) => h("span", { class: `tk-chg ${dir(v)}` }, `${arrow(v)} ${pct(Math.abs(v)).replace("+", "")}`);
  document.getElementById("ticker").replaceChildren(h("div", { class: "ticker-in" },
    app.market.map((m) => h("a", { class: "tk", href: `#/?ev=m-${m.id}-close` }, h("span", { class: "tk-name" }, m.name.replace(" 환율", "").replace(" 종합", "")), h("b", null, comma(m.close, 2)), chg(m.chg_pct))),
    h("span", { class: "tk-sep", "aria-hidden": "true" }),
    app.stocks.map((s) => h("a", { class: "tk", href: `#/stock/${s.code}` }, h("span", { class: "tk-name" }, s.name), chg(s.chg_pct)))));
}

async function show() {
  const { seg, params } = parseHash();
  const app = getApp();
  // 종목 없이 들어온 스튜디오는 첫 종목으로 보낸다(옛 #/studio 경로 포함)
  if (seg.length === 1 && (seg[0] === "stock" || seg[0] === "studio") && app.stocks.length) {
    location.replace(`#/stock/${app.stocks[0].code}${seg[0] === "studio" ? "?tab=script" : ""}`);
    return;
  }
  setFocusHandler(null);
  main.replaceChildren();
  let name = "none", code = null;
  if (seg.length === 0) name = "home";
  else if (seg[0] === "stock" && seg.length === 2) { name = "stock"; code = seg[1]; }
  else if (seg[0] === "selftest" && seg.length === 1) name = "selftest";
  route.name = name; route.code = code;

  for (const a of document.querySelectorAll("[data-nav]")) {
    if (a.dataset.nav === name) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  }
  setChatContext(code && app.stocks.some((s) => s.code === code) ? code : null);
  if (name === "none") {
    main.append(h("div", { class: "state" }, h("p", null, "없는 화면입니다"), h("p", null, h("a", { href: "#/" }, "홈으로"))));
    return;
  }
  const m = await import(`./views/${name}.js`);
  if (!params.ev && !params.tab) document.getElementById("content").scrollTop = 0;
  m.render(main, { code, ev: params.ev || null, hold: params.hold === "1", tab: params.tab || null, range: params.range || null });
  // 캡처와 공유용: ?chat=1 은 패널을 열고, ?ask=질문1|질문2 는 차례로 물어본다
  if (params.chat === "1" || params.ask) setChatOpen(true, false);
  if (params.ask) ask(params.ask.split("|"));
  // 공유용: ?tour=1 은 튜토리얼을 연 채로 시작한다
  if (params.tour === "1") startTour();
}

async function boot() {
  try {
    await load();
  } catch (e) {
    console.error(e);
    main.replaceChildren(h("p", { class: "state" }, "데이터 파일을 읽지 못했습니다. 구현 폴더에서 ", h("code", null, "python3 scripts/collect.py && python3 scripts/build.py"), "를 실행했는지, ", h("code", null, "python3 -m http.server"), "로 열었는지 확인하세요."));
    return;
  }
  const app = getApp();
  // 오디오가 있는 종목을 앞에 둔다. 나머지는 원래 순서를 지킨다
  // 확인이 1.5초 넘게 걸리면 그때까지 찾은 것만 반영하고 화면부터 그린다
  const has = new Set();
  const checks = Promise.all(app.stocks.map(async (s) => { if (await detectAudio(app, s.code)) has.add(s.code); }));
  await Promise.race([checks, new Promise((done) => setTimeout(done, 1500))]);
  app.stocks.sort((a, b) => has.has(b.code) - has.has(a.code));
  const asof = document.getElementById("asof");
  asof.textContent = `${app.meta.as_of} 종가 기준`;
  asof.title = `수집 시각 ${app.meta.collected_at}`;
  renderTicker(app);
  initChat(document.getElementById("chat"));
  document.getElementById("chat-toggle").addEventListener("click", toggleChat);
  document.getElementById("tour-start").addEventListener("click", startTour);
  setChatOpen(isOpenSaved(), false);
  window.addEventListener("hashchange", show);
  await show();
  // 공유 주소로 특정 화면에 들어온 사람에게는 묻지 않는다
  if (/^#?\/?$/.test(location.hash)) welcome();
}

boot();
