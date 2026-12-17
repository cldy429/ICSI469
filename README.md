# NAADAM / Эрийн гурван наадам

A responsive web app about the Mongolian Naadam festival: wrestling, horse racing and archery. It uses real photos, champion profiles, interactive fields and a simulated live view. **All bout results, race data and scores are simulated demo data.** The site does not show official live Naadam results.

## Run locally

Requires Node.js 22+.

Run these commands from the repository root:

```bash
npm --prefix naadam-api ci
npm --prefix naadam-front ci
npm run dev
```

Open the frontend URL printed by Wrangler, usually **http://localhost:8787**. If another process already uses that port, Wrangler prints the next available port. Both Workers run together. The dev commands apply pending D1 migrations locally before starting Wrangler. To run only the backend, use `npm --prefix naadam-api run dev`.

The frontend serves the site and forwards `/api/*` requests through its `API` service binding to `naadam-api`. The browser uses the same origin for assets and API requests.

The API provides:

- `GET /api/health`: backend health.
- `GET /api/wrestlers`: paginated summaries of the 512 database registrations (`limit` up to 64, `offset`, optional `level=state|aimag|sum`).
- `GET /api/wrestlers?featured=1`: the nine existing champion summaries and festival metadata used on the home page.
- `GET /api/wrestlers?details=1&ids=0,1,2`: full profiles for up to 32 IDs, used to prepare field participants.
- `GET /api/wrestlers/:id`: one full profile, with IDs from 0 to 511.
- `GET /api/events`: live comment/like events and a heartbeat. Horse positions use their own racing stream.
- `GET /api/horses`: 100 complete fictional horse profiles from D1 (`limit` up to 100 and `offset` are supported).
- `GET /api/horses/:id`: one horse profile, IDs 0–99 and bib numbers 1–100.
- `GET /api/racing/events?age=Азарга`: shared positions, speed and ranking for all 100 horses every second. Supported age classes: `Азарга`, `Соёолон`, `Их нас`.
- `GET /api/racing/state?age=Азарга`: the same race snapshot without an SSE connection.
- `GET /api/racing/replays?age=Азарга` returns up to 20 recent completed races for one division.
- `GET /api/racing/replays/{id}?age=Азарга` reads one archived race through the API.
- `GET /api/archers`: all 50 D1 archer profiles; optional `gender=male|female`, `limit` up to 50 and `offset`.
- `GET /api/archers/:id`: one archer, IDs 0–49 and bibs 1–50.
- `GET /api/archery/events?gender=male&speed=5`: automatic shots, scores and rankings via SSE every second. Divisions: `male`, `female`; speeds: `1`, `5`, `10`.
- `GET /api/archery/state?gender=male&speed=5`: the same archery snapshot without SSE.
- `POST /api/archery/reset?gender=male&speed=5`: start a new seed after that demo finishes (409 while running).
- `GET /api/wrestling/events?speed=1`: the shared 512-wrestler tournament, streamed once per real second. `speed` is `1`, `5` or `10`.
- `GET /api/wrestling/state?speed=1`: the current tournament snapshot without opening a stream.
- `GET /api/wrestling/results?speed=1&round=1&limit=64&offset=0`: completed results only, optionally filtered by round (1–9), newest first. Pagination is available for all 511 results; `limit` is at most 64.
- `POST /api/wrestling/reset?speed=1`: start a new randomly seeded tournament after the current one finishes. Returns 409 while it is running.
- `GET/POST /api/comments`: viewer comments by topic (`home`, `wrestling`, `racing`, `archery`, `live`).
- `POST /api/comments/:id/like`: increment a comment's likes.
- `POST /api/subscribe`: save or update a demo subscription.

Wrestler, horse and archer profiles persist in the Cloudflare D1 database **`naadam-db`**, accessed by the backend through `env.DB`. Comments, likes and subscriptions persist in `NaadamRoom`, which also coordinates chat SSE. Wrestling uses `WrestlingArena` through `env.WRESTLING`, horse racing uses `RacingArena` through `env.RACING`, and archery uses `ArcheryArena` through `env.ARCHERY`. Viewers of the same division/speed share that sport's timeline and results. Local data is separate from deployed data: the combined frontend/API dev session uses `naadam-front/.wrangler/state`, while standalone API development uses `naadam-api/.wrangler/state`. The frontend dev command passes its persistence directory to the migration command so both use the same local D1 instance. Home photos are bundled in `naadam-front/public/assets`; individual wrestler portraits use Wikimedia Commons.

Comments are available in a collapsible home section and on the Live page. Both show all recent comments by default, offer an explicit topic filter and keep the topic badge on each entry. Successful submissions appear immediately and stay visible if an older refresh response arrives afterward.

