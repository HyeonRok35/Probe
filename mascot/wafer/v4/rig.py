#!/usr/bin/env python3
"""웨이퍼 v4 도트 리그: 자세(pose) 숫자만 주면 48x60 도트 한 장을 그립니다. 안티에일리어싱 없이 정해진 색만 씁니다."""
import math
from PIL import Image
N, NH, GX, GY = 48, 60, 24.0, 58.0        # 캔버스, 가운데, 바닥
R = 14.5                          # 몸 반지름
C = dict(line=(27,38,74), b0=(58,120,190), b1=(86,160,222), b2=(127,199,248), b3=(168,223,255), b4=(222,245,255),
  vio=(176,168,255), mint=(150,240,220), pink=(255,178,214),
  w=(255,255,255), w2=(221,232,246), k=(24,28,48), hi=(255,255,255), blush=(255,138,168), red=(232,72,96),
  sh=(255,181,71), sh2=(222,134,40), sh3=(255,214,138), chip=(95,212,232), chip2=(43,143,166), chip3=(190,244,250),
  paper=(246,240,224), ink=(120,124,140), tear=(120,200,255), gold=(255,220,110))
RAMP = ['b0', 'b1', 'b2', 'b3', 'b4']
BASE = dict(x=0, y=0, sx=1, sy=1, rot=0, fx=0, fy=0, eye='open', lid=1, mouth='smile', blush=0,
  aL=(18, 7), aR=(18, 7), bL=0, bR=0, fL=(-6, 0), fR=(6, 0), front='', shine=None, prop=None, legs=True, sit=False, gaze=(0, 0), brow=0)

