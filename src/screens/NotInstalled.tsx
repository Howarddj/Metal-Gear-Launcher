import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { GameState, ScanProgress } from "@shared/ipc";
import type { Action } from "../input/navigationReducer";
import type { InputKind } from "../input/useNavigation";
import { playMenuSound } from "../audio/menuSounds";
import { ControlHint } from "./FooterHints";
import neutralWordmark from "../assets/neutral-wordmark.png";
import "./notInstalled.css";

type Props = {
  game: GameState;
  installedCount: number;
  actionRef: RefObject<((action: Action) => void) | null>;
  lastInputKind: InputKind;
  onGameSelection: () => void;
  onInstall: () => void;
  onLocateSteam: () => void;
  onQuit: () => void;
  // Game locations: start a launch-only copy, choose/forget the game's .exe, scan folders.
  onLaunch: () => void;
  onChooseExe: () => void;
  onClearExe: () => void;
  onScan: () => void;
  onCancelScan: () => void;
  scanning: ScanProgress | null;
  notice: string;
};

export default function NotInstalled({ game, installedCount, actionRef, lastInputKind, onGameSelection, onInstall, onLocateSteam, onQuit,
  onLaunch, onChooseExe, onClearExe, onScan, onCancelScan, scanning, notice }: Props) {
  const empty = installedCount === 0;
  const ready = game.installed && game.launchOnly;
  const [selected, setSelected] = useState(0);
  const selection = useRef(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const rows = [
    ...(ready ? [{ label: "Launch Game", activate: onLaunch }] : []),
    { label: "Game Selection", activate: onGameSelection },
    scanning ? { label: "Cancel Scan", activate: onCancelScan } : { label: "Scan for Games", activate: onScan },
    { label: "Choose Game .exe", activate: onChooseExe },
    ...(game.exePath ? [{ label: "Forget Chosen .exe", activate: onClearExe }] : []),
    ...(ready ? [] : [empty ? { label: "Choose Steam folder", activate: onLocateSteam } : { label: "Install on Steam", activate: onInstall }]),
    { label: "Quit Launcher", activate: onQuit },
  ];
  const current = Math.min(selected, rows.length - 1);
  // Launch-only copies show their Steam store box art; the neutral wordmark is the fallback.
  const [coverFailed, setCoverFailed] = useState<string | null>(null);
  const cover = ready && game.storeArt?.cover && coverFailed !== game.storeArt.cover ? game.storeArt.cover : undefined;
  function focus(index: number) {
    if (index === selection.current) return;
    selection.current = index;
    void playMenuSound("navigate");
    setSelected(index);
  }
  useLayoutEffect(() => {
    actionRef.current = action => {
      if (action === "up" || action === "down") {
        const index = (current + (action === "up" ? rows.length - 1 : 1)) % rows.length;
        focus(index);
        buttons.current[index]?.focus();
      } else if (action === "confirm") rows[current]?.activate();
      else if (action === "menu" || action === "back") onGameSelection();
    };
    return () => { actionRef.current = null; };
  });

  return <main className="uninstalled-screen" data-testid="not-installed-screen" aria-labelledby="uninstalled-title">
    <header className="uninstalled-header">METAL GEAR LAUNCHER</header>
    <div className="uninstalled-layout">
      <div className={`uninstalled-brand${cover ? " has-cover" : ""}`}>
        {cover
          ? <img className="uninstalled-cover" src={cover} alt={`${game.pack.title} cover art`} draggable={false}
              onError={() => setCoverFailed(cover)} />
          : <img src={neutralWordmark} width={2172} height={724} alt="Metal Gear Solid" draggable={false} />}
      </div>
      <section className="uninstalled-content">
        <h1 id="uninstalled-title">{empty ? "No games installed" : game.pack.shortTitle}</h1>
        {!empty && <p className="uninstalled-game-title">{game.pack.title}</p>}
        {!empty && <p className="uninstalled-status">{ready ? "Ready to launch" : "Not installed"}</p>}
        <p className="uninstalled-description">{ready
          ? "This copy isn't the Master Collection release, so it launches from its own executable. Its artwork comes from the game's Steam store page."
          : empty
            ? "Install a supported Metal Gear game through Steam, choose your Steam folder, or scan a folder for games you already have. You can also choose a game's .exe yourself."
            : "This game wasn't found. Scan a folder for it, choose its .exe yourself, or install it through Steam."}</p>
        {game.exePath && <p className="uninstalled-location" title={game.exePath}>{game.exePath}</p>}
        {(scanning || notice) && <p className="uninstalled-notice" role="status">{scanning
          ? `Searching… ${scanning.folders} folders${scanning.current ? ` — ${scanning.current}` : ""}`
          : notice}</p>}
        <nav className="uninstalled-actions" aria-label="Library actions">
          {rows.map((row, index) => <button type="button" key={row.label}
            ref={node => { buttons.current[index] = node; }}
            aria-current={current === index ? "true" : undefined}
            onFocus={() => focus(index)} onMouseEnter={() => focus(index)} onClick={row.activate}>{row.label}</button>)}
        </nav>
      </section>
    </div>
    <footer className="uninstalled-footer">
      <ControlHint lastInputKind={lastInputKind} keyboard={["↑", "↓"]} gamepad="L" label="Move cursor" />
      <ControlHint lastInputKind={lastInputKind} keyboard="Enter" gamepad="A" label="Confirm" />
      <ControlHint lastInputKind={lastInputKind} keyboard="Tab" gamepad="B" label="Game Selection" />
    </footer>
  </main>;
}
