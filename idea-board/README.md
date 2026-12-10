# Idea Board

A Frutiger Aero visual board (aqua glass, sky sharks, bubbles and fish) for your rooms and DIY projects. It reads the ideas Idea Catcher saves, lets you pin more images and links by dragging them in, and builds mockups that get better every time you keep or toss something.

![Rooms, DIY projects, saved ideas](docs/board.png)

## What it does

- **Rooms and DIY projects.** A room is any named space: your place, a rental, a client's property. A DIY project is something you're making.
- **All your saved ideas in one board.** Every note in your Idea Catcher `40-saved-ideas` folder shows up as a card, with its image, link, tags and materials.
- **Drag and drop.** Drop images or links anywhere on the page, paste them, or use the link bar. Links get a preview image and title when the site allows it.
- **Keep or toss, with a couple of words on why.** Your past reasons come back as one-tap buttons, so it gets faster the more you use it.
- **Mockups that learn.** In any room or project, open **Mockups** and generate a version. It picks your best-matching ideas, a palette, a "more of / less of" list from your reasons, and a ready-to-copy prompt for an image generator. Keep or toss the mockup with a reason too, and the next version leans further toward what you like.
- **Materials inventory.** Log what you have on hand (paint, wood, hardware, leftovers) with quantity and where it lives. Projects check their materials against it, Idea Catcher's suggested swaps light up when you already own one, and "What can I make with what I have?" ranks projects by how much you already own. Each project can copy a shopping list of what's missing.

## Run it

You need [Node.js](https://nodejs.org) 18 or newer. There is nothing to install.

```bash
cd idea-board
npm start
```

Open http://localhost:4321. It starts with sample data, so you can try everything right away.

## Point it at your ideas folder

Set `IDEAS_DIR` to your Idea Catcher folder:

```bash
IDEAS_DIR="$HOME/ELLA'S-BRAIN/Ella's Home Base/40-saved-ideas" npm start
```

Subfolders are read too. The app only reads that folder; it never changes your notes.

Your rooms, pins, keep/toss reasons, mockups and inventory are saved in `idea-board/data/board.json` (with dropped images in `data/uploads/`). That folder is ignored by git. To keep it somewhere else, set `DATA_DIR`. To use another port, set `PORT`.

The first time it runs, `data/board.json` is copied from `sample-data/board.sample.json`, so you'll see the sample rooms. Delete them in the app, or start blank by running once with an empty file:

```bash
mkdir -p data && echo '{}' > data/board.json
```

## How notes are read

Each idea is a Markdown file. Front matter is optional, and anything it finds is used:

```markdown
---
title: Fluted IKEA nightstand hack
type: tutorial
tags: [diy, wood, ikea hack]
project: Fluted nightstand          # or room: Living room
materials: [IKEA Rast nightstand, half-round dowels, wood glue]
alternatives: [pole wrap, pool noodle halves]
source: https://www.youtube.com/watch?v=...
image: images/fluted-nightstand.jpg  # or an https:// image URL
---

# Fluted IKEA nightstand hack

![](images/fluted-nightstand.jpg)

Glue half-round dowels to the drawer fronts, sand, stain.
```

Without front matter it uses the first `#` heading as the title, the first image in the note (Markdown or Obsidian `![[...]]` style) and the first link. A note with `room:` or `project:` that matches one of your rooms or projects by name lands in it automatically; you can also add any idea to a room or project from the `⋯` menu on its card.

## How the mockups learn

Every keep or toss is a signal. Words, tags and types from kept ideas gain weight, and tossed ones lose it; the reason you typed counts too. Decisions made inside a room count fully for that room and a little for the others. When you generate a mockup it ranks ideas by those weights, never uses tossed ideas, picks a palette that matches your strongest signals, and lists your most common reasons as "more of" and "less of". Keeping or tossing a mockup feeds back into the next version.

## Check it works

```bash
npm test
```

This starts the app with a throwaway data folder and checks that ideas load, reasons are offered back, mockups learn from a tossed mockup, pins and inventory save, and files outside the ideas folder can't be read.

## Files

- `server.js`: the local server (no dependencies)
- `public/`: the page, the Frutiger Aero styles and the front-end code (the sky, sharks, fish and bubbles are drawn in `index.html` and `styles.css`; they pause if your system has Reduce Motion on)
- `sample-data/`: ten sample ideas with images, and a starter board
- `test/smoke.js`: the smoke test
