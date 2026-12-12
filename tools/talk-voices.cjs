'use strict';

// Google AI Studio → 24 kHz batch WAV → indexed, per-line dialogue clips.
// Fixed batches never change order when files are imported or sequels added.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const { createHash, randomUUID } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { makeWav, measureGaps, readPcm, splitWav } = require('./split-dialogue-wav.cjs');
const root = path.resolve(__dirname, '..');
const dir = path.join(root, 'audio-talk');
const catalogPath = path.join(dir, 'catalog.js');
const actors = {
  真帆: ['maho','Hali','A mother in her early thirties casually chatting with a close friend over lunch in Tokyo. Native conversational Japanese, warm, a little self-conscious, small shifts of rhythm, no announcer tone.'],
  周: ['zhou','Tova','A thoughtful father confiding in a teacher in a quiet room. Soft, slightly hesitant, polite Japanese, speaking plainly.'],
  彩: ['aya','Fola','Chatting to a close colleague while putting away class materials. Quick, lively Japanese, a dry little smile, curious and candid.'],
  田中: ['tanaka','Fola','A nursery teacher chatting quietly to a parent at the door. Steady and warm, natural Japanese with gentle pauses.'],
  健太: ['kenta','Elio','An ordinary husband calling home on his way to pick up his daughter. Easy, matter-of-fact Japanese. No theatrical emphasis or forced low pitch.'],
  航平: ['kohei','Elio','A former colleague chatting across a café table. Casual Tokyo Japanese, relaxed, lightly amused, never theatrical or breathy.']
};
const playerStyles = {
  真帆:'Talking to a friend over lunch, upbeat, candid and sympathetic.',
  周:'A teacher patiently offering one parent a practical suggestion. Warm, quiet and professional.',
  彩:'Two colleagues winding down after work, a wry smile, relaxed and quick.',
  田中:'Talking to a nursery teacher at the door. Gentle, slightly hesitant but confident and polite.',
  健太:'A wife chatting frankly with her husband on the phone, warm, practical, natural pace.',
  航平:'Catching up casually with an old colleague at a café, curious and friendly.'
};
const usage = [
  'node tools/talk-voices.cjs --plan | --check | --sync',
  'node tools/talk-voices.cjs --studio [batch] | --text batch | --json | --export folder',
  'node tools/talk-voices.cjs --import batch input.wav [--dry-run] [--gap=900 | --cuts=4.8,9.2,... | --asr=file.json | --whisper] [--confirmed]',
  'An individual key (e.g. screen-opening) may replace a batch name.',
  'Use --sessions to list paired recordings. Pass session-01 etc. as the batch for --import.',
  'Add --core to work on the initial cues while talk-sequels.js is still being edited.',
  'Without a transcript, review each take and repeat with --confirmed. Optional --cuts lists seconds within quiet gaps.',
  'Optional --whisper uses MACHIKADO_WHISPER_DIR with Release/whisper-cli.exe and base.bin.'
].join('\n');

