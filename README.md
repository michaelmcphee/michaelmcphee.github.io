# michaelmcphee.github.io

My portfolio site: plain HTML and one CSS file, served by GitHub Pages. There is no build step, so what's in this folder is exactly what goes live.

## Layout

```
index.html                  Home page: intro, project cards, experience, skills, about
assets/css/style.css        All styling (colours and fonts are at the top)
assets/pdfs/resume.pdf      Resume (keep this path; it's linked from other places)
assets/images/              Headshot and favicon
projects/<name>/index.html  One folder per project: the page plus its images, videos and PDFs
projects/<name>/thumb.jpg   The picture on the project's home-page card (16:10, ~960×600)
404.html                    "Page not found" page
.nojekyll                   Tells GitHub to serve the files as-is
```

The `projects/mobile_robot_project`, `projects/ruler_project` and `projects/index.html` pages only redirect old links to their new addresses.

## Preview locally

From this folder, run:

```
python -m http.server 8000
```

Then open <http://localhost:8000>. Refresh the page after editing a file.

## Update the resume

Replace `assets/pdfs/resume.pdf` with the new file, keeping the exact name `resume.pdf`, then commit and push. Every Resume link on the site points to that file.

## Add a project

1. Copy an existing project folder (e.g. `projects/digital-caliper`) and rename it.
2. Replace the images, then edit the text in its `index.html`.
3. Add a card for it in the Projects section of `index.html` (copy an existing `<a class="card">` block).
4. Update the "Next" link at the bottom of the neighbouring project pages.

Keep images reasonably small: photos under ~1600 px wide as JPG, plots as PNG, and short silent clips as MP4.

## Publish

Pushing to the `main` branch on GitHub updates the live site within a minute or two.
