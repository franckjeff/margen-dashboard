import { Link } from "react-router";
import { OrderBadge } from "../../components/ui";
import { ORDER_STATUSES } from "../../lib/constants";
import { Ui } from "./GuideUi";
import { StatusFlow } from "./StatusFlow";
import { ORDER_STATUS_MEANINGS } from "./guideText";

// The admin guide on orders: how one moves, creating it, and working on it.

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
          Moving an order to another factory (<Ui>Edit</Ui> on Details) takes it back to <em>Sent to factory</em>: both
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
          yet? Click <Ui>Create order without items</Ui>, then add them later with <Ui>Edit</Ui> on <em>Items</em>.
        </li>
      </ol>
      <h3>From an order request</h3>
      <p>
        Clubs send orders with items, sizes and quantities from <Ui>Submit an order</Ui>; they arrive on{" "}
        <Link to="/order-requests">Requests</Link>, under <em>Orders</em>, and every admin who chose to gets an email. Open a request, check it (<Ui>Reject</Ui> it if it won&apos;t go ahead),
        then click <Ui>Turn into an order</Ui> at the top: give it a Margen order ID and the organization (picked for you when the name
        matches). The order is created with the request's items, its add-ons, and the <em>Needed by</em>{" "}
        date and race the club gave, and opens. The request shows its price as the club saw it when sending it, and the order
        keeps that price.
      </p>
      <h3>Needed by and the race</h3>
      <p>
        Each order has a <em>Needed by</em> date, the day the club needs it in hand, and a <em>Race</em>: click <Ui>Edit</Ui> on
        <em>Details</em> to change them. For the race, pick an event from <Link to="/events">Events</Link>, or <Ui>Another race</Ui> to
        type its name and date. A linked event gives the order its name and date, and they follow the event if it moves; the
        factory and the club see them on the order, without opening Events. Changes show in the order&apos;s <em>History</em>.
      </p>
      <h3>Files in OneDrive</h3>
      <p>
        Each order&apos;s files live in the business OneDrive, in its own folder under the client&apos;s, for example{" "}
        <em>CLIENTS / USA / LANAKILA / 2026_4_LANAKILA</em>, with <em>MARGEN Files</em> and <em>Factory Files</em> in
        it. On the order&apos;s <em>Files</em> section, give the client&apos;s folder (pick it from the list or type it, e.g.{" "}
        <em>USA/LANAKILA</em>, never just the country) and click <Ui>Create the folders</Ui>; the organization remembers it for its
        next orders. An order for an event can go in the event&apos;s folder instead, e.g. <em>ORDERS_EVENT/HANO HANO</em>. An order
        whose folder is already there just uses it: a folder made by hand in OneDrive and named with the order ID (e.g.{" "}
        <em>2026_4_LANAKILA</em>) is found and linked by itself when the order opens, and a client folder named after the
        organization, or with a close name, is suggested. <Ui>Move folder</Ui> moves the folder, files and all.
      </p>
      <ul>
        <li>
          <strong>MARGEN Files</strong>: the designs and anything else you share with the order&apos;s factory and club: both see
          it, so don&apos;t put prices, quotes or invoices there. If you must keep something private with the order, put it in a folder
          named <em>MARGEN only</em> inside it, in OneDrive: only admins see that one.
        </li>
        <li>
          <strong>Factory Files</strong>: everything from the factory, in one folder: its job sheet or PI and its artwork,
          which you approve, and anything else, such as templates. An approved file is tagged <em>Approved job sheet</em> or <em>Approved artwork</em>, and can&apos;t be deleted until
          the order goes back a step. The club never sees any of them.
        </li>
      </ul>
      <p>
        Add files with <Ui>choose files</Ui> or by dropping them on a part; several go up at once, each with its own progress bar. Files added or changed straight in OneDrive show up on the order too, and you can approve
        them the same way: open the order, and its button changes from <Ui>Add</Ui> to <Ui>Approve</Ui>. Deleting a file here sends it to the OneDrive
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
        without one has <Ui>Add organization</Ui> under its ID, to pick one or add a new one), at least one item,
        delivery details, and an email address for the organization&apos;s contact, so the club hears about its order. On{" "}
        <Ui>New orders</Ui>, a ✓ marks the orders ready to send, and a red or amber sign the ones missing something. Organization
        and factory pages list what they&apos;re missing the same way.
      </p>
      <p>
        Then click <Ui>Send to factory</Ui> at the top of the order and pick the factory. It sees the order from then on, and
        the person who gets its emails hears about it a few minutes later. If they can&apos;t sign in, their email has no button:
        it lists the order&apos;s items and asks them to reply with their job sheet or PI. Replies come to the sender&apos;s address, set on{" "}
        <Link to="/email-settings">Email settings</Link>.
      </p>
      <h3>Approving the job sheet or PI, then the artwork</h3>
      <p>
        The factory first adds its job sheet (Red Knot) or PI (other factories), with its own order ID and the estimated
        shipping date, and you get an email. Check it against the order and click <Ui>Approve job sheet</Ui> or{" "}
        <Ui>Approve PI</Ui>, at the top of the order or on its files: the order is then <em>Accepted</em>. The factory adds its
        artwork next, often several files, and <Ui>Approve artwork</Ui> approves them together: tick each file to use, and leave out
        old versions and anything that isn&apos;t artwork. Production can then start. If a new file arrives after that, the progress line says it
        isn&apos;t approved: take the order back a step to approve the full set again.
      </p>
      <p>
        When a factory sends its file by email, click <Ui>Add job sheet</Ui>, <Ui>Add PI</Ui> or <Ui>Add artwork</Ui> to put it
        on the order yourself: drop the file on the window or choose it, then approve it. The order needs its OneDrive folder first (<em>Files</em>). Whether a factory
        sends a job sheet or a PI is set on its page, with <Ui>Edit</Ui>.
      </p>
      <h3>Delivery details</h3>
      <p>
        Each order's <em>Delivery</em> section says where the factory ships it: the recipient, their phone, the delivery
        address and a shipping note. Click <Ui>Add delivery details</Ui> (or <Ui>Edit</Ui>): a window lists the club's
        address and each of its contacts' addresses to choose from, with <Ui>Use this address</Ui>, or click{" "}
        <Ui>Type an address</Ui> to enter one for this order. An order needs complete delivery details (a recipient, their
        phone, address line 1, city and country) before it can be sent to a factory, so no order reaches a factory
        without them. Every address in the Dashboard comes with a phone: a club's address also has the recipient who
        takes deliveries there, and a contact's address needs the contact's phone. The club's own address is on its
        organization page: <Ui>Edit</Ui> beside its <em>Address</em>. The factory assigned to the order and the club read the delivery details;
        only admins change them. The order's history records each change.
      </p>
      <h3>Items</h3>
      <p>
        Each section of an order has its own <Ui>Edit</Ui>: on <em>Details</em> it opens a window for the order's details, and
        on <em>Items</em> it opens the lines for changes until you click <Ui>Done</Ui>. There, choose a style, then the item. Pick its
        gender and size, enter the quantity, type a custom name if one is printed on the jersey, and click <Ui>Add item</Ui>. Adding the same item, size
        and name again adds to its quantity; each name gets its own line. Change a line's custom name or quantity in its box.
        A style&apos;s add-ons show as soon as you choose it: tick them for the whole order.
        Item and add-on changes are saved as you make them, and the order's history records them.
        To read them from a spreadsheet, click <Ui>Upload items</Ui> and drop a filled-in order template on the window, or
        choose it (it's the one clubs fill in, made from your current items, sizes, add-ons and front images; the window can download it). Older templates still work. It shows what
        it read before saving, asks whether to add to the order's items or replace them, and keeps the spreadsheet in the
        order's MARGEN Files, in the <em>MARGEN only</em> folder that the factory and club don&apos;t see. The add-ons marked yes are added to the order's (with Replace, they take their place); an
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
      <h3>Tasks</h3>
      <p>
        <strong>Tasks</strong> on an order&apos;s page lists the tasks about it, open ones first, with who has each one, its status and its due
        date. To put a task there, choose the order in the task&apos;s <Ui>Edit</Ui> window. Only admins see this list.
      </p>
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
