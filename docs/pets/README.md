# Pets

Catgirl Code has a desktop pet. She sits on your screen while your agents work and shows how they are doing in a
small pill under her. Turn her on in **Settings → Pet**, or pick a different one there or in her right-click menu.

## Built in

|                                                                                                  |                                                                                                               |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| <img src="previews/meowtase.png" width="384" alt="Meowtase: idle, working, needs you, done">     | **Meowtase** (the default). [catgirlcluster.org](https://catgirlcluster.org/)'s orange catgirl, in pixel art. |
| <img src="previews/zoomiase.png" width="384" alt="Zoomiase: idle, working, needs you, done">     | **Zoomiase**. The site's pink catgirl, with her collar and gold bell.                                         |
| <img src="previews/napase.png" width="384" alt="Napase: idle, working, needs you, done">         | **Napase**. The site's small green catgirl, in an oat hoodie. Usually asleep on the rack.                     |
| <img src="previews/clementine.png" width="384" alt="Clementine: idle, working, needs you, done"> | **Clementine**. Plum velvet dress, lilac cardigan and bows on her twin tails.                                 |

## More pets

|                                                                                                |                                                                                                                                                   |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| <img src="previews/marmalade.png" width="384" alt="Marmalade: idle, working, needs you, done"> | **Marmalade**. Red gingham dress with a Peter Pan collar. [Download](https://github.com/cutesuscat/catgirl-code/raw/main/docs/pets/marmalade.zip) |
| <img src="previews/cinnamon.png" width="384" alt="Cinnamon: idle, working, needs you, done">   | **Cinnamon**. Striped tee, cuffed jorts and chunky boots. [Download](https://github.com/cutesuscat/catgirl-code/raw/main/docs/pets/cinnamon.zip)  |

To add one, unzip it into `~/.catcode/pets/`, so that you have `~/.catcode/pets/marmalade/pet.json`. Then pick her
in **Settings → Pet** (restart the app if she isn't listed yet). In a terminal:

```sh
mkdir -p ~/.catcode/pets && cd ~/.catcode/pets &&
  curl -fsSLO https://github.com/cutesuscat/catgirl-code/raw/main/docs/pets/marmalade.zip &&
  unzip -o marmalade.zip && rm marmalade.zip
```

On Windows, `~` is your user folder (`C:\Users\<you>\.catcode\pets\`).

**Codex pets work too.** Catgirl Code also reads `~/.codex/pets/`, so a pet made for OpenAI Codex shows up with no
changes. Community galleries such as [Petdex](https://github.com/crafter-station/petdex) have many. And our pets
work in Codex: [Meowtase](codex/catgirl-meowtase.zip), [Zoomiase](codex/catgirl-zoomiase.zip),
[Napase](codex/catgirl-napase.zip), [Clementine](codex/catgirl-clementine.zip),
[Marmalade](codex/catgirl-marmalade.zip) and [Cinnamon](codex/catgirl-cinnamon.zip). Unzip into `~/.codex/pets/`.

Custom pets can be turned off in **Settings → Pet → Custom pets**.

## Make your own

A pet is a folder with a `pet.json` and one sprite sheet (PNG or WebP, at most 20 MB): a grid of equal cells, one
animation per row. Put the folder in `~/.catcode/pets/`. There are two formats.

### The simple way: a Codex pet

Use the [Codex format](https://github.com/openai/codex/tree/main/codex-rs/tui/src/pets). The sheet is exactly
1536×1872: 8 columns × 9 rows of 192×208 cells, with unused cells transparent. The rows, with their frame counts:

| Row | Codex             | Shown in Catgirl Code when                                        |
| --- | ----------------- | ----------------------------------------------------------------- |
| 0   | idle (6)          | nothing is happening; faded with a "z" when she has slept a while |
| 1   | running right (8) |                                                                   |
| 2   | running left (8)  |                                                                   |
| 3   | waving (4)        |                                                                   |
| 4   | jumping (5)       | you drag her (first frame)                                        |
| 5   | failed (8)        | a run failed                                                      |
| 6   | waiting (6)       | a run needs you, or hit a usage limit                             |
| 7   | running (6)       | an agent is working                                               |
| 8   | review (6)        | a run just finished                                               |

```json
{
  "id": "biscuit",
  "displayName": "Biscuit",
  "description": "A small orange cat.",
  "spritesheetPath": "spritesheet.webp"
}
```

Codex's own [hatch-pet skill](https://github.com/openai/skills/tree/main/skills/.curated/hatch-pet) can draw one
for you.

### The full way: a Catgirl Code pet

Our format lets you choose the cell size, give every mood its own row, set the frame timings and pick the colour of
the working dots under her. Add a `catgirl` block to `pet.json`:

```json
{
  "id": "biscuit",
  "displayName": "Biscuit",
  "description": "A small orange cat.",
  "catgirl": {
    "version": 1,
    "sheetPath": "sheet.webp",
    "cell": { "width": 192, "height": 208 },
    "imageRendering": "pixelated",
    "accent": "#dc6619",
    "animations": {
      "idle": { "row": 0, "frames": 4, "durations": [900, 150, 600, 800] },
      "working": { "row": 1, "frames": 4, "durations": [180] },
      "needs-you": { "row": 2, "frames": 4, "durations": [200] },
      "done": { "row": 3, "frames": 6, "durations": [130] },
      "error": { "row": 4, "frames": 4, "durations": [200] },
      "limited": { "row": 5, "frames": 2, "durations": [700] },
      "sleeping": { "row": 6, "frames": 2, "durations": [1200] },
      "held": { "row": 7, "frames": 4, "durations": [140] }
    }
  }
}
```

- **The moods:**
  - `idle`: nothing is happening. This is the only one you must have.
  - `working`: an agent is running.
  - `needs-you`: a run is waiting on you.
  - `done`: plays a few times when a run finishes.
  - `error`: a run failed.
  - `limited`: a usage limit was hit.
  - `sleeping`: nothing has happened for 10 minutes.
  - `held`: you are dragging her.
- **A missing mood** borrows `idle`. `limited` borrows `needs-you` first, and a borrowed `sleeping` is drawn faded.
- **`durations`** are in milliseconds, one per frame. A single number applies to every frame. `stillFrame` (default 0) is the frame shown when motion is reduced.
- **`cell`** is your frame size in pixels, and the sheet must be a whole number of cells. Draw at twice the size you
  want on screen. Keep her feet on the same line in every frame, and leave a little room at the edges.
- **`imageRendering`:** use `pixelated` for pixel art, so it scales crisply, and `auto` for everything else.
- **`accent`** is her colour (`#rrggbb`) for the working dots in the pill. Pick one that reads on a light grey pill.
  If it is close to the needs-you or done colour, that one changes so the dots stay distinct.

Our own pets are good examples: the `pet.json` and sheet of every built-in pet are in
[`apps/web/public/pets/`](../../apps/web/public/pets), and Marmalade and Cinnamon are [here](marmalade).
