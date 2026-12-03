// 튜토리얼. 실제 버튼을 누르면 다음으로 넘어가는 다섯 장면. 화면 조작을 막거나 대신하지 않는다.
import { h } from "./dom.js";
import { route, getStocks, getStock, getApp, getMarket, getEvidence } from "./store.js";
import { eunNeun } from "./format.js";
import { setChatOpen, suggestHere } from "./chat-panel.js";

// 사용자가 실제로 고른 것. 뒤 장면의 안내와 강조가 이 값을 따라간다
let pick = {};

const $ = (sel) => document.querySelector(sel);
const josa = (w) => `${w}${eunNeun(w)}`;
const market = () => {
  const tab = $('.mk-tab[aria-pressed="true"]');
  return getMarket(tab ? tab.dataset.id : pick.market) || getApp().market[0];
};
const stock = () => (route.code && getStock(route.code)) || getStock(pick.code) || getStocks()[0];
const fact = (key) => stock().facts.find((f) => f.key === key);
const stockHash = (tab = "") => `#/stock/${stock().code}${tab}`;
const answers = () => document.querySelectorAll(".chat .msg.bot:not(.pending)").length;
const marketNote = () => `.reads .fn[data-ev^="m-${market().id}-"]`;

function marketLine() {
  const m = getMarket(pick.market) || getApp().market[0], v = m.chg_pct;
  return `${josa(m.name)} 전 거래일보다 ${v ? `${Math.abs(v).toFixed(2)}% ${v > 0 ? "올랐습니다" : "내렸습니다"}` : "변동이 없었습니다"}.`;
}

