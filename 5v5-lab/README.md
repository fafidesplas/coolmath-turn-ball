# Turn Ball · Sunset Five

A half-court offense lab with five attackers, five automatic defenders and the basket at the top. The entry point is in this folder. The game, court renderer and portraits live in `src/five-lab`. It reuses the site's shared pixel sprites, icons, sound and fonts.

## Local development

From `coolmath-turn-ball`, run `npx vite` and open `/coolmath-turn-ball/5v5-lab/` on the printed local origin. There are no query flags.

- Run `npx tsc --noEmit` to check types.
- Run `node 5v5-lab/check.mjs` with Node 23.7 or later to exercise the play rules and spacing with a fixed seed.
- Run `npx vite build --config 5v5-lab/vite.config.ts` for a standalone build in `5v5-lab/dist`. The main build keeps its original inputs.

## First possession

Tap Rudy (#34) to preview the pick and roll. Tap him again to set the screen. Once he cuts, his ring turns gold. Select him again to preview and confirm the alley-oop. A mint ring marks a player with room.

Hover to highlight a target and trace the ball. Tap to compare options. Tap a white jersey, a diamond for a drive, or the backboard for a shot. Choose another row to preview its play and tap the highlighted row or selected target to confirm. Tap clear floor to cancel. The curved arrow runs the full rehearsal once and returns to the static view without spending a turn. Keyboard controls use left and right for targets, up and down for plays, R to replay, Enter to confirm and Escape to cancel.

A selection shows up to three stationary holograms on the fully lit court. Follow the thin arrows from the real jerseys to the matching numbers on the holograms. Mint figures show the key attackers at their destinations. A red defender marks a help rotation that frees a teammate. Use the full rehearsal to see every significant run. A turnover, stopped drive or missed shot can still change the result. Reduced motion skips the rehearsal to the final poses.

Try the left lane on ball one. The center clears space and the shooting guard moves to the corner as his marker comes over to help. On a pass to the wing, watch the passer cut and a teammate fill behind. Select Hold on your ball handler to call for an off-ball screen.

Each of six possessions has eight turns. An offensive rebound restarts the count at three and resets the passing streak. Each pass multiplies the next dunk, with the lob counting as a pass. Two completions between a pair improve pass safety and can unlock a give and go on the perimeter.

## Squad

Finishing a game saves experience, chemistry, best score and lineup in local storage under `turnball-sunset-five-v2`. Players level up every six XP up to level six. Each of the first three games earns a signing. Open Squad on the results screen or the next title screen to recruit a player or rotate starters. Each player keeps their own progress.