function load(core=false) {
  const ctx=vm.createContext({window:{}});
  for(const file of ['talk-life.js','talk-school.js','talk-social.js','talk-sequels.js','talk-sichuan.js','talk-off.js','talk-weekend.js']){
    if(['talk-sichuan.js','talk-off.js','talk-weekend.js'].includes(file)&&!ctx.window.talkSequels)continue;
    const src=path.join(root,file);
    if(file==='talk-sequels.js'&&(core||!fs.existsSync(src)))continue;
    vm.runInContext(fs.readFileSync(src,'utf8'),ctx,{filename:file});
  }
  const {talkLife,talkSchool,talkSocial,talkSequels}=ctx.window;
  const batches=new Map(), lines=new Map();
  const off=[...(ctx.window.talkOff||[]),...(ctx.window.talkWeekend||[])];
  for(const t of [...talkLife,...talkSchool,...talkSocial,...(ctx.window.talkSichuan||[]),...off]){
    const [actor,voice,style]=actors[t.person];
    function push(suffix,pair,mine=false,sequel=false){
      const key=t.id+'-'+suffix;
      if(lines.has(key)||!/^[a-z][a-z0-9-]+$/.test(key)||!pair?.[0]?.trim())throw Error('Invalid or duplicate cue '+key);
      const id=off.includes(t)?t.id+'-'+(mine?'misaki':actor):ctx.window.talkSichuan?.includes(t)
        ? 'sc-'+(mine?'misaki-':'')+actor
        : (mine?'misaki-':'')+actor+(sequel?'-extra':'');
      const mood={vinyl:'Two friends recognizing an old song in a vinyl shop. Quietly delighted.',
        salary:'Two coworkers discussing extra pay privately over drinks after work.',
        solo:'A couple discussing a solo vacation by phone. Slight surprise, warmth, ordinary pitch.',
        movie:'Two former coworkers playfully disagreeing about an ambiguous film ending.',
        pottery:'Friends taking a first look at a handmade cup, gently teasing.',
        budget:'A couple discussing personal spending and a used camera. Wry and affectionate.',
        transfer:'Two close colleagues quietly discussing a possible career change.',
        supper:'Old colleagues joking about a first attempt at Sichuan home cooking.'}[t.id];
      const line={key,text:pair[0],person:mine?'美咲':t.person,voice:mine?'Hali':voice,
        style:mood?mood+' Native conversational Japanese. Understated, no theatrical projection.':
          mine?'A woman of 31, everyday Japanese. '+playerStyles[t.person]:style};
      if(!batches.has(id))batches.set(id,[]);
      batches.get(id).push(line);
      lines.set(key,line);
    }
    push('opening', t.opening);
    t.routes.forEach((r,i)=>{
      for(const field of ['say','ask','example','end'])push(i+'-'+field,r[field],field==='say'||field==='example');
      if(!talkSequels)return;
      const choices=talkSequels[t.id]?.[i];
      if(choices?.length!==2)throw Error('Expected two sequels for '+t.id+'-'+i);
      choices.forEach((choice,j)=>{
        push(i+'-'+j+'-say',choice.say,true,true);
        push(i+'-'+j+'-reply',choice.reply,false,true);
      });
    });
  }
  return {batches,lines};
}

