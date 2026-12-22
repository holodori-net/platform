import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
} from 'node:crypto';

/** The keys the service derives from its one secret, each for one purpose. */
export interface Keys {
  /** Decrypts what `seal` made; null for anything altered, expired or foreign. */
  open: (value: string, now: Date) => null | Record<string, unknown>;
  /** Encrypts and authenticates a small object that is valid until `expiresAt`. */
  seal: (data: Record<string, unknown>, expiresAt: Date) => string;
  /**
   * Stands for a person in counters and in calls to the game-gateway. Made
   * from the Google subject, so it survives deleting the account, and so
   * short that several people share it: it does not identify anyone.
   */
  userKey: (subject: string) => string;
}

export function createKeys(secret: string): Keys {
  if (secret.length < 32)
    throw new Error('ACCOUNT_SECRET must have at least 32 characters');
  const derive = (purpose: string) =>
    Buffer.from(
      hkdfSync('sha256', secret, '', `holodori-account:${purpose}`, 32),
    );
  const cookieKey = derive('oauth-cookie');
  const userKey = derive('user-key');
  return {
    open(value, now) {
      try {
        const bytes = Buffer.from(value, 'base64url');
        const decipher = createDecipheriv(
          'aes-256-gcm',
          cookieKey,
          bytes.subarray(0, 12),
          { authTagLength: 16 },
        );
        decipher.setAuthTag(bytes.subarray(12, 28));
        const text = Buffer.concat([
          decipher.update(bytes.subarray(28)),
          decipher.final(),
        ]).toString('utf8');
        const { data, exp } = JSON.parse(text) as {
          data: Record<string, unknown>;
          exp: number;
        };
        return exp > now.getTime() ? data : null;
      } catch {
        return null;
      }
    },
    seal(data, expiresAt) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', cookieKey, iv, {
        authTagLength: 16,
      });
      const body = Buffer.concat([
        cipher.update(
          JSON.stringify({ data, exp: expiresAt.getTime() }),
          'utf8',
        ),
        cipher.final(),
      ]);
      return Buffer.concat([iv, cipher.getAuthTag(), body]).toString(
        'base64url',
      );
    },
    userKey: (subject) =>
      createHmac('sha256', userKey)
        .update(`google:${subject}`)
        .digest('hex')
        .slice(0, 4),
  };
}

export const sha256 = (value: string): Buffer =>
  createHash('sha256').update(value).digest();

export const randomToken = (bytes = 32): string =>
  randomBytes(bytes).toString('base64url');
