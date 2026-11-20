import { useState } from "react";
import { AnchorsDebug } from "./AnchorsDebug";
import { Game } from "./Game";
import { Home } from "./Home";
import { type SavedGame, type Seat, loadGame, storeGame } from "./save";
import { Setup } from "./Setup";

export function App() {
  return new URLSearchParams(location.search).has("ancres") ? <AnchorsDebug /> : <Main />;
}

type Screen = "home" | "setup" | "game";

const newSeed = () => Math.floor(Math.random() * 2 ** 31);

function Main() {
  const [saved, setSaved] = useState<SavedGame | null>(() => loadGame());
  const [screen, setScreen] = useState<Screen>("home");

  const start = (names: string[], seats: Seat[], colors: number[] | undefined) => {
    const g: SavedGame = { version: 1, names, seats, colors, seed: newSeed(), actions: [] };
    storeGame(g);
    setSaved(g);
    setScreen("game");
  };

  if (screen === "setup") return <Setup onStart={start} onBack={() => setScreen("home")} />;
  if (screen === "game" && saved) {
    return (
      <Game
        key={saved.seed}
        saved={saved}
        // La partie est enregistrée à chaque coup : on la retrouve dans l'accueil.
        onHome={() => { setSaved(loadGame()); setScreen("home"); }}
        onReplay={() => start(saved.names, saved.seats ?? saved.names.map(() => "human"), saved.colors)}
        onNew={() => setScreen("setup")}
      />
    );
  }
  return <Home saved={saved} onResume={() => setScreen("game")} onNew={() => setScreen("setup")} />;
}
