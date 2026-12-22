import {center, scale, up} from './geometry.ts';
import {pt,rim,type Shot,type State} from './plays.ts';

// These clips start with the ball wound back behind the head. The first
// frame without a ball is the one where the hand reaches the front rim.
// Pixel offsets are relative to the atlas feet anchor in the unflipped art.
const clips={
  Dunk_2:{reach:14,height:34,hang:0},
  Dunk_3:{reach:14,height:34,hang:7},
  Dunk_7:{reach:14,height:34,hang:0},
};
export function dunkPose(phase:State['phase'],kind:Shot['kind'],away:boolean){
  const tag=kind==='dunk'?'Dunk_2':phase==='screen'?'Dunk_3':'Dunk_7';
  const {reach,height,hang}=clips[tag];
  // Grab the near edge of the 16px hoop, leaving its centre for the ball.
  const contact=pt(rim.x,rim.y+(reach+5)/scale(center));
  const lift=3.05-height/up;
  return {tag,flip:away,contact,lift,reach,height,hang};
}

export function shotPose(a:Shot){
  const short=a.kind==='layup'||a.kind==='floater';
  const tag=a.signature==='euro'?'Double_Clutch':a.signature==='quick'?'Jumpshot_3':
    a.kind==='layup'?'Layup':a.kind==='floater'?'Floater':a.kind==='three'?'Jumpshot_2':'Jumpshot';
  return {short,tag,clearance:short?13:26};
}
