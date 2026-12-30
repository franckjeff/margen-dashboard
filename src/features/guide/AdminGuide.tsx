import { Link } from "react-router";
import { Ui } from "./GuideUi";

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
        like <em>#61</em>, or title), projects, orders, clubs and contacts, athletes, events, calls (by title or topic), leads and
        factories, including words in descriptions and notes. Results come grouped, with each task's status, who has it and when it's due;
        use the arrows and <em>Enter</em> to open one, <em>Esc</em> to close. With nothing typed it shows what you opened
        recently and your open tasks. Everyone finds only what they can already open.
      </p>
      <h3>The menu</h3>
      <ul>
        <li>
          <Ui>Dashboard</Ui>: <em>Needs you</em> lists everything waiting for you: notes you&apos;re tagged in, files to approve and new
          orders to send, order requests, new leads, posts and designs to review, your late tasks and those due in the
          next 7 days. Orders waiting for their factory are counted below yours. Tick a task&apos;s circle to mark it done right there.
          On the right are <em>Coming up</em> (your meetings and the next races), <em>Your projects</em> with how much is
          done, and the latest <em>Notes</em>: hide one with its <Ui>×</Ui> and it stays on the page it was added to. Your
          Scrapbook is below. Any app errors show at the very bottom. Click <Ui>Customize</Ui> to arrange it your way: drag
          sections by their bar (or use the arrows), <Ui>Remove</Ui> the ones you don&apos;t use (they wait under{" "}
          <em>Add a section</em> to come back), and move any to the <Ui>Right column</Ui> or back, then click <Ui>Done</Ui>. Your
          layout is yours alone and follows you to any device; <Ui>Reset to usual</Ui> undoes it.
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
        On a record's page, each section has its own <Ui>Edit</Ui>. On its details (an order's <em>Details</em>, <em>Task details</em> and so on) it opens a window over the page; on a
        list such as <em>Contacts</em> or an order's <em>Items</em> it opens the list for changes, and <Ui>Done</Ui> closes it.
      </p>
      <p className="guide-tip">
        <strong>The database has the last word.</strong> Who sees what, and how statuses may change, is enforced by the database
        itself, not just by the screens. If something is refused, the message says why.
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
        Each has a number, such as #21: search the list for it, or click <Ui>Copy link</Ui> on the report to share it with another
        admin or the person who sent it.
        A report starts with whose turn it is. On it you see where they were, the app&apos;s version, their browser and screen, and the app errors logged for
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