## Real phone camera and microphone demo

Open **`/sensors.html`** from the **Камер, дуу** menu. This separate page uses real phone measurements; it does not reuse the three sports' simulated streams. People need no colored markers. Detection finds people, rather than identifying names or faces.

For a classroom demonstration:

1. Open the page on a computer and press **Demo өрөө үүсгэх**. Keep this owner tab open; its two QR codes connect phones to opposite sides of the same room.
2. From the project root, start the person detector with the command shown in the room. For the deployed site, use:

   ```bash
   npm run vision -- --base https://naadam.website --room ROOMCODE
   ```

   Replace `ROOMCODE` with the six-character code. When Terminal asks for **Demo server key**, copy **Серверийн түлхүүр хуулах** from the owner page, paste it and press Enter. Input is hidden. Python 3.10+ is required; the command creates a private virtual environment and downloads the dependencies and YOLO11n model on its first run. The laptop must remain on and connected. For local testing, use `--base http://localhost:8787` instead.
3. Scan one QR code with each phone, choose rear/front camera and microphone, then press **Камер, микрофон асаах**. The page requests permission only after that button is pressed. Keep both phone screens open and unlocked. A physical phone must open the HTTPS site; a laptop's plain HTTP LAN address does not grant camera/microphone access.
4. Stay quiet for the first three seconds so each phone measures its own noise floor. Place the phones still, looking down at the same rectangular floor area. On **each camera**, select the **same physical four corners, in the same numbered order** as the stadium diagram. The opposite camera can see corner 1 at a different image position. This calibration maps a person's feet from the image onto the floor. **Кадрыг бүхэлд нь талбай гэж авах** is a quick single-camera test; it does not align opposite cameras automatically. Recalibrate after moving/rotating a phone.
5. Walk through the area and clap near alternating phones. Anonymous person markers move on the field. Eight sectors show server-measured levels 1–5; loud sectors' spectators clap and cheer, and the dominant side is highlighted. The owner can expand the camera previews to see actual received images and detection boxes. **Demo дуусгах** stops the room and all connected captures. The room otherwise expires after two hours.

For an easier first presentation, use one phone's camera and microphone and the second phone's microphone only. A room supports up to eight devices, with each assigned to one of eight sectors. **Үзэх холбоос хуулах** creates a read-only audience link; the phone link allows sending measurements. Treat the owner key and phone links as temporary passwords.

The data path is:

```text
Phone JPEG frames (1/second) → naadam-api / SensorRoom
                                  ↓ latest frame, protected by owner key
                             laptop YOLO11n → person bounding boxes
                                  ↓
                     SensorRoom → floor projection + camera fusion + tracking
                                  ↓ authenticated SSE
                             /sensors.html stadium

Phone raw PCM (8 kHz, signed 16-bit, 0.5-second chunks)
    → SensorRoom → DC-removed RMS / dBFS → per-phone noise-floor comparison
    → eight sector levels and dominant side → the same SSE stream
```

The frontend does not infer people or calculate its own sound level. The Python companion performs person detection; Cloudflare performs projection, camera fusion, short-lived geometric tracking, audio calculations and streaming. No paid AI service or camera identification markers are required. Position updates sample frames, rather than transport a full-rate video call. Approximate tracking can swap anonymous IDs when people cross or obscure each other; it is not stadium-grade tracking. Independent phone microphones are not calibrated sound-pressure meters: the comparison uses increases above their individual baselines, not absolute dB SPL. At least two live microphone sectors and a meaningful difference are required to call one side louder. Disconnected cameras/microphones expire from the display.

When filming a video on another screen, make that video full screen and aim close enough for a whole person to be clear in the phone preview. Uploads now retain up to 960 pixels on the long edge, with JPEG quality reduced automatically to stay within the existing 250 KB limit. YOLO defaults to `--imgsz 960 --confidence 0.25`; `--imgsz 640` is available for a slower computer, and confidence may be raised up to 1 to filter weaker detections. Restart `npm run vision` after updating its code. The old defaults were 640 pixels and 0.35 confidence, which lost small people in a synthetic screen-camera regression check.

The camera status on both the phone and owner page separates **no frames**, **detector offline**, **waiting for a processed frame**, **old results**, **processed with zero people**, **people found but no field calibration**, and **people outside the selected floor area**. A YOLO heartbeat alone is never shown as proof of a successful detection. Per-camera snapshots include result timestamps, detected/inside counts, processed-frame count and incoming image dimensions. The stadium total counts mapped tracks, so its label is **Талбайд харагдах хүн**. For a quick one-camera screen test, choose **Кадрыг бүхэлд нь талбай гэж авах** after yellow detection boxes appear. A clip with a moving camera changes the floor geometry and needs recalibration.

