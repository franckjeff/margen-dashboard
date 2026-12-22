-- Brazil and Portugal join the app's Country lists (src/lib/places.ts): however they're typed or imported, they're
-- written the same way.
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
    when lower(btrim(value)) in ('brazil', 'brasil', 'br') then 'Brazil'
    when lower(btrim(value)) in ('portugal', 'pt') then 'Portugal'
    else btrim(value)
  end;
$$;
