# The Moon Is Following Your Car

## Overview
A playable post about why the Moon seems to follow your car: guess first,
drive immediately, race everything outside your window, then try to shift
the Moon by its own width. Ends with a sandbox.

## How it plays
1. **Hook + guess** — "Is it chasing you, or are you just small?" Predict
   before any explanation.
2. **Drive** — the scene is already moving at 60 km/h on load (paused only
   under reduced-motion). Speed slider, Floor it, Pause, Reset trip.
3. **The race** — live angular-speed bars (log scale, labelled as squished)
   for a streetlight (10 m), hills (2 km), a plane (10 km) and the Moon
   (384,400 km) at your current speed.
4. **The aha** — drive 10 / 100 / 1,000 km and watch the Moon barely shift.
   Shifting it by its own width (~0.5°) takes ~3,355 km; shifting a
   streetlight by the same angle takes ~9 cm.
5. **Sandbox** — place a streetlight, tree, mountain, plane or the Moon
   anywhere from 5 m to the Moon (log slider) and drive past it.

## How to Run
No build steps or dependencies. Open `index.html` in a browser or serve with:
`python3 -m http.server`

## Model
Angular rate = speed / distance (radians/s, displayed in degrees/s), using
real distances. At 60 km/h: streetlight (10 m) ≈ 95.5°/s, hills (2 km)
≈ 0.48°/s, Moon ≈ 0.0000025°/s. Driving 10 km changes the direction to the
Moon by ≈ 0.0015°. A streetlight sweeps ~38 million times faster than the
Moon at any speed. Canvas scroll speeds and race bars are compressed
(log) so slow layers are visible; every printed number is real.

## Simplifications
- Flat road, constant speed, straight-line driving.
- Screen distances and bar lengths are compressed.
- Moon treated as a fixed direction 384,400 km away, ~0.5° wide.

## Files
- `index.html`
- `styles.css`
- `app.js`

## Status
DRAFT prototype. Author must rewrite all copy in own words and review/edit
the code before submission. Rebuilt 2026-12-21 in the featured-explorable
style (hook, guess, play, aha, sandbox). Free-model attempts that day:
Z.ai glm-4.7-flash returned empty then HTTP 429; OpenRouter
z-ai/glm-5.3:free returned HTTP 429; both stopped, rebuild written directly.
