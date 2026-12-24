#!/usr/bin/env python3
"""Probe 07:41 첫 화면(뉴스 다이·전광판·일정·면접 한 줄·날짜)을 JSON 한 파일로 바꿔 넣는 스크립트.

사용: python3 -I update_screen.py screen-YYYY-MM-DD.json [시험할 다른 html 경로]
JSON 모양은 같은 폴더의 screen-2026-11-25.json 예시를 따를 것.
- news: 3~8건. 각 항목 {id, tag, bin(1 기업·시장/2 메모리 가격/3 수출·거시/4 파운드리), date "MM.DD",
        stage(design/memory/foundry/trade/macro), issue(선택, 위험 다이), title, short, facts[], why, src[[이름,url]]}
        x, y는 비워 두면 자리를 자동 배정.
- quotes: [[이름, 가격문자열 또는 "", 등락률 숫자, "MM/DD"]]
- quoteNote: 전광판 주석 한 줄, quoteSrc: 출처 li HTML 목록용 [[설명, [[이름,url],...]]]
- steps: [{step,title,sub,when(ISO 또는 null),label}]
- reticle: {quote: HTML(<mark> 허용), basis: 문자열}
- news의 focus(선택): 사진에서 꼭 보여야 할 곳 "가로% 세로%". 카드 사진은 2.4:1로 잘리므로 인물·세로 사진은 꼭 지정(예: 얼굴이 위쪽이면 "50% 10%")
- export: 수출 그래프. {asOf "YYYY-MM-DD"(발표일), period "12월 1~20일", unit "억 달러", now {label,value}, prev {label,value,est(계산값이면 true)}, text, src[[이름,url]]}
  빼면 지난 그래프가 그대로 남으므로 매일 넣을 것(새 발표가 없으면 어제 것 그대로).
- eyebrowDate: "11월 25일 수요일", checked: "11.25 08:07"
"""
import json, re, sys, shutil, html

P = sys.argv[2] if len(sys.argv) > 2 else '/mnt/project-files/semi-brief/web/probe-0741.html'
SLOTS = [(-1, -3), (2, -4), (-4, -1), (1, 2), (4, 3), (-2, 4), (3, -1), (-4, 2)]
STAGES = {"design", "memory", "foundry", "trade", "macro"}

d = json.load(open(sys.argv[1], encoding='utf8'))
s = open(P, encoding='utf8').read()
shutil.copy(P, P + '.prev')

news = d['news']
assert 3 <= len(news) <= 8, 'news는 3~8건'
used = {(n['x'], n['y']) for n in news if 'x' in n}
free = [xy for xy in SLOTS if xy not in used]
for n in news:
    assert n['stage'] in STAGES and n['bin'] in (1, 2, 3, 4), n['id']
    for k in ('id', 'tag', 'date', 'title', 'short', 'facts', 'why', 'src'):
        assert n.get(k), (n.get('id'), k)
    if 'x' not in n:
        n['x'], n['y'] = free.pop(0)
    n.setdefault('img', '')
    assert re.fullmatch(r'\d{1,3}% \d{1,3}%', n.get('focus') or '50% 50%'), (n['id'], 'focus')

J = lambda v: json.dumps(v, ensure_ascii=False)

def swap(start, end_pat, body):
    global s
    i0 = s.index(start)
    i1 = s.index(end_pat, i0)
    s = s[:i0] + body + s[i1:]

items = []
for n in news:
    keys = ['id', 'img', 'tag', 'bin', 'x', 'y', 'date', 'stage'] + (['issue'] if n.get('issue') else []) + ['title', 'short', 'facts', 'why', 'src'] + (['photo'] if n.get('photo') else []) + (['focus'] if n.get('focus') else [])
    items.append('    {' + ', '.join(f'{k}: {J(n[k])}' for k in keys) + '},')
swap('  const NEWS = [', '\n  ];', '  const NEWS = [\n' + '\n'.join(items))

swap('  const STEPS = [', '\n  ];', '  const STEPS = [\n' + '\n'.join('    ' + J(x) + ',' for x in d['steps']))
swap('  const QUOTES = [', '\n  ];', '  const QUOTES = [\n' + '\n'.join('    ' + J(q) + ',' for q in d['quotes']))
s = re.sub(r'// 종가 기준\(실시간 아님\)\.[^\n]*', '// 종가 기준(실시간 아님). ' + d['quoteNote'], s, count=1)

