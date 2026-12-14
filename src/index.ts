export {
  MATSTREAM_FORMATS,
  type AdData,
  type AdFormat,
  type AdLayout,
  type AnalyticsEvent,
  type AnalyticsEventType,
  type AttentionOptions,
  type AttentionSample,
  type BillboardLayoutSpec,
  type ClientOptions,
  type CropUV,
  type FetchAdOptions,
  type MediaKind,
  type MovementState,
  type PoolOptions,
  type QRRule,
  type TelemetryMeta,
  type Vec3,
} from "./types.js";

export {
  MatStreamClient,
  detectMediaKind,
  getDeviceId,
  isGifUrl,
  isVideoUrl,
  shouldShowQR,
} from "./client.js";

export {
  DEFAULT_BILLBOARD_LAYOUTS,
  computeCropFitUV,
  detectAdLayout,
} from "./crop.js";
export { SessionAdPool } from "./pool.js";
export { AttentionTracker } from "./attention.js";
export { loadAdMedia, type LoadedMedia, type MediaLoadOptions } from "./media.js";
