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
    allowedHosts: ["sb-7js8q1dde8yd.vercel.run"],
    proxy: {
      "/api": "http://localhost:8787",
      "/uploads": "http://localhost:8787",
    },
  },
}));
