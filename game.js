/* game.js */
"use strict";
/* Blackout Survival — core state and simulation. */
window.BS = window.BS || {};
BS.input = { dx:0, dy:0, run:false, mag:0 };
BS.SAVE_KEY = "blackout-survival-save-v1";
BS.BEST_KEY = "blackout-survival-best-days";
BS.bestDays = function(){ try{ return parseInt(localStorage.getItem(BS.BEST_KEY),10)||0; }catch(e){ return 0; } };

function clamp(v,a,b){ return v<a?a:(v>b?b:v); }
function rand(a,b){ return a+Math.random()*(b-a); }
function pick(arr){ return arr[Math.floor(Math.random()*arr.length)]; }
BS.clamp=clamp;

BS.newGame = function(){
  BS.G = {
    started:true, over:false, paused:false,
    day:1, minutes:8*60, weather:"sunny", weatherT:rand(180,320),
    player:{ x:840, floor:BS.HOME.floor, face:1, walk:0, moving:false, hp:100, hunger:80, thirst:75, energy:90,
             weapon:"fist", light:"off", flashlightUpgrade:false, beamAng:0, beamFlicker:1, flickerT:0, sneak:false, bagCap:8, hurtT:0, atkT:0 },
    dog:{ name:"Biscuit", x:760, floor:BS.HOME.floor, face:1, walk:0, hunger:75, happy:80, barkT:0, bubble:"", bubbleT:0, nipT:0,
          hp:100, maxHp:100, state:"follow", alertT:0, hurtT:0, biteT:0, growlT:0, shakeT:0, wet:false },
    bag:["water","snack"],
    storage:{ canned:2, water:2, dogfood:1, bandage:1, medicine:1 },
    power:45, bucket:0, bucketCap:5, bucketRate:1, solarRate:1, barricade:0, tub:6, tubCap:30, v2:true,
    version:BS.VERSION, layoutV15:true,
    buckets:BS.makeBuckets(), balconyDoors:BS.makeBalconyDoors(),
    carryBucket:null, droppedBuckets:[], bucketAnim:null,
    cars:BS.makeCars(), stairLock:false,
    doors:BS.makeDoors(), containers:BS.makeContainers(),
    neighbours:BS.NEIGHBOURS.map(function(n){ return {id:n.id,name:n.name,floor:n.floor,x:n.x,homeX:n.x,homeFloor:n.floor,
      color:n.color,hat:n.hat,scarf:n.scarf,home:n.home,lines:n.lines,friend:0,face:-1,walk:0,wanderT:rand(2,5),giftDay:0,talkIdx:0,
      hunger:n.hunger,thirst:n.thirst,stockFood:n.stockFood,stockWater:n.stockWater,
      state:"home",carryFood:0,carryWater:0,targetIdx:-1,searchT:0,decideT:rand(4,14),weak:false,tx:null,hp:80,maxHp:80,hitCount:0,lockT:0,flash:0,
      hateUntil:0,suspect:null,bubble:"",bubbleT:0,welcomedDay:0,aidDay:0}; }),
    enemies:[], ground:[], explored:{}, search:null, climb:null, climbCost:0, stairCd:0, doorCd:0, sleep:null, threat:null,
    robberT:rand(70,120), stats:{loot:0,kills:0,talks:0,illnesses:0,robbersStopped:0,harvests:0,gifts:0},
    msgT:0, warnedNight:0,
    /* v2.0.0 systems */
    endDay:300+Math.floor(Math.random()*101), /* secret: power returns day 300-400 */
    powerOn:false, ending:null, completed:false, keepPlaying:false,
    sick:null, lastSickDay:-99, aidT:0, injured:null, wrap:null,
    visitedFlats:{}, knock:null, pry:null, trespass:null, playerBubble:null, fx:[], shakeT:0,
    farm:BS.makeFarm(), tank:{level:80,cap:BS.TANK_CAP,seen:false},
    solarExtra:0, secretsFound:{}, deadRobberSearched:false,
    journal:[], today:BS.freshToday(), homeFloor:BS.HOME.floor, tubWater:BS.makeTubWater()
  };
  BS.G.explored[BS.roomKey(BS.HOME.floor,840)]=true;
  BS.G.visitedFlats[BS.HOME.floor+"-L"]=true;
};
BS.hasSave = function(){ try{ return !!localStorage.getItem(BS.SAVE_KEY); }catch(e){ return false; } };
BS.save = function(){
  if(!BS.G || BS.G.over) return;
  try{ localStorage.setItem(BS.SAVE_KEY, JSON.stringify(BS.G)); }catch(e){}
};
BS.migrated=false;
BS.migratedLayout=false;
/* v1.5.0: flats grew ~1.67x and gained balconies. Keep ALL progress:
   looted state by container identity (name), cars/doors by identity,
   bucket + tub levels, journal/storage/bag. People land in the
   equivalent room of the wider flat. */
BS.migrateLayoutV15 = function(g){
  if(!g.buckets) g.buckets=BS.makeBuckets();
  if(!g.balconyDoors) g.balconyDoors=BS.makeBalconyDoors();
  if(!Array.isArray(g.droppedBuckets)) g.droppedBuckets=[];
  if(g.carryBucket===undefined) g.carryBucket=null;
  g.bucketAnim=null;
  if(g.layoutV15){ g.version=BS.VERSION; return false; }
  function tx(floor,x){
    if(x==null) return x;
    if(floor<2||floor===BS.ROOF) return Math.round(x/1600*BS.W);
    if(x<540) return Math.round(190+(x/540)*900);              /* L flat interior */
    if(x<1060) return Math.round(BS.DOOR_L+((x-540)/520)*500); /* corridor */
    return Math.round(BS.DOOR_R+((x-1060)/540)*900);           /* R flat interior */
  }
  [g.player,g.dog].concat(g.neighbours||[],g.enemies||[]).forEach(function(e){
    if(!e) return;
    e.x=tx(e.floor,e.x);
    if(e.homeX!=null) e.homeX=tx(e.homeFloor!=null?e.homeFloor:e.floor,e.homeX);
    if(e.tx!=null) e.tx=tx(e.floor,e.tx);
    e.climb=null;
  });
  (g.ground||[]).forEach(function(gr){ gr.x=tx(gr.floor,gr.x); });
  /* containers: fresh positions, old looted state by name identity */
  var byName={};
  (g.containers||[]).forEach(function(c){ (byName[c.name]=byName[c.name]||[]).push(c); });
  g.containers=BS.makeContainers().map(function(c){
    var old=(byName[c.name]||[]).shift();
    if(old){ c.searched=!!old.searched; c.searchedDay=old.searchedDay;
      c.remaining=Array.isArray(old.remaining)?old.remaining:null;
      if(c.owner){ c.searched=false; if(!Array.isArray(c.remaining)) c.remaining=null; } }
    return c;
  });
  /* cars: fresh spots, old state by floor + order */
  var carsByFloor={};
  (g.cars||[]).forEach(function(car){ (carsByFloor[car.floor]=carsByFloor[car.floor]||[]).push(car); });
  g.cars=BS.makeCars().map(function(car){
    var old=(carsByFloor[car.floor]||[]).shift();
    if(old){ car.searched=!!old.searched;
      car.remaining=Array.isArray(old.remaining)?old.remaining:(old.searched?[]:null);
      car.loot=old.loot||car.loot; car.locked=!!old.locked&&!old.searched;
      car.alarmed=!!old.alarmed; car.color=old.color||car.color; car.shape=old.shape; }
    return car;
  });
  /* doors: fresh positions, old open/locked by floor + side */
  var doorByKey={};
  (g.doors||[]).forEach(function(d){ doorByKey[d.floor+"-"+d.side]=d; });
  g.doors=BS.makeDoors().map(function(d){
    var old=doorByKey[d.floor+"-"+d.side];
    if(old){ d.open=!!old.open; d.locked=!!old.locked; d.anim=d.open?1:0; }
    return d;
  });
  /* tubs: preserve every litre, fill in any missing flats */
  var freshTubs=BS.makeTubWater(); g.tubWater=g.tubWater||{};
  Object.keys(freshTubs).forEach(function(k){
    if(g.tubWater[k]==null) g.tubWater[k]=freshTubs[k];
    g.tubWater[k]=Math.max(0,Math.min(BS.TUB_CAP,g.tubWater[k]));
  });
  g.tubCap=BS.TUB_CAP; g.tub=Math.max(0,Math.min(BS.TUB_CAP,g.tub==null?6:g.tub));
  /* buckets: one per balcony; home bucket keeps its saved level */
  g.buckets=BS.makeBuckets();
  var homeKey=BS.HOME.floor+"-L";
  g.buckets[homeKey].cap=g.bucketCap||BS.BUCKET_CAP;
  g.buckets[homeKey].level=Math.max(0,Math.min(g.buckets[homeKey].cap,g.bucket||0));
  g.bucket=g.buckets[homeKey].level; g.bucketCap=g.buckets[homeKey].cap;
  g.balconyDoors=BS.makeBalconyDoors();
  g.carryBucket=null; g.droppedBuckets=[];
  (g.neighbours||[]).forEach(function(n){
    var def=BS.NEIGHBOURS.filter(function(k){return k.id===n.id;})[0];
    if(!def) return;
    n.homeX=def.x; n.lines=def.lines;
    if(n.state==="home"){ n.floor=def.floor; n.homeFloor=def.floor; n.home=def.home; n.x=def.x; }
  });
  if(g.dog&&(g.dog.state==="hide"||g.dog.state==="fleeHome")){
    g.dog.floor=BS.HOME.floor; g.dog.x=815; }
  g.explored=g.explored||{};
  g.explored[BS.roomKey(BS.HOME.floor,840)]=true;
  g.layoutV15=true; g.version=BS.VERSION;
  BS.migratedLayout=true;
  return true;
};
BS.load = function(){
  try{
    var raw=localStorage.getItem(BS.SAVE_KEY); if(!raw) return false;
    var g=JSON.parse(raw); if(!g||!g.player) return false;
    if(!g.v2){ /* v1.0.x 6-floor save cannot map onto the 21-floor tower */
      BS.clearSave(); BS.saveReset=true; return false; }
    if(g.tub==null) g.tub=6; if(g.tubCap==null) g.tubCap=30;
    BS.migrateLayoutV15(g); /* wider flats + balconies, progress kept */
    if(!g.cars) g.cars=BS.makeCars();
    if(!Array.isArray(g.ground)) g.ground=[]; /* v1.1.2 floor drops */
    /* v1.1.2 left-behind loot: old searched containers/cars have no
       remaining-contents field — they were already emptied, so []. */
    (g.containers||[]).forEach(function(c){
      if(!Array.isArray(c.remaining)) c.remaining=(c.searched&&!c.owner)?[]:null; });
    (g.cars||[]).forEach(function(car){
      if(!Array.isArray(car.remaining)) car.remaining=car.searched?[]:null; });
    (g.neighbours||[]).forEach(function(n){ if(n.hp==null){n.hp=80;n.maxHp=80;n.hitCount=0;n.lockT=0;n.flash=0;} });
    g.paused=false; g.search=null; g.climb=null; /* never resume mid-staircase */
    if(g.player){ g.player.climb=null; g.player.nudgeX=null; }
    if(g.dog) g.dog.climb=null;
    (g.neighbours||[]).forEach(function(n){ n.climb=null; n.searching=false; });
    (g.enemies||[]).forEach(function(e){ e.climb=null; });
    BS.journalEnsure(g); /* v1.1.3 daily journal (old saves start blank) */
    if(g.dog&&!g.dog.name) g.dog.name="Biscuit"; /* v1.1.3: he has a name now */
    /* v1.4.0: Biscuit HP / combat state — old saves start him whole */
    if(g.dog){ if(g.dog.hp==null) g.dog.hp=100; if(g.dog.maxHp==null) g.dog.maxHp=100;
      if(!g.dog.state) g.dog.state="follow";
      g.dog.alertT=0; g.dog.hurtT=0; g.dog.biteT=0; g.dog.growlT=0; g.dog.climb=null; g.dog.shakeT=0; }
    g.sleep=null; g.threat=null; /* never resume mid-sleep */
    if(!g.tubWater) g.tubWater=BS.makeTubWater();
    /* v1.4.0: home moved 3F -> 10F, neighbours spread (Priya 8F,
       Maya 12F, Ben 16F). Keep ALL progress; just relocate people. */
    if(g.homeFloor==null){
      BS.migratedHome=true;
      var oldHome=5;
      if(g.player&&g.player.floor===oldHome&&BS.groupAt(oldHome,g.player.x)==="L")
        g.player.floor=BS.HOME.floor;
      if(g.dog&&g.dog.floor===oldHome&&BS.groupAt(oldHome,g.dog.x)==="L")
        g.dog.floor=BS.HOME.floor;
      if(g.dog&&(g.dog.state==="hide"||g.dog.state==="fleeHome")) g.dog.floor=BS.HOME.floor;
      (g.neighbours||[]).forEach(function(n){
        var def=BS.NEIGHBOURS.filter(function(k){return k.id===n.id;})[0];
        if(!def) return;
        if(n.floor===n.homeFloor||n.floor===def.floor) n.floor=def.floor;
        n.homeFloor=def.floor; n.home=def.home; n.homeX=def.x;
        if(n.state==="home"){ n.floor=def.floor; n.x=def.x; }
        n.lines=def.lines;
      });
      /* rebuild containers in the new layout, preserving each flat's
         looted state (searched / left-behind items) by flat + order */
      var oldByFlat={};
      (g.containers||[]).forEach(function(c){
        if(c.owner) return;
        var k=c.floor+"-"+BS.groupAt(c.floor,c.x);
        (oldByFlat[k]=oldByFlat[k]||[]).push(c);
      });
      var freshC=BS.makeContainers(), seenFlat={};
      freshC.forEach(function(c){
        if(c.owner) return;
        var k=c.floor+"-"+BS.groupAt(c.floor,c.x);
        var idx=seenFlat[k]=(seenFlat[k]||0)+1;
        var old=(oldByFlat[k]||[])[idx-1];
        if(old){ c.searched=old.searched; c.searchedDay=old.searchedDay;
          c.remaining=Array.isArray(old.remaining)?old.remaining:null; }
      });
      g.containers=freshC;
      (g.doors||[]).forEach(function(d){
        if(d.locked&&!BS.LOCKED_ROOMS[d.floor+"-"+d.side]) d.locked=false; });
      g.explored=g.explored||{};
      g.explored[BS.roomKey(BS.HOME.floor,840)]=true;
      g.homeFloor=BS.HOME.floor;
    }
    /* migrate old saves: neighbour survival, container owners.
       Looted empty-flat containers stay looted (no magic refill, ever).
       v2.2.0: the lantern is gone — your light is a flashlight that
       only points where you face. A found torch becomes the brighter
       flashlight upgrade; lantern items become that upgrade too. */
    var pl=g.player;
    if(pl.light==null) pl.light=pl.torchOn?"flashlight":"off";
    if(pl.light==="lantern"||pl.light==="torch") pl.light="flashlight";
    if(pl.hasTorch) pl.flashlightUpgrade=true;
    if(pl.flashlightUpgrade==null) pl.flashlightUpgrade=false;
    delete pl.torchOn; delete pl.hasLantern; delete pl.hasTorch;
    pl.beamAng=pl.face<0?Math.PI:0; /* v2.2.1: never inherit a stale beam direction */
    pl.beamFlicker=1; pl.flickerT=0; pl.flickerDur=0;
    /* v2.2.0: the old pry tool is an AXE now — bag, storage, equipped,
       ground, containers and journal all convert, progress kept. */
    var OLD_TOOL="crow"+"bar";
    function unLantern(ids){ return Array.isArray(ids)?ids.map(function(id){
      return id==="lantern"?"torch":(id===OLD_TOOL?"axe":id);}):ids; }
    g.bag=unLantern(g.bag||[]);
    if(pl.weapon===OLD_TOOL) pl.weapon="axe";
    if(g.storage&&g.storage.lantern){ g.storage.torch=(g.storage.torch||0)+g.storage.lantern; delete g.storage.lantern; }
    if(g.storage&&g.storage[OLD_TOOL]){ g.storage.axe=(g.storage.axe||0)+g.storage[OLD_TOOL]; delete g.storage[OLD_TOOL]; }
    (g.ground||[]).forEach(function(gr){ if(gr.id==="lantern") gr.id="torch"; if(gr.id===OLD_TOOL) gr.id="axe"; });
    (g.journal||[]).forEach(function(e){ e.text=String(e.text)
      .split("Crow"+"bar").join("Axe").split(OLD_TOOL).join("axe"); });
    g.fx=[]; g.shakeT=0;
    (g.containers||[]).concat(g.cars||[]).forEach(function(c){
      c.loot=unLantern(c.loot); c.remaining=unLantern(c.remaining); });
    if(pl.sneak==null) pl.sneak=false;
    var fresh=BS.makeContainers();
    (g.containers||[]).forEach(function(c){
      var f=fresh.filter(function(k){return k.floor===c.floor&&k.x===c.x;})[0];
      if(f){ c.owner=f.owner; c.name=f.name;
        /* owner loot lives in the neighbour's stock (persisted separately);
           never wipe a remaining list if one is present */
        if(c.owner){ c.searched=false; if(!Array.isArray(c.remaining)) c.remaining=null; } }
    });
    (g.neighbours||[]).forEach(function(n){
      var def=BS.NEIGHBOURS.filter(function(k){return k.id===n.id;})[0]||{};
      if(n.stockFood==null){ n.stockFood=def.stockFood||2; n.stockWater=def.stockWater||2;
        n.hunger=def.hunger||75; n.thirst=def.thirst||72; BS.migrated=true; }
      if(n.state==null){ n.state="home"; n.carryFood=0; n.carryWater=0; n.targetIdx=-1;
        n.searchT=0; n.decideT=rand(4,14); n.weak=false; n.homeFloor=def.floor; }
    });
    (g.enemies||[]).forEach(function(e){ if(e.loseT==null) e.loseT=0; });
    BS.migrateV20(g); /* sickness, knocking, secrets, farm, tank, ending */
    (g.doors||[]).forEach(function(d){ if(d.anim==null) d.anim=d.open?1:0; }); /* v1.0.2 flat doors */
    BS.G=g; return true;
  }catch(e){ return false; }
};
BS.clearSave = function(){ try{ localStorage.removeItem(BS.SAVE_KEY); }catch(e){} };
/* v2.0.0: keep ALL progress. Old "thief" saves become robbers; new
   systems start fresh; the secret end day is assigned (if you're
   already past 300 it lands tomorrow — the lights are coming). */
BS.migrateV20 = function(g){
  (g.enemies||[]).forEach(function(e){ if(e.kind==="thief") e.kind="robber"; });
  if(g.day<=60) g.enemies=(g.enemies||[]).filter(function(e){ return e.kind!=="mutant"; });
  if(g.robberT==null) g.robberT=(g.thiefT!=null?g.thiefT:rand(70,120));
  if(g.today){
    if(g.today.robber==null) g.today.robber=g.today.thief||0;
    if(g.today.robberBrokeIn==null) g.today.robberBrokeIn=!!g.today.thiefBrokeIn;
    if(g.today.robberStole==null) g.today.robberStole=g.today.thiefStole||"";
    if(g.today.robberKills==null) g.today.robberKills=g.today.thiefKills||0;
  }
  (g.journal||[]).forEach(function(e){
    e.text=String(e.text).replace(/Thieves/g,"Robbers").replace(/thieves/g,"robbers")
      .replace(/Thief/g,"Robber").replace(/thief/g,"robber"); });
  g.stats=g.stats||{loot:0,kills:0,talks:0};
  ["illnesses","robbersStopped","harvests","gifts"].forEach(function(k){
    if(g.stats[k]==null) g.stats[k]=0; });
  if(g.endDay==null) g.endDay=(g.day>=300)?g.day+1:300+Math.floor(Math.random()*101);
  if(g.powerOn==null) g.powerOn=false;
  if(g.completed==null) g.completed=false;
  if(g.keepPlaying==null) g.keepPlaying=false;
  g.ending=null; g.knock=null; g.pry=null; g.trespass=null; g.playerBubble=null;
  if(g.sick===undefined) g.sick=null;
  if(g.injured===undefined) g.injured=null;
  g.wrap=null;
  if(g.lastSickDay==null) g.lastSickDay=-99;
  if(g.aidT==null) g.aidT=0;
  if(!Array.isArray(g.farm)||g.farm.length!==6) g.farm=BS.makeFarm();
  if(!g.tank) g.tank={level:80,cap:BS.TANK_CAP,seen:false};
  if(g.solarExtra==null) g.solarExtra=0;
  if(!g.secretsFound) g.secretsFound={};
  if(g.deadRobberSearched==null) g.deadRobberSearched=false;
  /* visited flats: from explored rooms + home */
  g.visitedFlats=g.visitedFlats||{};
  Object.keys(g.explored||{}).forEach(function(k){
    if(/^[0-9]+-[LR]$/.test(k)) g.visitedFlats[k]=true; });
  g.visitedFlats[BS.HOME.floor+"-L"]=true;
  /* doors: new padlocks only on flats you have never entered/looted */
  (g.doors||[]).forEach(function(d){
    var key=d.floor+"-"+d.side;
    if(d.checked==null) d.checked=!!g.visitedFlats[key];
    if(d.knownLocked==null) d.knownLocked=!!d.locked&&!!g.visitedFlats[key];
    if(d.damaged==null) d.damaged=false;
    if(BS.LOCKED_ROOMS[key]&&!d.locked&&!g.visitedFlats[key]&&
       !BS.flatOccupant(d.floor,d.side)){
      var looted=(g.containers||[]).some(function(c){
        return c.floor===d.floor&&BS.groupAt(c.floor,c.x)===d.side&&c.searched; });
      if(!looted) d.locked=true;
    }
  });
  /* secret containers appear in the building (existing loot untouched) */
  var have={};
  (g.containers||[]).forEach(function(c){ have[c.name]=1; });
  BS.makeContainers().forEach(function(c){
    if(c.fixed&&!have[c.name]) g.containers.push(c); });
  (g.neighbours||[]).forEach(function(n){
    if(n.hateUntil==null) n.hateUntil=0;
    if(n.suspect===undefined) n.suspect=null;
    if(n.bubble==null){ n.bubble=""; n.bubbleT=0; }
    if(n.welcomedDay==null) n.welcomedDay=0;
    if(n.aidDay==null) n.aidDay=0;
  });
  g.version=BS.VERSION;
  return g;
};

/* ---------- the journal: a brief entry written every day ---------- */
BS.JOURNAL_KEY = "blackout-survival-last-journal";
BS.freshToday = function(){
  return {searched:[],loot:{},cars:0,talks:[],trades:[],gifts:[],shares:[],stole:[],
    hitNeighbour:[],robber:0,robberBrokeIn:false,robberStole:"",dogScared:false,
    mutantFloors:[],mutantKills:0,robberKills:0,hurt:0,fedDog:0,bath:false,dogHurt:false,dogHid:false,breakWarn:false,slept:false,
    sick:false,sickCured:false,aid:"",breakIn:"",caught:"",guilt:"",secret:"",harvest:0,tank:0,robberHelp:"",powerBack:false,
    injured:false,bandaged:false,infected:false,
    bucket:0,poured:0,alarm:false,weather:{sunny:0,cloudy:0,rain:0}};
};
BS.today = function(){ if(!BS.G.today) BS.G.today=BS.freshToday(); return BS.G.today; };
BS.journalEnsure = function(g){
  if(!Array.isArray(g.journal)) g.journal=[];
  if(!g.today||typeof g.today!=="object") g.today=BS.freshToday();
  var f=BS.freshToday(); for(var k in f) if(g.today[k]==null) g.today[k]=f[k];
  return g;
};
BS.logPlace = function(label){ var t=BS.today();
  if(t.searched.indexOf(label)<0) t.searched.push(label); };
