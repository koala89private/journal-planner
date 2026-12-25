\set ON_ERROR_STOP on
create role anon; create role authenticated;
create schema auth; grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
\i supabase/001_schema.sql
\i supabase/002_google_calendar.sql
create function pg_temp.fails(q text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then raise notice '차단 확인: %', sqlerrm; return; end;
  raise exception '막혀야 하는데 통과함: %', q;
end $$;
-- A가 기록
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into public.keywords (id, year, name, flower) values ('10000000-0000-0000-0000-000000000000', 2027, '기여', 'yellow');
insert into public.focus_items (date, text, keyword_id, sort_order) values ('2027-01-05', 'x', '10000000-0000-0000-0000-000000000000', 0);
insert into public.journals (date, body) values ('2027-01-05', '비밀');
insert into public.events (date, title) values ('2027-01-05', 'e');
insert into public.weekly_resets (week_start) values ('2027-01-04');
insert into public.calendar_links (feed_url) values ('https://script.google.com/macros/s/AKfycbx_test-1/exec?key=0123456789abcdef0123456789abcdef');
insert into public.events (date, title, location, source, google_event_id) values ('2027-01-05', 'g', '강남역', 'google', 'g1@1');
select pg_temp.fails($$insert into public.calendar_links (user_id, feed_url) values ('00000000-0000-0000-0000-00000000000a', 'https://evil.example.com/exec?key=0123456789abcdef0123456789abcdef') on conflict (user_id) do update set feed_url = excluded.feed_url$$);
select pg_temp.fails($$insert into public.focus_items (date, text, keyword_id, sort_order) values ('2027-01-05','4번째','10000000-0000-0000-0000-000000000000',3)$$);
select pg_temp.fails($$insert into public.weekly_resets (week_start) values ('2027-01-05')$$);
update public.journals set body = '고침';
-- B는 A의 기록을 보거나 바꿀 수 없다
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$
declare t text; n int;
begin
  foreach t in array array['keywords','focus_items','events','journals','weekly_resets','calendar_links'] loop
    execute format('select count(*) from public.%I', t) into n; if n <> 0 then raise exception '% 노출', t; end if;
    execute format('delete from public.%I', t); get diagnostics n = row_count; if n <> 0 then raise exception '% 삭제됨', t; end if;
  end loop;
end $$;
select pg_temp.fails($$insert into public.journals (user_id, date) values ('00000000-0000-0000-0000-00000000000a','2027-01-06')$$);
select pg_temp.fails($$insert into public.journals (date, keyword_id) values ('2027-01-06','10000000-0000-0000-0000-000000000000')$$);
-- 로그아웃 상태
reset role; set request.jwt.claim.sub = ''; set role anon;
select pg_temp.fails('select * from public.keywords'); select pg_temp.fails('select * from public.focus_items');
select pg_temp.fails('select * from public.events'); select pg_temp.fails('select * from public.journals');
select pg_temp.fails('select * from public.weekly_resets'); select pg_temp.fails('select * from public.calendar_links');
reset role;
do $$ begin if (select count(*) from public.calendar_links) <> 1 then raise exception 'A 연결 손상'; end if; end $$;
do $$ begin if (select count(*) from public.journals where body='고침') <> 1 then raise exception 'A 기록 손상'; end if; end $$;
\echo 통과
