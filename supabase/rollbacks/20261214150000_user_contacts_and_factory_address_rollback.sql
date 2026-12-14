-- Undoes 20261214150000_user_contacts_and_factory_address. Revert the app commit first. Users lose the link to their
-- contact (both stay), and factories lose their address.

drop function public.add_factory(text, text, text, jsonb, jsonb);
drop function public.add_factory_person(uuid, text, text, text, text);

alter table public.factories
  drop constraint factories_address_has_recipient,
  drop column recipient_name, drop column recipient_phone, drop column address_line1, drop column address_line2,
  drop column city, drop column state, drop column postal_code;

drop trigger profiles_check_contact on public.profiles;
drop function private.check_user_contact();
drop function private.contact_fits_user(text, uuid, uuid, uuid, uuid);
revoke update (contact_id) on public.profiles from authenticated;
drop index public.profiles_contact_id_key;
alter table public.profiles drop column contact_id;

delete from supabase_migrations.schema_migrations where version = '20261214150000';
