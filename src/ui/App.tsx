import { useState } from "react";
import { Game } from "./Game";
import { type SavedGame, loadGame, storeGame } from "./save";
import { Setup } from "./Setup";
import { AnchorsDebug } from "./AnchorsDebug";

export function App() {
  return new URLSearchParams(location.search).has("ancres") ? <AnchorsDebug /> : <Main />;
}

function Main() {
  const [saved, setSaved] = useState<SavedGame | null>(() => loadGame());

  if (!saved) {
    return (
      <Setup
        onStart={(names, seats) => {
          const g: SavedGame = { version: 1, names, seats, seed: Math.floor(Math.random() * 2 ** 31), actions: [] };
          storeGame(g);
          setSaved(g);
        }}
      />
    );
  }
  return (
    <Game
      key={saved.seed}
      saved={saved}
      onQuit={() => {
        storeGame(null);
        setSaved(null);
      }}
    />
  );
}
