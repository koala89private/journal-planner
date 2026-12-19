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
2. `docs/setup_supabase.md`의 2~4번 (지금: 2번 SQL 실행 안내함): SQL 실행, 본인 계정 만들기, 신규 가입 막기
3. 프로젝트 주소와 publishable 키를 `js/config.js`에 넣기. secret 키는 받지 않는다.
4. 배포 방법 정하기(아래)
5. 실제 Supabase에서 로그인, 저장, 로그아웃 상태 차단을 확인하고 휴대폰으로 확인받기

## 정한 것
- 로그인은 이메일과 비밀번호. 앱에 가입 화면은 없다.
- 구글 캘린더는 개인 계정, 읽기 전용. 2단계 다음에 붙인다.
- 못 한 날에도 꽃은 시들지 않고, 연속 기록이 끊겼다는 경고도 없다.
- Supabase의 GitHub 연동 기능은 쓰지 않는다. SQL은 SQL Editor에 직접 붙여 넣는다.

## 정해야 할 것
- 배포: 저장소가 Private이다. 무료 계정의 GitHub Pages가 Private 저장소를 지원하는지 확인하고, 안 되면 Public 전환과 다른 무료 배포 서비스를 비교해 사용자에게 고르게 한다. Public으로 바꾸면 설계서와 시안도 공개된다.
