import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { type Plugin, defineConfig, loadEnv } from "vite";

/** Fichiers d'emplacements des pions que la page ?ancres peut réécrire. */
const ANCHOR_FILES = {
  manuels: "src/ui/anchorOverrides.json",
  pres: "src/ui/fieldAnchors.json",
} as const;

type Anchors = Record<string, Record<string, [number, number]>>;

function valid(data: unknown): data is Anchors {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  return Object.values(data).every(
    (zones) =>
      zones && typeof zones === "object" && !Array.isArray(zones) &&
      Object.entries(zones).every(
        ([k, p]) => /^\d+$/.test(k) && Array.isArray(p) && p.length === 2 &&
          p.every((n) => Number.isInteger(n) && n >= 0 && n <= 100),
      ),
  );
}

/** Une tuile par ligne, comme les fichiers écrits à la main. */
const format = (data: Anchors) =>
  "{\n" +
  Object.entries(data)
    .map(([id, zones]) => `  ${JSON.stringify(id)}: ${JSON.stringify(zones).replace(/,/g, ", ").replace(/:/g, ": ")}`)
    .join(",\n") +
  "\n}\n";

/** En développement seulement : POST /__ancres/<manuels|pres> enregistre les emplacements. */
function anchorsEditor(): Plugin {
  return {
      name: "ancres-editeur",
      apply: "serve",
      configureServer(server) {
        server.middlewares.use("/__ancres", (req, res) => {
          const file = ANCHOR_FILES[(req.url ?? "").replace(/^\//, "") as keyof typeof ANCHOR_FILES];
          if (req.method !== "POST" || !file) {
            res.statusCode = 404;
            return res.end();
          }
          let body = "";
          req.on("data", (c) => (body += c));
          req.on("end", () => {
            try {
              const data: unknown = JSON.parse(body);
              if (!valid(data)) throw new Error("format invalide");
              writeFileSync(resolve(server.config.root, file), format(data));
              res.end("ok");
            } catch (e) {
              res.statusCode = 400;
              res.end(String(e));
            }
          });
        });
      },
    };
  }

  export default defineConfig(({ mode }) => {
  // Adresse du jeu pour les liens du site vitrine (%VITE_APP_URL% dans index.html) :
  // /jouer/ par défaut, sur le même site ; https://app.aiguesmortes.fr/ en production.
  process.env.VITE_APP_URL ||= loadEnv(mode, process.cwd(), "VITE_").VITE_APP_URL || "/jouer/";
  return {
    plugins: [react(), anchorsEditor()],
    server: { port: 5173, host: "127.0.0.1" },
    // Deux pages : le site vitrine à la racine, le jeu sous /jouer/.
    build: {
      // La 3D (three + react-three-fiber, ~820 Ko) est un morceau à part, chargé seulement en partie.
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        input: {
          vitrine: fileURLToPath(new URL("index.html", import.meta.url)),
          jeu: fileURLToPath(new URL("jouer/index.html", import.meta.url)),
        },
      },
    },
  };
});
