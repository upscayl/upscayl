import { defineConfig } from "electron-vite";
import react from "@vitejs/plugin-react";
import { resolve } from "path";
import { devtools } from "@tanstack/devtools-vite";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  main: {
    resolve: {
      alias: {
        "@electron": resolve(__dirname, "./electron"),
        "@common": resolve(__dirname, "./common"),
      },
    },
    build: {
      outDir: "out/main",
      minify: true,
      // Firestore cannot connect if protobufjs is in the bundle.
      externalizeDeps: { include: ["protobufjs"] },
      rollupOptions: {
        input: {
          index: resolve(__dirname, "./electron/index.ts"),
        },
      },
    },
  },
  preload: {
    resolve: {
      alias: {
        "@electron": resolve(__dirname, "./electron"),
        "@common": resolve(__dirname, "./common"),
      },
    },
    build: {
      outDir: "out/preload",
      minify: true,
      rollupOptions: {
        input: {
          index: resolve(__dirname, "./electron/preload.ts"),
        },
      },
    },
  },
  renderer: {
    root: resolve(__dirname, "./renderer"),
    plugins: [
      react(),
      devtools({
        injectSource: {
          enabled: true,
          ignore: {
            files: ["node_modules", /.*\.test\.(js|ts|jsx|tsx)$/],
            components: ["InternalComponent", /.*Provider$/],
          },
        },
        logging: true,
        enhancedLogs: {
          enabled: true,
        },
      }),
      tailwindcss(),
    ],
    resolve: {
      alias: {
        "@": resolve(__dirname, "./renderer"),
        "@common": resolve(__dirname, "./common"),
        "@components": resolve(__dirname, "./renderer/components"),
        "@lib/utils": resolve(__dirname, "./renderer/lib/utils"),
      },
    },
    build: {
      outDir: resolve(__dirname, "./out/renderer"),
      minify: true,
      rollupOptions: {
        input: {
          index: resolve(__dirname, "./renderer/index.html"),
        },
      },
    },
  },
});
