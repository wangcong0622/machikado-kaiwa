window.makeTalkLab=({body,topics,ordered,node,btn,reset,menu,run,phrase,beforeVoice})=>{
  const clips=new Map(), deck=[], track=new Audio();
  const savedKey='machikado.words.v1', saved=loadSet(savedKey);
  const missedKey='machikado.listening.missed', missed=loadSet(missedKey);
  const source=pair=>window.talkAudio[clips.get(pair)];
  for(const t of topics){
    clips.set(t.opening,t.id+'-opening');
    t.routes.forEach((r,i)=>{
      const prefix=t.id+'-'+i+'-';
      for(const field of ['say','ask','example','end'])clips.set(r[field],prefix+field);
      window.talkSequels[t.id][i].forEach((c,j)=>{
        for(const field of ['say','reply'])clips.set(c[field],prefix+j+'-'+field);
      });
    });
    window.talkStudy[t.id].words.forEach((word,i)=>deck.push({id:t.id+i,t,word}));
  }
  function shuffle(items){
    const a=items.slice();
    for(let i=a.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [a[i],a[j]]=[a[j],a[i]];
    }
    return a;
  }
  function poster(parent,t,closing=false,angle=null){
    const index=topics.indexOf(t);
    const sheet=end=>['life','school','social',end?'sichuan1':'sichuan0','off0','off1'][Math.floor(index/4)];
    const suffix=['','-reverse','-detail'];
    const path=(end,n)=>'assets/talk/'+sheet(end)+suffix[n]+'.png';
    const el=node(parent,'div','','talk-shot');
    el.style.backgroundImage='url("'+path(closing,0)+'")';
    el.style.backgroundPosition=(index%2?'99.65%':'0.35%')+' '+(index%4>1?'99.5%':'0.5%');
    el.setAttribute('role','img');
    el.setAttribute('aria-label',t.title);
    // Catalog tiles stay lightweight. Only the open story and cover offer extra angles.
    if(angle===null)return;
    const frame=parent.id==='frontArt'?parent:node(parent,'div','','angle-frame');
    if(frame!==parent)frame.append(el);
    let manual=false,requested=0,end=closing,revision=0;
    const swap=btn(frame,'',()=>{
      manual=true;
      show((requested+1)%suffix.length,end);
    },'angle-swap');
    function paint(n,late){
      el.style.backgroundImage='url("'+path(late,n)+'")';
      swap.textContent=(n+1)+' / '+suffix.length;
      swap.title='切换镜头';
      swap.setAttribute('aria-busy','false');
      swap.setAttribute('aria-label',t.title+'，切换至镜头 '+((n+1)%suffix.length+1));
      el.setAttribute('aria-label',t.title+' · 镜头 '+(n+1));
    }
    function show(n,late=closing){
      requested=n;
      end=late;
      const ticket=++revision;
      const still=new Image();
      swap.setAttribute('aria-busy','true');
      still.onload=()=>{
        if(ticket===revision&&el.isConnected)paint(n,late);
      };
      still.onerror=()=>{
        if(ticket!==revision)return;
        swap.setAttribute('aria-busy','false');
        swap.title='镜头暂时无法加载，点击换一张';
      };
      still.src=path(late,n);
    }
    paint(0,closing);
    if(angle)show(angle);
    // Cut on dialogue beats. Sichuan episodes change locations halfway through.
    const cuts=sheet(false)===sheet(true)?[0,1,null,2,null,1,0]:[0,1,2,null,0,1,2];
    return line=>{
      if(line===0)manual=false;
      if(!manual&&cuts[line]!=null)show(cuts[line],line>=4);
    };
  }
  let serial=0,clearState;
  function sequence(pairs,button,rows=[],onLine){
    if(button.dataset.playing){silence();return;}
    if(!beforeVoice())return;
    silence();
    button.dataset.label??=button.textContent;
    const stamp=serial,label=button.dataset.label;
    button.dataset.playing='yes';
    clearState=()=>{
      delete button.dataset.playing;
      button.textContent=label;
      for(const row of rows)row.classList.remove('speaking');
    };
    function next(index){
      if(stamp!==serial)return;
      if(index===pairs.length){silence();return;}
      const failed=()=>{
        if(stamp!==serial)return;
        silence();
        button.textContent='播放失败 · 重试';
      };
      const src=source(pairs[index]);
      if(!src){failed();return;}
      onLine?.(index);
      rows.forEach((row,j)=>row.classList.toggle('speaking',j===index));
      button.textContent='■ 停止  '+(index+1)+' / '+pairs.length;
      track.onended=()=>next(index+1);
      track.onerror=failed;
      track.src=src;
      track.playbackRate=Number($('speed').value);
      track.play().catch(failed);
    }
    next(0);
  }
  function silence(){
    serial++;
    track.pause();
    track.onerror=track.onended=null;
    clearState?.();
    clearState=null;
  }
  function listen(src,b,rate=1){
    if(!beforeVoice())return;
    silence();
    const stamp=serial;
    const failed=()=>{if(stamp===serial)b.textContent='播放失败 · 再试';};
    track.onerror=failed;
    track.src=src;
    track.playbackRate=rate;
    track.play().catch(failed);
  }
  function voice(parent,pair,auto){
    const src=source(pair);
    if(!src)return;
    const b=btn(parent,'▶ 听原声',()=>listen(src,b,Number($('speed').value)),'talk-voice');
    if(auto)listen(src,b,Number($('speed').value));
  }
  function star(parent,item){
    const b=btn(parent,'',()=>{
      if(saved.has(item.id))saved.delete(item.id);else saved.add(item.id);
      saveSet(savedKey,saved);
      update();
    });
    function update(){
      const known=saved.has(item.id);
      b.textContent=known?'★ 已收藏':'☆ 收入词本';
      b.setAttribute('aria-pressed',known);
    }
    update();
  }
  function notes(t,opened=false,parent=body){
    const material=window.talkStudy[t.id];
    const d=node(parent,'details','','talk-notes');
    d.open=opened;
    node(d,'summary','本幕日语手帐 · 词汇、句型和练习');
    for(const item of deck.filter(x=>x.t===t)){
      const row=node(d,'div','','lab-word');
      node(row,'strong',item.word[0]).lang='ja';
      node(row,'small',item.word[1]);
      star(row,item);
      node(row,'p',item.word[2]);
    }
    const [pattern,why,ja,zh]=material.grammar;
    node(d,'h3',pattern);
    node(d,'p',why);
    phrase(d,[ja,zh]);
    const [literal,spoken,reason]=material.natural;
    node(d,'h3','换个说法');
    node(d,'small','原句');
    node(d,'p',literal).lang='ja';
    node(d,'small','放到这个场合');
    node(d,'p',spoken,'talk-tip').lang='ja';
    node(d,'p',reason);
    node(d,'h3','试着填一句');
    const [q,right,wrong,explain]=material.exercise;
    node(d,'p',q).lang='ja';
    const group=node(d,'div','','lab-options'), status=node(d,'p');
    status.setAttribute('role','status');
    for(const a of shuffle([right,wrong]))btn(group,a,()=>{
      status.textContent=a===right?'答对了。'+explain:'再读一遍前后句。'+explain;
      if(a===right)for(const b of group.children)b.disabled=true;
    }).lang='ja';
  }
  function study(){
    reset('日语手帐 · '+topics.length+' 课',menu);
    btn(body,'翻词卡 · '+(saved.size?'已收藏 '+saved.size+' 张':'全部 '+deck.length+' 张'),()=>cards(saved.size?deck.filter(x=>saved.has(x.id)):deck),'talk-next');
    if(saved.size)btn(body,'练全部 '+deck.length+' 张',()=>cards(deck));
    for(const t of ordered){
      const row=btn(body,'',()=>{
        reset(t.title,study);
        notes(t,true);
        btn(body,'去对话里用一用 →',()=>run(t),'talk-next');
      },'lab-lesson');
      node(row,'strong',t.title);
      node(row,'small',window.talkStudy[t.id].grammar[0]+'　·　'+window.talkStudy[t.id].words.map(w=>w[0]).join(' / '));
    }
  }
  function cards(pool){
    const queue=shuffle(pool);
    let known=0;
    function draw(){
      reset('词卡 · 已掌握 '+known+' / '+pool.length,study);
      if(!queue.length){
        node(body,'h2','这一轮都记住了。');
        btn(body,'选一幕，开口聊 →',menu,'talk-next');
        return;
      }
      const it=queue.shift();
      poster(body,it.t);
      node(body,'h2',it.word[0]).lang='ja';
      node(body,'small','试着念出来，再用它说一句自己的事。');
      const reveal=btn(body,'翻面 · 看读音和搭配',()=>{
        reveal.remove();
        node(body,'strong',it.word[1]).lang='ja';
        node(body,'p',it.word[2],'talk-tip');
        star(body,it);
        btn(body,'再练一次',()=>{queue.splice(Math.min(3,queue.length),0,it);draw();});
        btn(body,'记住了 →',()=>{known++;draw();},'talk-next');
      },'talk-next');
    }
    draw();
  }
  function quiz(review=false){
    const all=window.scenes.flatMap(s=>{
      const rows=s.lines.map(([who,ja,zh],i)=>({
        id:s.id+'-'+i,who,ja,zh,src:voiceSource('audio/'+s.id+'-'+i+'.wav'),s,i
      }));
      const branch=window.branches[s.id];
      for(const [i,o] of branch.options.entries()){
        rows.push({s,i:-1,id:s.id+'-choice-'+i,who:branch.choiceSpeaker,ja:o.ja,zh:o.zh,src:voiceSource(o.choiceAudio)});
        rows.push({s,i:-1,id:s.id+'-reply-'+i,who:branch.replySpeaker,ja:o.reply,zh:o.replyZh,src:voiceSource(o.replyAudio)});
      }
      return rows;
    }).filter(x=>x.src);
    const questions=shuffle(review?all.filter(x=>missed.has(x.id)):all).slice(0,5);
    let pos=0,score=0;
    function draw(){
      reset('听懂这句 · '+(pos+1)+' / '+questions.length,menu);
      const q=questions[pos];
      const picture=node(body,'img','','lab-still');
      picture.src=cinema.previewSource(q.s.id,q.s.id,q.i,Number(q.who!==q.s.lines[0][0]));
      picture.alt='';
      node(body,'strong',q.who+'说了什么？');
      const replay=btn(body,'↻ 重听',()=>listen(q.src,replay));
      btn(body,'慢听 0.8×',()=>listen(q.src,replay,.8));
      const choices=shuffle([q,...shuffle(all.filter(x=>x.s===q.s&&x.who===q.who&&x.zh!==q.zh)).slice(0,2)]);
      const group=node(body,'div','','lab-options');
      for(const option of choices){
        const b=btn(group,option.zh,()=>{
          silence();
          for(const item of group.children)item.disabled=true;
          if(option===q){score++;missed.delete(q.id);}else{missed.add(q.id);b.classList.add('lab-miss');}
          saveSet(missedKey,missed);
          group.children[choices.indexOf(q)].classList.add('lab-right');
          node(body,'small',q===option?'听对了':'已放入错题本 · 看看原句');
          node(body,'p',q.ja).lang='ja';
          node(body,'p',q.zh);
          if(++pos<questions.length)btn(body,'下一句 →',draw,'talk-next');
          else{
            node(body,'h2','本轮听对 '+score+' / '+questions.length);
            if(missed.size)btn(body,'重听错题 · '+missed.size,()=>quiz(true));
            btn(body,'再来一轮',()=>quiz(),'talk-next');
          }
        });
      }
      listen(q.src,replay);
    }
    if(questions.length)draw();else menu();
  }
  function home(parent=body){
    const nav=node(parent,'div','','lab-nav');
    btn(nav,'▶ 原声听力 · 5 句',()=>quiz());
    btn(nav,'日语手帐 · '+deck.length+' 词',study);
    if(missed.size)btn(nav,'错题 '+missed.size,()=>quiz(true));
  }
  return {home,notes,sequence,voice,silence,poster,quiz,study,available:source};
};
