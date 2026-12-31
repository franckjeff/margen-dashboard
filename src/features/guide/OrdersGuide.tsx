import { Link } from "react-router";
import { OrderBadge } from "../../components/ui";
import { ORDER_LISTS, type OrderList, PAGES, orderListOf } from "../../lib/constants";
import { Ui } from "./GuideUi";
import { StatusFlow } from "./StatusFlow";
import { type Audience, ORDER_STATUS_MEANINGS } from "./guideText";

// The factory and club guides on orders: the lists, an order's page, the statuses and placing one.

// What each order page holds, in plain words.
const LIST_DESCRIPTIONS: Record<OrderList | "archived-orders", string> = {
  customs: "Orders MARGEN has received and is checking.",
  "production-orders": "Orders with a factory, until they ship.",
  "shipped-orders": "Orders on their way or delivered.",
  "archived-orders": "Orders that won't go ahead, and shipped orders MARGEN has archived.",
};

const pageLabel = (name: string) => PAGES.find((p) => p.name === name)?.label;

export function OrdersSection({ factory }: { factory: boolean }) {
  return (
    <>
      <p>
        {factory ? "The orders assigned to your factory" : "Your organization's orders"} are on {factory ? "three" : "four"} pages under <em>Orders</em>,
        newest first, one for each stage of an order, decided by its status. Click one in the menu, or any count on the
        Dashboard. Each menu entry shows how many orders its page lists.
      </p>
      <div className="table-wrap">
        <table className="static">
          <thead>
            <tr>
              <th>Page</th>
              <th>Statuses on it</th>
              <th>What it holds</th>
            </tr>
          </thead>
          <tbody>
            {[...(Object.keys(ORDER_LISTS) as OrderList[]).filter((l) => !(factory && l === "customs")), "archived-orders" as const].map((list) => (
              <tr key={list}>
                <td className="strong">{pageLabel(list)}</td>
                <td>
                  <span className="guide-badges">
                    {(list === "archived-orders" ? ["cancelled"] : ORDER_LISTS[list]).filter((s) => s in ORDER_STATUS_MEANINGS[factory ? "factory" : "club"]).map((s) => (
                      <OrderBadge key={s} status={s} club={!factory} />
                    ))}
                    {list === "archived-orders" && <span className="muted small">or archived</span>}
                  </span>
                </td>
                <td>{LIST_DESCRIPTIONS[list]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul>
        <li>
          <strong>Search</strong> by order ID{factory ? ", factory order ID" : ""} or status. The list narrows as you type, and
          its count follows.
        </li>
        <li>
          <strong>Columns</strong>: Margen order ID, {factory ? "factory order ID, " : ""}status,
          estimated shipping date and pieces. On a phone each order shows as a card, with these as its lines.
        </li>
        {factory && (
          <>
            <li>
              <strong>Status</strong>: pick the next step from the list in the order's row, or the one before to correct a
              mistake. Accepting and shipping open a window for their details.
            </li>
            <li>
              <strong>Factory order ID</strong>: type your reference for the order in its row. It's saved when you press Enter
              or click elsewhere; Escape puts back the saved one. Each order needs its own.
            </li>
            <li>
              <strong>Est. shipping</strong>: click the date, or the calendar icon when there's none, and pick the day you
              expect to ship in the calendar. It's saved as soon as you pick it. <Ui>Today</Ui> picks today and{" "}
              <Ui>Clear</Ui> removes the date. A date that has passed shows in red until the order ships.
            </li>
            <li>
              A message at the top of the page confirms each change. If something goes wrong, it says so in red and your change
              isn't kept.
            </li>
          </>
        )}
      </ul>

      <h3>Selecting orders and adding up pieces</h3>
      <p>Select orders like rows in a spreadsheet. The selected rows turn green and a bar at the bottom adds up their pieces.</p>
      <div className="table-wrap">
        <table className="static">
          <thead>
            <tr>
              <th>To</th>
              <th>Do this</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="strong">Select one order</td>
              <td>Click its row{factory ? ", anywhere but the Status list or the date" : ""}.</td>
            </tr>
            <tr>
              <td className="strong">Select several in a row</td>
              <td>
                Click the first one and drag down or up, or click the first one, then hold <kbd>Shift</kbd> and click the last.
              </td>
            </tr>
            <tr>
              <td className="strong">Add or remove one</td>
              <td>
                Hold <kbd>Ctrl</kbd> (<kbd>Cmd</kbd> on a Mac) and click it.
              </td>
            </tr>
            <tr>
              <td className="strong">Clear the selection</td>
              <td>
                Click <Ui>Clear</Ui> in the bar, or press <kbd>Esc</kbd>.
              </td>
            </tr>
            <tr>
              <td className="strong">Open an order</td>
              <td>
                Click its <strong>Margen order ID</strong>, or double-click its row.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="muted small">Only orders you can see count: orders hidden by the search drop out of the total.</p>

      <h3>Archived and cancelled orders</h3>
      <p>
        A cancelled order is listed on <Link to="/archived-orders">Archived</Link>, under <em>Orders</em>.
        Once an order has shipped, MARGEN may also archive it; the order then leaves <Ui>Shipped</Ui> and moves there too. Only
        shipped orders are archived, and an archived order's statuses don't change until MARGEN unarchives it. It keeps its status, items and shipping
        details, and you can still open it, search for it and select it the same way. Archived orders don't count as open on
        your Dashboard. Only MARGEN archives orders and brings them back; ask them if you need one back.
      </p>
    </>
  );
}

export function OrderPageSection({ factory }: { factory: boolean }) {
  if (!factory) {
    return (
      <>
        <p>
          Click an order's ID to open its page. Everything on it is read only. The link at the top goes back to the page it's
          listed on, such as <Ui>← New orders</Ui>. An archived order also shows <em>Archived</em> and the date under its ID.
        </p>
        <ul>
          <li>
            <strong>The progress line</strong>: where your order is, from <em>Received</em> to <em>Shipped</em>. Under it are{" "}
            <em>Needed by</em> (the day you need the order in hand), the <em>Race</em> it&apos;s for and its add-ons (e.g. Racer Jerseys: Hi-Vis). Once it
            ships, the shipping details take the place of Needed by.
          </li>
          <li>
            <strong>Delivery</strong>: who receives the order, their phone, the delivery address and any shipping note. MARGEN
            fills them in and the factory ships there. If something has changed, contact MARGEN.
          </li>
          <li>
            <strong>Files</strong>: your order&apos;s designs, under <em>MARGEN Files</em>, once MARGEN adds them. Click the arrow beside a file to save a copy.
          </li>
          <li>
            <strong>Items</strong>: each item, with a small picture of its front when MARGEN has added one, its size, the
            custom name printed on it if any, and its quantity, and the total number of pieces. If something looks wrong, contact
            MARGEN.
          </li>
          <li>
            <strong>Order amount</strong>: what your order costs, style by style, with the extras, before shipping, any discount
            MARGEN gives you, and the shipping cost and total once MARGEN adds it.
          </li>
        </ul>
        <ShippingFieldsTable factory={false} />
      </>
    );
  }
  return (
    <>
      <p>
        Click an order's ID to open its page. It has everything your factory needs to produce and ship it. The link at{" "}
        the top goes back to the page it's listed on, such as <Ui>← In production</Ui>. An archived order also shows{" "}
        <em>Archived</em> and the date under its ID.
      </p>
      <ul>
        <li>
          <strong>Status</strong>, at the top right: the main button does your next step (<Ui>Add job sheet</Ui> or <Ui>Add PI</Ui>,{" "}
          <Ui>Add artwork</Ui>, <Ui>Start production</Ui>, <Ui>Mark shipped</Ui>), and the menu beside it goes back one to correct a mistake.
        </li>
        <li>
          <strong>The progress line</strong>: where the order is, and what it&apos;s waiting for. Under it are when the club needs it, your order ID, the
          race it&apos;s for and the add-ons.
        </li>
        <li>
          <strong>Delivery</strong>: where to ship the order: the recipient, their phone, the delivery address and any shipping
          note. MARGEN fills them in; they're read only. If something is missing or looks wrong, contact MARGEN before shipping.
        </li>
        <li>
          <strong>Files</strong>: <em>MARGEN Files</em>, the designs from MARGEN to download, and <em>Factory Files</em>, yours: your job sheet or PI, your artwork, and any
          others. Add them with <Ui>choose files</Ui>, or by dropping them on <em>Factory Files</em> (several at once is fine). MARGEN
          approves your job sheet or PI first, then your artwork: only then can you start production. Files can be large; keep
          the page open until they&apos;re added.
        </li>
        <li>
          <strong>Shipping</strong>: give the date you expect the order to leave, then click <Ui>Save changes</Ui>. <Ui>Mark shipped</Ui> asks for the shipping
          date, the shipping method and the tracker, which you can correct here afterwards.
        </li>
        <li>
          <strong>Items</strong>: each item, with a small picture of its front when there is one, its size and quantity,
          and the total number of pieces. A line with a{" "}
          <em>Custom name</em> is printed with that name on each of its pieces. This list is read only. If something looks
          wrong, contact MARGEN.
        </li>
      </ul>
      <ShippingFieldsTable factory />
    </>
  );
}

function ShippingFieldsTable({ factory }: { factory: boolean }) {
  const rows: [string, string][] = factory
    ? [
        ["Estimated shipping date", "The date you expect the order to leave the factory. Set it as soon as you know it and update it if it moves."],
        ["Actual shipping date", "The date the order actually left the factory."],
        ["Shipping method", "The carrier or way of shipping, for example DHL Express or sea freight."],
        ["Tracker", "The tracking number, or better, the full tracking link (starting with https://). A link becomes clickable for MARGEN and the club."],
      ]
    : [
        ["Estimated shipping date", "When the factory expects the order to leave. It can move while the order is being made."],
        ["Actual shipping date", "The date the order left the factory."],
        ["Shipping method", "The carrier or way of shipping, for example DHL Express or sea freight."],
        ["Tracker", "The tracking number, or a link you can click to follow the delivery on the carrier's site."],
      ];
  return (
    <>
      <h3>The shipping details</h3>
      <div className="table-wrap">
        <table className="static">
          <thead>
            <tr>
              <th>Field</th>
              <th>{factory ? "What to enter" : "What it tells you"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([field, text]) => (
              <tr key={field}>
                <td className="strong guide-nowrap">{field}</td>
                <td>{text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!factory && <p className="muted small">A field shows a dash until the factory fills it in.</p>}
    </>
  );
}

export function StatusesSection({ audience }: { audience: Audience }) {
  const factory = audience === "factory";
  return (
    <>
      <h3>How an order moves</h3>
      <p>
        {factory
          ? "MARGEN sends you the order, then approves your job sheet or PI, and your artwork; the other steps are yours. An order moves one step at a time, and nobody can skip one."
          : "Your order goes through three steps. MARGEN and its factory move it along, and you see it here straight away."}
      </p>
      <StatusFlow audience={audience} />
      {factory && (
        <>
          <h3>Your steps</h3>
          <ul>
            <li>
              <Ui>Add job sheet</Ui> or <Ui>Add PI</Ui>: once you&apos;ve checked the items and sizes. Drop the file on the window, or choose it. It says you agree to make
              the order. Give your own order ID and the date you expect to ship, now or later. MARGEN approves it.
            </li>
            <li>
              <Ui>Add artwork</Ui>: once the order says <em>Accepted</em>, with all your artwork files together; you can drop them on the window. MARGEN approves them
              too.
            </li>
            <li>
              <Ui>Start production</Ui>: once the order says <em>Artwork approved</em>.
            </li>
            <li>
              <Ui>Mark shipped</Ui>: with the shipping method and the tracker.
            </li>
          </ul>
          <p>
            There&apos;s nothing to update for printing or sewing: add a note on the order if MARGEN should know something, and
            keep the estimated shipping date current.
          </p>
        </>
      )}

      <h3>What each status means</h3>
      <div className="table-wrap">
        <table className="static">
          <thead>
            <tr>
              <th>Status</th>
              <th>What it means for you</th>
              <th>Listed on</th>
            </tr>
          </thead>
          <tbody>
            {Object.keys(ORDER_STATUS_MEANINGS[audience]).map((s) => (
              <tr key={s}>
                <td>
                  <OrderBadge status={s} club={!factory} />
                </td>
                <td>{ORDER_STATUS_MEANINGS[audience][s]}</td>
                <td className="guide-nowrap">{pageLabel(orderListOf({ order_status: s, archived_at: null }))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function NewOrderSection() {
  return (
    <>
      <p>
        To order more, click <Link to="/order">Submit an order</Link> on your Dashboard. Only signed-in clubs can send orders, so
        anyone at your organization who orders needs their own club account; ask MARGEN for one.
      </p>
      <ol className="guide-steps">
        <li>Check your organization, name and email, which are filled in for you, and add a phone number if you like.</li>
        <li>
          Under <em>When you need it</em>, give the day you need the order in hand. If it&apos;s for a race, type its name in <em>Race</em> and
          choose it. Not in the list? Click <Ui>Add a new event</Ui> and give its name, dates and place: MARGEN checks it, and
          plans the order around the race.
        </li>
        <li>
          Choose a style, then the item. Its gender (Men, Women, Junior or Unisex), size and quantity then show, when there's a choice: hats are One Size. Click <Ui>Add item</Ui>. To print a name on a jersey, type it as the <em>Custom name</em>: each name
          gets its own line, so add one line per name. Ordering a lot? Click <Ui>Download the order template</Ui>: it has a sheet per style (Racer Jerseys, Hats…), with pictures of the
          items. Type the quantities beside each size, and choose <em>Yes</em> for the add-ons you want. To print names, write them in the cell beside the quantity, each with how many of
          it: <em>KAMAKA (2), WEZA (1), (1 no name)</em>. They must add up to the quantity. Its <em>Start here</em> sheet explains it and adds up your order. Save the file, then upload it.
        </li>
        <li>
          A style&apos;s add-ons show under the items as soon as you choose it, such as Hi-Vis or Heavyweight for Racer Jerseys: a
          ticked one is added to every piece of that style. The price updates below as you go. The
          price per piece depends on the number of pieces in the whole order, and a personalized name adds to each piece that has one. Shipping is added later, once it's known. Prices are in your
          organization&apos;s currency (US or Hong Kong dollars), shown on <em>My organization</em>.
        </li>
        <li>Add anything MARGEN should know: deadlines, colors, numbers to print…</li>
        <li>
          Click <Ui>Send order</Ui>.
        </li>
      </ol>
      <p>
        MARGEN confirms the order by email. Once they've turned your request into an order, it appears on <Ui>New orders</Ui> as{" "}
        <em>Received</em>.
      </p>
    </>
  );
}
