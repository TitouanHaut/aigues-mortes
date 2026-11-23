/**
 * Attirer l'attention quand c'est à nous de jouer en ligne et que l'onglet est caché :
 * le titre clignote jusqu'à ce qu'on revienne (ou que l'appel soit levé).
 */
const BASE = "Aigues-Mortes";

/** Fait clignoter le titre tant que la page est cachée. Rend de quoi arrêter. */
export function callAttention(message: string): () => void {
  let on = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  const stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
    document.title = BASE;
  };
  const start = () => {
    if (timer || !document.hidden) return;
    timer = setInterval(() => {
      on = !on;
      document.title = on ? `${message} · ${BASE}` : BASE;
    }, 1000);
    document.title = `${message} · ${BASE}`;
  };
  const onVisibility = () => (document.hidden ? start() : stop());
  document.addEventListener("visibilitychange", onVisibility);
  start();
  return () => {
    document.removeEventListener("visibilitychange", onVisibility);
    stop();
  };
}
