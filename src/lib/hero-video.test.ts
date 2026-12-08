import { describe, expect, it } from "vitest";
import { HERO_VIDEO_MAX_BYTES, isMp4, validateHeroVideoFile, validateHeroVideoSettings } from "./hero-video";

describe("Clean Home hero video", () => {
  const file = { name: "hero.mp4", type: "video/mp4", size: HERO_VIDEO_MAX_BYTES };
  it("accepts MP4 at the 5 MB limit and rejects larger files", () => {
    expect(validateHeroVideoFile(file)).toBeNull();
    expect(validateHeroVideoFile({ ...file, size: HERO_VIDEO_MAX_BYTES + 1 })).toMatch(/5 MB/);
  });
  it("rejects non-MP4 and empty files", () => {
    expect(validateHeroVideoFile({ ...file, name: "hero.webm", type: "video/webm" })).toMatch(/Only MP4/);
    expect(validateHeroVideoFile({ ...file, size: 0 })).toMatch(/empty/);
  });
  it("rejects disguised image bytes and QuickTime", () => {
    const mp4 = new Uint8Array([0, 0, 0, 24, ...Array.from("ftypisom", (c) => c.charCodeAt(0)), 0, 0, 0, 0, ...Array.from("mp42isom", (c) => c.charCodeAt(0))]);
    expect(isMp4(mp4)).toBe(true);
    expect(isMp4(new Uint8Array(24))).toBe(false);
    mp4.set(Array.from("qt  ", (c) => c.charCodeAt(0)), 8);
    expect(isMp4(mp4)).toBe(false);
  });
  it("requires the existing image in Video mode", () => {
    expect(validateHeroVideoSettings({ media_type: "video", image_url: null, video_url: "video.mp4" })).toMatch(/poster/);
  });
  it("requires an uploaded video in Video mode", () => {
    expect(validateHeroVideoSettings({ media_type: "video", image_url: "poster.webp", video_url: null })).toMatch(/Upload/);
    expect(validateHeroVideoSettings({ media_type: "video", image_url: "poster.webp", video_url: "video.mp4" })).toBeNull();
  });
  it("keeps image-only content valid without a video", () => {
    expect(validateHeroVideoSettings({ media_type: "image", image_url: null })).toBeNull();
  });
});