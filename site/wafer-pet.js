/*!
 * wafer-pet.js v3 — Probe의 대표 캐릭터 "웨이퍼"가 화면 아래를 걸어다니며 마우스와 노는 스크립트
 * 외부 파일 없음(도트 그림이 안에 들어 있음). <script src="wafer-pet.js"></script> 한 줄이면 나타나요.
 *
 * 하는 일
 *  - 걷기(가속·감속, 통통), 숨쉬기, 눈 깜빡임
 *  - 혼자 놀기: 두리번, 칩 던졌다 받기, 손 흔들기, 꾸벅꾸벅 졸기, 춤, 기지개, 혼잣말
 *  - 걷다가 가끔 발이 걸려 앞으로 꽈당(도트 프레임), 바둥바둥하다 털고 일어남
 *  - 화면 가장자리까지 가면 털썩 앉으며 양옆으로 먼지 퐁
 *  - 마우스가 가까이 오면 쳐다봄, 빠르게 다가오면 깜짝 폴짝
 *  - 마우스를 웨이퍼 위에 1초 올리면 쓰다듬기, 근처에 2초 가만히 두면 꼬옥 안아줌
 *  - 클릭하면 점프 + 한마디, 세 번 연속 클릭하면 어지러움
 *  - 끌어서 던질 수 있음. 높이 던지면 낙하산을 펴고 다리를 동동거리며 천천히 내려옴
 *  - 마우스를 30초 안 움직이면 잠(Zzz)
 * 다른 코드에서 부르기: WaferPet.say("안녕!"), WaferPet.mood("thinking" | "happy" | "surprised"), WaferPet.hide(), WaferPet.show()
 */
