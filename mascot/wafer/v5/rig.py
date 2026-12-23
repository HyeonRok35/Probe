#!/usr/bin/env python3
"""웨이퍼 v5 리그: 처음 버전의 16칸 도트 그림을 그대로 쓰고, 도트 한 칸을 3x3으로 나눠 그 사이를 부드럽게 움직입니다."""
import math
from PIL import Image
D = 3                                   # 도트 한 칸 = 3px (처음 버전 화면 크기 그대로)
N, NH, GX, GY = 90, 96, 45.0, 90.0      # 캔버스, 가운데, 바닥
R = 6.5 * D
C = dict(S=(143, 211, 255), s=(86, 160, 220), W=(255, 255, 255), K=(24, 28, 48), P=(255, 120, 160), R=(230, 70, 90), D=(40, 48, 70),
         chip=(95, 212, 232), chip2=(43, 143, 166), paper=(246, 240, 224), ink=(150, 154, 170), shine=(214, 240, 255), pink=(255, 196, 226), mint=(178, 244, 226))
BODY = ["................", ".....SSSSSS.....", "...SSsSSsSSSS...", "..SsSSsSSsSSsS..", "..SSSSSSSSSSSS..", ".SsSWWWWWWWWsSS.", ".SSSWWWWWWWWSSS.",
        ".SsSWWWWWWWWsSS.", ".SSSWWWWWWWWSSS.", ".SsSWWWWWWWWsSS.", "..SSSSSSSSSSSS..", "..SsSSsSSsSSsS..", "...SSSSsSSSSS...", ".....SSSSSS....."]
BASE = dict(x=0, y=0, sx=1, sy=1, rot=0, fx=0, fy=0, eye='open', lid=1, mouth='smile', blush=0, aL=(18, 7), aR=(18, 7), bL=0, bR=0,
            fL=(-6, 0), fR=(6, 0), toe=0, front='', shine=None, prop=None, legs=True, sit=False, gaze=(0, 0), brow=0, spin=0)

def face_parts(p):
    """얼굴 부품을 (x0, y0, x1, y1, 색) 네모로. 좌표는 처음 그림의 도트 칸(소수 가능)."""
    out = []; dx = max(-1.3, min(1.6, p['gaze'][0] * .55 + p['fx'] * .3)); dy = max(-1, min(1.2, p['gaze'][1] * .6 + p['fy'] * .35))
    def q(pts, c, mx=0, my=0): out.extend((x + mx, y + my, x + 1 + mx, y + 1 + my, c) for x, y in pts)
    L, Rr = 5, 10; e = p['eye']
    if e == 'open':
        h = max(.34, 2 * p['lid'])
        if p['lid'] < .2: e = 'closed'
        else:
            for X in (L, Rr): out.append((X + dx, 7 - h / 2 + dy, X + 1 + dx, 7 + h / 2 + dy, 'K'))
    if e == 'closed': q([(L, 7), (Rr, 7), (L - 1, 7), (Rr + 1, 7)], 'K', dx * .5, dy)
    elif e in ('happy', 'star'): q([(L - 1, 7), (L, 6), (L + 1, 7), (Rr - 1, 7), (Rr, 6), (Rr + 1, 7)], 'K', dx * .5, dy)
    elif e == 'big': q([(L, 6), (L, 7), (L - 1, 6), (L - 1, 7), (Rr, 6), (Rr, 7), (Rr + 1, 6), (Rr + 1, 7)], 'K', dx * .6, dy)
    elif e in ('x', 'tight', 'spin'): q([(L - 1, 6), (L, 7), (L - 1, 8), (Rr + 1, 6), (Rr, 7), (Rr + 1, 8)], 'K', dx * .5, dy * .5)
    m = p['mouth']; mx, my = dx * .9, dy * .7
    if m in ('smile', 'cat', 'small'): q([(7, 8), (8, 8)], 'K', mx, my)
    elif m == 'open': q([(7, 8), (8, 8)], 'K', mx, my); q([(7, 9), (8, 9)], 'R', mx, my)
    elif m == 'o': q([(7, 8), (8, 8), (7, 9), (8, 9)], 'K', mx, my)
    elif m == 'yawn': q([(6.5, 7.6), (7.5, 7.6), (8.5, 7.6), (6.5, 8.6), (7.5, 8.6), (8.5, 8.6)], 'K', mx, 0); q([(7, 9), (8, 9)], 'R', mx, 0)
    elif m in ('flat', 'frown'): q([(6, 9), (7, 9), (8, 9), (9, 9)], 'K', mx, 0)
    elif m == 'wavy': q([(6, 9), (7, 8), (8, 9), (9, 8)], 'K', mx, 0)
    if p['blush']: q([(4, 8), (11, 8)], 'P')
    return out