BS.logLoot = function(id){ var t=BS.today(); t.loot[id]=(t.loot[id]||0)+1; };
BS.logName = function(list,name){ var t=BS.today();
  if(t[list].indexOf(name)<0) t[list].push(name); };
BS.todayHasEvents = function(t){
  return !!(t&&(t.searched.length||Object.keys(t.loot).length||t.cars||t.talks.length||
    t.trades.length||t.gifts.length||t.shares.length||t.stole.length||t.hitNeighbour.length||
    t.robber||t.robberStole||t.dogScared||t.mutantFloors.length||t.mutantKills||t.robberKills||
    t.hurt||t.fedDog||t.bath||t.bucket||t.poured||t.alarm||t.dogHurt||t.dogHid||t.breakWarn||t.slept||
    t.sick||t.sickCured||t.aid||t.breakIn||t.caught||t.guilt||t.secret||t.harvest||t.tank||t.robberHelp||t.powerBack||
    t.injured||t.bandaged||t.infected));
};
BS.composeJournal = function(day,t,deathCause){
  var G=BS.G, lines=[];
  /* danger first — that's what future-me needs to know */
  if(t.robberStole) lines.push("Robber stole "+t.robberStole+" in the night. Lock up better.");
  else if(t.robberBrokeIn) lines.push("A robber broke into my flat. Biscuit went mad.");
  else if(t.dogScared) lines.push("Robber tried my door. Biscuit barked him off. Good boy.");
  else if(t.robber>0) lines.push("Heard a robber in the building. Stayed very quiet.");
  else if(t.breakWarn) lines.push("Something rattled my door in the night. Biscuit barked fit to burst.");
  if(t.powerBack) lines.push("THE LIGHTS CAME BACK. Everyone cheering. Solar wind broke the grid, the TV said. We survived.");
  if(t.infected) lines.push("The wound turned angry and hot. Fever now. Should have bandaged it sooner.");
  else if(t.injured&&!t.bandaged) lines.push("Got hurt in a fight. Wound looks angry. Need a bandage before it festers.");
  else if(t.bandaged) lines.push("Bandaged the wound properly. Limping, but healing.");
  if(t.sick) lines.push("Woke up with a fever, coughing. Everything is slow and heavy. Medicine, food, water, sleep.");
  else if(t.sickCured) lines.push("Fever broke. I can breathe again. Stock more medicine.");
  if(t.aid) lines.push(t.aid+" knocked and left supplies at my door. I could cry.");
  if(t.caught) lines.push(t.caught+" caught me in their flat. They hate me now. Deserved.");
  else if(t.guilt) lines.push("Broke into "+t.guilt+"'s flat while they were out. Nobody saw. I still feel rotten.");
  else if(t.breakIn) lines.push("Broke into "+t.breakIn+"'s flat. Needed it. Hated doing it.");
  if(t.robberHelp) lines.push("Drove a robber off "+t.robberHelp+"'s door. They won't forget that.");
  if(t.secret) lines.push(t.secret);
  if(t.harvest>0) lines.push("Harvested vegetables from the roof farm. Real food, grown by me.");
  else if(t.tank>0) lines.push("Opened the roof tank valve — every tub in the building filled. Magic.");
  if(t.mutantKills>0) lines.push("Killed a mutant. Hands still shaking.");
  else if(t.mutantFloors.length) lines.push("Mutant in "+t.mutantFloors[0]+". Ran. No shame.");
  else if(t.alarm) lines.push("Set off a car alarm. The whole parking heard. Oops.");
  if(t.hurt>=15&&!deathCause) lines.push("Got hurt today. Still breathing, mostly.");
  /* loot */
  var lootIds=Object.keys(t.loot);
  if(t.searched.length||lootIds.length){
    var places=t.searched.slice(0,3).join(", ");
    var found=lootIds.slice(0,4).map(function(id){
      return BS.ITEMS[id].name.toLowerCase()+(t.loot[id]>1?" ×"+t.loot[id]:""); }).join(", ");
    lines.push((places?"Searched "+places+". ":"")+(found?"Found "+found+".":"Found nothing worth carrying."));
  }
  /* neighbours */
  var nb=[];
  if(t.trades.length) nb.push(t.trades[0]+" traded with me");
  if(t.shares.length) nb.push(t.shares[0]+" shared food with me");
  if(t.gifts.length) nb.push("Gave "+t.gifts[0]+" a gift");
  if(t.stole.length) nb.push("Took from "+t.stole[0]+"'s stock. Not proud");
  if(t.hitNeighbour.length) nb.push("Hit "+t.hitNeighbour[0]+". That was stupid");
  if(!nb.length&&t.talks.length) nb.push("Talked with "+t.talks.slice(0,2).join(" and "));
  var hungry=G.neighbours.filter(function(n){return n.weak||n.hunger<25;})
    .map(function(n){return n.name;});
  if(hungry.length) nb.push(hungry[0]+" looks hungry");
  if(nb.length) lines.push(nb.slice(0,2).join(". ")+".");
  /* home, dog, weather, stock — one line, whichever matters most */
  var foodTotal=(G.storage.canned||0)+(G.storage.snack||0)+BS.bagCount("canned")+BS.bagCount("snack");
  var waterTotal=(G.storage.water||0)+BS.bagCount("water");
  if(foodTotal<=1) lines.push("Food running low. Tomorrow I search harder.");
  else if(waterTotal<=0&&G.tub<10) lines.push("Water running low. Pray for rain.");
  else if(t.dogHid) lines.push("Biscuit got hurt defending me. Hid under the bed. Poor lad.");
  else if(t.dogHurt) lines.push("Biscuit bit ankles and took a kick for me. Brave boy.");
  else if(t.fedDog>0) lines.push("Fed Biscuit. Good boy.");
  else if(t.bath) lines.push("Bath in rain water. Felt human again. Tub at "+Math.round(G.tub)+"L.");
  else if(t.poured>0) lines.push("Carried balcony buckets and poured "+Math.round(t.poured)+"L into tubs. Home "+Math.round(G.tub)+"L, reserves "+Math.round(BS.reserveTotal())+"L. Rich.");
  else if(t.bucket>0) lines.push("Rain bucket gave me water. Sky provides.");
  else if(t.weather.rain>=t.weather.sunny&&t.weather.rain>15) lines.push("Rain most of the day. Every balcony bucket is happy.");
  else if(t.weather.sunny>15) lines.push("Sunny. Panel charged well.");
  if(!lines.length)
    lines.push(t.weather.rain>15?"Quiet day. Stayed in. Listened to the rain."
                                :"Quiet day. Stayed in. Biscuit slept. I watched the dark.");
  lines=lines.slice(0,deathCause?3:4);
  if(deathCause){
    if(lines.length===1&&/^Quiet day/.test(lines[0])) lines=[];
    lines.push(deathCause+" I don't think I'm getting up. Look after Biscuit.");
  }
  return lines.join("\n");
};
/* write today's entry into the journal and start a fresh page */
BS.finaliseJournalDay = function(deathCause){
  var G=BS.G; BS.journalEnsure(G);
  var text=BS.composeJournal(G.day,G.today,deathCause);
  var old=G.journal.filter(function(e){return e.day===G.day;})[0];
  if(old) old.text=text; else G.journal.push({day:G.day,text:text});
  G.today=BS.freshToday();
  return text;
};
/* the journal outlives the run: archived separately from the save */
BS.archiveJournal = function(){
  try{ localStorage.setItem(BS.JOURNAL_KEY,JSON.stringify(
    {entries:BS.G.journal,day:BS.G.day,cause:BS.G.deathCause||""})); }catch(e){}
};
BS.loadJournalArchive = function(){
  try{ var a=JSON.parse(localStorage.getItem(BS.JOURNAL_KEY)||"null");
    return (a&&Array.isArray(a.entries))?a:null; }catch(e){ return null; }
};
BS.clearJournalArchive = function(){ try{ localStorage.removeItem(BS.JOURNAL_KEY); }catch(e){} };


BS.isNight = function(){ var h=BS.G.minutes/60; return h<6.5||h>=19.5; };
BS.isDaylight = function(){ var h=BS.G.minutes/60; return h>=7&&h<18.5; };
BS.clockStr = function(){
  var m=Math.floor(BS.G.minutes)%1440, h=Math.floor(m/60), mm=m%60;
  return (h<10?"0":"")+h+":"+(mm<10?"0":"")+mm;
};
BS.doorAt = function(floor,x){
  var ds=BS.G.doors;
  for(var i=0;i<ds.length;i++) if(ds[i].floor===floor && Math.abs(ds[i].x-x)<26) return ds[i];
  return null;
};
/* What the player can see: their own segment, plus a neighbouring segment
   ONLY through an OPEN door. A closed door hides the next room completely —
   explored or not, daylight or flashlight, no contents leak through. */
BS.isSegmentVisible = function(floor,group){
  var p=BS.G.player;
  if(floor!==p.floor) return false;
  var pg=BS.groupAt(p.floor,p.x);
  if(group===pg) return true;
  if(pg==="roof"||group==="roof") return false;
  var side=null;
  if((pg==="mid"&&group==="L")||(pg==="L"&&group==="mid")) side="L";
  else if((pg==="mid"&&group==="R")||(pg==="R"&&group==="mid")) side="R";
  if(!side) return false;
  var door=BS.G.doors.filter(function(d){return d.floor===floor&&d.side===side;})[0];
  return !!(door&&(door.open||(door.anim||0)>0.22)); /* gap reveals room mid-swing; fully shut = fully hidden */
};
BS.bagCount = function(id){ return BS.G.bag.filter(function(i){return i===id;}).length; };
BS.addToBag = function(id){
  if(BS.G.bag.length>=BS.G.player.bagCap) return false;
  BS.G.bag.push(id); return true;
};
BS.removeFromBag = function(id){
  var i=BS.G.bag.indexOf(id); if(i<0) return false;
  BS.G.bag.splice(i,1); return true;
};
BS.storageCount = function(id){ return BS.G.storage[id]||0; };
/* ---- v1.1.2: bag full = loot stays where it was found, never deleted ---- */
BS.bagFull = function(){ return BS.G.bag.length>=BS.G.player.bagCap; };
BS.remainingOf = function(o){ return (o&&Array.isArray(o.remaining))?o.remaining:[]; };
BS.lootSummary = function(ids){
  var seen={},out=[];
  ids.forEach(function(id){ if(!seen[id]){seen[id]=0;out.push(id);} seen[id]++; });
  return out.map(function(id){ return BS.ITEMS[id].icon+(seen[id]>1?"×"+seen[id]:""); }).join(" ");
};
BS.normalizeLoot = function(id){
  var G=BS.G;
  if((id==="torch"&&G.player.flashlightUpgrade)||id==="lantern"||
     (id==="bigbag"&&G.player.bagCap>8)||(id==="bucket2"&&G.bucketCap>5)||
     (id==="solar2"&&G.solarRate>1)||(id==="key"&&BS.bagCount("key")>0)||
     (id==="axe"&&BS.bagCount("axe")>0)||(id==="bat"&&BS.bagCount("bat")>0))
    return (id==="torch"||id==="lantern")?"battery":"scrap";
  return id;
};
BS.dropOnGround = function(id,floor,x){
  if(!Array.isArray(BS.G.ground)) BS.G.ground=[];
  BS.G.ground.push({floor:floor,x:Math.round(x),id:id});
};
BS.takeRemaining = function(o,id){
  var rem=BS.remainingOf(o), i=rem.indexOf(id);
  if(i<0) return false;
  if(BS.bagFull()) return false; /* stays in the container/car */
  rem.splice(i,1); BS.addToBag(id); BS.G.stats.loot++; BS.logLoot(id);
  BS.audio.pickup(); BS.save(); return true;
};
BS.takeAllRemaining = function(o){
  var taken=[];
  while(BS.remainingOf(o).length && !BS.bagFull()){
    var id=BS.remainingOf(o)[0];
    if(!BS.takeRemaining(o,id)) break;
    taken.push(id);
  }
  return taken;
};
BS.pickupGround = function(g){
  var G=BS.G, it=BS.ITEMS[g.id];
  if(BS.bagFull()){ BS.audio.bad();
    BS.toast("🎒 Bag full — "+it.icon+" "+it.name+" left here. Come back later!"); return; }
  var i=(G.ground||[]).indexOf(g); if(i>=0) G.ground.splice(i,1);
  BS.addToBag(g.id); G.stats.loot++; BS.logLoot(g.id); BS.audio.pickup();
  BS.toast("Picked up "+it.icon+" "+it.name+" 🎒"+G.bag.length+"/"+G.player.bagCap);
  BS.save();
};
BS.toast = function(msg){ if(BS.ui) BS.ui.toast(msg); };

/* ---------- v1.5.0 water: balcony buckets -> carry -> bathtubs ---------- */
BS.fmtL = function(v){
  var r=Math.round((v||0)*10)/10;
  return (r%1===0?String(Math.round(r)):r.toFixed(1))+"L";
};
BS.bucketAt = function(f,side){
  var G=BS.G; if(!G.buckets) G.buckets=BS.makeBuckets();
  var k=f+"-"+side;
  if(!G.buckets[k]) G.buckets[k]={level:0,cap:BS.BUCKET_CAP,placed:true};
  return G.buckets[k];
};
BS.syncHomeBucket = function(){
  var G=BS.G, home=BS.bucketAt(BS.HOME.floor,"L");
  if(home.placed){ G.bucket=home.level; G.bucketCap=home.cap; }
  else if(G.carryBucket&&G.carryBucket.fromKey===BS.HOME.floor+"-L"){
    G.bucket=G.carryBucket.level; G.bucketCap=G.carryBucket.cap; }
  else { G.bucket=0; G.bucketCap=home.cap; }
};
BS.getTub = function(f,side){
  var G=BS.G;
  if(f===BS.HOME.floor&&side==="L") return G.tub||0;
  if(!G.tubWater) G.tubWater=BS.makeTubWater();
  return G.tubWater[f+"-"+side]||0;
};
BS.setTub = function(f,side,v){
  var G=BS.G; v=Math.max(0,Math.min(BS.TUB_CAP,v));
  if(f===BS.HOME.floor&&side==="L") G.tub=v;
  else { if(!G.tubWater) G.tubWater=BS.makeTubWater(); G.tubWater[f+"-"+side]=v; }
  return v;
};
BS.reserveTotal = function(){ /* other flats' tubs = emergency reserves */
  var G=BS.G, total=0;
  if(!G.tubWater) G.tubWater=BS.makeTubWater();
  Object.keys(G.tubWater).forEach(function(k){ total+=G.tubWater[k]||0; });
  return total;
};
BS.flatDisplayName = function(f,side){
  if(f===BS.HOME.floor&&side==="L") return "Your";
  var occ=BS.flatOccupant(f,side);
  if(occ&&occ!=="you"){ var nb=BS.neighbourById(occ); if(nb) return nb.name+"'s"; }
  return "Flat "+BS.flatLabel(f,side);
};
/* Rain fills every PLACED balcony bucket independently. Dropped or
   carried buckets collect nothing. No evaporation. */
BS.fillBuckets = function(litres){
  var G=BS.G; if(!G.buckets) G.buckets=BS.makeBuckets();
  Object.keys(G.buckets).forEach(function(k){
    var b=G.buckets[k]; if(!b.placed) return;
    var rate=(k===BS.HOME.floor+"-L")?(G.bucketRate||1):1;
    b.level=Math.min(b.cap,b.level+litres*rate);
  });
  BS.syncHomeBucket();
};
BS.balconyDoorAt = function(f,side){
  var G=BS.G; if(!G.balconyDoors) G.balconyDoors=BS.makeBalconyDoors();
  var k=f+"-"+side;
  if(!G.balconyDoors[k]) G.balconyDoors[k]={open:true,anim:1};
  return G.balconyDoors[k];
};
BS.toggleBalconyDoor = function(f,side){
  var d=BS.balconyDoorAt(f,side);
  d.open=!d.open; BS.audio.door();
  BS.toast(d.open?"🪟 Balcony door slides open — fresh air!":"🪟 Balcony door slides shut.");
};
BS.bucketBusy = function(){
  var G=BS.G;
  return !!(G.bucketAnim||G.search||G.climb||G.sleep);
};
BS.startLiftBucket = function(f,side,drop){
  var G=BS.G,p=G.player;
  if(G.carryBucket){ BS.toast("🪣 Your hands are already full with a bucket."); return; }
  if(BS.bucketBusy()) return;
  var level,cap,fromKey=null;
  if(drop){ level=drop.level; cap=drop.cap; p.face=drop.x>=p.x?1:-1; }
  else{
    var b=BS.bucketAt(f,side);
    if(!b.placed){ BS.toast("🪣 No bucket on this balcony — carry one here and place it."); return; }
    level=b.level; cap=b.cap; fromKey=f+"-"+side;
    p.face=BS.flatLayout(side).balcony>=p.x?1:-1;
  }
  G.bucketAnim={kind:"lift",t:0,dur:0.9,floor:f,side:side,drop:drop||null,
    level:level,cap:cap,fromKey:fromKey};
  p.moving=false; BS.audio.liftBucket();
};
BS.startPourBucket = function(f,side){
  var G=BS.G,p=G.player;
  if(BS.bucketBusy()) return;
  if(!G.carryBucket){ BS.toast("🪣 No bucket in your hands — lift one from a balcony first."); return; }
  if(G.carryBucket.level<0.05){
    BS.toast("🪣 Bucket's empty — carry it back to a balcony and place it for the rain."); return; }
  var tub=BS.getTub(f,side), room=BS.TUB_CAP-tub;
  if(room<0.05){
    BS.toast("🛁 "+BS.flatDisplayName(f,side)+" tub is full ("+BS.TUB_CAP+"L) — "+BS.fmtL(G.carryBucket.level)+" stays in your bucket.");
    BS.audio.bad(); return;
  }
  var pour=Math.min(G.carryBucket.level,room);
  p.face=BS.flatLayout(side).bath>=p.x?1:-1;
  G.bucketAnim={kind:"pour",t:0,dur:Math.min(2.1,1.05+pour*0.14),floor:f,side:side,
    pour:pour,applied:0,startLevel:G.carryBucket.level};
  p.moving=false; BS.audio.pour();
};
BS.startPlaceBucket = function(f,side){
  var G=BS.G,p=G.player;
  if(BS.bucketBusy()) return;
  if(!G.carryBucket){ BS.toast("🪣 You're not carrying a bucket."); return; }
  var b=BS.bucketAt(f,side);
  if(b.placed){ BS.toast("🪣 This balcony already has a bucket ("+BS.fmtL(b.level)+"). Set yours down elsewhere."); return; }
  p.face=BS.flatLayout(side).balcony>=p.x?1:-1;
  G.bucketAnim={kind:"place",t:0,dur:0.8,floor:f,side:side,
    level:G.carryBucket.level,cap:G.carryBucket.cap};
  p.moving=false;
};
BS.setDownBucket = function(){
  var G=BS.G,p=G.player;
  if(!G.carryBucket||BS.bucketBusy()) return;
  if(!Array.isArray(G.droppedBuckets)) G.droppedBuckets=[];
  G.droppedBuckets.push({floor:p.floor,x:Math.round(p.x+p.face*26),
    level:G.carryBucket.level,cap:G.carryBucket.cap});
  var lvl=G.carryBucket.level; G.carryBucket=null;
  BS.syncHomeBucket(); BS.audio.placeBucket();
  BS.toast("🪣 Bucket set down ("+BS.fmtL(lvl)+"). Rain only fills it on a balcony spot.");
  BS.save(); if(BS.ui) BS.ui.refreshPanels();
};
BS.updateBucketAnim = function(dt){
  var G=BS.G,a=G.bucketAnim; if(!a) return;
  a.t+=dt;
  var u=Math.min(1,a.t/a.dur);
  if(a.kind==="pour"&&G.carryBucket){
    var target=a.pour*u, delta=target-a.applied;
    if(delta>0){
      a.applied=target;
      BS.setTub(a.floor,a.side,BS.getTub(a.floor,a.side)+delta);
      G.carryBucket.level=Math.max(0,G.carryBucket.level-delta);
      BS.today().poured+=delta;
    }
  }
  if(u<1) return;
  G.bucketAnim=null;
  if(a.kind==="lift"){
    if(a.drop){
      var i=(G.droppedBuckets||[]).indexOf(a.drop);
      if(i>=0) G.droppedBuckets.splice(i,1);
    }else{
      BS.bucketAt(a.floor,a.side).placed=false;
    }
    G.carryBucket={level:a.level,cap:a.cap,fromKey:a.fromKey};
    BS.syncHomeBucket();
    BS.toast(a.level>=0.05
      ? "🪣 Heaved it up — carrying "+BS.fmtL(a.level)+" in both hands. Take it to a bathtub!"
      : "🪣 Empty bucket in both hands. Place it on a balcony for the rain.");
  }else if(a.kind==="pour"){
    BS.audio.splash();
    var left=G.carryBucket?G.carryBucket.level:0;
    BS.toast("🛁 Poured "+BS.fmtL(a.pour)+" into "+BS.flatDisplayName(a.floor,a.side).toLowerCase()+" tub → "+
      BS.fmtL(BS.getTub(a.floor,a.side))+"/"+BS.TUB_CAP+"L"+
      ((a.floor!==BS.HOME.floor||a.side!=="L")?" · reserves "+BS.fmtL(BS.reserveTotal()):"")+
      (left>=0.05?" · "+BS.fmtL(left)+" left in bucket (tub full)":" · bucket empty — carry it back to a balcony"));
  }else if(a.kind==="place"){
    var b=BS.bucketAt(a.floor,a.side);
    b.level=a.level; b.cap=a.cap; b.placed=true;
    G.carryBucket=null; BS.syncHomeBucket(); BS.audio.placeBucket();
    BS.toast("🪣 Bucket placed on the "+BS.flatLabel(a.floor,a.side)+" balcony ("+BS.fmtL(a.level)+"/"+a.cap+"L)"+
      (G.weather==="rain"?" — rain is filling it! 🌧️":" — rain will fill it."));
  }
  BS.save();
};


/* ================= v2.0.0 systems ================= */
BS.absMin = function(){ return (BS.G.day-1)*1440+BS.G.minutes; };
BS.isSick = function(){ return !!(BS.G&&BS.G.sick); };
BS.trustLabel = function(n){
  if(n.hateUntil&&BS.G.day<n.hateUntil) return "😡 hates you";
  return ["stranger","wary","friendly","trusted","close friend","family"][Math.max(0,Math.min(5,n.friend))];
};
BS.doorFor = function(f,side){
  return BS.G.doors.filter(function(d){return d.floor===f&&d.side===side;})[0]||null;
};
BS.flatVisited = function(f,side){
  return !!(BS.G.visitedFlats&&BS.G.visitedFlats[f+"-"+side]);
};
BS.secretFound = function(id,journalLine){
  var G=BS.G;
  if(G.secretsFound[id]) return;
  G.secretsFound[id]=true;
  if(journalLine&&!BS.today().secret) BS.today().secret=journalLine;
  BS.save();
};
BS.solarRateEff = function(){ return (BS.G.solarRate||1)+(BS.G.solarExtra||0)*0.8; };

