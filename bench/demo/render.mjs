import {createRequire} from 'module';import fs from 'fs';import {execFileSync} from 'child_process';
const require=createRequire('/Users/shubhamekapure/meso/mcp/package.json');
const puppeteer=require('/Users/shubhamekapure/meso/mcp/node_modules/puppeteer-core');
const D='/Users/shubhamekapure/meso/bench/demo',A='/Users/shubhamekapure/meso/docs/assets',FF='/opt/homebrew/bin/ffmpeg';
const FPS=30,DUR=75,N=FPS*DUR;
const run=(a)=>execFileSync(FF,['-y','-loglevel','error',...a]);
fs.mkdirSync(A,{recursive:true});fs.mkdirSync('/tmp/meso-demo-check',{recursive:true});
const only=process.env.ONLY;
const FORMATS=[['16x9',1920,1080,'','meso-demo.mp4'],['square',1080,1080,'sq','meso-demo-square.mp4'],['vertical',1080,1920,'vt','meso-demo-vertical.mp4']].filter(f=>!only||f[0]===only);
const b=await puppeteer.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--no-sandbox','--hide-scrollbars']});
for(const [name,w,h,cls,out] of FORMATS){
 const F=`${D}/frames`;fs.rmSync(F,{recursive:true,force:true});fs.mkdirSync(F,{recursive:true});
 const pg=await b.newPage();await pg.setViewport({width:w,height:h,deviceScaleFactor:1});
 await pg.goto('file://'+D+'/index.html');await pg.evaluate(c=>{document.body.className=c;return document.fonts.ready},cls);
 const step=process.env.STEP?+process.env.STEP:1;
 for(let i=0;i<N;i+=1){
  await pg.evaluate(t=>window.__render(t),i/FPS);
  await pg.screenshot({path:`${F}/f${String(i).padStart(5,'0')}.png`,optimizeForSpeed:true});
  if(i%300===0)console.log(name,i,'/',N);
 }
 await pg.close();
 run(['-framerate',FPS,'-i',F+'/f%05d.png','-c:v','libx264','-pix_fmt','yuv420p','-crf','20','-preset','medium','-movflags','+faststart','-an',A+'/'+out]);
 if(name==='16x9'){
  fs.copyFileSync(F+'/f00060.png',A+'/meso-demo-poster.png');
  run(['-framerate',FPS,'-start_number',19*FPS,'-i',F+'/f%05d.png','-frames:v',12*FPS,'-vf','fps=12,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4',A+'/meso-demo.gif']);
 }
 for(const s of [2,10,18,35,52,65])fs.copyFileSync(`${F}/f${String(s*FPS).padStart(5,'0')}.png`,`/tmp/meso-demo-check/${name}-s${s}.png`);
 fs.rmSync(F,{recursive:true,force:true});
}
await b.close();console.log('done');
