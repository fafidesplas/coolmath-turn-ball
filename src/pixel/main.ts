// Turn Ball Pixel: screens and boot. Fork of src/main.ts with pixel-art avatars, team shape marks and
// the sprite renderer; saves, league, rules and techniques are the shared modules of the main game.
import '@fontsource/press-start-2p/400.css';
import './style.css';
import { setSound, sfx, unlockAudio } from '../audio';
import {
  RIVALS, STATS, STAT_LABEL, STAT_NAME, TEMPLATES, USER_TEAM, playerPower, xpForLevel, MAX_LEVEL,
  type Player, type RivalTeam,
} from '../data';
import { DecisionUI } from './decisionui';
import {
  applyResult, equip, nextInPath, nextLearnLevel, rollScout, ROSTER_MAX, SCOUT_REFRESH_COST, sign, train, unequip,
  type Learned, type Rewards,
} from '../game';
import { icon, initIcons } from './pxicons';
import { Match, TUTORIAL, TUTORIAL_KITS, type MatchOptions, type MatchResult } from './match';
import { MATCH_RULES, TUNE } from '../rules';
import { TECHS, slotsFor, trainCost, type TechId } from '../techs';
import { FEET, avatarURL, drawPlayer, hairStyleFor, loadAtlas, mix, tagFrame, type Kit, type Look } from './sprites';
import { arcadePlayer, loadPixelSave, persistPixel, pixelRivals, signatureOf } from './arcade';
import { FIRE, type SpecialDef } from '../specials';

const app = document.getElementById('app')!;
const save = loadPixelSave();
const persist = persistPixel;
const mirrorPlayers = pixelRivals;
setSound(save.sound);
let match: Match | null = null;
let dui: DecisionUI | null = null;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
/** Camera mode, kept in the pixel save (soft by default: one gentle zoom on the duel, smooth moves). */
type CamMode = 'full' | 'soft' | 'off';
const camOf = (): CamMode => (save as unknown as { cam?: CamMode }).cam ?? 'soft';
const setCam = (m: CamMode) => { (save as unknown as { cam?: CamMode }).cam = m; persist(save); };
const CAM_NAME: Record<CamMode, string> = { full: 'Full', soft: 'Soft', off: 'Off' };
const camButtons = () => (['full', 'soft', 'off'] as CamMode[]).map((c) =>
  `<button class="btn camb" data-cam="${c}" aria-pressed="${camOf() === c}">${icon(camOf() === c ? 'check' : 'slot', 16)}<span>${CAM_NAME[c]}</span></button>`).join('');
/** Command menu, kept in the pixel save: simple (one list of concrete moves, the default) or full. */
const simpleOf = () => (save as unknown as { fullMenu?: boolean }).fullMenu !== true;
const setSimple = (on: boolean) => { (save as unknown as { fullMenu?: boolean }).fullMenu = !on; persist(save); };
const menuBtn = () => `${icon(simpleOf() ? 'act' : 'team', 20)} Menu: ${simpleOf() ? 'simple' : 'full'}`;
const coinsHTML = () => `<div class="coins">${icon('coin', 20)}<b>${save.coins}</b></div>`;

document.addEventListener('pointerdown', unlockAudio, { capture: true });
document.addEventListener('keydown', unlockAudio, { capture: true });

// ---------------- pixel looks
/** Home: light kit with stripes (circle mark). Away: dark kit with headbands (diamond mark). */
const HOME_KIT: Kit = { jersey: '#f4efe6', shade: '#b9ae9f', stripe: USER_TEAM.color, stripe2: '#1b1029', band: null };
const SCOUT_KIT: Kit = { jersey: '#8d99ae', shade: '#5c667a', stripe: null, stripe2: null, band: null };
const awayKit = (r: RivalTeam): Kit => ({ jersey: mix(r.color, '#000000', 0.5), shade: mix(r.color, '#000000', 0.7), stripe: null, stripe2: null, band: r.accent });
const lookOf = (p: Player, kit: Kit): Look => ({ skin: p.skin, hair: p.hair, hairStyle: hairStyleFor(p.tid), kit });
/** Team mark: a shape, so teams never depend on color alone. */
const markHTML = (m: 'home' | 'away') => `<i class="mark ${m}" aria-label="${m === 'home' ? 'Circle team' : 'Diamond team'}"></i>`;

function avatarHTML(p: Player, kit: Kit, size = 56) {
  const s = size >= 50 ? 60 : 40;
  return `<div class="avatar px-av" style="width:${s}px;height:${s}px"><img src="${avatarURL(lookOf(p, kit))}" alt="" width="${s}" height="${s}"><b class="av-num">${p.num}</b></div>`;
}

