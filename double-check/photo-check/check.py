import sys, json, re, importlib.util
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, sys.argv[1]); from lib import LIB, urls
spec = importlib.util.spec_from_file_location("gc", "/mnt/project-files/double-check/gemini_check.py"); gc = importlib.util.module_from_spec(spec); spec.loader.exec_module(gc)
key = gc.load_key()
P = """You are reviewing a photo another AI chose for a Korean news page about semiconductors.
Open the Wikimedia Commons file page and the image URL with the URL context tool.
File page: {page}
Image: {img}
Claimed subject: {desc}
Will be used for: {use}
Answer three questions: (1) Does the photo really show the claimed subject? (2) Is it a reasonable, non-misleading illustration for that use? (3) Is the license free to reuse (public domain or Creative Commons) according to the file page, and who is the author/license?
Reply ONLY JSON: {{"verdict":"PASS|FAIL|UNVERIFIABLE","shows":"<what the photo shows, short Korean>","license":"<license name>","author":"<author>","reason":"<short Korean>"}}"""
def one(row):
    tag, fn, desc, use = row; page, thumb, full = urls(fn)
    for m in ["gemini-2.5-flash","gemini-flash-latest"]:
        try:
            t = gc.call_gemini(m, key, P.format(page=page, img=full, desc=desc, use=use), timeout=80)
            j = json.loads(re.search(r"\{.*\}", t, re.S).group(0)); j.update(tag=tag, file=fn, thumb=thumb, page=page); return j
        except Exception as e: err=str(e)
    return {"tag":tag,"file":fn,"verdict":"UNVERIFIABLE","reason":"제미나이 실패 "+err[:80],"thumb":thumb,"page":page}
with ThreadPoolExecutor(7) as ex: res=list(ex.map(one, LIB))
json.dump(res, open("result.json","w"), ensure_ascii=False, indent=1)
for r in res: print(r["tag"], r["verdict"], r.get("license",""), "|", r.get("author","")[:30], "|", r.get("shows","")[:40], "|", r.get("reason","")[:70])
