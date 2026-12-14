import { detectMediaKind } from "./client.js";
import type { MediaKind } from "./types.js";

export interface LoadedMedia {
  kind: MediaKind;
  width: number;
  height: number;
  element: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement;
  dispose: () => void;
}

export interface MediaLoadOptions {
  /** Mute video on load (default true so browser autoplay succeeds). */
  muted?: boolean;
  /** Loop video playback (default true). */
  loop?: boolean;
  /** Maximum byte size for animated GIF decoding (default 8 MB). */
  maxGifBytes?: number;
  /** Maximum decoded GIF frames (default 180). */
  maxGifFrames?: number;
}

const DEFAULT_MAX_GIF_BYTES = 8 * 1024 * 1024;
const DEFAULT_MAX_GIF_FRAMES = 180;

/**
 * Loads an image, video, or animated GIF into a DOM source usable by WebGL
 * `texImage2D` (HTMLImageElement, HTMLVideoElement, or HTMLCanvasElement).
 */
export async function loadAdMedia(
  url: string,
  options: MediaLoadOptions = {}
): Promise<LoadedMedia> {
  const kind = detectMediaKind(url);

  if (kind === "video") {
    return loadVideoMedia(url, options);
  }

  if (kind === "gif" && typeof (globalThis as Record<string, unknown>).ImageDecoder === "function") {
    try {
      return await loadAnimatedGif(url, options);
    } catch {
      // Fall back to static HTMLImageElement if ImageDecoder fails (e.g. CORS/codec)
    }
  }

  return loadImageMedia(url, kind);
}

function loadImageMedia(url: string, kind: MediaKind): Promise<LoadedMedia> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      resolve({
        kind,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        element: img,
        dispose: () => {
          img.onload = null;
          img.onerror = null;
          img.src = "";
        },
      });
    };
    img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
    img.src = url;
  });
}

function loadVideoMedia(url: string, options: MediaLoadOptions): Promise<LoadedMedia> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.crossOrigin = "anonymous";
    video.playsInline = true;
    video.muted = options.muted ?? true;
    video.loop = options.loop ?? true;
    video.preload = "auto";

    const cleanupListeners = () => {
      video.onloadedmetadata = null;
      video.onerror = null;
    };

    video.onloadedmetadata = () => {
      cleanupListeners();
      void video.play().catch(() => {
        // Autoplay may require user gesture; caller can retry play()
      });
      resolve({
        kind: "video",
        width: video.videoWidth || 1280,
        height: video.videoHeight || 720,
        element: video,
        dispose: () => {
          video.pause();
          video.removeAttribute("src");
          video.load();
        },
      });
    };

    video.onerror = () => {
      cleanupListeners();
      reject(new Error(`Failed to load video: ${url}`));
    };

    video.src = url;
  });
}

async function loadAnimatedGif(url: string, options: MediaLoadOptions): Promise<LoadedMedia> {
  const maxBytes = options.maxGifBytes ?? DEFAULT_MAX_GIF_BYTES;
  const maxFrames = options.maxGifFrames ?? DEFAULT_MAX_GIF_FRAMES;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`GIF fetch failed: ${res.status}`);
  const buffer = await res.arrayBuffer();
  if (buffer.byteLength > maxBytes) {
    throw new Error(`GIF exceeds maxGifBytes (${buffer.byteLength} > ${maxBytes})`);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ImageDecoderCtor = (globalThis as any).ImageDecoder;
  const decoder = new ImageDecoderCtor({ data: buffer, type: "image/gif" });
  await decoder.tracks.ready;

  const frameCount = Math.min(decoder.tracks.selectedTrack?.frameCount ?? 1, maxFrames);
  const frames: Array<{ bitmap: ImageBitmap; durationMs: number }> = [];

  for (let i = 0; i < frameCount; i++) {
    const { image } = await decoder.decode({ frameIndex: i });
    const durationMs = Math.max(20, Math.round((image.duration ?? 100_000) / 1000));
    const bitmap = await createImageBitmap(image);
    image.close();
    frames.push({ bitmap, durationMs });
  }
  decoder.close();

  if (frames.length === 0) throw new Error("GIF decoded 0 frames");

  const canvas = document.createElement("canvas");
  canvas.width = frames[0].bitmap.width;
  canvas.height = frames[0].bitmap.height;
  const ctx = canvas.getContext("2d");

  let frameIndex = 0;
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  const drawFrame = () => {
    if (disposed || !ctx) return;
    const frame = frames[frameIndex];
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(frame.bitmap, 0, 0);
    if (frames.length > 1) {
      frameIndex = (frameIndex + 1) % frames.length;
      timerId = setTimeout(drawFrame, frame.durationMs);
    }
  };
  drawFrame();

  return {
    kind: "gif",
    width: canvas.width,
    height: canvas.height,
    element: canvas,
    dispose: () => {
      disposed = true;
      if (timerId) clearTimeout(timerId);
      for (const f of frames) f.bitmap.close();
    },
  };
}
