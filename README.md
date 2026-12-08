# claude-companion

Claude Code가 지금 뭘 하는지 말풍선으로 보여주는 **Mac용 3D 캐릭터 위젯**이에요.

<p align="center">
  <img src="docs/permission.png" height="260" alt="허용/거부 묻기">
  <img src="docs/selected.png" height="260" alt="선택 완료">
  <img src="docs/done.png" height="260" alt="작업 완료">
</p>

- 화면 구석에 항상 떠 있는 3D 캐릭터 (숨쉬기·말하기 모션)
- 작업 상태 표시 — `Reading foo.js…(1m)`, `✨ Done!`, `🔋 토큰 충전 중…`
- Claude가 물어보거나 위험한 명령을 실행할 때 말풍선 버튼으로 바로 답하기
- 내 캐릭터(`.glb`)로 바꾸기 가능

## 설치

필요한 것: Mac, [Node.js](https://nodejs.org) (LTS)

```shell
git clone https://github.com/dbscodud08-glitch/claude-companion.git
cd claude-companion
npm install
npm run install-hooks   # Claude Code와 연결 (기존 설정은 자동 백업)
npm start               # 위젯 켜기
```

위젯을 켜 둔 채 평소처럼 Claude Code를 쓰면 돼요. 연결 해제는 `npm run uninstall-hooks`.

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

## 동작 방식

Claude Code hook → 로컬 서버(`127.0.0.1:47474`) → Electron 위젯(three.js).
질문·권한 요청은 서버가 위젯에서 고른 답을 기다렸다가 Claude에 돌려줘요.
