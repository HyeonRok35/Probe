#!/usr/bin/env python3
"""웨이퍼 캐릭터 스프라이트 시트 만들기 (16x16 도트, 한 줄로 이어 붙임).
출력: wafer-sprites.png (프레임 16칸 x N), wafer-sprites.json (이름 → 칸 번호), preview.png (8배 확대 미리보기)
"""
from PIL import Image
import json, os
OUT = os.path.dirname(os.path.abspath(__file__))
import math
PAL = {'S': (143, 211, 255), 's': (86, 160, 220), 'W': (255, 255, 255), 'K': (24, 28, 48),
       'P': (255, 120, 160), 'R': (230, 70, 90), 'D': (40, 48, 70), 'Y': (255, 220, 110), 'G': (190, 196, 214)}

BODY = [  # 얼굴 칸(W)과 다리는 비워 둔 몸통
  "................",
  ".....SSSSSS.....",
  "...SSsSSsSSSS...",
  "..SsSSsSSsSSsS..",
  "..SSSSSSSSSSSS..",
  ".SsSWWWWWWWWsSS.",
  ".SSSWWWWWWWWSSS.",
  ".SsSWWWWWWWWsSS.",
  ".SSSWWWWWWWWSSS.",
  ".SsSWWWWWWWWsSS.",
  "..SSSSSSSSSSSS..",
  "..SsSSsSSsSSsS..",
  "...SSSSsSSSSS...",
  ".....SSSSSS.....",
  "................",
  "................"]

def grid(): return [list(r) for r in BODY]
def put(g, pts, c):
    for x, y in pts:
        if 0 <= x < 16 and 0 <= y < 16: g[y][x] = c

# 얼굴 부품 (얼굴 칸: x 4~11, y 5~9)
def eyes(g, kind="open", dx=0, dy=0):
    L, R = 5 + dx, 10 + dx
    if kind == "open": put(g, [(L, 6 + dy), (L, 7 + dy), (R, 6 + dy), (R, 7 + dy)], 'K')
    elif kind == "closed": put(g, [(L, 7), (R, 7), (L - 1, 7), (R + 1, 7)], 'K')
    elif kind == "happy": put(g, [(L - 1, 7), (L, 6), (L + 1, 7), (R - 1, 7), (R, 6), (R + 1, 7)], 'K')
    elif kind == "big": put(g, [(L, 6), (L, 7), (L - 1, 6), (L - 1, 7), (R, 6), (R, 7), (R + 1, 6), (R + 1, 7)], 'K')
    elif kind == "x": put(g, [(L - 1, 6), (L, 7), (L - 1, 8), (R + 1, 6), (R, 7), (R + 1, 8)], 'K')
def mouth(g, kind="smile", dx=0):
    if kind == "smile": put(g, [(7 + dx, 8), (8 + dx, 8)], 'K')
    elif kind == "open": put(g, [(7 + dx, 8), (8 + dx, 8), (7 + dx, 9), (8 + dx, 9)], 'K'); put(g, [(7 + dx, 9), (8 + dx, 9)], 'R')
    elif kind == "o": put(g, [(7, 8), (8, 8), (7, 9), (8, 9)], 'K')
    elif kind == "flat": put(g, [(6, 9), (7, 9), (8, 9), (9, 9)], 'K')
    elif kind == "wavy": put(g, [(6, 9), (7, 8), (8, 9), (9, 8)], 'K')
def blush(g): put(g, [(4, 8), (11, 8)], 'P')
def legs(g, kind="stand"):
    if kind == "stand": put(g, [(6, 14), (9, 14), (5, 15), (6, 15), (9, 15), (10, 15)], 'D')
    elif kind == "stepA": put(g, [(5, 14), (10, 14), (4, 15), (5, 15), (10, 15), (11, 15)], 'D')
    elif kind == "stepB": put(g, [(7, 14), (8, 14), (7, 15), (6, 15), (8, 15), (9, 15)], 'D')
    elif kind == "dangle": put(g, [(6, 14), (9, 14), (6, 15), (9, 15)], 'D')
    elif kind == "sit": put(g, [(4, 13), (11, 13), (3, 13), (12, 13)], 'D')
def arms(g, kind):
    if kind is None: return
    if kind == "up": put(g, [(1, 3), (1, 4), (14, 3), (14, 4)], 'D')
    elif kind == "out": put(g, [(0, 6), (0, 7), (15, 6), (15, 7)], 'D')
    elif kind == "flail": put(g, [(0, 4), (1, 5), (15, 9), (14, 10)], 'D')