function mount(html: string, cls: string) {
  dui?.destroy();
  dui = null;
  match?.destroy();
  match = null;
  app.innerHTML = `<div class="screen ${cls}">${html}</div>`;
  app.querySelectorAll<HTMLElement>('[data-go]').forEach((b) =>
    b.addEventListener('click', () => { sfx.tap(); routes[b.dataset.go!]?.(); }));
  return app.firstElementChild as HTMLElement;
}

function topBar(title: string) {
  return `<div class="topbar"><button class="btn small ghost icon-btn" data-go="title" aria-label="Back">${icon('back', 22)}</button><h2>${title}</h2>${coinsHTML()}</div>`;
}

function statBars(p: Player) {
  return `<div class="statbars">${STATS.map((k) =>
    `<div class="sb" title="${STAT_NAME[k]}"><span>${STAT_LABEL[k]}</span><i><u style="width:${p.stats[k] * 10}%"></u></i><b>${p.stats[k]}</b></div>`).join('')}</div>`;
}

/** The player's signature special: flame icon, name and what counters it. */
const sigHTML = (p: Player, slot: number) => {
  const d = signatureOf(p, slot);
  return `<div class="sig" title="${esc(d.line)}">${icon('fire', 16)}<b>${esc(d.name)}</b><small>${esc(d.line)}</small></div>`;
};

const chip = (t: TechId, cls = '', extra = '') =>
  `<span class="tech ${cls}" title="${esc(TECHS[t].name)}: ${esc(TECHS[t].line)}" ${extra}>${icon(TECHS[t].icon, 16)}${esc(TECHS[t].name)}</span>`;

/** Compact technique row for scouting cards: what they bring, and what they learn next. */
function techPreview(start: TechId[], path: TechId[]) {
  return `<div class="techs">${start.map((t) => chip(t, 'known')).join('')}${path.slice(0, 2).map((t) => chip(t, 'locked')).join('')}</div>`;
}

const HOW: Record<Learned['how'], string> = { level: 'Level up', train: 'Trained', league: 'League win' };

// ---------------- screens ----------------
function titleScreen() {
  const next = RIVALS[Math.min(save.beaten, RIVALS.length - 1)];
  const el = mount(`
    <div class="title-wrap">
      <div class="logo"><span class="l1">TURN</span><span class="l2">BALL</span></div>
      <div class="pixel-tag">PIXEL EDITION</div>
      <canvas class="title-sprites" id="tsprites" width="120" height="56"></canvas>
      <p class="tagline">3x3 street hoops, one move at a time.</p>
      <div class="menu">
        <button class="btn big primary" data-go="league">${icon('play', 26)} PLAY</button>
        <div class="menu-row">
          <button class="btn sq" data-go="team" aria-label="My team">${icon('team', 28)}<small>Team</small></button>
          <button class="btn sq" data-go="scout" aria-label="Scout">${icon('scout', 28)}<small>Scout</small></button>
          <button class="btn sq" data-go="how" aria-label="How to play">${icon('help', 28)}<small>Help</small></button>
          <button class="btn sq" id="snd" aria-label="Sound">${icon(save.sound ? 'soundOn' : 'soundOff', 28)}<small>Sound</small></button>
          <button class="btn sq" id="fx" aria-label="Effects" aria-pressed="${!save.reduceFx}">${icon(save.reduceFx ? 'even' : 'fire', 28)}<small>${save.reduceFx ? 'FX low' : 'FX full'}</small></button>
        </div>
      </div>
      <div class="title-foot">
        ${coinsHTML()}
        <div class="progress">${save.beaten >= RIVALS.length ? `${icon('trophy', 18)} Champions` : `Next: <b>${esc(next.name)}</b>`}</div>
      </div>
      <a class="classic" href="../classic/">Classic 3D version</a>
    </div>`, 'title');
  titleSprites(el.querySelector<HTMLCanvasElement>('#tsprites')!, next);
  el.querySelector('#snd')!.addEventListener('click', () => {
    save.sound = !save.sound; setSound(save.sound); persist(save); titleScreen();
  });
  el.querySelector('#fx')!.addEventListener('click', () => {
    save.reduceFx = !save.reduceFx; persist(save); titleScreen();
  });
}

