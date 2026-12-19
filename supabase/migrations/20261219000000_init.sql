-- AKSN schema
-- Tables, row level security, and the functions that do all booking writes.
-- Run in the Supabase SQL editor, or with `supabase db push`.
--
-- Safe on an existing project and safe to run again:
--   * tables left over from the old version of the app (users, parking_spaces,
--     bookings, profiles) are renamed to legacy_* and hidden from the API.
--     Nothing is deleted; drop them yourself once you no longer need them.
--   * functions and triggers created here are replaced on every run.

-- ---------------------------------------------------------------------------
-- Move old tables aside
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['users', 'profiles', 'parking_spaces', 'bookings'] loop
    if to_regclass(format('public.%I', t)) is not null
       and coalesce(obj_description(to_regclass(format('public.%I', t)), 'pg_class'), '') <> 'aksn'
    then
      if to_regclass(format('public.%I', 'legacy_' || t)) is not null then
        raise exception 'Both public.% and public.legacy_% exist. Rename or drop one of them, then run this again.', t, t;
      end if;
      execute format('alter table public.%I rename to %I', t, 'legacy_' || t);
      execute format('alter table public.%I enable row level security', 'legacy_' || t);
      execute format('revoke all on public.%I from anon, authenticated', 'legacy_' || t);
      raise notice 'Moved old table public.% to public.legacy_%', t, t;
    end if;
  end loop;
end;
$$;

-- Old triggers on auth.users would still write to the old tables and make
-- sign-up fail, so remove them. Ours is recreated below.
do $$
declare
  trg record;
begin
  for trg in
    select tgname from pg_trigger
    where tgrelid = 'auth.users'::regclass and not tgisinternal
  loop
    execute format('drop trigger %I on auth.users', trg.tgname);
    raise notice 'Dropped trigger % on auth.users', trg.tgname;
  end loop;
end;
$$;

-- Replace any earlier versions of this app's functions, whatever their signature.
do $$
declare
  fn record;
begin
  for fn in
    select p.oid::regprocedure as signature
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('handle_new_user', 'touch_updated_at', 'peak_occupancy',
                        'book_spot', 'cancel_booking', 'search_spaces')
  loop
    execute format('drop function %s cascade', fn.signature);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null default '' check (char_length(full_name) <= 100),
  phone       text check (phone is null or phone ~ '^[0-9+() -]{7,20}$'),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.parking_spaces (
  id           bigint generated always as identity primary key,
  name         text not null,
  city         text not null,
  address      text not null default '',
  latitude     double precision,
  longitude    double precision,
  capacity_2w  integer not null default 0 check (capacity_2w >= 0),
  capacity_4w  integer not null default 0 check (capacity_4w >= 0),
  rate_2w      numeric(10, 2) not null default 0 check (rate_2w >= 0),
  rate_4w      numeric(10, 2) not null default 0 check (rate_4w >= 0),
  created_at   timestamptz not null default now()
);

create index if not exists parking_spaces_city_idx on public.parking_spaces (lower(city));

create table if not exists public.bookings (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references auth.users (id) on delete cascade,
  space_id      bigint not null references public.parking_spaces (id) on delete restrict,
  vehicle_type  text not null check (vehicle_type in ('2w', '4w')),
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  total_cost    numeric(10, 2) not null check (total_cost >= 0),
  status        text not null default 'confirmed' check (status in ('confirmed', 'cancelled')),
  created_at    timestamptz not null default now(),
  cancelled_at  timestamptz,
  constraint bookings_time_order check (ends_at > starts_at)
);

create index if not exists bookings_active_slot_idx
  on public.bookings (space_id, vehicle_type, starts_at, ends_at)
  where status = 'confirmed';

create index if not exists bookings_user_idx on public.bookings (user_id, starts_at desc);

comment on table public.profiles is 'aksn';
comment on table public.parking_spaces is 'aksn';
comment on table public.bookings is 'aksn';

-- ---------------------------------------------------------------------------
-- Profile row for every new auth user
-- ---------------------------------------------------------------------------

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(left(new.raw_user_meta_data ->> 'full_name', 100), ''));
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users who signed up before this script ran get a profile too.
insert into public.profiles (id, full_name)
select u.id, coalesce(left(u.raw_user_meta_data ->> 'full_name', 100), '')
from auth.users u
on conflict (id) do nothing;

create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security
-- The anon key is public, so these policies are the real access boundary.
-- ---------------------------------------------------------------------------

alter table public.profiles       enable row level security;
alter table public.parking_spaces enable row level security;
alter table public.bookings       enable row level security;

drop policy if exists "profiles are readable by their owner" on public.profiles;
create policy "profiles are readable by their owner"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "profiles are editable by their owner" on public.profiles;
create policy "profiles are editable by their owner"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "parking spaces are public" on public.parking_spaces;
create policy "parking spaces are public"
  on public.parking_spaces for select to anon, authenticated
  using (true);

drop policy if exists "bookings are readable by their owner" on public.bookings;
create policy "bookings are readable by their owner"
  on public.bookings for select to authenticated
  using ((select auth.uid()) = user_id);

-- No insert/update/delete policies on bookings or parking_spaces:
-- bookings are only written through book_spot() and cancel_booking().
revoke insert, update, delete, truncate on public.bookings       from anon, authenticated;
revoke insert, update, delete, truncate on public.parking_spaces from anon, authenticated;
revoke all on public.profiles from anon;
revoke insert, delete, truncate, update on public.profiles from authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Booking logic
-- ---------------------------------------------------------------------------

