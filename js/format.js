// 숫자, 등락, 날짜 표시 함수
export function comma(n, nd = 0) {
  return Number(n).toLocaleString("en-US", { minimumFractionDigits: nd, maximumFractionDigits: nd });
}

export function pct(v) {
  const r = Math.round(Math.abs(v) * 100) / 100;
  return `${v > 0 && r !== 0 ? "+" : v < 0 && r !== 0 ? "-" : ""}${r.toFixed(2)}%`;
}

export function dir(v) {
  return v > 0 ? "up" : v < 0 ? "down" : "flat";
}

export function arrow(v) {
  return v > 0 ? "▲" : v < 0 ? "▼" : "-";
}

// 등락 표시: 기호와 색을 함께 쓴다(색만으로 방향을 전달하지 않는다)
export function chgText(abs, p, nd = 0) {
  return `${arrow(abs)} ${comma(Math.abs(abs), nd)} (${pct(p)})`;
}

export function mmdd(date) {
  return date.slice(5);
}

export function hm(iso) {
  return `${iso.slice(5, 10)} ${iso.slice(11, 16)}`;
}

export function mmss(sec) {
  if (!Number.isFinite(sec)) return "--:--";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// 억원 단위 금액을 조, 억으로 줄여 쓴다
export function eok(v, unit = "원") {
  if (v === null || v === undefined) return "-";
  const sign = v < 0 ? "-" : "";
  const a = Math.abs(v);
  return a >= 10000 ? `${sign}${comma(a / 10000, a >= 1000000 ? 0 : 1)}조${unit}` : `${sign}${comma(Math.round(a))}억${unit}`;
}

// 순매수 주식 수. 부호를 항상 붙인다
export function shares(v, plus = true) {
  if (v === null || v === undefined) return "-";
  const sign = v < 0 ? "-" : v > 0 && plus ? "+" : "";
  const a = Math.abs(v);
  return a >= 10000 ? `${sign}${comma(a / 10000, a < 1000000 ? 1 : 0)}만주` : `${sign}${comma(a)}주`;
}

// 받침에 따라 은/는. 영문은 읽는 소리로 정한다(PER, PBR은 "알"로 끝난다)
export function eunNeun(word) {
  const c = word.replace(/\([^)]*\)$/, "").slice(-1).charCodeAt(0);
  if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28 ? "은" : "는";
  return /^(PER|PBR)$/.test(word) ? "은" : "는";
}
