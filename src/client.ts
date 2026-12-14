import type {
  AdData,
  AnalyticsEvent,
  ClientOptions,
  FetchAdOptions,
  MediaKind,
  QRRule,
} from "./types.js";

const DEFAULT_BASE_URL = "https://matstream.live";
const DEFAULT_DEVICE_ID_KEY = "matstream_device_id";
const DEFAULT_INITIAL_BACKOFF_MS = 10_000;
const DEFAULT_MAX_BACKOFF_MS = 300_000;

export function isVideoUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  const clean = url.split("?")[0].split("#")[0].toLowerCase();
  return clean.endsWith(".mp4") || clean.endsWith(".webm") || clean.endsWith(".m3u8");
}

export function isGifUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  const clean = url.split("?")[0].split("#")[0].toLowerCase();
  return clean.endsWith(".gif");
}

export function detectMediaKind(url: string | undefined | null): MediaKind {
  if (isVideoUrl(url)) return "video";
  if (isGifUrl(url)) return "gif";
  return "image";
}

/**
 * Evaluates whether a QR overlay should be displayed for an ad.
 * - `"toggle"` (default, matches Unreal 1.2): only when `qrActive && qrContent !== ""`
 * - `"any-link"`: whenever `qrContent !== ""`
 */
export function shouldShowQR(ad: Pick<AdData, "qrActive" | "qrContent">, rule: QRRule = "toggle"): boolean {
  const hasLink = typeof ad.qrContent === "string" && ad.qrContent.trim().length > 0;
  if (!hasLink) return false;
  return rule === "any-link" ? true : Boolean(ad.qrActive);
}

export function getDeviceId(storageKey = DEFAULT_DEVICE_ID_KEY): string {
  try {
    if (typeof localStorage !== "undefined") {
      let id = localStorage.getItem(storageKey);
      if (!id) {
        id =
          (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `dev_${Date.now()}_${Math.random().toString(36).slice(2)}`);
        localStorage.setItem(storageKey, id);
      }
      return id;
    }
  } catch {
    // Private browsing or non-browser environment
  }
  return "unknown_device";
}

function resolveUrl(baseUrl: string, pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const trimmedBase = baseUrl.replace(/\/+$/, "");
  const trimmedPath = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return `${trimmedBase}${trimmedPath}`;
}

function normalizeAdPayload(raw: Record<string, unknown> | null | undefined): AdData | null {
  if (!raw || typeof raw.mediaUrl !== "string" || !raw.mediaUrl) return null;
  const mediaKind = detectMediaKind(raw.mediaUrl);
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : "matstream_ad",
    mediaUrl: raw.mediaUrl,
    mediaType: typeof raw.mediaType === "string" ? raw.mediaType : mediaKind.toUpperCase(),
    mediaKind,
    isVideo: mediaKind === "video",
    isGif: mediaKind === "gif",
    qrActive: Boolean(raw.qrActive),
    qrContent: typeof raw.qrContent === "string" ? raw.qrContent : "",
    videoSoundEnabled: Boolean(raw.videoSoundEnabled),
    videoSoundRadius:
      typeof raw.videoSoundRadius === "number" && Number.isFinite(raw.videoSoundRadius)
        ? raw.videoSoundRadius
        : 1200,
    warning: typeof raw.warning === "string" ? raw.warning : undefined,
  };
}

export class MatStreamClient {
  readonly baseUrl: string;
  readonly publicAdsUrl: string;
  readonly keyedAdsUrl: string;
  readonly analyticsUrl: string;
  readonly projectId?: string;
  readonly apiKey?: string;
  readonly deviceId: string;

  private readonly fetchFn: typeof fetch;
  private readonly initialBackoffMs: number;
  private readonly maxBackoffMs: number;
  private readonly nowFn: () => number;

  private consecutiveFailures = 0;
  private nextAllowedFetchAt = 0;

