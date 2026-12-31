# Zaitoon Ashraf IT Park: 3D building and 360° virtual tour

Third Saylani IT Park tour after Ibn-e-Adam and Naya Nazimabad, on the same engine: outside, ground floor, 1st floor and 2nd floor, 47 places in 360° and 15 spaces in the 3D building.

**Open it:** https://tour.hubitstudio.com/it-park-03/ (part of the IT Park portal, which takes the finished website from `docs/` of this repository)

## Folders

| Path | What it is |
| --- | --- |
| `src/` | The tour itself: photos, texts, arrows, design |
| `src/js/tour-data.js` | Floors, places, arrows, info points, and the spaces of the building overview. Usually the only file to edit |
| `src/js/building.js` | The 3D building of the home screen |
| `src/js/kiosk.js` | Home screen, building overview, floor lists, guided tour |
| `photos.json` | Which camera photo belongs to which place |
| `docs/` | The website, made from `src/`. Do not edit by hand |
| `GROUND/`, `FIRST FLOOR/`, `2ND FLOOR/` | Camera originals. Never changed by the scripts |

## Building overview

- Opens with the button on the home screen: numbers, every space by floor, the opened floor in 3D with a pin on each space, and a card with "Enter in 360°".
- Everything comes from `rooms: [...]` of each floor in `tour-data.js`. The numbers are counted, never typed in.
- A space: `{ id, name, type, at: [x, z], r, enter, text }`. `at` is its place in the 3D building (x from left to right, z from back to front, 1 = about 2 m), `r` the size of the light on its floor, `enter` the 360° place that opens. A place belongs to a space with `room: "<id>"`.
- Turn: drag. Zoom: wheel, two fingers, or + and −. Move: right mouse button or two fingers. The third button goes back to the first view. Esc goes one step back.

## What is measured and what is estimated

- Front, right side, sign, doors, steps, planters, garage: measured in the picture of the building given by Saylani IT (evening, from the right corner).
- Position and size of the rooms, depth of the building, back and left side: estimated from the 360° photos. No floor plan was available. With a plan, change `at` in `tour-data.js` and the walls in `building.js`.

## Changing something

1. Edit the files in `src/`, then run `node check-tour.mjs`. It finds broken arrows, missing photos and spaces without a place.
2. New or changed photos: add them to `photos.json`, run `python make-photos.py`, then `python make-phone.py` (the light photos for phones).
3. Website: run `node build-web.mjs`. It makes `docs/`.
4. Kiosk: run `node build.mjs`. It makes `Zaitoon-Ashraf-Tour.html`, the whole tour in one file that works without internet.
5. The sign on the glass is a picture made by `python make-sign.py`.
