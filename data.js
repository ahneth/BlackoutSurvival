/* data.js */
"use strict";
/* Blackout Survival — static data: items, 21-floor tower + B2/B1 parking, neighbours, cars. */
window.BS = window.BS || {};
BS.VERSION = "2.2.3";
BS.DOG_NAME = "Biscuit";
/* v1.5.0 wide tower: balcony 190 + flat interior 900 + corridor 500 +
   flat interior 900 + balcony 190. Flats are ~1.67x wider than v1.4. */
BS.W = 2680;
BS.DOOR_L = 1090; BS.DOOR_R = 1590;
BS.BALCONY_W = 190;
BS.FLOOR_H = 150;
/* floor indices: 0=B2 parking, 1=B1 parking, 2=G lobby, 3=1F … 23=21F, 24=Roof */
BS.FLOORS = 25;
BS.ROOF = 24; BS.LOBBY = 2;
BS.FLOOR_NAME = ["B2","B1","G"];
for(var _f=1;_f<=21;_f++) BS.FLOOR_NAME.push(_f+"F");
BS.FLOOR_NAME.push("Roof");
BS.groundY = function(f){ return (BS.FLOORS-1-f)*BS.FLOOR_H + 132; };
BS.HOME = { floor:12, side:"L" };           /* 10F left */
BS.BUCKET_X = 92;                            /* home rain bucket, out on the balcony */
BS.STAIR_X = 1430;                           /* staircase beside the elevator */
BS.STAIR_ZONE = 92;
BS.ELEV_X = 1170;                            /* dead elevator shaft */
BS.inStairZone = function(floor,x){
  if(floor<2) return Math.abs(x-BS.STAIR_X)<BS.STAIR_ZONE;   /* parking stair core */
  return Math.abs(x-BS.STAIR_X)<BS.STAIR_ZONE;
};
BS.isParking = function(f){ return f<2; };
/* deterministic pseudo-random so every build has the same tower */
BS.seedRand = function(seed){ var x=Math.sin(seed*127.1+311.7)*43758.5453; return x-Math.floor(x); };

BS.ITEMS = {
  canned:  {icon:"🥫", name:"Canned food", desc:"Eat: +45 hunger", food:45},
  snack:   {icon:"🍫", name:"Snack bar",   desc:"Eat: +20 hunger", food:20},
  water:   {icon:"💧", name:"Water bottle",desc:"Drink: +50 thirst", drink:50},
  dogfood: {icon:"🦴", name:"Dog food",    desc:"BAG → 🐶 Feed Biscuit (+55 hunger)", dog:55},
  bandage: {icon:"🩹", name:"Bandage",     desc:"Wrap an injury: stops bleeding & infection · +25 HP", heal:25},
  firstaid:{icon:"🧰", name:"First-aid kit",desc:"Bandage + medicine in one: treats injury & fever", heal:40},
  medicine:{icon:"💊", name:"Medicine",    desc:"Fever medicine: big recovery boost when sick · +55 HP", heal:55},
  battery: {icon:"🔋", name:"Battery",     desc:"Use: +30 power", power:30},
  carbattery:{icon:"🔋",name:"Car battery",desc:"Use: +60 power", power:60},
  fuel:    {icon:"⛽", name:"Fuel can",    desc:"Neighbours trade well for this"},
  axe:     {icon:"🪓", name:"Axe",         desc:"Equip: DEVASTATING dmg 32, slow swing · chop locked doors & cars"},
  torch:   {icon:"🔦", name:"Bright flashlight", desc:"Upgrade: wider, brighter beam (uses power)"},
  lantern: {icon:"🔦", name:"Flashlight",  desc:"LIGHT button: beam points where you face (uses power)"}, /* legacy id, migrated to torch */
  bat:     {icon:"🏏", name:"Baseball bat",desc:"Equip: strong weapon"},
  pipe:    {icon:"🔧", name:"Metal pipe",  desc:"Equip: decent weapon"},
  bigbag:  {icon:"🎒", name:"Big backpack",desc:"Use: backpack 8 → 14 slots"},
  bucket2: {icon:"🪣", name:"Big rain bucket",desc:"Use: your balcony bucket holds 10L, fills faster"},
  solar2:  {icon:"☀️", name:"Solar panel+",desc:"Use at home: charges 2× faster"},
  lockparts:{icon:"🔩",name:"Lock & planks",desc:"Use at home: barricade your door"},
  key:     {icon:"🗝️", name:"Brass key",   desc:"Opens locked doors"},
  scrap:   {icon:"⚙️", name:"Scrap",       desc:"Neighbours trade for this"},
  veg:     {icon:"🥬", name:"Vegetables",  desc:"Eat: +35 hunger · neighbours love gifts of these", food:35},
  soil:    {icon:"🪴", name:"Bag of soil", desc:"Use on a rooftop farm plot"},
  seeds:   {icon:"🌱", name:"Seed packet", desc:"Plant in soil on the rooftop farm"},
  knife:   {icon:"🔪", name:"Kitchen knife",desc:"Equip: fast weapon, short reach"},
  solarpanel:{icon:"☀️",name:"Spare solar panel",desc:"Install on the roof or your balcony: more power"},
  note:    {icon:"📝", name:"Crumpled note",desc:"Read it — someone left a hint"}
};
BS.WEAPON_DMG = { fist:8, pipe:16, knife:19, bat:24, axe:32 }; /* axe = strongest, ~4x fist */
BS.WEAPON_RANGE = { fist:96, pipe:104, knife:92, bat:118, axe:112 };
BS.WEAPON_CD = { fist:0.38, pipe:0.40, knife:0.26, bat:0.46, axe:0.62 }; /* knife fast, bat medium, axe slow */

