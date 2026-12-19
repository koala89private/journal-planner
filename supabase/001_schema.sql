/* 개인 저널 플래너 1단계: 데이터 표와 접근 규칙 */
/* Supabase > SQL Editor에 전체를 붙여 넣고 한 번 실행한다. */
/* 중간에 오류가 나면 아무것도 만들어지지 않는다. */
begin;

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
revoke execute on function public.touch_updated_at() from public;

create table public.keywords (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  year int not null,
  name text not null check (char_length(name) between 1 and 30),
  flower text not null check (flower in ('yellow', 'tulip', 'white')),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, year, name),
  unique (id, user_id)
);

/* 키워드나 일기를 가리킬 때 user_id도 함께 맞춰서, 남의 기록을 가리킬 수 없게 한다. */
create table public.focus_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  text text not null check (char_length(text) between 1 and 200),
  keyword_id uuid not null,
  result text check (result in ('done', 'partial', 'missed')),
  sort_order int not null check (sort_order between 0 and 2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (keyword_id, user_id) references public.keywords (id, user_id),
  unique (user_id, date, sort_order) deferrable
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  time time,
  title text not null check (char_length(title) between 1 and 300),
  note text,
  source text not null default 'manual' check (source in ('manual', 'google')),
  google_event_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((source = 'google') = (google_event_id is not null)),
  unique (user_id, google_event_id, date)
);
create index on public.events (user_id, date);

create table public.journals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  body text not null default '',
  keyword_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (keyword_id, user_id) references public.keywords (id, user_id),
  unique (user_id, date),
  unique (id, user_id)
);

create table public.weekly_resets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  kept_sentence text,
  source_journal_id uuid,
  work_line text,
  next_keyword_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (source_journal_id, user_id) references public.journals (id, user_id),
  foreign key (next_keyword_id, user_id) references public.keywords (id, user_id),
  unique (user_id, week_start)
);

do $$
declare t text;
begin
  foreach t in array array['keywords', 'focus_items', 'events', 'journals', 'weekly_resets'] loop
    execute format('create trigger touch before update on public.%I for each row execute function public.touch_updated_at()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "본인 기록만" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

commit;

/* 확인: 결과 칸에 tables = 5가 나오면 성공이다. */
select count(*) as tables from pg_tables where schemaname = 'public';
