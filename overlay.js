/* Conversation Timestamps overlay.
   Runs inside the chat page, reads the conversation from the site's own
   backend using your existing session, and shows it as a real chat UI with
   timestamps the app normally hides. Nothing it reads leaves the browser.

   Every site funnels into one shape so the UI doesn't care which one you're on:
     { platform, title, messages: [
         { role, text, images, create_time(seconds|null), id, model, hidden, empty }
     ] }
   Add a site later by writing one adapter with match() and load(). */
(function () {
  "use strict";

  // ---------- shared helpers ----------
  function esc(s){return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");}
  function fmt(t){var d=new Date(t*1000);return{
    clock:d.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}),
    date:d.toLocaleDateString([],{month:"short",day:"numeric"})+", "+d.getFullYear(),
    full:d.toLocaleString()};}
  function rel(t){var s=Math.round((Date.now()-t*1000)/1000);
    if(Math.abs(s)<60)return"just now";var m=Math.round(s/60);if(Math.abs(m)<60)return m+"m ago";
    var h=Math.round(m/60);if(Math.abs(h)<24)return h+"h ago";var dd=Math.round(h/24);if(Math.abs(dd)<30)return dd+"d ago";
    var mo=Math.round(dd/30);if(Math.abs(mo)<12)return mo+"mo ago";return Math.round(mo/12)+"y ago";}
  function dayLabel(t){var d=new Date(t*1000),now=new Date();
    var a=new Date(d.getFullYear(),d.getMonth(),d.getDate()),b=new Date(now.getFullYear(),now.getMonth(),now.getDate());
    var diff=Math.round((b-a)/86400000);if(diff===0)return"Today";if(diff===1)return"Yesterday";
    var o={weekday:"short",month:"short",day:"numeric"};if(d.getFullYear()!==now.getFullYear())o.year="numeric";
    return d.toLocaleDateString([],o);}
  function dayKey(t){var d=new Date(t*1000);return d.getFullYear()+"-"+d.getMonth()+"-"+d.getDate();}
  function safeName(s){return (s||"conversation").replace(/[^\w-]+/g,"_").replace(/^_+|_+$/g,"").slice(0,60)||"conversation";}
  function dl(name,text,mime){var blob=new Blob([text],{type:mime});var url=URL.createObjectURL(blob);
    var a=document.createElement("a");a.href=url;a.download=name;document.documentElement.appendChild(a);a.click();a.remove();
    setTimeout(function(){URL.revokeObjectURL(url);},1500);}
  function isoToEpoch(s){var t=Date.parse(s);return isNaN(t)?null:Math.floor(t/1000);}
  function hl(text,q){var e=esc(text);if(!q)return e;try{var rx=new RegExp("("+q.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+")","ig");return e.replace(rx,"<mark>$1</mark>");}catch(_){return e;}}

  // ---------- persisted settings (chrome.storage.local) ----------
  var SKEY="cts_settings";
  function loadSettings(){return new Promise(function(res){try{chrome.storage.local.get(SKEY,function(o){res((o&&o[SKEY])||{});});}catch(e){res({});}});}
  function saveSettings(s){try{var box={};box[SKEY]=s;chrome.storage.local.set(box);}catch(e){}}
  function normSettings(s){
    s=s||{};
    return {
      view:(s.view==="timeline"?"timeline":"bubbles"),
      theme:(["imessage","whatsapp","graphite"].indexOf(s.theme)>=0?s.theme:"imessage"),
      wall:(s.wall&&s.wall.kind)?s.wall:{kind:"preset",value:"doodle"},
      showHidden:!!s.showHidden, rawIds:!!s.rawIds
    };
  }

  // ---------- wallpapers ----------
  var DOODLE=function(stroke){var svg='<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44"><g fill="none" stroke="'+stroke+'" stroke-width="1.2" opacity="0.6"><circle cx="11" cy="12" r="3.4"/><path d="M27 25h9M31.5 20.5v9"/><circle cx="34" cy="9" r="2"/><path d="M6 30c3 0 3 4 6 4"/></g></svg>';return 'url("data:image/svg+xml;utf8,'+encodeURIComponent(svg)+'")';};
  var WALLS={
    doodle:{label:"Doodle",color:"#ece5dd",image:DOODLE("%23cfc5b4"),repeat:true,sw:"#ece5dd"},
    paper:{label:"Paper",color:"#efe7da",sw:"#efe7da"},
    dusk:{label:"Dusk",image:"linear-gradient(135deg,#3a1c71,#4a569d,#6d8fd6)",sw:"linear-gradient(135deg,#3a1c71,#6d8fd6)"},
    mint:{label:"Mint",image:"linear-gradient(160deg,#d7f5e3,#a8e6cf)",sw:"linear-gradient(160deg,#d7f5e3,#a8e6cf)"},
    sand:{label:"Sand",image:"linear-gradient(160deg,#f6e7c1,#e7c9a9)",sw:"linear-gradient(160deg,#f6e7c1,#e7c9a9)"},
    ocean:{label:"Ocean",image:"linear-gradient(135deg,#2193b0,#6dd5ed)",sw:"linear-gradient(135deg,#2193b0,#6dd5ed)"},
    night:{label:"Night",color:"#0b141a",image:DOODLE("%231f2c33"),repeat:true,sw:"#0b141a"}
  };
  function applyWall(el,wall){
    el.style.backgroundColor="";el.style.backgroundImage="";el.style.backgroundSize="";el.style.backgroundRepeat="";el.style.backgroundPosition="";
    if(!wall)wall={kind:"preset",value:"doodle"};
    if(wall.kind==="color"){el.style.backgroundColor=wall.value;return;}
    if(wall.kind==="image"){el.style.backgroundImage='url("'+wall.value+'")';el.style.backgroundSize="cover";el.style.backgroundPosition="center";return;}
    var w=WALLS[wall.value]||WALLS.doodle;
    if(w.color)el.style.backgroundColor=w.color;
    if(w.image){el.style.backgroundImage=w.image;if(w.repeat){el.style.backgroundRepeat="repeat";}else{el.style.backgroundSize="cover";el.style.backgroundPosition="center";}}
  }

  // ===================================================================
  // ADAPTER: ChatGPT
  // ===================================================================
  var chatgpt={
    name:"ChatGPT",
    match:function(){return /(^|\.)chatgpt\.com$/.test(location.hostname)||/(^|\.)chat\.openai\.com$/.test(location.hostname);},
    convId:function(){var m=location.pathname.match(/\/c\/([0-9a-f-]+)/i);return m?m[1]:null;},
    load:async function(){
      var id=this.convId();if(!id)throw new Error("Open a conversation first (the URL should look like chatgpt.com/c/...).");
      var sess=await fetch("/api/auth/session",{credentials:"include"}).then(function(r){return r.json();});
      var token=sess&&sess.accessToken;if(!token)throw new Error("Couldn't read your session. Are you signed in?");
      var data=await fetch("/backend-api/conversation/"+id,{headers:{Authorization:"Bearer "+token},credentials:"include"}).then(function(r){if(!r.ok)throw new Error("HTTP "+r.status);return r.json();});
      return this.normalize(data);
    },
    normalize:function(data){
      var map=data.mapping||{},cur=data.current_node;
      if(!cur||!map[cur]){var lt=-Infinity;for(var k in map){var mm=map[k].message;var tt=mm&&mm.create_time;if(typeof tt==="number"&&tt>lt){lt=tt;cur=k;}}}
      var chain=[],n=map[cur],g=0;while(n&&g++<100000){chain.push(n);n=n.parent?map[n.parent]:null;}chain.reverse();
      function strip(s){return s.replace(/:::writing\{[^}]*\}\s*/g,"").replace(/\n?:::/g,"").trim();}
      function extract(m){var c=m.content;if(!c)return null;
        if(c.content_type==="text"){var p=(c.parts||[]).filter(function(x){return typeof x==="string";});var t=strip(p.join("\n").trim());return t?{text:t,images:0}:null;}
        if(c.content_type==="multimodal_text"){var tx=[],im=0;(c.parts||[]).forEach(function(x){if(typeof x==="string"){if(x.trim())tx.push(x);}else if(x&&x.content_type==="image_asset_pointer")im++;});var t2=strip(tx.join("\n").trim());return(t2||im)?{text:t2,images:im}:null;}
        if(c.content_type==="reasoning_recap")return{text:c.content||"Thought for a moment",images:0,faint:true};
        if(c.content_type==="thoughts"){var th=(c.thoughts||[]).map(function(x){return x.summary||x.content;}).filter(Boolean).join(" · ");return th?{text:"reasoning: "+th,images:0,faint:true}:null;}
        return null;}
      var msgs=[];chain.forEach(function(node){var m=node.message;if(!m)return;
        var role=(m.author&&m.author.role)||"?";var sys=role==="system"||role==="tool";
        var hid=!!(m.metadata&&m.metadata.is_visually_hidden_from_conversation);var d=extract(m);var has=typeof m.create_time==="number";
        msgs.push({role:role,text:d?d.text:"",images:d?d.images:0,faint:d?!!d.faint:false,empty:!d,hidden:hid||sys,
          create_time:has?m.create_time:null,id:m.id,update_time:m.update_time||null,model:(m.metadata&&m.metadata.model_slug)||null});});
      return {platform:"ChatGPT",title:data.title||"Untitled conversation",messages:msgs};
    }
  };

  // ===================================================================
  // ADAPTER: Claude  (best effort, undocumented endpoints)
  // ===================================================================
  var claude={
    name:"Claude",
    match:function(){return /(^|\.)claude\.ai$/.test(location.hostname);},
    convId:function(){var m=location.pathname.match(/\/chat\/([0-9a-f-]+)/i);return m?m[1]:null;},
    load:async function(){
      var id=this.convId();if(!id)throw new Error("Open a conversation first (the URL should look like claude.ai/chat/...).");
      var orgIds=[];var cookieOrg=(document.cookie.match(/lastActiveOrg=([^;]+)/)||[])[1];if(cookieOrg)orgIds.push(decodeURIComponent(cookieOrg));
      try{var orgs=await fetch("/api/organizations",{credentials:"include"}).then(function(r){return r.json();});(orgs||[]).forEach(function(o){if(o&&o.uuid&&orgIds.indexOf(o.uuid)<0)orgIds.push(o.uuid);});}catch(e){}
      if(!orgIds.length)throw new Error("Couldn't find your Claude organization. Are you signed in?");
      var data=null,last="not found";
      for(var i=0;i<orgIds.length;i++){try{var r=await fetch("/api/organizations/"+orgIds[i]+"/chat_conversations/"+id+"?tree=True&rendering_mode=raw",{credentials:"include"});if(r.ok){data=await r.json();break;}last="HTTP "+r.status;}catch(e){last=e.message;}}
      if(!data){for(var j=0;j<orgIds.length;j++){try{var r2=await fetch("/api/organizations/"+orgIds[j]+"/chat_conversations/"+id,{credentials:"include"});if(r2.ok){data=await r2.json();break;}last="HTTP "+r2.status;}catch(e){last=e.message;}}}
      if(!data)throw new Error("Couldn't load the conversation ("+last+").");
      return this.normalize(data);
    },
    normalize:function(data){
      var list=(data.chat_messages||[]).slice();
      list.sort(function(a,b){if(typeof a.index==="number"&&typeof b.index==="number")return a.index-b.index;return (Date.parse(a.created_at)||0)-(Date.parse(b.created_at)||0);});
      var msgs=list.map(function(m){var role=m.sender==="human"?"user":"assistant";var text="",images=0;
        if(Array.isArray(m.content)){m.content.forEach(function(b){if(b.type==="text"&&b.text)text+=(text?"\n":"")+b.text;else if(b.type==="image")images++;});}
        if(!text&&m.text)text=m.text;if(Array.isArray(m.files))images+=m.files.length;text=text.trim();
        return {role:role,text:text,images:images,faint:false,empty:!text&&!images,hidden:false,
          create_time:m.created_at?isoToEpoch(m.created_at):null,id:m.uuid,update_time:m.updated_at||null,model:m.model||data.model||null};});
      return {platform:"Claude",title:data.name||"Claude conversation",messages:msgs};
    }
  };

  var ADAPTERS=[chatgpt,claude];
  function pickAdapter(){for(var i=0;i<ADAPTERS.length;i++){if(ADAPTERS[i].match())return ADAPTERS[i];}return null;}

  // ===================================================================
  // OVERLAY SHELL
  // ===================================================================
  function overlay(){
    var old=document.getElementById("cgpt-ts-host");if(old)old.remove();
    var host=document.createElement("div");host.id="cgpt-ts-host";host.style.cssText="position:fixed;inset:0;z-index:2147483647;";
    document.documentElement.appendChild(host);
    var sh=host.attachShadow({mode:"open"});
    sh.innerHTML='<style>'+CSS+'</style><div class="scrim"><div class="card"><div id="inner"><div class="msgbox">Reading conversation...</div></div></div></div>';
    var scrim=sh.querySelector(".scrim");
    scrim.addEventListener("click",function(e){if(e.target===scrim)host.remove();});
    function onKey(e){if(e.key==="Escape"){host.remove();document.removeEventListener("keydown",onKey);}}
    document.addEventListener("keydown",onKey);
    return sh.getElementById("inner");
  }
  function fail(root,msg){root.innerHTML='<div class="msgbox">'+esc(msg)+'</div>';}

  var CSS=[
    ':host{all:initial;}*{box-sizing:border-box;font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;}',
    '.scrim{position:fixed;inset:0;background:rgba(20,22,26,.6);backdrop-filter:blur(2px);display:flex;justify-content:center;align-items:flex-start;overflow:auto;padding:30px 16px;}',
    '.card{background:#faf8f4;color:#16181d;max-width:760px;width:100%;border-radius:16px;box-shadow:0 18px 60px rgba(0,0,0,.45);overflow:hidden;}',
    '.pad{padding:16px 18px 12px;}',
    '.top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;}',
    '.plat{font-family:ui-monospace,Menlo,monospace;font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:#0d6b63;margin-bottom:3px;}',
    '.ttl{font-size:17px;font-weight:650;margin:0 0 7px;letter-spacing:-.01em;}',
    '.stats{display:flex;flex-wrap:wrap;gap:16px;}.st{display:flex;flex-direction:column;}',
    '.st .k{font-family:ui-monospace,Menlo,monospace;font-size:9.5px;text-transform:uppercase;letter-spacing:.05em;color:#a8a294;}',
    '.st .v{font-size:12.5px;font-weight:600;font-variant-numeric:tabular-nums;}',
    '.topbtns{display:flex;gap:7px;flex:none;}',
    '.ib{cursor:pointer;border:1px solid #e4e0d6;background:#fff;border-radius:8px;width:30px;height:30px;font-size:15px;line-height:1;color:#7d7766;}',
    '.ib:hover{border-color:#16181d;color:#16181d;}.ib.on{background:#16181d;color:#faf8f4;border-color:#16181d;}',
    '.tools{display:flex;gap:9px;align-items:center;margin-top:12px;flex-wrap:wrap;}',
    '.search{flex:1 1 180px;min-width:120px;padding:7px 11px;border:1px solid #e4e0d6;border-radius:9px;font-size:13px;background:#fff;color:#16181d;}',
    '.search:focus{outline:2px solid #0d6b63;outline-offset:1px;}',
    '.xp{font-family:ui-monospace,Menlo,monospace;font-size:9.5px;text-transform:uppercase;letter-spacing:.05em;color:#a8a294;}',
    '.xb{font-size:11.5px;font-weight:550;padding:5px 11px;border:1px solid #16181d;background:#fff;color:#16181d;border-radius:7px;cursor:pointer;}',
    '.xb:hover{background:#16181d;color:#faf8f4;}',
    // settings panel
    '.settings{border:1px solid #e4e0d6;background:#fff;border-radius:12px;padding:13px 14px;margin-top:12px;}',
    '.srow{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:11px;}.srow:last-child{margin-bottom:0;}',
    '.slbl{font-family:ui-monospace,Menlo,monospace;font-size:9.5px;text-transform:uppercase;letter-spacing:.05em;color:#a8a294;width:70px;flex:none;}',
    '.seg{display:inline-flex;border:1px solid #16181d;border-radius:8px;overflow:hidden;}',
    '.seg button{font-size:12px;padding:5px 11px;background:#fff;border:none;border-right:1px solid #e4e0d6;cursor:pointer;color:#16181d;}',
    '.seg button:last-child{border-right:none;}.seg button.on{background:#16181d;color:#faf8f4;}',
    '.swatch{width:28px;height:28px;border-radius:8px;border:2px solid transparent;cursor:pointer;box-shadow:inset 0 0 0 1px rgba(0,0,0,.12);}',
    '.swatch.on{border-color:#0d6b63;}',
    '.mini{font-size:11.5px;color:#0d6b63;background:#e7f1ef;border:1px solid #cfe4e0;border-radius:7px;padding:4px 9px;cursor:pointer;}',
    '.tg{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:#7d7766;cursor:pointer;}.tg input{accent-color:#0d6b63;}',
    // chat area
    '.chat{max-height:64vh;overflow:auto;padding:14px 14px 18px;}',
    '.chat::-webkit-scrollbar{width:8px;}.chat::-webkit-scrollbar-thumb{background:rgba(0,0,0,.18);border-radius:8px;}',
    '.chat.t-imessage{--ub:#2b7cff;--ut:#fff;--uc:rgba(255,255,255,.72);--bb:#e9e9eb;--bt:#16181d;--bc:#8a8a8e;}',
    '.chat.t-whatsapp{--ub:#d9fdd3;--ut:#111b21;--uc:#5b736b;--bb:#ffffff;--bt:#111b21;--bc:#8a9aa0;}',
    '.chat.t-graphite{--ub:#0b84ff;--ut:#fff;--uc:rgba(255,255,255,.72);--bb:#2c2c2e;--bt:#f2f2f7;--bc:#9a9aa0;}',
    '.row{display:flex;margin:2px 0;}.row.user{justify-content:flex-end;}.row.bot{justify-content:flex-start;}',
    '.bub{max-width:75%;padding:7px 11px 5px;border-radius:17px;position:relative;cursor:pointer;box-shadow:0 1px 1px rgba(0,0,0,.1);}',
    '.row.user .bub{background:var(--ub);color:var(--ut);border-bottom-right-radius:5px;}',
    '.row.bot .bub{background:var(--bb);color:var(--bt);border-bottom-left-radius:5px;}',
    '.txt{font-size:14px;white-space:pre-wrap;word-break:break-word;line-height:1.42;}',
    '.cap{font-size:10px;margin-top:3px;text-align:right;}.row.user .cap{color:var(--uc);}.row.bot .cap{color:var(--bc);}',
    '.meta{font-family:ui-monospace,Menlo,monospace;font-size:10px;margin-top:5px;padding-top:5px;border-top:1px solid rgba(127,127,127,.28);opacity:.85;word-break:break-all;}',
    '.chip{display:inline-flex;gap:5px;font-family:ui-monospace,Menlo,monospace;font-size:11px;opacity:.85;border:1px solid rgba(127,127,127,.3);border-radius:6px;padding:1px 6px;margin:0 4px 3px 0;}',
    '.sysrow{display:flex;justify-content:center;margin:8px 0;}',
    '.syspill{background:rgba(250,248,244,.94);color:#54656f;font-size:11px;font-style:italic;padding:4px 12px;border-radius:11px;box-shadow:0 1px 1px rgba(0,0,0,.1);max-width:82%;text-align:center;cursor:pointer;}',
    '.seprow{display:flex;justify-content:center;margin:13px 0 9px;}',
    '.seppill{background:rgba(250,248,244,.94);color:#54656f;font-size:11px;font-weight:600;padding:4px 13px;border-radius:11px;box-shadow:0 1px 1px rgba(0,0,0,.1);}',
    'mark{background:#ffe06b;color:inherit;border-radius:3px;padding:0 1px;}',
    // timeline view
    '.chat.timeline{background:#faf8f4 !important;}',
    '.rail{position:relative;padding-left:86px;}',
    '.rail::before{content:"";position:absolute;left:80px;top:4px;bottom:4px;width:1px;background:#d9d4c7;}',
    '.tl{position:relative;margin-bottom:20px;}',
    '.tl::before{content:"";position:absolute;left:-10px;top:5px;width:7px;height:7px;border-radius:50%;background:#0d6b63;border:2px solid #faf8f4;}',
    '.tl.user::before{background:#9a5b2e;}.tl.sys::before{background:#a8a294;}',
    '.tlt{position:absolute;left:-86px;width:68px;text-align:right;top:0;font-family:ui-monospace,Menlo,monospace;}',
    '.tlt .c{font-size:11px;font-weight:600;color:#16181d;}.tlt .d{font-size:9px;color:#a8a294;}.tlt .g{font-size:9px;color:#a8a294;margin-top:2px;}',
    '.tlw{font-family:ui-monospace,Menlo,monospace;font-size:10px;text-transform:uppercase;letter-spacing:.06em;font-weight:600;color:#0d6b63;}',
    '.tl.user .tlw{color:#9a5b2e;}.tl.sys .tlw{color:#a8a294;}',
    '.tlb{font-size:13.5px;white-space:pre-wrap;word-break:break-word;margin-top:2px;color:#16181d;}.tl.sys .tlb{color:#7d7766;font-style:italic;}',
    '.msgbox{text-align:center;padding:34px 20px;color:#7d7766;font-size:14px;line-height:1.6;}',
    '@media(max-width:560px){.rail{padding-left:0;}.rail::before{display:none;}.tlt{position:static;width:auto;text-align:left;display:flex;gap:8px;}.tl::before{display:none;}.bub{max-width:86%;}}'
  ].join("");

  // ===================================================================
  // RENDER
  // ===================================================================
  function render(root, conv, settings){
    var title=conv.title, platform=conv.platform;
    var prevT=null, model=null, times=[];
    var rows=conv.messages.map(function(m){
      var has=typeof m.create_time==="number";if(has)times.push(m.create_time);
      var gap=null;if(has&&prevT!=null)gap=Math.round((m.create_time-prevT)*10)/10;if(has)prevT=m.create_time;
      if(!model&&m.model)model=m.model;
      return {role:m.role,sys:(m.role==="system"||m.role==="tool"),hidden:!!m.hidden,empty:!!m.empty,
        text:m.text||"",images:m.images||0,faint:!!m.faint,has:has,epoch:has?m.create_time:null,
        iso:has?new Date(m.create_time*1000).toISOString():"",local:has?fmt(m.create_time).full:"",
        clock:has?fmt(m.create_time).clock:"",date:has?fmt(m.create_time).date:"",relv:has?rel(m.create_time):"",
        gap:gap,id:m.id,update_time:m.update_time||null,model:m.model||null};
    });
    times.sort(function(a,b){return a-b;});
    var hasHidden=rows.some(function(r){return r.hidden;});

    var st="";function stat(k,v){return'<div class="st"><span class="k">'+k+'</span><span class="v">'+v+'</span></div>';}
    st+=stat("Messages",rows.length);
    if(times.length){st+=stat("First",fmt(times[0]).date+" · "+fmt(times[0]).clock);st+=stat("Last",fmt(times[times.length-1]).date+" · "+fmt(times[times.length-1]).clock);var sp=times[times.length-1]-times[0];st+=stat("Span",sp<3600?Math.round(sp/60)+" min":(sp/3600).toFixed(1)+" hr");}
    if(model)st+=stat("Model",model);

    // wallpaper swatches
    var sw="";for(var key in WALLS){sw+='<div class="swatch wsw" data-w="'+key+'" title="'+WALLS[key].label+'" style="background:'+WALLS[key].sw+'"></div>';}

    root.innerHTML=
      '<div class="pad">'+
        '<div class="top"><div><div class="plat">'+esc(platform)+'</div><h2 class="ttl">'+esc(title)+'</h2><div class="stats">'+st+'</div></div>'+
        '<div class="topbtns"><button class="ib" id="gear" title="Appearance">⚙</button><button class="ib" id="x" title="Close">✕</button></div></div>'+
        '<div class="settings" id="settings" hidden>'+
          '<div class="srow"><span class="slbl">View</span><div class="seg" id="segView"><button data-v="bubbles">Bubbles</button><button data-v="timeline">Timeline</button></div></div>'+
          '<div class="srow"><span class="slbl">Theme</span><div class="seg" id="segTheme"><button data-t="imessage">iMessage</button><button data-t="whatsapp">WhatsApp</button><button data-t="graphite">Graphite</button></div></div>'+
          '<div class="srow"><span class="slbl">Wallpaper</span>'+sw+
            '<label class="mini">Color<input type="color" id="wcolor" style="opacity:0;width:0;height:0;position:absolute;"></label>'+
            '<label class="mini">Upload<input type="file" id="wfile" accept="image/*" hidden></label>'+
          '</div>'+
          '<div class="srow">'+(hasHidden?'<label class="tg"><input type="checkbox" id="h"> hidden &amp; system</label>':'')+'<label class="tg"><input type="checkbox" id="e"> raw epoch + IDs</label></div>'+
        '</div>'+
        '<div class="tools"><input class="search" id="search" placeholder="Search messages"><span class="xp">Export</span><button class="xb" id="csv">CSV</button><button class="xb" id="md">MD</button><button class="xb" id="json">JSON</button></div>'+
      '</div>'+
      '<div class="chat" id="chat"></div>';

    var chat=root.querySelector("#chat");
    var filter="";

    function applyLook(){
      chat.classList.remove("t-imessage","t-whatsapp","t-graphite");
      chat.classList.add("t-"+settings.theme);
      if(settings.view==="timeline"){chat.classList.add("timeline");chat.style.backgroundColor="";chat.style.backgroundImage="";}
      else{chat.classList.remove("timeline");applyWall(chat,settings.wall);}
      // reflect active states
      root.querySelectorAll("#segView button").forEach(function(b){b.classList.toggle("on",b.dataset.v===settings.view);});
      root.querySelectorAll("#segTheme button").forEach(function(b){b.classList.toggle("on",b.dataset.t===settings.theme);});
      root.querySelectorAll(".wsw").forEach(function(b){b.classList.toggle("on",settings.wall.kind==="preset"&&settings.wall.value===b.dataset.w);});
    }

    function visibleRows(){
      var q=filter.trim().toLowerCase();
      return rows.filter(function(r){
        if((r.hidden||r.sys)&&!settings.showHidden)return false;
        if(r.empty&&!settings.showHidden)return false;
        if(q&&(r.text||"").toLowerCase().indexOf(q)<0)return false;
        return true;
      });
    }

    function metaHtml(r){
      var s='<b>'+esc(r.local||"no time")+'</b>'+(r.gap!=null?'  ·  +'+r.gap+'s':'')+(r.model?'  ·  '+esc(r.model):'');
      if(settings.rawIds)s+='<br>id: '+esc(r.id)+(r.epoch?'  ·  '+r.epoch:'');
      return s;
    }

    function drawBubbles(){
      var rs=visibleRows();var html="";var lastDay=null;
      rs.forEach(function(r){
        if(r.has){var k=dayKey(r.epoch);if(k!==lastDay){lastDay=k;html+='<div class="seprow"><div class="seppill">'+esc(dayLabel(r.epoch))+'</div></div>';}}
        if(r.hidden||r.sys||r.empty){
          html+='<div class="sysrow"><div class="syspill" data-meta="1">'+(r.has?'<b>'+esc(r.clock)+'</b> · ':'')+hl(r.empty?"(no readable content)":r.text,filter)+'</div></div>';return;
        }
        var side=r.role==="user"?"user":"bot";
        var imgs="";if(r.images){for(var i=0;i<r.images;i++)imgs+='<span class="chip">📎 image</span>';imgs='<div>'+imgs+'</div>';}
        html+='<div class="row '+side+'"><div class="bub" data-meta="1">'+imgs+'<div class="txt">'+hl(r.text,filter)+'</div><div class="cap">'+(r.has?esc(r.clock):"")+'</div><div class="meta" hidden>'+metaHtml(r)+'</div></div></div>';
      });
      chat.innerHTML=html||'<div class="msgbox">No messages match.</div>';
      chat.scrollTop=chat.scrollHeight;
    }

    function drawTimeline(){
      var rs=visibleRows();var inner='<div class="rail">';
      rs.forEach(function(r){
        var rc=r.role==="assistant"?"":r.role==="user"?"user":"sys";
        var t=r.has?('<div class="tlt"><div class="c">'+esc(r.clock)+'</div><div class="d">'+esc(r.date)+'</div>'+(r.gap!=null?'<div class="g">+'+r.gap+'s</div>':'')+'</div>'):'<div class="tlt"><div class="d">no time</div></div>';
        var bd=hl(r.empty?"(no readable content)":r.text,filter);
        if(r.images){var c="";for(var i=0;i<r.images;i++)c+='<span class="chip">📎 image</span>';bd=c+(r.text?"<br>"+bd:"");}
        inner+='<div class="tl '+rc+'">'+t+'<div><span class="tlw">'+esc(r.role)+'</span><div class="tlb">'+bd+'</div></div></div>';
      });
      inner+='</div>';chat.innerHTML=rs.length?inner:'<div class="msgbox">No messages match.</div>';
    }

    function redraw(){if(settings.view==="timeline")drawTimeline();else drawBubbles();}

    // tap a bubble / pill to reveal its details
    chat.addEventListener("click",function(e){var b=e.target.closest("[data-meta]");if(!b)return;var m=b.querySelector(".meta");if(m){m.hidden=!m.hidden;}else{ // syspill: toggle a transient title
      }});

    // wire controls
    root.querySelector("#x").onclick=function(){var hh=document.getElementById("cgpt-ts-host");if(hh)hh.remove();};
    var gear=root.querySelector("#gear"),panel=root.querySelector("#settings");
    gear.onclick=function(){panel.hidden=!panel.hidden;gear.classList.toggle("on",!panel.hidden);};
    root.querySelector("#search").addEventListener("input",function(e){filter=e.target.value;redraw();});

    root.querySelectorAll("#segView button").forEach(function(b){b.onclick=function(){settings.view=b.dataset.v;saveSettings(settings);applyLook();redraw();};});
    root.querySelectorAll("#segTheme button").forEach(function(b){b.onclick=function(){settings.theme=b.dataset.t;saveSettings(settings);applyLook();};});
    root.querySelectorAll(".wsw").forEach(function(b){b.onclick=function(){settings.wall={kind:"preset",value:b.dataset.w};saveSettings(settings);if(settings.view!=="bubbles"){settings.view="bubbles";applyLook();redraw();}else{applyLook();}};});
    var wcolor=root.querySelector("#wcolor");
    wcolor.addEventListener("input",function(e){settings.wall={kind:"color",value:e.target.value};saveSettings(settings);if(settings.view!=="bubbles"){settings.view="bubbles";redraw();}applyLook();});
    var wfile=root.querySelector("#wfile");
    wfile.addEventListener("change",function(e){var f=e.target.files&&e.target.files[0];if(!f)return;if(f.size>2.6*1024*1024){alert("Please pick an image under ~2.5MB.");return;}var rd=new FileReader();rd.onload=function(){settings.wall={kind:"image",value:rd.result};saveSettings(settings);if(settings.view!=="bubbles"){settings.view="bubbles";redraw();}applyLook();};rd.readAsDataURL(f);});

    var hbox=root.querySelector("#h");if(hbox){hbox.checked=settings.showHidden;hbox.onchange=function(e){settings.showHidden=e.target.checked;saveSettings(settings);redraw();};}
    var ebox=root.querySelector("#e");ebox.checked=settings.rawIds;ebox.onchange=function(e){settings.rawIds=e.target.checked;saveSettings(settings);redraw();};

    // exporters (export what's visible)
    function toCSV(rs){var cols=["index","platform","timestamp_iso","timestamp_local","epoch","role","model","gap_since_prev_sec","images","text"];
      function cell(v){v=(v==null?"":String(v));return '"'+v.replace(/"/g,'""')+'"';}var out=[cols.join(",")];
      rs.forEach(function(r,i){out.push([i+1,platform,r.iso,r.local,(r.epoch==null?"":r.epoch),r.role,(r.model||""),(r.gap==null?"":r.gap),r.images,r.text].map(cell).join(","));});return out.join("\r\n");}
    function toMD(rs){var lines=["# "+title,""];var meta=platform+" · "+rs.length+" messages";if(times.length){var sp=times[times.length-1]-times[0];meta+=" · "+fmt(times[0]).date+" to "+fmt(times[times.length-1]).date+" · span "+(sp<3600?Math.round(sp/60)+" min":(sp/3600).toFixed(1)+" hr");}lines.push("_"+meta+(model?" · "+model:"")+"_","");
      rs.forEach(function(r){lines.push("### "+r.role+(r.has?"  ("+r.local+")":"")+(r.gap!=null?"  +"+r.gap+"s":""),"");if(r.images)lines.push("`["+r.images+" image"+(r.images>1?"s":"")+"]`","");if(r.text)lines.push(r.text,"");lines.push("---","");});return lines.join("\n");}
    function toJSON(rs){return JSON.stringify({platform:platform,title:title,exported_at:new Date().toISOString(),message_count:rs.length,messages:rs.map(function(r,i){return{index:i+1,role:r.role,model:r.model,create_time:r.epoch,timestamp:r.iso||null,gap_since_prev_sec:r.gap,images:r.images,hidden:r.hidden||r.sys,text:r.text};})},null,2);}
    var base=safeName(title);
    root.querySelector("#csv").onclick=function(){dl(base+"_timestamps.csv",toCSV(visibleRows()),"text/csv");};
    root.querySelector("#md").onclick=function(){dl(base+"_transcript.md",toMD(visibleRows()),"text/markdown");};
    root.querySelector("#json").onclick=function(){dl(base+"_messages.json",toJSON(visibleRows()),"application/json");};

    applyLook();redraw();
  }

  // ===================================================================
  // RUN
  // ===================================================================
  var root=overlay();
  (async function(){
    try{
      var adapter=pickAdapter();
      if(!adapter){fail(root,"This site isn't supported yet. Open a conversation on ChatGPT or Claude and try again.");return;}
      var settings=normSettings(await loadSettings());
      var conv=await adapter.load();
      if(!conv.messages.length){fail(root,"No messages found in this conversation.");return;}
      render(root,conv,settings);
    }catch(e){
      fail(root,(e&&e.message?e.message:"Something went wrong")+"\n\nThese tools read the site's own internal endpoints, which can change without notice. Refreshing and signing in again usually helps.");
    }
  })();
})();