Only the latest JPEG per device is held temporarily in Durable Object memory and removed within eight seconds. Raw audio is processed and discarded; images/audio are not archived in D1, disk or object storage. Room capabilities and camera calibration persist for reconnection. Device captures stop when the phone page is hidden or leaves; restart explicitly after returning. No media capture starts on page load.

Sensor endpoints use `Authorization: Bearer <room capability>` (URLs carry capabilities in fragments, not query strings):

| Endpoint | Purpose / access |
| --- | --- |
| `POST /api/sensors/rooms` | Create a two-hour room and owner/publisher/viewer capabilities |
| `GET /api/sensors/:code/state`, `GET .../events` | Current state / SSE; any valid room capability |
| `POST .../devices`, `DELETE .../devices/:id` | Register/remove a camera or microphone; publisher or owner |
| `POST .../devices/:id/config` | Four corners, sector or audio recalibration; publisher or owner |
| `PUT .../devices/:id/frame?seq=1&w=480&h=640` | Bounded JPEG upload; publisher or owner |
| `PUT .../devices/:id/audio?seq=1&calibrate=1` | Raw little-endian PCM; publisher or owner |
| `GET .../vision/jobs`, `GET .../devices/:id/frame?id=...` | Latest frame metadata/image; owner only |
| `POST .../vision/heartbeat`, `POST .../vision/results` | Companion status and detections; owner only |
| `DELETE /api/sensors/:code` | End room and stop publishers; owner only |

`naadam-api/src/sensor-analysis.js` contains the pure audio/geometry/tracking functions; `sensor-room.js` owns the live room and protected media transport. `naadam-vision/worker.py` runs YOLO; `scripts/vision.mjs` sets it up. `naadam-front/public/sensors.html`, `js/sensors.js`, `js/pcm-worklet.js` and `css/sensors.css` implement the separate UI and phone capture. QR generation stays on the device, with the MIT-licensed `qrcode-generator` dependency copied by the build script.

Deploy the API first, then the frontend; the API's **v5** migration creates the new `SensorRoom` Durable Object binding. This feature does not change the existing D1 registries. The Python companion runs on a laptop; pushing the Workers does not start YOLO in Cloudflare.

## Wrestler database and preparation

The `wrestlers` SQL table contains exactly 512 registrations with stable numeric IDs (`0`–`511`). The original nine champion profiles and seven fictional stadium participants keep their IDs. Another 496 fictional wrestlers provide a mixture of state, aimag and sum titles. Fictional profiles are marked `isDemo: true` and labelled as demo wrestlers in the profile drawer. The existing champion facts are carried over from the project; this roster is a teaching dataset across different eras, not an official tournament entry list.

`naadam-api/migrations/0001_wrestlers.sql` creates the D1 `wrestlers` table and inserts the 512 complete profiles. The `name` and `name_en` columns are editable directly in D1 Studio; the `profile` JSON column stores the full biography. Other searchable fields include `rank`, `rank_level`, `is_demo` and `featured`. The first migration was generated from the original roster after checking it against all 512 profiles on the deployed site. The former `wrestlers.json` file has been removed; the runtime reads D1.

Wrangler records applied migrations in D1's `d1_migrations` table, so repeated migration commands and deploys do not replace edited records. Add a new numbered SQL migration for later schema/data changes; editing the JSON seed or an already-applied SQL migration will not update the live database. Local and remote D1 migrations are separate:

```bash
npm --prefix naadam-api run db:migrate
npm --prefix naadam-api run db:migrate:remote
```

The backend handles `/api/wrestlers*` directly using D1 prepared statements. `WrestlingArena` reads the registered IDs and names from D1 when its tournament starts. Comments and subscriptions continue to use `NaadamRoom`. The previous Durable Object wrestler table is retained as an old copy and is no longer queried by the updated backend.

To inspect deployed data, open **Cloudflare → D1 SQL database → naadam-db → Studio**. Useful queries:

```sql
SELECT COUNT(*) AS total_wrestlers FROM wrestlers;
SELECT id, name, rank, rank_level FROM wrestlers ORDER BY id;
SELECT rank_level, COUNT(*) AS total FROM wrestlers GROUP BY rank_level;
```

For local inspection, open the D1 binding in Local Explorer while the dev server is running. `npm --prefix naadam-api run db:count` inspects the standalone API's local database. To inspect the combined dev session's database, run `npx wrangler d1 execute naadam-db --local --persist-to ../naadam-front/.wrangler/state --command="SELECT COUNT(*) AS total_wrestlers FROM wrestlers"` from `naadam-api`.

