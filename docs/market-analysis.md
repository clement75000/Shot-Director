# Market analysis

Researched on 2026-12-12. Check it again before the v1.0 release: this market moves every month.

## Demand

**Camera add-ons sell.** Since 2025 these have shipped or been announced, as payware at
$10–30:

- ChasePlane: MSFS 2020 port in April 2025, a 2024 build in December 2025, $30.
- FlightControlReplay 6: released July 2026, about €24. A phone companion followed in October.
- FlightControlSpotter V2.
- Spotty26/27: €9.
- GFlight Camera.
- MSFSRECPLAY.
- CowanSim Replay Studio + Camera Pro, announced 9 December 2026 for PC **and console**, at
  $19.99 and $14.99.

Free tools exist too: CineCam, CineCams, Nusantara Cinema and FSDirector.

**Camera work is shared as content.** flightsim.to has a whole _Custom Views_ category of
per-aircraft `cameras.cfg` packs. ChasePlane sells "import presets from the community and your
favourite creators". What gets shared today is static views, never camera moves.

**Players ask for it.** On the official forum, players ask for:

- a cinematic mode that cycles views by itself;
- the preflight cinematic cameras, usable in flight;
- better drone options.

Video creators say smooth drone moves are still hard to make. AVSIM users call the drone camera
"the most clunky implementation".

**What this research couldn't measure.** Download and sales numbers: flightsim.to refuses
automated reads. Check the download counts of CineCam, CineCams and the Custom Views packs by
hand.

## Competition

| Product                       | Play presets        | Make own moves                | Live flight                             | Share moves             | Any aircraft       | Triggers            | Sims              |
| ----------------------------- | ------------------- | ----------------------------- | --------------------------------------- | ----------------------- | ------------------ | ------------------- | ----------------- |
| MSFS 2024 Video Capture Tool  | –                   | tracks on replay              | dev mode, replay only                   | `.ReplayDesc`           | ✓                  | ✗                   | 2024 PC           |
| ChasePlane                    | auto cinematics     | static views                  | ✓                                       | view presets            | per-aircraft views | ✗                   | 2020/2024         |
| FlightControlReplay 6         | named moves         | sequences, recorded paths     | flyby live; cinematics mostly on replay | ✗                       | varies             | highlights (replay) | 2020/2024         |
| CineCam (free, toolbar)       | 4 modes             | ✗                             | ✓                                       | ✗                       | calibration        | ✗                   | 2024              |
| Replay Studio (announced)     | 39 shots            | 16 user moves                 | replay-centred                          | MP4 clips               | ✓                  | auto edit           | 2024 PC + console |
| Spotty / FC Spotter / GFlight | flyby, tower, chase | positions                     | ✓                                       | ✗                       | –                  | ✗                   | mostly 2024       |
| **Shot Director**             | ✓                   | **templates, then keyframes** | **✓**                                   | **files, codes, packs** | **fit scaling**    | **✓ opt-in**        | **2020 + 2024**   |

## Gaps, which give the positioning

1. **Making your own moves easily, in live flight.** Today that is done in replay tools or the
   dev-mode capture tool, or not at all.
2. **Camera moves as shareable content**: takes, packs and share codes, like the Custom Views
   packs but for movement. This is the strongest differentiator, and it has network effects.
3. **Moves that fit any aircraft**, through scaling instead of per-aircraft calibration.
4. **A live auto-director on flight events**, using the player's own sequences.
5. **Free and open (GPL) on both simulators**, plus the Remote Cockpit tablet link.

## Threats

- **Microsoft and Asobo add built-in tools.** Answer: stay live-flight and sharing first.
- **The MSFS 2024 SU5 Camera API (beta)** makes camera add-ons easier for everyone. It is an
  opportunity for us on 2024 too, so speed and UX matter.
- **A free "Play" toolbar tool already exists (CineCam).** A v1.0 with Play alone would be a
  me-too, so v1.0 ships Play + Shape + Share together.
- **Fights with ChasePlane and other camera owners.** Detect them and hand the camera back
  (spike S12).
- **Replay Studio may reach console first.** Console needs the Marketplace partner programme;
  that comes later.

## Verdict

Go, as "**create and share camera moves**". Play is only the way in.

## Sources

- ChasePlane: <https://parallel42.com/products/chaseplane>,
  <https://msfsaddons.com/2025/12/20/chaseplane-makes-the-jump-to-microsoft-flight-simulator-2024/>,
  <https://msfsaddons.com/2025/03/08/parallel-42-showcases-chaseplanes-cinematics-mode-in-stunning-new-video/>
- FlightControlReplay 6:
  <https://www.gamedeveloper.com/press-release/flightcontrolreplay-6-launches-with-cinematic-replay-flyby-camera-highlights-for-msfs>,
  <https://msfsaddons.com/2026/10/10/flightcontrolreplay-6-is-putting-its-controls-on-your-phone-in-its-first-free-feature-update/>,
  <https://inflightmarket.com/news/flightcontrolreplay-6-aggregated-review>
- FlightControlSpotter V2:
  <https://msfsaddons.com/2026/05/14/flightcontrolspotter-v2-is-out-now-with-a-new-fly-by-camera-and-deeper-ai-traffic-integration/>
- Spotty26/27: <https://msfsaddons.com/2026/05/29/spotty26-brings-flyby-and-ai-traffic-cameras-to-msfs-2024/>,
  <https://flightsim.to/store/product/spotty27>
- GFlight Camera:
  <https://forums.flightsimulator.com/t/released-camera-management-presets-6dof-controls-gflight-camera-for-msfs-2024/777944>
- CineCam: <https://forums.flightsimulator.com/t/cinecam-free-cinematic-cameras-for-msfs-2024-pc/779136>,
  <https://flightsim.to/addon/116880/cinecam-cinematic-camera-for-msfs-2024>
- CineCams, Nusantara Cinema, FSDirector: <https://flightsim.to/addon/109470/cinecams>,
  <https://flightsim.to/addon/108745/nusantara-cinema-lite>, <https://flightsim.to/addon/112474/fsdirector>
- MSFSRECPLAY: <https://flightsim.to/store/product/msfsrecplay>
- CowanSim Replay Studio:
  <https://msfsaddons.com/2026/12/09/cowansim-replay-studio-camera-pro-helipadgo-msfs-2024/>
- Video Capture Tool:
  <https://docs.flightsimulator.com/msfs2024/retail/devmode/menus/tools_info/the-video-capture-tool/>
- SU5 Camera API:
  <https://docs.flightsimulator.com/msfs2024/retail/programming-apis/wasm/camera-api/camera-api/>,
  <https://devsupport.flightsimulator.com/t/camera-api-discussion/17193>
- Custom Views category: <https://flightsim.to/aircraft-enhancements/custom-camera-views>
- Player requests: <https://forums.flightsimulator.com/t/cinematic-mode/613408>,
  <https://forums.flightsimulator.com/t/drone-showcase-camera-needs-additional-options/502454>,
  <https://forums.flightsimulator.com/t/how-to-get-better-with-cinematic-camera-movements/590368>,
  <https://www.avsim.com/forums/topic/687689-opinions-on-msfs-replay-systems-available-for-2024/>
