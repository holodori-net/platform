import { z } from 'zod';

/**
 * What the game-gateway answers to the other services, under
 * `/internal/v1/players`. Kept here because both sides build against it.
 */

/** A player ID as the game shows it; letters typed in lower case are accepted. */
export const playerIdSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[0-9A-Z]{8}$/);

/** A player as last read from the game. Times are ISO 8601 in UTC. */
export interface GatewayPlayer {
  /** When it was last tried to read the player, successful or not. */
  lastAttemptAt: string;
  level: number;
  name: string;
  /** A member id as in `GET /members`; null when it is not set. */
  oshiId: null | string;
  playerId: string;
  /** The in-game status text (個人狀態). */
  status: string;
  /** When this data was read from the game. */
  syncedAt: string;
}

/** With `full: true`: everything stored about the player. */
export interface GatewayPlayerFull extends GatewayPlayer {
  data: Record<string, unknown>;
  /**
   * One entry per day on which something changed, with the new values; the
   * first one is complete. Null for an entry of a map: it is gone.
   */
  history: { changes: Record<string, unknown>; date: string }[];
}

/** POST /internal/v1/players/lookup: reads one player from the game now. */
export interface PlayerLookupRequest {
  playerId: string;
  /** Tells people apart for the queue, without saying who they are. */
  userKey: string;
}
export interface PlayerLookupResponse {
  player: GatewayPlayer;
}

/** POST /internal/v1/players/batch: stored data only; unknown IDs are left out. */
export interface PlayersBatchRequest {
  full?: boolean;
  playerIds: string[];
}
export interface PlayersBatchResponse<P extends GatewayPlayer = GatewayPlayer> {
  /** False while the game does not answer or is under maintenance. */
  gameAvailable: boolean;
  players: P[];
}

/** POST /internal/v1/players/refresh: these come first in the background updates. */
export interface PlayersRefreshRequest {
  playerIds: string[];
}

/** GET /internal/v1/bound-players of the account service. */
export interface BoundPlayersResponse {
  playerIds: string[];
}
