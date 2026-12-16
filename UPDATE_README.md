# ONLINE FOOTBALL 7 — 1·2단계 업데이트 파일

이 폴더는 기존 온라인 대기실 프로젝트에 2D 경기장 화면과 14명 선수/공 렌더링을 추가하는 업데이트입니다.

## 파일 적용
- 기존 파일 교체: `server.js`, `public/index.html`, `public/style.css`, `public/client.js`
- 새 파일 추가: `server/game/matchManager.js`, `public/game/camera.js`, `public/game/renderer.js`
- `package.json`과 `.gitignore`는 기존 것을 유지합니다.

## 중요
이 단계는 2D 경기장, 선수 14명, 공, 카메라 및 화면 렌더링을 추가합니다. 아직 선수 키보드 이동, 패스/슈팅 물리, AI 경기 시뮬레이션, 실시간 경기 상태 네트워크 동기화는 구현되어 있지 않습니다. 경기 화면에 정지된 기본 배치가 표시되는 단계입니다.

## Render
GitHub의 연결된 배포 브랜치(대개 `main`)에 파일 변경을 커밋하면 Render의 Auto-Deploy가 켜져 있는 경우 자동으로 다시 배포됩니다. 배포 상태가 `Live`가 된 후 기존 사이트 주소에서 확인합니다.
