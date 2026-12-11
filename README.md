# camhub

A self-hosted stack for cheap generic IP cameras (RTSP/ONVIF): live view, recording, motion events and an AI description of each event. It runs in Docker and was built around a Yoosee Wi-Fi PTZ camera, so most of the workarounds here are for that family.

The one rule everything follows: the camera has **a single consumer**, MediaMTX. The browser, the detector and the recorder all read from MediaMTX. Cheap cameras fall over when several clients open RTSP sessions at once.

## Status

This is a personal project that works on one camera in one house. Before you rely on it, know that:

- It handles a single camera. The `cam1` path is hardcoded in the compose file and in `mediamtx/mediamtx.yml`.
- The web UI and the prompt sent to the vision model are in Brazilian Portuguese.
- The API has no authentication and MediaMTX allows read and playback from any address. Run it on a trusted LAN only.
- With the vision service on, frames from your camera are sent to the Anthropic API.
- There are no automated tests yet.

## Services

| Service | Role | Port |
|---|---|---|
| `mediamtx` | RTSP ingest, restream, WebRTC (WHEP), fMP4 recording, playback | 8554, 8889, 8189/udp, 9996 |
| `db` | Postgres 17, events and metadata | internal |
| `api` | Node/TS (Fastify + Drizzle). The only component that writes to the database | 3000, bound to `127.0.0.1` |
| `detector` | Python/OpenCV. Motion detection on the substream and live boxes | internal |
| `vision` | Python. Describes each event through the Claude API and marks the boxes on the frames | internal |
| `web` | Next.js. Live WHEP player with boxes, event feed and event detail page. The home page checks `/changes` every 10 s and only reloads when an event or the camera status changed | 3001 |

Video never goes through the API: the browser talks WebRTC straight to MediaMTX.

## Getting started

1. Find the camera's RTSP URLs (ONVIF Device Manager or VLC). On Yoosee they are usually `/onvif1` (main) and `/onvif2` (substream), with user `admin` and the password set under Settings → NVR Connection in the app.
2. `cp .env.example .env` and fill it in. `HOST_LAN_IP` is the LAN address of the machine running the stack.
3. Start MediaMTX (see below), then `docker compose up -d --build`.
4. Open `http://localhost:3001`.

### MediaMTX: Windows vs Linux

Yoosee cameras only serve RTSP over UDP and refuse TCP. Docker Desktop (Windows/macOS) runs inside a VM and does not forward the RTP arriving from the LAN to the container, not even with host networking: MediaMTX connects and receives 0 bytes.

- **Windows:** run MediaMTX natively. Put the `windows_amd64` release in `bin/` and run `scripts/start-media.ps1`, which reads the URLs from `.env`. Recordings go to `recordings/`.
- **Linux:** everything in containers, with MediaMTX on `network_mode: host`: `docker compose --profile linux up -d --build`.

In both cases the detector and the web app reach MediaMTX through `host.docker.internal`.

### Without a camera

`docker-compose.fake.yml` starts a test video generator in place of the camera, exposed on host port 18554. Point `CAM1_RTSP_URL` and `CAM1_SUB_RTSP_URL` at `rtsp://127.0.0.1:18554/cam`, restart MediaMTX and run:

```bash
docker compose -f docker-compose.yml -f docker-compose.fake.yml up -d --build
```

The test pattern never stops moving, so the detector emits an event every `COOLDOWN_SECONDS`.

### Network and access

The browser only talks to the web app (port 3001). WebRTC signalling goes through `/media/<path>/whep`, which Next.js proxies to MediaMTX, and the video itself flows over UDP 8189. That is why it works from a phone or over Tailscale without a public URL. The proxy only accepts `<path>/whep`.

The API has no authentication, so port 3000 is published on `127.0.0.1` only: it is there for debugging from the host and is not reachable from the LAN. The detector, vision and web services reach it over the Docker network.

In MediaMTX, read and playback are open to the local network; the API and metrics are limited to the host and the Docker network (`authInternalUsers` in `mediamtx/mediamtx.yml`).

Recordings live in the `recordings` volume, in 10-minute segments, kept for 7 days (`mediamtx/mediamtx.yml`).

