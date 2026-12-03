// 튜토리얼. 실제 버튼을 누르면 다음으로 넘어가는 다섯 장면. 화면 조작을 막거나 대신하지 않는다.
import { h } from "./dom.js";
import { route, getStocks } from "./store.js";
import { setChatOpen } from "./chat-panel.js";

const stockHash = (tab = "") => `#/stock/${route.code || getStocks()[0].code}${tab}`;
const asked = () => document.querySelectorAll(".chat .msg.user").length;

// spot: 강조할 곳(앞에서부터 보이는 것), hit: 눌렀다고 볼 곳(없으면 spot), home: 대상이 화면에 없을 때 돌아갈 주소
const SCENES = [
  {
    title: "장이 끝났습니다",
    story: "오늘 분석 업데이트는 당신이 맡았습니다. 첫 질문은 늘 같습니다. 오늘 시장은 어땠을까요?",
    tasks: [
      { text: "시장 지표를 하나 골라 누르세요", spot: [".mk-tabs"], hit: ".mk-tab", home: () => "#/" },
      { text: "문장 끝의 작은 번호를 누르세요", spot: ['.reads .fn[data-ev^="m-"]', ".reads .fn"], hit: ".reads .fn", home: () => "#/" },
    ],
    done: "번호는 그 문장의 근거입니다. 누르면 근거 수치나 기사가 있는 곳을 보여줍니다.",
  },
  {
    title: "오늘 볼 종목을 고릅니다",
    story: "시장 분위기는 잡혔습니다. 이제 자세히 분석할 종목 하나를 고릅니다.",
    tasks: [
      { text: "위 메뉴에서 종목 스튜디오를 누르세요", spot: ['.nav [data-nav="stock"]'] },
      { text: "종목 목록에서 하나를 고르세요", spot: [".rail-list"], hit: ".rail-list a", home: () => "#/stock" },
    ],
    done: "고른 종목을 뉴스, 주가, 펀더멘털, 종합 순서로 읽을 수 있습니다.",
  },
  {
    title: "숫자로 확인합니다",
    story: "제목만 보고 말할 수는 없습니다. 주가가 실제로 어떻게 움직였는지 확인합니다.",
    tasks: [
      { text: "2번 주가 단계를 누르세요", spot: ['.steps [data-step="price"]'], home: () => stockHash() },
      { text: "차트 기간을 바꿔 보세요", spot: ["#sec-price .pane-ctrl .seg"], hit: "#sec-price .pane-ctrl .seg button", home: () => stockHash("?tab=price") },
    ],
    done: "기간을 바꾸면 같은 종가도 다르게 보입니다. 20일선과 60일선도 켜고 끌 수 있습니다.",
  },
  {
    title: "궁금한 것을 묻습니다",
    story: "분석을 읽다 생긴 궁금한 점을 물어봅니다. 답에도 근거가 붙습니다.",
    enter: () => setChatOpen(false),
    tasks: [
      { text: "질문하기를 누르세요", spot: ["#chat-toggle"] },
      { text: "추천 질문을 누르거나 직접 물어보세요", spot: [".chat .suggest", ".chat-row"], count: asked, home: () => { setChatOpen(true, false); return null; } },
    ],
    done: "수집한 데이터 안에서만 찾아 답합니다. LLM은 호출하지 않습니다.",
  },
  {
    title: "원고와 오디오로 확인합니다",
    story: "마지막 장면입니다. 지금까지 본 분석이 원고로 정리되어 있습니다.",
    enter: () => setChatOpen(false),
    tasks: [
      { text: "원고와 오디오를 누르세요", spot: ['.mode a[href*="tab=script"]'], home: () => stockHash() },
      { text: "재생 버튼을 누르세요", alt: "이 종목은 오디오 준비 중입니다. 대신 복사하기로 원고를 가져가세요", spot: [".script-side button.play-btn", ".script-side .side-actions .btn-line"], home: () => stockHash("?tab=script") },
    ],
    done: "오늘의 분석 업데이트를 모두 살펴봤습니다. 다른 종목도 같은 순서로 볼 수 있습니다.",
  },
];

let on = false, scene = -1, task = 0, finished = false, pausing = false, base = 0, missingSince = 0, scrolled = false;
let ring, card, timer = 0, opener = null;

