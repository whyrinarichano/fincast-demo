// 채팅 패널 UI. 대화는 메모리에만 둔다(새로고침하면 사라지고, 경로가 바뀌어도 유지).
import { h } from "./dom.js";
import { answer } from "./chat.js";
import { renderSentence, makeNotes } from "./evidence.js";
import { getApp, getEvidence, getStock } from "./store.js";
import { hm } from "./format.js";

const KEY = "fincast.chat";
let aside, list, input, ctxTag, startBox;
let ctxCode = null;
let started = false;

export function isOpenSaved() {
  try { return sessionStorage.getItem(KEY) === "1"; } catch { return false; }
}

export function setChatOpen(open, focus = true) {
  aside.hidden = !open;
  document.body.classList.toggle("chat-open", open);
  document.getElementById("chat-toggle").setAttribute("aria-expanded", String(open));
  try { sessionStorage.setItem(KEY, open ? "1" : "0"); } catch { /* 저장 실패는 무시 */ }
  if (open && focus && input) input.focus({ preventScroll: true });
}

export function toggleChat() {
  setChatOpen(aside.hidden);
}

function suggestions() {
  const st = ctxCode ? getStock(ctxCode) : null;
  return st
    ? [`${st.name} 오늘 어땠어?`, "왜 움직였어?", "실적 알려줘", `${getApp().stocks.length}개 종목 중 오늘 가장 많이 오른 건?`]
    : ["코스피 오늘 어땠어?", "삼성전자 요약해줘", "환율 알려줘", `${getApp().stocks.length}개 종목 중 오늘 가장 많이 오른 건?`];
}

function renderStart() {
  startBox.replaceChildren(
    h("p", { class: "chat-hint" }, "이런 질문을 해볼 수 있습니다."),
    ...suggestions().map((q) => h("button", { class: "suggest", type: "button", "data-q": q, onclick: () => send(q) }, q)),
  );
}

// 대화가 이미 있어도 지금 화면에 맞는 추천 질문을 맨 아래에 다시 보여준다
export function suggestHere() {
  renderStart();
  startBox.hidden = false;
  list.append(startBox);
  scrollEnd();
}

export function setChatContext(code) {
  ctxCode = code;
  if (!aside) return;
  const st = code ? getStock(code) : null;
  ctxTag.textContent = st ? st.name : "시장 전체";
  if (!started) renderStart();
}

// 주소의 ask 파라미터. 지연 없이 차례로 답한다
export function ask(queries) {
  queries.forEach((q) => send(q, true));
}

function scrollEnd() {
  list.scrollTop = list.scrollHeight;
}

// 답변마다 각주 번호를 1부터 다시 매기고, 같은 번호로 근거 목록을 붙인다
function evidenceList(notes) {
  if (!notes.size) return null;
  const items = [...notes].map(([id, no]) => {
    const rec = getEvidence(id);
    const it = rec.item;
    return h("li", null, h("span", { class: "fn-tag" }, String(no)), rec.type === "fact"
      ? h("div", null, h("div", { class: "cev-main" }, h("span", null, rec.scope === "stock" ? `${getStock(rec.code).name} ${it.label}` : it.label), h("b", null, it.display)), h("div", { class: "cev-sub" }, it.basis))
      : h("div", null, h("a", { href: it.url, target: "_blank", rel: "noopener noreferrer", title: it.title }, it.title), h("div", { class: "cev-sub" }, `${it.publisher}, ${hm(it.published_at)}`)));
  });
  return h("details", { class: "chat-ev", open: true }, h("summary", null, `근거 ${notes.size}건`), h("ul", null, items.slice(0, 4)),
    items.length > 4 ? h("details", { class: "ev-more" }, h("summary", null, `나머지 ${items.length - 4}건`), h("ul", null, items.slice(4))) : null);
}

function botBubble(res) {
  const wrap = h("div", { class: "msg bot" });
  const notes = makeNotes(res.sentences);
  for (const s of res.sentences) wrap.append(renderSentence(s, { notes }));
  const ev = evidenceList(notes);
  if (ev) wrap.append(ev);
  if (res.followups.length) wrap.append(h("div", { class: "followups" }, res.followups.map((q) => h("button", { class: "suggest", type: "button", onclick: () => send(q) }, q))));
  return wrap;
}

function send(query, now = false) {
  const q = query.trim();
  if (!q) return;
  started = true;
  startBox.hidden = true;
  list.append(h("div", { class: "msg user" }, q));
  const pending = h("div", { class: "msg bot pending" }, "검색 중");
  list.append(pending);
  input.value = "";
  scrollEnd();
  const reply = () => {
    let res;
    try { res = answer(q, { code: ctxCode }); } catch (e) {
      console.error(e);
      res = { intent: "no_data", sentences: [{ id: "c-err", kind: "notice", text: "답변을 만들지 못했습니다.", evidence: [] }], followups: [] };
    }
    pending.replaceWith(botBubble(res));
    scrollEnd();
  };
  if (now) reply(); else setTimeout(reply, 350);
}

export function initChat(el) {
  aside = el;
  input = h("input", {
    class: "chat-input", type: "text", placeholder: "예: 삼성전자 오늘 얼마야?", "aria-label": "질문 입력", autocomplete: "off",
    onkeydown: (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); send(input.value); } },
  });
  list = h("div", { class: "chat-list", "aria-live": "polite" });
  startBox = h("div", { class: "chat-start" });
  list.append(startBox);
  ctxTag = h("span", { class: "ctx-tag" }, "시장 전체");
  aside.replaceChildren(
    h("div", { class: "chat-head" },
      h("h2", null, "질문하기"), ctxTag,
      h("button", { class: "chat-close", type: "button", "aria-label": "닫기", onclick: () => setChatOpen(false) }, "×"),
    ),
    h("p", { class: "chat-mock" }, "목 응답입니다. 이 브라우저 안에서 수집 데이터(", getApp().meta.as_of, " 기준)를 검색해 답하며 LLM을 호출하지 않습니다."),
    list,
    h("div", { class: "chat-foot" },
      h("div", { class: "chat-row" }, input, h("button", { class: "btn btn-primary", type: "button", onclick: () => send(input.value) }, "전송")),
    ),
  );
  renderStart();
  aside.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.isComposing) return;
    e.stopPropagation();
    setChatOpen(false);
    document.getElementById("chat-toggle").focus();
  });
}