-- Highest number of confirmed bookings that are active at the same moment
-- inside [p_starts_at, p_ends_at). Occupancy can only rise at the window start
-- or at the start of an existing booking, so checking those instants is enough.
create function public.peak_occupancy(
  p_space_id     bigint,
  p_vehicle_type text,
  p_starts_at    timestamptz,
  p_ends_at      timestamptz
)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  with overlapping as (
    select b.starts_at, b.ends_at
    from public.bookings b
    where b.space_id = p_space_id
      and b.vehicle_type = p_vehicle_type
      and b.status = 'confirmed'
      and b.starts_at < p_ends_at
      and b.ends_at > p_starts_at
  ),
  instants as (
    select p_starts_at as ts
    union
    select o.starts_at from overlapping o where o.starts_at > p_starts_at
  )
  select coalesce(max((
    select count(*) from overlapping o
    where o.starts_at <= i.ts and o.ends_at > i.ts
  )), 0)::integer
  from instants i;
$$;

-- Creates a booking for the calling user.
-- Locks the parking space row so concurrent requests for the same space
-- run one after another; the capacity check and insert are one transaction.
create function public.book_spot(
  p_space_id     bigint,
  p_vehicle_type text,
  p_starts_at    timestamptz,
  p_ends_at      timestamptz
)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user     uuid := auth.uid();
  v_space    public.parking_spaces;
  v_capacity integer;
  v_rate     numeric;
  v_hours    integer;
  v_booking  public.bookings;
begin
  if v_user is null then
    raise exception 'You need to sign in to book.' using errcode = 'PK401';
  end if;
  if p_vehicle_type is null or p_vehicle_type not in ('2w', '4w') then
    raise exception 'Vehicle type must be 2w or 4w.' using errcode = 'PK400';
  end if;
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'End time must be after start time.' using errcode = 'PK400';
  end if;
  if p_starts_at < now() - interval '5 minutes' then
    raise exception 'Bookings must start in the future.' using errcode = 'PK400';
  end if;
  if p_ends_at - p_starts_at > interval '24 hours' then
    raise exception 'A booking can be at most 24 hours long.' using errcode = 'PK400';
  end if;

  select * into v_space
  from public.parking_spaces
  where id = p_space_id
  for update;

  if not found then
    raise exception 'Parking space not found.' using errcode = 'PK404';
  end if;

  if p_vehicle_type = '2w' then
    v_capacity := v_space.capacity_2w;
    v_rate     := v_space.rate_2w;
  else
    v_capacity := v_space.capacity_4w;
    v_rate     := v_space.rate_4w;
  end if;

  if public.peak_occupancy(p_space_id, p_vehicle_type, p_starts_at, p_ends_at) >= v_capacity then
    raise exception 'No spots left for that time.' using errcode = 'PK409';
  end if;

  v_hours := ceil(extract(epoch from (p_ends_at - p_starts_at)) / 3600.0);

  insert into public.bookings (user_id, space_id, vehicle_type, starts_at, ends_at, total_cost)
  values (v_user, p_space_id, p_vehicle_type, p_starts_at, p_ends_at, v_hours * v_rate)
  returning * into v_booking;

  return v_booking;
end;
$$;

create function public.cancel_booking(p_booking_id bigint)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
begin
  if auth.uid() is null then
    raise exception 'You need to sign in.' using errcode = 'PK401';
  end if;

  update public.bookings
  set status = 'cancelled', cancelled_at = now()
  where id = p_booking_id
    and user_id = auth.uid()
    and status = 'confirmed'
    and ends_at > now()
  returning * into v_booking;

  if not found then
    raise exception 'Booking not found or can no longer be cancelled.' using errcode = 'PK404';
  end if;

  return v_booking;
end;
$$;

-- Parking spaces with free spots for a time window, optionally filtered by city.
create function public.search_spaces(
  p_city      text,
  p_starts_at timestamptz,
  p_ends_at   timestamptz
)
returns table (
  id           bigint,
  name         text,
  city         text,
  address      text,
  latitude     double precision,
  longitude    double precision,
  capacity_2w  integer,
  capacity_4w  integer,
  rate_2w      numeric,
  rate_4w      numeric,
  available_2w integer,
  available_4w integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'End time must be after start time.' using errcode = 'PK400';
  end if;

  return query
  select
    s.id, s.name, s.city, s.address, s.latitude, s.longitude,
    s.capacity_2w, s.capacity_4w, s.rate_2w, s.rate_4w,
    greatest(s.capacity_2w - public.peak_occupancy(s.id, '2w', p_starts_at, p_ends_at), 0),
    greatest(s.capacity_4w - public.peak_occupancy(s.id, '4w', p_starts_at, p_ends_at), 0)
  from public.parking_spaces s
  where p_city is null or p_city = '' or lower(s.city) = lower(p_city)
  order by s.city, s.name;
end;
$$;

-- Function permissions: nothing is callable by default.
revoke execute on function public.handle_new_user()                                   from public, anon, authenticated;
revoke execute on function public.touch_updated_at()                                  from public, anon, authenticated;
revoke execute on function public.peak_occupancy(bigint, text, timestamptz, timestamptz) from public, anon, authenticated;
revoke execute on function public.book_spot(bigint, text, timestamptz, timestamptz)   from public, anon;
revoke execute on function public.cancel_booking(bigint)                              from public, anon;
revoke execute on function public.search_spaces(text, timestamptz, timestamptz)       from public;

grant execute on function public.book_spot(bigint, text, timestamptz, timestamptz)   to authenticated;
grant execute on function public.cancel_booking(bigint)                              to authenticated;
grant execute on function public.search_spaces(text, timestamptz, timestamptz)       to anon, authenticated;
