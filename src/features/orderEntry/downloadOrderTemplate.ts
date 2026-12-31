import { downloadStyledWorkbook } from "../../lib/styledWorkbook";
import type { PriceList } from "../prices/pricing";
import { brandedTemplate, type TemplateItem } from "./brandedTemplate";
import type { EntryItem } from "./orderTemplate";
import { templatePictures } from "./templatePictures";

// Makes the order template from the items of the moment and saves it. items: as the order form or an order's Upload
// items window has them. The price list says each item's style, place and name without its gender.
export async function downloadOrderTemplate(items: (Omit<EntryItem, "catalog_item_id"> & { catalog_item_id?: string | null })[], prices: Pick<PriceList, "styles" | "addons" | "items" | "groups">) {
  const wanted = items.map((i): TemplateItem => {
    const catalog = prices.items.find((c) => c.id === i.catalog_item_id);
    return {
      id: i.id,
      item_code: i.item_code,
      name: i.name,
      item_name: catalog?.name ?? i.item_name ?? i.name,
      gender: i.gender ?? "",
      catalog_item_id: i.catalog_item_id ?? i.id,
      style_id: catalog?.style_id ?? prices.groups.find((g) => g.id === i.price_group_id)?.style_id ?? null,
      position: catalog?.position ?? Number.MAX_SAFE_INTEGER,
      image_id: i.image_id,
    };
  });
  const pictures = await templatePictures(wanted.flatMap((i) => (i.image_id ? [i.image_id] : [])));
  await downloadStyledWorkbook("margen-order-template.xlsx", brandedTemplate(wanted, prices.styles, prices.addons, pictures));
}
