import { useSignedIn } from "../../auth/AuthProvider";
import { EmailInput, Needed, Optional } from "../../components/ui";

// Who's ordering, which a club gives with its order. `own`: the club's organizations, by name.
export function ClubDetails({ own, onOrganization }: { own: string[]; onOrganization: (name: string) => void }) {
  const { role, email, firstName } = useSignedIn();
  const ownOrganization = own.length === 1 ? own[0] : "";
  return (
    <section className="card section stack">
      <h2>Your details</h2>
      <label>
        <Needed>Organization or club</Needed>
        {own.length > 1 ? (
          <select name="organization_name" required defaultValue="" onChange={(e) => onOrganization(e.target.value)}>
            <option value="" disabled>
              Choose which organization the order is for
            </option>
            {own.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        ) : (
          <input
            name="organization_name"
            key={ownOrganization}
            defaultValue={ownOrganization}
            required
            maxLength={200}
            autoComplete="organization"
            onChange={(e) => onOrganization(e.target.value)}
          />
        )}
      </label>
      <div className="field-row">
        <label>
          <Needed>Your name</Needed>
          <input name="contact_name" defaultValue={role === "club" ? (firstName ?? "") : ""} required maxLength={200} autoComplete="name" />
        </label>
        <label>
          <Needed>Email</Needed>
          <EmailInput name="email" defaultValue={role === "club" ? email : ""} required autoComplete="email" />
        </label>
      </div>
      <label>
        <Optional>Phone</Optional>
        <input name="phone" type="tel" maxLength={50} autoComplete="tel" />
      </label>
      {/* A trap for bots: hidden from people and screen readers, so only a bot fills it in. */}
      <label className="trap" aria-hidden="true">
        Website
        <input name="website" tabIndex={-1} autoComplete="off" />
      </label>
    </section>
  );
}