def draw(**kw):
    p = {**BASE, **kw}; px = {}
    th = math.radians(p['rot']); ct, st = math.cos(th), math.sin(th); sx, sy = p['sx'], p['sy']
    cx = GX + p['x']; cy = GY - (2 * D if p['legs'] else 0) - R * sy + p['y'] * 1.2
    if p['sit']: cy = GY - R * sy + 1
    def put(x, y, c):
        if 0 <= x < N and 0 <= y < NH: px[int(x), int(y)] = c
    def rect(x, y, w, h, c):
        x, y = round(x), round(y)
        for j in range(h):
            for i in range(w): put(x + i, y + j, c)
    def to(u, v): u, v = u * sx, v * sy; return cx + u * ct - v * st, cy + u * st + v * ct
    def leg(s):
        fx, fy = p['fL'] if s < 0 else p['fR']; X, Y = GX + fx + p['x'] * .35, GY + fy
        if p['sit']: rect(X + (s * 9 if s > 0 else s * 9 - 2) - 2, Y - D, 2 * D, D, 'D'); return
        hx, hy = to(s * 1.5 * D, 5.6 * D); n = 12
        ax = X - s * 1.5
        for k in range(n + 1): rect(hx + (ax - hx) * k / n - 1.5, hy + (Y - D - 1 - hy) * k / n - 1, D, D, 'D')
        rect(ax - 1.5 - (D if (s < 0 and not p['toe']) else 0), Y - D, 2 * D, D, 'D')
    def arm(s):
        a, l = p['aL'] if s < 0 else p['aR']; fr = ('L' if s < 0 else 'R') in p['front']
        if l <= 0 or (a < 48 and not fr): return                       # 처음 버전처럼 평소엔 팔이 안 보임
        r = math.radians(a); g = min(1, (a - 48) / 25) if not fr else 1
        bx, by = (s * math.sin(r) * 6.2 * D, max(-5.4 * D, math.cos(r) * 5 * D)) if not fr else (s * 4.6 * D, 1.6 * D)
        x0, y0 = to(bx, by); d = (math.sin(r) * s, math.cos(r))
        for k in range(8): rect(x0 + d[0] * k * g * .8 * D / 3 * 1.1 - 1.5, y0 + d[1] * k * g * .8 * D / 3 * 1.1 - 1.5, D, D, 'D')
    if p['legs'] and not p['sit']: leg(-1); leg(1)
    for s, nm in ((-1, 'L'), (1, 'R')):
        if nm not in p['front']: arm(s)
    parts = face_parts(p); m = int(R * max(sx, sy) + 4)
    for j in range(int(cy) - m, int(cy) + m + 1):
        for i in range(int(cx) - m, int(cx) + m + 1):
            dx, dy = i + .5 - cx, j + .5 - cy
            u, v = (dx * ct + dy * st) / sx / D + 8, (-dx * st + dy * ct) / sy / D + 7.5
            a, b = math.floor(u), math.floor(v)
            if not (0 <= a < 16 and 0 <= b < 14) or BODY[b][a] == '.': continue
            c = BODY[b][a]
            if p['shine'] is not None and c in 'Ss':
                q = (a - 8) * 2.6 + (b - 7) * 1.7 - p['shine']
                if abs(q) < 2.6: c = 'shine'
                elif -7 < q < 0: c = 'pink' if c == 'S' else c
                elif 0 < q < 7: c = 'mint' if c == 'S' else c
            if c == 'W':
                for x0, y0, x1, y1, k in parts:
                    if x0 <= u < x1 and y0 <= v < y1: c = k
            put(i, j, c)
    if p['sit']: leg(-1); leg(1)
    for s, nm in ((-1, 'L'), (1, 'R')):
        if nm in p['front']: arm(s)
    q = p['prop']
    if q and q[0] == 'chip':
        X, Y = GX + (q[1] - 24) * 1.35, GY - (58 - q[2]) * 1.35; w = max(1, round(abs(math.cos(q[3])) * 4.5))
        rect(X - w, Y - 4, 2 * w + 1, 9, 'chip2'); rect(X - w, Y - 4, max(1, 2 * w - 2), 6, 'chip')
    if q and q[0] == 'news':
        w = 1 + round(q[3] * 4); X, Y = GX, GY - 7 * D
        for b in range(5):
            for a in range(-w, w):
                c = 'paper'
                if b == 0 and a not in (-1, 0): c = 'D'
                elif b in (2, 4) and a not in (-w, -1, 0, w - 1): c = 'ink'
                rect(X + a * D, Y + b * D - (1 if a in (-w, w - 1) else 0), D, D, c)
        for s in (-1, 1): rect(X + s * w * D - (D if s < 0 else 0), Y + 2 * D, D, 2 * D, 'D')
    im = Image.new('RGBA', (N, NH))
    for (x, y), c in px.items(): im.putpixel((x, y), C[c] + (255,))
    return im
