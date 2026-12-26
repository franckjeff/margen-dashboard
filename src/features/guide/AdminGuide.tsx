import { Link } from "react-router";
import { OrderBadge } from "../../components/ui";
import { LEAD_STATUSES, ORDER_STATUSES } from "../../lib/constants";
import { Ui } from "./GuideUi";
import { SocialGuide } from "./SocialGuide";
import { ORDER_STATUS_MEANINGS } from "./guideText";
import { StatusFlow } from "./StatusFlow";

// The admin guide's sections: running MARGEN's side of the Dashboard. Factory and club users never see
// them. GuidePage lists them, in this order.

export function AdminAccountSection() {
  return (
    <>
      <p>
        As an admin you run MARGEN's side of the Dashboard: you create orders, send them to factories and approve their artwork, and manage
        the organizations, factories, contacts and users around them. You see everything; factory and club users see only
        their own factory's or organization's orders.
      </p>
      <h3>Search everything</h3>
      <p>
        The <Ui>Search…</Ui> box at the top of every page (or <em>Ctrl K</em>, <em>⌘K</em> on a Mac) finds tasks (by number,
        like <em>#61</em>, or title), projects, orders, clubs and contacts, athletes, events, leads and factories, including
        words in their descriptions and notes. Results come grouped, with each task's status, who has it and when it's due;
        use the arrows and <em>Enter</em> to open one, <em>Esc</em> to close. With nothing typed it shows what you opened
        recently and your open tasks. Everyone finds only what they can already open.
      </p>
      <h3>The menu</h3>
      <ul>
        <li>
          <Ui>Dashboard</Ui>: your next 10 tasks, the meetings you've agreed on with other admins, how many orders are at each status, <em>Counts</em> (how many of your tasks are still to do, how many projects are open, how many organizations, athletes and
          users there are, and how many bug reports are still open; click one to open its page), and the latest notes. Tick a task's circle to mark it done right there. Hide a note from your Dashboard with its button; it
          stays on the page it was added to. Click <Ui>Customize</Ui> to arrange the Dashboard your way: drag sections by their
          bar (or use the arrows), <Ui>Remove</Ui> the ones you don't use (they wait under <em>Add a section</em> to come back),
          set any to <Ui>Half width</Ui> so two sit side by side, and move or remove each counter in Counts on its own, then
          click <Ui>Done</Ui>. Your layout is yours alone and follows you to any device; <Ui>Reset to usual</Ui> undoes it.
        </li>
        <li>
          <em>My work</em>: <Ui>Projects</Ui>, <Ui>Tasks</Ui>, your to-dos and the ones you give other people (the number
          beside it is how many of yours aren't done yet), and <Ui>Availability</Ui>.
        </li>
        <li>
          <em>Orders</em>: <Ui>Requests</Ui>, the orders clubs send, then the order pages <Ui>New orders</Ui>,{" "}
          <Ui>In production</Ui>, <Ui>Shipped</Ui> and <Ui>Archived</Ui>. The Dashboard's{" "}
          <Ui>Create an order</Ui> button does the same as <Ui>Add</Ui> on New orders: both open the <Ui>New order</Ui> form.
        </li>
        <li>
          <em>Clients</em>: <Ui>Leads</Ui>, <Ui>Organizations</Ui> and <Ui>Contacts</Ui>.
        </li>
        <li>
          <em>Marketing</em>: <Ui>Calls</Ui>, <Ui>Athletes</Ui>, <Ui>Events</Ui> and <Ui>Social calendar</Ui>.
        </li>
        <li>
          <em>Production</em>: <Ui>Factories</Ui>, <Ui>Items</Ui> and <Ui>Prices</Ui>.
        </li>
        <li>
          <Ui>Reports</Ui>.
        </li>
        <li>
          <em>Settings</em>: <Ui>Users</Ui>, <Ui>Email settings</Ui>, <Ui>Email logs</Ui> and <Ui>Status colors</Ui>.
        </li>
        <li>
          <em>Help</em>, at the foot of the menu above your email: <Ui>User guide</Ui>, <Ui>What&apos;s new</Ui> and{" "}
          <Ui>Bugs &amp; suggestions</Ui>.
        </li>
      </ul>
      <h3>Lists</h3>
      <p>
        Every list works the same way. <Ui>Add</Ui> opens a window to add a record. Click a column name to sort by it, and
        again to reverse the order. On Organizations, Factories, Contacts, Athletes, Leads and Items, tick the box in front of
        one or more rows and click <Ui>Delete</Ui> beside <Ui>Add</Ui>; the box in the header ticks every row shown. A box
        that's greyed out can't be ticked: point at it to see why. Before anything is deleted, a window asks you to confirm
        and says what goes with it. On a phone each row shows as a card, and sorting by column isn't available.
      </p>
      <p>
        On a record's page, each section has its own <Ui>Edit</Ui>. On its details (<em>Order details</em>, <em>Task details</em> and so on) it opens a window over the page; on a
        list such as <em>Contacts</em> or <em>Order items</em> it opens the list for changes, and <Ui>Done</Ui> closes it.
      </p>
      <p className="guide-tip">
        <strong>The database has the last word.</strong> Who sees what, and how statuses may change, is enforced by the database
        itself, not just by the screens. If something is refused, the message says why.
      </p>
    </>
  );
}

export function AdminFlowSection() {
  return (
    <>
      <p>
        Every order has one <strong>status</strong>, the same steps for every factory. It moves one step at a time, for
        everyone, admins included: nobody can skip a step. Clubs see only <em>Received</em>, <em>In production</em> (from the
        moment a factory has the order) and <em>Shipped</em>.
      </p>
      <StatusFlow audience="admin" />
      <div className="table-wrap">
        <table className="static">
          <thead>
            <tr>
              <th>Order status</th>
              <th>What to do</th>
            </tr>
          </thead>
          <tbody>
            {Object.keys(ORDER_STATUSES).map((s) => (
              <tr key={s}>
                <td>
                  <OrderBadge status={s} />
                </td>
                <td>{ORDER_STATUS_MEANINGS.admin[s]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>The rules</h3>
      <ul>
        <li>
          Every record page works the same way: the status badge sits next to the title, the usual next step is the main
          button at the top (<Ui>Send to factory</Ui>, <Ui>Approve job sheet</Ui>, <Ui>Approve artwork</Ui>, <Ui>Mark done</Ui>, <Ui>Mark fixed</Ui>…), and the{" "}
          <Ui>Status</Ui> menu beside it makes any other change. If something is missing, the button says what.
        </li>
        <li>
          A new order starts <em>New</em>, with no factory. It must be complete before it can be sent to one: an organization
          whose contact has an email, items, and delivery details.
        </li>
        <li>
          You approve the factory&apos;s files in two goes: its job sheet (Red Knot) or PI (other factories), which
          makes the order <em>Accepted</em>, then its artwork, which lets production start. Nobody can skip either, and
          there&apos;s no approving without the file.
        </li>
        <li>
          The factory adds its files, starts production and ships it. You can do those steps too, for a factory that
          doesn&apos;t use the Dashboard: add the job sheet, PI or artwork it emailed you, then approve it.
        </li>
        <li>
          To correct a mistake, take an order back one step with the <Ui>Status</Ui> menu, even from Shipped. Back to{" "}
          <em>Accepted</em>, its artwork needs approving again; back to <em>Sent to factory</em>, its job sheet or PI does too;
          back to <em>New</em>, its factory is taken off.
        </li>
        <li>
          Moving an order to another factory (<Ui>Edit</Ui> on Order details) takes it back to <em>Sent to factory</em>: both
          approvals start again, and the new factory doesn&apos;t see what the last one added.
        </li>
        <li>An order can be cancelled until it ships. That&apos;s final.</li>
        <li>Only shipped orders can be archived, and an archived order's status and factory don't change until it's unarchived.</li>
      </ul>
      <p>The menus on an order only offer the changes these rules allow.</p>
    </>
  );
}

export function AdminNewOrdersSection() {
  return (
    <>
      <p>There are four ways an order gets into the Dashboard. Each one starts as New.</p>
      <h3>By hand</h3>
      <ol className="guide-steps">
        <li>
          On <Link to="/customs">New orders</Link>, click <Ui>Add</Ui> (or <Ui>Create an order</Ui> on the Dashboard). The{" "}
          <Link to="/order">New order</Link> form opens. On an organization&apos;s page, <Ui>Create an order</Ui> in its{" "}
          <em>Orders</em> section opens it with that organization already chosen.
        </li>
        <li>
          Enter its Margen order ID and, if you have it, its organization. Add its items as a club would: choose a
          style, then the item, size and quantity, or upload the order template. Tick its add-ons, and add notes if you like: they
          become the order&apos;s first note. The factory order ID and the estimated shipping date come later: the factory sets them
          once it accepts the order.
        </li>
        <li>
          Click <Ui>Create order</Ui>. The order and its items are created together, and its page opens. Don&apos;t have the items
          yet? Click <Ui>Create order without items</Ui>, then add them later with <Ui>Edit</Ui> on <em>Order items</em>.
        </li>
      </ol>
      <h3>From an order request</h3>
      <p>
        Clubs send orders with items, sizes and quantities from <Ui>Submit an order</Ui>; they arrive on{" "}
        <Link to="/order-requests">Requests</Link>, under <em>Orders</em>, and every admin who chose to gets an email. Open a request, check it,
        then click <Ui>Turn into an order</Ui> at the top: give it a Margen order ID and the organization (picked for you when the name
        matches). The order is created with the request's items, its add-ons, and the <em>Needed by</em>{" "}
        date and race the club gave, and opens. The request shows its price as the club saw it when sending it, and the order
        keeps that price.
      </p>
      <h3>Needed by and the race</h3>
      <p>
        Each order has a <em>Needed by</em> date, the day the club needs it in hand, and a <em>Race</em>: click <Ui>Edit</Ui> on
        <em>Order details</em> to change them. For the race, pick an event from <Link to="/events">Events</Link>, or <Ui>Another race</Ui> to
        type its name and date. A linked event gives the order its name and date, and they follow the event if it moves; the
        factory and the club see them on the order, without opening Events. Changes show in the order&apos;s <em>History</em>.
      </p>
      <h3>Files in OneDrive</h3>
      <p>
        Each order&apos;s files live in the business OneDrive, in its own folder under the client&apos;s, for example{" "}
        <em>CLIENTS / USA / LANAKILA / 2026_4_LANAKILA</em>, with <em>MARGEN Files</em> and <em>Factory Files</em> in
        it. On the order&apos;s <em>Files</em> card, give the client&apos;s folder (pick it from the list or type it, e.g.{" "}
        <em>USA/LANAKILA</em>) and click <Ui>Create the folders</Ui>; the organization remembers it for its next orders. An order
        whose folder is already there just uses it: a folder made by hand in OneDrive and named with the order ID (e.g.{" "}
        <em>2026_4_LANAKILA</em>) is found and linked by itself when the order opens, and a client folder named after the
        organization is suggested. <Ui>Change folder</Ui> moves the folder, files and all.
      </p>
      <ul>
        <li>
          <strong>Artwork from MARGEN</strong>: what you add here is seen by the order&apos;s factory and club.
        </li>
        <li>
          <strong>MARGEN Files</strong>: everything else in that folder, such as quotes: only admins see it, never the factory or
          the club.
        </li>
        <li>
          <strong>Job sheet</strong> or <strong>PI</strong>, then <strong>Factory artwork</strong>: the files you approve, in{" "}
          <em>Factory Files</em>, each in its own folder. An approved file is marked ✓ and can&apos;t be deleted until the
          order goes back a step.
        </li>
        <li>
          <strong>Other factory files</strong>: anything else from the factory, such as templates. The club never sees any of
          the factory&apos;s files.
        </li>
      </ul>
      <p>
        Add files with <Ui>Add files</Ui> or by dropping them on a part; several go up at once, each with its own progress bar. Files added or changed straight in OneDrive show up on the order too, but a job sheet, PI or factory
        artwork must be added here to be approved. Deleting a file here sends it to the OneDrive
        recycle bin.
      </p>
      <h3>For a club</h3>
      <p>
        To enter a club&apos;s order yourself, use <Link to="/order">New order</Link> (above): it creates the order straight
        away, with no request to turn into an order.
      </p>
    </>
  );
}

export function AdminOrderSection() {
  return (
    <>
      <h3>Sending it to a factory</h3>
      <p>
        A New order says whether it&apos;s complete, and lists only what&apos;s missing. It needs an organization (an order
        without one has <Ui>Add organization</Ui> under Order details, to pick one or add a new one), at least one item,
        delivery details, and an email address for the organization&apos;s contact, so the club hears about its order. On{" "}
        <Ui>New orders</Ui>, a ✓ marks the orders ready to send, and a red or amber sign the ones missing something. Organization
        and factory pages list what they&apos;re missing the same way.
      </p>
      <p>
        Then click <Ui>Send to factory</Ui> at the top of the order and pick the factory. It sees the order from then on, and
        the person who gets its emails hears about it a few minutes later.
      </p>
      <h3>Approving the job sheet or PI, then the artwork</h3>
      <p>
        The factory first adds its job sheet (Red Knot) or PI (other factories), with its own order ID and the estimated
        shipping date, and you get an email. Check it against the order and click <Ui>Approve job sheet</Ui> or{" "}
        <Ui>Approve PI</Ui>, at the top of the order or on its files: the order is then <em>Accepted</em>. The factory adds its
        artwork next, often several files, and <Ui>Approve artwork</Ui> approves them together: untick any that shouldn&apos;t be
        used, such as old versions. Production can then start. If a new file arrives after that, <em>Order details</em> says it
        isn&apos;t approved: take the order back a step to approve the full set again.
      </p>
      <p>
        When a factory sends its file by email, click <Ui>Add job sheet</Ui>, <Ui>Add PI</Ui> or <Ui>Add artwork</Ui> to put it
        on the order yourself, then approve it. The order needs its OneDrive folder first (<em>Files</em>). Whether a factory
        sends a job sheet or a PI is set on its page, with <Ui>Edit</Ui>.
      </p>
      <h3>Delivery details</h3>
      <p>
        Each order's <em>Order delivery</em> section says where the factory ships it: the recipient, their phone, the delivery
        address and a shipping note. Click <Ui>Add delivery details</Ui> (or <Ui>Edit</Ui>): a window lists the club's
        address and each of its contacts' addresses to choose from, with <Ui>Use this address</Ui>, or click{" "}
        <Ui>Type an address</Ui> to enter one for this order. An order needs complete delivery details (a recipient, their
        phone, address line 1, city and country) before it can be sent to a factory, so no order reaches a factory
        without them. Every address in the Dashboard comes with a phone: a club's address also has the recipient who
        takes deliveries there, and a contact's address needs the contact's phone. The club's own address is on its
        organization page: <Ui>Edit</Ui> on its <em>Organization details</em>. The factory assigned to the order and the club read the delivery details;
        only admins change them. The order's history records each change.
      </p>
      <h3>Items</h3>
      <p>
        Each section of an order has its own <Ui>Edit</Ui>: on <em>Order details</em> it opens a window for the order's details, and
        on <em>Order items</em> it opens the lines for changes until you click <Ui>Done</Ui>. There, choose a style, then the item. Pick its
        gender and size, enter the quantity, type a custom name if one is printed on the jersey, and click <Ui>Add item</Ui>. Adding the same item, size
        and name again adds to its quantity; each name gets its own line. Change a line's custom name or quantity in its box.
        A style&apos;s add-ons show as soon as you choose it: tick them for the whole order.
        Item and add-on changes are saved as you make them, and the order's history records them.
        To read them from a spreadsheet, click <Ui>Upload items</Ui> and drop a filled-in order template on the window, or
        choose it (it's the one clubs fill in, with a sheet per style and its add-ons; the window can download it). It shows what
        it read before saving, asks whether to add to the order's items or replace them, and keeps the spreadsheet in the
        order's MARGEN Files folder. The add-ons marked yes are added to the order's (with Replace, they take their place); an
        older template without add-ons leaves them as they are. An order without
        its OneDrive folder yet gets it set up right there, in the same window.
      </p>
      <p>
        Each gender of an item has its own front image (Short Sleeve for Men and for Women can differ). Click the item on{" "}
        <Ui>Items</Ui> in the menu: in its window, each gender's <em>Front image</em> has{" "}
        <Ui>Add image</Ui>: choose a JPEG, PNG or WebP, or drop one on the section. It's made at most 1600 pixels wide before
        it's stored. <Ui>Replace</Ui> swaps it and <Ui>Remove</Ui> deletes it. The image shows as a small picture on the Items
        list and beside the item on every order, for everyone who sees the order, factories and clubs included, and when clubs
        pick items on Submit an order.
      </p>
      <h3>Shipping, cancelling and archiving</h3>
      <ul>
        <li>
          <Ui>Mark shipped</Ui>, or choosing <em>Shipped</em> in the Status menu, opens a window asking for the
          actual shipping date (today to start with), the shipping method and the tracker: all three are needed. The order
          then becomes Shipped and the person who gets the organization's emails is told it's on its way, with the shipping details.
        </li>
        <li>An order that won't go ahead can be set to Cancelled any time before it ships. This can't be undone.</li>
        <li>
          A shipped order can be archived with <Ui>Archive</Ui>: it moves to <Ui>Archived</Ui> and no longer
          counts as open. <Ui>Unarchive</Ui> brings it back.
        </li>
        <li>
          <Ui>Delete</Ui> removes an order and its items for good. Prefer cancelling or archiving, which keep its history.
        </li>
      </ul>
      <h3>Notes and history</h3>
      <p>
        Each order has notes shared between MARGEN and the order's factory; clubs never see them. A note you add emails the
        person who gets the factory's emails, and a note from the factory emails the admins. The order's history lists every change, who
        made it and when.
      </p>
      <p>
        In any Notes box, type <Ui>@</Ui> to tag someone: pick a name from the list, which only shows admins, Marketing and
        Designer users who can read that note (on an order, admins only). Each person tagged gets an email, and the note
        shows under <strong>Mentions</strong> on their Dashboard until they click <Ui>Done</Ui>. <Ui>Reply</Ui> on a note
        in Notes or Mentions opens the page it&apos;s on with the Notes box ready, its author already tagged.
      </p>
    </>
  );
}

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
          in: its page suggests it but doesn&apos;t insist. Its <em>Currency</em>, USD or HKD, set with <Ui>Edit</Ui> on its{" "}
          <em>Organization details</em>, is what its requests and orders are priced in, from the USD or HKD prices on the{" "}
          <Link to="/prices">Prices</Link> page; only admins change it. An order keeps the currency it was priced in: after a change,
          its <em>Order amount</em> says so, and <Ui>Price again at today&apos;s prices</Ui> moves it to the new currency (its design fee
          and shipping are then entered again). An organization can't be deleted while it has orders that aren't cancelled or archived, or club accounts linked to
          it. Its cancelled and archived orders are kept with its name, marked <em>(deleted)</em>, and can still be searched
          by it. Its contact links and notes are removed.
        </li>
        <li>
          <Link to="/factories">Factories</Link> make the orders. Click <Ui>Add</Ui> and fill in the factory, with its address if
          you have it, then <em>Who do you deal with there?</em>: that person gets the factory&apos;s emails. Leave{" "}
          <Ui>Let them sign in to the Dashboard</Ui> ticked to give them a sign-in as well, or choose{" "}
          <Ui>Someone else signs in instead</Ui>. On the factory&apos;s page, <em>People</em> shows everyone there, who{" "}
          <em>Gets the emails</em> and who <em>Can sign in</em>; <Ui>Add a person</Ui> adds more, and{" "}
          <Ui>Let them sign in</Ui> gives one a sign-in. With <Ui>Edit</Ui>,{" "}
          <Ui>Remove from</Ui> takes someone off the factory and switches off their sign-in; they stay in Contacts, where they can
          be deleted for good. A factory needs someone who gets its emails and someone who can sign in:
          its page says so until it has both. A factory's page also shows its orders by status, like the Dashboard; each card opens that order list with only this factory's orders. The order lists' <Ui>All factories</Ui> menu does the same for any factory.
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
        shows the person each sign-in belongs to. Factory and club users can manage their own contacts and choose who gets their emails too.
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
        elsewhere, use <Ui>Edit</Ui> under <em>Order delivery</em>. Once an order has shipped, its delivery details can&apos;t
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
        the admins who chose to get an email. Move each lead through its statuses as you follow it up:{" "}
        {Object.values(LEAD_STATUSES).join(", ")}. What they wrote with their request shows as the lead's{" "}
        <em>Message</em>; add your own notes about the lead under <em>Notes</em>, like on contacts and organizations. Its{" "}
        <em>History</em> shows every change to it, its status included, with when and who made it.
      </p>
      <p>
        <Link to="/athletes">Athletes</Link> keeps the athletes MARGEN works with, in sections by where they&apos;re from. A new
        note about an athlete emails the other admins. Each athlete&apos;s page has their <em>Athlete history</em>: every change
        to their details, with when and who made it. <Ui>Add photo</Ui> on an athlete&apos;s page adds their square profile
        photo: move and zoom it in the frame, then <Ui>Save photo</Ui>. Athletes can do it for themselves. Admins, Marketing and
        the athlete see it; other athletes see only a small copy, on events the athlete is going to.
      </p>
      <p>
        <Link to="/events">Events</Link> lists the races, upcoming ones first, with their start and end dates and how many days they last (leave the end date
        empty for a one-day event). Admins, Marketing, Athlete, Dealer and club users all add
        events (clubs from the race box on <Ui>Submit an order</Ui>); whoever added one can edit it, and only admins delete them.
        When anyone but an admin adds one, every admin gets a <em>New event to check</em> email: fix or remove it here if it&apos;s wrong. Add athletes to an event on its page, or events on an
        athlete&apos;s page; athletes add themselves with <Ui>I&apos;m going</Ui>. Athletes see who else is going, by name, home flag and small photo only. Dealers see the events but not who goes.
      </p>
      <p>
        <Ui>Calendar</Ui>, at the top of Events, shows 2027 a month at a time. An event athletes go to is filled in, with how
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

export function AdminTasksSection() {
  return (
    <>
      <p>
        <Link to="/tasks">Tasks</Link> are to-dos for one person: you, another admin, or a factory, Marketing, Designer, Athlete or Dealer user
        (someone with one of those accounts; a factory contact without an account can't get tasks). Click <Ui>Add</Ui> (or <Ui>Create a task</Ui> on the Dashboard), give the task a title, choose who
        it's for, and if you like a due date, its project, the order it's about and a description. The description can hold
        pictures (<Ui>Picture</Ui>, or paste or drop them in, when adding the task or later with <Ui>Edit</Ui>; take one out and
        save, and it's deleted for good); the person it's for sees them, and the
        email says a picture is there. The person you give it to gets an email, unless it's you. You get an email when someone else marks a task you gave done, or adds a note to it; turn
        these off on the Email settings page if you'd rather not. A task's <em>History</em> shows every change, such as its status, due date or who it's for, with when and who made it.
      </p>
      <ul>
        <li>
          <Ui>Tasks</Ui> opens on <em>All tasks</em>: every task, in one table you can filter by status, project, label and owner (who has the task),
          with when each is due and was created. <em>My tasks</em> lists your own tasks by when they're due: Overdue, Today, Next 7 days, Later and No due date, or by
          project with <Ui>Project</Ui>. Click the round tick to mark one done; done tasks fold away under <em>Completed</em>.
        </li>
        <li>
          <Ui>All tasks</Ui> lists everyone's, with sorting and tick boxes to delete; to see one person's, choose them under <em>All owners</em>. It starts with the tasks
          not done yet; choose another status in the filter.
        </li>
        <li>
          A task's page has its details and its notes, where you and the person it's for can write updates. Change its status
          there, or click <Ui>Edit</Ui> on <em>Task details</em> or <em>Description</em> to change anything else.
        </li>
      </ul>
      <p>
        A factory, Marketing or Designer user sees only the tasks given to them. They can change the status and add notes, but not change or delete
        the task, unless they manage its project.
      </p>
      <h3>Projects</h3>
      <p>
        A <Link to="/projects">project</Link> gathers the tasks, notes and calls of one piece of work, with an owner, a
        description and a due date. Orders aren&apos;t put in projects. Click <Ui>Add</Ui> on <Ui>Projects</Ui>, then add tasks
        from its <em>Tasks</em> section, and calls from theirs (a call is in one project at most). You can also choose a
        call&apos;s project when you <Ui>Edit</Ui> it. Its <Ui>Status</Ui> menu marks it{" "}
        <em>In progress</em> once work starts, <em>Done</em> when it&apos;s finished, then <em>Archived</em> to take it out of the
        list. Projects shows the open ones (Active and In progress) unless you choose another status.
      </p>
      <ul>
        <li>Admins see and change every project, and only admins delete one or change its owner.</li>
        <li>
          A Marketing user can start projects, which they own. They run the projects they own, and those they&apos;re a{" "}
          <em>Delegate Admin</em> of: details, tasks, notes, history and calls. The owner and admins choose its Delegate Admins.
          Marketing users see every project and every task, and can add notes to any project, but change only the ones they
          run, and the tasks they&apos;re given.
        </li>
        <li>
          Anyone given a task in a project sees its details and their own tasks in it, nothing else.
        </li>
        <li>
          A factory user can start projects for their factory, which show its name under <em>Factory</em>. Everyone at that
          factory runs them: details, tasks, labels, notes and history. Their tasks go to the factory&apos;s users or to admins.
          Marketing users see them but don&apos;t change them, and other factories never see them.
        </li>
        <li>
          Tick <em>Admins only</em> when you add or <Ui>Edit</Ui> a project to keep it among admins: no one else (Marketing,
          Designer, Dealer, Athlete or factory users) sees it, its tasks, notes or history, and its tasks can only be given to
          admins. Its owner must be an admin and it has no Delegate Admins, so to make a shared project Admins only, first
          give it to an admin, remove its Delegate Admins and give its tasks to admins. A factory&apos;s project can&apos;t be
          Admins only.
        </li>
      </ul>
      <p>
        Emails go to a project&apos;s owner and Delegate Admins when someone else adds a note to it, and 3 days before it&apos;s
        due; and to whoever is made its owner or Delegate Admin. Your Dashboard&apos;s <em>My projects</em> lists the active ones
        you own or help manage, then the others due soon.
      </p>
      <p>
        <em>Labels</em> are coloured tags, such as &quot;Shoot&quot;, on projects and tasks. Everyone sees them. Put them on in a
        project&apos;s or task&apos;s form, where <Ui>New label</Ui> makes one with its colour, and use the <em>All labels</em> filter
        on Projects and Tasks to see only those with a label. Click a label anywhere to open its page, which lists every
        project and task with it. <Link to="/labels">Labels</Link>, under Settings, renames,
        recolours and deletes them.
      </p>
    </>
  );
}

export function AdminAvailabilitySection() {
  return (
    <>
      <p>
        <Link to="/availability">Availability</Link> helps admins, Marketing, Designer and Dealer users find a time to meet, two of you or a group,
        by call or in person. Each of you marks when you&apos;re free this week and the two after, and the page lists the times that
        suit everyone you choose.
      </p>
      <ul>
        <li>
          Pick how you can meet under <em>Mark your free times as</em>: <Ui>Call</Ui> (blue), <Ui>In person</Ui> (green) or{" "}
          <Ui>Either</Ui> (purple). Then drag across the grid, from 7 AM to 9 PM, half an hour at a time. Dragging over free times of
          that kind clears them. It saves as you go, and times that have passed are greyed out.
        </li>
        <li>
          Under <em>Meet with</em>, add one person or several, or a whole group: <Ui>Everyone</Ui>, <Ui>All admins</Ui> or{" "}
          <Ui>All Marketing</Ui>. Each half hour shows the initials of those who are free, each on the colour of how they can meet, and an outline where everyone is.
        </li>
        <li>
          <em>Times that work</em> lists the times you&apos;re all free with a way to meet you share: a call, in person, or either.
          With three people or more, when no time suits everyone, it lists the times when all but one are free and says who
          can&apos;t make it.
        </li>
        <li>Everyone sees the grid in their own time zone, so the times line up even if you&apos;re in different countries.</li>
      </ul>
      <h3>Meetings</h3>
      <ol className="guide-steps">
        <li>
          Click <Ui>Propose</Ui> next to a time that works. Give it a title, pick when it starts and how long it lasts, choose{" "}
          <Ui>Call</Ui> or <Ui>In person</Ui>, add the call link or the place if you like, then click <Ui>Propose</Ui>.
        </li>
        <li>
          It&apos;s booked straight away, like a calendar invite. Everyone invited, and you, gets an email with the invite to add it
          to Outlook or any other calendar.
        </li>
        <li>
          Each person accepts or declines it under <em>Meetings</em> on their Availability page, and can change their answer until it
          starts. You get an email with each answer, and the meeting shows who&apos;s going.
        </li>
      </ol>
      <ul>
        <li>
          A meeting you&apos;re in holds its time on your grid (outlined while it waits for your answer) and is no longer listed
          under <em>Times that work</em>. One you&apos;ve declined doesn&apos;t.
        </li>
        <li>
          The person who proposed it can click <Ui>Cancel meeting</Ui>. Everyone invited gets an email with a cancellation that takes
          it out of their calendar.
        </li>
        <li>A meeting can&apos;t be moved. Cancel it and propose another time.</li>
        <li>Emails show the time in each person&apos;s own time zone.</li>
      </ul>
      <p>
        Admins, Marketing, Designer and Dealer users see Availability and each other&apos;s free times, and can meet with one another. Each can
        change only their own free times, and a meeting is seen only by the people in it.
      </p>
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

export function AdminEmailsSection() {
  return (
    <>
      <p>The Dashboard sends these emails on its own:</p>
      <div className="table-wrap">
        <table className="static">
          <thead>
            <tr>
              <th>When</th>
              <th>Who gets it</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>An order is assigned to a factory</td>
              <td>The person who gets the factory's emails</td>
            </tr>
            <tr>
              <td>An order ships</td>
              <td>The person who gets the organization's emails</td>
            </tr>
            <tr>
              <td>An admin adds a note to an order</td>
              <td>The person who gets the factory's emails</td>
            </tr>
            <tr>
              <td>The factory adds a note to an order, a club sends an order, someone asks for a quote, an admin adds an athlete note</td>
              <td>The admins who chose to get that kind</td>
            </tr>
            <tr>
              <td>Someone reports a bug, or adds a note to their bug report</td>
              <td>The admins who chose to get that kind, except whoever did it</td>
            </tr>
            <tr>
              <td>An admin adds a note to a bug report (not admins only), or marks it fixed or closed</td>
              <td>The person who reported it</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        Order emails wait a few minutes before they go, so a mistake can be undone first: moving the order to another factory,
        or taking it back from Shipped, cancels the email still waiting.
      </p>
      <p>
        On <Link to="/email-settings">Email settings</Link> you can pause all sending, turn each kind of email off, choose
        which admins get which admin emails, set the sender and the wait, preview each email and send yourself a sample.{" "}
        <Link to="/emails">Email logs</Link> lists every email with its status, and lets you cancel one that's waiting or
        send again one that failed.
      </p>
    </>
  );
}

export function AdminMoreSection() {
  return (
    <ul>
      <li>
        <Link to="/items">Items</Link> is the catalogue orders are made of, listed by style: a <em>Style</em> (e.g. Racer
        Jerseys) holds items (Short Sleeve, Tank, Racerback…), and each item comes in one or more genders (Men, Women, Junior,
        Unisex), each with its own item ID (e.g. WM-SS), used on orders, spreadsheets and job sheets. Give each item its{" "}
        <em>Price group</em> so it has a price; an item with none isn't priced. Each gender has its own row. <Ui>Add</Ui> opens a
        window for a new item; click an item to edit it in a window, with each gender's front image and <Ui>Delete item</Ui>. A gender
        that orders use can't be removed, nor an item on orders. Under the list,{" "}
        <em>Styles and price groups</em> lets you add, rename and move styles and add or delete their price groups. It shows
        each style's minimum per order (counted over all its items together), which is where its first price tier starts.
        Tick each style&apos;s <em>Sizes</em> (kids, adult, waist or One Size): adding an item to an order, or filling in the
        order template, offers only its style&apos;s sizes, and a One Size style fills its size in. A style with none ticked
        can use every size. Taking a size away doesn&apos;t change orders that already have it.
      </li>
      <li>
        <Link to="/prices">Prices</Link> has a table per style: its quantity tiers (e.g. from 11 pieces, from 21 pieces), each
        with a price per piece for each of its price groups. Each style has its own tiers, added under its table; its first
        tier is its minimum per order. Each price has a USD box and an HKD box below it (HK$), for organizations priced in
        Hong Kong dollars; the HKD box opens once there&apos;s a USD price, and an HKD order isn&apos;t priced until its HKD
        prices are entered. Under each style&apos;s prices are its <em>add-ons</em>, the options clubs can choose for that
        style (Racer Jerseys: Hi-Vis, Heavyweight, the name print). Add one with its name, how it&apos;s charged and its US$
        price, then type its HK$ price: <em>A piece</em> is added to every piece of that style when it&apos;s ticked for the
        order, <em>Per order</em> once, and <em>A named piece</em> to every piece of that style with a custom name, without being
        ticked. An add-on is only ever charged on its own style&apos;s pieces, so Hats get their own. <em>For the whole order</em>{" "}
        holds the design fee, once per order on orders you add it to ($200 to start with). On an order, <Ui>Edit</Ui> has the
        add-ons to tick, under each style. Each style has numbered price groups (Group 1, Group 2…): every item in a group costs the same, whatever its
        gender; styles and their groups are set up on <Link to="/items">Items</Link>. Click a price or a tier's first quantity to change it; it's
        saved when you leave the box. The tier is picked from the pieces in the whole order, all styles together. Clubs see the price on{" "}
        <Ui>Submit an order</Ui> as they fill it in, before shipping, which is added once it's known. <em>History</em> at the
        bottom lists every change to the prices, price groups, add-ons, the design fee and items' price groups, newest first, with who made it and when.
        Changing a price doesn't change orders already priced.
      </li>
      <li>
        Each order's <em>Order amount</em> section shows what it was sold at, before shipping. An order made from a request keeps the
        request's price. Price an order added another way with <Ui>Price at today's prices</Ui>, and again if its items or
        options change (the section says so). Orders have no design until you click <Ui>Add design</Ui>: it charges the Prices
        page's design price. Type another amount (e.g. 100) and click <Ui>Save</Ui> to change it for that order, or{" "}
        <Ui>Remove design</Ui>. Pricing the order again keeps it. <Ui>Add discount</Ui> takes a percentage (e.g. 10% off) or an amount
        off the price before shipping, with an optional reason; the items keep their list prices, the club sees a{" "}
        <em>Discount</em> line with the reason, and pricing the order again keeps it (an amount off is cleared if the order
        moves to another currency). <Ui>Change</Ui> or <Ui>Remove discount</Ui> later. Enter
        the <em>Shipping</em> once it's known and click <Ui>Save</Ui>: the total adds it. Clubs see their orders' price; factories never do. The order report has the price, discount, shipping and total.
      </li>
      <li>
        <Link to="/reports">Reports</Link> builds order reports with filters, such as organization, factory, status and dates.
        Click <Ui>Search</Ui> to see how many orders match, then <Ui>Download Excel</Ui>. Nothing is looked up until you search.
      </li>
      <li>
        <Link to="/status-colors">Status colors</Link> sets the color of each status badge, for everyone.
      </li>
      <li>
        <Link to="/bugs">Bugs &amp; suggestions</Link> lists the problems anyone reports with the app, and the features they
        suggest; each person sees only their own. In the menu it opens the report form over your page: click{" "}
        <Ui>See all reports</Ui> there for the list. The <em>Type</em> menu shows bugs or suggestions only; a suggestion is marked{" "}
        <Ui>Mark done</Ui> rather than fixed, and has no app errors.
        On a report you see where they were, the app&apos;s version, their browser and screen, and the app errors logged for
        them around then. Ask a question with a note: they get an email, and the report waits for their answer (tick{" "}
        <Ui>Admins only</Ui> for a note between admins, which they never see and which emails nobody). Their answer emails
        you and puts it back to <em>New</em>. <Ui>Mark fixed</Ui>, or Fixed or Closed in the <Ui>Status</Ui> menu, asks for a closing note, emailed to them; they
        can reopen it if it isn&apos;t right, which puts it back to <em>New</em>. <em>History</em> on each report shows every change to it, its status included, with
        when and who made it.
      </li>
    </ul>
  );
}

export function AdminOtherGuidesSection() {
  return (
    <p>
      Factory and club users each have their own guide and can't switch. To see exactly what they read, choose{" "}
      <Ui>Factory users</Ui> or <Ui>Club users</Ui> in the <Ui>Guide for</Ui> menu at the top of this page. It's a good way to
      answer their questions.
    </p>
  );
}
