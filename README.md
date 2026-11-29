# 수학 답지 라이브러리

학생별 학습지·교재·단원평가·모의고사 답지를 **직접 분류·검색·열람**하는 개인용 답지 관리 웹앱입니다.
하나의 답지 폴더에 사진 여러 장과 PDF 여러 개를 함께 담고, 왼쪽 트리에서 찾아 가운데 뷰어로 바로 확인한 뒤
아래 메모에 채점 기록을 남길 수 있습니다.

- 계획서: `수학과 202112065 화67 평생교육 빠른 답지 열람 앱 개발 계획서`
- 기술 스택: **Next.js 16 (App Router) + TypeScript + Tailwind CSS 4 + SQLite(로컬 파일) + pdf.js**
- 로그인·서버·클라우드 없이 **이 컴퓨터에서만** 동작합니다. 자료는 `data` 폴더에 저장됩니다.

---

## 1. 핵심 기능

| 영역 | 구현 내용 |
| --- | --- |
| 분류 | 반 추가·이름 변경·보관 / 학생 추가·이름 변경·반 이동·비활성화 / 카테고리 추가·이름 변경·순서 변경·보관 |
| 답지 등록 | 제목·카테고리·반·학생·날짜·학습지 이름·번호·단원·메모, 파일 여러 개를 한 묶음으로 |
| 업로드 | 파일 선택(다중), 드래그 앤 드롭, **Ctrl+V 클립보드 붙여넣기**, 업로드 전 순서 변경·제거 |
| 탐색 | 전체 답지 / 카테고리 / 반 → 학생 → 답지 폴더 트리, 접기·펼치기, 모바일 드로어 |
| 검색 | 제목·학습지명·번호·단원·메모·학생·반·카테고리·날짜를 한 번에 검색 |
| 뷰어 | 이미지 확대/축소·맞춤·회전·전체화면·드래그 이동, PDF 페이지 이동·확대, 썸네일 전환·순서 변경 |
| 메모 | 답지 단위 자동 저장(0.8초 디바운스) + 저장 중/저장됨/실패 상태 표시, 답지 전환 시 유실 방지 |
| 학습 현황 | 전체 답지 수·완료율, 반별·학생별·카테고리별 진행률(프로그레스 바), 최근 완료 목록 |
| 일괄 다운로드 | 목록에서 답지를 선택하거나 현재 반·학생·카테고리의 전체 답지를 ZIP 하나로 다운로드 |
| 다중 선택 | 목록에서 여러 답지를 체크해 완료/미완료 변경, 열기, 인쇄, ZIP, 삭제를 한 번에. 휴지통에서도 같은 방식으로 선택 복구·영구 삭제 |
| 순서 변경 | `직접 정렬`에서 손잡이를 끌어서 놓거나 위/아래 버튼으로 답지 순서를 바꾸고 저장 |
| 단축키 | 목록 `↑↓/j k`, `Enter`, `x`, `Ctrl+A`, `c`, `p`, `Delete`, `?` / 뷰어 `←→`, `Shift+←→`(답지 이동), `PageUp/Down`, `Esc` |
| 인쇄 | 현재 화면 인쇄(메모 포함 A4 1장)와 **선택 답지 전체 인쇄**(모든 파일·PDF 모든 페이지, 진행률 표시) |
| 완료·삭제 | 완료는 **상태만** 변경(파일 보존), 삭제는 **휴지통** → 복구/영구 삭제 분리. 휴지통은 30일 뒤 자동 영구 삭제 |
| 안전장치 | 반·학생·카테고리 삭제 시 자료 보존(보관/재분류/비활성화) 강제, 부분 실패 알림 및 재시도 |
| 백업 | 관리 → 저장소에서 `library.db` + `files/`를 ZIP 하나로 백업하고, 같은 화면에서 복원(복원 전 자동 안전 백업) |

---

## 2. 실행 방법

### 2-1. 준비물