The frontend no longer stores profiles in `data.js`. On startup it fetches nine small summaries for the home page. When a wrestling field becomes active, it prepares up to 32 participants' full profiles in a batch before showing their markers. If the stream introduces a new participant ID, that participant is prepared before its marker changes. Requests for the same ID share in-flight work; full profiles stay in memory for five minutes, and cached clicks open immediately without another API request. Portraits are warmed in the background. Failed preparation offers a retry without displaying incomplete participants. If preparation is slow, intermediate frames are discarded so the browser resumes with the newest positions.

The profile drawer works for fictional wrestlers too. Hovering either wrestler or the line between a pair opens a magnified live bout with a profile on each side. Clicking/tapping the pair pins this view; **Дэлгэрэнгүй** on either card opens that wrestler's prepared full profile and retains the compact bout panel. The main stadium and the Live wrestling tab display the same tournament, participants and outcomes.

## 512-wrestler simulation

Open `/#wrestling` for normal speed or `/?speed=10#wrestling` for a quick demonstration. The stadium's speed selector offers 1×, 5× and 10×. Each speed has a separate shared tournament; changing speed joins that tournament rather than restarting the other viewers' run.

- All 512 D1 IDs participate exactly once in round 1. The nine rounds contain **256, 128, 64, 32, 16, 8, 4, 2 and 1 bouts**: 511 bouts and one undefeated champion.
- At most **16 bouts / 32 wrestlers** occupy the stadium, including the brief result animation. Waiting pairs enter as individual slots become free.
- Pairings, winners and bout lengths are seeded random demo data. Each bout takes 6–14 simulated seconds, so bouts finish independently. A fallen wrestler and the winner remain visible for two simulated seconds before leaving.
- Only winners advance. A new round starts after every bout in the previous round has finished and its results have cleared, followed by a four-second interval. No second-round bout overlaps the first round.
- A complete demo takes roughly 8–9 minutes at 1×, or about 50 seconds at 10×. The tournament finishes on its champion screen; **Шинэ демо** starts a fresh seed after completion.

`src/wrestling-demo.js` is a deterministic scheduler and position generator, not a list of repeated frames. `WrestlingArena` stores a run ID, random seed, speed and start time in Durable Object storage. It reconstructs the same schedule from that seed after eviction or restart. Elapsed wall time drives the state even with no viewers connected; reloading or reconnecting joins the current state without rerolling results. The backend sends snapshots every real second while viewers are connected, with gentle movement, bout IDs, wrestler IDs, winner/fallen states, round counts, recent results and crowd levels. Future winners are never exposed in the stream.

The frontend renders those snapshots and does not calculate independent outcomes or replay a local fallback. A broken connection reconnects through EventSource to the same server clock. A compact HUD shows the round, active bouts, remaining wrestlers and progress; below the stadium are nine round buttons and clickable recent results. Selecting a round shows its latest 64 results; the results API can page through the rest.

Wrestler markers transition over the full one-second update interval; their pair connections and lightning move with them. A new pair resets only its own slot's positions and trail, so it cannot interrupt other active bouts. The stadium and Live view share a tiered crowd with a mixture of everyday clothing, deels and traditional hats. Spectators remain visible when quiet and animate as crowd levels rise. The phone demo shares the same clothing illustrations and one-second marker transitions. Reduced-motion settings disable these transitions.

The bout close-up uses the received `approach`, `grapple`, `separate` and `finished` phases to illustrate full-body wrestlers moving apart, approaching, taking/releasing grips, winning and falling. It combines phase-specific poses with the current field distance; it is a schematic illustration rather than a reconstruction of a specific real technique. Names, titles, hometowns, birth years and title counts use the already prepared D1 profiles. The preview stays current through SSE without requesting profiles again. It closes if that slot's bout or participants change. Hover/focus previews can be pinned, touched, closed with Escape, or followed to a full profile. Keyboard users can press Enter/Space to pin and Tab to enter the preview controls. Switching Live sport tabs destroys the old field, preview and listeners.

## 100-horse registry and race map

Open `/#racing`. Migration `naadam-api/migrations/0002_horses.sql` adds exactly 100 fictional horse registrations to the D1 `horses` table, including the original six horse names. Each registration has a stable ID, bib number, Mongolian/English name, coat, marker color, trainer, rider, home region and simulated stamina. These records are read from D1 rather than stored in frontend `data.js`.

```sql
SELECT COUNT(*) AS total_horses FROM horses;
SELECT bib, name, trainer, rider, origin FROM horses ORDER BY bib;
```