function script(lines) {
  return lines.map(l=>l.text).join(' <long pause><long pause>\n');
}
function direction(lines){
  return lines[0].style+' Keep a full two seconds of silence between lines.';
}
function studio(id,lines) {
  const {person,voice}=lines[0];
  return [id+' · '+person+' · '+voice,direction(lines),'','台词',script(lines),'','顺序  '+lines.map(l=>l.key).join(' ')].join('\n');
}
// The two scripts in each AI Studio recording were read in this order.
const sessions=[
  'salary-aya transfer-aya','vinyl-maho pottery-maho',
  'solo-kenta budget-kenta','movie-kohei supper-kohei',
  'salary-misaki transfer-misaki','vinyl-misaki pottery-misaki',
  'solo-misaki budget-misaki','movie-misaki supper-misaki',
  'sc-misaki-tanaka sc-misaki-kenta','sc-misaki-maho sc-misaki-aya',
  ...['maho','aya','kenta','kohei','zhou','tanaka'].map(x=>'misaki-'+x+' misaki-'+x+'-extra'),
  ...['zhou','kenta','kohei','aya','tanaka'].map(x=>x+' '+x+'-extra')
];
function select(data,id){
  if(/^session-\d{2}$/.test(id)){
    const names=sessions[Number(id.slice(-2))-1];
    if(!names)throw Error('Unknown recording '+id);
    const lines=names.split(' ').flatMap(name=>select(data,name));
    const number=Number(id.slice(-2));
    const expected=number>=5&&number<=16?16:18;
    if(lines.length!==expected||lines.some(l=>l.voice!==lines[0].voice||l.person!==lines[0].person))throw Error('Recording mismatch '+id);
    return lines;
  }
  if(data.batches.has(id))return data.batches.get(id);
  if(data.lines.has(id))return [data.lines.get(id)];
  throw Error('Unknown batch or cue. Run --plan first.');
}
function main(args){
  const data=load(args.includes('--core'));
  args=args.filter(arg=>arg!=='--core');
  const [cmd,id,file,...options]=args;
  if(!cmd||cmd==='--help')return console.log(usage);
  if(cmd==='--sessions'){
    const keys=new Set();
    sessions.forEach((names,i)=>{
      const label='session-'+String(i+1).padStart(2,'0'),lines=select(data,label);
      for(const line of lines){
        if(keys.has(line.key))throw Error('Repeated take '+line.key);
        keys.add(line.key);
      }
      console.log(label,names,lines[0].person,lines[0].voice,lines.length,lines[0].text.slice(0,15));
    });
    return console.log(keys.size+' unique cues');
  }
  if(cmd==='--plan'){
    let n=0;
    for(const [name,lines] of data.batches){
      const pending=lines.filter(l=>!fs.existsSync(path.join(dir,l.key+'.wav'))).length;
      n+=pending;
      console.log(name,lines[0].voice,lines[0].person,pending+'/'+lines.length);
    }
    return console.log(n+'/'+data.lines.size+' pending');
  }
  if(cmd==='--text')return console.log(script(select(data,id)));
  if(cmd==='--json'){
    const list=Array.from(data.batches,([batch,lines])=>({
      batch,person:lines[0].person,voice:lines[0].voice,style:direction(lines),text:script(lines),
      cues:lines.map(({key,text})=>({key,text,ready:fs.existsSync(path.join(dir,key+'.wav'))}))
    }));
    return console.log(JSON.stringify(list,null,2));
  }
  if(cmd==='--studio'){
    if(id)return console.log(studio(id,select(data,id)));
    for(const [name,lines] of data.batches)console.log(studio(name,lines)+'\n');
    return;
  }
  if(cmd==='--export'&&id){
    const target=path.resolve(id);
    fs.mkdirSync(target,{recursive:true});
    const files=[];
    for(const [name,lines] of data.batches){
      files.push([path.join(target,name+'.txt'),script(lines)],[path.join(target,name+'.info.txt'),studio(name,lines)]);
    }
    if(files.some(([f])=>fs.existsSync(f)))throw Error('Choose a new folder. Existing scripts will not be overwritten.');
    for(const [f,content] of files)fs.writeFileSync(f,content+'\n',{flag:'wx'});
    return console.log(data.batches.size+' batches exported to '+target);
  }
  if(cmd==='--sync'||cmd==='--check')return catalog(data,cmd==='--sync');
  if(cmd==='--import'&&id&&file)return ingest(data,select(data,id),file,options);
  throw Error(usage);
}
if(require.main===module){
  try {main(process.argv.slice(2));}
  catch(error){console.error(error.message);process.exitCode=1;}
}

