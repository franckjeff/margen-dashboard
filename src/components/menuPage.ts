import { createContext, useContext, useEffect } from "react";

// A page can say which menu item is its own when its address doesn't, e.g. an order's page (#/customs/<id>)
// belongs to the list the order is on. Cleared when the page goes away.
export const MenuPageContext = createContext<(name: string | null) => void>(() => {});

export function useMenuPage(name: string) {
  const set = useContext(MenuPageContext);
  useEffect(() => {
    set(name);
    return () => set(null);
  }, [name, set]);
}
