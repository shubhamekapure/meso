import {createRequire} from 'module';import fs from 'fs';
const require=createRequire('/Users/shubhamekapure/meso/mcp/package.json');
const puppeteer=require('/Users/shubhamekapure/meso/mcp/node_modules/puppeteer-core');
const D='/Users/shubhamekapure/meso/bench/demo',O='/tmp/meso-demo-check';
fs.mkdirSync(O,{recursive:true});
// one late-in-scene time per scene; also reports any element that overflows the viewport
const T={hook:3.5,meta:9.5,before:15.5,ask:21,split:24.5,src:28.5,budget:32.5,cards:37.5,table:43,rsvp:46.5,flat:53,hoodie:59.5,proof:68,end:74};
const FORMATS=[['16x9',1920,1080,''],['square',1080,1080,'sq'],['vertical',1080,1350,'vt']];
const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--no-sandbox','--hide-scrollbars']});
for(const [n,w,h,c] of FORMATS){const pg=await b.newPage();await pg.setViewport({width:w,height:h,deviceScaleFactor:1});
 await pg.goto('file://'+D+'/index.html');await pg.evaluate(c=>{document.body.className=c;return document.fonts.ready},c);
 for(const [k,t] of Object.entries(T)){await pg.evaluate(t=>window.__render(t),t);await pg.screenshot({path:`${O}/${n}-${k}.png`});
  const bad=await pg.evaluate(()=>{const W=innerWidth,H=innerHeight,out=[];const sc=[...document.querySelectorAll('.scene')].find(s=>s.style.visibility==='visible');
   const cap=sc.querySelector('.cap');const cr=cap&&cap.getBoundingClientRect();
   for(const e of sc.querySelectorAll('*')){if(getComputedStyle(e).display==='none')continue;const r=e.getBoundingClientRect();if(!r.width)continue;
    if(r.left<8||r.right>W-8||r.top<8||r.bottom>H-8)out.push('OFF '+e.className+' '+e.textContent.slice(0,30));
    if(cr&&e!==cap&&(e.classList.contains('win')||e.tagName==='TABLE')&&r.bottom>cr.top)out.push('CAP-OVERLAP '+e.className);
    if(e.scrollWidth>e.clientWidth+2&&e.children.length===0&&getComputedStyle(e).display!=='inline')out.push('CLIP '+e.textContent.slice(0,30));}
   return [...new Set(out)].slice(0,6)});
  if(bad.length)console.log(n,k,bad);}
 await pg.close();}
await b.close();console.log('ok');