BS.segments = function(f){
  if(f===BS.ROOF) return [{x0:0,x1:BS.W,group:"roof"}];
  if(f<2) return [{x0:0,x1:BS.W,group:"park"}];
  return [
    {x0:0,        x1:BS.DOOR_L, group:"L"},   /* balcony + flat */
    {x0:BS.DOOR_L,x1:BS.DOOR_R, group:"mid"},
    {x0:BS.DOOR_R,x1:BS.W,      group:"R"}    /* flat + balcony */
  ];
};
BS.groupAt = function(f,x){
  var segs=BS.segments(f);
  for(var i=0;i<segs.length;i++) if(x>=segs[i].x0 && x<segs[i].x1) return segs[i].group;
  return f<2?"park":"mid";
};
BS.roomKey = function(f,x){
  if(f===BS.ROOF) return f+"-roof";
  if(f<2) return f+"-park";
  var g=BS.groupAt(f,x);
  return f+"-"+(g==="mid"?"C":g);
};
BS.flatLabel = function(f,side){ return BS.FLOOR_NAME[f]+side; };
BS.roomName = function(f,x){
  if(f===BS.ROOF) return "Roof";
  if(f<2) return BS.FLOOR_NAME[f]+" underground parking";
  var g=BS.groupAt(f,x);
  if(BS.isBalcony(f,x)) return BS.flatLabel(f,g)+" balcony";
  if(g==="mid") return BS.FLOOR_NAME[f]+" corridor";
  if(f===BS.LOBBY) return g==="L"?"Lobby":"Mail room";
  if(f===BS.HOME.floor&&g==="L") return "Your flat (10F)";
  var nb=BS.NEIGHBOURS.filter(function(n){return n.floor===f&&n.home.slice(-1)===g;})[0];
  if(nb) return nb.name+"'s flat ("+BS.flatLabel(f,g)+")";
  return "Flat "+BS.flatLabel(f,g);
};
/* Every flat has the SAME wide layout (mirrored L/R), from the front
   door inward: entrance hall, living/bed area, closet, kitchen FAR
   from the door, bathroom, then a balcony at the far outer end with
   a sliding glass door and a rain bucket. Only colours, clutter,
   damage and loot vary — a real tower block. */