## Local development

```bash
cd api && npm install && npm run dev
cd web && npm install && npm run dev
cd detector && python -m venv .venv && .venv/Scripts/pip install -r requirements.txt
```

Changed `api/src/db/schema.ts`? Run `npm run db:generate` in `api/`. Migrations are applied at boot.

## Roadmap

1. **Live view**: MediaMTX plus a page with a WHEP player. Validates codec, latency and stability.
2. **Recording**: configuration only, already on.
3. **Events**: the motion detector posts to the API and the web app lists them. Done in skeleton form.
4. **PTZ and timeline**: ONVIF control through the API and navigation over the recordings with the MediaMTX playback server.

## Before you trust the camera

- Run `ffprobe` on the stream. If it is H.265, switch the camera to H.264; H.265 over WebRTC in browsers is painful.
- Change the default password.
- Put the camera on an IoT VLAN with no internet access. Only the Docker host should talk to it.
- Sync the camera's NTP, otherwise event and recording timestamps will not line up.
- Use Tailscale or WireGuard for remote access, never the vendor's cloud.

## Detector settings

| Variable | Default | Effect |
|---|---|---|
| `SAMPLE_FPS` | 3 | Frames analysed per second |
| `MOTION_MIN_AREA` | 0.003 | Minimum area of the **largest moving blob**, as a fraction of the monitored area. With a still scene at night the largest blob stayed at 0.17% or less |
| `MOTION_CONFIRM_SAMPLES` | 2 | Consecutive samples with motion needed to confirm. Kills isolated corrupted frames |
| `COOLDOWN_SECONDS` | 10 | Minimum interval between events |
| `ZONES_FILE` | none | JSON with the camera's exclusion zones |
| `OBJECT_MIN_SCORE` | 0.35 | Minimum YOLOX confidence to label an object |
| `OBJECT_ACTIVE_SECONDS` | 3 | YOLOX runs on every sample while there was motion in this window |
| `OBJECT_IDLE_INTERVAL_SECONDS` | 2 | With no motion, YOLOX runs once per interval so a still person stays labelled |
| `OPENCV_THREADS` | 2 | Threads OpenCV may use. YOLOX-tiny takes about 86 ms per frame with 2 threads and 59 ms with 4 |

The detector runs background subtraction (MOG2) on the substream, cleans the mask with a morphological opening and drops lighting changes (see below). The event score is the area of the largest blob.

Sending events and live boxes runs on background threads, so a slow API never holds up the capture loop. Events go through a queue of 20 and are retried up to 3 times on a network error or a 5xx; live boxes only send the latest state, and only when it changed.

With a still scene YOLOX runs about 15 times in 30 s instead of 90, which is where most of the detector's CPU went.

### What fires for no reason on this camera

Measured on 26 night-time events from a camera facing the street: 18 had **no** moving pixel in the main recording. They were corrupted substream frames (`Could not find ref with POC` in the log: Wi-Fi drops packets and the HEVC decoder patches the picture). The other false positives were headlights sweeping the scene. IR noise on a still scene was zero.

### Exclusion zones

`config/zones/cam1.json` lists polygons in normalised coordinates (0 to 1, origin at the top-left corner), each with a name. Mask whatever changes without being motion: the on-screen clock, TVs, monitors, RGB lighting and reflections. To check the zones over a real frame:

```bash
docker compose exec detector python -m detector.preview_zones /tmp/zones-preview.jpg
docker compose cp detector:/tmp/zones-preview.jpg ./logs/zones-preview.jpg
```

Moved the camera? Redo the preview. Zones are relative to the framing.

### Scene changes

When 60% or more of the monitored area changes from one frame to the next, the detector logs `Global scene change ignored` and emits no event. This covers the grey frames the decoder produces when it reconnects mid-GOP, lights going on or off and the switch to IR. The cost is that someone standing right against the lens will not trigger.

## AI analysis (`vision`)

The detector is a cheap doorman: it errs on the side of firing (night noise, TV light reflecting on a wall), and that is fine, because the model decides what matters.

For each motion event, `vision`:

