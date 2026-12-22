# Turn Ball 3v3 · Sunset Court

Run `npm run dev` from the root of `coolmath-turn-ball` and open
`/coolmath-turn-ball/3v3-lab/` on the local Vite server.

Tap a teammate, the player with the ball, the rim or a floor mark. Check the preview and tap the same target to confirm. Tap empty court to cancel. The arrow keys, Enter and Escape work too.

The experiment lives in `src/trio-lab/` and uses the existing pixel atlas, audio and team data. It keeps its own score records. The main site's build inputs are unchanged.

To check the experiment, run `npx tsc --noEmit` and `npx vite build --config 3v3-lab/vite.config.ts` from the project root. The standalone build goes to `3v3-lab/dist/`. Keep generated assets out of version control.

Append `?manga` to preview ink trails, screen tones and impact lines during play. This is a visual option only. The normal URL runs Sunset Court.

Use `3v3-lab/?front` for Front Court. This attack-only experiment puts the hoop at the top, uses the original profile sprites and shows a brief illustrated portrait on shots and dunks. Tap the glass or rim to shoot. Plays and scoring work as before. Player spacing is resolved along the new camera axes in both previews and live play, so positions and the resulting odds can differ. The high score is saved separately.

A gold arrow on an open teammate by the basket offers an alley-oop. After one completed pass, a lead lob can also appear if #55 can cut into open space at the rim. The artwork appears automatically. Reduced motion skips the cut-ins and ink effects.
