import './closeup.css';
import {record} from './team';

const starters=new URL('./starters-natural.webp',import.meta.url).href;
const recruits=new URL('./market-natural.webp',import.meta.url).href;
export const accents=['#a4e7bd','#ffce3c','#ff8467','#96dbed','#b3dc66','#ffad55','#87d5ed','#ff8664'];

export function loadArtwork(){
  return Promise.all([starters,recruits,new URL('./arena-natural.webp',import.meta.url).href].map(src=>{
    const im=new Image();im.src=src;return im.decode();
  }));
}

// Keep the same crop in small passing flags, the lineup and the full manga cut-in.
export function face(id:number){
  const count=id<5?5:3,row=id<5?id:id-5;
  const zoom=104*count,position=100*(2+104*row)/(zoom-100);
  const pan=[62,49,65,61,55,61,52,61][id];
  return `<span class="portrait" aria-hidden="true" style="--faces:url('${id<5?starters:recruits}');--zoom:${zoom}%;--pos:${position}%;--pan:${pan}%"></span>`;
}

export function setupCloseup(root:HTMLElement){
  const panel=document.createElement('div');
  panel.className='closeup';
  panel.setAttribute('aria-hidden','true');
  panel.innerHTML='<div class="page"><div class="border"><div class="crop"></div></div></div><b></b>';
  root.querySelector('#court')!.append(panel);
  const close=()=>panel.classList.remove('play');
  panel.addEventListener('animationend',close);
  function show(i:number,no:number,word:string,right:boolean,corner:boolean,ms:number){
    const id=record.team[i];
    panel.querySelector('.crop')!.innerHTML=face(id);
    panel.querySelector('b')!.textContent='#'+no+'  '+word;
    panel.style.setProperty('--time',ms+'ms');
    panel.style.setProperty('--accent',accents[id]);
    panel.className='closeup play'+(right?' right':'')+(corner?' corner':'');
  }
  return {close,show};
}
