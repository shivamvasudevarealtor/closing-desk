/* Tasks page for Realtor OS: Today, Calendar, Ideas, Pillars. The views are in flow.js; this file keeps Claude's tasks, ideas, notes and their saving. Data lives in the os_docs table; numbers come from your contacts. */
(function(){
  var R=window.ROS;
  var app=document.getElementById('app');

  function todayEdm(){
    try{
      return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Edmonton',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    }catch(e){
      return new Date().toISOString().slice(0,10);
    }
  }

  /* ---------- state: outcomes and placements, saved locally and, when available, in the shared database ---------- */
  var outcomes={},placements={},notes=[],analyzing={},sampleFn=null,content=[],archOpen=false,ideas=[],later=[],laterKnown=false,openIdea=null,delArm=null,askDraft={},genning={},reAsk={};
  var steps={},doing=null,pushes={},people=[],focusKey=null;
  var autoRead={s:'wait',code:''},ptrEl=null,ptrBusy=false,dbPull=null,cd=null,cdAt='';
  var dbRef=null,synced=false,writing=false,dirty=false,failCount=0,retryT=null,lastSent='',savedT=null,saveMsg='',sentTs={},writeId=0,writeT=null;
  try{
    var raw=localStorage.getItem('ros3:state2');
    if(raw){var s0=JSON.parse(raw);outcomes=s0.outcomes||{};placements=s0.placements||{};notes=Array.isArray(s0.notes)?s0.notes:[];content=Array.isArray(s0.content)?s0.content:[];ideas=Array.isArray(s0.ideas)?s0.ideas:[];if(Array.isArray(s0.later)){later=s0.later;laterKnown=true;}
      steps=s0.steps&&typeof s0.steps==='object'?s0.steps:{};doing=s0.doing||null;pushes=s0.pushes&&typeof s0.pushes==='object'?s0.pushes:{};}
  }catch(e){}
  /* Starter for the Later list. Used once, only while the saved document has no "later" list at all. */
  var LATER_SEED=[{id:'l-2step',title:'Add a 6-digit code to your login',note:'2-step sign-in. Claude builds it, you test it once.',ts:'2026-11-16T04:05:00.000Z'}];

  var today=todayEdm();
  var viewing=R.clamp(today);
  var D=null;

  function recompute(){
    D=R.derive(outcomes,placements,R.clamp(today));
    if(D.changed){placements=D.placements;}
  }
  function localSave(){
    try{localStorage.setItem('ros3:state2',JSON.stringify({outcomes:outcomes,placements:placements,notes:notes,content:content,ideas:ideas,later:later,steps:steps,doing:doing,pushes:pushes}));}catch(e){}
  }
  function buildPayload(){
    recompute();
    var t=new Date().toISOString();
    if(t<=lastSent){t=new Date(new Date(lastSent).getTime()+1).toISOString();}
    return {
      outcomes:outcomes,
      placements:placements,
      board:D.board.map(function(e){return {title:e.title,from:e.from,status:e.status,to:e.to,toIdx:e.toIdx,why:e.why};}),
      moves:D.moves,
      notes:notes,
      content:content,
      ideas:ideas,
      later:later,
      steps:steps,
      doing:doing,
      pushes:pushes,
      updated:t
    };
  }
  /* One write at a time. Changes made while a write is in flight are folded into the next one. */
  function renderSync(){
    var el=document.getElementById('syncpill');
    if(!el) return;
    var txt='',cls='sync';
    if(!dbRef){txt='';}
    else if(failCount>0){txt='Not synced yet. Kept on this phone, retrying';cls='sync bad';}
    else if(writing||dirty){txt='Saving…';}
    else if(saveMsg){txt=saveMsg;cls='sync ok';}
    el.className=cls;el.textContent=txt;
  }
  function flush(){
    if(!dbRef||writing||!dirty) return;
    writing=true;dirty=false;
    var payload=buildPayload();
    lastSent=payload.updated;sentTs[lastSent]=1;
    var myId=++writeId;
    var fail=function(){
      if(myId!==writeId||!writing) return;
      clearTimeout(writeT);
      writing=false;dirty=true;synced=false;failCount++;
      renderSync();
      clearTimeout(retryT);
      retryT=setTimeout(flush,Math.min(15000,1000*Math.pow(2,Math.min(failCount,4)-1)));
    };
    var p;
    try{p=Promise.resolve(dbRef.set(payload));}catch(e){p=Promise.reject(e);}
    renderSync();
    clearTimeout(writeT);
    writeT=setTimeout(fail,20000);
    p.then(function(){
      if(myId!==writeId||!writing) return;
      clearTimeout(writeT);
      writing=false;failCount=0;synced=true;
      if(dirty){flush();return;}
      saveMsg='Saved ✓';
      clearTimeout(savedT);savedT=setTimeout(function(){saveMsg='';renderSync();},3000);
      renderSync();
    }).catch(fail);
  }
  function persist(){
    recompute();
    localSave();
    if(dbRef){dirty=true;saveMsg='';flush();renderSync();}
  }
  function putOutcome(date,i,val){
    var a=(outcomes[date]||[null,null,null]).slice();
    a[i]=val;
    if(a.every(function(x){return !x;})) delete outcomes[date]; else outcomes[date]=a;
  }
  function setOutcome(date,i,val){
    var a=(outcomes[date]||[null,null,null]).slice();
    a[i]=val;
    if(a.every(function(x){return !x;})) delete outcomes[date]; else outcomes[date]=a;
    persist();
    render();
  }

  function unwrap(s){
    if(!s) return null;
    if(s.outcomes!==undefined&&typeof s.data!=='function') return s;
    var ex=typeof s.exists==='function'?s.exists():s.exists;
    if(ex===false) return null;
    var v=typeof s.data==='function'?s.data():s.data;
    /* The database hands back frozen objects. Work on a private copy so ticks, notes and edits can change it. */
    if(!v||typeof v!=='object') return null;
    try{return JSON.parse(JSON.stringify(v));}catch(e){return null;}
  }
  /* The page keeps one JSON document (notes, ideas, content, outcomes) in the Realtor OS database, table os_docs, row "main".
     This adapter gives it the small set/get/onSnapshot surface the rest of the code already uses. */
  function snapOf(v){return {exists:!!v,data:function(){return v;},metadata:{fromCache:false}};}
  function makeRef(){
    return {
      set:function(v){return Store.putOsDoc('main',v);},
      get:function(){return Store.getOsDoc('main').then(snapOf);},
      onSnapshot:function(cb,err){
        Store.getOsDoc('main').then(function(v){cb(snapOf(v));},function(e){if(err) err(e);});
        Store.subscribeOsDoc('main',function(v){cb(snapOf(v));},function(st){if(st==='CHANNEL_ERROR'||st==='TIMED_OUT'||st==='CLOSED'){if(err) err(st);}});
      }
    };
  }
  /* Home sends you here to work on one of Claude's tasks: tasks.html?start=0 */
  function startFromHome(){var m=/[?&]start=(\d)/.exec(location.search);if(!m) return;history.replaceState(null,'','tasks.html#today');startTask(+m[1]);}
  function attachDb(){
    dbRef=makeRef();
      var first=true;
      var cacheT=null;
      var onData=function(s,force){
        var addLocal=false;
        /* A copy saved on an earlier visit can arrive first. Wait briefly for the live one so old ticks do not come back. */
        if(!force&&first&&s&&s.metadata&&s.metadata.fromCache&&(notes.length||ideas.length||content.length||Object.keys(outcomes).length)){
          if(!cacheT){cacheT=setTimeout(function(){if(first) onData(s,true);},8000);}
          return;
        }
        var v=unwrap(s);
        /* Local changes not yet written, or an older echo of our own write: do not let it overwrite what is on screen. */
        if(v&&v.outcomes&&!first&&(writing||dirty||(v.updated&&v.updated!==lastSent&&sentTs[v.updated]))){return;}
        var before=first?'':JSON.stringify([outcomes,placements,notes,content,ideas,later,steps,doing,pushes]);
        if(v&&v.outcomes&&typeof v.outcomes==='object'){
          outcomes=v.outcomes;placements=v.placements||{};
          if(v.steps&&typeof v.steps==='object') steps=v.steps; else if(first&&Object.keys(steps).length) addLocal=true;
          if(v.pushes&&typeof v.pushes==='object') pushes=v.pushes; else if(first&&Object.keys(pushes).length) addLocal=true;
          if(v.doing!==undefined) doing=v.doing||null;
          var mergeIds=function(remote,local){
            var out=Array.isArray(remote)?remote.slice():[];
            if(first&&local.length){
              var seen={};out.forEach(function(n){seen[n.id]=1;});
              local.forEach(function(n){if(!seen[n.id]){out.push(n);addLocal=true;}});
            }
            return out;
          };
          notes=mergeIds(v.notes,notes).sort(function(a,b){return a.ts<b.ts?-1:1;});
          var ci=mergeIds(v.content,content);
          content=ci;
          var ii=mergeIds(v.ideas,ideas);
          if(addLocal) ii.sort(function(a,b){return a.ts<b.ts?1:-1;});
          ideas=ii;
          if(Array.isArray(v.later)){laterKnown=true;later=mergeIds(v.later,later);}
          else if(!laterKnown&&!later.length){later=LATER_SEED.map(function(x){return {id:x.id,title:x.title,note:x.note,ts:x.ts,done:false};});laterKnown=true;addLocal=true;}
          else if(later.length){addLocal=true;}
          localSave();
        } else if(first&&(Object.keys(outcomes).length||notes.length||ideas.length||content.length)){
          addLocal=true;
        }
        var wasFirst=first;
        first=false;synced=true;recompute();if(wasFirst) startFromHome();setTimeout(cdAuto,60);
        if(!wasFirst&&!addLocal&&before===JSON.stringify([outcomes,placements,notes,content,ideas,later,steps,doing,pushes])){return;}
        if(addLocal){persist();}
        if(!noteFocused()){render();}else{pendingRender=true;}
      };
      dbPull=function(){
        return Promise.resolve(dbRef.get()).then(function(s){onData(s,true);});
      };
      dbRef.onSnapshot(onData,function(){synced=false;});
  }
  /* Realtor OS numbers are worked out here from the same contacts, with the same rules as the Today page there. */
  function localToday(){var d=new Date();return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2);}
  /* People due today, in the same order as the Clients list, with a phone number you saved. Used to name the steps of a reach task. */
  var TEMPS=['hot','warm','cold','stale'];
  function rankC(c){return (c.stage==='New'?0:1)*10+Math.max(TEMPS.indexOf(c.temp),0);}
  function fphone(p){var m=/^\+1(\d{3})(\d{3})(\d{4})$/.exec(p||'');return m?'('+m[1]+') '+m[2]+'-'+m[3]:(p||'');}
  function duePeople(list,td){
    return list.filter(function(c){return c.stage!=='Dead'&&c.next&&c.next<=td&&c.phone;})
      .sort(function(a,b){return rankC(a)-rankC(b)||String(a.next||'').localeCompare(String(b.next||''));})
      .slice(0,25).map(function(c){
        var nm=((c.first||'')+' '+(c.last||'')).trim()||c.email||fphone(c.phone)||'No name';
        return {id:c.id,name:nm,phone:fphone(c.phone)};
      });
  }
  var cdBusy=false;
  function loadCd(){
    if(cdBusy||!Store||!window.CDStats) return Promise.resolve();
    cdBusy=true;
    return Store.loadAll().then(function(res){
      var s=window.CDStats.compute(res.contacts||[],localToday());
      s.asOf=new Date().toISOString();
      var pl=duePeople(res.contacts||[],localToday()),plSig=JSON.stringify(pl),plSame=(plSig===JSON.stringify(people));
      people=pl;
      var same=JSON.stringify(s,function(k,v){return k==='asOf'?0:v;})===JSON.stringify(cd,function(k,v){return k==='asOf'?0:v;});
      cd=s;cdAt='';
      cdBusy=false;
      if(!same||!plSame){if(!noteFocused()){render();}else{pendingRender=true;}}
      setTimeout(cdAuto,60);
    },function(){cdBusy=false;});
  }

  /* ---------- tiny DOM helper and icons ---------- */
  function h(tag,attrs,kids){
    var el=document.createElement(tag);
    if(attrs){Object.keys(attrs).forEach(function(k){
      if(k==='class') el.className=attrs[k];
      else if(k==='text') el.textContent=attrs[k];
      else if(k==='html') el.innerHTML=attrs[k];
      else el.setAttribute(k,attrs[k]);
    });}
    (kids||[]).forEach(function(c){ if(c) el.appendChild(c); });
    return el;
  }

  var TI=window.TASK_INFO||{};
  function tinfo(title){
    var x=TI[title];
    if(x) return x;
    var m=/^(.*?[.!?:])\s+(.*)$/.exec(title||'');
    return m?{head:m[1].replace(/[.:]$/,''),desc:m[2]}:{head:(title||'').replace(/\.$/,''),desc:title||''};
  }


  /* Claude's tasks for one day, with what is done and doing. i is the slot in the plan (used to tick it). */
  function dayPlan(td){
    if(td<R.START||td>R.END) return [];
    var arr=D.eff[td]||[],oc=outcomes[td]||[],dk=td===viewing?doingNow():null,out=[];
    arr.forEach(function(t,i){
      var st=oc[i];
      if(st==='missed'||t.tag==='REST') return;
      var ti=tinfo(t.title);out.push({i:i,title:ti.head,state:st==='done'?'done':(dk&&keyOf(t)===dk?'doing':'todo'),mins:t.mins||null,role:t.role||'',tag:t.tag||'',full:t.title,desc:ti.desc&&ti.desc!==ti.head?ti.desc:'',steps:getSteps(t).map(function(x){return {t:x.t,m:x.m||0,d:x.d?1:0};})});
    });
    return out;
  }

  /* ---------- page tabs: Today, Calendar, Ideas, Pillars (drawn by flow.js) ---------- */
  var TABS=[['today','Today','fday'],['calendar','Calendar','fcal'],['ideas','Ideas','fideas'],['pillars','Pillars','fpil']];
  /* Old addresses keep working: the Board is part of Today, the Plan is the Calendar, Notes are with Ideas. */
  var OLD={board:'today',plan:'calendar',notes:'ideas'};
  var curTab='today';
  function setTab(name){
    curTab=name;
    try{if(location.hash!=='#'+name) history.replaceState(null,'','#'+name);}catch(e){}
    window.scrollTo(0,0);
    render();
  }
  function setTheme(t){
    document.documentElement.setAttribute('data-theme',t);
    try{localStorage.setItem('cd.theme',t);}catch(e){}
    var m=document.querySelector('meta[name="theme-color"]');if(m) m.setAttribute('content',t==='light'?'#F3EEE4':'#06120D');
    var b=document.getElementById('themeBtn');if(b) b.setAttribute('aria-label',t==='light'?'Switch to dark mode':'Switch to light mode');
  }
  function tabFromHash(){var k=String(location.hash||'').replace('#','');k=OLD[k]||k;return TABS.some(function(t){return t[0]===k;})?k:'today';}
  function buildChrome(){
    var strip=h('div',{class:'strip'},[
      h('span',{class:'logo','aria-hidden':'true',html:'<svg viewBox="0 0 24 24"><path d="M4 11l8-7 8 7v9H4z"/><path d="M9 15l2.2 2.2L15 12.8"/></svg>'}),
      h('span',{class:'brand',text:'Realtor OS'}),
      h('span',{class:'sp'}),
      h('button',{class:'ib add',type:'button','data-fl-new':'','aria-label':'Add a task or idea',html:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>'}),
      h('button',{class:'ib',id:'themeBtn',type:'button','aria-label':'Switch to light mode',html:'<svg class="ic-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/></svg><svg class="ic-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>'}),
      h('a',{class:'ib more-gear',href:'index.html#more','aria-label':'Settings',html:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>'})
    ]);
    app.parentNode.insertBefore(strip,app);
    document.getElementById('themeBtn').addEventListener('click',function(){setTheme(document.documentElement.getAttribute('data-theme')==='light'?'dark':'light');});
    setTheme(document.documentElement.getAttribute('data-theme')==='light'?'light':'dark');
    curTab=tabFromHash();
  }
  window.addEventListener('hashchange',function(){var t=tabFromHash();if(t!==curTab) setTab(t);});

  function render(){
    if(window.FLOW.typing()){pendingRender=true;window.TALL.repaint();return;}
    pendingRender=false;
    if(doing&&doing.d<R.clamp(today)){doing=null;focusKey=null;}
    app.textContent='';
    var wrap=h('div',{class:'wrap fl'}),el=h('div',{class:'fl-view'}),tab=TABS.filter(function(t){return t[0]===curTab;})[0];
    wrap.appendChild(h('div',{class:'subnav',role:'tablist','aria-label':'Tasks'},TABS.map(function(c){
      var on=curTab===c[0];return h('button',{type:'button',role:'tab','data-tab':c[0],'aria-selected':on?'true':'false',class:on?'on':'',text:c[1]});
    })));
    wrap.appendChild(el);
    wrap.appendChild(h('span',{id:'syncpill',class:'sync','aria-live':'polite'}));
    app.appendChild(wrap);
    document.body.setAttribute('data-tab','fl-'+curTab);
    window.TALL.draw(el,tab[2],function(){return {plan:dayPlan(todayEdm())};},{});
    renderSync();
    renderFocus();
  }

  /* ================= Claude's tasks, one step at a time =================
     Every task has small steps (about 2 minutes each). Start opens one step at a time and only one task can be Doing.
     A task pushed twice shrinks to its first step. Steps, Doing and push counts are saved in the same document. */
  var ST=window.ROSSTEPS;
  function keyOf(t){return t.oid||t.id;}
  function genSteps(t){return ST.forTask(t,people).map(function(x){return {t:x.t,m:x.m,d:0};});}
  function getSteps(t){var e=steps[keyOf(t)];return (e&&e.s)?e.s:genSteps(t);}
  function matSteps(t){
    var k=keyOf(t);
    if(!steps[k]||!steps[k].s) steps[k]={s:genSteps(t)};
    return steps[k].s;
  }
  function nextIdx(arr){for(var i=0;i<arr.length;i++){if(!arr[i].d) return i;}return -1;}
  function stat(arr){var d=0,left=0;arr.forEach(function(x){if(x.d) d++; else left+=(x.m||0);});return {done:d,total:arr.length,left:left,all:d===arr.length&&arr.length>0};}
  function findTaskByKey(key){
    var arr=D.eff[viewing]||[];
    for(var i=0;i<arr.length;i++){if(keyOf(arr[i])===key) return {t:arr[i],i:i};}
    return null;
  }
  function doingNow(){
    if(!doing||doing.d!==viewing) return null;
    var f=findTaskByKey(doing.key);
    if(!f) return null;
    var oc=outcomes[viewing]||[];
    if(oc[f.i]) return null;
    return doing.key;
  }
  /* The first undone step, or for a task pushed twice, only the very first step. */
  function shrunk(t){return (pushes[keyOf(t)]||0)>=2;}
  function firstReal(arr){for(var i=0;i<arr.length;i++){if(!arr[i].p) return i;}return -1;}
  function shrunkDone(t,arr){var fr=firstReal(arr);return shrunk(t)&&fr>=0&&!!arr[fr].d;}
  function startTask(i){
    var t=(D.eff[viewing]||[])[i];if(!t) return;
    var arr=matSteps(t);
    if(!arr.length||!arr[0].p){arr.unshift({t:'Opened this card',m:0,d:1,p:1});}
    doing={key:keyOf(t),d:viewing};
    focusKey=keyOf(t);
    persist();render();
  }
  function pushTask(i){
    var t=(D.eff[viewing]||[])[i];if(!t) return;
    var k=keyOf(t);
    pushes[k]=(pushes[k]||0)+1;
    if(doing&&doing.key===k) doing=null;
    if(focusKey===k) focusKey=null;
    setOutcome(viewing,i,'missed');
  }
  function finishTask(i){
    var t=(D.eff[viewing]||[])[i];if(!t) return;
    var k=keyOf(t);
    if(doing&&doing.key===k) doing=null;
    if(focusKey===k) focusKey=null;
    delete pushes[k];
    setOutcome(viewing,i,'done');
  }

  /* Backlog: everything that is not for this day. Pushed tasks, follow-ups due, the next days of the plan, and Later. */


  /* ---------- focus screen: one step at a time ---------- */
  var foTimer=null,foTick=null;
  function foStop(){if(foTick){clearInterval(foTick);foTick=null;}foTimer=null;}
  function foClock(){
    var el=document.getElementById('fo-clock');if(!el||!foTimer) return;
    var left=Math.max(0,Math.round((foTimer.end-Date.now())/1000));
    var m=Math.floor(left/60),s=left%60;
    el.textContent=left>0?(m+':'+(s<10?'0':'')+s):'Time. Done, or keep going.';
    if(left<=0&&foTick){clearInterval(foTick);foTick=null;}
  }
  function renderFocus(){
    var old=document.getElementById('focus');
    if(old) old.remove();
    document.body.classList.remove('fo-open');
    if(!focusKey) {foStop();return;}
    var f=findTaskByKey(focusKey);
    if(!f){focusKey=null;foStop();return;}
    var t=f.t,arr=getSteps(t),s=stat(arr),n=nextIdx(arr),sh=shrunk(t),fr=firstReal(arr);
    var x=tinfo(t.title);
    var box=h('div',{class:'fo-box'});
    box.appendChild(h('div',{class:'fo-top'},[
      h('p',{class:'fo-kick',text:t.tag+' · '+x.head}),
      h('button',{class:'lnk','data-fo':'close',text:'Close'})
    ]));
    var dots=h('div',{class:'fo-dots','aria-hidden':'true'});
    arr.forEach(function(st,k){if(sh&&k>fr) return;dots.appendChild(h('i',{class:st.d?'on':(k===n?'cur':'')}));});
    box.appendChild(dots);
    if(s.all){
      box.appendChild(h('p',{class:'fo-step',text:'All steps done.'}));
      box.appendChild(h('button',{class:'btnp big','data-fo':'finish',text:'Finish this task'}));
    } else if(sh&&shrunkDone(t,arr)){
      box.appendChild(h('p',{class:'fo-step',text:'That is enough for now.'}));
      box.appendChild(h('p',{class:'fo-m',text:'You did the small version. That is real progress.'}));
      box.appendChild(h('button',{class:'btnp big','data-fo':'keep',text:'Keep going ('+(arr.length-fr-1)+' more)'}));
      box.appendChild(h('button',{class:'btng big','data-fo':'later',text:'Stop here, back to Today'}));
    } else {
      var idx=(sh&&fr>=0&&n>=0&&n<fr)?fr:n;
      box.appendChild(h('p',{class:'fo-count',text:sh?'Just this one':'Step '+(idx+1)+' of '+arr.length}));
      box.appendChild(h('p',{class:'fo-step',text:arr[idx].t}));
      if(sh) box.appendChild(h('p',{class:'fo-m',text:'Pushed twice, so only this step for now.'}));
      else if(arr[idx].m) box.appendChild(h('p',{class:'fo-m',text:'About '+arr[idx].m+' min'}));
      box.appendChild(h('p',{class:'fo-clock',id:'fo-clock','aria-live':'polite',text:''}));
      box.appendChild(h('button',{class:'btnp big','data-fo':'done',text:(idx===arr.length-1)?'Done. Finish':'Done. Next step'}));
      var row=h('div',{class:'fo-row'});
      row.appendChild(h('button',{class:'btng','data-fo':'timer',text:foTimer?'Restart timer':(arr[idx].m>=2?'Start a '+Math.min(arr[idx].m,5)+'-minute timer':'Start a 1-minute timer')}));
      if(!sh&&arr.length-n>1) row.appendChild(h('button',{class:'btng','data-fo':'skip',text:'Skip this step'}));
      box.appendChild(row);
    }
    box.appendChild(h('button',{class:'lnk warnl fo-push','data-fo':'push',text:'Not today'}));
    var ov=h('div',{id:'focus',class:'fo',role:'dialog','aria-modal':'true','aria-label':'Focus: '+x.head},[box]);
    document.body.appendChild(ov);
    document.body.classList.add('fo-open');
    foClock();
  }
  document.addEventListener('click',function(e){
    var b=e.target.closest&&e.target.closest('#focus [data-fo]');
    if(!b||!focusKey) return;
    var a=b.getAttribute('data-fo'),f=findTaskByKey(focusKey);
    if(!f){focusKey=null;renderFocus();return;}
    var arr=matSteps(f.t),n=nextIdx(arr);
    if(shrunk(f.t)){var fr2=firstReal(arr);if(fr2>=0&&n>=0&&n<fr2) n=fr2;}
    if(a==='close'){foStop();focusKey=null;renderFocus();return;}
    if(a==='done'){if(n>=0) arr[n].d=1;foStop();persist();render();return;}
    if(a==='skip'){if(n>=0){var sk=arr.splice(n,1)[0];arr.push(sk);}foStop();persist();render();return;}
    if(a==='timer'){var mm=(n>=0&&arr[n].m>=2)?Math.min(arr[n].m,5):1;foStop();foTimer={end:Date.now()+mm*60000};foTick=setInterval(foClock,1000);foClock();renderFocus();return;}
    if(a==='finish'){foStop();finishTask(f.i);return;}
    if(a==='keep'){delete pushes[keyOf(f.t)];foStop();persist();render();return;}
    if(a==='later'){foStop();doing=null;focusKey=null;persist();render();return;}
    if(a==='push'){foStop();pushTask(f.i);return;}
  });


  /* ---------- notes: what you did that was not on the list ---------- */
  function noteFocused(){var a=document.activeElement;return window.FLOW.typing()||!!(a&&a.hasAttribute&&a.hasAttribute('data-askbox'));}
  function noteTime(n){
    if(n.src==='chat') return 'Added from your chat with Claude';
    try{return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Edmonton',hour:'numeric',minute:'2-digit'}).format(new Date(n.ts));}catch(e){return '';}
  }
  function stOf(n){return n.st||(n.ai?'done':'sent');}
  function stamp(ts){
    if(!ts) return '';
    try{return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Edmonton',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(new Date(ts));}catch(e){return '';}
  }
  function byWord(n){return n.by==='chat'?' in chat':(n.by==='daily'?' in the daily check':(n.by==='page'?' on this page':''));}
  function stepsEl(n){
    var st=stOf(n),lvl=st==='done'?3:(st==='read'?2:1),names=['Sent','Read by Claude','Processed'];
    return h('div',{class:'steps','aria-label':'Status: '+names[lvl-1]},names.map(function(nm,i){
      var cur=(lvl===2&&i===1);
      return h('span',{class:'stp'+(cur?' cur':(i<lvl?' on':'')),text:(i<lvl&&!cur?'✓ ':'')+nm});
    }));
  }
  function receiptLines(n){
    var out=[],ai=n.ai||{};
    if(n.readAt) out.push(h('small',{class:'rc',text:'✓ Read by Claude'+byWord(n)+' · '+stamp(n.readAt)}));
    (ai.receipt||[]).forEach(function(t){out.push(h('small',{class:'rc',text:'✓ '+t}));});
    if(n.arch&&n.doneAt) out.push(h('small',{class:'rc',text:'✓ Archived · '+stamp(n.doneAt)}));
    if(ai.note) out.push(h('small',{class:'ai',text:ai.note}));
    return out;
  }
  function noteRow(n,archived){
    var st=stOf(n),body=[h('p',{text:n.text}),h('small',{text:noteTime(n)})];
    body.push(stepsEl(n));
    if(analyzing[n.id]){}
    else if(st==='sent') body.push(h('small',{class:'ai',text:'Not read yet.'}));
    else if(st==='read') body.push(h('small',{class:'ai',text:'Claude has read it and is working on it.'}));
    receiptLines(n).forEach(function(x){body.push(x);});
    aiLines(n).forEach(function(x){body.push(x);});
    if(!archived) body.push(h('button',{class:'fl-btn sm','data-fl-plan':n.id,type:'button',text:'Plan it'}));
    return h('li',{},[
      h('div',{class:'nbody'},body),
      h('button',{class:'lnk','data-act':'note-del','data-id':n.id,text:'Remove'})
    ]);
  }
  var KINDS={
    reel:{tag:'REEL IDEA',steps:['Recorded','Edited','Posted'],word:'Reel'},
    carousel:{tag:'CAROUSEL IDEA',steps:['Written','Designed','Posted'],word:'carousel'},
    post:{tag:'POST IDEA',steps:['Written','Photo ready','Posted'],word:'post'},
    story:{tag:'STORY IDEA',steps:['Recorded','Edited','Posted'],word:'Story'},
    way:{tag:'PROSPECTING',steps:['Planned','Tried','Reviewed'],word:'prospecting idea'}
  };
  var CODE={RI:'reel',CI:'carousel',PI:'post',SI:'story'};
  function splitIdeas(txt){
    var found=[],rest=[];
    String(txt).split(/\r?\n/).forEach(function(ln){
      var m=/^\s*(RI|CI|PI|SI)\b[\s:\-\u2013\u2014.]*(\S.*)$/.exec(ln);
      if(m){found.push({kind:CODE[m[1]],text:m[2].trim()});return;}
      m=/^\s*(reel|carousel|post|story)\s+idea\b[\s:\-\u2013\u2014.]*(\S.*)$/i.exec(ln);
      if(m){found.push({kind:m[1].toLowerCase(),text:m[2].trim()});return;}
      m=/^\s*(ri|ci|pi|si)\s*[:\-\u2013\u2014]\s*(\S.*)$/i.exec(ln);
      if(m){found.push({kind:CODE[m[1].toUpperCase()],text:m[2].trim()});return;}
      m=/^(.*?[.;!?])\s+(RI|CI|PI|SI)\s*[:\-\u2013\u2014]\s*(\S.*)$/.exec(ln);
      if(m){rest.push(m[1]);found.push({kind:CODE[m[2]],text:m[3].trim()});return;}
      rest.push(ln);
    });
    return {found:found,rest:rest.join('\n').trim()};
  }
  function hasIdea(t){var k=t.toLowerCase();return ideas.some(function(i){return String(i.text).toLowerCase()===k;});}
  function findIdea(id){for(var i=0;i<ideas.length;i++){if(ideas[i].id===id) return ideas[i];}return null;}
  function ideaTog(id,k){
    var it=findIdea(id);if(!it||!/^(rec|edit|post)$/.test(k)) return;
    if(it[k]){it[k]=0;delete it[k+'At'];}else{it[k]=1;it[k+'At']=new Date().toISOString();}
    persist();render();
  }
  function ideaDel(id){ideas=ideas.filter(function(i){return i.id!==id;});if(openIdea===id) openIdea=null;persist();render();}
  function requestText(it){
    var k=KINDS[it.kind]||KINDS.reel;
    if(it.kind==='way') return 'Write the plan and opening message for my prospecting idea: "'+it.text+'"'+((it.ask&&it.ask.note)?' ('+it.ask.note+')':'')+'. Use my style rules and flag any details I still need to give you.';
    return 'Write the script for my '+k.tag.toLowerCase()+': "'+it.text+'"'+((it.ask&&it.ask.note)?' ('+it.ask.note+')':'')+'. Use my style rules and flag any details I still need to give you.';
  }
  function scriptPrompt(it){
    var kind=it.kind||'reel';
    var fmt={
      reel:'Write a POV walkthrough script for a single continuous take with no cuts: the spoken lines plus short on-screen text cues, about 30 to 45 seconds, with a hook in the first 2 seconds. Then an Instagram caption with a scroll-stopping first line, a closing line that asks viewers to DM one trigger word, and exactly 5 hashtags.',
      carousel:'Write an Instagram carousel: a cover slide with a scroll-stopping hook, then 6 to 8 slides (one idea each, a short headline and one or two lines), and a last slide that asks viewers to DM one trigger word. Then a caption with a hook line and exactly 5 hashtags.',
      post:'Write an Instagram post caption: a scroll-stopping first line, a short feeling-first body, a closing line that asks viewers to DM one trigger word, and exactly 5 hashtags. Add one line suggesting the image.',
      way:'This is a way to find new clients, not a piece of content. Write a short plan Shivam can start this week: who exactly to contact or where to show up, a 2 to 3 line opening message or call opener in plain, warm words, one follow-up message for 3 days later, and one number to track so he knows if it works. Keep it to what one person can do alone in about an hour. Do not invent statistics, names of people or organisations, or prices: if you need one, put it in [square brackets].',
      story:'Write a 3 to 5 frame Instagram Story sequence: for each frame the on-screen text and what to show or say, one sticker idea (poll, question or quiz), and a last frame that asks viewers to DM one trigger word.'
    }[kind]||'';
    return 'You write social content for Shivam, a Realtor with The Modern Real Estate Group at Real Broker in Calgary, Alberta (also Airdrie, Cochrane and Chestermere). His audience is first-time buyers, investors, luxury and estate buyers, acreage buyers and custom-home clients.\n\n'+
      'Idea ('+(KINDS[kind]||KINDS.reel).tag.toLowerCase()+'): '+it.text+'\n'+((it.ask&&it.ask.note)?'Extra notes from Shivam: '+it.ask.note+'\n':'')+'\n'+fmt+'\n\n'+
      'Rules: emotionally resonant, feeling-first language, never a list of features. Plain simple words. Never invent specs, prices, addresses or features: where you need a detail you do not have, put it in [square brackets] and list it at the end under "Missing details". RECA compliance: no unverifiable superlatives (no "best", "#1" or "guaranteed"). Plain text only, no markdown symbols. Write in English unless the extra notes ask for Punjabi or both.';
  }
  function genScript(it){
    if(typeof sampleFn!=='function') return;
    genning[it.id]=1;
    if(it.ask) it.ask.st='writing';
    persist();render();
    var p=null;
    try{p=sampleFn(scriptPrompt(it),{modelTier:'default',cache:false});}catch(e){p=null;}
    var fail=function(){delete genning[it.id];if(it.ask) it.ask.st='asked';persist();render();};
    if(!p){fail();return;}
    Promise.resolve(p).then(function(r){
      var t=String(r&&r.text||'').trim();
      if(!t){fail();return;}
      delete genning[it.id];
      it.script=t.slice(0,4000);it.scriptAt=new Date().toISOString();it.scriptBy='page';
      if(it.ask) it.ask.st='done';
      persist();render();
    }).catch(fail);
  }
  function askScript(id){
    var it=findIdea(id);if(!it) return;
    var ta=document.getElementById('ask-'+id);
    var extra=String(ta?ta.value:(askDraft[id]||'')).trim().slice(0,300);
    it.ask={ts:new Date().toISOString(),note:extra,st:'asked'};
    delete askDraft[id];delete reAsk[id];
    persist();render();
    genScript(it);
  }
  function copyText(bt,txt){
    try{navigator.clipboard.writeText(txt).then(function(){bt.textContent='Copied';},function(){bt.textContent='Copy failed';});}
    catch(err){bt.textContent='Copy failed';}
  }
  function ideaBody(i,k){
    var kids=[];
    var way=(i.kind==='way');
    if(way&&i.how) kids.push(h('p',{class:'how',text:i.how}));
    var steps=['rec','edit','post'];
    if(!way) kids.push(h('div',{class:'chk'},steps.map(function(key,n){
      var on=!!i[key];
      return h('button',{class:'ck'+(on?' on':''),'data-act':'idea-tog','data-id':i.id,'data-k':key,role:'checkbox','aria-checked':on?'true':'false',text:k.steps[n]});
    })));
    var sec=h('div',{class:'script'},[h('h4',{text:way?'Plan and message':'Script'})]);
    if(genning[i.id]){
      sec.appendChild(h('small',{class:'ai',text:'Claude is writing the script…'}));
    } else {
      if(i.script){
        sec.appendChild(h('p',{class:'scriptbox',text:i.script}));
        sec.appendChild(h('small',{class:'rc',text:'✓ Script written by Claude'+(i.scriptBy==='chat'?' in chat':(i.scriptBy==='daily'?' in the daily check':' on this page'))+' · '+stamp(i.scriptAt)}));
        sec.appendChild(h('div',{class:'srow'},[
          h('button',{class:'lnk','data-act':'idea-copy','data-id':i.id,'data-w':'script',text:'Copy script'}),
          h('button',{class:'lnk','data-act':'idea-reask','data-id':i.id,text:'Ask again'})
        ]));
      }
      if(!i.script||reAsk[i.id]){
        var ta=h('textarea',{id:'ask-'+i.id,'data-askbox':'1','data-id':i.id,rows:'2',maxlength:'300',placeholder:'Optional: length, tone, language (English, Punjabi or both)','aria-label':'Notes for Claude about the script'});
        ta.value=askDraft[i.id]||'';
        sec.appendChild(ta);
        sec.appendChild(h('button',{class:'pill','data-act':'idea-ask','data-id':i.id,text:i.script?'Ask Claude to rewrite it':(way?'Ask Claude to write the plan and message':'Ask Claude to write the script')}));
        if(i.ask&&!i.script){
          sec.appendChild(h('small',{class:'rc',text:'✓ Asked Claude · '+stamp(i.ask.ts)}));
          sec.appendChild(h('small',{class:'ai',text:'Waiting. Claude writes it when you tell Claude in a chat, or in your daily check. The script shows up here.'}));
          sec.appendChild(h('button',{class:'lnk','data-act':'idea-copy','data-id':i.id,'data-w':'request',text:'Copy request to paste in a chat'}));
        }
      }
    }
    kids.push(sec);
    kids.push(h('button',{class:'lnk idel','data-act':'idea-del','data-id':i.id,text:(delArm===i.id?'Tap again to remove':'Remove this idea')}));
    return h('div',{class:'ibody'},kids);
  }
  /* ---------- Realtor OS numbers (read-only copy made by Claude) ---------- */
  /* ---------- Task 1 ticks itself when Realtor OS shows the calls and messages were logged ---------- */
  function edmDay(iso){
    var t=Date.parse(iso);if(!t) return '';
    try{return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Edmonton',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t));}catch(e){return '';}
  }
  function reachTarget(title){
    var m=/^Call or WhatsApp your (\d+) /i.exec(title)||/^Call (\d+) people/i.exec(title)||/^WhatsApp (\d+) people/i.exec(title)||/^Send (\d+) (personal holiday )?WhatsApps/i.exec(title);
    return m?Number(m[1]):0;
  }
  function cdAuto(){
    if(!synced||!cd||typeof cd.touchesToday!=='number'||!cd.asOf) return;
    var d=today;
    if(edmDay(cd.asOf)!==d) return;
    var tasks=D.eff[d]||[],oc=outcomes[d]||[],changed=false;
    tasks.forEach(function(t,i){
      var N=reachTarget(String(t&&t.title||''));
      if(!N||oc[i]||cd.touchesToday<N) return;
      var id='ncd'+d+'s'+(i+1);
      if(findNote(id)) return;
      putOutcome(d,i,'done');
      var nowIso=new Date().toISOString();
      notes.push({id:id,date:d,text:'Realtor OS shows '+cd.touchesToday+' calls and messages logged today.',ts:nowIso,src:'cd',st:'done',by:'cd',readAt:nowIso,doneAt:nowIso,arch:true,
        ai:{summary:'Ticked from Realtor OS',scoreboard:'',applied:[{date:d,slot:i+1,title:String(t.title||'').slice(0,90),prev:null}],suggested:[],
            receipt:['Ticked done: '+shortTitle(tinfo(t.title).head)+'. Realtor OS logged '+cd.touchesToday+' calls and messages today; the task needs '+N+'.']}});
      changed=true;
    });
    if(changed){persist();render();}
  }
  /* Later: things parked for the future. They are not part of the daily 3. */
  function attachSample(){autoRead={s:'off',code:''};}
  function arErr(err){
    var c=err&&err.code?String(err.code):'';
    if(c==='not_granted') autoRead={s:'denied',code:c};
    else if(c==='rate_limited') autoRead={s:'limit',code:c};
    else autoRead={s:'err',code:c||'error'};
  }
  function autoLine(){return 'Claude reads these about once an hour, 7am to 10pm.';}
  function retryWaiting(){
    if(!sampleFn||!sampleFn.json) return;
    var n=0;
    notes.forEach(function(x){if(x.st==='sent'&&!x.arch&&!analyzing[x.id]&&n<2){n++;analyzeNote(x);}});
  }
  function shortTitle(t){t=String(t||'');return t.length>60?t.slice(0,58)+'…':t;}
  function aiLines(n){
    var out=[];
    if(analyzing[n.id]){out.push(h('small',{class:'ai',text:'Claude is reading this…'}));return out;}
    var ai=n.ai; if(!ai) return out;
    if(ai.applied&&ai.applied.length){
      if(!(ai.receipt&&ai.receipt.length)) ai.applied.forEach(function(a){
        out.push(h('small',{class:'ai ok',text:'Marked done: '+shortTitle(a.title)+' ('+R.shortDay(a.date)+')'}));
      });
      out.push(h('button',{class:'lnk sm','data-act':'note-undo','data-id':n.id,text:'Undo'}));
    }
    (ai.suggested||[]).forEach(function(a,k){
      out.push(h('small',{class:'ai',text:'Might match: '+shortTitle(a.title)+' ('+R.shortDay(a.date)+')'}));
      out.push(h('button',{class:'lnk sm','data-act':'note-apply','data-id':n.id,'data-k':String(k),text:'Mark done'}));
    });
    if(ai.scoreboard&&!(ai.receipt&&ai.receipt.length)) out.push(h('small',{class:'ai',text:'For your scoreboard: '+ai.scoreboard}));
    return out;
  }
  function ctxLines(){
    var out=[],d0=R.add(R.clamp(today),-1);
    for(var k=0;k<9;k++){
      var d=R.add(d0,k);
      if(d<R.START||d>R.END) continue;
      var arr=D.eff[d]||[],oc=outcomes[d]||[];
      arr.forEach(function(t,i){out.push(d+' slot '+(i+1)+' ['+(t.tag||'')+'] '+t.title+' ('+(oc[i]||'open')+')');});
    }
    return out.join('\n');
  }
  function findNote(id){for(var i=0;i<notes.length;i++){if(notes[i].id===id) return notes[i];}return null;}
  function analyzeNote(n){
    if(!sampleFn||!sampleFn.json) return;
    analyzing[n.id]=1;
    n.st='read';n.readAt=new Date().toISOString();n.by='page';
    persist();render();
    var prompt='You log work for a Calgary realtor. He wrote this note on '+n.date+':\n"'+n.text.replace(/"/g,"'")+'"\n\n'+
      'His planned tasks (date, slot, tag, title, status):\n'+ctxLines()+'\n\n'+
      'Reply with JSON only: {"matches":[{"date":"YYYY-MM-DD","slot":1,"confidence":"high"}],"summary":"under 12 words","scoreboard":"","posts":[{"date":"YYYY-MM-DD","time":"HH:MM","kind":"Reel","title":"under 8 words"}]}\n'+
      'Rules: a match means the note clearly says he did that same task, not something related. Use "high" only when it is clearly the same action, otherwise "medium". Only list tasks whose status is open or missed. Never match a task the note does not mention. "scoreboard" is one short line with any counts he reported (contacts reached, replies, appointments, listings, buyers) exactly as stated, else an empty string. Do not invent numbers. "posts" lists social posts he says he scheduled or will publish on a clear date (kind is Reel, Carousel, Post or Story; time is 24-hour or an empty string; the year is 2026 unless he says otherwise); use an empty list when none.';
    var p=null;
    try{p=sampleFn.json(prompt,{modelTier:'quick',cache:false});}catch(e){p=null;}
    var undo=function(){delete analyzing[n.id];var m=findNote(n.id)||n;m.st='sent';delete m.readAt;delete m.by;persist();render();};
    if(!p){autoRead={s:'off',code:''};undo();return;}
    Promise.resolve(p).then(function(v){autoRead={s:'on',code:''};applyAnalysis(n.id,v);}).catch(function(err){arErr(err);undo();});
  }
  function applyAnalysis(id,v){
    var n=findNote(id);
    delete analyzing[id];
    if(!n){render();return;}
    var ai={summary:String(v&&v.summary||'').slice(0,120),scoreboard:String(v&&v.scoreboard||'').slice(0,160),applied:[],suggested:[]};
    var ms=(v&&Array.isArray(v.matches))?v.matches:[],used={};
    ms.forEach(function(m){
      var d=String(m&&m.date||''),i=Number(m&&m.slot)-1;
      if(!(d>=R.START&&d<=R.END)||!(i>=0&&i<3)||used[d+'#'+i]) return;
      var t=(D.eff[d]||[])[i]; if(!t) return;
      var cur=(outcomes[d]||[])[i]||null;
      if(cur==='done') return;
      used[d+'#'+i]=1;
      var ent={date:d,slot:i+1,title:String(t.title||'').slice(0,90),prev:cur};
      if(m.confidence==='high'){putOutcome(d,i,'done');ai.applied.push(ent);}
      else{ai.suggested.push(ent);}
    });
    var rc=[];
    ai.applied.forEach(function(a){rc.push('Ticked done: '+shortTitle(a.title)+' ('+R.shortDay(a.date)+')');});
    var np=0;
    ((v&&Array.isArray(v.posts))?v.posts:[]).slice(0,6).forEach(function(c){
      var d=String(c&&c.date||''),t=String(c&&c.title||'').trim().slice(0,70);
      if(!(d>='2026-01-01'&&d<='2027-12-31')||!t) return;
      var tm=/^\d{1,2}:\d{2}$/.test(String(c.time||''))?String(c.time):'';
      var kind=/^(Reel|Carousel|Post|Story)$/.test(String(c.kind||''))?c.kind:'Post';
      content.push({id:'c'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),date:d,time:tm,kind:kind,title:t,noteId:n.id});np++;
    });
    if(np) rc.push(np+(np===1?' post':' posts')+' added to your Content calendar');
    if(ai.scoreboard) rc.push('Counts noted for your scoreboard: '+ai.scoreboard);
    if(!rc.length) rc.push('Nothing on your plan changed. Kept as a log entry.');
    ai.receipt=rc;
    n.ai=ai;n.st='done';n.doneAt=new Date().toISOString();n.arch=true;
    persist();render();
  }
  function noteApply(id,k){
    var n=findNote(id);if(!n||!n.ai||!n.ai.suggested) return;
    var a=n.ai.suggested[k];if(!a) return;
    putOutcome(a.date,a.slot-1,'done');
    n.ai.suggested.splice(k,1);
    (n.ai.applied=n.ai.applied||[]).push(a);
    persist();render();
  }
  function noteUndo(id){
    var n=findNote(id);if(!n||!n.ai||!n.ai.applied) return;
    n.ai.applied.forEach(function(a){putOutcome(a.date,a.slot-1,a.prev||null);});
    n.ai.applied=[];
    persist();render();
  }
  function delNote(id){
    notes=notes.filter(function(n){return n.id!==id;});
    persist();render();
  }

  var pendingRender=false;

  /* ---------- taps ---------- */
  app.addEventListener('input',function(e){
    if(e.target&&e.target.hasAttribute&&e.target.hasAttribute('data-askbox')) askDraft[e.target.getAttribute('data-id')]=e.target.value;
  });
  app.addEventListener('focusout',function(){setTimeout(function(){if(pendingRender&&!noteFocused()) render();},400);});
  app.addEventListener('click',function(e){
    var t=e.target;
    var bt=t.closest&&t.closest('button');
    if(!bt) return;
    var act=bt.getAttribute('data-act');
    if(bt.closest&&bt.closest('.subnav')){setTab(bt.getAttribute('data-tab'));return;}
    if(act==='later-del'){ideaDrop(bt.getAttribute('data-id'));}
    else if(act==='idea-tog'){ideaTog(bt.getAttribute('data-id'),bt.getAttribute('data-k'));}
    else if(act==='idea-del'){
      var did=bt.getAttribute('data-id');
      if(delArm===did){delArm=null;ideaDel(did);}
      else{
        delArm=did;bt.textContent='Tap again to remove';
        setTimeout(function(){if(delArm===did){delArm=null;if(bt.isConnected) bt.textContent='Remove this idea';}},4000);
      }
    }
    else if(act==='idea-ask'){askScript(bt.getAttribute('data-id'));}
    else if(act==='idea-reask'){reAsk[bt.getAttribute('data-id')]=1;render();}
    else if(act==='idea-copy'){var cit=findIdea(bt.getAttribute('data-id'));if(cit) copyText(bt,bt.getAttribute('data-w')==='script'?String(cit.script||''):requestText(cit));}
    else if(act==='arch-toggle'){archOpen=!archOpen;render();}
    else if(act==='note-del'){delNote(bt.getAttribute('data-id'));}
    else if(act==='note-undo'){noteUndo(bt.getAttribute('data-id'));}
    else if(act==='note-apply'){noteApply(bt.getAttribute('data-id'),Number(bt.getAttribute('data-k')));}
  });

  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&focusKey){foStop();focusKey=null;renderFocus();}});

  document.addEventListener('visibilitychange',function(){
    if(document.hidden) return;
    var nt=todayEdm();
    if(nt!==today){today=nt;viewing=R.clamp(today);recompute();render();}
  });

  /* ---------- pull down to refresh ---------- */
  function ptrMake(){
    if(ptrEl) return ptrEl;
    ptrEl=h('div',{class:'ptr','aria-live':'polite'},[h('span',{class:'ptrin',text:''})]);
    document.body.appendChild(ptrEl);
    return ptrEl;
  }
  function ptrSet(dist,txt,spin){
    var el=ptrMake();
    el.style.transition='';
    el.style.transform='translateY('+(dist-46)+'px)';
    el.style.opacity=dist>6?'1':'0';
    el.firstChild.textContent=txt;
    el.classList.toggle('spin',!!spin);
  }
  function ptrHide(){
    var el=ptrMake();
    el.style.transition='transform .2s ease,opacity .2s ease';
    el.style.transform='translateY(-46px)';
    el.style.opacity='0';
  }
  function atTop(){return (window.pageYOffset||document.documentElement.scrollTop||document.body.scrollTop||0)<=0;}
  function refreshNow(){
    if(ptrBusy) return;
    ptrBusy=true;
    ptrSet(52,'Refreshing…',true);
    var t0=Date.now();
    var finish=function(msg){
      ptrSet(52,msg,false);
      setTimeout(function(){ptrBusy=false;ptrHide();},1300);
    };
    var fallback=function(){
      var p=null;
      try{p=dbPull&&dbPull();}catch(e){p=null;}
      Promise.resolve(p).then(function(){retryWaiting();render();finish('Up to date');}).catch(function(){finish('Could not reach the cloud');});
    };
    var go=function(){
      try{window.location.reload();}catch(e){fallback();return;}
      setTimeout(fallback,3500);
    };
    var wait=function(){
      if(dirty&&!writing) flush();
      if((writing||dirty)&&Date.now()-t0<8000){setTimeout(wait,250);return;}
      if(writing||dirty){finish('Still saving, try again soon');return;}
      go();
    };
    wait();
  }
  var pt=null;
  document.addEventListener('touchstart',function(e){
    pt=null;
    if(ptrBusy||!e.touches||e.touches.length!==1||!atTop()) return;
    var t=e.target;
    if(t&&t.closest&&t.closest('textarea,input,select')) return;
    pt={x:e.touches[0].clientX,y:e.touches[0].clientY,mode:0,dist:0};
  },{passive:true});
  document.addEventListener('touchmove',function(e){
    if(!pt||ptrBusy) return;
    var t=e.touches[0],dx=t.clientX-pt.x,dy=t.clientY-pt.y;
    if(!pt.mode){
      if(Math.abs(dx)<8&&Math.abs(dy)<8) return;
      if(dy>0&&dy>Math.abs(dx)*1.2&&atTop()){pt.mode=1;}
      else{pt=null;return;}
    }
    pt.dist=Math.min(Math.max(dy-8,0)*0.5,80);
    if(e.cancelable) e.preventDefault();
    ptrSet(pt.dist,pt.dist>=56?'Release to refresh':'Pull to refresh',false);
  },{passive:false});
  document.addEventListener('touchend',function(){
    if(!pt) return;
    var p=pt;pt=null;
    if(p.mode!==1) return;
    if(p.dist>=56) refreshNow(); else ptrHide();
  },{passive:true});
  document.addEventListener('touchcancel',function(){
    if(pt&&pt.mode===1) ptrHide();
    pt=null;
  },{passive:true});

  /* ---------- what flow.js needs from this page ---------- */
  function uid(p){return p+Date.now().toString(36)+Math.random().toString(36).slice(2,5);}
  function laterDrop(id){later=later.filter(function(x){return x.id!==id;});persist();render();}
  function ideaDrop(id){
    if(delArm===id){delArm=null;laterDrop(id);return;}
    delArm=id;render();setTimeout(function(){if(delArm===id){delArm=null;render();}},4000);
  }
  /* Everything that could become a task: your own ideas (the old Later list), content ideas and prospecting ideas. */
  function allIdeas(){
    var fin=function(i){return !!(i.rec&&i.edit&&i.post);};
    return later.map(function(x){return {id:x.id,group:'mine',title:x.title,label:'',pil:typeof x.pil==='string'?x.pil:window.TALL.guess(x.title),done:!!x.done};})
      .concat(ideas.filter(function(i){return i.kind!=='way';}).map(function(i){var k=KINDS[i.kind]||KINDS.reel;return {id:i.id,group:'content',title:i.text,label:k.word.charAt(0).toUpperCase()+k.word.slice(1),pil:'pro',done:fin(i),steps:k.steps.filter(function(s,n){return !i[['rec','edit','post'][n]];}).map(function(s){return {Recorded:'Record it',Edited:'Edit it',Posted:'Post it',Written:'Write it',Designed:'Design it','Photo ready':'Pick the photo'}[s]||s;})};}))
      .concat(ideas.filter(function(i){return i.kind==='way';}).map(function(i){return {id:i.id,group:'way',title:i.text,label:'',pil:'pro',done:fin(i)};}));
  }
  function notesEl(){
    if(!notes.length) return null;
    var inbox=notes.filter(function(n){return !n.arch;}).sort(function(a,b){return a.ts<b.ts?1:-1;}),arch=notes.filter(function(n){return n.arch;}).sort(function(a,b){return (a.doneAt||a.ts)<(b.doneAt||b.ts)?1:-1;}),kids=[h('small',{class:'autoline',text:autoLine()})];
    if(inbox.length) kids.push(h('ul',{class:'nlist'},inbox.map(function(n){return noteRow(n,false);})));
    if(arch.length){
      kids.push(h('button',{class:'archhead','data-act':'arch-toggle','aria-expanded':archOpen?'true':'false'},[h('span',{text:'Read by Claude · '+arch.length}),h('span',{class:'chev'+(archOpen?' up':''),text:'›'})]));
      if(archOpen) kids.push(h('ul',{class:'nlist'},arch.slice(0,8).map(function(n){return noteRow(n,true);})));
    }
    return {waiting:inbox.length,el:h('div',{class:'fl-notes'},kids)};
  }
  function saveIdea(o){
    var sp=splitIdeas(o.title);
    if(sp.found.length){
      var n=0;sp.found.forEach(function(f){var t=f.text.slice(0,140);if(t&&!hasIdea(t)){ideas.unshift({id:uid('i'),kind:f.kind,text:t,ts:new Date().toISOString(),rec:0,edit:0,post:0});n++;}});
      if(sp.rest) later.unshift({id:uid('l'),title:sp.rest.slice(0,200),note:'',pil:o.pil||'',ts:new Date().toISOString(),done:false});
      persist();render();return n?'Added to your content ideas.':'You already have that idea.';
    }
    later.unshift({id:uid('l'),title:String(o.title).slice(0,200),note:'',pil:o.pil||'',ts:new Date().toISOString(),done:false});
    laterKnown=true;persist();render();
  }
  Object.assign(window.FLOW.api,{
    ideas:function(){return allIdeas().concat(notes.filter(function(n){return !n.arch&&window.TDAY.own().some(function(t){return t.idea===n.id;});}).map(function(n){return {id:n.id,group:'mine',title:n.text,label:'From a note',pil:'',done:false};}));},
    find:function(id){var n=findNote(id);return n?{id:n.id,title:n.text.slice(0,200),pil:window.TALL.guess(n.text)}:null;},
    addIdea:saveIdea,
    askClaude:function(t){notes.push({id:uid('n'),date:today,text:t.slice(0,600),ts:new Date().toISOString(),st:'sent'});if(notes.length>300) notes=notes.slice(-300);persist();render();},
    body:function(id){
      var i=findIdea(id);if(i) return ideaBody(i,KINDS[i.kind]||KINDS.reel);
      var x=later.filter(function(l){return l.id===id;})[0];if(!x) return null;
      return h('div',{class:'ibody'},[x.note?h('p',{class:'how',text:x.note}):null,h('button',{class:'lnk idel','data-act':'later-del','data-id':id,text:delArm===id?'Tap again to remove':'Remove this idea'})]);
    },
    notes:notesEl,
    posts:function(){return content;},
    plan:dayPlan,
    tick:function(i,v){if(v) finishTask(i);else{var t=(D.eff[viewing]||[])[i];if(t&&(outcomes[viewing]||[])[i]==='missed'&&pushes[keyOf(t)]) pushes[keyOf(t)]--;setOutcome(viewing,i,null);}},
    start:startTask,push:pushTask,
    sig:function(){return [ideas,later,notes,content,outcomes,steps,doing,openIdea,archOpen,delArm,reAsk,genning];}
  });

  var Store=window.CDStore;
  buildChrome();
  recompute();
  render();
  attachSample();
  function toLogin(){try{window.location.replace('index.html?login');}catch(e){}}
  if(!Store||!Store.configured()){toLogin();}
  else{
    Store.getSession().then(function(sess){
      if(!sess){toLogin();return;}
      window.TDAY.start();window.TALL.start();
      attachDb();
      loadCd();
      Store.getSettings().then(function(s){s=s||{};var y=String((window.MAP27||{}).YEAR||s.goalYear||''),n=function(t){return (s.deals||[]).filter(function(d){return d&&d.type===t&&String(d.date||'').slice(0,4)===y;}).length;};window.FLOW.setGoals({l:n('listing'),lg:s.listingsGoal==null?6:+s.listingsGoal||0,b:n('buyer'),bg:s.buyersGoal==null?18:+s.buyersGoal||0});},function(){});
      setInterval(function(){if(document.visibilityState==='visible') loadCd();},60000);
      document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible'){loadCd();if(dbPull) dbPull().catch(function(){});}});
      window.addEventListener('online',function(){loadCd();if(dbPull) dbPull().catch(function(){});});
    },function(){});
    Store.onAuth(function(ev,sess){if(ev==='SIGNED_OUT'||(!sess&&ev!=='INITIAL_SESSION')) setTimeout(toLogin,0);});
  }
})();
