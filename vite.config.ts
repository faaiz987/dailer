import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { emailApiPlugin } from "./server/vite-plugin";

export default defineConfig(({ mode }) => {
  // Empty prefix loads every .env value for the local API only; none are exposed to the browser.
  const env = loadEnv(mode, process.cwd(), "");

  return {
    plugins: [react(), emailApiPlugin(env)],
    server: {
      port: 5173,
    },
  };
});
