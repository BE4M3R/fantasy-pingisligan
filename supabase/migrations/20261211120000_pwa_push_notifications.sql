begin;

create table private.push_installations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  installation_id uuid not null,
  secret_hash bytea not null,
  endpoint text unique,
  p256dh text,
  auth_key text,
  subscription_version bigint not null default 1,
  enabled boolean not null default false,
  gameweek_reminder boolean not null default true,
  gameweek_started boolean not null default true,
  unique (user_id, installation_id)
);

create table private.push_test_deliveries (
  id uuid primary key default gen_random_uuid(),
  installation_id uuid not null references private.push_installations(id) on delete cascade,
  subscription_version bigint not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '2 minutes',
  status text not null default 'queued' check (status in ('queued', 'claimed', 'accepted', 'failed')),
  provider_status integer
);
create index push_test_deliveries_installation_created_idx
  on private.push_test_deliveries (installation_id, created_at desc);

create table private.push_vapid_headers (
  origin text primary key,
  public_key text not null,
  header_value text not null,
  refresh_at timestamptz not null
);

alter table private.push_installations enable row level security;
alter table private.push_test_deliveries enable row level security;
alter table private.push_vapid_headers enable row level security;
revoke all on private.push_installations, private.push_test_deliveries, private.push_vapid_headers
  from public, anon, authenticated, service_role;

create function public.get_push_installation(p_id uuid, p_secret text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'enabled', i.enabled,
    'hasSubscription', i.endpoint is not null,
    'gameweekReminder', i.gameweek_reminder,
    'gameweekStarted', i.gameweek_started
  )
  from private.push_installations i
  where i.user_id = auth.uid() and i.installation_id = p_id
    and i.secret_hash = sha256(convert_to(p_secret, 'UTF8'));
$$;

