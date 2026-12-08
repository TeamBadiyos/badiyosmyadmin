import { useState } from "react";

/** The image stays visible until playback starts and after any video error. */
export function HeroVideoPreview({ url, poster }: { url: string; poster: string | null }) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  return <div className="relative h-[125px] w-[100px] overflow-hidden rounded-md">
    {poster && <img src={poster} alt="Hero video poster" width={100} height={125} className="absolute inset-0 size-full object-contain" />}
    {!failed && <video aria-label="Hero video preview" src={url} poster={poster ?? undefined} controls muted playsInline preload="none"
      onPlaying={() => setPlaying(true)} onError={() => { setFailed(true); setPlaying(false); }}
      className={`relative size-full object-contain ${playing ? "" : "bg-transparent"}`} />}
    {failed && <span className="absolute inset-x-0 bottom-0 bg-background/90 p-1 text-[10px] text-foreground">Video unavailable; showing image.</span>}
  </div>;
}