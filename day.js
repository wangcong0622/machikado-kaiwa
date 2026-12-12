(() => {
  'use strict';
  const episodes = {
    nursery: ['08:10 · 保育园', 1, '两岁的女儿还攥着你的衣袖。田中老师蹲了下来。', [
      ['陪她挑一本绘本再告别','一緒に/絵本を一冊/選んでから、/行ってきますって/言ってもいいですか。','选好书，女儿自己翻开了第一页。你忽然想起，下午有位爸爸想聊聊女儿读题的事。'],
      ['说完再见，请老师牵住她','私がここで/行ってきますと/言ったら、/手をつないで/いただけますか。','她把小手交给了老师。手机一振，下午的面谈提前了，周先生带来了女儿的模考试卷。']
    ]],
    juku: ['15:20 · 塾里来电', 2, '佐伯爸爸说，女儿一看见日语应用题就停笔。他总忍不住先翻成中文。', [
      ['先找出卡住她的词','訳す前に、/どの言葉で/止まったか、/お子さんに/聞いてもらえますか。','挂断前，他把「どの言葉」写在了便签上。'],
      ['用中文搭把手，再让她用日语讲','意味だけ/中国語で補って、/最後は本人に/日本語で/言い直してもらうのは/どうでしょう。','电话那头传来翻书声。他说，今晚要坐到女儿旁边，当一回学生。']
    ]],
    exam: ['14:40 · 模考面谈', 3, '最后两题，孩子都列对了式子。周先生拿起红笔，准备把整页错题圈起来。', [
      ['问问最后两题是不是没时间了','まず、/最後の二問で/時間が足りなかったか、/本人に/聞いてみませんか。','周先生放下红笔，在试卷背面画了一只小钟。'],
      ['只挑一道，听孩子讲到哪一步','この一問だけ、/どこまで/自分でできたか/説明して/もらいましょう。','周先生把试卷折起来，只露出一道题。']
    ]],
    neighbor: ['18:30 · 家门口', 1, '抱着女儿碰到了邻居。你问起周末早上家里的脚步声。', [
      ['问清最打扰他的时间','特に/気になるのは、/何時ごろ/でしょうか。','星期六，早上七点。女儿光着脚站在床边。'],
      ['问声音是从哪儿传过去的','リビングと/廊下だと、/どちらの音が/よく聞こえますか。','星期六，走廊里多了一条软垫。']
    ]]
  };
  const endings = [
    ['七点的悄悄话','你翻开那本绘本，指着一只小熊。女儿贴着你耳朵，小声说了今天的第一个词。'],
    ['小熊的路','你把绘本里的小熊放到软垫尽头。她踮着脚过去，蹲下来，教小熊说「しずかに」。'],
    ['两种语言的早安','你用中文给绘本里的小兔道早安。女儿把书转过来，替小兔回了一句「おはよう」。'],
    ['走廊小课堂','她坐在软垫上把书摊开，拍拍身边的位置。今天轮到你听她讲了。'],
    ['八点才出发','你牵着她的小手看钟。长针终于走到十二，她拍拍你，指着门口的小鞋。'],
    ['慢车进站','你牵着她沿垫子慢慢走。走到尽头，她举起小手，又要坐一趟。'],
    ['只做一件事','离八点还有一会儿。你伸出一根手指，让她挑一个游戏。她勾住了你的小指。'],
    ['一步','你伸出手，只让她轻轻迈一步。她试了一下，回头看你，然后自己走完了整条走廊。']
  ];
  const key = 'machikado.day.endings.v1', found = loadSet(key);
  const modal = $('dayGame'), body = $('dayBody'), audio = new Audio();
  let path = [], id, choices, branch, version = 0;
  const count = () => $('dayCount').textContent = found.size ? '已收藏 ' + found.size + ' / 8 个结局 · 再玩一局' : '选剧情，拼日语 · 8 个结局';
  count();
  function stop() {
    version++;
    audio.onended = audio.onerror = null;
    audio.pause();
    $('dayError').textContent = '';
  }
  function play(src, next) {
    stop();
    const token = version;
    const fail = () => {
      if (token !== version) return;
      stop();
      $('dayError').textContent = '声音未能播放，可以点重听或看字幕继续。';
    };
    audio.src = voiceSource(src);
    audio.playbackRate = Number($('speed').value);
    audio.onended = () => { if (token === version && modal.open) next?.(); };
    audio.onerror = fail;
    audio.play().catch(fail);
  }
  function add(tag, value, cls) {
    const el = element(tag,cls,value);
    body.append(el);
    return el;
  }
  function button(text, fn, cls) {
    const b = add('button',text,cls);
    b.onclick = fn;
    return b;
  }
  function page() {
    stop();
    body.replaceChildren();
    modal.scrollTop = 0;
    body.tabIndex = -1;
    body.focus({preventScroll:true});
  }
  function frame(speaker) {
    const rows = window.scenes.find(s=>s.id===id).lines;
    $('dayStill').src = cinema.previewSource(id,id,speaker ? -1 : undefined,Number(speaker !== rows[0][0]));
  }
  function scene() {
    page();
    id = ['nursery',path[0] ? 'exam' : 'juku','neighbor'][path.length];
    const [time,line,context,options] = episodes[id];
    choices = options;
    branch = window.branches[id];
    $('dayTime').textContent = time;
    frame();
    const [speaker,ja,zh] = window.scenes.find(s=>s.id===id).lines[line];
    const listen = () => play('audio/'+id+'-'+line+'.wav');
    add('p',context);
    add('strong',speaker);
    button('↻ 重听',listen);
    const reveal = button('看翻译',()=>{ translation.hidden = !translation.hidden; reveal.textContent = translation.hidden?'看翻译':'收起翻译'; });
    add('p',ja,'day-ja').lang='ja';
    const translation = add('p',zh);
    translation.hidden = true;
    add('small','第 '+(path.length+1)+' / 3 幕 · 你想怎么接？');
    choices.forEach(([intent],i)=>{
      const prefix = path.join('')+i;
      const seen = [...found].filter(bits=>bits.startsWith(prefix)).length;
      const progress = found.size ? '  ·  '+seen+'/'+(4 >> path.length) : '';
      button(intent+progress+'  ›',()=>puzzle(i),'day-choice');
    });
    if(found.size) {
      add('small','数字表示这条路已收集的结局数 / 总数');
      if(!path.length) showAlbum();
    }
    listen();
  }
  function puzzle(i) {
    page();
    frame(branch.choiceSpeaker);
    const [intent,split] = choices[i], option = branch.options[i];
    const parts = split.split('/');
    add('strong',intent);
    add('p','按顺序点词块，拼出美咲的原句。');
    const result = add('div','…','day-ja day-answer');
    const tray = add('div','','day-tray');
    const message = add('small','');
    message.setAttribute('role','status');
    let at = 0;
    const pieces = parts.map((part,n)=>{
      const b = button(part,()=>{
        if (n !== at) {
          message.textContent = '这块先留着，试试别的接法。';
          return;
        }
        b.disabled = true;
        b.classList.remove('day-tip');
        result.textContent = parts.slice(0,++at).join('');
        message.textContent = '';
        if (at === parts.length) respond(i);
      });
      b.lang='ja';
      return b;
    });
    for(let n=pieces.length-1;n>0;n--){
      const j=Math.floor(Math.random()*(n+1));
      [pieces[n],pieces[j]]=[pieces[j],pieces[n]];
    }
    if(pieces[0].textContent===parts[0]) pieces.reverse();
    tray.append(...pieces);
    button('提示',()=>pieces.find(b=>b.textContent===parts[at]).classList.add('day-tip'));
    button('听原句',()=>play(option.choiceAudio));
    button('直接演出',()=>respond(i));
    button('换个说法',scene);
  }
  function respond(i) {
    page();
    const o = branch.options[i];
    const speaker = add('strong','美咲');
    const ja = add('p',o.ja,'day-ja'), zh = add('p',o.zh);
    ja.lang='ja';
    function reply() {
      frame(branch.replySpeaker);
      speaker.textContent = branch.replySpeaker;
      ja.textContent = o.reply;
      zh.textContent = o.replyZh;
      note.hidden = next.hidden = false;
      skip.hidden = true;
      play(o.replyAudio);
    }
    function both() {
      frame(branch.choiceSpeaker);
      speaker.textContent = '美咲';
      ja.textContent = o.ja;
      zh.textContent = o.zh;
      note.hidden = next.hidden = true;
      skip.hidden = false;
      play(o.choiceAudio,reply);
    }
    button('↻ 重听对话',both);
    const skip = button('听对方回应 →',reply);
    const note = add('p',choices[i][2],'day-note');
    const next = button(path.length===2?'翻到周六 →':'下一幕 →',()=>{
      path.push(i);
      if(path.length===3) finish(); else scene();
    },'day-go');
    both();
  }
  function finish() {
    page();
    const code = path.join(''), n = parseInt(code,2);
    const fresh = !found.has(code);
    found.add(code);
    saveSet(key,found);
    count();
    $('dayTime').textContent = '周六 · 结局 '+(n+1)+' / 8';
    $('dayStill').src = path[2] ? 'assets/daylight/neighbor-corridor.webp' : 'assets/daylight/neighbor-book.webp';
    add('small',(fresh?'新结局':'再次遇见')+' · 已收藏 '+found.size+' / 8');
    add('h2',endings[n][0]);
    add('p',choices[path[2]][2]+endings[n][1],'day-ja');
    add('small','点一次选择，回到那一幕');
    ['nursery',path[0]?'exam':'juku','neighbor'].forEach((s,k)=>{
      const [time,,,opts] = episodes[s];
      button(time.slice(0,5)+'　'+opts[path[k]][0]+' ↶',()=>{path.length=k;scene();},'day-choice');
    });
    showAlbum();
    button('再过一天',start,'day-go');
  }
  function showAlbum() {
    const album=add('details');
    album.append(element('summary','','我的结局册 · '+found.size+' / 8'));
    endings.forEach(([title,story],index)=>{
      const bits=index.toString(2).padStart(3,'0');
      album.append(element('p','',(index+1)+'　'+(found.has(bits)?title+' · '+story:'未解锁')));
    });
  }
  function start() { path=[]; scene(); }
  $('dayOpen').onclick=()=>{
    if(state==='playing') toggle();
    takePlayer?.pause();
    cancelMic();
    modal.showModal();
    start();
  };
  $('dayExit').onclick=()=>modal.close();
  modal.addEventListener('close',stop);
})();
