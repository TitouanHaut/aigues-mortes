/** Côté interface : demande un tour à l'IA, dans un Web Worker (ou sur place si indisponible). */
import type { GameState } from "../engine";
import { type AiLevel, type Turn, chooseTurn } from "./index";
import type { AiRequest, AiResponse } from "./worker";

let worker: Worker | null | undefined;
let nextId = 0;
const waiting = new Map<number, { resolve: (t: Turn) => void; reject: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<AiResponse>) => {
      const w = waiting.get(e.data.id);
      if (!w) return;
      waiting.delete(e.data.id);
      if (e.data.turn) w.resolve(e.data.turn);
      else w.reject(new Error(e.data.error ?? "Erreur de l'IA"));
    };
  } catch {
    worker = null;
  }
  return worker;
}

export function askAi(state: GameState, level: AiLevel): Promise<Turn> {
  const w = getWorker();
  if (!w) return new Promise((resolve) => setTimeout(() => resolve(chooseTurn(state, level)), 0));
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    w.postMessage({ id, state, level } satisfies AiRequest);
  });
}
