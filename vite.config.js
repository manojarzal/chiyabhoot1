import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import menuData from "./server/data/menu.json" with { type: "json" };

const menuEndpoint = {
  name: "emit-public-menu-endpoint",
  generateBundle() {
    const { settings, menuDays } = menuData;

    this.emitFile({
      type: "asset",
      fileName: "api/menu",
      source: JSON.stringify({
        settings: {
          restaurantName: settings.restaurantName,
          location: settings.location,
          pickupWindow: settings.pickupWindow,
          whatsAppNumber: settings.whatsAppNumber,
        },
        menuDays,
      }),
    });
  },
};

export default defineConfig({
  plugins: [react(), menuEndpoint],
  server: {
    host: true,
    port: 4173,
    allowedHosts: ["sb-7js8q1dde8yd.vercel.run"],
    proxy: {
      "/api": "http://localhost:8787",
      "/uploads": "http://localhost:8787",
    },
  },
});
