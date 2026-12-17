# 부산 출퇴근 (busan-commute)

부산 고정 출퇴근 루트 전용 **원클릭 실시간 대중교통(버스+지하철) 도착·도착 예정 시각 PWA**.

- 라이브: https://kinam80.github.io/busan-commute/
- 백엔드: https://api.hancum.com/api/transit/... (`Kinam80/office-server-v2`)

## 기본 고정 루트

영도구청 **88-1번** → 중앙동 하차 → 도보 **3분** → 부산 **1호선 중앙역**(양산·노포 방면) → **양산**

페이지를 열자마자 "지금 나가면 몇 분 뒤 버스가 오는지", "환승해서 양산에 몇 시에 도착하는지"를
큰 글씨로 보여 줍니다. 우측 상단 **⚙︎ 루트 관리**에서 출발 정류장(정류장 검색 연동), 버스 노선,
환승역·방면·도보 시간·도착지를 등록·수정·삭제할 수 있으며 `localStorage` 에 저장되고 여러 루트를
탭으로 전환할 수 있습니다.

## 원칙

- **더미 데이터 금지**: 백엔드가 `503 missing_api_key`·404·네트워크 오류를 반환하면 가짜 분/정거장 수를
  띄우지 않고 `—` 와 솔직한 상태 안내 배너 + 재시도 버튼을 보여 줍니다.
- 도착 정보는 20초마다 자동 새로고침되며, 수동 새로고침 버튼과 마지막 업데이트 시각(KST)이 있습니다.
- 웹 알림(화면 유지 기준): **버스 5분 전 알림**, **3정거장 전 알림** 토글. Notification API + Web Audio 비프 폴백.
- PWA: `manifest.webmanifest`, 192/512 PNG 아이콘, Apple touch icon, 서비스 워커(셸·아이콘 캐시, API 는 항상 네트워크).
- AdSense: `ads.txt`, `ca-pub-6398827381664797` 메타·스크립트, 고정 높이(`min-height`) 광고 컨테이너
  2곳(루트 카드 하단 인라인 + 화면 최하단 고정 배너). 광고 단위 슬롯은 `VITE_ADSENSE_SLOT_INLINE`,
  `VITE_ADSENSE_SLOT_ANCHOR` 환경변수로 주입합니다.

## 개발

```bash
npm install
npm run dev        # http://127.0.0.1:5173/busan-commute/
npm test           # vitest
npx tsc --noEmit
npm run build      # dist/
```

- `VITE_API_BASE` (기본 `https://api.hancum.com`)
- `VITE_BASE` (기본 `/busan-commute/`, 로컬 확인 시 `/`)

## 구조

- `src/lib/api.ts` — `/api/transit/{commute,bus/arrivals,bus/stops,subway/next,health}` 클라이언트
  (commute 미구현 시 개별 엔드포인트로 대체, 응답 키 별칭 관대하게 정규화)
- `src/lib/normalize.ts` — 응답 정규화 (없는 값은 null)
- `src/lib/routes.ts` — 기본 루트·localStorage 저장·검증
- `src/lib/notify.ts` — Notification API + Web Audio 비프
- `src/lib/useCommute.ts` — 20초 자동 새로고침 훅
- `src/components/*` — HeroCard, TransitCards, StatusBanner, RouteSheet, AdSlot, RouteTabs, Toggle
- `scripts/gen_icons.py` — PWA 아이콘·og:image 생성

배포: `main` 에 푸시하면 GitHub Actions(`.github/workflows/deploy.yml`)가 테스트·빌드 후 GitHub Pages 로 배포합니다.
