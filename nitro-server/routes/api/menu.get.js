import { defineHandler } from "nitro";
import menuData from "../../../server/data/menu.json" with { type: "json" };

export default defineHandler(() => {
  const { settings, menuDays } = menuData;

  return {
    settings: {
      restaurantName: settings.restaurantName,
      location: settings.location,
      pickupWindow: settings.pickupWindow,
      whatsAppNumber: settings.whatsAppNumber,
    },
    menuDays,
  };
});
