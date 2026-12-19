# 진행 상황과 이어받기

새 대화를 시작하면 이 문서를 먼저 읽고, 작업이 끝날 때마다 고친다.

마지막 갱신: 2026-12-19

## 지금 위치: 1단계 (로그인, 데이터 표, 접근 규칙)

끝난 것
- 로그인 화면과 2027 키워드 확인 화면 (`index.html`, `js/app.js`, `css/app.css`)
- 데이터 표와 접근 규칙 (`supabase/001_schema.sql`)
- 시험 두 개 통과: `tests/run_rls_test.sh`(로컬 PostgreSQL), `tests/login_test.py`(가짜 응답). 실제 Supabase로는 아직 시험하지 않았다.

남은 것 (사용자에게 한 번에 하나씩 안내)
1. ~~Supabase 새 프로젝트 `journal-planner` 만들기~~ 완료(2026-12-19, 사용자 확인)
2. `docs/setup_supabase.md`의 2~4번 (완료, 2026-12-19. SQL은 `/* */` 주석으로 바꾼 뒤 휴대폰에서 실행해 tables 5 확인): SQL 실행, 본인 계정 만들기, 신규 가입 막기
3. 프로젝트 주소와 publishable 키를 `js/config.js`에 넣기. (완료, 2026-12-19) secret 키는 받지 않는다.
4. 배포: 사용자가 B(저장소 Public 전환 + GitHub Pages)를 골랐다(2026-12-19). main 반영 완료(사용자 허락). Public 전환, Pages 켜기 완료. 주소 https://koala89private.github.io/journal-planner/ . main을 로컬에서 띄워 실제 Supabase로 로그인 화면이 오류 없이 뜨는 것 확인
5. (2026-12-19 확인: 가입 막힘. 로그아웃 상태로 표 5개 읽기와 쓰기가 모두 42501 permission denied로 막힘. 작업 환경 `journal-planner`에서 이 Supabase 주소 접속을 허용해 두었다. 휴대폰 복사 때 줄바꿈이 사라져 `--` 주석이 전체를 덮는 문제가 있었으니 SQL 주석은 `/* */`만 쓴다. 휴대폰에서 로그인, 키워드 저장, 새로고침 유지, 로그아웃 모두 사용자 확인 완료. 남은 것: 다른 계정 차단을 `tests/other_account_check.sql`로 SQL Editor에서 확인(안내함)) 실제 Supabase에서 로그인, 저장, 로그아웃 상태 차단을 확인하고 휴대폰으로 확인받기

## 정한 것
- 로그인은 이메일과 비밀번호. 앱에 가입 화면은 없다.
- 구글 캘린더는 개인 계정, 읽기 전용. 2단계 다음에 붙인다.
- 못 한 날에도 꽃은 시들지 않고, 연속 기록이 끊겼다는 경고도 없다.
- Supabase의 GitHub 연동 기능은 쓰지 않는다. SQL은 SQL Editor에 직접 붙여 넣는다.

## 정해야 할 것
- (정함) 배포는 저장소를 Public으로 바꾸고 GitHub Pages로 한다. 무료 계정의 Pages는 Public 저장소만 지원한다. 설계서, 시안, 작업 기록, 첫 커밋의 이메일도 공개된다는 점을 사용자에게 알렸다.