- **Node.js 24 이상** (이 프로젝트는 26.13.1에서 검증)
  - 내장 `node:sqlite` 모듈을 사용하므로 22.5 미만에서는 실행되지 않습니다.
- 별도의 DB 서버, Supabase 계정, 환경변수 설정이 필요 없습니다.

### 2-2. 설치

```bash
cd answer-library
npm install
```

`postinstall`에서 PDF 뷰어용 워커 파일을 `public/`으로 자동 복사합니다.

### 2-3. 실행

```bash
npm run dev      # http://localhost:3000
npm run build    # 프로덕션 빌드
npm run start    # 빌드 결과 실행
npm run typecheck
```

처음 실행하면 `data/library.db`와 `data/files/`가 자동으로 만들어지고,
기본 카테고리(학습지 답지·교재 답지·단원평가·모의고사)가 채워집니다.
접속하면 바로 사용할 수 있으며 회원가입이나 로그인은 없습니다.

---

## 3. 폴더 구조

```
answer-library/
├─ app/
│  ├─ layout.tsx                 # 공통 레이아웃·메타데이터
│  ├─ page.tsx                   # 메인(Workspace 렌더)
│  ├─ globals.css                # 디자인 토큰(Tailwind v4 @theme)
│  └─ api/
│     ├─ library/route.ts        # 모든 데이터 요청을 처리하는 단일 API
│     ├─ backup/route.ts         # 전체 백업 ZIP 다운로드
│     ├─ backup/restore/route.ts # 백업 ZIP 업로드·복원
│     ├─ export/route.ts         # 선택 답지를 ZIP으로 묶어 다운로드
│     └─ files/[...path]/route.ts# 원본·썸네일 파일 읽기(Range 지원)/쓰기/삭제
├─ components/
│  ├─ Workspace.tsx              # 화면 조립 + 데이터 상태 관리
│  ├─ TopBar.tsx                 # 검색·답지 추가·학습 현황·설정
│  ├─ Sidebar.tsx                # 전체/카테고리/반→학생→답지 트리
│  ├─ ListPanel.tsx              # 목록·다중 선택·일괄 작업·드래그 정렬·휴지통
│  ├─ Viewer.tsx                 # 이미지/pdf.js 뷰어 + 썸네일·답지 큐 이동
│  ├─ PrintDialog.tsx            # 선택 답지 전체 페이지 인쇄 준비
│  ├─ MemoPanel.tsx              # 자동 저장 메모
│  ├─ AnswerSetDialog.tsx        # 답지 등록/수정 + 업로드(드래그·붙여넣기)
│  ├─ ManageDialog.tsx           # 반·학생·카테고리·저장소(백업/복원) 관리
│  ├─ DashboardDialog.tsx        # 학습 현황 통계
│  ├─ icons.tsx                  # 인라인 SVG 아이콘
│  └─ ui.tsx                     # 버튼·모달·토스트 등 공통 UI
├─ lib/
│  ├─ server/db.ts               # SQLite 연결·스키마·마이그레이션·데이터 경로
│  ├─ server/library.ts          # 반·학생·답지·검색·통계·일괄 작업·휴지통 정리
│  ├─ server/backup.ts           # 백업 ZIP 생성·복원·안전 백업
│  ├─ server/zip-read.ts         # 백업 ZIP 해제(경로 검증)
│  ├─ server/download.ts         # ZIP에 담을 답지·파일·목록 구성
│  ├─ server/zip.ts              # 외부 라이브러리 없는 ZIP 스트리밍
│  ├─ server/errors.ts           # API 오류 형식
│  ├─ api.ts                     # 브라우저 → /api/library 호출
│  ├─ backup.ts                  # 브라우저 백업 다운로드·복원 업로드
│  ├─ download.ts                # 브라우저 ZIP 다운로드 시작
│  ├─ storage.ts                 # 로컬 파일 URL·업로드·삭제
│  ├─ files.ts                   # 형식·용량 검증, 썸네일, 체크섬, PDF 페이지 수
│  ├─ errors.ts                  # 오류 → 한국어 메시지
│  ├─ types.ts
│  └─ utils.ts
├─ data/                         # ★ 이 컴퓨터에 저장되는 자료 (백업 대상)
│  ├─ library.db                 # 목록·메모·상태·정렬 순서 등 기록
│  ├─ files/answer-sets/<setId>/ # 원본 사진·PDF + thumbs/ 썸네일
│  └─ backups/safety-*/          # 복원 전 자동 보관본(최근 3개)
├─ public/pdf.worker.min.mjs     # postinstall에서 자동 복사
└─ scripts/copy-pdf-worker.mjs
```

