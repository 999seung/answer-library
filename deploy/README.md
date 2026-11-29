# 외부 접속 배포 가이드 (집 PC + Cloudflare Tunnel)

이 문서는 **소스는 GitHub에**, **실제 서비스는 집 PC에서** 돌리면서
`https://answers.example.com` 같은 주소로 외부에서 접속하는 방법을 설명합니다.

```
[외부 브라우저]
      │  HTTPS
      ▼
[Cloudflare Access]  ← 이메일 OTP 로그인 (여기서 한 번 막아 줌)
      │
      ▼
[Cloudflare Tunnel]  ← 집 PC에서 cloudflared가 바깥으로 연결
      │  http://localhost:3000
      ▼
[집 PC의 Next.js 서버] ── data/library.db + data/files (집 PC에만 저장)
```

- 로그인·DB·파일은 **집 PC에 그대로** 있습니다. Cloudflare에는 자료가 저장되지 않습니다.
- 집 PC가 꺼지거나 절전 상태면 사이트도 열리지 않습니다.

---

## 0. 준비물

| 항목 | 설명 |
| --- | --- |
| Node.js 24 이상 | 이미 26.13.1 설치되어 있음 |
| 도메인 1개 | Cloudflare에 연결된 도메인 필요 (예: `example.com`) |
| Cloudflare 계정 | 무료 플랜으로 충분 (Zero Trust 무료: 사용자 50명까지) |
| GitHub 계정 | 소스 보관용. 저장소는 **Private** 권장 |

> 도메인이 없다면 `cloudflared tunnel --url http://localhost:3000`으로
> 임시 `*.trycloudflare.com` 주소를 만들 수 있지만, **주소가 매번 바뀌고 로그인이 없어**
> 테스트용으로만 쓰세요.

---

## 1. GitHub에 소스 올리기

### 1-1. OneDrive 밖으로 복사 (권장)

현재 프로젝트가 **OneDrive 동기화 폴더** 안에 있습니다.
SQLite는 실행 중 `library.db-wal` 파일을 계속 쓰는데, OneDrive가 이를 동기화하면
**DB가 깨질 수 있습니다.** 배포 전에 OneDrive 밖으로 옮기는 것을 강력히 권합니다.

```powershell
# 개발 서버를 먼저 끈 뒤 실행
robocopy "C:\Users\chgu1\OneDrive\바탕 화면\평생교육\answer-library" "C:\answer-library" /E /XD node_modules .next
cd C:\answer-library
npm.cmd install
```

이후 모든 명령은 `C:\answer-library`에서 실행합니다.
(데이터를 꼭 OneDrive에 두고 싶다면 `.env.local`에
`ANSWER_LIBRARY_DATA_DIR=C:\answer-library-data`를 지정해 DB만 밖으로 뺄 수 있습니다.)

### 1-2. Git 저장소 만들기

```powershell
cd C:\answer-library
git init
git add .
git commit -m "수학 답지 라이브러리"
```

커밋 전에 개인 자료가 빠졌는지 확인합니다.

```powershell
git status --short
git ls-files data        # 아무것도 나오지 않아야 정상
```

### 1-3. GitHub에 push

GitHub에서 **빈 Private 저장소**를 만든 뒤:

```powershell
git remote add origin https://github.com/<아이디>/<저장소>.git
git branch -M main
git push -u origin main
```

> `gh` CLI를 설치했다면 `gh repo create <이름> --private --source . --push` 한 줄로 끝납니다.

---

## 2. 집 PC에서 프로덕션 모드로 실행

```powershell
cd C:\answer-library
npm.cmd ci          # 최초 1회 (package-lock 기준 설치)
npm.cmd run build
npm.cmd start       # http://localhost:3000
```

브라우저에서 `http://localhost:3000`이 열리는지 확인합니다.

### 2-1. 로그온 시 자동 시작

**방법 A — 작업 스케줄러 (관리자 PowerShell 필요)**

```powershell
# PowerShell을 "관리자 권한으로" 연 뒤 실행
powershell -ExecutionPolicy Bypass -File .\scripts\install-autostart.ps1
```

- `AnswerLibrary` 작업이 만들어지고, 다음 로그온부터 `npm start`가 자동 실행됩니다.
- 해제: `Unregister-ScheduledTask -TaskName "AnswerLibrary" -Confirm:$false`
- 코드를 수정했다면 `npm.cmd run build`를 다시 실행해야 반영됩니다.

**방법 B — 시작프로그램 바로가기 (관리자 권한 불필요)**

`액세스가 거부되었습니다` 오류가 나면 이 방법을 쓰세요.

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\install-startup-shortcut.ps1
```

- 시작프로그램 폴더에 바로가기를 만들어 로그온 시 최소화 상태로 실행합니다.
- 해제: `Remove-Item (Join-Path ([Environment]::GetFolderPath("Startup")) "AnswerLibrary.lnk")`

### 2-2. 절전 끄기 (항상 접속하려면)

```powershell
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0
```

노트북이라면 덮개를 닫아도 꺼지지 않도록 전원 설정을 조정하세요.

### 2-3. 바탕화면 앱 아이콘 (선택)

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\make-icon.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\create-shortcut.ps1
```

