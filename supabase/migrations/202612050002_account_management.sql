begin;

create schema rina_private;
revoke all on schema rina_private from public, anon, authenticated;
grant usage on schema rina_private to authenticated;

create table rina_private.account_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table rina_private.account_admins enable row level security;

create table public.rina_signup_settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default true
);
insert into public.rina_signup_settings default values;
alter table public.rina_signup_settings enable row level security;
revoke all on public.rina_signup_settings from public, anon, authenticated;
grant select on public.rina_signup_settings to anon, authenticated;
create policy "Read signup availability" on public.rina_signup_settings
  for select to anon, authenticated using (true);

create function rina_private.check_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  signup_allowed boolean;
begin
  select enabled into signup_allowed from public.rina_signup_settings
    where singleton for share;
  if signup_allowed is distinct from true then
    raise exception using errcode = '23514', message = 'Rina Vape registration is closed';
  end if;
  return new;
end;
$$;
revoke all on function rina_private.check_signup() from public, anon, authenticated;
create trigger rina_check_signup before insert on auth.users
  for each row execute function rina_private.check_signup();

create function rina_private.manage_accounts(
  action text, signup_enabled boolean, target_id uuid
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  admin boolean;
begin
  select exists (
    select 1 from rina_private.account_admins a
    join auth.sessions s on s.user_id = a.user_id
    where a.user_id = caller and s.id::text = auth.jwt()->>'session_id'
      and (s.not_after is null or s.not_after > now())
  ) into admin;

  if action = 'access' then
    return to_jsonb(admin);
  end if;
  if not admin then
    raise exception using errcode = '42501', message = 'Account management requires an administrator session';
  end if;

  case action
    when 'list' then
      return coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', u.id, 'email', u.email, 'created_at', u.created_at,
          'last_sign_in_at', u.last_sign_in_at, 'is_admin', a.user_id is not null
        ) order by u.created_at, u.id)
        from auth.users u left join rina_private.account_admins a on a.user_id = u.id
      ), '[]'::jsonb);
    when 'set_signup' then
      update public.rina_signup_settings set enabled = signup_enabled where singleton;
      return to_jsonb(signup_enabled);
    when 'delete' then
      if target_id = caller or exists (
        select 1 from rina_private.account_admins where user_id = target_id
      ) then
        raise exception using errcode = '42501', message = 'Administrator accounts are protected';
      end if;
      delete from auth.users where id = target_id;
      return to_jsonb(found);
    else
      raise exception using errcode = '22023', message = 'Unknown account management action';
  end case;
end;
$$;
revoke all on function rina_private.manage_accounts(text, boolean, uuid) from public, anon, authenticated;
grant execute on function rina_private.manage_accounts(text, boolean, uuid) to authenticated;

create function public.rina_manage_accounts(
  action text, signup_enabled boolean default null, target_id uuid default null
) returns jsonb
language sql security invoker set search_path = '' as $$
  select rina_private.manage_accounts(action, signup_enabled, target_id);
$$;
revoke all on function public.rina_manage_accounts(text, boolean, uuid) from public, anon, authenticated;
grant execute on function public.rina_manage_accounts(text, boolean, uuid) to authenticated;

commit;
