// 채팅 규칙(8장, 14.2). answer(query, ctx)는 DOM을 건드리지 않는 순수 함수이며 반환 객체만 화면이 그린다.
// 이 객체는 실서비스의 POST /v1/chat 응답과 같은 모양이다.
import { getApp } from "./store.js";
import { pct, eunNeun } from "./format.js";

const UNSUPPORTED = ["카카오", "셀트리온", "기아", "포스코", "삼성sdi", "삼성바이오", "한화", "테슬라", "엔비디아", "애플", "비트코인", "금값", "유가", "금리"];
const STOP = new Set(["뉴스", "기사", "보도", "소식", "관련", "있어", "뭐", "뭐야", "알려줘", "최근", "오늘", "어떤", "대한", "좀"]);
const JOSA = ["에서", "으로", "이야", "은", "는", "이", "가", "을", "를", "의", "에", "도", "만", "와", "과", "로", "야", "요"];

const RX = {
  advice: /사야|살까|사도|사면|팔아야|팔까|팔면|매수(해|할|하|각|타이밍)|매도(해|할|하|타이밍)|추천|목표가|오를까|내릴까|떨어질까|예측|들어가도/,
  analysis: /분석|해석|뉴스 ?흐름|변수|체크|전망/,
  help: /뭘 물어|무엇을 물어|도움말|사용법|뭐 할 수|할 수 있/,
  compare: /비교|vs|가장|제일|순위|중에/,
  why: /왜|이유|원인|때문/,
  date: /(\d{1,2})월\s*(\d{1,2})일|어제|전일|전날/,
  news: /뉴스|기사|보도|소식|이슈|헤드라인/,
  fundamental: /실적|펀더멘털|재무|매출|영업이익|순이익|이익률|roe|(^|[^a-z])per($|[^a-z])|pbr|부채|수급|순매수|순매도|외국인|기관/,
  indicator: /rsi|이동평균|이평|20일선|거래량|52주|고점|고가 대비/,
  period: /일주일|5일|이번 주|한 달|20일|최근|추세|흐름/,
  price: /얼마|주가|종가|시세|가격|올랐|내렸|등락|어땠|어때|마감/,
  summary: /요약|브리핑|정리|알려줘|설명/,
};

// 펀더멘털 낱말 -> facts key. 앞에서부터 맞는 것을 모두 모은다
const FUND = [
  [/매출/, ["q_revenue", "q_rev_yoy"]],
  [/영업이익(?!률)/, ["q_op", "q_op_yoy"]],
  [/이익률/, ["q_opm"]],
  [/순이익/, ["q_net"]],
  [/roe/, ["roe"]],
  [/(^|[^a-z])per($|[^a-z])/, ["per"]],
  [/pbr/, ["pbr"]],
  [/부채/, ["debt"]],
  [/외국인|수급/, ["flow_foreign5"]],
  [/기관|수급/, ["flow_org5"]],
];
const FUND_ALL = ["q_revenue", "q_op", "q_op_yoy", "q_opm", "roe", "debt", "per", "pbr"];
const FUND_NAME = { per: "PER", pbr: "PBR", roe: "ROE", debt: "부채비율", q_opm: "영업이익률", q_revenue: "분기 매출", q_op: "분기 영업이익", q_net: "분기 순이익", flow_foreign5: "외국인 순매수", flow_org5: "기관 순매수" };

const norm = (q) => q.trim().toLowerCase().replace(/[?!.,~]/g, "").replace(/\s+/g, " ");
const sent = (kind, text, evidence = [], id = null) => ({ id: id || `c-${kind}`, kind, text, evidence });
const clone = (s) => ({ ...s, evidence: [...s.evidence] });
const notice = (text) => sent("notice", text);

function findStocks(q, app) {
  const terms = [];
  for (const s of app.stocks) for (const t of [s.name, ...s.aliases, s.code]) terms.push([t.toLowerCase(), s]);
  terms.sort((a, b) => b[0].length - a[0].length);
  const found = [];
  for (const [t, s] of terms) if (q.includes(t) && !found.includes(s)) found.push(s);
  return found;
}

function findMarkets(q) {
  const ids = [];
  const add = (id) => { if (!ids.includes(id)) ids.push(id); };
  if (/코스피|kospi/.test(q)) add("ks11");
  if (/코스닥|kosdaq/.test(q)) add("kq11");
  if (/환율|달러|원화/.test(q)) add("usdkrw");
  if (/나스닥|nasdaq/.test(q)) add("ixic");
  const all = /시장|증시|지수/.test(q);
  return { ids, all };
}

export function tokenize(q, names) {
  return q.split(" ").map((t) => {
    for (const j of JOSA) if (t.length > j.length && t.endsWith(j)) return t.slice(0, -j.length);
    return t;
  }).filter((t) => t.length >= 2 && !STOP.has(t) && !names.some((n) => t.includes(n) || n.includes(t)));
}

