# Turn Ball 3v3 · Flow

Start Vite from the repository root with `npm run dev` and open `/coolmath-turn-ball/3v3-flow/`. This three-on-three experiment has its own entry point, code, art copies and best score. It uses the base game's sprites, icons, sounds and fonts. Neither of the other labs is required.

## Playing

Play match introduces the starting three and opens with a jump ball. The tip winner is random. The other side starts the second half. Each half lasts 60 game seconds, with alternating starts for 20-second overtime periods until the tie breaks. Actions spend game time, and the clock pauses for choices and help. A shot started with three seconds or less is the last of the period and counts if it goes in. The half-time and final reports show individual stats. The sideline view follows the action continuously on a single court. White attacks the right basket and defends the left one. A change of possession keeps all six players where they finished the play.

- Watch the ball and the bottom strip. Block challenges a shot, Contain protects the drive and Steal jumps the passing lane. The opponent commits before your tap and can feint from round two. A good read improves your odds. It can still end in a tough basket.
- A block leaves the ball live. An offensive rebound gives one extra chance to finish or kick out in the same possession. The clock stays frozen while you decide.
- After a steal or defensive recovery, Push opens a drive, pass or deep three. Long pass goes to Finn on the wing. Set up lets the team run the half-court offense with a screen available. Made baskets lead to automatic inbounds.
- Practice keeps the original six attacks with no defensive turns. Only practice updates the local best score.

## Signature moves

Gold stars show a signature finish you can choose whenever the setup is present. It replaces the regular shot. There is no separate activation cost. A pass uses two game seconds, a drive three, a screen four. A quick release takes one, a regular shot two, a Euro step or a lob three. On the final possession the last shot can go up with one tick left. In the last six seconds a deep shot replaces the opening screen.

- Kai can choose Euro step on a drive into help or a give-and-go cut. He can also strip a drive or jump a passing lane.
- Finn gets Quick 3 off a catch, even after a long outlet pass. He can close out on opposing shooters quickly.
- Duke gets Power dunk on a pick and roll when he can receive the feed. His reach makes him the best shot blocker under the basket.

## Controls

Tap an action, its player or the backboard for a shot. Each tap commits the action. Arrow keys move focus and Enter chooses. The final frame of a move stays still until the next tap. The gold ring marks possession. Shots count for two or three points. The best practice total is stored under `turnball-3v3-flow-best-v1`.

Read the pressure on each flag. Open means space, Contested means a defender can challenge and Smothered means heavy pressure. These labels describe the current situation. A pass can be open before the defender recovers to contest the shot. Hover or move focus to see the player, specialty and reason in the bottom strip. Open the question mark for matchup notes and the last result.

- Kai attacks the rim and throws accurate lobs. Drive to draw a helper or call Duke over for a screen.
- Finn shoots best from three. When his marker rushes out, Fake & go draws a jump and opens the drive. Give & go returns the ball to a cutting Kai.
- Duke screens and finishes inside. An alley-oop needs a free landing lane. Pass & dunk feeds him on the ground, where his defender can get a hand on the ball.

## Rivals

Use the opponent switch on the title or results screen. The default opponent rotates between games. Surge brings its big up to stop drives. Hawks chase shooters. Towers protect the paint. Each team retains its tendencies for the match, with a temporary adjustment after two consecutive attempts from the same category. Two threes draw a closeout, two feeds make defenders stick with Duke and two inside shots pull help into the lane. Change the finish to break the streak. A miss still counts as an attempt.

The first middle drive against Surge draws both helpers. Try throwing Duke two straight lobs, then look for Finn on the third drive. Later rotations use team tendencies and current spacing. Players follow authored routes between decisions.

## Checks

From the repository root, run `node 3v3-flow/check.mjs` on Node 23.7 or later to exercise the decision tree, pressure labels, outcomes, opponents, defensive adjustments, routes, all nine combinations of attack and defense, second chances and overtime. Run `npx tsc --noEmit` to check types. Run `npx vite build --config 3v3-flow/vite.config.ts` for the standalone build in `3v3-flow/dist/`.
