# claude-companion

Claude Code 작업을 곁에서 보여주는 **데스크톱 3D 캐릭터 위젯**이에요 (Mac 전용).

- 화면 오른쪽 아래에 항상 떠 있는 캐릭터
- 캐릭터가 좌우로 움직이고 숨쉬기·말하기 모션
- 말풍선으로 Claude Code가 지금 하는 일을 보여줌
- 물어볼 때·위험한 작업일 때 말풍선 버튼으로 답하기
- 잠시 대기/다시 시작 알림
- 캐릭터를 내 것으로 바꾸기 가능

**필요한 것**: Mac · Node.js (없으면 [nodejs.org](https://nodejs.org)에서 LTS 설치)

> 📌 **먼저 알아두기 — 회색 박스는 "터미널"에 입력하는 명령이에요.**
> - **터미널** = Mac에 기본으로 있는 "명령어 입력 창" 앱이에요.
> - 여는 법: 키보드 `⌘(Command) + Space` → `터미널` 입력 → **Enter**.
> - 박스 안 글자를 그대로 쳐 넣고 **Enter**를 누르면 돼요.

---

# 설치

## 1. 받기
GitHub에서 받으려면 터미널에 `git clone https://github.com/dbscodud08-glitch/claude-companion.git` 을 입력하거나, 이 페이지의 **Code → Download ZIP**으로 받아요.

받은 `claude-companion.zip`을 **더블클릭**하면 `claude-companion` 폴더가 생겨요. 원하는 곳(예: 바탕화면)에 둬요.

## 2. 터미널에 폴더 경로 넣기

1. 터미널에 `cd` 를 치고 **한 칸 띄워요.** (아직 Enter 누르지 마세요!)
2. `claude-companion` **폴더를 마우스로 끌어다 터미널 창 안에 놓아요.** → 폴더 위치가 자동으로 채워져요.
3. **Enter**를 눌러요.

> 완성되면 `cd /Users/내이름/Desktop/claude-companion` 처럼 한 줄이 만들어져요. (위치는 사람마다 달라요.)

## 3. 필요한 리소스 받기
이어서 아래를 입력하고 **Enter**를 눌러요. 앱에 필요한 파일을 자동으로 받아와요.

```shell
npm install
```

> 글자가 주르륵 올라가다 멈추면 끝이에요.

## 4. 켜기

```shell
npm start
```

화면 **오른쪽 아래**에 캐릭터가 나타나요. 🎉

## 5. Claude Code와 연결하기
위젯이 Claude Code의 작업을 보여주게 하려면 한 번만 연결해 줘요.

```shell
npm run install-hooks
```

원래 쓰던 Claude Code 설정은 **자동으로 따로 저장(백업)** 되니 안심해요. 연결한 뒤엔 **위젯을 켜 둔 채**(`npm start`) 평소처럼 Claude Code를 쓰면 돼요.

연결을 끊고 싶으면:

```shell
npm run uninstall-hooks
```

## 6. 내 캐릭터로 바꾸기 (선택)
기본 캐릭터 대신 내가 만든 캐릭터를 넣을 수 있어요. 크기·위치·화면 각도는 자동으로 맞춰지니, 보통 **바라보는 방향만** 한 번 잡아주면 돼요.

### 6-1. 캐릭터 3D 파일 만들기 (Figma · Aleto)
2D 그림을 3D로 바꿔서 **`.glb`** 라는 3D 캐릭터 파일로 만들어요.
1. Figma에서 캐릭터 2D 그림을 준비해요.
2. Figma 메뉴 → **플러그인(Plugins)** → **Aleto** 실행.
3. 바꿀 그림을 선택하고 Aleto에서 **2D → 3D 변환**을 눌러요.
4. 만들어진 모델을 **`.glb`** 파일로 내보내기(저장)해요.

### 6-2. 위젯에 넣기
먼저 **만든 파일 이름을 `character.glb`로 바꿔요.** (이름이 정확히 똑같아야 해요!)
그다음 아래 두 방법 중 **하나만** 골라서 하면 돼요.

#### 방법 A — 숨은 폴더에 넣기 (추천 · 앱 파일은 안 건드려요)
1. **Finder**(Mac 파일 탐색기)를 열어요.
2. 키보드 **⌘(Command) + Shift + G** 를 같이 눌러요. (위치 입력 칸이 떠요.)
3. 칸에 `~/.claude-companion` 라고 적고 **Enter**. (위젯을 한 번이라도 켰으면 이 폴더가 있어요.)
4. 열린 폴더 안에 `character.glb`를 **끌어다 넣어요.**

#### 방법 B — 앱 폴더 안의 캐릭터를 바꾸기 (직관적이에요)
1. `claude-companion` 폴더를 열어요.
2. `src` → `renderer` → `assets` 폴더 순서로 들어가요.
3. 거기 있던 `character.glb`를 지우고, 내 `character.glb`를 넣어요. (이름이 똑같아야 해요!)

> 두 군데 다 넣으면 **방법 A(숨은 폴더)** 가 먼저 쓰여요. 방법 B만 쓰고 싶으면 숨은 폴더의 파일을 지워요.

#### 마무리 (A·B 공통)
1. 위젯을 껐다 켜요. (위젯 우클릭 → Quit 누른 뒤, 터미널에 다시 `npm start`)
2. 방향이 어색하면 캐릭터를 **마우스 오른쪽 클릭** → **캐릭터 맞추기**에서 `← / →`(회전), `＋ / －`(크기), `↑ / ↓`(보는 각도)를 조절해요.
3. 맘에 들면 **`✅ 지금 모습으로 저장`**을 눌러요. 다음에 켜도 그대로예요.
4. 기본 캐릭터로 되돌리려면, 넣었던 `character.glb`를 지우면 돼요.

> 더 자세히: [CUSTOM_MODEL.md](CUSTOM_MODEL.md) · 달리기·눕기 애니메이션: [RIGGING.md](RIGGING.md)

---

# 기능

## 말풍선 — 지금 하는 일을 보여줘요

| 상황 | 말풍선에 뜨는 것 |
|---|---|
| 작업 중 | 지금 하는 일 + 걸린 시간 (예: `Reading foo.js…(1m)`) |
| 물어볼 때 | `1 / 2 / 3` 버튼 → **눌러서 답하기** |
| 위험한 작업 | **허용 / 거부** 버튼 (파일을 지우거나 옮기는 등 위험한 명령일 때) |
| 잠시 대기 | 🔋 토큰 충전 중… |
| 다시 시작 | ✅ 토큰 충전 완료! |
| 다 끝남 | ✨ Done! |

> 💡 말풍선에 마우스를 **2초 이상** 올리면, 잘려서 안 보이던 긴 글이 전부 펼쳐져요.

## 캐릭터 다루기
- **옮기기** — 캐릭터를 마우스로 **끌어서** 원하는 곳에 둬요.
- **메뉴 열기** — 캐릭터를 **마우스 오른쪽 클릭**, 또는 화면 맨 위 메뉴 막대 오른쪽의 **🐾 아이콘**을 눌러요.
- **끄기** — 메뉴에서 **Quit**(끄기)을 눌러요. (그냥 창을 닫아도 🐾 아이콘으로 남아 있어서, Quit를 눌러야 완전히 꺼져요.)

## 잘 안될 때
| 이런 증상 | 이렇게 해요 |
|---|---|
| 캐릭터가 안 보여요 | 🐾 아이콘 → **Reset Position**(제자리로) |
| 상태가 안 떠요 | 위젯이 켜져 있는지(`npm start`), 연결했는지(`npm run install-hooks`) 확인 |
| 허용/거부 팝업이 거슬려요 | 아래 명령을 터미널에 입력해 끄거나 켜요 |

허용/거부 팝업 **끄기**:

```shell
rm ~/.claude-companion/ask-permission
```

다시 **켜기**:

```shell
touch ~/.claude-companion/ask-permission
```

---

# 참고 (개발자용)

## 폴더 구조

```
claude-companion/
├── src/
│   ├── main/         # Electron 메인: 윈도우·트레이·HTTP 서버·IPC
│   └── renderer/     # 말풍선·이벤트 처리 + Three.js 캐릭터 (assets/character.glb)
├── hooks/companion-hook.js   # Claude Code 통합 hook
├── scripts/install-hooks.js  # settings.json 자동 등록/해제
└── README.md · CUSTOM_MODEL.md · RIGGING.md · SPEC.md
```

## 동작 방식
Claude Code hook → 로컬 HTTP 서버(`127.0.0.1:47474`) → Electron 위젯.
질문·권한은 서버가 사용자의 선택을 기다렸다가 Claude에 되돌려줘요.

## 알려진 제약
- 선택지·권한 응답은 **위젯 말풍선**에서 해요 (터미널 직접 응답 연동은 비활성).
- 위치는 **주 디스플레이** 기준으로 잡아요.
- 권한 기능이 꼬이면 `~/.claude-companion/ask-permission`를 지우면 즉시 꺼져요 (킬 스위치).
