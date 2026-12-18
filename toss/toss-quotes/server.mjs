#!/usr/bin/env node
// toss-quotes: 토스증권 Open API "시세 전용" MCP 서버
// - 현재가 / 일봉·1분봉 / 원·달러 환율만 읽습니다. 주문·계좌·잔고 API는 코드에 아예 없습니다.
// - 키는 같은 폴더의 .env 에만 둡니다 (TOSS_CLIENT_ID, TOSS_CLIENT_SECRET).
// - 외부 패키지 없이 Node 18+ 만 있으면 돕니다.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
const BASE = process.env.TOSS_BASE || "https://openapi.tossinvest.com";
const VERSION = "1.1.0";

function loadEnv() {
  const p = join(DIR, ".env"), env = {};
  if (existsSync(p)) for (const ln of readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = ln.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return env;
}
const env = loadEnv();
const CID = process.env.TOSS_CLIENT_ID || env.TOSS_CLIENT_ID;
const CSEC = process.env.TOSS_CLIENT_SECRET || env.TOSS_CLIENT_SECRET;
const TOKEN_FILE = join(DIR, ".token.json");
const log = (...a) => process.stderr.write("[toss-quotes] " + a.join(" ") + "\n");

// 토스증권은 클라이언트당 토큰이 하나만 유효해서, 받은 토큰을 파일에 두고 재사용합니다.
let tok = null;
try { tok = JSON.parse(readFileSync(TOKEN_FILE, "utf8")); } catch {}
let tokP = null;
// 주문 프로그램(toss-trade)과 같은 토큰 파일을 같이 씁니다. 401이 나면 먼저 파일에 더 새 토큰이 있는지 봅니다.
function reloadTok(used) {
  try { const t = JSON.parse(readFileSync(TOKEN_FILE, "utf8")); if (t && t.v && t.v !== used && t.exp > Date.now() + 60e3) { tok = t; return true; } } catch {}
  return false;
}
async function token(force = false) {
  if (force && tok && reloadTok(tok.v)) return tok.v;
  if (!force && tok && tok.exp > Date.now() + 60e3) return tok.v;
  if (tokP) return tokP;
  tokP = (async () => {
    if (!CID || !CSEC) throw new Error(".env 파일에 TOSS_CLIENT_ID / TOSS_CLIENT_SECRET 이 없어요.");
    const r = await fetch(BASE + "/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: CID, client_secret: CSEC }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) {
      const why = j.error_description || j.error || (j.error && j.error.message) || "";
      throw new Error(`토큰 발급 실패 (HTTP ${r.status}) ${why}`.trim() + (/IP/i.test(why) ? " → 토스증권 WTS 설정 > Open API > 허용 IP에 이 컴퓨터의 공인 IP를 등록해 주세요." : ""));
    }
    tok = { v: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
    try { writeFileSync(TOKEN_FILE, JSON.stringify(tok)); } catch {}
    return tok.v;
  })();
  try { return await tokP; } finally { tokP = null; }
}

// 읽기 전용 경로만 허용 (GET)
const ALLOWED = new Set(["/api/v1/prices", "/api/v1/candles", "/api/v1/exchange-rate", "/api/v1/stocks"]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(path, params) {
  if (!ALLOWED.has(path)) throw new Error("허용되지 않은 경로: " + path);
  const u = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) if (v != null && v !== "") u.searchParams.set(k, String(v));
  let renewed = false;
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(u, { headers: { Authorization: "Bearer " + (await token()), Accept: "application/json" } });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && !renewed) { renewed = true; await token(true); continue; }
    if (r.status === 429) { await sleep(Math.min(5000, (+r.headers.get("retry-after") || 1) * 1000) + Math.random() * 300); continue; }
    if (!r.ok) {
      const e = new Error(`${(j.error && j.error.message) || "요청 실패"} (HTTP ${r.status}${j.error && j.error.code ? ", " + j.error.code : ""})`);
      e.status = r.status; e.code = j.error && j.error.code;
      throw e;
    }
    return j;
  }
  throw new Error("요청이 너무 많아요. 잠시 뒤 다시 시도해 주세요.");
}
const SYM = /^[A-Za-z0-9.\-]{1,20}$/;
const sym = (s) => { if (typeof s !== "string" || !SYM.test(s)) throw new Error("종목 코드 형식이 이상해요: " + s); return s; };

