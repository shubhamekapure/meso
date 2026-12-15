// Builds all audio locally (ffmpeg synthesis + macOS `say`) and muxes it onto the silent renders in /tmp/meso-demo-silent.
import fs from 'fs';import {execFileSync,spawnSync} from 'child_process';
const FF='/opt/homebrew/bin/ffmpeg',W='/tmp/meso-audio',S='/tmp/meso-demo-silent',A='/Users/shubhamekapure/meso/docs/assets',DUR=75;
fs.mkdirSync(W,{recursive:true});
const ff=(a)=>execFileSync(FF,['-y','-loglevel','error',...a],{maxBuffer:1<<28});
const ffout=(a)=>{const r=spawnSync(FF,['-hide_banner','-nostats',...a],{encoding:'utf8',maxBuffer:1<<28});return r.stderr+r.stdout};
const ST='aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo';
// ---------- music pad: Am-F-C-G, 90 BPM (bar 2.667 s, a chord every 2 bars), overlapped sin^2 windows
const BAR=60/90*4,STEP=BAR*2,L=STEP*2;
const chords={Am:[110,164.81,220,261.63,329.63],F:[87.31,130.81,174.61,220,261.63],C:[130.81,196,261.63,329.63,392],G:[98,146.83,196,246.94,293.66]};
const names=Object.keys(chords);
for(const n of names){
 const ex=(d)=>`pow(sin(PI*t/${L.toFixed(4)}),2)*(0.8+0.2*sin(2*PI*0.17*t))*0.05*(`+chords[n].map(f=>`sin(2*PI*${f}*${d}*t)+0.45*sin(2*PI*${(f*2).toFixed(2)}*t*${d})*0.3+0.5*sin(2*PI*${f}*${(d*1.004).toFixed(4)}*t)`).join('+')+')';
 ff(['-f','lavfi','-i',`aevalsrc=${ex(0.998).replaceAll(',','\\,')}|${ex(1.003).replaceAll(',','\\,')}:d=${L.toFixed(4)}:s=44100`,'-c:a','pcm_f32le',`${W}/chord_${n}.wav`]);
}
const NCH=Math.ceil((DUR+STEP/2)/STEP)+1;
let parts=[];const use={};for(let k=0;k<NCH;k++)(use[names[k%4]]??=[]).push(k);
let fc=[];const labels=[];
names.forEach((n,i)=>{const ks=use[n];fc.push(`[${i}:a]asplit=${ks.length}${ks.map(k=>`[${n}${k}]`).join('')}`);ks.forEach(k=>{fc.push(`[${n}${k}]adelay=${Math.round(k*STEP*1000)}:all=1[d${k}]`);labels.push(`[d${k}]`)})});
fc.push(`${labels.join('')}amix=inputs=${labels.length}:normalize=0:duration=longest,atrim=start=${STEP/2}:duration=${DUR},asetpts=PTS-STARTPTS[pad]`);
// soft kick on every beat from 4 s
const bt=60/90;
fc.push(`[4:a]lowpass=f=110,volume=0.5,adelay=4000:all=1,afade=t=in:st=4:d=2.5,atrim=0:${DUR},apad=whole_dur=${DUR}[kick]`);
fc.push(`[pad][kick]amix=inputs=2:normalize=0,lowpass=f=2400,aecho=0.8:0.6:45|110|190:0.32|0.26|0.18,loudnorm=I=-24:TP=-3:LRA=7,afade=t=in:d=1,afade=t=out:st=${DUR-2}:d=2,${ST}[out]`);
ff([...names.flatMap(n=>['-i',`${W}/chord_${n}.wav`]),'-f','lavfi','-i',`aevalsrc=sin(2*PI*(45*mod(t\\,${bt.toFixed(5)})+3.2*(1-exp(-25*mod(t\\,${bt.toFixed(5)})))))*exp(-7*mod(t\\,${bt.toFixed(5)})):d=${DUR}:s=44100`,'-filter_complex',fc.join(';'),'-map','[out]','-c:a','pcm_f32le',`${W}/music.wav`]);
// ---------- sfx sources
ff(['-f','lavfi','-i','aevalsrc=0.16*sin(2*PI*1480*t)*exp(-t*60):d=0.18:s=44100','-ac','2',`${W}/tick.wav`]);
ff(['-f','lavfi','-i','aevalsrc=0.16*sin(2*PI*1976*t)*exp(-t*45)+0.06*sin(2*PI*2960*t)*exp(-t*45):d=0.25:s=44100','-ac','2',`${W}/tickhi.wav`]);
ff(['-f','lavfi','-i','aevalsrc=0.2*sin(2*PI*660*t)*exp(-t*9)+0.12*sin(2*PI*990*t)*exp(-t*11):d=0.7:s=44100','-ac','2',`${W}/ding.wav`]);
ff(['-f','lavfi','-i','anoisesrc=color=pink:d=1.0:r=44100:a=0.9','-af','highpass=f=400,lowpass=f=3200,afade=t=in:d=0.55:curve=qsin,afade=t=out:st=0.55:d=0.45:curve=hsin,aecho=0.7:0.5:80:0.3,volume=0.35','-ac','2',`${W}/whoosh.wav`]);
// ---------- timeline (scene start + element offset, from bench/demo/index.html)
const scenes={hook:0,meta:4,before:10,ask:16,split:21.5,src:25,budget:29,cards:33,table:38,rsvp:43.5,flat:47,hoodie:53.5,proof:60,end:68.5};
const whoosh=Object.values(scenes).slice(1).map(t=>t-0.3);
const o=(sc,arr)=>arr.map(x=>scenes[sc]+x);
const tick=[...o('hook',[.5,.8,1.1]),...o('meta',[.3,1.1,1.9]),...o('before',[.3,1.9]),...o('ask',[.3,1.9]),...o('split',[.1,.4]),
 ...o('src',[.6,.8,1,1.5,1.7,1.9]),...o('budget',[.5,.75,1,1.25]),...o('cards',[.5,.8,1.1,1.4,1.7]),...o('table',[.7,1.2,1.7,2.2]),...o('rsvp',[.9]),
 ...o('flat',[.4,.7,1.2,1.6,2,2.4]),...o('hoodie',[.4,.7,1.2,1.7]),...o('end',[1.7])];
