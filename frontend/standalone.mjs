import { build } from "vite";
import fs from "node:fs";
const { output } = await build({
  base: "./",
  define: { "import.meta.env.VITE_API_URL": "undefined" },
  build: {
    write: false,
    assetsInlineLimit: 500000,
    cssCodeSplit: false,
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
const js = output.find((x) => x.type === "chunk").code;
const css = output.find((x) => x.fileName.endsWith(".css")).source;
const fixtures = Object.fromEntries(
  fs
    .readdirSync("public")
    .filter((k) => k.endsWith(".json"))
    .map((k) => ["/" + k, JSON.parse(fs.readFileSync("public/" + k))]),
);
const image =
  "data:image/svg+xml;base64," +
  fs.readFileSync("public/array.svg").toString("base64");
const html = fs
  .readFileSync("index.html", "utf8")
  .replace(
    "</head>",
    () => "<style>" + css.replaceAll("../array.svg", image) + "</style></head>",
  )
  .replace(
    /<script.*?<\/script>/,
    () =>
      "<script>globalThis.fixtures=" +
      JSON.stringify(fixtures) +
      '</script><script type="module">' +
      js.replaceAll("</script", "<\\/script") +
      "</script>",
  );
fs.writeFileSync("../SolarSite.html", html);