---

## 4. 데이터 모델

| 표 | 핵심 필드 | 역할 |
| --- | --- | --- |
| `classes` | id, name, sort_order, archived_at | 반 |
| `students` | id, name, memo, active | 학생 (반 소속과 분리) |
| `class_students` | class_id, student_id, joined_at, left_at | 반 소속 이력 (현재 소속 = `left_at is null`) |
| `answer_categories` | id, name, sort_order, archived_at | 사용자 정의 카테고리 |
| `answer_sets` | title, category_id, student_id, class_id, answer_date, worksheet_name/number, chapter, status, memo, sort_order, deleted_at | 화면의 논리적 "답지 폴더" |
| `answer_files` | answer_set_id, storage_path, mime_type, file_size, sort_order, page_count, thumbnail_path, checksum | 폴더 안의 이미지/PDF 각각 |

설계 포인트

- 모든 데이터는 이 컴퓨터의 `data/library.db`(SQLite)에만 저장되며 외부로 전송되지 않습니다.
- 파일 경로는 이름이 아니라 ID 기반입니다: `files/answer-sets/{answer_set_id}/{file_id}` (썸네일은 `.../thumbs/{file_id}.jpg`).
  학생 이름이나 파일 이름이 바뀌어도 연결이 깨지지 않습니다.
- `answer_sets.class_id` 는 **등록 당시의 반**을 보존합니다. 학생이 반을 옮겨도 과거 답지의 위치는 그대로입니다.
- 완료는 `status`, 삭제는 `deleted_at`(휴지통)으로 분리되어 서로 영향을 주지 않습니다.
- 수동 정렬은 `answer_sets.sort_order`(10 간격)에 저장하며, 새 답지는 목록 맨 뒤에 추가됩니다.
- 휴지통의 `deleted_at`이 30일을 넘으면 서버가 원본 파일과 함께 자동 영구 삭제합니다(실행 중 1시간 간격 확인).
- 학습 현황은 완료 상태(`status = 'completed'`)를 기준으로 집계하며 휴지통 자료는 제외합니다.

---

## 5. 계획서 기능 체크리스트

