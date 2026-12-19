-- Search that stays fast with tens of thousands of parking spaces:
--   * list_cities() returns each city once with its number of spaces
--     (the REST API caps plain selects at 1,000 rows, so the API can't
--     work this out from the raw table any more)
--   * search_spaces() gains a text filter, paging and a total count, and only
--     works out availability for the page being returned
--   * parking space names are unique within a city, so seeding is repeatable

create unique index if not exists parking_spaces_city_name_key
  on public.parking_spaces (lower(city), lower(name));

drop function if exists public.list_cities();
create function public.list_cities()
returns table (city text, spaces bigint)
language sql
stable
set search_path = ''
as $$
  select s.city, count(*) as spaces
  from public.parking_spaces s
  group by s.city
  order by s.city;
$$;

drop function if exists public.search_spaces(text, timestamptz, timestamptz);
drop function if exists public.search_spaces(text, timestamptz, timestamptz, text, integer, integer);

create function public.search_spaces(
  p_city      text,
  p_starts_at timestamptz,
  p_ends_at   timestamptz,
  p_query     text    default null,
  p_limit     integer default 24,
  p_offset    integer default 0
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
  available_4w integer,
  total_count  bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit  integer := least(greatest(coalesce(p_limit, 24), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_like   text;
begin
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'End time must be after start time.' using errcode = 'PK400';
  end if;

  if nullif(trim(p_query), '') is not null then
    -- Treat the search text literally: escape LIKE wildcards.
    v_like := '%' || replace(replace(replace(trim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  return query
  with page as (
    select s.*, count(*) over () as total
    from public.parking_spaces s
    where (nullif(p_city, '') is null or lower(s.city) = lower(p_city))
      and (v_like is null or s.name ilike v_like or s.address ilike v_like)
    order by s.city, s.name, s.id
    limit v_limit offset v_offset
  )
  select
    p.id, p.name, p.city, p.address, p.latitude, p.longitude,
    p.capacity_2w, p.capacity_4w, p.rate_2w, p.rate_4w,
    greatest(p.capacity_2w - public.peak_occupancy(p.id, '2w', p_starts_at, p_ends_at), 0),
    greatest(p.capacity_4w - public.peak_occupancy(p.id, '4w', p_starts_at, p_ends_at), 0),
    p.total
  from page p
  order by p.city, p.name, p.id;
end;
$$;

revoke execute on function public.list_cities() from public;
revoke execute on function public.search_spaces(text, timestamptz, timestamptz, text, integer, integer) from public;
grant execute on function public.list_cities() to anon, authenticated;
grant execute on function public.search_spaces(text, timestamptz, timestamptz, text, integer, integer) to anon, authenticated;
