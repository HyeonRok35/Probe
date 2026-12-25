// Probe 07:41 매일 점검: 고칠 문제를 찾아 한 줄씩 출력합니다. 0건이면 "문제 0건".
// 사용: node inspect_site.js screen-YYYY-MM-DD.json [html 경로] [스크린샷 폴더]
const fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const J = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const HTML = path.resolve(process.argv[3] || "/mnt/project-files/semi-brief/web/probe-0741.html");
const OUT = process.argv[4] || "/tmp/probe-check"; fs.mkdirSync(OUT, { recursive: true });
const bad = [], add = (k, m) => bad.push(`[${k}] ${m}`);
const now = new Date(Date.now() + 9 * 3600e3), DAY = 86400e3;
const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
const age = (md) => { const [m, d] = md.split(/[./]/).map(Number); let t = Date.UTC(now.getUTCFullYear(), m - 1, d); if (t > today + 2 * DAY) t = Date.UTC(now.getUTCFullYear() - 1, m - 1, d); return Math.round((today - t) / DAY); };

// 1. 내용
if (!J.eyebrowDate.startsWith(`${now.getUTCMonth() + 1}월 ${now.getUTCDate()}일`)) add("날짜", `첫 화면 날짜가 오늘이 아님: ${J.eyebrowDate}`);
const OK = { design: [1], memory: [1, 2], foundry: [4], trade: [3], macro: [1, 3] };
for (const n of J.news) {
  if (!OK[n.stage].includes(n.bin)) add("분류", `${n.id}: stage ${n.stage}인데 bin ${n.bin} (가능: ${OK[n.stage]}) — bin은 심각도가 아니라 주제`);
  if (age(n.date) > 8) add("오래된 뉴스", `${n.id}: ${n.date}`);
  if (!n.src.every((s) => /^https:\/\//.test(s[1]))) add("출처", `${n.id}: 주소 이상`);
}
const imgs = J.news.map((n) => n.img).filter(Boolean); if (new Set(imgs).size !== imgs.length) add("사진", "같은 사진이 두 번 쓰임");
// 지금 나와 있어야 할 가장 최근 종가일(주말 제외). 한국은 16:30 이후 그날 것, 미국은 다음 날 08:00(KST) 이후 전날 것. 휴장일은 아래 HOLIDAY에 확인된 것만 적어 둠(새 휴장일은 여기에 추가).
const KR = ["코스피", "코스닥", "삼성전자", "SK하이닉스", "한미반도체"];
const HOLIDAY = { kr: ["2026-12-25", "2026-12-31", "2027-01-01"], us: ["2026-12-25", "2027-01-01"] };
const closed = (t, m) => [0, 6].includes(new Date(t).getUTCDay()) || HOLIDAY[m].includes(new Date(t).toISOString().slice(0, 10));
const lastDay = (readyMin, back, m) => { let t = today - back * DAY; if (now.getUTCHours() * 60 + now.getUTCMinutes() < readyMin) t -= DAY; while (closed(t, m)) t -= DAY; return Math.round((today - t) / DAY); };
const want = { kr: lastDay(16 * 60 + 30, 0, "kr"), us: lastDay(8 * 60, 1, "us") };
for (const q of J.quotes) { const w = KR.includes(q[0]) ? want.kr : want.us; if (age(q[3]) > w) add("종가", `${q[0]} ${q[3]} 종가인데 더 새로운 종가(${new Date(today - w * DAY).toISOString().slice(5, 10).replace("-", "/")})가 나와 있을 때임`); }
for (const s of J.steps) if (s.when && Date.parse(s.when + ":00+09:00") < Date.now()) add("일정", `마감 지남: ${s.title}`);
if (!J.export) add("수출 그래프", "JSON에 export가 없음");
else {
  const a = Math.round((today - Date.parse(J.export.asOf)) / DAY);
  if (a > 12) add("수출 그래프", `발표일 ${J.export.asOf}, ${a}일 지남 — 새 발표(매달 1·11·21일쯤)를 찾을 것`);
}

// 2. 화면
(async () => {
  const b = await chromium.launch({ executablePath: fs.existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const run = async (name, vp, touch) => {
    const p = await b.newPage({ viewport: vp, hasTouch: touch });
    p.on("pageerror", (e) => add(name, "스크립트 오류: " + e.message));
    p.on("console", (m) => { if (m.type() === "error" && !/net::|ERR_|Failed to load/.test(m.text())) add(name, "콘솔 오류: " + m.text()); });
    await p.goto("file://" + HTML); await p.waitForTimeout(1500);
    await p.click(".skip-intro", { timeout: 4000 }).catch(() => add(name, "조립 건너뛰기 버튼이 안 눌림"));
    await p.waitForTimeout(700);
    const H = await p.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < H; y += 700) { await p.evaluate((v) => scrollTo(0, v), y); await p.waitForTimeout(90); }
    await p.waitForTimeout(700);
    const r = await p.evaluate(() => {
      const o = [], q = (s) => [...document.querySelectorAll(s)];
      if (document.documentElement.scrollWidth > innerWidth + 1) o.push(`가로로 넘침 ${document.documentElement.scrollWidth - innerWidth}px`);
      const th = document.querySelector(".topbar").offsetHeight; if (th > (innerWidth < 600 ? 60 : 76)) o.push(`상단 바가 너무 높음 ${th}px`);
      q("#dies .die").forEach((d) => {
        const im = d.querySelector(".pic img"), id = d.dataset.id;
        if (!im || !im.naturalWidth) o.push(`${id}: 사진이 안 뜸`);
        else if (im.naturalWidth / im.naturalHeight < 1.3 && !im.style.objectPosition) o.push(`${id}: 세로 사진인데 focus가 없어 얼굴·주제가 잘릴 수 있음`);
        const k = [...d.children].filter((e) => e.offsetHeight).map((e) => e.getBoundingClientRect());
        for (let i = 1; i < k.length; i++) { if (k[i].top < k[i - 1].bottom - 1) o.push(`${id}: 카드 안 글이 겹침`); }
      });
      q("h1,h2,h3,p,td,li").forEach((e) => { if (e.offsetWidth && !e.closest(".ticker") && e.getBoundingClientRect().right > innerWidth + 2 && !e.closest("table")) o.push(`화면 밖으로 나간 글: ${e.textContent.slice(0, 30)}`); });
      if (!document.getElementById("wafer").getContext("webgl2")) o.push("3D 웨이퍼가 켜지지 않음(2D로 표시됨)");
      const P = window.WaferPet;
      if (!P) o.push("웨이퍼 캐릭터가 안 나옴"); else { const b = P.el.getBoundingClientRect(); if (b.left < -5 || b.right > innerWidth + 5 || b.bottom > innerHeight + 5) o.push("웨이퍼 캐릭터가 화면 밖에 있음"); if ((P.clips || []).length < 30) o.push("웨이퍼 동작 그림이 모자람"); }
      const v = window.__voiceScript ? window.__voiceScript() : [];
      if (v.length !== q("#dies .die").length + 2) o.push(`음성 대본 줄 수 이상 ${v.length}`);
      v.forEach((l) => { const m = l.text.match(/[%$→<>~…]|undefined|NaN/); if (m) o.push(`음성 대본에 읽기 어려운 기호 "${m[0]}": ${l.text.slice(0, 40)}`); });
      return o;
    });
    r.forEach((m) => add(name, m));
    // 칩 속으로 들어가기
    await p.locator("#wafer").scrollIntoViewIfNeeded(); await p.waitForTimeout(400);
    const hit = await p.evaluate(() => { const c = document.getElementById("wafer"), r = c.getBoundingClientRect(), L = document.getElementById("lens");
      for (let y = 5; y < r.height; y += 8) for (let x = 5; x < r.width; x += 8) { c.dispatchEvent(new PointerEvent("pointermove", { clientX: r.left + x, clientY: r.top + y, pointerType: "mouse", bubbles: true })); if (L.classList.contains("open")) { L.click(); return true; } } return false; });
    if (!hit) add(name, "웨이퍼에서 뉴스 다이를 못 찾음");
    else {
      await p.waitForSelector(".inchip", { timeout: 6000 }).catch(() => add(name, "칩 속 기사가 안 열림"));
      await p.waitForTimeout(700); await p.screenshot({ path: `${OUT}/${name}-chip.jpg`, type: "jpeg", quality: 75 });
      await p.keyboard.press("Escape"); await p.waitForTimeout(1800);
      if (await p.locator(".inchip, .station.diving").count()) add(name, "칩에서 나오기가 안 됨");
    }
    for (const [k, sel] of [["top", "#top"], ["cards", "#binmap"], ["export", "#export"]]) { await p.evaluate((s) => document.querySelector(s).scrollIntoView(), sel); await p.waitForTimeout(500); await p.screenshot({ path: `${OUT}/${name}-${k}.jpg`, type: "jpeg", quality: 75 }); }
    // 카드 사진만 모아 눈으로 확인
    if (name === "PC") await p.locator("#dies").screenshot({ path: `${OUT}/${name}-dies.jpg`, type: "jpeg", quality: 70 });
    await p.close();
  };
  await Promise.all([run("PC", { width: 1440, height: 900 }, false), run("폰", { width: 390, height: 844 }, true)]);
  await b.close();
  console.log(`문제 ${bad.length}건`); bad.forEach((m) => console.log(" - " + m)); console.log("화면 사진:", OUT);
  process.exit(bad.length ? 1 : 0);
})();
