# michaelmcphee.github.io

My portfolio site. It is plain HTML, CSS, and JavaScript, served by GitHub Pages. There is no build step, so what is in this folder is exactly what goes live.

## Preview it

From this folder, run:

```
python -m http.server 8000
```

Then open <http://localhost:8000>. Opening `index.html` directly doesn't work, because the drawings load data files.

## Where things are

| Place | What it is |
|---|---|
| `index.html` | The home page, one sheet after another |
| `projects/<name>/index.html` | One page for each project, with its pictures, videos, data, and PDFs next to it |
| `projects/<name>/thumb.jpg` | The project's picture in lists and link previews, 960 × 600 |
| `assets/css/style.css` | All styling. Colours, fonts, and spacing are at the top |
| `assets/css/still.css` | For visitors without JavaScript, who see pictures instead of the moving drawings |
| `assets/js/` | The moving drawings |
| `assets/pdfs/resume.pdf` | Resume. Other places link to this address, so keep the name |
| `404.html` | The page for a wrong address |

## The moving drawings

| File in `assets/js/` | What it does |
|---|---|
| `home.js`, `city.js`, `craft.js` | Sheet 1: the city, the drone, and the drone enlarged |
| `chase.js` | Decides where the drone flies: following, guessing, and searching |
| `flight.js` | Physics and flight controller of the drone, ported from the Python in my [drone repo](https://github.com/michaelmcphee/custom-quadcopter-flight-controller) |
| `beam.js`, `friction.js` | Ball and beam: the video with the logged ball position and the lab's limits, and the steps with and without stiction compensation |
| `drive.js` | Replays the TurtleBot's logged runs on a floor plan |
| `putt.js` | Replays 90 measured putts against the model |
| `eight.js` | The drone flying a figure eight in wind |
| `wrist.js`, `viewer.js` | 3D models that come apart |
| `labels.js`, `plots.js` | Sizes and part numbers over pictures, and plots drawn from data |
| `drawing.js`, `model.js`, `sheet.js`, `stage.js`, `media.js` | Shared: lines and text, 3D models, sheet borders, timing, and videos |

Everything that keeps moving stops when it is off the screen and stays still for visitors who ask their device for less motion. A click pauses a video or a replay. The simulations, where a click does something else, have a Pause button. [Three.js](https://threejs.org) draws the 3D parts and is loaded from cdnjs at a fixed version.

## Change something

**Resume:** replace `assets/pdfs/resume.pdf`, keep the name, commit, and push.

**New project:** copy a project folder such as `projects/digital-caliper`, change its pictures and text, and add a row under "More projects" in `index.html`.

**Publish:** push to `main`. The live site updates within a minute or two.
