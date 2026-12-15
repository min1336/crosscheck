# Codegeist 2026 — 실행 런북 (2026-12-13 개정판)

코드·테스트·제출문·데모 대본은 완성되어 있습니다. 남은 것은 **Atlassian 계정으로 앱을
등록·배포하고 설치 링크를 만들어 Devpost에 붙이는 일**과 영상 촬영입니다.

- **마감: 2026-12-22 12:00 PST = 12/23(수) 05:00 KST** (규정 원문 확인 완료)
- 심사: 2027-01-05 ~ 02-03 · 발표: 2027-02-15
- 예상 소요: 배포 30~40분, 데모 데이터 20분, 영상 2~3시간(촬영 포함)
- 준비물: **Atlassian 계정(무료, vault에 없음 — 민혁님이 직접 로그인/가입)**, Node.js 22+, 브라우저

> 이 문서의 명령은 2026-12-13에 Atlassian 공식 문서(Forge CLI 레퍼런스, Distribute your
> apps, Deployment TTL, Teamwork Graph scopes)와 하나씩 대조해 고쳤습니다. 이전 판의
> `forge install --distribution shared` / `--distribution marketplace`는 **존재하지 않는
> 옵션**이었습니다(아래 5·6단계 참고).

---

## 0. 지금 상태 확인 (5분)

```bash
cd contests/codegeist-2026
npm test                        # 104개 통과
python3 tools/lint_manifest.py  # manifest OK (app.id 자리표시자 warning 1건은 정상)
python3 tools/selftest.py       # 린터가 깨진 manifest 9종을 실제로 잡는지 증명
```

2026-12-13 확인 결과 셋 다 통과합니다(`# tests 104 / # pass 104 / # fail 0`). `node`가
없는 환경이면 Node 22+를 먼저 설치하세요(`node --version`).

---

## 1. Atlassian 계정과 Forge CLI (10분)

```bash
npm install -g @forge/cli
forge --version          # 최신(13.x 이상)이어야 rovo 모듈을 이해합니다
forge login              # 브라우저가 열리면 Atlassian 계정으로 로그인
```

- vault에는 **atlassian.com 로그인이 없습니다.** 무료 계정이 없다면 `forge login` 화면에서
  새로 만들 수 있고, 사이트는 `developer.atlassian.com/cloud`에서 무료 개발 사이트를
  하나 만들면 됩니다(본인이 그 사이트의 관리자 → 설치 시 스코프 승인 가능).
- CLI가 낮으면 `manifest.yml`의 `app.rovo` 블록을 "알 수 없는 속성"으로 거부합니다.
  그때는 `npm install -g @forge/cli@latest`.

## 2. 앱 등록 (5분)

```bash
cd contests/codegeist-2026
forge register crosscheck        # 앱 이름 1~50자
```

출력의 `ari:cloud:ecosystem::app/<uuid>`를 `manifest.yml`의 `app.id`에 붙여넣습니다.

```bash
python3 tools/lint_manifest.py --strict   # 이제 warning 없이 통과해야 함
```

> `forge create`가 아니라 `forge register`가 맞습니다. `create`는 새 템플릿을 만들고,
> `register`는 **이미 있는 소스 트리**를 Atlassian에 등록하면서 `app.id`를 써 넣습니다.

## 3. 배포와 설치 (15분) — **production으로**

```bash
npm install                  # @forge/api 하나만 설치 (테스트에는 불필요)
forge deploy -e production
forge install -e production  # Jira 선택 → 사이트 주소 입력 → 스코프 승인 y
```

`-e production`이 핵심입니다. 이유 두 가지:

1. **공유 링크는 production 환경을 설치합니다.** `forge deploy`의 기본값은 development라
   그대로 두면 심사위원 링크가 빈 앱을 가리킵니다.