/* ---- sickness: fever + cough, from day 31, once in a while ---- */
BS.startSickness = function(){
  var G=BS.G;
  if(G.sick) return false;
  G.sick={recovery:Math.round(rand(5,15)),sinceDay:G.day,lastMedAbs:-9999,
          aidDone:false,coughT:rand(2,5)};
  G.lastSickDay=G.day;
  G.aidT=rand(25,55); /* a trusted neighbour may knock soon */
  G.player.energy=Math.min(G.player.energy,50);
  BS.today().sick=true;
  BS.audio.cough();
  G.playerBubble={text:"🤒 cough… cough…",t:2.6};
  BS.toast("🤒 You wake up burning with fever, coughing. Movement slow, ⚡ capped at 50. Medicine + food + water + sleep — recovery bar in the HUD.",6200);
  BS.save();
  return true;
};
BS.rollSickness = function(){
  var G=BS.G,p=G.player;
  if(G.sick||G.day<31||G.day-G.lastSickDay<10||G.powerOn) return false;
  var chance=0.04;
  if(p.hunger<35) chance+=0.03;
  if(p.thirst<35) chance+=0.03;
  if(p.energy<25) chance+=0.02;
  if(BS.isBalcony(p.floor,p.x)&&G.weather==="rain") chance+=0.02;
  if(Math.random()<Math.min(0.15,chance)) return BS.startSickness();
  return false;
};
BS.addRecovery = function(amount){
  var G=BS.G;
  if(!G.sick) return;
  G.sick.recovery=Math.min(100,G.sick.recovery+amount);
  if(G.sick.recovery>=100){
    G.sick=null; G.lastSickDay=G.day; G.stats.illnesses++;
    BS.today().sickCured=true;
    BS.audio.good();
    G.playerBubble={text:"😌 fever's gone…",t:2.4};
    BS.toast("🌡️ Fever broken — you're recovered! Biscuit does a happy spin. (Stock medicine for next time.)",5200);
    BS.save();
  }
};
/* recovery rates per game hour: sleep >> awake; medicine is the
   difference between 2-3 days and a week in bed */
BS.recoveryRate = function(sleeping){
  var p=BS.G.player;
  var r=sleeping?0.60:0.16;
  if(p.hunger>50&&p.thirst>50) r*=1.25;
  else if(p.hunger<20||p.thirst<20) r*=0.5;
  return r;
};

/* ---- injury: fights can wound you; bandage it or risk fever ---- */
BS.injurePlayer = function(source){
  var G=BS.G;
  if(G.injured&&!G.injured.treated){
    G.injured.sinceAbs=BS.absMin(); /* re-opened: infection clock restarts worse */
    BS.toast("🩸 The wound tears open again! Bandage it — infection risk is climbing.",5200);
    return true;
  }
  G.injured={sinceAbs:BS.absMin(),treated:false,heal:0,source:source||"a fight",winceT:rand(4,8)};
  BS.today().injured=true;
  BS.audio.wince();
  G.playerBubble={text:"🩸 ow… I'm hurt",t:2.2};
  BS.toast("🩸 You're INJURED ("+(source||"fight")+"): limping, weaker, HP slowly draining. Wrap it with a 🩹 bandage or it may fester into fever!",6400);
  BS.save();
  return true;
};
BS.treatInjury = function(kit){
  var G=BS.G;
  if(!G.injured||G.injured.treated) return false;
  G.injured.treated=true; G.injured.heal=Math.max(G.injured.heal,20);
  G.wrap={t:0,dur:2};
  G.playerBubble={text:"🩹 wrapping…",t:2};
  BS.today().bandaged=true;
  BS.audio.wrap();
  BS.toast(kit?"🧰 First-aid kit: wound cleaned and wrapped. Healing over ~a day — sleep helps."
              :"🩹 Bandaged tight. Bleeding stopped, infection risk gone. Healing over ~a day — sleep helps.",5200);
  BS.save();
  return true;
};
BS.injurySpeedMul = function(){
  var G=BS.G;
  if(!G.injured) return 1;
  return G.injured.treated?0.7+0.3*(G.injured.heal/100):0.7;
};

/* ---- doors: auto for home/known-empty, knock for the rest ---- */
BS.autoDoorEligible = function(door){
  var G=BS.G;
  if(!door||door.locked) return false;
  if(door.floor===BS.HOME.floor&&door.side==="L") return true;
  if(BS.flatOccupant(door.floor,door.side)) return false; /* neighbour: knock */
  return BS.flatVisited(door.floor,door.side)||!!door.checked;
};
BS.doorNeedsKnock = function(door){
  var G=BS.G,p=G.player;
  if(!door||door.open||door.knownLocked) return false; /* already knocked: axe/key next */
  var inside=(p.floor===door.floor&&BS.groupAt(p.floor,p.x)===door.side);
  if(inside) return false; /* leaving: just open it */
  if(door.floor===BS.HOME.floor&&door.side==="L") return false;
  var occ=BS.flatOccupant(door.floor,door.side);
  if(occ&&occ!=="you"){
    var nb=BS.neighbourById(occ);
    return !(nb&&nb.welcomedDay===G.day); /* welcomed today: come and go */
  }
  return !(BS.flatVisited(door.floor,door.side)||door.checked);
};
BS.startKnock = function(door){
  var G=BS.G,p=G.player;
  if(G.knock||G.pry) return;
  p.face=door.x>=p.x?1:-1; p.moving=false;
  G.knock={floor:door.floor,side:door.side,t:0,dur:5,knocked:false};
  BS.audio.knock();
  G.playerBubble={text:"✊ knock knock…",t:2.2};
  BS.toast("✊ You knock on "+BS.flatLabel(door.floor,door.side)+" and listen… (move to cancel)",3000);
};
BS.resolveKnock = function(){
  var G=BS.G,k=G.knock; G.knock=null;
  var door=BS.doorFor(k.floor,k.side); if(!door) return;
  var occ=BS.flatOccupant(k.floor,k.side);
  if(occ&&occ!=="you"){
    var nb=BS.neighbourById(occ);
    if(nb&&(nb.state==="home"||nb.state==="aid")&&nb.floor===nb.homeFloor){
      if(nb.hateUntil&&G.day<nb.hateUntil){
        BS.audio.bad();
        BS.toast("🚪 "+nb.name+" (through the door): “Go away. I know what you did.”",4600);
        return;
      }
      if(nb.friend>=3){
        door.open=true; door.checked=true; nb.welcomedDay=G.day;
        nb.tx=door.x+(k.side==="L"?-70:70); nb.face=k.side==="L"?1:-1;
        nb.bubble="Come in! ♥"; nb.bubbleT=2.6;
        BS.audio.creak(); BS.audio.good();
        BS.toast("🚪 "+nb.name+" opens the door: “Come in, come in!” (trusted ♥"+nb.friend+"/5)",4600);
        if(BS.ui&&BS.ui.openDialogue) BS.ui.openDialogue(nb);
      }else{
        BS.audio.door();
        BS.toast("🚪 "+nb.name+" (through the closed door): “Who is it? …Oh. You.” (trust ♥"+nb.friend+"/5 — gift food/water to build trust)",5200);
        if(BS.ui&&BS.ui.openDialogue) BS.ui.openDialogue(nb,true);
      }
      BS.save(); return;
    }
    /* neighbour is out */
    BS.toast("…Silence. "+(nb?nb.name:"They")+" must be out scavenging.",4200);
    if(BS.ui&&BS.ui.openBreakIn) BS.ui.openBreakIn(door,nb);
    return;
  }
  /* empty flat */
  if(door.locked){
    door.knownLocked=true; door.rattle=1;
    BS.audio.rattle(); BS.audio.bad();
    BS.toast(BS.bagCount("axe")>0||G.player.weapon==="axe"
      ? "🔒 Locked — padlock and chain. USE again to chop through with your axe (loud!)."
      : "🔒 Locked — padlock and chain. Need an axe or tool… (B1 parking, maintenance corner)",5200);
    BS.save(); return;
  }
  var dangerInside=G.enemies.filter(function(e){
    return e.floor===k.floor&&BS.groupAt(e.floor,e.x)===k.side&&e.hp>0; })[0];
  door.checked=true;
  if(dangerInside){
    BS.audio.scratch();
    if(dangerInside.kind==="mutant") BS.audio.mutantScreech();
    G.dog.alertT=3; G.dog.bubble="Grr… 👂"; G.dog.bubbleT=2;
    BS.toast("🐾 Scratching inside… something is in there. Biscuit's hackles are up.",4600);
    if(BS.ui&&BS.ui.openEnterAnyway) BS.ui.openEnterAnyway(door,dangerInside);
    BS.save(); return;
  }
  door.open=true; BS.audio.creak();
  BS.toast("…Silence. Empty. The door swings open — this flat is yours to loot now (it'll auto-open next time).",4600);
  BS.save();
};
/* chop through a locked door with the axe: ~3s, loud, frame splintered */
BS.startPry = function(door){
  var G=BS.G,p=G.player;
  if(G.pry||G.knock) return;
  if(BS.bagCount("axe")<=0&&p.weapon!=="axe"){
    BS.audio.bad();
    BS.toast("🔒 Locked tight. Need an axe or tool to chop through…",4600);
    return;
  }
  p.face=door.x>=p.x?1:-1; p.moving=false;
  G.pry={floor:door.floor,side:door.side,t:0,dur:3,sndT:0};
  BS.audio.chop(); BS.spawnFx("chip",door.x,door.floor,12);
  p.atkT=p.atkDur=0.5;
  G.playerBubble={text:"🪓 chopping…",t:2.4};
  BS.toast("🪓 CHOP! CHOP! You hack at the padlocked door… this is NOT quiet.",3600);
};
BS.finishPry = function(){
  var G=BS.G,pr=G.pry; if(!pr) return; G.pry=null;
  var door=BS.doorFor(pr.floor,pr.side); if(!door) return;
  door.locked=false; door.knownLocked=false; door.damaged=true;
  door.open=true; door.checked=true;
  BS.audio.door(); BS.audio.creak();
  var occ=BS.flatOccupant(pr.floor,pr.side);
  if(occ&&occ!=="you") BS.beginTrespass(BS.neighbourById(occ),true);
  BS.audio.chop(); BS.spawnFx("chip",door.x,door.floor,22); G.shakeT=0.22;
  BS.toast("💥 CRACK — the axe smashes through! Door open, frame splintered. Half the building heard that.",4800);
  /* noise attracts trouble */
  if(Math.random()<0.45){
    var m=G.enemies.filter(function(e){return e.kind==="mutant";})
      .sort(function(a,b){return Math.abs(a.floor-pr.floor)-Math.abs(b.floor-pr.floor);})[0];
    if(m){ m.aggro=true; m.homeX=door.x;
      BS.toast("👁️ Something screeches in answer… a mutant heard the chopping!"); }
  }
  BS.save();
};
/* breaking into a neighbour's flat while they're out */
BS.beginTrespass = function(nb,damaged){
  var G=BS.G;
  if(!nb) return;
  G.trespass={id:nb.id,taken:0,damaged:!!damaged,day:G.day};
  if(!BS.today().breakIn) BS.today().breakIn=nb.name;
};
BS.trespassTook = function(n){
  var G=BS.G;
  if(G.trespass) G.trespass.taken+=(n||1);
};
BS.endTrespass = function(caught){
  var G=BS.G,tr=G.trespass; if(!tr) return;
  G.trespass=null;
  var nb=BS.neighbourById(tr.id); if(!nb) return;
  if(caught){ BS.discoverBreakIn(nb,true); return; }
  if(tr.taken>0||tr.damaged){
    nb.suspect={prob:Math.min(0.92,0.25+0.15*tr.taken+(tr.damaged?0.32:0)),
                day:G.day,damaged:tr.damaged,taken:tr.taken};
    if(!BS.today().guilt) BS.today().guilt=nb.name;
  }
};
BS.discoverBreakIn = function(nb,caught){
  var G=BS.G;
  nb.friend=0; nb.hateUntil=G.day+14; nb.suspect=null; nb.welcomedDay=0;
  nb.bubble="😡 YOU!"; nb.bubbleT=3;
  BS.today().caught=nb.name;
  BS.audio.bad(); BS.audio.bark();
  BS.toast(caught
    ? "😱 "+nb.name+" walks in and finds you in their flat! Trust destroyed — they hate you now."
    : "😡 "+nb.name+" noticed "+(nb.suspect&&nb.suspect.damaged?"the splintered door":"things missing")+" and knows it was you. Trust destroyed.",6200);
  var door=BS.doorFor(nb.homeFloor,nb.home.slice(-1));
  if(door){ door.open=false; }
  BS.save();
};
BS.checkSuspect = function(nb){
  if(!nb.suspect) return;
  var prob=nb.suspect.prob, dmg=nb.suspect.damaged;
  if(Math.random()<prob){ nb.suspect={damaged:dmg}; BS.discoverBreakIn(nb,false); }
  else nb.suspect=null; /* got away with it… this time */
};
/* helping a neighbour against a robber = big trust */
BS.awardRobberHelp = function(e){
  var G=BS.G;
  if(e.helpAwarded) return;
  e.helpAwarded=true; G.stats.robbersStopped++;
  if(e.targetNb){
    var nb=BS.neighbourById(e.targetNb);
    if(nb){
      var before=nb.friend;
      nb.friend=Math.min(5,nb.friend+2);
      nb.bubble="Thank you! ♥"; nb.bubbleT=3;
      BS.today().robberHelp=nb.name;
      var gift=nb.stockFood>1?"canned":"medicine";
      if(gift==="canned") nb.stockFood--;
      if(BS.addToBag(gift))
        BS.toast("♥ "+nb.name+": “You saved my door!” Trust "+before+"♥ → "+nb.friend+"♥ · gift: "+BS.ITEMS[gift].icon+" "+BS.ITEMS[gift].name,6000);
      else { BS.dropOnGround(gift,G.player.floor,G.player.x+30);
        BS.toast("♥ "+nb.name+": “You saved my door!” Trust "+before+"♥ → "+nb.friend+"♥ · gift left at your feet (bag full).",6000); }
      BS.audio.good();
    }
  }
  BS.save();
};

/* ---- rooftop farm + water tank + solar ---- */
BS.farmAction = function(i){
  var G=BS.G,plot=G.farm[i];
  if(!plot) return;
  if(!plot.soil){
    if(BS.removeFromBag("soil")){ plot.soil=true; BS.audio.harvest();
      BS.secretFound("farm","Found soil and seeds. Rooftop farm, day one. Biscuit supervised.");
      BS.toast("🪴 Soil tipped into plot "+(i+1)+". Now plant seeds 🌱"); }
    else BS.toast("🌱 Bare concrete plot. It needs a bag of soil first — the building hides useful things…");
  }else if(!plot.crop){
    if(BS.removeFromBag("seeds")){ plot.crop=true; plot.growth=0.02; plot.watered=false;
      BS.audio.harvest(); BS.toast("🌱 Seeds planted in plot "+(i+1)+". Water them (bucket or tank) — ready in ~5 days."); }
    else BS.toast("🪴 Good soil, nothing planted. You need a seed packet 🌱");
  }else if(plot.growth>=1){
    plot.crop=false; plot.growth=0; plot.watered=false;
    G.stats.harvests++; BS.today().harvest++;
    BS.audio.harvest();
    var got=0;
    for(var v=0;v<2;v++){ if(BS.addToBag("veg")) got++;
      else BS.dropOnGround("veg",BS.ROOF,plot.x+rand(-30,30)); }
    BS.toast("🥬 Harvest! +2 vegetables"+(got<2?" (bag full — some left on the roof)":"")+". Replant seeds to keep the farm going.",5200);
  }else{
    var pct=Math.round(plot.growth*100);
    if(G.carryBucket&&G.carryBucket.level>=1){
      G.carryBucket.level-=1; plot.watered=true; BS.audio.splash();
      BS.toast("💧 Watered plot "+(i+1)+" from your bucket ("+pct+"% grown). Rain waters it free, too.");
    }else if(G.tank.level>=2){
      G.tank.level-=2; plot.watered=true; BS.audio.valve();
      BS.toast("🚰 Watered plot "+(i+1)+" from the roof tank ("+pct+"% grown, tank "+Math.round(G.tank.level)+"L).");
    }else BS.toast("🌿 Growing… "+pct+"%. Dry! Bring a bucket of water, or wait for rain.");
  }
  BS.save();
};
BS.tankValve = function(){
  var G=BS.G;
  G.tank.seen=true;
  BS.secretFound("tank","Found the roof water tank. One valve fills every tub in the building.");
  if(G.tank.level<1){ BS.audio.bad();
    BS.toast("🚰 Roof tank is empty ("+Math.round(G.tank.level)+"/"+G.tank.cap+"L). Rain fills it — wait for a storm."); return; }
  var added=0;
  for(var f=3;f<BS.ROOF&&G.tank.level>0.05;f++){
    ["L","R"].forEach(function(side){
      if(G.tank.level<=0.05) return;
      var need=BS.TUB_CAP-BS.getTub(f,side);
      if(need<=0.05) return;
      var give=Math.min(need,G.tank.level);
      BS.setTub(f,side,BS.getTub(f,side)+give);
      G.tank.level-=give; added+=give;
    });
  }
  if(added<0.05){ BS.toast("🚰 Every bathtub in the building is already full! Tank: "+Math.round(G.tank.level)+"L."); return; }
  BS.today().tank+=added;
  BS.audio.valve(); BS.audio.pour();
  G.playerBubble={text:"🚰 gurgle gurgle…",t:2.6};
  BS.toast("🚰 VALVE OPEN — pipes gurgle through the whole tower! +"+Math.round(added)+"L into bathtubs on all floors. Tank left: "+Math.round(G.tank.level)+"L · reserves "+BS.fmtL(BS.reserveTotal()),6200);
  BS.save();
};
BS.installSolar = function(){
  var G=BS.G,p=G.player;
  var atHome=(p.floor===BS.HOME.floor&&BS.groupAt(p.floor,p.x)==="L");
  if(p.floor!==BS.ROOF&&!atHome){
    BS.toast("☀️ Install the spare panel on the roof or your home balcony."); return false; }
  if(G.solarExtra>=2){ BS.toast("☀️ Both spare panels are already installed. The roof is a tiny power station."); return false; }
  if(!BS.removeFromBag("solarpanel")) return false;
  G.solarExtra++;
  BS.secretFound("solar","Installed a spare solar panel. Batteries charge properly now.");
  BS.audio.good();
  BS.toast("☀️ Solar panel installed ("+G.solarExtra+"/2)! Power charges much faster, even on cloudy days.",5200);
  BS.save();
  return true;
};

/* ---- the ending: day 300-400, the lights come back ---- */
BS.checkEnding = function(){
  var G=BS.G;
  if(G.powerOn||G.ending||G.completed) return;
  if(G.day>=G.endDay&&G.minutes>=19*60){
    G.ending={stage:"flicker",t:0};
    BS.toast("💡 …did the corridor light just flicker?",4200);
    BS.audio.door();
  }
};
BS.powerReturns = function(){
  var G=BS.G;
  G.powerOn=true; G.ending={stage:"gohome",t:0};
  G.power=100;
  BS.today().powerBack=true;
  G.enemies=G.enemies.filter(function(e){ return e.kind!=="robber"; });
  BS.audio.ding(); BS.audio.cheer(); BS.audio.bark();
  G.dog.bubble="Woof woof! 🎉"; G.dog.bubbleT=3.5; G.dog.alertT=3;
  G.neighbours.forEach(function(n){
    n.bubble="🎉 THE LIGHTS!"; n.bubbleT=5;
    if(n.state==="home"){ n.state="cheer"; }
  });
  BS.toast("💡💡💡 THE POWER IS BACK! Windows glow floor by floor, the elevator dings, everyone is cheering! Go home — the TV will have news.",8000);
  BS.save();
};