create function public.save_push_subscription(
  p_id uuid, p_secret text, p_endpoint text, p_p256dh text, p_auth text, p_enroll boolean
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
begin
  if owner_id is null or p_id is null or p_secret is null or p_secret !~ '^[a-f0-9]{64}$'
    or p_enroll is null or p_endpoint is null or length(p_endpoint) > 2048
    or p_endpoint !~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.apple\.com)/[^[:space:]#]+$'
    or p_p256dh is null or p_p256dh !~ '^B[A-Za-z0-9_-]{86}$'
    or p_auth is null or p_auth !~ '^[A-Za-z0-9_-]{22}$' then
    return false;
  end if;

  if p_enroll then
    insert into private.push_installations as i
      (user_id, installation_id, secret_hash, endpoint, p256dh, auth_key, enabled)
    values (owner_id, p_id, sha256(convert_to(p_secret, 'UTF8')), p_endpoint, p_p256dh, p_auth, true)
    on conflict (user_id, installation_id) do update
      set endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth_key = excluded.auth_key,
        enabled = true, subscription_version = i.subscription_version +
          (row(i.endpoint, i.p256dh, i.auth_key) is distinct from row(excluded.endpoint, excluded.p256dh, excluded.auth_key))::int
      where i.secret_hash = excluded.secret_hash;
  else
    if exists (
      select 1 from private.push_installations i
      where i.user_id = owner_id and i.installation_id = p_id and i.enabled
        and i.secret_hash = sha256(convert_to(p_secret, 'UTF8'))
        and row(i.endpoint, i.p256dh, i.auth_key) is not distinct from row(p_endpoint, p_p256dh, p_auth)
    ) then return true; end if;
    update private.push_installations as i
      set endpoint = p_endpoint, p256dh = p_p256dh, auth_key = p_auth,
        subscription_version = i.subscription_version +
          (row(i.endpoint, i.p256dh, i.auth_key) is distinct from row(p_endpoint, p_p256dh, p_auth))::int
      where i.user_id = owner_id and i.installation_id = p_id and i.enabled
        and i.secret_hash = sha256(convert_to(p_secret, 'UTF8'));
  end if;
  return found;
exception when unique_violation then
  return false;
end;
$$;

create function public.update_push_preferences(
  p_id uuid, p_secret text, p_disable boolean default false,
  p_gameweek_reminder boolean default null, p_gameweek_started boolean default null
)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update private.push_installations as i
    set enabled = i.enabled and not coalesce(p_disable, false),
      endpoint = case when p_disable then null else i.endpoint end,
      p256dh = case when p_disable then null else i.p256dh end,
      auth_key = case when p_disable then null else i.auth_key end,
      subscription_version = i.subscription_version + (coalesce(p_disable, false) and i.endpoint is not null)::int,
      gameweek_reminder = coalesce(p_gameweek_reminder, i.gameweek_reminder),
      gameweek_started = coalesce(p_gameweek_started, i.gameweek_started)
    where i.user_id = auth.uid() and i.installation_id = p_id
      and i.secret_hash = sha256(convert_to(p_secret, 'UTF8'));
  return found;
end;
$$;

create function public.queue_push_test(p_id uuid, p_secret text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  installation private.push_installations;
  delivery_id uuid;
  worker_url text;
  worker_secret text;
begin
  select * into installation from private.push_installations i
    where i.user_id = auth.uid() and i.installation_id = p_id and i.enabled and i.endpoint is not null
      and i.secret_hash = sha256(convert_to(p_secret, 'UTF8'));
  if not found then return 'disabled'; end if;

  select decrypted_secret into worker_url from vault.decrypted_secrets where name = 'push_test_worker_url';
  select decrypted_secret into worker_secret from vault.decrypted_secrets where name = 'push_test_worker_secret';
  if worker_url is null or worker_secret is null or worker_secret !~ '^[a-f0-9]{64}$' then
    return 'unavailable';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(installation.user_id::text, 617722));
  if exists (
    select 1 from private.push_test_deliveries d
    join private.push_installations i on i.id = d.installation_id
    where i.user_id = installation.user_id and d.created_at > now() - interval '1 minute'
  ) then return 'rate_limited'; end if;

  -- Manual tests have no scheduler. Prune old diagnostics when new tests are queued.
  delete from private.push_test_deliveries where created_at < now() - interval '7 days';
  insert into private.push_test_deliveries (installation_id, subscription_version)
    values (installation.id, installation.subscription_version) returning id into delivery_id;

  perform net.http_post(
    url := worker_url, body := jsonb_build_object('id', delivery_id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Push-Worker-Secret', worker_secret),
    timeout_milliseconds := 15000
  );
  return 'queued';
end;
$$;

create function public.claim_push_test(p_id uuid)
returns table (endpoint text, p256dh text, auth_key text)
language sql security definer set search_path = '' as $$
  update private.push_test_deliveries d set status = 'claimed'
  from private.push_installations i
  where d.id = p_id and d.status = 'queued' and d.expires_at > now()
    and d.installation_id = i.id and d.subscription_version = i.subscription_version
    and i.enabled and i.endpoint is not null
  returning i.endpoint, i.p256dh, i.auth_key;
$$;

create function public.finish_push_test(p_id uuid, p_status integer, p_expired boolean)
returns void language sql security definer set search_path = '' as $$
  with finished as (
    update private.push_test_deliveries d
    set status = case when p_status between 200 and 299 then 'accepted' else 'failed' end,
      provider_status = p_status
    where d.id = p_id and d.status = 'claimed'
    returning d.installation_id, d.subscription_version
  )
  update private.push_installations i
  set endpoint = null, p256dh = null, auth_key = null, enabled = false,
    subscription_version = i.subscription_version + 1
  from finished f
  where p_expired and i.id = f.installation_id and i.subscription_version = f.subscription_version;
$$;

create function public.get_push_vapid_header(p_origin text, p_public_key text, p_authorization text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  result text;
begin
  if p_authorization is not null then
    -- Serialize concurrent cold starts. Keep the first fresh header for this key.
    insert into private.push_vapid_headers as h (origin, public_key, header_value, refresh_at)
      values (p_origin, p_public_key, p_authorization, now() + interval '11 hours')
    on conflict (origin) do update set
      public_key = excluded.public_key, header_value = excluded.header_value, refresh_at = excluded.refresh_at
      where h.public_key <> excluded.public_key or h.refresh_at <= now();
  end if;
  select h.header_value into result from private.push_vapid_headers h
    where h.origin = p_origin and h.public_key = p_public_key and h.refresh_at > now();
  return result;
end;
$$;

revoke all on function public.get_push_installation(uuid, text),
  public.save_push_subscription(uuid, text, text, text, text, boolean),
  public.update_push_preferences(uuid, text, boolean, boolean, boolean),
  public.queue_push_test(uuid, text),
  public.claim_push_test(uuid), public.finish_push_test(uuid, integer, boolean),
  public.get_push_vapid_header(text, text, text) from public, anon, authenticated, service_role;

grant execute on function public.get_push_installation(uuid, text),
  public.save_push_subscription(uuid, text, text, text, text, boolean),
  public.update_push_preferences(uuid, text, boolean, boolean, boolean),
  public.queue_push_test(uuid, text) to authenticated;
grant execute on function public.claim_push_test(uuid), public.finish_push_test(uuid, integer, boolean),
  public.get_push_vapid_header(text, text, text) to service_role;

commit;