2. **2027-02-01부터 development 환경에 TTL이 생깁니다**(마지막 배포 후 90일 뒤 리소스
   삭제). 심사 기간(1/5~2/3)과 겹치므로 development 배포는 심사용으로 부적합합니다.
   production은 TTL이 없습니다.

설치 중 권한 동의 화면에 Teamwork Graph 스코프 **7개**가 보입니다
(`issue`, `issue-status`, `issue-comment`, `project`, `user`, `goal`, `pull-request:external`).
마지막 `pull-request:external`은 2026-12-13에 추가한 것입니다 — 없으면 머지된 PR을 읽지
못해 `shipped_but_open` 규칙이 **조용히 아무것도 찾지 못합니다**(스코프 누락은 에러가
아니라 빈 결과로 옵니다).

설치 후 확인:

1. Jira에서 아무 이슈나 엽니다.
2. 상단 **Ask Rovo** → 에이전트 목록에 **Crosscheck Auditor**가 보이는지 확인.
3. `Audit <이슈키>` 입력 → findings 또는 "evidence incomplete" 경고 확인.

### 스코프를 나중에 승인해야 할 때

`admin.atlassian.com` → 앱(Connected apps) → Crosscheck → 권한(Permissions) → graph 스코프
토글. 스코프 변경은 최대 1분 뒤 반영됩니다.

## 4. 데모 데이터 만들기 (20분)

심사위원은 **자기 사이트**에 앱을 설치해 시험합니다. 영상은 민혁님 사이트에서 찍어야 하니,
모순이 실제로 존재하는 이슈를 새 프로젝트(`DEMO`)에 만듭니다. **실제 업무 이슈는 건드리지
마세요.**

| 이슈 | 설정 | 노리는 규칙 |
|---|---|---|
| `DEMO-1` | 상태 In Progress, 설명 "Blocked by DEMO-2" | `blocked_by_shipped` |
| `DEMO-2` | 상태 **Done** | (DEMO-1의 블로커) |
| `DEMO-3` | 상태 In Progress, 3주 전 코멘트 "In progress, finishing the retry path" | `stale_claim` |
| `DEMO-4` | 상태 In Progress, 담당자 Joon, 코멘트 "owner: Sara" | `owner_mismatch` |
| `DEMO-5` | 상태 In Progress + **머지된 PR 링크** | `shipped_but_open` (선택) |

### `shipped_but_open` 데모 (선택)

이 규칙은 연결된 pull request가 `MERGED`일 때만 발동합니다. 두 길이 있습니다.

- **플랜 A (권장, 30분, 하루 전에)**: Bitbucket Cloud 무료 저장소 → Jira 사이트와 연동 →
  브랜치 이름에 `DEMO-5` → PR 생성 → 머지. Teamwork Graph 색인까지 시간이 걸립니다.
- **플랜 B (안전, 5분)**: 영상에서는 `npm test`의 해당 테스트 초록불로 보여주고, 라이브는
  `blocked_by_shipped` → `stale_claim` → `owner_mismatch` → 코멘트 쓰기 → 재실행으로 구성.
  **플랜 B만으로도 제출 요건을 모두 충족합니다.** 욕심내다 마감을 놓치는 것이 최악입니다.

## 5. 심사위원용 설치 링크 (10분) — **필수**

CLI에 `--distribution` 옵션은 없습니다. **개발자 콘솔에서** 켭니다.

1. `developer.atlassian.com/console/myapps` → Crosscheck
2. 왼쪽 **Distribution** → **Edit** → **Sharing**(조직 밖 사용자에게 공개) → 앱 정보 입력 → 저장
3. 설치 가능한 Atlassian 앱으로 **Jira** 선택
4. 표시되는 **설치 링크 복사**

확인:

- **시크릿 창**에서 링크를 열어 설치 화면(스코프 목록 포함)이 뜨는지 직접 봅니다.
- 링크는 심사 기간(2027-01-05 ~ 02-03) 내내 살아 있어야 합니다. `forge uninstall`이나
  공유 중지(Not sharing)를 하면 심사위원이 설치하지 못합니다.