BS.flatLayout = function(side){
  if(side==="L") return {balcony:92,balcony0:0,balcony1:190,sliding:190,
    bath:300,bathCab:405,kitchen:545,closet:675,bed:840,journal:918,
    entrance:995,door:BS.DOOR_L,x0:0,x1:BS.DOOR_L,inner0:190,inner1:BS.DOOR_L};
  return {balcony:2588,balcony0:2490,balcony1:2680,sliding:2490,
    bath:2380,bathCab:2275,kitchen:2135,closet:2005,bed:1840,journal:1762,
    entrance:1685,door:BS.DOOR_R,x0:BS.DOOR_R,x1:BS.W,inner0:BS.DOOR_R,inner1:2490};
};
BS.isBalcony = function(f,x){
  if(f<3||f>=BS.ROOF) return false;
  return x<BS.BALCONY_W || x>BS.W-BS.BALCONY_W;
};
BS.flatKey = function(f,side){ return f+"-"+side; };
BS.TUB_CAP = 30;
BS.BUCKET_CAP = 5; /* litres, per balcony bucket */
BS.flatOccupant = function(f,side){
  if(f===BS.HOME.floor&&side==="L") return "you";
  var nb=BS.NEIGHBOURS.filter(function(n){return n.floor===f&&n.home.slice(-1)===side;})[0];
  return nb?nb.id:null;
};
/* occupied flats: proper bed. Empty flats: usually NO bed — sometimes
   a bare mattress / stripped frame you can nap on poorly. */
BS.flatBed = function(f,side){
  if(BS.flatOccupant(f,side)) return "bed";
  var r=BS.seedRand(f*17+(side==="L"?3:5));
  return r<0.32?"mattress":(r<0.48?"frame":"none");
};
BS.makeTubWater = function(){
  var T={};
  for(var f=3;f<BS.ROOF;f++) ["L","R"].forEach(function(side){
    if(f===BS.HOME.floor&&side==="L") return;
    var occ=BS.flatOccupant(f,side);
    if(occ) T[f+"-"+side]=12; /* neighbours keep some water in the tub */
    else { var r=BS.seedRand(f*23+(side==="L"?7:11));
      T[f+"-"+side]=r<0.4?3+Math.floor(BS.seedRand(f*29+(side==="L"?1:2))*7):0; }
  });
  return T;
};
/* A rain bucket on EVERY balcony, each with its own saved level. */
BS.makeBuckets = function(){
  var B={};
  for(var f=3;f<BS.ROOF;f++) ["L","R"].forEach(function(side){
    var r=BS.seedRand(f*31+(side==="L"?3:9));
    B[f+"-"+side]={level:(f===BS.HOME.floor&&side==="L")?0:Math.round(r*20)/10,
      cap:BS.BUCKET_CAP,placed:true};
  });
  return B;
};
BS.makeBalconyDoors = function(){
  var D={};
  for(var f=3;f<BS.ROOF;f++) ["L","R"].forEach(function(side){
    var open=(f===BS.HOME.floor&&side==="L")||BS.seedRand(f*7+(side==="L"?1:4))>0.55;
    D[f+"-"+side]={open:open,anim:open?1:0};
  });
  return D;
};
/* locked flats (brass key): a few, incl. the dark mutant flat near the top */
/* ~25% of empty flats are locked (padlock + chain). Never an occupied
   flat, never home. An axe (or the brass key) gets you in. */
BS.LOCKED_ROOMS = {"11-R":1,"19-L":1,"23-R":1,"8-L":1,"5-R":1,"7-L":1,
  "9-R":1,"13-L":1,"15-R":1,"17-L":1,"20-R":1}; /* never an occupied flat */
/* secret flats: somebody used to live here… */
BS.NERD_FLAT = {floor:15,side:"L"};      /* 13F left: gadgets + spare solar panels */
BS.GARDENER_FLAT = {floor:6,side:"R"};   /* 4F right: soil + seeds */
BS.SPORTS_FLAT = {floor:8,side:"R"};     /* 6F right: baseball bat */
/* rooftop farm: 6 plots either side of the stairwell */
BS.FARM_X = [1010,1130,1250,1610,1730,1850];
BS.TANK_X = 820; BS.TANK_CAP = 500;
BS.makeFarm = function(){
  return BS.FARM_X.map(function(x){ return {x:x,soil:false,crop:false,growth:0,watered:false}; });
};
BS.makeDoors = function(){
  var d=[];
  for(var f=2;f<BS.ROOF;f++){
    d.push({floor:f,x:BS.DOOR_L,side:"L",open:false,locked:!!BS.LOCKED_ROOMS[f+"-L"],anim:0});
    d.push({floor:f,x:BS.DOOR_R,side:"R",open:false,locked:!!BS.LOCKED_ROOMS[f+"-R"],anim:0});
  }
  return d;
};