The 100-record roster is reused to demonstrate three **separate fictional races** for the existing age tabs; it is not an official age-qualified entry list. Every age tab displays all 100 horses. Each race is a schematic 18 km course at 12× demo speed. The backend calculates independent pace variations and finish times, orders finishers by their crossing times and keeps that order as other horses arrive. It never reveals future finish times in a snapshot. The first three finishers trigger the podium, and a new seeded race begins every 200 real seconds after a short finish interval. The saved seed and start time let a reconnect or server restart resume the same race without changing outcomes.

The overview groups the 100 horses into five packs by current rank (1–5, 6–10, 11–25, 26–50 and 51–100). Each pin shows the pack's mean distance. Select a pin, **Эхний 5** or a range in **Багц сонгох** to zoom in and follow those places as horses overtake. The bib markers use small offsets across the road to separate close runners. Hover or focus a bib for a live card with rider, rank, speed, distance covered and gap to the leader. On a touchscreen, tap once to preview and again to follow. Select a bib or sidebar row to follow that horse by ID and inspect its D1 profile. Select the same map pin again to return to its current pack. **Бүтэн зам** restores the overview. The main and Live racing maps share the selection. Zoom between 1× and 8× using +/−, pinch or Ctrl/Command + wheel. Drag to pan when zoomed in manually.

The dashboard below the map follows the same selection. The server derives each horse's 1 km split speeds from simulated crossing times adjusted for the 12× clock. Each snapshot includes only completed segments in each horse's `splits` array, in km/h. No extra D1 writes or requests are needed. A chart point averages the speeds of the current selection's horses that have completed that segment. Hover, focus or tap it to see the sample size and change from the previous kilometre. A dashed line shows the whole field when following a pack or horse. Current speed statistics exclude finishers. After the entire selection finishes, the dashboard uses each horse's full-distance average.

Pause freezes only the current viewer's display. The server keeps running; resume immediately applies its newest frame. There is no independent browser race generator. SSE reconnects to the server's shared clock after a connection failure. `src/racing-demo.js` owns the mock movement; `src/racing-arena.js` owns persistence and streaming.

### Horse race replay

On `/#racing`, choose an age class and open **Replay**. The archive lists start times in Ulaanbaatar time and durations on the 12× demo clock. Choose a race and press **Үзэх**. Use pause, the timeline or 1×/2×/5×/10× playback. The map, horse cards, rankings and speed chart all use the selected second. **Шууд руу буцах** resumes the latest live frame. Changing age or leaving the page also exits replay.

For each race accessed through the live stream or state API, `RacingArena` schedules a finish alarm and saves the demo plan to Durable Object storage. After the final crossing the alarm samples the same plan at whole seconds, including the portion before the first viewer joined. It writes one JSON file in `racing/v1/{division}/` in R2. The file holds one roster with split speeds and finish times, plus each second's ordered horse IDs, progress, speed and completed split counts. Repeated alarms use the same object key. Races with no viewers or state requests do not start new archive jobs.

For the first replay, open the race and allow all 100 horses to finish, then refresh the archive list. Local Wrangler uses its own simulated R2 bucket. The deployed API serves demo replay data through read-only routes. The bucket itself stays private. The list limit does not expire archived files.

## 50 archers and automatic TARGET VIEW

Open `/#archery`. D1 migration `naadam-api/migrations/0003_archers.sql` adds 50 fictional registrations: **25 men and 25 women**. It preserves the original twelve demo names. Each profile has a stable ID/bib, name, gender, home aimag, title, club, birth year, experience and simulated skill. No archer roster is stored in frontend `data.js` or `app.js`.

```sql
SELECT COUNT(*) AS total_archers FROM archers;
SELECT gender, COUNT(*) AS total FROM archers GROUP BY gender;
SELECT bib, name, rank, aimag, club FROM archers ORDER BY bib;
```

The demo starts automatically after the splash opens. Each division has 25 participants and **four rounds of four arrows per person**: 16 arrows each, 400 arrows per division. This shortened format is for the teaching demo, not an official competition rule set. The existing distances are retained: 75 m for the men's demo and 65 m for the women's demo. All four rounds finish before a champion is shown. Rankings use hits, then accuracy while participants have unequal arrow counts, then bib number; final ties are settled by bib in this demo.