def rot(g, deg, cx=7.5, cy=7.5, sy=1.0):  # 도트 회전(가까운 칸 샘플) + 세로 찌그러짐
    th = math.radians(deg); c, s_ = math.cos(th), math.sin(th)
    out = [['.'] * 16 for _ in range(16)]
    for y in range(16):
        for x in range(16):
            dx, dy = x + .5 - cx, (y + .5 - cy) / sy
            sx, sy2 = dx * c + dy * s_ + cx, -dx * s_ + dy * c + cy
            ix, iy = math.floor(sx), math.floor(sy2)
            if 0 <= ix < 16 and 0 <= iy < 16: out[y][x] = g[iy][ix]
    return out
def drop(g):  # 그림의 가장 아래 칸이 15번 줄에 닿게 내림
    rows = [''.join(r) for r in g]; last = max(i for i, r in enumerate(rows) if r.strip('.'))
    return shift(g, 15 - last) if last < 15 else g
def shift(g, dy):  # 몸 전체를 위/아래로 (점프·숨쉬기)
    rows = [''.join(r) for r in g]
    if dy < 0: rows = rows[-dy:] + ["." * 16] * (-dy)
    elif dy > 0: rows = ["." * 16] * dy + rows[:-dy]
    return [list(r) for r in rows]
def squash(g):  # 착지 찌그러짐: 위 1줄 빼고 가운데 줄 복제
    rows = [''.join(r) for r in g]
    rows = ["." * 16] + rows[0:4] + rows[5:13] + [rows[12]] + rows[13:15]
    return [list(r[:16]) for r in rows[:16]]

F = {}
def add(name, g): F[name] = [''.join(r) for r in g]

g = grid(); eyes(g); mouth(g); legs(g); add("idle", g)
g = grid(); eyes(g, "closed"); mouth(g); legs(g); add("blink", g)
g = shift(grid(), 1); eyes(shift(g, 0) and g); g = shift(grid(), 1)
g2 = grid(); eyes(g2); mouth(g2); g2 = shift(g2, 1); legs(g2); add("breathe", g2)
# 걷기 (오른쪽 보기: 눈이 오른쪽으로 1칸) — 왼쪽은 CSS로 좌우 반전
for i, (lk, dy) in enumerate([("stepA", 0), ("stand", -1), ("stepB", 0), ("stand", -1)]):
    g = grid(); eyes(g, "open", dx=1); mouth(g, "smile", dx=1); g = shift(g, dy); legs(g, lk); add(f"walk{i}", g)
# 바라보기
for nm, dx, dy in [("lookL", -1, 0), ("lookR", 1, 0), ("lookU", 0, -1)]:
    g = grid(); eyes(g, "open", dx, dy); mouth(g, "smile", dx); legs(g); add(nm, g)
# 표정
g = grid(); eyes(g, "happy"); mouth(g, "open"); blush(g); legs(g); add("happy", g)
g = shift(grid(), -2); eyes(g := shift(grid(), 0), "happy"); g = grid(); eyes(g, "happy"); mouth(g, "open"); blush(g); g = shift(g, -2); legs(g, "dangle"); add("jump", g)
g = grid(); eyes(g, "big"); mouth(g, "o"); legs(g); add("surprised", g)
g = grid(); eyes(g, "open", 1, -1); mouth(g, "wavy"); legs(g); add("thinking", g)
g = grid(); eyes(g, "closed"); mouth(g, "flat"); legs(g, "sit"); g = shift(g, 1); add("sleep", g)
g = grid(); eyes(g, "closed"); mouth(g, "smile"); legs(g, "sit"); g = shift(g, 1); add("sleep2", g)
g = grid(); eyes(g, "big"); mouth(g, "open"); legs(g, "dangle"); add("drag", g)
g = grid(); eyes(g, "happy"); mouth(g, "smile"); blush(g); legs(g); add("pet", g)
g = grid(); eyes(g, "x"); mouth(g, "wavy"); legs(g); add("dizzy", g)
g = grid(); eyes(g); mouth(g); legs(g); g = squash(g); add("land", g)