BS.makeContainers = function(){
  var C=[];
  function add(floor,x,icon,name,loot,owner,fixed){ C.push({floor:floor,x:x,icon:icon,name:name,loot:loot,searched:false,searchedDay:-99,owner:owner||null,remaining:null,fixed:!!fixed}); }
  var kitchen=["canned","canned","snack","water","snack"];
  var bath=["bandage","medicine","firstaid","snack"];
  var closet=["snack","battery","scrap","dogfood","bandage"];
  var rich=["canned","medicine","battery","water","bat","bigbag"];
  /* G lobby + mail room */
  add(2,430,"🧳","Lost luggage",["snack","water","battery","scrap"]);
  add(2,700,"📦","Lobby crates",["scrap","canned","water"]);
  add(2,2050,"📮","Mail boxes",["scrap","snack","battery"]);
  add(2,2350,"📦","Parcels",["canned","dogfood","water","scrap"]);
  /* neighbours' real stock, in their kitchens/closets */
  add(10,2135,"🧊","Priya's fridge",kitchen,"priya");
  add(10,2005,"🗄️","Priya's cabinet",closet,"priya");
  add(14,2135,"🧊","Maya's fridge",kitchen,"maya");
  add(14,2005,"🧺","Maya's basket",["snack","dogfood","bandage"],"maya");
  add(18,545,"🧊","Ben's fridge",kitchen,"ben");
  add(18,675,"🧰","Ben's toolbox",["pipe","scrap","battery","lockparts"]);
  /* brass key hides in the 2L closet so locked flats are reachable */
  add(4,545,"🧊","Fridge 2L",kitchen);
  add(4,675,"🚪","Closet 2L",["key","dogfood","battery","snack"]);
  add(4,405,"🛁","Bathroom cabinet 2L",bath);
  /* every empty flat: kitchen cabinet (food/water bias), bathroom
     cabinet (medicine/water bias), sometimes a closet. Finite loot,
     never refills; some flats are already picked clean. */
  for(var f=3;f<BS.ROOF;f++){
    ["L","R"].forEach(function(side){
      var key=f+"-"+side;
      if(BS.flatOccupant(f,side)) return;
      if(f===4&&side==="L") return; /* 2L done above */
      var lay=BS.flatLayout(side), lbl=BS.flatLabel(f,side);
      var r=BS.seedRand(f*10+(side==="L"?1:2));
      var r2=BS.seedRand(f*13+(side==="L"?4:6));
      var r3=BS.seedRand(f*19+(side==="L"?8:9));
      var kc={floor:f,x:lay.kitchen,icon:"🍳",name:"Kitchen cabinet "+lbl,
        loot:BS.LOCKED_ROOMS[key]?rich:kitchen,searched:false,searchedDay:-99,owner:null,remaining:null};
      if(r<0.15){ kc.searched=true; kc.remaining=[]; } /* picked clean */
      C.push(kc);
      if(r2<0.78) add(f,lay.bathCab,"🛁","Bathroom cabinet "+lbl,
        ["medicine","bandage","water","medicine","bandage","firstaid"]);
      if(r3<0.52) add(f,lay.closet,r3>0.36?"🚪":"🧺",
        (r3>0.36?"Closet ":"Laundry basket ")+lbl,closet);
    });
  }
  /* ---- secret spots: hidden, discoverable, never refilled ---- */
  add(1,118,"🧰","Maintenance corner",["axe","scrap"],null,true);       /* B1 parking */
  add(BS.NERD_FLAT.floor,736,"💻","Gadget desk",["solarpanel","solarpanel","battery","scrap"],null,true);
  add(BS.GARDENER_FLAT.floor,1944,"🪴","Plant shelf",["soil","seeds","seeds"],null,true);
  add(BS.GARDENER_FLAT.floor,2520,"🌿","Balcony planter",["soil","seeds"],null,true);
  add(BS.SPORTS_FLAT.floor,1944,"🏟️","Sports corner",["bat","snack","water"],null,true);
  add(4,2040,"🔪","Knife block 2R",["knife"],null,true);
  /* roof */
  add(BS.ROOF,2050,"🏚️","Roof shed",["soil","seeds","scrap"],null,true);
  add(BS.ROOF,450,"📦","Roof crates",["scrap","battery","solar2","bucket2"]);
  add(BS.ROOF,2250,"🧰","Roof toolbox",["lockparts","scrap","torch","battery"]);
  add(BS.ROOF,950,"🎒","Abandoned bag",["torch","snack","water","bandage"]);
  return C;
};

