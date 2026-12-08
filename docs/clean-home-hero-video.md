# Clean Home hero video

Command Center → Clean Home → App content → Hero & cards offers Image or Video.
The existing image is required in Video mode; Upload video accepts MP4 up to 5 MiB (5,242,880 bytes), without conversion.
Uploads go to the existing public `catalog-images` bucket under `service-content/clean/<city-or-default>/hero-video-*.mp4`.
Upload changes the editor; Save persists the existing `homepage_sections` `clean_content` payload. No settings table was added.

## Customer App contract (separate project)

Read `app_service_content('clean', cityId)` as before. `hero` now includes:
- `media_type`: `image` (legacy default) or `video`.
- `video_url`: uploaded MP4 URL or null.
- `image_url`: unchanged existing image; required poster in Video mode.

In Video mode render the image immediately, then a video with `poster=image_url`, `muted`, `playsInline`, and optional first-screen autoplay/loop. Keep the image visible until playback starts; on load/play failure show the image again. Respect reduced motion and offer pause if autoplaying. Image mode uses the existing image renderer. Do not use these fields for other services.

The separate Customer App renderer is not changed in this project. Its real device playback remains unverified.
## Verification

Twenty unit tests passed for MP4 size/type/signature, required image/video, defaults and service isolation. Rollback-only SQL tests passed for staff saves, poster enforcement, external-URL rejection, save audit, anonymous public reads, denied anonymous writes and exact other-service response/settings preservation. Existing saved hero media was not changed. The running app shows its Log In gate; signed-in upload and Customer App playback remain unverified.