function leagueScreen() {
  const myPow = Math.round(save.roster.slice(0, 3).reduce((a, p) => a + playerPower(p), 0) / 3 * 10) / 10;
  const el = mount(`${topBar('Sunset League')}
    <div class="league">${RIVALS.map((r, i) => {
      const locked = i > save.beaten;
      const rec = save.record[r.id];
      const beaten = i < save.beaten;
      const pw = myPow;
      return `<div class="rival ${locked ? 'locked' : ''} ${beaten ? 'beaten' : ''}" style="--c:${mix(r.color, '#000000', 0.5)};--a:${r.accent}">
        <div class="r-badge">${locked ? icon('lock', 22) : beaten ? icon('check', 24) : `<b>${i + 1}</b>`}</div>
        <div class="r-info"><b>${markHTML('away')} ${esc(r.name)}</b>
          <span class="pow"><i style="width:${pw * 10}%"></i><em>${pw}</em></span>
          ${rec ? `<small>W${rec.w} L${rec.l}</small>` : ''}</div>
        <button class="btn small ${locked ? 'ghost' : 'primary'} icon-btn" data-rival="${i}" ${locked ? 'disabled' : ''} aria-label="Play">${icon(locked ? 'lock' : 'play', 22)}</button>
      </div>`;
    }).join('')}</div>
    <div class="mypow">${save.roster.slice(0, 3).map((p) => avatarHTML(p, HOME_KIT, 40)).join('')}<span class="pow"><i style="width:${myPow * 10}%"></i><em>${myPow}</em></span></div>`, 'league-screen');
  el.querySelectorAll<HTMLButtonElement>('[data-rival]').forEach((b) =>
    b.addEventListener('click', () => { sfx.tap(); matchScreen(RIVALS[+b.dataset.rival!]); }));
}

function teamScreen(msg = '') {
  const fresh = new Set(save.fresh ?? []);
  const el = mount(`${topBar('My Team')}
    ${msg ? `<p class="sub"><b class="msg">${esc(msg)}</b></p>` : ''}
    <div class="roster">${save.roster.map((p, i) => {
      const slots = slotsFor(p.level);
      const bench = p.known.filter((t) => !p.gear.includes(t));
      const nt = nextInPath(p);
      const nl = nextLearnLevel(p);
      const cost = trainCost(p.known.length);
      const isNew = (t: TechId) => fresh.has(`${p.uid}:${t}`);
      return `
      <div class="pcard ${i < 3 ? 'starter' : 'bench'}">
        <div class="pc-head">${avatarHTML(p, HOME_KIT, 52)}
          <div class="pc-name"><b>${esc(p.name)}</b><small>${i < 3 ? 'STARTER' : 'BENCH'} - ${esc(p.role)} - Lv ${p.level}${p.level >= MAX_LEVEL ? ' MAX' : ''}</small>
            <div class="xpbar"><i style="width:${p.level >= MAX_LEVEL ? 100 : (p.xp / xpForLevel(p.level)) * 100}%"></i></div></div></div>
        ${statBars(p)}
        ${sigHTML(p, i)}
        <div class="kit">
          <div class="kit-h"><span>Techniques</span><span class="slots">${Array.from({ length: slots }, (_, k) => `<i class="${k < p.gear.length ? 'on' : ''}"></i>`).join('')}<b>${p.gear.length}/${slots}</b></span></div>
          <div class="techs">${p.gear.map((t) => chip(t, `known eq ${isNew(t) ? 'new' : ''}`, `data-unequip="${i}:${t}" role="button"`)).join('')}${
            Array.from({ length: Math.max(0, slots - p.gear.length) }, () => `<span class="tech empty">${icon('slot', 16)}Empty</span>`).join('')}</div>
          ${bench.length ? `<div class="techs off">${bench.map((t) => chip(t, `known ${isNew(t) ? 'new' : ''}`, `data-equip="${i}:${t}" role="button"`)).join('')}</div>` : ''}
          ${nt ? `<div class="kit-next">${icon('lock', 16)}<span>${chip(nt, 'locked')}</span><small>${nl ? `Lv ${nl}` : ''}</small>
            <button class="btn small" data-train="${i}" ${save.coins < cost ? 'disabled' : ''}>${icon('train', 18)} ${icon('coin', 16)} ${cost}</button></div>` : '<div class="kit-next"><small>Path complete</small></div>'}
        </div>
        <div class="pc-actions">
          ${i > 0 ? `<button class="btn small icon-btn" data-up="${i}" aria-label="Move up">${icon('up', 20)}</button>` : ''}
          ${save.roster.length > 3 ? `<button class="btn small ghost" data-release="${i}">Release</button>` : ''}
        </div>
      </div>`;
    }).join('')}</div>
    <p class="sub center">Tap a technique to equip or unequip it. Only equipped ones are used in matches.</p>
    <p class="sub center">Everyone already has every shot (dunk, layup, floater, jump shot, three, fadeaway), every dribble move and the seven defenses. Techniques here add passes and team plays.</p>`, 'team-screen');
  if (save.fresh?.length) { save.fresh = []; persist(save); }
  el.querySelectorAll<HTMLElement>('[data-equip]').forEach((b) => b.addEventListener('click', () => {
    const [i, t] = b.dataset.equip!.split(':');
    const p = save.roster[+i];
    const err = equip(p, t as TechId);
    if (err) { sfx.bad(); teamScreen(err); return; }
    persist(save); sfx.tap(); teamScreen();
  }));
  el.querySelectorAll<HTMLElement>('[data-unequip]').forEach((b) => b.addEventListener('click', () => {
    const [i, t] = b.dataset.unequip!.split(':');
    unequip(save.roster[+i], t as TechId);
    persist(save); sfx.tap(); teamScreen();
  }));
  el.querySelectorAll<HTMLButtonElement>('[data-train]').forEach((b) => b.addEventListener('click', () => {
    const p = save.roster[+b.dataset.train!];
    const r = train(save, p);
    if (typeof r === 'string') { sfx.bad(); teamScreen(r); return; }
    persist(save); sfx.levelUp();
    learnedOverlay([r], () => teamScreen());
  }));
  el.querySelectorAll<HTMLButtonElement>('[data-up]').forEach((b) => b.addEventListener('click', () => {
    const i = +b.dataset.up!;
    [save.roster[i - 1], save.roster[i]] = [save.roster[i], save.roster[i - 1]];
    persist(save); sfx.tap(); teamScreen();
  }));
  el.querySelectorAll<HTMLButtonElement>('[data-release]').forEach((b) => b.addEventListener('click', () => {
    const p = save.roster[+b.dataset.release!];
    if (!confirm(`Release ${p.name}?`)) return;
    save.roster.splice(+b.dataset.release!, 1);
    persist(save); teamScreen(`${p.name} left the team.`);
  }));
}

