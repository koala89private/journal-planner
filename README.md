# journal-planner

아침에 정하고, 저녁에 돌아보고, 일요일에 정리하는 개인 저널입니다.

- 진행 상황: [docs/progress.md](docs/progress.md)
- 설계서: [docs/planner_spec.md](docs/planner_spec.md)
- Supabase 설정: [docs/setup_supabase.md](docs/setup_supabase.md)
- 데이터 표: [supabase/001_schema.sql](supabase/001_schema.sql)

## 진행 상황

- [ ] 1단계 로그인, 데이터 표, 접근 규칙 (코드 작성됨, Supabase 연결 전)
- [ ] 2단계 오늘 화면과 일기
- [ ] 3단계 구글 캘린더 읽기 연동
- [ ] 4단계 정원과 주간 리셋
- [ ] 5단계 회고록과 .md 내보내기
- [ ] 6단계 Basement 자동화 (PC에서 별도 진행)

## 시험

`tests/run_rls_test.sh`는 로컬 PostgreSQL로 접근 규칙을, `python3 tests/login_test.py`는 로그인 화면을 시험합니다.