/* ---------- context interaction ---------- */
BS.neighbourById = function(id){
  return BS.G.neighbours.filter(function(n){return n.id===id;})[0]||null;
};
BS.containerEmpty = function(c){
  if(c.owner){ var n=BS.neighbourById(c.owner);
    return !n || (n.stockFood+n.stockWater)<=0; }
  /* only truly empty once revealed AND every left-behind item is taken */
  return !!c.searched && BS.remainingOf(c).length===0;
};
BS.carEmpty = function(car){
  return !!car.searched && BS.remainingOf(car).length===0;
};
BS.dogFoodId = function(){
  return BS.bagCount("dogfood")>0?"dogfood":(BS.bagCount("canned")>0?"canned":(BS.bagCount("snack")>0?"snack":null));
};
BS.context = function(){
  var G=BS.G, p=G.player;
  if(!G||G.over||G.sleep) return null;
  var cands=[];
  function add(label,kind,dist,adj,extra){
    var c={label:label,kind:kind,adj:(adj==null?dist:adj)};
    if(extra) for(var k in extra) c[k]=extra[k];
    cands.push(c);
  }
  /* NOTE: the dog is deliberately NOT a USE prompt — feeding lives in the BAG
     (🐶 Feed next to each food) so he can never hijack closet/door/etc. */
  G.neighbours.forEach(function(n){
    if(n.floor===p.floor && Math.abs(n.x-p.x)<72)
      add("Talk: "+n.name+(n.weak?" 😩":""),"talk",Math.abs(n.x-p.x),Math.abs(n.x-p.x)-25,{nb:n});
  });
  /* every flat, same wide template: balcony bucket + sliding door at
     the far end, bathroom tub, kitchen, closet, living/bed, entrance */
  if(p.floor>=3&&p.floor<BS.ROOF){
    var side2=BS.groupAt(p.floor,p.x);
    if(side2==="L"||side2==="R"){
      var lay=BS.flatLayout(side2), occ=BS.flatOccupant(p.floor,side2);
      var isHome=(p.floor===BS.HOME.floor&&side2==="L");
      var litres=BS.getTub(p.floor,side2);
      if(Math.abs(p.x-lay.bath)<66)
        add(G.carryBucket&&G.carryBucket.level>=0.05
              ? "🪣 Pour "+BS.fmtL(G.carryBucket.level)+" → "+BS.flatDisplayName(p.floor,side2)+" tub "+BS.fmtL(litres)+"/"+BS.TUB_CAP+"L"
              : "🛁 "+BS.flatDisplayName(p.floor,side2)+" tub "+BS.fmtL(litres)+"/"+BS.TUB_CAP+"L",
            "tub",Math.abs(p.x-lay.bath),Math.abs(p.x-lay.bath)-30,{side:side2});
      var bk=BS.bucketAt(p.floor,side2);
      if(Math.abs(p.x-lay.balcony)<58){
        if(bk.placed&&!G.carryBucket)
          add("🪣 Lift bucket "+BS.fmtL(bk.level)+"/"+bk.cap+"L","bucket",
              Math.abs(p.x-lay.balcony),Math.abs(p.x-lay.balcony)-24,{side:side2});
        else if(!bk.placed&&G.carryBucket)
          add("🪣 Place bucket here ("+BS.fmtL(G.carryBucket.level)+")","placebucket",
              Math.abs(p.x-lay.balcony),Math.abs(p.x-lay.balcony)-34,{side:side2});
        else if(bk.placed&&G.carryBucket)
          add("🪣 Balcony bucket "+BS.fmtL(bk.level)+"/"+bk.cap+"L (hands full)","bucketfull",
              Math.abs(p.x-lay.balcony),Math.abs(p.x-lay.balcony)-10,{side:side2});
      }
      var bd=BS.balconyDoorAt(p.floor,side2);
      if(Math.abs(p.x-lay.sliding)<46)
        add(bd.open?"🪟 Close balcony door":"🪟 Open balcony door","balconydoor",
            Math.abs(p.x-lay.sliding),Math.abs(p.x-lay.sliding)+16,{side:side2});
      if(isHome){
        if(Math.abs(p.x-lay.bed)<62) add("Sleep 🛏️","bed",Math.abs(p.x-lay.bed));
        if(Math.abs(p.x-lay.closet)<58) add("Closet / storage","storage",Math.abs(p.x-lay.closet));
        if(Math.abs(p.x-lay.kitchen)<54) add("Kitchen cabinet","storage",Math.abs(p.x-lay.kitchen));
        if(Math.abs(p.x-lay.journal)<34) add("📓 Journal","journal",Math.abs(p.x-lay.journal),Math.abs(p.x-lay.journal)-6);
        if(G.dog.state==="hide"&&Math.abs(p.x-815)<40)
          add("🐶 Biscuit is hiding… 🐾"+Math.round(G.dog.hp)+"%","doghide",Math.abs(p.x-815),Math.abs(p.x-815)-12);
      }else if(Math.abs(p.x-lay.bed)<62){
        var bedKind=BS.flatBed(p.floor,side2);
        if(occ&&occ!=="you"){
          var nb2=BS.neighbourById(occ);
          add("🛏️ "+(nb2?nb2.name:"Neighbour")+"'s bed","nbbed",Math.abs(p.x-lay.bed),Math.abs(p.x-lay.bed)+6,{nb:nb2});
        }else if(bedKind==="mattress"||bedKind==="frame")
          add("🛏️ Nap on "+(bedKind==="mattress"?"mattress":"bed frame")+" (poor sleep)","mattress",
              Math.abs(p.x-lay.bed),Math.abs(p.x-lay.bed)-4,{side:side2});
      }
    }
  }
  (G.droppedBuckets||[]).forEach(function(drop){
    if(drop.floor!==p.floor) return;
    var dd=Math.abs(drop.x-p.x);
    if(dd<56&&!G.carryBucket)
      add("🪣 Lift bucket "+BS.fmtL(drop.level),"dropbucket",dd,dd-22,{drop:drop});
  });
  if(G.carryBucket)
    add("🪣 Set bucket down ("+BS.fmtL(G.carryBucket.level)+")","setdownbucket",90,90);
  if(p.floor===BS.LOBBY && Math.abs(p.x-250)<62 && BS.groupAt(p.floor,p.x)==="L")
    add("Front door (outside — later)","frontdoor",Math.abs(p.x-250));
  /* dead elevator */
  if(p.floor>=2 && p.floor<BS.ROOF && BS.groupAt(p.floor,p.x)==="mid" && Math.abs(p.x-BS.ELEV_X)<58)
    add("🛗 Elevator — no power","elevator",Math.abs(p.x-BS.ELEV_X),Math.abs(p.x-BS.ELEV_X)+4);
  /* parking cars */
  (G.cars||[]).forEach(function(car){
    if(car.floor!==p.floor) return;
    var d=Math.abs(car.x-p.x);
    if(d<88) add(BS.carEmpty(car)?"Car (empty)":(BS.remainingOf(car).length?"Car boot ("+BS.remainingOf(car).length+" left) 🚗":(car.locked?"🔒 Locked car":"Search car 🚗")),"car",d,d-10,{car:car});
  });
  G.containers.forEach(function(c){
    if(c.floor!==p.floor) return;
    var d=Math.abs(c.x-p.x);
    if(d<64) add(BS.containerEmpty(c)?"Empty: "+c.name
      :(BS.remainingOf(c).length?c.name+" ("+BS.remainingOf(c).length+" left)":"Search "+c.name),
      "container",d,d,{c:c});
  });
  (G.ground||[]).forEach(function(g){
    if(g.floor!==p.floor) return;
    var d=Math.abs(g.x-p.x);
    if(d<56) add("Pick up "+BS.ITEMS[g.id].icon+" "+BS.ITEMS[g.id].name,"ground",d,d-16,{ground:g});
  });
  /* doors: generous range — no more standing nose-to-the-wood.
     Home + known-empty flats auto-open; the rest you knock first. */
  var door=null,doorDist=1e9;
  G.doors.forEach(function(d){
    if(d.floor!==p.floor) return;
    var dd=Math.abs(d.x-p.x);
    if(dd<118&&dd<doorDist){ door=d; doorDist=dd; }
  });
  if(door){
    var dOcc=BS.flatOccupant(door.floor,door.side);
    var dLabel;
    if(G.knock) dLabel="👂 Listening… "+".".repeat(1+Math.floor(G.knock.t)%3);
    else if(G.pry) dLabel="🪓 Chopping… "+Math.round(G.pry.t/G.pry.dur*100)+"%";
    else if(door.open) dLabel="🚪 Close door "+BS.flatLabel(door.floor,door.side);
    else if(BS.doorNeedsKnock(door))
      dLabel="✊ Knock — "+(dOcc&&dOcc!=="you"
        ? (BS.neighbourById(dOcc)||{}).name+"'s door"
        : "Flat "+BS.flatLabel(door.floor,door.side));
    else if(door.locked)
      dLabel=(BS.bagCount("axe")>0||p.weapon==="axe")
        ? "🪓 Chop locked door "+BS.flatLabel(door.floor,door.side)
        : "🔒 Locked "+BS.flatLabel(door.floor,door.side)+" (need an axe)";
    else if(BS.autoDoorEligible(door)) dLabel="🚪 Door "+BS.flatLabel(door.floor,door.side)+" (auto)";
    else dLabel="🚪 Open door "+BS.flatLabel(door.floor,door.side);
    add(dLabel,"door",doorDist,doorDist-45,{door:door});
  }
  /* rooftop farm plots + water tank + solar install spot */
  if(p.floor===BS.ROOF){
    (G.farm||[]).forEach(function(plot,i){
      var fd=Math.abs(plot.x-p.x);
      if(fd<62) add(!plot.soil?"🌱 Farm plot "+(i+1)+" — needs soil"
        :!plot.crop?"🌱 Farm plot "+(i+1)+" — plant seeds"
        :plot.growth>=1?"🥬 Harvest vegetables! (plot "+(i+1)+")"
        :"🌿 Plot "+(i+1)+" growing "+Math.round(plot.growth*100)+"%"+(plot.watered?" 💧":" — dry!"),
        "farm",fd,fd-18,{plot:i});
    });
    if(Math.abs(p.x-BS.TANK_X)<86)
      add("🚰 Roof water tank "+Math.round(G.tank.level)+"/"+G.tank.cap+"L — USE valve (fills ALL tubs)",
          "tank",Math.abs(p.x-BS.TANK_X),Math.abs(p.x-BS.TANK_X)-20);
    if(BS.bagCount("solarpanel")>0&&Math.abs(p.x-2120)<80)
      add("☀️ Install spare solar panel ("+G.solarExtra+"/2)","solarinstall",Math.abs(p.x-2120),Math.abs(p.x-2120)-14);
  }
  /* TV in your living area — dead until the power returns */
  if(p.floor===BS.HOME.floor&&BS.groupAt(p.floor,p.x)==="L"&&Math.abs(p.x-736)<58)
    add(G.powerOn?"📺 Watch TV — NEWS!":"📺 TV (no power)","tv",Math.abs(p.x-736),Math.abs(p.x-736)+8);
  /* the dead robber in B2 parking */
  if(p.floor===0&&Math.abs(p.x-120)<70)
    add(G.deadRobberSearched?"🧢 Dead robber (searched)":"🧢 A dead robber… search him?","deadrobber",
        Math.abs(p.x-120),Math.abs(p.x-120)-16);
  if(BS.inStairZone(p.floor,p.x) && (BS.groupAt(p.floor,p.x)==="mid"||BS.groupAt(p.floor,p.x)==="park"||p.floor===BS.ROOF))
    add("⬆⬇ Stairs "+BS.FLOOR_NAME[p.floor]+" — tap ▲▼","stairs",Math.abs(p.x-BS.STAIR_X),26);
  if(!cands.length) return null;
  cands.sort(function(a,b){return a.adj-b.adj;});
  return cands[0];
};

/* ---- stair climbing: a real walk up/down the flight, no teleport ----
   Flights switch back each floor (even floors climb to the right, odd
   floors to the left) so the top of one flight is the foot of the next.
   The entity keeps its old floor until it arrives; drawX/drawY carry
   the animated position along the diagonal, step by step. */
BS.flightDir = function(belowFloor){ return belowFloor%2===0?1:-1; };
BS.stairFootX = function(belowFloor,top){
  var dir=BS.flightDir(belowFloor);
  return BS.STAIR_X+(top?dir:-dir)*72;
};
BS.startClimb = function(e,dir,dur){
  if(!e||e.climb) return false;
  var from=e.floor, to=from+dir;
  if(to<0||to>BS.ROOF) return false;
  var below=Math.min(from,to);
  e.climb={dir:dir,from:from,to:to,t:0,dur:dur||1.2,startX:e.x,
    footX:BS.stairFootX(below,dir<0), endX:BS.stairFootX(below,dir>0),
    fromY:BS.groundY(from), toY:BS.groundY(to)};
  e.drawX=e.x; e.drawY=BS.groundY(from);
  if(Math.abs(e.climb.footX-e.x)>4) e.face=e.climb.footX>e.x?1:-1;
  return true;
};
BS.climbPos = function(c,u){
  if(u<0.18){ /* walk to the foot of the flight first */
    var a=u/0.18;
    return {x:c.startX+(c.footX-c.startX)*a, y:c.fromY};
  }
  var b=(u-0.18)/0.82;
  var e=b*0.82+ (b*b*(3-2*b))*0.18; /* mostly steady, soft landing */
  return {x:c.footX+(c.endX-c.footX)*e,
          y:c.fromY+(c.toY-c.fromY)*e-Math.abs(Math.sin(b*Math.PI*9))*3};
};
BS.advanceClimb = function(e,dt){
  var c=e.climb; if(!c) return false;
  c.t+=dt;
  var u=Math.min(1,c.t/c.dur), pos=BS.climbPos(c,u);
  if(u>=0.18) e.face=c.endX>=c.footX?1:-1;
  else if(Math.abs(c.footX-c.startX)>4) e.face=c.footX>c.startX?1:-1;
  e.drawX=pos.x; e.drawY=pos.y;
  e.walk=(e.walk||0)+dt*10.5; e.moving=true;
  if(u>=1){
    e.floor=c.to; e.x=c.endX; e.drawX=e.x; e.drawY=c.toY;
    e.climb=null; e.moving=false;
    return true;
  }
  return false;
};
BS.changeFloor = function(dir){
  var G=BS.G, p=G.player;
  if(!G||G.over||G.paused||G.stairCd>0||G.climb||G.search||G.bucketAnim) return false;
  if(!BS.inStairZone(p.floor,p.x)) return false;
  var nf=p.floor+dir;
  if(nf<0||nf>BS.ROOF) return false;
  /* ONE floor per deliberate press: lock until joystick/button released.
     Input is locked for the whole climb (see BS.update). */
  G.stairLock=true;
  /* climbing a 21-floor tower costs energy, more with a full bag */
  G.climbCost=dir>0 ? 1.1+1.6*(G.bag.length/Math.max(1,p.bagCap)) : 0.45;
  if(!BS.startClimb(p,dir,1.2)) return false;
  G.climb=p.climb;
  /* Biscuit hops the steps right behind you */
  var d=G.dog;
  if(d.floor!==p.floor||Math.abs(d.x-p.x)>260){ d.floor=p.floor; d.x=p.x-p.face*48; }
  if(BS.startClimb(d,dir,1.05)){
    var travel=p.climb.endX>=p.climb.footX?1:-1;
    d.climb.footX-=travel*22; d.climb.endX-=travel*46; /* a step behind */
    d.climb.t=-0.15; /* sets off a beat after you */
  }
  BS.audio.step();
  return true;
};
BS.finishPlayerClimb = function(){
  var G=BS.G, p=G.player, dir=G.climb?G.climb.dir:0;
  G.climb=null; G.stairCd=0.35;
  p.energy=clamp(p.energy-(G.climbCost||0),0,100);
  G.explored[BS.roomKey(p.floor,p.x)]=true;
  if(BS.ui&&BS.ui.floorFlash) BS.ui.floorFlash(BS.FLOOR_NAME[p.floor]);
  BS.toast(BS.FLOOR_NAME[p.floor]+" — "+BS.roomName(p.floor,p.x)+
    (dir>0?" · ⚡-"+(G.climbCost||0).toFixed(1):""));
  G.climbCost=0;
  BS.save();
};
/* ---- v2.2.0 flashlight: ONE direction, where you face. Behind you
   is pitch dark. The beam sweeps smoothly when you turn, tilts with
   the joystick, aims at what you search, points up/down the stairs,
   wobbles in your mouth while you carry a bucket, and narrows +
   flickers as the battery dies. ---- */
BS.angDiff = function(a,b){
  var d=a-b;
  while(d>Math.PI) d-=Math.PI*2;
  while(d<=-Math.PI) d+=Math.PI*2;
  return d;
};
BS.beamOrigin = function(){
  var G=BS.G, p=G.player;
  var x=p.climb?p.drawX:p.x, y=p.climb?p.drawY:BS.groundY(p.floor);
  if(G.carryBucket||G.bucketAnim) return {x:x+p.face*16,y:y-64}; /* in your mouth */
  if(G.search) return {x:x+p.face*26,y:y-39}; /* far hand, aimed into the opening */
  return {x:x+p.face*20,y:y-46};
};
BS.beamTargetAngle = function(){
  var G=BS.G, p=G.player, o=BS.beamOrigin();
  if(G.climb&&p.climb){
    var c=p.climb;
    if(c.t/c.dur>=0.18) return Math.atan2((c.toY-c.fromY)*0.92,(c.endX-c.footX)*2.1);
    return p.face>0?0:Math.PI;
  }
  if(G.search){
    var tx=G.search.c?G.search.c.x:(G.search.car?G.search.car.x-72:120);
    return Math.atan2((BS.groundY(p.floor)-38)-o.y,tx-o.x);
  }
  if(G.bucketAnim&&G.bucketAnim.kind==="pour"){
    var lay=BS.flatLayout(G.bucketAnim.side);
    return Math.atan2((BS.groundY(p.floor)-44)-o.y,lay.bath-o.x);
  }
  var tilt=0;
  if(Math.abs(BS.input.dy)>0.15) tilt=p.face*BS.input.dy*0.26; /* joystick tilt, max ~15deg */
  if(G.carryBucket) tilt+=p.face*(0.10+(p.moving?Math.sin(p.walk*1.7)*0.11:Math.sin((p.beamT||0)*2.6)*0.05));
  else if(G.bucketAnim) tilt+=p.face*0.34; /* looking down at the bucket */
  else if(p.atkT>0){ var prog=BS.clamp(1-p.atkT/(p.atkDur||0.38),0,1); tilt+=p.face*(-0.55+prog*1.05); }
  else if(p.moving) tilt+=Math.sin(p.walk)*0.045; /* hand sway */
  else tilt+=Math.sin((p.beamT||0)*1.9)*0.018;    /* idle breathing sway */
  return (p.face>0?0:Math.PI)+tilt;
};
BS.updateBeam = function(dt){
  var G=BS.G; if(!G) return;
  var p=G.player;
  p.beamT=(p.beamT||0)+dt;
  G.beamToastCd=Math.max(0,(G.beamToastCd||0)-dt);
  if(p.beamAng==null) p.beamAng=p.face<0?Math.PI:0;
  var diff=BS.angDiff(BS.beamTargetAngle(),p.beamAng);
  /* turning right round: sweep the way you are aiming (up/down) */
  if(Math.abs(diff)>2.4){
    if(BS.input.dy<-0.2&&diff>0) diff-=Math.PI*2;       /* sweep up over your head */
    else if(BS.input.dy>0.2&&diff<0) diff+=Math.PI*2;  /* sweep down past your feet */
  }
  var step=diff*Math.min(1,dt*14);
  step=BS.clamp(step,-dt*16,dt*16); /* snappy sweep: full turn in ~0.2s */
  p.beamAng+=step;
  /* low battery: the beam stutters, worse as it dies */
  if(p.light==="flashlight"&&G.power<28&&G.power>0){
    p.flickerDur=Math.max(0,(p.flickerDur||0)-dt);
    if(p.flickerDur>0) p.beamFlicker=0.22+Math.random()*0.42;
    else{
      p.beamFlicker=Math.min(1,(p.beamFlicker==null?1:p.beamFlicker)+dt*9);
      var rate=G.power<10?2.6:(G.power<18?1.5:0.75);
      if(Math.random()<dt*rate){ p.flickerDur=0.05+Math.random()*0.15;
        if(BS.audio&&Math.random()<0.5) BS.audio.click(false); }
    }
    if(G.power<15) p.beamFlicker*=0.9+Math.random()*0.1;
  }else p.beamFlicker=1;
};
BS.flashlightParams = function(){
  var G=BS.G, p=G.player, o=BS.beamOrigin();
  var on=p.light==="flashlight"&&G.power>0&&!G.sleep&&!G.over;
  var up=!!p.flashlightUpgrade;
  var batt=BS.clamp(G.power/35,0,1); /* dying battery = short, narrow, dim */
  var len=(up?300:250)*(0.70+0.30*batt);    /* v2.2.1: shorter, fits inside one room */
  var half=(up?0.40:0.36)*(0.80+0.20*batt); /* ~41deg cone, ~46deg upgraded */
  if(G.carryBucket){ len*=0.82; half*=0.70; } /* mouth-held: narrower, wobblier */
  else if(G.bucketAnim) half*=0.8;
  return {on:on,ang:p.beamAng==null?(p.face<0?Math.PI:0):p.beamAng,
    len:len,half:half,ox:o.x,oy:o.y,upgrade:up,
    bright:(0.50+0.50*batt)*(p.beamFlicker==null?1:p.beamFlicker)};
};
BS.inBeam = function(floor,x,y){
  var G=BS.G, bp=BS.flashlightParams();
  if(!bp.on) return false;
  var p=G.player;
  var climbFloors=p.climb?[p.climb.from,p.climb.to]:[p.floor];
  if(climbFloors.indexOf(floor)<0) return false;
  var dx=x-bp.ox, dy=y-bp.oy, dist=Math.hypot(dx,dy);
  if(dist>bp.len||dist<8) return false;
  if(Math.abs(BS.angDiff(Math.atan2(dy,dx),bp.ang))>bp.half) return false;
  /* walls / closed doors block the beam; an open doorway lets a
     wedge of it spill through — nothing leaks around the frame */
  var blocked=false;
  G.doors.forEach(function(d){
    if(d.floor!==floor) return;
    if((bp.ox-d.x)*(x-d.x)>=0) return; /* same side of the partition */
    if(!d.open&&(d.anim||0)<0.3){ blocked=true; return; }
    var t=(d.x-bp.ox)/(x-bp.ox), ry=bp.oy+dy*t, gy=BS.groundY(floor);
    if(ry<gy-108||ry>gy+4) blocked=true;
  });
  return !blocked;
};
BS.toggleLight = function(){
  var G=BS.G, p=G.player; if(!G||G.over) return;
  if(p.light!=="flashlight"&&G.power<=0){
    BS.toast("🔋 No power! Sunny day, solar panel or a battery first.");
    BS.audio.bad(); return;
  }
  p.light=p.light==="flashlight"?"off":"flashlight";
  BS.audio.click(p.light==="flashlight");
  if(p.light==="flashlight") p.beamAng=BS.beamTargetAngle(); /* snap to facing on switch-on */
  BS.toast(p.light==="off"
    ? "🌑 Flashlight off — sneaky… and blind. Listen."
    : "🔦 Flashlight on — beam points where you face (🔋"+Math.round(G.power)+"%)"+
      (G.power<28?" ⚠️ battery dying — beam will flicker!":""));
};
BS.toggleSneak = function(){
  var p=BS.G.player; p.sneak=!p.sneak;
  BS.toast(p.sneak?"🤫 Sneaking — slow, hard to spot":"🚶 Normal walking");
};
BS.isSneaking = function(){
  var p=BS.G.player;
  return !!p.sneak || (p.moving && BS.input.mag>0.05 && BS.input.mag<0.58);
};
/* How far away enemies can spot you. Your beam gives you away to
   whoever it points at; behind the beam you are just a faint spill
   of light. Dark + sneaky = nearly invisible. */
BS.detectionRadius = function(e){
  var p=BS.G.player, base=BS.isNight()?250:340;
  var m=1;
  if(p.light==="flashlight"){
    var bp=BS.flashlightParams();
    if(e&&e.floor===p.floor&&Math.sign(e.x-p.x)===Math.sign(Math.cos(bp.ang))&&
       Math.abs(e.x-p.x)<bp.len+90) m*=1.72;   /* lit up / silhouetted in your own beam */
    else m*=0.92;                              /* behind you: only spill glow */
  }
  else if(BS.isNight()) m*=0.62;          /* no light at night: silhouettes only */
  if(BS.isSneaking()) m*=0.42;
  if(BS.G.weather==="rain") m*=0.85;
  return base*m;
};

BS.use = function(){
  var G=BS.G, p=G.player;
  if(!G||G.over||G.paused||G.search||G.climb||G.sleep||G.bucketAnim||G.knock||G.pry||G.wrap) return;
  BS.audio.unlock();
  var ctx=BS.context();
  if(!ctx){ BS.toast("Nothing here. Explore a room, search furniture."); return; }
  if(ctx.kind==="talk"){ G.stats.talks++; BS.logName("talks",ctx.nb.name); BS.ui.openDialogue(ctx.nb); }
  else if(ctx.kind==="bed"){ if(G.carryBucket) BS.toast("🪣 Set the bucket down before bed."); else BS.ui.openSleep("home"); }
  else if(ctx.kind==="mattress"){ if(G.carryBucket) BS.toast("🪣 Set the bucket down before napping."); else BS.ui.openSleep("mattress"); }
  else if(ctx.kind==="bucket"){ BS.startLiftBucket(p.floor,ctx.side); }
  else if(ctx.kind==="dropbucket"){ BS.startLiftBucket(p.floor,null,ctx.drop); }
  else if(ctx.kind==="placebucket"){ BS.startPlaceBucket(p.floor,ctx.side); }
  else if(ctx.kind==="setdownbucket"){ BS.setDownBucket(); }
  else if(ctx.kind==="bucketfull"){ BS.toast("🪣 Hands full — pour or set down your bucket first."); }
  else if(ctx.kind==="balconydoor"){ BS.toggleBalconyDoor(p.floor,ctx.side); }
  else if(ctx.kind==="nbbed"){ BS.audio.bad();
    BS.toast("🛏️ That's "+(ctx.nb?ctx.nb.name:"your neighbour")+"'s bed. Even in a blackout, some lines you don't cross."); }
  else if(ctx.kind==="storage"){ BS.ui.openStorage(); }
  else if(ctx.kind==="journal"){ if(BS.ui&&BS.ui.openJournalHome) BS.ui.openJournalHome(); }
  else if(ctx.kind==="doghide"){ BS.audio.whimper();
    BS.toast("🐶 Biscuit is hiding under the bed, recovering (🐾"+Math.round(G.dog.hp)+"%). Feed him from your BAG to help him heal faster."); }
  else if(ctx.kind==="tub"){
    if(G.carryBucket&&G.carryBucket.level>=0.05) BS.startPourBucket(p.floor,ctx.side);
    else if(BS.ui&&BS.ui.openTub) BS.ui.openTub(p.floor,ctx.side);
  }
  else if(ctx.kind==="elevator"){ BS.audio.bad(); BS.toast("🛗 *click* …nothing. Elevator has no power — blackout! Stairs it is."); }
  else if(ctx.kind==="car") BS.startSearchCar(ctx.car);
  else if(ctx.kind==="frontdoor"){ BS.audio.door(); BS.toast("Locked tight. Outside is for another day… (coming in a future update)"); }
  else if(ctx.kind==="container") BS.startSearch(ctx.c);
  else if(ctx.kind==="ground") BS.pickupGround(ctx.ground);
  else if(ctx.kind==="door") BS.toggleDoor(ctx.door);
  else if(ctx.kind==="farm") BS.farmAction(ctx.plot);
  else if(ctx.kind==="tank") BS.tankValve();
  else if(ctx.kind==="solarinstall") BS.installSolar();
  else if(ctx.kind==="tv"){
    if(G.powerOn&&BS.ui&&BS.ui.openTVNews) BS.ui.openTVNews();
    else { BS.audio.bad(); BS.toast("📺 *click* …black screen. No power, no news. Not since the blackout."); }
  }
  else if(ctx.kind==="deadrobber") BS.searchDeadRobber();
  else if(ctx.kind==="stairs"){
    if(p.floor===0) BS.changeFloor(1);
    else if(p.floor===BS.ROOF) BS.changeFloor(-1);
    else if(BS.ui&&BS.ui.openStairs) BS.ui.openStairs();
    else BS.changeFloor(1);
  }
};

