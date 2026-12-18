#!/usr/bin/env node
// backtest.mjs — 자동매매 방식(v3.2~v3.5)을 같은 과거 1분봉에 돌려 보고 수익률을 비교 (주문 기능 없음, 시세 조회만)
// 실행: node backtest.mjs   (toss-trade 폴더에서, toss-quotes\.env 키 사용)
// 가정: 올인 1종목, 수수료 한쪽 0.1%, 판단은 1분봉 마감 값, 체결은 다음 1분봉 시가, 장 마감(15:55) 전에 모두 정리
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const QDIR = process.env.TOSS_QUOTES_DIR || join(DIR, "..", "toss-quotes");
const BASE = process.env.TOSS_BASE || "https://openapi.tossinvest.com";
const SYMS = (process.env.BT_SYMBOLS || "SOXL,SOXX,NVDA,MU,TSM,ASML,AMD,AVGO,INTC,QCOM,ARM,AMAT,LRCX,KLAC,MRVL,TXN").split(",");
const PAGES = +(process.env.BT_PAGES || 12), FEE = 0.1;

function readEnv(p) { const env = {}; if (existsSync(p)) for (const ln of readFileSync(p, "utf8").split(/\r?\n/)) { const m = ln.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*(#.*)?$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); } return env; }
const keys = () => ({ ...readEnv(join(QDIR, ".env")), ...readEnv(join(DIR, ".env")) });
const TOKEN_FILE = join(QDIR, ".token.json");
let tok = null;
async function token(force = false) {
  if (!force) { if (tok && tok.exp > Date.now() + 60e3) return tok.v; try { const t = JSON.parse(readFileSync(TOKEN_FILE, "utf8")); if (t && t.v && t.exp > Date.now() + 60e3) return (tok = t).v; } catch {} }
  const k = keys(), id = process.env.TOSS_CLIENT_ID || k.TOSS_CLIENT_ID, sec = process.env.TOSS_CLIENT_SECRET || k.TOSS_CLIENT_SECRET;
  if (!id || !sec) throw new Error("toss-quotes\\.env 에 키가 없어요.");
  const r = await fetch(BASE + "/oauth2/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: sec }) });
  const j = await r.json().catch(() => ({})); if (!r.ok || !j.access_token) throw new Error(`토큰 발급 실패 (HTTP ${r.status})`);
  tok = { v: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 }; try { writeFileSync(TOKEN_FILE, JSON.stringify(tok)); } catch {}
  return tok.v;
}
async function get(path, query) {
  const u = new URL(BASE + path); for (const [k, v] of Object.entries(query)) if (v != null) u.searchParams.set(k, String(v));
  for (let i = 0; i < 5; i++) {
    const r = await fetch(u, { headers: { Authorization: "Bearer " + (await token(i > 0 && i < 2)), Accept: "application/json" } });
    const j = await r.json().catch(() => ({}));
    if (r.status === 429) { await new Promise((s) => setTimeout(s, 1500)); continue; }
    if (r.status === 401) continue;
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return j.result ?? j;
  }
  throw new Error("조회 실패");
}
const map = (c) => ({ t: String(c.timestamp), o: +c.openPrice, h: +c.highPrice, l: +c.lowPrice, c: +c.closePrice, v: +c.volume || 0 });
const nyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
function nyOf(t) { const d = new Date(t); if (isNaN(d)) return null; const p = Object.fromEntries(nyFmt.formatToParts(d).map((x) => [x.type, x.value])); return { day: `${p.year}-${p.month}-${p.day}`, min: (Number(p.hour) % 24) * 60 + Number(p.minute) }; }
const sma = (a, n, end = a.length) => (end >= n ? a.slice(end - n, end).reduce((p, q) => p + q, 0) / n : null);

// ── 데이터 받기 (저장해 두고 다음에 이어 붙임) ──
const CACHE = join(DIR, "backtest-bars.json");
async function load() {
  let saved = {}; try { saved = JSON.parse(readFileSync(CACHE, "utf8")); } catch {}
  const out = {};
  for (const s of SYMS) {
    process.stdout.write(`${s} `);
    let all = [], before = null;
    for (let i = 0; i < PAGES; i++) {
      let r; try { r = await get("/api/v1/candles", { symbol: s, interval: "1m", count: 200, before }); } catch { break; }
      const list = (r.candles || []).map(map).filter((c) => c.c > 0); if (!list.length) break;
      all = all.concat(list); const oldest = list.reduce((a, b) => (a.t < b.t ? a : b)).t; if (oldest === before) break; before = oldest;
    }
    const byT = new Map((saved[s]?.m || []).map((b) => [b.t, b])); for (const b of all) byT.set(b.t, b);
    let daily = []; try { daily = ((await get("/api/v1/candles", { symbol: s, interval: "1d", count: 150 })).candles || []).map(map).filter((c) => c.c > 0); } catch {}
    out[s] = { m: [...byT.values()].sort((a, b) => (a.t < b.t ? -1 : 1)), d: daily.length ? daily.sort((a, b) => (a.t < b.t ? -1 : 1)) : saved[s]?.d || [] };
  }
  writeFileSync(CACHE, JSON.stringify(out)); console.log("");
  return out;
}

// ── 하루치 지표 미리 계산 ──
function prepDay(B, daily, day) {
  const past = daily.filter((x) => x.t.slice(0, 10) < day); if (past.length < 61 || B.length < 300) return null;
  const pc = past.map((x) => x.c), n = pc.length;
  const m20 = sma(pc, 20), m30 = sma(pc, 30), m60 = sma(pc, 60), m20p = sma(pc, 20, n - 5);
  let atr = 0; for (let i = past.length - 14; i < past.length; i++) { const p = past[i], q = past[i - 1].c; atr += Math.max(p.h - p.l, Math.abs(p.h - q), Math.abs(p.l - q)); } atr /= 14;
  const prevClose = past[past.length - 1].c, atrPct = (atr / prevClose) * 100, vAvg = sma(past.map((x) => x.v), 20);
  const open = B[0].o; let pv = 0, vv = 0, hi = -Infinity;
  const X = B.map((b, i) => { pv += ((b.h + b.l + b.c) / 3) * b.v; vv += b.v; hi = Math.max(hi, b.h); return { vwap: vv ? pv / vv : b.c, hi, rvol: vAvg && vv ? (vv / vAvg) * (390 / Math.max(1, b.min - 569)) : null }; });
  const orB = B.filter((b) => b.min < 585), orHigh = Math.max(...orB.map((b) => b.h)), orLow = Math.min(...orB.map((b) => b.l));
  const i45 = B.findIndex((b) => b.min >= 584);
  return { m20, m30, m60, slope20: m20 / m20p - 1, atrPct, open, X, orHigh, orLow, i45 };
}
function light(px, D, vwap, rvol, orDone) {
  const oc = (px / D.open - 1) * 100, ocS = oc > 0.3 ? 1 : oc < -0.3 ? -1 : 0;
  const f = [px > D.m20 ? 1 : -1, D.slope20 > 0 ? 1 : -1, px > D.m60 ? 1 : -1, ocS, px > vwap ? 1 : -1, !orDone ? 0 : px > D.orHigh ? 1 : px < D.orLow ? -1 : 0, rvol != null && rvol >= 1.5 ? ocS : 0];
  const score = f.reduce((a, x) => a + x, 0);
  return { c: score >= 4 && px > vwap ? "red" : score <= -3 ? "blue" : "gray", score };
}
const col = (b) => { const d = (b.c / b.o - 1) * 100; return d > 0.03 ? "R" : d < -0.03 ? "B" : "F"; };
function patKey(B, i, vwap, open) { if (i < 2) return null; const c = B[i].c, z = (c / vwap - 1) * 100, dd = (c / open - 1) * 100; return col(B[i - 2]) + col(B[i - 1]) + col(B[i]) + "|" + (z < -0.5 ? "L" : z > 0.5 ? "H" : "N") + "|" + (dd > 0.3 ? "U" : dd < -0.3 ? "D" : "E"); }

// ── 전략 정의 ──
const STRATS = {
  "v3.2 신호등(빨간불 바로 매수)": { entry: "v32", exit: "v32", maxEntries: 99 },
  "v3.3 눌림 매수": { entry: "v33", exit: "atr", maxEntries: 2 },
  "v3.4 1분봉 파란봉2→빨간봉": { entry: "v34", exit: "atr", red: 0.5, blue: 2, maxEntries: 2 },
  "v3.4b 파란봉3→빨간봉+1%": { entry: "v34", exit: "atr", red: 1.0, blue: 3, maxEntries: 2 },
  "v3.4c 파란봉2→빨간봉, 하루 6번": { entry: "v34", exit: "atr", red: 0.5, blue: 2, maxEntries: 6 },
  "v3.5 패턴 통계": { entry: "pat", exit: "pat", maxEntries: 6 },
  "비교: SOXX 9:45 사서 마감 팔기": { entry: "hold", exit: "eod", maxEntries: 1 },
};

function run(data) {
  // 날짜 목록 (정규장 300봉 이상인 날)
  const DAYS = {}; const per = {};
  for (const s of SYMS) {
    const g = {}; for (const b of data[s].m) { const n = nyOf(b.t); if (!n || n.min < 570 || n.min >= 960) continue; (g[n.day] = g[n.day] || []).push({ ...b, min: n.min }); }
    per[s] = {}; for (const [day, B] of Object.entries(g)) { if (B.length < 300) continue; const D = prepDay(B, data[s].d, day); if (!D) continue; per[s][day] = { B, D, byMin: new Map(B.map((b, i) => [b.min, i])) }; DAYS[day] = 1; }
  }
  const days = Object.keys(DAYS).sort();
  const result = {};
  for (const [name, S] of Object.entries(STRATS)) {
    let eq = 1, peak = 1, mdd = 0; const trades = [], dayRet = {};
    const patStats = {}; // 지난 날들로만 쌓는 패턴 통계 (그날 끝나고 추가)
    for (const day of days) {
      const startEq = eq; let pos = null, entries = 0; const stopped = {}; let lastSell = {};
      const syms = SYMS.filter((s) => per[s][day]);
      const frozen = {}; for (const s of syms) { const { B, D } = per[s][day]; const i = D.i45; if (i >= 0) { const X = D.X[i]; frozen[s] = light(B[i].c, D, X.vwap, X.rvol, true); } }
      for (let m = 570; m < 956; m++) {
        // 청산
        if (pos) {
          const P = per[pos.s][day], i = P.byMin.get(m); if (i == null) continue;
          const { B, D } = P, b = B[i], X = D.X[i], px = b.c, pnl = (px / pos.px - 1) * 100;
          const stopPct = Math.min(6, Math.max(2.5, D.atrPct * 0.7)), tp = Math.max(3, stopPct * 1.2);
          let why = null;
          if (S.exit === "eod") { if (m >= 955) why = "마감"; }
          else if (S.exit === "pat") { if ((b.l / pos.px - 1) * 100 <= -1.5) why = "손절"; else if ((b.h / pos.px - 1) * 100 >= 1) why = "익절"; else if (m - pos.m >= 10) why = "10분"; }
          else if (S.exit === "v32") {
            const L = light(px, D, X.vwap, X.rvol, m >= 585);
            const cl = B.slice(Math.max(0, i - 29), i + 1).map((x) => x.c); let ema = null; for (const v of cl) ema = ema == null ? v : v * (2 / 11) + ema * (9 / 11);
            const momDown = i >= 10 && px < ema && px < B[i - 10].c, belowV = px < X.vwap * 0.995, trendB = px < D.m20 && px < D.m30;
            if (pnl <= -3) why = "손절"; else if (pnl <= -1.5 && (belowV || trendB) && momDown) why = "조기손절"; else if (pnl >= 3) why = "익절"; else if (L.c === "blue") why = "파란불";
          } else {
            const L = light(px, D, X.vwap, X.rvol, true);
            if (pnl <= -stopPct) { why = "손절"; stopped[pos.s] = 1; }
            else if (pnl >= tp) why = "익절";
            else if (S.entry === "v34" && b.c > b.o && m > pos.m && pnl >= Math.max(S.red, 0.4)) why = "빨간봉 익절";
            else if (L.c === "blue" && px < X.vwap * 0.995) why = "파란불";
          }
          if (!why && m >= 935 && S.exit !== "eod") why = "마감 정리";
          if (why) {
            const nb = B[i + 1], fill = nb ? nb.o : px, r = (fill / pos.px) * (1 - FEE / 100) * (1 - FEE / 100) - 1;
            eq *= 1 + r; trades.push({ day, s: pos.s, in: pos.m, out: m, r: +(r * 100).toFixed(3), why }); lastSell[pos.s] = m; pos = null;
          }
          continue;
        }
        if (m >= 935 || entries >= S.maxEntries) continue;
        // 진입 후보
        let best = null;
        for (const s of syms) {
          if (stopped[s] || (lastSell[s] != null && m - lastSell[s] < 15)) continue;
          const P = per[s][day], i = P.byMin.get(m); if (i == null || !P.B[i + 1]) continue;
          const { B, D } = P, b = B[i], X = D.X[i], px = b.c; let ok = false, score = 0;
          if (S.entry === "hold") { ok = s === "SOXX" && m === 585; score = 1; }
          else if (S.entry === "v32") { if (m < 585) continue; const L = light(px, D, X.vwap, X.rvol, true), ext = (px / X.vwap - 1) * 100; ok = L.c === "red" && ext <= Math.max(3, D.atrPct * 0.6); score = L.score; }
          else if (S.entry === "pat") {
            if (m < 575) continue; const k = patKey(B, i, X.vwap, D.open), st = k && patStats[k];
            const L = light(px, D, X.vwap, X.rvol, m >= 585);
            ok = !!st && st.n >= 30 && st.win / st.n >= 0.58 && st.sum / st.n >= 0.15 && L.c !== "blue"; score = st ? st.sum / st.n : 0;
          } else {
            if (m < 586 || !frozen[s] || frozen[s].c !== "red") continue;
            const L = light(px, D, X.vwap, X.rvol, true); if (L.c === "blue") continue;
            if (S.entry === "v33") {
              const ext = (px / X.vwap - 1) * 100; if (px <= X.vwap || ext > Math.max(1.5, D.atrPct * 0.35)) continue;
              const low10 = Math.min(...B.slice(Math.max(0, i - 9), i + 1).map((x) => x.l));
              const sups = [X.vwap]; if (px > D.orHigh) sups.push(D.orHigh);
              if (!sups.some((v) => low10 <= v * 1.004)) continue;
              const k5 = Math.floor((m + 1) / 5) * 5, b5 = B.filter((x) => x.min >= k5 - 5 && x.min < k5 && x.min <= m);
              if (b5.length < 3 || !(b5[b5.length - 1].c > b5[0].o)) continue;
              if (px > X.hi * 0.996) continue; ok = true; score = frozen[s].score;
            } else {
              const last = B.slice(i - S.blue + 1, i + 1); if (last.length < S.blue || !last.every((x) => x.c < x.o)) continue;
              const drop = (last[last.length - 1].c / last[0].o - 1) * 100; if (drop > -0.25) continue;
              if (px < X.vwap * 0.985 || px > X.hi * 0.996) continue; ok = true; score = frozen[s].score;
            }
          }
          if (ok && (!best || score > best.score)) best = { s, score, i };
        }
        if (best) { const P = per[best.s][day], fill = P.B[best.i + 1].o; pos = { s: best.s, px: fill, m: m + 1 }; entries++; }
      }
      if (pos) { const P = per[pos.s][day], b = P.B[P.B.length - 1], r = (b.c / pos.px) * (1 - FEE / 100) ** 2 - 1; eq *= 1 + r; trades.push({ day, s: pos.s, in: pos.m, out: b.min, r: +(r * 100).toFixed(3), why: "마감" }); pos = null; }
      dayRet[day] = +((eq / startEq - 1) * 100).toFixed(2); peak = Math.max(peak, eq); mdd = Math.min(mdd, eq / peak - 1);
      // 그날 패턴 결과를 통계에 추가 (다음 날부터 사용)
      if (S.entry === "pat") for (const s of syms) {
        const { B, D } = per[s][day];
        for (let i = 0; i < B.length - 1; i++) { if (B[i].min < 575 || B[i].min > 890) continue; const k = patKey(B, i, D.X[i].vwap, D.open); if (!k) continue; const e = B[i].c; let r = null;
          for (let j = i + 1; j <= Math.min(B.length - 1, i + 10); j++) { if ((B[j].l / e - 1) * 100 <= -1.5) { r = -1.5; break; } if ((B[j].h / e - 1) * 100 >= 1) { r = 1; break; } r = (B[j].c / e - 1) * 100; }
          if (r == null) continue; r -= 2 * FEE; const st = (patStats[k] = patStats[k] || { n: 0, win: 0, sum: 0 }); st.n++; if (r > 0) st.win++; st.sum += r; }
      }
    }
    const wins = trades.filter((t) => t.r > 0).length;
    result[name] = { total: +((eq - 1) * 100).toFixed(2), trades: trades.length, winRate: trades.length ? +(wins / trades.length * 100).toFixed(0) : 0, avg: trades.length ? +(trades.reduce((a, t) => a + t.r, 0) / trades.length).toFixed(3) : 0, mdd: +(mdd * 100).toFixed(2), dayRet, list: trades };
  }
  return { days, result };
}

const data = await load();
const { days, result } = run(data);
console.log(`\n기간: ${days[0]} ~ ${days[days.length - 1]} (${days.length}거래일) · 올인 1종목 · 수수료 한쪽 ${FEE}% · 다음 1분봉 시가 체결 · 매일 마감 전 정리\n`);
const rows = Object.entries(result).sort((a, b) => b[1].total - a[1].total);
for (const [k, r] of rows) console.log(`${r.total >= 0 ? "+" : ""}${r.total.toFixed(2)}%  ${k}  · 거래 ${r.trades}번 · 승률 ${r.winRate}% · 거래당 ${r.avg >= 0 ? "+" : ""}${r.avg}% · 최대 낙폭 ${r.mdd}% · 날짜별 ${Object.entries(r.dayRet).map(([d, v]) => d.slice(5) + " " + (v >= 0 ? "+" : "") + v + "%").join(", ")}`);
writeFileSync(join(DIR, "backtest-result.json"), JSON.stringify({ at: new Date().toISOString(), days, result }, null, 1));
console.log("\n자세한 거래 목록: backtest-result.json");
