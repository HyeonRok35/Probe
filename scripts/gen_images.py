#!/usr/bin/env python3
"""Probe 07:41 뉴스 다이 사진을 Gemini 나노바나나 Pro(gemini-3-pro-image-preview)로 만드는 스크립트.

사용: python3 -I gen_images.py screen-YYYY-MM-DD.json [--all]
- 뉴스마다 imgPrompt(영어 한두 문장, 장면 묘사)를 넣어 두면 그걸 씀. 없으면 tag·title로 자동 문장.
- 파일 이름 gen/<id>-<제목 해시 6자>.jpg. 같은 뉴스(제목 그대로)면 어제 사진을 다시 씀(크레딧 절약).
  --all 이면 오늘 날짜를 해시에 섞어 모든 뉴스 사진을 새로 만듦.
- 만든 뒤 JSON의 각 뉴스 img를 "gen/..." 으로 채워 저장. 화면 출력 마지막 줄: NEW <개수> / REUSE <개수> / FAIL <개수>.
- 실패한 뉴스는 img를 비워 두어 페이지가 기존 위키미디어 사진(tag)을 씀.
키는 /mnt/project-files/double-check/.gemini-key (절대 출력하지 않음).
"""
import json, os, sys, ssl, base64, hashlib, io, datetime, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
GEN = os.path.join(HERE, "gen")
MODEL = "gemini-3-pro-image-preview"
KEY = open("/mnt/project-files/double-check/.gemini-key").read().strip()
CA = os.path.expanduser("~/.ccr/ca-bundle.crt")
CTX = ssl.create_default_context(cafile=CA) if os.path.exists(CA) else ssl.create_default_context()

STYLE = ("Cinematic editorial photograph for a semiconductor news site, 16:9, dramatic but realistic lighting, "
         "shallow depth of field, rich color. Absolutely no text, letters, numbers, logos, brand marks, "
         "watermarks, or recognizable real people's faces.")
SCENE = {
    "NVDA": "a rack of glowing AI GPU servers in a dark data center", "AMD": "close-up of a large AI accelerator chip package on a circuit board",
    "MU": "stacked HBM memory dies and DRAM modules on a lab bench", "DRAM": "stacked high-bandwidth memory dies with through-silicon vias",
    "SAMSUNG": "a vast Korean semiconductor fab at dusk", "TSMC": "an EUV lithography tool inside a foundry cleanroom",
    "FED": "a central bank building and rising interest-rate mood, abstract financial charts reflected on glass",
    "MARKET": "a trading floor with glowing stock tickers, blurred", "KOSPI": "Seoul financial district at night with market screens",
    "EXPORT": "container ships and cargo cranes at Busan port", "WAFER": "a silicon wafer under cleanroom light",
    "NAND": "3D NAND flash layers visualized as a glowing stacked structure", "POSTECH": "a university semiconductor research lab",
}

def prompt_for(n):
    p = n.get("imgPrompt") or f"Scene: {SCENE.get(str(n.get('tag','')).upper(), SCENE['WAFER'])}. News context: {n['title']}"
    return f"{p}\n\n{STYLE}"

def gen(n, path):
    body = {"contents": [{"parts": [{"text": prompt_for(n)}]}],
            "generationConfig": {"responseModalities": ["IMAGE"], "imageConfig": {"aspectRatio": "16:9"}}}
    req = urllib.request.Request(f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent",
                                 data=json.dumps(body).encode(), headers={"Content-Type": "application/json", "x-goog-api-key": KEY})
    r = json.load(urllib.request.urlopen(req, timeout=150, context=CTX))
    for p in r["candidates"][0]["content"]["parts"]:
        if "inlineData" in p:
            im = Image.open(io.BytesIO(base64.b64decode(p["inlineData"]["data"]))).convert("RGB")
            im.thumbnail((1200, 1200))
            im.save(path, "JPEG", quality=82)
            return
    raise RuntimeError("no image in response")

def main():
    src = sys.argv[1]; every = "--all" in sys.argv
    d = json.load(open(src, encoding="utf8"))
    os.makedirs(GEN, exist_ok=True)
    salt = datetime.date.today().isoformat() if every else ""
    todo, reuse = [], 0
    for n in d["news"]:
        h = hashlib.sha1((n["title"] + (n.get("imgPrompt") or "") + salt).encode()).hexdigest()[:6]
        rel = f"gen/{n['id']}-{h}.jpg"; path = os.path.join(HERE, rel)
        if os.path.exists(path): n["img"] = rel; reuse += 1
        else: todo.append((n, rel, path))
    fail = 0
    def run(t):
        n, rel, path = t
        try: gen(n, path); return n, rel, None
        except urllib.error.HTTPError as e: return n, rel, f"HTTP {e.code}"
        except Exception as e: return n, rel, type(e).__name__
    with ThreadPoolExecutor(4) as ex:
        for n, rel, err in ex.map(run, todo):
            if err: n["img"] = ""; fail += 1; print("FAIL", n["id"], err)
            else: n["img"] = rel; print("NEW", rel)
    json.dump(d, open(src, "w", encoding="utf8"), ensure_ascii=False, indent=1)
    print(f"NEW {len(todo) - fail} / REUSE {reuse} / FAIL {fail}")

main()