const tickhi=[...o('hoodie',[2.4])];
const ding=[...o('hook',[0]),...o('meta',[3]),...o('proof',[.3,1.7,3.1]),...o('end',[.2,1])];
const sets=[['whoosh',whoosh,2],['tick',tick,3],['tickhi',tickhi,4],['ding',ding,5]];
let sf=[];const sl=[];
sets.forEach(([n,ts,idx])=>{sf.push(`[${idx}:a]asplit=${ts.length}${ts.map((_,i)=>`[${n}${i}]`).join('')}`);ts.forEach((t,i)=>{sf.push(`[${n}${i}]adelay=${Math.round(Math.max(0,t)*1000)}:all=1[${n}d${i}]`);sl.push(`[${n}d${i}]`)})});
sf.push(`[0:a]${sl.length?'':''}anull[base]`);
sf.push(`[base]${sl.join('')}amix=inputs=${sl.length+1}:normalize=0:duration=first,atrim=0:${DUR},${ST}[sfx]`);
ff(['-f','lavfi','-t',DUR,'-i','anullsrc=r=44100:cl=stereo','-f','lavfi','-t','1','-i','anullsrc=r=44100:cl=stereo',...['whoosh','tick','tickhi','ding'].flatMap(n=>['-i',`${W}/${n}.wav`]).slice(0,0),'-i',`${W}/whoosh.wav`,'-i',`${W}/tick.wav`,'-i',`${W}/tickhi.wav`,'-i',`${W}/ding.wav`,'-filter_complex',sf.join(';'),'-map','[sfx]','-c:a','pcm_f32le',`${W}/sfx.wav`]);
// ---------- voiceover (macOS say, Samantha) timed from voiceover.txt
const lines=fs.readFileSync('/Users/shubhamekapure/meso/bench/demo/voiceover.txt','utf8').split('\n').filter(l=>l&&!l.startsWith('#')).map(l=>{const [t,...r]=l.split('|');return [+t,r.join('|').trim()]});
const vf=[];const vl=[];
lines.forEach(([t,txt],i)=>{execFileSync('/usr/bin/say',['-v','Samantha','-r','180','-o',`${W}/vo${i}.aiff`,txt]);});
// report line timing; warn when a line runs into the next one or past the end
lines.forEach(([t,txt],i)=>{const d=+spawnSync('/opt/homebrew/bin/ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0',`${W}/vo${i}.aiff`],{encoding:'utf8'}).stdout;const end=t+d,next=lines[i+1]?lines[i+1][0]:DUR;console.log(`vo ${t.toFixed(1)}-${end.toFixed(1)}${end>next-0.15?'  << OVERLAP':''}  ${txt}`)});
ff(['-f','lavfi','-t',DUR,'-i','anullsrc=r=44100:cl=stereo',...lines.flatMap((_,i)=>['-i',`${W}/vo${i}.aiff`]),'-filter_complex',
 lines.map((l,i)=>`[${i+1}:a]aformat=sample_rates=44100:channel_layouts=stereo,adelay=${Math.round(l[0]*1000)}:all=1[v${i}]`).join(';')+`;[0:a]anull[b];[b]${lines.map((_,i)=>`[v${i}]`).join('')}amix=inputs=${lines.length+1}:normalize=0:duration=first,loudnorm=I=-18:TP=-3,atrim=0:${DUR},${ST}[vo]`,'-map','[vo]','-c:a','pcm_f32le',`${W}/vo.wav`]);
