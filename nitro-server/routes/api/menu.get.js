import { defineHandler } from "nitro";
import menuData from "../../../server/data/menu.json" with { type: "json" };
import { getStoredMenu } from "../../../server/menu-store.js";

export default defineHandler(async () => {
  const { settings, menuDays } = await getStoredMenu(menuData);

  return {
    settings: {
      restaurantName: settings.restaurantName,
      location: settings.location,
      pickupWindow: settings.pickupWindow,
      whatsAppNumber: settings.whatsAppNumber,
      banners: settings.banners,
    },
    menuDays,
  };
});
