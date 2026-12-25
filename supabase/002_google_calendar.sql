/* 개인 저널 플래너 3단계: 구글 캘린더 (Apps Script) */
/* Supabase > SQL Editor에 전체를 붙여 넣고 한 번 실행한다. 주석은 휴대폰 복사에도 깨지지 않게 이 모양만 쓴다. */
/* 중간에 오류가 나면 아무것도 만들어지지 않는다. */
begin;

/* 일정에 장소 칸을 더한다. 구글 일정의 장소만 담고, 설명과 참석자는 담지 않는다. */
alter table public.events add column location text check (char_length(location) <= 300);

/* Apps Script 주소(열쇠 포함)를 본인만 읽고 쓸 수 있게 저장한다. */
create table public.calendar_links (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  feed_url text not null check (feed_url ~ '^https://script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec\?key=[A-Za-z0-9]{32,128}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger touch before update on public.calendar_links for each row execute function public.touch_updated_at();
alter table public.calendar_links enable row level security;
revoke all on public.calendar_links from anon, authenticated;
grant select, insert, update, delete on public.calendar_links to authenticated;
create policy "본인 기록만" on public.calendar_links for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

commit;

/* 확인: 결과 칸에 ok = true 가 나오면 성공이다. */
select (select count(*) from pg_tables where schemaname = 'public') = 6
  and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'events' and column_name = 'location') as ok;
