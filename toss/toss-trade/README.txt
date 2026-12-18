토스증권 반자동 주문 (toss-trade) — 집 PC 전용

1. 먼저 토스증권 WTS > 설정 > Open API 에서 키를 재발급 (예전 키는 채팅에 노출됨)
2. "토스주문-설치.bat" 더블클릭 → 새 키 넣기(y) → 계좌 연결 시험
3. 구성 편집으로 연 claude_desktop_config.json 에 toss-trade 가 있는지 확인, 없으면 화면에 나온 줄 추가
4. Claude 앱 완전히 종료 후 다시 실행 → Probe 07:41 > MARKET ROOM > TRADE DESK

한도 (%USERPROFILE%\toss-trade\.env, 메모장으로 고치면 바로 반영)
  SEED_KRW=500000          보유 평가액 + 오늘 매수 합계 ≤ 50만원
  MAX_PER_SYMBOL_KRW=100000 종목당 보유 + 오늘 매수 + 이번 주문 ≤ 10만원
  MAX_ORDER_KRW=100000     1회 주문
  PRICE_BAND_PCT=2         지정가가 현재가 ±2% 안일 때만
  지정가(LIMIT, 당일)만, Probe 종목 31개만, 매매 정지 스위치(STOP 파일)
주문 기록: %USERPROFILE%\toss-trade\orders.log

[11/18 메모] 집 PC의 toss-trade는 그 PC에서 직접 v1.3.0으로 고쳤어요(미국 금액 매수·소수점 매도, toss_signals 매수/매도 점수, toss_exit_check, strategy.json, 감시-시작.bat 손절/익절 확인창).
이 폴더의 server.mjs와 설치기는 아직 v1.2.1이에요. 다시 설치하면 집 PC의 v1.3.0을 덮어쓰니 실행하지 마세요. 이전 버전 백업: 집 PC toss-trade\server.backup-v1.2.1.mjs