/** Full-screen notice for newly learned techniques. */
function learnedHTML(list: Learned[]) {
  return list.map((l) => `<div class="learned">
      <span class="li">${icon(TECHS[l.tech].icon, 34)}</span>
      <div><small>NEW TECHNIQUE - ${HOW[l.how]}</small><b>${esc(TECHS[l.tech].name)}</b><span>${esc(l.player.name)}</span><em>${esc(TECHS[l.tech].line)}</em>
      <small class="${l.equipped ? 'ok' : 'warn'}">${l.equipped ? 'Equipped' : 'Slots full: equip it in Team'}</small></div></div>`).join('');
}

function learnedOverlay(list: Learned[], done: () => void) {
  const ov = document.createElement('div');
  ov.className = 'pause-overlay learn-ov';
  ov.innerHTML = `<div class="panel">${learnedHTML(list)}<button class="btn primary" id="lok">${icon('check', 20)} OK</button></div>`;
  app.firstElementChild!.appendChild(ov);
  ov.querySelector('#lok')!.addEventListener('click', () => { sfx.tap(); done(); });
}

function scoutScreen(msg = '') {
  const el = mount(`${topBar('Scouting')}
    ${msg ? `<p class="sub"><b class="msg">${esc(msg)}</b></p>` : ''}
    <div class="roster">${save.scout.map((id) => {
      const t = TEMPLATES.find((x) => x.id === id)!;
      const fake: Player = { uid: '', tid: t.id, name: t.name, num: t.num, tag: t.tag, hair: t.hair, skin: t.skin, stats: t.stats, growth: t.growth, role: t.role, path: t.path, level: 1, xp: 0, known: [...t.start], gear: [...t.start] };
      arcadePlayer(fake);
      return `<div class="pcard">
        <div class="pc-head">${avatarHTML(fake, SCOUT_KIT, 52)}<div class="pc-name"><b>${esc(t.name)}</b><small>${esc(t.role)} - Power ${playerPower(fake)}</small></div></div>
        ${statBars(fake)}${sigHTML(fake, 0)}${techPreview(fake.known, fake.path.filter((x) => !fake.known.includes(x)))}
        <div class="pc-actions"><button class="btn small primary" data-sign="${id}" ${save.coins < t.price || save.roster.length >= ROSTER_MAX ? 'disabled' : ''}>Sign ${icon('coin', 18)} ${t.price}</button></div>
      </div>`;
    }).join('') || '<p class="sub">Nobody left to scout.</p>'}</div>
    <div class="center"><button class="btn" id="reroll" ${save.coins < SCOUT_REFRESH_COST ? 'disabled' : ''}>${icon('scout', 20)} New ${icon('coin', 18)} ${SCOUT_REFRESH_COST}</button></div>`, 'scout-screen');
  el.querySelectorAll<HTMLButtonElement>('[data-sign]').forEach((b) => b.addEventListener('click', () => {
    const err = sign(save, b.dataset.sign!);
    if (err) { sfx.bad(); scoutScreen(err); return; }
    arcadePlayer(save.roster[save.roster.length - 1]);
    persist(save); sfx.coin(); scoutScreen('Signed. Set starters in My Team.');
  }));
  el.querySelector('#reroll')!.addEventListener('click', () => {
    if (save.coins < SCOUT_REFRESH_COST) return;
    save.coins -= SCOUT_REFRESH_COST; rollScout(save); persist(save); sfx.coin(); scoutScreen();
  });
}

