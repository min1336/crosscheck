# 제출 상태 (2026-12-15 17:10 KST)

## 끝난 것

| 항목 | 상태 |
|---|---|
| 코드·테스트 | 120개 통과, 의존성 0, `forge lint` 무결점 |
| 앱 등록 | `ari:cloud:ecosystem::app/25b92c11-2609-446f-88cd-9c6933d6acff` |
| 배포 | production **v2.5.0** |
| 설치 | `aldursjrnf123.atlassian.net` Jira (무료 플랜) |
| 심사위원 설치 링크 | 발급·화면 확인 → `SHARE_LINK.txt`, `INSTALL.md` |
| 이슈 패널 | 라이브에서 실제 파인딩 표시 (KAN-3) |
| 코멘트 쓰기 | 실제 게시 + 재감사 시 중복 없음 (`cc-c67fb564`) |
| GitHub | https://github.com/min1336/crosscheck (MIT, 49 files) |
| 데모 영상 | https://youtu.be/J0lHJqPbWqk — **공개**, 1:31, 1080p, 영어 자막 |
| Devpost | 참가 등록 + 프로젝트 `Crosscheck` (`1350312`) 4/5 단계 저장 |

## 남은 것 (사람 손이 필요)

1. **Devpost 최종 Submit** — Submit 화면에서 약관 체크 1개 + 버튼 1개.
   - 필요하면 직전 단계의 연령/자격/비직원 확인 3개도 체크해야 할 수 있음(대신 서명하지 않았음).
   - 보너스는 현재 `Best app with Atlassian MCP` 선택. 바꾸려면 1분.
2. **잔여 선택**: YouTube 설명의 GitHub 링크는 일회성 인증 전이라 클릭 불가 상태. 필요 시 Studio에서 인증.

## 다시 확인하는 방법

- 앱: `https://aldursjrnf123.atlassian.net/browse/KAN-3` → 앱 작업 보기 → Crosscheck
- 설치 링크: `SHARE_LINK.txt` (시크릿 창에서 설치 화면 확인됨)
- 영상: oEmbed로 공개 확인 (`https://www.youtube.com/oembed?url=https://youtu.be/J0lHJqPbWqk` → 200)
- Devpost 초안: `https://devpost.com/submit-to/31572-.../manage/submissions/1350312-crosscheck/finalization`

## 이번 세션에 고친 라이브 전용 결함 5건

1. `requestJira`는 Route 객체 필요 → `route` 태그 주입
2. Custom UI 브리지가 `{call:{functionKey,payload}}`로 감쌈 → 리졸버에서 unwrap (안 했으면 "Post findings" 버튼이 감사만 반복)
3. GraphQL `200 + data + errors[]`의 필드 오류를 무시 → 경고로 승격
4. 문서 예제의 `title` vs 실제 스키마 `summary` → `summary` 사용, 오류 노출
5. 그래프 빈 결과를 "깨끗함"으로 표시 → "증거 부족" 상태 추가

자세한 내용: `REVIEW-redteam.md` §6, `RUNBOOK.ko.md` §6.
