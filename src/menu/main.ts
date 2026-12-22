// Mode picker for the games, experimental courts and animation viewer.
import '@fontsource/press-start-2p/400.css';
import './style.css';

interface Mode { href: string; name: string; tag: string; text: string }
const GROUPS: { title: string; modes: Mode[] }[] = [
  {
    title: 'FULL COURT',
    modes: [
      { href: '../5v5-duel/', name: 'Duel 5v5', tag: 'MAIN', text: 'Pick your play while your opponent chooses in secret. Play both ends of the court or watch the highlights.' },
      { href: '../5v5-flow/', name: 'Flow 5v5', tag: 'CAREER', text: 'Start with ten seconds left. Build your squad, sign players and play through the conference playoffs.' },
      { href: '../5v5-flow/?demo', name: 'Team demo', tag: '5V5', text: 'Try training and transfers with 350 credits. Play with your lineup. Reload to reset the demo. Your career stays separate.' },
      { href: '../3v3-flow/', name: 'Flow 3v3', tag: 'MATCH', text: 'Choose when to drive, pass or shoot. Defend the other end and turn a steal into a fast break.' },
    ],
  },
  {
    title: '1 VS 1 · SIDE VIEW',
    modes: [
      { href: '../cards/', name: 'Cards', tag: 'CARDS', text: 'Both hands face up. Play a move card against his stance card: power against stop, no dice. Make him spend his best answer before you shoot.' },
      { href: '../1v1/?mode=timing', name: 'Timing', tag: 'SKILL', text: 'Pick a move, then pull it off with a well-timed press. The matchup sets how wide the window is. On defense you time the answer.' },
      { href: '../1v1/?mode=dice', name: 'Dice', tag: 'ODDS', text: 'Same duel as Timing, but every move is rolled with its odds, shown as percentages.' },
    ],
  },
  {
    title: 'TEAM GAMES',
    modes: [
      { href: '../3v3/', name: 'Tactics 3v3', tag: 'NEW', text: 'The Tactics turns on the 3x3 pixel court: pick the play, see where your three will be, dunk.' },
      { href: '../solo/', name: 'Solo 5v5', tag: 'NEW', text: 'You are one player, #7. Turn by turn, pick where you run: the court shows if you will get the ball. Then pass, drive, shoot or dunk.' },
      { href: '../atb/', name: 'Tactics 5v5', tag: 'TURNS', text: 'Real turns on a moving court: every choice plays one beat, and you see where everybody will be before you pick.' },
      { href: '../rush/', name: 'Rush 5v5', tag: 'ARCADE', text: 'Real time, one tap: pass to the open man (green), find the one open at the rim (gold) and dunk it. Quick passes build the combo.' },
      { href: '../combo/', name: 'Slam 5v5', tag: 'ARCADE', text: 'Attack only. Every possession is a puzzle: chain the ball handler and his teammates until somebody can dunk, before the shot clock runs out.' },
      { href: '../plan/', name: 'Plan 3v3', tag: 'NEW', text: 'See what the defense will do, give each of your three players an order, and watch it happen exactly as planned. Find the hole, build heat, get on fire.' },
      { href: '../5v5/', name: 'Playbook 5v5', tag: 'NEW', text: 'Coach a five: call a play seeing their scheme, watch it run, and pick the read at its key moment. On defense, set the scheme and choose how to react.' },
      { href: '../pixel/', name: 'Pixel 3x3', tag: 'LEAGUE', text: 'The pixel edition: top-down court, techniques, combos, specials and a league.' },
      { href: '../classic/', name: '3D 3x3', tag: 'ORIGINAL', text: 'The first version, in 3D: turn-based possessions with exact odds.' },
    ],
  },
  {
    title: 'SUNSET · HALF COURT',
    modes: [
      { href: '../3v3-lab/', name: 'Sunset 3v3', tag: 'LAB', text: 'Tap a player or the rim to preview the play, then tap again to commit.' },
      { href: '../5v5-lab/', name: 'Sunset 5v5', tag: 'LAB', text: 'Read the whole lineup from above. Follow the ghost players to see where each teammate will move.' },
    ],
  },
  {
    title: 'TOOLS',
    modes: [
      { href: '../anims/', name: 'Animation viewer', tag: 'ART', text: 'Every animation of the sprite pack, listed. Pick one to watch a player do it, frame by frame if you like.' },
    ],
  },
];

document.getElementById('app')!.innerHTML = `
  <main class="menu">
    <h1>TURN BALL</h1>
    <p class="sub">Pick a mode to try</p>
    ${GROUPS.map((g) => `
      <section>
        <h2>${g.title}</h2>
        <div class="grid">
          ${g.modes.map((m) => `<a class="mode" href="${m.href}"><span class="tag">${m.tag}</span><b>${m.name}</b><span class="txt">${m.text}</span></a>`).join('')}
        </div>
      </section>`).join('')}
  </main>`;