/* Underground parking cars: each searchable ONCE, never refills. */
BS.makeCars = function(){
  var cars=[], cols=["#c94f4f","#4f7fc9","#c9c9c9","#3f3f46","#e0b84f","#5aa469","#8a5aa4","#d97b36","#4fb8c9","#f2f2f2"];
  var lootPool=["scrap","battery","snack","water","bandage","dogfood","fuel","pipe","scrap","medicine","carbattery","bat","battery","axe","canned","knife","seeds"];
  [1,0].forEach(function(f){ /* B1 then B2 */
    for(var i=0;i<8;i++){
      var x=210+i*320+(f===0?70:0);
      if(Math.abs(x-BS.STAIR_X)<150) continue; /* keep stair core clear */
      var r=BS.seedRand(f*100+i*7+3);
      cars.push({floor:f,x:x,color:cols[Math.floor(r*cols.length)],shape:i%3,
        searched:false,remaining:null,locked:r>0.72,alarmed:r>0.55&&r<=0.72,
        loot:[lootPool[Math.floor(BS.seedRand(f*31+i*13)*lootPool.length)],
              lootPool[Math.floor(BS.seedRand(f*17+i*29+5)*lootPool.length)]]});
    }
  });
  return cars;
};

BS.NEIGHBOURS = [
  {id:"priya",name:"Priya",floor:10,x:1840,stockFood:3,stockWater:2,hunger:78,thirst:72,color:"#ff9ecb",hat:"#ffd166",home:"10-R",
   lines:["Oh! A living neighbour. I thought I was the last one on 8F.",
          "Rain on the balcony = free water. Pour it in your bathtub, trust me.",
          "The elevator died with the power. Twenty-one floors of stairs… my knees!",
          "If robbers come, I'll shout. Friends look out for each other.",
          "Stock some medicine, honestly. A fever in this place with empty shelves is no joke."]},
  {id:"maya",name:"Maya",floor:14,x:1840,stockFood:2,stockWater:2,hunger:70,thirst:68,color:"#7be0a3",scarf:"#ff6b6b",home:"14-R",
   lines:["Biscuit still with you? Lucky. Mine... never mind. Give him a scratch for me.",
          "12F, no elevator. Every can of food I scavenge, I carry up twelve floors.",
          "I keep a bat by the door. Robbers learn fast.",
          "Bring me scrap and I'll trade you food. Fair is fair."]},
  {id:"ben",name:"Old Ben",floor:18,x:840,stockFood:4,stockWater:2,hunger:82,thirst:76,color:"#8ecbff",hat:"#5b8c5a",home:"18-L",
   lines:["Sixty years in this building, 16F. The blackout won't evict me — stairs or no stairs.",
          "Stock up, kid. Hungry people make stupid mistakes.",
          "Hurt? Sit down, I'll patch you up. I was a nurse, once.",
          "Barricade your door at night. Trust an old man on this."]}
];
BS.WEATHER = {
  sunny:{icon:"☀️",name:"Sunny"},
  cloudy:{icon:"☁️",name:"Cloudy"},
  rain:{icon:"🌧️",name:"Rain"}
};
