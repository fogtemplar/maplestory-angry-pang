# MapleStory Angry Pang

Standalone mobile web game built as a separate static project.

MapleStory monster and map images are cached from the public maplestory.io API into local `assets/` files. Runtime gameplay does not call the external API.

The campaign is a 10-stage run with boss rounds on stages 5 and 10.

## Run

Open `index.html` directly in a browser, or serve this directory with any static file server.

## Assets

```powershell
npm run fetch-assets
```

This regenerates `assets/monsters/*/*.png` and `assets/maps/*.png` from maplestory.io GMS v83 render endpoints.

## Verify

```powershell
npm run check
npm run smoke
npm run stress
npm test
```

`npm run smoke` verifies startup, slingshot launch, shot consumption, split-shot ability activation, 800+ simulated frames, and non-finite canvas argument detection.
`npm run stress` loads stages 1-10 independently, exercises every projectile type plus two boss rounds, and checks long-frame canvas stability.

The game uses a 1440 x 2560 canvas for gameplay and DOM elements for HUD, overlays, boss HP, toasts, and effects.

## Gameplay

- Pull the slingshot backward and release to launch.
- Tap while a shot is flying to trigger that Maple monster projectile's ability.
- Clear MapleStory monsters and boss HP while meeting the stage target score.
- Finish all 10 stages to reach the final clear overlay.
- Stage buildings use invisible destructible collision bodies rendered only as stacked MapleStory monsters, so towers read as monster piles without visible block frames.
- Earn up to three stars from score quality and remaining shots; critical damage starts from the eighth monster kill in a stage.
- Local maplestory.io map renders are cached per stage, repeated block and character sprites are cached by material/size/type, and hidden tabs pause automatically to reduce mobile battery drain.
- Physics solver iterations adapt to object count, all block collision paths use a pooled cached broad-phase grid with stamp-based candidate dedupe and movement-aware invalidation, and debris uses object pooling plus in-place cleanup for steadier mobile frame pacing.