function howScreen() {
  const card = (ic: string, title: string, body: string) => `<section class="hcard"><div class="hi">${ic}</div><div><h3>${title}</h3><p>${body}</p></div></section>`;
  mount(`${topBar('How to Play')}
    <div class="how">
      ${card(`${icon('ball', 26)}${icon('act', 26)}`, 'Your turn: one list', 'Your best shot, a pass to each teammate, your best dribble and your best play, each with its move already picked. Point at one to see it on the court, pick it again to play it. Pause > Menu: full lists every move.')}
      ${card(`${icon('t_dunk', 26)}${icon('shoot', 26)}`, 'Your turn: shoot', 'Dunk, layup, floater, jump shot, three or fadeaway. The dunk is the best finish: at the post, or from the elbow once you beat your man. A shot blocker can stuff it.')}
      ${card(`${icon('t_cross', 24)}${icon('t_between', 24)}${icon('t_backdown', 24)}`, 'Your turn: dribble', 'Crossover, between the legs, behind the back, spin, euro step, back down, hesitation, step-back, pump fake. Beat your man and you are open: then dunk or shoot.')}
      ${card(`${icon('t_rim', 24)}${icon('t_contest', 24)}${icon('t_charge', 24)}`, 'Their turn: defend', 'Three choices: press, give space or deny the pass, each played with the move that does best against what they will likely do (steal, contest, block, take the charge...). You both pick at the same time.')}
      ${card(`${icon('up', 24)}${icon('cross', 24)}`, 'Beat their move', 'The icon over their player is what they will likely do. Up arrow: your move beats it. Cross: it loses to it.')}
      ${card(`${icon('fire', 30)}`, 'Fire and specials', `Win duels to fill your Fire meter (${FIRE.max} flames: +1 per duel won, +2 per steal, pick, block or charge, +1 per forced miss, -1 per turnover). Full Fire unlocks each player's signature special for one move. Every special has a defense that stops it.`)}
      ${card(`${icon('t_pnr', 24)}${icon('t_iso', 24)}${icon('t_pop', 24)}`, 'Plays and passes', 'Players learn passes and team plays (pick and roll, clear-out, hand-off...) by leveling up and training. Shots, dribble moves and defense are the same for everyone.')}
      ${card(`${icon('team', 26)}${icon('t_lob', 24)}`, 'Combos', 'Combo runs a play between two or three players in one move: alley-oop (off the glass too), pick and roll with the roll, give and go, kick-out, backdoor, drive and dish, swing. Each step can fail, and the defense reacts: help at the rim, a switch, a defender jumping the pass.')}
      ${card(`<span class="pips att"><i class="on"></i><i class="on"></i><i class="on"></i><i></i></span>`, 'Moves', `${TUNE.actions} moves per possession. The last one is a shot.`)}
      ${card(icon('hoop', 32), 'Score', `1 inside the arc, 2 outside. First to ${MATCH_RULES.winScore}, or most after ${MATCH_RULES.maxPoss} possessions each.`)}
      <div class="center menu row"><button class="btn primary" id="tut">${icon('play', 22)} Tutorial</button><button class="btn" data-go="league">${icon('play', 22)} Play</button></div>
    </div>`, 'how-screen');
  app.querySelector('#tut')!.addEventListener('click', () => { sfx.tap(); tutorialScreen(); });
}

/** Fire meter: flame pips (lit: bright and solid; empty: dim and dotted). */
const firePips = () => `<span class="fpips">${Array.from({ length: FIRE.max }, () => `<i>${icon('fire', 16)}</i>`).join('')}</span>`;

function matchHud(rivalName: string, rivalColor: string) {
  return `
    <div class="stage" id="stage"></div>
    <div class="hud" id="hud">
      <div class="hteam home" id="t0">${markHTML('home')}<span class="hn">${USER_TEAM.short}</span>${firePips()}<b class="hs" id="s0">0</b></div>
      <div class="hmid"><span id="possn"></span><span class="moves" id="moves"></span></div>
      <div class="hteam away" id="t1" style="--c:${mix(rivalColor, '#000000', 0.5)}"><b class="hs" id="s1">0</b>${firePips()}<span class="hn">${esc(rivalName)}</span>${markHTML('away')}</div>
      <button class="btn small ghost pausebtn icon-btn" id="pause" aria-label="Pause">${icon('pause', 16)}</button>
    </div>
    <div class="win" id="win"></div>
    <div class="banner" id="banner"></div>
    <div class="bigres" id="bigres" aria-live="polite"></div>
    <div class="cutin" id="cutin"></div>`;
}

function bindMatch(el: HTMLElement, rival: RivalTeam | null, opts: MatchOptions) {
  const stage = el.querySelector<HTMLElement>('#stage')!;
  const banner = el.querySelector<HTMLElement>('#banner')!;
  const cutin = el.querySelector<HTMLElement>('#cutin')!;
  const bigres = el.querySelector<HTMLElement>('#bigres')!;
  const win = el.querySelector<HTMLElement>('#win')!;
  let bannerT = 0, cutT = 0, resT = 0;
  dui = new DecisionUI(win, () => match);
  dui.simple = simpleOf();
  const team = save.roster.slice(0, 3);
  const foe = rival ? rival : RIVALS[0];
  const m = new Match(stage, [
    { name: USER_TEAM.name, short: USER_TEAM.short, color: USER_TEAM.color, accent: USER_TEAM.accent, shorts: '#ffffff', kit: HOME_KIT, marker: 'home', players: team },
    { name: foe.name, short: foe.name.slice(0, 3).toUpperCase(), color: foe.color, accent: foe.accent, shorts: '#1d1a2b', kit: awayKit(foe), marker: 'away', players: mirrorPlayers(foe, team) },
  ], { ...opts, coach: undefined }, {
    decision: (open) => {
      el.classList.toggle('deciding', open);
      if (open) { save.duelsSeen++; bigres.classList.remove('show'); }
      dui?.show(open);
    },
    hud: (h) => {
      el.querySelector('#s0')!.textContent = String(h.score[0]);
      el.querySelector('#s1')!.textContent = String(h.score[1]);
      const n = Math.min(h.maxPoss, Math.max(h.poss[0], h.poss[1]) + (h.poss[0] === h.poss[1] ? 1 : 0));
      el.querySelector('#possn')!.innerHTML = opts.tutorial ? `${icon('help', 16)}<b>${'TUTORIAL'.slice(0, 3)}</b>` : h.golden ? `${icon('fire', 16)}<b>GOLD</b>` : `${icon('ball', 16)}<b>${n}/${h.maxPoss}</b>`;
      // Moves left this possession: filled squares (used: hollow).
      el.querySelector('#moves')!.innerHTML = Array.from({ length: h.maxLeft }, (_, i) => `<i class="${i < h.left ? 'on' : ''}"></i>`).join('');
      el.querySelector('#t0')!.classList.toggle('poss', h.offense === 0);
      el.querySelector('#t1')!.classList.toggle('poss', h.offense === 1);
      for (const t of [0, 1] as const) {
        const f = el.querySelector<HTMLElement>(`#t${t}`)!;
        f.querySelectorAll('.fpips i').forEach((p, k) => p.classList.toggle('on', k < h.heat[t]));
        f.classList.toggle('full', h.heat[t] >= FIRE.cost);
      }
      if (!el.classList.contains('deciding')) dui?.idle(h.offense === 0 ? 'att' : 'def');
    },
    banner: (text, color, sub) => {
      banner.innerHTML = `<div class="bn-main" style="--c:${color}">${esc(text)}</div>${sub ? `<div class="bn-sub">${esc(sub)}</div>` : ''}`;
      banner.classList.remove('show');
      void banner.offsetWidth;
      banner.classList.add('show');
      clearTimeout(bannerT);
      bannerT = window.setTimeout(() => banner.classList.remove('show'), 1500);
    },
    explain: () => {},
    duel: (d) => {
      // The result, big over the stage: a word, its icon and the tone's shape (solid, double, dashed).
      const mark = d.res === 'win' ? 'check' : d.res === 'lose' ? 'cross' : 'even';
      bigres.className = `bigres r-${d.res}`;
      bigres.innerHTML = `<div class="br-in">${icon(mark, 32)}<b>${esc(d.word)}</b>${d.pts ? `<em>+${d.pts}</em>` : ''}</div>`;
      void bigres.offsetWidth;
      bigres.classList.add('show');
      clearTimeout(resT);
      resT = window.setTimeout(() => bigres.classList.remove('show'), 1500);
      dui?.duel(d);
    },
    coached: (side) => {
      if (side === 'att') save.coachedAtt = true; else save.coachedDef = true;
      persist(save);
    },
    special: (sp: SpecialDef, pl: Player, team: 0 | 1) => {
      const kit = team === 0 ? HOME_KIT : awayKit(foe);
      cutin.className = `cutin fx-${sp.fx} t${team} ${save.reduceFx ? 'calm' : ''}`;
      cutin.innerHTML = `<div class="ci-band"><img src="${avatarURL(lookOf(pl, kit))}" alt="" width="80" height="80">
        <div><small>${team === 0 ? markHTML('home') : markHTML('away')} #${pl.num}</small><b>${icon('fire', 24)} ${esc(sp.name.toUpperCase())}</b></div></div>`;
      void cutin.offsetWidth;
      cutin.classList.add('show');
      clearTimeout(cutT);
      cutT = window.setTimeout(() => cutin.classList.remove('show'), save.reduceFx ? 1400 : 1500);
    },
    end: (r) => {
      if (r.tutorial) { save.tutorialDone = true; persist(save); leagueScreen(); return; }
      resultScreen(rival!, r);
    },
  });
  match = m;
  el.querySelector('#pause')!.addEventListener('click', () => {
    if (m.phase === 'over' || m.paused) return;
    m.paused = true;
    const ov = document.createElement('div');
    ov.className = 'pause-overlay';
    ov.innerHTML = `<div class="panel"><h2>Paused</h2>
      <button class="btn primary" id="resume">${icon('play', 22)} Resume</button>
      <button class="btn" id="pfx">${icon(save.reduceFx ? 'even' : 'fire', 20)} FX ${save.reduceFx ? 'low' : 'full'}</button>
      <button class="btn" id="pmenu">${menuBtn()}</button>
      <div class="camsel" role="group" aria-label="Camera"><span class="camh">${icon('scout', 16)}Camera</span><div class="camrow">${camButtons()}</div>
        <small class="camnote">${save.reduceFx ? 'FX low: the camera stays still' : '&nbsp;'}</small></div>
      <button class="btn ghost" id="quit">${icon('cross', 20)} Quit</button></div>`;
    el.appendChild(ov);
    ov.querySelector('#resume')!.addEventListener('click', () => { m.paused = false; ov.remove(); });
    ov.querySelector('#pfx')!.addEventListener('click', (e) => {
      save.reduceFx = !save.reduceFx; persist(save);
      m.setReduceFx(!!save.reduceFx);
      (e.currentTarget as HTMLElement).innerHTML = `${icon(save.reduceFx ? 'even' : 'fire', 20)} FX ${save.reduceFx ? 'low' : 'full'}`;
      ov.querySelector('.camnote')!.innerHTML = save.reduceFx ? 'FX low: the camera stays still' : '&nbsp;';
    });
    ov.querySelector('#pmenu')!.addEventListener('click', (e) => {
      sfx.tap();
      setSimple(!simpleOf());
      dui?.setSimple(simpleOf());
      (e.currentTarget as HTMLElement).innerHTML = menuBtn();
    });
    ov.querySelector('.camrow')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-cam]');
      if (!b) return;
      sfx.tap();
      setCam(b.dataset.cam as CamMode);
      m.setCamMode(camOf());
      ov.querySelector('.camrow')!.innerHTML = camButtons();
    });
    ov.querySelector('#quit')!.addEventListener('click', () => {
      if (opts.tutorial) { save.tutorialDone = true; }
      persist(save);
      leagueScreen();
    });
  });
}

