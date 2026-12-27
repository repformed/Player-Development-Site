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
        handler(html) {
          // The static landing screen has its own inline styles. Start fetching
          // the app CSS immediately, but let the landing screen paint first.
          // A normal stylesheet link keeps the no-script path working.
          if (!html.includes('class="startup-fallback"') || !html.includes("</body>"))
            return html;
          const sheets = html.match(/<link rel="stylesheet" crossorigin href="[^"]+\.css">/g);
          if (sheets?.length !== 1) return html;
          const sheet = sheets[0];
          return html
            .replace(sheet, sheet.replace('rel="stylesheet"', 'rel="preload" as="style"'))
            .replace("</body>", sheet + "\n  </body>");
        },
      },
    },
    appShell(),
  ],
  test: { include: ["src/**/*.test.ts"] },
});
