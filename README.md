# 체스메이트

링크를 보내면 친구와 가입 없이 바로 두는 3D 체스예요. **[chessmate.taejun.xyz](https://chessmate.taejun.xyz)** 에서 둘 수 있어요. 이름은 체크메이트와 짝을 뜻하는 메이트를 합쳐 지었어요.

![체스메이트의 첫 화면, 대국 화면, 전투기 장면](docs/screenshot.jpg)

## 만든 이유

친구와 체스 한 판 두려고 앱을 깔고 가입부터 하는 건 번거로워요. 링크 하나만 보내면 바로 시작하게 하고 싶었어요.

## 주요 기능

- **링크로 초대**: 방을 만들고 주소를 보내면 친구가 바로 들어와요.
- **한 화면에서**: 한 기기에서 둘이 번갈아 둘 수도 있어요.
- **대국 시계**: 없음, 5분, 10분, 15분+10초 중에 골라요. 시간이 다 되면 서버가 승부를 정해요.
- **전투기 장면**: 숨은 기능이에요. 작전실부터 출격, 폭격까지 영화처럼 이어져요.

## 쓴 기술

| 기술 | 쓴 곳 |
|---|---|
| Three.js | 체스판과 기물, 전투기 장면 |
| Cloudflare Workers, Durable Objects | 방, 시계, 규칙 검사, 파일 제공 |
| esbuild | 배포할 파일을 묶고 줄이기 |
| Node.js | 내 컴퓨터에서 돌리는 서버 |
| WebSocket | 둔 수와 시계를 두 사람 화면에 맞추기 |
| Web Audio API | 기물 소리와 엔진, 폭발음 |
| Supertonic | 장면 속 AI 음성 |

## 실행하기

Node.js 22 이상이 필요해요.

```bash
npm ci
npm start
```

http://localhost:3000 을 열면 돼요. 같은 와이파이에 있는 다른 기기와 두려면 `npm run lan`으로 켜요. (맥, 리눅스)

서버를 켜 둔 채 다른 터미널에서 `npm test`를 실행하면 대국과 규칙을 확인해요.

## 인터넷에 올리기

Cloudflare Workers에 올려요. 방마다 Durable Object 하나가 대국과 시계를 맡고, 두던 판을 저장해서 서버가 다시 켜져도 이어져요. 아무도 없는 방은 여섯 시간 뒤에 지워져요.

```bash
npx wrangler deploy
```

올릴 때 `tools/build.mjs`가 코드를 묶고 줄여서 `dist/`에 넣어요. 파일 이름에 내용 해시가 붙어서, 두 번째 방문부터는 받아 둔 파일을 그대로 써요.

자기 계정에 올릴 때는 `wrangler.jsonc`의 `routes`에 있는 주소를 바꿔요.

## 파일

- `game.js`: 방, 시계, 규칙 검사. 두 서버가 함께 써요
- `worker.js`: Cloudflare용 서버
- `server.js`: 내 컴퓨터용 서버
- `public/app.js`: 화면과 서버 통신
- `public/view.js`, `pieces.js`, `physics.js`: 3D 체스판과 기물
- `public/ops.js`, `models.js`, `film.js`: 전투기 장면
- `public/sound.js`, `voice.js`, `voice/`: 효과음과 음성
- `tools/`: 배포 준비, 제목 글꼴, 음성을 만드는 스크립트

## 고지

단순한 재미와 포트폴리오를 위해 만든 비영리 개인 프로젝트예요. 대한민국 공군, 국방부, 방위사업청, 한국항공우주산업(KAI)을 비롯한 어떤 기관이나 기업과도 관련이 없고, 승인이나 후원을 받지 않았어요. 명칭과 표식, 기체 디자인에 관한 권리는 각 권리자에게 있어요. 등장하는 인물과 작전, 수치는 모두 허구이고 목소리는 AI로 만들었어요.

## 사용한 오픈소스

- [three.js](https://github.com/mrdoob/three.js) (MIT), [chess.js](https://github.com/jhlywa/chess.js) (BSD-2-Clause), [ws](https://github.com/websockets/ws) (MIT)
- 글꼴: [Pretendard](https://github.com/orioncactus/pretendard), [Gmarket Sans](https://corp.gmarket.com/fonts/)를 수정한 제목 글꼴 (SIL OFL 1.1, 전문은 `public/fonts/LICENSE.txt`)
- 음성: Supertonic 3 (코드 MIT, 모델 OpenRAIL-M)로 생성
