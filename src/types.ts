export const MATSTREAM_FORMATS = {
  BANNER_4X1: 4,
  VIDEO_16X9: 16 / 9,
  SQUARE_1X1: 1,
} as const;

export type AdFormat = keyof typeof MATSTREAM_FORMATS;
export type AdLayout = "landscape" | "portrait" | "square";
export type MediaKind = "image" | "gif" | "video";

export interface BillboardLayoutSpec {
  readonly aspect: number;
  readonly widthRatio: number;
  readonly heightRatio: number;
}
export type QRRule = "toggle" | "any-link";
export type AnalyticsEventType = "VIEW" | "CLICK";
export type MovementState = "STATIONARY" | "WALKING" | "DRIVING_OR_RUNNING";

export interface AdData {
  id: string;
  mediaUrl: string;
  mediaType: string;
  mediaKind: MediaKind;
  isVideo: boolean;
  isGif: boolean;
  qrActive: boolean;
  qrContent: string;
  videoSoundEnabled: boolean;
  videoSoundRadius: number;
  warning?: string;
}

export interface CropUV {
  uScale: number;
  vScale: number;
  uOffset: number;
  vOffset: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AnalyticsEvent {
  campaignId: string;
  zoneId: string;
  eventType: AnalyticsEventType;
  viewTime: number;
  distance: number;
  impressionCount: number;
  deviceId: string;
  mapName: string;
  movementState: MovementState;
}

export interface ClientOptions {
  /** Base URL of the MatStream API. Defaults to "https://matstream.live". */
  baseUrl?: string;
  /** Override the public ads endpoint path or full URL. */
  publicAdsEndpoint?: string;
  /** Override the keyed ads endpoint path or full URL. */
  keyedAdsEndpoint?: string;
  /** Override the analytics endpoint path or full URL. */
  analyticsEndpoint?: string;
  /** Optional project ID for keyed zone delivery. */
  projectId?: string;
  /** Optional project API key (Bearer token) for keyed delivery & attributed analytics. */
  apiKey?: string;
  /** localStorage key for the stable device UUID. */
  deviceIdStorageKey?: string;
  /** Custom fetch implementation (useful for SSR/tests). */
  fetchFn?: typeof fetch;
  /** Initial retry backoff on 5xx/network failure in ms (default 10_000). */
  initialBackoffMs?: number;
  /** Maximum retry backoff in ms (default 300_000). */
  maxBackoffMs?: number;
  /** Clock function in ms (injectable for tests). */
  nowFn?: () => number;
}

export interface FetchAdOptions {
  zoneId?: string;
  signal?: AbortSignal;
}

export interface PoolOptions {
  /** Number of parallel fetches to populate unique session campaigns (default 4). */
  poolSize?: number;
  /** Refresh interval in ms (default 60_000). */
  refreshIntervalMs?: number;
  /** Optional zoneId used when fetching keyed ads. */
  zoneId?: string;
  /** Callback invoked when the pool updates. */
  onUpdate?: (ads: readonly AdData[]) => void;
}

export interface AttentionOptions {
  zoneId: string;
  /** Maximum distance in world units for a view to count (default 3000). */
  maxDistance?: number;
  /** Minimum dot(cameraForward, dirToSurface) for a view to count (default 0.3). */
  minDot?: number;
  /** Minimum accumulated viewTime in seconds required to emit a VIEW event (default 1.0). */
  minViewSeconds?: number;
}

export interface AttentionSample {
  cameraPos: Vec3;
  cameraForward: Vec3;
  targetPos: Vec3;
  /** True when opaque geometry blocks camera -> surface centre. */
  isOccluded?: boolean;
}

export interface TelemetryMeta {
  campaignId: string;
  deviceId: string;
  mapName?: string;
  movementState?: MovementState;
  /** Optional distance override for CLICK events. */
  distance?: number;
}
