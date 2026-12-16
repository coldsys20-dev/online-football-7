# ONLINE FOOTBALL 7 — GitHub / Render 업데이트 안내

## 1. 업데이트 ZIP 압축 풀기

1. `ONLINE_FOOTBALL_7_stage1_2_update.zip`을 크롬북에 다운로드합니다.
2. 파일 앱 → 다운로드에서 ZIP 파일을 마우스 오른쪽 버튼으로 누르고 압축을 풉니다.
3. 압축을 푼 `online-football-7` 폴더를 엽니다.

## 2. GitHub에서 교체할 기존 파일 4개

기존 GitHub 저장소에서 다음 파일을 하나씩 엽니다.

- `server.js`
- `public/index.html`
- `public/style.css`
- `public/client.js`

각 파일마다 다음과 같이 진행합니다.

1. GitHub 저장소에서 파일 이름을 클릭합니다.
2. 파일 화면 오른쪽 위 연필 아이콘(Edit this file)을 클릭합니다.
3. 크롬북 파일 앱에서 압축을 푼 프로젝트의 같은 파일을 텍스트 편집기로 엽니다.
4. 로컬 파일에서 전체 선택(Ctrl+A) → 복사(Ctrl+C)합니다.
5. GitHub 편집 화면으로 돌아와 기존 코드 전체 선택(Ctrl+A) → 붙여넣기(Ctrl+V)합니다.
6. 화면 아래 `Commit changes`를 누릅니다.
7. 커밋 메시지 예시: `Update match screen and renderer`.

주의: 기존 코드 뒤에 덧붙이지 말고, 기존 파일 내용을 전부 새 코드로 교체해야 합니다.

## 3. GitHub에서 새로 추가할 파일 3개

GitHub 저장소 첫 화면에서 `Add file` → `Create new file`을 선택합니다.

파일 이름 칸에 아래 경로를 각각 입력하면 폴더도 자동으로 만들어집니다.

1. `server/game/matchManager.js`
2. `public/game/camera.js`
3. `public/game/renderer.js`

각각 로컬 ZIP 폴더 안의 같은 경로에 있는 파일을 열어 전체 내용을 복사하고, GitHub 새 파일 편집 칸에 붙여넣은 다음 `Commit changes`를 누릅니다.

## 4. 변경하지 않을 파일

이번 업데이트에서는 아래 파일을 기존 저장소의 것으로 그대로 둡니다.

- `package.json`
- `.gitignore`

`README.md`도 이번 작업에서는 바꿀 필요가 없습니다.

## 5. 최종 GitHub 폴더 구조

```text
online-football-7/
├── package.json                 (기존 유지)
├── .gitignore                   (기존 유지)
├── server.js                    (교체)
├── server/
│   └── game/
│       └── matchManager.js      (신규)
└── public/
    ├── index.html               (교체)
    ├── style.css                (교체)
    ├── client.js                (교체)
    └── game/
        ├── camera.js            (신규)
        └── renderer.js          (신규)
```

## 6. Render 웹사이트 업데이트

Render 서비스가 이 GitHub 저장소의 `main` 브랜치와 연결되어 있고 Auto-Deploy가 `On Commit`이면 GitHub에 커밋할 때마다 Render가 자동으로 새 버전을 배포합니다.

1. GitHub에서 위 7개 파일 변경을 모두 저장(Commit)합니다.
2. Render 대시보드에서 기존 `online-football-7` 서비스를 엽니다.
3. `Events` 또는 `Deploys`에서 최신 커밋의 배포가 시작됐는지 확인합니다.
4. 배포 상태가 `Live`가 될 때까지 기다립니다.
5. 기존 `onrender.com` 주소를 새로고침해 업데이트된 화면을 확인합니다.

자동 배포가 꺼져 있다면 Render의 `Deploys` 탭 → `Manual Deploy` → `Deploy latest commit`을 선택합니다.

Render 웹사이트의 파일을 직접 편집하는 것이 아닙니다. 코드는 GitHub에서 수정하고, Render는 그 코드를 받아 웹사이트에 반영합니다.

## 7. 이번 단계에서 실제로 구현되는 범위

이번 파일은 2D 경기장, 홈/원정 선수 14명, 공, 중계형 카메라, 경기 화면 렌더링을 연결하는 1·2단계 코드입니다.

아직 실제 선수 키보드 이동, 패스·슈팅 물리, AI 경기 시뮬레이션, 경기 중 실시간 상태 동기화는 구현되어 있지 않습니다. 따라서 배포 후 경기장과 선수들이 보이더라도 아직 실제 플레이가 되는 완성 경기 버전은 아닙니다.

## 8. 안전한 업데이트 순서

- 업데이트 전에는 기존 GitHub 저장소를 ZIP으로 백업합니다.
- 7개 파일을 모두 반영한 후 Render 배포를 확인합니다.
- 오류가 발생하면 Render의 최신 Deploy 로그를 확인하고, 문제가 있는 경우 GitHub의 이전 커밋으로 되돌립니다.
- Render 배포 계정과 서비스 관리는 보호자가 담당합니다.