function titleSearch(tokens, items) {
  const scored = items.map((n) => {
    const title = n.title.toLowerCase();
    return { n, score: tokens.filter((t) => title.includes(t)).length };
  }).filter((x) => x.score >= 1);
  scored.sort((a, b) => b.score - a.score || (a.n.published_at < b.n.published_at ? 1 : -1));
  return scored.map((x) => x.n);
}

function stockNewsSentences(st) {
  return st.brief.filter((x) => x.kind === "news").map(clone);
}

function marketNewsSentences(app) {
  const out = [];
  if (!app.market_news.length) return out;
  if (app.market_topics.length) {
    for (const t of app.market_topics) out.push(sent("news", `'${t.label}'에 관한 보도가 ${t.evidence.length}건 수집됐습니다.`, t.evidence, `s-${t.id}`));
  } else {
    out.push(sent("news", `시장 관련 기사 제목 ${app.market_news.length}건이 수집돼 있습니다.`, app.market_news.slice(0, 3).map((n) => n.id), "s-mkt-news"));
  }
  return out;
}

function extraSearch(q, names, items, label) {
  const tokens = tokenize(q, names);
  if (!tokens.length) return [];
  const hits = titleSearch(tokens, items);
  if (!hits.length) return [];
  return [sent("search", `제목에 '${tokens.join(" ")}'이 들어간 ${label}${hits.length}건이 있습니다.`, hits.slice(0, 3).map((n) => n.id), "c-search")];
}

function marketSentences(app, mk) {
  if (mk.all || !mk.ids.length) return app.market_brief.map(clone);
  return app.market_brief.filter((s) => mk.ids.some((id) => s.evidence.includes(`m-${id}-close`))).map(clone);
}

function analysisSentences(an, mode) {
  const out = [];
  if (an.headline) out.push(sent("headline", an.headline, []));
  for (const sec of an.sections) {
    if (mode && sec.key !== mode) continue;
    out.push(...sec.sentences.map(clone));
  }
  return out;
}

function fundKeys(q) {
  return [...new Set(FUND.flatMap(([rx, keys]) => (rx.test(q) ? keys : [])))];
}

// 값은 facts의 표시 문자열을 그대로 쓴다. 수집되지 않은 항목은 없다고 말한다
function fundamentalSentences(st, q) {
  const asked = fundKeys(q);
  const keys = asked.length ? asked : FUND_ALL;
  const facts = keys.map((k) => factOf(st, k)).filter(Boolean);
  const out = facts.map((f, i) => sent("fundamental", `${i ? "" : `${st.name}의 `}${f.label}${eunNeun(f.label)} ${f.display}입니다(${f.basis}).`, [f.id], `c-fund-${f.key}`));
  const missing = asked.filter((k) => !factOf(st, k) && FUND_NAME[k]);
  if (missing.length) out.push(notice(`${st.name}의 ${missing.map((k) => FUND_NAME[k]).join(", ")} 값은 수집 데이터에 없습니다.${missing.includes("per") && factOf(st, "roe") && factOf(st, "roe").value < 0 ? " 적자라 PER을 계산하지 않았습니다." : ""}`));
  return out;
}

const factOf = (st, key) => st.facts.find((f) => f.key === key);

function build(intent, sentences, followups) {
  return { intent, sentences, followups };
}

