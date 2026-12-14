// One thing checked on a record (an order, an organization) to say whether it has the information it needs.
// Shown as a warning sign in the lists and as a checklist on the record's page (src/components/Checks.tsx).
export type Check = {
  label: string;
  ok: boolean;
  // Needed: the record can't sensibly go further without it. Otherwise it's worth fixing, but doesn't block.
  needed: boolean;
  // Shown when the check fails: what's missing and where to fix it.
  missing: string;
};

export const failing = (checks: Check[]) => checks.filter((c) => !c.ok);

type LinkedContact = { email: string | null; is_default: boolean };

// What an organization or a factory needs: at least one contact, and a default contact with an email, who gets its
// emails (`emails`, e.g. "when its orders ship"). Both are needed: without them nobody there gets emails. The email is
// only checked once there's a contact.
export function contactChecks(contacts: LinkedContact[], emails: string): Check[] {
  const def = contacts.find((c) => c.is_default);
  const checks: (Check | false)[] = [
    {
      label: "Contacts",
      ok: contacts.length > 0,
      needed: true,
      missing: "No contacts - Link one under Contacts.",
    },
    contacts.length > 0 && {
      label: "Default contact email",
      ok: Boolean(def?.email),
      needed: true,
      missing: def
        ? `The default contact has no email, so they won't be told ${emails}.`
        : `No default contact - Make one the default under Contacts, so they're told ${emails}.`,
    },
  ];
  return checks.filter((c): c is Check => Boolean(c));
}

// Worth adding, not needed: where to send things. `where` says which section's Edit adds it, e.g. "Organization
// details"; `for` what it's used for.
export const addressCheck = (record: { address_line1?: string | null; city?: string | null }, where: string, use: string): Check => ({
  label: "Address",
  ok: Boolean(record.address_line1 && record.city),
  needed: false,
  missing: `No address - Add one with Edit under ${where}, ${use}.`,
});