function tutorialScreen() {
  const el = mount(matchHud('TUT', RIVALS[0].color), 'match-screen');
  bindMatch(el, null, { tier: 0, tutorial: TUTORIAL, kits: TUTORIAL_KITS, hints: true, reduceFx: save.reduceFx, cam: camOf() });
}

function matchScreen(rival: RivalTeam) {
  if (!save.tutorialDone) { tutorialScreen(); return; }
  const el = mount(matchHud(rival.name.slice(0, 3).toUpperCase(), rival.color), 'match-screen');
  bindMatch(el, rival, { tier: rival.tier, hints: save.duelsSeen < 6, reduceFx: save.reduceFx, cam: camOf(), coach: { att: !save.coachedAtt, def: !save.coachedDef } });
}

function resultScreen(rival: RivalTeam, r: MatchResult) {
  const rewards: Rewards = applyResult(save, rival, r);
  persist(save);
  if (r.won) sfx.levelUp(); else sfx.bad();
  const el = mount(`
    <div class="result ${r.won ? 'won' : 'lost'}">
      <h1>${r.won ? 'VICTORY' : 'DEFEAT'}</h1>
      <div class="final"><span>${markHTML('home')} ${USER_TEAM.short}</span><b>${r.score[0]} - ${r.score[1]}</b><span>${esc(rival.name.slice(0, 3).toUpperCase())} ${markHTML('away')}</span></div>
      <div class="reward">${icon('coin', 24)} +${rewards.coins}</div>
      ${rewards.learned.length ? `<div class="learned-list">${learnedHTML(rewards.learned)}</div>` : ''}
      ${rewards.unlocked ? `<div class="unlock">${icon('lock', 20)} <b>${esc(rewards.unlocked.name)}</b> unlocked</div>` : ''}
      ${r.won && RIVALS.indexOf(rival) === RIVALS.length - 1 ? `<div class="unlock">${icon('trophy', 22)} Champions</div>` : ''}
      <div class="reports">${rewards.reports.map((rep) => {
        const line = r.lines[rep.player.uid];
        return `<div class="rep ${rep.levels ? 'lvl' : ''}">${avatarHTML(rep.player, HOME_KIT, 40)}
          <div><b>${esc(rep.player.name)}</b> <small>Lv ${rep.player.level}</small>
          <small>${line ? `${line.pts} pts - ` : ''}+${rep.xp} XP</small>
          ${rep.levels ? `<small class="up">${icon('up', 14)} LEVEL UP ${rep.stats.map((s) => `${STAT_LABEL[s]}+1`).join(' ')}</small>` : ''}</div></div>`;
      }).join('')}</div>
      <div class="menu row">
        <button class="btn primary" data-go="league">${icon('play', 20)} Next</button>
        <button class="btn sq" data-go="team" aria-label="Team">${icon('team', 24)}</button>
        <button class="btn sq" data-go="scout" aria-label="Scout">${icon('scout', 24)}</button>
      </div>
    </div>`, 'result-screen');
  if (r.won) confetti(el);
}

