/* 다른 계정 차단 확인 (실제 Supabase SQL Editor에서 실행) */
/* 읽기만 하고 아무것도 바꾸지 않는다. 주석은 휴대폰 복사에도 깨지지 않게 이 모양만 쓴다. */
/* 결과: role = authenticated, mine_total = 내 키워드 수, other_sees = 0 이면 통과 */
select set_config('check.mine', (select count(*) from public.keywords)::text, true);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000000","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000000', true);
select current_user as role, current_setting('check.mine') as mine_total,
  (select count(*) from public.keywords) + (select count(*) from public.focus_items)
  + (select count(*) from public.events) + (select count(*) from public.journals)
  + (select count(*) from public.weekly_resets) as other_sees;
