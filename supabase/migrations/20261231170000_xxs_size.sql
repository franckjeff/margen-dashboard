-- XXS joins the sizes a style can come in, before XS. Must match SIZES in src/lib/constants.ts. No style has it until it's
-- ticked on the Styles list.
create or replace function private.sizes()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['2', '4', '6', '8', '10', '12', '14', '16',
               'XXS', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL',
               '30', '32', '34', '36',
               'One Size']::text[];
$$;
