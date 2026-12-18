#!/usr/bin/env node
// autotrade.mjs — 반도체 종목 완전 자동매매 (SOXL + 허용 미국 종목 스캔) (한설 님 집 PC 전용, Node 18+, 외부 패키지 없음)
// 한설 님이 정한 큰 규칙(매일 장 시작부터, 진입가 ±3%, 20·30일선 판단, 주문 무제한, 잔고 부족 시 멈춤, 수수료보다 이득)에
// 단타에서 흔히 쓰는 기준(장 시작 15분 범위 돌파, VWAP, 상대 거래량, ATR 변동폭, 반도체 지수 동조, 마감 전 정리)을 더한 규칙 기계.
// 숫자는 autotrade.env 에서 바꾸면 다음 확인 때 바로 반영. AUTO_TRADE=1 일 때만 실제 주문, 그 밖에는 연습 모드.
// v3: 여러 종목을 같은 규칙으로 훑고, 조건을 통과한 후보 중 점수가 가장 높은 하나만 삼. 프로그램이 산 몫만 관리(직접 산 주식은 안 건드림).
// 연습 모드에서는 가상 장부로 사고팔아 성적을 기록.
// 수익을 보장하지 않아요. 레버리지 ETF는 하루 10% 넘게 움직이는 날이 흔해요.
//
// 실행: node autotrade.mjs (계속 돌며 30초마다 확인) · node autotrade.mjs --once (한 번만)
// 기록: autotrade.log (판단 전부), orders.log (주문 — Probe 페이지 '오늘 주문'에도 보임), autotrade-state.json
import { readFileSync, writeFileSync, existsSync, appendFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const DIR = dirname(fileURLToPath(import.meta.url));
const QDIR = process.env.TOSS_QUOTES_DIR || join(DIR, "..", "toss-quotes");
const BASE = process.env.TOSS_BASE || "https://openapi.tossinvest.com";
const VERSION = "3.6.0";
// SNDK는 11/19~20 8대1 액면분할 예정이라 기본 목록에서 뺌 (분할 뒤 넣고 싶으면 AT_SYMBOLS에 추가)
const DEFAULT_SYMBOLS = "SOXL,SOXX,NVDA,MU,TSM,ASML,AMD,AVGO,INTC,QCOM,ARM,AMAT,LRCX,KLAC,MRVL,TXN";

function readEnv(p) {
  const env = {};
  if (existsSync(p)) for (const ln of readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = ln.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*(#.*)?$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return env;
}
const keys = () => ({ ...readEnv(join(QDIR, ".env")), ...readEnv(join(DIR, ".env")) });
const num = (v, d) => { const n = Number(String(v ?? "").replace(/[,_\s원$]/g, "")); return isFinite(n) && String(v ?? "").trim() !== "" ? n : d; };
function rules() {
  const e = readEnv(join(DIR, "autotrade.env"));
  return {
    live: e.AUTO_TRADE === "1",
    symbol: String(e.AT_SYMBOL || "SOXL").toUpperCase(), // v2 기록 옮길 때만 씀
    symbols: [...new Set(String(e.AT_SYMBOLS || DEFAULT_SYMBOLS).toUpperCase().split(/[\s,]+/).filter(Boolean))],
    lights: String(e.AT_LIGHTS ?? "1") !== "0",            // 1 = 신호등: 빨간불 종목만 사고, 회색·파란불은 안 삼
    exitOnBlue: String(e.AT_EXIT_ON_BLUE ?? "1") !== "0",  // 1 = 지금 흐름이 파란불(-3 이하)까지 무너지고 VWAP 아래면 팖
    pullback: String(e.AT_PULLBACK ?? "1") !== "0",
    entryStyle: String(e.AT_ENTRY_STYLE ?? "meanrev").toLowerCase(), // v3.6: meanrev = VWAP 아래 과매도 반등(11/13~19 실데이터 비교 1등, 기본) / pattern / candle / pullback
    mrDipPct: num(e.AT_MR_DIP_PCT, 1.2),        // v3.6: VWAP보다 이 % 넘게 빠졌을 때만
    mrStopPct: num(e.AT_MR_STOP_PCT, 2),        // v3.6: 이만큼 내리면 손절 // v3.4: candle = 빨간불 종목이 1분봉 파란봉(음봉) N개 연속이면 사고, 수익 난 빨간봉(양봉)에 팖 / pullback = v3.3 방식
    barMin: [1, 2, 3, 5, 10, 15].includes(num(e.AT_BAR_MIN, 1)) ? num(e.AT_BAR_MIN, 1) : 1, // v3.4: 봉 색을 볼 봉 크기(분). 기본 1분봉
    blueBars: Math.max(1, num(e.AT_BLUE_BARS, 2)),   // v3.4: 파란봉 몇 개 연속이면 살지
    redExitPct: num(e.AT_RED_EXIT_PCT, 0.5),         // v3.4: 빨간봉 마감 때 수익이 이 % 이상이면 팖 (왕복 수수료 0.2% 넘게)
    minDropPct: num(e.AT_MIN_DROP_PCT, 0.25),        // v3.4: 파란봉들이 합쳐서 이 % 이상 내려왔을 때만 (너무 작은 흔들림은 수수료만 나감)
    knifePct: num(e.AT_KNIFE_PCT, 1.5),              // v3.4: VWAP보다 이 % 넘게 아래로 떨어지는 중이면 안 삼 (떨어지는 칼)        // v3.3: 1 = 빨간불이어도 바로 안 사고, VWAP·15분 고가까지 눌렸다 다시 오를 때 삼
    stopMode: String(e.AT_STOP_MODE ?? "atr").toLowerCase(), // v3.3: atr = 손절폭을 종목의 평소 하루 변동폭에 맞춤(조기 손절 없음), fixed = 예전 방식
    stopAtrMul: num(e.AT_STOP_ATR_MUL, 0.7),   // 손절폭 = 하루 평균 변동폭(ATR) × 이 값
    stopMinPct: num(e.AT_STOP_MIN_PCT, 2.5),   // 손절폭 최소(%)
    stopMaxPct: num(e.AT_STOP_MAX_PCT, 6),     // 손절폭 최대(%)
    maxEntriesPerDay: num(e.AT_MAX_ENTRIES_PER_DAY, ["pattern", "meanrev"].includes(String(e.AT_ENTRY_STYLE ?? "meanrev").toLowerCase()) ? 6 : 2),
    patHoldMin: num(e.AT_PAT_HOLD_MIN, 10),     // v3.5: 패턴으로 산 뒤 최대 몇 분 들고 있을지 (통계도 같은 기준)
    patTpPct: num(e.AT_PAT_TP_PCT, 1),          // v3.5: 이만큼 오르면 바로 팖 (통계도 같은 기준)
    patStopPct: num(e.AT_PAT_STOP_PCT, 1.5),    // v3.5: 이만큼 내리면 바로 팖 (통계도 같은 기준)
    patMinN: num(e.AT_PAT_MIN_N, 30),           // v3.5: 과거에 이 횟수 이상 나온 패턴만 믿음
    patMinWin: num(e.AT_PAT_MIN_WIN, 58),       // v3.5: 수수료 빼고 이긴 비율(%) 이 이상
    patMinAvg: num(e.AT_PAT_MIN_AVG, 0.15),     // v3.5: 수수료 빼고 평균 수익(%) 이 이상
    patDays: num(e.AT_PAT_DAYS, 30),
    collectBars: String(e.AT_COLLECT_BARS ?? "1") !== "0", // v3.6: 다른 방식이어도 매일 1분봉을 pattern-bars.json에 모아 둠 (나중에 다시 비교용)            // v3.5: 통계에 쓸 최근 거래일 수 (매일 쌓임)
    patTestDays: num(e.AT_PAT_TEST_DAYS, 2),    // v3.5: 검증용으로 답을 가려 둘 최근 거래일 수
    patTestMinN: num(e.AT_PAT_TEST_MIN_N, 20),  // v3.5: 검증에서 고른 패턴이 이 횟수 이상 나와야 함
    patTestMinAvg: num(e.AT_PAT_TEST_MIN_AVG, 0.05), // v3.5: 검증 구간 평균 수익(수수료 뺌)이 이 % 넘어야 실제로 삼 // v3.3: 하루 새로 사는 횟수 (수수료·잦은 매매 방지, 0 = 무제한)
    maxPositions: Math.max(1, num(e.AT_MAX_POSITIONS, 3)),     // 동시에 들고 있을 종목 수
    allIn: String(e.AT_ALL_IN ?? "0") === "1",               // 1 = 매번 달러 잔고 전부로 한 종목만 (종목·총액 한도, 물타기 없음)
    maxPerSymbolUsd: num(e.AT_MAX_PER_SYMBOL_USD, 15),         // 한 종목에 최대 투입(달러)
    indexSymbol: String(e.AT_INDEX_SYMBOL ?? "SOXX").toUpperCase(), // 같이 볼 반도체 지수 ETF (빈칸이면 안 봄)
    buyUsd: num(e.AT_BUY_USD, 5),             // 한 번 살 때 금액(달러)
    maxTotalUsd: num(e.AT_MAX_TOTAL_USD, 35),  // 모든 종목 합쳐 최대 투입(달러)
    orMin: num(e.AT_OR_MIN, 15),               // 장 시작 범위(ORB)를 몇 분으로 볼지
    entryScore: num(e.AT_ENTRY_SCORE, 5),      // 진입 점수(7점 만점) 이 이상 + 돌파/눌림 자리일 때만 삼
    dipPct: num(e.AT_DIP_PCT, 2),              // 들고 있을 때 평단보다 이만큼 떨어지고 반등하면 물타기
    buyGapMin: num(e.AT_BUY_GAP_MIN, 20),      // 매수 사이 최소 간격(분)
    reentryMin: num(e.AT_REENTRY_MIN, 15),     // 판 뒤 다시 살 때까지 쉬는 시간(분)
    takeProfitPct: num(e.AT_TAKE_PROFIT_PCT, 3),
    stopLossPct: num(e.AT_STOP_LOSS_PCT, 3),
    earlyStopPct: num(e.AT_EARLY_STOP_PCT, 1.5), // VWAP·추세가 깨지면 이 정도 손실에서 미리 손절
    vwapStopPct: num(e.AT_VWAP_STOP_PCT, 0.5),   // VWAP 아래로 이만큼 밀리면 '깨짐'으로 봄
    trailPct: num(e.AT_TRAIL_PCT, 1),          // 익절 추격: 최고가에서 이만큼(또는 ATR의 1/4 중 큰 값) 내려오면 팖
    trailFloorPct: num(e.AT_TRAIL_FLOOR_PCT, 2), // 추격 중에도 수익이 이 아래면 바로 팖
    eodMin: num(e.AT_EOD_MIN, 20),             // 소수점 매도 마감(한국 05:00, 여름 04:00) 몇 분 전부터 정리
    eodExit: String(e.AT_EOD_EXIT ?? "1") !== "0", // 1 = 마감 전 손실·VWAP 아래면 밤새 안 들고 감
    feePct: num(e.AT_FEE_PCT, 0.1),           // 수수료(한쪽, %). 토스 앱에서 내 요율 확인 후 고치기
    dailyLossKrw: num(e.AT_DAILY_LOSS_KRW, 20000), // 0 = 하루 손실 한도 없음
    maxOrdersPerDay: num(e.AT_MAX_ORDERS_PER_DAY, 0), // 0 = 무제한 (프로그램 오류 대비 상한 60은 항상 있음)
    intervalSec: Math.max(20, num(e.AT_INTERVAL_SEC, 30)),
  };
}

// ── 기록 ──
const kstDay = (ms = Date.now()) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
const LOG = join(DIR, "autotrade.log"), ORDERS = join(DIR, "orders.log"), STOP = join(DIR, "STOP"), STATE = join(DIR, "autotrade-state.json");
const stamp = () => new Date(Date.now() + 9 * 3600e3).toISOString().replace("T", " ").slice(0, 19);
function say(msg, extra) {
  const line = `[${stamp()}] ${msg}`;
  console.log(line);
  try { appendFileSync(LOG, line + (extra ? " " + JSON.stringify(extra) : "") + "\n"); } catch {}
}
function orderLog(o) { try { appendFileSync(ORDERS, JSON.stringify({ at: new Date().toISOString(), day: kstDay(), source: "autotrade", ...o }) + "\n"); } catch (e) { say("orders.log 기록 실패: " + e.message); } }
function loadState() { try { return JSON.parse(readFileSync(STATE, "utf8")); } catch { return { cycle: { buys: 0, usd: 0 }, days: {} }; } }
function saveState(s) { writeFileSync(STATE, JSON.stringify(s, null, 1)); }

// ── 토큰 (toss-quotes와 같은 파일 공유) ──
const TOKEN_FILE = join(QDIR, ".token.json");
let tok = null;
function readTok() { try { const t = JSON.parse(readFileSync(TOKEN_FILE, "utf8")); if (t && t.v && t.exp > Date.now() + 60e3) return t; } catch {} return null; }
async function token(force = false) {
  if (!force) { if (tok && tok.exp > Date.now() + 60e3) return tok.v; const t = readTok(); if (t) { tok = t; return t.v; } }
  else { const t = readTok(); if (t && (!tok || t.v !== tok.v)) { tok = t; return t.v; } }
  const k = keys(), id = process.env.TOSS_CLIENT_ID || k.TOSS_CLIENT_ID, sec = process.env.TOSS_CLIENT_SECRET || k.TOSS_CLIENT_SECRET;
  if (!id || !sec) throw new Error("toss-quotes\\.env 에 TOSS_CLIENT_ID / TOSS_CLIENT_SECRET 이 없어요.");
  const r = await fetch(BASE + "/oauth2/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: sec }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`토큰 발급 실패 (HTTP ${r.status})`);
  tok = { v: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  try { writeFileSync(TOKEN_FILE, JSON.stringify(tok)); } catch {}
  return tok.v;
}
let accountSeq = null;
async function acct() {
  if (accountSeq) return accountSeq;
  const fixed = keys().TOSS_ACCOUNT_SEQ; if (fixed) return (accountSeq = String(fixed));
  const r = await api("GET", "/api/v1/accounts");
  const list = Array.isArray(r) ? r : r.accounts || r.items || [];
  const a = list.find((x) => /BROKERAGE|위탁|종합/i.test(String(x.accountType || x.type || ""))) || list[0];
  if (!a) throw new Error("계좌를 찾지 못했어요.");
  return (accountSeq = String(a.accountSeq ?? a.seq ?? a.id));
}
async function api(method, path, { query, body, account = false } = {}) {
  const u = new URL(BASE + path);
  if (query) for (const [k, v] of Object.entries(query)) if (v != null) u.searchParams.set(k, String(v));
  let renewed = false;
  for (let i = 0; i < 4; i++) {
    const h = { Authorization: "Bearer " + (await token()), Accept: "application/json" };
    if (account) h["X-Tossinvest-Account"] = await acct();
    if (body) h["Content-Type"] = "application/json";
    const r = await fetch(u, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && !renewed) { renewed = true; await token(true); continue; }
    if (r.status === 429 && method === "GET") { await new Promise((s) => setTimeout(s, 1500)); continue; }
    if (!r.ok) { const e = new Error(`${(j.error && j.error.message) || "요청 실패"} (HTTP ${r.status}${j.error && j.error.code ? ", " + j.error.code : ""})`); e.code = j.error && j.error.code; throw e; }
    return j.result !== undefined ? j.result : j;
  }
  throw new Error("요청이 너무 많아요.");
}

// ── 시세·잔고·보유 ──
const money = (v, cur) => {
  if (v == null || v === "") return null;
  if (typeof v === "object") { for (const k of cur === "USD" ? ["usd", "USD", "amount", "value"] : ["krw", "KRW", "amount", "value"]) if (v[k] != null && isFinite(+v[k])) return +v[k]; return null; }
  return isFinite(+v) ? +v : null;
};
const listOf = (r) => { if (Array.isArray(r)) return r; if (!r || typeof r !== "object") return []; for (const k of ["holdings", "items", "positions", "stocks", "list"]) if (Array.isArray(r[k])) return r[k]; for (const v of Object.values(r)) if (Array.isArray(v) && v.length && typeof v[0] === "object") return v; return []; };
async function price(sym) {
  const r = await api("GET", "/api/v1/prices", { query: { symbols: sym } });
  const l = Array.isArray(r) ? r : r.prices || r.items || [r];
  const p = l.find((x) => String(x.symbol || "").toUpperCase() === sym) || l[0] || {};
  const v = Number(p.lastPrice ?? p.price ?? p.closePrice);
  if (!(v > 0)) throw new Error(sym + " 현재가를 받지 못했어요.");
  return v;
}
async function fx() { const r = await api("GET", "/api/v1/exchange-rate", { query: { baseCurrency: "USD", quoteCurrency: "KRW" } }); const v = Number(r.rate); if (!(v > 500)) throw new Error("환율을 받지 못했어요."); return v; }
async function usdCash() { const r = await api("GET", "/api/v1/buying-power", { query: { currency: "USD" }, account: true }); const v = Number(r.cashBuyingPower ?? r.amount); return isFinite(v) ? v : null; }
async function prices(syms) {
  const r = await api("GET", "/api/v1/prices", { query: { symbols: syms.join(",") } });
  const l = Array.isArray(r) ? r : r.prices || r.items || [r], out = {};
  for (const p of l) { const k = String(p.symbol || "").toUpperCase(), v = Number(p.lastPrice ?? p.price ?? p.closePrice); if (k && v > 0) out[k] = v; }
  return out;
}
async function holdingsMap() {
  const r = await api("GET", "/api/v1/holdings", { account: true }), m = {};
  for (const x of listOf(r)) {
    const k = String(x.symbol || x.stockCode || x.ticker || "").toUpperCase(), qty = Number(x.quantity ?? x.holdingQuantity ?? x.balanceQuantity ?? 0);
    if (!k || !(qty > 0)) continue;
    let avg = money(x.averagePrice ?? x.avgPrice ?? x.averagePurchasePrice ?? x.purchasePrice ?? x.avgBuyPrice, "USD");
    if (!(avg > 0)) { const pa = money(x.purchaseAmount ?? x.totalPurchaseAmount ?? x.buyAmount, "USD"); if (pa > 0) avg = pa / qty; }
    m[k] = { qty, avg: avg > 0 ? avg : null };
  }
  return m;
}

// ── 미국 정규장 (뉴욕 시간 평일 9:30~16:00, 금액 주문은 15:00까지) ──
function nyNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, wd: p.weekday, min: (Number(p.hour) % 24) * 60 + Number(p.minute) };
}

// ── 주문 ──
async function order(kind, sym, body, R, extra) {
  const id = "a" + randomUUID().replace(/-/g, "").slice(0, 20);
  if (!R.live) { say(`[연습] ${kind} 주문을 넣었을 거예요 (AUTO_TRADE=1 이 아니라서 실제로는 안 냄)`, body); return { practice: true }; }
  try {
    const r = await api("POST", "/api/v1/orders", { body: { ...body, clientOrderId: id }, account: true });
    const orderId = r.orderId ?? r.id ?? (r.order && r.order.orderId);
    say(`★ ${kind} 주문 접수 · 주문번호 ${orderId}`, body);
    orderLog({ type: "placed", previewId: id, orderId, mode: body.orderAmount ? "AMOUNT" : "MARKET_SELL", symbol: sym, side: body.side, quantity: body.quantity ? Number(body.quantity) : undefined, orderAmountUsd: body.orderAmount, amountUsd: body.orderAmount, price: "시장가", reason: "자동매매 " + kind, ...extra });
    return { orderId };
  } catch (e) {
    say(`✗ ${kind} 주문 거부: ${e.message}`, body);
    orderLog({ type: "rejected", previewId: id, symbol: sym, side: body.side, price: "시장가", error: e.message, code: e.code, reason: "자동매매 " + kind });
    return { error: e.message };
  }
}

// ── 지표: 일봉(20·30일선, RSI, 거래량) + 1분봉(단기 흐름) ──
const cache = {};
async function candles(sym, interval, count, ttlMs) {
  const k = sym + interval;
  if (cache[k] && Date.now() - cache[k].at < ttlMs) return cache[k].v;
  let r;
  try { r = await api("GET", "/api/v1/candles", { query: { symbol: sym, interval, count } }); }
  catch (e) { r = await api("GET", "/api/v1/candles", { query: { symbols: sym, interval, count } }); }
  const list = ((r && (r.candles || r.items)) || (Array.isArray(r) ? r : []))
    .map((c) => ({ t: String(c.timestamp || c.time || c.date), o: +c.openPrice, h: +c.highPrice, l: +c.lowPrice, c: +c.closePrice, v: +c.volume || 0 }))
    .filter((c) => c.c > 0).sort((a, b) => (a.t < b.t ? -1 : 1));
  cache[k] = { at: Date.now(), v: list };
  return list;
}
// ── v3.5 패턴 통계: 규칙 대신 과거 1분봉에서 "이 모양 다음 10분에 실제로 어땠나"를 셈 ──
//  모양(패턴) = 최근 1분봉 3개 색(🟥 오름 / 🟦 내림 / ⬜ 거의 그대로) + VWAP 대비 위치(아래/근처/위) + 오늘 시가 대비(오르는 날/내리는 날/보합)
//  결과 = 그 순간 샀다면 patHoldMin분 안에 +patTpPct% 먼저 닿으면 익절, -patStopPct% 먼저 닿으면 손절, 아니면 patHoldMin분 뒤 가격 (왕복 수수료 뺌)
//  16종목을 합쳐서 셈 (표본을 늘리려고). 오늘 봉은 통계에 안 넣음 (미래를 미리 보는 것 방지)
const PAT_FILE = join(DIR, "pattern-bars.json"), PAT_STATS = join(DIR, "pattern-stats.json");
let PAT = null;
const colOf = (b) => { const d = (b.c / b.o - 1) * 100; return d > 0.03 ? "R" : d < -0.03 ? "B" : "F"; };
const COLTXT = { R: "🟥", B: "🟦", F: "⬜" };
function patKey(bars, i, vwap, open) {
  if (i < 2 || !vwap || !open) return null;
  const c = bars[i].c, z = (c / vwap - 1) * 100, dd = (c / open - 1) * 100;
  return colOf(bars[i - 2]) + colOf(bars[i - 1]) + colOf(bars[i]) + "|" + (z < -0.5 ? "VWAP아래" : z > 0.5 ? "VWAP위" : "VWAP근처") + "|" + (dd > 0.3 ? "오르는날" : dd < -0.3 ? "내리는날" : "보합");
}
const patTxt = (k) => { const [c, z, d] = k.split("|"); return c.split("").map((x) => COLTXT[x]).join("") + " " + z + " " + d; };
async function histMinutes(sym, pages) {
  let all = [], before = null;
  for (let i = 0; i < pages; i++) {
    let r; try { r = await api("GET", "/api/v1/candles", { query: { symbol: sym, interval: "1m", count: 200, ...(before ? { before } : {}) } }); } catch { break; }
    const list = ((r && r.candles) || []).map((c) => ({ t: String(c.timestamp), o: +c.openPrice, h: +c.highPrice, l: +c.lowPrice, c: +c.closePrice, v: +c.volume || 0 })).filter((c) => c.c > 0);
    if (!list.length) break;
    all = all.concat(list);
    const oldest = list.reduce((a, b) => (a.t < b.t ? a : b)).t;
    if (before === oldest) break; before = oldest;
  }
  return all;
}
async function patternStats(R, ny) {
  if (PAT && PAT.day === ny.day) return PAT;
  let saved = {}; try { saved = JSON.parse(readFileSync(PAT_FILE, "utf8")); } catch {}
  const stats = {}, train = {}, test = []; let samples = 0, fetched = 0;
  for (const sym of R.symbols) {
    const fresh = await histMinutes(sym, 6).catch(() => []); fetched += fresh.length;
    const byT = new Map((saved[sym] || []).map((b) => [b[0], b]));
    for (const b of fresh) byT.set(b.t, [b.t, b.o, b.h, b.l, b.c, b.v]);
    // 정규장 봉만, 날짜별로 나눔, 최근 patDays일만 보관
    const days = {};
    for (const a of byT.values()) { const n = nyOf(a[0]); if (!n || n.min < 570 || n.min >= 960) continue; (days[n.day] = days[n.day] || []).push({ t: a[0], o: a[1], h: a[2], l: a[3], c: a[4], v: a[5], min: n.min }); }
    const keep = Object.keys(days).sort().slice(-R.patDays);
    saved[sym] = keep.flatMap((d) => days[d].map((b) => [b.t, b.o, b.h, b.l, b.c, b.v]));
    const past = keep.filter((d) => d < ny.day), testDays = new Set(past.slice(-R.patTestDays));
    for (const day of keep) {
      if (day >= ny.day) continue; // 오늘은 통계에서 뺌
      const isTest = past.length > R.patTestDays && testDays.has(day);
      const B = days[day].sort((a, b) => (a.t < b.t ? -1 : 1));
      if (B.length < 60) continue;
      let pv = 0, vv = 0; const open = B[0].o, H = R.patHoldMin, fee2 = R.feePct * 2;
      for (let i = 0; i < B.length; i++) {
        const b = B[i]; pv += ((b.h + b.l + b.c) / 3) * b.v; vv += b.v;
        if (b.min < 575 || i + 1 >= B.length || b.min > 900 - H) continue; // 첫 5분·마감 직전 제외
        const k = patKey(B, i, vv ? pv / vv : null, open); if (!k) continue;
        const e = b.c; let r = null;
        for (let j = i + 1; j <= Math.min(B.length - 1, i + H); j++) {
          if ((B[j].l / e - 1) * 100 <= -R.patStopPct) { r = -R.patStopPct; break; }
          if ((B[j].h / e - 1) * 100 >= R.patTpPct) { r = R.patTpPct; break; }
          r = (B[j].c / e - 1) * 100;
        }
        if (r == null) continue;
        r -= fee2;
        const S = (stats[k] = stats[k] || { n: 0, win: 0, sum: 0 }); S.n++; if (r > 0) S.win++; S.sum += r; samples++;
        if (isTest) test.push([k, r]); else { const T = (train[k] = train[k] || { n: 0, win: 0, sum: 0 }); T.n++; if (r > 0) T.win++; T.sum += r; }
      }
    }
  }
  try { writeFileSync(PAT_FILE, JSON.stringify(saved)); } catch {}
  const days = new Set(); for (const sym of Object.keys(saved)) for (const a of saved[sym]) { const n = nyOf(a[0]); if (n && n.day < ny.day) days.add(n.day); }
  const good = Object.entries(stats).filter(([, S]) => S.n >= R.patMinN && (S.win / S.n) * 100 >= R.patMinWin && S.sum / S.n >= R.patMinAvg).sort((a, b) => b[1].sum / b[1].n - a[1].sum / a[1].n);
  // 검증: 최근 patTestDays일은 답을 가려 두고, 그 전 날들로만 고른 패턴이 가려 둔 날에 실제로 벌었는지 확인
  const pick = (S) => S.n >= R.patMinN && (S.win / S.n) * 100 >= R.patMinWin && S.sum / S.n >= R.patMinAvg;
  const tr = test.filter(([k]) => train[k] && pick(train[k]));
  const tN = tr.length, tAvg = tN ? tr.reduce((a, x) => a + x[1], 0) / tN : 0, tWin = tN ? tr.filter((x) => x[1] > 0).length / tN * 100 : 0;
  const validated = tN >= R.patTestMinN && tAvg > R.patTestMinAvg;
  PAT = { day: ny.day, stats, samples, days: days.size, good, validated, tN, tAvg, tWin };
  try { writeFileSync(PAT_STATS, JSON.stringify({ day: ny.day, samples, days: days.size, rules: { hold: R.patHoldMin, tp: R.patTpPct, stop: R.patStopPct }, top: Object.entries(stats).filter(([, S]) => S.n >= 10).map(([k, S]) => ({ k: patTxt(k), n: S.n, win: +(S.win / S.n * 100).toFixed(1), avg: +(S.sum / S.n).toFixed(3) })).sort((a, b) => b.avg - a.avg) }, null, 1)); } catch {}
  if (R.entryStyle !== "pattern") { say(`1분봉 모으는 중 · 과거 ${days.size}거래일치 저장 (나중에 방식 비교용)`); return PAT; }
  say(`패턴 검증 (최근 ${R.patTestDays}일을 가려 두고 시험) · 고른 패턴이 ${tN}번 나왔고 수수료 뺀 평균 ${tAvg >= 0 ? "+" : ""}${fmt(tAvg)}% · 승률 ${fmt(tWin, 0)}% → ${validated ? "✅ 통과: 패턴으로 매매해요" : `❌ 미통과 (${tN < R.patTestMinN ? `시험 표본 ${tN}개 < ${R.patTestMinN}` : `평균이 +${R.patTestMinAvg}% 이하`}) · 오늘은 사지 않고 1분봉만 쌓아요`}`);
  say(`패턴 통계 갱신 · 과거 ${days.size}거래일 · 표본 ${samples.toLocaleString()}개 (새로 받은 1분봉 ${fetched.toLocaleString()}개) · 살 만한 패턴 ${good.length}개` + (good.length ? ": " + good.slice(0, 4).map(([k, S]) => `${patTxt(k)} 승률 ${fmt(S.win / S.n * 100, 0)}% 평균 ${S.sum / S.n >= 0 ? "+" : ""}${fmt(S.sum / S.n)}% (${S.n}번)`).join(" / ") : " (기준을 넘는 패턴이 없어서 오늘은 안 살 수 있어요)"));
  return PAT;
}
function patternNow(I, R) {
  // 지금(직전 완성 1분봉까지)의 패턴과 과거 성적
  const B = I.done1m || []; if (B.length < 3 || !PAT) return null;
  const k = patKey(B, B.length - 1, I.vwap, I.open); if (!k) return null;
  const S = PAT.stats[k] || { n: 0, win: 0, sum: 0 };
  const win = S.n ? (S.win / S.n) * 100 : 0, avg = S.n ? S.sum / S.n : 0;
  const ok = S.n >= R.patMinN && win >= R.patMinWin && avg >= R.patMinAvg;
  return { k, txt: patTxt(k), n: S.n, win, avg, ok, why: ok ? "" : S.n < R.patMinN ? `과거 ${S.n}번뿐 (최소 ${R.patMinN})` : win < R.patMinWin ? `승률 ${fmt(win, 0)}% (기준 ${R.patMinWin}%)` : `평균 ${fmt(avg)}% (기준 +${R.patMinAvg}%)` };
}
const sma = (a, n, end = a.length) => (end >= n ? a.slice(end - n, end).reduce((p, q) => p + q, 0) / n : null);
function rsi14(c) {
  if (c.length < 16) return null;
  let g = 0, l = 0;
  for (let i = 1; i <= 14; i++) { const d = c[i] - c[i - 1]; if (d > 0) g += d; else l -= d; }
  g /= 14; l /= 14;
  for (let i = 15; i < c.length; i++) { const d = c[i] - c[i - 1]; g = (g * 13 + Math.max(d, 0)) / 14; l = (l * 13 + Math.max(-d, 0)) / 14; }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}
const nyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
function nyOf(t) { const d = new Date(t); if (isNaN(d)) return null; const p = Object.fromEntries(nyFmt.formatToParts(d).map((x) => [x.type, x.value])); return { day: `${p.year}-${p.month}-${p.day}`, min: (Number(p.hour) % 24) * 60 + Number(p.minute) }; }
async function minuteBars(sym, ny) {
  // 오늘 정규장 1분봉 (최대 400개, 200개씩 두 번)
  let bars = await candles(sym, "1m", 200, 40e3);
  if (bars.length === 200) {
    const k = sym + "1m-old";
    if (!cache[k] || cache[k].first !== bars[0].t) {
      let older = [];
      try { const r = await api("GET", "/api/v1/candles", { query: { symbol: sym, interval: "1m", count: 200, before: bars[0].t } }); older = ((r && r.candles) || []).map((c) => ({ t: String(c.timestamp), o: +c.openPrice, h: +c.highPrice, l: +c.lowPrice, c: +c.closePrice, v: +c.volume || 0 })); } catch {}
      cache[k] = { first: bars[0].t, v: older };
    }
    bars = [...cache[k].v, ...bars];
  }
  const seen = new Set();
  return bars.map((b) => ({ ...b, ny: nyOf(b.t) })).filter((b) => b.ny && b.ny.day === ny.day && b.ny.min >= 570 && b.ny.min < 960 && !seen.has(b.t) && seen.add(b.t)).sort((a, b) => (a.t < b.t ? -1 : 1));
}
async function indicators(sym, px, ny, R) {
  const day = await candles(sym, "1d", 90, 20 * 60e3);
  const past = day.filter((x) => x.t.slice(0, 10) < ny.day);
  const closes = [...past.map((x) => x.c), px], n = closes.length;
  const m20 = sma(closes, 20), m30 = sma(closes, 30), m60 = sma(closes, 60), m20p = sma(closes, 20, n - 5);
  const rsi = rsi14(closes);
  // 일봉 ATR14: 하루 평균 변동폭(%). 레버리지 ETF는 손절폭을 이것과 비교해서 봐야 함
  let atr = null;
  if (past.length >= 15) { let s = 0; for (let i = past.length - 14; i < past.length; i++) { const p = past[i], pc = past[i - 1].c; s += Math.max(p.h - p.l, Math.abs(p.h - pc), Math.abs(p.l - pc)); } atr = s / 14; }
  const prevClose = past.length ? past[past.length - 1].c : null;
  const gapPct = prevClose ? (px / prevClose - 1) * 100 : null;
  const vAvg = sma(past.map((x) => x.v), 20);
  const mb = await minuteBars(sym, ny).catch(() => []);
  // VWAP: 오늘 거래량 가중 평균가 (단타·기관이 모두 보는 기준선)
  let pv = 0, vv = 0; for (const b of mb) { pv += ((b.h + b.l + b.c) / 3) * b.v; vv += b.v; }
  const vwap = vv > 0 ? pv / vv : null;
  // 시가 범위(ORB): 장 시작 R.orMin분 동안의 고가·저가
  const orBars = mb.filter((b) => b.ny.min < 570 + R.orMin), orDone = ny.min >= 570 + R.orMin && orBars.length > 0;
  const orHigh = orDone ? Math.max(...orBars.map((b) => b.h)) : null, orLow = orDone ? Math.min(...orBars.map((b) => b.l)) : null;
  const elapsed = Math.max(1, Math.min(390, ny.min - 570));
  const rvol = vAvg && vv ? (vv / vAvg) * (390 / elapsed) : null; // 지금 속도로 하루를 마치면 평소의 몇 배인지
  const mc = mb.map((b) => b.c);
  let ema = null; for (const v of mc.slice(-30)) ema = ema == null ? v : v * (2 / 11) + ema * (9 / 11);
  const momUp = mc.length >= 10 && px >= ema && px > mc[mc.length - 10];
  const momDown = mc.length >= 10 && px < ema && px < mc[mc.length - 10];
  const open = mb.length && mb[0].ny.min <= 571 ? mb[0].o : null;
  // v3.3 눌림 판단용: 오늘 고가, 최근 10분 저가, 직전 완성된 5분봉, 직전 완성된 1분봉 종가
  const done = mb.filter((b) => b.ny.min < ny.min); // 지금 만들어지는 중인 1분봉은 뺌
  const hi = mb.length ? Math.max(...mb.map((b) => b.h)) : null;
  const low10 = done.length ? Math.min(...done.slice(-10).map((b) => b.l)) : null;
  const k5 = Math.floor(ny.min / 5) * 5, b5 = done.filter((b) => b.ny.min >= k5 - 5 && b.ny.min < k5);
  const bar5 = b5.length >= 3 ? { o: b5[0].o, c: b5[b5.length - 1].c, l: Math.min(...b5.map((b) => b.l)) } : null;
  const close1m = done.length ? done[done.length - 1].c : null;
  // v3.4: 완성된 N분봉(기본 1분봉) 최근 몇 개 (오래된 것 → 최근 순)
  const BM = R.barMin || 1;
  const bk = {}; for (const b of done) { const k = Math.floor(b.ny.min / BM) * BM; if (k + BM > ny.min) continue; (bk[k] = bk[k] || []).push(b); }
  const bars5 = Object.keys(bk).map(Number).sort((a, b) => a - b).slice(-10).map((k) => { const a = bk[k]; return { k, m: BM, o: a[0].o, c: a[a.length - 1].c, h: Math.max(...a.map((b) => b.h)), l: Math.min(...a.map((b) => b.l)) }; });
  // 신호등 고정용: 장 시작 15분 시점(뉴욕 9:45) 값
  const at45 = mb.filter((b) => b.ny.min < 570 + R.orMin);
  let pv45 = 0, vv45 = 0; for (const b of at45) { pv45 += ((b.h + b.l + b.c) / 3) * b.v; vv45 += b.v; }
  const px45 = at45.length ? at45[at45.length - 1].c : null, vwap45 = vv45 > 0 ? pv45 / vv45 : null;
  const rvol45 = vAvg && vv45 ? (vv45 / vAvg) * (390 / R.orMin) : null;
  return { done1m: done, hi, low10, bar5, bars5, close1m, px45, vwap45, rvol45, m20, m30, m60, open, slope20: m20 && m20p ? m20 / m20p - 1 : null, rsi, atrPct: atr && prevClose ? (atr / prevClose) * 100 : null, prevClose, gapPct, vwap, orHigh, orLow, orDone, rvol, ema1m: ema, momUp, momDown, bars: mb.length };
}
async function indexMood(R, ny, known) {
  // 모든 종목이 반도체라 지수(SOXX)도 같은 방향인지 확인
  if (!R.indexSymbol) return { ok: true, txt: "-" };
  try {
    const p = known > 0 ? known : await price(R.indexSymbol), mb = await minuteBars(R.indexSymbol, ny);
    let pv = 0, vv = 0; for (const b of mb) { pv += ((b.h + b.l + b.c) / 3) * b.v; vv += b.v; }
    const vwap = vv ? pv / vv : null, up = vwap == null || p >= vwap;
    return { ok: up, txt: `${R.indexSymbol} ${up ? "VWAP 위" : "VWAP 아래"}` };
  } catch { return { ok: true, txt: R.indexSymbol + " 확인 실패" }; }
}
// ── 신호등 (Probe 사이트 MARKET의 신호등과 같은 계산) ──
//  과거 흐름 3점 + 오늘 첫 15분 흐름 4점, 각 항목 +1(좋음)/0/-1(나쁨) → -7 ~ +7
//  빨간불: +4 이상이고 VWAP 위 · 파란불: -3 이하 · 회색불: 나머지 · 장 시작 15분 전에는 판정 안 함
function lightOf(px, I) {
  if (!I.orDone) return { c: "wait", score: null, f: [], txt: "⏳" };
  const oc = I.open ? (px / I.open - 1) * 100 : null, ocS = oc == null ? 0 : oc > 0.3 ? 1 : oc < -0.3 ? -1 : 0;
  const f = [
    ["20일선 위", I.m20 == null ? 0 : px > I.m20 ? 1 : -1],
    ["20일선 오르는 중", I.slope20 == null ? 0 : I.slope20 > 0 ? 1 : -1],
    ["60일선 위", I.m60 == null ? 0 : px > I.m60 ? 1 : -1],
    ["시가보다 위", ocS],
    ["VWAP 위", I.vwap == null ? 0 : px > I.vwap ? 1 : -1],
    ["15분 범위 돌파", I.orHigh == null ? 0 : px > I.orHigh ? 1 : px < I.orLow ? -1 : 0],
    ["거래량 1.5배+", I.rvol != null && I.rvol >= 1.5 ? ocS : 0],
  ];
  const score = f.reduce((a, x) => a + x[1], 0);
  const c = score >= 4 && I.vwap != null && px > I.vwap ? "red" : score <= -3 ? "blue" : "gray";
  return { c, score, f, txt: `${c === "red" ? "🔴" : c === "blue" ? "🔵" : "⚪"}${score > 0 ? "+" : ""}${score}` };
}
function entryScore(px, I, M) {
  const f = [
    ["일봉 20일선 위", I.m20 != null && px > I.m20],
    ["20일선 상승·30일선 위", I.slope20 != null && I.slope20 > 0 && I.m30 != null && I.m20 > I.m30],
    ["RSI 40~75", I.rsi != null && I.rsi >= 40 && I.rsi <= 75],
    ["오늘 VWAP 위", I.vwap != null && px > I.vwap],
    ["거래량 평소 이상", I.rvol != null && I.rvol >= 1],
    ["1분봉 오름세", I.momUp],
    ["반도체 지수도 강함", M.ok],
  ];
  return { score: f.filter((x) => x[1]).length, max: f.length, f };
}
// 진입 자리 두 가지 (단타에서 가장 흔한 방식)
//  A) 시가 범위 돌파(ORB): 장 시작 15분 고가를 평소보다 많은 거래량과 함께 뚫을 때
//  B) VWAP 눌림: VWAP 위에서 거래되다 VWAP 근처까지 내려왔다가 다시 오를 때
function setup(px, I) {
  if (!I.orDone) return { ok: false, why: "장 시작 범위(ORB) 만드는 중" };
  const ext = I.vwap ? (px / I.vwap - 1) * 100 : 0;
  if (ext > Math.max(2, (I.atrPct || 6) * 0.5)) return { ok: false, why: `VWAP보다 ${fmt(ext)}% 위 · 너무 올라서 추격 안 함` };
  if (I.orHigh && px > I.orHigh && (I.rvol || 0) >= 1.2) return { ok: true, kind: `시가 범위 돌파 (15분 고가 $${fmt(I.orHigh)} 위, 거래량 ${fmt(I.rvol, 1)}배)` };
  if (I.vwap && px > I.vwap && ext <= 0.6 && I.momUp) return { ok: true, kind: `VWAP 눌림 반등 (VWAP $${fmt(I.vwap)} 지지)` };
  return { ok: false, why: "돌파·눌림 자리가 아님" };
}
// v3.3 눌림 매수: 빨간불 종목이 오른 꼭대기에서 사지 않고,
//  최근 10분 안에 VWAP(또는 돌파한 15분 고가) 근처까지 내려왔다가(눌림) 직전 5분봉이 양봉으로 다시 오를 때만 삼
// v3.4 봉 색 매매: 빨간불(오늘 강한) 종목이 1분봉(AT_BAR_MIN) 파란봉(음봉) N개 연속으로 잠깐 내려왔을 때 삼
//  단, VWAP보다 많이 아래로 무너지는 중(떨어지는 칼)이거나 오늘 고가 바로 밑이면 안 삼
function candleOf(px, I, R) {
  const B = I.bars5 || [];
  if (B.length < R.blueBars) return { ok: false, why: "5분봉 부족" };
  const last = B.slice(-R.blueBars);
  const blue = last.every((b) => b.c < b.o);
  if (!blue) return { ok: false, why: `${R.barMin}분봉 파란봉 ${R.blueBars}개 연속 기다리는 중 (최근: ${B.slice(-3).map((b) => (b.c < b.o ? "🟦" : b.c > b.o ? "🟥" : "⬜")).join("")})` };
  if (I.vwap && px < I.vwap * (1 - R.knifePct / 100)) return { ok: false, why: `파란봉 ${R.blueBars}개지만 VWAP보다 ${fmt((1 - px / I.vwap) * 100)}% 아래 · 떨어지는 칼이라 안 삼` };
  if (I.hi != null && px > I.hi * 0.996) return { ok: false, why: "오늘 고가 바로 밑이라 안 삼" };
  if (I.lightLive && I.lightLive.c === "blue") return { ok: false, why: `지금 흐름이 파란불(${I.lightLive.score}점)로 무너진 중이라 안 삼` };
  const drop = (last[last.length - 1].c / last[0].o - 1) * 100;
  if (drop > -R.minDropPct) return { ok: false, why: `파란봉 ${R.blueBars}개지만 ${fmt(drop)}%로 너무 작게 내림 (최소 -${R.minDropPct}%)` };
  return { ok: true, kind: `${R.barMin}분봉 파란봉 ${R.blueBars}개 연속 (${fmt(drop)}%) 뒤 매수` };
}
function pullbackOf(px, I) {
  if (!I.vwap || I.hi == null || I.low10 == null) return { ok: false, why: "분봉 부족" };
  const ext = (px / I.vwap - 1) * 100;
  if (px <= I.vwap) return { ok: false, why: `VWAP($${fmt(I.vwap)}) 아래라 다시 올라설 때까지 기다림` };
  const lim = Math.max(1.5, (I.atrPct || 4) * 0.35);
  if (ext > lim) return { ok: false, why: `VWAP보다 ${fmt(ext)}% 위 · 눌림 기다리는 중` };
  const sups = [["VWAP", I.vwap]]; if (I.orHigh && px > I.orHigh) sups.push(["15분 고가", I.orHigh]);
  const touched = sups.find(([, v]) => I.low10 <= v * 1.004);
  if (!touched) return { ok: false, why: `최근 10분 저가 $${fmt(I.low10)}가 VWAP·15분 고가 근처까지 안 내려옴 · 눌림 기다리는 중` };
  if (!I.bar5 || !(I.bar5.c > I.bar5.o)) return { ok: false, why: `${touched[0]} 근처까지 눌림 · 5분봉 반등 확인 기다림` };
  if (px > I.hi * 0.996) return { ok: false, why: "오늘 고가 바로 밑이라 추격 안 함" };
  return { ok: true, kind: `${touched[0]} $${fmt(touched[1])} 눌림 뒤 5분봉 반등` };
}
const fmt = (v, d = 2) => (v == null || !isFinite(v) ? "-" : (+v).toFixed(d));
// ── 한 번 확인 (여러 종목) ──
const SAFETY_MAX_ORDERS = 60; // 프로그램 오류로 주문이 폭주하는 것만 막는 상한
const freshCycle = () => ({ buys: 0, usd: 0, qty: 0 });
const floor6 = (q) => Number((Math.floor(q * 1e6 + 1e-6) / 1e6).toFixed(6));
const won = (v) => Math.round(v).toLocaleString();
async function tick() {
  const R = rules(), st = loadState(), ny = nyNow();
  st.days = st.days || {}; st.pos = st.pos || {}; st.paper = st.paper || {};
  st.paperTotal = st.paperTotal || { since: kstDay(), trades: 0, gainKrw: 0, lossKrw: 0, feeKrw: 0 };
  const slot = (s) => (st.pos[s] = st.pos[s] || { cycle: freshCycle(), trail: null, lastBuyAt: 0, lastSellAt: 0 });
  if (st.cycle) { // v2(SOXL 하나) 기록을 v3 형식으로 옮김
    const p = slot(R.symbol); p.cycle = { ...freshCycle(), ...st.cycle }; p.trail = st.trail || null; p.lastBuyAt = st.lastBuyAt || 0; p.lastSellAt = st.lastSellAt || 0; p.migrated = p.cycle.buys > 0;
    for (const k of ["cycle", "trail", "lastBuyAt", "lastSellAt", "lastWait"]) delete st[k];
  }
  const d = (st.days[ny.day] = st.days[ny.day] || { orders: 0, lossKrw: 0, gainKrw: 0, feeKrw: 0 });
  if (!d.or || "h" in d.or) d.or = d.or && "h" in d.or ? { [R.symbol]: d.or } : {};
  for (const k of Object.keys(st.days)) if (k < kstDay(Date.now() - 14 * 864e5)) delete st.days[k];
  if (existsSync(STOP)) { say("매매 정지 중 (STOP 파일). 아무것도 안 해요."); saveState(st); return; }
  const weekday = !["Sat", "Sun"].includes(ny.wd), open = weekday && ny.min >= 570 && ny.min < 960, amountOk = weekday && ny.min >= 570 && ny.min < 900;
  if (!open) {
    if (st.lastClosedNy !== ny.day && d.orders) {
      say(`오늘 정리 · 주문 ${d.orders}번 · 실현 이익 ${won(d.gainKrw)}원 · 실현 손실 ${won(d.lossKrw)}원 · 수수료 약 ${won(d.feeKrw)}원 · 순 ${won(d.gainKrw - d.lossKrw - d.feeKrw)}원${R.live ? "" : " (연습 장부)"}`);
      if (!R.live) { const T = st.paperTotal; say(`연습 누적 (${T.since}부터) · 매도 ${T.trades}번 · 순 ${won(T.gainKrw - T.lossKrw - T.feeKrw)}원`); }
      st.lastClosedNy = ny.day;
    }
    const idleKey = ny.day + ny.min.toString().slice(0, -1);
    if (st.lastIdle !== idleKey) { say(`미국장 닫힘 (뉴욕 ${ny.day} ${String(Math.floor(ny.min / 60)).padStart(2, "0")}:${String(ny.min % 60).padStart(2, "0")}). 기다리는 중${R.live ? "" : " · 연습 모드"}`); st.lastIdle = idleKey; }
    saveState(st); return;
  }
  const maxOrders = R.maxOrdersPerDay > 0 ? Math.min(R.maxOrdersPerDay, SAFETY_MAX_ORDERS) : SAFETY_MAX_ORDERS;
  const rate = await fx();
  const want = [...new Set([...R.symbols, ...Object.keys(st.pos).filter((s) => st.pos[s].cycle && st.pos[s].cycle.qty > 0), ...Object.keys(st.paper)])];
  const PX = await prices([...want, R.indexSymbol].filter(Boolean)).catch(() => ({}));
  for (const s of want) if (!(PX[s] > 0)) { try { PX[s] = await price(s); } catch (e) { say(`${s} 현재가 못 받음: ${e.message}`); } }
  const real = R.live ? await holdingsMap() : {};
  const M = await indexMood(R, ny, PX[R.indexSymbol]);
  if (R.entryStyle === "pattern" || R.collectBars) await patternStats(R, ny).catch((e) => say("패턴 통계 오류: " + e.message));

  // 종목별 보유: 프로그램이 산 몫만 관리 (직접 산 주식은 건드리지 않음)
  const posOf = (s) => {
    const p = slot(s);
    if (!R.live) { const q = st.paper[s]; return q && q.qty > 0 ? { qty: q.qty, avg: q.usd / q.qty, usd: q.usd, src: "연습 장부" } : { qty: 0 }; }
    const h = real[s], hold = h ? h.qty : 0, c = p.cycle;
    if (c.pending && Date.now() - (c.pendingAt || 0) > 5 * 60e3) c.pending = false;
    if (p.migrated && hold > 0 && !(c.qty > 0)) c.qty = hold; // v2에서 넘어온 SOXL은 보유 전부가 프로그램 몫
    p.migrated = false;
    if (hold === 0 && !c.pending) { if (c.buys > 0) say(`${s} 보유 0주 → 새 바퀴 (이전 ${c.buys}번 · $${c.usd.toFixed(2)})`); if (c.buys > 0 || c.qty > 0) p.cycle = freshCycle(); return { qty: 0 }; }
    if (!(c.qty > 0)) return { qty: 0, pending: c.pending };
    const allMine = hold <= c.qty * 1.05;
    const qty = allMine ? hold : Math.min(hold, c.qty);
    const avg = allMine && h && h.avg ? h.avg : c.usd / c.qty;
    return { qty, avg, usd: c.usd, src: allMine ? "토스" : "프로그램 기록 (직접 산 주식과 섞여 있어서 프로그램 몫만)", pending: c.pending };
  };
  const P = {}; for (const s of want) P[s] = posOf(s);
  const used = () => want.reduce((a, s) => a + (R.live ? slot(s).cycle.usd || 0 : st.paper[s] ? st.paper[s].usd : 0), 0);
  const IND = {};
  const ind = async (s) => {
    if (IND[s]) return IND[s];
    const x = await indicators(s, PX[s], ny, R);
    // 장 시작 15분 범위는 한 번 정해지면 그날 저장
    if (x.orDone && x.orHigh && !d.or[s]) d.or[s] = { h: x.orHigh, l: x.orLow };
    if (d.or[s] && ny.min >= 570 + R.orMin) { x.orHigh = d.or[s].h; x.orLow = d.or[s].l; x.orDone = true; }
    x.lightLive = lightOf(PX[s], x); // 지금 값으로 다시 계산한 신호등 (참고·급락 감시용)
    // v3.3: 신호등은 장 시작 15분 시점 값으로 한 번 정하고 그날은 고정 (30초마다 바뀌지 않게)
    d.lt = d.lt || {};
    if (!d.lt[s] && x.orDone) {
      const L = x.px45 ? lightOf(x.px45, { ...x, vwap: x.vwap45 ?? x.vwap, rvol: x.rvol45 ?? x.rvol }) : x.lightLive;
      if (L.c !== "wait") d.lt[s] = { c: L.c, score: L.score, txt: L.txt, f: L.f };
    }
    x.light = d.lt[s] || x.lightLive;
    return (IND[s] = x);
  };
  const held = want.filter((s) => P[s].qty > 0 && PX[s] > 0);
  say(`── 확인 · ${R.live ? "★ 실전" : "연습 모드"} · ${R.symbols.length}종목 감시 · 관리 중 ${held.length}종목 · 투입 $${fmt(used())}/$${R.maxTotalUsd} · ${M.txt} · 오늘 주문 ${d.orders}번`);
  if (d.orders >= maxOrders) { say(`오늘 주문 ${d.orders}번 · 상한이라 더 주문 안 해요.`); saveState(st); return; }

  // ── 1) 들고 있는 종목마다 청산 판단 ──
  for (const s of held) {
    const p = slot(s), pos = P[s], px = PX[s];
    let x; try { x = await ind(s); } catch (e) { say(`${s} 지표 오류: ${e.message}`); continue; }
    const E = entryScore(px, x, M), pnl = (px / pos.avg - 1) * 100, fee2 = R.feePct * 2;
    say(`  ${s} $${px} · VWAP ${fmt(x.vwap)} · 20일선 ${fmt(x.m20)} · 30일선 ${fmt(x.m30)} · RSI ${fmt(x.rsi, 0)} · 거래량 ${x.rvol ? fmt(x.rvol, 1) + "배" : "-"} · 1분 ${x.momUp ? "▲" : x.momDown ? "▼" : "-"} · 점수 ${E.score}/${E.max} · 신호등 ${x.light.txt} · 보유 ${pos.qty}주 평단 $${fmt(pos.avg)} ${pnl >= 0 ? "+" : ""}${fmt(pnl)}%${p.trail ? ` · 추격 최고 $${p.trail.peak}` : ""} (${pos.src})`);
    if (p.lastSellAt && Date.now() - p.lastSellAt < 3 * 60e3) continue;
    if (Math.abs(pnl) > 35) { say(`  ${s} 현재가가 평단과 ${fmt(pnl, 0)}% 차이 · 액면분할·병합이 의심돼서 판단 보류 (토스 앱에서 확인해 주세요)`); continue; }
    let why = null;
    const trendBroken = x.m20 != null && x.m30 != null && px < x.m20 && px < x.m30;
    const belowVwap = x.vwap != null && px < x.vwap * (1 - R.vwapStopPct / 100);
    const strong = x.vwap != null && px > x.vwap && !x.momDown && (x.rsi == null || x.rsi < 80) && M.ok;
    const lateDay = ny.min >= 900 - R.eodMin; // 소수점 매도 마감(뉴욕 15:00) R.eodMin분 전
    const trailW = Math.max(R.trailPct, (x.atrPct || 0) * 0.25); // 변동성이 크면 추격 폭도 넓게
    const atrMode = R.stopMode === "atr";
    // v3.3: 손절폭을 종목의 평소 흔들림에 맞춤 (하루 3~4% 움직이는 종목은 -2.5% 안팎, SOXL처럼 큰 건 최대 -6%)
    const stopPct = atrMode ? Math.min(R.stopMaxPct, Math.max(R.stopMinPct, (x.atrPct || 4) * R.stopAtrMul)) : R.stopLossPct;
    const tpPct = atrMode ? Math.max(R.takeProfitPct, stopPct * 1.2) : R.takeProfitPct;
    // 순간 꼬리에 안 팔리게: 직전 1분봉 종가도 손절선 아래여야 팖 (단, 손절선보다 2% 더 빠지면 바로)
    const pnlC = x.close1m ? (x.close1m / pos.avg - 1) * 100 : pnl;
    if (p.mr) {
      // VWAP 아래 과매도 반등으로 산 건: VWAP까지 돌아오면 팖 / -mrStopPct% 손절 / 장 마감 전 정리
      let w = null;
      if (x.vwap && px >= x.vwap) w = `VWAP($${fmt(x.vwap)}) 복귀 · ${pnl >= 0 ? "+" : ""}${fmt(pnl)}% 정리`;
      else if (pnl <= -R.mrStopPct) { w = `과매도 반등 실패 손절 ${fmt(pnl)}% (기준 -${R.mrStopPct}%)`; d.stopped = d.stopped || {}; d.stopped[s] = true; }
      else if (lateDay) w = `장 마감 전 정리 · ${pnl >= 0 ? "+" : ""}${fmt(pnl)}%`;
      if (!w) continue;
      why = w;
    }
    else if (R.entryStyle === "pattern" && p.pat) {
      // 패턴으로 산 건 통계와 똑같은 기준으로만 팖: +patTpPct% 익절 / -patStopPct% 손절 / patHoldMin분 지나면 정리
      const held = (Date.now() - p.pat.at) / 60e3;
      let w = null;
      if (pnl >= R.patTpPct) w = `패턴 익절 +${fmt(pnl)}% (기준 +${R.patTpPct}%)`;
      else if (pnl <= -R.patStopPct) { w = `패턴 손절 ${fmt(pnl)}% (기준 -${R.patStopPct}%)`; }
      else if (held >= R.patHoldMin) w = `패턴 보유 ${R.patHoldMin}분 끝 · ${pnl >= 0 ? "+" : ""}${fmt(pnl)}% 정리 (${p.pat.txt})`;
      else if (lateDay && R.eodExit) w = `장 마감 전 정리 · ${fmt(pnl)}%`;
      if (!w) continue;
      why = w;
    }
    const lastBar = x.bars5 && x.bars5.length ? x.bars5[x.bars5.length - 1] : null;
    const bAt = p.lastBuyAt ? nyOf(p.lastBuyAt) : null; // 산 뒤에 마감된 빨간봉만 봄
    const redBarFresh = lastBar && lastBar.c > lastBar.o && (!bAt || bAt.day !== ny.day || lastBar.k + lastBar.m > bAt.min);
    if (why) {} // 패턴 매도 사유가 이미 정해짐
    else if (pnl <= -(stopPct + 2) || (pnl <= -stopPct && pnlC <= -stopPct)) { why = `손절 ${fmt(pnl)}% (기준 -${fmt(stopPct, 1)}%${atrMode ? " · 평소 변동폭 기준" : ""})`; d.stopped = d.stopped || {}; d.stopped[s] = true; }
    else if (!atrMode && pnl <= -R.earlyStopPct && (trendBroken || belowVwap) && x.momDown) why = `조기 손절 ${fmt(pnl)}% · ${belowVwap ? "VWAP 아래로 밀림" : "20·30일선 모두 깨짐"} + 1분봉 하락`;
    else if (p.trail) {
      p.trail.peak = Math.max(p.trail.peak, px);
      const fromPeak = (px / p.trail.peak - 1) * 100;
      if (pnl < R.trailFloorPct) why = `추격 익절 · 수익이 +${R.trailFloorPct}% 아래로 내려옴 (${fmt(pnl)}%)`;
      else if (fromPeak <= -trailW) why = `추격 익절 · 최고 $${p.trail.peak}에서 ${fmt(fromPeak)}% 내려옴 (수익 ${fmt(pnl)}%)`;
      else if (belowVwap) why = `추격 익절 · VWAP 아래로 내려감 (수익 ${fmt(pnl)}%)`;
    } else if (R.entryStyle === "candle" && redBarFresh && pnl >= Math.max(R.redExitPct, fee2 + 0.2) && !(strong && pnl >= tpPct)) {
      why = `빨간봉 익절 +${fmt(pnl)}% (${R.barMin}분봉 양봉 마감 · 기준 +${R.redExitPct}%)`;
    } else if (pnl >= tpPct && pnl > fee2 + 0.3) {
      if (strong && !lateDay) { p.trail = { peak: px, since: Date.now() }; say(`  ${s} 익절선 +${fmt(tpPct, 1)}% 도달 · VWAP 위·지수 강세라 따라가요 (최고가 대비 -${fmt(trailW, 1)}% 또는 수익 +${R.trailFloorPct}% 아래면 팖).`); }
      else why = `익절 +${fmt(pnl)}%${lateDay ? " · 장 마감 전 정리" : " · 추세가 약해서 바로 팖"}`;
    }
    // v3.3: 고정 신호등이 아니라 '지금 흐름'이 파란불까지 무너지고, 1분봉 종가가 VWAP 아래일 때만 (순간 출렁임엔 안 팖)
    if (!why && R.lights && R.exitOnBlue && x.lightLive && x.lightLive.c === "blue" && belowVwap && x.close1m && x.vwap && x.close1m < x.vwap) why = `흐름이 파란불로 무너짐 (지금 ${x.lightLive.score}점 · VWAP 아래 · 수익 ${fmt(pnl)}%)`;
    if (!why && lateDay && R.eodExit && pnl < (atrMode ? -1 : 0) && x.vwap && px < x.vwap) why = `장 마감 전 정리 · 손실 ${fmt(pnl)}% + VWAP 아래라 다음 날로 안 넘김`;
    if (!why) continue;
    if (!amountOk && !Number.isInteger(pos.qty)) { say(`  ${s} ${why} → 마감 1시간 전이라 소수점 매도가 안 돼요. 다음 장 시작에 다시 봐요.`); continue; }
    const qty = floor6(pos.qty);
    const amountKrw = qty * px * rate, plKrw = (px - pos.avg) * qty * rate, feeKrw = amountKrw * R.feePct / 100;
    const r = await order(`${s} ${why}`, s, { symbol: s, side: "SELL", orderType: "MARKET", timeInForce: "DAY", quantity: String(qty) }, R, { amountKrw: Math.round(amountKrw) });
    if (r.error) continue;
    d.orders++; d.feeKrw += feeKrw;
    if (plKrw >= 0) d.gainKrw += plKrw; else d.lossKrw += -plKrw;
    p.trail = null; p.pat = null; p.mr = null; p.lastSellAt = Date.now();
    if (r.practice) { delete st.paper[s]; const T = st.paperTotal; T.trades++; T.feeKrw += feeKrw; if (plKrw >= 0) T.gainKrw += plKrw; else T.lossKrw += -plKrw; say(`  [연습 장부] ${s} 매도 · ${plKrw >= 0 ? "+" : ""}${won(plKrw)}원`); }
    else p.cycle = { ...freshCycle(), pending: true, pendingAt: Date.now() };
    P[s] = { qty: 0 };
    saveState(st);
    if (d.orders >= maxOrders) { say(`오늘 주문 ${d.orders}번 · 상한이라 더 주문 안 해요.`); return; }
  }
  for (const s of want) if (!(P[s].qty > 0)) slot(s).trail = null;

  // ── 2) 매수 판단: 물타기 후보 + 새 진입 후보 중 점수가 가장 높은 하나만 ──
  const wait = (why) => { if (st.lastWait !== why) say("매수 안 함: " + why); st.lastWait = why; saveState(st); };
  if (!amountOk) return wait("마감 1시간 전부터는 금액(소수점) 주문이 안 돼요.");
  if (ny.min >= 900 - R.eodMin) return wait("장 마감이 가까워서 새로 사지 않아요.");
  if (R.dailyLossKrw > 0 && d.lossKrw >= R.dailyLossKrw) return wait(`오늘 실현 손실 ${won(d.lossKrw)}원이 하루 한도 ${R.dailyLossKrw.toLocaleString()}원을 넘었어요.`);
  const room = R.allIn ? Infinity : R.maxTotalUsd - used();
  if (room < 1) return wait(`최대 투입 $${R.maxTotalUsd}를 다 썼어요.`);
  if (R.maxEntriesPerDay > 0 && (d.entries || 0) >= R.maxEntriesPerDay) return wait(`오늘 새로 산 횟수 ${d.entries}번 · 하루 ${R.maxEntriesPerDay}번까지만 (잦은 매매·수수료 방지).`);
  if (R.allIn && (held.length || used() > 0)) return wait("올인 모드: 들고 있는(또는 체결 기다리는) 종목을 팔 때까지 새로 사지 않아요.");
  const cands = [], notes = [];
  for (const s of held) {
    const p = slot(s), x = IND[s]; if (!x || p.trail || P[s].pending) continue;
    if (p.lastBuyAt && Date.now() - p.lastBuyAt < R.buyGapMin * 60e3) continue;
    const px = PX[s], pnl = (px / P[s].avg - 1) * 100;
    const alive = x.vwap == null || px > x.vwap || (x.m30 != null && px > x.m30);
    if (pnl <= -R.dipPct && alive && x.momUp && (!R.lights || x.light.c === "red")) { const E = entryScore(px, x, M); cands.push({ s, kind: `물타기 (평단 대비 ${fmt(pnl)}%, 1분봉 반등)`, score: E.score, rvol: x.rvol || 0 }); }
  }
  const newOk = held.length < (R.allIn ? 1 : R.maxPositions);
  if (newOk) for (const s of R.symbols) {
    if (P[s].qty > 0 || P[s].pending || !(PX[s] > 0)) continue;
    const p = slot(s);
    if (d.stopped && d.stopped[s]) { notes.push({ s, score: -1, why: "오늘 손절한 종목이라 다시 안 삼" }); continue; }
    if (p.lastSellAt && Date.now() - p.lastSellAt < R.reentryMin * 60e3) { notes.push({ s, score: -1, why: `판 뒤 ${R.reentryMin}분 쉬는 중` }); continue; }
    let x; try { x = await ind(s); } catch (e) { notes.push({ s, score: -1, why: "지표 오류" }); continue; }
    if (R.entryStyle === "meanrev") {
      // VWAP보다 많이 빠진 뒤 1분봉이 🟦 다음 🟥(반등 시작)일 때 삼
      const B = x.done1m || [], b1 = B[B.length - 1], b0 = B[B.length - 2];
      const dip = x.vwap && b1 ? (1 - b1.c / x.vwap) * 100 : 0;
      const turn = !!(b0 && b1 && b0.c < b0.o && b1.c > b1.o);
      const ok = ny.min >= 575 && dip >= R.mrDipPct && turn && PX[s] < x.vwap;
      notes.push({ s, score: dip, light: x.light, ok, why: ny.min < 575 ? "장 시작 5분은 안 삼" : dip < R.mrDipPct ? `VWAP보다 ${fmt(dip)}% 아래 (기준 ${R.mrDipPct}%)` : !turn ? `VWAP보다 ${fmt(dip)}% 빠짐 · 🟦→🟥 반등봉 기다리는 중` : "", miss: [] });
      if (ok) cands.push({ s, kind: `진입 · VWAP보다 ${fmt(dip)}% 빠진 뒤 1분봉 🟦→🟥 반등 (VWAP $${fmt(x.vwap)}까지 오르면 팖)`, score: dip, rvol: x.rvol || 0, mr: true });
      continue;
    }
    if (R.entryStyle === "pattern") {
      const Q = patternNow(x, R), live = x.lightLive || {};
      const early = ny.min < 575;
      const ok = !!(Q && Q.ok) && live.c !== "blue" && !early && !!(PAT && PAT.validated);
      notes.push({ s, score: Q ? Q.avg * 100 : -99, light: x.light, ok, pat: Q, why: early ? "장 시작 5분은 안 삼" : !Q ? "1분봉 부족" : live.c === "blue" ? `패턴 ${Q.txt} · 지금 흐름이 파란불이라 안 삼` : Q.ok ? "" : `패턴 ${Q.txt} · ${Q.why}`, miss: [] });
      if (ok) cands.push({ s, kind: `진입 · 패턴 ${Q.txt} · 과거 ${Q.n}번 중 승률 ${fmt(Q.win, 0)}% · 평균 ${Q.avg >= 0 ? "+" : ""}${fmt(Q.avg)}% (수수료 뺀 ${R.patHoldMin}분 성적)`, score: Q.avg * (Q.win / 100), rvol: x.rvol || 0, pat: Q });
      continue;
    }
    if (R.lights) {
      // 신호등 모드: 빨간불만 삼 (돌파·눌림 자리를 기다리지 않고 적극적으로). 너무 오른 뒤 추격만 막음
      const L = x.light, ext = x.vwap ? (PX[s] / x.vwap - 1) * 100 : 0, lim = Math.max(3, (x.atrPct || 6) * 0.6);
      const PB = R.entryStyle === "candle" ? candleOf(PX[s], x, R) : R.pullback ? pullbackOf(PX[s], x) : { ok: ext <= lim, why: `VWAP보다 ${fmt(ext)}% 위라 추격 안 함`, kind: "" };
      const ok = L.c === "red" && PB.ok;
      notes.push({ s, score: L.score == null ? -99 : L.score, light: L, ok, why: L.c === "wait" ? "장 시작 15분 판정 전" : L.c !== "red" ? `${L.c === "blue" ? "파란불" : "회색불"} ${L.score}점` : `빨간불 · ${PB.why}`, miss: L.f.filter((f) => f[1] <= 0).map((f) => f[0]) });
      if (ok) cands.push({ s, kind: `진입 · 🔴 빨간불 ${L.score}점${PB.kind ? " · " + PB.kind : ""} (${L.f.filter((f) => f[1] > 0).map((f) => f[0]).join("·")})`, score: L.score, rvol: x.rvol || 0 });
      continue;
    }
    const E = entryScore(PX[s], x, M), S = setup(PX[s], x);
    notes.push({ s, score: E.score, ok: S.ok, why: S.ok ? S.kind : S.why, miss: E.f.filter((f) => !f[1]).map((f) => f[0]) });
    if (S.ok && E.score >= R.entryScore) cands.push({ s, kind: `진입 · ${S.kind} · 점수 ${E.score}/${E.max}`, score: E.score, rvol: x.rvol || 0 });
  }
  notes.sort((a, b) => b.score - a.score);
  if (R.entryStyle === "meanrev") {
    say("  과매도: " + notes.filter((n) => n.score > 0).slice(0, 6).map((n) => `${n.s} VWAP-${fmt(n.score)}%${n.ok ? "✓" : ""}`).join(" · "));
    if (!cands.length) { const b = notes[0]; return wait(!newOk ? "들고 있는 종목을 팔 때까지 기다려요." : b ? `과매도 반등 자리 없음 · 가장 많이 빠진 ${b.s}: ${b.why}` : "살 수 있는 종목이 없어요."); }
  }
  else if (notes.length && R.entryStyle === "pattern") {
    say("  패턴: " + notes.filter((n) => n.pat).slice(0, 6).map((n) => `${n.s} ${n.pat.txt} ${n.pat.n}번·${fmt(n.pat.win, 0)}%·${n.pat.avg >= 0 ? "+" : ""}${fmt(n.pat.avg)}%${n.ok ? "✓" : ""}`).join(" | "));
    if (PAT && !PAT.validated) return wait(`패턴 검증 미통과 (가려 둔 ${R.patTestDays}일 시험: ${PAT.tN}번 · 평균 ${PAT.tAvg >= 0 ? "+" : ""}${fmt(PAT.tAvg)}%) · 오늘은 안 사고 1분봉만 모아요. 장이 끝날 때마다 데이터가 쌓이면 다시 검증해요.`);
    if (!cands.length) { const b = notes[0]; return wait(!newOk ? "들고 있는 종목을 팔 때까지 기다려요." : b ? `과거 성적 좋은 패턴이 지금 안 보여요 · 최고 ${b.s}: ${b.why}` : "살 수 있는 종목이 없어요."); }
  }
  else if (notes.length && R.lights) say("  신호등: " + notes.map((n) => `${n.s} ${n.light ? n.light.txt : "-"}${n.ok ? "✓" : ""}`).join(" · "));
  else if (notes.length) say("  스캔: " + notes.slice(0, 8).map((n) => `${n.s} ${n.score < 0 ? "-" : n.score + "/7"}${n.ok ? "✓" : ""}`).join(" · "));
  if (!cands.length && R.lights) {
    const b = notes.find((n) => n.light);
    return wait(!newOk ? `동시에 들고 있을 종목 ${R.maxPositions}개가 다 찼어요.` : !b ? "살 수 있는 종목이 없어요." : b.light.c === "wait" ? "신호등은 장 시작 15분 뒤(뉴욕 9:45)에 켜져요." : b.light.c === "red" ? `빨간불 ${notes.filter((n) => n.light && n.light.c === "red").map((n) => n.s).join("·")} · 눌림 기다리는 중 (${b.s}: ${b.why.replace("빨간불 · ", "")})` : `빨간불 종목 없음 · 최고 ${b.s} ${b.why}`);
  }
  if (!cands.length) {
    const b = notes.find((n) => n.score >= 0);
    return wait(!newOk ? `동시에 들고 있을 종목 ${R.maxPositions}개가 다 찼고 물타기 자리도 없어요.` : b ? `조건 맞는 종목 없음 · 최고 ${b.s} ${b.score}/7 (필요 ${R.entryScore}) · ${b.ok ? "자리는 맞지만 부족: " + b.miss.join(", ") : b.why}` : "살 수 있는 종목이 없어요.");
  }
  cands.sort((a, b) => b.score - a.score || b.rvol - a.rvol);
  let pick = null, usd = 0;
  const cash = await usdCash().catch(() => null);
  if (R.allIn) {
    if (cash == null) return wait("올인 모드인데 달러 잔고를 못 읽어서 사지 않아요.");
    pick = cands[0]; usd = Math.floor(cash * (1 - R.feePct / 100 - 0.005) * 100) / 100; // 수수료·가격 변동 여유 0.5%
    if (!(usd >= 1)) return wait(`달러 잔고 $${cash} 부족 → 매수 멈춤.`);
  } else {
    for (const c of cands) { usd = Math.floor(Math.min(R.buyUsd, R.maxPerSymbolUsd - (P[c.s].usd || 0), room) * 100) / 100; if (usd >= 1) { pick = c; break; } }
    if (!pick) return wait(`후보 종목이 종목당 최대 $${R.maxPerSymbolUsd}를 다 썼어요.`);
    if (cash != null && cash < usd) return wait(`달러 잔고 $${cash} 부족 → 매수 멈춤.`);
  }
  st.lastWait = null;
  const s = pick.s, px = PX[s], p = slot(s);
  if (cands.length > 1) say(`  후보 ${cands.length}개 중 ${s} 선택 (다른 후보: ${cands.slice(1, 4).map((c) => `${c.s} ${c.score}점`).join(", ")})`);
  const r = await order(`${s} ${pick.kind} $${usd}`, s, { symbol: s, side: "BUY", orderType: "MARKET", orderAmount: usd.toFixed(2) }, R, { amountKrw: Math.round(usd * rate) });
  if (!r.error) {
    d.orders++; d.feeKrw += usd * rate * R.feePct / 100; p.lastBuyAt = Date.now(); if (!/물타기/.test(pick.kind)) d.entries = (d.entries || 0) + 1;
    if (r.practice) { const q = (st.paper[s] = st.paper[s] || { qty: 0, usd: 0 }); q.qty = +(q.qty + usd / px).toFixed(6); q.usd = +(q.usd + usd).toFixed(2); say(`  [연습 장부] ${s} $${usd} 매수 → ${q.qty}주 · 평단 $${fmt(q.usd / q.qty)}`); if (st.paperTotal) st.paperTotal.feeKrw += usd * rate * R.feePct / 100; }
    if (pick.pat) p.pat = { at: Date.now(), txt: pick.pat.txt, k: pick.pat.k };
    if (pick.mr) p.mr = { at: Date.now() };
    if (r.practice) {} else { p.cycle.buys++; p.cycle.usd = +(p.cycle.usd + usd).toFixed(2); p.cycle.qty = +(p.cycle.qty + usd / px).toFixed(6); p.cycle.pending = true; p.cycle.pendingAt = Date.now(); }
  }
  saveState(st);
}

const R0 = rules();
say(`자동매매 v${VERSION} 시작 · ${R0.symbols.length}종목 (${R0.symbols.join(",")}) · ${R0.intervalSec}초마다 · ${R0.allIn ? "★ 올인 모드: 매번 달러 잔고 전부로 1종목, 물타기 없음" : `1회 $${R0.buyUsd} · 종목당 최대 $${R0.maxPerSymbolUsd} · 전체 최대 $${R0.maxTotalUsd} · 동시 ${R0.maxPositions}종목`} · 진입: ${R0.entryStyle === "meanrev" ? `📉 VWAP 아래 과매도 반등: 16종목 중 VWAP보다 ${R0.mrDipPct}% 넘게 빠진 종목이 1분봉 🟦→🟥로 돌아설 때 가장 많이 빠진 것 하나 · 팔 때: VWAP 복귀 / -${R0.mrStopPct}% 손절 / 마감 전 정리 · 하루 새 진입 ${R0.maxEntriesPerDay}번까지 · 손절 종목 그날 재진입 안 함` : R0.entryStyle === "pattern" ? `📊 패턴 분석: 과거 ${R0.patDays}거래일 1분봉에서 '최근 봉 3개 색 + VWAP 위치 + 오늘 방향' 모양별로 ${R0.patHoldMin}분 뒤 성적을 세서, ${R0.patMinN}번 이상 나왔고 수수료 빼고 승률 ${R0.patMinWin}%↑·평균 +${R0.patMinAvg}%↑인 모양일 때만 삼 (지금 흐름 파란불이면 안 삼, 최근 ${R0.patTestDays}일 가려 둔 검증을 통과해야만 매매) · 팔 때: +${R0.patTpPct}% 익절 / -${R0.patStopPct}% 손절 / ${R0.patHoldMin}분 지나면 정리 · 하루 새 진입 ${R0.maxEntriesPerDay}번까지` : R0.lights ? "🔴 빨간불 종목만 (9:45 판정 후 그날 고정)" + (R0.entryStyle === "candle" ? `, ${R0.barMin}분봉 파란봉 ${R0.blueBars}개 연속(합계 -${R0.minDropPct}% 이상)이면 사고(VWAP -${R0.knifePct}% 아래 급락 중엔 안 삼) 수익 +${R0.redExitPct}% 넘는 빨간봉 마감에 팖` : R0.pullback ? ", 꼭대기 추격 안 하고 VWAP·15분 고가까지 눌렸다 5분봉 반등할 때" : "") + `, 하루 새 진입 ${R0.maxEntriesPerDay > 0 ? R0.maxEntriesPerDay + "번까지" : "무제한"}, 손절한 종목은 그날 다시 안 삼` + (R0.exitOnBlue ? ", 흐름이 파란불로 무너지면 팖" : "") : `15분 범위 돌파/VWAP 눌림 + 점수 ${R0.entryScore}/7, 후보 중 최고 점수 하나`} · ${R0.stopMode === "atr" ? `손절: 종목 평소 변동폭×${R0.stopAtrMul} (${R0.stopMinPct}~${R0.stopMaxPct}%, 1분봉 종가로 확인) · 익절: 손절폭×1.2 이상(최소 +${R0.takeProfitPct}%, 강하면 추격)` : `익절 +${R0.takeProfitPct}%(강하면 추격) · 손절 -${R0.stopLossPct}%(VWAP·추세 깨지면 -${R0.earlyStopPct}%)`} · 하루 손실 ${R0.dailyLossKrw > 0 ? R0.dailyLossKrw.toLocaleString() + "원" : "한도 없음"} · 주문 ${R0.maxOrdersPerDay > 0 ? R0.maxOrdersPerDay + "번" : "무제한"} · ${R0.live ? "★ 실전 모드 (실제 주문)" : "연습 모드 (가상 장부로 사고팔기만 기록)"}`);
if (process.argv.includes("--once")) { await tick().catch((e) => say("오류: " + e.message)); }
else {
  const loop = async () => { try { await tick(); } catch (e) { say("오류 (잠시 뒤 다시): " + e.message); } setTimeout(loop, rules().intervalSec * 1000); };
  loop();
}
