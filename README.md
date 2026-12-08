# claude-companion

Claude Code가 지금 뭘 하는지 말풍선으로 보여주는 **Mac용 3D 캐릭터 위젯**이에요.

<p align="center">
  <img src="docs/state-idle.png" height="440" alt="대기">
  <img src="docs/state-permission.png" height="440" alt="허용/거부 묻기">
  <img src="docs/state-done.png" height="440" alt="작업 완료">
</p>

- 화면 구석에 항상 떠 있는 3D 캐릭터 (숨쉬기·말하기 모션)
- 작업 상태 표시 — `Reading foo.js…(1m)`, `✨ Done!`, `🔋 토큰 충전 중…`
- Claude가 물어보거나 위험한 명령을 실행할 때 말풍선 버튼으로 바로 답하기
- 내 캐릭터(`.glb`)로 바꾸기 가능

## 설치

필요한 것: Mac, [Node.js](https://nodejs.org) (LTS 버전 설치)

### 1. 파일 받기
이 페이지 위쪽 초록색 **Code** 버튼 → **Download ZIP** → 받은 zip을 더블클릭해 압축을 풀어요.
(폴더 이름이 `claude-companion-main`으로 생겨요. 바탕화면 등 원하는 곳에 두면 돼요.)

### 2. 터미널에서 폴더로 이동
**터미널** 앱을 열고(`⌘ + Space` → "터미널"), `cd ` (cd 뒤 한 칸 띄우기)를 입력한 다음 압축 푼 폴더를 터미널 창에 끌어다 놓고 **Enter**.

### 3. 설치하고 켜기
아래 세 줄을 복사해 터미널에 붙여넣고 **Enter**. 한 번에 넣어도 순서대로 실행돼요.

```shell
npm install
npm run install-hooks
npm start
```

- `npm install` — 필요한 파일 내려받기 (처음 한 번)
- `npm run install-hooks` — Claude Code와 연결 (처음 한 번, 기존 설정은 자동 백업)
- `npm start` — 위젯 켜기. 화면 오른쪽 아래에 캐릭터가 나타나요.

`npm start`로 켠 위젯은 터미널을 닫아도 계속 떠 있어요. 끄려면 캐릭터 우클릭 → **Quit**.

- **다음에 다시 켤 때** (컴퓨터를 껐다 켰을 때 등): 2번처럼 폴더로 이동한 뒤 `npm start`만 입력해요.
- **Claude Code 연결 해제**: 폴더에서 `npm run uninstall-hooks`

## 캐릭터가 보여주는 상태

| 상태 | 말풍선 | 언제 |
|---|---|---|
| 세션 시작 | 🐾 세션 시작! | Claude Code를 새로 열었을 때 |
| 생각 중 | 생각 중…(3s) | 질문을 보내고 Claude가 답을 준비할 때 |
| 작업 중 | `Reading foo.js…(1m 12s)` | 파일 읽기·수정·검색·명령 실행 등 지금 하는 일 + 걸린 시간 |
| 질문 | 질문 + `1 / 2 / 3` 버튼 | Claude가 선택지를 물어볼 때. 눌러서 바로 답해요 |
| 허용 / 거부 | 🔐 명령 + **허용 / 거부** 버튼 | 삭제·이동 등 위험할 수 있는 명령을 실행하기 전 |
| 선택 완료 | ✓ 고른 답 | 질문에 답한 직후 잠깐 |
| 알림 | 🔔 알림 내용 | Claude Code가 알림을 보낼 때 |
| 실패 | ⚠️ 도구 이름 failed | 작업 하나가 실패했을 때 |
| 토큰 대기 | 🔋 토큰 충전 중… | 사용량 한도에 걸려 기다리는 중 |
| 다시 시작 | ✅ 토큰 충전 완료! | 한도가 풀려 작업을 다시 시작할 때 |
| 완료 | ✨ Done! | 작업이 끝났을 때. 클릭하면 사라져요 |
| 대기 | 심심해.. · 🐶 멍! 같은 혼잣말 | 아무 작업이 없을 때 5분마다 |

## 사용법

- **옮기기**: 캐릭터를 드래그
- **메뉴**: 캐릭터 우클릭 또는 메뉴 막대의 🐾 아이콘 (끄기는 **Quit**)
- **허용/거부 팝업 끄기**: `rm ~/.claude-companion/ask-permission` (다시 켜기: `touch` 같은 경로)
- **캐릭터가 안 보이면**: 🐾 → Reset Position

## 내 캐릭터로 바꾸기

1. `.glb` 3D 파일을 준비해요 (예: Figma 플러그인 **Aleto**로 2D → 3D 변환 후 내보내기).
2. 파일 이름을 `character.glb`로 바꿔 `~/.claude-companion/` 폴더에 넣어요.
3. 위젯을 다시 켜고, 우클릭 → **캐릭터 맞추기**에서 방향·크기를 조절한 뒤 저장해요.

자세한 내용: [CUSTOM_MODEL.md](CUSTOM_MODEL.md) · 애니메이션 리깅: [RIGGING.md](RIGGING.md)