| 계획서 항목 | 상태 | 구현 위치 |
| --- | --- | --- |
| 반·학생·카테고리 추가/편집/제거 | 완료 | `ManageDialog.tsx` |
| 하나의 답지에 사진 여러 장 + PDF 여러 개 | 완료 | `AnswerSetDialog.tsx` |
| 파일 선택 / 드래그 앤 드롭 / Ctrl+V | 완료 | `AnswerSetDialog.tsx` |
| 상단 고정 검색 + 답지 추가 | 완료 | `TopBar.tsx` |
| 반 → 학생 → 답지 트리, 선택 시 가운데 전환 | 완료 | `Sidebar.tsx` |
| 이미지 확대·축소·맞춤·전체화면·이전/다음 | 완료 | `Viewer.tsx` |
| PDF 페이지 이동·확대 | 완료 | `Viewer.tsx` (pdf.js) |
| 답지 단위 메모 저장·유지 | 완료 | `MemoPanel.tsx` |
| 학생별·반별 학습 현황 대시보드 | 완료 | `DashboardDialog.tsx`, `lib/server/library.ts` |
| 완료와 삭제 분리, 휴지통·복구·영구 삭제 | 완료 | `Workspace.tsx`, `lib/api.ts` |
| 반/학생/카테고리 제거 시 자료 보호 | 완료 | `lib/server/library.ts`, `ManageDialog.tsx` |
| 학생·반·카테고리·날짜·제목·학습지명·번호 검색 | 완료 | `lib/server/library.ts` |
| 로컬 저장(서버·로그인 없음) | 완료 | `lib/server/db.ts`, `app/api/library/route.ts` |
| 모바일 탐색창 열기/닫기 | 완료 | `Workspace.tsx` |
| 썸네일 생성 | 완료 | `lib/files.ts` |
| 선택 답지 일괄 다운로드 | 완료 | `ListPanel.tsx`, `app/api/export/route.ts` |
| 다중 선택 일괄 상태·삭제·열기·인쇄 | 완료 | `ListPanel.tsx`, `Workspace.tsx`, `lib/server/library.ts` |
| 끌어서 놓기 순서 변경 | 완료 | `ListPanel.tsx`, `answer_sets.sort_order` |
| 키보드 단축키·도움말 | 완료 | `ListPanel.tsx`, `Viewer.tsx`, `Workspace.tsx` |
| PDF 전체 페이지 일괄 인쇄 | 완료 | `PrintDialog.tsx`, `app/globals.css` |
| 휴지통 30일 자동 영구 삭제 | 완료 | `purgeExpiredTrash`, `app/api/library/route.ts` |
| 전체 백업 ZIP·복원 UI | 완료 | `lib/server/backup.ts`, `ManageDialog.tsx` |
| 인쇄 최적화(@media print) | 완료 | `Viewer.tsx`, `MemoPanel.tsx`, `app/globals.css` |
| 무결성/부분 실패 처리 | 부분 | 업로드 롤백·재시도, 영구 삭제 실패 시 DB 유지 |
| 자동 테스트 | 미구현 | 수동 테스트 절차는 아래 6절 참고 |

---

## 6. 테스트 절차 (수동)

