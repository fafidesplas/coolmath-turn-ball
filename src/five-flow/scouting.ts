import {KAI,FINN,JAX,DUKE,slotOf,level,passing,record,type Area} from './team.ts';
import {setup,shot,type Phase,type Scheme,type Shot} from './plays.ts';
import {shotChance} from './reads.ts';
import {chaseBlock,driveStop,extraBoard,perimeterStop} from './match.ts';

type Metric=[label:string, chance:number];
// Compare the same possessions for both players. Exclude chemistry, which is
// tied to the pair, and show it separately on the player's sheet.
export function samples(id:number,preview?:Area):Metric[]{
  const trained=level(id)>=2;
  const chance=(phase:Phase,scheme:Scheme,kind:Shot['kind'],hint:string,sig?:Shot['signature'])=>
    shotChance(id,setup(phase,1,scheme),shot(kind,'',hint,'',sig),0,-1,preview);
  switch(slotOf(id)){
    case KAI:return [
      ['Open Euro step',chance('drive','chase','layup','Open','euro')],
      ['Deep three',chance('check','help','three','Long range')],
      ['Stop a three',perimeterStop(id,preview)]];
    case FINN:return [
      ['Open three',chance('wing','help','three','Open','quick')],
      ['Vs. closeout',chance('wing','chase','three','Contested',trained?'side':'quick')],
      ['Stop a three',perimeterStop(id,preview)]];
    case DUKE:return [
      ['Lob off a cut',chance('cut','help','lob','Open','power')],
      ['Guarded lob',chance('screen','pack','lob','Guarded','power')],
      ['Stop a drive',driveStop(id,preview)]];
    case JAX:return [
      ['Open pull-up',chance('screen','pack','pullup','Open',trained?'pull':undefined)],
      ['Tight pull-up',chance('screen','help','pullup','Contested',trained?'pull':undefined)],
      ['Kick-out three',shotChance(record.team[FINN],setup('corner',1,'help'),shot('three','','Open','','quick'),passing(id,preview))]];
    default:return [
      ['Putback',chance('rebound','help','layup','Close','putback')],
      ['Chase-down block',chaseBlock(id,preview)],
      ['Offensive board',extraBoard(id,preview)]];
  }
}
