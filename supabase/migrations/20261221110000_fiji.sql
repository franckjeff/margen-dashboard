-- Fiji joins the countries the app offers (src/lib/places.ts): "FIJI" or "FJ", typed or imported, is written Fiji.

create or replace function private.normalize_country(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when value is null or btrim(value) = '' then value
    when lower(btrim(value)) in ('usa', 'us', 'u.s.', 'u.s.a.', 'united states', 'united states of america', 'america') then 'United States'
    when lower(btrim(value)) in ('france', 'fr') then 'France'
    when lower(btrim(value)) in ('china', 'cn', 'prc') then 'China'
    when lower(btrim(value)) in ('french polynesia', 'pf', 'polynésie française', 'polynesie francaise') then 'French Polynesia'
    when lower(btrim(value)) in ('hong kong', 'hk') then 'Hong Kong'
    when lower(btrim(value)) in ('fiji', 'fj') then 'Fiji'
    else btrim(value)
  end;
$$;
