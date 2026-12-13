(() => {
  'use strict';
  const trip=window.talkSichuan;
  const off=[...window.talkOff,...window.talkWeekend];
  const topics = [...window.talkLife,...window.talkSchool,...window.talkSocial,...trip,...off];
  const leisure=['vinyl','solo','movie','pottery','supper','marriage','hometown'];
  const work=['salary','transfer','budget','rent','tutor'];
  const own=t=>leisure.includes(t.id)||work.includes(t.id);
  const byId=id=>topics.find(t=>t.id===id);
  const ordered=[...off,...topics.filter(t=>!off.includes(t)&&own(t)),...topics.filter(t=>!own(t))];
  const endingTotal=topics.length*4;
  const cast = [...new Set(ordered.map(t=>t.person))];
  const modal=$('talk'), body=$('talkBody'), key='machikado.talk.v1', done=loadSet(key);
  const albumKey='machikado.talk.endings', album=loadSet(albumKey);
  const lab=window.makeTalkLab({body,topics,ordered,node,btn,reset,menu,run,phrase,beforeVoice(){
    if(recorder?.state==='recording')return false;
    player?.pause();
    return true;
  }});
  const photo=t=>'assets/daylight/'+t.shot+(t.person==='真帆'?'-a':'-b')+'.webp';
  let selected='', session=0, recorder, timer, player, url;
  const callbacks={
    vinyl:['あの曲、帰ってからも聴いた？','次に一緒にレコードを探すなら、誰のがいい？'],
    salary:['あの翻訳の件、話す時間は取れた？','あれから仕事の分担、変わった？'],
    solo:['海、どうだった？','次に一人で出かけるならどこに行く？'],
    movie:['あの映画のラスト、まだ気になってる？','もう一度見るならどの場面？'],
    pottery:['あのカップ、今どこにあるの？','次は何を作りたい？'],
    budget:['あのカメラ、今でも気になる？','自由に使えるお金、どう分けようか？'],
    transfer:['あの翻訳の仕事、どうなった？','今の職場で続けたいことってある？'],
    supper:['この前のホイコーロー、今度は一緒に作る？','四川の家の味って、ほかにどんなのがある？'],
    dialect:['あの返事、おうちでもよく聞きますか？','私も四川の言葉で挨拶してみたいんですけど、何て言えばいいですか？'],
    market:['今度の朝ごはん、何にする？','あの店の味、家でも作れそう？'],
    tea:['あのとき、お母さん、どんな顔してた？','今度私もあのお茶屋さん、連れてってくれる？'],
    train:['お母さん、次は何を持たせてくれるかな。','あれから娘ちゃん、おばあちゃんと電話した？'],
    screen:['あれから、動画を切るとき、何か試してみた？','この前みたいに隣の席が気になったら、今度はどうする？'],
    music:['あの歌、帰ってからも歌ってた？','この前の体験、親のほうが緊張してたよね。次も行く？'],
    compare:['この前の順位の話、娘にどう切り出せばいいでしょう。','先生が競ってたお友達って、どんな子でした？'],
    abroad:['夏のお休みの件、どの単元から確認しましょうか。','夏休み明け、朝のリズムってどう戻していますか。'],
    tutor:['あの夜勤の先生、今度は何を教えてもらおうか。','この前の「分かった」って言う子の話、覚えてる？　あのあとどうした？'],
    access:['夏期講習、一つだけ残すならどれにする？','家で教えなくていいって言ったら、あのお母さん、ほっとするかな。'],
    visit:['見学のとき、慣れるまで時間がかかること、お話しできました？','お迎えの時間のこと、園に聞いてみました？'],
    bilingual:['おばあちゃんと最近、どんなお話をしました？','最近も一つの文に日本語と中国語が混ざりますか？'],
    rent:['あの物件、朝の通勤時間も調べてみた？','この前の部屋、見に行くなら何曜日がいい？'],
    care:['この前話した家のこと、俺が一つ引き受けるなら何がいい？','手当の使い道、あれから考えた？'],
    marriage:['例の後輩の話、自分なら土曜は何して過ごす？','一人になりたい理由って、どこまで聞いていいと思う？'],
    hometown:['東京を離れたら、何が一番恋しくなると思う？','地元で過ごす普通の日曜って、どんな感じだった？']
  };
  function count(){
    $('talkCount').textContent=cast.length+' 位聊伴 · '+topics.length+' 个话题'+(done.size?' · 已聊 '+done.size+' 条线':'');
  }
  function node(parent,tag,text,cls){
    const n=element(tag,cls,text);
    parent.append(n);
    return n;
  }
  function btn(parent,text,fn,cls){
    const b=node(parent,'button',text,cls);
    b.onclick=fn;
    return b;
  }
  function photoOf(parent,t){
    const img=node(parent,'img');
    img.alt='';
    img.src=photo(t);
  }
  function stop(){
    lab.silence();
    session++;
    clearInterval(timer);
    if(recorder?.state==='recording') recorder.stop();
    recorder?.stream.getTracks().forEach(t=>t.stop());
    recorder=null;
    player?.pause();
    if(url) URL.revokeObjectURL(url);
    player=url=null;
  }
  function reset(title,back){
    stop();
    body.replaceChildren();
    body.classList.remove('playing-story');
    $('talkBack').hidden=!back;
    $('talkBack').onclick=back;
    $('talkTitle').textContent=title;
    modal.scrollTop=0;
    body.focus({preventScroll:true});
  }
  function menu(){
    reset('今天想和谁聊？',null);
    const library=node(body,'details','','library-more');
    node(library,'summary','听力与词本');
    lab.home(library);
    const people=node(body,'div','','talk-people');
    const list=node(body,'div','','talk-list');
    const filters=node(body,'div','','lab-nav');
    body.insertBefore(filters,list);
    let visible=[];
    const groups={'全部话题':'','下班以后':'leisure','工作与钱':'work','家庭与教育':'family'};
    for(const [title,id] of Object.entries(groups))btn(filters,title,()=>show(id)).dataset.group=id;
    btn(filters,'四川小记',tripMenu);
    function show(name){
      selected=name;
      for(const b of filters.children)b.setAttribute('aria-pressed',String(b.dataset.group===name));
      for(const b of people.children)b.setAttribute('aria-pressed',String(b.dataset.person===name));
      list.replaceChildren();
      visible=ordered.filter(t=>name==='leisure'?leisure.includes(t.id):name==='work'?work.includes(t.id):name==='family'?!own(t):!name||t.person===name);
      for(const t of visible){
        const b=btn(list,'',()=>run(t),'talk-topic');
        lab.poster(b,t);
        const info=node(b,'span');
        const total=seen(t);
        node(info,'small',t.person+' · '+t.place+(total?'　✓ '+total+'/4':''));
        node(info,'strong',t.title);
      }
    }
    for(const person of cast){
      const t=ordered.find(t=>t.person===person);
      const b=btn(people,'',()=>show(selected===person?'':person));
      b.dataset.person=person;
      photoOf(b,t);
      node(b,'strong',person);
      node(b,'small',t.role);
    }
    const random=btn(body,'随机开聊 · 已看 '+album.size+' / '+endingTotal+' 个结局 →',()=>{
      const fresh=visible.filter(t=>seen(t)<4);
      const pool=fresh.length?fresh:visible;
      run(pool[Math.floor(Math.random()*pool.length)]);
    },'talk-next');
    body.insertBefore(random,list);
    body.append(library);
    show(selected);
  }
  function phrase(parent,pair,autoplay=false){
    const p=node(parent,'p',pair[0]);
    p.lang='ja';
    lab.voice(parent,pair,autoplay);
    const d=node(parent,'details');
    node(d,'summary','看中文');
    node(d,'p',pair[1]);
  }
  function micPanel(parent){
    const fold=node(parent,'details','','talk-practice');
    fold.ontoggle=()=>{
      if(!fold.open&&fold.isConnected&&recorder?.state==='recording')recorder.stop();
    };
    node(fold,'summary','录下自己的回答');
    const box=node(fold,'div','','talk-mic');
    const rec=btn(box,'● 录下回答',record);
    const play=btn(box,'回听',()=>{lab.silence();player.currentTime=0;player.play().catch(()=>status.textContent='回听失败，请重录。');});
    play.hidden=true;
    const status=node(box,'small','可直接说，也可录音。仅本轮回听，切换后清除。');
    async function record(){
      if(recorder?.state==='recording'){
        rec.disabled=true;
        recorder.stop();
        return;
      }
      if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){
        status.textContent='浏览器不支持录音，可直接口述后继续。';
        return;
      }
      stop();
      const token=session;
      play.hidden=true;
      rec.disabled=true;
      status.textContent='等待麦克风权限…';
      let stream;
      try{
        stream=await navigator.mediaDevices.getUserMedia({audio:true});
        const release=()=>stream.getTracks().forEach(t=>t.stop());
        if(token!==session||!fold.open){release();rec.disabled=false;status.textContent='准备录音';return;}
        const r=recorder=new MediaRecorder(stream), data=[];
        r.ondataavailable=e=>{if(e.data.size)data.push(e.data);};
        r.onstop=()=>{
          release();
          if(token!==session)return;
          for(const b of body.querySelectorAll('.talk-voice'))b.disabled=false;
          clearInterval(timer);
          rec.disabled=false;
          rec.textContent='重新录音';
          if(!data.length){status.textContent='没有录到声音，请重试。';return;}
          url=URL.createObjectURL(new Blob(data,{type:r.mimeType}));
          player=new Audio(url);
          play.hidden=false;
          status.textContent='可回听对照示范，进入下一轮后清除。';
        };
        r.start();
        for(const b of body.querySelectorAll('.talk-voice'))b.disabled=true;
        rec.disabled=false;
        rec.textContent='■ 停止';
        let seconds=0;
        status.textContent='录音中 · 最长 90 秒';
        timer=setInterval(()=>{
          status.textContent='录音中 · '+(++seconds)+' / 90 秒';
          if(seconds>=90&&r.state==='recording')r.stop();
        },1000);
      }catch{
        stream?.getTracks().forEach(t=>t.stop());
        rec.disabled=false;
        status.textContent='无法录音，可直接口述后继续。';
      }
    }
  }
  function seen(t){return [...album].filter(x=>x.slice(0,-2)===t.id).length;}
  function choiceButton(parent,label,index,visited,action){
    const b=btn(parent,'',action,'story-choice');
    node(b,'span',index?'B':'A','choice-letter');
    node(b,'span',label);
    node(b,'span',visited?'✓':'→','choice-arrow').setAttribute('aria-label',visited?'已体验':'选择');
    return b;
  }
  function stageFor(t,step){
    body.classList.add('playing-story');
    const view=node(body,'div','','story-view');
    const angles=trip.includes(t)?[0,2,0,2]:[0,1,2,0];
    const direct=lab.poster(view,t,step>=2,angles[step]);
    const caption=node(view,'div','','story-caption');
    node(caption,'span',t.title);
    node(caption,'span',['开场','追问','转折','尾声'][step]+'  0'+(step+1)+' / 04');
    const progress=node(view,'div','','story-progress');
    progress.setAttribute('aria-hidden','true');
    for(let n=0;n<4;n++)node(progress,'span','',n<=step?'filled':'');
    return {main:node(body,'div','','story-main'),direct};
  }
  function exchange(parent,t,pairs){
    const rows=[];
    pairs.forEach((pair,k)=>{
      const row=node(parent,'div','','story-line');
      rows.push(row);
      const speaker=node(row,'small',k===pairs.length-1?t.person:'你 · 美咲');
      const wave=node(speaker,'span','','voice-wave');
      wave.setAttribute('aria-hidden','true');
      for(let n=0;n<5;n++)node(wave,'i');
      node(row,'p',pair[0]).lang='ja';
    });
    const tools=node(parent,'div','','line-tools');
    const replay=btn(tools,'▶ 重听',()=>lab.sequence(pairs,replay,rows),'talk-voice');
    const zh=btn(tools,'看中文',()=>{
      translation.hidden=!translation.hidden;
      zh.textContent=translation.hidden?'看中文':'收起中文';
      zh.setAttribute('aria-expanded',String(!translation.hidden));
    });
    zh.setAttribute('aria-expanded','false');
    const translation=node(parent,'div','','story-zh');
    translation.hidden=true;
    for(const pair of pairs)node(translation,'p',pair[1]);
    lab.sequence(pairs,replay,rows);
  }
  function run(t,i,step=0,target){
    reset(t.person+' · '+t.role,menu);
    const route=t.routes[i];
    const {main}=stageFor(t,step);
    const pairs=step===0?[t.opening]:step===1?[route.say,route.ask]:[route.example,route.end];
    const q=node(main,'div','','talk-question');
    exchange(q,t,pairs);
    if(step===1){
      node(main,'strong','这次，试着用自己的话回答。','turn-label');
      const example=node(main,'details','','talk-example');
      node(example,'summary','看看美咲怎么说');
      phrase(example,route.example);
      node(example,'p',t.tip,'talk-tip');
      btn(main,'听美咲接话，继续 →',()=>run(t,i,2),'talk-next');
      btn(main,'换个立场',()=>run(t),'story-back');
    }else{
      node(main,'strong',target!=null?'选 '+(target?'B':'A')+' 探索这个结局，或自由改选。':step?'最后一句，你想怎么接？':'你会怎么回？','turn-label');
      const options=step?window.talkSequels[t.id][i]:t.routes;
      options.forEach((o,j)=>{
        const row=node(main,'div','','talk-route');
        choiceButton(row,o.label,j,step?album.has(t.id+i+j):done.has(t.id+j),
          ()=>step?finish(t,i,j):run(t,j,1));
      });
      const examples=node(main,'details','','talk-example');
      node(examples,'summary','先听两种说法');
      options.forEach((o,j)=>{node(examples,'small',j?'B':'A');phrase(examples,o.say);});
      if(step)btn(main,'回到上一个问题',()=>run(t,i,1),'story-back');
    }
    micPanel(main);
    if(!step){
      const last=[...done].reverse().find(code=>{
        const other=byId(code.slice(0,-1));
        return other && other!==t && other.person===t.person && own(t)===own(other);
      });
      if(last){
        const other=byId(last.slice(0,-1)),n=Number(last.slice(-1));
        const memory=node(main,'details','','talk-example');
        node(memory,'summary',t.person+'还记得上次的「'+other.routes[n].label+'」');
        node(memory,'p',callbacks[other.id][n]).lang='ja';
      }
    }
    lab.notes(t,false,main);
  }
  function finish(t,i,j){
    reset(t.person+' · 尾声',menu);
    const choice=window.talkSequels[t.id][i][j], route=t.routes[i];
    done.delete(t.id+i);
    done.add(t.id+i);
    album.add(t.id+i+j);
    saveSet(key,done);
    saveSet(albumKey,album);
    count();
    updateScore();
    const {main,direct}=stageFor(t,3);
    const reply=node(main,'div','','talk-question');
    exchange(reply,t,[choice.say,choice.reply]);
    node(main,'small','本话结局  '+seen(t)+' / 4　·　全部  '+album.size+' / '+endingTotal);
    node(main,'h2',choice.label);
    node(main,'p',choice.after,'talk-tip');
    const paths=node(body.querySelector('.story-view'),'div','','ending-map');
    node(paths,'small','本话的四种结局');
    for(const [a,options] of window.talkSequels[t.id].entries()){
      for(const [b,ending] of options.entries()){
        const unlocked=album.has(t.id+a+b);
        const code=(a?'B':'A')+(b?'B':'A');
        const item=btn(paths,'',()=>unlocked?finish(t,a,b):run(t,a,2,b));
        item.dataset.seen=String(unlocked);
        item.setAttribute('aria-label',code+' · '+(unlocked?ending.label:'探索新结局'));
        node(item,'span',code);
        node(item,'span',unlocked?ending.label:'从'+(a?' B ':' A ')+'线探索');
        if(a===i&&b===j){item.setAttribute('aria-current','true');item.disabled=true;}
      }
    }
    const alternate=1-j;
    const sameRoute=!album.has(t.id+i+alternate);
    const fresh=ordered.find(x=>x!==t&&seen(x)===0)||ordered.find(x=>x!==t&&seen(x)<4)||ordered[(ordered.indexOf(t)+1)%ordered.length];
    if(seen(t)<4){
      btn(main,sameRoute?'试试另一句结尾 →':'换个立场再演 →',()=>sameRoute?run(t,i,2):run(t,1-i,1),'talk-next');
    }
    if(trip.includes(t)){
      const next=trip[trip.indexOf(t)+1];
      btn(main,next?'下一幕 · '+next.title+' →':'回看四川小记 →',next?()=>run(next):tripMenu,'talk-next trip-next');
    }else{
      btn(main,'下一话 · '+fresh.title+' →',()=>run(fresh),seen(t)===4?'talk-next':'story-next');
    }
    const pairs=[t.opening,route.say,route.ask,route.example,route.end,choice.say,choice.reply];
    const replay=node(main,'details','','talk-example');
    node(replay,'summary','回看与连听完整对话');
    const full=btn(replay,'▶ 连听七句对白',()=>lab.sequence(pairs,full,rows,direct),'talk-voice full-play');
    replay.ontoggle=()=>{if(!replay.open&&full.dataset.playing)lab.silence();};
    const rows=pairs.map((pair,index)=>{
      const row=node(replay,'div','','story-line');
      node(row,'small',index%2?'美咲':t.person);
      phrase(row,pair);
      return row;
    });
    btn(replay,'倒回最后一次选择',()=>run(t,i,2),'story-back');
    lab.notes(t,false,main);
  }
  function openPanel(render){
    if(state==='playing') toggle();
    cancelMic();
    takePlayer?.pause();
    modal.showModal();
    render();
  }
  $('talkOpen').onclick=()=>openPanel(menu);
  $('frontBook').onclick=()=>openPanel(lab.study);
  $('frontQuiz').onclick=()=>openPanel(lab.quiz);
  $('frontDay').onclick=()=>{selected='work';openPanel(menu);};
  function tripMenu(){
    reset('四川小记 · 回家一趟',menu);
    const list=node(body,'div','','talk-list');
    for(const [i,t] of trip.entries()){
      const row=btn(list,'',()=>run(t),'talk-topic');
      const seen=[...album].filter(x=>x.slice(0,-2)===t.id).length;
      lab.poster(row,t,seen>0);
      const info=node(row,'span');
      node(info,'small','0'+(i+1)+' · '+t.person+' · '+seen+'/4 个结局');
      node(info,'strong',t.title);
    }
    const next=trip.find(t=>![...album].some(x=>x.slice(0,-2)===t.id));
    btn(body,next?'从「'+next.title+'」开始 →':'从头再看 →',()=>run(next||trip[0]),'talk-next');
  }
  $('frontHome').onclick=()=>{selected='leisure';openPanel(menu);};
  $('frontAll').textContent='全部 '+topics.length+' 个话题 ↗';
  $('frontAll').onclick=()=>{selected='';openPanel(menu);};
  const fronts=ordered.filter(own);
  const stills=fronts.map((story,index)=>{
    const b=btn($('frontMeter'),'',()=>feature(index),'front-still');
    b.setAttribute('aria-label','第 '+(index+1)+' 话，'+story.title);
    b.title=story.title;
    lab.poster(b,story);
    return b;
  });
  function frameCurrent(){
    const strip=$('frontMeter'),active=stills[featured];
    const stride=stills[1].offsetLeft-stills[0].offsetLeft;
    if(!stride)return;
    const count=Math.round(strip.clientWidth/stride);
    const lead=Math.max(0,featured-Math.floor(count/2));
    strip.scrollLeft=stills[lead].offsetLeft-stills[0].offsetLeft;
  }
  new ResizeObserver(frameCurrent).observe($('frontMeter'));
  let featured=0;
  function updateScore(){
    const t=fronts[featured];
    $('frontScore').textContent='结局 '+seen(t)+' / 4';
    for(const [i,b] of [...$('frontRoutes').children].entries()){
      b.lastElementChild.textContent=done.has(t.id+i)?'✓':'→';
      b.lastElementChild.setAttribute('aria-label',done.has(t.id+i)?'已体验':'选择');
    }
  }
  function feature(n){
    featured=(n+fronts.length)%fronts.length;
    const t=fronts[featured];
    $('frontArt').replaceChildren();
    lab.poster($('frontArt'),t,false,0);
    $('frontNumber').textContent='第 '+String(featured+1).padStart(2,'0')+' 話';
    $('frontPlace').textContent=t.place;
    const title=$('frontTitle');
    title.replaceChildren();
    for(const part of t.title.split(/(?<=[，、？])/u))node(title,'span',part);
    $('frontLead').textContent=t.opening[0];
    $('frontPlay').textContent=t.person;
    $('frontPlay').setAttribute('aria-label','听'+t.person+'开场');
    $('frontPlay').title='听'+t.person+'开场';
    $('frontRoutes').replaceChildren();
    t.routes.forEach((r,i)=>choiceButton($('frontRoutes'),r.label,i,done.has(t.id+i),()=>openPanel(()=>run(t,i,1))));
    updateScore();
    $('frontPlay').onclick=()=>openPanel(()=>run(t));
    $('frontVoice').textContent='本话日语手帐';
    $('frontVoice').onclick=()=>{
      openPanel(()=>{reset(t.title,menu);lab.notes(t,true);btn(body,'带着这句去聊 →',()=>run(t),'talk-next');});
    };
    stills.forEach((b,index)=>b.setAttribute('aria-pressed',String(index===featured)));
    frameCurrent();
    for(const b of $('frontCast').children)b.setAttribute('aria-pressed',String(b.dataset.name===t.person));
  }
  for(const name of cast){
    const t=ordered.find(x=>x.person===name);
    const b=btn($('frontCast'),'',()=>{selected=name;openPanel(menu);});
    b.dataset.name=name;
    photoOf(b,t);
    const info=node(b,'span');
    node(info,'strong',name);
    node(info,'small',t.role);
  }
  $('frontPrev').onclick=()=>feature(featured-1);
  $('frontNext').onclick=()=>feature(featured+1);
  feature(Math.max(0,fronts.findIndex(t=>!seen(t))));
  $('talkExit').onclick=()=>modal.close();
  modal.addEventListener('close',stop);
  count();
})();
