import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { appShell } from "./build/pwa";
export default defineConfig({
  plugins: [
    react(),
    {
      name: "repformed-startup-styles",
      apply: "build",
      transformIndexHtml: {
        order: "post",
        handler(html, ctx) {
          // The static landing screen has its own inline styles. Start fetching
          // the app CSS immediately, but let the landing screen paint first.
          // A normal stylesheet link keeps the no-script path working.
          if (!html.includes('class="startup-fallback"') || !html.includes("</body>"))
            return html;
          const sheets = html.match(/<link rel="stylesheet" crossorigin href="[^"]+\.css">/g);
          if (sheets?.length !== 1) return html;
          const sheet = sheets[0];
          // On direct public links, start the matching screen and its fonts
          // in parallel with the entry script. Leave the homepage alone.
          const assets = Object.keys(ctx.bundle ?? {}).filter(name =>
            /^assets\/(Membership-|FamilyDemo-|FamilyTraining-|VideoReview-|dm-sans-latin-|barlow-condensed-latin-)[\w-]+\.(js|woff2)$/.test(name)
          );
          const hints = `<script>
            if (location.hash === "#membership" || location.hash === "#demo") {
              for (const file of ${JSON.stringify(assets)}) {
                const font = file.endsWith(".woff2");
                if (!font && file.startsWith("assets/Membership-") !== (location.hash === "#membership")) continue;
                const link = document.createElement("link");
                link.rel = font ? "preload" : "modulepreload";
                if (font) link.as = "font";
                link.crossOrigin = "anonymous";
                link.href = "./" + file;
                document.head.append(link);
              }
            }
          </script>`;
          return html
            .replace("</head>", hints + "</head>")
            .replace(sheet, sheet.replace('rel="stylesheet"', 'rel="preload" as="style"'))
            .replace("</body>", sheet + "\n  </body>");
        },
      },
    },
    appShell(),
  ],
  test: { include: ["src/**/*.test.ts"] },
});