// spot: 강조할 곳, hit: 눌렀다고 볼 곳(없으면 spot), take: 누른 것을 기억, home: 대상이 화면에 없을 때 돌아갈 주소
// 글과 선택자는 함수로도 쓴다. 그때그때 고른 지표와 종목에 맞춘다
const SCENES = [
  {
    title: "장이 끝났습니다",
    story: "오늘 분석 업데이트는 당신이 맡았습니다. 먼저 궁금한 시장 지표를 고르고, 설명의 근거를 확인합니다.",
    tasks: [
      { text: "시장 지표를 하나 골라 누르세요", spot: [".mk-tabs"], hit: ".mk-tab", take: (el) => { pick.market = el.dataset.id; }, home: () => "#/" },
      {
        later: "고른 지표의 설명에서 근거 번호를 누르세요",
        text: () => { const fn = $(marketNote()); return fn ? `${market().name} 설명에 붙은 ${fn.textContent}번을 누르세요` : "문장 끝의 작은 번호를 누르세요"; },
        spot: () => [marketNote(), ".reads .fn"], hit: () => ($(marketNote()) ? marketNote() : ".reads .fn"),
        take: (el) => { pick.ev = el.dataset.ev; pick.no = el.textContent; pick.market = market().id; }, home: () => "#/",
      },
    ],
    done: () => {
      const rec = pick.ev && getEvidence(pick.ev);
      if (!rec) return "문장 끝 번호는 근거입니다. 누르면 근거 수치나 기사가 있는 곳을 보여줍니다.";
      return rec.type === "fact" ? `${pick.no}번 근거는 ${rec.item.label} ${rec.item.display}입니다. 기준은 ${rec.item.basis}입니다.` : `${pick.no}번 근거는 ${rec.item.publisher} 기사 제목입니다.`;
    },
  },
  {
    title: "오늘 볼 종목을 고릅니다",
    story: () => `${marketLine()} 이제 자세히 볼 종목 하나를 고릅니다.`,
    tasks: [
      { text: "위 메뉴에서 종목 스튜디오를 누르세요", spot: ['.nav [data-nav="stock"]'] },
      { text: "종목 목록에서 하나를 고르세요", spot: [".rail-list"], hit: ".rail-list a", take: (el) => { pick.code = el.getAttribute("href").match(/stock\/(\w+)/)[1]; }, home: () => "#/stock" },
    ],
    done: () => {
      const s = getStock(pick.code);
      if (!s) return "종목 스튜디오에서 종목별 뉴스, 주가, 펀더멘털을 차례로 읽을 수 있습니다.";
      return `${s.name} 분석을 열었습니다. 요약은 "${s.analysis ? s.analysis.headline : s.brief[0].text}"입니다.`;
    },
  },
  {
    title: "숫자로 확인합니다",
    story: () => { const f = fact("chg20d"); return f ? `${stock().name}의 20거래일 등락률은 ${f.display}입니다. 차트에서도 그런지 확인합니다.` : `${stock().name} 주가를 차트로 확인합니다.`; },
    tasks: [
      { text: "2번 주가 단계를 누르세요", spot: ['.steps [data-step="price"]'], home: () => stockHash() },
      { text: "20거래일이 잘 보이게 1개월을 누르세요", spot: ["#sec-price .pane-ctrl .seg button:first-child"], home: () => stockHash("?tab=price") },
    ],
    done: () => { const f = fact("chg20d"); return f ? `1개월 차트로 20거래일 구간을 볼 수 있습니다. ${f.display}의 기준은 ${f.basis}입니다.` : "기간을 바꿔 가며 흐름을 비교할 수 있습니다."; },
  },
  {
    title: "궁금한 것을 묻습니다",
    story: () => `주가를 봤으니 이번에는 ${stock().name}의 실적을 물어봅니다. 채팅은 어느 화면에서든 열 수 있습니다.`,
    enter: () => setChatOpen(false),
    tasks: [
      { text: "오른쪽 아래 채팅 버튼을 누르세요", spot: () => (route.code ? ["#chat-toggle"] : []), home: () => stockHash() },
      {
        text: "'실적 알려줘'를 누르거나 직접 물어보세요", begin: () => suggestHere(), count: answers,
        spot: () => (route.code ? ['.chat .chat-start [data-q="실적 알려줘"]', ".chat-row"] : []),
        home: () => { setChatOpen(true, false); return route.code ? null : stockHash(); },
      },
    ],
    done: () => {
      const q = [...document.querySelectorAll(".chat .msg.user")].pop(), a = [...document.querySelectorAll(".chat .msg.bot")].pop();
      if (!pick.asked || !q || !a) return "수집한 데이터 안에서만 찾아 답합니다. LLM은 호출하지 않습니다.";
      const n = a.querySelectorAll(".chat-ev li").length;
      return `"${q.textContent}"에 대한 답입니다. ${n ? `근거 ${n}건이 함께 붙어 있습니다.` : "이 질문에는 붙일 근거가 없었습니다."}`;
    },
  },
  {
    title: "원고와 오디오로 확인합니다",
    story: () => `마지막 장면입니다. 지금까지 본 ${stock().name} 분석이 원고로 정리되어 있습니다.`,
    enter: () => setChatOpen(false),
    tasks: [
      { text: "원고와 오디오를 누르세요", spot: ['.mode a[href*="tab=script"]'], home: () => stockHash() },
      { text: () => `${stock().name} 오디오를 재생하세요`, alt: () => `${josa(stock().name)} 오디오 준비 중입니다. 대신 복사하기를 누르세요`, spot: [".script-side button.play-btn", ".script-side .side-actions .btn-line"], take: (el) => { pick.played = el.matches(".play-btn"); }, home: () => stockHash("?tab=script") },
    ],
    done: () => `${pick.played ? `${stock().name} 오디오를 재생했습니다. ` : ""}오늘의 분석 업데이트를 모두 살펴봤습니다. 다른 종목도 같은 순서로 볼 수 있습니다.`,
  },
];

const val = (x) => (typeof x === "function" ? x() : x);

let on = false, scene = -1, task = 0, finished = false, pausing = false, base = 0, missingSince = 0, scrolled = false;
let labels = [];
let ring, card, timer = 0, opener = null, doneText = "";

const visible = (el) => el.getClientRects().length > 0;
function findSpot(t) {
  for (const [i, sel] of val(t.spot).entries()) {
    // 오디오 확인이 끝나기 전에는 대안을 고르지 않는다
    if (i && t.alt && !document.querySelector(".script-side .play-btn.off, .script-side .audio-error")) return null;
    const el = [...document.querySelectorAll(sel)].find(visible);
    if (el) return { el, alt: Boolean(i && t.alt) };
  }
  return null;
}

