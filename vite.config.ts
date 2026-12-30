import { defineConfig } from "vite";

export default defineConfig({
  // The scenes folder is served as it is, so a room is at /<scene>/rooms/<room>.glb.
  publicDir: "scenes",
  server: { port: 5180, strictPort: true },
  build: { rolldownOptions: { input: ["index.html", "players.html"] } },
});
