import type { Plugin } from "vite";
import { createEmailApiHandler } from "./http";

const API_PREFIX = "/api/";

/**
 * Attach the local email API to both `vite` and `vite preview`.
 * Env values come from .env plus the shell environment (loaded in vite.config.ts).
 */
export function emailApiPlugin(env: Record<string, string | undefined>): Plugin {
  const handler = createEmailApiHandler(env);

  const mount = (middlewares: {
    use: (fn: (req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse, next: () => void) => void) => void;
  }) => {
    middlewares.use((req, res, next) => {
      if (!req.url || !req.url.startsWith(API_PREFIX)) {
        next();
        return;
      }
      void handler(req, res);
    });
  };

  return {
    name: "lead-dialer-email-api",
    configureServer(server) {
      mount(server.middlewares);
    },
    configurePreviewServer(server) {
      mount(server.middlewares);
    },
  };
}