function confetti(el: HTMLElement) {
  const cols = ['#ff7a1a', '#ffd166', '#3ddc97', '#4cc9f0', '#f72585'];
  for (let i = 0; i < 60; i++) {
    const c = document.createElement('i');
    c.className = 'confetti';
    c.style.left = `${Math.random() * 100}%`;
    c.style.background = cols[i % cols.length];
    c.style.animationDelay = `${Math.random() * 0.8}s`;
    c.style.animationDuration = `${1.8 + Math.random() * 1.5}s`;
    c.style.animationTimingFunction = `steps(${24 + Math.floor(Math.random() * 12)})`;
    el.appendChild(c);
  }
}

const routes: Record<string, () => void> = {
  title: titleScreen,
  league: leagueScreen,
  team: () => teamScreen(),
  scout: () => scoutScreen(),
  how: howScreen,
};

/** Title animation: a home player dribbling, an away player in a defensive stance. */
let titleRaf = 0;
function titleSprites(c: HTMLCanvasElement, rival: RivalTeam) {
  cancelAnimationFrame(titleRaf);
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const me = lookOf(save.roster[0], HOME_KIT);
  const them = lookOf(mirrorPlayers(rival, save.roster)[0], awayKit(rival));
  const t0 = performance.now();
  const frame = (now: number) => {
    if (!c.isConnected) return;
    const t = (now - t0) / 1000;
    g.clearRect(0, 0, c.width, c.height);
    drawPlayer(g, me, tagFrame('Dribble_1', t, true), 30 - FEET.x, 54 - FEET.y, false, true);
    drawPlayer(g, them, tagFrame('Idle_2', t, true), 90 - FEET.x, 54 - FEET.y, true, false);
    titleRaf = requestAnimationFrame(frame);
  };
  titleRaf = requestAnimationFrame(frame);
}

// Tiny hook for automated smoke tests.
(window as unknown as { __turnball: unknown }).__turnball = {
  get match() { return match; },
  save,
  play: (i: number) => matchScreen(RIVALS[i]),
  tutorial: () => tutorialScreen(),
};

app.innerHTML = '<div class="screen boot"><p>LOADING...</p></div>';
Promise.all([loadAtlas(), initIcons(), document.fonts?.load('16px "Press Start 2P"').catch(() => null)])
  .then(() => titleScreen())
  .catch((err) => {
    app.innerHTML = '<div class="screen boot"><p>Could not load the game art. Reload to try again.</p></div>';
    console.error(err);
  });