const TOOLS = [
  {
    name: "toss_prices",
    description: "토스증권 현재가. 국내는 6자리 코드(예: 005930), 미국은 티커(예: NVDA). 최대 200개.",
    inputSchema: { type: "object", properties: { symbols: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 200 } }, required: ["symbols"] },
    annotations: { title: "현재가", readOnlyHint: true, openWorldHint: true },
  },
  {
    name: "toss_candles",
    description: "토스증권 봉 데이터(시가·고가·저가·종가·거래량). interval은 1m(1분봉) 또는 1d(일봉). 최신순, count 최대 200, before로 이전 페이지.",
    inputSchema: { type: "object", properties: { symbol: { type: "string" }, interval: { type: "string", enum: ["1m", "1d"] }, count: { type: "integer", minimum: 1, maximum: 200 }, before: { type: "string" }, adjusted: { type: "boolean" } }, required: ["symbol", "interval"] },
    annotations: { title: "봉 데이터", readOnlyHint: true, openWorldHint: true },
  },
  {
    name: "toss_exchange_rate",
    description: "토스증권 참고 환율 (기본 USD→KRW, 1분마다 갱신).",
    inputSchema: { type: "object", properties: { baseCurrency: { type: "string", enum: ["USD", "KRW"] }, quoteCurrency: { type: "string", enum: ["USD", "KRW"] } } },
    annotations: { title: "환율", readOnlyHint: true, openWorldHint: true },
  },
];

let candleParam = null; // "symbol" 또는 "symbols" (문서에 이름이 확실히 안 나와서 처음 한 번 확인)
async function callTool(name, a = {}) {
  if (name === "toss_prices") {
    const list = (a.symbols || []).map(sym);
    if (!list.length) throw new Error("symbols가 비어 있어요.");
    return get("/api/v1/prices", { symbols: list.join(",") });
  }
  if (name === "toss_candles") {
    const s = sym(a.symbol), interval = a.interval === "1m" ? "1m" : "1d";
    const count = Math.max(1, Math.min(200, a.count | 0 || 100));
    const base = { interval, count, before: a.before, adjusted: a.adjusted };
    if (candleParam) return get("/api/v1/candles", { ...base, [candleParam]: s });
    try { const j = await get("/api/v1/candles", { ...base, symbol: s }); candleParam = "symbol"; return j; }
    catch (e) { if (e.status !== 400) throw e; const j = await get("/api/v1/candles", { ...base, symbols: s }); candleParam = "symbols"; return j; }
  }
  if (name === "toss_exchange_rate") {
    return get("/api/v1/exchange-rate", { baseCurrency: a.baseCurrency || "USD", quoteCurrency: a.quoteCurrency || "KRW" });
  }
  throw new Error("없는 도구: " + name);
}

// ── 자가 점검: node server.mjs --selftest ──
if (process.argv.includes("--selftest")) {
  try {
    const fx = await callTool("toss_exchange_rate", {});
    const r = fx.result || fx;
    console.log(`연결 성공! 1달러 = ${r.rate}원 (토스증권 참고 환율)`);
    const c = await callTool("toss_candles", { symbol: "005930", interval: "1d", count: 2 });
    const k = ((c.result || c).candles || [])[0];
    if (k) console.log(`삼성전자 최근 일봉: 종가 ${k.closePrice}원, 거래량 ${k.volume}`);
    process.exit(0);
  } catch (e) { console.log("연결 실패: " + e.message); process.exit(1); }
}

// ── MCP (JSON-RPC 2.0, 줄 단위 stdio) ──
const send = (msg) => process.stdout.write(JSON.stringify(msg) + "\n");
async function handle(req) {
  const { id, method, params } = req;
  if (method === "initialize") return send({ jsonrpc: "2.0", id, result: { protocolVersion: (params && params.protocolVersion) || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "toss-quotes", version: VERSION }, instructions: "토스증권 시세 전용(읽기만). 주문 기능 없음." } });
  if (method === "ping") return send({ jsonrpc: "2.0", id, result: {} });
  if (method === "tools/list") return send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
  if (method === "tools/call") {
    try {
      const out = await callTool(params && params.name, (params && params.arguments) || {});
      return send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: out } });
    } catch (e) {
      log("오류:", e.message);
      return send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: e.message }], isError: true } });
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
log(`시작 (v${VERSION})${CID ? "" : " · 경고: .env에 키가 없어요"}`);