function inspect(wav,key){
  const {samples,sampleRate}=readPcm(wav);
  if(sampleRate!==24000)throw Error(key+' must be a 24 kHz Google Studio WAV.');
  const duration=samples.length/(2*sampleRate);
  let peak=0,squares=0;
  for(let i=0;i<samples.length;i+=2){
    const x=samples.readInt16LE(i);
    peak=Math.max(peak,Math.abs(x));
    squares+=x*x;
  }
  const rms=Math.sqrt(squares/(samples.length/2));
  if(duration<.65||duration>32||peak<800||rms<100)throw Error(key+' has an implausible duration or sound level.');
  return {samples,sampleRate,peak,rms,duration,hash:createHash('sha256').update(samples).digest('hex')};
}
function balanced(wav,key){
  const {samples,sampleRate,peak,rms}=inspect(wav,key);
  const gain=Math.min(1,32767*10**(-1.4/20)/peak,32767*10**(-21/20)/rms);
  if(gain===1)return wav;
  const adjusted=Buffer.alloc(samples.length);
  for(let i=0;i<samples.length;i+=2)adjusted.writeInt16LE(Math.round(samples.readInt16LE(i)*gain),i);
  return makeWav(adjusted,sampleRate);
}
function indexClips(data,proposed=new Map()){
  const hashKeys=new Map(), result={};
  if(fs.existsSync(dir))for(const file of fs.readdirSync(dir)){
    if(/\.wav$/i.test(file)&&!data.lines.has(file.slice(0,-4))){
      throw Error('Unexpected cue '+file+'. Check the scripts or remove --core before rebuilding the catalog.');
    }
  }
  for(const key of [...data.lines.keys()].sort()){
    const file=path.join(dir,key+'.wav');
    const exists=fs.existsSync(file);
    if(exists&&proposed.has(key))throw Error(key+' already exists. No clips overwritten.');
    if(!exists&&!proposed.has(key))continue;
    const {hash}=inspect(proposed.get(key)??fs.readFileSync(file),key);
    if(hashKeys.has(hash))throw Error('Duplicate audio: '+hashKeys.get(hash)+' and '+key);
    hashKeys.set(hash,key);
    result[key]='audio-talk/'+key+'.wav';
  }
  return result;
}
function catalog(data,sync){
  const listed=indexClips(data);
  const source='window.talkAudio = '+JSON.stringify(listed,null,2)+';\n';
  if(sync){
    fs.mkdirSync(dir,{recursive:true});
    const tmp=catalogPath+'.'+randomUUID()+'.tmp';
    fs.writeFileSync(tmp,source,{flag:'wx'});
    fs.renameSync(tmp,catalogPath);
  }else{
    if(!fs.existsSync(catalogPath)||fs.readFileSync(catalogPath,'utf8').replaceAll('\r\n','\n')!==source){
      throw Error('Catalog missing or outdated. Run --sync after reviewing the files.');
    }
  }
  console.log(Object.keys(listed).length+'/'+data.lines.size+' clips verified. '+(sync?'Catalog refreshed.':'Catalog current.'));
}

