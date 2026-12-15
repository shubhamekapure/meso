import {createRequire} from 'module';import fs from 'fs';import {execFileSync} from 'child_process';
const require=createRequire('/Users/shubhamekapure/meso/mcp/package.json');
const puppeteer=require('/Users/shubhamekapure/meso/mcp/node_modules/puppeteer-core');
const D='/Users/shubhamekapure/meso/bench/demo',A='/Users/shubhamekapure/meso/docs/assets',S='/tmp/meso-demo-silent',FF='/opt/homebrew/bin/ffmpeg';
const FPS=30,DUR=75,N=FPS*DUR;
const run=(a)=>execFileSync(FF,['-y','-loglevel','error',...a]);
fs.mkdirSync(A,{recursive:true});fs.mkdirSync(S,{recursive:true});
// Silent video-only masters go to /tmp/meso-demo-silent; audio.mjs muxes audio and writes final mp4s to docs/assets.
const FORMATS=[['16x9',1920,1080,'','meso-demo.mp4'],['square',1080,1080,'sq','meso-demo-square.mp4'],['vertical',1080,1350,'vt','meso-demo-vertical.mp4']];
const only=fs.existsSync('/tmp/meso-only')?fs.readFileSync('/tmp/meso-only','utf8').trim().split(','):null; // optional: re-render only some formats
const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--no-sandbox','--hide-scrollbars']});
for(const [name,w,h,cls,out] of FORMATS.filter(f=>!only||only.includes(f[0]))){
 const F=`${D}/frames`;fs.rmSync(F,{recursive:true,force:true});fs.mkdirSync(F,{recursive:true});
 const pg=await b.newPage();await pg.setViewport({width:w,height:h,deviceScaleFactor:1});
 await pg.goto('file://'+D+'/index.html');await pg.evaluate(c=>{document.body.className=c;return document.fonts.ready},cls);
 for(let i=0;i<N;i++){
  await pg.evaluate(t=>window.__render(t),i/FPS);
  await pg.screenshot({path:`${F}/f${String(i).padStart(5,'0')}.png`,optimizeForSpeed:true});
  if(i%300===0)console.log(name,i,'/',N);
 }
 await pg.close();
 run(['-framerate',FPS,'-i',F+'/f%05d.png','-c:v','libx264','-pix_fmt','yuv420p','-crf','20','-preset','medium','-movflags','+faststart','-an',S+'/'+out]);
 if(name==='16x9'){
  fs.copyFileSync(F+'/f00105.png',A+'/meso-demo-poster.png'); // 3.5 s: hook headline + linked results
  // silent ~18 s GIF: hook (0-4 s), split screen (21.5-25 s), proof (60-66 s), end card (69-73 s), last frame held 1.5 s
  const segs=[[0,4],[21.5,25],[60,66],[69,73]];
  run(['-i',S+'/'+out,'-filter_complex',`[0:v]split=${segs.length}${segs.map((_,i)=>`[s${i}]`).join('')};${segs.map(([a,b],i)=>`[s${i}]trim=${a}:${b},setpts=PTS-STARTPTS[t${i}]`).join(';')};${segs.map((_,i)=>`[t${i}]`).join('')}concat=n=${segs.length}:v=1,tpad=stop_mode=clone:stop_duration=1.5,fps=12,scale=800:-1:flags=lanczos,split[p][q];[p]palettegen=max_colors=64[pal];[q][pal]paletteuse=dither=bayer:bayer_scale=5`,'-loop','0',A+'/meso-demo.gif']);
 }
 fs.rmSync(F,{recursive:true,force:true});
}
await b.close();console.log('done');
