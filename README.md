# Probe 07:41

반도체 아침 브리핑 웹페이지 **Probe 07:41**의 원본 코드 저장소예요.
실제 사이트는 Claude 아티팩트(https://claude.ai/artifact/1XEG8d34UDs93GaXnDau9R)에서 열어요.
신규 소식 DB, AI 채팅, 음성 입력, 토스 시세·주문 연결은 아티팩트 안에서만 작동하므로 이 저장소는 원본 보관과 변경 기록용이에요.

## 폴더
| 폴더 | 내용 |
|---|---|
| `site/` | 게시하는 파일 그대로: `index.html`(=probe-0741.html), `wafer-pet.js`, `photos/`(태그 기본 사진), `wm/`(그날 뉴스 사진, 위키미디어) |
| `scripts/` | 매일 최신화 도구: `update_screen.py`(JSON → 첫 화면), `wiki_photos.py`(위키미디어 사진 검사·다운로드), `check_screen*.js`(Playwright 점검), `gen_images.py`(AI 사진, 지금은 안 씀) |
| `data/` | 날짜별 첫 화면 JSON(`screen-YYYY-MM-DD.json`, 형식 예시는 11-25), 보낸 소식 기록 `seen.md`·`stock-seen.md` |
| `double-check/` | 제미나이 더블체크 스크립트(키 파일은 제외) |
| `mascot/wafer/` | 대표 캐릭터 "웨이퍼" 도트 스프라이트와 동작 코드(v3가 최신) |
| `toss/` | 집 PC용 토스 시세(toss-quotes)·주문(toss-trade) 로컬 MCP 코드(키·설치 파일 제외) |

## 비밀 정보
제미나이 키, 토스 키(`.env`)는 이 저장소에 넣지 않아요. `.gitignore`로 막아 두었어요.

## 매일 흐름
06:13 주식 소식 → 06:57 사이트 최신화(`data/`에 새 JSON → `scripts/update_screen.py` → 점검 → 아티팩트 갱신) → 바뀐 파일을 이 저장소에도 커밋.
