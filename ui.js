/* ui.js */
"use strict";
/* HUD, panels, joystick/buttons/keyboard, main loop. */
window.BS = window.BS || {};
BS.ui = (function(){
  var el={}, panelKind=null, panelNb=null, panelLoot=null, panelTub=null, toastT=null, running=false, lastT=0;
  var invSel=null; /* {side:"bag"|"cab", id} — tapped square slot */
  function $(id){ return document.getElementById(id); }
  function esc(s){ return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;"); }

  function toast(msg,ms){
    if(!el.toast) return;
    el.toast.textContent=msg; el.toast.classList.add("show");
    clearTimeout(toastT);
    toastT=setTimeout(function(){ el.toast.classList.remove("show"); },ms||3400);
  }
  /* Tap-through guard: the tap that opens a panel/journal/menu must
     never activate a control inside it. Inputs are ignored for
     350ms after opening, and game controls hide while it's open. */
  var frameCount=0, guardUntilFrame=0;
  function guarded(){ return frameCount<guardUntilFrame; }
  function armGuard(){ guardUntilFrame=frameCount+18; /* ~300ms of frames */ }
  function fade(on){ if(el.fade) el.fade.style.opacity=on?"1":"0"; }

  function refreshHUD(){
    var G=BS.G; if(!G) return;
    var p=G.player;
    el.fillHp.style.width=Math.max(0,p.hp)+"%";
    el.fillFood.style.width=p.hunger+"%";
    el.fillWater.style.width=p.thirst+"%";
    el.fillEnergy.style.width=p.energy+"%";
    el.fillDog.style.width=G.dog.hunger+"%";
    if(el.fillDogHp) el.fillDogHp.style.width=Math.max(0,G.dog.hp)+"%";
    if(el.injuryBar){
      el.injuryBar.classList.toggle("show",!!G.injured);
      if(G.injured){
        el.fillInjury.style.width=Math.round(G.injured.heal)+"%";
        el.injuryIcon.textContent=G.injured.treated?"🩹":"🩸";
        el.injuryPct.textContent=G.injured.treated
          ?Math.round(G.injured.heal)+"%":"Injured!";
      }
    }
    if(el.sickBar){
      el.sickBar.classList.toggle("show",!!G.sick);
      if(G.sick){ el.fillSick.style.width=Math.round(G.sick.recovery)+"%";
        el.sickPct.textContent=Math.round(G.sick.recovery)+"%"; }
    }
    if(el.sleepHint) el.sleepHint.hidden=!G.sleep;
    if(el.dangerHint){
      if(G.threat&&!G.over){
        el.dangerHint.textContent=G.threat.stage>=3?"🚨 Robber in your flat!"
          :G.threat.picking?"🚪 Something's at your door… 🔓 picking the lock "+Math.round((G.threat.frac||0)*100)+"%"
          :"🚪 Something's at your door…";
        el.dangerHint.classList.add("show");
      }else el.dangerHint.classList.remove("show");
    }
    var w=BS.WEATHER[G.weather];
    var homeBucket=BS.bucketAt(BS.HOME.floor,"L");
    var waterHud=G.carryBucket
      ? "🪣 carrying "+BS.fmtL(G.carryBucket.level)
      : "🪣"+BS.fmtL(homeBucket.placed?homeBucket.level:0)+"/"+homeBucket.cap+"L";
    el.clockbox.innerHTML="<b>"+BS.FLOOR_NAME[p.floor]+"</b> · Day "+G.day+" · "+BS.clockStr()+" "+(BS.isNight()?"🌙":"☀️")+
      "<div class='sub'>"+w.icon+" "+w.name+" · 🔋"+Math.round(G.power)+"% · 🎒"+G.bag.length+"/"+p.bagCap+"</div>"+
      "<div class='sub'>"+waterHud+" · 🛁"+BS.fmtL(G.tub)+" · reserves "+BS.fmtL(BS.reserveTotal())+"</div>";
    var ctx=(!G.over&&!G.paused)?BS.context():null;
    el.useLabel.textContent=G.sleep?"Sleeping…":G.climb?"Climbing…":G.search?"Searching…"
      :G.knock?"👂 Listening…":G.pry?"🪓 Chopping…"
      :G.bucketAnim?(G.bucketAnim.kind==="pour"?"Pouring…":G.bucketAnim.kind==="lift"?"Lifting bucket…":"Placing bucket…")
      :(ctx?ctx.label:"Use");
    el.btnUse.disabled=!!G.search||!!G.climb||!!G.bucketAnim||!!G.knock||!!G.pry;
    if(G.search||G.knock||G.pry){
      var prog=G.search?G.search.t/G.search.dur:G.knock?G.knock.t/G.knock.dur:G.pry.t/G.pry.dur;
      el.searchwrap.style.display="block";
      el.searchwrap.firstChild.textContent=G.knock?"👂 Listening at the door… "
        :G.pry?"🪓 Chopping the padlocked door… ":"Searching… ";
      el.searchfill.style.width=Math.min(100,prog*100)+"%";
    }else el.searchwrap.style.display="none";
    var inStairs=BS.inStairZone(p.floor,p.x)&&(BS.groupAt(p.floor,p.x)==="mid"||BS.groupAt(p.floor,p.x)==="park"||p.floor===BS.ROOF);
    if(el.floorStrip&&el._stripFloor!==p.floor){ el._stripFloor=p.floor;
      Array.prototype.forEach.call(el.floorStrip.children,function(sp,i){
        sp.className=(i===p.floor?"me":i===BS.HOME.floor?"home":i<2?"park":""); }); }
    el.stairBtns.classList.toggle("show",!!(inStairs&&!G.paused&&!G.over));
    el.btnStairUp.disabled=p.floor>=BS.ROOF||!!G.climb;
    el.btnStairDown.disabled=p.floor<=0||!!G.climb;
    el.btnLight.textContent=p.light==="flashlight"?"🔦 BEAM":"🔦 LIGHT";
    el.btnLight.classList.toggle("on",p.light!=="off");
    el.btnSneak.classList.toggle("on",BS.isSneaking());
    el.objective.textContent = G.ending&&G.ending.stage==="gohome" ? "💡 THE POWER IS BACK! Go home — watch the TV news 📺"
      : G.knock ? "👂 Listening… (move to step away)"
      : G.pry ? "🪓 Chopping… loud! (move to stop)"
      : G.injured&&!G.injured.treated ? "🩸 Injured! Wrap it with a 🩹 bandage (BAG) before it festers into fever"
      : G.sick ? "🤒 Fever — Recovery "+Math.round(G.sick.recovery)+"% · medicine + food + water + sleep"
      : G.bucketAnim&&G.bucketAnim.kind==="pour" ? "🪣 Pouring into the tub…"
      : G.carryBucket&&G.carryBucket.level>=0.05 ? "🪣 Carrying "+BS.fmtL(G.carryBucket.level)+" — USE a bathtub to pour (any flat = reserve)"
      : G.carryBucket ? "🪣 Empty bucket — place it on a balcony spot for rain"
      : G.sleep ? "😴 Sleeping… tap to wake early · Biscuit will bark if danger comes"
      : G.threat ? "🚪 Break-in! Barricade, hide, or fight — Biscuit is on it"
      : G.dog.state==="hide" ? "🐶 Biscuit is hiding under the bed, recovering 🐾"+Math.round(G.dog.hp)+"%"
      : G.dog.hp<40 ? "🐶 Biscuit is hurt 🐾"+Math.round(G.dog.hp)+"% — feed him / let him rest"
      : inStairs ? "⬆⬇ Stairs: tap ▲▼ or push joystick up/down"
      : G.dog.hunger<28 ? "🐶 Biscuit is hungry! Open BAG → 🐶 Feed Biscuit"
      : p.floor<2 ? "🚗 "+BS.FLOOR_NAME[p.floor]+" parking: search cars · 🔦 beam only points where you face"+(G.day>60?" · mutants lurk":"")
      : BS.isNight()
      ? (p.light==="off"?"🌙 Pitch dark: 🔦 LIGHT to see ahead, or 🤫 sneak — listen for footsteps"
                        :"🌙 Night: beam ahead, dark behind — Biscuit's growl ◀▶ = danger that side")
      : (G.weather==="rain" ? "🌧️ Rain fills every balcony bucket — lift, carry, pour into tubs"
        : G.weather==="sunny" ? "☀️ Sunny: balcony solar panel charging"
        : "Scavenge flats · stock food & water · befriend neighbours");
  }

  function openPanel(kind,html){
    if(el.panel&&el.panel.hidden) armGuard();
    panelKind=kind;
    if(kind!=="bag"&&kind!=="storage") invSel=null;
    if(kind!=="over"&&kind!=="ending"&&el.panel){ el.panel.classList.remove("death"); el.panel.classList.remove("ending"); }
    el.panelCard.innerHTML=html;
    el.panel.hidden=false;
    if(BS.G) BS.G.paused=true;
  }
  function closePanel(){
    panelKind=null; panelNb=null; panelLoot=null; panelDoorTalk=false; invSel=null;
    if(el.panel){ el.panel.classList.remove("death"); el.panel.classList.remove("ending"); }
    if(el.panelCard) el.panelCard.classList.remove("deathcard");
    el.panel.hidden=true;
    if(BS.G&&!BS.G.over) BS.G.paused=false;
  }
  function head(title){
    return "<div class='panelhead'><h2>"+title+"</h2>"+
      "<button class='xbtn' data-act='close' aria-label='Close'>✕</button></div>";
  }
  function itemRows(ids,act,actLabel){
    if(!ids.length) return "<p class='meta'>Nothing here.</p>";
    return ids.map(function(id){
      var it=BS.ITEMS[id];
      return "<div class='itemrow'><span class='itemicon'>"+it.icon+"</span>"+
        "<span class='nm'>"+esc(it.name)+"<small>"+esc(it.desc)+"</small></span>"+
        "<button class='sbtn' data-act='"+act+"' data-id='"+id+"'>"+actLabel+"</button></div>";
    }).join("");
  }
  function grouped(ids){
    var seen={},out=[];
    ids.forEach(function(id){ if(!seen[id]){seen[id]=0;out.push(id);} seen[id]++; });
    return out.map(function(id){ return {id:id,n:seen[id]}; });
  }
  var WEAPONS={axe:1,knife:1,bat:1,pipe:1};
  var FOODS={canned:1,snack:1,dogfood:1,veg:1};
  /* one square slot: big emoji, qty pill bottom-right, E badge if equipped */
  function slotHtml(side,g){
    var it=BS.ITEMS[g.id], p=BS.G.player;
    var eq=WEAPONS[g.id]&&p.weapon===g.id;
    var sel=invSel&&invSel.side===side&&invSel.id===g.id;
    return "<button class='slot"+(eq?" equipped":"")+(sel?" sel":"")+"' data-act='invsel' data-side='"+side+
      "' data-id='"+g.id+"' aria-label='"+esc(it.name)+" x"+g.n+"'>"+it.icon+
      (eq?"<span class='eq'>E</span>":"")+
      "<span class='qty'>×"+g.n+"</span></button>";
  }
  function slotGrid(side,groups,wide){
    var minSlots=wide?16:12, html=groups.map(function(g){ return slotHtml(side,g); }).join("");
    for(var i=groups.length;i<minSlots;i++) html+="<div class='slot empty'></div>";
    return "<div class='invgrid"+(wide?" wide":"")+"'>"+html+"</div>";
  }
  function useLabelFor(id){
    return (id==="canned"||id==="snack"||id==="veg")?"🍽️ Eat":id==="water"?"🥤 Drink":
      id==="medicine"?"💊 Take":id==="bandage"||id==="firstaid"?"🩹 Use":
      id==="torch"?"🔦 Equip upgrade":"✋ Use";
  }
  /* tap-a-slot popup menu (bottom sheet inside the panel) */
  function itemMenu(inStorage){
    if(!invSel) return "<p class='meta' style='text-align:center;margin-top:10px'>Tap an item slot for Store / Take / Use / Equip.</p>";
    var G=BS.G,p=G.player,id=invSel.id,it=BS.ITEMS[id];
    var n=invSel.side==="bag"?BS.bagCount(id):BS.storageCount(id);
    if(!it||n<=0){ invSel=null; return ""; }
    var full=BS.bagFull(), btns="";
    function btn(act,label,dis,cls){
      return "<button class='sbtn"+(cls?" "+cls:"")+"' data-act='"+act+"' data-id='"+id+"'"+
        (dis?" disabled":"")+">"+label+"</button>";
    }
    if(invSel.side==="bag"){
      if(inStorage) btns+=btn("store","🗄️ Store"+(n>1?" 1":""))+(n>1?btn("storeall","Store all ×"+n):"");
      if(WEAPONS[id]) btns+=p.weapon===id?btn("unequip","✋ Unequip"):btn("useitem","⚔️ Equip");
      else if(id!=="dogfood") btns+=btn("useitem",useLabelFor(id));
      if(FOODS[id]) btns+=btn("feeddog","🐶 Feed Biscuit",false,"feed");
      btns+=btn("dropitem","⬇️ Drop");
    }else{ /* cabinet: Take / Take+Equip / Use straight from the cabinet */
      btns+=btn("take",full?"🎒 Bag full":"🎒 Take"+(n>1?" 1":""),full);
      if(n>1) btns+=btn("takeall",full?"🎒 Bag full":"Take all",full);
      if(WEAPONS[id]) btns+=p.weapon===id?btn("unequip","✋ Unequip")
        :btn("cabequip",full?"🎒 Bag full":"⚔️ Take & Equip",full);
      else if(id!=="dogfood") btns+=btn("cabuse",useLabelFor(id));
    }
    return "<div class='itemmenu'><div class='imhead'><span class='imicon'>"+it.icon+"</span>"+
      "<span class='imname'>"+esc(it.name)+" ×"+n+
      (WEAPONS[id]&&p.weapon===id?" · Equipped ✓":"")+
      "<small>"+esc(it.desc)+"</small></span>"+
      "<button class='xbtn' data-act='invclose' aria-label='Close item menu'>✕</button></div>"+
      "<div class='imbtns'>"+btns+"</div></div>";
  }

  function openBag(){
    var G=BS.G,p=G.player;
    var torchRow=
      "<div class='itemrow'><span class='itemicon'>🔦</span><span class='nm'>"+
      (p.flashlightUpgrade?"Bright flashlight":"Flashlight")+
      "<small>Cone beam where you face · joystick up/down tilts it · 🔋"+Math.round(G.power)+"%"+
      (G.power<28?" ⚠️ dying — narrow + flickering":"")+"</small></span>"+
      "<button class='sbtn' data-act='setlight' data-id='flashlight'>"+(p.light==="flashlight"?"On ✓":"Turn on")+"</button>"+
      "<button class='sbtn' data-act='setlight' data-id='off'>"+(p.light==="off"?"Off ✓":"Turn off")+"</button></div>";
    var bucketRow=G.carryBucket
      ? "<div class='itemrow'><span class='itemicon'>🪣</span><span class='nm'>Bucket in both hands<small>"+
        BS.fmtL(G.carryBucket.level)+" · slower · no HIT/search · USE a tub to pour, a balcony to place</small></span>"+
        "<button class='sbtn' data-act='setdownbucket'>Set down here</button></div>"
      : "";
    openPanel("bag",head("🎒 Backpack "+G.bag.length+"/"+p.bagCap)+
      "<p class='meta'>Weapon: <b>"+(p.weapon==="fist"?"Fists 👊 dmg 8":BS.ITEMS[p.weapon].icon+" "+BS.ITEMS[p.weapon].name+" · dmg "+BS.WEAPON_DMG[p.weapon]+(p.weapon==="axe"?" · slow, DEVASTATING":""))+"</b> · "+
      "❤️"+Math.round(p.hp)+" 🍗"+Math.round(p.hunger)+" 💧"+Math.round(p.thirst)+" ⚡"+Math.round(p.energy)+
      (G.sick?"<br>🤒 <b>Fever — Recovery "+Math.round(G.sick.recovery)+"%</b> · ⚡ caps at 50 · medicine (1 dose/12h) + food + water + sleep":"")+
      (G.injured?(G.injured.treated?"<br>🩹 <b>Wound healing "+Math.round(G.injured.heal)+"%</b> — sleep speeds it up"
                                   :"<br>🩸 <b>Injured — untreated!</b> Use a 🩹 bandage, or it may fester into fever"):"")+
      " · 🐶 Biscuit — hunger "+Math.round(G.dog.hunger)+" ♥"+Math.round(G.dog.happy)+
      " · 🐾 HP "+Math.round(G.dog.hp)+"%"+(G.dog.state==="hide"?" (hiding under the bed)":"")+"<br>🛁 Home tub <b>"+BS.fmtL(G.tub)+"</b> · reserves <b>"+BS.fmtL(BS.reserveTotal())+"</b></p>"+
      bucketRow+torchRow+
      slotGrid("bag",grouped(G.bag),true)+itemMenu(false));
  }
  function openStorage(){
    var G=BS.G,p=G.player;
    var cabGroups=Object.keys(G.storage).filter(function(id){return G.storage[id]>0;})
      .map(function(id){ return {id:id,n:G.storage[id]}; });
    var cabTotal=cabGroups.reduce(function(a,g){return a+g.n;},0);
    openPanel("storage",head("🗄️ Home cabinet")+
      "<p class='meta'>🔋 power <b>"+Math.round(G.power)+"%</b> · 🪣 balcony bucket <b>"+
      BS.fmtL(BS.bucketAt(BS.HOME.floor,"L").level)+"/"+BS.bucketAt(BS.HOME.floor,"L").cap+"L</b> · 🛁 home tub <b>"+
      BS.fmtL(G.tub)+"/"+BS.TUB_CAP+"L</b> · reserves <b>"+BS.fmtL(BS.reserveTotal())+"</b> · 🔩 barricade <b>"+G.barricade+"/3</b></p>"+
      "<div class='invwrap'>"+
      "<div class='invside'><div class='invhead'>🎒 Your bag<small>"+G.bag.length+"/"+p.bagCap+" items</small></div>"+
        slotGrid("bag",grouped(G.bag),false)+"</div>"+
      "<div class='invside'><div class='invhead'>🗄️ Cabinet<small>"+cabTotal+" stored</small></div>"+
        slotGrid("cab",cabGroups,false)+"</div>"+
      "</div>"+itemMenu(true));
  }
  var panelDoorTalk=false, panelDoor=null;
  function openDialogue(nb,throughDoor){
    panelNb=nb; panelDoorTalk=!!throughDoor;
    var line=nb.lines[Math.min(nb.talkIdx,nb.lines.length-1)];
    if(nb.friend>=3) line=nb.lines[nb.lines.length-1];
    if(nb.weak) line="I… I haven't eaten properly. My stock is empty and there's nothing left to find. Please — any food or water?";
    else if(nb.state!=="home") line="Caught me mid-scavenge! My stock was low, so out I go. Everyone has to eat.";
    else if(nb.stockFood<=1) line="Stock's nearly empty. I'll have to scavenge the empty flats again soon.";
    var hearts="♥".repeat(nb.friend)+"♡".repeat(5-nb.friend);
    var hate=nb.hateUntil&&BS.G.day<nb.hateUntil;
    if(hate) line="I know what you did. Don't come near my door. (Trust: zero. Maybe in a couple of weeks… maybe.)";
    else if(panelDoorTalk) line="Who is it? …Oh, it's you. I'm not opening up — not yet. We can talk through the door. Gift me something nice, or help me when robbers come, and we'll see.";
    var canGiftFood=BS.bagCount("canned")>0||BS.bagCount("snack")>0||BS.bagCount("veg")>0;
    var canGiftWater=BS.bagCount("water")>0;
    var extra="";
    if(nb.friend>=2) extra+="<button class='bigbtn alt' data-act='trade' "+((BS.bagCount("scrap")>0&&nb.stockFood>1)?"":"disabled")+">Trade ⚙️ scrap → 🥫 canned food (from their stock)</button>";
    if(nb.friend>=3) extra+="<button class='bigbtn alt' data-act='share' "+(nb.stockFood>2?"":"disabled")+">Ask "+nb.name+" to share food 🍞</button>";
    if(nb.id==="ben"&&nb.friend>=2) extra+="<button class='bigbtn alt' data-act='heal'>Ask Ben to patch you up ❤️</button>";
    if(nb.hp<70&&BS.bagCount("bandage")>0) extra+="<button class='bigbtn alt' data-act='giftbandage'>🎁 Gift a bandage 🩹 ("+nb.name+" is hurt)</button>";
    if(nb.friend<3&&!hate) extra+="<p class='meta'>Build trust: gift food/water/vegetables (+1♥), stop robbers at their door (+2♥). 2♥ = trade"+(nb.id==="ben"?" & healing":"")+", 3♥ = welcomed in + help when you're sick.</p>";
    openPanel("talk",head(nb.name+" <span class='hearts'>"+hearts+"</span>")+
      "<p class='meta'>Trust ♥"+nb.friend+"/5 · "+esc(BS.trustLabel(nb))+
      (panelDoorTalk?" · 🚪 talking through the closed door":"")+"<br>"+esc(BS.neighbourStatus(nb))+"</p>"+
      "<p style='font-size:16px;line-height:1.5'>“"+esc(line)+"”</p>"+extra+
      "<button class='bigbtn alt' data-act='giftfood' "+(canGiftFood?"":"disabled")+">🎁 Gift food</button>"+
      "<button class='bigbtn alt' data-act='giftwater' "+(canGiftWater?"":"disabled")+">🎁 Gift water</button>"+
      "<button class='bigbtn' data-act='close'>Bye 👋</button>");
  }
  function openLoot(src){
    panelLoot=src;
    var G=BS.G,p=G.player,full=BS.bagFull();
    var title,rows="",left=0;
    if(src.kind==="owner"){
      var n=BS.neighbourById(src.c.owner);
      title=src.c.icon+" "+esc(src.c.name);
      left=n?(n.stockFood+n.stockWater):0;
      if(n&&n.stockFood>0) rows+=lootRow("canned",n.stockFood,full);
      if(n&&n.stockWater>0) rows+=lootRow("water",n.stockWater,full);
      if(!rows) rows="<p class='meta'>Empty — no stock left.</p>";
    }else{
      var o=src.kind==="car"?src.car:src.c;
      title=src.kind==="car"?"🚗 Car boot":(o.icon+" "+esc(o.name));
      left=BS.remainingOf(o).length;
      rows=grouped(BS.remainingOf(o)).map(function(g){ return lootRow(g.id,g.n,full); }).join("")
        ||"<p class='meta'>Empty.</p>";
    }
    openPanel("loot",head(title)+
      "<p class='meta'>🎒 Bag "+G.bag.length+"/"+p.bagCap+
      (full?" — <b>full!</b> Left here — come back later, it stays."
           :" · take what fits, the rest stays here.")+"</p>"+rows+
      (left?"<button class='bigbtn' data-act='lootall' "+(full?"disabled":"")+">Take all"+(full?" (bag full)":"")+"</button>":"")+
      "<button class='bigbtn alt' data-act='close'>"+(left?"Leave it here":"Done")+"</button>");
  }
  function lootRow(id,n,full){
    var it=BS.ITEMS[id];
    return "<div class='itemrow'><span class='itemicon'>"+it.icon+"</span>"+
      "<span class='nm'>"+esc(it.name)+(n>1?" ×"+n:"")+"<small>"+esc(it.desc)+"</small></span>"+
      "<button class='sbtn' data-act='loottake' data-id='"+id+"' "+(full?"disabled":"")+">Take</button></div>";
  }
  function openBreakIn(door,nb){
    panelDoor=door; panelNb=nb;
    var locked=door.locked;
    openPanel("breakin",head("🚪 "+(nb?nb.name:"They")+" is out…")+
      "<p class='meta'>Silence behind the door. "+(nb?nb.name:"Your neighbour")+" is out scavenging."+
      (locked?" The door is <b>locked</b> — chopping it with an axe will splinter the frame.":" The door is unlocked.")+
      "<br><br>Breaking in means food, water, medicine… but if "+(nb?nb.name:"they")+" returns while you're inside, or notices missing things later, <b>trust drops to zero and they will hate you</b>.</p>"+
      "<button class='bigbtn' data-act='breakin'>"+(locked?"🪓 Chop it open with the axe (loud, damaging)":"🚪 Slip inside (break in)")+"</button>"+
      "<button class='bigbtn alt' data-act='close'>Walk away — not worth it</button>");
  }
  function openEnterAnyway(door,enemy){
    panelDoor=door;
    openPanel("enteranyway",head("🐾 Something's inside…")+
      "<p class='meta'>Scratching. Breathing. Biscuit's hackles are up — a <b>"+enemy.kind+"</b> is in Flat "+
      BS.flatLabel(door.floor,door.side)+". The door is unlocked now. Your call, survivor.</p>"+
      "<button class='bigbtn' data-act='enteranyway'>🚪 Open it anyway (weapon ready!)</button>"+
      "<button class='bigbtn alt' data-act='close'>Back away quietly</button>");
  }
  function openTVNews(){
    var G=BS.G;
    G.ending={stage:"tv",t:0};
    BS.audio.ding();
    openPanel("tvnews",head("📺 The TV flickers on…")+
      "<div class='tvnews'><span class='breaking'>BREAKING NEWS</span>"+
      "<p>“…and after <b>"+G.day+" days</b> of darkness, power is returning to the grid tonight.”</p>"+
      "<p>“Officials confirm the worldwide blackout was caused by an extreme <b>solar wind — a geomagnetic storm</b> — that overwhelmed and damaged power grids across the planet. Crews have finally repaired the network, substation by substation.”</p>"+
      "<p>“To everyone who held on in the dark: welcome back to the light.”</p></div>"+
      "<p class='meta'>Biscuit barks at the newsreader. Somewhere above, someone is cheering. Someone else is already running a bath.</p>"+
      "<button class='bigbtn' data-act='ending'>…</button>");
  }
  function openEnding(){
    var G=BS.G;
    el.panel.classList.add("ending");
    var friends=G.neighbours.filter(function(n){return n.friend>=3;}).length;
    openPanel("ending",
      "<div class='deathcard'>"+
      "<div class='deathdog' style='filter:none;opacity:1'>🐶🎉</div>"+
      "<div class='yousurvived'>YOU SURVIVED</div>"+
      "<p class='deathmeta'>"+G.day+" days in the dark. You and Biscuit, together.<br>"+
      "Neighbours befriended: <b>"+friends+"/3</b> · Robbers stopped: <b>"+(G.stats.robbersStopped||0)+"</b><br>"+
      "Fevers survived: <b>"+(G.stats.illnesses||0)+"</b> · Farm harvests: <b>"+(G.stats.harvests||0)+"</b><br>"+
      "Water reserves: <b>"+BS.fmtL(BS.reserveTotal())+"</b> · Loot found: "+G.stats.loot+" · Enemies beaten: "+G.stats.kills+"</p>"+
      "<button class='bigbtn' data-act='keepplaying'>💡 Keep playing (power stays on)</button>"+
      "<button class='bigbtn alt' data-act='journal'>📓 Read Journal</button>"+
      "<button class='bigbtn alt' data-act='menu'>Title</button>"+
      "<button class='bigbtn alt' data-act='newgame'>🔦 New Game</button></div>");
    el.panelCard.classList.add("deathcard");
  }
  function openStairs(){
    var G=BS.G;
    openPanel("stairs",head("⬆⬇ Stairs — "+BS.FLOOR_NAME[G.player.floor])+
      "<p class='meta'>Central staircase. (Tip: the ▲▼ buttons and joystick ↑/↓ work too.)</p>"+
      (G.player.floor<BS.ROOF?"<button class='bigbtn' data-act='stairup'>▲ Up to "+BS.FLOOR_NAME[G.player.floor+1]+"</button>":"")+
      (G.player.floor>0?"<button class='bigbtn alt' data-act='stairdown'>▼ Down to "+BS.FLOOR_NAME[G.player.floor-1]+"</button>":"")+
      "<button class='bigbtn alt' data-act='close'>Stay here</button>");
  }
  var sleepKind="home";
  function openSleep(kind){
    var G=BS.G; sleepKind=kind||"home";
    var poor=sleepKind==="mattress";
    openPanel("sleep",head(poor?"🛏️ Nap on the mattress?":"🛏️ Sleep?")+
      "<p class='meta'>Day "+G.day+", "+BS.clockStr()+". "+
      (poor?"A bare mattress in an empty flat — poor sleep (⚡ max ~82), stiff back, and no locked door of your own. Biscuit will curl up beside you and bark if danger comes."
           :"You'll lie in bed and watch the hours pass, Biscuit curled up beside you. Sleeping restores ⚡ energy"+
            (BS.isNight()?" and wakes you at 07:00. Close your door first — robbers love sleepers!":" (a 4-hour nap).")+
            " Tap anytime to wake early. If something rattles the door, Biscuit's barking wakes you.")+"</p>"+
      "<button class='bigbtn' data-act='sleep'>"+(poor?"Nap 😴":"Sleep 😴")+"</button>"+
      "<button class='bigbtn alt' data-act='close'>Not yet</button>");
  }
  function showWakeSummary(summary,frac,reason){
    openPanel("wake",head(reason==="tap"?"🌅 You wake early":"🌅 Morning")+
      "<p class='meta' style='font-size:15.5px'>"+esc(summary)+"</p>"+
      (frac<0.98?"<p class='meta'>You slept about "+Math.round(frac*100)+"% of the night — energy only partly restored.</p>":"")+
      "<button class='bigbtn' data-act='close'>Get up 🔦</button>");
  }
  function openTub(f,side){
    var G=BS.G;
    f=(f==null?BS.HOME.floor:f); side=side||"L";
    panelTub={floor:f,side:side};
    var litres=BS.getTub(f,side), occ=BS.flatOccupant(f,side);
    var bk=BS.bucketAt(f,side);
    var whose=BS.flatDisplayName(f,side);
    openPanel("tub",head("🛁 "+whose+" tub "+BS.fmtL(litres)+"/"+BS.TUB_CAP+"L")+
      "<p class='meta'>"+(f===BS.HOME.floor&&side==="L"
        ? "Your rain-water storage. Home tub <b>"+BS.fmtL(G.tub)+"</b> · reserves in other flats <b>"+BS.fmtL(BS.reserveTotal())+"</b>."
        : occ&&occ!=="you" ? "Their water — taking it costs friendship. Fill it from their balcony bucket to help them."
        : "Emergency reserve. Pour balcony buckets in here, come back for it later. Reserves total <b>"+BS.fmtL(BS.reserveTotal())+"</b>.")+
      "<br>🪣 This flat's balcony bucket: <b>"+(bk.placed?BS.fmtL(bk.level)+"/"+bk.cap+"L":"not placed")+"</b>"+
      (G.weather==="rain"&&bk.placed?" (filling now 🌧️)":"")+
      (G.carryBucket?"<br>🪣 In your hands: <b>"+BS.fmtL(G.carryBucket.level)+"</b>":"")+"</p>"+
      (G.carryBucket&&G.carryBucket.level>=0.05
        ? "<button class='bigbtn' data-act='tubpour'>🪣 Pour bucket ("+BS.fmtL(G.carryBucket.level)+") into this tub</button>"
        : "<p class='meta'>To add water: lift the balcony bucket, carry it here, USE the tub to pour.</p>")+
      "<button class='bigbtn alt' data-act='tubfill'>💧 Fill a bottle (10L)</button>"+
      "<button class='bigbtn alt' data-act='tubdrink'>🥤 Drink rain water (2L, +25 thirst)</button>"+
      (!(occ&&occ!=="you")?"<button class='bigbtn alt' data-act='tubbath'>🫧 Take a bath (needs 12L, +25⚡ +10❤️)</button>":"")+
      "<button class='bigbtn alt' data-act='close'>Done</button>");
  }
  function floorFlash(txt){
    if(!el.floorFlash) return;
    el.floorFlash.textContent=txt;
    el.floorFlash.classList.add("show");
    clearTimeout(el._ffT);
    el._ffT=setTimeout(function(){ el.floorFlash.classList.remove("show"); },900);
  }
  function showGameOver(){
    var G=BS.G, best=BS.bestDays();
    document.body.classList.add("dead"); /* world desaturates behind the letters */
    el.panel.classList.add("death");
    openPanel("over",
      "<div class='deathcard'>"+
      "<div class='deathdog'>🐶</div>"+
      "<div class='youdied'>YOU DIED</div>"+
      "<p class='deathmeta'>"+esc(G.deathCause||"The blackout claimed another one.")+"<br>"+
      "Survived <b>"+G.day+" day"+(G.day>1?"s":"")+"</b>"+
      (best>0?" · Best: <b>"+best+" day"+(best>1?"s":"")+"</b>":"")+"<br>"+
      "Loot found: "+G.stats.loot+" · Enemies beaten: "+G.stats.kills+"</p>"+
      "<button class='bigbtn' data-act='newgame'>🔦 Try Again</button>"+
      "<button class='bigbtn alt' data-act='journal'>📓 Read Journal</button>"+
      "<button class='bigbtn alt' data-act='menu'>Title</button></div>");
    el.panelCard.classList.add("deathcard");
  }
  function refreshPanels(){
    if(panelKind==="bag") openBag();
    else if(panelKind==="storage") openStorage();
    else if(panelKind==="talk"&&panelNb) openDialogue(panelNb);
    else if(panelKind==="tub") openTub(panelTub?panelTub.floor:null,panelTub?panelTub.side:null);
    else if(panelKind==="loot"&&panelLoot) openLoot(panelLoot);
  }

  function panelAction(act,id,side){
    if(guarded()) return; /* opening tap can never press a panel button */
    var G=BS.G;
    if(act==="close") closePanel();
    else if(act==="invsel"){
      invSel=(invSel&&invSel.side===side&&invSel.id===id)?null:{side:side,id:id};
      BS.audio.zip(); refreshPanels();
    }
    else if(act==="invclose"){ invSel=null; refreshPanels(); }
    else if(act==="unequip"){
      G.player.weapon="fist"; toast("✋ Unequipped — fists 👊 dmg 8. (The axe still chops doors from your bag.)");
      BS.save(); refreshPanels();
    }
    else if(act==="storeall"){
      var moved=0;
      while(BS.removeFromBag(id)){ G.storage[id]=(G.storage[id]||0)+1; moved++; }
      if(moved){ BS.audio.pickup(); toast("🗄️ Stored "+BS.ITEMS[id].icon+" ×"+moved+" in the cabinet."); }
      BS.save(); refreshPanels();
    }
    else if(act==="takeall"){
      var took=0;
      while((G.storage[id]||0)>0&&BS.addToBag(id)){ G.storage[id]--; took++; }
      if(took){ BS.audio.pickup(); toast("🎒 Took "+BS.ITEMS[id].icon+" ×"+took+" ("+G.bag.length+"/"+G.player.bagCap+")"); }
      else toast("🎒 Bag full!");
      BS.save(); refreshPanels();
    }
    else if(act==="cabequip"){ /* cabinet weapon: take it and equip in one tap */
      if(BS.bagFull()){ toast("🎒 Bag full — make room first."); }
      else if((G.storage[id]||0)>0){ G.storage[id]--; BS.addToBag(id); BS.useItem(id); }
      BS.save(); refreshPanels();
    }
    else if(act==="cabuse"){ /* use straight from the cabinet; if the item
       is not consumed (e.g. HP already full) it goes back, nothing lost */
      if((G.storage[id]||0)>0){
        G.storage[id]--; G.bag.push(id); /* bypass cap: it leaves again below */
        var before=BS.bagCount(id);
        BS.useItem(id);
        if(BS.bagCount(id)>=before&&BS.removeFromBag(id)) G.storage[id]++;
      }
      BS.save(); refreshPanels();
    }
    else if(act==="useitem"){ BS.useItem(id); }
    else if(act==="feeddog"){ BS.feedDog(id); }
    else if(act==="setlight"){
      if(id!=="off"&&G.power<=0) toast("🔋 No power! Sunny day or a battery first.");
      else { G.player.light=id; BS.audio.click(id==="flashlight");
        toast(id==="off"?"🌑 Flashlight off — sneaky… and blind. Listen."
                        :"🔦 Flashlight on — beam points where you face"); }
      refreshPanels();
    }
    else if(act==="stairup"){ closePanel(); BS.changeFloor(1); }
    else if(act==="stairdown"){ closePanel(); BS.changeFloor(-1); }
    else if(act==="dropitem"){ BS.dropItem(id); }
    else if(act==="torch"){ BS.toggleLight(); refreshPanels(); }
    else if(act==="take"){
      if(BS.addToBag(id)){ G.storage[id]--; BS.audio.pickup(); }
      else toast("🎒 Backpack full!");
      BS.save(); refreshPanels();
    }
    else if(act==="store"){
      if(BS.removeFromBag(id)){ G.storage[id]=(G.storage[id]||0)+1; BS.audio.pickup(); }
      BS.save(); refreshPanels();
    }
    else if(act==="loottake"||act==="lootall"){
      BS.audio.zip();
      var src=panelLoot; if(!src) return;
      if(src.kind==="owner"){
        var n=BS.neighbourById(src.c.owner); if(!n) return;
        if(BS.bagFull()){ toast("🎒 Bag full — left with "+n.name+"."); refreshPanels(); return; }
        var took=[];
        function takeStock(sid){
          if(BS.bagFull()) return false;
          if(sid==="water"){ if(n.stockWater<=0) return false; n.stockWater--; }
          else { if(n.stockFood<=0) return false; n.stockFood--; }
          BS.addToBag(sid); G.stats.loot++; BS.logLoot(sid); took.push(sid); return true;
        }
        if(act==="loottake") takeStock(id);
        else { while(takeStock("canned")){} while(takeStock("water")){} }
        BS.audio.pickup();
        toast("Took "+BS.lootSummary(took)+" from "+n.name+"'s stock ("+n.stockFood+"🍞 "+n.stockWater+"💧 left)"+
          (BS.bagFull()&&(n.stockFood+n.stockWater)>0?" · 🎒 full, rest stays":""));
      }else{
        var o=src.kind==="car"?src.car:src.c;
        if(BS.bagFull()){ toast("🎒 Bag full — left here. Come back later!"); refreshPanels(); return; }
        var got=act==="loottake"?(BS.takeRemaining(o,id)?[id]:[]):BS.takeAllRemaining(o);
        var leftN=BS.remainingOf(o).length;
        toast(got.length?("Took "+BS.lootSummary(got)+" 🎒"+G.bag.length+"/"+G.player.bagCap+
          (leftN?" · "+leftN+" left here":" · empty now")):"Nothing taken.");
      }
      BS.save(); refreshPanels();
    }
    else if(act==="breakin"){
      var bd=panelDoor,nbB=panelNb; closePanel();
      if(bd){
        if(bd.locked) BS.startPry(bd);
        else{ bd.open=true; bd.checked=true; BS.audio.creak();
          BS.beginTrespass(nbB,false);
          toast("🚪 You slip into "+(nbB?nbB.name+"'s":"their")+" flat. Heart pounding. Don't get caught…",4800); }
      }
    }
    else if(act==="enteranyway"){
      var ed=panelDoor; closePanel();
      if(ed){ ed.open=true; BS.audio.creak(); toast("🚪 You open it… weapon ready!"); }
    }
    else if(act==="ending"){ openEnding(); }
    else if(act==="keepplaying"){
      G.completed=true; G.keepPlaying=true; G.ending=null;
      el.panel.classList.remove("ending");
      BS.finaliseJournalDay();
      closePanel(); BS.save();
      toast("💡 Sandbox: power stays on, robbers stay away. Grow the farm, fill the tank, live a little. You earned it.",6200);
    }
    else if(act==="sleep"){ closePanel(); BS.sleep(sleepKind); }
    else if(act==="setdownbucket"){ closePanel(); BS.setDownBucket(); }
    else if(act==="tubpour"){ var pt=panelTub; closePanel(); if(pt) BS.startPourBucket(pt.floor,pt.side); }
    else if(act==="tubfill"){ BS.tubFillBottle(panelTub?panelTub.floor:null,panelTub?panelTub.side:null); }
    else if(act==="tubdrink"){ BS.tubDrink(panelTub?panelTub.floor:null,panelTub?panelTub.side:null); }
    else if(act==="tubbath"){ BS.tubBath(panelTub?panelTub.floor:null,panelTub?panelTub.side:null); }
    else if(act==="newgame"){ closePanel(); startGame(false); }
    else if(act==="journal"){ openJournalArchive(); }
    else if(act==="menu"){ closePanel(); showMenu(true); }
    else if(act==="giftfood"||act==="giftwater"){
      var nb=panelNb; if(!nb) return;
      var giftId=act==="giftwater"?"water":(BS.bagCount("veg")>0?"veg":(BS.bagCount("canned")>0?"canned":"snack"));
      if(!BS.removeFromBag(giftId)){ toast("Nothing to gift."); return; }
      var trustBefore=nb.friend;
      nb.friend=Math.min(5,nb.friend+1); nb.talkIdx++; BS.logName("gifts",nb.name);
      G.stats.gifts=(G.stats.gifts||0)+1;
      if(nb.hateUntil&&G.day<nb.hateUntil&&nb.friend>=2) nb.hateUntil=0;
      if(giftId==="water"){ if(nb.thirst<55) nb.thirst=Math.min(100,nb.thirst+55); else nb.stockWater++; }
      else { if(nb.hunger<55) nb.hunger=Math.min(100,nb.hunger+50); else nb.stockFood++; }
      nb.weak=nb.hunger<22||nb.thirst<22;
      BS.audio.good();
      toast("🎁 "+nb.name+" is touched! Trust "+trustBefore+"♥ → "+nb.friend+"♥ ("+BS.trustLabel(nb)+") · their stock 🍞"+nb.stockFood+" 💧"+nb.stockWater,4600);
      BS.save(); refreshPanels();
    }
    else if(act==="trade"){
      var nb=panelNb; if(!nb) return;
      if(BS.bagFull()){ toast("🎒 Bag full — trade not done. Your scrap stays with you."); }
      else if(nb.stockFood<=1){ toast(panelNb.name+": \"Sorry, that's my last food.\""); }
      else if(BS.removeFromBag("scrap")){
        nb.stockFood--; BS.addToBag("canned"); BS.logLoot("canned"); BS.logName("trades",nb.name);
        BS.audio.pickup(); toast("🤝 Traded scrap for canned food from "+nb.name+"'s stock!");
      }
      BS.save(); refreshPanels();
    }
    else if(act==="share"){
      var nb=panelNb; if(!nb) return;
      if(BS.bagFull()){ toast("🎒 Bag full — "+nb.name+" keeps it for you. Come back later!"); }
      else if(nb.stockFood<=2){ toast(nb.name+": \"I wish I could — stock's too low.\""); }
      else { nb.stockFood--; BS.addToBag("canned"); BS.logLoot("canned"); BS.logName("shares",nb.name);
        BS.audio.good(); toast("🍞 "+nb.name+" shares canned food from their stock. Friends!"); }
      BS.save(); refreshPanels();
    }
    else if(act==="giftbandage"){
      var nbH=panelNb; if(!nbH) return;
      if(BS.removeFromBag("bandage")){
        nbH.hp=Math.min(nbH.maxHp,nbH.hp+35);
        var tbH=nbH.friend; nbH.friend=Math.min(5,nbH.friend+1);
        G.stats.gifts=(G.stats.gifts||0)+1; BS.logName("gifts",nbH.name);
        BS.audio.good();
        toast("🩹 You bandage "+nbH.name+"'s wound. Trust "+tbH+"♥ → "+nbH.friend+"♥ ("+BS.trustLabel(nbH)+")",4800);
      }
      BS.save(); refreshPanels();
    }
    else if(act==="heal"){
      var ben=panelNb;
      if(ben.healDay===G.day){ toast("Ben: “Already patched you today, kid.”"); }
      else if(G.player.hp>95){ toast("Ben: “You're fine. Save it for later.”"); }
      else { ben.healDay=G.day; G.player.hp=Math.min(100,G.player.hp+40);
        if(G.injured&&!G.injured.treated) BS.treatInjury(false);
        BS.audio.good(); toast("❤️ Ben patches you up +40 HP"+(G.injured?" and bandages your wound":"")); }
      BS.save(); refreshPanels();
    }
  }

/* ---- journal intro: backstory at the start of a NEW game only ---- */
  var JOURNAL_PAGES=[
    {date:"Two weeks since the blackout",
     text:"The lights went out. Everywhere.\nThe whole world, all at once.\n\nNobody knows why. No news. No phones.\nNo rescue coming.\n\nJust... dark."},
    {date:"Still here",
     text:"Most people left. I stayed.\n\nThis tower is my home — 21 floors,\na dead elevator, and whatever is still\nhiding in the empty flats.\n\nMy flashlight only points one way.\nBehind me? Just dark.\nIt's me and Biscuit now.\nHe hears things before I do."},
    {date:"How do I survive?",
     text:"Search the flats and cars for food,\nwater and gear. Catch rain in the\nbalcony bucket, pour it in the tub.\nLet the sun charge my panel.\n\nKnow my neighbours — Priya, Maya, Ben.\nAnd at night... lock the door.\nSomething walks the corridors.\n\n— Day 1 of the rest of\nmy life. Let's go."}
  ];
  var journalIdx=0, journalTimer=null, journalTyping=false, journalMode="intro", journalPages=JOURNAL_PAGES, journalSwipeX=null, journalSwiped=false;
  function journalComplete(){
    if(journalTimer){ clearInterval(journalTimer); journalTimer=null; }
    journalTyping=false;
    if(el.journalText) el.journalText.textContent=journalPages[journalIdx].text;
  }
  function showJournalPage(i){
    journalIdx=Math.max(0,Math.min(journalPages.length-1,i));
    var page=journalPages[journalIdx];
    el.journalDate.textContent=page.date;
    el.journalDots.textContent=(journalIdx+1)+" / "+journalPages.length;
    var lastPage=(journalIdx>=journalPages.length-1);
    /* v2.2.5: no bottom controls at all — they covered the story.
       Big ‹ › arrows sit mid-height on the page sides; the first
       page hides ‹, the last page hides ›. The intro's last page
       shows Begin in the top-left corner; a read journal keeps
       the top Close ✕ as its way out. */
    if(el.btnJournalPrev) el.btnJournalPrev.hidden=(journalIdx===0);
    if(el.btnJournalNext) el.btnJournalNext.hidden=lastPage;
    if(el.btnJournalBegin) el.btnJournalBegin.hidden=!(lastPage&&journalMode==="intro");
    if(journalTimer){ clearInterval(journalTimer); journalTimer=null; }
    var reduced=false;
    try{ reduced=window.matchMedia("(prefers-reduced-motion: reduce)").matches; }catch(e){}
    if(reduced||journalMode!=="intro"){ journalComplete(); return; }
    journalTyping=true;
    var n=0;
    el.journalText.textContent="";
    journalTimer=setInterval(function(){
      n+=1;
      el.journalText.textContent=page.text.slice(0,n);
      if(n>=page.text.length) journalComplete();
    },16);
  }
  function journalEntryPages(entries){
    return (entries||[]).map(function(e){ return {date:"Day "+e.day,text:e.text}; });
  }
  function currentJournalPages(){
    var pages=JOURNAL_PAGES.concat(journalEntryPages(BS.G?BS.G.journal:[]));
    if(BS.G&&!BS.G.over){
      var t=BS.today();
      pages.push({date:"Day "+BS.G.day+" — today so far",
        text:BS.todayHasEvents(t)?BS.composeJournal(BS.G.day,t)
          :"Nothing worth writing yet today.\nBiscuit is asleep on my feet."});
    }
    return pages;
  }
  function openJournalPages(pages,mode,startIdx){
    if(!el.journal||!el.journalText){ if(mode==="intro") startGame(false); return; }
    journalPages=pages; journalMode=mode;
    armGuard(); /* opening tap cannot press Close/Next inside */
    BS.audio.unlock();
    el.btnJournalSkip.textContent=(mode==="intro")?"Skip ⏭":"Close ✕";
    el.journal.hidden=false;
    showJournalPage(startIdx||0);
  }
  function openJournal(reread){
    if(!reread){ openJournalPages(JOURNAL_PAGES,"intro",0); return; }
    /* title re-read: a dead survivor's archived journal if there is one
       and no live save, otherwise this run's journal from the start */
    var arch=BS.loadJournalArchive();
    if(arch&&!BS.hasSave())
      openJournalPages(JOURNAL_PAGES.concat(journalEntryPages(arch.entries)),"read",0);
    else openJournalPages(currentJournalPages(),"read",0);
  }
  function openJournalHome(){ /* the notebook on your bedside table: latest page first */
    var pages=currentJournalPages();
    openJournalPages(pages,"read",pages.length-1);
  }
  function openJournalArchive(){ /* after death: flip to the last page */
    var arch=BS.loadJournalArchive();
    var entries=arch?arch.entries:(BS.G?BS.G.journal:[]);
    var pages=JOURNAL_PAGES.concat(journalEntryPages(entries));
    openJournalPages(pages,"read",pages.length-1);
  }
  function finishJournal(){
    if(guarded()) return;
    if(journalTimer){ clearInterval(journalTimer); journalTimer=null; }
    journalTyping=false;
    if(el.journal) el.journal.hidden=true;
    if(journalMode!=="intro") return; /* back to title / flat / death screen */
    startGame(false);
  }
  function journalNext(){
    if(guarded()) return;
    if(journalIdx<journalPages.length-1) showJournalPage(journalIdx+1);
    else if(journalMode==="intro") finishJournal();
    /* read journal, last page: stay open — top Close ✕ closes it */
  }
  function journalPrev(){ if(guarded()) return; if(journalIdx>0) showJournalPage(journalIdx-1); }

  function showMenu(fromGame){
    document.body.classList.remove("dead");
    el.menu.hidden=false;
    var saveDay=0;
    try{ var sv=JSON.parse(localStorage.getItem(BS.SAVE_KEY)||"null");
      if(sv&&sv.day) saveDay=sv.day; }catch(e){}
    el.btnContinue.textContent=saveDay?("▶️ Continue — Day "+saveDay):"▶️ Continue";
    el.btnContinue.style.display=BS.hasSave()?"block":"none";
    el.btnResume.style.display=(fromGame&&BS.G&&!BS.G.over)?"block":"none";
    if(BS.G) BS.G.paused=true;
  }
  function hideMenu(){
    el.menu.hidden=true;
    if(BS.G&&!BS.G.over) BS.G.paused=false;
  }
  function startGame(continueSave){
    document.body.classList.remove("dead");
    BS.audio.unlock();
    if(continueSave&&BS.load()){ toast("📓 v2.2.5: journal buttons moved to the sides — big ‹ › arrows, story fully visible. Progress kept. Day "+BS.G.day+".",6800); if(false) toast(BS.migratedLayout
      ? "🏢 v1.5.0: flats are bigger, every flat has a balcony + rain bucket — progress, loot and water kept. Day "+BS.G.day+"."
      : BS.migratedHome
      ? "🏠 Your flat is on 10F now (Priya 8F · Maya 12F · Ben 16F) — day, items, storage and journal kept. Day "+BS.G.day+"."
      : "▶️ Day "+BS.G.day+" — welcome back, survivor. ("+BS.FLOOR_NAME[BS.G.player.floor]+")",5200);
      BS.migratedHome=false; BS.migratedLayout=false; }
    else { var wasReset=BS.saveReset; BS.saveReset=false;
      BS.clearJournalArchive(); /* fresh journal for a fresh survivor */
      BS.newGame(); BS.ensureMutants(); BS.save();
      toast(wasReset
        ? "🏢 v1.1.0: the building grew to 21 floors + parking, so your old save was reset. Fresh start, 10F!"
        : "🌑 The power is out — everywhere. 21 floors, dead elevator, parking below. Survive with Biscuit."); }
    BS.audio.rain(BS.G.weather==="rain");
    hideMenu(); closePanel();
  }

  function bindControls(){
    /* joystick */
    var joy=el.joy, stick=el.stick, joyId=null;
    function joyMove(e){
      var r=joy.getBoundingClientRect();
      var dx=(e.clientX-(r.left+r.width/2))/(r.width/2);
      var dy=(e.clientY-(r.top+r.height/2))/(r.height/2);
      var len=Math.hypot(dx,dy);
      if(len>1){ dx/=len; dy/=len; }
      BS.input.dx=dx; BS.input.dy=dy; BS.input.mag=Math.min(1,len); BS.input.run=len>0.92;
      stick.style.transform="translate("+(dx*34)+"px,"+(dy*34)+"px)";
    }
    function joyEnd(){
      joyId=null; BS.input.dx=0; BS.input.dy=0; BS.input.mag=0; BS.input.run=false;
      stick.style.transform="translate(0,0)";
    }
    joy.addEventListener("pointerdown",function(e){ joyId=e.pointerId; joy.setPointerCapture(e.pointerId); BS.audio.unlock(); joyMove(e); e.preventDefault(); });
    joy.addEventListener("pointermove",function(e){ if(e.pointerId===joyId) joyMove(e); });
    joy.addEventListener("pointerup",joyEnd);
    joy.addEventListener("pointercancel",joyEnd);
    /* buttons */
    function press(id,fn,onUp){
      $(id).addEventListener(onUp?"pointerup":"pointerdown",function(e){
        e.preventDefault(); e.stopPropagation(); BS.audio.unlock(); fn(); });
    }
    /* USE / BAG / pause open panels: fire on pointerUP so the opening
       tap is fully finished before anything appears underneath it */
    press("btnUse",function(){ BS.use(); },true);
    press("btnHit",function(){ BS.hit(); });
    press("btnBag",function(){ if(BS.G&&!BS.G.over&&!BS.G.climb&&!BS.G.sleep){ BS.audio.zip(); openBag(); } },true);
    press("btnLight",function(){ if(BS.G&&!BS.G.over) BS.toggleLight(); });
    press("btnSneak",function(){ if(BS.G&&!BS.G.over) BS.toggleSneak(); });
    press("btnStairUp",function(){ BS.changeFloor(1); });
    press("btnStairDown",function(){ BS.changeFloor(-1); });
    press("btnPause",function(){ showMenu(true); },true);
    press("btnMute",function(){
      var m=!BS.audio.isMuted(); BS.audio.setMuted(m);
      el.btnMute.textContent=m?"🔇":"🔊";
      toast(m?"Sound off":"Sound on");
    });
    /* menu buttons */
    el.btnNew.addEventListener("click",function(){ openJournal(false); });
    if(el.btnJournal) el.btnJournal.addEventListener("click",function(){ openJournal(true); });
    if(el.btnJournalSkip) el.btnJournalSkip.addEventListener("click",function(e){ e.stopPropagation(); finishJournal(); });
    if(el.btnJournalBegin) el.btnJournalBegin.addEventListener("click",function(e){ e.stopPropagation(); finishJournal(); });
    if(el.btnJournalNext) el.btnJournalNext.addEventListener("click",function(e){ e.stopPropagation(); journalNext(); });
    if(el.btnJournalPrev) el.btnJournalPrev.addEventListener("click",function(e){ e.stopPropagation(); journalPrev(); });
    if(el.journalPage){
      el.journalPage.addEventListener("click",function(){
        if(guarded()) return;
        if(journalSwiped){ journalSwiped=false; return; }
        if(journalTyping) journalComplete();
      });
      el.journalPage.addEventListener("pointerdown",function(e){ journalSwipeX=e.clientX; });
      el.journalPage.addEventListener("pointerup",function(e){
        if(guarded()){ journalSwipeX=null; return; }
        if(journalSwipeX==null) return;
        var dx=e.clientX-journalSwipeX; journalSwipeX=null;
        if(Math.abs(dx)>48){ journalSwiped=true; if(dx<0) journalNext(); else journalPrev(); }
      });
    }
    el.btnContinue.addEventListener("click",function(){ startGame(true); });
    el.btnResume.addEventListener("click",function(){ hideMenu(); });
    /* panels + journal consume every pointer event: nothing falls
       through to the game controls underneath, ever */
    [el.panel,el.journal,el.menu].forEach(function(ov){
      if(!ov) return;
      ["pointerdown","pointerup"].forEach(function(ev){
        ov.addEventListener(ev,function(e){ e.stopPropagation(); });
      });
    });
    /* tap anywhere (not a button) to wake early from sleep */
    if(el.stage) el.stage.addEventListener("pointerdown",function(e){
      if(BS.G&&BS.G.sleep&&BS.G.sleep.t>0.7&&
         !(e.target.closest&&e.target.closest("button")))
        BS.wakeSleep("tap");
    });
    el.panelCard.addEventListener("click",function(e){
      var b=e.target.closest("[data-act]");
      if(b&&!b.disabled) panelAction(b.getAttribute("data-act"),b.getAttribute("data-id"),b.getAttribute("data-side"));
      else if(invSel&&(panelKind==="bag"||panelKind==="storage")&&
              !(e.target.closest&&e.target.closest(".itemmenu,.slot"))){
        invSel=null; refreshPanels(); /* tap elsewhere closes the item menu */
      }
    });
    el.panel.addEventListener("pointerdown",function(e){
      if(guarded()) return;
      if(e.target===el.panel&&panelKind!=="over") closePanel(); });
    /* keyboard */
    var keys={};
    function applyKeys(){
      BS.input.dx=(keys.right?1:0)-(keys.left?1:0);
      BS.input.dy=(keys.down?1:0)-(keys.up?1:0);
      BS.input.run=!!keys.run;
      BS.input.mag=(BS.input.dx||BS.input.dy)?1:0;
    }
    window.addEventListener("keydown",function(e){
      var k=e.key.toLowerCase();
      if(BS.G&&BS.G.sleep){ BS.wakeSleep("tap"); e.preventDefault(); return; }
      if(el.journal&&!el.journal.hidden){
        if(k==="enter"||k===" "||k==="arrowright"){ journalNext(); e.preventDefault(); }
        else if(k==="arrowleft"){ journalPrev(); e.preventDefault(); }
        else if(k==="escape") finishJournal();
        return;
      }
      if(k==="arrowleft"||k==="a") keys.left=true;
      else if(k==="arrowright"||k==="d") keys.right=true;
      else if(k==="arrowup"||k==="w") keys.up=true;
      else if(k==="arrowdown"||k==="s") keys.down=true;
      else if(k==="shift") keys.run=true;
      else if(k==="e"||k==="enter"){ if(el.panel.hidden&&el.menu.hidden) BS.use(); }
      else if(k==="f"||k===" "){ if(el.panel.hidden&&el.menu.hidden) BS.hit(); e.preventDefault(); }
      else if(k==="b"){ if(el.panel.hidden&&BS.G&&!BS.G.sleep){ BS.audio.zip(); openBag(); } else if(!el.panel.hidden) closePanel(); }
      else if(k==="l"){ if(el.panel.hidden&&el.menu.hidden) BS.toggleLight(); }
      else if(k==="c"){ if(el.panel.hidden&&el.menu.hidden) BS.toggleSneak(); }
      else if(k==="escape"){ if(!el.panel.hidden) closePanel(); else if(el.menu.hidden) showMenu(true); else hideMenu(); }
      applyKeys();
    });
    window.addEventListener("keyup",function(e){
      var k=e.key.toLowerCase();
      if(k==="arrowleft"||k==="a") keys.left=false;
      else if(k==="arrowright"||k==="d") keys.right=false;
      else if(k==="arrowup"||k==="w") keys.up=false;
      else if(k==="arrowdown"||k==="s") keys.down=false;
      else if(k==="shift") keys.run=false;
      applyKeys();
    });
    document.addEventListener("visibilitychange",function(){ if(document.hidden) BS.save(); });
    window.addEventListener("beforeunload",function(){ BS.save(); });
  }

  function resize(){
    var stage=$("stage"), dpr=Math.min(2,window.devicePixelRatio||1);
    el.canvas.width=Math.max(320,stage.clientWidth*dpr);
    el.canvas.height=Math.max(320,stage.clientHeight*dpr);
  }
  function loop(ts){
    requestAnimationFrame(loop);
    frameCount++;
    var dt=Math.min(0.05,(ts-lastT)/1000||0.016); lastT=ts;
    /* menu overlay itself covers + consumes taps; panels/journal/sleep
       additionally hide the game controls outright */
    document.body.classList.toggle("panelopen",
      !el.panel.hidden||(el.journal&&!el.journal.hidden)||!!(BS.G&&BS.G.sleep));
    if(BS.G&&el.menu.hidden&&el.panel.hidden&&(!el.journal||el.journal.hidden)) BS.update(dt);
    else if(BS.G&&!el.menu.hidden){ /* menu backdrop still renders */ }
    if(BS.G){ BS.render(el.canvas,ts/1000); refreshHUD(); }
  }

  function init(){
    ["toast","fade","fillHp","fillFood","fillWater","fillEnergy","fillDog","fillDogHp","sickBar","fillSick","sickPct","injuryBar","fillInjury","injuryPct","injuryIcon","dangerHint","sleepHint","stage","clockbox","useLabel",
     "btnUse","searchwrap","searchfill","objective","joy","stick","menu","panel","panelCard",
     "btnNew","btnContinue","btnResume","btnMute","stairBtns","btnStairUp","btnStairDown",
     "btnLight","btnSneak","floorStrip","floorFlash","journal","journalPage","journalDate","journalText","journalDots","btnJournal","btnJournalSkip","btnJournalBegin","btnJournalNext","btnJournalPrev"].forEach(function(id){ el[id]=$(id); });
    el.canvas=$("game");
    if(el.floorStrip){ for(var fi=0;fi<BS.FLOORS;fi++){ var sp=document.createElement("span");
      sp.title=BS.FLOOR_NAME[fi]; el.floorStrip.appendChild(sp); } }
    BS.newGame(); BS.ensureMutants(); /* backdrop world behind menu */
    if(BS.hasSave()){ var keep=BS.G; if(BS.load()){ /* show saved world */ } else BS.G=keep; }
    BS.G.paused=true;
    bindControls(); resize();
    window.addEventListener("resize",resize);
    showMenu(false);
    if(!running){ running=true; requestAnimationFrame(loop); }
  }
  return { init:init, toast:toast, fade:fade, openBag:openBag, openStorage:openStorage,
           openDialogue:openDialogue, openSleep:openSleep, openLoot:openLoot, openStairs:openStairs, openTub:openTub, floorFlash:floorFlash, showGameOver:showGameOver,
           refreshPanels:refreshPanels, closePanel:closePanel,
           openJournalHome:openJournalHome, openJournalArchive:openJournalArchive,
           openBreakIn:openBreakIn, openEnterAnyway:openEnterAnyway,
           openTVNews:openTVNews, openEnding:openEnding,
           showWakeSummary:showWakeSummary };
})();
document.addEventListener("DOMContentLoaded",function(){
  try{ BS.ui.init(); }catch(e){ /* never blank-screen on startup wiring */ 
    var m=document.getElementById("menu"); if(m) m.hidden=false;
    if(window.console) console.error(e);
  }
});

