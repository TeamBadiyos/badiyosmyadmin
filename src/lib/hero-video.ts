export const HERO_VIDEO_MAX_BYTES = 5 * 1024 * 1024;

export function validateHeroVideoFile(file: { name: string; type: string; size: number }): string | null {
  if (file.size > HERO_VIDEO_MAX_BYTES) return "Video is too large. Choose an MP4 of 5 MB or less.";
  if (!file.size) return "Video is empty. Choose an MP4 file.";
  if (!/\.mp4$/i.test(file.name) || file.type !== "video/mp4") return "Only MP4 videos are allowed.";
  return null;
}

/** Check the ISO media file-type box, not just a caller-supplied MIME type. */
export function isMp4(bytes: Uint8Array): boolean {
  if (bytes.length < 16) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const size = view.getUint32(0);
  const text = (start: number) => String.fromCharCode(...bytes.slice(start, start + 4));
  if (size < 16 || size > bytes.length || size > 4096 || text(4) !== "ftyp" || text(8) === "qt  ") return false;
  const brands = new Set(["isom", "iso2", "iso3", "iso4", "iso5", "iso6", "mp41", "mp42", "avc1", "M4V ", "dash"]);
  if (brands.has(text(8))) return true;
  for (let i = 16; i + 4 <= size; i += 4) if (brands.has(text(i))) return true;
  return false;
}

export function validateHeroVideoSettings(hero: { media_type?: string; image_url: string | null; video_url?: string | null }): string | null {
  if (hero.media_type !== "video") return null;
  if (!hero.image_url?.trim()) return "Video requires a hero image as poster and fallback";
  if (!hero.video_url?.trim()) return "Upload an MP4 hero video before saving";
  return null;
}