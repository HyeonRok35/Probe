#!/usr/bin/env node
// toss-trade: 토스증권 Open API "반자동 주문" MCP 서버 (집 PC 전용)
// - 주문은 반드시 두 단계: toss_order_preview(검사·미리보기) → toss_order_place(미리보기 번호로 실제 주문).
// - 안전장치는 이 프로그램이 지킵니다(페이지가 아니라): 1회·하루 한도, 지정가만, 현재가 ±N% 안, 허용 종목만, 매매 정지 스위치.
// - 키는 toss-quotes 폴더의 .env를 같이 씁니다. 한도는 이 폴더의 .env (SEED_KRW, MAX_PER_SYMBOL_KRW, MAX_ORDER_KRW ...).
// - 토큰은 toss-quotes와 같은 파일을 공유합니다(토스는 클라이언트당 토큰이 하나만 유효).
// - 외부 패키지 없이 Node 18+ 만 있으면 돕니다.
import { readFileSync, writeFileSync, existsSync, appendFileSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const DIR = dirname(fileURLToPath(import.meta.url));
const QDIR = process.env.TOSS_QUOTES_DIR || join(DIR, "..", "toss-quotes");
const BASE = process.env.TOSS_BASE || "https://openapi.tossinvest.com";
const VERSION = "1.2.1";
const log = (...a) => process.stderr.write("[toss-trade] " + a.join(" ") + "\n");

function readEnv(p) {
  const env = {};
  if (existsSync(p)) for (const ln of readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = ln.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return env;
}
const keys = { ...readEnv(join(QDIR, ".env")), ...readEnv(join(DIR, ".env")) };
const cfg = () => ({ ...keys, ...readEnv(join(DIR, ".env")) }); // 한도는 매번 다시 읽어서, 파일만 고치면 바로 반영
const CID = process.env.TOSS_CLIENT_ID || keys.TOSS_CLIENT_ID;
const CSEC = process.env.TOSS_CLIENT_SECRET || keys.TOSS_CLIENT_SECRET;
const numCfg = (k, d) => { const v = Number(String(cfg()[k] ?? "").replace(/[,_\s원]/g, "")); return isFinite(v) && v > 0 ? v : d; };
const LIMITS = () => ({
  maxOrderKrw: numCfg("MAX_ORDER_KRW", 100000),
  seedKrw: numCfg("SEED_KRW", 500000),               // 총 시드: 보유 평가액 + 오늘 넣은 매수 ≤ 이 금액
  maxPerSymbolKrw: numCfg("MAX_PER_SYMBOL_KRW", 100000), // 종목당: 그 종목 보유 평가액 + 오늘 그 종목 매수 + 이번 주문 ≤ 이 금액
  maxDailyKrw: numCfg("MAX_DAILY_KRW", 500000),
  maxDailyOrders: numCfg("MAX_DAILY_ORDERS", 10),
  priceBandPct: numCfg("PRICE_BAND_PCT", 2),
  previewSec: numCfg("PREVIEW_SECONDS", 60),
});
// Probe 페이지 MARKET ROOM의 31종목만 주문 가능 (ALLOWED_SYMBOLS로 바꿀 수 있음)
const DEFAULT_SYMBOLS = "SOXX,005930,000660,042700,000990,058470,039030,240810,036930,095340,067310,357780,005290,403870,319660,108320,NVDA,MU,TSM,ASML,AMD,AVGO,INTC,QCOM,ARM,AMAT,LRCX,KLAC,MRVL,TXN,SNDK";
const allowed = () => new Set(String(cfg().ALLOWED_SYMBOLS || DEFAULT_SYMBOLS).split(/[,\s]+/).filter(Boolean).map((s) => s.toUpperCase()));

// ── 날짜(KST)·기록·정지 스위치 ──
const kstDay = (ms = Date.now()) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
const LOG_FILE = join(DIR, "orders.log");
const STOP_FILE = join(DIR, "STOP");
function writeLog(o) { try { appendFileSync(LOG_FILE, JSON.stringify({ at: new Date().toISOString(), day: kstDay(), ...o }) + "\n"); } catch (e) { log("기록 실패:", e.message); } }
function todayLog() {
  if (!existsSync(LOG_FILE)) return [];
  const d = kstDay();
  return readFileSync(LOG_FILE, "utf8").split(/\r?\n/).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((x) => x && x.day === d);
}
function usedToday() {
  const placed = todayLog().filter((x) => x.type === "placed");
  return { amountKrw: placed.reduce((a, x) => a + (x.amountKrw || 0), 0), orders: placed.length };
}
function stopState() {
  if (!existsSync(STOP_FILE)) return { stopped: false };
  try { const s = JSON.parse(readFileSync(STOP_FILE, "utf8")); return { stopped: true, since: s.at, reason: s.reason || "" }; } catch { return { stopped: true }; }
}

// ── 토큰 (toss-quotes와 공유) ──
const TOKEN_FILE = join(QDIR, ".token.json");
let tok = null;
try { tok = JSON.parse(readFileSync(TOKEN_FILE, "utf8")); } catch {}
function reloadTok(used) {
  try { const t = JSON.parse(readFileSync(TOKEN_FILE, "utf8")); if (t && t.v && t.v !== used && t.exp > Date.now() + 60e3) { tok = t; return true; } } catch {}
  return false;
}
let tokP = null;
async function token(force = false) {
  if (force && tok && reloadTok(tok.v)) return tok.v;
  if (!force && !tok) reloadTok("");
  if (!force && tok && tok.exp > Date.now() + 60e3) return tok.v;
  if (tokP) return tokP;
  tokP = (async () => {
    if (!CID || !CSEC) throw new Error("toss-quotes 폴더의 .env에 TOSS_CLIENT_ID / TOSS_CLIENT_SECRET 이 없어요.");
    const r = await fetch(BASE + "/oauth2/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: CID, client_secret: CSEC }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) throw new Error(`토큰 발급 실패 (HTTP ${r.status}) ${j.error_description || j.error || ""}`.trim());
    tok = { v: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
    try { writeFileSync(TOKEN_FILE, JSON.stringify(tok)); } catch {}
    return tok.v;
  })();
  try { return await tokP; } finally { tokP = null; }
}

// ── HTTP: 쓸 수 있는 경로를 정해 둠 ──
const GET_OK = [/^\/api\/v1\/prices$/, /^\/api\/v1\/exchange-rate$/, /^\/api\/v1\/accounts$/, /^\/api\/v1\/buying-power$/, /^\/api\/v1\/sellable-quantity$/, /^\/api\/v1\/holdings$/, /^\/api\/v1\/orders$/, /^\/api\/v1\/orders\/[A-Za-z0-9\-_]+$/];
const POST_OK = [/^\/api\/v1\/orders$/, /^\/api\/v1\/orders\/[A-Za-z0-9\-_]+\/cancel$/];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let accountSeq = null;
async function api(method, path, { query, body, account = false } = {}) {
  if (!(method === "GET" ? GET_OK : POST_OK).some((re) => re.test(path))) throw new Error("허용되지 않은 요청: " + method + " " + path);
  const u = new URL(BASE + path);
  if (query) for (const [k, v] of Object.entries(query)) if (v != null && v !== "") u.searchParams.set(k, String(v));
  let renewed = false;
  for (let attempt = 0; attempt < 4; attempt++) {
    const h = { Authorization: "Bearer " + (await token()), Accept: "application/json" };
    if (account) h["X-Tossinvest-Account"] = await acct();
    if (body) h["Content-Type"] = "application/json";
    const r = await fetch(u, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && !renewed) { renewed = true; await token(true); continue; }
    // 주문(POST)은 429여도 다시 보내지 않음: 같은 clientOrderId로 한 번만
    if (r.status === 429 && method === "GET") { await sleep(Math.min(5000, (+r.headers.get("retry-after") || 1) * 1000)); continue; }
    if (!r.ok) {
      const hint = j.error && j.error.data ? " " + JSON.stringify(j.error.data).slice(0, 200) : "";
      const e = new Error(`${(j.error && j.error.message) || "요청 실패"} (HTTP ${r.status}${j.error && j.error.code ? ", " + j.error.code : ""})${hint}`);
      e.status = r.status; e.code = j.error && j.error.code; e.data = j.error && j.error.data;
      throw e;
    }
    return j.result !== undefined ? j.result : j;
  }
  throw new Error("요청이 너무 많아요. 잠시 뒤 다시 시도해 주세요.");
}
// 문서에 조회 조건 이름이 안 나와 있어서, 400 invalid-request의 data 힌트(field, allowedValues)를 보고 조건을 채워 다시 물어봄
const GUESS = { currency: ["KRW"], market: ["KR"], marketCode: ["KR"], country: ["KR"], exchange: ["KRX"], status: ["ALL", "PENDING", "OPEN", "SUBMITTED"] };
// 응답에서 종목 목록 배열 찾기 (보유 종목 응답은 요약 객체 안에 목록이 들어 있음)
const listOf = (r) => { if (Array.isArray(r)) return r; if (!r || typeof r !== "object") return []; for (const k of ["holdings", "items", "positions", "stocks", "orders", "list"]) if (Array.isArray(r[k])) return r[k]; for (const v of Object.values(r)) if (Array.isArray(v) && v.length && typeof v[0] === "object") return v; return []; };
const symOf = (x) => String(x.symbol || x.stockCode || x.ticker || x.code || "").toUpperCase();
const qtyOf = (x) => Number(x.quantity ?? x.holdingQuantity ?? x.balanceQuantity ?? x.qty ?? 0);
const learned = {};
async function getAdaptive(path, query = {}, opts = {}) {
  let q = { ...(learned[path] || {}), ...query };
  const tried = {};
  for (let i = 0; i < 6; i++) {
    try { const r = await api("GET", path, { ...opts, query: q }); learned[path] = q; return r; }
    catch (e) {
      if (e.status !== 400 || !e.data || !e.data.field) throw e;
      const f = String(e.data.field), av = Array.isArray(e.data.allowedValues) ? e.data.allowedValues : null;
      const cands = av ? [av.find((v) => /^(KRW|KR|ALL)$/i.test(String(v))) ?? av[0]] : (GUESS[f] || []);
      tried[f] = tried[f] || new Set(); if (q[f] != null) tried[f].add(q[f]);
      const pick = cands.find((v) => v != null && !tried[f].has(v));
      if (pick == null) throw e;
      q = { ...q, [f]: pick };
    }
  }
  throw new Error("조회 조건을 맞추지 못했어요: " + path);
}
async function acct() {
  if (accountSeq) return accountSeq;
  const fixed = cfg().TOSS_ACCOUNT_SEQ;
  if (fixed) return (accountSeq = String(fixed));
  const r = await api("GET", "/api/v1/accounts");
  const list = Array.isArray(r) ? r : r.accounts || r.items || [];
  const a = list.find((x) => /BROKERAGE|위탁|종합/i.test(String(x.accountType || x.type || ""))) || list[0];
  const seq = a && (a.accountSeq ?? a.seq ?? a.id);
  if (seq == null) throw new Error("계좌 번호(accountSeq)를 찾지 못했어요. toss-trade 폴더 .env에 TOSS_ACCOUNT_SEQ=숫자 를 적어 주세요.");
  return (accountSeq = String(seq));
}

// ── 가격·호가 ──
const isKR = (s) => /^\d{6}$/.test(s);
function krTick(p) { return p < 2000 ? 1 : p < 5000 ? 5 : p < 20000 ? 10 : p < 50000 ? 50 : p < 200000 ? 100 : p < 500000 ? 500 : 1000; }
function snap(sym, price, side) {
  if (isKR(sym)) { const t = krTick(price); return side === "BUY" ? Math.floor(price / t) * t : Math.ceil(price / t) * t; }
  const t = price >= 1 ? 0.01 : 0.0001;
  const v = side === "BUY" ? Math.floor(price / t + 1e-9) * t : Math.ceil(price / t - 1e-9) * t;
  return Number(v.toFixed(price >= 1 ? 2 : 4));
}
async function lastPrice(sym) {
  const r = await api("GET", "/api/v1/prices", { query: { symbols: sym } });
  const list = Array.isArray(r) ? r : r.prices || r.items || [r];
  const p = list.find((x) => String(x.symbol || "").toUpperCase() === sym) || list[0] || {};
  const v = Number(p.lastPrice ?? p.price ?? p.closePrice);
  if (!(v > 0)) throw new Error("현재가를 받지 못했어요.");
  return v;
}
let fx = null;
async function usdKrw() {
  if (fx && Date.now() - fx.at < 10 * 60e3) return fx.v;
  const r = await api("GET", "/api/v1/exchange-rate", { query: { baseCurrency: "USD", quoteCurrency: "KRW" } });
  const v = Number(r.rate);
  if (!(v > 0)) throw new Error("환율을 받지 못했어요.");
  fx = { v, at: Date.now() };
  return v;
}

// ── 보유 종목 (평가액은 현재가×수량×환율로 직접 계산) ──
async function holdingsKrw() {
  const r = await api("GET", "/api/v1/holdings", { account: true });
  const rows = listOf(r).map((x) => ({ symbol: symOf(x), qty: qtyOf(x) })).filter((x) => x.symbol && x.qty > 0);
  if (!rows.length) return { bySymbol: {}, total: 0 };
  const pr = await api("GET", "/api/v1/prices", { query: { symbols: rows.map((x) => x.symbol).join(",") } });
  const plist = Array.isArray(pr) ? pr : pr.prices || pr.items || [pr];
  const pm = {}; for (const p of plist) pm[String(p.symbol || "").toUpperCase()] = Number(p.lastPrice ?? p.price ?? p.closePrice);
  const rate = rows.some((x) => !isKR(x.symbol)) ? await usdKrw() : 1;
  const bySymbol = {}; let total = 0;
  for (const x of rows) {
    const px = pm[x.symbol];
    if (!(px > 0)) throw new Error(`보유 종목 ${x.symbol}의 현재가를 못 받아서 한도 계산을 할 수 없어요.`);
    const v = px * x.qty * (isKR(x.symbol) ? 1 : rate);
    bySymbol[x.symbol] = (bySymbol[x.symbol] || 0) + v; total += v;
  }
  return { bySymbol, total };
}
function todayBuys(sym) {
  const b = todayLog().filter((x) => x.type === "placed" && x.side === "BUY");
  return { all: b.reduce((a, x) => a + (x.amountKrw || 0), 0), sym: b.filter((x) => x.symbol === sym).reduce((a, x) => a + (x.amountKrw || 0), 0) };
}
// 매수 한도 검사. 보유 내역을 못 읽으면 안전하게 주문을 막음.
// 오늘 체결된 매수는 보유 평가액과 오늘 매수 합계에 두 번 잡혀서 한도가 조금 더 빡빡해짐(다음 날 풀림).
async function checkBuyCaps(sym, amountKrw, L) {
  let h;
  try { h = await holdingsKrw(); } catch (e) { throw new Error("보유 종목을 읽지 못해 종목당·총 시드 한도를 확인할 수 없어서 주문을 막았어요. (" + e.message + ")"); }
  const tb = todayBuys(sym);
  const symNow = (h.bySymbol[sym] || 0) + tb.sym;
  if (symNow + amountKrw > L.maxPerSymbolKrw) throw new Error(`${sym}은(는) 이미 ${fmtKrw(symNow)}어치라서, 이번 주문 ${fmtKrw(amountKrw)}을 더하면 종목당 한도 ${fmtKrw(L.maxPerSymbolKrw)}을 넘어요.`);
  const allNow = h.total + tb.all;
  if (allNow + amountKrw > L.seedKrw) throw new Error(`보유 평가액과 오늘 매수를 합치면 ${fmtKrw(allNow)}이라서, 이번 주문을 더하면 총 시드 ${fmtKrw(L.seedKrw)}을 넘어요.`);
  return { symbolKrw: Math.round(symNow), investedKrw: Math.round(allNow) };
}

// ── 미리보기 저장소 (메모리, 60초) ──
const previews = new Map();
function cleanPreviews() { const now = Date.now(); for (const [k, v] of previews) if (v.exp < now) previews.delete(k); }

const fmtKrw = (v) => Math.round(v).toLocaleString("ko-KR") + "원";
async function preview(a) {
  const L = LIMITS();
  const st = stopState();
  if (st.stopped) throw new Error("매매 정지 상태예요. 정지를 풀어야 주문할 수 있어요.");
  const sym = String(a.symbol || "").toUpperCase();
  if (!/^[A-Z0-9.\-]{1,12}$/.test(sym)) throw new Error("종목 코드 형식이 이상해요.");
  if (!allowed().has(sym)) throw new Error(`${sym}은(는) 주문 허용 종목이 아니에요.`);
  const side = a.side === "SELL" ? "SELL" : a.side === "BUY" ? "BUY" : null;
  if (!side) throw new Error("side는 BUY 또는 SELL이어야 해요.");
  const qty = Number(a.quantity);
  if (!Number.isInteger(qty) || qty < 1 || qty > 100000) throw new Error("수량은 1 이상의 정수여야 해요.");
  const want = Number(a.price);
  if (!(want > 0)) throw new Error("지정가(price)를 넣어 주세요. 시장가 주문은 막아 두었어요.");
  const now = await lastPrice(sym);
  const price = snap(sym, want, side);
  const gap = (price / now - 1) * 100;
  if (Math.abs(gap) > L.priceBandPct) throw new Error(`주문가 ${price}가 현재가 ${now}에서 ${gap.toFixed(2)}% 떨어져 있어요. 허용 범위는 ±${L.priceBandPct}%예요.`);
  const rate = isKR(sym) ? 1 : await usdKrw();
  const amountKrw = price * qty * rate;
  if (amountKrw > L.maxOrderKrw) throw new Error(`이번 주문 ${fmtKrw(amountKrw)}이 1회 한도 ${fmtKrw(L.maxOrderKrw)}을 넘어요.`);
  const used = usedToday();
  if (side === "BUY" && used.amountKrw + amountKrw > L.maxDailyKrw) throw new Error(`오늘 주문 합계가 하루 한도 ${fmtKrw(L.maxDailyKrw)}을 넘어요 (이미 ${fmtKrw(used.amountKrw)}).`);
  if (used.orders >= L.maxDailyOrders) throw new Error(`오늘 주문 횟수 한도(${L.maxDailyOrders}번)를 다 썼어요.`);
  const caps = side === "BUY" ? await checkBuyCaps(sym, amountKrw, L) : null;
  if (side === "SELL") {
    try {
      const s = await api("GET", "/api/v1/sellable-quantity", { query: { symbol: sym }, account: true });
      const can = Number(s.sellableQuantity ?? s.quantity ?? s.sellable ?? s.orderableQuantity);
      if (can >= 0 && qty > can) throw new Error(`팔 수 있는 수량은 ${can}주예요.`);
    } catch (e) { if (/팔 수 있는/.test(e.message)) throw e; }
  }
  cleanPreviews();
  const id = "p" + randomUUID().replace(/-/g, "").slice(0, 20);
  const p = { id, symbol: sym, side, quantity: qty, price, current: now, gapPct: +gap.toFixed(2), currency: isKR(sym) ? "KRW" : "USD", fx: isKR(sym) ? null : rate, amountKrw: Math.round(amountKrw), reason: String(a.reason || "").slice(0, 200), exp: Date.now() + L.previewSec * 1000 };
  previews.set(id, p);
  writeLog({ type: "preview", ...p });
  return { previewId: id, ...p, expiresInSec: L.previewSec, limits: L, usedToday: used, caps,
    summary: `${sym} ${qty}주 ${side === "BUY" ? "매수" : "매도"} 지정가 ${price}${isKR(sym) ? "원" : "달러"} (약 ${fmtKrw(amountKrw)}) · 현재가 대비 ${gap >= 0 ? "+" : ""}${gap.toFixed(2)}%` };
}
async function place(a) {
  const id = String(a.previewId || "");
  cleanPreviews();
  const p = previews.get(id);
  if (!p) throw new Error("미리보기가 없거나 시간이 지났어요. 다시 미리보기 해 주세요.");
  previews.delete(id); // 한 번만 쓸 수 있음
  if (stopState().stopped) throw new Error("매매 정지 상태예요.");
  const L = LIMITS(), used = usedToday();
  if (p.amountKrw > L.maxOrderKrw) throw new Error("1회 한도를 넘어요.");
  if (p.side === "BUY" && used.amountKrw + p.amountKrw > L.maxDailyKrw) throw new Error("하루 한도를 넘어요.");
  if (used.orders >= L.maxDailyOrders) throw new Error("오늘 주문 횟수 한도를 다 썼어요.");
  if (p.side === "BUY") await checkBuyCaps(p.symbol, p.amountKrw, L);
  const body = { symbol: p.symbol, side: p.side, orderType: "LIMIT", timeInForce: "DAY", quantity: String(p.quantity), price: String(p.price), clientOrderId: id };
  try {
    const r = await api("POST", "/api/v1/orders", { body, account: true });
    const orderId = r.orderId ?? r.id ?? (r.order && r.order.orderId);
    writeLog({ type: "placed", previewId: id, orderId, symbol: p.symbol, side: p.side, quantity: p.quantity, price: p.price, amountKrw: p.amountKrw, response: r });
    return { ok: true, orderId, symbol: p.symbol, side: p.side, quantity: p.quantity, price: p.price, amountKrw: p.amountKrw, response: r };
  } catch (e) {
    writeLog({ type: "rejected", previewId: id, symbol: p.symbol, side: p.side, quantity: p.quantity, price: p.price, error: e.message, code: e.code });
    throw e;
  }
}

const TOOLS = [
  { name: "toss_trade_status", description: "매매 상태: 한도, 오늘 쓴 금액·횟수, 정지 여부, 매수 가능 금액, 보유 종목.", inputSchema: { type: "object", properties: {} }, annotations: { title: "매매 상태", readOnlyHint: true, openWorldHint: true } },
  { name: "toss_order_preview", description: "주문 검사·미리보기(주문은 안 나감). 지정가만. 통과하면 previewId(60초 유효)를 줌.", inputSchema: { type: "object", properties: { symbol: { type: "string" }, side: { type: "string", enum: ["BUY", "SELL"] }, quantity: { type: "integer", minimum: 1 }, price: { type: "number", exclusiveMinimum: 0 }, reason: { type: "string" } }, required: ["symbol", "side", "quantity", "price"] }, annotations: { title: "주문 미리보기", readOnlyHint: true, openWorldHint: true } },
  { name: "toss_order_place", description: "미리보기 번호로 실제 주문을 넣음. 사람이 확인 버튼을 눌렀을 때만 호출할 것.", inputSchema: { type: "object", properties: { previewId: { type: "string" } }, required: ["previewId"] }, annotations: { title: "실제 주문", readOnlyHint: false, destructiveHint: true, openWorldHint: true } },
  { name: "toss_orders", description: "오늘 주문 목록(토스) + 이 PC 주문 기록.", inputSchema: { type: "object", properties: {} }, annotations: { title: "주문 목록", readOnlyHint: true, openWorldHint: true } },
  { name: "toss_order_cancel", description: "대기 중인 주문 취소(정지 상태에서도 가능).", inputSchema: { type: "object", properties: { orderId: { type: "string" } }, required: ["orderId"] }, annotations: { title: "주문 취소", readOnlyHint: false, destructiveHint: true, openWorldHint: true } },
  { name: "toss_trading_switch", description: "매매 정지(on=false) 또는 다시 켜기(on=true).", inputSchema: { type: "object", properties: { on: { type: "boolean" }, reason: { type: "string" } }, required: ["on"] }, annotations: { title: "매매 정지 스위치", readOnlyHint: false, openWorldHint: false } },
];

async function callTool(name, a = {}) {
  if (name === "toss_trade_status") {
    const out = { limits: LIMITS(), usedToday: usedToday(), stop: stopState(), day: kstDay(), allowedSymbols: [...allowed()] };
    try { out.buyingPower = await getAdaptive("/api/v1/buying-power", {}, { account: true }); } catch (e) { out.buyingPowerError = e.message; }
    try { out.holdings = await api("GET", "/api/v1/holdings", { account: true }); } catch (e) { out.holdingsError = e.message; }
    try { const h = await holdingsKrw(), tb = todayBuys(""); out.exposure = { bySymbolKrw: Object.fromEntries(Object.entries(h.bySymbol).map(([k, v]) => [k, Math.round(v)])), holdingsKrw: Math.round(h.total), todayBuysKrw: tb.all, seedLeftKrw: Math.max(0, Math.round(LIMITS().seedKrw - h.total - tb.all)) }; } catch (e) { out.exposureError = e.message; }
    return out;
  }
  if (name === "toss_order_preview") return preview(a);
  if (name === "toss_order_place") return place(a);
  if (name === "toss_orders") {
    const out = { local: todayLog().filter((x) => x.type !== "preview").slice(-30) };
    try { out.orders = await getAdaptive("/api/v1/orders", {}, { account: true }); } catch (e) { out.ordersError = e.message; }
    return out;
  }
  if (name === "toss_order_cancel") {
    const id = String(a.orderId || "");
    if (!/^[A-Za-z0-9\-_]{1,64}$/.test(id)) throw new Error("주문 번호 형식이 이상해요.");
    const r = await api("POST", `/api/v1/orders/${id}/cancel`, { body: {}, account: true });
    writeLog({ type: "cancel", orderId: id, response: r });
    return { ok: true, orderId: id, response: r };
  }
  if (name === "toss_trading_switch") {
    if (a.on === false) { writeFileSync(STOP_FILE, JSON.stringify({ at: new Date().toISOString(), reason: String(a.reason || "").slice(0, 200) })); writeLog({ type: "stop", reason: a.reason || "" }); }
    else if (a.on === true) { if (existsSync(STOP_FILE)) unlinkSync(STOP_FILE); writeLog({ type: "resume" }); }
    else throw new Error("on은 true 또는 false여야 해요.");
    return { stop: stopState() };
  }
  throw new Error("없는 도구: " + name);
}

// ── 자가 점검: node server.mjs --selftest (주문은 넣지 않음) ──
if (process.argv.includes("--selftest")) {
  try {
    const L = LIMITS();
    console.log(`한도: 총 시드 ${fmtKrw(L.seedKrw)} · 종목당 ${fmtKrw(L.maxPerSymbolKrw)} · 1회 ${fmtKrw(L.maxOrderKrw)} · 하루 ${fmtKrw(L.maxDailyKrw)} · ${L.maxDailyOrders}번 · 현재가 ±${L.priceBandPct}%`);
    console.log(`계좌 번호(accountSeq): ${await acct()}`);
    let ok = true;
    try { const h = await api("GET", "/api/v1/holdings", { account: true }); console.log("보유 종목 응답:", JSON.stringify(h).slice(0, 300)); }
    catch (e) { ok = false; console.log("보유 종목 조회 실패: " + e.message); }
    try { const bp = await getAdaptive("/api/v1/buying-power", {}, { account: true }); console.log("매수 가능 금액 응답:", JSON.stringify(bp).slice(0, 300)); }
    catch (e) { console.log("매수 가능 금액 조회 실패(주문에는 지장 없음): " + e.message); }
    try { const o = await getAdaptive("/api/v1/orders", {}, { account: true }); console.log("주문 목록 응답:", JSON.stringify(o).slice(0, 200)); }
    catch (e) { console.log("주문 목록 조회 실패(주문에는 지장 없음): " + e.message); }
    console.log(ok ? "연결 성공! (주문은 넣지 않았어요)" : "보유 종목을 못 읽어서 매수 한도 검사가 안 돼요. 이 화면을 Claude에게 보내 주세요.");
    process.exit(ok ? 0 : 1);
  } catch (e) { console.log("연결 실패: " + e.message); process.exit(1); }
}

// ── MCP (JSON-RPC 2.0, 줄 단위 stdio) ──
const send = (msg) => process.stdout.write(JSON.stringify(msg) + "\n");
async function handle(req) {
  const { id, method, params } = req;
  if (method === "initialize") return send({ jsonrpc: "2.0", id, result: { protocolVersion: (params && params.protocolVersion) || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "toss-trade", version: VERSION }, instructions: "토스증권 반자동 주문. 반드시 toss_order_preview 후, 사람이 확인했을 때만 toss_order_place." } });
  if (method === "ping") return send({ jsonrpc: "2.0", id, result: {} });
  if (method === "tools/list") return send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
  if (method === "tools/call") {
    try {
      const out = await callTool(params && params.name, (params && params.arguments) || {});
      return send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: out } });
    } catch (e) {
      log("오류:", e.message);
      return send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: e.message }], structuredContent: { error: e.message, code: e.code || null }, isError: true } });
    }
  }
  if (id !== undefined) send({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found: " + method } });
}
let buf = "", pending = 0, ended = false;
process.stdin.setEncoding("utf8");
process.stdin.on("data", (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!line) continue;
    let req; try { req = JSON.parse(line); } catch { continue; }
    pending++;
    handle(req).catch((e) => log("처리 실패:", e.message)).finally(() => { pending--; if (ended && !pending) process.exit(0); });
  }
});
process.stdin.on("end", () => { ended = true; if (!pending) process.exit(0); });
log(`시작 (v${VERSION})${CID ? "" : " · 경고: toss-quotes/.env에 키가 없어요"}`);