1. **분류** — 반 `A반` 생성 → 학생 `김민수` 추가(A반) → 카테고리 `학습지 답지` 생성. 이름을 바꿔도 목록이 유지되는지 확인.
2. **사진 5장** — 답지 추가에서 이미지 5장을 선택/드래그 → 왼쪽 트리에 **폴더 1개**만 생기고 뷰어에서 1/5 … 5/5 로 넘어가는지 확인.
3. **PDF** — PDF를 추가해 페이지 이동·확대가 되는지 확인.
4. **Ctrl+V** — 캡처 후 등록 창에서 `Ctrl+V` → 대기 목록에 추가되고 저장 후 다시 열리는지 확인.
5. **순서 변경** — 썸네일의 ‹ › 로 순서를 바꾸고 새로고침해도 유지되는지 확인.
6. **메모** — 메모 입력 후 1초 내 "저장됨" 표시, 다른 답지로 이동했다가 돌아와도 유지되는지 확인.
7. **완료** — 완료 처리 후 파일·메모가 그대로이고 상태만 바뀌는지 확인.
8. **학습 현황** — 대시보드의 전체 완료율·반별·학생별 수치가 실제 목록과 같은지 확인. 반/학생을 클릭하면 해당 목록으로 이동하는지 확인.
9. **일괄 다운로드** — 반 목록에서 답지를 2개 선택해 `선택 2개 ZIP`을 받고, 압축을 풀어 폴더·파일명과 `_목록.txt`가 맞는지 확인. 선택하지 않은 상태에서는 `전체 ZIP`이 동작하는지 확인.
10. **다중 선택** — 목록에서 답지 2~3개를 체크해 `완료/미완료`, `열기`, `인쇄`, `ZIP`, `삭제`가 선택한 수만큼 동작하는지 확인. `열기`는 뷰어에서 `1/3` 표시와 `Shift+←→`로 답지를 넘길 수 있어야 합니다.
11. **직접 정렬** — 정렬을 `직접 정렬`로 바꾸고 손잡이를 끌어 순서를 바꾼 뒤 새로고침해도 유지되는지, 위/아래 버튼도 같은 순서를 저장하는지 확인.
12. **단축키** — `?`로 도움말을 열고, 목록에서 `↑↓`, `Enter`, `x`, `c`, `p`, `Delete`, `Ctrl+A`가 동작하는지 확인.
13. **인쇄** — 답지를 연 뒤 `현재 화면`은 지금 페이지+메모가 A4 한 장에 담기는지, `전체 인쇄`는 모든 파일·PDF 모든 페이지가 준비되어 페이지 수만큼 인쇄되는지 확인. 목록에서 선택 후 `인쇄`도 같은 방식인지 확인.
14. **삭제/복구** — 휴지통으로 이동 → 목록에서 사라짐 → 휴지통에서 복구 → 다시 보임. 휴지통에서 2개를 선택해 `영구 삭제`하면 확인 창에 선택 수가 표시되는지 확인.
15. **30일 자동 삭제** — 휴지통의 D-day 배지가 30일 기준으로 표시되는지 확인. (개발 확인 시 `deleted_at`을 31일 전으로 바꾼 뒤 `trash.purgeExpired`를 호출하면 파일까지 지워집니다.)
16. **백업** — 관리 → 저장소에서 `전체 백업 ZIP 내려받기`를 눌러 ZIP을 받고, 압축 안에 `library.db`, `files/`, `_백업정보.txt`가 있는지 확인.
17. **복원** — 새 답지를 하나 더 만든 뒤 위 ZIP을 선택해 복원. 새 답지가 사라지고 백업 시점 자료가 돌아오며, `data/backups/safety-*`에 이전 자료가 보관되는지 확인.
18. **카테고리 보호** — 답지가 있는 카테고리 삭제 시 재분류를 요구하는지 확인.
19. **공용 답지** — 학생 없이 등록한 답지가 카테고리 아래에 나타나는지 확인.

---

## 7. 백업과 복원

### 7-1. 앱에서 백업·복원 (권장)

**관리 → 저장소** 탭에서 다음을 할 수 있습니다.

- **전체 백업 ZIP 내려받기** — `data/library.db` 스냅샷과 `data/files/` 원본·썸네일을 ZIP 하나로 묶어 내려받습니다.
- **백업에서 복원** — 이 앱에서 만든 ZIP을 선택하면 현재 자료를 그 ZIP의 상태로 교체합니다.
  - 복원 전 현재 자료는 `data/backups/safety-YYYYMMDD-HHMMSS/`에 자동 보관됩니다.
  - 안전 백업은 최근 3개까지 유지됩니다.
  - 복원 중 문제가 생기면 기존 자료로 자동 롤백합니다.
  - 복원이 끝나면 화면이 자동으로 새로 고쳐집니다.
- **목록 JSON만 내보내기** — 원본 파일 없이 목록·메모만 확인할 때 사용합니다.

백업 ZIP은 4GB 이하만 지원합니다. 파일이 많으면 카테고리·반 단위로 나누어 보관하는 편이 안전합니다.

### 7-2. 폴더 복사

백업 대상은 **`answer-library/data` 폴더 하나**입니다.

- `data/library.db` — 반·학생·카테고리·답지 목록·메모·완료 상태·정렬 순서
- `data/files/` — 업로드한 원본 사진·PDF와 썸네일
- `data/backups/` — 앱에서 복원할 때 만든 안전 백업

앱을 종료한 뒤 `data` 폴더를 통째로 복사해 두어도 됩니다.
복원할 때는 기존 `data` 폴더를 같은 위치에 되돌려 놓고 앱을 다시 실행하면 됩니다.
`data` 폴더는 `.gitignore`에 포함되어 있어 소스 저장소에는 올라가지 않습니다.

