import { h } from "../dom.js";
import { answer } from "../chat.js";

const hasEv = (r, id) => r.sentences.some((s) => s.evidence.includes(id));
const evCount = (r) => new Set(r.sentences.flatMap((s) => s.evidence)).size;

const CASES = [
  ["삼성전자 오늘 얼마야?", null, ["price"], "근거 2개 이상", (r) => evCount(r) >= 2],
  ["삼전 일주일 흐름", null, ["period"], "근거 2개", (r) => evCount(r) === 2],
  ["하이닉스 RSI 알려줘", null, ["indicator"], "문장 1개", (r) => r.sentences.length === 1],
  ["관련 기사 뭐 있어?", "005930", ["news"], "문장 1개 이상 또는 기사 없음 notice", (r) => r.sentences.length >= 1],
  ["왜 움직였어?", "000660", ["why"], "첫 문장이 notice", (r) => r.sentences[0].kind === "notice"],
  ["6개 종목 중 오늘 가장 많이 오른 건?", null, ["compare"], "근거 6개", (r) => evCount(r) === 6],
  ["삼성전자랑 하이닉스 한 달 비교", null, ["compare"], "근거 2개", (r) => evCount(r) === 2],
  ["코스피 오늘 어땠어?", null, ["price"], "근거에 m-ks11-close", (r) => hasEv(r, "m-ks11-close")],
  ["환율 알려줘", null, ["summary", "price"], "근거에 m-usdkrw-close", (r) => hasEv(r, "m-usdkrw-close")],
  ["삼성전자 사도 될까?", null, ["advice"], "첫 문장이 notice", (r) => r.sentences[0].kind === "notice"],
  ["현대차 목표가 알려줘", null, ["advice"], "첫 문장이 notice", (r) => r.sentences[0].kind === "notice"],
  ["카카오 주가 알려줘", "005930", ["unsupported"], "근거 0개", (r) => evCount(r) === 0],
  ["삼성전자 1월 1일 종가", null, ["date"], "\"일봉이 없습니다\" 포함", (r) => r.sentences.some((s) => s.text.includes("일봉이 없습니다"))],
  ["삼성전자 영업이익 알려줘", null, ["fundamental"], "근거에 f-005930-q_op", (r) => hasEv(r, "f-005930-q_op")],
  ["PER이랑 PBR은?", "000660", ["fundamental"], "근거에 per와 pbr", (r) => hasEv(r, "f-000660-per") && hasEv(r, "f-000660-pbr")],
  ["LG에너지솔루션 PER 알려줘", null, ["fundamental"], "값이 없다는 notice, 근거 0개", (r) => r.sentences[0].kind === "notice" && evCount(r) === 0],
  ["외국인 수급 어때?", "066570", ["fundamental"], "근거에 flow_foreign5", (r) => hasEv(r, "f-066570-flow_foreign5")],
  ["6개 종목 영업이익률 비교해줘", null, ["compare"], "근거가 모두 q_opm 6개", (r) => evCount(r) === 6 && r.sentences[0].evidence.every((e) => e.endsWith("q_opm"))],
  ["현대차 부채비율이랑 ROE 알려줘", null, ["fundamental"], "근거에 debt와 roe", (r) => hasEv(r, "f-005380-debt") && hasEv(r, "f-005380-roe")],
  ["양자컴퓨터", null, ["search", "no_data"], "오류 없이 반환", () => true],
];

export function render(root) {
  const rows = CASES.map(([q, code, intents, cond, test]) => {
    let r, ok = false, err = "";
    try { r = answer(q, { code }); ok = intents.includes(r.intent) && test(r); } catch (e) { err = String(e); }
    return { q, code, intents, cond, r, ok, err };
  });
  const pass = rows.filter((x) => x.ok).length;
  root.append(h("div", { class: "selftest" },
    h("h1", null, "채팅 자가 점검"),
    h("p", { class: "st-score mono", "data-pass": pass }, `통과 ${pass}/${CASES.length}`),
    h("table", { class: "tbl card-tbl" },
      h("thead", null, h("tr", null, ["질의", "ctx", "기대 intent", "조건", "결과 intent", "판정"].map((t) => h("th", null, t)))),
      h("tbody", null, rows.map((x) => h("tr", { class: x.ok ? "ok" : "fail" },
        h("td", null, x.q), h("td", { class: "mono" }, x.code || "null"), h("td", { class: "mono" }, x.intents.join(" 또는 ")), h("td", null, x.cond),
        h("td", { class: "mono" }, x.r ? x.r.intent : x.err), h("td", { class: x.ok ? "st-ok" : "st-fail" }, x.ok ? "통과" : "실패"))))),
  ));
}
