/*!
 * wafer-pet.js v4 — Probe의 대표 캐릭터 "웨이퍼". 그림·동작이 모두 이 파일 안에 있습니다.
 * 프레임은 rig.py(도트 리그) + PixelLab(춤·폴짝·재채기)으로 그리고 build.py가 여기에 합칩니다.
 *
 * 마우스로 놀기
 *  - 눈과 고개가 마우스를 따라다님 / 빠르게 다가오면 깜짝 / 아래쪽에서 멀어지면 뛰어서 따라옴
 *  - 위에서 좌우로 문지르면 쓰다듬기 / 가까이에 2초 두면 안아 줌
 *  - 클릭: 폴짝, 발 쪽 클릭: 간지럼, 두 번 클릭: 공중제비, 네 번 연속: 어지러움
 *  - 끌어서 던지기, 높이 던지면 낙하산
 * 혼자 놀기: 걷기·뛰기·데굴데굴 구르기·칩 던지기·신문 읽기·춤·기지개·졸기·재채기·앉기·넘어지기
 * 다른 코드에서: WaferPet.say("안녕!"), .mood("thinking"|"happy"|"surprised"|"star", ms), .talk(true|false), .act("roll"), .hide(), .show()
 */
(function () {
  "use strict";
  if (window.WaferPet) return;
  const SRC = "data:image/png;base64,__SPRITE__";
  const M = __META__;
  const CL = M.clips;
  const LINES = ["오늘도 수율 100%!", "웨이퍼 한 장 굽는 중…", "HBM 뉴스 봤어?", "검사 완료! PASS ✓", "나는 300mm야", "클린룸은 먼지 금지!", "프로브 바늘 간지러워", "오늘도 화이팅!"];
  const MUSINGS = ["오늘 뉴스 뭐 있지?", "수율 계산 중…", "HBM 가격 오를까?", "웨이퍼는 왜 둥글까?", "프로브 바늘 점검!"];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const S = window.WAFER_PET_SCALE || (innerWidth < 600 ? 1.5 : 2);
  const BW = 32 * S, BH = 36 * S;                       // 손이 닿는 몸 크기
  const OX = -(M.w * S - BW) / 2, OY = BH - 60 * S;      // 그림 칸 안에서 바닥은 60번째 줄

  // ── 작은 도트 그림(하트·음표 등)과 낙하산 ──
  const dot = (rows, col) => "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${rows[0].length} ${rows.length}" shape-rendering="crispEdges">` +
    rows.map((r, y) => [...r].map((c, x) => (col[c] ? `<rect x="${x}" y="${y}" width="1" height="1" fill="${col[c]}"/>` : "")).join("")).join("") + "</svg>");
  const K = "#1b264a";
  const FX = {
    heart: dot([".KK.KK.", "KPPKPPK", "KPWPPPK", "KPPPPPK", ".KPPPK.", "..KPK..", "...K..."], { K, P: "#ff78a0", W: "#ffd3e0" }),
    note: dot(["..KKKKK", "..KYYYK", "..KYKYK", "..KYKYK", "KKKYKYK", "KYYYKYK", "KYYKKKK"], { K, Y: "#ffb547" }),
    z: dot(["KKKKKK", "KCCCCK", "KKKCKK", ".KCKK.", "KKCKKK", "KCCCCK", "KKKKKK"], { K, C: "#8fd3ff" }),
    q: dot([".KKKK.", "KYYYYK", "KKKKYK", ".KYYKK", ".KKKK.", ".KYYK.", ".KKKK."], { K, Y: "#ffb547" }),
    star: dot(["...K...", "..KYK..", "KKKYKKK", "KYYYYYK", ".KYYYK.", "KYYKYYK", "KKK.KKK"], { K, Y: "#ffdc6e" }),
    swirl: dot([".KKKK.", "KCCCCK", "KCKKCK", "KCKCCK", "KCKKKK", ".KCCCK", "..KKK."], { K, C: "#b0a8ff" }),
    ok: dot(["......K", ".....KG", "K...KGK", "GK.KGK.", "KGKGK..", ".KGK...", "..K...."], { K, G: "#7be8b0" }),
  };
  const CHUTE = dot([
    "...........KKKKKKKK...........", "........KKKCCCOOCCCKKK........", "......KKOOKCCCOOCCCKOOKK......", ".....KOOOOCCCCOOCCCCOOOOK.....", "....KOOOOKCCCOOOOCCCKOOOOK....", "...KOOOOOKCCCOOOOCCCKOOOOOK...",
    "..KCOOOOOCCCCOOOOCCCCOOOOOCK..", "..KCCOOOKCCCCOOOOCCCCKOOOCCK..", ".KCCCOOOKCCCOOOOOOCCCKOOOCCCK.", ".KCCCOOOKCCCOOOOOOCCCKOOOCCCK.", "KKKKKKKKKKKKKKKKKKKKKKKKKKKKKK", "K.K.....K....K..K....K.....K.K",
    ".W.......W...........W......W.", "..W......W...........W.....W..", "...W......W.........W.....W...", "....W.....W.........W....W....", ".....W.....W.......W....W.....", "......W....W.......W...W......"],
    { K, O: "#ffb547", C: "#5fd4e8", W: "#c9d3e6" });

  const css = `
.wpet{position:fixed;left:0;top:0;width:${BW}px;height:${BH}px;z-index:2147483600;cursor:grab;user-select:none;-webkit-user-select:none;touch-action:none;will-change:transform}
.wpet .spr{position:absolute;left:${OX}px;top:${OY}px;width:${M.w * S}px;height:${M.h * S}px;background:url(${SRC}) 0 0/${M.cols * M.w * S}px ${M.rows * M.h * S}px no-repeat;image-rendering:pixelated;pointer-events:none}
.wpet.flip .spr{transform:scaleX(-1)}
.wpet .sh{position:absolute;left:12%;right:12%;bottom:${-S}px;height:${3 * S}px;border-radius:50%;background:rgba(0,0,0,.28);pointer-events:none}
.wpet.dragging{cursor:grabbing}
.wpet .chute{position:absolute;left:50%;bottom:${BH - 6 * S}px;width:${60 * S}px;height:${36 * S}px;margin-left:${-30 * S}px;background:url("${CHUTE}") 0 0/100% 100% no-repeat;image-rendering:pixelated;transform-origin:50% 100%;transform:scale(.1);opacity:0;transition:transform .35s cubic-bezier(.2,1.4,.4,1),opacity .15s;pointer-events:none}
.wpet.chuting .chute{transform:none;opacity:1}
.wpet .bub{position:absolute;bottom:${BH + 10}px;left:50%;transform:translateX(calc(-50% + var(--bx,0px))) scale(.6);transform-origin:50% 100%;opacity:0;z-index:2;white-space:nowrap;background:#fff;color:#18203a;font:700 13px/1.3 "Noto Sans KR",system-ui,sans-serif;padding:7px 11px;border-radius:4px;border:2px solid #18203a;box-shadow:3px 3px 0 #18203a;transition:opacity .2s,transform .25s cubic-bezier(.2,.9,.3,1.4);pointer-events:none}
.wpet.chuting .bub{bottom:${BH + 34 * S}px}
.wpet .bub::after{content:"";position:absolute;left:calc(50% - var(--bx,0px));bottom:-8px;margin-left:-6px;border:6px solid transparent;border-top-color:#18203a;border-bottom:0}
.wpet .bub.on{opacity:1;transform:translateX(calc(-50% + var(--bx,0px))) scale(1)}
.wpet .fx{position:absolute;width:${7 * S}px;height:${7 * S}px;background:0 0/100% 100% no-repeat;image-rendering:pixelated;pointer-events:none;animation:wpet-up 1.15s steps(14) forwards}
.wpet .puff{position:absolute;bottom:${-S}px;background:#d5dae4;box-shadow:inset ${-S}px ${-S}px 0 #a9b2c6;pointer-events:none;animation:wpet-puff var(--ms,.55s) steps(8) forwards}
@keyframes wpet-puff{0%{transform:translate(0,0) scale(.6);opacity:1}60%{opacity:.8}100%{transform:translate(var(--dx,0),var(--dy,-6px)) scale(1.4);opacity:0}}
@keyframes wpet-up{0%{transform:translate(0,0);opacity:0}12%{opacity:1}45%{transform:translate(var(--dx),-22px)}75%{opacity:1}100%{transform:translate(calc(var(--dx)*-.4),-48px);opacity:0}}
@media print{.wpet{display:none}}`;
  const st = document.createElement("style"); st.textContent = css; document.head.append(st);
  const el = document.createElement("div"); el.className = "wpet"; el.setAttribute("role", "img"); el.setAttribute("aria-label", "웨이퍼 캐릭터");
  el.innerHTML = `<div class="sh"></div><div class="chute"></div><div class="spr"></div><div class="bub"></div>`;
  const spr = el.querySelector(".spr"), bub = el.querySelector(".bub"), sh = el.querySelector(".sh");
  const mount = () => document.body.append(el);
  if (document.body) mount(); else addEventListener("DOMContentLoaded", mount);

  // ── 상태 ──
  const now = () => performance.now(), rnd = (a, b) => a + Math.random() * (b - a), pick = (a) => a[Math.floor(Math.random() * a.length)];
  const floorY = () => innerHeight - BH - (window.WAFER_PET_BOTTOM ?? 8);
  const right = () => innerWidth - BW - (window.WAFER_PET_RIGHT || 0);
  const clampX = (v) => Math.max(0, Math.min(right(), v));
  let x = clampX(innerWidth * 0.7), y = floorY(), vx = 0, vy = 0, face = 1;
  let state = "idle", at = now(), until = at + 1500, marks = {};
  let mode = "walk", target = 0, sitAfter = false, tripAt = 0, speed = 0, gone = 0;
  let mouse = { x: -999, y: -999, t: now(), vx: 0, vy: 0 }, drag = null, clicks = [], rub = 0, rubDir = 0, near = 0, hugged = 0;
  let chute = false, airTop = 0, jumpKind = "", nextBlink = at + 2000, blinkAt = 0, sayT = 0, mood = null, talking = false, lastScare = 0, lastChase = 0, gx = 0, gy = 0, shown = -1;

  function frame(name, i) {
    const f = CL[name][2], n = f[Math.max(0, Math.min(f.length - 1, i))];
    if (n !== shown) { shown = n; spr.style.backgroundPosition = `${-(n % M.cols) * M.w * S}px ${-Math.floor(n / M.cols) * M.h * S}px`; }
  }
  const len = (name) => (CL[name][2].length / CL[name][0]) * 1000;
  const anim = (name, ms) => { const c = CL[name], i = Math.floor((ms / 1000) * c[0]); frame(name, c[1] ? i % c[2].length : i); };
  const go = (s, ms) => { state = s; at = now(); until = at + (ms ?? (CL[s] ? len(s) : 1000)); marks = {}; };
  const once = (k, fn) => { if (!marks[k]) { marks[k] = 1; fn(); } };
  function say(t, ms = 2400) { bub.textContent = t; bub.classList.add("on"); sayT = now() + ms; }
  function pop(kind, n = 1) {
    for (let i = 0; i < n; i++) setTimeout(() => {
      const s = document.createElement("span"); s.className = "fx"; s.style.backgroundImage = `url("${FX[kind]}")`;
      const talk = bub.classList.contains("on"), L = Math.random() < 0.5; // 말풍선이 있으면 양옆에서 떠오름
      s.style.left = (talk ? (L ? rnd(-12, -5) * S : BW + rnd(-2, 5) * S) : rnd(0, BW - 7 * S)) + "px"; s.style.top = rnd(-8, 6) * S * 0.5 + "px"; s.style.setProperty("--dx", rnd(-16, 16) + "px");
      el.append(s); setTimeout(() => s.remove(), 1150);
    }, i * 160);
  }
  function dust(n = 3, power = 1, only = 0) {
    for (let i = 0; i < n * 2; i++) {
      const side = only || (i % 2 ? 1 : -1), d = document.createElement("span"), z = S * (2 + Math.floor(Math.random() * 3));
      d.className = "puff"; d.style.width = d.style.height = z + "px"; d.style.left = (side < 0 ? BW * 0.15 : BW * 0.85 - z) + "px";
      d.style.setProperty("--dx", side * rnd(BW * 0.25, BW * 0.65) * power + "px"); d.style.setProperty("--dy", -rnd(1, 7 * S) + "px"); d.style.setProperty("--ms", rnd(0.4, 0.7).toFixed(2) + "s");
      el.append(d); setTimeout(() => d.remove(), 720);
    }
  }
  const onFloor = () => y >= floorY() - 0.5 && vy >= 0;
  function jump(power, kind = "") { if (onFloor()) { jumpKind = kind; go("crouch", 170); marks.power = power; } }
  function goTo(tx, how, sit) {
    target = clampX(tx); mode = how; sitAfter = !!sit; speed = 0; gone = 0;
    face = Math.sign(target - x) || face;
    tripAt = how !== "roll" && !sit && Math.abs(target - x) > BW * 4 && Math.random() < (how === "run" ? 0.22 : 0.12) ? now() + rnd(700, 1500) : 0;
    if (how === "roll") go("tuck"); else go("move", 15000);
  }
  const calm = () => ["idle", "move", "sit", "sleep", "look", "news", "doze", "ponder"].includes(state);

  // ── 마우스 ──
  addEventListener("pointermove", (e) => {
    const t = now(), dt = Math.max(1, t - mouse.t);
    mouse = { x: e.clientX, y: e.clientY, t, vx: (e.clientX - mouse.x) / dt, vy: (e.clientY - mouse.y) / dt };
    if (state === "sleep") { go("surprised"); say("앗, 안 잤어!", 1400); }
    if (drag) {
      drag.vx = mouse.vx * 15; drag.vy = mouse.vy * 15;
      if (drag.moved) { x = Math.max(0, Math.min(innerWidth - BW, e.clientX - BW / 2)); y = Math.max(0, Math.min(floorY(), e.clientY - BH * 0.2)); if (Math.abs(mouse.vx) > 0.4) face = Math.sign(mouse.vx); }
      return;
    }
    const over = e.clientX > x - 6 && e.clientX < x + BW + 6 && e.clientY > y - 8 && e.clientY < y + BH + 6;
    if (over && onFloor() && e.pointerType !== "touch") {   // 좌우로 문지르면 쓰다듬기
      const d = Math.sign(mouse.vx); if (d && d !== rubDir && Math.abs(mouse.vx) < 2.5) { rubDir = d; rub++; }
      if (state === "pet") { until = t + 700; if (rub % 5 === 4) { rub++; pop("heart"); } }
      else if (rub >= 3 && calm()) { rub = 0; go("pet", 900); say(pick(["헤헤 좋아", "거기 거기!", "골골골…"]), 1600); pop("heart", 2); }
    } else if (!over) rub = 0;
  }, { passive: true });
  el.addEventListener("pointerdown", (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); drag = { sx: e.clientX, sy: e.clientY, moved: false, vx: 0, vy: 0 }; });
  el.addEventListener("pointermove", (e) => {
    if (drag && !drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) { drag.moved = true; setChute(false); el.classList.add("dragging"); go("drag", 1e9); say(pick(["으아아 높다!", "어디 가?", "놓지 마~!"]), 1500); }
  });
  const drop = (e) => {
    if (!drag) return;
    const d = drag; drag = null; el.classList.remove("dragging");
    if (d.moved) { const c = (v) => Math.max(-15, Math.min(15, now() - mouse.t > 90 ? 0 : v)); vx = c(d.vx); vy = c(d.vy); airTop = y; jumpKind = Math.abs(vx) > 7 ? "flip" : ""; go("air", 1e9); if (y >= floorY()) y = floorY() - 1; return; }
    if (e.type === "pointercancel") return;
    const t = now(); clicks = clicks.filter((c) => t - c < 1100); clicks.push(t);
    if (clicks.length >= 4) { clicks = []; go("dizzy", 2300); say("빙글빙글…"); pop("swirl", 3); }
    else if (clicks.length === 2 && t - clicks[0] < 420) { jump(12.5, "flip"); say("얍!", 1100); }
    else if (e.clientY > y + BH * 0.72) { go("tickle", 1500); say(pick(["아하하 간지러!", "발은 안 돼~!", "히히힛"]), 1500); }
    else if (onFloor()) { jump(10, "happy"); say(pick(LINES)); pop("heart"); }
  };
  el.addEventListener("pointerup", drop); el.addEventListener("pointercancel", drop);
  let sc = scrollY, scT = 0;
  addEventListener("scroll", () => { // 화면을 휙 넘기면 들썩
    const t = now(), d = Math.abs(scrollY - sc), v = d / Math.max(8, t - scT); sc = scrollY; scT = t;
    if (v > 6 && d > 60 && t - lastScare > 9000 && calm() && onFloor() && !reduce) { lastScare = t; jump(7); say("우와앗!", 900); }
  }, { passive: true });

  // ── 혼자 놀기 ──
  let recent = [];
  function choose(t, idle) {
    if (reduce) { go("idle", 5000); return; }
    const r = Math.random();
    if (r < 0.46) {
      const how = r < 0.27 ? "walk" : r < 0.37 ? "roll" : "run", edge = Math.random() < 0.3;
      let tx = edge ? (Math.random() < 0.5 ? 0 : right()) : rnd(0, right());
      if (Math.abs(tx - x) < BW * 1.5) tx = x < right() / 2 ? x + BW * 3 : x - BW * 3;
      goTo(tx, how, edge && how === "walk"); return;
    }
    const act = pick(["toss", "wave", "doze", "dance", "dance2", "stretch", "ponder", "news", "shine", "bounce", "sneeze", "sit"].filter((a) => !recent.includes(a) && (a === "sit" || CL[a])));
    recent = [act, ...recent].slice(0, 5); doAct(act);
  }
  function doAct(a) {
    if (!CL[a]) return;
    if (a === "sit") return go("sitdown");
    if (a === "roll" || a === "run" || a === "walk") return goTo(x < right() / 2 ? right() * 0.85 : right() * 0.12, a);
    if (a === "flip") return jump(12.5, "flip");
    go(a, CL[a][1] ? { wave: 2000, dance: 3200, dance2: 3750, ponder: 3400, shine: len("shine") }[a] || 2200 : len(a) + 60);
    if (a === "wave") say("안녕~!", 1700); else if (a === "ponder") { pop("q"); say(pick(MUSINGS)); } else if (a === "stretch") say("으~ 기지개", 1700); else if (a === "news") say("어디 보자…", 1500); else if (a === "trip") say("으앗!", 600);
  }

  function setChute(on) { chute = on; el.classList.toggle("chuting", on); }
  function gaze() { // 마우스 쪽으로 고개를 돌리는 그림 고르기(5x3)
    const dx = mouse.x - (x + BW / 2), dy = mouse.y - (y + BH * 0.4), d = Math.hypot(dx, dy);
    const on = mouse.x > -900 && now() - mouse.t < 6000 && d < 900;
    const wx = on ? Math.max(-2, Math.min(2, dx / 95)) : 0, wy = on ? Math.max(-1, Math.min(1, dy / 130)) : 0;
    gx += (wx - gx) * 0.16; gy += (wy - gy) * 0.16;
  }

  // ── 한 프레임 ──
  let last = now();
  function tick(t) {
    requestAnimationFrame(tick);
    const ms = Math.min(50, t - last), dt = ms / 16.67; last = t;
    if (sayT && t > sayT) { bub.classList.remove("on"); sayT = 0; }
    const a = Math.max(0, t - at), cx = x + BW / 2, cy = y + BH / 2, md = Math.hypot(mouse.x - cx, mouse.y - cy), idle = t - mouse.t;
    gaze();
    if (state === "drag") { anim("drag", a); return place(); }

    if (state === "air") {
      airTop = Math.min(airTop, y);
      if (!chute && !reduce && vy > 1 && floorY() - airTop > BH * 2.6 && floorY() - y > BH * 1.2) { setChute(true); say("낙하산 펼쳐!", 1500); jumpKind = ""; }
      if (chute) { vy += (1.3 - vy) * 0.09 * dt; vx *= Math.pow(0.95, dt); x += (vx + Math.sin(t / 460) * 0.9) * dt; anim("float", a); }
      else {
        vy += 0.62 * dt; x += vx * dt;
        if (jumpKind === "flip") { const n = CL.flip[2].length; frame("flip", Math.min(n - 1, Math.floor((a / 640) * n))); }
        else if (vy < -1) frame("up", Math.min(3, Math.floor((1 - Math.abs(vy) / 11) * 4))); else frame("down", Math.min(3, Math.floor(vy / 3)));
      }
      y += vy * dt;
      if (x < 0 || x > right()) { x = clampX(x); vx *= -0.5; } if (y < 0) { y = 0; vy = Math.abs(vy) * 0.2; }
      if (y >= floorY()) {
        const hard = !chute && vy > 13, soft = chute, was = jumpKind; y = floorY(); vy = 0; const sx = vx; vx = 0; setChute(false); jumpKind = ""; dust(hard ? 5 : 2, hard ? 1.3 : 0.7);
        if (hard) { go("trip"); at -= (7 / CL.trip[0]) * 1000; say("쿵! 아야야…", 1500); pop("swirl", 2); marks.hit = 1; }
        else if (Math.abs(sx) > 5) { face = Math.sign(sx); goTo(x + sx * 26, "roll"); go("roll", 15000); speed = Math.abs(sx); }
        else { go("land"); marks.then = soft || was === "flip" ? "star" : was; if (soft) say("휴~ 안전 착지!", 1500); }
      }
      return place();
    }
    { const f = floorY(); y = Math.abs(f - y) < 1 || t - last > 40 ? f : y + (f - y) * Math.min(1, 0.25 * dt); } // 바닥 높이가 바뀌면 부드럽게 옮겨 탐

    // 마우스 반응
    if (calm() && mouse.x > -900 && !reduce) {
      if (md < 130 && Math.hypot(mouse.vx, mouse.vy) > 2.2 && idle < 60 && t - lastScare > 6000) { lastScare = t; go("surprised", 850); say("깜짝이야!", 1100); }
      else if (md < BW * 1.4 && md > BW * 0.3 && idle > 2000 && idle < 20000 && hugged !== mouse.t && state !== "sleep") { hugged = mouse.t; face = mouse.x > cx ? 1 : -1; go("hug", 3600); say("꼬옥~", 1600); pop("heart", 3); }
      else if (state === "idle" && mouse.y > innerHeight * 0.62 && Math.abs(mouse.x - cx) > 260 && idle > 250 && idle < 3000 && t - lastChase > 12000) { lastChase = t; goTo(mouse.x - BW / 2 - Math.sign(mouse.x - cx) * BW * 1.1, "run"); say(pick(["같이 가~!", "거기 서!", "기다려!"]), 1300); }
    }
    if (talking && calm() && state !== "move") { state = "talk"; at = t; until = 1e15; }
    if (mood && t < mood.until && calm()) { state = mood.clip; at = t; until = mood.until; marks = {}; } else if (mood && t >= mood.until) mood = null;

    if (t > until) {
      const s = state;
      if (s === "crouch") { vy = -marks.power; airTop = y; go("air", 1e9); y -= 1; return place(); }
      if (s === "tuck") { if (marks.back) go("idle", rnd(800, 2200)); else go("roll", 15000); }
      else if (s === "land" && marks.then) go(marks.then, marks.then === "star" ? 1000 : 860);
      else if (s === "sitdown") { go("sit", rnd(4800, 8000)); say(pick(["털썩", "여기 좋다~", "잠깐 쉬어야지"]), 1500); }
      else if (s === "sit") { jump(6); say("영차!", 900); }
      else if (s === "sleep") until = t + 1000;
      else if (idle > 45000 && !reduce && s === "idle") { go("sleep", 1000); say("Zzz…", 1500); }
      else if (s === "idle") choose(t, idle);
      else go("idle", rnd(1400, 3600));
    }

    const b = Math.max(0, t - at);
    switch (state) {
      case "idle": case "look": {
        if (t > nextBlink) { blinkAt = t; nextBlink = t + (Math.random() < 0.2 ? 330 : rnd(2200, 5200)); }
        const ix = Math.round(gx), iy = Math.round(gy);
        if (t - blinkAt < len("blink") && !ix && !iy) anim("blink", t - blinkAt);
        else if (ix || iy) { face = 1; frame("look", (Math.floor(t / 700) % 2) * 15 + (iy + 1) * 5 + ix + 2); }
        else anim("idle", b);
        break; }
      case "move": case "roll": {
        if (tripAt && t > tripAt) { tripAt = 0; go("trip"); say("으앗!", 600); break; }
        const left = target - x, dir = Math.sign(left) || face, how = state === "roll" ? "roll" : mode;
        const top = { walk: 1.05, run: 3.3, roll: 3.8 }[how], stride = { walk: 24, run: 46, roll: 91 }[how] * S;
        face = dir; speed += (top - speed) * 0.09 * dt;
        const slow = how === "run" ? 1 : Math.min(1, Math.abs(left) / (how === "roll" ? 70 : 26) + 0.18), step = Math.min(Math.abs(left), speed * slow * dt);
        x += dir * step; gone += step;
        const n = CL[how][2].length; frame(how, Math.floor((gone / stride) * n) % n);
        if (how === "run" && Math.floor(gone / stride * 2) !== Math.floor((gone - step) / stride * 2)) dust(1, 0.4, -1 * 1 * (face < 0 ? -1 : 1));
        if (Math.abs(target - x) < 0.5) {
          if (how === "roll") { go("tuck"); marks.back = 1; if (Math.random() < 0.35) { go("dizzy", 1500); pop("swirl", 2); } }
          else if (sitAfter) { sitAfter = false; go("sitdown"); }
          else if (how === "run") { go("brake"); dust(3, 0.9, face); } else go("idle", rnd(1200, 3200));
        }
        break; }
      case "tuck": { const n = CL.tuck[2].length, i = Math.floor((b / 1000) * CL.tuck[0]); frame("tuck", marks.back ? n - 1 - i : i); break; }
      case "brake": anim("brake", b); if (b < 170) x = clampX(x + face * 1.4 * dt); break;
      case "sitdown": anim("sitdown", b); if (b > 200) once("d", () => dust(4, 1)); break;
      case "trip": {
        anim("trip", b); const h = (7 / CL.trip[0]) * 1000;
        if (b < h) x = clampX(x + face * 1.7 * dt); else once("hit", () => { dust(5, 1.2); say(pick(["꽈당!", "아야…", "철퍼덕"]), 1200); pop("swirl", 2); });
        if (b > (31 / CL.trip[0]) * 1000) once("up", () => { dust(2, 0.6); say("괜찮아!", 1000); });
        break; }
      case "toss": anim("toss", b); if (b > 1580) once("c", () => { pop("ok"); say("나이스 캐치!", 1100); }); break;
      case "sneeze": anim("sneeze", b); once("a", () => say("에… 에…", 1000)); if (b > len("sneeze") * 0.74) once("c", () => { dust(4, 1.6, face); say("에취!!", 1100); }); break;
      case "news": anim("news", b); if (b > len("news") * 0.75) once("c", () => say(pick(["오, 이 소식 재밌다!", "흠… 흥미롭군", "메모해 둬야지"]), 1500)); break;
      case "doze": anim("doze", b); if (b > len("doze") * 0.4) once("z", () => pop("z", 2)); if (b > len("doze") * 0.88) once("w", () => say("헉, 안 졸았어", 1200)); break;
      case "sleep": anim("sleep", b); { const n = Math.floor(b / 1700); once("z" + n, () => n && pop("z")); } break;
      case "dance": case "dance2": anim(state, b); { const n = Math.floor(b / 800); once("n" + n, () => pop("note")); } break;
      case "star": anim("star", b); { const n = Math.floor(b / 600); once("s" + n, () => pop("star")); } break;
      case "hug": anim("hug", b); if (idle < 60) { until = t; } break;
      default: anim(CL[state] ? state : "idle", b);
    }
    place();
  }
  const dpr = window.devicePixelRatio || 1, snap = (v) => Math.round(v * dpr) / dpr;
  function place() {
    el.classList.toggle("flip", face < 0);
    const up = Math.max(0, floorY() - y), k = Math.max(0.35, 1 - up / 260);
    sh.style.transform = `translateY(${up}px) scale(${k.toFixed(2)},${k.toFixed(2)})`; sh.style.opacity = up > 320 ? 0 : k;
    if (sayT) { const w = bub.offsetWidth / 2 + 8, c = x + BW / 2; bub.style.setProperty("--bx", Math.round(Math.max(0, w - c) - Math.max(0, c + w - innerWidth)) + "px"); }
    el.style.transform = `translate3d(${snap(x)}px,${snap(y)}px,0)`;
  }
  addEventListener("resize", () => { x = clampX(x); target = clampX(target); if (state !== "air" && state !== "drag") y = floorY(); });
  requestAnimationFrame(tick);

  window.WaferPet = {
    say, el, clips: Object.keys(CL), state: () => state,
    mood(m, ms = 2000) { const clip = { thinking: "ponder" }[m] || m; if (CL[clip]) { if (mood && state === mood.clip) until = 0; mood = { clip, until: now() + ms }; } },
    talk(on, tx) { if (on && !talking && tx !== undefined && calm() && Math.abs(clampX(tx) - x) > 20) { goTo(tx, "run"); tripAt = 0; } talking = !!on; if (!on && state === "talk") go("idle", 1500); },
    hide() { el.style.display = "none"; }, show() { el.style.display = ""; },
    fling(fx = 0, fy = -30) { vx = fx; vy = fy; airTop = y; jumpKind = ""; go("air", 1e9); y -= 1; },
    act: doAct,
  };
})();
