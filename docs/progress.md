# 진행 상황과 이어받기

새 대화를 시작하면 이 문서를 먼저 읽고, 작업이 끝날 때마다 고친다.

마지막 갱신: 2026-12-25

## 지금 위치: 3단계(구글 캘린더 읽기) 만듦, 사용자 설정 기다리는 중

3단계 방식은 사용자와 다시 정했다(2026-12-25). OAuth/Edge Function 대신 Apps Script(설계서 4장). 장소도 보이게, 플래너로 돌아올 때 자동으로 가져오게 하기로 했다.
만든 것 (작업 가지 `claude/fervent-fermat-njeyxi`, 아직 main에 안 합침)
- `supabase/002_google_calendar.sql`: `events.location` 칸, `calendar_links`(본인만, 주소 모양 검사)
- `apps-script/Code.gs`, `apps-script/appsscript.json`: 사용자 구글 계정에 붙여 넣을 읽기 전용 웹 앱. 열쇠는 스크립트 속성에만 둔다.
- `js/calendar.js`(주소 만들기, 가져오기, 맞추기 규칙), `js/today.js`(연결/해제 시트, 구글 표시, 새로고침, 돌아올 때 1분 간격 가져오기)
- 설정 안내: `docs/google_calendar_setup.md`
- 시험 통과: `node tests/app_test.cjs`, `node tests/calendar_test.mjs`, `node tests/apps_script_test.cjs`, `tests/run_rls_test.sh`
남은 것
- (끝남) SQL 실행(ok = true), main 반영(2026-12-25, 사용자 허락)
- (끝남) 사용자가 Apps Script 만들기, setup, 배포, 플래너 연결까지 함. "연결됨"은 됐지만 일정이 안 들어옴 → 일정이 공유받은 캘린더에 있었다.
- (끝남) 사용자 결정: 체크해 둔 캘린더 전부 가져오기. 사용자가 Code.gs 새 버전 배포, 공유 캘린더 일정 들어옴 확인. main 반영(2026-12-25, 사용자 허락). 지금: 휴대폰 확인 안내함
- 마지막으로 가져온 때를 화면 아래 연결 줄에도 보여 줌(저녁 화면에서도 보이게).
- 휴대폰 확인

## 2단계에서 끝난 것 (2026-12-19 main 반영, 휴대폰 확인 완료)
- 오늘 화면(아침, 저녁, 일기 자동 저장), 화면 전환 효과, 휴대폰 아래 바와 PC 아이콘 막대, 디자인 손질(고운바탕+고운돋움, 작은 모서리)

## 1단계에서 끝난 것 (2026-12-19 휴대폰 확인 완료)
- 로그인 화면과 2027 키워드 확인 화면 (`index.html`, `js/app.js`, `css/app.css`)
- 데이터 표와 접근 규칙 (`supabase/001_schema.sql`), 실제 Supabase 프로젝트 `journal-planner`(주소 `https://hrovhaltryknidvwfdna.supabase.co`)에 적용
- 본인 계정 생성, 신규 가입 막기(설정에서 꺼짐 확인)
- `js/config.js`에 프로젝트 주소와 publishable 키
- 배포: 저장소 Public, GitHub Pages(main, root) → https://koala89private.github.io/journal-planner/
- 확인
  - 로컬: `tests/run_rls_test.sh`, `tests/login_test.py` 통과
  - 로그아웃 상태: 표 5개 읽기, 쓰기 모두 42501 permission denied (작업 환경에서 curl로 확인)
  - 다른 계정: `tests/other_account_check.sql`을 SQL Editor에서 실행 → mine_total 3, other_sees 0
  - 휴대폰: 로그인, 키워드 저장, 새로고침 유지, 로그아웃 모두 됨

## 정한 것
- 로그인은 이메일과 비밀번호. 앱에 가입 화면은 없다.
- 구글 캘린더는 개인 계정, 읽기 전용. Apps Script 방식(2026-12-25). 제목, 시간, 장소, 일정 ID만 가져온다.
- 못 한 날에도 꽃은 시들지 않고, 연속 기록이 끊겼다는 경고도 없다.
- Supabase의 GitHub 연동 기능은 쓰지 않는다. SQL은 SQL Editor에 직접 붙여 넣는다.
- 배포는 저장소를 Public으로 바꾸고 GitHub Pages로 한다(무료 Pages는 Public 저장소만 지원). 설계서, 시안, 작업 기록, 첫 커밋의 이메일이 공개된다는 점을 알렸다.
- "Supabase 연결했어"는 프로젝트를 만들었다는 뜻이었다. GitHub 연동은 켜지 않았다(대시보드의 `main`은 기본 표시).
- 화면 전환 효과를 절제해서 쓴다. 어디에 무엇을 쓸지는 설계서 5장에 적었다.
- 배포 파일은 main에서 나간다. 작업 가지에서 만든 뒤 사용자 허락을 받아 main에 합친다.

## 작업 요령
- 사용자는 주로 휴대폰으로 Supabase를 다룬다. 휴대폰 복사에서 줄바꿈이 공백으로 바뀌므로 SQL 주석은 `--` 대신 `/* */`만 쓴다. SQL 끝에 결과를 보여 주는 `select`를 붙이면 성공 여부를 바로 알 수 있다.
- SQL 파일은 `https://github.com/koala89private/journal-planner/raw/main/<경로>` 링크로 주고, SQL Editor는 `https://supabase.com/dashboard/project/hrovhaltryknidvwfdna/sql/new`로 바로 보낸다.
- 작업 환경 `journal-planner`는 이 Supabase 주소 접속을 허용한다. github.io는 막혀 있어 배포본은 main을 로컬에서 띄워 확인한다.

