import './closeup.css';
import {strips,tempo,type Tempo,type PanelKind} from './cinema';

const art=import.meta.glob<string>('./panels/arena-*.webp',{eager:true,query:'?url',import:'default'});
const starters=new URL('./starters-natural.webp',import.meta.url).href;
export const accents=['#a4e7bd','#ffce3c','#ff8467','#96dbed','#b3dc66','#ffad55','#87d5ed','#ff8664'];

const load=(urls:string[])=>Promise.all(urls.map(src=>{
  const im=new Image();im.src=src;return im.decode();
}));
// The menu needs the lineup and the court. The manga strips are most of the
// download, so they load behind it. A strip that fails must not stop a match.
export const loadArtwork=()=>load([starters,new URL('./arena-natural.webp',import.meta.url).href]);
export const loadPanels=()=>load(Object.values(art)).catch(()=>{});

// Keep the same crop in small passing flags, the lineup and the full manga cut-in.
export function face(id:number){
  const count=5,row=id;
  const zoom=104*count,position=100*(2+104*row)/(zoom-100);
  const pan=[62,49,65,61,55,61,52,61][id];
  return `<span class="portrait" aria-hidden="true" style="--faces:url('${starters}');--zoom:${zoom}%;--pos:${position}%;--pan:${pan}%"></span>`;
}

export function setupCloseup(root:HTMLElement){
  const host=root.querySelector('#court')!;
  let active:HTMLElement|undefined;
  const close=()=>{active?.remove();active=undefined};
  // This follows the renderer clock, including pauses for help or a hidden tab.
  function seek(t:number){
    if(!active)return;
    const enter=Math.max(0,1-t/.12),exit=Math.max(0,(t-.81)/.19);
    const offset=55*enter**3+33*exit**3;
    active.style.transform='translateX('+(active.classList.contains('right')?offset:-offset)+'%)';
    active.style.opacity=String(Math.max(0,1-Math.max(enter**3,exit**3)));
  }
  function play(content:string,right:boolean,span:number,accent:string){
    close();
    const panel=document.createElement('div');
    panel.className='closeup'+(right?' right':'');
    panel.setAttribute('aria-hidden','true');
    panel.innerHTML='<div class="page"><div class="border"><div class="crop">'+content+'</div></div></div>';
    panel.style.setProperty('--span',String(span));
    panel.style.setProperty('--accent',accent);
    host.append(panel);
    active=panel;
    seek(0);
    return panel;
  }
  function show(i:number,no:number,word:string,right:boolean,corner:boolean){
    const panel=play(face(i),right,corner?.415:.45,accents[i]);
    const caption=document.createElement('b');
    caption.textContent='#'+no+'  '+word;
    panel.append(caption);
  }
  function action(kind:PanelKind,right:boolean,flip:boolean,cue:Tempo){
    const [file,row,center]=strips[kind];
    const url=art['./panels/arena-'+file+'.webp'];
    // Keep the action moving in the direction of the winner even when the
    // bevel is mirrored. Crop each sheet around its own point of contact.
    const content=`<span class="sheet" style="transform:scaleX(${right===flip?1:-1})">
      <img alt="" src="${url}" style="top:${row?'-102%':'0'};translate:-${center}% 0"></span>`;
    play(content,right,tempo[cue].width,'#ffefd2').dataset.action=kind;
  }
  return {close,show,action,seek};
}
