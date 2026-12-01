# KAS Infotech: website

Single-page marketing site for KAS Infotech, a technology company in Kathmandu, Nepal.
Plain HTML, CSS and JavaScript. No build step, no dependencies.

## Run locally

```sh
python3 -m http.server 4173
# open http://localhost:4173
```

## Structure

| File | What it holds |
| --- | --- |
| `index.html` | All page content and the SVG icon sprite |
| `styles.css` | Design tokens, layout, motion, responsive and reduced-motion rules |
| `script.js` | Springs + shared ticker, 3D globe, 3D project ring, scroll effects, terrain flyover, Pulse tabs, chat |
| `assets/img/` | Photos (see credits) |

## Interactive pieces

- **Hero globe** (canvas): drag anywhere in the hero to spin it. Arcs fly from Kathmandu to client cities.
- **3D project ring**: drag or flick, then it springs to the nearest project. Arrow buttons work too. Pauses on hover.
- **Capability frames**: 3D tilt with depth-layered parallax on mouse move. Code, terminal and charts animate in on scroll.
- **KAS Pulse dashboard**: unfolds in 3D as you scroll; tabs use a clipped duplicate for a seamless active state.
- **Terrain flyover** (canvas): a wireframe Kathmandu valley; move or drag across to steer and speed up.
- **Live clocks**, like buttons, a draggable blog rail and a scripted chat assistant.

All motion respects `prefers-reduced-motion`, and hover effects only run on devices with a fine pointer.

## Placeholder content to replace

The copy, project names, case-study numbers, review rating, and email addresses are placeholders written for the design.
Swap in real portfolio items, verified metrics, and real contact details before launch.

## Image credits

All photos are from [Pexels](https://www.pexels.com) under the [Pexels License](https://www.pexels.com/license/) (free to use, no attribution required).
Source photo IDs: 10982588, 32343708, 29870940, 29269990, 15404020, 34775561, 29053940, 6424590,
34803985, 6424588, 17489150, 17489160, 17323801, 6805161, 29267514, 6140702, 4199524, 8475148, 11454844,
40757706, 5452291, 41008383.
