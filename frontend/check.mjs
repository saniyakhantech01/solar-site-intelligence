import { build } from "vite";
await build({
  build: { ssr: "tests/render.tsx", outDir: ".checks", copyPublicDir: false },
});
await import("./.checks/render.js");
