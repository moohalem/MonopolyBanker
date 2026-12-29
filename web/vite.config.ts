import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // In development the Go server runs beside Vite.
  server: { proxy: { "/api": "http://localhost:8080" } },
});