function button(text, cls, onclick) {
  return h("button", { class: `btn ${cls}`, type: "button", onclick }, text);
}

function draw() {
  const sc = SCENES[scene], last = scene === SCENES.length - 1;
  const close = h("button", { class: "tour-x", type: "button", "aria-label": "튜토리얼 닫기", onclick: stop }, "×");
  card.replaceChildren(close,
    h("p", { class: "tour-no" }, `장면 ${scene + 1} / ${SCENES.length}`),
    h("div", { class: "tour-bar", "aria-hidden": "true" }, SCENES.map((_, i) => h("i", { class: i < scene || (i === scene && finished) ? "full" : i === scene ? "now" : null }))),
    h("h2", { tabindex: "-1" }, sc.title),
    h("p", { class: "tour-story" }, finished ? doneText : val(sc.story)),
    h("ol", { class: "tour-tasks" }, sc.tasks.map((t, i) => {
      const ok = finished || i < task || (i === task && pausing);
      return h("li", { class: ok ? "ok" : i === task ? "now" : null }, h("span", { class: "tour-mark", "aria-hidden": "true" }, ok ? "✓" : String(i + 1)), h("span", { class: "tour-text" }, labels[i] || (i > task && t.later) || val(t.text)), ok ? h("span", { class: "sr" }, " 완료") : null);
    })),
    h("div", { class: "tour-act" },
      finished
        ? (last ? [button("처음부터", "btn-line", () => go(0)), button("마치기", "btn-primary", stop)] : button("다음 장면", "btn-primary", () => go(scene + 1)))
        : [h("button", { class: "tour-back btn btn-line", type: "button", hidden: true, onclick: back }, "이 장면으로 돌아가기"), h("button", { class: "tour-skip", type: "button", onclick: () => complete(true) }, "건너뛰기")]));
}

function begin(i) {
  task = i; pausing = false; missingSince = 0; scrolled = false;
  const t = SCENES[scene].tasks[i];
  if (t.begin) t.begin();
  base = t.count ? t.count() : 0;
  draw();
}

function go(i) {
  clearTimeout(timer);
  if (i === 0) {
    pick = {};
    if (route.name !== "home") location.hash = "#/";
  }
  scene = i; finished = false; labels = [];
  if (SCENES[i].enter) SCENES[i].enter();
  begin(0);
  card.querySelector("h2").focus({ preventScroll: true });
}

function back() {
  const t = SCENES[scene].tasks[task];
  const to = t.home && t.home();
  if (to) location.hash = to;
  missingSince = 0; scrolled = false;
}

// 누른 결과를 볼 수 있게 잠깐 강조를 걷고 넘어간다
function complete(skip = false) {
  if (pausing || finished || scene < 0) return;
  pausing = true;
  // 끝낸 일의 글은 그때 고른 값으로 남긴다
  const cur = card.querySelector(".tour-tasks .now .tour-text");
  labels[task] = cur ? cur.textContent : "";
  const end = task === SCENES[scene].tasks.length - 1;
  if (end) { finished = true; pausing = false; doneText = val(SCENES[scene].done); draw(); return; }
  draw();
  timer = setTimeout(() => begin(task + 1), skip ? 0 : 1100);
}

function onClick(e) {
  if (scene < 0 || finished || pausing || !(e.target instanceof Element) || card.contains(e.target)) return;
  const t = SCENES[scene].tasks[task];
  if (t.count) return;
  const found = findSpot(t);
  const hit = t.hit ? e.target.closest(val(t.hit)) : found && found.el.contains(e.target) && found.el;
  if (!hit) return;
  if (t.take) t.take(hit);
  complete();
}

function onKey(e) {
  if (e.key === "Escape" && !e.isComposing) stop();
}

