#!/usr/bin/env python3
"""웨이퍼 v5 동작 모음: 처음 버전 도트 모습 그대로, 동작 사이사이 그림을 채워 한 장짜리 시트로 만듭니다."""
import math, json, os, base64
from PIL import Image
from rig import draw, C
HERE = os.path.dirname(os.path.abspath(__file__))
S, TAU = math.sin, math.tau
def key(t, *ks):  # (시각, 값) 사이를 부드럽게
    if t <= ks[0][0]: return ks[0][1]
    for (a, x), (b, y) in zip(ks, ks[1:]):
        if t <= b:
            u = (t - a) / (b - a); u = u * u * (3 - 2 * u); return x + (y - x) * u
    return ks[-1][1]
CL, POSE = {}, {}
def clip(name, n, fps, fn, loop=1):
    if name in ('look', 'blink'): CL[name] = dict(f=[draw(**fn(i / n, i)) for i in range(n)], fps=fps, loop=loop); POSE[name] = [[0, 100]] * n; return
    m = n * 2                                 # 사이 그림을 한 장씩 더 넣어 두 배로 촘촘하게
    CL[name] = dict(f=[draw(**fn(i / (m if loop else m - 1), i / 2 if name == 'trip' else i // 2)) for i in range(m)], fps=fps * 2, loop=loop)
    q = [fn(i / (m if loop else m - 1), i / 2 if name == 'trip' else i // 2) for i in range(m)]
    POSE[name] = [[round(k.get('rot', 0)), round(k.get('sy', 1) * 100)] for k in q]   # 동작이 바뀔 때 이어 붙이는 데 씀
R0 = 14.5
# ── 가만히 ──
def br(t): return .5 - .5 * math.cos(TAU * t)
clip('idle', 24, 12, lambda t, i: dict(sy=1 - .055 * br(t), sx=1 + .03 * br(t), aL=(18 + 8 * br(t), 7), aR=(18 + 8 * br(t), 7)))
clip('shine', 18, 16, lambda t, i: dict(shine=-26 + 52 * t, eye='happy' if .3 < t < .85 else 'open', blush=.3 < t < .85, sy=1 - .04 * br(t)))
clip('blink', 5, 24, lambda t, i: dict(lid=[.75, .4, 0, 0, .5][i]), 0)
k = [(gx, gy, b) for b in (0, 1) for gy in (-1, 0, 1) for gx in (-2, -1, 0, 1, 2)]
clip('look', 30, 1, lambda t, i: dict(fx=k[i][0] * .9, fy=k[i][1] * 1.1, gaze=(k[i][0] * .55, k[i][1] * .8), sy=1 - .05 * k[i][2], aL=(18 + 7 * k[i][2], 7), aR=(18 + 7 * k[i][2], 7), rot=k[i][0] * 1.2))
# ── 이동 ──
def gait(t, step, lift, arm, lean, bob, **kw):
    a = TAU * t
    ft = lambda q, c: (c + step * math.cos(q), -max(0, S(q)) * lift)
    return dict(fx=2.6, gaze=(1, 0), rot=lean + 3 * S(a), y=-abs(S(a)) * bob, sy=1 - .05 * abs(math.cos(a)), fL=ft(a, -2.5), fR=ft(a + math.pi, 3), toe=1.4,
                aL=(12 + arm * math.cos(a), 7), aR=(12 + arm * math.cos(a), 7), **kw)
clip('walk', 16, 18, lambda t, i: gait(t, 5, 3.6, 0, 1.5, 1.6))
clip('run', 12, 22, lambda t, i: gait(t, 7, 5, 0, 9, 4, eye='happy' if 0 else 'open', mouth='open'))
clip('brake', 7, 16, lambda t, i: dict(rot=key(t, (0, 8), (.35, -14), (1, 0)), fL=(key(t, (0, -4), (.35, 1), (1, -6)), 0), fR=(key(t, (0, 5), (.35, 10), (1, 6)), 0), x=key(t, (0, 0), (.4, -3), (1, 0)), eye='tight' if t < .7 else 'open', mouth='o' if t < .7 else 'smile', aL=(100 - 82 * t, 7), aR=(100 - 82 * t, 7), fx=1.5), 0)
clip('tuck', 6, 18, lambda t, i: dict(sy=key(t, (0, 1), (.5, .78), (1, 1)), sx=key(t, (0, 1), (.5, 1.14), (1, 1)), legs=t < .6, eye='open' if t < .5 else 'tight', aL=(18, 7 - 7 * t), aR=(18, 7 - 7 * t), rot=8 * t), 0)
clip('roll', 24, 24, lambda t, i: dict(rot=360 * t, legs=False, aL=(0, 0), aR=(0, 0), eye='happy', mouth='open', blush=1))
# ── 점프 ──
clip('crouch', 4, 22, lambda t, i: dict(sy=1 - .24 * t, sx=1 + .14 * t, aL=(20 + 30 * t, 7), aR=(20 + 30 * t, 7), fy=1.4 * t, eye='open'), 0)
clip('up', 4, 12, lambda t, i: dict(sy=1.13 - .04 * t, sx=.93, aL=(20 + 20 * t, 8), aR=(20 + 20 * t, 8), fL=(-4, 1), fR=(4, 1), y=-1, eye='happy', mouth='open', blush=1), 0)
clip('down', 4, 12, lambda t, i: dict(sy=1.03, aL=(110 + 45 * t, 8), aR=(110 + 45 * t, 8), fL=(-6 - t, -2 - 2 * t), fR=(6 + t, -2 - 2 * t), y=-2, eye='open', mouth='open', gaze=(0, 1)), 0)
clip('land', 8, 20, lambda t, i: dict(sy=key(t, (0, .68), (.35, 1.08), (.7, .95), (1, 1)), sx=key(t, (0, 1.22), (.35, .95), (.7, 1.03), (1, 1)), aL=(key(t, (0, 95), (1, 18)), 7), aR=(key(t, (0, 95), (1, 18)), 7), fL=(key(t, (0, -9), (.5, -6)), 0), fR=(key(t, (0, 9), (.5, 6)), 0), eye='tight' if t < .3 else 'open'), 0)
clip('flip', 14, 22, lambda t, i: dict(rot=360 * (t * t * (3 - 2 * t)), legs=t < .1 or t > .92, aL=(40, 3), aR=(40, 3), eye='happy', mouth='open', blush=1, y=-2), 0)
# ── 감정 ──
def two(a, l=8): return dict(aL=(a, l), aR=(a, l))
clip('happy', 12, 14, lambda t, i: dict(eye='happy', mouth='open', blush=1, rot=5 * S(TAU * t), y=-abs(S(TAU * t)) * 2.5, aL=(140 + 18 * S(TAU * t * 2), 8), aR=(140 - 18 * S(TAU * t * 2), 8), fL=(-6, -3 * max(0, S(TAU * t))), fR=(6, -3 * max(0, -S(TAU * t)))))
clip('star', 14, 14, lambda t, i: dict(eye='star', mouth='cat' if S(TAU * t * 2) < 0 else 'open', blush=1, shine=-24 + 48 * t, y=-abs(S(TAU * t)) * 3, sy=1 - .06 * abs(math.cos(TAU * t)), **two(150 + 12 * S(TAU * t * 2))))
clip('wave', 14, 14, lambda t, i: dict(eye='happy' if 3 < i < 10 else 'open', mouth='open', blush=1, rot=-4 - 2 * S(TAU * t), aR=(148 + 26 * S(TAU * t * 2), 9), aL=(24, 7), y=-.6 * abs(S(TAU * t))))
clip('pet', 14, 12, lambda t, i: dict(eye='closed' if S(TAU * t) > -.6 else 'happy', mouth='cat', blush=1, rot=6 * S(TAU * t), sy=.95 - .04 * math.cos(TAU * t * 2), sx=1.03, fL=(-6, 0), fR=(6, 0), aL=(30 + 12 * S(TAU * t), 6), aR=(30 - 12 * S(TAU * t), 6)))
clip('hug', 14, 12, lambda t, i: dict(eye='happy', mouth='smile', blush=1, rot=8 + 4 * S(TAU * t), sx=1 - .04 * br(t), front='LR', aL=(-62 - 6 * br(t), 10), aR=(62 + 10 * br(t), 9), bL=.3, bR=-.2, fR=(7, 0), fx=1.5))
clip('tickle', 8, 18, lambda t, i: dict(eye='tight', mouth='open', blush=1, x=1.5 * S(TAU * t * 2), rot=7 * S(TAU * t), sy=.94 + .05 * S(TAU * t * 2), front='LR', aL=(-40 - 12 * S(TAU * t * 2), 8), aR=(-40 + 12 * S(TAU * t * 2), 8), bL=.5, bR=.5, fL=(-6, -2 * max(0, S(TAU * t))), fR=(6, -2 * max(0, -S(TAU * t)))))
clip('surprised', 10, 18, lambda t, i: dict(eye='big', mouth='o', sy=key(t, (0, .8), (.2, 1.14), (.5, 1), (1, 1)), sx=key(t, (0, 1.12), (.2, .92), (.5, 1)), x=(-1) ** i * .8 if .2 < t < .7 else 0, **two(key(t, (0, 30), (.2, 135), (1, 105)), 8)), 0)
clip('dizzy', 16, 14, lambda t, i: dict(eye='spin', spin=TAU * t * 2, mouth='wavy', rot=11 * S(TAU * t), x=2.5 * S(TAU * t), fL=(-6 + S(TAU * t), -1.5 * max(0, S(TAU * t))), fR=(6 + S(TAU * t), -1.5 * max(0, -S(TAU * t))), aL=(55 + 25 * S(TAU * t), 7), aR=(55 - 25 * S(TAU * t), 7)))
clip('ponder', 16, 9, lambda t, i: dict(gaze=(1.2, -1.5), fx=.8, fy=-1, mouth='small' if t < .5 else 'wavy', rot=5 + 1.5 * S(TAU * t), lid=0 if i == 11 else 1, brow=1, front='R', aR=(-52 + 5 * S(TAU * t * 2), 9), bR=.5, aL=(8, 7), sy=1 - .03 * br(t), fR=(6, -1.6 if i % 8 in (2, 3) else 0)))
clip('talk', 12, 12, lambda t, i: dict(mouth=['open', 'small', 'o', 'smile', 'open', 'flat', 'open', 'small', 'o', 'open', 'smile', 'small'][i], lid=0 if i == 8 else 1, rot=2.5 * S(TAU * t), sy=1 - .03 * abs(S(TAU * t * 2)), aR=(70 + 30 * S(TAU * t), 7), aL=(22, 7)))
# ── 혼자 놀기 ──
def toss(t, i):
    a = key(t, (0, 40), (.14, 15), (.26, 150), (.62, 150), (.74, 100), (1, 40)); up = .22 < t < .74
    u = (t - .22) / .52; hx, hy = 41, 28
    X = 41 - 15 * u if up else (41 if t <= .22 else 26); Y = 36 - 4 * 24 * u * (1 - u) + (6 * u) if up else 40
    d = dict(gaze=(1.2 - 1.2 * u if up else .8, -1.6 * (4 * u * (1 - u)) if up else 0), fy=-1.4 * (4 * u * (1 - u)) if up else 0, aR=(a if t < .5 else key(t, (.5, 150), (.74, 172), (1, 172)), 8), aL=(20 if t < .5 else key(t, (.5, 20), (.74, 172), (1, 172)), 8),
             mouth='o' if up else 'open', eye='happy' if t > .78 else 'open', blush=t > .78, sy=key(t, (0, 1), (.14, .9), (.26, 1.06), (.6, 1), (.76, .92), (.88, 1.03), (1, 1)))
    if t <= .22: r = math.radians(a); d['prop'] = ('chip', 24 + 13.2 + math.sin(r) * 9, 41 + math.cos(r) * 9, 0)
    elif up: d['prop'] = ('chip', X, Y - 6, u * TAU * 2)
    else: d['prop'] = ('chip', 24, 20 + (1 if .78 < t < .84 else 0), 0)
    return d
clip('toss', 30, 15, toss, 0)
clip('news', 28, 9, lambda t, i: dict(prop=('news', 24, 47, key(t, (0, 0), (.12, 1), (.9, 1), (1, 0))), aL=(0, 0), aR=(0, 0), gaze=(-1.5 + 3 * ((t * 4) % 1), .6), fy=.8, lid=0 if i in (13, 21) else 1, brow=0, mouth='small', eye='big' if .74 < t < .88 else 'open', sy=1 - .03 * br(t * 2 % 1)), 0)
clip('dance2', 20, 16, lambda t, i: dict(x=4 * S(TAU * t), rot=12 * S(TAU * t), y=-3 * abs(S(TAU * t * 2)), sy=1 - .08 * abs(math.cos(TAU * t * 2)), eye='happy' if i % 10 < 7 else 'open', mouth='open', blush=1, aL=(90 + 70 * S(TAU * t), 8), aR=(90 - 70 * S(TAU * t), 8), fL=(-6 + 2 * S(TAU * t), -4 * max(0, S(TAU * t))), fR=(6 + 2 * S(TAU * t), -4 * max(0, -S(TAU * t))), shine=-24 + 48 * t))
clip('stretch', 24, 12, lambda t, i: dict(sy=key(t, (0, 1), (.15, .9), (.4, 1.14), (.7, 1.14), (.85, .94), (1, 1)), sx=key(t, (0, 1), (.4, .94), (.7, .94), (.85, 1.05), (1, 1)), eye='closed' if .12 < t < .8 else 'open', mouth='yawn' if .25 < t < .7 else 'smile', rot=key(t, (0, 0), (.45, -6), (.65, 6), (.85, 0)), **two(key(t, (0, 18), (.15, 40), (.4, 168), (.7, 168), (1, 18)), 9)), 0)
clip('doze', 20, 9, lambda t, i: dict(lid=key(t, (0, .7), (.2, .5), (.35, 0), (.9, 0)) if i != 18 else 1, eye='big' if i == 18 else 'open' if i < 6 else 'closed', mouth='o' if i == 18 else 'small', fy=key(t, (0, 0), (.8, 3), (.9, -1.5), (1, 0)), rot=key(t, (0, 0), (.8, 9), (.9, -3), (1, 0)), sy=key(t, (0, 1), (.8, .93), (.9, 1.05), (1, 1))), 0)
SIT = dict(sit=True, y=4.2)
clip('sitdown', 7, 18, lambda t, i: dict(sit=t > .3, y=key(t, (0, 0), (.2, -2), (.55, 5), (1, 4.2)), sy=key(t, (0, 1), (.55, .8), (.8, 1.03), (1, 1)), sx=key(t, (0, 1), (.55, 1.14), (1, 1)), fL=(key(t, (0, -6), (1, -8)), 0), fR=(key(t, (0, 6), (1, 8)), 0), eye='tight' if .3 < t < .9 else 'open', **two(key(t, (0, 30), (.5, 95), (1, 25)), 7)), 0)
clip('sit', 24, 10, lambda t, i: dict(SIT, fL=(-8, -2.2 * max(0, S(TAU * t * 2)) * (t < .5)), fR=(8, -2.2 * max(0, -S(TAU * t * 2)) * (t < .5)), sy=1 - .04 * br(t * 2 % 1), lid=0 if i in (16, 17) else 1, gaze=(key(t, (0, 0), (.6, 0), (.7, 1.4), (.85, 1.4), (.95, 0)), 0), rot=2 * S(TAU * t), **two(26, 6)))
clip('sleep', 20, 7, lambda t, i: dict(SIT, eye='closed', mouth='small' if t < .5 else 'o' if t < .7 else 'flat', fL=(-8, 0), fR=(8, 0), fy=1.5 + 1.4 * br(t), rot=5 + 2 * br(t), sy=1 - .07 * br(t), sx=1 + .04 * br(t), **two(20 + 6 * br(t), 6)))
# ── 넘어지기 ──
def trip(t, i):
    if i < 7:
        u = i / 6; return dict(rot=key(u, (0, 0), (.4, 14), (1, 62)), x=3 * u, y=-3 * S(math.pi * u), eye='big', mouth='o', fL=(-4 - 6 * u, -5 * u), fR=(6 - 5 * u, -4 * u * u), aL=(100 + 60 * S(i * 2), 8), aR=(100 - 60 * S(i * 2), 8), fx=1.5)
    if i < 10:
        u = (i - 7) / 2; return dict(rot=0, legs=False, sy=key(i - 7, (0, .56), (1.2, .76), (2.5, .67)), sx=key(i - 7, (0, 1.36), (1.2, 1.18), (2.5, 1.22)), eye='tight', mouth='wavy', aL=(85, 5), aR=(85, 5), y=0)
    if i < 24:
        u = (i - 10) / 14; w = S(u * TAU * 2.5); return dict(legs=False, sy=.68 + .02 * w, sx=1.2, eye='x' if i < 17 else 'spin', spin=i * .8, mouth='wavy', aL=(85 + 22 * w, 5), aR=(85 - 22 * w, 5), rot=2 * w)
    if i < 31:
        u = (i - 24) / 6; return dict(sy=key(u, (0, .7), (.6, 1.1), (1, 1)), sx=key(u, (0, 1.2), (.6, .94), (1, 1)), legs=u > .2, eye='closed' if u < .6 else 'open', mouth='flat', **two(key(u, (0, 85), (1, 25)), 7))
    s = S(i * 2.2); return dict(x=1.6 * s, rot=5 * s, eye='closed', mouth='wavy', blush=1, **two(60, 7))
clip('trip', 38, 16, trip, 0)
# ── 공중 ──
clip('float', 24, 14, lambda t, i: dict(rot=6 * S(TAU * t), eye='happy' if i > 8 else 'open', mouth='open', blush=1, gaze=(0, 0 if i > 8 else 1.3), y=-2, fL=(-5 + 3 * S(TAU * t - .7), -1 + S(TAU * t * 2)), fR=(5 + 3 * S(TAU * t - .7), -1 - S(TAU * t * 2)), **two(158, 9)))
clip('drag', 10, 16, lambda t, i: dict(eye='big', mouth='o' if i % 10 < 6 else 'wavy', sy=1.08, sx=.96, y=-2, rot=4 * S(TAU * t), fL=(-5 + 3 * S(TAU * t), 1 - 2 * abs(S(TAU * t))), fR=(5 + 3 * S(TAU * t + 2), 1 - 2 * abs(S(TAU * t + 2))), **two(150 + 20 * S(TAU * t * 2), 8)))
# ── 재채기·폴짝·살랑 춤 ──
def sneeze(t, i):
    return dict(rot=key(t, (0, 0), (.5, -13), (.6, -15), (.68, 14), (.8, 9), (1, 0)), sy=key(t, (0, 1), (.55, 1.08), (.68, .8), (.82, 1.04), (1, 1)), sx=key(t, (0, 1), (.55, .96), (.68, 1.12), (1, 1)),
                eye='closed' if t < .6 else 'tight' if t < .85 else 'open', mouth='small' if t < .2 else 'o' if t < .62 else 'yawn' if t < .72 else 'flat' if t < .88 else 'smile', gaze=(0, -1.4 * min(1, t * 2) if t < .6 else .8 * (t < .85)), **two(key(t, (0, 18), (.6, 40), (.68, 100), (1, 18))))
clip('sneeze', 24, 14, sneeze, 0)
clip('bounce', 20, 18, lambda t, i: dict(y=-7 * abs(S(TAU * t)), sy=1 - .14 * max(0, 1 - abs(S(TAU * t)) * 3) + .04 * abs(S(TAU * t)), sx=1 + .1 * max(0, 1 - abs(S(TAU * t)) * 3), fL=(-6, -5 * abs(S(TAU * t))), fR=(6, -5 * abs(S(TAU * t))), eye='happy', blush=1, mouth='open'), 0)
clip('dance', 20, 15, lambda t, i: dict(rot=8 * S(TAU * t), x=3 * S(TAU * t), sy=1 - .06 * abs(math.cos(TAU * t)), eye='happy', mouth='smile' if i % 10 < 5 else 'open', blush=1, fL=(-6, -4 * max(0, S(TAU * t))), fR=(6, -4 * max(0, -S(TAU * t)))))
# ── 시트 ──
W, H, OX, OY = 90, 96, 0, 0
PAL = [v for v in C.values()]
def near(c): return min(PAL, key=lambda q: sum((a - b) ** 2 for a, b in zip(q, c)))
out = {k: dict(f=[], fps=v['fps'], loop=v['loop']) for k, v in CL.items()}
for k_, v in CL.items():
    for im in v['f']:
        c = Image.new('RGBA', (W, H)); c.paste(im, (OX, OY), im); out[k_]['f'].append(c)
COLS, seen, uniq, meta = 24, {}, [], {}
for k_, v in out.items():
    ix = []
    for im in v['f']:
        b = im.tobytes()
        if b not in seen: seen[b] = len(uniq); uniq.append(im)
        ix.append(seen[b])
    meta[k_] = [v['fps'], v['loop'], ix, POSE[k_]]
rows = -(-len(uniq) // COLS); sheet = Image.new('RGBA', (COLS * W, rows * H))
for i, im in enumerate(uniq): sheet.paste(im, (i % COLS * W, i // COLS * H))
P = [(0, 0, 0)] + PAL; q = Image.new('P', sheet.size, 0); q.putpalette([c for p in P for c in p]); look = {p: i for i, p in enumerate(P) if i}
q.putdata([look[r[:3]] if r[3] else 0 for r in sheet.get_flattened_data()]); q.save(os.path.join(HERE, 'wafer-v5.png'), transparency=0, optimize=True)
json.dump(dict(w=W, h=H, cols=COLS, rows=rows, clips=meta), open(os.path.join(HERE, 'wafer-v5.json'), 'w'), separators=(',', ':'))
src = os.path.join(HERE, 'wafer-pet.src.js')
if os.path.exists(src):
    js = open(src, encoding='utf8').read().replace('__SPRITE__', base64.b64encode(open(os.path.join(HERE, 'wafer-v5.png'), 'rb').read()).decode()).replace('__META__', open(os.path.join(HERE, 'wafer-v5.json')).read())
    open(os.path.join(HERE, 'wafer-pet.js'), 'w', encoding='utf8').write(js)
print(len(uniq), '프레임,', len(out), '동작,', os.path.getsize(os.path.join(HERE, 'wafer-v5.png')) // 1024, 'KB')
if __name__ == '__main__':  # 한눈에 보기
    big = max(len(v['f']) for v in out.values()); pv = Image.new('RGB', (min(big, 20) * W, len(out) * H), (14, 20, 32))
    for r, (k_, v) in enumerate(out.items()):
        n = len(v['f']); st = max(1, n / 20)
        for c in range(min(n, 20)): im = v['f'][int(c * st)]; pv.paste(im, (c * W, r * H), im)
    pv.save(os.path.join(HERE, '동작-한눈에.png')); print(list(out))