1. waits `SETTLE_SECONDS` (4 s) so the segment is on disk;
2. fetches 2.5 s around the event from MediaMTX playback, at 1080p, and extracts `FRAMES_PER_EVENT` evenly spaced frames (counting decodable frames only: the clip starts at the previous keyframe);
3. saves the frames under `snapshots`, plus a 480 px thumbnail of the middle frame used by the feed, and sends the sequence to the model, asking for JSON with people, vehicles, a description and `relevant`;
4. stores the analysis on the event through the API.

| Variable | Default | Effect |
|---|---|---|
| `ANTHROPIC_API_KEY` | required | Claude API key. It stays in `.env`, which is not committed |
| `ANTHROPIC_MODEL` | `claude-haiku-5-5` | Model that describes the events |
| `SCENE_CONTEXT` | generic | Where the camera is. It goes into the prompt and changes what counts as `relevant` |
| `FRAMES_PER_EVENT` | 3 | Frames sent per event (1 to 8). More frames give a better sense of action and take longer |
| `VISION_WORKERS` | 2 | Events analysed at the same time (1 to 4). A burst of events no longer waits in line |
| `OPENCV_THREADS` | 2 | Threads OpenCV may use per process |
| `SNAPSHOT_RETENTION_DAYS` | 30 | Snapshots older than this are deleted once an hour. The events stay in the database |
| `CAMERA_LABEL` | `Garagem` | Name shown for the camera in the web UI |

Each analysed event is logged with the delay since it happened and the input and output tokens, which is what to watch for cost and latency.

Transient failures (model unavailable, timeout, playback unavailable) **do not count as an attempt**: the event stays pending and the service waits 15 s. Permanent failures (no recording for that time, invalid response) do count; on the third one the event becomes `failed`. An invalid key, no credit and rate limits (401, 402, 403, 408, 429) are also treated as transient: no event is lost, they are described once the API accepts calls again.

### Why 3 frames

A single frame gives a static description; with 3 the model describes the action over time ("raises both arms and turns around"). The choice was measured with the local model used before (`qwen3-vl-4b`, 6 real scenes) and has not been repeated with Claude. The evaluation script is not in the repository yet: it talks to an OpenAI-compatible API and needs to be adapted first.

### Event details

Besides the description, each event stores in `details` (JSON validated by the API): lighting, each person (position, clothing, what they carry, action, movement), each vehicle (type, colour, movement, plate), animals, objects of security interest, a timeline with one sentence per frame and the reasoning behind the risk level. `risk_level` (`none`, `low`, `medium`, `high`) has its own column for filters and notifications.

Rules that keep hallucination down: every detail field accepts `null` and the prompt says to use it when in doubt; counts are the length of the lists (so a number can never contradict a list); a plate is only filled in when every character is legible; list and text size limits are enforced in the `vision` parser (`model.py`), because Claude's structured output does not accept `maxItems` or `maxLength` in the schema.

The prompt and the schema are in `vision/src/vision/prompt.py`.

### Provider: Claude API

`vision` calls the Anthropic Messages API (`POST /v1/messages`, version `2026-10-21`) with structured output (`output_config.format`), so the response already arrives in the schema from `prompt.py`. There is no local model and no fallback: if the API does not answer, events stay pending. Each event records `analysis_provider` (`anthropic`; `local` and `openai` only on old events) and `analysis_model`.

| Variable | Default | Effect |
|---|---|---|
| `ANTHROPIC_API_KEY` | required | Without it `vision` exits with an error in the log and the rest of the stack keeps working |
| `ANTHROPIC_MODEL` | `claude-haiku-5-5` | `claude-sonnet-5-5` costs 20 times more per token |
| `MODEL_TIMEOUT_SECONDS` | 120 | Maximum time for one call |
| `ANTHROPIC_EFFORT` | empty | Optional `low`, `medium`, `high`, `xhigh` or `max`. Empty keeps the model's default |

Camera frames leave the local network on every analysed event, and each analysis is billed per token. The gate below is what keeps the cost down: a skipped event never calls the API.

### Gate: the model only runs on real motion