// ---------- masters
const norm=(inp,fcx,label)=>{ // two-pass loudnorm to -16 LUFS
 const pre=`${fcx};[${label}]loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json[ln]`;
 const txt=ffout([...inp,'-filter_complex',pre,'-map','[ln]','-f','null','-']);
 const j=JSON.parse(txt.slice(txt.lastIndexOf('{'),txt.lastIndexOf('}')+1));
 return `${fcx};[${label}]loudnorm=I=-16:TP=-1.5:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true,aformat=sample_rates=48000:channel_layouts=stereo[final]`;
};
const mux=(inp,fcx,label,video,out)=>{
 const full=norm(inp,fcx,label);
 ff([...inp,'-i',video,'-filter_complex',full,'-map',`${inp.filter(x=>x==='-i').length}:v`,'-map','[final]','-c:v','copy','-c:a','aac','-b:a','192k','-t',DUR,'-movflags','+faststart',out]);
};
const IN_M=['-i',`${W}/music.wav`,'-i',`${W}/sfx.wav`];
const MIX_M='[0:a]volume=1[m];[1:a]volume=1.35[s];[m][s]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.35:level=disabled[mix]';
if(!fs.existsSync(S+"/meso-demo.mp4")){console.log("no video yet");process.exit(0)}
for(const [v,out] of [['meso-demo.mp4','meso-demo.mp4'],['meso-demo-square.mp4','meso-demo-square.mp4'],['meso-demo-vertical.mp4','meso-demo-vertical.mp4']])
 mux(IN_M,MIX_M,'mix',`${S}/${v}`,`${A}/${out}`);
const IN_V=[...IN_M,'-i',`${W}/vo.wav`];
const MIX_V='[0:a]anull[m];[2:a]asplit=2[vk][vv];[m][vk]sidechaincompress=threshold=0.015:ratio=12:attack=40:release=600:makeup=1[md];[1:a]volume=1.1[s];[md][s][vv]amix=inputs=3:normalize=0:duration=first,alimiter=limit=0.35:level=disabled[mix]';
mux(IN_V,MIX_V,'mix',`${S}/meso-demo.mp4`,`${A}/meso-demo-voiceover.mp4`);
console.log('audio done');
