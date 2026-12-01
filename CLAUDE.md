# CLAUDE.md

아버지를 위한 주식 도우미 (Next.js 15 + Supabase). 사용자는 한국어로 소통합니다. 화면 문구·주석도 한국어로 씁니다.

## 코드 작업 전에 꼭 볼 것

- **[ARCHITECTURE.md](./ARCHITECTURE.md)** 에 폴더 지도와 **공용 컴포넌트·모듈 목록**이 있습니다. 작업 전에 읽고, 이미 있는 조각을 재사용하세요.
  - 기사 목록에서 본문 보기 → `components/news/NewsReaderSheet`
  - 칩 줄 → `components/ui/ChipGroup`, 새로고침 → `ui/RefreshButton`, 오류·빈 목록·안내 → `ui/Notice`, 로딩 → `ui/Skeleton`, [X] → `ui/CloseButton`
  - 팝업 Esc·초점·스크롤 잠금 → `lib/client/useDialog`
  - 데이터 불러오기 + 캐시 → `lib/client/useStockResource` (레이더는 `useRadarData`)
  - 금액·% → `lib/format/money`, 시각·날짜 글자 → `lib/format/date`, 한국 시간 계산 → `lib/time/kst`
- 같은 모양·동작을 두 번째로 만들게 되면 공용 조각으로 옮기고, ARCHITECTURE.md 표에 한 줄 추가하세요.
- 쓰는 곳이 없어진 코드는 남겨 두지 말고 지웁니다.

## 지켜야 할 것

- 숫자 판단(재무 신호등, 차트 지표, 공시 위험도)은 `lib/analysis/` 코드로만 합니다. Gemini 는 문장만 만들고, 코드가 준 사실에 없는 숫자는 버립니다.
- 큰 글씨·고령 사용자 기준: 누름 영역 최소 48px(`min-h-12`), 글자 크기는 rem 단위.
- 서버는 UTC 이므로 날짜는 `lib/time/kst.ts` 로 계산합니다.

## 확인

```bash
npm run lint && npm test && npm run build
```