const visible = (el) => el.getClientRects().length > 0;
function findSpot(t) {
  for (const [i, sel] of t.spot.entries()) {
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
  const intro = scene < 0, sc = SCENES[scene], last = scene === SCENES.length - 1;
  const close = h("button", { class: "tour-x", type: "button", "aria-label": "튜토리얼 닫기", onclick: stop }, "×");
  if (intro) {
    card.replaceChildren(close,
      h("p", { class: "tour-no" }, "튜토리얼"),
      h("h2", { tabindex: "-1" }, "장 마감 후 분석 업데이트"),
      h("p", { class: "tour-story" }, "장이 끝나고 오늘 종가 기준으로 분석을 업데이트할 시간입니다. 다섯 장면을 직접 눌러 보며 따라가 보세요."),
      h("div", { class: "tour-act" }, button("시작하기", "btn-primary", () => go(0))));
    return;
  }
  card.replaceChildren(close,
    h("p", { class: "tour-no" }, `장면 ${scene + 1} / ${SCENES.length}`),
    h("div", { class: "tour-bar", "aria-hidden": "true" }, SCENES.map((_, i) => h("i", { class: i < scene || (i === scene && finished) ? "full" : i === scene ? "now" : null }))),
    h("h2", { tabindex: "-1" }, sc.title),
    h("p", { class: "tour-story" }, finished ? sc.done : sc.story),
    h("ol", { class: "tour-tasks" }, sc.tasks.map((t, i) => {
      const ok = finished || i < task || (i === task && pausing);
      return h("li", { class: ok ? "ok" : i === task ? "now" : null }, h("span", { class: "tour-mark", "aria-hidden": "true" }, ok ? "✓" : String(i + 1)), h("span", { class: "tour-text" }, t.text), ok ? h("span", { class: "sr" }, " 완료") : null);
    })),
    h("div", { class: "tour-act" },
      finished
        ? (last ? [button("처음부터", "btn-line", () => go(0)), button("마치기", "btn-primary", stop)] : button("다음 장면", "btn-primary", () => go(scene + 1)))
        : [h("button", { class: "tour-back btn btn-line", type: "button", hidden: true, onclick: back }, "이 장면으로 돌아가기"), h("button", { class: "tour-skip", type: "button", onclick: () => complete(true) }, "건너뛰기")]));
}

function begin(i) {
  task = i; pausing = false; missingSince = 0; scrolled = false;
  const t = SCENES[scene].tasks[i];
  base = t.count ? t.count() : 0;
  draw();
}

function go(i) {
  clearTimeout(timer);
  scene = i; finished = false;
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
  const end = task === SCENES[scene].tasks.length - 1;
  if (end) { finished = true; pausing = false; draw(); return; }
  draw();
  timer = setTimeout(() => begin(task + 1), skip ? 0 : 1100);
}

function onClick(e) {
  if (scene < 0 || finished || pausing || !(e.target instanceof Element) || card.contains(e.target)) return;
  const t = SCENES[scene].tasks[task];
  if (t.count) return;
  const found = findSpot(t);
  const hit = t.hit ? e.target.closest(t.hit) : found && found.el.contains(e.target);
  if (hit) complete();
}

function onKey(e) {
  if (e.key === "Escape" && !e.isComposing) stop();
}

// 스크롤, 화면 전환, 채팅 열림을 따로 듣지 않고 켜져 있는 동안만 위치를 따라간다
function follow() {
  if (!on) return;
  requestAnimationFrame(follow);
  const t = scene >= 0 && !finished && !pausing ? SCENES[scene].tasks[task] : null;
  if (t && t.count && t.count() > base) { complete(); return; }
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
  const label = card.querySelector(".tour-tasks .now .tour-text"), text = found.alt ? t.alt : t.text;
  if (label && label.textContent !== text) label.textContent = text;
  if (!scrolled) {
    scrolled = true;
    if (found.el.closest("#content")) {
      const b = found.el.getBoundingClientRect(), c = card.getBoundingClientRect();
      const covered = b.right > c.left && b.left < c.right && b.bottom > c.top;
      if (b.top < 110 || b.bottom > innerHeight - 20 || covered) found.el.scrollIntoView({ block: b.height > innerHeight / 2 ? "start" : "center" });
    }
  }
  const r = found.el.getBoundingClientRect(), p = 6;
  Object.assign(ring.style, { left: `${r.left - p}px`, top: `${r.top - p}px`, width: `${r.width + p * 2}px`, height: `${r.height + p * 2}px` });
  // 강조한 곳이 카드 밑에 있으면 카드를 반대쪽으로 옮긴다
  const chat = document.body.classList.contains("chat-open");
  card.classList.toggle("left", chat || (r.right > innerWidth - 400 && r.bottom > innerHeight - 340 && r.left > 400));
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
  draw();
  card.querySelector("h2").focus({ preventScroll: true });
  follow();
}

export function stop() {
  on = false;
  clearTimeout(timer);
  document.removeEventListener("click", onClick, true);
  document.removeEventListener("keydown", onKey);
  ring.remove(); card.remove();
  if (opener && opener.isConnected) opener.focus({ preventScroll: true });
}
