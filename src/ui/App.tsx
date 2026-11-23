import { useState } from "react";
import type { Extension } from "../engine";
import { AccountDialog, Profile } from "../account/AccountUI";
import { useAccount } from "../account/account";
import { OnlineRoom } from "../online/Lobby";
import { createRoom, normalizeCode, rememberName, rememberSeat } from "../online/net";
import { AnchorsDebug } from "./AnchorsDebug";
import { Game } from "./Game";
import { Home } from "./Home";
import { type SavedGame, type Seat, loadGame, storeGame } from "./save";
import { Setup, type SetupSeat } from "./Setup";

export function App() {
  return new URLSearchParams(location.search).has("ancres") ? <AnchorsDebug /> : <Main />;
}

type Screen = { name: "home" | "setup" | "game" | "online-setup" | "profile" } | { name: "room"; code: string };

const newSeed = () => Math.floor(Math.random() * 2 ** 31);

/** Le salon dans l'adresse (?salon=CODE) : un lien d'invitation, ou une partie en ligne rechargée. */
function codeInUrl(): string | null {
  const c = normalizeCode(new URLSearchParams(location.search).get("salon") ?? "");
  return c.length === 6 ? c : null;
}
function setUrlCode(code: string | null) {
  const url = new URL(location.href);
  if (code) url.searchParams.set("salon", code);
  else url.searchParams.delete("salon");
  history.replaceState(null, "", url);
}

function Main() {
  const account = useAccount();
  return (
    <>
      <Screens />
      {/* Revenu par le lien « mot de passe oublié » : on choisit le nouveau, où que l'on soit. */}
      {account.recovery && <AccountDialog onClose={() => {}} />}
    </>
  );
}

function Screens() {
  const [saved, setSaved] = useState<SavedGame | null>(() => loadGame());
  const [screen, setScreenState] = useState<Screen>(() => {
    const code = codeInUrl();
    return code ? { name: "room", code } : { name: "home" };
  });
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const go = (s: Screen) => {
    setUrlCode(s.name === "room" ? s.code : null);
    setScreenState(s);
  };

  const start = (names: string[], seats: Seat[], colors: number[] | undefined, extensions: Extension[] | undefined) => {
    const g: SavedGame = { version: 1, names, seats, colors, extensions, seed: newSeed(), actions: [] };
    storeGame(g);
    setSaved(g);
    go({ name: "game" });
  };

  const createOnline = async (names: string[], seats: SetupSeat[], colors: number[], extensions: Extension[]) => {
    setCreating(true);
    setOnlineError(null);
    try {
      rememberName(names[0]!);
      const code = await createRoom(seats.map((s, i) => ({
        kind: i === 0 ? "host" : s === "human" ? "friend" : s,
        name: s === "friend" ? `Ami ${i}` : names[i]!,
        color: colors[i]!,
      })), extensions);
      rememberSeat(code, 0);
      go({ name: "room", code });
    } catch (e) {
      setOnlineError((e as Error).message);
    } finally {
      setCreating(false);
    }
  };

  const home = () => { setSaved(loadGame()); go({ name: "home" }); };

  if (screen.name === "profile") return <Profile onBack={home} />;
  if (screen.name === "setup") {
    return <Setup onStart={(n, s, c, e) => start(n, s as Seat[], c, e)} onBack={() => go({ name: "home" })} />;
  }
  if (screen.name === "online-setup") {
    return <Setup key="online" online onStart={createOnline} onBack={() => go({ name: "home" })} error={onlineError} busy={creating} />;
  }
  if (screen.name === "room") {
    return <OnlineRoom key={screen.code} code={screen.code} onHome={home} onNew={() => go({ name: "online-setup" })}
      onOpen={(code) => go({ name: "room", code })} />;
  }
  if (screen.name === "game" && saved) {
    return (
      <Game
        key={saved.seed}
        saved={saved}
        // La partie est enregistrée à chaque coup : on la retrouve dans l'accueil.
        onHome={home}
        onReplay={() => start(saved.names, saved.seats ?? saved.names.map(() => "human"), saved.colors, saved.extensions)}
        onNew={() => go({ name: "setup" })}
      />
    );
  }
  return (
    <Home
      saved={saved}
      onResume={() => go({ name: "game" })}
      onNew={() => go({ name: "setup" })}
      onOnline={() => go({ name: "online-setup" })}
      onJoin={(code) => go({ name: "room", code })}
      onProfile={() => go({ name: "profile" })}
    />
  );
}
