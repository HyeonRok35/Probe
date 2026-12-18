#!/usr/bin/env python3
"""제미나이 더블체크: Claude가 찾은 정보를 Gemini가 원문 출처를 직접 읽고 다시 확인한다.

사용법:
  python3 /mnt/project-files/double-check/gemini_check.py claims.json
  python3 /mnt/project-files/double-check/gemini_check.py claims.json --json   # 기계용 출력

claims.json 형식 (항목마다 주장 1개 + 출처 URL):
  [
    {"claim": "삼성전자가 11/14에 HBM4 양산을 발표했다", "source": "https://..."},
    {"claim": "OO 공모전 마감은 12/5", "source": "https://..."}
  ]

판정: PASS(통과) / MISMATCH(불일치) / UNVERIFIABLE(확인 불가)
마지막 줄에 '더블체크(Gemini): 통과 N · 불일치 N · 확인불가 N' 요약을 찍는다.
Gemini 호출 자체가 실패하면 종료 코드 2와 함께 '더블체크 실패: 이유'를 찍는다.
키는 같은 폴더의 .gemini-key 파일에서 읽는다(절대 화면에 출력하지 않음).
"""
import json, os, re, ssl, sys, time, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor, wait

HERE = os.path.dirname(os.path.abspath(__file__))
KEY_FILE = os.path.join(HERE, ".gemini-key")
DEFAULT_MODELS = ["gemini-2.5-flash", "gemini-flash-latest"]
CHUNK = 4          # 묶음당 주장 수 (작을수록 빠름)
DEADLINE = 100     # 전체 제한 시간(초). Bash 기본 2분 안에 끝나도록. --deadline=초 로 변경
WORKERS = 6        # 묶음을 동시에 보내는 수
LABEL = {"PASS": "통과", "MISMATCH": "불일치", "UNVERIFIABLE": "확인불가"}

PROMPT = """You are an independent fact-checker. Another AI gathered the claims below.
For EACH claim, open its source URL yourself (use the URL context tool) and judge the claim
ONLY against what the source actually says. You may use Google Search to confirm, but the
source page is primary. Check numbers, dates, names, deadlines, and direction (up/down) exactly.

Verdicts:
- PASS: the source clearly supports the claim (all key details match).
- MISMATCH: the source contradicts the claim or a key detail differs (say what the source says).
- UNVERIFIABLE: neither the source nor a search could confirm or refute the claim.
If the source URL cannot be opened (paywall, block), use Google Search to find the same article or
equally reliable reporting of the same fact; judge from that and start the reason with "(검색으로 확인)".

Reply with ONLY a JSON array, no prose, one object per claim in the same order:
[{{"id": 1, "verdict": "PASS|MISMATCH|UNVERIFIABLE", "reason": "<short, in Korean>", "evidence": "<short quote from the source or empty>"}}]

Claims:
{claims}
"""


def ssl_ctx():
    for c in (os.environ.get("SSL_CERT_FILE"), os.environ.get("REQUESTS_CA_BUNDLE"), "/root/.ccr/ca-bundle.crt"):
        if c and os.path.exists(c):
            return ssl.create_default_context(cafile=c)
    return ssl.create_default_context()


def load_key():
    k = os.environ.get("GEMINI_API_KEY")
    if not k and os.path.exists(KEY_FILE):
        k = open(KEY_FILE, encoding="utf-8").read()
    k = (k or "").strip()
    if not k:
        raise RuntimeError("키 파일이 없습니다 (" + KEY_FILE + ")")
    return k


def call_gemini(model, key, text, timeout=90):
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    body = {
        "contents": [{"parts": [{"text": text}]}],
        "tools": [{"url_context": {}}, {"google_search": {}}],
        "generationConfig": {"temperature": 0, "thinkingConfig": {"thinkingBudget": 1024}},
    }
    req = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json", "x-goog-api-key": key})
    try:
        with urllib.request.urlopen(req, timeout=max(5, timeout), context=ssl_ctx()) as r:
            d = json.load(r)
    except urllib.error.HTTPError as e:
        try:
            msg = json.load(e).get("error", {}).get("message", "")
        except Exception:
            msg = ""
        raise RuntimeError(f"HTTP {e.code} {msg.strip()[:200]}")
    cand = (d.get("candidates") or [{}])[0]
    return "".join(p.get("text", "") for p in cand.get("content", {}).get("parts", []))