- 바탕화면·시작메뉴에 **수학 답지 라이브러리** 아이콘이 생깁니다.
- 더블클릭하면 서버가 꺼져 있을 때 자동으로 켜고, Chrome/Edge **앱 모드** 창으로 엽니다.
- 서버 종료: `scripts\stop-app.cmd`

---

## 3. Cloudflare Tunnel 연결

대시보드에서 만드는 **원격 관리형 터널**이 가장 간단합니다. (config 파일 불필요)

1. Cloudflare Zero Trust 대시보드 → **Networks → Tunnels → Create a tunnel**
2. **Cloudflared** 선택 → 이름 입력(예: `answer-library`) → Save
3. 화면에 나오는 **Windows 설치 명령**을 관리자 PowerShell에서 실행

   ```powershell
   # cloudflared가 없다면 먼저 설치
   winget install --id Cloudflare.cloudflared -e

   # 대시보드가 보여 주는 토큰 명령 (예시)
   cloudflared.exe service install eyJhIjoi...<토큰>...
   ```

   이 명령이 **Windows 서비스로 등록**하므로 PC를 재부팅해도 자동으로 뜹니다.

4. **Public Hostname** 탭 → Add a public hostname
   - Subdomain: `answers`
   - Domain: `example.com`
   - Path: (비움)
   - Service: `HTTP` / `localhost:3000`
5. `https://answers.example.com` 접속 확인 (아직 로그인은 없음)

> 서비스 상태 확인: `sc query cloudflared`
> 로그: `C:\Windows\System32\config\systemprofile\.cloudflared\` 또는 이벤트 뷰어

### 3-1. 직접 config.yml로 운영하는 경우 (대안)

`deploy/cloudflared/config.example.yml`을 참고하세요. 요약:

```powershell
cloudflared tunnel login
cloudflared tunnel create answer-library
cloudflared tunnel route dns answer-library answers.example.com
# config.yml 작성 후
cloudflared tunnel run answer-library
```

Windows 서비스로 등록할 때는 자격 증명 파일을
`C:\Windows\System32\config\systemprofile\.cloudflared\`에 복사하고
레지스트리 `ImagePath`에 `--config` 경로를 지정해야 합니다. (공식 문서 참고)

---

## 4. 로그인(Cloudflare Access) 걸기 — 필수

이 앱에는 자체 로그인이 없습니다. **Access를 반드시 설정**하세요.

1. Zero Trust → **Access → Applications → Add an application → Self-hosted**
2. Application name: `수학 답지 라이브러리`
3. Public hostname: 3절에서 만든 `answers.example.com`
4. Session Duration: 원하는 값 (예: 24시간)
5. **Policy**
   - Action: `Allow`
   - Include → **Emails** → 본인 이메일 주소
6. 저장 후 시크릿 창에서 접속 → 이메일로 온 6자리 코드 입력 → 입장

> `Include: Everyone`이나 `Login Methods: One-time PIN`만 설정하면
> **아무나 들어올 수 있습니다.** 반드시 이메일을 지정하세요.

---

## 5. 최종 확인 체크리스트

- [ ] `http://localhost:3000` 정상
- [ ] `https://answers.example.com` 접속 시 이메일 로그인 화면이 먼저 뜸
- [ ] 로그인 후 목록·뷰어·업로드 정상
- [ ] PC 재부팅 후 자동으로 사이트가 뜸
- [ ] `git ls-files data` 결과가 비어 있음
- [ ] `data` 폴더를 다른 드라이브에 주기적으로 백업

---

## 6. 알아둘 제약 (집 PC + Cloudflare 무료 플랜)

| 제약 | 내용 | 대응 |
| --- | --- | --- |
| PC 꺼짐 | 사이트 접속 불가 | 절전 해제, 자동 시작 등록 |
| 업로드 100MB | Cloudflare 무료/프로 플랜의 요청 본문 제한 | 큰 백업 복원은 PC에서 `data` 폴더를 직접 교체 |
| 100초 타임아웃 | 응답이 100초를 넘으면 524 오류 | 아주 큰 ZIP 백업은 PC에서 로컬로 받기 |
| 단일 사용자 | 앱 자체 계정 구분 없음 | Access 이메일 정책으로 보호, URL 공유 금지 |
| 업로드 속도 | 집 인터넷의 **업로드** 속도에 영향 | PDF 위주면 대체로 무난 |
| Windows Update | 재부팅으로 잠시 중단 | 활성 시간 설정 |

---

## 7. 문제 해결

| 증상 | 확인 |
| --- | --- |
| 502/1033 오류 | `npm start`가 꺼졌는지, `sc query cloudflared` 상태 확인 |
| 로그인 화면이 안 뜸 | Access 애플리케이션의 hostname이 터널 hostname과 같은지 |
| 업로드가 413 | Cloudflare 요청 크기 제한. 파일을 나누거나 PC에서 직접 복사 |
| 524 | 100초 초과. 백업을 PC에서 로컬로 실행 |
| DB 잠김/손상 | OneDrive 동기화 폴더에서 실행 중인지 확인 → 밖으로 이동 |
| 코드 수정이 반영 안 됨 | `npm.cmd run build` 후 작업 스케줄러 재시작 |