def draw(**kw):
    p = {**BASE, **kw}; px = {}
    th = math.radians(p['rot']); ct, st = math.cos(th), math.sin(th)
    sx, sy = p['sx'], p['sy']
    lh = 5.0
    cx = GX + p['x']; cy = GY - lh - R * sy + p['y'] if p['legs'] else GY - R * sy + p['y']
    def put(x, y, c):
        x, y = int(x), int(y)
        if 0 <= x < N and 0 <= y < NH: px[x, y] = c
    def to(u, v):  # 몸 좌표 → 화면
        u, v = u * sx, v * sy
        return cx + u * ct - v * st, cy + u * st + v * ct
    def blob(x, y, rx, ry, c, c2=None, line=True):
        for j in range(int(y - ry - 2), int(y + ry + 3)):
            for i in range(int(x - rx - 2), int(x + rx + 3)):
                dx, dy = i + .5 - x, j + .5 - y
                if (dx / rx) ** 2 + (dy / ry) ** 2 <= 1: put(i, j, c2 if c2 and dy > ry * .25 else c)
                elif line and (dx / (rx + 1)) ** 2 + (dy / (ry + 1)) ** 2 <= 1 and px.get((i, j)) in (None, 'line'): put(i, j, 'line')
    def limb(x0, y0, x1, y1, bend, w, c, c2):
        mx, my = (x0 + x1) / 2 - (y1 - y0) * bend, (y0 + y1) / 2 + (x1 - x0) * bend
        pts = [((1-t)**2*x0 + 2*t*(1-t)*mx + t*t*x1, (1-t)**2*y0 + 2*t*(1-t)*my + t*t*y1) for t in [k / 14 for k in range(15)]]
        for grow, col in ((1, 'line'), (0, c)):
            for x, y in pts:
                r = w / 2 + grow
                for j in range(int(y - r - 1), int(y + r + 2)):
                    for i in range(int(x - r - 1), int(x + r + 2)):
                        if (i + .5 - x) ** 2 + (j + .5 - y) ** 2 <= r * r: put(i, j, col)
    def leg(side):
        fx, fy = p['fL'] if side < 0 else p['fR']
        hx, hy = to(side * 5.5, 11.5)
        X, Y = GX + p['x'] * .0 + fx, GY - 2 + fy
        limb(hx, hy, X, Y - 1, 0, 2.4, 'b1', 'b0')
        blob(X + (.8 if p.get('toe', 0) == 0 else p['toe']) * (1 if p.get('toe') else side), Y, 3.2, 2.0, 'sh', 'sh2')
        put(X - 1, Y - 2, 'sh3')
    def arm(side):
        a, l = p['aL'] if side < 0 else p['aR']
        if l <= 0: return 0, 0
        b = p['bL'] if side < 0 else p['bR']
        x0, y0 = to(side * 13.2, 2.5); r = math.radians(a)
        x1, y1 = x0 + side * math.sin(r) * l, y0 + math.cos(r) * l
        limb(x0, y0, x1, y1, b * side, 2.4, 'b2', 'b1')
        blob(x1, y1, 2.1, 2.1, 'b4', 'b3')
        return x1, y1
    hands = {}
    if p['legs'] and not p['sit']: leg(-1); leg(1)
    for s, nm in ((-1, 'L'), (1, 'R')):
        if nm not in p['front']: hands[nm] = arm(s)
    # ── 몸 ──
    Rx = R * max(sx, sy) + 3
    fx, fy = p['fx'], p['fy']
    def inside(u, v, r=R): return u * u + v * v <= r * r
    for j in range(int(cy - Rx - 1), int(cy + Rx + 2)):
        for i in range(int(cx - Rx - 1), int(cx + Rx + 2)):
            dx, dy = i + .5 - cx, j + .5 - cy
            u, v = (dx * ct + dy * st) / sx, (-dx * st + dy * ct) / sy
            if not inside(u, v):
                e = [(dx + a, dy + b) for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1))]
                if any(inside((a * ct + b * st) / sx, (-a * st + b * ct) / sy) for a, b in e): put(i, j, 'line')
                continue
            if abs(u) < 1.6 and v > R - 2.0: put(i, j, 'line'); continue        # 노치
            nx, ny = dx / (R * sx), dy / (R * sy); d = math.hypot(nx, ny)
            t = 2.35 - 1.5 * (nx * .55 + ny * .85)                              # 왼쪽 위에서 오는 빛
            if d > .86: t -= .75
            g = (math.floor(u + 50.5) % 5 == 0) or (math.floor(v + 50.5) % 5 == 0)
            if g: t -= .85
            c = RAMP[max(0, min(4, int(round(t))))]
            ph = u * .8 + v * .6
            if p['shine'] is not None and not g and d < .9:                     # 무지갯빛이 비스듬히 지나감
                q = ph - p['shine']
                if -4.5 < q < -1.5: c = 'pink'
                elif -1.5 <= q < 1.5: c = 'b4'
                elif 1.5 <= q < 4.5: c = 'mint'
            elif not g and d < .92 and (math.floor((u + 50.5) / 5) * 3 + math.floor((v + 50.5) / 5) * 5) % 7 == 0: c = 'vio'
            put(i, j, c)
            # 얼굴 화면
            U, V = u - fx * .8, v + .8 - fy * .8
            ax, ay = abs(U), abs(V)
            def rr(w, h, k): return ax <= w and ay <= h and (ax <= w - k or ay <= h - k or (ax - w + k) ** 2 + (ay - h + k) ** 2 <= k * k)
            if rr(9.6, 6.6, 3): put(i, j, 'w2' if V > 4.6 or ax > 8.6 else 'w')
            elif rr(10.6, 7.6, 3.6): put(i, j, 'line')
    # ── 표정 (몸 좌표 정수 칸에 찍고 화면으로 옮김) ──
    ox, oy = fx * 1.5 + p['gaze'][0], -.8 + fy * 1.5 + p['gaze'][1]
    face = {}
    def f(u, v, c): face[math.floor(u + ox), math.floor(v + oy)] = c
    e, l = p['eye'], p['lid']
    for s in (-1, 1):
        X = s * 5
        if e == 'open':
            if l < .35:
                for a in range(-2, 2): f(X + a + .5, .5, 'k')
            else:
                h = 3 if l > .75 else 2
                for b in range(-h, h):
                    for a in range(-1, 2):
                        if not (h == 3 and abs(b + .5) > 2 and a != 0): f(X + a - (.5 if s > 0 else -.5) * 0 , b + .5, 'k')
                if h == 3: f(X - 1, -1.5, 'hi'); f(X, -1.5, 'hi') ; f(X + 1, 1.5, 'b1')
        elif e == 'big':
            for b in range(-4, 4):
                for a in range(-2, 3):
                    if not (abs(b + .5) > 3 and abs(a) > 1): f(X + a, b + .5, 'k')
            f(X - 1, -2.5, 'hi'); f(X, -2.5, 'hi'); f(X - 1, -1.5, 'hi'); f(X + 1, 1.5, 'b2')
        elif e == 'happy':
            for a, b in ((-3, 1), (-2, 0), (-1, -1), (0, -1), (1, -1), (2, 0), (3, 1)): f(X + a * .9, b + .5, 'k')
        elif e == 'closed':
            for a, b in ((-3, 0), (-2, 1), (-1, 1), (0, 1), (1, 1), (2, 1), (3, 0)): f(X + a * .9, b + .5, 'k')
        elif e == 'x':
            for a in range(-2, 3): f(X + a, a + .5, 'k'); f(X + a, -a + .5, 'k')
        elif e == 'tight':                                                       # > <
            for a in range(3): f(X - s * (a - 1), a - 2 + .5, 'k'); f(X - s * (a - 1), 2 - a + .5, 'k')
        elif e == 'spin':
            q = p.get('spin', 0)
            for k in range(11):
                r_ = .3 + k * .28; w_ = k * .75 + q; f(X + r_ * math.cos(w_), .5 + r_ * math.sin(w_), 'k')
        elif e == 'star':
            for a, b in ((0,-2),(0,-1),(-2,0),(-1,0),(0,0),(1,0),(2,0),(0,1),(-1,2),(1,2),(-1,1),(1,1)): f(X + a, b + .5, 'sh2')
        if p['brow']:
            for a in range(-1, 2): f(X + a, -4.5 + p['brow'] * a * s * .5, 'k')
        if p['blush']:
            for a in range(3): f(s * 7.5 - 1 + a, 3.5, 'blush')
    m = p['mouth']
    M = dict(smile=[(-2, 3), (-1, 4), (0, 4), (1, 4), (2, 3)], flat=[(-1, 4), (0, 4), (1, 4)], small=[(0, 4), (-1, 4)],
             wavy=[(-3, 4), (-2, 3), (-1, 4), (0, 4), (1, 3), (2, 4), (3, 4)], frown=[(-2, 5), (-1, 4), (0, 4), (1, 4), (2, 5)],
             cat=[(-3, 3), (-2, 4), (-1, 4), (0, 3), (1, 4), (2, 4), (3, 3)]).get(m)
    if M: [f(a, b + .5 - .5, 'k') for a, b in M]
    elif m == 'open':
        for a in range(-2, 3): f(a, 2.5, 'k'); f(a, 3.5, 'k')
        for a in range(-1, 2): f(a, 4.5, 'red')
    elif m == 'o':
        for a, b in ((-1, 3), (0, 2.5), (1, 3), (-1, 4), (0, 4), (1, 4), (0, 5), (0, 3)): f(a, b, 'k')
    elif m == 'yawn':
        for b in range(1, 6):
            for a in range(-2, 3):
                if not (b in (1, 5) and abs(a) == 2): f(a, b, 'red' if b > 3 and abs(a) < 2 else 'k')
    for j in range(int(cy - Rx - 1), int(cy + Rx + 2)):
        for i in range(int(cx - Rx - 1), int(cx + Rx + 2)):
            dx, dy = i + .5 - cx, j + .5 - cy
            c = face.get((math.floor((dx * ct + dy * st) / sx + .001), math.floor((-dx * st + dy * ct) / sy + .001)))
            if c and px.get((i, j)) in ('w', 'w2'): put(i, j, c)
    for s, nm in ((-1, 'L'), (1, 'R')):
        if nm in p['front']: hands[nm] = arm(s)
    if p['sit']: leg(-1); leg(1)
    # ── 소품 ──
    q = p['prop']
    if q and q[0] == 'chip':
        X, Y, a = q[1:4]; w = max(1, abs(math.cos(a)) * 4)
        for j in range(-4, 5):
            for i in range(-6, 7):
                if abs(i + .5) <= w + 1 and abs(j + .5) <= 4.5: put(X + i, Y + j, 'line')
                if abs(i + .5) <= w and abs(j + .5) <= 3.5: put(X + i, Y + j, 'chip3' if i + j < -3 else 'chip2' if abs(i + .5) < 2 and abs(j + .5) < 2 else 'chip')
    if q and q[0] == 'news':
        X, Y, op = q[1:4]; w = int(5 + 6 * op)
        for j in range(-6, 7):
            for i in range(-w, w + 1):
                b = abs(j) == 6 or abs(i) == w
                y = Y + j - (1 if abs(i) > w // 2 else 0)
                c = 'line' if b else 'w2' if i == 0 else 'paper'
                if not b and i and j in (-4,): c = 'line' if abs(i) % 9 else 'paper'
                if not b and i and j in (0, 2, 4) and 1 < abs(i) < w - 1: c = 'ink'
                if not b and i > 1 and -3 < j < 0 and i < w - 1: c = 'b1'
                put(X + i, y, c)
        for s in (-1, 1): blob(X + s * w, Y + 1, 2.1, 2.1, 'b4', 'b3')
    if q and q[0] == 'sweat': blob(q[1], q[2], 1.3, 1.9, 'tear', None)
    im = Image.new('RGBA', (N, NH))
    for (x, y), c in px.items(): im.putpixel((x, y), C[c] + (255,))
    return im