BS.toggleDoor = function(door){
  var G=BS.G;
  /* unvisited / neighbour doors: knock first, listen, then decide */
  if(BS.doorNeedsKnock(door)){ BS.startKnock(door); return; }
  if(door.locked){
    if(BS.bagCount("key")>0){ door.locked=false; door.knownLocked=false; door.open=true; door.checked=true;
      BS.audio.creak(); BS.toast("🗝️ Unlocked with the brass key!"); }
    else BS.startPry(door); /* axe chop, or a hint that you need one */
    return;
  }
  door.open=!door.open; BS.audio.creak();
  /* step back half a step if you're standing in the leaf's swing path,
     so the door never sweeps through you (or Biscuit) */
  var p=G.player;
  if(p.floor===door.floor&&Math.abs(p.x-door.x)<58){
    var side=p.x>=door.x?1:-1, target=door.x+side*44;
    if(Math.abs(p.x-target)>6) p.nudgeX=target;
  }
  var d=G.dog;
  if(d.floor===door.floor&&Math.abs(d.x-door.x)<42)
    d.x=door.x+(d.x>=door.x?1:-1)*50;
};
/* the dead robber in B2: searchable once, respectful, not gory */
BS.searchDeadRobber = function(){
  var G=BS.G;
  if(G.carryBucket){ BS.toast("🪣 Hands full with the bucket — set it down first."); return; }
  if(G.deadRobberSearched){ BS.audio.empty();
    BS.toast("🧢 Nothing left on him. Biscuit whines softly. Rest in peace, whoever you were."); return; }
  G.player.face=120>=G.player.x?1:-1;
  G.search=BS.searchSpot({special:"deadrobber",dur:2.0},120-G.player.face*58);
  G.dog.bubble="Whine… 🐾"; G.dog.bubbleT=2.4;
  BS.audio.whimper();
};
BS.finishDeadRobber = function(){
  var G=BS.G;
  G.deadRobberSearched=true;
  BS.secretFound("deadrobber","Found a dead robber in B2. Took his knife and his note. Biscuit whined.");
  BS.logPlace("B2 parking");
  ["knife","canned","note"].forEach(function(id){
    if(!BS.addToBag(id)) BS.dropOnGround(id,0,120+rand(-40,40));
    else BS.logLoot(id);
  });
  G.stats.loot+=3;
  BS.audio.pickup();
  BS.toast("🧢 On him: 🔪 kitchen knife, 🥫 canned food, 📝 a crumpled note. (Bag full? Check the floor.) Read the note in your BAG.",6200);
  BS.save();
};
/* v2.2.3: where to kneel for a search — step to the spot (walk cycle
   if it's a few paces), then kneel. Body clear of the furniture. */
BS.searchSpot = function(sr,toX){
  var p=BS.G.player;
  sr.t=0; sr.sndT=0; sr.fromX=p.x;
  sr.toX=clamp(toX,30,BS.W-30);
  sr.stepDur=clamp(Math.abs(sr.toX-p.x)/250,0.16,0.85);
  return sr;
};
/* ---------- underground parking cars (search once, never refill) ---------- */
BS.startSearchCar = function(car){
  var G=BS.G;
  if(G.carryBucket){ BS.toast("🪣 Hands full with the bucket — set it down to search."); return; }
  if(BS.carEmpty(car)){ BS.audio.empty(); BS.toast("🚗 Empty. Cars don't refill."); return; }
  if(BS.remainingOf(car).length){ /* left behind earlier: same items, no re-roll */
    if(BS.ui&&BS.ui.openLoot) BS.ui.openLoot({kind:"car",car:car});
    return; }
  if(car.locked && BS.bagCount("axe")<=0 && G.player.weapon!=="axe"){
    BS.audio.bad(); BS.toast("🔒 Locked car. Need an axe to chop it open — 🪓 B1 maintenance corner."); return;
  }
  if(car.locked) BS.toast("🪓 Chopping the locked car open…");
  G.player.face=1; /* the boot is at the car's left end — kneel in front of it */
  G.search=BS.searchSpot({car:car,dur:1.7},car.x-122);
  BS.audio.lid(); BS.audio.rummage();
};
BS.finishSearchCar = function(car){
  var G=BS.G;
  if(Array.isArray(car.remaining)) return; /* already revealed — never re-roll */
  car.searched=true; car.locked=false;
  BS.today().cars++; BS.logPlace(BS.FLOOR_NAME[car.floor]+" parking");
  car.remaining=car.loot.map(function(id){ return BS.normalizeLoot(id); });
  BS.audio.pickup();
  BS.save();
  if(BS.ui&&BS.ui.openLoot) BS.ui.openLoot({kind:"car",car:car});
  else BS.toast("🚗 Car boot: "+BS.lootSummary(car.remaining));
  if(car.alarmed){
    car.alarmed=false; BS.today().alarm=true; BS.audio.bad();
    BS.toast("🚨 CAR ALARM! Noise echoes through the parking… something heard that.");
    /* alarm attracts the nearest mutant / a robber */
    var m=G.enemies.filter(function(e){return e.kind==="mutant";})
      .sort(function(a,b){return Math.abs(a.floor-car.floor)-Math.abs(b.floor-car.floor);})[0];
    if(m){ m.aggro=true; m.homeX=car.x; }
    else BS.ensureMutants();
  }
  BS.save();
};
/* ---------- bathtubs: rain-water storage in EVERY flat (30L) ----------
   Bottles fill from tubs. Bucket water only gets here by carrying
   the bucket and pouring (BS.startPourBucket) — never into bottles. */
BS.tubStealCheck = function(f,side,what){
  var occ=BS.flatOccupant(f,side);
  if(!occ||occ==="you") return "";
  var nb=BS.neighbourById(occ);
  if(nb&&nb.friend>0){ nb.friend--;
    return " "+nb.name+" notices you "+what+" their tub water. Friendship -1."; }
  return "";
};
BS.tubFillBottle = function(f,side){
  var G=BS.G; f=(f==null?BS.HOME.floor:f); side=side||"L";
  var litres=BS.getTub(f,side);
  if(litres<10){ BS.toast("🛁 Need 10L in the tub to fill a bottle (now "+BS.fmtL(litres)+")."); return; }
  if(BS.bagFull()){ BS.toast("🎒 Bag full — water stays in the tub."); return; }
  BS.setTub(f,side,litres-10); BS.addToBag("water");
  BS.audio.pickup();
  BS.toast("💧 Filled a bottle from "+BS.flatDisplayName(f,side).toLowerCase()+" tub → "+BS.fmtL(BS.getTub(f,side))+" left"+
    BS.tubStealCheck(f,side,"taking"));
  BS.save(); if(BS.ui) BS.ui.refreshPanels();
};
BS.tubDrink = function(f,side){
  var G=BS.G,p=G.player; f=(f==null?BS.HOME.floor:f); side=side||"L";
  var litres=BS.getTub(f,side);
  if(litres<2){ BS.toast("🛁 Tub too empty to drink from."); return; }
  if(p.thirst>95){ BS.toast("Not thirsty."); return; }
  BS.setTub(f,side,litres-2); p.thirst=clamp(p.thirst+25,0,100);
  if(BS.isSick()) BS.addRecovery(1);
  BS.audio.drink();
  BS.toast("💧 Drank rain water from "+BS.flatDisplayName(f,side).toLowerCase()+" tub (+25 thirst) → "+BS.fmtL(BS.getTub(f,side))+" left"+
    BS.tubStealCheck(f,side,"drinking"));
  BS.save(); if(BS.ui) BS.ui.refreshPanels();
};
BS.tubBath = function(f,side){
  var G=BS.G,p=G.player; f=(f==null?BS.HOME.floor:f); side=side||"L";
  var litres=BS.getTub(f,side);
  if(litres<12){ BS.toast("🛁 Need at least 12L for a bath (now "+BS.fmtL(litres)+"). Pour more rain buckets!"); return; }
  BS.setTub(f,side,litres-10); BS.today().bath=true;
  if(BS.isSick()) BS.addRecovery(2); /* warm bath comforts a fever */
  p.energy=clamp(p.energy+25,0,100); p.hp=clamp(p.hp+10,0,100);
  p.hunger=clamp(p.hunger-4,0,100);
  G.dog.bubble="🫧"; G.dog.bubbleT=2; G.dog.happy=clamp(G.dog.happy+8,0,100);
  BS.audio.good(); BS.audio.splash();
  BS.toast("🛁 Bath! Splash splash 🫧 +25⚡ +10❤️ · tub "+BS.fmtL(BS.getTub(f,side))+" left. Biscuit shakes water everywhere."+
    BS.tubStealCheck(f,side,"bathing in"));
  BS.save(); if(BS.ui) BS.ui.refreshPanels();
};
/* Feeding happens ONLY from the BAG (🐶 Feed next to a food item).
   No distance check: wherever the dog is in the building, he gets fed. */
BS.feedDog = function(id){
  var G=BS.G, d=G.dog;
  if(!id || BS.bagCount(id)<=0){ BS.toast("🎒 No such food in your bag."); return; }
  if(d.hunger>=95&&d.hp>=92){ BS.toast("🐶 Biscuit is full. Tail wagging! (food kept)"); return; }
  BS.removeFromBag(id); BS.today().fedDog++;
  d.hunger=clamp(d.hunger+(id==="dogfood"?55:30),0,100);
  var healed=Math.min(d.maxHp-d.hp,id==="dogfood"?26:16);
  d.hp=clamp(d.hp+healed,0,d.maxHp);
  d.happy=clamp(d.happy+25,0,100); d.bubble="♥"; d.bubbleT=1.8;
  BS.audio.eat(); BS.audio.yip();
  BS.toast("🐶 Biscuit happily eats the "+BS.ITEMS[id].name+". Hunger "+Math.round(d.hunger)+"%"+
    (healed>0.5?" · 🐾 +"+Math.round(healed)+" HP ("+Math.round(d.hp)+"%)":"")+
    (d.state==="hide"?" · still hiding, but stronger":""));
  BS.save();
  if(BS.ui) BS.ui.refreshPanels();
};

BS.startSearch = function(c){
  var G=BS.G;
  if(G.carryBucket){ BS.toast("🪣 Hands full with the bucket — set it down to search."); return; }
  if(BS.containerEmpty(c)){
    BS.audio.empty();
    BS.toast(c.owner?"Empty — "+(BS.neighbourById(c.owner)||{}).name+" has no stock left. They need to scavenge (or your help)."
                    :"Empty. Looted cabinets don't refill — this flat is picked clean.");
    return;
  }
  if(BS.remainingOf(c).length){ /* left behind earlier: same items, no re-roll */
    if(BS.ui&&BS.ui.openLoot) BS.ui.openLoot({kind:"container",c:c});
    return; }
  /* stealing in front of a neighbour */
  var owner=G.neighbours.filter(function(n){return n.home===BS.roomKey(c.floor,c.x);})[0];
  if(owner && owner.floor===G.player.floor && BS.groupAt(owner.floor,owner.x)===BS.groupAt(c.floor,c.x)){
    owner.friend=Math.max(0,owner.friend-1);
    BS.audio.bad(); BS.toast("😠 "+owner.name+" saw you stealing! Friendship -1");
  }
  G.player.face=c.x>=G.player.x?1:-1; /* face what you're searching */
  /* stand IN FRONT of the cabinet (56px off its centre): only the
     hands/forearms reach in, the body never overlaps the furniture */
  G.search=BS.searchSpot({c:c,dur:1.5},c.x-G.player.face*56);
  BS.audio.lid(); BS.audio.rummage();
};
BS.finishSearch = function(c){
  var G=BS.G;
  if(c.owner){
    /* a neighbour's cabinet = their real stock. Taking from it starves them.
       Bag full? It stays with them — nothing is taken or lost. */
    var n=BS.neighbourById(c.owner);
    if(!n||(n.stockFood+n.stockWater)<=0){ BS.toast("Empty."); return; }
    BS.logName("stole",n.name);
    if(BS.G.trespass&&BS.G.trespass.id===n.id) BS.trespassTook(1);
    BS.audio.pickup();
    if(BS.ui&&BS.ui.openLoot) BS.ui.openLoot({kind:"owner",c:c});
    return;
  }
  if(Array.isArray(c.remaining)) return; /* already revealed — never re-roll */
  c.searched=true; c.searchedDay=G.day;
  BS.logPlace(BS.flatLabel(c.floor,BS.groupAt(c.floor,c.x)));
  c.remaining=[];
  if(c.fixed){ c.remaining=c.loot.map(function(id){ return BS.normalizeLoot(id); }); }
  else{
    var n=1+(Math.random()<0.55?1:0)+(Math.random()<0.22?1:0);
    for(var i=0;i<n;i++) c.remaining.push(BS.normalizeLoot(pick(c.loot)));
  }
  BS.audio.pickup(); BS.save();
  if(BS.ui&&BS.ui.openLoot) BS.ui.openLoot({kind:"container",c:c});
  else BS.toast("Found: "+BS.lootSummary(c.remaining));
};

/* ---------- items from bag ---------- */
BS.useItem = function(id){
  var G=BS.G, p=G.player, it=BS.ITEMS[id];
  if(!it) return;
  if(it.food){ if(p.hunger>95){BS.toast("You're full.");return;} p.hunger=clamp(p.hunger+it.food,0,100); BS.removeFromBag(id); BS.audio.eat();
    if(BS.isSick()) BS.addRecovery(1.2);
    BS.toast("🍗 Ate "+it.name+(BS.isSick()?" · 🤒 recovery "+Math.round(G.sick?G.sick.recovery:100)+"%":"")+"."); }
  else if(it.drink){ if(p.thirst>95){BS.toast("Not thirsty.");return;} p.thirst=clamp(p.thirst+it.drink,0,100); BS.removeFromBag(id); BS.audio.drink();
    if(BS.isSick()) BS.addRecovery(0.8);
    BS.toast("💧 Drank water"+(BS.isSick()?" · 🤒 recovery "+Math.round(G.sick?G.sick.recovery:100)+"%":"")+"."); }
  else if(id==="medicine"&&BS.isSick()){
    var sinceMed=BS.absMin()-G.sick.lastMedAbs;
    if(sinceMed<12*60){ BS.audio.bad();
      BS.toast("💊 Too soon for another dose — wait ~"+Math.ceil((12*60-sinceMed)/60)+"h. Sleep, eat, drink meanwhile."); return; }
    G.sick.lastMedAbs=BS.absMin();
    BS.removeFromBag(id); p.hp=clamp(p.hp+20,0,100); BS.audio.good();
    BS.addRecovery(16);
    BS.toast(G.sick?"💊 Medicine down. Fever eases — 🤒 recovery "+Math.round(G.sick.recovery)+"%":"💊 Medicine down. Fever broken!",5200);
  }
  else if(id==="bandage"&&G.injured&&!G.injured.treated){
    BS.removeFromBag(id); p.hp=clamp(p.hp+10,0,100); BS.treatInjury(false); }
  else if(id==="bandage"&&G.injured&&G.injured.treated){
    BS.toast("🩹 Already bandaged — healing "+Math.round(G.injured.heal)+"%. Save the spare."); return; }
  else if(id==="firstaid"){
    var usedKit=false;
    if(G.injured&&!G.injured.treated){ BS.treatInjury(true); usedKit=true; }
    if(BS.isSick()&&BS.absMin()-G.sick.lastMedAbs>=12*60){
      G.sick.lastMedAbs=BS.absMin(); BS.addRecovery(16); usedKit=true; }
    if(!usedKit&&p.hp>97){ BS.toast("🧰 Save the first-aid kit for a wound or a fever."); return; }
    BS.removeFromBag(id); p.hp=clamp(p.hp+40,0,100); BS.audio.good();
    if(!G.injured) BS.toast("🧰 First-aid kit used. +40 HP"+(BS.isSick()?" · recovery "+Math.round(G.sick.recovery)+"%":"")+".");
  }
  else if(it.heal){ if(p.hp>97&&id!=="medicine"){BS.toast("HP already full.");return;}
    if(id==="medicine"&&p.hp>97){ BS.toast("💊 Save the medicine — a fever after day 30 is when you'll beg for it."); return; }
    p.hp=clamp(p.hp+it.heal,0,100); BS.removeFromBag(id); BS.audio.good(); BS.toast("❤️ +"+it.heal+" HP"); }
  else if(it.power){ G.power=clamp(G.power+it.power,0,100); BS.removeFromBag(id); BS.audio.pickup(); BS.toast("🔋 Power +30% → "+Math.round(G.power)+"%"); }
  else if(id==="torch"||id==="lantern"){ p.flashlightUpgrade=true; BS.removeFromBag(id);
    p.light="flashlight"; BS.audio.click(true);
    BS.toast("🔦 Bright flashlight! Wider, longer beam — still only where you face."); }
  else if(id==="bat"||id==="pipe"||id==="axe"||id==="knife"){ p.weapon=id;
    BS.toast(it.icon+" Equipped "+it.name+" (dmg "+BS.WEAPON_DMG[id]+
      (id==="knife"?" · fast swings":id==="bat"?" · long reach":
       id==="axe"?" · DEVASTATING, slow swing · chops locked doors":"")+")"); }
  else if(id==="solarpanel"){ BS.installSolar(); }
  else if(id==="soil"){ BS.toast("🪴 Take the soil to a rooftop farm plot and USE the plot."); }
  else if(id==="seeds"){ BS.toast("🌱 Plant these in a soil plot on the roof farm."); }
  else if(id==="note"){ BS.toast("📝 “Day 40-ish. Padlocks everywhere — maintenance corner, B1 parking, has an axe. Chop through! Roof tank valve fills every tub. Tell Biscuit—” …it trails off.",8000); }
  else if(id==="bigbag"){ p.bagCap=14; BS.removeFromBag(id); BS.audio.good(); BS.toast("🎒 Backpack upgraded: 14 slots!"); }
  else if(id==="bucket2"){ G.bucketCap=10; G.bucketRate=2;
    var hb=BS.bucketAt(BS.HOME.floor,"L"); hb.cap=10;
    if(G.carryBucket&&G.carryBucket.fromKey===BS.HOME.floor+"-L") G.carryBucket.cap=10;
    BS.syncHomeBucket(); BS.removeFromBag(id); BS.audio.good();
    BS.toast("🪣 Big rain bucket on your balcony — holds 10L, fills faster!"); }
  else if(id==="solar2"){ G.solarRate=2; BS.removeFromBag(id); BS.audio.good(); BS.toast("☀️ Solar panel upgraded on your balcony railing: 2× charging!"); }
  else if(id==="lockparts"){
    if(G.barricade>=3){ BS.toast("Door already max barricaded."); return; }
    G.barricade++; BS.removeFromBag(id); BS.audio.door();
    BS.toast("🔩 Barricade level "+G.barricade+"/3 — robbers will struggle!");
  }
  else if(id==="dogfood"){ BS.feedDog("dogfood"); }
  else if(id==="key"){ BS.toast("Use it on a locked door (press USE at the door)."); }
  else if(id==="fuel"){ BS.toast("⛽ Fuel — neighbours trade well for this."); }
  else if(id==="scrap"){ BS.toast("Trade scrap with a friendly neighbour."); }
  BS.save();
  if(BS.ui) BS.ui.refreshPanels();
};
BS.dropItem = function(id){
  var p=BS.G.player;
  if(BS.removeFromBag(id)){
    BS.dropOnGround(id,p.floor,p.x+p.face*20);
    BS.toast("Dropped "+BS.ITEMS[id].icon+" here — pick it back up anytime.");
    BS.save(); if(BS.ui) BS.ui.refreshPanels();
  }
};

/* wood chips / sparks flying off an axe chop */
BS.spawnFx = function(kind,x,floor,n){
  var G=BS.G; if(!G) return;
  G.fx=G.fx||[];
  for(var i=0;i<(n||10);i++)
    G.fx.push({kind:kind,x:x+(Math.random()-0.5)*10,y:BS.groundY(floor)-30-Math.random()*46,
      vx:(Math.random()-0.5)*230,vy:-60-Math.random()*190,t:0,dur:0.45+Math.random()*0.4,
      rot:Math.random()*6.28,floor:floor});
  if(G.fx.length>140) G.fx.splice(0,G.fx.length-140);
};

