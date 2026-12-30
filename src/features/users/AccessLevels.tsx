import { ACCESS_LEVEL_LABELS, type AccessLevel } from "../../lib/roles";

// What a user is, and what each access level can see, above the list. Must follow PAGES (src/lib/constants.ts).
const ACCESS_LEVELS: [AccessLevel, string, string][] = [
  ["admin", "—", "Everything: orders, clients, production, marketing, reports and settings, including this page."],
  ["admin_automation", "—", "Exactly what an Admin sees and changes, for an account an automation signs in with. Gets no emails."],
  ["factory", "A factory", "The orders assigned to that factory, with their files, delivery details and shipping, its details and contacts, and the tasks and projects MARGEN gives it. Never prices."],
  [
    "club",
    "One or more organizations",
    "Those organizations' orders and their prices, Submit an order, and their contacts. A club user belongs to the organization set here and to every organization their contact belongs to.",
  ],
  ["marketing", "An athlete, if they race too", "Athletes, Events and Calls, and every project and task, changing only the projects they run and the tasks they're given. Never orders. Linked to an athlete, they also get that athlete's page as their own."],
  ["marketing_automation", "—", "Exactly what a Marketing user sees and changes, for an account an automation signs in with. Gets no emails."],
  ["designer", "—", "The tasks they're given, and the projects those tasks are in."],
  ["athlete", "An athlete", "Their own athlete page, and Events."],
  ["dealer", "—", "The Dashboard and Events for now, until MARGEN decides what dealers see."],
];

export function AccessLevels() {
  return (
    <section className="card section access-levels">
      <p>
        A user is anyone who can sign in to the Dashboard. Their <strong>access level</strong> decides which pages they see.
        Factory, Club and Athlete users are also <strong>linked to</strong> one factory, organization or athlete, and see
        only its records. Everyone has the Dashboard, the User guide and Bug reports. <strong>Disable</strong> stops someone
        signing in and keeps their account; <strong>Delete</strong> removes it for good.
      </p>
      <table className="static">
        <thead>
          <tr>
            <th>Access level</th>
            <th>Linked to</th>
            <th>Sees</th>
          </tr>
        </thead>
        <tbody>
          {ACCESS_LEVELS.map(([role, link, sees]) => (
            <tr key={role}>
              <td data-label="Access level">
                <strong>{ACCESS_LEVEL_LABELS[role]}</strong>
              </td>
              <td data-label="Linked to">{link}</td>
              <td data-label="Sees">{sees}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
