// 근거 각주. 문장 끝에 작은 번호만 두고, 내용은 hover 미리보기와 데이터 영역의 같은 번호로 잇는다.
import { h } from "./dom.js";
import { getEvidence, route, getStock } from "./store.js";
import { hm } from "./format.js";

let pressedId = null;
let focusHandler = null;

export function setFocusHandler(fn) {
  focusHandler = fn;
  pressedId = null;
  hidePop();
}

// 화면 하나(또는 채팅 답변 하나) 안에서 근거 ID에 처음 나온 순서대로 번호를 붙인다
export function makeNotes(sentences) {
  const notes = new Map();
  for (const s of sentences) for (const id of s.evidence) if (!notes.has(id) && getEvidence(id)) notes.set(id, notes.size + 1);
  return notes;
}

function popBody(rec) {
  const who = rec.scope === "stock" ? getStock(rec.code).name : "시장";
  const idLine = h("div", { class: "pop-id" }, rec.id);
  if (rec.type === "fact") {
    const label = rec.scope === "market" ? rec.item.label : `${who} ${rec.item.label}`;
    return [h("div", { class: "pop-label" }, label), h("div", { class: "pop-val" }, rec.item.display),
      h("div", { class: "pop-meta" }, rec.source ? `${rec.item.basis}, ${rec.source}` : rec.item.basis), idLine];
  }
  return [h("div", { class: "pop-label" }, `${who} 기사`), h("div", { class: "pop-title" }, rec.item.title),
    h("div", { class: "pop-meta" }, `${rec.item.publisher}, ${hm(rec.item.published_at)}`), idLine];
}

const pop = () => document.getElementById("pop");
let pinned = null;

export function showPop(anchor, id) {
  const rec = getEvidence(id);
  if (!rec) return;
  const el = pop();
  el.replaceChildren(...popBody(rec));
  el.hidden = false;
  const a = anchor.getBoundingClientRect();
  const w = el.offsetWidth, ht = el.offsetHeight;
  // 종목 화면에서는 읽던 글을 가리지 않게 글 영역 바깥에 띄운다
  const pane = anchor.closest(".step-text");
  const edge = pane ? pane.getBoundingClientRect().right + 12 : 0;
  if (pane && edge + w < window.innerWidth) {
    el.style.left = `${edge}px`;
    el.style.top = `${Math.max(12, Math.min(window.innerHeight - ht - 12, a.top - 24))}px`;
    return;
  }
  el.style.left = `${Math.max(12, Math.min(window.innerWidth - w - 12, a.left + a.width / 2 - w / 2))}px`;
  el.style.top = `${a.bottom + 10 + ht > window.innerHeight ? a.top - ht - 10 : a.bottom + 10}px`;
}

export function hidePop() {
  pinned = null;
  const el = pop();
  if (el) el.hidden = true;
}

// 캡처용(hold=1): 미리보기를 열린 채로 둔다
export function pinPop(id) {
  const a = document.querySelector(`.main .fn[data-ev="${CSS.escape(id)}"]`);
  if (!a) return;
  pinned = [a, id];
  showPop(a, id);
}

// 화면은 #content 안에서만 스크롤된다
document.getElementById("content").addEventListener("scroll", () => { if (pinned) showPop(...pinned); else if (pop()) pop().hidden = true; }, { passive: true });

export function markPressed(id) {
  pressedId = id;
  for (const c of document.querySelectorAll(".fn")) c.setAttribute("aria-pressed", String(c.dataset.ev === id));
}

// 1.8초 동안 강조. hold이면 유지한다
export function flash(el, hold = false, cls = "hl") {
  if (!el) return;
  el.classList.add(cls);
  if (!hold) setTimeout(() => el.classList.remove(cls), 1800);
}

export function activate(id, { hold = false } = {}) {
  const rec = getEvidence(id);
  if (!rec) return;
  hidePop();
  const q = `?ev=${id}${hold ? "&hold=1" : ""}`;
  const here = rec.scope === "market" ? route.name === "home" : route.name === "stock" && route.code === rec.code;
  if (here && focusHandler) focusHandler({ id, hold });
  else location.hash = rec.scope === "market" ? `#/${q}` : `#/stock/${rec.code}${q}`;
}

export function renderNote(id, no) {
  const rec = getEvidence(id);
  if (!rec) {
    console.warn("근거 ID가 인덱스에 없어 각주를 그리지 않습니다:", id);
    return null;
  }
  const label = rec.type === "fact" ? `${rec.item.label} ${rec.item.display}` : rec.item.title;
  const b = h("button", {
    class: "fn", type: "button", "data-ev": id, "aria-label": `근거 ${no}: ${label}`, "aria-pressed": String(pressedId === id),
    onclick: () => activate(id), onmouseenter: () => showPop(b, id), onfocus: () => showPop(b, id),
    onmouseleave: () => { if (!pinned) hidePop(); }, onblur: () => { if (!pinned) hidePop(); },
  }, String(no));
  return b;
}

// 데이터 쪽에 붙는 같은 번호. 인용되지 않은 근거에는 붙지 않는다
export function noteTag(id, notes) {
  const n = notes && notes.get(id);
  return n ? h("span", { class: "fn-tag", "aria-label": `각주 ${n}` }, String(n)) : null;
}

// 마지막 낱말과 각주가 줄바꿈으로 떨어지지 않게 묶는다
export function renderSentence(sentence, { notes = null } = {}) {
  const p = h("p", { class: `sent sent-${sentence.kind}`, "data-sid": sentence.id, "data-evidence": sentence.evidence.join(" ") });
  const fns = notes ? sentence.evidence.map((id) => notes.has(id) && renderNote(id, notes.get(id))).filter(Boolean) : [];
  if (!fns.length) { p.append(sentence.text); return p; }
  const cut = sentence.text.lastIndexOf(" ") + 1;
  p.append(sentence.text.slice(0, cut), h("span", { class: "tail" }, sentence.text.slice(cut), fns));
  return p;
}