N = str(len(news))
for pat, rep in [
    (r'확인 시각 <em>[^<]*</em>', f'확인 시각 <em>{d["checked"]}</em>'),
    (r'Morning Probe · [^<]*판', f'Morning Probe · {d["eyebrowDate"]} 판'),
    (r'<span class="num">\d+</span>개 다이가', f'<span class="num">{N}</span>개 다이가'),
    (r'<small>Pass die</small><strong>\d+</strong>', f'<small>Pass die</small><strong>{N}</strong>'),
    (r'뉴스 \d+건이 표시된 웨이퍼 맵', f'뉴스 {N}건이 표시된 웨이퍼 맵'),
    (r'원문을 열어 숫자를 맞춰 본 \d+건', f'원문을 열어 숫자를 맞춰 본 {N}건'),
    (r'오늘 브리핑 \d+건을 읽고 답합니다', f'오늘 브리핑 {N}건을 읽고 답합니다'),
]:
    s, c = re.subn(pat, rep, s, count=1)
    assert c == 1, pat

q0 = s.index('<blockquote id="quote">') + len('<blockquote id="quote">')
s = s[:q0] + d['reticle']['quote'] + s[s.index('</blockquote>', q0):]
b0 = s.index('<div class="basis">', q0) + len('<div class="basis">')
s = s[:b0] + html.escape(d['reticle']['basis'], quote=False) + s[s.index('</div>', b0):]

li = '\n'.join('        <li>' + html.escape(lab, quote=False) + ': ' + ', '.join(
    f'<a href="{html.escape(u)}" target="_blank" rel="noopener">{html.escape(t, quote=False)}</a>' for t, u in links) + '</li>'
    for lab, links in d['quoteSrc'])
f0 = s.index('<div><h4>시장 종가 (전광판)</h4><ol>') + len('<div><h4>시장 종가 (전광판)</h4><ol>')
s = s[:f0] + '\n' + li + '\n      ' + s[s.index('</ol>', f0):]

if d.get('export'):
    e = d['export']
    E = lambda t: html.escape(str(t), quote=False)
    top = max(e['now']['value'], e['prev']['value'])
    step = next(k for k in (10, 25, 50, 100, 150, 200, 250, 500, 1000, 2500) if k * 4 >= top)
    num = lambda v: f'{v:g}'
    bar = lambda x, now: (f'          <div class="bar-row{" now" if now else ""}"><span>{E(x["label"])}</span><div class="bar-track"><div class="bar-fill" '
        f'style="--c:var({"--bin3" if now else "--fg-3"});--w:{x["value"] / (step * 4) * 100:.2f}%"><b>{"약 " if x.get("est") else ""}{num(x["value"])}</b></div></div></div>')
    ticks = ''.join(f'<span>{num(step * k)}{"억$" if k == 4 else ""}</span>' for k in range(5))
    body = f'''<!--EXPORT-->
    <div class="wrap export" data-asof="{E(e['asOf'])}">
      <div>
        <div class="eyebrow">{E(e['period'])} 반도체 수출</div>
        <div class="big-num">{num(e['now']['value'])}<small>{E(e['unit'])}</small></div>
        <p>{E(e['text'])}</p>
      </div>
      <div>
        <div class="bars">
{bar(e['prev'], False)}
{bar(e['now'], True)}
        </div>
        <div class="scale" aria-hidden="true"><span></span><div>{ticks}</div></div>
      </div>
    </div>
    '''
    i0 = s.index('<!--EXPORT-->'); s = s[:i0] + body + s[s.index('<!--/EXPORT-->'):]
    links = ', '.join(f'<a href="{html.escape(u)}" target="_blank" rel="noopener">{E(t)}</a>' for t, u in e['src'])
    s, c = re.subn(r'<h4>수출 차트</h4><ol>.*?</ol>', lambda m: f'<h4>수출 차트</h4><ol><li>{E(e["period"])} 수출: {links}</li></ol>', s, count=1, flags=re.S)
    assert c == 1, 'export src'

# 첫 화면의 '중복 제거 기록' 숫자는 seen.md에 적힌 항목 수 (예전엔 58로 고정돼 있었음)
try:
    seen_n = sum(l.startswith('- ') for l in open('/mnt/project-files/semi-brief/seen.md', encoding='utf8'))
    s = re.sub(r'(<small>중복 제거 기록</small><strong>)\d+', lambda m: m[1] + str(seen_n), s)
except OSError as e:
    print('seen.md를 못 읽어 중복 제거 기록 숫자는 그대로 둠:', e)
open(P, 'w', encoding='utf8').write(s)
print('ok', N, 'news')
