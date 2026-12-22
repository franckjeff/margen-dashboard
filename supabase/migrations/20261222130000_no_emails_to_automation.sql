-- Automation accounts (Admin Automation, Marketing Automation) never get emails: a task given to one, a note that
-- tags one, a meeting with one, an admin email, anything. Every email goes through email_outbox, so the rule is kept
-- there: an email to an automation account (found by its account, or by its email address when the email has no
-- account) is kept as cancelled, so the Emails log says why, and can't be sent again. When an account becomes an
-- automation account, its emails still waiting to go are cancelled too.
-- The welcome email with a new account's temporary password isn't in the outbox and still goes: it's how the account
-- gets its first password.
create function private.is_automation_recipient(recipient_id uuid, recipient_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.automation
      and (p.id = is_automation_recipient.recipient_id
           or (is_automation_recipient.recipient_id is null and lower(btrim(p.email)) = lower(btrim(is_automation_recipient.recipient_email))))
  );
$$;
revoke all on function private.is_automation_recipient(uuid, text) from public, anon, authenticated;

create function private.skip_automation_emails()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Only when it's queued, or queued again: not as the sender picks it up, which must stay as it is.
  if new.status = 'pending' and private.is_automation_recipient(new.recipient_id, new.recipient_email) then
    new.status := 'cancelled';
    new.last_error := 'Not sent: automation accounts don''t get emails.';
  end if;
  return new;
end;
$$;
revoke all on function private.skip_automation_emails() from public, anon, authenticated;
-- After the turned-off check (trigger names run in alphabetical order), and again if someone sends one again.
create trigger email_outbox_skip_users_automation
  before insert or update of status on public.email_outbox
  for each row execute function private.skip_automation_emails();

create function private.cancel_emails_to_new_automation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.email_outbox o
  set status = 'cancelled', last_error = 'Not sent: automation accounts don''t get emails.'
  where o.status = 'pending'
    and (o.recipient_id = new.id or (o.recipient_id is null and lower(btrim(o.recipient_email)) = lower(btrim(new.email))));
  return null;
end;
$$;
revoke all on function private.cancel_emails_to_new_automation() from public, anon, authenticated;
create trigger profiles_cancel_emails_to_automation
  after update of automation on public.profiles
  for each row when (new.automation and not old.automation)
  execute function private.cancel_emails_to_new_automation();

-- Emails already waiting for an automation account don't go either.
update public.email_outbox o
set status = 'cancelled', last_error = 'Not sent: automation accounts don''t get emails.'
where o.status = 'pending' and private.is_automation_recipient(o.recipient_id, o.recipient_email);
