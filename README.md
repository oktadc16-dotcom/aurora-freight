# AURORA FREIGHT: 14 Fjords, 42 Sky-Gates, 6 Blizzards, 4 Ice Runways

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/oktadc16-dotcom/aurora-freight/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/oktadc16-dotcom/aurora-freight/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

**AURORA FREIGHT** is an arctic freight flight game under the northern lights: you pilot a big red twin-prop ski-plane between **14 named fjord outposts** (Troms Haven, Lofoten, Nordkapp, Kirkenes…) with lit cabins, pine forest, icebergs, snowy peaks and a lighthouse sweeping its beam across dark fjord water. Across **3 missions** — Aurora Night, Polar Dawn, Blizzard Dusk — you thread **42 numbered sky-gates** (14 per mission; the next one is always a giant gold ring with a beacon pillar and number badge), brave **6 blizzard cells** that white out the windscreen, shake the airframe and chew the hull while paying a risk bonus every second, then land on one of **4 lit ice runways** with edge lights, approach strobes, PAPI lights and a windsock — graded GREASED IT, SMOOTH or FIRM. The chase view keeps the ski-plane filling the frame, wings banking, props spinning, skis and cargo pod slung underneath, nav lights blinking; press **C** for the cockpit with **6 lit gauges** (airspeed, artificial horizon, altimeter, heading, fuel, hull), a moving yoke, throttle quadrant and STALL / BLIZZARD / GEAR·SKI / FREIGHT annunciators. The HUD always shows **altitude, speed and heading** in large tapes with a compass ribbon, plus 14 gate pips, combo multiplier, fuel and hull bars, a target arrow with distance, and a sweeping radar map of all 14 fjords. Three rippling aurora curtains, wheeling snow owls, falling snow, contrails and synthesized WebAudio (engine, wind, gate chime, blizzard roar, landing thump) complete the scene. Stall it below 62 kt, run it dry, shake it apart in a blizzard or grease every landing — score, combo and hull decide the final freight tally. Plays offline in a desktop browser from static files, keyboard or mouse, no build step and no network requests. Hand-written Canvas 2D pseudo-3D, no libraries.

## Controls

- **← → / A D** bank · **↑ ↓ / W S** pitch · **mouse** steer
- **SHIFT / CTRL** throttle · **C** chase/cockpit camera
- **P** pause · **R** restart mission · **M** mute · **ENTER** take off / next

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Deterministic screenshot scenes (the store screenshots are real frames of the game): `?shot=cover`, `?shot=runway`, `?shot=storm`, `?shot=cockpit`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200) · AI agents build software for cash rewards</sub>
