begin;

create or replace function rina_private.manage_accounts(
  action text, signup_enabled boolean, target_id uuid
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  admin boolean;
begin
  -- Serialize app-side account changes with authorization checks after the lock.
  if action in ('set_signup', 'delete', 'transfer') then
    perform pg_catalog.pg_advisory_xact_lock(61205, 1);
  end if;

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
          'last_sign_in_at', u.last_sign_in_at, 'is_admin', a.user_id is not null,
          'can_receive_admin', a.user_id is null and u.email_confirmed_at is not null
            and not coalesce(u.is_anonymous, false) and u.deleted_at is null
            and (u.banned_until is null or u.banned_until <= now())
        ) order by u.created_at, u.id)
        from auth.users u left join rina_private.account_admins a on a.user_id = u.id
      ), '[]'::jsonb);
    when 'set_signup' then
      update public.rina_signup_settings set enabled = signup_enabled where singleton;
      return to_jsonb(signup_enabled);
    when 'transfer' then
      if target_id is null or target_id = caller or exists (
        select 1 from rina_private.account_admins where user_id = target_id
      ) then
        raise exception using errcode = '22023', message = 'Choose another account';
      end if;
      perform 1 from auth.users u
      where u.id = target_id and u.email_confirmed_at is not null
        and not coalesce(u.is_anonymous, false) and u.deleted_at is null
        and (u.banned_until is null or u.banned_until <= now())
      for share;
      if not found then
        raise exception using errcode = '22023', message = 'Choose a verified, active account';
      end if;
      update rina_private.account_admins set user_id = target_id where user_id = caller;
      if not found then
        raise exception using errcode = '42501', message = 'Administrator access has changed';
      end if;
      return 'true'::jsonb;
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

commit;
