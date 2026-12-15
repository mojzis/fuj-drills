# fuj-drills

Animated ultimate frisbee drills for the FUJ juniors: dots for players, disc
trajectories computed from the throw type (an *around* really bends around the
marker), phases with a description, play/pause, speed, phase stepping.

Site: https://mojzis.github.io/fuj-drills/ (Czech).

- `static/js/engine.js` — pure drill engine: player tracks (accelerate/brake), throw
  flight paths (backhand, forehand, around, inside-out, hammer, scoober, huck),
  disc state, validator. No DOM; tested with `node --test "tests/*.test.mjs"`.
- `static/js/player.js` — SVG player, no dependencies.
- `static/drills/*.json` — drill data in metres and seconds.
- `content/` — pages, built with [deedum](https://github.com/mojzis/deedum).
- `content/metodika.md` — the methodology: how to make animations that help, how to
  add a drill, the data format.

```sh
node --test "tests/*.test.mjs"              # engine tests + validates every drill
uv run deedum serve             # local preview with live rebuild
uv run deedum build --check     # what CI runs before deploying to Pages
node scripts/make-throws.mjs    # regenerate the throw gallery data
```

Source of the tactics: Jonáš's *Juniori - tactics book* (Google Doc); throw names
also from fyft.cz.