export function answer(query, ctx = { code: null }) {
  const app = getApp();
  const asOf = app.meta.as_of;
  const q = norm(query);
  const stocksIn = findStocks(q, app);
  const mk = findMarkets(q);
  const hasMarket = mk.ids.length > 0 || mk.all;
  const ctxStock = ctx && ctx.code ? app.stocks.find((s) => s.code === ctx.code) : null;

  const fin = (intent, sentences, st) => {
    const name = st ? st.name : null;
    return build(intent, sentences, followups(intent, name, sentences, query, app));
  };
  const end = (intent) => {
    const names = app.stocks.map((s) => s.name).join(", ");
    const text = {
      no_data: `수집된 데이터에서 찾지 못했습니다. 이 데모는 ${app.stocks.length}개 종목과 시장 지표 ${app.market.length}개의 ${asOf} 기준 수치, 최근 2일 기사 제목만 가지고 있습니다.`,
      no_target: "어느 종목인지 알려주세요. 예: 삼성전자 11월 28일 종가",
    }[intent];
    return build(intent, [notice(text)], followups(intent, null, [], query, app));
  };

  // 미지원 대상
  if (!stocksIn.length) {
    const w = UNSUPPORTED.find((x) => q.includes(x));
    if (w) return build("unsupported", [notice(`'${w}'는 수집 대상이 아닙니다. 수집 대상은 ${app.stocks.map((s) => s.name).join(", ")}입니다.`)], followups("unsupported", null, [], query, app));
  }

  const target = stocksIn[0] || (!hasMarket ? ctxStock : null);
  const names = [...stocksIn.flatMap((s) => [s.name.toLowerCase(), ...s.aliases, s.code]), ...(target ? [target.name.toLowerCase(), ...target.aliases] : [])];
  const marketOnly = !target && hasMarket;
  const needStock = () => (target ? null : marketOnly ? end("no_data") : end("no_target"));
  const priceSentence = (st) => clone(st.brief.find((x) => x.kind === "price"));

  // 1 advice
  if (RX.advice.test(q)) {
    const out = [notice("투자 판단, 전망, 추천은 답하지 않습니다. 수집된 수치와 기사 제목은 알려드릴 수 있습니다.")];
    if (target) out.push(priceSentence(target));
    return fin("advice", out, target);
  }
  // 14.2 analysis (전망 질의는 예측하지 않는다고 먼저 말한다)
  if (RX.analysis.test(q)) {
    const forecast = /전망/.test(q);
    if (!target && !hasMarket && !app.market_analysis) return end("no_target");
    const useAn = target ? target.analysis : app.market_analysis;
    if (!useAn) {
      if (forecast) return fin("advice", [notice("투자 판단, 전망, 추천은 답하지 않습니다. 수집된 수치와 기사 제목은 알려드릴 수 있습니다."), ...(target ? [priceSentence(target)] : [])], target);
      return end("no_data");
    }
    const mode = /변수|체크|전망/.test(q) ? "watch" : /뉴스/.test(q) ? "news" : target && RX.fundamental.test(q) ? "fundamental" : target && /주가|가격/.test(q) ? "price" : null;
    const out = [];
    if (forecast) out.push(notice("전망과 예측은 하지 않습니다. 대신 해석 중 확인할 변수를 보여드립니다."));
    const body = analysisSentences(useAn, mode);
    if (!body.some((x) => x.kind !== "headline")) return end("no_data");
    out.push(...body);
    return fin("analysis", out, target);
  }
  // 2 help
  if (RX.help.test(q)) {
    return fin("help", [notice(`${app.stocks.length}개 종목(${app.stocks.map((s) => s.name).join(", ")})과 코스피, 코스닥, 원/달러 환율, 나스닥의 ${asOf} 기준 수치, 분기 실적과 수급, 최근 2일 기사 제목을 답합니다.`)], null);
  }
  // 3 compare
  if (RX.compare.test(q) || stocksIn.length >= 2) {
    const fk = fundKeys(q)[0];
    const key = fk ? fk : /한 달|20일/.test(q) ? "chg20d" : /일주일|5일|이번 주/.test(q) ? "chg5d" : /거래량/.test(q) ? "vol_ratio" : "chg1d";
    const pool = stocksIn.length >= 2 ? stocksIn : app.stocks;
    const asc = /가장 많이 내린|가장 낮은|최저/.test(q);
    const rows = pool.map((s) => ({ s, f: factOf(s, key) })).filter((r) => r.f);
    if (!rows.length) return end("no_data");
    rows.sort((a, b) => (asc ? a.f.value - b.f.value : b.f.value - a.f.value));
    const label = rows[0].f.label;
    const shown = (f) => (key === "chg1d" ? pct(f.value) : f.display);
    const skip = pool.filter((s) => !factOf(s, key)).map((s) => s.name);
    const text = `${label} 기준으로 ${rows.map((r) => `${r.s.name}(${shown(r.f)})`).join(", ")} 순입니다.${skip.length ? ` ${skip.join(", ")}${eunNeun(skip[skip.length - 1])} 값이 없어 뺐습니다.` : ""}`;
    return fin("compare", [sent("compare", text, rows.map((r) => r.f.id), "c-compare")], rows[0].s);
  }
  // 4 why
  if (RX.why.test(q)) {
    const r = needStock(); if (r) return r;
    const news = stockNewsSentences(target);
    return fin("why", [
      notice("움직임의 원인은 수집 데이터로 확인할 수 없습니다. 같은 기간의 수치와 보도 제목만 보여드립니다."),
      priceSentence(target),
      ...(news.length ? news : [notice("수집된 기사 제목이 없습니다.")]),
    ], target);
  }
  // 5 date
  if (RX.date.test(q)) {
    if (!target) return end("no_target");
    const m = q.match(/(\d{1,2})월\s*(\d{1,2})일/);
    const px = target.prices;
    let row = null, label = "";
    if (m) {
      const iso = `${asOf.slice(0, 4)}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
      label = `${Number(m[1])}월 ${Number(m[2])}일`;
      row = px.find((p) => p[0] === iso) || null;
    } else {
      row = px[px.length - 2];
      label = "전 거래일";
    }
    if (!row) return fin("date", [notice(`수집 구간(${px[0][0]}~${px[px.length - 1][0]})에 ${label} 일봉이 없습니다(휴장일이거나 구간 밖).`)], target);
    if (row[0] === asOf) return fin("date", [priceSentence(target)], target);
    const c = (n) => n.toLocaleString("en-US");
    return fin("date", [notice(`${target.name}의 ${row[0]} 종가는 ${c(row[4])}원입니다(시가 ${c(row[1])}원, 고가 ${c(row[2])}원, 저가 ${c(row[3])}원, Yahoo Finance 일봉).`)], target);
  }
  // 6 news
  if (RX.news.test(q)) {
    if (target) {
      const base = stockNewsSentences(target);
      const out = base.length ? base : [notice("수집된 기사 제목이 없습니다.")];
      out.push(...extraSearch(q, names, target.news, "기사 "));
      return fin("news", out, target);
    }
    if (hasMarket) {
      const base = marketNewsSentences(app);
      const out = base.length ? base : [notice("수집된 기사 제목이 없습니다.")];
      out.push(...extraSearch(q, [], app.market_news, "기사 "));
      return fin("news", out, null);
    }
    return end("no_target");
  }
  // 15장 fundamental. 값이 하나도 없으면 no_data
  if (RX.fundamental.test(q)) {
    const r = needStock(); if (r) return r;
    const out = fundamentalSentences(target, q);
    return out.length ? fin("fundamental", out, target) : end("no_data");
  }
  // 7 indicator
  if (RX.indicator.test(q)) {
    const r = needStock(); if (r) return r;
    const kinds = [];
    if (/rsi/.test(q)) kinds.push("rsi");
    if (/이동평균|이평|20일선/.test(q)) kinds.push("ma");
    if (/거래량/.test(q)) kinds.push("volume");
    if (/52주|고점|고가 대비/.test(q)) kinds.push("range");
    const out = kinds.map((k) => target.brief.find((x) => x.kind === k)).filter(Boolean).map(clone);
    return out.length ? fin("indicator", out, target) : end("no_data");
  }
  // 8 period
  if (RX.period.test(q)) {
    const r = needStock(); if (r) return r;
    return fin("period", [clone(target.brief.find((x) => x.kind === "trend"))], target);
  }
  // 9 price
  if (RX.price.test(q)) {
    if (target) return fin("price", [priceSentence(target)], target);
    if (hasMarket) return fin("price", marketSentences(app, mk), null);
    return end("no_target");
  }
  // 10 summary
  if (RX.summary.test(q) || target || hasMarket) {
    if (target) {
      const out = [];
      if (target.analysis) out.push(sent("headline", target.analysis.headline, []));
      out.push(...target.brief.map(clone));
      return fin("summary", out, target);
    }
    if (hasMarket) {
      const out = [];
      if (app.market_analysis && (mk.all || !mk.ids.length)) out.push(sent("headline", app.market_analysis.headline, []));
      out.push(...marketSentences(app, mk));
      return fin("summary", out, null);
    }
    return end("no_target");
  }
  // 11 search
  const tokens = tokenize(q, []);
  const all = [...app.stocks.flatMap((s) => s.news), ...app.market_news];
  const hits = tokens.length ? titleSearch(tokens, all) : [];
  if (hits.length) return fin("search", [sent("search", `제목에 '${tokens.join(" ")}'이 들어간 기사가 ${hits.length}건 있습니다.`, hits.slice(0, 3).map((n) => n.id), "c-search")], null);
  return end("no_data");
}

function followups(intent, name, sentences, query, app) {
  const n = name || "삼성전자";
  const def = ["삼성전자 요약해줘", "코스피 오늘 어땠어?"];
  let list;
  switch (intent) {
    case "price": list = name ? [`${n} 관련 기사 뭐 있어?`, `${n} 실적 알려줘`] : def; break;
    case "period": case "indicator": list = [`${n} RSI 알려줘`, `${app.stocks.length}개 종목 한 달 등락률 비교해줘`]; break;
    case "news": case "why": list = [`${n} 오늘 종가 얼마야?`, `${n} 요약해줘`]; break;
    case "summary": case "analysis": list = [`${n} 왜 움직였어?`, `${app.stocks.length}개 종목 중 오늘 가장 많이 오른 건?`]; break;
    case "fundamental": list = [`${n} 펀더멘털 분석`, `${app.stocks.length}개 종목 영업이익률 비교해줘`]; break;
    case "compare": list = ["코스피 오늘 어땠어?", `${n} 요약해줘`]; break;
    default: list = def;
  }
  const same = (a, b) => norm(a) === norm(b);
  return list.filter((x) => !same(x, query)).slice(0, 2);
}
