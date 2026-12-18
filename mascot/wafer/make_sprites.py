#!/usr/bin/env python3
"""웨이퍼 캐릭터 스프라이트 시트 만들기 (16x16 도트, 한 줄로 이어 붙임).
출력: wafer-sprites.png (프레임 16칸 x N), wafer-sprites.json (이름 → 칸 번호), preview.png (8배 확대 미리보기)
"""
from PIL import Image
import json, os
OUT = os.path.dirname(os.path.abspath(__file__))
PAL = {'S': (143, 211, 255), 's': (86, 160, 220), 'W': (255, 255, 255), 'K': (24, 28, 48),
       'P': (255, 120, 160), 'R': (230, 70, 90), 'D': (40, 48, 70), 'Y': (255, 220, 110)}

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