/* ---------- combat ---------- */
BS.hit = function(){
  var G=BS.G, p=G.player;
  if(!G||G.over||G.paused||p.atkT>0||G.climb||G.search||G.sleep||G.bucketAnim||G.knock||G.pry||G.wrap) return;
  if(G.carryBucket){ BS.toast("🪣 Both hands on the bucket — set it down to fight!"); return; }
  BS.audio.unlock();
  p.atkT=p.atkDur=BS.WEAPON_CD[p.weapon]||0.38;
  BS.audio.swing(p.weapon); /* whoosh; crack if a weapon connects below */
  var dmg=(BS.WEAPON_DMG[p.weapon]||8)*(G.injured?(G.injured.treated?0.8+0.2*G.injured.heal/100:0.65):1);
  dmg=Math.round(dmg);
  /* Forgiving: generous arm+weapon range, auto-face the nearest PERSON
     (robber, mutant or neighbour — never the dog) roughly in front. */
  var targets=[];
  G.enemies.forEach(function(e){ if(e.floor===p.floor) targets.push({o:e,kind:e.kind}); });
  G.neighbours.forEach(function(n){ if(n.floor===p.floor) targets.push({o:n,kind:"neighbour"}); });
  var best=null,bestD=1e9;
  targets.forEach(function(t){
    var dx=t.o.x-p.x, d=Math.abs(dx);
    var inFront=(Math.sign(dx||p.face)===p.face)||d<78;
    if(d<(BS.WEAPON_RANGE[p.weapon]||96)+16&&inFront&&d<bestD){ best=t; bestD=d; }
  });
  if(!best){
    if(p.weapon==="axe"){ /* axe bites the floor/wall: sparks + thunk */
      BS.audio.chop(); G.shakeT=0.14;
      BS.spawnFx("spark",p.x+p.face*74,p.floor,12);
      if(Math.random()<0.4) BS.toast("🪓 CHUNK! The axe bites the floor — nobody in reach, get closer.");
    }else if(Math.random()<0.35) BS.toast("👊 Whoosh! Nobody in reach — get closer, face them.");
    return;
  }
  if(p.weapon==="axe"){ BS.audio.chop(); G.shakeT=0.20;
    BS.spawnFx("chip",best.o.x,p.floor,10); }
  else BS.audio.hit();
  var o=best.o;
  p.face=o.x>=p.x?1:-1;
  o.hp-=dmg; o.flash=0.18; o.x+=p.face*(p.weapon==="axe"?82:34); /* axe: big knockback */
  if(best.kind==="mutant"){ o.aggro=true; BS.audio.mutantScreech(); BS.toast((p.weapon==="axe"?"🪓 CHOP! Devastating hit on the mutant! -":"👊 Hit the mutant! -")+dmg+" HP ("+Math.max(0,Math.round(o.hp))+"/"+o.maxHp+")"); }
  else if(best.kind==="robber"){
    o.aggro=true; BS.audio.robberYelp();
    var drop=pick(["canned","water","battery","scrap"]);
    if(BS.addToBag(drop)) BS.toast((p.weapon==="axe"?"🪓 CHOP! Devastating hit! -":"👊 Hit the robber! -")+dmg+" HP — he drops "+BS.ITEMS[drop].icon+" and runs!");
    else { BS.dropOnGround(drop,o.floor,o.x);
      BS.toast((p.weapon==="axe"?"🪓 CHOP! -":"👊 Hit the robber! -")+dmg+" HP — 🎒 bag full, "+BS.ITEMS[drop].icon+" left on the floor here!"); }
    o.flee=true;
    BS.awardRobberHelp(o); /* drove him off — neighbours remember */
  }else{ /* neighbour — real consequences */
    o.hitCount=(o.hitCount||0)+1; BS.logName("hitNeighbour",o.name);
    var before=o.friend;
    o.friend=Math.max(0,o.friend-(p.weapon==="axe"?3:2)); /* axe on a neighbour: big trust loss */
    BS.audio.grunt(); BS.audio.bad();
    BS.toast("😱 You "+(p.weapon==="axe"?"chopped":"hit")+" "+o.name+"! -"+dmg+" HP · friendship "+before+"♥ → "+o.friend+"♥");
    /* witnesses lose opinion too */
    G.neighbours.forEach(function(n){
      if(n!==o&&n.floor===p.floor&&BS.groupAt(n.floor,n.x)===BS.groupAt(p.floor,p.x)&&n.friend>0){
        n.friend--; BS.toast("👀 "+n.name+" saw that! Friendship -1");
      }
    });
    if(o.hitCount>=2&&Math.abs(o.x-p.x)<90){
      BS.hurtPlayer(6,o.x,"Beaten up by "+o.name+". Awkward.");
      BS.toast("🏏 "+o.name+" fights back! (-6 HP) Stop hitting neighbours!");
    }
    o.state="flee"; o.lockT=90;
    if(o.hp<=25){ o.hp=25; o.weak=true; BS.toast("😩 "+o.name+" is badly hurt and limps home…"); }
  }
  BS.checkEnemyDeaths();
  BS.save();
};
BS.checkEnemyDeaths = function(){
  var G=BS.G;
  G.enemies=G.enemies.filter(function(e){
    if(e.hp>0) return true;
    G.stats.kills++;
    if(e.kind==="mutant") BS.today().mutantKills++;
    else { BS.today().robberKills++; BS.awardRobberHelp(e); }
    var drop=pick(e.kind==="robber"?["canned","water","battery","scrap","knife"]:["medicine","bandage","scrap","battery"]);
    if(BS.addToBag(drop)) BS.toast((e.kind==="robber"?"🧢 Robber":"👁️ Mutant")+" down! Dropped "+BS.ITEMS[drop].icon+" "+BS.ITEMS[drop].name);
    else { BS.dropOnGround(drop,e.floor,e.x);
      BS.toast("Enemy down! 🎒 Bag full — "+BS.ITEMS[drop].icon+" "+BS.ITEMS[drop].name+" left on the floor here."); }
    BS.audio.good(); BS.save();
    return false;
  });
};
BS.hurtPlayer = function(dmg,fromX,cause){
  var p=BS.G.player;
  if(p.hurtT>0) return;
  /* fights wound: mutant claws worst, robbers middling, fists least */
  var injChance=/mutant/i.test(cause||"")?0.45:/robber/i.test(cause||"")?0.28:0.16;
  if(Math.random()<injChance) BS.injurePlayer(/mutant/i.test(cause||"")?"mutant claws":/robber/i.test(cause||"")?"robber attack":"a fight");
  p.hp-=dmg; p.hurtT=0.7; BS.today().hurt+=dmg; BS.audio.grunt();
  if(cause&&/mutant/i.test(cause)) BS.logName("mutantFloors",BS.FLOOR_NAME[p.floor]);
  p.x+= (p.x<fromX?-26:26);
  BS.audio.hurt();
  if(p.hp<=0){ p.hp=0; BS.gameOver(cause); }
};
BS.gameOver = function(cause){
  var G=BS.G;
  if(!G||G.over) return;
  G.over=true; G.sleep=null;
  G.deathCause=cause||"The blackout claimed another one.";
  BS.finaliseJournalDay(G.deathCause); /* last page of the journal */
  BS.archiveJournal(); /* journal survives the save being cleared */
  try{ if(G.day>BS.bestDays()) localStorage.setItem(BS.BEST_KEY,String(G.day)); }catch(e){}
  BS.clearSave(); /* Continue must never resurrect the dead */
  BS.audio.bad(); BS.audio.whimper();
  if(BS.ui) BS.ui.showGameOver();
};

/* ---------- sleep: animated night passing in bed ---------- */
/* You lie in bed under the blanket, Biscuit curled beside it, Zzz
   floating while the clock spins and the window light shifts
   night -> dawn over ~5 seconds. Tap to wake early (less energy).
   A break-in makes Biscuit bark you awake. */
BS.sleep = function(kind){
  var G=BS.G, p=G.player;
  if(!G||G.over||G.sleep) return;
  var poor=(kind==="mattress");
  var wasNight=BS.isNight();
  var startAbs=(G.day-1)*1440+G.minutes;
  var targetAbs, full;
  if(G.minutes>=12*60){ targetAbs=G.day*1440+7*60; full=true; }  /* sleep till 07:00 */
  else { targetAbs=Math.min(startAbs+4*60,(G.day-1)*1440+23*60); full=false; } /* 4h nap */
  var hours=Math.max(0.5,(targetAbs-startAbs)/60);
  var bedFloor=poor?p.floor:BS.HOME.floor;
  var bedSide=poor?BS.groupAt(p.floor,p.x):"L";
  var bedX=BS.flatLayout(bedSide).bed;
  G.sleep={ t:0, dur:full?5.6:3.4, startAbs:startAbs, targetAbs:targetAbs,
    wasNight:wasNight, full:full, events:[], snoreT:0.6, weatherRolled:false,
    energyStart:p.energy, startedAt:Date.now(), crossedMidnight:false,
    poor:poor, bedFloor:bedFloor, bedX:bedX, bedSide:bedSide,
    doorWasOpen:!!(BS.homeDoor()&&BS.homeDoor().open) };
  BS.today().slept=true;
  p.x=bedX; p.floor=bedFloor; p.face=bedSide==="L"?1:-1; p.moving=false;
  var d=G.dog;
  if(d.state!=="hide"){ d.state="follow"; d.floor=bedFloor;
    d.x=bedX+(bedSide==="L"?38:-38); d.face=bedSide==="L"?-1:1; }
  BS.audio.door();
  BS.toast(poor?"😴 You curl up on the bare mattress. Biscuit settles beside you…"
    :full?"😴 You climb into bed. Biscuit curls up beside it…":"😴 Nap time. Biscuit curls up beside the bed…");
  BS.save();
};
BS.wakeSleep = function(reason){
  var G=BS.G; if(!G||!G.sleep) return;
  var sl=G.sleep, p=G.player, d=G.dog;
  var frac=Math.max(0,Math.min(1,sl.t/sl.dur));
  if(reason==="full") frac=1;
  G.sleep=null;
  /* settle the body for however long you actually slept */
  var eCap=sl.poor?82:100; /* mattress sleep never fully restores */
  if(BS.isSick()) eCap=Math.min(eCap,50); /* fever: energy caps at 50, even after sleep */
  p.energy=sl.energyStart<eCap
    ? clamp(sl.energyStart+(eCap-sl.energyStart)*frac*(sl.poor?0.85:1),0,eCap)
    : sl.energyStart;
  p.hunger=clamp(p.hunger-14*frac,0,100);
  p.thirst=clamp(p.thirst-16*frac,0,100);
  if(p.hunger>25&&p.thirst>25) p.hp=clamp(p.hp+18*frac,0,100);
  d.hunger=clamp(d.hunger-12*frac,0,100);
  if(d.state!=="hide") d.hp=clamp(d.hp+22*frac,0,d.maxHp);
  else d.hp=clamp(d.hp+30*frac,0,d.maxHp);
  if(frac>0.65){
    G.neighbours.forEach(function(n){
      n.hunger=clamp(n.hunger-16,0,100); n.thirst=clamp(n.thirst-18,0,100);
      if(n.hunger<55&&n.stockFood>0){ n.stockFood--; n.hunger=clamp(n.hunger+50,0,100); }
      if(n.thirst<55){
        var nSide=n.home.slice(-1), nTub=BS.getTub(n.homeFloor,nSide);
        if(nTub>=2){ BS.setTub(n.homeFloor,nSide,nTub-2); n.thirst=clamp(n.thirst+55,0,100); }
        else if(n.stockWater>0){ n.stockWater--; n.thirst=clamp(n.thirst+55,0,100); }
      }
    });
  }
  /* old overnight risk, only on a full sleep with no real robber event */
  var stoleEvent=sl.events.some(function(e){return /stole/.test(e);});
  if(reason==="full"&&sl.wasNight&&!stoleEvent&&!sl.poor){
    var risk=sl.doorWasOpen?0.45:Math.max(0.05,0.22-G.barricade*0.07);
    if(Math.random()<risk){
      var foods=["canned","water","snack"].filter(function(id){return BS.storageCount(id)>0;});
      if(foods.length){ var id=pick(foods); G.storage[id]--;
        BS.today().robberStole="my "+BS.ITEMS[id].name.toLowerCase();
        sl.events.push("A robber stole 1 "+BS.ITEMS[id].name+" from your storage while you slept!");
        BS.audio.bad();
      }
    }
  }
  if(!sl.weatherRolled) BS.rollWeather(true);
  BS.dailyReset();
  if(reason==="full"&&!BS.isSick()) BS.rollSickness(); /* wake up sick, sometimes */
  if(BS.isSick()) sl.events.push("🤒 Still feverish — recovery "+Math.round(G.sick.recovery)+"%. Medicine, food, water, more sleep.");
  if(G.injured&&!G.injured.treated) sl.events.push("🩸 The wound throbbed all night. Bandage it before it festers.");
  else if(G.injured) sl.events.push("🩹 Wound healing "+Math.round(G.injured.heal)+"%.");
  var hour=G.minutes/60;
  if(hour>=5.5&&hour<9.5) BS.audio.birds();
  BS.audio.wake();
  if(d.state!=="hide"){ d.bubble="♥"; d.bubbleT=1.6; }
  var summary="☀️ Day "+G.day+", "+BS.clockStr()+" · ⚡"+Math.round(p.energy)+
    " · "+BS.WEATHER[G.weather].icon+" "+BS.WEATHER[G.weather].name+
    (sl.poor?" · Stiff back — mattress sleep is rough.":"")+
    (sl.events.length?" · "+sl.events.join(" "):" · Quiet night. Biscuit slept beside the bed.");
  BS.save();
  if(reason==="danger"){
    BS.audio.bark();
    BS.toast("🐶 Biscuit's barking wakes you! "+summary,5200);
  }else if(BS.ui&&BS.ui.showWakeSummary){
    BS.ui.showWakeSummary(summary,frac,reason);
  }else BS.toast(summary,5200);
};
/* one frame of sleeping: clock spins, world keeps turning */
BS.updateSleep = function(dt){
  var G=BS.G, sl=G.sleep, p=G.player, d=G.dog;
  sl.t+=dt;
  var frac=Math.min(1,sl.t/sl.dur);
  var eased=frac*frac*(3-2*frac)*0.25+frac*0.75; /* gentle start, steady pass */
  var abs=sl.startAbs+(sl.targetAbs-sl.startAbs)*eased;
  var newDay=Math.floor(abs/1440)+1;
  if(newDay>G.day&&!sl.crossedMidnight){
    sl.crossedMidnight=true;
    BS.finaliseJournalDay(); /* yesterday's page, written before sleep */
  }
  G.day=newDay; G.minutes=abs-(newDay-1)*1440;
  /* weather may turn in the night; bucket/solar follow game time */
  if(frac>0.5&&!sl.weatherRolled){ sl.weatherRolled=true; BS.rollWeather(true);
    sl.events.push("Weather turned "+BS.WEATHER[G.weather].name.toLowerCase()+" overnight."); }
  var gameMin=(sl.targetAbs-sl.startAbs)/sl.dur*dt;
  if(BS.isSick()) BS.addRecovery(BS.recoveryRate(true)*(gameMin/60)); /* sleeping heals */
  if(G.injured&&G.injured.treated)
    G.injured.heal=Math.min(100,G.injured.heal+8*(gameMin/60));
  if(G.weather==="rain"){ BS.fillBuckets(gameMin*0.02); /* every balcony bucket */
    G.tank.level=Math.min(G.tank.cap,G.tank.level+gameMin*0.35); }
  if(BS.isDaylight()&&G.weather==="sunny") G.power=clamp(G.power+gameMin*0.14*G.solarRate,0,100);
  sl.snoreT-=dt;
  if(sl.snoreT<=0){ sl.snoreT=rand(1.6,2.4); BS.audio.snore(); }
  d.bubbleT=Math.max(0,d.bubbleT-dt); if(d.bubbleT<=0) d.bubble="";
  /* the building doesn't stop: neighbours, robbers, warnings */
  if(BS.isNight()&&!G.powerOn){
    G.robberT-=dt*7; /* night hours pass fast, so do robber chances */
    if(G.robberT<=0){
      G.robberT=Math.max(45,rand(95,150)-G.day*6);
      if(G.enemies.filter(function(e){return e.kind==="robber";}).length<1+Math.floor(G.day/3))
        BS.spawnRobber();
    }
  }
  BS.updateBeam(dt);
  BS.updateNeighbours(dt);
  BS.updateEnemies(dt);
  if(G.over) return;
  BS.updateThreat(dt); /* barking wakes you (stage 2) */
  if(!G.sleep) return; /* woken by danger */
  if(frac>=1) BS.wakeSleep("full");
};

BS.dailyReset = function(){
  var G=BS.G;
  /* NO magic refill: a looted cabinet in an empty flat stays empty forever.
     Neighbour cabinets restock only when that neighbour scavenges (see below). */
  G.neighbours.forEach(function(n){
    if(n.friend>=3 && n.giftDay!==G.day && n.stockFood>2 && Math.random()<0.6){
      n.giftDay=G.day; n.stockFood--;
      G.storage.canned=(G.storage.canned||0)+1;
      if(G.sleep) G.sleep.events.push(n.name+" left 🥫 canned food in your storage.");
      else BS.toast("🎁 "+n.name+" shared 🥫 canned food from their stock into your storage!");
    }
  });
  /* neighbours notice missing things / splintered doors… or don't */
  G.neighbours.forEach(function(n){ if(n.suspect&&n.suspect.day<G.day) BS.checkSuspect(n); });
  /* mutants creep back into dark places */
  BS.ensureMutants();
};
BS.rollWeather = function(force){
  var G=BS.G, r=Math.random();
  G.weather = r<0.45?"sunny":(r<0.72?"cloudy":"rain");
  G.weatherT=rand(200,380);
  BS.audio.rain(G.weather==="rain");
  if(!force) BS.toast(BS.WEATHER[G.weather].icon+" Weather: "+BS.WEATHER[G.weather].name+
    (G.weather==="rain"?" — balcony buckets filling!":G.weather==="sunny"?" — solar charging!":""));
};

/* ---------- enemies ---------- */
BS.spawnRobber = function(){
  var G=BS.G; if(G.powerOn) return; /* power back = no more robber nights */
  BS.today().robber++;
  var hp=55+G.day*7;
  /* sometimes they go for a neighbour's door instead of yours —
     drive them off and that neighbour will never forget it */
  var targetNb=null;
  if(G.day>=3&&Math.random()<0.38){
    var cands=G.neighbours.filter(function(n){ return !(n.hateUntil&&G.day<n.hateUntil); });
    if(cands.length) targetNb=pick(cands);
  }
  G.enemies.push({kind:"robber",floor:BS.LOBBY,x:280,face:1,walk:0,hp:hp,maxHp:hp,
    state:targetNb?"toNeighbour":"toHome",targetNb:targetNb?targetNb.id:null,
    atkT:0,flash:0,aggro:false,flee:false,pickT:0,stealT:0,barkScare:0,speed:rand(105,125)+G.day*3});
  var priya=G.neighbours[0];
  if(priya.friend>=2&&!targetNb) BS.toast("⚠️ Priya shouts: \"Someone's sneaking in downstairs!\"");
  /* Biscuit's staged growl/bark warnings fire as he gets closer */
};
BS.ensureMutants = function(){
  var G=BS.G;
  if(G.day<=60) return; /* no mutants at all for the first 60 days */
  var allSpots=[{floor:0,x:380},{floor:0,x:2280},{floor:1,x:2180},{floor:23,x:2050}];
  var count=G.day<=75?1:G.day<=90?2:G.day<=120?3:4; /* they creep in gradually */
  var spots=allSpots.slice(0,count);
  spots.forEach(function(s){
    var exists=G.enemies.some(function(e){return e.kind==="mutant"&&e.floor===s.floor&&Math.abs(e.x-s.x)<420;});
    if(!exists){
      var hp=80+G.day*8;
      G.enemies.push({kind:"mutant",floor:s.floor,x:s.x,face:-1,walk:0,hp:hp,maxHp:hp,state:"lurk",
        atkT:0,flash:0,aggro:false,flee:false,speed:rand(80,95),wanderT:rand(1,3),homeX:s.x});
    }
  });
};
function moveToward(e,tx,dt,speed){
  var dx=tx-e.x;
  if(Math.abs(dx)<8) return true;
  e.face=dx>0?1:-1;
  if(e.shakeT>0) return false; /* shaking Biscuit off its ankle */
  var sp=(speed||e.speed)*(e.slowT>0?0.42:1); /* bitten = slowed */
  e.x+=e.face*Math.min(Math.abs(dx),sp*dt);
  e.walk+=dt*9;
  return Math.abs(tx-e.x)<10;
}
function openDoorNear(e){
  BS.G.doors.forEach(function(d){
    if(d.floor===e.floor && !d.locked && Math.abs(d.x-e.x)<40) d.open=true;
  });
}
function doorBlocking(e,doorX){
  var d=BS.G.doors.filter(function(k){return k.floor===e.floor&&k.x===doorX;})[0];
  return d && d.locked && !d.open;
}
/* Walk like a person: out of the room through its door, along the corridor,
   up/down the central stairs, along that corridor, in through the target door.
   Returns true on arrival, "blocked" if a locked door bars the way. */
function routeNPC(e,targetFloor,targetX,dt,speed){
  if(e.climb){ BS.advanceClimb(e,dt); return false; }
  openDoorNear(e);
  var cur=BS.groupAt(e.floor,e.x);
  if(cur==="roof"||cur==="park") cur="mid"; /* open areas: walk straight to the stairs */
  if(e.floor!==targetFloor){
    if(cur!=="mid"){
      var dx1=cur==="L"?BS.DOOR_L:BS.DOOR_R;
      if(doorBlocking(e,dx1)) return "blocked";
      moveToward(e,dx1+(cur==="L"?34:-34),dt,speed); return false;
    }
    if(moveToward(e,BS.STAIR_X,dt,speed)){
      var dir=targetFloor>e.floor?1:-1;
      /* far away: abstract travel stays cheap; near you, they really
         climb the flight step by step like everyone else */
      if(Math.abs(e.floor-BS.G.player.floor)>2){ e.floor+=dir; e.x=BS.STAIR_X; }
      else BS.startClimb(e,dir,1.05);
    }
    return false;
  }
  var tgt=BS.groupAt(targetFloor,targetX); if(tgt==="roof"||tgt==="park") tgt="mid";
  if(cur!==tgt){
    if(cur==="mid"){
      var dx2=tgt==="L"?BS.DOOR_L:BS.DOOR_R;
      if(doorBlocking(e,dx2)) return "blocked";
      moveToward(e,dx2+(tgt==="L"?-34:34),dt,speed); return false;
    }
    var dx3=cur==="L"?BS.DOOR_L:BS.DOOR_R;
    if(doorBlocking(e,dx3)) return "blocked";
    moveToward(e,dx3+(cur==="L"?34:-34),dt,speed); return false;
  }
  return moveToward(e,targetX,dt,speed);
}
function routeTo(e,targetFloor,targetX,dt){ return routeNPC(e,targetFloor,targetX,dt)===true; }

/* ---------- Biscuit: HP, break-in warnings, fight / flee / hide ---------- */
BS.homeDoor = function(){
  return BS.G.doors.filter(function(d){return d.floor===BS.HOME.floor&&d.side==="L";})[0];
};
BS.hurtDog = function(dmg,fromX){
  var G=BS.G, d=G.dog;
  if(d.state==="hide") return; /* safe under the bed */
  d.hp=Math.max(5,d.hp-dmg); /* he never dies */
  d.hurtT=0.5; d.bubble="Yelp! 💔"; d.bubbleT=1.4;
  BS.today().dogHurt=true;
  BS.audio.dogHurt();
  if(fromX!=null) d.x+=(d.x<fromX?-34:34);
  if(d.hp<=25&&d.state!=="fleeHome"){
    d.state="fleeHome"; BS.today().dogHid=true;
    d.bubble="Whimper…"; d.bubbleT=2;
    BS.audio.whimper();
    BS.toast("🐶 Biscuit is hurt (🐾"+Math.round(d.hp)+"%) — he breaks off and runs home to hide!");
    if(G.sleep) G.sleep.events.push("Biscuit was hurt defending you and hid under the bed.");
  }else if(Math.random()<0.5){
    BS.toast("🐶 The enemy kicks Biscuit! 🐾"+Math.round(d.hp)+"% — protect him!");
  }
  BS.save();
};
/* Staged break-in hints: ears/growl as a robber nears your floor, then
   Biscuit at the door barking while it rattles and scratches. Gives
   you seconds to wake, barricade, hide or get ready to fight. */
BS.updateThreat = function(dt){
  var G=BS.G, p=G.player, d=G.dog, door=BS.homeDoor();
  G.threat=null;
  G.rattleT=Math.max(0,(G.rattleT||0)-dt);
  var playerHome=(p.floor===BS.HOME.floor&&BS.groupAt(p.floor,p.x)==="L");
  G.enemies.forEach(function(e){
    if(e.hp<=0||e.flee) return;
    var isRobber=e.kind==="robber"&&(e.state==="toHome"||e.state==="steal");
    var isMutant=e.kind==="mutant"&&e.aggro&&playerHome&&Math.abs(e.floor-BS.HOME.floor)<=1;
    if(!isRobber&&!isMutant) return;
    var atDoor=e.floor===BS.HOME.floor&&BS.groupAt(e.floor,e.x)==="mid"&&Math.abs(e.x-BS.DOOR_L)<110;
    var picking=isRobber&&atDoor&&door&&!door.open;
    var inside=isRobber&&e.state==="steal";
    var approaching=isRobber&&e.floor>=BS.HOME.floor-2;
    if(approaching&&!e.warned1){
      e.warned1=true; BS.today().breakWarn=true;
      d.alertT=3.5; d.bubble="Grr… 👂"; d.bubbleT=2;
      if(d.state==="follow") d.face=e.x>=d.x?1:-1;
      BS.audio.growl();
      BS.toast("🐶 Biscuit's ears prick up… he growls at the corridor. Something's coming.");
      if(G.sleep) G.sleep.events.push("Biscuit growled at something in the corridor.");
    }
    if(inside||atDoor||(isMutant&&e.floor===BS.HOME.floor)){
      G.threat={e:e,stage:inside?3:2,picking:!!picking,frac:e.pickFrac||0};
      BS.today().breakWarn=true;
      if(!e.warned2){
        e.warned2=true;
        BS.toast(inside?"🚨 The robber is INSIDE your flat!":"🚪 Something's at your door… Biscuit is going mad!");
        if(G.sleep) G.sleep.events.push("Something tried your door — Biscuit's barking woke you.");
      }
      if(door&&!door.open) door.rattle=picking?1:0.55;
      if(G.rattleT<=0&&(picking||atDoor)){
        G.rattleT=picking?0.85:1.5;
        BS.audio.rattle();
        if(picking&&Math.random()<0.6) BS.audio.scratch();
      }
      if(G.sleep&&BS.wakeSleep) BS.wakeSleep("danger");
    }
  });
  return G.threat;
};

