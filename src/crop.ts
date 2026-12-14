import {
  MATSTREAM_FORMATS,
  type AdFormat,
  type AdLayout,
  type BillboardLayoutSpec,
  type CropUV,
} from "./types.js";

/**
 * Default aspect/proportion specs for responsive 3D billboards (SRO Web style):
 * - landscape (16:9 monument)
 * - portrait (9:16 vertical totem)
 * - square (1:1)
 */
export const DEFAULT_BILLBOARD_LAYOUTS: Record<AdLayout, BillboardLayoutSpec> = {
  landscape: { aspect: 16 / 9, widthRatio: 16 / 9, heightRatio: 1.0 },
  portrait: { aspect: 9 / 16, widthRatio: 9 / 16, heightRatio: 1.35 },
  square: { aspect: 1, widthRatio: 1.0, heightRatio: 1.15 },
};

/**
 * Classifies a creative's native dimensions into a responsive billboard layout.
 * Matches SRO Web's `detectLayout` thresholds (0.85 / 1.15).
 */
export function detectAdLayout(mediaWidth: number, mediaHeight: number): AdLayout {
  if (!mediaWidth || !mediaHeight || mediaWidth <= 0 || mediaHeight <= 0) {
    return "landscape";
  }
  const ratio = mediaWidth / mediaHeight;
  if (ratio < 0.85) return "portrait";
  if (ratio > 1.15) return "landscape";
  return "square";
}

/**
 * Computes crop-to-fit UV scale and offset so media is never stretched.
 * Matches MatStream Unreal Plugin 1.2 (MatStreamZoneComponent.cpp) and PCW cropFit.
 *
 * Accepts either a named AdFormat or a positive numeric target aspect ratio (width / height).
 */
export function computeCropFitUV(
  mediaWidth: number,
  mediaHeight: number,
  formatOrAspect: AdFormat | number = "VIDEO_16X9"
): CropUV {
  const targetAspect =
    typeof formatOrAspect === "number"
      ? formatOrAspect > 0
        ? formatOrAspect
        : MATSTREAM_FORMATS.VIDEO_16X9
      : MATSTREAM_FORMATS[formatOrAspect] ?? MATSTREAM_FORMATS.VIDEO_16X9;

  if (!mediaWidth || !mediaHeight || mediaWidth <= 0 || mediaHeight <= 0) {
    return { uScale: 1, vScale: 1, uOffset: 0, vOffset: 0 };
  }

  const mediaAspect = mediaWidth / mediaHeight;
  let uScale = 1;
  let vScale = 1;
  let uOffset = 0;
  let vOffset = 0;

  if (mediaAspect > targetAspect) {
    // Wider than the target screen — crop left/right.
    uScale = targetAspect / mediaAspect;
    uOffset = (1 - uScale) * 0.5;
  } else if (mediaAspect < targetAspect) {
    // Taller than the target screen — crop top/bottom.
    vScale = mediaAspect / targetAspect;
    vOffset = (1 - vScale) * 0.5;
  }

  return { uScale, vScale, uOffset, vOffset };
}
