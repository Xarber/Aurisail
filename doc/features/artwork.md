# Local artwork

## Asset boundaries

Only use authorized local artwork. The [format gate](../../packages/artwork/media.ts) reads binary sizes, frame counts where applicable and recognized container records. It rejects markup, inconsistent MIME declarations, files over 16 MiB, stills over 16 megapixels or 8192 px on one side and animations above 2048 px per side or 2,097,152 pixels. Frame sequences also have ceilings of 300 frames and 80 million canvas pixels across frames. No arbitrary URL import. Supported types are JPEG, PNG including APNG, WebP, GIF and silent single-video-track self-contained MP4. MP4 checks include handler, reference, sample description and dimensions. Unsupported codecs, fragments, external data references, encrypted tracks and audio tracks fail closed. Browser decode must also succeed. These checks reduce risk. They cannot establish that an arbitrary media decoder is free of defects.

Format references include the [PNG specification](https://www.w3.org/TR/png-3/), [WebP container](https://developers.google.com/speed/webp/docs/riff_container) and [QuickTime handler reference](https://developer.apple.com/documentation/quicktime-file-format/handler_reference_atom).

## Identity and limits

A [catalog](../../packages/artwork/catalog.ts) edition has a UUID, creation time, explicit subject and scope, label, asset properties, palette and optional logo edit. Each subject can hold eight editions, only one active per scope. The total limit is 512 entries or 192 MiB. The user chooses what to remove. Links resolve from item to album or show to artist. Artist and album pages prefer their specific cover, even when the first track has an override. Album names are paired with the visible artist. Show names can span hosts. Local metadata edits may change which art matches.

[Pixel transforms](../../packages/artwork/pixels.ts) weight midtone color clusters in a downsample, then calculate the accent and background shade. Logo removal uses the top left pixel as the reference. It flood fills similar border-connected pixels and retains enclosed areas. Trimming follows visible alpha. Tint replaces RGB while retaining alpha. Complex backgrounds may need a prepared transparent image.

The [fixture](../../tests/fixtures/loop.mp4) contains one second of synthetic moving color gradients, made with FFmpeg 9.0.2 using a null video source, per-channel sinusoidal color expressions on a 128×128 grid at 12 FPS and H.264. No source footage or audio. ffprobe reported one video stream, 128×128, 1.000000 s. The encoder and FFmpeg are neither linked nor distributed. [Five tests](../../tests/artwork.test.ts) exercise real raster encodings and a media header mutation set, limits, scope precedence, safe editing and rendering permits.