BS.updateEnemies = function(dt){
  var G=BS.G, p=G.player;
  G.enemies.forEach(function(e){
    e.flash=Math.max(0,(e.flash||0)-dt);
    e.searchAmt=clamp((e.searchAmt||0)+clamp((e.state==="steal"||e.state==="stealNb"?1:0)-(e.searchAmt||0),-dt*3.4,dt*3.4),0,1);
    e.atkT=Math.max(0,e.atkT-dt);
    e.slowT=Math.max(0,(e.slowT||0)-dt);
    e.shakeT=Math.max(0,(e.shakeT||0)-dt);
    e.kickT=Math.max(0,(e.kickT||0)-dt);
    var sameFloor=e.floor===p.floor, dist=Math.abs(e.x-p.x);
    var canSee=sameFloor && dist<BS.detectionRadius(e) &&
      BS.groupAt(e.floor,e.x)===BS.groupAt(p.floor,p.x);
    e.seesYou=canSee;
    if(canSee) e.loseT=0; else e.loseT=(e.loseT||0)+dt;
    /* ---- flashlight suspense: your beam catches them ---- */
    var lit=BS.inBeam(e.floor,e.x,BS.groundY(e.floor)-50);
    e.litByBeam=lit;
    if(lit&&!e.beamSeen&&!e.flee&&e.hp>0){
      e.beamSeen=true; e.beamOutT=0;
      if(dist<190){ /* caught close: no freeze — they come at you */
        e.aggro=true; if(e.kind==="robber") e.charging=true;
        BS.audio.gasp();
        if((G.beamToastCd||0)<=0){ G.beamToastCd=6;
          BS.toast(e.kind==="mutant"?"🔦👁️ Your beam catches the mutant — it charges!"
                                    :"🔦😱 Your beam catches a robber, close — he lunges!"); }
      }else if(!e.aggro){ /* caught unaware: frozen in the beam */
        e.startleT=Math.max(e.startleT||0,e.kind==="mutant"?0.65:0.95);
        BS.audio.gasp();
        if((G.beamToastCd||0)<=0){ G.beamToastCd=6;
          BS.toast(e.kind==="mutant"?"🔦👁️ Eye-shine — your beam pins the mutant. It freezes…"
                                    :"🔦😱 Your beam catches a robber — he freezes!"); }
      }
    }else if(!lit){
      e.beamOutT=(e.beamOutT||0)+dt;
      if(e.beamOutT>3.5) e.beamSeen=false; /* lose them, catch them again */
    }
    if(e.startleT>0){ /* pinned in the beam, staring into it */
      e.startleT-=dt; e.face=p.x>=e.x?1:-1; return;
    }
    /* unseen in the dark: footsteps + Biscuit's growl points the way */
    if(sameFloor&&!lit&&BS.isNight()&&!G.powerOn&&dist>70&&dist<470&&!e.flee){
      e.stepT=(e.stepT==null?rand(0.3,0.9):e.stepT)-dt;
      if(e.stepT<=0){
        e.stepT=rand(0.55,0.95);
        BS.audio.footstep(BS.clamp((e.x-p.x)/320,-0.85,0.85),
                          BS.clamp(0.15-dist/4200,0.04,0.13));
        var dg=G.dog;
        if(dg.state==="follow"&&dg.floor===p.floor&&dist<390&&dg.bubbleT<=0){
          dg.face=e.x>=dg.x?1:-1; dg.alertT=Math.max(dg.alertT||0,1.4);
          dg.bubble="Grr… "+(e.x<p.x?"◀":"▶"); dg.bubbleT=1.5;
          if(Math.random()<0.4) BS.audio.growl();
        }
      }
    }
    if(e.kind==="mutant"){
      if(canSee&&!e.aggro) BS.audio.mutantScreech();
      if(canSee) e.aggro=true;
      if(e.aggro && e.loseT>6){ e.aggro=false; BS.toast("🌑 You lost the mutant in the dark…"); }
      if(canSee||e.aggro){
        if(sameFloor && dist>52) moveToward(e,p.x,dt,e.speed+35);
        else if(!sameFloor) routeTo(e,p.floor,p.x,dt);
        else if(e.atkT<=0&&e.shakeT<=0){ e.atkT=e.slowT>0?1.9:1.15; BS.audio.hit();
          BS.hurtPlayer(8+G.day,e.x,"Mauled by a mutant in the dark."); BS.toast("👁️ Mutant claws you!"); }
      }else{
        e.wanderT-=dt;
        if(e.wanderT<=0){ e.wanderT=rand(2,4); e.tx=e.homeX+rand(-150,150); }
        if(e.tx!=null) moveToward(e,e.tx,dt,45);
      }
    }else{ /* robber */
      if(e.charging&&e.loseT>=4) e.charging=false; /* lost you in the dark */
      if(e.flee||e.state==="flee"){
        e.state="flee";
        if(routeTo(e,BS.LOBBY,255,dt)) e.hp=-999; /* escaped out the front door */
      }else if(e.charging&&sameFloor&&e.loseT<4){
        if(dist>56) moveToward(e,p.x,dt,e.speed+48);
        else if(e.atkT<=0&&e.shakeT<=0){
          e.atkT=e.slowT>0?1.7:1.0; BS.audio.grunt();
          BS.hurtPlayer(7,e.x,"Killed by a robber in the night."); BS.toast("🧢 Robber shoves you!"); }
      }else if(canSee && dist<70 && e.atkT<=0 && e.shakeT<=0){
        e.atkT=e.slowT>0?1.7:1.0; BS.audio.grunt();
        BS.hurtPlayer(7,e.x,"Killed by a robber in the night."); BS.toast("🧢 Robber shoves you!");
      }else if(e.state==="toHome"){
        var door=G.doors.filter(function(d){return d.floor===BS.HOME.floor&&d.side==="L";})[0];
        if(e.floor===BS.HOME.floor && !door.open && BS.groupAt(e.floor,e.x)==="mid" && Math.abs(e.x-BS.DOOR_L)<80){
          /* pick the lock / break barricade, from the corridor side */
          e.x=BS.DOOR_L+38; e.face=-1; e.pickT+=dt;
          var need=7+G.barricade*6;
          if(e.pickT>need){ door.open=true; BS.today().robberBrokeIn=true; BS.audio.door(); BS.audio.bark();
            BS.toast("🚨 A robber broke into your flat!"); }
          e.pickFrac=Math.min(1,e.pickT/need);
        }else if(routeTo(e,BS.HOME.floor,623,dt) /* in front of your closet/storage */){
          e.state="steal"; e.stealT=0;
        }
      }else if(e.state==="toNeighbour"){
        var nb=BS.neighbourById(e.targetNb);
        if(!nb){ e.state="toHome"; }
        else{
          var nSide=nb.home.slice(-1), nDoorX=nSide==="L"?BS.DOOR_L:BS.DOOR_R;
          var nDoor=BS.doorFor(nb.homeFloor,nSide);
          if(e.floor===nb.homeFloor&&BS.groupAt(e.floor,e.x)==="mid"&&Math.abs(e.x-nDoorX)<80&&nDoor&&!nDoor.open){
            e.x=nDoorX+(nSide==="L"?38:-38); e.face=nSide==="L"?-1:1; e.pickT+=dt;
            nDoor.rattle=1;
            if(!e.shouted){ e.shouted=true;
              nb.bubble="HELP! Robber! 😱"; nb.bubbleT=4;
              BS.audio.bark();
              if(Math.abs(p.floor-nb.homeFloor)<=2)
                BS.toast("🚨 A robber is forcing "+nb.name+"'s door on "+BS.FLOOR_NAME[nb.homeFloor]+"! Help them — trust ♥♥!",5600);
              else BS.toast("🚨 Screaming from "+BS.FLOOR_NAME[nb.homeFloor]+" — a robber at "+nb.name+"'s door!",5200);
            }
            if(Math.random()<dt*1.4) BS.audio.rattle();
            if(e.pickT>9){ nDoor.open=true; e.state="stealNb"; e.stealT=0;
              BS.toast("🚨 The robber broke into "+nb.name+"'s flat!"); }
          }else routeTo(e,nb.homeFloor,nDoorX+(nSide==="L"?60:-60),dt);
        }
      }else if(e.state==="stealNb"){
        var nb2=BS.neighbourById(e.targetNb);
        e.stealT+=dt;
        if(Math.random()<dt*2) BS.audio.rummage();
        if(e.stealT>2.4){
          var tookN=0;
          if(nb2){ while(tookN<2&&nb2.stockFood>0){ nb2.stockFood--; tookN++; }
            if(nb2.stockWater>0){ nb2.stockWater--; tookN++; } }
          BS.toast(tookN?"🧢 Robber stole "+tookN+" supplies from "+(nb2?nb2.name:"a neighbour")+"!"
                        :"🧢 Robber found nothing worth stealing at "+(nb2?nb2.name:"the neighbour")+"'s.");
          e.flee=true;
        }else if(nb2) routeTo(e,nb2.homeFloor,nb2.homeX,dt);
      }else if(e.state==="steal"){
        e.face=1; /* kneeling at your closet, rummaging */
        e.stealT+=dt;
        if(Math.random()<dt*2) BS.audio.rummage();
        if(e.stealT>2.2){
          var took=[];
          ["canned","water","snack","dogfood"].forEach(function(id){
            if(took.length<3 && BS.storageCount(id)>0){ G.storage[id]--; took.push(BS.ITEMS[id].icon); }
          });
          if(took.length){ BS.today().robberStole="from my storage";
            if(G.sleep) G.sleep.events.push("A robber stole "+took.join(" ")+" from your storage."); }
          BS.toast(took.length?("🧢 Robber stole from your storage: "+took.join(" ")):"🧢 Robber found nothing to steal!");
          e.flee=true;
        }
      }
    }
  });
  G.enemies=G.enemies.filter(function(e){return e.hp>-900;});
  BS.checkEnemyDeaths();
};

/* ---------- neighbours survive too ---------- */
BS.neighbourStatus = function(n){
  var mood=n.weak?"😩 Weak & hungry":n.hunger<35?"🍗 Hungry":n.thirst<35?"💧 Thirsty":"🙂 OK";
  var where=n.state==="scavenge"?" · 🎒 out scavenging":n.state==="return"?" · 🎒 heading home":"";
  return "Stock: 🍞"+n.stockFood+" 💧"+n.stockWater+" · "+mood+where;
};
BS.updateNeighbours = function(dt){
  var G=BS.G, p=G.player, hour=G.minutes/60;
  G.neighbours.forEach(function(n){
    n.hunger=clamp(n.hunger-dt*0.10,0,100);
    n.thirst=clamp(n.thirst-dt*0.13,0,100);
    n.weak=n.hunger<22||n.thirst<22;
    n.flash=Math.max(0,(n.flash||0)-dt);
    n.searchAmt=clamp((n.searchAmt||0)+clamp((n.searching?1:0)-(n.searchAmt||0),-dt*3.4,dt*3.4),0,1);
    n.bubbleT=Math.max(0,(n.bubbleT||0)-dt); if(n.bubbleT<=0) n.bubble="";
    if(n.lockT>0){ n.lockT-=dt;
      if(n.lockT<=0){ var ld=G.doors.filter(function(d){return d.floor===n.homeFloor&&d.side===n.home.slice(-1);})[0];
        if(ld&&BS.LOCKED_ROOMS[n.homeFloor+"-"+n.home.slice(-1)]==null) ld.locked=false; } }
    /* far from player: abstract fast travel so 21 floors stay cheap */
    var speed=(n.weak?68:122)*(Math.abs(n.floor-p.floor)>2?3.2:1);
    if(n.state==="cheer"){ /* power's back: out in the corridor, celebrating */
      routeNPC(n,n.homeFloor,n.home.slice(-1)==="L"?BS.DOOR_L+120:BS.DOOR_R-120,dt,90);
      if(Math.random()<dt*0.25){ n.bubble=pick(["🎉 THE LIGHTS!","We survived! 🎉","Hot shower tonight! 🚿","The elevator works!! 🛗"]); n.bubbleT=2.6; }
      return;
    }
    if(n.state==="aid"){ /* bringing supplies to your sick door */
      if(routeNPC(n,BS.HOME.floor,BS.DOOR_L+64,dt,Math.max(speed,130))===true){
        BS.audio.knock();
        G.dog.alertT=2.5; G.dog.bubble="Woof? 🐾"; G.dog.bubbleT=2;
        ["medicine","bandage","canned","water"].forEach(function(id,i){
          BS.dropOnGround(id,BS.HOME.floor,BS.DOOR_L+44+i*26); });
        BS.today().aid=n.name;
        n.bubble="Get well! ♥"; n.bubbleT=3;
        BS.toast("🚪 Knock knock… "+n.name+" left 💊 medicine, 🩹 bandage, 🥫 food and 💧 water at your door. “Get well soon!”",6400);
        if(G.sleep) G.sleep.events.push(n.name+" knocked and left medicine, food and water at your door.");
        n.state="return"; n.carryFood=0; n.carryWater=0;
        BS.save();
      }
      return;
    }
    if(n.state==="flee"){
      var fr=routeNPC(n,n.homeFloor,n.homeX,dt,Math.max(speed,150));
      if(fr===true||fr==="blocked"){
        n.state="home"; n.decideT=rand(30,60);
        var fd=G.doors.filter(function(d){return d.floor===n.homeFloor&&d.side===n.home.slice(-1);})[0];
        if(fd){ fd.open=false; fd.locked=true; }
        if(p.floor===n.floor) BS.toast("🚪 "+n.name+" locks their door. They don't want to see you.");
      }
      return;
    }
    if(n.state==="home"){
      /* eat from stock; drink from their own tub before bottled stock */
      if(n.hunger<55&&n.stockFood>0){ n.stockFood--; n.hunger=clamp(n.hunger+52,0,100); }
      var nSide2=n.home.slice(-1);
      if(n.thirst<55){
        var nTub2=BS.getTub(n.homeFloor,nSide2);
        if(nTub2>=2){ BS.setTub(n.homeFloor,nSide2,nTub2-2); n.thirst=clamp(n.thirst+58,0,100); }
        else if(n.stockWater>0){ n.stockWater--; n.thirst=clamp(n.thirst+58,0,100); }
      }
      /* neighbours tend their own balcony bucket -> tub */
      var nBucket=BS.bucketAt(n.homeFloor,nSide2), nTub3=BS.getTub(n.homeFloor,nSide2);
      if(nBucket.placed&&nBucket.level>=2&&nTub3<BS.TUB_CAP-0.05&&Math.random()<dt*0.05){
        var nPour=Math.min(nBucket.level,BS.TUB_CAP-nTub3);
        nBucket.level-=nPour; BS.setTub(n.homeFloor,nSide2,nTub3+nPour);
        if(p.floor===n.floor&&BS.groupAt(p.floor,p.x)===nSide2)
          BS.toast("🪣 "+n.name+" pours their balcony bucket into their tub ("+BS.fmtL(BS.getTub(n.homeFloor,nSide2))+").");
      }
      /* wander inside their own flat */
      n.wanderT-=dt;
      if(n.wanderT<=0){ n.wanderT=rand(2.5,5);
        n.tx=n.home.slice(-1)==="R"?rand(1660,2560):rand(120,1020); }
      if(n.tx!=null&&Math.abs(n.tx-n.x)>8&&n.floor===n.homeFloor){
        n.face=n.tx>n.x?1:-1; n.x+=n.face*52*dt; n.walk+=dt*8;
      }
      /* close their door when home (unless you're standing in it) */
      var hd=G.doors.filter(function(d){return d.floor===n.homeFloor&&
        d.side===(n.home.slice(2)==="L"?"L":"R");})[0];
      if(hd&&n.floor===n.homeFloor&&Math.abs(p.x-hd.x)>70&&p.floor!==n.homeFloor) hd.open=false;
      /* stock low? go scavenging (not in the deep night) */
      n.decideT-=dt;
      if(n.decideT<=0){
        n.decideT=rand(3,6);
        if((n.stockFood<=1||(n.stockWater===0&&n.stockFood<=3&&n.thirst<55))&&hour>=6&&hour<22&&!(n.lockT>0)){
          var cands=[];
          G.containers.forEach(function(c,i){
            if(c.owner) return;
            if(c.searched&&!BS.remainingOf(c).length) return; /* truly empty */
            var key=BS.roomKey(c.floor,c.x);
            if(BS.LOCKED_ROOMS[key]||BS.flatOccupant(c.floor,BS.groupAt(c.floor,c.x))) return; /* locked / occupied */
            var pool=BS.remainingOf(c).length?c.remaining:c.loot;
            if(!pool.some(function(id){return id==="canned"||id==="snack"||id==="water"||id==="dogfood";})) return;
            cands.push(i);
          });
          if(cands.length){
            n.targetIdx=pick(cands); n.state="scavenge"; n.searchT=0;
            if(p.floor===n.floor) BS.toast("🎒 "+n.name+" heads out scavenging…");
          }else if(n.weak&&p.floor===n.floor&&Math.random()<0.5){
            BS.toast("😩 "+n.name+": \"There's nothing left to find… please, any food?\"");
          }
        }
      }
    }else if(n.state==="scavenge"){
      var c=G.containers[n.targetIdx];
      if(!c){ n.state="return"; n.searching=false; }
      else if(n.floor===c.floor&&Math.abs(n.x-c.x)<66){
        /* kneel and rummage, same animation as the player */
        n.searching=true;
        n.face=c.x>=n.x?1:-1;
        var standX=c.x-n.face*56; /* kneel in front, body clear of the cabinet */
        if(Math.abs(n.x-standX)>3){
          n.x+=Math.sign(standX-n.x)*Math.min(Math.abs(standX-n.x),62*dt);
          n.walk+=dt*8;
        }
        n.searchT+=dt;
        if(n.searchT>2.2){
          if(!c.owner&&(!c.searched||BS.remainingOf(c).length)){
            var gotF=0,gotW=0;
            if(BS.remainingOf(c).length){
              /* left-behind loot: they take the food/water, gear stays for you */
              c.remaining=c.remaining.filter(function(id){
                if(id==="water"){ gotW++; return false; }
                if(id==="canned"||id==="snack"||id==="dogfood"){ gotF++; return false; }
                return true;
              });
            }else{
              c.searched=true; c.searchedDay=G.day; c.remaining=[];
              var rolls=1+(Math.random()<0.6?1:0);
              for(var i=0;i<rolls;i++){
                var id=pick(c.loot);
                if(id==="water") gotW++;
                else if(id==="canned"||id==="snack"||id==="dogfood") gotF++;
              }
              if(!gotF&&!gotW) gotF=1; /* a tin at the very back of the cupboard */
            }
            n.carryFood+=gotF; n.carryWater+=gotW;
            if(p.floor===n.floor&&BS.groupAt(p.floor,p.x)===BS.groupAt(n.floor,n.x))
              BS.toast("🎒 "+n.name+" looted "+c.name+" ("+gotF+"🍞 "+gotW+"💧)"+
                (BS.remainingOf(c).length?" — "+BS.remainingOf(c).length+" item(s) still there.":" — it's empty for you now."));
          }
          n.state="return"; n.searching=false;
        }
      }
      else if(routeNPC(n,c.floor,c.x,dt,speed)==="blocked"){ n.state="return"; n.searching=false; }
      else n.searching=false;
    }else if(n.state==="return"){
      n.searching=false;
      if(routeNPC(n,n.homeFloor,n.homeX,dt,speed)===true){
        n.stockFood+=n.carryFood; n.stockWater+=n.carryWater;
        if((n.carryFood||n.carryWater)&&p.floor===n.floor)
          BS.toast("🏠 "+n.name+" is home with supplies (stock 🍞"+n.stockFood+" 💧"+n.stockWater+").");
        n.carryFood=0; n.carryWater=0; n.state="home"; n.decideT=rand(28,50);
        /* home again: do they notice the break-in? are you still inside? */
        if(G.trespass&&G.trespass.id===n.id&&
           p.floor===n.homeFloor&&BS.groupAt(p.floor,p.x)===n.home.slice(-1))
          BS.endTrespass(true);
        else if(n.suspect) BS.checkSuspect(n);
      }
    }
  });
};

