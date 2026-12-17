import { PlaceInputs } from "../../components/PlaceInputs";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Dialog } from "../../components/Dialog";
import { Logo } from "../../components/Layout";
import { EmailInput, Optional, Needed } from "../../components/ui";
import { formValues } from "../../lib/forms";
import { supabase } from "../../lib/supabase";

// The public Request a quote page (#/quote), and the same form in a window on the homepage (QuoteDialog): anyone can
// ask for a quote without signing in. It's saved as a lead (Leads page) and every admin gets an email. Orders with
// items and sizes are sent from inside the app, by signed-in clubs.
export function QuoteDialog({ onClose, onSignIn }: { onClose: () => void; onSignIn: () => void }) {
  const [sentTo, setSentTo] = useState<string | null>(null);
  return (
    <Dialog title={sentTo ? "Thank you" : "Request a quote"} onClose={onClose}>
      {sentTo ? (
        <>
          <p>
            We've received your quote request. We'll get back to you at <strong>{sentTo}</strong>.
          </p>
          <div className="form-actions">
            <button type="button" className="primary" onClick={onClose} data-autofocus>
              Close
            </button>
          </div>
        </>
      ) : (
        <QuoteForm onSent={setSentTo} onSignIn={onSignIn} />
      )}
    </Dialog>
  );
}

export function QuotePage() {
  const [sentTo, setSentTo] = useState<string | null>(null);

  return (
    <div className="public-page">
      <header className="public-head">
        <Link to="/" aria-label="MARGEN home">
          <Logo />
        </Link>
        <span className="tagline">Request a quote</span>
        <Link to="/" className="public-back">
          ← Back to MARGEN
        </Link>
      </header>
      <main className="public-main">
        {sentTo ? (
          <section className="card section public-done">
            <h1>Thank you</h1>
            <p>
              We've received your quote request. We'll get back to you at <strong>{sentTo}</strong>.
            </p>
            <button type="button" className="primary" onClick={() => setSentTo(null)}>
              Send another request
            </button>
          </section>
        ) : (
          <QuoteForm onSent={setSentTo} />
        )}
      </main>
    </div>
  );
}

// On the page, the form has its title and its parts in cards; in the homepage's window (onSignIn given), the window
// has the title and the parts follow one another.
function QuoteForm({ onSent, onSignIn }: { onSent: (email: string) => void; onSignIn?: () => void }) {
  const inWindow = onSignIn !== undefined;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(event: FormEvent<HTMLFormElement>) {
    const v = formValues(event);
    setBusy(true);
    // Blank optional fields are sent as "": the database stores them as empty.
    const { error: failed } = await supabase.rpc("submit_quote_request", {
      first_name: v.first_name,
      last_name: v.last_name,
      organization_name: v.organization_name ?? "",
      email: v.email,
      phone: v.phone ?? "",
      country: v.country ?? "",
      message: v.message,
      website: v.website ?? "",
    });
    setBusy(false);
    if (failed) return setError(`Your request wasn't sent: ${failed.message}`);
    onSent(v.email.trim());
  }

  const part = inWindow ? "stack" : "card section stack";
  const Heading = inWindow ? "h3" : "h2";
  return (
    <form className={inWindow ? "stack" : "stack titles-outside"} onSubmit={send}>
      {inWindow ? (
        <p className="muted">Tell us about your team and what you have in mind. We'll come back to you with a quote.</p>
      ) : (
        <div>
          <h1>Request a quote</h1>
          <p className="muted">Tell us about your team and what you have in mind. We'll come back to you with a quote.</p>
        </div>
      )}

      <section className={part}>
        <Heading>Your details</Heading>
        <div className="field-row">
          <label>
            <Needed>First name</Needed>
            <input name="first_name" required maxLength={100} autoComplete="given-name" />
          </label>
          <label>
            <Needed>Last name</Needed>
            <input name="last_name" required maxLength={100} autoComplete="family-name" />
          </label>
        </div>
        <label>
          <Optional>Organization or club</Optional>
          <input name="organization_name" maxLength={200} autoComplete="organization" />
        </label>
        <div className="field-row">
          <label>
            <Needed>Email</Needed>
            <EmailInput name="email" required autoComplete="email" />
          </label>
          <label>
            <Optional>Phone</Optional>
            <input name="phone" type="tel" maxLength={50} autoComplete="tel" />
          </label>
        </div>
        <PlaceInputs countryName="country" stateName="state" countryLabel={<Optional>Country</Optional>} showState={false} />
        {/* A trap for bots: hidden from people and screen readers, so only a bot fills it in. */}
        <label className="trap" aria-hidden="true">
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </section>

      <section className={part}>
        <Heading>What do you need?</Heading>
        <label>
          <Needed>Your message</Needed>
          <textarea
            name="message"
            required
            rows={6}
            maxLength={5000}
            placeholder="The garments you're thinking of, roughly how many, your colors and any deadline…"
          />
        </label>
      </section>

      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="primary public-send" disabled={busy}>
        {busy ? "Sending…" : "Send request"}
      </button>
      <p className="muted small">
        Already a MARGEN club?{" "}
        {inWindow ? (
          <button type="button" className="link-button" onClick={onSignIn}>
            Sign in
          </button>
        ) : (
          <Link to="/">Sign in</Link>
        )}{" "}
        to send an order with items and sizes. Only signed-in clubs can send orders.
      </p>
    </form>
  );
}