Default speed is 5×, about 2 minutes 11 seconds per division. Select 1× (about 10 minutes 55 seconds) or 10× (about 66 seconds) in the sidebar, or use `/?archerySpeed=10#archery`. Each gender/speed combination has its own shared room. The backend's seeded plan owns all shot outcomes, normalized impact coordinates, target indices, wind and scores. `ArcheryArena` saves the seed and start time, so reconnects and restarts resume that timeline without rerolling results. Only completed shot outcomes are exposed. Snapshots include all 25 prepared profiles and scores, the latest 20 shots, the last archer's four-arrow volley and events since the preceding broadcast.

TARGET VIEW has a full-field camera and a closer target camera. It depicts a 30-sur wall, a traditional archer, a perspective shooting lane, an arrow trajectory, impact marks, falling sur and judges calling "Уухай!". The camera defaults to the closer view on phones. At faster speeds, the view animates the newest shot each frame while the server accounts for every arrow; it never replays a backlog of old shots. Reduced-motion mode shows the result immediately.

Search the 25-person division by name, bib, aimag, title or club. Selecting a row shows that archer's full D1 profile and scores for each round; **Одоогийн харваач** returns the detail card to the active participant. Pause freezes the local view while the backend continues; resume catches up to the newest frame. **Шинэ demo** appears after completion. The Live archery tab uses the same stream and results. The browser opens the archery stream only while the archery page or Live archery tab is active.

## Folders

```text
naadam-api/
  data/festival.json       existing festival summary
  migrations/0001_wrestlers.sql  D1 schema and the complete initial 512-profile dataset
  migrations/0002_horses.sql    100 fictional horse registrations
  migrations/0003_archers.sql   50 fictional archer registrations
  src/index.js            API routing
  src/wrestlers.js         D1 summaries and full-profile queries
  src/room.js             persistent comments, likes, subscriptions and chat SSE
  src/horses.js           D1 horse registry and profile API
  src/racing-demo.js      deterministic pace and finish order for 100 horses
  src/racing-arena.js     shared race clock, persistence and SSE
  src/race-replays.js     archive encoding and private R2 access
  src/archers.js          D1 archer profile API
  src/archery-demo.js     four-round automatic shot plan and score calculation
  src/archery-arena.js    shared archery clock, persistence and SSE
  src/responses.js        JSON/body handling and SSE cleanup
  src/wrestling-demo.js   deterministic 512-wrestler scheduler and positions
  src/wrestling-arena.js  shared clock, persistent run, results and wrestling SSE
  wrangler.jsonc          backend Worker, D1 binding and Durable Object configuration
  test/index.spec.js      API integration checks
  test/tournament.spec.js tournament invariants and deterministic resume checks

naadam-front/
  public/index.html       page skeleton
  public/css/             styles
  public/js/              routing, sport views, language, theme and crowd animation
  public/js/wrestlers.js  API summaries and deduplicated profile cache
  public/js/racing.js     race packet validation, roster filters, rank groups and statistics
  public/js/race-map.js   map camera, pack pins and zoom controls
  public/js/race-replay.js   archive browser, playback and seeking
  public/js/race-dashboard.js   speed chart and live statistics
  public/css/racing.css   responsive race map, roster and selected-horse card
  public/js/archery.js    archery stream, controls, search and profile display
  public/css/archery.css  TARGET VIEW, camera controls and archer standings
  src/index.js            /api proxy to the backend
  scripts/build.mjs       verifies frontend assets and removes the obsolete fallback
  wrangler.jsonc          frontend Worker, static assets and API service binding
```

Edit tournament timing and positions in `naadam-api/src/wrestling-demo.js`. The frontend consumes SSE only; no tournament generator is copied into browser assets. See `naadam-front/test/tournament.test.mjs` for checks that every generated frame satisfies the frontend protocol.

## Deploy to Cloudflare

Install both projects' dependencies using the commands above, then sign in:

```bash
cd naadam-api
npx wrangler login
cd ..
```

Before deploying the replay feature, enable R2 under **Storage & databases → R2 → Overview** in the Cloudflare account that owns `naadam-api`. Create the private bucket `naadam-replays` once. The `RACE_REPLAYS` binding is in `naadam-api/wrangler.jsonc`. The frontend uses its existing API service binding. No public R2 endpoint or browser credentials are needed.

Deploy the backend first, followed by the frontend:

```bash
npm run deploy:api
npm run deploy:front
```

The backend's `predeploy` script applies pending D1 migrations remotely before deploying. The repository is configured for the existing `naadam-db` database in this project's Cloudflare account. When deploying to another account, create its own database with `npx wrangler d1 create naadam-db` from `naadam-api` and replace `d1_databases[0].database_id` with the returned ID. Database IDs are configuration identifiers, not secrets.

