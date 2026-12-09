import type { GameId } from "@shared/ipc";
import { loadPacks } from "@shared/packs";
import { readConfig } from "../config";
import { findSteamRoot } from "../steam/library";
import { gameLibraries, resolveGameInstall } from "../steam/installs";
import { getGameSettings } from "./service";

/** Settings need one live installation, not a full artwork/extraction state rebuild. */
export async function getInstalledGameSettings(gameId: GameId, accountId?: string) {
  const config = await readConfig();
  const steamRoot = await findSteamRoot(config.steamPath);
  const pack = loadPacks().find(pack => pack.id === gameId);
  const install = pack ? await resolveGameInstall(pack, config, await gameLibraries(config, steamRoot)) : null;
  if (!install || install.launchOnly) throw new Error("This game is not installed.");
  return getGameSettings(gameId, install.installDir, accountId, steamRoot ?? undefined);
}
