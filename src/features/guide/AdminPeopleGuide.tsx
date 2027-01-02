import { Link } from "react-router";
import { LEAD_STATUSES } from "../../lib/constants";
import { Ui } from "./GuideUi";
import { SocialGuide } from "./SocialGuide";

// The admin guide on people: clients, leads and athletes, and who can sign in.

export function AdminPeopleSection() {
  return (
    <>
      <ul>
        <li>
          <Link to="/organizations">Organizations</Link> are MARGEN's clubs, crews and teams. Each order belongs to one.
          Click <Ui>Add</Ui> and fill it in the same way as a factory: the organization and its address, then{" "}
          <em>Who do you deal with there?</em>, who gets its emails, and whether they (or someone else) can sign in to submit
          and follow orders. <Ui>Add their address</Ui> takes that person&apos;s own address at the same time, and{" "}
          <Ui>Same as the address above</Ui> copies the organization&apos;s; it works the same when adding a factory or a person. For someone already in the Dashboard, such as a club user who looks after another organization, use{" "}
          <Ui>Choose someone already in the Dashboard</Ui>: if they already sign in, they see the new organization too. Its page has the same <em>People</em> section as a factory&apos;s. A club doesn&apos;t have to sign
          in: its page suggests it but doesn&apos;t insist. Its <em>Currency</em>, USD or HKD, set with <Ui>Edit</Ui> beside its{" "}
          <em>Details</em>, is what its requests and orders are priced in, from the USD or HKD prices on the{" "}
          <Link to="/prices">Prices</Link> page; only admins change it. An order keeps the currency it was priced in: after a change,
          its <em>Order amount</em> says so, and <Ui>Price again at today&apos;s prices</Ui> moves it to the new currency (its design fee
          and shipping are then entered again). An organization can't be deleted while it has orders that aren't cancelled or archived, or club accounts linked to
          it. Its cancelled and archived orders are kept with its name, marked <em>(deleted)</em>, and can still be searched
          by it. Its contact links and notes are removed. The top of its page shows its <em>Current orders</em>, with how far each one is and
          what it waits for (in amber when it needs MARGEN&apos;s approval); shipped, cancelled and archived ones are under <em>Past orders</em>.
        </li>
        <li>
          <Link to="/factories">Factories</Link> make the orders. Click <Ui>Add</Ui> and fill in the factory, with its address if
          you have it, then <em>Who do you deal with there?</em>: that person gets the factory&apos;s emails. Their email can be added later: until then the factory gets no emails, and they can&apos;t sign in. Leave{" "}
          <Ui>Let them sign in to the Dashboard</Ui> ticked to give them a sign-in as well, or choose{" "}
          <Ui>Someone else signs in instead</Ui>. On the factory&apos;s page, <em>People</em> shows everyone there, who{" "}
          <em>Gets the emails</em> and who <em>Can sign in</em>; <Ui>Add a person</Ui> adds more, and{" "}
          <Ui>Let them sign in</Ui> gives one a sign-in. With <Ui>Edit</Ui>,{" "}
          <Ui>Remove from</Ui> takes someone off the factory and switches off their sign-in; they stay in Contacts, where they can
          be deleted for good. A factory needs someone who gets its emails and someone who can sign in:
          its page says so until it has both. The top of a factory's page counts its orders by status; click a number to open that order list with only this factory's orders. <em>Current orders</em>, below, shows how far each one is and what it waits for. The order lists' <Ui>All factories</Ui> menu does the same for any factory.
          A factory with orders assigned to it can't be deleted.
        </li>
      </ul>
      <p className="guide-tip">
        <strong>When Delete is greyed out,</strong> the record can't be deleted yet. Point at the button to see why, for
        example an organization or factory that still has orders, or an item that's on orders.
      </p>
      <ul>
        <li>
          <Link to="/contacts">Contacts</Link> are people at organizations and factories, with their email, phone (and whether
          it's on WhatsApp) and address. The email is required; the phone too once there's an address. One contact can be linked to several organizations or
          factories. An athlete is a contact too: their name, email, phone and address are the same on the athlete&apos;s page
          and the contact&apos;s. <Ui>Make athlete</Ui> on a contact&apos;s page makes them one.
        </li>
        <li>
          The Contacts list starts empty, so it stays quick however many contacts there are: choose a country, a state or
          what they&apos;re linked to, or search, or click <Ui>Show all contacts</Ui>. Each filter says how many contacts it
          holds. The list is sorted by country, then first name; click a column to sort by it instead. It shows 100 at a time,
          with <Ui>Show more</Ui> for the rest, and <Ui>Clear</Ui> starts again.
        </li>
      </ul>
      <p className="guide-tip">
        <strong>One person gets the emails.</strong> Each organization and factory has one person who <em>Gets the emails</em>: the one
        the Dashboard emails about its orders. Without one, or without an email address, the email is skipped and the log says
        why. On an organization's page, <Ui>Edit</Ui> on <em>People</em> adds someone already in the Dashboard, removes people and chooses who gets the emails (<Ui>Done</Ui> when
        finished). A contact&apos;s own page shows the same for each organization and factory they&apos;re with, and the Users page
        shows the person each sign-in belongs to. Factory and club users can manage their own contacts and choose who gets their emails too. Someone
        without a sign-in gets the same emails without the button into the Dashboard, and replies by email.
      </p>
      <p>
        <strong>A club user at several organizations.</strong> A club user belongs to the organization set on their account and to every
        organization their person is with. To give them a second organization, add their person to it under <em>People</em>; to take it
        away, remove them. They then see each organization on My organization, all its orders in their lists, and choose the
        organization when they submit an order.
      </p>
      <p className="guide-tip">
        <strong>Where orders ship.</strong> <em>Orders ship to</em> on an organization&apos;s page shows where its orders go: its own
        address, or one of its people&apos;s. <Ui>Edit</Ui> chooses it and changes the organization&apos;s address; the club&apos;s own users
        can do the same from their Contacts page. An order without delivery details takes this address on its own, and changes
        with it while the order is New; once it&apos;s sent to a factory, it keeps what it has. To send one order
        elsewhere, use <Ui>Edit</Ui> under <em>Delivery</em>. Once an order has shipped, its delivery details can&apos;t
        change, so it always shows where it went.
      </p>
      <p>
        Organizations, factories, contacts and athletes each have notes. A new note shows on the admins' Dashboards until each
        hides it.
      </p>
    </>
  );
}

