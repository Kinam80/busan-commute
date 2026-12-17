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

- `src/lib/api.ts` — `/api/transit/{commute,bus/arrivals,bus/stops,subway/next,health}` 클라이언트.
  `office-server-v2` `routers/transit.py` 계약 그대로의 질의 이름(`bus_stop_id`, `bus_line`, `bus_line_id`,
  `walk_min`, `board_station`, `board_direction`, `dest_station` / `bstopid`, `arsno`, `lineid`, `route_no` /
  `scode`, `direction`)을 사용합니다. `/commute` 응답에는 도착 목록이 없어 `arrivals`·`subway/next` 로 보강하고,
  `/commute` 이 아직 없으면(404) 개별 엔드포인트로 대체합니다. 응답 키 별칭도 관대하게 정규화합니다.
- `src/lib/normalize.ts` — 응답 정규화 (없는 값은 null): `arrive_at`, `total_min`, `legs[]`, `low_plate1`, `car_no1`,
  `minutes_left`, `toward` 등 실제 백엔드 필드와 호환 별칭을 모두 읽습니다.
- `src/lib/routes.ts` — 기본 루트·localStorage 저장·검증 (기본 중앙역 scode `112`)
- `src/lib/notify.ts` — Notification API + Web Audio 비프
- `src/lib/useCommute.ts` — 20초 자동 새로고침 훅
- `src/components/*` — HeroCard, TransitCards, StatusBanner, RouteSheet, AdSlot, RouteTabs, Toggle
- `scripts/gen_icons.py` — PWA 아이콘·og:image 생성
- `scripts/verify_live.py` — 390×844 라이브 검증(Playwright) + 스크린샷

## 배포

GitHub Pages 는 `gh-pages` 브랜치(루트)를 소스로 씁니다. `main` 을 고친 뒤:

```bash
bash scripts/deploy-gh-pages.sh   # tsc + vitest + build 후 gh-pages 브랜치로 push
```

GitHub Actions 워크플로 파일은 `.github/workflows/deploy.yml` 대신 `docs/github-actions-deploy.yml` 에 보관해 두었습니다
(현재 Pickle GitHub 연결에는 workflow 파일 푸시 권한이 없어 gh-pages 방식으로 배포합니다).
워크플로 권한이 있는 계정에서 그 파일을 `.github/workflows/deploy.yml` 로 복사하면 Actions 자동 배포로 바꿀 수 있습니다.
