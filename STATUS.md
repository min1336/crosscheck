# 제출 상태 (2026-12-15 17:58 KST)

## 제출 완료

| 항목 | 상태 |
|---|---|
| Devpost 프로젝트 | **Submitted** — https://devpost.com/software/crosscheck-gcnif4 |
| 제출 시각 | 2026-12-15 17:58 KST (마감 2026-12-23 05:00 KST / 12-22 15:00 EST) |
| 카테고리 / 보너스 | `Apps for Software Teams` · `Best app with Atlassian MCP` |
| 자격 확인 3항목 | 만 18세 이상 · 적격 관할지역 · Atlassian/Devpost 비직원 — 모두 체크·저장 |
| 약관 동의 | Official Rules + Devpost Terms of Service 동의 후 제출 |
| 썸네일 | 커버 이미지 업로드 완료(공개 og:image로 확인) |
| 제출 확인 화면 | `docs/devpost-submitted.png` |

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
| Devpost | 참가 등록 + 프로젝트 제출 완료 |

## 남은 선택 (필수 아님)

1. **보너스 재선택** — 현재 `Best app with Atlassian MCP`. 마감 전까지 변경 가능.
2. **YouTube 설명의 GitHub 링크** — 일회성 인증 전이라 클릭 불가 상태. 필요 시 Studio에서 인증.
3. **마감 전 수정** — 제출 후에도 2026-12-22 15:00 EST까지 `Edit hackathon submission`으로 수정 가능.
4. **갤러리 노출** — 주최측이 갤러리를 공개하면 자동 노출. 현재 `project-gallery`는 "아직 공개되지 않음" 상태.

## 다시 확인하는 방법

- 공개 프로젝트 페이지: https://devpost.com/software/crosscheck-gcnif4
- 내 제출 상태: My projects → Crosscheck (배지 `Submitted`)
- 앱: `https://aldursjrnf123.atlassian.net/browse/KAN-3` → 앱 작업 보기 → Crosscheck
- 설치 링크: `SHARE_LINK.txt` (시크릿 창에서 설치 화면 확인됨)
- 영상: oEmbed로 공개 확인 (`https://www.youtube.com/oembed?url=https://youtu.be/J0lHJqPbWqk` → 200)

## 이번 세션에 고친 라이브 전용 결함 5건

1. `requestJira`는 Route 객체 필요 → `route` 태그 주입
2. Custom UI 브리지가 `{call:{functionKey,payload}}`로 감쌈 → 리졸버에서 unwrap (안 했으면 "Post findings" 버튼이 감사만 반복)
3. GraphQL `200 + data + errors[]`의 필드 오류를 무시 → 경고로 승격
4. 문서 예제의 `title` vs 실제 스키마 `summary` → `summary` 사용, 오류 노출
5. 그래프 빈 결과를 "깨끗함"으로 표시 → "증거 부족" 상태 추가

자세한 내용: `REVIEW-redteam.md` §6, `RUNBOOK.ko.md` §6.
