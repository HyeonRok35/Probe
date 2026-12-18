#!/usr/bin/env python3
"""뉴스마다 Claude가 고른 위키미디어 공용 사진을 받아 Gemini로 검사한 뒤 화면 JSON에 넣는 스크립트.
사용: python3 -I wiki_photos.py screen-YYYY-MM-DD.json
JSON의 뉴스 항목에 "wiki": {"file": "File: 뒤의 파일 이름(밑줄)", "what": "사진에 보이는 것(한국어)"} 를 먼저 적어 둘 것.
- wm/<id>-<해시>.jpg 로 저장(가로 960px, 안 되면 500px), Gemini가 내용·라이선스 검사.
- PASS면 n.img = "wm/..." , n.photo = {by, lic, page, what}. 실패면 img를 비우고(태그 기본 사진) 이유 출력.
- 위키미디어는 요청이 많으면 429를 주니 한 장씩 천천히 받음.
"""
import sys, os, json, re, time, hashlib, urllib.parse, urllib.request, ssl, importlib.util
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
W = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(W, 'wm'); os.makedirs(OUT, exist_ok=True)
spec = importlib.util.spec_from_file_location("gc", "/mnt/project-files/double-check/gemini_check.py"); gc = importlib.util.module_from_spec(spec); spec.loader.exec_module(gc)
ctx = ssl.create_default_context(cafile=os.path.expanduser('~/.ccr/ca-bundle.crt'))
UA = {'User-Agent': 'ProbeBriefBot/1.0 (personal study page)'}
def urls(fn):
    h = hashlib.md5(fn.encode()).hexdigest(); q = urllib.parse.quote(fn)
    return (f"https://commons.wikimedia.org/wiki/File:{q}", f"https://upload.wikimedia.org/wikipedia/commons/thumb/{h[0]}/{h[:2]}/{q}/{{W}}px-{q}", f"https://upload.wikimedia.org/wikipedia/commons/{h[0]}/{h[:2]}/{q}")
def fetch(fn):
    page, thumb, full = urls(fn)
    for u in [thumb.replace("{W}", s) for s in ("960", "1280", "500")] + [full]:
        for _ in range(2):
            try:
                b = urllib.request.urlopen(urllib.request.Request(u, headers=UA), context=ctx, timeout=40).read(); return b
            except Exception as e:
                last = e; time.sleep(6)
    raise last
P = """You are reviewing a photo another AI chose for a Korean news page about semiconductors.
Open the Wikimedia Commons file page and the image URL with the URL context tool.
File page: {page}
Image: {img}
Claimed subject: {desc}
Will be used for this news: {use}
Answer: (1) Does the photo really show the claimed subject? (2) Is it a reasonable, non-misleading illustration for that news? (3) Is the license free to reuse (public domain or Creative Commons) per the file page, and who is the author/license?
Reply ONLY JSON: {{"verdict":"PASS|FAIL|UNVERIFIABLE","license":"<license>","author":"<author>","reason":"<short Korean>"}}"""
def check(n):
    fn = n['wiki']['file']; page, _, full = urls(fn); key = gc.load_key()
    for m in ["gemini-2.5-flash", "gemini-flash-latest"]:
        try:
            t = gc.call_gemini(m, key, P.format(page=page, img=full, desc=n['wiki']['what'], use=n['title']), timeout=80)
            return json.loads(re.search(r"\{.*\}", t, re.S).group(0))
        except Exception as e: err = str(e)
    return {"verdict": "UNVERIFIABLE", "reason": "제미나이 실패 " + err[:80]}
p = sys.argv[1]; d = json.load(open(p, encoding='utf8'))
todo = [n for n in d['news'] if n.get('wiki', {}).get('file')]
with ThreadPoolExecutor(7) as ex: verdicts = list(ex.map(check, todo))
ok = fail = 0
for n, v in zip(todo, verdicts):
    fn = n['wiki']['file']; name = f"wm/{n['id']}-{hashlib.md5(fn.encode()).hexdigest()[:6]}.jpg"
    if v.get('verdict') != 'PASS':
        print('FAIL', n['id'], fn, v.get('reason', '')); n['img'] = ''; n.pop('photo', None); fail += 1; continue
    dst = os.path.join(W, name)
    if not os.path.exists(dst):
        try:
            b = fetch(fn); open(dst + '.tmp', 'wb').write(b)
            im = Image.open(dst + '.tmp').convert('RGB'); im.thumbnail((1200, 1200)); im.save(dst, quality=84); os.remove(dst + '.tmp'); time.sleep(4)
        except Exception as e:
            print('FAIL', n['id'], '내려받기 실패', str(e)[:80]); n['img'] = ''; fail += 1; continue
    n['img'] = name; n['photo'] = {"by": v.get('author', ''), "lic": v.get('license', ''), "page": urls(fn)[0], "what": n['wiki']['what']}
    print('PASS', n['id'], v.get('license', ''), '|', v.get('author', '')[:30]); ok += 1
json.dump(d, open(p, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print(f'OK {ok} / FAIL {fail}')
