import type {
  AnalyticsEvent,
  AttentionOptions,
  AttentionSample,
  TelemetryMeta,
  Vec3,
} from "./types.js";

const DEFAULT_MAX_DISTANCE = 3000;
const DEFAULT_MIN_DOT = 0.3;
const DEFAULT_MIN_VIEW_SECONDS = 1.0;

function length(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/**
 * Engine-agnostic spatial attention tracker matching docs/api-contract.md:
 * Counts view time only when:
 * 1. Camera distance <= maxDistance
 * 2. dot(normalize(cameraForward), normalize(targetPos - cameraPos)) >= minDot
 * 3. Surface is not occluded
 */
export class AttentionTracker {
  readonly zoneId: string;
  readonly maxDistance: number;
  readonly minDot: number;
  readonly minViewSeconds: number;

  private viewTimeAccum = 0;
  private distanceSum = 0;
  private sampleCount = 0;
  private lastDistance = 0;

  constructor(options: AttentionOptions) {
    this.zoneId = options.zoneId;
    this.maxDistance = options.maxDistance ?? DEFAULT_MAX_DISTANCE;
    this.minDot = options.minDot ?? DEFAULT_MIN_DOT;
    this.minViewSeconds = options.minViewSeconds ?? DEFAULT_MIN_VIEW_SECONDS;
  }

  /**
   * Samples one frame or tick. Returns `true` if the surface counted as visible.
   */
  sample(dtSeconds: number, input: AttentionSample): boolean {
    if (dtSeconds <= 0 || !Number.isFinite(dtSeconds)) return false;

    const dx = input.targetPos.x - input.cameraPos.x;
    const dy = input.targetPos.y - input.cameraPos.y;
    const dz = input.targetPos.z - input.cameraPos.z;
    const dist = Math.hypot(dx, dy, dz);
    this.lastDistance = dist;

    if (dist > this.maxDistance) return false;
    if (input.isOccluded) return false;

    const fwdLen = length(input.cameraForward);
    if (fwdLen <= 1e-6) return false;

    // If camera is essentially on top of target, treat angle as aligned.
    if (dist > 1e-6) {
      const cosAngle =
        dot(
          {
            x: input.cameraForward.x / fwdLen,
            y: input.cameraForward.y / fwdLen,
            z: input.cameraForward.z / fwdLen,
          },
          { x: dx / dist, y: dy / dist, z: dz / dist }
        );
      if (cosAngle < this.minDot) return false;
    }

    this.viewTimeAccum += dtSeconds;
    this.distanceSum += dist;
    this.sampleCount += 1;
    return true;
  }

  getAccumulatedViewTime(): number {
    return this.viewTimeAccum;
  }

  getSampleCount(): number {
    return this.sampleCount;
  }

  getLastDistance(): number {
    return this.lastDistance;
  }

  reset(): void {
    this.viewTimeAccum = 0;
    this.distanceSum = 0;
    this.sampleCount = 0;
  }

  /**
   * Flushes accumulated attention into a VIEW AnalyticsEvent if `viewTime >= minViewSeconds`.
   * Resets internal counters when flushed.
   */
  flush(meta: TelemetryMeta): AnalyticsEvent | null {
    if (this.viewTimeAccum < this.minViewSeconds || this.sampleCount === 0) {
      return null;
    }

    const avgDistance = this.distanceSum / this.sampleCount;
    const event: AnalyticsEvent = {
      campaignId: meta.campaignId,
      zoneId: this.zoneId,
      eventType: "VIEW",
      viewTime: Number(this.viewTimeAccum.toFixed(3)),
      distance: Number(avgDistance.toFixed(2)),
      impressionCount: this.sampleCount,
      deviceId: meta.deviceId,
      mapName: meta.mapName ?? "web",
      movementState: meta.movementState ?? "STATIONARY",
    };

    this.reset();
    return event;
  }

  /** Creates an immediate CLICK AnalyticsEvent for when the user interacts with the ad. */
  createClickEvent(meta: TelemetryMeta): AnalyticsEvent {
    const distance =
      typeof meta.distance === "number" && Number.isFinite(meta.distance)
        ? meta.distance
        : this.lastDistance;

    return {
      campaignId: meta.campaignId,
      zoneId: this.zoneId,
      eventType: "CLICK",
      viewTime: 0,
      distance: Number(distance.toFixed(2)),
      impressionCount: 1,
      deviceId: meta.deviceId,
      mapName: meta.mapName ?? "web",
      movementState: meta.movementState ?? "STATIONARY",
    };
  }
}
