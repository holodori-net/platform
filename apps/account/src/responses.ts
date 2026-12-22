/** The bodies the website builds against. Times are ISO 8601 in UTC. */

export interface MeResponse {
  /** Null when nobody is signed in: every page asks. */
  user: null | {
    defaultProfile: null | {
      level: number;
      linkId: string;
      name: string;
      oshiId: null | string;
    };
    displayName: string;
    email: string;
    gameProfiles: { count: number; limit: number };
    id: string;
    loginMethods: { connectedAt: string; email: string; provider: string }[];
    unreadNotifications: number;
  };
}

/** A linked game account with its newest data. */
export interface GameProfile {
  isDefault: boolean;
  level: number;
  linkId: string;
  name: string;
  oshiId: null | string;
  playerId: string;
  /** Older than six hours and waiting for a background update. */
  refreshing: boolean;
  /** When syncing by hand works again; null while it works. */
  syncAvailableAt: null | string;
  syncedAt: string;
  /** The last try to update it failed; the data is older. */
  syncFailed: boolean;
}

/** A link that waits for its code to appear in the in-game status. */
export interface PendingBinding {
  code: string;
  expiresAt: string;
  level: number;
  name: string;
  oshiId: null | string;
  playerId: string;
}

export interface GameProfilesResponse {
  gameAvailable: boolean;
  limit: number;
  pending: PendingBinding[];
  /** The default one first, then in the order they were linked. */
  profiles: GameProfile[];
}

export interface LookupResponse {
  boundTo: 'other' | 'self' | null;
  player: {
    level: number;
    name: string;
    oshiId: null | string;
    playerId: string;
    status: string;
  };
}

export interface ProfileResponse {
  profile: GameProfile;
}

export interface DefaultResponse {
  defaultLinkId: null | string;
}

export interface NotificationsResponse {
  nextCursor: null | string;
  notifications: {
    createdAt: string;
    data: { name: string; playerId: string };
    id: string;
    /** Before this call, which marks the returned ones as read. */
    read: boolean;
    /** The player is linked to this account again. */
    rebound: boolean;
    type: 'game_profile_moved';
  }[];
}
