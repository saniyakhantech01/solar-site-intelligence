import { defineConfig } from "vite";
import tailwind from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwind()],
  server:
    mode === "development"
      ? { proxy: { "/api": "http://127.0.0.1:8000" } }
      : {},
}));