# ── v3 새 동작 ──
# 낙하산: 팔은 위로 줄을 잡고, 다리는 번갈아 동동
for i, lk in enumerate([[(6, 14), (9, 14), (6, 15), (9, 15)], [(5, 14), (9, 14), (4, 15), (9, 15)], [(6, 14), (10, 14), (6, 15), (11, 15)], [(6, 14), (9, 14), (5, 15), (10, 15)]]):
    g = grid(); eyes(g, "happy" if i % 2 == 0 else "open", 0, 1 if i == 3 else 0); mouth(g, "open" if i == 0 else "smile"); arms(g, "up"); put(g, lk, 'D'); add(f"float{i}", g)
# 넘어지기 (오른쪽으로, 왼쪽은 CSS 반전). 회전 대신 줄마다 밀어(기울임) 도트가 깨지지 않게.
def shear(g, k):  # 위로 갈수록 오른쪽으로 k칸까지 밀기
    rows = [''.join(r) for r in g]; out = []
    for y, r in enumerate(rows):
        d = round(k * (15 - y) / 15); out.append(('.' * d + r)[:16] if d >= 0 else (r[-d:] + '.' * -d))
    return [list(r) for r in out]
def flat(g, h, top_pad=0):  # 몸통을 h줄로 납작하게(아래에 붙임), 옆으로 1칸씩 넓힘
    rows = [''.join(r) for r in g][1:14]
    src = [rows[min(len(rows) - 1, int(i * len(rows) / h))] for i in range(h)]
    wide = [''.join(r[min(15, max(0, round(1 + (x - 0) * 13 / 15)))] for x in range(16)) for r in src]
    out = ['.' * 16] * (16 - h - 1) + wide + ['.' * 16]
    return [list(r) for r in out[:16]]
g = grid(); eyes(g, "big", 0, 0); mouth(g, "o", 0); arms(g, "flail"); put(g, [(10, 14), (11, 15), (12, 15), (4, 13), (3, 13)], 'D'); add("trip0", g)
g = grid(); eyes(g, "open", 1, 1); mouth(g, "o", 1); g = shear(g, 3); arms(g, "flail"); put(g, [(3, 13), (2, 12), (1, 12), (11, 15), (12, 15)], 'D'); add("trip1", g)
g = grid(); eyes(g, "x", 1, 0); mouth(g, "o", 1); g = shift(shear(g, 4), 2); put(g, [(2, 11), (1, 10), (0, 10), (15, 12), (15, 13)], 'D'); add("trip2", g)
# 쿵: 납작
def pancake(legA):
    g = grid(); [put(g, [(x, y)], 'S') for x in range(4, 12) for y in range(5, 10)]
    g = flat(g, 8)
    put(g, [(4, 11), (5, 12), (4, 13), (11, 11), (10, 12), (11, 13)], 'K')  # > <
    put(g, [(7, 12), (8, 12)], 'K'); put(g, [(0, 13), (0, 14), (15, 13), (15, 14)], 'D')  # 팔 쫙
    put(g, legA, 'D'); return g
add("trip3", pancake([(3, 6), (3, 5), (12, 6), (12, 5)]))
add("trip4", pancake([(3, 6), (2, 5), (12, 6), (13, 7)]))
add("trip5", pancake([(3, 6), (4, 5), (12, 6), (11, 5)]))
g = grid(); eyes(g, "closed"); mouth(g, "flat"); g = flat(g, 11); put(g, [(5, 15), (10, 15), (4, 15), (11, 15)], 'D'); add("getup0", g)
g = grid(); eyes(g, "x"); mouth(g, "wavy"); g = shear(g, -1); legs(g); add("getup1", g)
g = grid(); eyes(g, "happy"); mouth(g, "smile"); blush(g); arms(g, "out"); legs(g); add("shake", g)

names = list(F)
Z = 1
sheet = Image.new("RGBA", (16 * len(names), 16), (0, 0, 0, 0))
for i, n in enumerate(names):
    for y, r in enumerate(F[n]):
        for x, ch in enumerate(r):
            if ch in PAL: sheet.putpixel((i * 16 + x, y), PAL[ch] + (255,))
sheet.save(os.path.join(OUT, "wafer-sprites.png"))
json.dump({n: i for i, n in enumerate(names)}, open(os.path.join(OUT, "wafer-sprites.json"), "w"), indent=0)
pv = sheet.resize((sheet.width * 8, 128), Image.NEAREST)
bg = Image.new("RGBA", (pv.width, 128 + 20), (14, 22, 40, 255)); bg.paste(pv, (0, 10), pv); bg.save(os.path.join(OUT, "preview.png"))
print(len(names), names)