def parse(text, n):
    m = re.search(r"\[.*\]", text, re.S)
    if not m:
        raise RuntimeError("Gemini 응답에서 JSON을 찾지 못함")
    arr = json.loads(m.group(0))
    out = []
    for i in range(n):
        it = next((a for a in arr if a.get("id") == i + 1), arr[i] if i < len(arr) else {})
        v = str(it.get("verdict", "UNVERIFIABLE")).upper()
        out.append({"verdict": v if v in LABEL else "UNVERIFIABLE",
                    "reason": it.get("reason", ""), "evidence": it.get("evidence", "")})
    return out


def _chunk(part, models, key, end):
    listing = "\n".join(f'{i+1}. CLAIM: {c["claim"]}\n   SOURCE: {c.get("source", "")}' for i, c in enumerate(part))
    err = None
    for model in models:
        left = end - time.time()
        if left < 10:
            break
        try:
            return parse(call_gemini(model, key, PROMPT.format(claims=listing), timeout=left - 2), len(part)), None
        except Exception as e:
            err = f"{model}: {e}"
    return None, err or "시간 초과"


def check(claims, models, deadline=DEADLINE):
    key = load_key()
    end = time.time() + deadline
    parts = [claims[s:s + CHUNK] for s in range(0, len(claims), CHUNK)]
    ex = ThreadPoolExecutor(max_workers=WORKERS)
    futs = [ex.submit(_chunk, p, models, key, end) for p in parts]
    wait(futs, timeout=deadline + 5)
    ex.shutdown(wait=False, cancel_futures=True)
    results, errs = [], []
    for p, f in zip(parts, futs):
        got, err = f.result() if f.done() else (None, "시간 초과")
        if got is None:
            errs.append(err)
            got = [{"verdict": "UNVERIFIABLE", "reason": f"제미나이 확인 실패({(err or '')[:80]})", "evidence": ""}] * len(p)
        results += got
    if len(errs) == len(parts):
        raise RuntimeError(errs[0])
    return results


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    as_json = "--json" in sys.argv
    models = DEFAULT_MODELS
    deadline = DEADLINE
    for a in sys.argv[1:]:
        if a.startswith("--model="):
            models = [a.split("=", 1)[1]]
        if a.startswith("--deadline="):
            deadline = float(a.split("=", 1)[1])
    if not args:
        print(__doc__); sys.exit(1)
    claims = json.load(open(args[0], encoding="utf-8"))
    try:
        res = check(claims, models, deadline)
    except Exception as e:
        print(f"더블체크 실패: {e}")
        sys.exit(2)
    tally = {k: sum(r["verdict"] == k for r in res) for k in LABEL}
    summary = f'더블체크(Gemini): 통과 {tally["PASS"]} · 불일치 {tally["MISMATCH"]} · 확인불가 {tally["UNVERIFIABLE"]}'
    if as_json:
        print(json.dumps({"items": [dict(c, **r) for c, r in zip(claims, res)], "summary": summary}, ensure_ascii=False, indent=1))
        return
    icon = {"PASS": "✅", "MISMATCH": "❌", "UNVERIFIABLE": "❔"}
    for i, (c, r) in enumerate(zip(claims, res), 1):
        print(f'{icon[r["verdict"]]} {i}. [{LABEL[r["verdict"]]}] {c["claim"]}')
        if r["verdict"] != "PASS" or r["reason"]:
            print(f'    └ {r["reason"]}' + (f' (원문: "{r["evidence"]}")' if r["evidence"] else ""))
    print(summary)


if __name__ == "__main__":
    try:
        main()
    except SystemExit as e:
        sys.stdout.flush(); os._exit(e.code if isinstance(e.code, int) else 1)
    sys.stdout.flush()
    os._exit(0)  # 시간 초과로 남은 요청 스레드를 기다리지 않고 바로 끝냄