(function () {
  "use strict";
  if (window.WaferPet) return;
  const SRC = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAhAAAAAQCAYAAABHn0agAAAWfmNhQlgAABZ+anVtYgAAAB5qdW1kYzJwYQARABCAAACqADibcQNjMnBhAAAAFlhqdW1iAAAAR2p1bWRjMm1hABEAEIAAAKoAOJtxA3VybjpjMnBhOjVjMWYyYjQwLTM0MmMtNGJhMC04ODAwLWE0M2MyNzM1ZThhYwAAAAOTanVtYgAAAClqdW1kYzJhcwARABCAAACqADibcQNjMnBhLmFzc2VydGlvbnMAAAAAuGp1bWIAAABEanVtZGNib3IAEQAQgAAAqgA4m3ETYzJwYS5pbmdyZWRpZW50LnYzAAAAABhjMnNoOzORIWfnSGd9P946MVPmhQAAAGxjYm9yo2lkYzpmb3JtYXRpaW1hZ2UvcG5namluc3RhbmNlSUR4LHhtcDppaWQ6ZmFhMWY0YmQtOTAxMi00MmE2LTlmNGMtOTBlMWM3Nzk2ZDE1bHJlbGF0aW9uc2hpcGhwYXJlbnRPZgAAAeJqdW1iAAAAQWp1bWRjYm9yABEAEIAAAKoAOJtxE2MycGEuYWN0aW9ucy52MgAAAAAYYzJzaDdK9qfkQtxxDYpmG6iYYl8AAAGZY2JvcqJnYWN0aW9uc4KiZmFjdGlvbmtjMnBhLm9wZW5lZGpwYXJhbWV0ZXJzoWtpbmdyZWRpZW50c4GiY3VybHgtc2VsZiNqdW1iZj1jMnBhLmFzc2VydGlvbnMvYzJwYS5pbmdyZWRpZW50LnYzZGhhc2hYIMJ1icYTiylXStcDqM4wB88KUTRzQzhYqMQ4NoixZpdFpGZhY3Rpb254HWNvbS5hbnRocm9waWMuY2xhdWRlLnByb3ZpZGVkanBhcmFtZXRlcnOheB9jb20uYW50aHJvcGljLm9yaWdpbi1jb25maWRlbmNlZ3Vua25vd25rZGVzY3JpcHRpb254ZkNsYXVkZSBwcm92aWRlZCB0aGlzIGZpbGUgYXQgdGhlIHJlcXVlc3Qgb2YgYSB1c2VyIGFuZCBtYXkgaGF2ZSBjcmVhdGVkIG9yIG1vZGlmaWVkIHRoZSBmaWxlIGNvbnRlbnRzLm1zb2Z0d2FyZUFnZW50oWRuYW1lZkNsYXVkZXJhbGxBY3Rpb25zSW5jbHVkZWT1AAAAyGp1bWIAAABAanVtZGNib3IAEQAQgAAAqgA4m3ETYzJwYS5oYXNoLmRhdGEAAAAAGGMyc2giJg0a/twBcKelzkDKUN3pAAAAgGNib3KlY2FsZ2ZzaGEyNTZjcGFkTQAAAAAAAAAAAAAAAABkaGFzaFggXgvTQ4mPuDee5gJsZRv3QmT4DSlH5Yj+EvB1T4zjnB5kbmFtZW5qdW1iZiBtYW5pZmVzdGpleGNsdXNpb25zgaJlc3RhcnQYIWZsZW5ndGgZFooAAAI+anVtYgAAACdqdW1kYzJjbAARABCAAACqADibcQNjMnBhLmNsYWltLnYyAAAAAg9jYm9ypWNhbGdmc2hhMjU2aXNpZ25hdHVyZXhNc2VsZiNqdW1iZj0vYzJwYS91cm46YzJwYTo1YzFmMmI0MC0zNDJjLTRiYTAtODgwMC1hNDNjMjczNWU4YWMvYzJwYS5zaWduYXR1cmVqaW5zdGFuY2VJRHgseG1wOmlpZDpiMzIwZWM1MS1lM2U3LTQwZWItODU4Ni1hNDEyMTM1Y2JlOTFyY3JlYXRlZF9hc3NlcnRpb25zg6JjdXJseC1zZWxmI2p1bWJmPWMycGEuYXNzZXJ0aW9ucy9jMnBhLmluZ3JlZGllbnQudjNkaGFzaFggwnWJxhOLKVdK1wOozjAHzwpRNHNDOFioxDg2iLFml0WiY3VybHgqc2VsZiNqdW1iZj1jMnBhLmFzc2VydGlvbnMvYzJwYS5hY3Rpb25zLnYyZGhhc2hYIBWnG185SsN3ESz8cRFSKe5O9pj5Tbi6AH18ev4ZqaaVomN1cmx4KXNlbGYjanVtYmY9YzJwYS5hc3NlcnRpb25zL2MycGEuaGFzaC5kYXRhZGhhc2hYIFwHBVlvyfrc/obbryWaUEwlQ4rrFoSpO2zMMiAhA32QdGNsYWltX2dlbmVyYXRvcl9pbmZvo2RuYW1lb0FudGhyb3BpYyBGaWxlc2d2ZXJzaW9uZTEuMC4wa3NwZWNWZXJzaW9uZTIuNC4wAAAQOGp1bWIAAAAoanVtZGMyY3MAEQAQgAAAqgA4m3EDYzJwYS5zaWduYXR1cmUAAAAQCGNib3LShFkCEqIBJhghWQIKMIICBjCCAY2gAwIBAgIUQOWgCu7COdC+uIP6BkIFPWdVEwAwCgYIKoZIzj0EAwMwSTEXMBUGA1UEChMOQW50aHJvcGljLCBQQkMxLjAsBgNVBAMTJUFudGhyb3BpYyBDb250ZW50IENyZWRlbnRpYWxzIFJvb3QgQ0EwHhcNMjYwODA3MTg0MzU2WhcNMjgwODA2MTk0MzU2WjBEMRcwFQYDVQQKEw5BbnRocm9waWMsIFBCQzEpMCcGA1UEAxMgQW50aHJvcGljIENsYXVkZSBDb250ZW50IFNpZ25pbmcwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNCAASYegpry1AYBRTVNL1CpTlbROnY3dey+UrsF9C3phYrATN3ZHf93Mo8RQN0KOUuOn19P4oWNFWe5n2/She9N7eTo1gwVjAOBgNVHQ8BAf8EBAMCB4AwFQYDVR0lBA4wDAYKKwYBBAGD6F4CATAMBgNVHRMBAf8EAjAAMB8GA1UdIwQYMBaAFM5R4gSBTmRbI/jjxM+aPpzB11zCMAoGCCqGSM49BAMDA2cAMGQCMDFzHRSeAXrSy1WOzkbhPZ6Km2wGTmZ/2gK18k8BQGXyqz88Rdrz6CTX9flAnYNVxgIwcF9c3fVhqmJKpi+UhasNUMko69cyX6STPfta3Q8EjyzDjzoyrol46FP6VFHhvUcJoWNwYWRZDZ4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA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";
  const FR = {"idle": 0, "blink": 1, "breathe": 2, "walk0": 3, "walk1": 4, "walk2": 5, "walk3": 6, "lookL": 7, "lookR": 8, "lookU": 9, "happy": 10, "jump": 11, "surprised": 12, "thinking": 13, "sleep": 14, "sleep2": 15, "drag": 16, "pet": 17, "dizzy": 18, "land": 19, "float0": 20, "float1": 21, "float2": 22, "float3": 23, "trip0": 24, "trip1": 25, "trip2": 26, "trip3": 27, "trip4": 28, "trip5": 29, "getup0": 30, "getup1": 31, "shake": 32, "__n": 33};
  const LINES = ["오늘도 수율 100%!", "웨이퍼 한 장 굽는 중…", "HBM 뉴스 봤어?", "검사 완료! PASS ✓", "쓰다듬어 줘서 고마워", "나는 300mm야", "클린룸은 먼지 금지!", "프로브 바늘 간지러워"];
  const MUSINGS = ["오늘 뉴스 뭐 있지?", "수율 계산 중…", "HBM 가격 오를까?", "웨이퍼는 둥글다", "프로브 바늘 점검!", "심심해~"];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const SCALE = (window.WAFER_PET_SCALE || (innerWidth < 600 ? 2 : 3)), SIZE = 16 * SCALE;
  const EDGE = SIZE * 0.9;

  // 낙하산: 도트 그림(SVG). 주황 캐노피에 하늘색 줄무늬, 줄 네 가닥.
  const CHUTE = "data:image/svg+xml," + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 18" shape-rendering="crispEdges">` +
    `<g fill="#ffb547"><rect x="8" y="0" width="8" height="1"/><rect x="5" y="1" width="14" height="1"/><rect x="3" y="2" width="18" height="1"/><rect x="2" y="3" width="20" height="2"/><rect x="1" y="5" width="22" height="2"/></g>` +
    `<g fill="#5fd4e8"><rect x="10" y="1" width="4" height="6"/><rect x="2" y="3" width="3" height="4"/><rect x="19" y="3" width="3" height="4"/></g>` +
    `<g fill="#18203a"><rect x="1" y="7" width="3" height="1"/><rect x="7" y="7" width="3" height="1"/><rect x="14" y="7" width="3" height="1"/><rect x="20" y="7" width="3" height="1"/></g>` +
    `<g stroke="#e7eaf0" stroke-width=".5"><line x1="2" y1="8" x2="9" y2="18"/><line x1="8.5" y1="8" x2="10.5" y2="18"/><line x1="15.5" y1="8" x2="13.5" y2="18"/><line x1="22" y1="8" x2="15" y2="18"/></g></svg>`);

  const css = `
.wpet{position:fixed;left:0;top:0;width:${SIZE}px;height:${SIZE}px;z-index:2147483600;cursor:grab;user-select:none;-webkit-user-select:none;touch-action:none;will-change:transform}
.wpet .bd{position:absolute;inset:0;transform-origin:50% 100%;will-change:transform}
.wpet .spr{position:absolute;inset:0;background:url(${SRC}) 0 0/${FR.__n * SIZE}px ${SIZE}px no-repeat;image-rendering:pixelated;image-rendering:crisp-edges}
.wpet.flip .spr{transform:scaleX(-1)}
.wpet.sit .spr{clip-path:inset(0 0 12.5% 0)}
.wpet .sh{position:absolute;left:${SIZE * 0.19}px;right:${SIZE * 0.19}px;bottom:-3px;height:6px;border-radius:50%;background:rgba(0,0,0,.25);filter:blur(1px);transition:transform .15s,opacity .15s}
.wpet.air .sh{transform:scale(.6);opacity:.6}
.wpet.dragging{cursor:grabbing}
.wpet .chute{position:absolute;left:50%;bottom:${SIZE * 0.55}px;width:${SIZE * 1.5}px;height:${SIZE * 1.125}px;margin-left:${-SIZE * 0.75}px;background:url("${CHUTE}") 0 0/100% 100% no-repeat;image-rendering:pixelated;transform-origin:50% 100%;transform:scale(.1,.1);opacity:0;transition:transform .35s cubic-bezier(.2,1.4,.4,1),opacity .2s;pointer-events:none}
.wpet.chuting .chute{transform:scale(1,1);opacity:1}
.wpet .chip{position:absolute;left:50%;top:0;width:${SCALE * 3}px;height:${SCALE * 3}px;margin-left:${-SCALE * 1.5}px;background:#5fd4e8;box-shadow:inset ${-SCALE}px ${-SCALE}px 0 #2b8fa6;display:none;pointer-events:none}
.wpet .bub{position:absolute;bottom:${SIZE + 8}px;left:50%;transform:translateX(-50%) scale(.6);transform-origin:50% 100%;opacity:0;white-space:nowrap;background:#fff;color:#18203a;font:700 13px/1.3 "Noto Sans KR",system-ui,sans-serif;padding:7px 11px;border-radius:12px;border:2px solid #18203a;box-shadow:3px 3px 0 #18203a;transition:opacity .2s,transform .25s cubic-bezier(.2,.9,.3,1.4);pointer-events:none}
.wpet.chuting .bub{bottom:${SIZE * 1.75}px}
.wpet .bub::after{content:"";position:absolute;left:50%;bottom:-8px;margin-left:-6px;border:6px solid transparent;border-top-color:#18203a;border-bottom:0}
.wpet .bub.on{opacity:1;transform:translateX(-50%) scale(1)}
.wpet .fx{position:absolute;pointer-events:none;font:700 16px monospace;color:#ff78a0;animation:wpet-up 1s ease-out forwards}
.wpet .z{color:#8fd3ff;font-size:14px}
.wpet .q{color:#ffb547}
.wpet .dust{position:absolute;bottom:0;width:${SCALE * 2}px;height:${SCALE * 2}px;background:#c9ced8;pointer-events:none;animation:wpet-dust .6s ease-out forwards}
@keyframes wpet-puff{0%{transform:translate(0,0) scale(.5);opacity:.95}60%{opacity:.7}100%{transform:translate(var(--dx,0),var(--dy,-6px)) scale(1.5);opacity:0}}
.wpet .puff{position:absolute;bottom:-1px;background:#d5dae4;pointer-events:none;animation:wpet-puff var(--ms,.55s) cubic-bezier(.15,.7,.3,1) forwards}
@keyframes wpet-up{from{transform:translate(0,0) scale(.6);opacity:1}to{transform:translate(var(--dx,0),-40px) scale(1.2);opacity:0}}
@keyframes wpet-dust{from{transform:translate(0,0) scale(1);opacity:.9}to{transform:translate(var(--dx,0),-10px) scale(.3);opacity:0}}
@media print{.wpet{display:none}}`;
  const st = document.createElement("style"); st.textContent = css; document.head.append(st);

  const el = document.createElement("div"); el.className = "wpet"; el.setAttribute("role", "img"); el.setAttribute("aria-label", "웨이퍼 캐릭터");
  el.innerHTML = `<div class="sh"></div><div class="chute"></div><div class="bd"><div class="spr"></div></div><div class="chip"></div><div class="bub"></div>`;
  const spr = el.querySelector(".spr"), bub = el.querySelector(".bub"), bd = el.querySelector(".bd"), chip = el.querySelector(".chip");
  const mount = () => document.body.append(el);
  if (document.body) mount(); else addEventListener("DOMContentLoaded", mount);

  // ── 상태 ──
  const floorY = () => innerHeight - SIZE - (window.WAFER_PET_BOTTOM ?? 8);
  const rightEdge = () => innerWidth - SIZE - (window.WAFER_PET_RIGHT || 0);
  let x = Math.max(20, innerWidth * 0.7), y = floorY(), vx = 0, vy = 0;
  let walkV = 0, face = 1, state = "idle", until = 0, target = null, frameT = 0, walkI = 0, lastBlink = 0, overT = 0, nearT = 0, clicks = [];
  let mouse = { x: -999, y: -999, t: performance.now(), vx: 0, vy: 0 }, dragging = null, lockMood = null, sayT = 0;
  let tripHit = false, tripUp = false, sq = 0, sqv = 0, bob = 0, rot = 0, actAt = 0, chute = false, airTop = 0, tripAt = 0, sitAfter = false, hugAt = 0;
  const now = () => performance.now();
  const setF = (n) => { spr.style.backgroundPositionX = -(FR[n] ?? 0) * SIZE + "px"; };
  const go = (s, ms) => { state = s; until = now() + (ms || 0); actAt = now(); tripHit = tripUp = false; };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  function say(t, ms = 2600) { bub.textContent = t; bub.classList.add("on"); sayT = now() + ms; }
  function pop(ch, cls) {
    const s = document.createElement("span"); s.className = "fx " + (cls || ""); s.textContent = ch;
    s.style.left = rnd(SIZE * 0.15, SIZE * 0.7) + "px"; s.style.top = rnd(-6, 10) + "px"; s.style.setProperty("--dx", rnd(-20, 20) + "px");
    el.append(s); setTimeout(() => s.remove(), 1000);
  }
  function dust(n = 5) {
    for (let i = 0; i < n; i++) {
      const d = document.createElement("span"); d.className = "dust";
      d.style.left = rnd(0, SIZE) + "px"; d.style.setProperty("--dx", rnd(-18, 18) + "px");
      el.append(d); setTimeout(() => d.remove(), 650);
    }
  }
  // 옆으로 퍼지는 먼지(털썩·쿵): 양쪽 발밑에서 바닥을 따라 바깥으로
  function dustSide(n = 4, power = 1) {
    for (let i = 0; i < n * 2; i++) {
      const side = i % 2 ? 1 : -1, d = document.createElement("span"), sz = SCALE * (Math.random() < 0.5 ? 2 : 3);
      d.className = "puff"; d.style.width = d.style.height = sz + "px";
      d.style.left = (side < 0 ? SIZE * 0.18 : SIZE * 0.82 - sz) + rnd(-SCALE, SCALE) + "px";
      d.style.setProperty("--dx", side * rnd(SIZE * 0.35, SIZE * 0.8) * power + "px");
      d.style.setProperty("--dy", -rnd(1, SCALE * 3) + "px");
      d.style.setProperty("--ms", rnd(0.4, 0.7).toFixed(2) + "s");
      el.append(d); setTimeout(() => d.remove(), 750);
    }
  }
  function hop(power = 7) { if (y >= floorY() - 1) { sqv = 0.18; vy = -power * (SCALE / 4 + 0.25); go("air"); } }
  const busy = () => ["happy", "dizzy", "surprised", "trip", "hug"].includes(state);

  // ── 마우스 ──
  addEventListener("pointermove", (e) => {
    const t = now(), dt = Math.max(16, t - mouse.t);
    const moved = Math.hypot(e.clientX - mouse.x, e.clientY - mouse.y);
    const first = mouse.x === -999;
    mouse.vx = first ? 0 : (e.clientX - mouse.x) / dt; mouse.vy = first ? 0 : (e.clientY - mouse.y) / dt;
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.t = t;
    if (dragging) { x = e.clientX - dragging.ox; y = e.clientY - dragging.oy; dragging.vx = mouse.vx * 16; dragging.vy = mouse.vy * 16; }
    if (state === "sleep") { go("surprised", 700); say("앗, 깼다!"); hop(5); }
    if (state === "hug" && moved > 12) { go("idle", 800); say("또 안아줘~", 1400); }
  }, { passive: true });
  el.addEventListener("pointerdown", (e) => {
    e.preventDefault(); el.setPointerCapture(e.pointerId);
    dragging = { ox: e.clientX - x, oy: e.clientY - y, sx: e.clientX, sy: e.clientY, moved: false, vx: 0, vy: 0 };
  });
  el.addEventListener("pointermove", (e) => { if (dragging && Math.hypot(e.clientX - dragging.sx, e.clientY - dragging.sy) > 6 && !dragging.moved) { dragging.moved = true; chute = false; el.classList.remove("chuting", "sit"); el.classList.add("dragging", "air"); say("으아아 높다!", 1600); } });
  el.addEventListener("pointerup", () => {
    if (!dragging) return;
    const d = dragging; dragging = null; el.classList.remove("dragging");
    if (d.moved) { vx = Math.max(-14, Math.min(14, d.vx)); vy = Math.max(-14, Math.min(14, d.vy)); airTop = y; go("air"); return; }
    // 클릭
    const t = now(); clicks = clicks.filter((c) => t - c < 900); clicks.push(t);
    el.classList.remove("sit");
    if (clicks.length >= 3) { clicks = []; go("dizzy", 1800); say("빙글빙글…"); pop("@"); return; }
    go("happy", 1100); hop(8); pop("♥"); say(pick(LINES));
  });
  el.addEventListener("dblclick", (e) => e.preventDefault());

  // ── 혼자 놀기 ──
  function walkTo(tx, toSit) {
    target = Math.max(0, Math.min(rightEdge(), tx)); sitAfter = !!toSit;
    // 가끔은 걷다가 발이 꼬여요
    tripAt = !reduce && !toSit && Math.abs(target - x) > SIZE * 2 && Math.random() < 0.18 ? now() + rnd(500, 1600) : 0;
    go("walk", 12000);
  }
  function choose(t, idleFor) {
    if (reduce) { go("idle", 4000); return; }
    const r = Math.random();
    if (r < 0.12) { walkTo(Math.random() < 0.5 ? 0 : rightEdge(), true); return; }
    if (r < 0.5) {
      if (idleFor > 2500 && idleFor < 30000 && mouse.y > innerHeight * 0.5 && Math.random() < 0.5) walkTo(mouse.x - SIZE / 2);
      else walkTo(rnd(10, rightEdge() - 10));
      return;
    }
    const act = pick(["look", "toss", "wave", "doze", "dance", "stretch", "ponder"]);
    if (act === "look") go("look", 2600);
    else if (act === "toss") go("toss", 2300);
    else if (act === "wave") { go("wave", 1800); say("안녕~!", 1600); }
    else if (act === "doze") go("doze", 3400);
    else if (act === "dance") { go("dance", 2600); pop("♪", "q"); }
    else if (act === "stretch") { go("stretch", 1600); say("으~ 기지개", 1400); }
    else { go("ponder", 2600); pop("?", "q"); say(pick(MUSINGS), 2400); }
  }

  // ── 한 프레임 ──
  let last = now();
  function tick(t) {
    requestAnimationFrame(tick);
    const dt = Math.min(50, t - last) / 16.67; last = t;
    if (sayT && t > sayT) { bub.classList.remove("on"); sayT = 0; }
    const cx = x + SIZE / 2, cy = y + SIZE / 2, md = Math.hypot(mouse.x - cx, mouse.y - cy);
    const idleFor = t - mouse.t;
    chip.style.display = "none"; rot += (0 - rot) * 0.3 * dt;

    if (dragging) { if (dragging.moved) setF("drag"); place(t); return; }

    // 공중이면 중력 (높이 던지면 낙하산)
    if (y < floorY() - 0.5 || vy < 0 || (chute && y < floorY())) {
      airTop = Math.min(airTop, y);
      if (!chute && !reduce && vy > 1 && floorY() - airTop > SIZE * 3 && floorY() - y > SIZE * 1.5) {
        chute = true; el.classList.add("chuting"); say("낙하산 펼쳐!", 1600); sqv = -0.15;
      }
      if (chute) {
        vy += (1.1 - vy) * 0.08 * dt; vx *= Math.pow(0.95, dt);
        x += (vx + Math.sin(t / 450) * 0.7) * dt; y += vy * dt;
        rot = Math.sin(t / 450) * 8;
      } else { vy += 0.55 * dt; x += vx * dt; y += vy * dt; vx *= 0.99; }
      if (x < 0) { x = 0; vx = -vx * 0.5; } if (x > rightEdge()) { x = rightEdge(); vx = -vx * 0.5; } if (y < 0) { y = 0; vy = Math.abs(vy) * 0.2; }
      if (y >= floorY()) {
        y = floorY(); const hard = !chute && vy > 9; sqv = -Math.min(0.35, (chute ? 3 : vy) * 0.03); vy = 0; vx = 0; el.classList.remove("air");
        setF("land"); airTop = y;
        if (chute) { chute = false; el.classList.remove("chuting"); go("happy", 1000); say("휴~ 안전 착지!", 1600); dustSide(2, 0.6); }
        else if (hard) { go("dizzy", 1200); say("쿵! 어지러워…", 1500); dustSide(4, 1.2); }
        else if (state === "air") go("idle", 400);
        place(t); return;
      }
      el.classList.add("air");
      setF(chute ? "float" + [0, 1, 0, 2, 0, 1, 3, 3][Math.floor(t / 230) % 8] : state === "happy" ? "jump" : state === "surprised" ? "surprised" : "drag");
      place(t); return;
    }
    el.classList.remove("air"); y = floorY(); airTop = y;
    if (chute || el.classList.contains("chuting")) { chute = false; el.classList.remove("chuting"); }

    // 마우스 반응: 깜짝, 쓰다듬기(위에 1초), 안아주기(근처에 2초 가만히)
    if (!busy() || t > until) {
      const speed = Math.hypot(mouse.vx, mouse.vy), still = idleFor > 120;
      if (md < 90 && speed > 1.6 && !still && state !== "surprised") { go("surprised", 700); el.classList.remove("sit"); hop(6); say("깜짝이야!", 1200); nearT = 0; }
      else if (md < SIZE * 0.6) { overT += dt * 16.67; nearT = 0; if (overT > 900 && state !== "pet") { go("pet", 1400); pop("♥"); say("헤헤 간지러워", 1500); overT = 0; } }
      else if (md < SIZE * 1.8 && idleFor > 2000 && idleFor < 30000 && state !== "hug" && state !== "sleep" && mouse.t !== nearT) { overT = 0; nearT = mouse.t; go("hug", 5000); el.classList.remove("sit"); face = mouse.x > cx ? 1 : -1; say("꼬옥~", 1800); pop("♥"); hugAt = t; }
      else overT = 0;
    }

    if (lockMood && t < lockMood.until) { setF(lockMood.m); place(t); return; }
    if (t > until) {
      if (state === "sleep") { until = t + 1000; }
      else if (idleFor > 30000 && !reduce && state !== "sit") { el.classList.remove("sit"); go("sleep", 1000); say("Zzz…", 1500); }
      else if (state === "walk" || state === "trip") { go("idle", rnd(1200, 3500)); }
      else if (state === "sit") { el.classList.remove("sit"); hop(4); say("영차!", 1000); }
      else choose(t, idleFor);
    }

    // 상태별 그림
    frameT += dt * 16.67;
    const a = Math.max(0, t - actAt);
    switch (state) {
      case "walk": {
        if (tripAt && t > tripAt) { tripAt = 0; walkV = 0; go("trip", 1900); say("으앗!", 700); break; }
        const dir = Math.sign(target - x); face = dir || face;
        walkV += ((dir * 1.1) - walkV) * 0.08 * dt; x += Math.abs(target - x) < 30 ? walkV * Math.max(0.15, Math.abs(target - x) / 30) * dt : walkV * dt; bob += dt * 0.32;
        if (frameT > 110) { frameT = 0; walkI = (walkI + 1) % 4; }
        setF("walk" + walkI);
        if (Math.abs(target - x) < 0.6) {
          walkV = 0;
          // 가장자리에 닿으면 털썩
          if (sitAfter || x < EDGE || x > rightEdge() - EDGE) { sitAfter = false; go("sit", rnd(3500, 6500)); el.classList.add("sit"); sqv = -0.3; dustSide(4, 1); say(pick(["털썩", "여기 좋다~", "잠깐 쉬어야지"]), 1500); }
          else go("idle", rnd(1200, 3500));
        }
        break; }
      case "trip": {
        // 도트 프레임: 발 걸림 → 기울기 → 쿵(납작, 옆 먼지) → 바둥바둥 → 일어나서 털기
        if (a < 360) { setF(a < 110 ? "trip0" : a < 230 ? "trip1" : "trip2"); x += face * (a < 230 ? 1.6 : 0.9) * dt; x = Math.max(0, Math.min(rightEdge(), x)); }
        else if (a < 1250) {
          if (!tripHit) { tripHit = true; sqv = -0.22; dustSide(4, 1); say(pick(["꽈당!", "아야…", "철퍼덕"]), 1100); }
          setF(a < 520 ? "trip3" : Math.floor(a / 150) % 2 ? "trip4" : "trip5");
        }
        else if (a < 1450) setF("getup0");
        else if (a < 1650) { setF("getup1"); if (!tripUp) { tripUp = true; sqv = 0.15; } }
        else { setF(Math.floor(a / 90) % 2 ? "shake" : "idle"); if (a < 1700) say("괜찮아!", 1000); }
        break; }
      case "sit": setF(Math.floor(a / 2600) % 2 ? "breathe" : (Math.floor(a / 250) % 12 === 0 ? "blink" : "idle")); break;
      case "hug": {
        setF("pet");
        rot = Math.max(-12, Math.min(12, (mouse.x - cx) / SIZE * 8));
        if (Math.floor((t - hugAt) / 700) !== Math.floor((t - hugAt - dt * 16.67) / 700)) { pop("♥"); sqv -= 0.08; }
        break; }
      case "look": { const seq = [["lookR", -1], ["lookU", face], ["lookR", 1], ["idle", face]]; const [n, f] = seq[Math.min(3, Math.floor(a / 650))]; face = f; setF(n); break; }
      case "toss": {
        setF(a < 300 || a > 1900 ? "happy" : "lookU");
        if (a > 300 && a < 1900) { const u = (a - 300) / 1600; chip.style.display = "block"; chip.style.transform = `translateY(${(-4 * u * (1 - u) * SIZE * 1.6).toFixed(1)}px) rotate(${(u * 720).toFixed(0)}deg)`; }
        if (a > 1900 && a < 1950) pop("✓", "q");
        break; }
      case "wave": setF(Math.floor(a / 220) % 2 ? "happy" : "idle"); break;
      case "doze": setF(Math.floor(a / 700) % 2 ? "sleep2" : "blink"); if (Math.random() < 0.01 * dt) pop("z", "z"); break;
      case "dance": { const beat = Math.floor(a / 325); setF(beat % 2 ? "happy" : "jump"); if (beat !== Math.floor((a - dt * 16.67) / 325) && beat % 2 === 0) { face = -face; hop(3); } break; }
      case "stretch": setF(a < 900 ? "jump" : "blink"); break;
      case "ponder": setF("thinking"); break;
      case "sleep": setF(Math.floor(t / 900) % 2 ? "sleep" : "sleep2"); if (Math.random() < 0.012) pop("z", "z"); break;
      case "happy": setF("happy"); break;
      case "pet": setF("pet"); break;
      case "dizzy": setF("dizzy"); break;
      case "surprised": setF("surprised"); break;
      default: {
        if (md < 260) { face = mouse.x > cx ? 1 : -1; setF(mouse.y < y - 40 ? "lookU" : "lookR"); }
        else if (t - lastBlink > 3200 + Math.random() * 2000) { setF("blink"); if (t - lastBlink > 3400) lastBlink = t; }
        else setF(Math.floor(t / 700) % 2 ? "breathe" : "idle");
      }
    }
    place(t);
  }
  function place(t) {
    el.classList.toggle("flip", face < 0);
    // 스프링으로 찌그러짐이 부드럽게 돌아옴 + 걸을 때 살짝 통통
    sqv += (-sq) * 0.25; sqv *= 0.72; sq += sqv;
    const walkBob = state === "walk" ? Math.abs(Math.sin(bob)) * -SCALE : 0;
    const breath = state === "idle" || state === "sit" ? Math.sin(t / 600) * 0.025 : chute ? Math.sin(t / 230) * 0.03 : 0;
    const air = y < floorY() - 1 && !chute ? Math.max(-0.12, Math.min(0.12, vy * 0.012)) : 0;
    const reach = state === "stretch" && t - actAt < 900 ? Math.sin(Math.max(0, t - actAt) / 900 * Math.PI) * 0.18 : 0;
    const nod = state === "doze" && Math.floor(Math.max(0, t - actAt) / 700) % 2 ? SCALE : 0;
    const seat = state === "sit" ? SIZE * 0.125 : 0;
    const float = chute ? Math.sin(t / 300) * SCALE * 0.8 : 0;
    const k = 1 + sq + breath + air + reach;
    bd.style.transform = `translateY(${(walkBob + nod + seat + float).toFixed(2)}px) rotate(${(chute ? rot * -0.3 : rot).toFixed(1)}deg) scale(${(1 / k).toFixed(3)}, ${k.toFixed(3)})`;
    const swing = chute ? rot : 0;  // 낙하산 탈 땐 낙하산째 진자처럼 흔들림
    el.style.transformOrigin = `50% ${(-SIZE * 0.55).toFixed(1)}px`;
    el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${swing.toFixed(1)}deg)`;
  }
  addEventListener("resize", () => { x = Math.min(x, rightEdge()); y = Math.min(y, floorY()); });
  requestAnimationFrame(tick);

  window.WaferPet = {
    say, el,
    mood(m, ms = 2000) { lockMood = { m: m === "thinking" ? "thinking" : m, until: now() + ms }; },
    hide() { el.style.display = "none"; }, show() { el.style.display = ""; },
    // 하늘로 던지기: WaferPet.fling(0, -30) 이면 낙하산 타고 내려와요
    fling(fx = 0, fy = -30) { el.classList.remove("sit"); vx = fx; vy = fy; airTop = y; go("air"); },
    // 동작 시키기: look, toss, wave, doze, dance, stretch, ponder, trip, sit
    act(name) {
      el.classList.remove("sit");
      if (name === "trip") { walkV = 0; go("trip", 1900); say("으앗!", 700); }
      else if (name === "sit") { go("sit", 5000); el.classList.add("sit"); sqv = -0.3; dustSide(4, 1); say("털썩", 1500); }
      else go(name, { look: 2600, toss: 2300, wave: 1800, doze: 3400, dance: 2600, stretch: 1600, ponder: 2600 }[name] || 1500);
    },
  };
})();
