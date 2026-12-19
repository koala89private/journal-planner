# 진행 상황과 이어받기

새 대화를 시작하면 이 문서를 먼저 읽고, 작업이 끝날 때마다 고친다.

마지막 갱신: 2026-12-19

## 지금 위치: 2단계(오늘 화면: 아침, 저녁, 일기 자동 저장) 만드는 중

2단계 계획은 사용자 확인을 받았다(2026-12-19).
만든 것 (작업 가지 `claude/fervent-fermat-njeyxi`, 아직 main에 안 합침)
- `js/today.js` 오늘 화면(집중할 것 최대 3개와 키워드 시트, 일정 시트, 저녁 돌아보기, 일정 메모, 저녁 하늘의 꽃/새싹, 날짜 앞뒤 이동)
- `js/journal.js` 일기 자동 저장(기기 임시 저장, 다시 연결되면 올림, 다른 기기와 다르면 둘 다 보여 주고 고르게 함)
- `js/motion.js` 화면 전환 효과(설계서 5장), `js/dates.js` 한국 시간 날짜
- 시험: `node tests/app_test.cjs`(가짜 Supabase로 화면 전체) 통과, `tests/run_rls_test.sh` 통과. Python 로그인 시험은 이 시험으로 옮기고 지웠다.
남은 것
- (끝남) 내비게이션 점검: 사용자가 옆 메뉴 모음 캡처를 보냈다. 휴대폰은 아래 바(글 쓸 때와 아래로 스크롤할 때 숨김), PC는 왼쪽 아이콘 막대로 정했다(설계서 5장).
- (끝남) 디자인 손질: 사용자가 "AI스럽다"고 해서 taste-skill(GitHub Leonxlnx/taste-skill, 이 세션에서는 /plugin을 못 써 원문만 읽음)의 기준으로 점검했다. 사용자가 A안을 골라 글꼴을 고운바탕+고운돋움으로 바꾸고, 알약 모양을 없애고, 안내 문구를 줄이고, 저녁 결과 선택을 밑줄 방식으로 바꿨다(설계서 5장).
- main 반영 완료(2026-12-19, 사용자 허락). 지금: 휴대폰 확인 안내함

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
- 구글 캘린더는 개인 계정, 읽기 전용. 2단계 다음에 붙인다.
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

