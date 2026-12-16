# ONLINE FOOTBALL 7 - 온라인 대기실

Gemini가 작성한 초기 온라인 로비 코드에서 파일을 분리했고, Render 공개 배포를 명확히 하도록 서버가 `0.0.0.0`에 바인딩되게 했습니다.

## 파일 구성

- `package.json`
- `server.js`
- `.gitignore`
- `public/index.html`
- `public/style.css`
- `public/client.js`

## 로컬 실행

Node.js 18 이상 환경에서 프로젝트 폴더로 이동한 뒤:

```bash
npm install
npm start
```

브라우저에서 `http://localhost:3000`을 엽니다.

## 외부 공개

두 기기가 서로 다른 인터넷에서 접속하려면 프로젝트를 외부 Node.js 웹 서비스에 배포해야 합니다. 배포 후 제공되는 HTTPS 주소를 사용해야 초대 링크가 외부에서도 열립니다.

Render에 배포하는 경우 Build Command는 `npm install`, Start Command는 `npm start`입니다.

## 현재 범위와 한계

- 포함: 온라인 로비, 방 생성/참가, 초대 링크, 2인 접속 상태, 준비 상태, 시작 상태 전환, 재접속 유예 처리
- 미포함: 실제 축구 경기 엔진, 7대7 선수 이동, 공 물리, 패스/슈팅, AI, 국가 및 포메이션 선택
- 실제 외부 배포와 서로 다른 두 기기 사이의 실사용 테스트는 아직 수행되지 않았습니다.
- 경기방 상태는 서버 메모리에 저장되므로 서버 재시작 시 사라집니다.

이 패키지는 실행 가능한 소스 파일 묶음이며, 외부 배포 또는 두 기기 연결 성공을 보증하지 않습니다.
