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
    $('talkBack').hidden=!back;
    $('talkBack').onclick=back;
    $('talkTitle').textContent=title;
    modal.scrollTop=0;
    body.focus({preventScroll:true});
  }
  function menu(){
    reset('今天想和谁聊？',null);
    lab.home();
    const people=node(body,'div','','talk-people');
    const list=node(body,'div','','talk-list');
    const filters=node(body,'div','','lab-nav');
    body.insertBefore(filters,list);
    let visible=[];
    const groups={'全部话题':'','下班以后':'leisure','工作与钱':'work','家庭与教育':'family','♫ 有声开场':'audio'};
    for(const [title,id] of Object.entries(groups))btn(filters,title,()=>show(id)).dataset.group=id;
    btn(filters,'四川小记',tripMenu);
    function show(name){
      selected=name;
      for(const b of filters.children)b.setAttribute('aria-pressed',String(b.dataset.group===name));
      for(const b of people.children)b.setAttribute('aria-pressed',String(b.dataset.person===name));
      list.replaceChildren();
      visible=ordered.filter(t=>name==='audio'?lab.available(t.opening):name==='leisure'?leisure.includes(t.id):name==='work'?work.includes(t.id):name==='family'?!own(t):!name||t.person===name);
      for(const t of visible){
        const b=btn(list,'',()=>run(t),'talk-topic');
        lab.poster(b,t);
        const info=node(b,'span');
        const total=[...album].filter(code=>code.slice(0,-2)===t.id).length;
        node(info,'small',t.person+' · '+t.place+(lab.available(t.opening)?' · ♫ 有声':'')+(total?'　✓ '+total+'/4':''));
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
    btn(body,'随机开聊 · 已看 '+album.size+' / '+endingTotal+' 个结局 →',()=>{
      const choices=selected?visible:visible.filter(own);
      const fresh=choices.filter(t=>[...album].filter(code=>code.slice(0,-2)===t.id).length<4);
      const pool=fresh.length?fresh:choices;
      run(pool[Math.floor(Math.random()*pool.length)]);
    },'talk-next');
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
  function micPanel(){
    const box=node(body,'div','','talk-mic');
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
        if(token!==session){release();return;}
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
  function run(t,i,step=0){
    reset(t.person+' · '+t.role,menu);
    const route=t.routes[i];
    const banner=node(body,'div','','talk-banner');
    photoOf(banner,t);
    const meta=node(banner,'div');
    node(meta,'small',t.place+'　'+(step+1)+'/4');
    node(meta,'strong',t.title);
    if(step!==1) lab.poster(body,t,step===2);
    if(step===0){
      const others=topics.filter(other=>other.person===t.person && other!==t && own(t)===own(other));
      const last=[...done].reverse().find(code=>others.some(x=>x.id===code.slice(0,-1)));
      if(last){
        const previous=others.find(x=>x.id===last.slice(0,-1));
        const index=Number(last.slice(-1));
        const d=node(body,'details','','talk-example');
        node(d,'summary',t.person+'还记得上次的「'+previous.routes[index].label+'」');
        node(d,'p',callbacks[previous.id][index]).lang='ja';
        node(d,'small','热身 · 先接上次的话，再聊今天的事。');
      }
    }
    const question=node(body,'div','','talk-question');
    const current=[t.opening,route?.ask,route?.end][step];
    phrase(question,current,true);
    node(body,'small',['先说说你的想法，再选一个方向让对方追问。','说一个自己的例子，再看看日语还能怎么说。','换成你会怎么回答？试着多说两句，再反问对方。'][step]);
    micPanel();
    if(step===0){
      t.routes.forEach((r,j)=>{
        const row=node(body,'div','','talk-route');
        btn(row,(done.has(t.id+j)?'✓ ':'')+r.label+'  →',()=>run(t,j,1));
        const d=node(row,'details');
        node(d,'summary','示范');
        phrase(d,r.say);
      });
    }else{
      const example=node(body,'details','','talk-example');
      node(example,'summary',step===1?'看看一种接法':'回顾这条对话');
      if(step===2)for(const pair of [t.opening,route.say,route.ask])phrase(example,pair);
      phrase(example,route.example);
      if(step===2)phrase(example,route.end);
      node(body,'p',t.tip,'talk-tip');
      if(step===1){
        btn(body,'我说完了，继续追问 →',()=>run(t,i,2),'talk-next');
        btn(body,'换个立场',()=>run(t));
      }else{
        node(body,'strong','最后，你会怎么接？');
        window.talkSequels[t.id][i].forEach((choice,j)=>{
          const row=node(body,'div','','talk-route');
          btn(row,(album.has(t.id+i+j)?'✓ ':'')+choice.label+'  →',()=>finish(t,i,j));
          const d=node(row,'details');
          node(d,'summary','示范');
          phrase(d,choice.say);
        });
        btn(body,'回到上一个问题',()=>run(t,i,1));
      }
    }
    lab.notes(t);
    node(body,'small','预写剧情 · 根据所选立场追问'+(lab.available(current)?'':' · 本句 Google 配音待补'));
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
    node(body,'small','第 4 幕 · 已收集 '+album.size+' / '+endingTotal+' 个结局');
    node(body,'h2',choice.label);
    lab.poster(body,t,true);
    phrase(body,choice.say);
    const reply=node(body,'div','','talk-question');
    node(reply,'small',t.person+(lab.available(choice.reply)?'':' · Google 配音待补'));
    phrase(reply,choice.reply,true);
    node(body,'p',choice.after,'talk-tip');
    const replay=node(body,'details','','talk-example');
    node(replay,'summary','展开这条路线的七句对白');
    for(const pair of [t.opening,route.say,route.ask,route.example,route.end,choice.say,choice.reply])phrase(replay,pair);
    lab.notes(t);
    if(trip.includes(t)){
      const next=trip[trip.indexOf(t)+1];
      if(next)btn(body,'下一幕 · '+next.title+' →',()=>run(next),'talk-next trip-next');
      else btn(body,'回看四川小记 →',tripMenu,'talk-next trip-next');
    }
    btn(body,'倒回去换个结局',()=>run(t,i,2));
    btn(body,'再聊一个话题 →',menu,'talk-next');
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
  $('frontMeter').style.setProperty('--segment',100/fronts.length+'%');
  const leads={
    vinyl:'レコードめくる手が、ぴたっと止まったよ。',salary:'中国語版も全部一人でやったの？',
    solo:'あれ、予約、一名になってるよ。',movie:'ドア開ける直前、彼女、笑ってたじゃん。',
    pottery:'焼き上がったの、見せてよ。',budget:'……あ、今ちょっと黙ったよね。',
    transfer:'ひょっとして、例のトライアル、結果来た？',supper:'この写真、ちょっと見てくれる？',
    dialect:'「ヤオデ」って言って靴を取りに行ったんです。',market:'あれ、日本語だったらどう頼む？',
    tea:'あそこ、お茶屋さんなの？',train:'あのスーツケース、よく閉まったね。',
    screen:'消すとき、かえって大変じゃない？',music:'帰りの自転車で、あの歌、全部歌ってんの。',
    compare:'娘は自分の順位も知らないって言うんです。',abroad:'祖母に餃子の包み方を習うんだって。',
    tutor:'先生、うちのAI、夜中でも教えてくれるよ。',access:'うちの子、置いていかれますか。',
    visit:'何か気になってます？',bilingual:'私の顔を見て「おみず」って言い直してくれたんですよ。',
    rent:'今の家賃でもう一部屋いけそうだよ。',care:'手当が増えたら、健太んちも二人目考える？',
    marriage:'結婚しても、土曜は一人で過ごしたいんですよね。',hometown:'実家の近くのパン屋、まだあるかな。'
  };
  let featured=0;
  function feature(n){
    featured=(n+fronts.length)%fronts.length;
    const t=fronts[featured];
    $('frontArt').replaceChildren();
    lab.poster($('frontArt'),t);
    $('frontNumber').textContent='第 '+String(featured+1).padStart(2,'0')+' 話';
    $('frontPlace').textContent=t.place;
    $('frontTitle').textContent=t.title;
    $('frontLead').textContent='「'+(leads[t.id]||t.opening[0])+'」';
    $('frontPlay').textContent='和'+t.person+'聊聊 →';
    $('frontPlay').onclick=()=>openPanel(()=>run(t));
    $('frontVoice').textContent='本话日语手帐';
    $('frontVoice').onclick=()=>{
      openPanel(()=>{reset(t.title,menu);lab.notes(t,true);btn(body,'带着这句去聊 →',()=>run(t),'talk-next');});
    };
    $('frontMeter').style.setProperty('--at',100*featured/fronts.length+'%');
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
  feature(0);
  $('talkExit').onclick=()=>modal.close();
  modal.addEventListener('close',stop);
  count();
})();
