# Supabase 설정 (1단계)

책계부와 섞이지 않게 새 프로젝트를 만든다. 메뉴 이름은 조금 다를 수 있다.

1. https://supabase.com/dashboard 에서 **New project**를 누른다. 이름은 `journal-planner`, 지역은 **Seoul**로 한다. 데이터베이스 비밀번호는 자동 생성하고 본인만 아는 곳에 보관한다.
2. 왼쪽 메뉴의 **SQL Editor**에서 `supabase/001_schema.sql` 전체를 붙여 넣고 **Run**을 누른다. "Success"가 나오면 끝이다.
3. **Authentication > Users > Add user > Create new user**에서 내 이메일과 비밀번호를 넣고 **Auto Confirm User**를 켠 뒤 만든다.
4. **Authentication > Sign In / Providers**에서 **Allow new users to sign up**을 끄고 저장한다.
5. **Settings > API Keys**에서 **Publishable key**(`sb_publishable_`로 시작)를, 프로젝트 주소(`https://....supabase.co`)와 함께 복사해 `js/config.js`에 넣는다.

`sb_secret_`으로 시작하는 키, `service_role` 키, 비밀번호는 저장소나 채팅에 넣지 않는다.