- 링크를 새로 생성(Generate new link)하면 이전 링크는 죽습니다. 마감 뒤에는 건드리지 마세요.

> **주의 — 여기가 이 런북에서 가장 위험한 부분입니다.** Atlassian 문서: "Marketplace
> 제출(for listing)되었거나 manifest에 라이선스가 있는 앱은 설치 링크로 공유할 수 없다."
> 즉 **6단계(Marketplace)를 먼저 하면 5단계 링크가 죽습니다.** 그래서 순서가 5 → 6이고,
> 6단계는 아래처럼 **별도 앱 복사본**으로 하는 것을 권합니다.

## 6. Marketplace 제출 (보너스 $1,500 × 6팀, 20분) — 선택

규정상 보너스는 "Marketplace에 게시되었거나 **listing 신청**된 앱. listing 링크 또는
**리뷰 티켓 링크** 제출"입니다. 승인까지 갈 필요는 없고 접수 증빙이면 됩니다.

경로(2026-12-13 문서 확인): 개발자 콘솔 → 앱 → Marketplace → 제출. 단, 먼저 **Developer
Space를 공개 발행**해야 합니다(= 공개 개발자 프로필). 심사 결과는 보통 1주 이내.

두 가지 길:

- **안전안(권장)**: 이 앱(A)은 공유 링크용으로 그대로 두고, 코드를 복사해 앱을 하나 더
  등록(B)한 뒤 B만 Marketplace listing 신청 → B의 리뷰 티켓 링크를 Devpost에 붙입니다.
  A의 설치 링크는 영향을 받지 않습니다.
- **단순안(위험)**: A를 그대로 listing 신청. 리뷰 티켓은 받지만 **설치 링크가 죽습니다.**
  Atlassian 문서에 두 번 나오는 문장입니다: "Once you've listed an app on the Marketplace,
  you won't be able to distribute the app via the developer console." 심사위원이 설치하지
  못하면 본선 점수를 잃으므로 보너스 $1,500보다 손실이 큽니다.

**판단:** 설치 링크는 자격 요건이고 Marketplace는 보너스입니다. 둘을 동시에 노린다면
반드시 앱을 분리하세요. 시간이 없으면 **5단계만 하고 6단계는 포기**하는 것이 맞습니다.

## 7. 영상 (2~3시간)

`DEMO_SCRIPT.md`를 그대로 따릅니다. 규정 확인 결과(2026-12-13):

- **5분 미만**, YouTube **공개(Public)**, 링크를 제출 폼에 기재
- **"the Project functioning on the device for which it was built"** — 실제 Jira 화면에서
  동작하는 모습이 필요합니다. 터미널만으로는 이 항목을 온전히 만족하지 못합니다.
- 제3자 상표·저작권 음악 금지. Jira/Rovo는 스폰서 제품이라 화면에 나와도 됩니다.
- **AI 음성 금지 조항은 없습니다.** TTS 나레이션도 규정상 문제 없습니다(영어 자료여야
  하므로 영어 음성이 오히려 유리). 다만 심사 기준 Presentation 20%는 "이해하기 쉬운가"를
  보므로, 목소리 품질이 나쁘면 육성이 낫습니다.
- 첫 15초에 실제 모순 화면(타이틀 카드 금지), 3분 30초~4분 30초 목표.

촬영 전:

```bash
npm test && python3 tools/lint_manifest.py --strict
```

### 이미 만들어 둔 것 (draft)

`handoffs/🧩-codegeist-2026-배포-영상-준비/demo-kit/`

- `out/crosscheck-demo-draft.mp4` — 2분 01초, 영어 TTS 나레이션 + 영어 자막, 1280×720.
  화면 텍스트는 **앱의 실제 엔진 출력**(`src/core/*`)입니다. 단, Jira 화면이 아니라
  엔진을 로컬에서 돌린 것이고 모든 프레임에 `DRAFT · ENGINE RUN, NO TENANT` 라벨이 있어
  **제출용이 아닙니다.** 나레이션·자막·호흡·길이를 확인하는 용도입니다.