/* ---------- main update ---------- */
BS.update = function(dt){
  var G=BS.G; if(!G||G.over||G.paused) return;
  if(G.sleep){ BS.updateSleep(dt); return; }
  BS.updateBeam(dt); /* v2.2.1: beam MUST track facing every frame (was sleep-only!) */
  var p=G.player, d=G.dog;
  /* clock: 1 game hour = 15 real seconds */
  G.minutes+=dt*4;
  if(G.minutes>=1440){ G.minutes-=1440; BS.finaliseJournalDay(); G.day++; BS.dailyReset();
    BS.toast("🌅 Day "+G.day+" — you survived another day!"); BS.rollSickness(); BS.save(); }
  G.weatherT-=dt;
  if(G.weatherT<=0) BS.rollWeather(false);
  var _tw=BS.today().weather; _tw[G.weather]=(_tw[G.weather]||0)+dt;
  /* weather effects */
  var daylight=BS.isDaylight();
  if(G.weather==="rain"){ BS.fillBuckets(dt*0.035); /* every balcony bucket */
    G.tank.level=Math.min(G.tank.cap,G.tank.level+dt*0.55); /* roof tank drinks the storm */
    (G.farm||[]).forEach(function(pl){ if(pl.crop) pl.watered=true; }); }
  if(G.powerOn) G.power=100;
  else if(daylight && G.weather==="sunny") G.power=clamp(G.power+dt*0.55*BS.solarRateEff(),0,100);
  else if(daylight && G.weather==="cloudy") G.power=clamp(G.power+dt*0.16*BS.solarRateEff(),0,100);
  if(p.light==="flashlight"){
    G.power-=dt*(p.flashlightUpgrade?0.26:0.17);
    if(G.power<=0){ G.power=0; p.light="off"; BS.audio.click(false);
      BS.toast("🌑 Your flashlight died — pitch dark! Charge with sun/batteries."); }
    else if(G.power<28&&!G.lowBattWarned){ G.lowBattWarned=true;
      BS.toast("🔦⚠️ Battery low ("+Math.round(G.power)+"%) — beam narrowing and flickering…"); }
    if(G.power>=32) G.lowBattWarned=false;
  }
  if(p.floor===BS.HOME.floor&&BS.groupAt(p.floor,p.x)==="L"&&BS.isNight()&&G.power>0)
    G.power=Math.max(0,G.power-dt*0.045); /* tiny home lamp on solar power */
  /* survival drain (per real second) */
  p.hunger=clamp(p.hunger-dt*0.16,0,100);
  p.thirst=clamp(p.thirst-dt*0.22,0,100);
  p.energy=clamp(p.energy-dt*(BS.isNight()?0.30:0.17)*(BS.isSick()?2.5:1)*
    (G.injured&&!G.injured.treated?1.5:1),0,BS.isSick()?50:100);
  d.hunger=clamp(d.hunger-dt*0.13,0,100);
  if(d.hunger<25) d.happy=clamp(d.happy-dt*0.4,0,100);
  if(p.hunger<=0||p.thirst<=0||p.energy<=0){
    p.hp-=dt*1.6;
    if(Math.random()<dt*0.25) BS.toast(p.thirst<=0?"🥵 You're dehydrated! Drink!":p.hunger<=0?"🍗 Starving! Eat something!":"😴 Exhausted! Sleep!");
    if(p.hp<=0){ p.hp=0;
      BS.gameOver(p.thirst<=0?"Died of thirst. The bucket was right there…"
        :p.hunger<=0?"Starved in the dark.":"Collapsed from exhaustion.");
      return; }
  }else if(p.hunger>35&&p.thirst>35&&p.energy>20&&!BS.isSick()){
    p.hp=clamp(p.hp+dt*0.35,0,100);
  }
  /* sickness: coughing, slow recovery ticking up */
  if(G.sick){
    BS.addRecovery(BS.recoveryRate(false)*(dt/15)); /* 1 game hour = 15 real seconds */
    G.sick.coughT-=dt;
    if(G.sick.coughT<=0){ G.sick.coughT=rand(3.5,7); BS.audio.cough();
      G.playerBubble={text:"🤒 cough cough…",t:1.8}; }
    if((p.hunger<=0||p.thirst<=0)&&Math.random()<dt*0.2)
      BS.toast("🤒 Fever + empty stomach = dangerous. Eat, drink, medicine, sleep!");
  }
  if(G.playerBubble){ G.playerBubble.t-=dt; if(G.playerBubble.t<=0) G.playerBubble=null; }
  /* injury: limp, drain, infection clock, bandaged healing */
  if(G.wrap){ G.wrap.t+=dt; if(G.wrap.t>=G.wrap.dur) G.wrap=null; }
  if(G.injured){
    var inj=G.injured;
    if(inj.treated){
      inj.heal=Math.min(100,inj.heal+4.2*(dt/15)); /* ~a day to mend */
      if(inj.heal>=100){ G.injured=null; BS.audio.good();
        G.playerBubble={text:"😌 wound healed",t:2.2};
        BS.toast("🩹 The bandage comes off — wound healed, limp gone."); BS.save(); }
    }else{
      p.hp-=dt*0.025; /* slow bleed */
      if(p.hp<=0){ p.hp=0; BS.gameOver("Bled out from an untreated wound. A bandage would have saved you."); return; }
      inj.winceT-=dt;
      if(inj.winceT<=0){ inj.winceT=rand(5,10); BS.audio.wince();
        G.playerBubble={text:"🩸 ow… need a bandage",t:1.8}; }
      var hoursUntreated=(BS.absMin()-inj.sinceAbs)/60;
      if(hoursUntreated>6){
        var infP=Math.min(0.16,0.02+(hoursUntreated-6)*0.004)
          +(p.hunger<35?0.02:0)+(p.thirst<35?0.02:0);
        if(Math.random()<infP*(dt/15)){ /* per game hour */
          BS.today().infected=true;
          if(!G.sick){ BS.startSickness();
            BS.toast("🌡️ The untreated wound has festered — fever! Bandage it AND take medicine.",6400); }
          else { BS.addRecovery(-10);
            BS.toast("🌡️ The wound festers — fever worsens. Bandage it now!",5600); }
        }
      }
    }
  }
  /* neighbour aid: a trusted neighbour knocks with supplies */
  if(G.sick&&!G.sick.aidDone){
    var helper=G.neighbours.filter(function(n){
      return n.friend>=3&&!(n.hateUntil&&G.day<n.hateUntil)&&n.state==="home"; })[0];
    if(helper){
      G.aidT-=dt;
      if(G.aidT<=0){ G.sick.aidDone=true; helper.state="aid"; helper.aidDay=G.day;
        BS.toast("🐶 Biscuit's ears prick up — friendly footsteps in the corridor…",4200); }
    }
  }
  /* farm growth: ~5 days watered, much slower dry */
  (G.farm||[]).forEach(function(pl){
    if(pl.crop&&pl.growth<1)
      pl.growth=Math.min(1,pl.growth+(dt/360)*(pl.watered?0.24:0.05));
  });
  if(p.floor===BS.ROOF&&G.dog.floor===BS.ROOF&&Math.random()<dt*0.03){
    G.dog.bubble="Dig dig! 🐾"; G.dog.bubbleT=1.6; } /* Biscuit helps. Sort of. */
  /* the ending sequence */
  BS.checkEnding();
  if(G.ending&&G.ending.stage==="flicker"){
    G.ending.t+=dt;
    if(Math.random()<dt*3) BS.audio.door();
    if(G.ending.t>3.2) BS.powerReturns();
  }
  if(G.ending&&G.ending.stage==="gohome"&&
     p.floor===BS.HOME.floor&&BS.groupAt(p.floor,p.x)==="L"){
    G.ending.stage="tv";
    if(BS.ui&&BS.ui.openTVNews) BS.ui.openTVNews();
  }
  p.hurtT=Math.max(0,p.hurtT-dt); p.atkT=Math.max(0,p.atkT-dt);
  G.stairCd=Math.max(0,G.stairCd-dt); G.doorCd=Math.max(0,G.doorCd-dt);
  G.doors.forEach(function(door){ /* leaf swings on its hinge, ~0.65s */
    var target=door.open?1:0, cur=(door.anim==null?target:door.anim);
    door.anim=cur+clamp(target-cur,-dt/0.65,dt/0.65);
    door.rattle=Math.max(0,(door.rattle||0)-dt*1.6); /* break-in shake fades */
  });
  if(G.balconyDoors) Object.keys(G.balconyDoors).forEach(function(k){
    var bd=G.balconyDoors[k], bt=bd.open?1:0, bc=(bd.anim==null?bt:bd.anim);
    bd.anim=bc+clamp(bt-bc,-dt/0.45,dt/0.45); /* sliding glass door */
  });
  if(G.bucketAnim) BS.updateBucketAnim(dt); /* lift / pour / place */
  /* AUTO doors: home + known-empty flats open as you (or Biscuit)
     approach and close behind you. Robbers never trigger them, and
     a robber picking your lock keeps your door shut. */
  G.doors.forEach(function(door){
    if(!BS.autoDoorEligible(door)) return;
    if(door.floor!==p.floor&&door.floor!==G.dog.floor) return;
    var threatHere=G.enemies.some(function(e){
      return e.kind==="robber"&&e.floor===door.floor&&Math.abs(e.x-door.x)<90&&!e.flee; });
    var pNear=door.floor===p.floor&&Math.abs(p.x-door.x)<92;
    var dNear=door.floor===G.dog.floor&&G.dog.state==="follow"&&Math.abs(G.dog.x-door.x)<70;
    if((pNear||dNear)&&!threatHere){
      if(!door.open){ door.open=true; BS.audio.creak(); }
      door.autoT=0;
    }else if(door.open){
      door.autoT=(door.autoT||0)+dt;
      var far=(door.floor!==p.floor||Math.abs(p.x-door.x)>150)&&
              (door.floor!==G.dog.floor||Math.abs(G.dog.x-door.x)>120);
      if(far&&door.autoT>0.8){ door.open=false; BS.audio.door(); }
    }
  });
  /* knocking: stand and listen for 5 seconds */
  if(G.knock){
    if(Math.abs(BS.input.dx)>0.35){ G.knock=null; BS.toast("You step back from the door."); }
    else{
      G.knock.t+=dt;
      if(G.knock.t>=G.knock.dur) BS.resolveKnock();
    }
  }
  if(G.pry){
    if(Math.abs(BS.input.dx)>0.35){ G.pry=null; BS.toast("You stop chopping. The padlock holds… for now."); }
    else{
      G.pry.t+=dt; G.pry.sndT-=dt;
      var pryDoor=BS.doorFor(G.pry.floor,G.pry.side);
      if(G.pry.sndT<=0){ G.pry.sndT=0.55; BS.audio.chop();
        p.atkT=p.atkDur=0.5; /* big overhead axe swing each chop */
        if(pryDoor){ BS.spawnFx("chip",pryDoor.x,pryDoor.floor,9); G.shakeT=Math.max(G.shakeT||0,0.10); } }
      if(pryDoor) pryDoor.rattle=0.8;
      if(G.pry.t>=G.pry.dur) BS.finishPry();
    }
  }
  /* axe chips / sparks + tiny screen shake decay */
  if(G.fx&&G.fx.length){
    G.fx=G.fx.filter(function(f){ f.t+=dt; f.x+=f.vx*dt; f.y+=f.vy*dt; f.vy+=620*dt; f.rot+=dt*9;
      return f.t<f.dur; });
  }
  G.shakeT=Math.max(0,(G.shakeT||0)-dt);
  /* visited flats + trespass entry/exit */
  if(p.floor>=3&&p.floor<BS.ROOF){
    var pgNow=BS.groupAt(p.floor,p.x);
    if(pgNow==="L"||pgNow==="R"){
      var vKey=p.floor+"-"+pgNow;
      if(!G.visitedFlats[vKey]){ G.visitedFlats[vKey]=true;
        var vDoor=BS.doorFor(p.floor,pgNow); if(vDoor) vDoor.checked=true; }
      var occNow=BS.flatOccupant(p.floor,pgNow);
      if(occNow&&occNow!=="you"){
        var nbNow=BS.neighbourById(occNow);
        var permitted=nbNow&&(nbNow.welcomedDay===G.day||G.powerOn);
        if(nbNow&&!permitted&&!G.trespass) BS.beginTrespass(nbNow,false);
        if(nbNow&&G.trespass&&G.trespass.id===nbNow.id&&
           nbNow.state==="home"&&nbNow.floor===nbNow.homeFloor&&
           BS.groupAt(nbNow.floor,nbNow.x)===pgNow)
          BS.endTrespass(true); /* caught red-handed */
      }
    }
    if(G.trespass){
      var trNb=BS.neighbourById(G.trespass.id);
      var stillIn=trNb&&p.floor===trNb.homeFloor&&
        BS.groupAt(p.floor,p.x)===trNb.home.slice(-1);
      if(!stillIn) BS.endTrespass(false);
    }
  }

  /* movement */
  var dx=BS.input.dx, dy=BS.input.dy;
  if(Math.abs(dy)<0.25) G.stairLock=false; /* release-to-repeat, even mid-climb */
  if(G.climb){
    /* input locked while climbing: one floor, step by step, Biscuit
       hopping behind. Floor label updates on arrival. */
    p.moving=true;
    if(G.dog.climb&&G.dog.climb.t>=-0.15) BS.advanceClimb(G.dog,dt);
    if(Math.random()<dt*5) BS.audio.stairStep();
    if(BS.advanceClimb(p,dt)) BS.finishPlayerClimb();
    dx=0; dy=0;
  }
  p.moving=!G.climb&&!G.bucketAnim&&!G.knock&&!G.pry&&!G.wrap&&Math.abs(dx)>0.22;
  if(G.search&&(Math.abs(dx)>0.35||Math.abs(dy)>0.35)){
    G.search=null; BS.toast("Search interrupted — nothing taken. Try again."); }
  /* gentle step-back out of a swinging door's path */
  if(p.nudgeX!=null&&!G.climb){
    if(Math.abs(dx)>0.22||Math.abs(p.nudgeX-p.x)<3) p.nudgeX=null;
    else { p.x+=Math.sign(p.nudgeX-p.x)*Math.min(Math.abs(p.nudgeX-p.x),150*dt);
           p.face=p.nudgeX>p.x?1:-1; p.walk+=dt*8; }
  }
  if(p.moving){
    var speed=BS.isSneaking()?92:(BS.input.run?275:185);
    if(BS.isSick()) speed*=0.45; /* fever: everything is uphill */
    speed*=BS.injurySpeedMul(); /* limp (stacks with fever: very slow) */
    if(G.carryBucket) speed*=G.carryBucket.level>=0.05?0.62:0.82; /* heavy bucket, both hands */
    if(p.energy<12) speed*=0.65;
    var nx=p.x+dx*speed*dt;
    p.face=dx>0?1:-1; p.walk+=dt*(BS.input.run?13:9);
    /* door / wall collision */
    G.doors.forEach(function(door){
      if(door.floor!==p.floor||door.open) return;
      if((p.x<door.x&&nx>=door.x-14)||(p.x>door.x&&nx<=door.x+14)){
        nx = p.x<door.x? door.x-14 : door.x+14;
        if(G.doorCd<=0){ G.doorCd=1.2;
          BS.toast(door.locked?"🔒 Locked door — knock, then chop with an axe."
            :BS.doorNeedsKnock(door)?"🚪 Press USE to knock first."
            :"🚪 Door closed — press USE to open."); }
      }
    });
    if(p.floor>=3&&p.floor<BS.ROOF){
      ["L","R"].forEach(function(sd){
        var sx=BS.flatLayout(sd).sliding, sdoor=BS.balconyDoorAt(p.floor,sd);
        if(!sdoor.open&&((p.x<sx&&nx>=sx-12)||(p.x>sx&&nx<=sx+12))){
          sdoor.open=true; BS.audio.door();
          if(G.doorCd<=0){ G.doorCd=1.2; BS.toast("🪟 You slide the balcony door open."); }
        }
      });
    }
    p.x=clamp(nx,26,BS.W-26);
    if(BS.input.run&&!G.carryBucket) p.energy=clamp(p.energy-dt*0.8,0,100);
  }
  /* stairs: ONE floor per deliberate push — holding never chains floors.
     Lock clears only when the joystick/keys return to neutral. */
  if(Math.abs(dy)>0.55 && !G.stairLock && G.stairCd<=0 && BS.inStairZone(p.floor,p.x) &&
     (BS.groupAt(p.floor,p.x)==="mid"||BS.groupAt(p.floor,p.x)==="park"||p.floor===BS.ROOF)){
    BS.changeFloor(dy<0?1:-1);
  }
  G.explored[BS.roomKey(p.floor,p.x)]=true;

  /* search channel: step to the kneeling spot, kneel, rummage.
     searchAmt eases the pose in and back out (also on cancel). */
  var sTarget=(G.search&&G.search.t>=(G.search.stepDur||0)*0.55)?1:0;
  p.searchAmt=clamp((p.searchAmt||0)+clamp(sTarget-(p.searchAmt||0),-dt*3.4,dt*3.4),0,1);
  if(G.search){
    G.search.t+=dt;
    if(G.search.toX!=null&&G.search.t<G.search.stepDur){
      var su=G.search.t/G.search.stepDur; su=su*su*(3-2*su);
      p.x=G.search.fromX+(G.search.toX-G.search.fromX)*su;
      if(Math.abs(G.search.toX-G.search.fromX)>56) p.walk+=dt*9; /* a few paces over */
    }else if(G.search.toX!=null) p.x=G.search.toX;
    G.search.sndT=(G.search.sndT||0)-dt;
    if(G.search.sndT<=0){ G.search.sndT=0.22; BS.audio.rummage(); }
    if(G.search.t>=G.search.dur){ var sr=G.search; G.search=null;
      if(sr.special==="deadrobber") BS.finishDeadRobber();
      else if(sr.car) BS.finishSearchCar(sr.car); else BS.finishSearch(sr.c); }
  }

  /* Biscuit: warns (growl → door barking), bites ankles to slow
     enemies, takes kicks, flees home to hide when hurt, recovers. */
  d.barkT-=dt; d.bubbleT-=dt; d.nipT-=dt;
  d.alertT=Math.max(0,(d.alertT||0)-dt);
  d.hurtT=Math.max(0,(d.hurtT||0)-dt);
  d.biteT=Math.max(0,(d.biteT||0)-dt);
  d.shakeT=Math.max(0,(d.shakeT||0)-dt);
  if(G.weather==="rain"&&BS.isBalcony(d.floor,d.x)&&d.state==="follow"){
    if(!d.wet){ d.wet=true; }
    else if(d.shakeT<=0&&Math.random()<dt*0.35){
      d.shakeT=0.7; d.bubble="Shake shake! 💦"; d.bubbleT=1.2; BS.audio.splash();
    }
  }else if(d.wet&&!BS.isBalcony(d.floor,d.x)){
    d.wet=false; d.shakeT=0.7; d.bubble="Shake shake! 💦"; d.bubbleT=1.2; BS.audio.splash();
  }
  if(d.bubbleT<=0) d.bubble="";
  BS.updateThreat(dt);
  var threat=G.threat;
  var danger=null;
  G.enemies.forEach(function(e){
    if(e.hp>0&&!e.flee&&Math.abs(e.floor-p.floor)<=1 && Math.abs(e.x-p.x)<420) danger=e;
  });
  if(threat) danger=threat.e;
  var dogHome=(d.floor===BS.HOME.floor&&BS.groupAt(d.floor,d.x)==="L");
  var playerHome2=(p.floor===BS.HOME.floor&&BS.groupAt(p.floor,p.x)==="L");
  /* barking: frantic at the door, alert when danger is merely near */
  if(danger&&d.state!=="hide"&&d.barkT<=0){
    d.barkT=threat?1.35:2.6;
    d.bubble=threat?"Woof! ❗":"Woof! ⚠️"; d.bubbleT=1.3;
    d.alertT=Math.max(d.alertT,1.6);
    if(danger.floor===d.floor) d.face=danger.x>=d.x?1:-1;
    BS.audio.bark();
    if(danger.kind==="robber"&&danger.state==="toHome"){
      danger.barkScare=(danger.barkScare||0)+1;
      if(danger.barkScare>=6&&d.happy>45&&!danger.flee){
        danger.flee=true; BS.today().dogScared=true;
        BS.toast("🐶 Biscuit barked the robber off! Good boy.");
        if(G.sleep) G.sleep.events.push("Biscuit barked the robber away from your door.");
      }
    }
  }
  /* recovery under the bed */
  if(d.state==="hide"){
    d.floor=BS.HOME.floor; d.x=815; d.face=1;
    d.hp=clamp(d.hp+dt*(d.hunger>50?2.4:1.3),0,d.maxHp);
    if(d.hp>=70){
      d.state="follow"; d.bubble="♥"; d.bubbleT=1.6; BS.audio.yip();
      BS.toast("🐶 Biscuit crawls out from under the bed, feeling better (🐾"+Math.round(d.hp)+"%). He's back!");
      BS.save();
    }
  }
  /* flee home: real pathing (doors/stairs) when nearby, fast when far */
  if(d.state==="fleeHome"&&!d.climb){
    var fr=routeNPC(d,BS.HOME.floor,815,dt,Math.abs(d.floor-BS.HOME.floor)>2?520:340);
    if(fr===true||fr==="blocked"){
      d.floor=BS.HOME.floor; d.x=815; d.state="hide";
      var hd=BS.homeDoor(); if(hd&&!hd.locked) hd.open=false; /* slips in, door shut behind him */
      d.bubble="💤 hiding"; d.bubbleT=2.5;
      BS.toast("🐶 Biscuit is hiding under your bed, recovering. Feed him to help him heal.");
      BS.save();
    }
  }
  /* fight: lunge at ankles, slow them, take the occasional kick */
  var fightTarget=null;
  if(d.state!=="hide"&&d.state!=="fleeHome"&&danger&&danger.floor===d.floor&&
     BS.groupAt(danger.floor,danger.x)===BS.groupAt(d.floor,d.x)&&
     (Math.abs(danger.x-p.x)<300||danger.state==="steal"||danger.aggro))
    fightTarget=danger;
  if(fightTarget&&!G.climb&&!d.climb){
    d.state="fight";
    var ankleX=fightTarget.x-(fightTarget.x>=d.x?40:-40);
    if(Math.abs(ankleX-d.x)>10){
      d.face=ankleX>d.x?1:-1;
      d.x+=d.face*Math.min(Math.abs(ankleX-d.x),330*dt);
      d.walk+=dt*13;
    }else d.face=fightTarget.x>=d.x?1:-1;
    if(Math.abs(fightTarget.x-d.x)<72&&d.nipT<=0){
      d.nipT=1.6; d.biteT=0.38;
      fightTarget.hp-=6; fightTarget.flash=0.18;
      fightTarget.slowT=2.6; fightTarget.shakeT=0.55; /* slowed + shake-off pause */
      d.bubble="Snap! 🦷"; d.bubbleT=0.9;
      BS.audio.bite(); BS.audio.bark();
      if(fightTarget.kind==="mutant") BS.audio.mutantScreech(); else BS.audio.robberYelp();
      if(!fightTarget.dogBit){ fightTarget.dogBit=true;
        BS.toast("🐶 Biscuit bites the "+fightTarget.kind+"'s ankle — slowed down! (-6)"); }
      BS.checkEnemyDeaths();
    }
    if(Math.abs(fightTarget.x-d.x)<84&&(fightTarget.kickT||0)<=0&&fightTarget.shakeT<=0){
      fightTarget.kickT=rand(2.4,3.8);
      BS.hurtDog(fightTarget.kind==="mutant"?6:4.5,fightTarget.x);
    }
  }else if(d.state==="fight") d.state="follow";
  /* at the door, barking at whoever is rattling it */
  if(threat&&threat.stage>=2&&!fightTarget&&d.state!=="hide"&&d.state!=="fleeHome"&&
     (dogHome||playerHome2)&&d.floor===BS.HOME.floor&&!d.climb){
    d.state="alertDoor";
    var doorX=BS.DOOR_L-54;
    if(Math.abs(doorX-d.x)>12){
      d.face=doorX>d.x?1:-1;
      d.x+=d.face*Math.min(Math.abs(doorX-d.x),340*dt);
      d.walk+=dt*13;
    }else d.face=1; /* nose to the door */
  }else if(d.state==="alertDoor"&&!threat) d.state="follow";
  /* ordinary following (never while hiding / fleeing / fighting) */
  if(!G.climb&&!d.climb&&d.state==="follow"){
    if(d.floor!==p.floor){ d.floor=p.floor; d.x=p.x-p.face*48; }
    var dogDist=p.x-d.x, dogTarget=p.x-p.face*48;
    var searchTx=G.search?(G.search.c?G.search.c.x:(G.search.car?G.search.car.x-72:120)):null;
    if(searchTx!=null&&d.floor===p.floor) dogTarget=searchTx-p.face*112; /* sniff beside you, clear of your kneel */
    var walkingToDog=p.moving&&Math.sign(BS.input.dx)===Math.sign(dogDist)&&Math.abs(dogDist)<110;
    if(Math.abs(dogTarget-d.x)>14&&!walkingToDog){
      d.face=dogTarget>d.x?1:-1;
      var dogSpeed=Math.abs(dogTarget-d.x)>240?360:262;
      d.x+=d.face*Math.min(Math.abs(dogTarget-d.x),dogSpeed*dt);
      d.walk+=dt*11;
    }else if(searchTx!=null&&d.floor===p.floor){
      d.face=searchTx>=d.x?1:-1; /* nose toward the container */
    }else if(danger&&danger.floor===d.floor){
      d.face=danger.x>=d.x?1:-1; /* alert, facing the danger */
    }else if(Math.abs(dogDist)<90){
      d.face=dogDist>=0?1:-1; /* sits and looks at you — feed me! */
    }
  }
  /* slow natural recovery when safe and fed */
  if(d.state==="follow"&&!danger&&d.hunger>45)
    d.hp=clamp(d.hp+dt*0.35,0,d.maxHp);

  BS.updateNeighbours(dt);
  var maya=G.neighbours[1];
  if(maya.friend>=3){
    G.enemies.forEach(function(e){
      if(e.floor===maya.floor && Math.abs(e.x-maya.x)<300 && Math.random()<dt*0.5){
        e.hp-=6; e.flash=0.15; BS.toast("🏏 Maya whacks the "+e.kind+"! (-6)");
      }
    });
    BS.checkEnemyDeaths();
  }

  /* night robbers */
  if(BS.isNight()&&!G.powerOn){
    G.robberT-=dt;
    if(G.robberT<=0){
      G.robberT=Math.max(45,rand(95,150)-G.day*6);
      if(G.enemies.filter(function(e){return e.kind==="robber";}).length<1+Math.floor(G.day/3)) BS.spawnRobber();
    }
  }
  BS.updateEnemies(dt);
  /* autosave occasionally */
  G.msgT+=dt;
  if(G.msgT>20){ G.msgT=0; BS.save(); }
};

