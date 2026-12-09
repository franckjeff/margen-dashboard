-- Where each order's files live in OneDrive (see "Order files in OneDrive" in the README).
--   organizations.onedrive_path  the client's folder under CLIENTS, e.g. "USA/LANAKILA": filled in for its next orders.
--   orders.onedrive_path         the order's client folder; the order's own folder, named after its Margen order ID,
--                                sits in it, with MARGEN Files/Artwork and Factory Files inside.
--   orders.onedrive_folder_id    OneDrive's id for the order's own folder, saved by the onedrive function once it has
--                                made or found it, so renaming or moving the folder in OneDrive doesn't lose it.
-- Only admins change them: clubs can't change orders or organizations, and limit_factory_order_changes keeps
-- factories to its own list of fields. Who sees which files is decided by the onedrive function.
--
-- To undo: supabase/rollbacks/20261209160000_onedrive_folders_rollback.sql.

-- Folder names separated by "/": no characters OneDrive refuses, no "." or "..", no spaces at either end of a name.
alter table public.organizations
  add column onedrive_path text check (
    char_length(onedrive_path) <= 200
    and onedrive_path ~ '^[^/\\:*?"<>|]+(/[^/\\:*?"<>|]+)*$'
    and onedrive_path !~ '(^|/)\s|\s($|/)|(^|/)\.{1,2}($|/)'
  );

alter table public.orders
  add column onedrive_path text check (
    char_length(onedrive_path) <= 200
    and onedrive_path ~ '^[^/\\:*?"<>|]+(/[^/\\:*?"<>|]+)*$'
    and onedrive_path !~ '(^|/)\s|\s($|/)|(^|/)\.{1,2}($|/)'
  ),
  add column onedrive_folder_id text check (char_length(onedrive_folder_id) <= 200);