// 스크롤, 화면 전환, 채팅 열림을 따로 듣지 않고 켜져 있는 동안만 위치를 따라간다
function follow() {
  if (!on) return;
  requestAnimationFrame(follow);
  const t = scene >= 0 && !finished && !pausing ? SCENES[scene].tasks[task] : null;
  if (t && t.count && t.count() > base) { pick.asked = true; complete(); return; }
  const found = t && findSpot(t);
  ring.hidden = !found;
  if (!t) return;
  const backBtn = card.querySelector(".tour-back");
  if (!found) {
    missingSince = missingSince || performance.now();
    if (backBtn && t.home) backBtn.hidden = performance.now() - missingSince < 1200;
    return;
  }
  missingSince = 0;
  if (backBtn) backBtn.hidden = true;
  const label = card.querySelector(".tour-tasks .now .tour-text"), text = val(found.alt ? t.alt : t.text);
  if (label && label.textContent !== text) label.textContent = text;
  const tale = card.querySelector(".tour-story"), story = val(SCENES[scene].story);
  if (tale.textContent !== story) tale.textContent = story;
  if (!scrolled) {
    scrolled = true;
    if (found.el.closest("#content")) {
      const b = found.el.getBoundingClientRect(), c = card.getBoundingClientRect();
      const covered = b.right > c.left && b.left < c.right && b.bottom > c.top;
      if (b.top < 110 || b.bottom > innerHeight - 20 || covered) found.el.scrollIntoView({ block: b.height > innerHeight / 2 ? "start" : "center" });
    }
  }
  const r = found.el.getBoundingClientRect(), p = 6;
  Object.assign(ring.style, { left: `${r.left - p}px`, top: `${r.top - p}px`, width: `${r.width + p * 2}px`, height: `${r.height + p * 2}px`, borderRadius: found.el.matches(".fab") ? "50%" : "" });
  // 카드는 왼쪽 아래가 기본이고, 강조한 곳을 가리면 오른쪽으로 옮긴다
  // 각주는 번호만이 아니라 그 문장이 있는 단까지 비워 둔다
  const area = (found.el.closest(".read") || found.el).getBoundingClientRect();
  const under = area.left < 380 && area.bottom > innerHeight - card.offsetHeight - 40;
  card.classList.toggle("right", under && !document.body.classList.contains("chat-open"));
}

export function startTour() {
  if (on) return;
  on = true; scene = -1; task = 0; finished = false; pausing = false;
  opener = document.activeElement;
  ring = h("div", { class: "tour-ring", hidden: true, "aria-hidden": "true" });
  card = h("section", { class: "tour-card", role: "region", "aria-label": "튜토리얼", "aria-live": "polite" });
  document.body.append(ring, card);
  document.addEventListener("click", onClick, true);
  document.addEventListener("keydown", onKey);
  document.body.classList.add("tour-on");
  go(0);
  follow();
}

export function stop() {
  on = false;
  clearTimeout(timer);
  document.removeEventListener("click", onClick, true);
  document.removeEventListener("keydown", onKey);
  document.body.classList.remove("tour-on");
  ring.remove(); card.remove();
  if (opener && opener.isConnected) opener.focus({ preventScroll: true });
}

// 첫 화면에서 한 번 묻는다. 같은 탭에서는 다시 묻지 않는다
const KEY = "fincast.welcome";
export function welcome() {
  try { if (sessionStorage.getItem(KEY)) return; } catch { /* 저장을 못 읽으면 그냥 묻는다 */ }
  const dlg = h("dialog", { class: "welcome", "aria-labelledby": "welcome-t" },
    h("p", { class: "tour-no" }, "FINCAST"),
    h("h2", { id: "welcome-t" }, "장 마감 후 분석 업데이트"),
    h("p", { class: "tour-story" }, `${getApp().meta.as_of} 종가 기준 분석이 준비되어 있습니다. 처음이신가요? 다섯 장면으로 사용법을 안내해 드립니다.`),
    h("div", { class: "welcome-act" },
      button("튜토리얼 하기", "btn-primary", () => dlg.close("tour")),
      button("바로 접속하기", "btn-line", () => dlg.close("enter"))));
  dlg.addEventListener("close", () => {
    try { sessionStorage.setItem(KEY, "1"); } catch { /* 저장 실패는 무시 */ }
    dlg.remove();
    if (dlg.returnValue === "tour") startTour();
  });
  document.body.append(dlg);
  dlg.showModal();
}
