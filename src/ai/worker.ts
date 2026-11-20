/// <reference lib="webworker" />
/** Web Worker : l'IA réfléchit ici pour ne pas bloquer l'interface. */
import type { GameState } from "../engine";
import { type AiLevel, type Turn, chooseTurn } from "./index";

export interface AiRequest {
  id: number;
  state: GameState;
  level: AiLevel;
}
export interface AiResponse {
  id: number;
  turn?: Turn;
  error?: string;
}

self.onmessage = (e: MessageEvent<AiRequest>) => {
  const { id, state, level } = e.data;
  try {
    const turn = chooseTurn(state, level);
    (self as DedicatedWorkerGlobalScope).postMessage({ id, turn } satisfies AiResponse);
  } catch (err) {
    (self as DedicatedWorkerGlobalScope).postMessage({ id, error: (err as Error).message } satisfies AiResponse);
  }
};