  constructor(options: ClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.publicAdsUrl = resolveUrl(this.baseUrl, options.publicAdsEndpoint ?? "/api/ads/public");
    this.keyedAdsUrl = resolveUrl(this.baseUrl, options.keyedAdsEndpoint ?? "/api/ads");
    this.analyticsUrl = resolveUrl(this.baseUrl, options.analyticsEndpoint ?? "/api/analytics");
    this.projectId = options.projectId;
    this.apiKey = options.apiKey;
    this.deviceId = getDeviceId(options.deviceIdStorageKey);
    this.fetchFn = options.fetchFn ?? globalThis.fetch.bind(globalThis);
    this.initialBackoffMs = options.initialBackoffMs ?? DEFAULT_INITIAL_BACKOFF_MS;
    this.maxBackoffMs = options.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS;
    this.nowFn = options.nowFn ?? (() => Date.now());
  }

  /** Returns remaining backoff time in ms (0 if requests are allowed immediately). */
  getBackoffRemainingMs(): number {
    return Math.max(0, this.nextAllowedFetchAt - this.nowFn());
  }

  /** Resets exponential backoff state. */
  resetBackoff(): void {
    this.consecutiveFailures = 0;
    this.nextAllowedFetchAt = 0;
  }

  private recordFailure(): void {
    const delay = Math.min(
      this.maxBackoffMs,
      this.initialBackoffMs * Math.pow(2, this.consecutiveFailures)
    );
    this.consecutiveFailures += 1;
    this.nextAllowedFetchAt = this.nowFn() + delay;
  }

  private recordSuccess(): void {
    this.consecutiveFailures = 0;
    this.nextAllowedFetchAt = 0;
  }

  /**
   * Fetches one ad according to docs/api-contract.md:
   * - Uses keyed route when `projectId` + `apiKey` + `zoneId` are provided.
   * - Falls back to public fill on 401/404.
   * - Accepts 429 fallback payloads when `mediaUrl` is present.
   * - Applies exponential backoff (10s -> 300s) on 5xx or network errors.
   */
  async fetchAd(options: FetchAdOptions = {}): Promise<AdData | null> {
    if (this.getBackoffRemainingMs() > 0) {
      return null;
    }

    const useKeyed = Boolean(this.projectId && this.apiKey && options.zoneId);

    if (useKeyed) {
      const url = new URL(this.keyedAdsUrl);
      url.searchParams.set("projectId", this.projectId!);
      url.searchParams.set("zoneId", options.zoneId!);

      try {
        const res = await this.fetchFn(url.toString(), {
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${this.apiKey}`,
          },
          signal: options.signal,
        });

        if (res.status === 401 || res.status === 404) {
          // Contract: fall back to public fill
          return this.fetchPublicAd(options.signal);
        }

        if (res.status >= 500) {
          this.recordFailure();
          return null;
        }

        const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        if (res.ok || res.status === 429) {
          this.recordSuccess();
          return normalizeAdPayload(data);
        }

        return null;
      } catch {
        this.recordFailure();
        return null;
      }
    }

    return this.fetchPublicAd(options.signal);
  }

  private async fetchPublicAd(signal?: AbortSignal): Promise<AdData | null> {
    try {
      const res = await this.fetchFn(this.publicAdsUrl, {
        headers: { Accept: "application/json" },
        signal,
      });

      if (res.status >= 500) {
        this.recordFailure();
        return null;
      }

      const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (res.ok || res.status === 429) {
        this.recordSuccess();
        return normalizeAdPayload(data);
      }

      return null;
    } catch {
      this.recordFailure();
      return null;
    }
  }

  /**
   * Sends a VIEW or CLICK analytics event to POST /api/analytics.
   * Returns `{ ok, status, rateLimited }` without throwing on network errors.
   */
  async postEvent(
    event: AnalyticsEvent
  ): Promise<{ ok: boolean; status: number; rateLimited: boolean }> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (this.apiKey) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }

    try {
      const res = await this.fetchFn(this.analyticsUrl, {
        method: "POST",
        headers,
        body: JSON.stringify(event),
      });
      return {
        ok: res.ok,
        status: res.status,
        rateLimited: res.status === 429,
      };
    } catch {
      return { ok: false, status: 0, rateLimited: false };
    }
  }
}
