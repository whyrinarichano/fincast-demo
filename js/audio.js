// 종목별 오디오 탐지와 플레이어. 파일이 없으면 "준비 중". 가짜 오디오로 재생 상태를 꾸미지 않는다.
import { h, s } from "./dom.js";
import { mmss } from "./format.js";

const detected = new Map();

export const audioName = (app, code, ext = "m4a") => `${app.meta.as_of}_${code}.${ext}`;

export function detectAudio(app, code) {
  if (!detected.has(code)) {
    detected.set(code, (async () => {
      const found = await Promise.all(["m4a", "mp3", "wav"].map(async (ext) => {
        const url = `audio/${audioName(app, code, ext)}`;
        try {
          return (await fetch(url, { method: "HEAD" })).ok ? url : null;
        } catch { return null; }
      }));
      return found.find(Boolean) || null;
    })());
  }
  return detected.get(code);
}

const icon = (d) => s("svg", { viewBox: "0 0 18 18", "aria-hidden": "true" }, s("path", { d }));
const PLAY = "M5 3l10 6-10 6z";
const PAUSE = "M4 3h3.5v12H4zM10.5 3H14v12h-3.5z";

function errorBox() {
  return h("div", { class: "audio audio-error", role: "alert" }, "오디오 파일을 재생하지 못했습니다. 형식을 확인하세요(m4a, mp3, wav).");
}

function pending() {
  return h("div", { class: "audio", role: "status" },
    h("span", { class: "play-btn off", "aria-hidden": "true" }, icon(PLAY)),
    h("div", null, h("b", null, "오디오 준비 중"), h("span", { class: "audio-sub" }, "원고는 완성되어 있습니다")),
  );
}

function player(url, host) {
  const audio = new Audio(url);
  audio.preload = "metadata";
  const btn = h("button", { class: "play-btn", type: "button", "aria-label": "재생" }, icon(PLAY));
  const bar = h("input", { class: "progress", type: "range", min: 0, max: 1000, value: 0, "aria-label": "재생 위치" });
  const time = h("span", { class: "time" }, "00:00 / --:--");
  const rates = [["1.0x", 1], ["1.25x", 1.25], ["1.5x", 1.5]];
  let ri = 0;
  const rate = h("button", { class: "rate-btn", type: "button", "aria-label": "재생 속도" }, rates[0][0]);
  const sync = () => {
    const d = audio.duration;
    bar.value = Number.isFinite(d) && d > 0 ? String((audio.currentTime / d) * 1000) : "0";
    time.textContent = `${mmss(audio.currentTime)} / ${mmss(d)}`;
  };
  bar.addEventListener("input", () => { if (Number.isFinite(audio.duration)) audio.currentTime = (bar.value / 1000) * audio.duration; });
  btn.addEventListener("click", () => { if (audio.paused) audio.play().catch(() => host.replaceChildren(errorBox())); else audio.pause(); });
  rate.addEventListener("click", () => { ri = (ri + 1) % rates.length; audio.playbackRate = rates[ri][1]; rate.textContent = rates[ri][0]; });
  audio.addEventListener("play", () => { btn.replaceChildren(icon(PAUSE)); btn.setAttribute("aria-label", "일시정지"); });
  for (const ev of ["pause", "ended"]) audio.addEventListener(ev, () => { btn.replaceChildren(icon(PLAY)); btn.setAttribute("aria-label", "재생"); });
  audio.addEventListener("timeupdate", sync);
  audio.addEventListener("loadedmetadata", sync);
  audio.addEventListener("error", () => host.replaceChildren(errorBox()));
  // 화면을 떠나면 멈춘다
  window.addEventListener("hashchange", () => audio.pause(), { once: true });
  return h("div", { class: "audio" }, btn, h("div", { class: "audio-main" }, bar, time), rate);
}

export function mountAudioSlot(host, app, code) {
  host.replaceChildren(h("div", { class: "audio" }));
  detectAudio(app, code).then((url) => {
    if (host.isConnected) host.replaceChildren(url ? player(url, host) : pending());
  });
}
