-- StudyXL.in: profiles, private student workspaces and admin-only reporting.
create extension if not exists pgcrypto;
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  role text not null default 'student' check (role in ('student','admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.student_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists profiles_created_at_idx on public.profiles(created_at desc);
alter table public.profiles enable row level security;
alter table public.student_data enable row level security;
create policy "Users can read own profile" on public.profiles for select to authenticated using (auth.uid() = id);
create policy "Users can read own workspace" on public.student_data for select to authenticated using (auth.uid() = user_id);
create policy "Users can create own workspace" on public.student_data for insert to authenticated with check (auth.uid() = user_id);
create policy "Users can update own workspace" on public.student_data for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create or replace function public.studyxl_handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
 insert into public.profiles(id,display_name) values(new.id, coalesce(new.raw_user_meta_data->>'display_name','')) on conflict(id) do nothing;
 return new;
end; $$;
drop trigger if exists on_auth_user_created_studyxl on auth.users;
create trigger on_auth_user_created_studyxl after insert on auth.users for each row execute procedure public.studyxl_handle_new_user();
-- Admins are explicitly assigned by the project owner in the SQL editor.
create or replace function public.studyxl_admin_stats() returns jsonb language plpgsql security definer set search_path = public as $$
declare result jsonb;
begin
 if not exists(select 1 from public.profiles where id=auth.uid() and role='admin') then raise exception 'Not authorized'; end if;
 select jsonb_build_object('students',(select count(*) from profiles where role='student'),'workspaces',(select count(*) from student_data),'tasks',(select coalesce(sum(jsonb_array_length(coalesce(data->'tasks','[]'::jsonb))),0) from student_data)) into result;
 return result;
end; $$;
create or replace function public.studyxl_admin_students() returns table(id uuid,display_name text,role text,email text,created_at timestamptz) language plpgsql security definer set search_path = public as $$
begin
 if not exists(select 1 from public.profiles where id=auth.uid() and role='admin') then raise exception 'Not authorized'; end if;
 return query select p.id,p.display_name,p.role,u.email,p.created_at from profiles p join auth.users u on u.id=p.id order by p.created_at desc limit 500;
end; $$;
revoke all on function public.studyxl_admin_stats() from public;
revoke all on function public.studyxl_admin_students() from public;
grant execute on function public.studyxl_admin_stats() to authenticated;
grant execute on function public.studyxl_admin_students() to authenticated;
