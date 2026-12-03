import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";

export default defineConfig(({ command }) => ({
  plugins: [
    react(),
    ...(command === "build" ? [nitro({ preset: "vercel", serverDir: "./nitro-server" })] : []),
  ],
  server: {
    host: true,
    port: 4173,
    allowedHosts: ["sb-7js8q1dde8yd.vercel.run", "sb-6ibf4o9g3gkp.vercel.run", "sb-4sv4023kcp2t.vercel.run", "sb-6go4d5btpvez.vercel.run", "sb-68aa1zv6k389.vercel.run", "sb-1rkfkgtc9d1a.vercel.run"],
    proxy: {
      "/api": "http://localhost:8787",
      "/uploads": "http://localhost:8787",
    },
  },
}));
