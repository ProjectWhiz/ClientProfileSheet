create table if not exists public.employee_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  display_name text not null default '',
  is_owner boolean not null default false,
  can_manage_users boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.is_employee()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.employee_profiles
    where id = (select auth.uid())
  );
$$;

revoke all on function public.is_employee() from public;
grant execute on function public.is_employee() to authenticated;

alter table public.employee_profiles enable row level security;

drop policy if exists "Employees can read their own profile" on public.employee_profiles;
create policy "Employees can read their own profile"
on public.employee_profiles
for select
to authenticated
using (id = (select auth.uid()));

drop policy if exists "Allow read for authenticated users" on public.client_profile_submissions;
drop policy if exists "Employees can read client profile submissions" on public.client_profile_submissions;
create policy "Employees can read client profile submissions"
on public.client_profile_submissions
for select
to authenticated
using (public.is_employee());