export function AdminLeadsSection() {
  return (
    <>
      <p>
        Anyone can ask for a quote on the public home page. Each request becomes a lead on <Link to="/leads">Leads</Link>, and
        the admins who chose to get an email. Its page starts with how far it is. Move it along as you follow it up:{" "}
        {Object.values(LEAD_STATUSES).join(", ")}. What they wrote with their request shows as the lead's{" "}
        <em>message</em>; add your own notes about the lead under <em>Notes</em>, like on contacts and organizations. Its{" "}
        <em>History</em> shows every change to it, its status included, with when and who made it.
      </p>
      <p>
        <Link to="/athletes">Athletes</Link> keeps the athletes MARGEN works with, in sections by where they&apos;re from. A new
        note about an athlete emails the other admins. Each athlete&apos;s page starts with their season, by month, with their next event
        highlighted, then their kit, contact details and clubs. Its <em>History</em> has every change to their details and every
        event added or removed, with when and who made it. <Ui>Add photo</Ui> on an athlete&apos;s page adds their square profile
        photo: move and zoom it in the frame, then <Ui>Save photo</Ui>. Athletes can do it for themselves. Admins, Marketing and
        the athlete see it; other athletes see only a small copy, on events the athlete is going to.
      </p>
      <p>
        <Link to="/events">Events</Link> lists the races, upcoming ones first, with when they are, where and how long they last. The line under the title says which is next, and how many coming up have nobody going: click it to see them (leave a race's end date
        empty for a one-day event). Admins, Marketing, Athlete, Dealer and club users all add
        events (clubs from the race box on <Ui>Submit an order</Ui>); whoever added one can edit it, and only admins delete them.
        When anyone but an admin adds one, every admin gets a <em>New event to check</em> email: fix or remove it here if it&apos;s wrong. Add athletes to an event on its page, or events on an
        athlete&apos;s page; athletes add themselves with <Ui>I&apos;m going</Ui>. Athletes see who else is going, by name, home flag and small photo only. Dealers see the events but not who goes.
      </p>
      <p>
        The <Ui>Calendar</Ui> tab on Events shows 2027 a month at a time. An event athletes go to is filled in, with how
        many; one with none is an outline. Click an event to see its details and add or remove athletes, and{" "}
        <Ui>+N more</Ui> for a busy day&apos;s full list. The filters work in both views, and the link keeps the month, so you can
        share it.
      </p>
      <p>
        <Link to="/calls">Calls</Link> keeps the calls MARGEN schedules or has had: its topic, when, whether it&apos;s
        scheduled, done or cancelled, who created it, who was on it, a summary and the transcript (paste it in with{" "}
        <Ui>Edit</Ui>; it can have bold, lists, links and pictures: click <Ui>Picture</Ui>, or paste or drop one in. Take a
        picture out and save, and it's deleted for good). Add the
        people on a call on its page: find someone already in contacts (athletes included), or add someone new, who becomes
        a contact, best linked to their club or factory. Nothing is sent to them. Only admins and Marketing users see calls;
        a contact&apos;s and an athlete&apos;s page list the calls they were on.
      </p>
      <SocialGuide approves />
    </>
  );
}

export function AdminUsersSection() {
  return (
    <>
      <p>Nobody can sign up on their own: admins create every account.</p>
      <ol className="guide-steps">
        <li>
          On <Link to="/users">Users</Link>, click <Ui>Add</Ui>.
        </li>
        <li>Enter their email, first and last name, and access level.</li>
        <li>
          For a Factory account, link it to its factory; for a Club account, to its organization. This is required: the
          account can't be added without it.
        </li>
        <li>
          Type a temporary password, or leave it empty to have one made up, then click <Ui>Add user</Ui>.
        </li>
      </ol>
      <p>
        They get a welcome email with their sign-in email and the temporary password, and must choose their own password when they
        first sign in. The password isn't kept anywhere else. If the email can't be sent (for example while emails are turned off or
        paused), the message after adding them says why and shows the made-up password, so you can give it to them yourself.
      </p>
      <div className="table-wrap">
        <table className="static">
          <thead>
            <tr>
              <th>Access level</th>
              <th>Sees and does</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="strong">Admin</td>
              <td>Everything.</td>
            </tr>
            <tr>
              <td className="strong">Factory</td>
              <td>
                Its factory's orders, without club details. Updates their status and shipping details, adds order notes, manages
                its own contacts.
              </td>
            </tr>
            <tr>
              <td className="strong">Club</td>
              <td>Its organization's orders, read only, without factory details. Sends orders, manages its own contacts.</td>
            </tr>
            <tr>
              <td className="strong">Marketing</td>
              <td>
                Athletes: sees them all, adds and edits them, and reads and adds their notes. Events: adds and edits any, and
                sets who goes. Calls: sees, adds, edits and deletes them, finds any contact for them and adds new ones, but
                doesn&apos;t get the Contacts page. Can&apos;t delete athletes or events.
              </td>
            </tr>
            <tr>
              <td className="strong">Athlete</td>
              <td>
                Its own athlete page, without notes: sees and edits its details, except clubs, sponsors and status. Sees every
                event and who&apos;s going to it (names, flags and small photos only), adds events, and sets which ones it goes to. Added with the athlete it belongs to, chosen under{" "}
                <Ui>Linked to</Ui>.
              </td>
            </tr>
            <tr>
              <td className="strong">Dealer</td>
              <td>
                Events: sees them all, adds them, and edits the ones it added. Doesn&apos;t see who goes. Needs no link to a
                factory or organization.
              </td>
            </tr>
            <tr>
              <td className="strong">Designer</td>
              <td>
                Nothing yet beyond the Dashboard, the User guide and their own bug reports, until MARGEN decides what it sees.
                Needs no link to a factory or organization.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>You can change a user's access level and link on the Users page at any time.</p>
      <p>
        A Marketing user who is also an athlete keeps one account: add them on <Ui>Athletes</Ui>, then choose them under{" "}
        <Ui>Linked to</Ui> on the Marketing user&apos;s row. They keep everything Marketing sees, and also get{" "}
        <Ui>My athlete page</Ui> and <Ui>I&apos;m going</Ui> on events. Don&apos;t change their access level to Athlete: they
        would lose Marketing.
      </p>
      <p>
        For an account that an automation signs in with, choose <Ui>Admin Automation</Ui> or <Ui>Marketing Automation</Ui>.
        Each has exactly the access of Admin or Marketing; only its name differs, so you can tell those accounts apart.
        A task given to one gets the <Ui>Automation</Ui> label, which comes off again when a person is given the task (choose
        it in the label filter on <Ui>Tasks</Ui> to see those tasks). Automation accounts never get emails (only the
        welcome email with their first password): the <em>Emails</em> log lists any meant for them as not sent.
      </p>
      <p>
        An automation account can work for a real person: choose them under <Ui>Linked to</Ui>, e.g. <Ui>Works for</Ui> a
        Marketing user. The two then share one <Ui>Scrapbook</Ui>, so what either writes, the other sees. The person's row
        shows the automation accounts working for them.
      </p>
      <h3>Disabling or deleting an account</h3>
      <p>
        The <Ui>Status</Ui> column shows whether each account is Active or Disabled. Tick the box in front of one or more users who
        aren't admins, then use the buttons beside <Ui>Add</Ui>:
      </p>
      <ul>
        <li>
          <Ui>Disable</Ui> stops them signing in, and takes away their access straight away, even if they're signed in. Their
          account, link and history are kept, and <Ui>Enable</Ui> gives them access again.
        </li>
        <li>
          <Ui>Delete</Ui> removes the account for good. Their notes and order history stay, with their name. This can't
          be undone, so disable the account if they may come back.
        </li>
      </ul>
      <p>Admin accounts, and your own, can't be disabled or deleted. A disabled account can't be made an Admin.</p>
      <p>
        <Ui>Last seen</Ui> shows a green dot and <em>Online now</em> for people who had the Dashboard open in the last few
        minutes, and otherwise how long ago they last had it open or signed in (<em>2 hours ago</em>), or <em>Never</em>. It updates every minute. Viewing
        as someone doesn&apos;t count as them being there.
      </p>
      <p>
        <Ui>Message</Ui>, under <em>Actions</em>, leaves them a note: it shows in a blue bar at the top of every page
        for them until they click <Ui>Got it</Ui>, or until its <em>Show until</em> date. Each person has one message at a
        time, and a new one replaces it. The link then says <em>Message waiting</em> or <em>Message read</em> (hover it for when). Tick several users and
        click <Ui>Message</Ui> beside Delete to send them all the same one.
      </p>
      <p>
        <Ui>View as</Ui>, under <em>Actions</em> for an active user, opens the Dashboard in a new tab exactly as they see it, without
        their password. It&apos;s read only: nothing can be saved, changed or emailed, and OneDrive files are listed but not
        opened. An amber bar says whose view it is; <Ui>Stop</Ui> ends it, and it ends by itself after 30 minutes. Your own
        sign-in in your other tabs isn&apos;t affected, and the person isn&apos;t told. The <em>View as log</em> at the bottom
        of the page lists each view. You can&apos;t view as another admin.
      </p>
    </>
  );
}