- `out/crosscheck-demo-draft.srt` — 최종 영상에 그대로 붙일 영어 자막.
- `out/crosscheck-cover-1280x853.png` — Devpost 커버 이미지(3:2).
- `README.ko.md` — 배포 후 Jira footage로 교체하는 순서.

## 8. Devpost 제출 (20분)

먼저 **Join hackathon**(codegeist2026.devpost.com) — 규정 동의가 민혁님 이름으로 남는
일이라 대신 누르지 않았습니다. 등록해야 제출 폼이 열립니다.

| Devpost 칸 | SUBMISSION.md 절 |
|---|---|
| Project name / Elevator pitch | `## Project name`, `## Elevator pitch` |
| About the project | `## Inspiration` ~ `## Built with` 전체 |
| How it meets the technology requirement | `## How this meets the technology requirement` |
| Setup / testing instructions | `## Setup, for a judge` |
| Built with | `## Built with` (쉼표 구분) |
| Try it out | `## Links` — 설치 링크·영상·(선택)GitHub·(선택)티켓 |
| Category | Apps for Software Teams |
| Bonus prizes | 4개 체크 + `## Bonus prizes submitted for` |

**보너스 금액 주의**: 한 제출물은 **그랜드 1 + 보너스 1**까지만 받습니다(각 보너스 풀은
6팀, 각 $1,500). 4개 풀에 동시 지원해도 최대 $1,500입니다. "$6,000 가능"처럼 쓰지 마세요.

### 제출 전 마지막 확인

- [ ] `app.id`가 실제 UUID — `lint --strict` 통과
- [ ] 설치 링크가 시크릿 창에서 열리고, 설치 화면에 스코프 7개가 보임
- [ ] 설치한 사이트에서 `Audit DEMO-1`이 실제 findings를 반환(빈 결과·경고만이면 스코프 확인)
- [ ] 영상이 Public, 5분 미만, **실제 Jira 화면** 포함
- [ ] Devpost는 **임시저장**으로 두고 마지막에 직접 제출

## 9. 문제가 생겼을 때

| 증상 | 원인 | 해결 |
|---|---|---|
| `forge deploy`가 `app.rovo`를 거부 | CLI 버전이 낮음 | `npm i -g @forge/cli@latest` |
| `forge deploy`가 `@forge/api`를 못 찾음 | `npm install` 누락 | 앱 디렉터리에서 `npm install` 후 재배포 |
| 심사 링크가 빈 앱을 가리킴 | development에만 배포 | `forge deploy -e production` 후 링크 재확인 |
| `forge lint`가 스코프 이름을 거부 | Preview 스코프 개편 | `developer.atlassian.com/platform/teamwork-graph/scopes`의 표와 대조 |
| 앱이 항상 "찾은 게 없다" | graph 스코프 미승인 | 관리자 콘솔에서 스코프 토글(반영 1분) |
| 머지된 PR을 못 봄 | `pull-request:external` 스코프 누락 | manifest에 추가 후 재배포·재설치(재동의 필요) |
| `could not resolve an ARI` | `context.cloudId` 없음 | Jira 이슈/Rovo 컨텍스트에서 호출했는지 확인 |
| 코멘트가 안 달림 | ADF 거부 후 v2도 실패 | `forge logs -e production` |
| 에이전트가 도구를 못 찾음 | `rovo:mcp` 외부 노출 꺼짐 | 관리자 콘솔 → Connected apps → Tools 토글 |
| 설치 링크가 사라짐 | Marketplace listing 신청 또는 Not sharing | 별도 앱 복사본으로 listing, 원본은 Sharing 유지 |

로그: `forge logs -e production --tail`