> 관리 → 저장소 탭의 **목록 JSON만 내보내기**는 메타데이터만 보관합니다.
> 원본 파일까지 복구하려면 전체 백업 ZIP이나 `data` 폴더를 함께 백업해야 합니다.

---

## 8. 알려진 제약

- HEIC/HEIF 사진은 브라우저에서 디코딩이 보장되지 않아 **JPG/PNG 변환 후 업로드**하도록 안내합니다.
- 파일 1개당 최대 25MB입니다.
- ZIP 다운로드는 한 번에 답지 500개·파일 8,000개·약 3.6GB까지 지원합니다. 더 큰 범위는 반이나 학생 단위로 나누어 받아 주세요.
- ZIP은 무압축(Store)으로 만들어지며, 이미지·PDF 특성상 용량은 원본 합계와 비슷합니다.
- PDF 미리보기는 pdf.js로 직접 렌더링하며, 큰 PDF는 화면 픽셀 상한을 두어 메모리 사용을 줄입니다. 암호화된 PDF는 열리지 않을 수 있습니다.
- `전체 인쇄`는 한 번에 최대 400페이지까지 준비합니다. 더 많으면 선택을 나누어 인쇄해 주세요.
- `현재 화면` 인쇄는 지금 보고 있는 이미지 1장 또는 PDF 현재 페이지 1장 + 메모만 출력합니다. 여러 페이지는 `전체 인쇄`를 사용하세요.
- 일괄 인쇄는 페이지를 이미지로 준비하므로 파일이 많으면 준비 시간과 메모리가 늘어납니다.
- 인쇄 미리보기는 브라우저(Chrome/Edge)의 인쇄 대화상자를 사용합니다. 용지·여백·배율은 대화상자에서 조정하고, 이미지가 흐리게 나오면 `배경 그래픽` 옵션을 켜 주세요.
- 휴지통 자동 삭제는 앱 서버가 실행 중일 때 한 시간에 한 번 확인합니다. 앱이 꺼져 있으면 다음 실행 후 정리됩니다.
- 기본 설정은 이 컴퓨터에서만 접근할 수 있습니다. 외부에서 접속하려면 [`deploy/README.md`](deploy/README.md)의 Cloudflare Tunnel 절차를 따르세요. (앱 자체 로그인이 없으므로 Cloudflare Access 인증 필수)
- 앱을 여러 창에서 동시에 열고 같은 자료를 수정하면 마지막 저장 내용이 남을 수 있습니다.
- 자동 테스트는 포함되어 있지 않습니다(수동 절차는 6절).

---

## 9. 외부 접속 (배포)

소스는 GitHub에 두고, 실제 서비스는 집 PC에서 실행하면서 Cloudflare Tunnel로 외부에 여는 구성을 지원합니다.

- 전체 절차: [`deploy/README.md`](deploy/README.md)
- 실행 스크립트: `scripts/start-prod.cmd`
- 로그온 자동 시작: `scripts/install-autostart.ps1` (관리자) 또는 `scripts/install-startup-shortcut.ps1` (관리자 불필요)
- 데이터 위치 변경: `.env.local`에 `ANSWER_LIBRARY_DATA_DIR=...` 지정 (기본 `./data`)

### 데스크톱 앱처럼 실행

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\make-icon.ps1       # 아이콘 생성
powershell -ExecutionPolicy Bypass -File .\scripts\create-shortcut.ps1 # 바탕화면·시작메뉴 등록
```

- 바탕화면의 **수학 답지 라이브러리** 아이콘을 더블클릭하면 서버가 자동 시작되고, 브라우저 UI 없이 앱 창으로 열립니다.
- 서버 종료: `scripts\stop-app.cmd`

> ⚠️ OneDrive 동기화 폴더에서 SQLite를 실행하면 DB가 손상될 수 있습니다.
> 배포용 사본은 `C:\answer-library`처럼 OneDrive 밖에 두는 것을 권장합니다.
