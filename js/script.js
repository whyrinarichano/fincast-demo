// NotebookLM 소스용 종목별 md 원고 조립(15.4). DOM에 의존하지 않는다.
export function scriptFileName(app, code) {
  const st = app.stocks.find((s) => s.code === code);
  return `${app.meta.as_of}_${code}_${st.name}.md`;
}

const NUM = { news: "1. 뉴스", price: "2. 주가", fundamental: "3. 펀더멘털", watch: "4. 종합과 확인할 변수" };
const BRIEF = { news: ["news"], price: ["price", "trend", "ma", "range", "rsi", "volume"], fundamental: ["fundamental"], watch: [] };

// 해석 섹션 찾기. 옛 데이터의 flow는 주가로 읽는다
export const sectionOf = (st, key) => (st.analysis ? st.analysis.sections.find((x) => x.key === key || (key === "price" && x.key === "flow")) : null) || null;

export const factsIn = (st, group) => st.facts.filter((f) => (f.group || "price") === group);

const cell = (v) => (v === null || v === undefined ? "-" : typeof v === "number" ? v.toLocaleString("en-US") : v);

function factTable(facts) {
  return ["| 항목 | 값 | 기준 |", "|---|---|---|", ...facts.map((f) => `| ${f.label} | ${f.display} | ${f.basis} |`), ""];
}

export function buildStockScript(app, code, { appendix = true, tables = true } = {}) {
  const st = app.stocks.find((s) => s.code === code);
  const asOf = app.meta.as_of;
  const used = [];
  const use = (x) => { used.push([x.id, x.evidence]); return x.text; };
  const L = [];
  const section = (key) => {
    L.push(`## ${NUM[key]}`, "");
    const sec = sectionOf(st, key);
    if (sec) for (const x of sec.sentences) L.push(use(x), "");
    for (const x of st.brief.filter((b) => BRIEF[key].includes(b.kind))) L.push(use(x), "");
  };

  L.push(`# FINCAST ${st.name} 브리핑 ${asOf}`, "");
  L.push(`- 종목: ${st.name} (${st.code})`, `- 기준일: ${asOf} 정규장 종가`, `- 수집 시각: ${app.meta.collected_at}`, "");
  L.push("## 진행 지침", "", "> 아래 문단을 NotebookLM 오디오 개요의 맞춤 설정 칸에 붙여 넣으세요.", "");
  L.push(`한국어로 진행합니다. ${st.name} 한 종목만 다룹니다. 이 문서에 있는 숫자, 기사 제목, 해석만 말하고 없는 수치나 전망을 덧붙이지 않습니다. 주가가 움직인 이유를 단정하지 않고 같은 기간에 이런 제목의 보도가 있었다는 식으로만 연결합니다. 추정으로 표시된 분기는 확정 실적이 아니라고 밝힙니다. 매수, 매도, 목표가를 말하지 않습니다. 순서는 뉴스, 주가, 펀더멘털, 종합입니다. 마지막에 투자 권유가 아니라고 한 번 말합니다. 근거 대조표 절은 읽지 않습니다.`, "");
  L.push("## 한 줄 요약", "", st.analysis ? st.analysis.headline : use(st.brief[0]), "");

  section("news");
  L.push("수집된 기사 제목");
  if (st.news.length) for (const n of st.news) L.push(`- ${n.title} (${n.publisher}, ${n.published_at.slice(5, 10)} ${n.published_at.slice(11, 16)})`);
  else L.push("수집된 기사 제목이 없습니다.");
  L.push("");

  section("price");
  if (tables) L.push(...factTable(factsIn(st, "price")));

  section("fundamental");
  const ff = factsIn(st, "fundamental"), fd = st.fundamentals;
  if (!ff.length && !fd) L.push("수집된 펀더멘털 수치가 없습니다.", "");
  if (tables && ff.length) L.push(...factTable(ff));
  if (tables && fd && fd.quarters && fd.quarters.length) {
    L.push(`| 분기 | 매출(${fd.unit}) | 영업이익(${fd.unit}) | 순이익(${fd.unit}) | 영업이익률(%) |`, "|---|---|---|---|---|");
    for (const q of fd.quarters) L.push(`| ${q.label}${q.consensus ? " 추정" : ""} | ${cell(q.revenue)} | ${cell(q.op)} | ${cell(q.net)} | ${cell(q.opm)} |`);
    L.push("");
  }
  if (tables && fd && fd.flows && fd.flows.length) {
    L.push("| 날짜 | 외국인 순매수(주) | 기관 순매수(주) | 개인 순매수(주) |", "|---|---|---|---|");
    for (const f of fd.flows) L.push(`| ${f.date} | ${cell(f.foreign)} | ${cell(f.org)} | ${cell(f.indiv)} |`);
    L.push("");
  }

  section("watch");
  L.push("## 마무리", "", `${st.name}의 뉴스, 주가, 펀더멘털을 ${asOf} 기준 데이터로 정리했습니다. 투자 권유가 아닙니다.`, "");
  if (st.analysis) L.push("해석은 개발 단계에서 Claude가 수치와 기사 제목만 보고 작성했습니다. 기사 본문은 읽지 않았습니다.", "");
  if (appendix) {
    L.push("## 근거 대조표 (낭독하지 않음)", "", "| 문장 ID | 근거 ID |", "|---|---|");
    for (const [id, ev] of used) L.push(`| ${id} | ${ev.join(", ")} |`);
    L.push("");
  }
  L.push("## 출처", "");
  for (const s of app.meta.sources) L.push(`- ${s.name}: ${s.used_for}`);
  L.push("- FINCAST는 개인 포트폴리오용 데모이며 연합인포맥스와 무관합니다.", "");
  return L.join("\n");
}