The backend configuration preserves `NaadamRoom` through migration `v1`, adds `WrestlingArena` through `v2`, `RacingArena` through `v3`, `ArcheryArena` through `v4` and `SensorRoom` through `v5`. Wrangler applies the Durable Object migrations during deployment; existing comments and subscriptions remain in their original class. The backend's `npm run deploy` applies pending D1 migrations, including the horse and archer tables, before publishing the Worker. The frontend's `API` binding points to the Worker named `naadam-api`. Both Workers must belong to the same Cloudflare account. If you change the backend name, update the frontend's `services[0].service` value too.

Open the **naadam-front** deployment URL. Verify `/api/health`, then open `/#wrestling`. Comment and like requests are processed by the backend through this frontend URL.

To connect a purchased domain, open the deployed **naadam-front** Worker in the Cloudflare dashboard, then **Settings → Domains & Routes → Add → Custom Domain** and enter your domain. The domain's zone must already be active in that Cloudflare account. The backend continues to work through the existing service binding.

For Git-based deployment, commit and push the prepared code from the repository root:

```bash
git add -u
git add naadam-api naadam-front naadam-vision scripts README.md package.json
git commit -m "Prepare frontend and API for Cloudflare"
git push origin main
```

In Cloudflare, open **Workers & Pages → Create application → GitHub** and select `cldy429/ICSI469`. Connect the same repository to two Worker projects with these settings:

| Worker | Root directory | Build command | Deploy command |
| --- | --- | --- | --- |
| naadam-api | `naadam-api` | leave empty | `npm run deploy` |
| naadam-front | `naadam-front` | `npm run build` | `npx wrangler deploy` |

Use `main` as the production branch and keep the Worker names exactly as shown. For the existing API Git integration, update its Deploy command to `npm run deploy` to run D1 migrations before future deployments. The build token needs D1 write access to apply migrations, as well as access to deploy the Worker. Deploy `naadam-api` successfully before creating `naadam-front`, because the frontend's service binding requires the backend to exist. For existing Workers, connect the repository under **Settings → Builds → Connect**.

Set the frontend's Build command explicitly in the dashboard: Workers Builds does not honor the Custom Builds settings in Wrangler configuration. Once both projects are connected, pushes to `main` trigger automatic deployments. Deploy the updated API before the frontend when introducing a new stream schema. See the [Cloudflare Git integration](https://developers.cloudflare.com/workers/ci-cd/builds/) and [build configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) documentation.

## Check before deploying

```bash
npm test
npm --prefix naadam-api run check
npm --prefix naadam-front run check
```

The check commands build the deployment packages locally using `wrangler deploy --dry-run`.

## Screens

- **Home:** a photo introduction, three sport entries, a compact champion directory and collapsible viewer comments. Warm paper, copper red and deep blue colors, geometric border ornaments, line icons and framed buttons are defined in `public/css/naadam.css` and `public/js/identity.js`. New visitors start in light mode; saved theme preferences remain available. Photo credits are shown in the caption and a shared sources section.
- **Wrestling:** an overhead stadium uses the same preview dimensions as racing and archery, with round progress and completed results in the sidebar. It streams a complete 512-wrestler, nine-round tournament with up to 16 simultaneous bouts. Each pair remains connected by a line, with a lightning effect during grappling. Winners glow and fallen wrestlers rotate and dim before leaving the field. The crowd meter runs from 1 to 5. Spectators clap, shout and raise their hands; a level-5 win produces shout bubbles with the winner's name. Named markers vary in size, color and symbol by rank. Tap a wrestler to open their prepared profile and the compact pair panel.
- **Racing:** a zoomable 18 km course with live rank packs, individual horse tracking, a searchable roster and per-kilometre speed statistics. The first three finishers appear on the podium in their crossing order.
- **Archery:** 50 D1-backed fictional archers, divided into 25 men and 25 women, automatically shoot in a shared server demo. The visual shows the full field or the target close-up, arrow flight and impact, falling sur and judges' "Уухай!". The sidebar has speeds, local pause/resume, current arrows, searchable standings and a profile card with scores per round. A champion appears after all 400 arrows of a division finish.
- **Live:** Wrestling / Racing / Archery tabs, a LIVE badge and timer, a scoreboard, field notes and viewer comments. The "Live үзэх" button in a wrestler's profile opens this page and follows that wrestler. Audience counters, paid plan offers and estimated win probabilities have been removed.

## Controls