// Whisper.cpp full JSON is also accepted from an independent transcription pass.
function transcribe({samples,sampleRate}){
  const engine=process.env.MACHIKADO_WHISPER_DIR;
  if(!engine)throw Error('Set MACHIKADO_WHISPER_DIR or use --asr=file.json.');
  const exe=path.join(engine,'Release','whisper-cli.exe');
  const model=path.join(engine,process.env.MACHIKADO_WHISPER_MODEL||'base.bin');
  if(!fs.existsSync(exe)||!fs.existsSync(model))throw Error('Missing Whisper executable or model in '+engine);
  if(sampleRate!==24000)throw Error('Expected 24 kHz audio.');
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'talk-asr-'));
  const target=path.join(folder,'transcript');
  const wav=path.join(folder,'input.wav');
  const out=Buffer.alloc(Math.floor(samples.length/3)*2);
  for(let i=0;i<out.length;i+=2){
    const frame=i*.75;
    const pos=Math.floor(frame)*2;
    const left=samples.readInt16LE(pos);
    const right=samples.readInt16LE(Math.min(samples.length-2,pos+2));
    out.writeInt16LE(Number.isInteger(frame)?left:Math.round((left+right)/2),i);
  }
  fs.writeFileSync(wav,makeWav(out,16000));
  const proc=spawnSync(exe,['-m',model,'-f',wav,'-l','ja','-t','2','-bs','1','-bo','1','-nf','-ml','22','-ojf','-of',target],{stdio:'inherit',windowsHide:true});
  fs.unlinkSync(wav);
  if(proc.error||proc.status!==0)throw Error('Whisper failed: '+(proc.error?.message??proc.status));
  console.log('For review or reuse with --asr='+target+'.json');
  return JSON.parse(fs.readFileSync(target+'.json','utf8'));
}
function normalize(text){
  return text.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96)).replace(/[^\p{Letter}\p{Number}]/gu,'');
}
function timedText(asr){
  const chars=[];
  for(const segment of asr.transcription){
    for(const token of segment.tokens?.length?segment.tokens:[segment]){
      const {text,offsets}=token;
      if(!offsets||text.startsWith('[_'))continue;
      const letters=[...normalize(text)];
      letters.forEach((c,i)=>{
        const t=(offsets.from+(offsets.to-offsets.from)*(i+.5)/letters.length)/1000;
        if(Number.isFinite(t))chars.push({c,t});
      });
    }
  }
  if(!chars.length)throw Error('No timed speech in the Whisper JSON.');
  return chars;
}
function similarity(a,b){
  let prev=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=0;i<a.length;i++){
    const row=[i+1];
    for(let j=0;j<b.length;j++){
      row.push(Math.min(row[j]+1,prev[j+1]+1,prev[j]+Number(a[i]!==b[j])));
    }
    prev=row;
  }
  return 1-prev[b.length]/Math.max(a.length,b.length);
}
// Search real, quiet cuts only. Each state records the best and second-best
// ways to end the current take at this gap, matching the transcript in order.
function aligned(pcm,lines,asr){
  const {samples,sampleRate}=pcm;
  const chars=timedText(asr), frames=samples.length/2;
  const gaps=measureGaps(pcm);
  const first=gaps[0]?.start===0?gaps.shift().end:0;
  const last=gaps.at(-1)?.end===frames?gaps.pop().start:frames;
  const points=[{start:0,end:first},...gaps.filter(g=>g.end-g.start>=sampleRate*.19),{start:last,end:frames}];
  for(const p of points){
    p.mid=(p.start+p.end)/(2*sampleRate);
    p.seconds=(p.end-p.start)/sampleRate;
  }
  points[0].mid=-Infinity;
  points.at(-1).mid=Infinity;
  const whole=similarity(lines.map(l=>normalize(l.text)).join(''),chars.map(x=>x.c).join(''));
  if(whole<.68)throw Error('Transcript similarity '+Math.round(whole*100)+'% is too low. Check batch, text, and take order.');
  let states=[{at:0,cost:0,cuts:[]}];
  for(const [i,line] of lines.entries()){
    const target=normalize(line.text), next=[];
    const final=i===lines.length-1;
    for(let end=final?points.length-1:i+1;end<=points.length-lines.length+i;end++){
      const right=points[end];
      const ranked=[];
      for(const s of states){
        if(end<=s.at)continue;
        const left=points[s.at];
        const duration=(right.start-left.end)/sampleRate;
        if(duration<.5||duration>32)continue;
        const observed=chars.filter(x=>x.t>=left.mid&&x.t<right.mid).map(x=>x.c).join('');
        if(!observed.length||observed.length>target.length*2)continue;
        const quality=similarity(target,observed);
        if(quality<.54)continue;
        const cost=s.cost+(1-quality)*4+(final?0:Math.max(0,1.3-right.seconds)*.75);
        ranked.push({at:end,cost,cuts:[...s.cuts,{start:left.end,end:right.start,quality,observed}]});
      }
      next.push(...ranked.sort((a,b)=>a.cost-b.cost).slice(0,2));
    }
    states=next;
    if(!states.length)throw Error('No reliable transcript and silence alignment at '+line.key+'. Review transcript or regenerate.');
  }
  if(states.length>1&&states[1].cost-states[0].cost<.25)throw Error('Multiple plausible cuts. Review transcript or regenerate with longer pauses.');
  return states[0].cuts.map(({start,end,quality,observed})=>{
    const from=Math.max(0,start-Math.round(.075*sampleRate)),to=Math.min(frames,end+Math.round(.085*sampleRate));
    return {wav:makeWav(samples.subarray(from*2,to*2),sampleRate),start:from/sampleRate,end:to/sampleRate,quality,observed};
  });
}
function manualCuts({samples,sampleRate},lines,times){
  const marks=times.split(',').map(Number);
  if(marks.length!==lines.length-1)throw Error('Expected '+(lines.length-1)+' comma-separated cut points in seconds.');
  const gaps=measureGaps({samples,sampleRate}),frames=samples.length/2;
  const first=gaps[0]?.start===0?gaps.shift().end:0;
  const last=gaps.at(-1)?.end===frames?gaps.pop().start:frames;
  const cuts=marks.map(mark=>{
    const gap=gaps.find(g=>g.start<=mark*sampleRate&&g.end>=mark*sampleRate&&(g.end-g.start)>=sampleRate*.17);
    if(!gap)throw Error('Mark '+mark+'s needs to fall inside a quiet pause of at least 170 ms.');
    return gap;
  });
  return lines.map(({key},i)=>{
    const start=i?cuts[i-1].end:first;
    const end=i<cuts.length?cuts[i].start:last;
    if(end-start<sampleRate*.5)throw Error('Unordered cuts or overly short clip for '+key);
    const from=Math.max(0,start-Math.round(.075*sampleRate)),to=Math.min(frames,end+Math.round(.085*sampleRate));
    return {wav:makeWav(samples.subarray(from*2,to*2),sampleRate),start:from/sampleRate,end:to/sampleRate};
  });
}
function ingest(data,lines,file,options){
  const dry=options.includes('--dry-run'),confirmed=options.includes('--confirmed');
  const gap=options.find(s=>s.startsWith('--gap='))?.slice(6);
  const json=options.find(s=>s.startsWith('--asr='))?.slice(6);
  const times=options.find(s=>s.startsWith('--cuts='))?.slice(7);
  const whisper=options.includes('--whisper');
  const bad=options.some(s=>!/^--(dry-run|confirmed|whisper|gap=\d+|cuts=[0-9.,]+|asr=.+)$/.test(s));
  if(bad||new Set(options.map(s=>s.split('=')[0])).size!==options.length||
    [gap,times,json,whisper].filter(Boolean).length>1||gap&&(Number(gap)<300||Number(gap)>3000))throw Error(usage);
  const source=fs.readFileSync(file),pcm=readPcm(source);
  if(pcm.sampleRate!==24000)throw Error('Expected 24 kHz Google AI Studio WAV.');
  const asr=json?JSON.parse(fs.readFileSync(json,'utf8')):whisper?transcribe(pcm):null;
  const clips=asr?aligned(pcm,lines,asr):times?manualCuts(pcm,lines,times):splitWav(source,lines.length,Number(gap??900));
  const proposed=new Map();
  for(const [i,clip] of clips.entries()){
    const {key,text}=lines[i];
    const wav=balanced(clip.wav,key);
    const {duration}=inspect(wav,key);
    const cps=normalize(text).length/duration;
    if(cps<1.3||cps>16)throw Error('Inconsistent take length for '+key+'. Check boundaries.');
    proposed.set(key,wav);
    console.log(key,clip.start.toFixed(2)+'–'+clip.end.toFixed(2)+'s',text);
    if(asr)console.log('  ASR '+Math.round(clip.quality*100)+'% '+clip.observed);
  }
  indexClips(data,proposed);
  if(dry)return console.log('Preview only. No clips written.'+(!asr?' Manually review all take boundaries and order.':''));
  if(!asr&&!confirmed)throw Error('Silence cannot verify dialogue content. Review order and cuts, then repeat with --confirmed. No files written.');
  fs.mkdirSync(dir,{recursive:true});
  const written=[];
  try{
    for(const [key,wav] of proposed){
      const dst=path.join(dir,key+'.wav');
      fs.writeFileSync(dst,wav,{flag:'wx'});
      written.push(dst);
    }
    catalog(data,true);
  }catch(error){
    for(const dst of written)fs.unlinkSync(dst);
    throw error;
  }
}
