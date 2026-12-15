# Codegeist 2026 — 실행 런북 (2026-12-15 현재 상태판)

- **마감: 2026-12-22 12:00 PST = 12/23(수) 05:00 KST**
- 심사: 2027-01-05 ~ 02-03 · 발표: 2027-02-15
- 이 문서는 "앞으로 할 일"이 아니라 **무엇이 이미 끝났고 무엇이 남았는지**를 적는다.

---

## 0. 지금 상태 (2026-12-15 16:25 KST)

| 항목 | 상태 | 증거 |
|---|---|---|
| 코드·테스트 | ✅ 120개 통과, 의존성 0 | `npm test` → `# pass 120` |
| manifest | ✅ `forge lint` "No issues found" | 자체 린터·selftest도 통과 |
| 앱 등록 | ✅ `ari:cloud:ecosystem::app/25b92c11-2609-446f-88cd-9c6933d6acff` | `manifest.yml`의 `app.id` |
| 배포 | ✅ production **v2.5.0** | `forge deploy -e production` |
| 설치 | ✅ `aldursjrnf123.atlassian.net` Jira | `forge install list` → Up-to-date |
| 심사위원 설치 링크 | ✅ 발급·확인 | `SHARE_LINK.txt` |
| 라이브 감사 | ✅ KAN-3에서 `owner_mismatch` 실검출 | `docs/live-panel-crop.png` |
| 코멘트 쓰기·중복 방지 | ✅ 실검증 (cc-c67fb564, 재감사 시 "already posted") | Jira 활동 탭 |
| GitHub 공개 저장소 | ✅ https://github.com/min1336/crosscheck | MIT |
| 데모 영상 | ⬜ 제작·업로드 필요 | `DEMO_SCRIPT.md` |
| Devpost 제출 | ⬜ 초안 저장·최종 Submit 필요 | `SUBMISSION.md` |

계정·조직:
- Atlassian: `aldursjrnf123@gmail.com` (Google 로그인), 조직 `aldursjrnf123`
- Developer Space: `Crosscheck Lab` = `1b565ad0-5f7a-4295-84b9-c1964e9aca9c`
- Forge CLI: 16.1.0 (Node 24.24.0 권장 — Node 26은 번들링 중 OOM)

---

## 1. 재배포가 필요할 때 (5분)

```bash
# Node 24.x + Forge CLI 16.x
forge login -u <email> --read-token --non-interactive   # API 토큰은 id.atlassian.com/manage-profile/security/api-tokens
cd contests/codegeist-2026
npm install
npm test && python3 tools/lint_manifest.py
forge deploy -e production
```

주의해서 볼 것:
- **UI 번들을 다시 만들었는지**: `src/frontend/static/app.js`를 고쳤다면 esbuild로
  `app.bundle.js`를 다시 만들어야 배포본에 반영됩니다.
  `npx esbuild src/frontend/static/app.js --bundle --format=iife --target=es2020 --minify --outfile=src/frontend/static/app.bundle.js`
- 새 모듈/스코프가 생기면 `forge install --upgrade -e production -s aldursjrnf123.atlassian.net -p Jira --confirm-scopes --non-interactive`
- 배포 후 이슈 화면에서 패널이 안 보이면 **새로고침 한 번** (모듈 등록이 늦게 반영).

## 2. 심사위원 설치 링크

`SHARE_LINK.txt`의 URL. 조건:
- 시크릿 창에서 열어 설치 화면(권한 10개)이 뜨는 것을 확인했다.
- **Marketplace listing을 신청하면 이 링크가 죽는다.** 그래서 Marketplace 보너스는
  포기했다(보너스 $1,500 < 설치 링크 상실). 새 링크를 생성(Generate new link)해도 기존
  링크가 죽으니 심사 기간에는 건드리지 않는다.

## 3. 라이브 검증을 다시 할 때

1. `https://aldursjrnf123.atlassian.net/browse/KAN-3` → **앱 작업 보기 → Crosscheck**
2. 패널이 `needs review` / `[MEDIUM] A comment names a different owner`를 보여주면 정상.
3. **Post findings to this issue** → 활동 탭에 `Crosscheck found 1 contradiction` 코멘트.
4. 다시 열면 같은 파인딩에 `already posted` 배지가 붙고 버튼이 비활성화된다.

데모 데이터(스페이스 `KAN`):
- `KAN-1` 진행 중, 설명에 "Blocked by KAN-2" (블로커가 완료된 상태)
- `KAN-2` 완료
- `KAN-3` 진행 중, 코멘트에 `owner: Sara Lindqvist` (담당자는 김민혁)

## 4. 영상

`DEMO_SCRIPT.md` 사용. 반드시:
- 5분 미만, YouTube **공개**, 제3자 상표·저작권 음악 없음
- 실제 Jira 화면이 나와야 함 ("the Project functioning on the device for which it was built")
- 화면에 없는 주장을 나레이션으로 하지 않음

## 5. Devpost

`SUBMISSION.md`가 폼에 그대로 붙는 문안이다. 최종 Submit은 민혁님 확인 후에 누른다.

## 6. 문제가 생겼을 때 (2026-12-15에 실제로 겪은 것)

| 증상 | 원인 | 해결 |
|---|---|---|
| `forge deploy`가 `audit-work-item` 액션에서 실패 | 액션 설명 255자 초과 | 244자로 축약 (지금 통과) |
| `app.rovo`를 "additional property"로 거부 | 오래된 `@forge/manifest` | CLI 16.1.0에서는 정상. CLI 업그레이드 |
| 배포가 `ERR_WORKER_OUT_OF_MEMORY`로 죽음 | UI Kit 2(React+Atlassian UI) 번들링 | Custom UI로 전환(99KB), Node 24 사용 |
| 패널에서 "Entry point 'resolver' ... does not exist" | 모듈에 `resolver` 미선언 | `resolver.function: panelResolver` 선언 |
| "You must create your route using the 'route' export" | `requestJira`에 문자열 경로 | `route` 태그 주입 |
| "Post findings"가 감사만 다시 함 | Custom UI 브리지가 `{call:{functionKey,payload}}`로 감쌈 | 리졸버에서 unwrap |
| 그래프가 늘 "찾은 게 없다" | `title` 필드 없음(`summary`가 정답) / 200+errors 무시 | 필드 오류를 경고로 승격, `summary` 사용 |
| 새 사이트에서 그래프가 비어 있음 | 색인 지연(수 분~수십 분) | 패널이 "증거 부족"으로 정직하게 표시 |
