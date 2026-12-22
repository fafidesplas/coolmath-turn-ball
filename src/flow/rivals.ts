// Fixed scouting tendencies for the whole game. A double team necessarily
// leaves someone free. "Focus" is the response to two straight attempts.
export const rivals = [
  {
    name:'Surge', kit:['#164d60','#142439','#4dcebc','#bffff0'],
    note:'Their big steps up on drives.',
    offense:'Watch for the drive.',
    big:1, wing:.41, trap:.85, chase:.38, recover:.32,
  },
  {
    name:'Hawks', kit:['#792d47','#3b1832','#ff7354','#ffe7ad'],
    note:'Their guards chase shooters.',
    offense:'They look for threes.',
    big:.32, wing:.08, trap:.54, chase:1, recover:.94,
  },
  {
    name:'Towers', kit:['#43347a','#261946','#b19aff','#fff2bc'],
    note:'They pack the paint.',
    offense:'They like to pass to cutters.',
    big:.12, wing:1, trap:0, chase:.1, recover:.08,
  },
] as const;
export type Focus='arc'|'duke'|'lane'|null;
export type Matchup={team:number; focus:Focus};
export const focusNote={
  arc:'Two threes. They’re closing out.',
  duke:'They’re denying Duke after two feeds.',
  lane:'Two inside shots. They’re crowding the lane.',
};
export function matchup(team:number, attempts:Focus[]=[]):Matchup {
  const last=attempts.at(-1);
  // One counter per streak. Three or four identical attempts keep the
  // counter in place until the offense changes its point of attack.
  return {team,focus:last && attempts.at(-2)===last ? last:null};
}
export function approach({team,focus}:Matchup) {
  const base=rivals[team];
  if(focus==='arc')return {...base,wing:0,chase:1,recover:1,big:base.big*.4};
  if(focus==='duke')return {...base,big:0,wing:1,trap:0,recover:0};
  if(focus==='lane')return {...base,big:1,wing:1,trap:1,chase:0,recover:.08};
  return base;
}
