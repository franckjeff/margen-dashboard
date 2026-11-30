import { useEffect } from "react";
import { useLocation } from "react-router";
import { PAGES } from "../../lib/constants";

// The last page someone was on before opening Bug reports, so a new report can say where the problem was.
let lastPage: string | null = null;

// Where a page is, as the menu names it, e.g. "New (#/customs/1b2c…)".
export function describePage(pathname: string) {
  const name = pathname.split("/")[1];
  const page = PAGES.find((p) => p.name === name);
  return page ? `${page.group ? `${page.group} › ` : ""}${page.label} (#${pathname})` : `#${pathname}`;
}

// Called by the menu's layout on every page.
export function useRememberPage() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!pathname.startsWith("/bugs")) lastPage = describePage(pathname);
  }, [pathname]);
}

export const rememberedPage = () => lastPage;