Before calling the vision model, `vision` checks the **main recording**, which is a different stream and does not inherit the substream's corruption. It compares each frame of the clip with the median of the frames, drops scene changes and lighting changes and counts the frames with motion. With fewer than `MIN_MOVING_FRAMES` (3) and no YOLOX object, the event becomes `skipped` with `skip_reason = no_motion` and **the model is not called**. The frames are kept, and the UI lists these events under "Ignorados" (ignored).

On the same 26 events: 18 were skipped (the local model had called every one of them a "static scene"), 6 were analysed and 2 had no recording. One lighting false positive was left among the analysed ones.

The frames sent to the model are picked **among the ones with motion**, not by time. On an event where the model used to see "indistinct movement", it started to see "a person moves through the area".

## Boxes: motion and objects

Two layers, drawn in SVG over the video and the frames:

- **Motion (dashed):** where the image changed. Someone standing still gets no box.
- **Object (solid, labelled):** YOLOX-tiny (ONNX, Apache-2.0, running on OpenCV DNN on the CPU, about 55 ms per frame). Classes of interest: person, bicycle, car, motorcycle, bus, truck and domestic animals. The model is downloaded at build time with a pinned SHA256.

The shared logic (zones, masks, boxes, lighting, YOLOX) lives in `libs/motionkit`, used by both `detector` and `vision`. That is why both build with the repository root as context.

- **Live:** while there is motion, the detector runs YOLOX on each sample (and every `OBJECT_IDLE_INTERVAL_SECONDS` otherwise) and sends `POST /cameras/:id/motion` with boxes and objects. The API keeps the latest state in memory and serves SSE at `/cameras/:id/motion/stream`, which the web app relays at `/live/:camera/motion`.
- **Events:** boxes and per-frame detections are stored in `motion_boxes` and `detections`.
- **Lighting changes:** for each box, the texture is compared with the background (normalised correlation). Light changes brightness and keeps the pattern of the scene; an object replaces the texture. It is light if `correlation ≥ 0.85 − box area`. Measured: light between 0.67 and 0.96; person between −0.19 and 0.57; animal between 0.56 and 0.84.
- **Size filters:** a box smaller than 0.2% or larger than 50% of the image is dropped.

At night, under IR, YOLOX gets a visible person right (45% to 88% confidence) but does not see a car from its headlights alone, nor a small dark animal. So it adds to the gate (a detected object lets the analysis through) and does not replace it.

Boxes are drawn in SVG with `preserveAspectRatio`, which reproduces the `object-fit` of the video and the images, so they stay aligned at any size and in fullscreen.

## Known issue: camera clock drift

Yoosee cameras stamp audio (G.711) and video with an unstable internal clock that drifts from real time. The first suspect was audio alone; the audio-free relay held for 15 minutes and then the video drifted too. After about 30 minutes the MediaMTX recorder logs `detected drift between recording duration and absolute time, resetting` and starts dropping samples (`sample of track N received too late, discarding`): the live stream carries on, but **the recording has no video**. A similar report: [mediamtx#4188](https://github.com/bluenviron/mediamtx/issues/4188), solved by turning audio off on the camera.

Symptoms in camhub: events marked `failed` with reason `Recording has no video for this event (recorder gap)`, and `logs/mediamtx.log` full of `received too late`. Quick remedy: restart MediaMTX.

**Fix in place: a video-only relay stamped with wall-clock time.** The `cam1src` path receives the camera (video and audio) and does not record. The `cam1` path is published by an ffmpeg process (`runOnInit`) that copies only the video track, without re-encoding, and discards the camera's timestamps (`-use_wallclock_as_timestamps 1`): each frame is stamped with the time it arrived, so the recording follows real time by construction. `cam1` is what gets recorded and what feeds the player and the model. The substream (`cam1sub`) already has no audio. As a side effect, no street audio is ever recorded.

- It needs `ffmpeg` on the PATH (Windows: `winget install Gyan.FFmpeg`; Linux: the `bluenviron/mediamtx:latest-ffmpeg` image, already set in the compose file).
- Publishing to any path is only allowed from localhost (`authInternalUsers`), so nobody on the network can inject video.

## License

camhub is licensed under the [GNU Affero General Public License v3.0](LICENSE). If you run a modified version as a network service, you have to offer its source to the people who use that service.
