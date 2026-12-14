import type { MatStreamClient } from "./client.js";
import type { AdData, PoolOptions } from "./types.js";

const DEFAULT_POOL_SIZE = 4;
const DEFAULT_REFRESH_MS = 60_000;

function hashZoneId(zoneId: string): number {
  let hash = 2166136261;
  for (let i = 0; i < zoneId.length; i++) {
    hash ^= zoneId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Maintains a session pool of unique campaigns (default 4 parallel fetches,
 * matching Unreal Engine plugin 1.2), provides stable per-zone picks, rotates
 * on a timer, and keeps the last-good pool if a refresh fails.
 */
export class SessionAdPool {
  private readonly client: MatStreamClient;
  private readonly poolSize: number;
  private readonly refreshIntervalMs: number;
  private readonly zoneId?: string;
  private readonly onUpdate?: (ads: readonly AdData[]) => void;

  private ads: AdData[] = [];
  private rotationEpoch = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private refreshing: Promise<readonly AdData[]> | null = null;

  constructor(client: MatStreamClient, options: PoolOptions = {}) {
    this.client = client;
    this.poolSize = Math.max(1, options.poolSize ?? DEFAULT_POOL_SIZE);
    this.refreshIntervalMs = Math.max(1_000, options.refreshIntervalMs ?? DEFAULT_REFRESH_MS);
    this.zoneId = options.zoneId;
    this.onUpdate = options.onUpdate;
  }

  /** Starts periodic refresh and triggers an immediate initial fetch. */
  start(): Promise<readonly AdData[]> {
    if (!this.timer) {
      this.timer = setInterval(() => {
        void this.refresh();
      }, this.refreshIntervalMs);
    }
    return this.refresh();
  }

  /** Stops the refresh timer. */
  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Returns the current cached list of unique ads. */
  getAds(): readonly AdData[] {
    return this.ads;
  }

  /**
   * Fetches up to `poolSize` campaigns in parallel and deduplicates by `id`.
   * If all requests fail or return null, keeps the previous pool untouched.
   */
  async refresh(): Promise<readonly AdData[]> {
    if (this.refreshing) return this.refreshing;

    this.refreshing = (async () => {
      const results = await Promise.all(
        Array.from({ length: this.poolSize }, () =>
          this.client.fetchAd({ zoneId: this.zoneId })
        )
      );

      const seen = new Set<string>();
      const unique: AdData[] = [];
      for (const ad of results) {
        if (!ad) continue;
        if (seen.has(ad.id)) continue;
        seen.add(ad.id);
        unique.push(ad);
      }

      if (unique.length > 0) {
        this.ads = unique;
        this.rotationEpoch += 1;
        this.onUpdate?.(this.ads);
      }

      return this.ads;
    })().finally(() => {
      this.refreshing = null;
    });

    return this.refreshing;
  }

  /**
   * Returns a deterministic campaign for a given `zoneId` within the current
   * refresh epoch, distributing zones evenly across the unique pool.
   */
  pickForZone(zoneId: string): AdData | null {
    if (this.ads.length === 0) return null;
    const index = (hashZoneId(zoneId) + this.rotationEpoch) % this.ads.length;
    return this.ads[index] ?? null;
  }

  dispose(): void {
    this.stop();
  }
}
