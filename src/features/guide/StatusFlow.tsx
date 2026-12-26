import { Fragment } from "react";
import { OrderBadge } from "../../components/ui";
import { ORDER_STEPS } from "../../lib/statusFlow";
import type { Audience } from "./guideText";

// How an order moves: each step with who sets it and what's added to the order there, drawn with the real badges and
// colors. A club sees its own three steps.

type Who = "Club or MARGEN" | "MARGEN" | "Factory" | "Factory, then MARGEN";
const STEPS: Record<string, { who: Who; does: string; adds: string }> = {
  new: { who: "Club or MARGEN", does: "Places the order", adds: "Organization, items and sizes, add-ons, needed by and race, delivery details" },
  sent_to_factory: { who: "MARGEN", does: "Sends the complete order", adds: "The factory, and the artwork files" },
  factory_accepted: { who: "Factory, then MARGEN", does: "The factory adds its job sheet or PI, and MARGEN approves it", adds: "The job sheet or PI, the factory's order ID, the estimated shipping date" },
  artwork_approved: { who: "Factory, then MARGEN", does: "The factory adds its artwork, and MARGEN approves it", adds: "The factory's artwork files" },
  in_production: { who: "Factory", does: "Starts making it", adds: "Notes, and any new shipping date" },
  shipped: { who: "Factory", does: "Ships it", adds: "Actual shipping date, shipping method and tracker" },
};
// The same steps told to a factory user.
const FACTORY_WORDS: Record<string, { does?: string; adds?: string }> = {
  factory_accepted: { does: "You add your job sheet or PI, and MARGEN approves it", adds: "Your job sheet or PI, your own order ID, the estimated shipping date" },
  artwork_approved: { does: "You add your artwork, and MARGEN approves it", adds: "Your artwork files" },
  in_production: { does: "Start making it" },
  shipped: { does: "Ship it" },
};
const CLUB_STEPS: Record<string, { does: string }> = {
  new: { does: "MARGEN has your order and checks it." },
  in_production: { does: "The factory has your order and makes it. You see when it should ship." },
  shipped: { does: "It's on its way. You get an email, with the tracker." },
};

const Arrow = () => (
  <li className="status-flow-arrow" aria-hidden="true">
    ↓
  </li>
);

export function StatusFlow({ audience }: { audience: Audience }) {
  const club = audience === "club";
  const steps = club ? Object.keys(CLUB_STEPS) : ORDER_STEPS;
  const name = (who: Who) => (audience === "factory" ? who.replace("Factory", "You") : who);
  return (
    <figure className="status-flow">
      <ol className="status-flow-steps">
        {steps.map((status, i) => {
          const step = { ...STEPS[status], ...(audience === "factory" ? FACTORY_WORDS[status] : {}) };
          return (
            <Fragment key={status}>
              {i > 0 && <Arrow />}
              <li className={`status-flow-step${club ? " plain" : step.who.startsWith("Factory") ? " by-factory" : ""}`}>
                <span className="status-flow-badge">
                  <OrderBadge status={status} club={club} />
                </span>
                {club ? (
                  <span>{CLUB_STEPS[status].does}</span>
                ) : (
                  <>
                    <span className="status-flow-who">
                      <strong>{name(step.who)}</strong>
                      <span className="small">{step.does}</span>
                    </span>
                    <span className="small">
                      <span className="muted">Added: </span>
                      {step.adds}
                    </span>
                  </>
                )}
              </li>
            </Fragment>
          );
        })}
      </ol>
      <figcaption className="muted small">
        <OrderBadge status="cancelled" club={club} /> MARGEN can cancel an order at any step before Shipped.
        {!club && " MARGEN can also do the factory's steps, for a factory that doesn't use the Dashboard, but nobody can skip an approval."}
      </figcaption>
    </figure>
  );
}