- Navbar: Нүүр, Бөх, Морь, Сур харваа, Шууд, Камер дуу. Language and theme switches are on the right; phones use a menu button. Камер дуу opens its own real-measurement page.
- Each sport's field toolbar has a **Томруулах** control. It expands that same field to fill the viewport below the header without recreating its SVG or interrupting the stream. **Багасгах** or **Escape** restores the preview and focus; navigation also closes the expanded view. Preview height is shared across all three sports and adapts to screen size.
- Wrestling: select 1×, 5× or 10× in the stadium HUD. Bouts and rounds advance automatically on the server. Tap a marker or result name to inspect a profile; the compact pair panel has a close control. After the champion is decided, "Шинэ демо" starts another shared tournament at the selected speed.
- Racing: pause/resume the local display, select a horse, search by name/bib/people/region, choose a rank group, the leading ten or all 100, or choose an age-class demo.
- Archery: men / women, 1× / 5× / 10× automatic demo, pause/resume, full-field/target cameras, searchable profiles and a new demo after completion.
- Sound button turns on the synthesized crowd, hoof and arrow sounds.

## Tech

Vanilla JS ES modules, inline SVG with CSS transitions, WebAudio, Cloudflare Workers, Cloudflare D1, Server-Sent Events and SQLite-backed Durable Objects.

## Sources

Champion facts and the 2026 results: Mongolian Wikipedia pages of each wrestler and "2026 оны улсын наадмын бөх барилдаан"; [Wikipedia, Mongolian wrestling](https://en.wikipedia.org/wiki/Mongolian_wrestling). Archery rules: [mn.wikipedia, Сур харваа](https://mn.wikipedia.org/wiki/Сур_харваа) and [enaadam.mn](https://enaadam.mn/about/national-sport/archery). The archers in the archery game are fictional. Photos: Wikimedia Commons, with author and license shown on the page.

## Connecting real event data

Replace the mock position calculation in `naadam-api/src/racing-demo.js`, coordinated by `RacingArena`, with an authorized telemetry adapter. `/api/racing/state` shows the complete `schemaVersion: 2` contract: a stable `runId`, `age`, `generatedAt`, total/distance/finish counts and 100 uniquely identified horse profiles with bib, progress (0–100), speed (km/h), current rank and `finishedAt` (null until crossing). Map detected tracks to the D1 IDs; normalize distance to progress and preserve authoritative finish order. Set `demo: false` only for a real feed. The current 18 km route is illustrative and must be replaced with measured course geometry for geographic tracking.

For archery, replace `src/archery-demo.js` with verified shot/score ingestion coordinated by `ArcheryArena`. `/api/archery/state` demonstrates its `schemaVersion: 1` snapshot: stable `runId`, gender, speed, timestamps, round, completed/total arrow counts, 25 profile/score records, ranking, current participant and recent completed shots. Each shot has an increasing `seq`, registered archer ID, round and arrow indices, wind, hit flag, normalized impact coordinates and a sur index (0–29 only for hits). Keep official scoring and storage separate from the current seeded teaching simulation.

The separate `/sensors.html` demo implements real camera-frame ingestion, person detection through the laptop companion, floor projection and microphone analysis. It does not identify D1 wrestlers or infer bout winners. The wrestling page continues to use its simulation. To connect actual tournament scoring later, add a backend adapter at `WrestlingArena` to map detected tracks to the registered D1 wrestler IDs, normalize coordinates, calculate verified bout outcomes and round state, then emit the same complete `schemaVersion: 2` snapshots. Persist official outcomes separately when integrating real scoring; the current seed-based generator is only a demo.

`/api/wrestling/state` provides a complete example of the protocol. Important fields are `runId`, increasing `sequence`, `generatedAt`, `second`, `round`, `rounds`, `completedBouts`, `remainingWrestlers`, `champion`, `bouts`, `recentResults` and `events`. `bouts` has zero to 16 entries with unique `slot` values from 0 to 15 and no duplicate active wrestler IDs. Each entry has a stable bout ID, phase and two wrestlers. Positions are percentages on the stadium map, with X increasing right and Y increasing down in the landscape view. An individual bout entry looks like:

```json
{"id":"r1-b1","round":1,"slot":0,"phase":"grapple","startedAt":0,"endedAt":null,"winner":null,"loser":null,"wrestlers":[{"id":0,"state":"wrestling","x":19,"y":14},{"id":1,"state":"wrestling","x":25,"y":14}]}
```

Use `phase: "finished"`, `winner`/`loser` IDs and the corresponding `state: "winner"` / `"fallen"` after a result. Each frame also contains `crowd`, for example `{"level":5,"event":"win","winner":0,"chant":"Бат-Эрдэнэ давсааан"}`. The level is an integer from 1 to 5; `event` is `"move"`, `"win"` or `null`. During a level-5 win, the chant alternates between two or three randomly selected spectators. A future microphone feed can supply this crowd level instead of the dummy generator.
