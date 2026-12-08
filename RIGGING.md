# 캐릭터 리깅 & 모션 추가 가이드 (방법 1: 스켈레탈 애니메이션)

현재 `src/renderer/assets/character.glb`는 **뼈대·스키닝·클립이 전혀 없는 정적 메시**다.
달리기·눕기처럼 팔다리/몸이 굽는 진짜 모션을 넣으려면, **Blender에서 리깅+애니메이션을
만들어 GLB로 다시 내보내고**, 위젯 코드에 **클립 재생기(AnimationMixer)** 를 붙이면 된다.

전체 흐름:
```
Blender에서 모델 import → 아마추어(뼈) 추가 → 메시에 바인딩(웨이트) →
액션(idle/walk/run/lie…) 제작 → 애니메이션 포함해 .glb export →
character.glb 교체 → (코드) AnimationMixer로 상태에 맞춰 클립 재생
```

---

## A. Blender 작업

### 0) 준비
- Blender 4.x 설치. `character.glb`를 `File ▸ Import ▸ glTF 2.0`로 가져온다.
- 메시가 한 덩어리(`geometry_0`)이므로, 굽힐 부위(다리/머리/몸통)가 구분되도록
  필요하면 형태만 확인. (메시를 자를 필요는 없다 — 웨이트로 나눈다.)

### 1) 아마추어(뼈대) 만들기
- `Add ▸ Armature`로 루트 본 생성. Edit Mode에서 캐릭터 구조에 맞게 본을 배치:
  - 사족/블롭형이면: `root`(엉덩이/중심) → `spine` → `head`, 그리고 다리마다
    `leg.L/R`(앞/뒤) 정도면 충분. 처음엔 **본을 적게** 가는 게 웨이트가 쉽다.
- 본 이름은 좌우 `.L` / `.R` 접미사를 쓰면 대칭 작업이 편하다.

### 2) 메시에 바인딩 (스키닝)
- 메시 선택 → Shift로 아마추어 선택 → `Ctrl+P ▸ With Automatic Weights`.
- Weight Paint 모드로 들어가, 다리를 움직였을 때 몸이 안 끌려오는지/관절이 자연스러운지
  확인하고 가중치를 칠해 보정한다. (자동 웨이트가 70%는 해준다.)

### 3) 모션(액션) 만들기
- `Animation` 워크스페이스 + **Dope Sheet ▸ Action Editor** 사용.
- 액션을 **하나씩** 만들고 각각 이름을 정확히 붙인다(아래 네이밍 규칙 준수).
  - `idle` : 살짝 호흡/흔들 (1~2초 루프)
  - `walk` : 천천히 걷기 루프
  - `run`  : 빠른 달리기 루프
  - `lie`  : 서 있다가 눕는 동작 (마지막 프레임 = 누운 포즈 유지)
  - 필요시 `talk`, `jump` 등
- 루프 모션(idle/walk/run)은 **첫 프레임 = 마지막 프레임**으로 맞춰 이음새를 없앤다.
- 각 액션의 **Fake User(방패 아이콘)** 를 켜야 export 시 사라지지 않는다.

> 루트 모션 주의: 위젯은 캐릭터의 화면 위치를 코드가 관리한다. 그러니 **걷기/달리기에서
> 본을 실제로 멀리 이동시키지 말 것**(제자리 달리기처럼). 좌우 이동은 코드가 한다.

### 4) Export
- `File ▸ Export ▸ glTF 2.0 (.glb)`
  - Format: **glTF Binary (.glb)**
  - **Include ▸ Animations 체크**
  - Animation ▸ **Group by NLA Track 해제**, **모든 액션 export**되도록
    (Animation 모드 "Active actions merged" 대신 각 액션이 개별 클립으로 나오게.
    Blender 버전에 따라 옵션명이 다르니, export 후 클립 개수를 코드로 확인하면 된다.)
- 내보낸 파일을 `src/renderer/assets/character.glb`로 덮어쓴다.

### 5) 확인
아래 한 줄로 클립이 잘 들어갔는지 검증할 수 있다(프로젝트 루트에서):
```bash
node -e 'const b=require("fs").readFileSync("src/renderer/assets/character.glb");const l=b.readUInt32LE(12);const j=JSON.parse(b.toString("utf8",20,20+l));console.log("animations:",(j.animations||[]).map(a=>a.name),"skins:",(j.skins||[]).length)'
```
`animations: [ 'idle', 'walk', 'run', 'lie' ] skins: 1` 처럼 나오면 성공.

---

## B. 코드 연동 (위젯 쪽 — 내가 작업)

리깅된 GLB가 준비되면 `character.js`에 다음을 추가한다(요지):

1. **믹서 생성** — `_onModelLoaded`에서
   ```js
   this.mixer = new THREE.AnimationMixer(gltf.scene);
   this.clips = {};
   gltf.animations.forEach(c => { this.clips[c.name] = c; });
   ```
2. **클립 재생기** — `playClip(name, { loop, fade })`로 현재 액션에서 새 액션으로
   crossfade. `lie`는 한 번만(LoopOnce, clampWhenFinished)로 누운 포즈 유지.
3. **틱에서 갱신** — `_tick`에 `if (this.mixer) this.mixer.update(dt);`
4. **상태 매핑** — 클립이 있으면 그쪽을 우선 사용:
   - idle → `idle`, 작업 중(status) → `walk`/`run`, 완료 → `idle`,
     특정 트리거 → `lie`/`jump`. (클립이 없으면 지금의 절차적 모션으로 폴백.)
5. **정규화 주의** — 현재 `model.scale`/위치 정규화 로직이 스키닝 메시와 충돌하지 않도록
   아마추어 루트 기준으로 측정/배치하도록 보정.

이 코드는 **클립이 없는 현재 모델에선 동작이 그대로**이고, 클립이 생기면 자동으로 재생되게
설계한다 → 모델만 교체하면 바로 붙는다.

---

## C. 네이밍 규칙 (꼭 지킬 것)

코드가 클립을 이름으로 찾으므로 액션 이름은 **정확히** 다음 중에서 쓴다(소문자):

| 이름 | 용도 | 루프 |
|---|---|---|
| `idle` | 대기 | O |
| `walk` | 일반 작업 중 | O |
| `run`  | 바쁜/집중 작업 | O |
| `lie`  | 눕기 | X (마지막 포즈 유지) |
| `talk` | 말할 때(선택) | O |
| `jump` | 강조/완료(선택) | X |

---

## 요약
- **리깅·애니메이션 제작 = Blender에서 직접** (내가 코드로 못 만드는 부분).
- **클립 재생 연동 = 내가 코드로** 처리.
- 네이밍 규칙만 지켜 GLB를 주면, 모델 교체만으로 달리기·눕기가 바로 적용된다.
