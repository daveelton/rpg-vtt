import { defineConfig } from "vite";

// The scenes folder is served as it is, so a room is at /<scene>/rooms/<room>.glb.
export default defineConfig({ publicDir: "scenes", server: { port: 5180, strictPort: true } });
