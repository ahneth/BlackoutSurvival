/* render.js */
"use strict";
/* Canvas rendering: side-section building, cartoon people + Biscuit, can't-see-through-walls darkness. */
window.BS = window.BS || {};
var overlayCv=null;
function skyColors(h,weather){
  if(h>=7&&h<17) return weather==="rain"?["#5b6b82","#8fa0b5"]:weather==="cloudy"?["#7d93b2","#b9c9dc"]:["#6db9e8","#cfeef7"];
  if(h>=17&&h<19.5) return ["#e8875a","#f7c98b"];
  if(h>=5.5&&h<7) return ["#7a7fb8","#e8b48a"];
  return ["#05081a","#101a38"];
}
BS.daylightAmt=function(){
  var h=BS.G.minutes/60;
  if(h>=7.5&&h<17.5) return 1;
  if(h>=19.5||h<5.5) return 0;
  if(h<7.5) return (h-5.5)/2;
  return 1-(h-17.5)/2;
};
/* v2.2.4 window sunlight geometry. Sun rays are PARALLEL and the
   WHOLE window opening projects: every corner casts its own ray, so
   a shaft is the window rectangle extruded along the sun direction
   until it lands on the floor — glass plus a sheared floor patch
   (a pentagon). The old shaft extruded only the window's top edge,
   which cut a diagonal wedge across the glass and left the
   bottom-left pane dark. Slope = dx travelled per dy fallen:
   morning rays slant right and long, noon is steep and short,
   evening slants left. L flats catch the morning sun, R flats the
   evening sun; the far side gets only dim ambient. */
BS.sunSlopeAt=function(h){ return BS.clamp((12.5-h)*0.24,-1.15,1.15); };
BS.sideSunAt=function(x,h,day){
  if(day<0.05) return 1; /* moonlight reaches both sides */
  var away=x<BS.W/2?Math.max(0,h-12.5):Math.max(0,12.5-h);
  return BS.clamp(1.05-away*0.30,0.15,1);
};
BS.sunShaft=function(x,y,w,hh,slope,floorY){
  function proj(cx,cy){ return [cx+slope*(floorY-cy),floorY]; }
  var TL=[x,y],TR=[x+w,y],BR=[x+w,y+hh],BL=[x,y+hh];
  var rays=[TL,TR,BR,BL].map(function(c){ return [c,proj(c[0],c[1])]; });
  var poly=slope>=0?[TL,TR,rays[1][1],rays[3][1],BL]
                   :[TR,TL,rays[0][1],rays[2][1],BR];
  var xs=rays.map(function(r){ return r[1][0]; });
  return {poly:poly,rays:rays,rect:[x,y,w,hh],slope:slope,floorY:floorY,
          patch:[Math.min.apply(null,xs),Math.max.apply(null,xs)]};
};

/* Filled cartoon people, matching Biscuit's style: thick dark outline,
   flat colours, simple shading. Distinct per kind; walk/idle/sneak/hit. */
var PERSON_KINDS={
  player:{skin:"#f2c49b",hair:"#4a3220",top:"#2e7d9b",bottom:"#3c4454",shoes:"#d94f4f",hairStyle:"messy",hoodie:true,pack:"#e07b39"},
  priya:{skin:"#8a5a3b",hair:"#1d1512",top:"#e86aa8",bottom:"#6a4a8a",shoes:"#f2e3c9",hairStyle:"bun",band:"#ffd166"},
  maya:{skin:"#c98a5e",hair:"#2c1c14",top:"#3fae72",bottom:"#33507a",shoes:"#f5f5f5",hairStyle:"waves"},
  ben:{skin:"#e8b48c",hair:"#c9c9c9",top:"#5b84b8",bottom:"#6e5638",shoes:"#4a3a28",hairStyle:"beard",cap:"#5b8c5a",stoop:5},
  robber:{skin:"#d9a878",hair:"#22262e",top:"#2c313c",bottom:"#23262e",shoes:"#17191f",hairStyle:"hood",mask:true,sack:"#b89a68"},
  mutant:{skin:"#8fae6b",hair:"#5d7a44",top:"#4c4a3a",bottom:"#3d3a30",shoes:"#7d9a5c",hairStyle:"spikes",mutant:true,longArms:true}
};
/* v2.2.2: a proper cartoon axe (like 🪓), shared by hand / swing /
   door-chop / ground drop. Local frame: +X runs from the grip up the
   handle to the head, +Y is the blade side — so the convex cutting
   edge always faces the way the holder faces, mirrored or not.
   Steel head at the TOP of a wooden handle: flat poll at the back,
   wedge cheeks flaring to a curved edge, eye where the handle passes
   through. Grip sits in the handle's lower third. */
function drawAxeShape(ctx,gx,gy,ang,len){
  var OUT="#26202a", L=len||54, u=L/54, hx=L*0.80; /* eye centre */
  ctx.save(); ctx.translate(gx,gy); ctx.rotate(ang);
  ctx.lineCap="round"; ctx.lineJoin="round";
  /* steel head: dark poll -> grey cheek -> pale sharpened edge */
  var steel=ctx.createLinearGradient(0,-7*u,0,16*u);
  steel.addColorStop(0,"#57626f"); steel.addColorStop(0.55,"#7e8b99");
  steel.addColorStop(1,"#a7b8c8");
  ctx.fillStyle=steel; ctx.strokeStyle=OUT; ctx.lineWidth=2.4*u;
  ctx.beginPath();
  ctx.moveTo(hx-5.5*u,-6.5*u);                 /* flat poll / butt */
  ctx.lineTo(hx+5.5*u,-6.5*u);
  ctx.quadraticCurveTo(hx+9*u,-1*u,hx+11*u,9.5*u);   /* cheek flares out */
  ctx.quadraticCurveTo(hx+5*u,15.5*u,hx,15.8*u);     /* convex cutting edge */
  ctx.quadraticCurveTo(hx-5*u,15.5*u,hx-11*u,9.5*u);
  ctx.quadraticCurveTo(hx-9*u,-1*u,hx-5.5*u,-6.5*u);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  /* sharpened edge band, lighter than the cheek */
  ctx.fillStyle="#dce9f4";
  ctx.beginPath();
  ctx.moveTo(hx+11*u,9.5*u);
  ctx.quadraticCurveTo(hx+5*u,15.5*u,hx,15.8*u);
  ctx.quadraticCurveTo(hx-5*u,15.5*u,hx-11*u,9.5*u);
  ctx.quadraticCurveTo(hx-5*u,12.1*u,hx,12.3*u);
  ctx.quadraticCurveTo(hx+5*u,12.1*u,hx+11*u,9.5*u);
  ctx.closePath(); ctx.fill();
  /* cheek shading lines either side of the eye */
  ctx.strokeStyle="rgba(28,36,46,.35)"; ctx.lineWidth=1.7*u;
  ctx.beginPath();
  ctx.moveTo(hx+6.5*u,-3*u); ctx.quadraticCurveTo(hx+8*u,3*u,hx+8.6*u,8*u);
  ctx.moveTo(hx-6.5*u,-3*u); ctx.quadraticCurveTo(hx-8*u,3*u,hx-8.6*u,8*u);
  ctx.stroke();
  /* wooden handle, straight and slightly tapered, through the eye */
  ctx.fillStyle="#a9713d"; ctx.strokeStyle=OUT; ctx.lineWidth=2.2*u;
  ctx.beginPath();
  ctx.moveTo(-L*0.20,-2.7*u); ctx.lineTo(L*0.94,-2.0*u);
  ctx.lineTo(L*0.94,2.0*u); ctx.lineTo(-L*0.20,2.7*u);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.strokeStyle="rgba(92,56,20,.55)"; ctx.lineWidth=1.4*u; /* grain */
  ctx.beginPath();
  ctx.moveTo(-L*0.15,-0.9*u);
  ctx.quadraticCurveTo(L*0.35,-1.4*u,L*0.88,-0.7*u);
  ctx.moveTo(-L*0.12,1.2*u);
  ctx.quadraticCurveTo(L*0.30,0.7*u,L*0.70,1.0*u);
  ctx.stroke();
  /* knob at the grip end + end grain where the handle tops the eye */
  ctx.fillStyle="#8a5a2e"; ctx.strokeStyle=OUT; ctx.lineWidth=2*u;
  ctx.beginPath(); ctx.ellipse(-L*0.20,0,3.6*u,4.3*u,0,0,Math.PI*2);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle="#d9b078";
  ctx.beginPath(); ctx.ellipse(L*0.94,0,2.0*u,2.3*u,0,0,Math.PI*2); ctx.fill();
  /* eye: dark collar where the handle passes through the head */
  ctx.strokeStyle="rgba(24,20,26,.75)"; ctx.lineWidth=1.8*u;
  ctx.beginPath();
  if(ctx.roundRect) ctx.roundRect(hx-3.2*u,-2.9*u,6.4*u,5.8*u,2*u);
  else ctx.rect(hx-3.2*u,-2.9*u,6.4*u,5.8*u);
  ctx.stroke();
  ctx.restore();
}
/* axe swing: slow raise overhead, then a fast blade-first chop.
   ph 0..1 -> handle angle, raised back (-2.9) to chopped down (0.7) */
BS.axeSwingAngle=function(ph){
  var e=ph<0.3?(ph/0.3)*(ph/0.3)*0.18
              :0.18+0.82*Math.pow((ph-0.3)/0.7,1.35);
  return -2.9+3.6*e;
};
function drawPerson(ctx,x,gy,o){
  var s=o.scale||1, face=o.face||1, K=PERSON_KINDS[o.kind]||{};
  var skin=K.skin||"#f2c49b", top=K.top||o.color||"#5b84b8", bottom=K.bottom||"#3c4454",
      hair=K.hair||"#333", shoes=K.shoes||"#333", OUT="#26202a";
  var t=o.t||0, moving=!!o.moving, walk=o.walk||0;
  /* v2.2.1: beam tilt can NEVER stretch the arm — clamp it hard.
     (A stale beam angle once gave tilt=PI and the hand hit the floor.) */
  var beamTilt=Math.max(-0.5,Math.min(0.5,o.beamTilt||0));
  /* cap shoulder->hand distance: normal cartoon arm, no mutant limbs */
  function capHand(sx,sy,hx,hy,maxLen){
    var dx=hx-sx, dy=hy-sy, d=Math.hypot(dx,dy);
    if(d>maxLen&&d>0){ hx=sx+dx/d*maxLen; hy=sy+dy/d*maxLen; }
    return [hx,hy];
  }
  var searching=!!o.searching, climbing=!!o.climbing;
  /* v2.2.3 searching pose: eased kneel IN FRONT of the target.
     sEase 0 = standing, 1 = full kneel; every joint blends, so
     kneeling down and standing back up are smooth, never a snap. */
  var sAmt=o.searchAmt!=null?Math.max(0,Math.min(1,o.searchAmt)):(searching?1:0);
  var sEase=sAmt*sAmt*(3-2*sAmt);
  function mix(a,b){ return a+(b-a)*sEase; }
  var bucketPose=o.bucketPose||null, bucketPhase=o.bucketPhase||0;
  var bendAmt=bucketPose==="lift"?(bucketPhase<0.45?bucketPhase/0.45:1-(bucketPhase-0.45)/0.55)
    :bucketPose==="place"?(bucketPhase<0.5?bucketPhase/0.5:1-(bucketPhase-0.5)/0.5):0;
  var crouch=(o.crouch||bendAmt>0.35)?1:0;
  var stoop=(K.stoop||0)+crouch*9+(K.mutant?10:0);
  var bob=moving?-Math.abs(Math.sin(walk))*(climbing?3.4:2.4)*(o.injured?0.55:1)+(o.injured&&moving?Math.sin(walk)*1.6:0)
                :Math.sin(t*2.1+x*0.01)*0.8; /* walk/climb bob / idle breathing */
  var lean=(o.flash>0||o.hurt)?-5:(K.mutant?7:crouch*6)+(climbing?6:0)+bendAmt*9;
  /* kneel: hips above the kneeling leg, torso upright leaning ~15deg
     toward the opening, head upright with a slight down-tilt.
     (v2.2.2 stacked stoop+lean to shX=26 — torso folded in half.) */
  var hipY=mix(-33+crouch*7+bob*0.5,-24+bob*0.3),
      shY=mix(-57+crouch*11+bob,-48+bob*0.5), headR=K.mutant?12:11;
  var shX=mix(lean+stoop*0.6,7);
  var headX=shX+4, headY=shY-headR-3+3*sEase;
  /* soft shadow cast away from the window light */
  ctx.fillStyle="rgba(10,10,20,"+(o.shadowAlpha==null?0.30:o.shadowAlpha)+")";
  ctx.beginPath();
  ctx.ellipse(x+(o.shadowDx==null?16:o.shadowDx)*s,gy+5*s,28*s,6*s,0,0,Math.PI*2);
  ctx.fill();
  ctx.save(); ctx.translate(x,gy); ctx.scale(face*s,s);
  ctx.lineCap="round"; ctx.lineJoin="round";
  function limb(x0,y0,x1,y1,x2,y2,w1,col1,w2,col2){
    ctx.strokeStyle=OUT; ctx.lineWidth=w1+3.4;
    ctx.beginPath(); ctx.moveTo(x0,y0); ctx.lineTo(x1,y1); ctx.stroke();
    ctx.strokeStyle=col1; ctx.lineWidth=w1;
    ctx.beginPath(); ctx.moveTo(x0,y0); ctx.lineTo(x1,y1); ctx.stroke();
    if(x2!=null){
      ctx.strokeStyle=OUT; ctx.lineWidth=w2+3.2;
      ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
      ctx.strokeStyle=col2; ctx.lineWidth=w2;
      ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
    }
  }
  function shade(hex,f){ /* f<1 darker */
    var n=parseInt(hex.slice(1),16),r=(n>>16)&255,g=(n>>8)&255,b=n&255;
    return "rgb("+Math.round(r*f)+","+Math.round(g*f)+","+Math.round(b*f)+")";
  }
  /* ---- legs (far darker, near lighter) with trousers + shoes ---- */
  var sw=moving?Math.sin(walk)*(climbing?15:13):(crouch?7:4);
  [[-sw,0.72,-2],[sw,1,2]].forEach(function(L,li){
    var footX=L[0]+(crouch?3:0),
        lift=moving?Math.max(0,Math.sin(walk+(L[0]===sw?0:Math.PI)))*(climbing?10:5):0;
    var footY=-2-lift, kneeX=(L[2]+footX)/2+5+crouch*5, kneeY=(hipY+footY)/2+1;
    if(sEase>0){ /* kneel: far knee on the floor (toe tucked behind),
                    near foot planted flat, knee up toward the cabinet */
      var kKnee=li===0?[-4,-4]:[12,-16], kFoot=li===0?[-17,-2]:[13,-2];
      kneeX=mix(kneeX,kKnee[0]); kneeY=mix(kneeY,kKnee[1]);
      footX=mix(footX,kFoot[0]); footY=mix(footY,kFoot[1]);
    }
    limb(L[2],hipY,kneeX,kneeY,footX,footY-3,8.5,shade(bottom,L[1]),7,shade(bottom,L[1]));
    /* shoe / bare mutant foot — kneeling shoe lies flat pointing back */
    ctx.fillStyle=shade(shoes,L[1]); ctx.strokeStyle=OUT; ctx.lineWidth=2.2;
    ctx.beginPath(); ctx.ellipse(footX+mix(3.5,li===0?-1:3.5),footY-1.5,K.mutant?7.5:7,3.6,0,0,Math.PI*2);
    ctx.fill(); ctx.stroke();
    if(K.mutant){ ctx.strokeStyle=OUT; ctx.lineWidth=1.8; ctx.beginPath();
      ctx.moveTo(footX+8,footY-3); ctx.lineTo(footX+12,footY-1);
      ctx.moveTo(footX+7,footY-5); ctx.lineTo(footX+11,footY-5); ctx.stroke(); }
  });
  /* ---- backpack / loot sack behind torso ---- */
  if(o.bag||K.pack){
    if(K.sack){ /* robber's loot sack over the shoulder */
      ctx.fillStyle=K.sack; ctx.strokeStyle=OUT; ctx.lineWidth=2.6;
      ctx.beginPath(); ctx.ellipse(-13,shY+13,11,14,0.25,0,Math.PI*2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-8,shY+1); ctx.lineTo(-3,shY-6); ctx.lineTo(1,shY+1);
      ctx.closePath(); ctx.fillStyle=shade(K.sack,0.85); ctx.fill(); ctx.stroke();
      ctx.strokeStyle=OUT; ctx.lineWidth=2;
      ctx.beginPath(); ctx.moveTo(-14,shY+18); ctx.quadraticCurveTo(-10,shY+22,-6,shY+18); ctx.stroke();
    }else{
      var pack=K.pack||"#8a6d3b";
      ctx.fillStyle=pack; ctx.strokeStyle=OUT; ctx.lineWidth=2.6;
      ctx.beginPath();
      if(ctx.roundRect) ctx.roundRect(-19,shY+3,13,25,5); else ctx.rect(-19,shY+3,13,25);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle=shade(pack,0.78);
      ctx.beginPath();
      if(ctx.roundRect) ctx.roundRect(-19,shY+3,13,9,5); else ctx.rect(-19,shY+3,13,9);
      ctx.fill();
      ctx.fillStyle="rgba(255,255,255,.35)"; ctx.fillRect(-16.5,shY+16,8,7);
    }
  }
  /* long hair behind shoulders */
  if(K.hairStyle==="bun"||K.hairStyle==="waves"){
    ctx.fillStyle=hair; ctx.strokeStyle=OUT; ctx.lineWidth=2.4;
    ctx.beginPath();
    ctx.ellipse(headX-6,headY+9,8.5,K.hairStyle==="waves"?17:13,0.12,0,Math.PI*2);
    ctx.fill(); ctx.stroke();
  }
  /* weapon stowed on the back while searching — never through the body */
  if(sEase>0.05&&o.weapon&&o.weapon!=="fist"&&!o.carry&&!bucketPose){
    ctx.save(); ctx.globalAlpha=Math.min(1,sEase*1.6);
    if(o.weapon==="axe") drawAxeShape(ctx,-11,hipY-1,-1.92,42);
    else{ /* knife/bat/pipe slung diagonally across the back */
      ctx.translate(-13,shY+16); ctx.rotate(-1.15);
      ctx.fillStyle=o.weapon==="bat"?"#d9a05b":o.weapon==="knife"?"#4a3421":"#8b96a3";
      ctx.strokeStyle=OUT; ctx.lineWidth=2.2;
      ctx.beginPath();
      if(ctx.roundRect) ctx.roundRect(-4,-3,o.weapon==="knife"?24:36,6,3);
      else ctx.rect(-4,-3,o.weapon==="knife"?24:36,6);
      ctx.fill(); ctx.stroke();
      if(o.weapon==="knife"){ ctx.fillStyle="#c9d8e6"; ctx.beginPath();
        ctx.moveTo(20,-2.6); ctx.lineTo(33,0); ctx.lineTo(20,2.6);
        ctx.closePath(); ctx.fill(); ctx.stroke(); }
    }
    ctx.restore();
  }
  /* ---- far arm ---- */
  var armSw=moving?-Math.sin(walk)*(climbing?12:9):2;
  var rumF=Math.sin(t*7.3+x*0.05+Math.PI); /* far hand, opposite phase */
  var farHandX=shX-3+armSw, farHandY=hipY+3+(K.longArms?16:0);
  if(sEase>0){ /* both arms reach toward the opening; the flashlight
                  hand stays steadier, aiming the beam inside */
    farHandX=mix(farHandX,o.light==="flashlight"?shX+21:shX+24+rumF*4);
    farHandY=mix(farHandY,o.light==="flashlight"?hipY-16:hipY-14+Math.cos(t*7.3+x*0.05+Math.PI)*3.5);
  }
  if(bucketPose==="pour"){ farHandX=shX+20; farHandY=shY-12; }
  else if(bucketPose==="lift"||bucketPose==="place"){
    farHandX=shX+16+bendAmt*10; farHandY=hipY+3+bendAmt*16;
  }else if(o.carry){ farHandX=shX+17; farHandY=hipY-3; }
  var farCap=capHand(shX-4,shY+7,farHandX,farHandY,
    K.longArms?38:(bucketPose==="lift"||bucketPose==="place"?38:(sEase>0?30:27)));
  farHandX=farCap[0]; farHandY=Math.min(farCap[1],-5);
  limb(shX-4,shY+7,(shX+farHandX)/2-2,(shY+farHandY)/2+3,farHandX,farHandY,
       7.5,shade(top,0.72),6,shade(skin,0.85));
  ctx.fillStyle=shade(skin,0.85); ctx.strokeStyle=OUT; ctx.lineWidth=2;
  ctx.beginPath(); ctx.arc(farHandX,farHandY,3.8,0,Math.PI*2); ctx.fill(); ctx.stroke();
  /* ---- torso: clothes with shading ---- */
  ctx.fillStyle=top; ctx.strokeStyle=o.flash>0?"#ff4455":OUT; ctx.lineWidth=2.7;
  ctx.beginPath();
  ctx.moveTo(shX-9.5,shY+2);
  ctx.quadraticCurveTo(shX+1,shY-3.5,shX+9,shY+1);
  ctx.quadraticCurveTo(shX+12,shY+13,shX+9,hipY+3); /* chest leads */
  ctx.quadraticCurveTo(shX,hipY+6,shX-8.5,hipY+3);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle="rgba(0,0,0,.18)"; /* back-side shading */
  ctx.beginPath();
  ctx.moveTo(shX-10,shY+2); ctx.lineTo(shX-3,shY); ctx.lineTo(shX-3.5,hipY+4);
  ctx.lineTo(shX-8.5,hipY+3); ctx.closePath(); ctx.fill();
  if(K.mutant){ /* torn shirt: skin patch + jagged hem */
    ctx.fillStyle=skin; ctx.beginPath();
    ctx.moveTo(shX+1,shY+12); ctx.lineTo(shX+8,shY+16); ctx.lineTo(shX+3,shY+23);
    ctx.lineTo(shX-1,shY+17); ctx.closePath(); ctx.fill();
  }else if(K.hoodie||o.kind==="player"){
    ctx.strokeStyle="rgba(0,0,0,.35)"; ctx.lineWidth=2; /* zipper at the chest + pocket */
    ctx.beginPath(); ctx.moveTo(shX+6.5,shY+3); ctx.lineTo(shX+6,hipY+2); ctx.stroke();
    ctx.strokeRect(shX-2,hipY-7,10,8);
    ctx.fillStyle=shade(top,0.8); /* hood lump behind neck */
    ctx.beginPath(); ctx.ellipse(shX-8,shY+1,6,5,0.4,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle=OUT; ctx.lineWidth=2; ctx.stroke();
  }else{ /* shirt buttons / neckline */
    ctx.fillStyle="rgba(255,255,255,.75)";
    [0.3,0.55,0.8].forEach(function(v){
      ctx.beginPath(); ctx.arc(shX+6.5,shY+4+(hipY-shY)*v,1.5,0,Math.PI*2); ctx.fill(); });
    ctx.strokeStyle="rgba(0,0,0,.3)"; ctx.lineWidth=2;
    ctx.beginPath(); ctx.moveTo(shX+6.5,shY+3); ctx.lineTo(shX+6,hipY+2); ctx.stroke();
  }
  /* belt */
  ctx.fillStyle="rgba(0,0,0,.35)"; ctx.fillRect(shX-8.5,hipY-1,17,3.6);
  /* ---- near arm: swing / hold light / HIT arc ---- */
  var atk=o.atkT>0, handX,handY;
  if(bucketPose==="pour"){ handX=shX+26; handY=shY-15; }
  else if(bucketPose==="lift"||bucketPose==="place"){
    handX=shX+22+bendAmt*10; handY=hipY+1+bendAmt*18;
  }else if(o.carry){ handX=shX+25; handY=hipY-3+Math.sin(t*3.2+x*0.01)*1.1; }
  else if(atk){
    var ph=1-Math.min(1,o.atkT/(o.atkDur||0.38));
    var ang=o.weapon==="axe"?-2.75+ph*3.55:-2.35+ph*2.9; /* axe: huge overhead arc */
    handX=shX+3+Math.cos(ang)*25; handY=shY+7+Math.sin(ang)*25;
  }else if(sEase>0){ /* near hand rummages in and out of the opening,
                        small alternating motion, elbow bent */
    var rum=Math.sin(t*7.3+x*0.05);
    handX=mix(shX+6-armSw*0.8,shX+27+rum*5);
    handY=mix(hipY+3,hipY-13+Math.cos(t*7.3+x*0.05)*4);
  }else if(climbing){ /* one hand up on the handrail */
    handX=shX+19; handY=shY+16+Math.sin(walk)*3;
  }else if(o.weapon==="axe"){ /* grip low in front of the waist, axe up */
    handX=shX+15;
    handY=hipY-5+(moving?Math.sin(walk)*1.6:Math.sin(t*2.1+x*0.01)*0.8);
  }else if(o.light==="flashlight"){
    handX=shX+21; handY=hipY-12+beamTilt*18+Math.sin(t*3+x*0.01)*1.1;
  }else{
    handX=shX+6-armSw*0.8; handY=hipY+3+(K.longArms?17:0);
  }
  var nearCap=capHand(shX+3,shY+7,handX,handY,
    K.longArms?40:(bucketPose==="lift"||bucketPose==="place"?40:(sEase>0||bucketPose==="pour"?31:29)));
  handX=nearCap[0]; handY=Math.min(nearCap[1],-6);
  var elbX=(shX+3+handX)/2+(atk?2:3),
      elbY=(shY+7+handY)/2+(atk?-3:mix(4,9));
  limb(shX+3,shY+7,elbX,elbY,handX,handY,8,top,6.5,skin);
  ctx.fillStyle=skin; ctx.strokeStyle=OUT; ctx.lineWidth=2;
  ctx.beginPath(); ctx.arc(handX,handY,4.1,0,Math.PI*2); ctx.fill(); ctx.stroke();
  if(K.mutant){ /* claws */
    ctx.strokeStyle="#e8e4d2"; ctx.lineWidth=2; ctx.beginPath();
    [-3,0,3].forEach(function(dx){ ctx.moveTo(handX+dx,handY+3); ctx.lineTo(handX+dx+2,handY+9); });
    ctx.stroke();
  }
  /* weapon in hand */
  if(o.weapon&&o.weapon!=="fist"&&sEase<0.4&&!o.carry&&!bucketPose){
    var atkPh=atk?1-Math.min(1,o.atkT/(o.atkDur||0.38)):0;
    var wa;
    if(o.weapon==="axe"){
      /* idle: held up in front, blade forward, clear of face and dog;
         swing/chop: whole axe rotates round the grip, edge leading */
      wa=atk?BS.axeSwingAngle(atkPh)
            :-1.22+(moving?Math.sin(walk)*0.06:Math.sin(t*2.1+x*0.01)*0.025);
      drawAxeShape(ctx,handX,handY,wa,54); /* ~2/3 of player height */
    }else{
      wa=atk?Math.atan2(handY-(shY+7),handX-(shX+3))
            :(o.weapon==="knife"?-0.7:-0.85);
      ctx.save(); ctx.translate(handX,handY); ctx.rotate(wa);
      ctx.lineCap="round"; ctx.lineJoin="round";
      if(o.weapon==="bat"){ /* tapered wooden barrel, knob at the grip */
        ctx.fillStyle="#d9a05b"; ctx.strokeStyle=OUT; ctx.lineWidth=2.2;
        ctx.beginPath();
        ctx.moveTo(-5,-2.4); ctx.lineTo(16,-2.6);
        ctx.quadraticCurveTo(34,-5.6,42,-4.6);
        ctx.quadraticCurveTo(45,0,42,4.6);
        ctx.quadraticCurveTo(34,5.6,16,2.6);
        ctx.lineTo(-5,2.4); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.strokeStyle="rgba(122,78,32,.5)"; ctx.lineWidth=1.4;
        ctx.beginPath(); ctx.moveTo(4,-0.8);
        ctx.quadraticCurveTo(24,-2.2,40,-1.6); ctx.stroke();
        ctx.fillStyle="#b57f3e"; ctx.strokeStyle=OUT; ctx.lineWidth=2;
        ctx.beginPath(); ctx.ellipse(-5,0,2.8,3.8,0,0,Math.PI*2);
        ctx.fill(); ctx.stroke();
      }else if(o.weapon==="knife"){ /* dark handle, guard, tapered blade */
        ctx.fillStyle="#4a3421"; ctx.strokeStyle=OUT; ctx.lineWidth=2.2;
        ctx.beginPath();
        if(ctx.roundRect) ctx.roundRect(-4,-2.8,13,5.6,2.4);
        else ctx.rect(-4,-2.8,13,5.6);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle="#8a6a3a";
        ctx.fillRect(9,-4.4,2.8,8.8); ctx.strokeRect(9,-4.4,2.8,8.8);
        var bl=ctx.createLinearGradient(0,-4,0,4);
        bl.addColorStop(0,"#93a5b5"); bl.addColorStop(1,"#c9d8e6");
        ctx.fillStyle=bl; ctx.strokeStyle=OUT; ctx.lineWidth=2;
        ctx.beginPath();
        ctx.moveTo(12,-3.6); ctx.lineTo(27,-3.2);
        ctx.quadraticCurveTo(33,-1.6,35,0.6); /* point */
        ctx.quadraticCurveTo(26,3.4,12,3.6);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.strokeStyle="rgba(255,255,255,.8)"; ctx.lineWidth=1.6;
        ctx.beginPath(); ctx.moveTo(14,2.4);
        ctx.quadraticCurveTo(26,2.2,33,0.4); ctx.stroke();
      }else{ /* metal pipe: grey tube with joint rings */
        ctx.fillStyle="#8b96a3"; ctx.strokeStyle=OUT; ctx.lineWidth=2.2;
        ctx.beginPath();
        if(ctx.roundRect) ctx.roundRect(-5,-3.2,40,6.4,3);
        else ctx.rect(-5,-3.2,40,6.4);
        ctx.fill(); ctx.stroke();
        ctx.strokeStyle="rgba(38,44,54,.55)"; ctx.lineWidth=2;
        ctx.beginPath();
        ctx.moveTo(8,-3.2); ctx.lineTo(8,3.2);
        ctx.moveTo(27,-3.2); ctx.lineTo(27,3.2);
        ctx.stroke();
      }
      ctx.restore();
    }
    /* fingers wrapped round the grip, over the handle */
    ctx.fillStyle=skin; ctx.strokeStyle=OUT; ctx.lineWidth=2;
    ctx.beginPath(); ctx.ellipse(handX,handY,4.7,4.1,wa,0,Math.PI*2);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle="rgba(38,32,42,.45)"; ctx.lineWidth=1.4;
    ctx.beginPath();
    ctx.moveTo(handX+Math.cos(wa+1.2)*3.4,handY+Math.sin(wa+1.2)*3.4);
    ctx.lineTo(handX+Math.cos(wa-1.2)*3.4,handY+Math.sin(wa-1.2)*3.4);
    ctx.stroke();
  }
  /* flashlight: in hand, in mouth (bucket!), or clipped to the strap
     when a weapon is out. Always angled along the beam. */
  if(o.light==="flashlight"){
    var mouth=!!o.carry||!!bucketPose;
    var strap=!mouth&&sEase<0.4&&o.weapon&&o.weapon!=="fist"&&!atk;
    var fx=mouth?headX+11:(sEase>=0.4?farHandX:(strap?shX+9:handX));
    var fy=mouth?headY+7:(sEase>=0.4?farHandY:(strap?shY+9:handY));
    ctx.save(); ctx.translate(fx,fy); ctx.rotate(beamTilt);
    var flg=ctx.createRadialGradient(15,0,1,15,0,14);
    flg.addColorStop(0,"rgba(255,240,190,.5)"); flg.addColorStop(1,"rgba(255,240,190,0)");
    ctx.fillStyle=flg; ctx.beginPath(); ctx.arc(15,0,14,0,Math.PI*2); ctx.fill();
    ctx.fillStyle="#39424f"; ctx.strokeStyle=OUT; ctx.lineWidth=2;
    ctx.beginPath();
    if(ctx.roundRect) ctx.roundRect(-4,-3.4,15,6.8,2.5); else ctx.rect(-4,-3.4,15,6.8);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle="#59667a"; ctx.beginPath(); /* flared head */
    ctx.moveTo(10,-4.6); ctx.lineTo(16,-5.6); ctx.lineTo(16,5.6); ctx.lineTo(10,4.6);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle="#fff3cf"; ctx.beginPath(); ctx.ellipse(16,0,2.2,4.6,0,0,Math.PI*2); ctx.fill();
    ctx.restore();
  }
  /* ---- scarf ---- */
  if(o.scarf){
    ctx.fillStyle=o.scarf; ctx.strokeStyle=OUT; ctx.lineWidth=2.2;
    ctx.beginPath(); ctx.ellipse(shX+1,shY+1,9.5,5,0,0,Math.PI*2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); /* tail flowing behind */
    ctx.moveTo(shX-7,shY+3);
    ctx.quadraticCurveTo(shX-15,shY+10+Math.sin(t*4+x*0.01)*2,shX-13,shY+19);
    ctx.lineTo(shX-6,shY+15); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  /* ---- head ---- */
  ctx.fillStyle=skin; ctx.fillRect(headX-3.4,headY+headR-4,7,7); /* neck */
  if(K.hairStyle==="hood"){ /* robber hood up */
    ctx.fillStyle=shade(top,0.9); ctx.strokeStyle=OUT; ctx.lineWidth=2.7;
    ctx.beginPath(); ctx.arc(headX-1.5,headY,headR+3.4,0,Math.PI*2); ctx.fill(); ctx.stroke();
  }
  ctx.fillStyle=o.flash>0?"#ff8a94":skin; ctx.strokeStyle=OUT; ctx.lineWidth=2.7;
  ctx.beginPath(); ctx.arc(headX,headY,headR,0,Math.PI*2); ctx.fill(); ctx.stroke();
  /* ear, small and toward the back of the head */
  ctx.fillStyle=shade(skin,0.92); ctx.beginPath(); ctx.arc(headX-6.5,headY+1.5,2.3,0,Math.PI*2); ctx.fill();
  ctx.strokeStyle="rgba(38,32,42,.55)"; ctx.lineWidth=1.4; ctx.stroke();
  /* hair / cap / beard / spikes */
  if(K.hairStyle==="messy"){
    ctx.fillStyle=hair; ctx.strokeStyle=OUT; ctx.lineWidth=2.2;
    ctx.beginPath();
    ctx.arc(headX-1,headY-2.5,headR-0.5,Math.PI*0.95,Math.PI*2.05);
    ctx.quadraticCurveTo(headX+6,headY-8,headX+2,headY-6.5);
    ctx.quadraticCurveTo(headX-2,headY-9,headX-6,headY-6);
    ctx.quadraticCurveTo(headX-10,headY-8,headX-headR+0.5,headY-2.5);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); /* swept-back tuft at the back of the head */
    ctx.moveTo(headX-headR+2,headY-6); ctx.lineTo(headX-headR-4,headY-1);
    ctx.lineTo(headX-headR+2.5,headY+1); ctx.closePath(); ctx.fill(); ctx.stroke();
  }else if(K.hairStyle==="bun"||K.hairStyle==="waves"){
    ctx.fillStyle=hair; ctx.strokeStyle=OUT; ctx.lineWidth=2.2;
    ctx.beginPath(); ctx.arc(headX-1,headY-2,headR-0.3,Math.PI*0.9,Math.PI*2.02);
    ctx.quadraticCurveTo(headX+4,headY-7.5,headX-2,headY-6.8);
    ctx.quadraticCurveTo(headX-8,headY-7.5,headX-headR+0.7,headY-2);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    if(K.hairStyle==="bun"){
      ctx.beginPath(); ctx.arc(headX-8,headY-headR+1,5.2,0,Math.PI*2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle=K.band||"#ffd166"; ctx.lineWidth=3.4; /* hairband */
      ctx.beginPath(); ctx.arc(headX-1,headY-2.5,headR-1.6,Math.PI*1.15,Math.PI*1.85); ctx.stroke();
    }
  }else if(K.hairStyle==="beard"){
    ctx.fillStyle=hair; ctx.strokeStyle=OUT; ctx.lineWidth=2.2; /* grey beard */
    ctx.beginPath();
    ctx.arc(headX+1.5,headY+3.5,headR-1.5,Math.PI*0.05,Math.PI*0.95);
    ctx.quadraticCurveTo(headX+2,headY+headR+5,headX-6,headY+7);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle=K.cap; /* flat cap + brim */
    ctx.beginPath(); ctx.arc(headX-0.5,headY-3.5,headR-0.3,Math.PI,Math.PI*2);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(headX+headR-1,headY-3.8,6.5,2.6,0,0,Math.PI*2);
    ctx.fill(); ctx.stroke();
  }else if(K.hairStyle==="spikes"){
    ctx.fillStyle=hair; ctx.strokeStyle=OUT; ctx.lineWidth=2;
    [-7,-2,3,7].forEach(function(dx){
      ctx.beginPath();
      ctx.moveTo(headX+dx-3,headY-headR+3); ctx.lineTo(headX+dx+1,headY-headR-6);
      ctx.lineTo(headX+dx+4,headY-headR+3); ctx.closePath(); ctx.fill(); ctx.stroke(); });
    ctx.fillStyle=shade(skin,0.8); /* warts */
    [[-6,2],[7,-4]].forEach(function(w){
      ctx.beginPath(); ctx.arc(headX+w[0],headY+w[1],2.2,0,Math.PI*2); ctx.fill(); });
  }
  /* face */
  if(K.mask){ /* robber eye mask */
    ctx.fillStyle="#14161c";
    ctx.beginPath();
    if(ctx.roundRect) ctx.roundRect(headX-headR+0.5,headY-4.6,headR*2-1,8,3.6);
    else ctx.rect(headX-headR+0.5,headY-4.6,headR*2-1,8);
    ctx.fill();
    ctx.fillStyle="#fff";
    ctx.beginPath(); ctx.arc(headX+5.4,headY-0.6,1.9,0,Math.PI*2); ctx.fill();
  }else{
    ctx.fillStyle="#241d18";
    ctx.beginPath(); ctx.arc(headX+5.6,headY-0.8,K.mutant?2.3:2,0,Math.PI*2); ctx.fill();
    ctx.fillStyle="#fff";
    ctx.beginPath(); ctx.arc(headX+6.3,headY-1.6,0.75,0,Math.PI*2); ctx.fill();
    if(K.mutant){ /* extra eyes */
      ctx.fillStyle="#d8ffb0";
      ctx.beginPath(); ctx.arc(headX-3.5,headY-4.5,2.1,0,Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(headX+0.5,headY+3.8,1.7,0,Math.PI*2); ctx.fill();
      ctx.fillStyle="#241d18";
      ctx.beginPath(); ctx.arc(headX-2.8,headY-4.5,1,0,Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(headX+1.1,headY+3.8,0.85,0,Math.PI*2); ctx.fill();
    }
    ctx.strokeStyle="rgba(36,29,24,.8)"; ctx.lineWidth=1.9; /* brow over the eye */
    ctx.beginPath(); ctx.moveTo(headX+3,headY-4.6);
    ctx.lineTo(headX+8,headY-(K.mutant?3.4:5)); ctx.stroke();
    if(o.kind==="ben"){ /* glasses */
      ctx.strokeStyle="#3a3a44"; ctx.lineWidth=1.7;
      ctx.beginPath(); ctx.arc(headX+4.8,headY-0.8,4.4,0,Math.PI*2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(headX+0.4,headY-1.4); ctx.lineTo(headX-7,headY-2.4); ctx.stroke();
    }
  }
  /* nose protruding in profile + chin — the face clearly points +x
     in local space, i.e. the way the character is walking */
  ctx.fillStyle=o.flash>0?"#ff8a94":skin; ctx.strokeStyle=OUT; ctx.lineWidth=2;
  ctx.beginPath();
  ctx.moveTo(headX+headR-3.4,headY-0.4);
  ctx.lineTo(headX+headR+2.6,headY+2.8);
  ctx.lineTo(headX+headR-2.8,headY+4.6);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.strokeStyle="rgba(120,70,40,.55)"; ctx.lineWidth=1.7; /* jaw/chin */
  ctx.beginPath(); ctx.arc(headX+3.4,headY+5.4,5.4,0.15,Math.PI*0.62); ctx.stroke();
  if(K.mutant){ /* toothy grin */
    ctx.fillStyle="#5a2e2e"; ctx.strokeStyle=OUT; ctx.lineWidth=1.8;
    ctx.beginPath(); ctx.ellipse(headX+4.5,headY+7.6,5,3,0.15,0,Math.PI*2); ctx.fill(); ctx.stroke();
    ctx.fillStyle="#f5efdc";
    [-2.5,0.5,3].forEach(function(dx){
      ctx.beginPath();
      ctx.moveTo(headX+4.5+dx-1.2,headY+5.2); ctx.lineTo(headX+4.5+dx+1.2,headY+5.2);
      ctx.lineTo(headX+4.5+dx,headY+8.4); ctx.closePath(); ctx.fill(); });
  }else if(K.hairStyle!=="beard"){
    ctx.strokeStyle="rgba(120,60,50,.85)"; ctx.lineWidth=1.9;
    ctx.beginPath(); ctx.arc(headX+5.4,headY+4.8,3,0.25,Math.PI*0.72); ctx.stroke();
  }
  if(o.injured){ /* blood spot on the sleeve + bandage once treated */
    ctx.fillStyle=o.injuredTreated?"#f2ead8":"rgba(190,30,45,.85)";
    ctx.beginPath(); ctx.ellipse(shX+8,shY+16,5,4,0.4,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle=OUT; ctx.lineWidth=1.4; ctx.stroke();
  }
  if(o.sick){ /* fever: flushed cheeks, thermometer, sweat drop */
    ctx.fillStyle="rgba(255,90,90,.55)";
    ctx.beginPath(); ctx.ellipse(headX+4,headY+4.5,4.6,3.2,0,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle="#e8f2fa"; ctx.lineWidth=2.6; ctx.lineCap="round";
    ctx.beginPath(); ctx.moveTo(headX+9,headY+6.5); ctx.lineTo(headX+17,headY+9.5); ctx.stroke();
    ctx.fillStyle="#ff4455"; ctx.beginPath(); ctx.arc(headX+17.5,headY+9.8,2.4,0,Math.PI*2); ctx.fill();
    ctx.fillStyle="rgba(150,210,255,.9)";
    ctx.beginPath(); ctx.ellipse(headX-6,headY-6+((t*14)%7),1.8,2.6,0,0,Math.PI*2); ctx.fill();
  }
  if(o.flash>0){ /* hurt tint over whole body */
    ctx.fillStyle="rgba(255,60,80,.30)";
    ctx.beginPath(); ctx.ellipse(0,-42,20,42,0,0,Math.PI*2); ctx.fill();
  }
  ctx.restore();
  /* label + hp (unflipped) */
  var topY=gy+(headY-headR)*s;
  if(o.label){
    ctx.font="700 "+Math.round(12.5*s)+"px system-ui"; ctx.textAlign="center";
    var w=ctx.measureText(o.label).width+14;
    ctx.fillStyle="rgba(8,12,26,.62)";
    ctx.beginPath();
    if(ctx.roundRect) ctx.roundRect(x-w/2,topY-23*s,w,17*s,8*s); else ctx.rect(x-w/2,topY-23*s,w,17*s);
    ctx.fill();
    ctx.fillStyle="#fff"; ctx.fillText(o.label,x,topY-10.5*s);
  }
  if(o.hp!=null&&o.maxHp){
    var bw=44*s, hy=topY-(o.label?31:12)*s;
    ctx.fillStyle="rgba(0,0,0,.6)"; ctx.fillRect(x-bw/2,hy,bw,6*s);
    ctx.fillStyle=o.hp/o.maxHp>0.35?"#7be870":"#ff5566";
    ctx.fillRect(x-bw/2,hy,bw*Math.max(0,o.hp/o.maxHp),6*s);
  }
}
function drawDog(ctx,x,gy,d,t,opts){
  opts=opts||{};
  /* Biscuit: cream + tan patches, red bandana, gold tag — built to read
     at phone size against floors, furniture and darkness. Only ever
     called when his segment is visible (never through closed doors). */
  var face=d.face||1, sniff=!!opts.sniff, hop=opts.hop||0;
  var alert=!!opts.alert, bite=!!opts.bite, hurt=!!opts.hurt, shake=!!opts.shake;
  if(shake) x+=Math.sin(t*55)*2.4;
  if(opts.hide){ /* only ears + tail peeking out from under the bed */
    ctx.lineCap="round"; ctx.lineJoin="round";
    var tw=Math.sin(t*2.2)*4;
    ctx.strokeStyle="#3a2c20"; ctx.lineWidth=9;
    ctx.beginPath(); ctx.moveTo(x-18,gy-6); ctx.quadraticCurveTo(x-38,gy-8,x-46,gy-18+tw); ctx.stroke();
    ctx.strokeStyle="#f7ead2"; ctx.lineWidth=5.5;
    ctx.beginPath(); ctx.moveTo(x-18,gy-6); ctx.quadraticCurveTo(x-38,gy-8,x-46,gy-18+tw); ctx.stroke();
    ctx.fillStyle="#ffffff"; ctx.beginPath(); ctx.arc(x-46,gy-18+tw,4.4,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle="#3a2c20"; ctx.lineWidth=1.8; ctx.stroke();
    [[-8,-0.35],[10,0.35]].forEach(function(E){ /* two trembling ears */
      ctx.fillStyle="#d99e5f"; ctx.strokeStyle="#3a2c20"; ctx.lineWidth=2.2;
      ctx.beginPath(); ctx.ellipse(x+E[0],gy-13+Math.sin(t*9+E[0])*0.8,5.5,10,E[1],0,Math.PI*2);
      ctx.fill(); ctx.stroke();
    });
    ctx.font="800 11px system-ui"; ctx.textAlign="center"; ctx.fillStyle="rgba(255,233,184,.92)";
    ctx.fillText("🐶 hiding 🐾"+Math.round(d.hp)+"%",x,gy-30);
    return;
  }
  if(opts.sleeping){ /* curled up beside the bed, tail over nose */
    ctx.lineCap="round"; ctx.lineJoin="round";
    var br=Math.sin(t*1.7)*1.6; /* slow breathing */
    ctx.fillStyle="rgba(0,0,0,.35)";
    ctx.beginPath(); ctx.ellipse(x,gy+3,36,6,0,0,Math.PI*2); ctx.fill();
    ctx.fillStyle="#f7ead2"; ctx.strokeStyle="#3a2c20"; ctx.lineWidth=3.2;
    ctx.beginPath(); ctx.ellipse(x,gy-13+br*0.4,31,15+br,0,0,Math.PI*2); ctx.fill(); ctx.stroke();
    ctx.fillStyle="#e3b57e";
    ctx.beginPath(); ctx.ellipse(x+8,gy-19+br*0.4,16,8,-0.2,0,Math.PI*2); ctx.fill();
    /* head resting on paws */
    ctx.fillStyle="#f7ead2"; ctx.strokeStyle="#3a2c20"; ctx.lineWidth=3;
    ctx.beginPath(); ctx.arc(x-24,gy-12+br*0.4,12,0,Math.PI*2); ctx.fill(); ctx.stroke();
    ctx.fillStyle="#ffffff";
    ctx.beginPath(); ctx.ellipse(x-33,gy-8+br*0.4,7.5,5.5,0,0,Math.PI*2); ctx.fill();
    ctx.fillStyle="#2b2118";
    ctx.beginPath(); ctx.arc(x-39,gy-10+br*0.4,3,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle="#2b2118"; ctx.lineWidth=2; /* closed eye */
    ctx.beginPath(); ctx.arc(x-27,gy-15+br*0.4,3.4,0.15*Math.PI,0.85*Math.PI); ctx.stroke();
    /* floppy ear, twitching in a dream now and then */
    var twitch=(Math.sin(t*0.9)>0.93)?Math.sin(t*40)*2.5:0;
    ctx.fillStyle="#d99e5f"; ctx.strokeStyle="#3a2c20"; ctx.lineWidth=2.2;
    ctx.beginPath(); ctx.ellipse(x-18,gy-20+br*0.4+twitch,5.5,10,0.55,0,Math.PI*2); ctx.fill(); ctx.stroke();
    /* tail curled round, tip over his nose */
    ctx.strokeStyle="#3a2c20"; ctx.lineWidth=9;
    ctx.beginPath(); ctx.moveTo(x+28,gy-10); ctx.quadraticCurveTo(x+6,gy+2,x-30,gy-4+br*0.4); ctx.stroke();
    ctx.strokeStyle="#f7ead2"; ctx.lineWidth=5.5;
    ctx.beginPath(); ctx.moveTo(x+28,gy-10); ctx.quadraticCurveTo(x+6,gy+2,x-30,gy-4+br*0.4); ctx.stroke();
    ctx.fillStyle="#ffffff"; ctx.beginPath(); ctx.arc(x-34,gy-5+br*0.4,4.6,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle="#3a2c20"; ctx.lineWidth=1.8; ctx.stroke();
    /* red bandana peeking out */
    ctx.fillStyle="#d93a3a"; ctx.strokeStyle="#7a1a1a"; ctx.lineWidth=1.8;
    ctx.beginPath(); ctx.moveTo(x-14,gy-16+br*0.4); ctx.lineTo(x-2,gy-14+br*0.4);
    ctx.lineTo(x-9,gy-3); ctx.closePath(); ctx.fill(); ctx.stroke();
    /* little Zzz */
    ctx.fillStyle="rgba(210,225,255,.95)"; ctx.textAlign="center";
    for(var zi=0;zi<3;zi++){
      var zp=((t*0.32+zi/3)%1);
      ctx.font="800 "+(11+zp*9)+"px system-ui";
      ctx.globalAlpha=1-zp*0.75;
      ctx.fillText("z",x-26+zp*16,gy-34-zp*30);
    }
    ctx.globalAlpha=1;
    return;
  }
  var wag=Math.sin(t*(sniff?15:alert?16:9))*(alert?0.16:0.5), leg=Math.sin(d.walk)*8;
  var by=gy-27-hop+(sniff?2:0); /* body centre height */
  ctx.lineCap="round"; ctx.lineJoin="round";
  /* soft shadow */
  ctx.fillStyle="rgba(0,0,0,.35)";
  ctx.beginPath(); ctx.ellipse(x,gy+3,30,6,0,0,Math.PI*2); ctx.fill();
  /* tail: dark outline pass, cream, white tip */
  var tx=x-24*face, ty=by-4, tipX=x-(40+wag*6)*face,
      tipY=by-(alert?30:20)-Math.abs(wag)*7; /* alert: tail stiff, high */
  ctx.strokeStyle="#3a2c20"; ctx.lineWidth=10;
  ctx.beginPath(); ctx.moveTo(tx,ty); ctx.quadraticCurveTo(x-34*face,by-14,tipX,tipY); ctx.stroke();
  ctx.strokeStyle="#f7ead2"; ctx.lineWidth=6.5;
  ctx.beginPath(); ctx.moveTo(tx,ty); ctx.quadraticCurveTo(x-34*face,by-14,tipX,tipY); ctx.stroke();
  ctx.fillStyle="#ffffff";
  ctx.beginPath(); ctx.arc(tipX,tipY,4.6,0,Math.PI*2); ctx.fill();
  ctx.strokeStyle="#3a2c20"; ctx.lineWidth=1.8; ctx.stroke();
  /* legs: cream with white paws, dark outline */
  [[-16,leg],[14,-leg]].forEach(function(L){
    var lx=x+L[0]*face;
    ctx.strokeStyle="#3a2c20"; ctx.lineWidth=10;
    ctx.beginPath(); ctx.moveTo(lx,by+8); ctx.lineTo(lx+L[1],gy-3); ctx.stroke();
    ctx.strokeStyle="#f7ead2"; ctx.lineWidth=6.5;
    ctx.beginPath(); ctx.moveTo(lx,by+8); ctx.lineTo(lx+L[1],gy-3); ctx.stroke();
    ctx.fillStyle="#ffffff";
    ctx.beginPath(); ctx.ellipse(lx+L[1]+3*face,gy-3,6.5,4,0,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle="#3a2c20"; ctx.lineWidth=1.8; ctx.stroke();
  });
  /* body: cream, tan back patch, white chest, thick dark outline */
  ctx.fillStyle="#f7ead2"; ctx.strokeStyle="#3a2c20"; ctx.lineWidth=3.2;
  ctx.beginPath(); ctx.ellipse(x,by,27,16,0,0,Math.PI*2); ctx.fill(); ctx.stroke();
  ctx.fillStyle="#e3b57e";
  ctx.beginPath(); ctx.ellipse(x-9*face,by-7,15,8.5,-0.25*face,0,Math.PI*2); ctx.fill();
  ctx.fillStyle="#ffffff";
  ctx.beginPath(); ctx.ellipse(x+19*face,by+4,9,11,0,0,Math.PI*2); ctx.fill();
  /* head — nose down sniffing while you search */
  var hx=x+(30+(sniff?7:0)+(bite?11:0))*face,
      hy=by-14+(sniff?11+Math.sin(t*7)*2.4:0)+(bite?13:0)-(alert?3:0); /* bite: lunge low at the ankle */
  ctx.fillStyle="#f7ead2"; ctx.strokeStyle="#3a2c20"; ctx.lineWidth=3.2;
  ctx.beginPath(); ctx.arc(hx,hy,13,0,Math.PI*2); ctx.fill(); ctx.stroke();
  /* ear: floppy normally, pricked straight up when alert */
  ctx.fillStyle="#d99e5f";
  if(alert) ctx.beginPath(),ctx.ellipse(hx-4*face,hy-14,5,11,-0.18*face,0,Math.PI*2),ctx.fill();
  else { ctx.beginPath(); ctx.ellipse(hx-6*face,hy-4,6,11,0.5*face,0,Math.PI*2); ctx.fill(); }
  ctx.strokeStyle="#3a2c20"; ctx.lineWidth=2.2; ctx.stroke();
  /* white snout + dark nose */
  ctx.fillStyle="#ffffff";
  ctx.beginPath(); ctx.ellipse(hx+10*face,hy+4,8,6,0,0,Math.PI*2); ctx.fill();
  ctx.fillStyle="#2b2118";
  ctx.beginPath(); ctx.arc(hx+16*face,hy+2,3.2,0,Math.PI*2); ctx.fill();
  if(bite){ /* open jaw, teeth on the ankle */
    ctx.fillStyle="#7a2430";
    ctx.beginPath(); ctx.ellipse(hx+13*face,hy+8,7,4.4,0.3*face,0,Math.PI*2); ctx.fill();
    ctx.fillStyle="#ffffff";
    for(var ti=0;ti<3;ti++){ ctx.beginPath();
      ctx.moveTo(hx+(8+ti*4)*face,hy+5); ctx.lineTo(hx+(10+ti*4)*face,hy+5);
      ctx.lineTo(hx+(9+ti*4)*face,hy+9.5); ctx.closePath(); ctx.fill(); }
  }
  if(hurt){ ctx.fillStyle="rgba(255,70,80,.4)";
    ctx.beginPath(); ctx.ellipse(x,by,28,17,0,0,Math.PI*2); ctx.fill(); }
  /* shiny eye */
  ctx.beginPath(); ctx.arc(hx+4*face,hy-3,2.9,0,Math.PI*2); ctx.fill();
  ctx.fillStyle="#ffffff";
  ctx.beginPath(); ctx.arc(hx+5*face,hy-4.2,1.2,0,Math.PI*2); ctx.fill();
  /* red bandana + gold tag that catches the light */
  ctx.fillStyle="#d93a3a"; ctx.strokeStyle="#7a1a1a"; ctx.lineWidth=2;
  ctx.beginPath();
  ctx.moveTo(hx-11*face,hy+9); ctx.lineTo(hx+9*face,hy+10); ctx.lineTo(hx-2*face,hy+24);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle="rgba(255,255,255,.85)";
  [[-5,13],[2,14],[-2,18]].forEach(function(dot){
    ctx.beginPath(); ctx.arc(hx+dot[0]*face,hy+dot[1],1.5,0,Math.PI*2); ctx.fill(); });
  ctx.fillStyle="#ffd24a"; ctx.strokeStyle="#8a6d1c"; ctx.lineWidth=1.6;
  ctx.beginPath(); ctx.arc(hx+7*face,hy+15,4,0,Math.PI*2); ctx.fill(); ctx.stroke();
  ctx.fillStyle="rgba(255,255,255,.95)";
  ctx.beginPath(); ctx.arc(hx+5.8*face,hy+13.6,1.3,0,Math.PI*2); ctx.fill();
  if(shake){ /* rain flying off his coat */
    ctx.fillStyle="rgba(170,220,255,.95)";
    for(var sdi=0;sdi<12;sdi++){
      var sang=sdi/12*Math.PI*2+t*7, srad=30+((sdi*13)%18);
      ctx.beginPath();
      ctx.arc(x+Math.cos(sang)*srad,by-8+Math.sin(sang)*srad*0.55,2.2,0,Math.PI*2);
      ctx.fill();
    }
  }
  /* name label */
  var label=d.name||"Biscuit";
  ctx.font="800 11.5px system-ui"; ctx.textAlign="center";
  var lw=ctx.measureText(label).width+14;
  ctx.fillStyle="rgba(10,14,28,.62)";
  ctx.beginPath();
  if(ctx.roundRect) ctx.roundRect(x-lw/2,hy-34,lw,17,8); else ctx.rect(x-lw/2,hy-34,lw,17);
  ctx.fill();
  ctx.fillStyle="#ffe9b8"; ctx.fillText(label,x,hy-22);
  if(alert){ ctx.font="800 17px system-ui"; ctx.fillStyle="#ff5566";
    ctx.fillText("❗",hx+16*face,hy-24); }
  if(d.hp!=null&&d.maxHp&&d.hp<d.maxHp-0.5){ /* 🐾 HP bar when hurt */
    var bw2=46;
    ctx.fillStyle="rgba(0,0,0,.62)"; ctx.fillRect(x-bw2/2,hy-15,bw2,6);
    ctx.fillStyle=d.hp>45?"#ff8fb3":d.hp>25?"#ffb347":"#ff5566";
    ctx.fillRect(x-bw2/2,hy-15,bw2*Math.max(0,d.hp/d.maxHp),6);
    ctx.font="10px system-ui"; ctx.fillText("🐾",x-bw2/2-8,hy-9);
  }
  if(d.bubble){
    ctx.font="700 14px system-ui"; ctx.textAlign="center";
    var w=ctx.measureText(d.bubble).width+16;
    ctx.fillStyle="rgba(255,255,255,.94)";
    ctx.beginPath();
    if(ctx.roundRect) ctx.roundRect(x-w/2,hy-62,w,24,10); else ctx.rect(x-w/2,hy-62,w,24);
    ctx.fill();
    ctx.fillStyle="#223"; ctx.fillText(d.bubble,x,hy-45);
  }
}
/* Rain bucket: blue pail, handle, sloshing water level, litre label. */
function drawBucket(ctx,x,gy,level,cap,t,opts){
  opts=opts||{};
  var tilt=opts.tilt||0, label=opts.label!==false;
  ctx.save(); ctx.translate(x,gy); ctx.rotate(tilt);
  ctx.lineCap="round"; ctx.lineJoin="round";
  /* handle */
  ctx.strokeStyle="#3a3f4a"; ctx.lineWidth=3.4;
  ctx.beginPath(); ctx.arc(0,-30,17,Math.PI*1.05,Math.PI*1.95); ctx.stroke();
  /* body */
  ctx.fillStyle=opts.color||"#2e7fc9"; ctx.strokeStyle="#1d3550"; ctx.lineWidth=2.8;
  ctx.beginPath();
  ctx.moveTo(-20,-31); ctx.lineTo(20,-31); ctx.lineTo(15,0); ctx.lineTo(-15,0);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle="#57a8e8"; ctx.fillRect(-20,-31,40,6);
  ctx.strokeStyle="#1d3550"; ctx.lineWidth=2; ctx.strokeRect(-20,-31,40,6);
  /* water inside, sloshing */
  var frac=cap>0?Math.max(0,Math.min(1,level/cap)):0;
  if(frac>0.02){
    var wy=-4-frac*22, slosh=Math.sin(t*5+x*0.05)*1.6;
    ctx.fillStyle="rgba(120,205,255,.92)";
    ctx.beginPath();
    ctx.moveTo(-16.5,wy+slosh); ctx.quadraticCurveTo(0,wy-2.5,16.5,wy-slosh);
    ctx.lineTo(14.5,-1.5); ctx.lineTo(-14.5,-1.5); ctx.closePath(); ctx.fill();
    ctx.strokeStyle="rgba(230,250,255,.95)"; ctx.lineWidth=1.8;
    ctx.beginPath(); ctx.moveTo(-16.5,wy+slosh);
    ctx.quadraticCurveTo(0,wy-2.5,16.5,wy-slosh); ctx.stroke();
  }
  ctx.fillStyle="rgba(255,255,255,.35)"; ctx.fillRect(-14,-24,6,18);
  ctx.restore();
  if(label){
    ctx.font="800 12px system-ui"; ctx.textAlign="center";
    var txt=BS.fmtL(level)+"/"+cap+"L", w=ctx.measureText(txt).width+12;
    ctx.fillStyle="rgba(8,20,38,.68)";
    ctx.beginPath();
    if(ctx.roundRect) ctx.roundRect(x-w/2,gy-58,w,17,8); else ctx.rect(x-w/2,gy-58,w,17);
    ctx.fill();
    ctx.fillStyle="#bfe6ff"; ctx.fillText(txt,x,gy-45.5);
  }
}
function drawSleepingScene(ctx,t){
  /* player in bed under the blanket + Biscuit curled beside it */
  var G=BS.G, sl=G.sleep||{}, gy=BS.groundY(sl.bedFloor!=null?sl.bedFloor:BS.HOME.floor), d=G.dog;
  var dx=(sl.bedX!=null?sl.bedX:840)-257;
  ctx.save(); ctx.translate(dx,0);
  var br=Math.sin(t*1.55)*1.8; /* breathing */
  /* blanket over the bed, rising and falling */
  ctx.fillStyle="#5a4390"; ctx.strokeStyle="#3a2a63"; ctx.lineWidth=2.6; ctx.lineJoin="round";
  ctx.beginPath();
  if(ctx.roundRect) ctx.roundRect(222,gy-40+br*0.5,90,36-br*0.5,10); else ctx.rect(222,gy-40,90,36);
  ctx.fill(); ctx.stroke();
  ctx.strokeStyle="rgba(255,255,255,.28)"; ctx.lineWidth=2;
  ctx.beginPath(); ctx.moveTo(238,gy-38+br*0.5);
  ctx.quadraticCurveTo(272,gy-30+br,306,gy-37+br*0.5); ctx.stroke();
  ctx.fillStyle="#7a5fb5";
  ctx.beginPath(); ctx.ellipse(272,gy-34+br,26,7,0,0,Math.PI*2); ctx.fill(); /* knees/shoulder lump */
  /* head on the pillow */
  ctx.fillStyle="#ffffff"; ctx.strokeStyle="#c9d2e0"; ctx.lineWidth=2;
  ctx.beginPath();
  if(ctx.roundRect) ctx.roundRect(204,gy-50,38,17,7); else ctx.rect(204,gy-50,38,17);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle="#f2c49b"; ctx.strokeStyle="#14100e"; ctx.lineWidth=2.4;
  ctx.beginPath(); ctx.arc(226,gy-44+br*0.35,11.5,0,Math.PI*2); ctx.fill(); ctx.stroke();
  ctx.fillStyle="#4a3220"; /* hair spilling on the pillow */
  ctx.beginPath(); ctx.arc(221,gy-49+br*0.35,10,Math.PI*0.85,Math.PI*1.95); ctx.fill();
  ctx.strokeStyle="#8a5a44"; ctx.lineWidth=2; ctx.lineCap="round"; /* closed eye */
  ctx.beginPath(); ctx.arc(231,gy-44+br*0.35,3.2,0.15*Math.PI,0.85*Math.PI); ctx.stroke();
  ctx.strokeStyle="#a85a4a"; /* peaceful mouth */
  ctx.beginPath(); ctx.arc(233,gy-38+br*0.35,2.6,0.1*Math.PI,0.7*Math.PI); ctx.stroke();
  ctx.fillStyle="#ffd166"; /* scarf bunched at the neck */
  ctx.beginPath(); ctx.ellipse(238,gy-38+br*0.4,6,4.4,0.4,0,Math.PI*2); ctx.fill();
  /* Zzz drifting up */
  ctx.textAlign="center";
  for(var zi=0;zi<3;zi++){
    var zp=((t*0.26+zi/3)%1);
    ctx.font="800 "+(13+zp*13)+"px system-ui";
    ctx.fillStyle="rgba(210,225,255,"+(0.95-zp*0.7)+")";
    ctx.fillText("Z",240+zp*22,gy-62-zp*42);
  }
  ctx.restore();
  if(d.state==="hide") drawDog(ctx,815,BS.groundY(BS.HOME.floor),d,t,{hide:true});
  else drawDog(ctx,(sl.bedX!=null?sl.bedX:840)+((sl.bedSide==="R")?-45:45),gy,d,t,{sleeping:true});
}
function drawSearchRing(ctx,x,y,frac){
  ctx.strokeStyle="rgba(255,255,255,.35)"; ctx.lineWidth=4; ctx.lineCap="round";
  ctx.beginPath(); ctx.arc(x,y,13,0,Math.PI*2); ctx.stroke();
  ctx.strokeStyle="#ffd678";
  ctx.beginPath(); ctx.arc(x,y,13,-Math.PI/2,-Math.PI/2+frac*Math.PI*2); ctx.stroke();
  ctx.font="13px system-ui"; ctx.textAlign="center"; ctx.fillText("🔍",x,y+4.5);
}
function drawSearchSparkles(ctx,x,y,t){
  /* little dust puffs + sparkles while rummaging */
  for(var i=0;i<7;i++){
    var ph=t*2.6+i*1.37, r=10+((i*13)%22);
    var px=x+Math.cos(ph)*r, py=y-Math.abs(Math.sin(ph*1.3))*20-((i*7)%10);
    ctx.fillStyle=i%2?"rgba(255,230,150,.9)":"rgba(220,205,180,.55)";
    ctx.beginPath(); ctx.arc(px,py,i%2?2.1:3.1,0,Math.PI*2); ctx.fill();
  }
  ctx.fillStyle="rgba(255,240,190,.95)"; ctx.font="13px system-ui"; ctx.textAlign="center";
  ctx.fillText("✦",x+Math.sin(t*5)*16,y-24-Math.abs(Math.cos(t*4))*8);
}
function box(ctx,x,y,w,h,fill,stroke){
  ctx.fillStyle=fill; ctx.fillRect(x,y,w,h);
  if(stroke){ ctx.strokeStyle=stroke; ctx.lineWidth=2; ctx.strokeRect(x,y,w,h); }
}

BS.render=function(cv,t){
  var G=BS.G; if(!G) return;
  var ctx=cv.getContext("2d");
  var W=cv.width,H=cv.height;
  var aspect=W/H;
  var viewW=aspect<0.75?470:(aspect<1.15?900:1180);
  var scale=W/viewW, viewH=H/scale;
  var p=G.player;
  var pDrawX=p.climb?p.drawX:p.x, pDrawY=p.climb?p.drawY:BS.groundY(p.floor);
  var camX=BS.clamp(pDrawX-viewW/2,-140,BS.W-viewW+140);
  if(G.shakeT>0){ camX+=(Math.random()-0.5)*10*G.shakeT/0.2; } /* axe thunk shake */
  if(viewW>BS.W+280) camX=(BS.W-viewW)/2;
  var camY=pDrawY-viewH*0.52; /* camera pans smoothly up/down the stairs */
  var camYMax=BS.FLOORS*BS.FLOOR_H-viewH+90;
  camY=BS.clamp(camY,-420,camYMax);
  /* only render floors near the camera (21-floor tower performance) */
  var fTop=BS.ROOF-Math.floor((camY-140)/BS.FLOOR_H), fBot=BS.ROOF-Math.ceil((camY+viewH)/BS.FLOOR_H);
  var fMin=Math.max(0,Math.min(p.floor-4,fBot)), fMax=Math.min(BS.ROOF,Math.max(p.floor+4,fTop));
  var h=G.minutes/60, cols=skyColors(h,G.weather), day=BS.daylightAmt();
  /* sky */
  var grad=ctx.createLinearGradient(0,0,0,H);
  grad.addColorStop(0,cols[0]); grad.addColorStop(1,cols[1]);
  ctx.fillStyle=grad; ctx.fillRect(0,0,W,H);
  ctx.save(); ctx.scale(scale,scale); ctx.translate(-camX,-camY);
  /* sun / moon + stars */
  var sunX=120+((h-6)/13)*(BS.W-240), sunY=BS.groundY(BS.ROOF)-260-Math.sin(Math.max(0,Math.min(1,(h-6)/13))*Math.PI)*160;
  if(day>0.15&&G.weather!=="rain"){
    ctx.fillStyle=G.weather==="sunny"?"#ffe45e":"rgba(255,240,180,.6)";
    ctx.beginPath(); ctx.arc(sunX,sunY,34,0,Math.PI*2); ctx.fill();
  }
  if(day<0.4){
    var moonU=Math.max(0,Math.min(1,(((h<12?h+24:h)-19.5)/11)));
    var moonX=180+moonU*(BS.W-360), moonY=BS.groundY(BS.ROOF)-240-Math.sin(moonU*Math.PI)*150;
    ctx.fillStyle="#e8ecff"; ctx.beginPath(); ctx.arc(moonX,moonY,24,0,Math.PI*2); ctx.fill();
    ctx.fillStyle=cols[0]; ctx.beginPath(); ctx.arc(moonX+12,moonY-8,20,0,Math.PI*2); ctx.fill();
    ctx.fillStyle="rgba(255,255,255,.8)";
    for(var si=0;si<50;si++){ var sx=(si*173)%(BS.W+160)-80, sy=(si*97)%420-380; ctx.fillRect(sx,sy,2.4,2.4); }
  }
  /* neighbour silhouettes */
  ctx.fillStyle=day>0.4?"rgba(70,90,120,.45)":"rgba(16,22,44,.9)";
  box(ctx,-330,BS.groundY(BS.ROOF)-180,220,BS.FLOORS*BS.FLOOR_H);
  box(ctx,BS.W+110,BS.groundY(BS.ROOF)-260,240,BS.FLOORS*BS.FLOOR_H);
  ctx.fillStyle=day>0.4?"rgba(255,255,255,.25)":"rgba(255,214,120,.5)";
  for(var wy=0;wy<9;wy++) for(var wx=0;wx<3;wx++)
    if((wx*7+wy*13)%4===0) ctx.fillRect(-300+wx*62,BS.groundY(BS.ROOF)-140+wy*92,30,40);
  for(var wy2=0;wy2<10;wy2++) for(var wx2=0;wx2<3;wx2++)
    if((wx2*5+wy2*11)%5===0) ctx.fillRect(BS.W+140+wx2*66,BS.groundY(BS.ROOF)-220+wy2*92,30,40);

  /* building shell */
  var shellTop=BS.groundY(fMax)-BS.FLOOR_H+18;
  box(ctx,-14,shellTop,BS.W+28,(fMax-fMin+1)*BS.FLOOR_H-4,day>0.4?"#8d7f74":"#4a423e","#2c2622");
  if(fMin<2){ /* earth around the underground parking */
    ctx.fillStyle=day>0.4?"#4c3d2e":"#241c14";
    ctx.fillRect(-420,BS.groundY(BS.LOBBY)+26,406,BS.FLOOR_H*2);
    ctx.fillRect(BS.W+14,BS.groundY(BS.LOBBY)+26,406,BS.FLOOR_H*2);
  }
  for(var f=fMin;f<=fMax;f++){
    var gy=BS.groundY(f), ceilY=gy-BS.FLOOR_H+18;
    var wall = f<2?"#4e4e54":(f===BS.ROOF?"#7c8aa0":["#cbb79b","#b7c4b2","#c9b8c9","#b8c9d6","#d6c9a8","#b2c9c4"][(f-2)%6]);
    if(day<0.4) wall=f<2?"#26262b":(f===BS.ROOF?"#2c3648":"#4c443e");
    if(f>=3&&f<BS.ROOF){
      /* balconies at both outer ends: open sky, weather, city beyond */
      var bgrad=ctx.createLinearGradient(0,ceilY,0,gy);
      bgrad.addColorStop(0,cols[0]); bgrad.addColorStop(1,cols[1]);
      ctx.fillStyle=bgrad;
      ctx.fillRect(0,ceilY,BS.BALCONY_W,BS.FLOOR_H-18);
      ctx.fillRect(BS.W-BS.BALCONY_W,ceilY,BS.BALCONY_W,BS.FLOOR_H-18);
      ctx.fillStyle=day>0.4?"rgba(70,90,120,.35)":"rgba(16,22,44,.75)";
      ctx.fillRect(8,ceilY+44,42,BS.FLOOR_H-62);
      ctx.fillRect(BS.W-50,ceilY+34,42,BS.FLOOR_H-52);
      if(day<0.4){ ctx.fillStyle="rgba(255,214,120,.55)";
        ctx.fillRect(20,ceilY+62,9,12); ctx.fillRect(BS.W-38,ceilY+56,9,12); }
      box(ctx,BS.BALCONY_W,ceilY,BS.W-BS.BALCONY_W*2,BS.FLOOR_H-18,wall);
    }else box(ctx,0,ceilY,BS.W,BS.FLOOR_H-18,wall);
    /* floor slab, with the stairwell well left open */
    if(f>0){
      box(ctx,-14,gy,(BS.STAIR_X-88)+14,18,"#6e6259","#3a332d");
      box(ctx,BS.STAIR_X+88,gy,BS.W+14-(BS.STAIR_X+88),18,"#6e6259","#3a332d");
    }else box(ctx,-14,gy,BS.W+28,18,"#6e6259","#3a332d");
    if(f<BS.ROOF){
      if(f>=2){ /* corridor carpet + room rugs */
        box(ctx,BS.DOOR_L,gy-7,(BS.STAIR_X-88)-BS.DOOR_L,7,"rgba(150,60,70,.55)");
        box(ctx,BS.STAIR_X+88,gy-7,BS.DOOR_R-(BS.STAIR_X+88),7,"rgba(150,60,70,.55)");
        box(ctx,720,gy-6,300,6,"rgba(90,110,160,.4)");
        box(ctx,1660,gy-6,300,6,"rgba(90,140,110,.4)");
      }else{ /* parking: painted bays, pillars, signs, ramp */
        ctx.strokeStyle="rgba(240,220,120,.55)"; ctx.lineWidth=3; ctx.beginPath();
        for(var bx=60;bx<BS.W;bx+=320){ ctx.moveTo(bx,gy-2); ctx.lineTo(bx,gy-16); }
        ctx.stroke();
        ctx.fillStyle="#6a6a72";
        [420,900,1900,2380].forEach(function(px2){ ctx.fillRect(px2,ceilY,26,BS.FLOOR_H-18);
          ctx.fillStyle="#e8c832"; ctx.fillRect(px2,gy-34,26,10); ctx.fillStyle="#6a6a72"; });
        ctx.font="900 34px system-ui"; ctx.textAlign="left"; ctx.fillStyle="rgba(255,233,184,.85)";
        ctx.fillText(BS.FLOOR_NAME[f]+" PARKING",36,ceilY+40);
        ctx.font="700 15px system-ui"; ctx.fillText("🚗 search cars · 🔦 bring light",36,ceilY+62);
        /* ramp up at the right end */
        ctx.fillStyle="#3c3c42"; ctx.beginPath();
        ctx.moveTo(2280,gy); ctx.lineTo(BS.W,gy-86); ctx.lineTo(BS.W,gy); ctx.fill();
        ctx.strokeStyle="rgba(240,220,120,.7)"; ctx.lineWidth=3; ctx.beginPath();
        ctx.moveTo(2280,gy-3); ctx.lineTo(BS.W,gy-89); ctx.stroke();
      }
      /* windows — the ONLY daylight source in a total blackout */
      var winList=f<2?[]:(f===BS.LOBBY?[430,700,1906,2176]:[470,760,1846,2136]);
      winList.forEach(function(wx3){
        var wy=ceilY+26, wh=66;
        box(ctx,wx3,wy,74,wh,G.powerOn?"#ffd98a":day>0.35?cols[1]:"#0a1230","#3a332d");
        if(day<=0.35){ /* stars + moon in the pane */
          ctx.fillStyle="rgba(255,255,255,.9)";
          for(var sti=0;sti<7;sti++) ctx.fillRect(wx3+6+((sti*29+wx3)%62),wy+5+((sti*17)%Math.max(8,wh-12)),2,2);
          if(wx3===2136){ ctx.fillStyle="#e8ecff";
            ctx.beginPath(); ctx.arc(wx3+52,wy+18,9,0,Math.PI*2); ctx.fill();
            ctx.fillStyle="#0a1230"; ctx.beginPath(); ctx.arc(wx3+57,wy+15,8,0,Math.PI*2); ctx.fill(); }
        }else if(G.weather==="sunny"){ /* sun glare */
          var gg=ctx.createRadialGradient(wx3+37,wy+wh/2,4,wx3+37,wy+wh/2,52);
          gg.addColorStop(0,"rgba(255,246,190,.95)"); gg.addColorStop(1,"rgba(255,246,190,0)");
          ctx.fillStyle=gg; ctx.fillRect(wx3,wy,74,wh);
        }
        ctx.strokeStyle="rgba(40,40,50,.7)"; ctx.lineWidth=3;
        ctx.beginPath(); ctx.moveTo(wx3+37,wy); ctx.lineTo(wx3+37,wy+wh);
        if(f>0){ ctx.moveTo(wx3,wy+wh/2); ctx.lineTo(wx3+74,wy+wh/2); }
        ctx.stroke();
        if(G.weather==="rain"&&f>0){
          ctx.strokeStyle="rgba(180,220,255,.8)"; ctx.lineWidth=1.6; ctx.beginPath();
          for(var ri=0;ri<6;ri++){ var rx=wx3+8+ri*12, ry=wy+4+((t*160+ri*23)%56);
            ctx.moveTo(rx,ry); ctx.lineTo(rx-3,ry+9); }
          ctx.stroke();
        }
      });
      if(f>=2){ /* walls between flats and corridor */
        ctx.fillStyle="#3a332d";
        [BS.DOOR_L,BS.DOOR_R].forEach(function(wx4){ ctx.fillRect(wx4-5,ceilY,10,BS.FLOOR_H-18); });
        /* DEAD ELEVATOR: shaft + doors on every floor, no power */
        box(ctx,BS.ELEV_X-46,ceilY,92,BS.FLOOR_H-18,"#2e3440","#171c26");
        box(ctx,BS.ELEV_X-34,gy-104,32,104,"#7d8794","#454e5a");
        box(ctx,BS.ELEV_X+2,gy-104,32,104,"#727c89","#454e5a");
        ctx.fillStyle="#171c26"; ctx.fillRect(BS.ELEV_X-2,gy-104,4,104);
        ctx.font="15px system-ui"; ctx.textAlign="center"; ctx.fillStyle="#ffe9b8";
        ctx.fillText("🛗",BS.ELEV_X,gy-112);
        ctx.fillStyle=G.powerOn?"#57e389":"#3a0d12"; ctx.beginPath(); ctx.arc(BS.ELEV_X+42,gy-58,4,0,Math.PI*2); ctx.fill();
        ctx.font="700 10px system-ui"; ctx.fillStyle=G.powerOn?"#b8ffd0":"rgba(255,255,255,.65)";
        ctx.fillText(G.powerOn?"POWER ✓":"NO POWER",BS.ELEV_X,ceilY+14);
      }
      /* CENTRAL STAIRCASE in the corridor — wide, obvious, always reachable */
      var inZone=f===p.floor&&BS.inStairZone(f,p.x);
      if(inZone){ ctx.fillStyle="rgba(255,214,120,"+(0.16+0.08*Math.sin(t*5))+")";
        ctx.fillRect(BS.STAIR_X-BS.STAIR_ZONE,ceilY,BS.STAIR_ZONE*2,BS.FLOOR_H-18); }
      /* flight up from this floor; direction switches back each floor
         so the top landing is the foot of the next flight */
      var fdir=BS.flightDir(f);
      ctx.fillStyle="rgba(30,24,18,.35)";
      ctx.fillRect(BS.STAIR_X-88,ceilY,176,BS.FLOOR_H-18); /* stairwell well */
      ctx.strokeStyle="#8a7355"; ctx.lineWidth=5; ctx.lineCap="round"; ctx.beginPath();
      for(var st=0;st<9;st++){
        var stepX=BS.STAIR_X-fdir*76+fdir*st*17, stepY=gy-st*15;
        ctx.moveTo(stepX,stepY); ctx.lineTo(stepX+fdir*17,stepY);
        ctx.lineTo(stepX+fdir*17,stepY-15);
      }
      ctx.stroke();
      ctx.strokeStyle="#4a3b2c"; ctx.lineWidth=2.4; ctx.beginPath();
      for(var st2=0;st2<9;st2++){
        var sx2=BS.STAIR_X-fdir*76+fdir*st2*17, sy2=gy-st2*15;
        ctx.moveTo(sx2,sy2+3); ctx.lineTo(sx2+fdir*17,sy2+3);
      }
      ctx.stroke();
      ctx.strokeStyle="#c9a86a"; ctx.lineWidth=4; ctx.beginPath();
      ctx.moveTo(BS.STAIR_X-fdir*84,gy-40);
      ctx.lineTo(BS.STAIR_X+fdir*84,gy-152); ctx.stroke(); /* handrail */
      ctx.lineWidth=3; ctx.beginPath();
      [0.18,0.5,0.82].forEach(function(u2){
        var hx2=BS.STAIR_X-fdir*84+fdir*168*u2, hy2=gy-40-112*u2;
        ctx.moveTo(hx2,hy2); ctx.lineTo(hx2,hy2+34);
      });
      ctx.stroke();
      ctx.font="800 16px system-ui"; ctx.textAlign="center";
      ctx.fillStyle=inZone?"#ffe9b8":"rgba(255,255,255,.8)";
      ctx.fillText("⬆⬇ STAIRS",BS.STAIR_X,ceilY+18);
      if(inZone){ ctx.font="800 15px system-ui"; ctx.fillStyle="#ffd678";
        ctx.fillText("tap ▲ ▼",BS.STAIR_X,gy-8); }
      ctx.font="700 17px system-ui"; ctx.textAlign="left"; ctx.fillStyle="rgba(255,255,255,.75)";
      ctx.fillText(BS.FLOOR_NAME[f],f>=2?BS.DOOR_L+26:BS.STAIR_X-120,ceilY+26);
    }else{
      /* roof: railing, water tank, solar panels, antenna */
      ctx.strokeStyle="#33404f"; ctx.lineWidth=4; ctx.beginPath();
      ctx.moveTo(0,gy-52); ctx.lineTo(BS.W,gy-52);
      for(var rx2=0;rx2<=BS.W;rx2+=80){ ctx.moveTo(rx2,gy-52); ctx.lineTo(rx2,gy); }
      ctx.stroke();
      box(ctx,760,gy-96,120,96,"#7a8899","#33404f");
      ctx.fillStyle="#33404f"; ctx.beginPath();
      ctx.moveTo(750,gy-96); ctx.lineTo(820,gy-128); ctx.lineTo(890,gy-96); ctx.fill();
      ctx.strokeStyle="#33404f"; ctx.lineWidth=4; ctx.beginPath();
      ctx.moveTo(1980,gy); ctx.lineTo(1980,gy-150);
      ctx.moveTo(1940,gy-118); ctx.lineTo(2020,gy-118); ctx.stroke();
      ctx.fillStyle="#ff5566"; ctx.beginPath(); ctx.arc(1980,gy-154,5+Math.sin(t*3)*1.5,0,Math.PI*2); ctx.fill();
      var roofZone=p.floor===BS.ROOF&&BS.inStairZone(BS.ROOF,p.x);
      box(ctx,BS.STAIR_X-88,gy-16,176,16,roofZone?"#8a6d2c":"#4a4238","#ffd678");
      ctx.font="800 16px system-ui"; ctx.textAlign="center"; ctx.fillStyle="#ffe9b8";
      ctx.fillText("⬇ STAIRS DOWN",BS.STAIR_X,gy-26);
      /* roof water tank gauge + valve wheel */
      var tankFrac=BS.clamp(G.tank.level/G.tank.cap,0,1);
      box(ctx,772,gy-88,96,80,"rgba(70,170,235,.28)");
      box(ctx,772,gy-8-tankFrac*80,96,tankFrac*80,"rgba(70,170,235,.75)");
      ctx.font="800 14px system-ui"; ctx.fillStyle="#dff4ff";
      ctx.fillText("🚰 "+Math.round(G.tank.level)+"L",820,gy-102);
      ctx.strokeStyle="#c8553d"; ctx.lineWidth=4;
      ctx.beginPath(); ctx.arc(892,gy-30,13,0,Math.PI*2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(879,gy-30); ctx.lineTo(905,gy-30);
      ctx.moveTo(892,gy-43); ctx.lineTo(892,gy-17); ctx.stroke();
      ctx.font="700 11px system-ui"; ctx.fillStyle="#ffe9b8";
      ctx.fillText("VALVE",892,gy-52);
      /* rooftop farm: 6 plots */
      (G.farm||[]).forEach(function(plot,pi){
        var fx=plot.x;
        box(ctx,fx-52,gy-16,104,16,"#6e5136","#46331f"); /* planter box */
        if(plot.soil){ ctx.fillStyle="#4a3520";
          ctx.beginPath(); ctx.ellipse(fx,gy-16,48,7,0,0,Math.PI*2); ctx.fill(); }
        else { ctx.font="700 11px system-ui"; ctx.fillStyle="rgba(255,255,255,.75)";
          ctx.fillText("farm plot",fx,gy-24); }
        if(plot.crop){
          var gr=plot.growth;
          ctx.font=Math.round(16+gr*22)+"px system-ui"; ctx.textAlign="center";
          ctx.fillText(gr>=1?"🥬":gr>0.55?"🌿":gr>0.2?"🌱":"🌱",fx-24,gy-20);
          ctx.fillText(gr>=1?"🥬":gr>0.55?"🌿":"🌱",fx+22,gy-20);
          /* growth bar */
          box(ctx,fx-34,gy-58,68,7,"rgba(0,0,0,.45)");
          box(ctx,fx-34,gy-58,68*gr,7,gr>=1?"#7be0a3":"#a8d86a");
          if(!plot.watered&&gr<1){ ctx.font="13px system-ui"; ctx.fillText("💧?",fx,gy-66); }
          if(gr>=1){ ctx.font="800 12px system-ui"; ctx.fillStyle="#b8ffd0";
            ctx.fillText("READY!",fx,gy-70); }
        }
      });
      /* installed spare solar panels */
      for(var spi3=0;spi3<(G.solarExtra||0);spi3++){
        ctx.save(); ctx.translate(2060+spi3*110,gy-34); ctx.rotate(-0.42);
        box(ctx,-46,-8,92,16,"#2456a8","#12305e");
        ctx.strokeStyle="rgba(255,255,255,.5)"; ctx.lineWidth=1.6;
        for(var pi3=-3;pi3<=3;pi3++){ ctx.beginPath(); ctx.moveTo(pi3*12,-8); ctx.lineTo(pi3*12,8); ctx.stroke(); }
        ctx.restore();
        ctx.font="15px system-ui"; ctx.fillText("☀️",2060+spi3*110,gy-66);
      }
      ctx.font="22px system-ui"; ctx.fillText("🏚️",2050,gy-6);
    }
  }
  /* elevator cabin stuck between floors in the shaft (visible cutaway) */
  if(fMin<=9&&fMax>=8){
    var cabY=BS.groundY(8)-58;
    box(ctx,BS.ELEV_X-40,cabY-92,80,92,"#59636f","#232a34");
    box(ctx,BS.ELEV_X-30,cabY-80,60,52,"rgba(160,200,230,.35)","#232a34");
    ctx.font="16px system-ui"; ctx.textAlign="center"; ctx.fillText("🛗💀",BS.ELEV_X,cabY-8);
    ctx.strokeStyle="#232a34"; ctx.lineWidth=3; ctx.beginPath();
    ctx.moveTo(BS.ELEV_X-24,cabY-92); ctx.lineTo(BS.ELEV_X-24,cabY-170);
    ctx.moveTo(BS.ELEV_X+24,cabY-92); ctx.lineTo(BS.ELEV_X+24,cabY-150); ctx.stroke();
  }
  /* street */
  box(ctx,-420,BS.groundY(BS.LOBBY),BS.W+840,26,"#3c4149");
  ctx.fillStyle="rgba(255,255,255,.5)";
  for(var dx2=-400;dx2<BS.W+400;dx2+=90) ctx.fillRect(dx2,BS.groundY(BS.LOBBY)+11,44,4);
  /* front door: acute-angle perspective panel, like the flat doors */
  (function(){
    var gy=BS.groundY(BS.LOBBY), dy=gy-104, x0=228, x1=272; /* 44 wide, foreshortened */
    ctx.fillStyle="#2c2622"; ctx.fillRect(x0-6,dy-8,8,112);   /* frame post */
    ctx.beginPath();                                          /* leaf trapezoid */
    ctx.moveTo(x0,gy); ctx.lineTo(x0,dy); ctx.lineTo(x1,dy+11); ctx.lineTo(x1,gy-7);
    ctx.closePath();
    ctx.fillStyle="#6e4a2a"; ctx.fill(); ctx.strokeStyle="#3d2a16"; ctx.lineWidth=2.5; ctx.stroke();
    [[0.08,0.30],[0.38,0.68],[0.76,0.92]].forEach(function(v){  /* inset panels */
      var yT=function(u){ return dy+11*u; }, yB=function(u){ return gy-7*u; };
      ctx.beginPath();
      [[0.16,v[0]],[0.84,v[0]],[0.84,v[1]],[0.16,v[1]]].forEach(function(pt,i){
        var px=x0+(x1-x0)*pt[0], py=yT(pt[0])+(yB(pt[0])-yT(pt[0]))*pt[1];
        if(i===0) ctx.moveTo(px,py); else ctx.lineTo(px,py);
      });
      ctx.closePath(); ctx.fillStyle="#9a7a52"; ctx.fill();
      ctx.strokeStyle="#4a3319"; ctx.lineWidth=1.8; ctx.stroke();
    });
    ctx.fillStyle="#ffd678"; ctx.beginPath(); ctx.arc(x1-8,gy-52,3.6,0,Math.PI*2); ctx.fill();
    ctx.font="600 13px system-ui"; ctx.textAlign="center"; ctx.fillStyle="#ffe9b8";
    ctx.fillText("OUTSIDE",250,dy-14);
    ctx.font="700 12px system-ui"; ctx.fillText("🔒 later",250,gy-40);
  })();
  /* parking ceiling pipes */
  if(fMin<2){ ctx.strokeStyle="#5a646e"; ctx.lineWidth=7; ctx.beginPath();
    for(var pf=0;pf<2;pf++){ ctx.moveTo(0,BS.groundY(pf)-120); ctx.lineTo(BS.W,BS.groundY(pf)-120); }
    ctx.stroke(); }

  /* ---- every flat, same wide template, mirrored L/R: balcony +
     bathroom at the far end · kitchen · closet · living/bed ·
     entrance hall by the front door. Occupied flats have proper
     beds; empty ones often have none. ---- */
  var flatPalettes=[["#7a5aa0","#9fb4c4"],["#5a7a9e","#c4b49f"],["#9e5a6b","#a8c4b0"],
                    ["#6b8e5a","#c4a8b8"],["#8e7a4a","#9fc0c8"],["#5a6e9e","#d0bfa8"]];
  for(var ff2=Math.max(3,fMin);ff2<=Math.min(BS.ROOF-1,fMax);ff2++){
    ["L","R"].forEach(function(side){
      var lay=BS.flatLayout(side), gy2=BS.groundY(ff2);
      var seed=ff2*10+(side==="L"?1:2), pal=flatPalettes[Math.floor(BS.seedRand(seed*3)*flatPalettes.length)];
      var occ=BS.flatOccupant(ff2,side), isHome=(occ==="you");
      var dirS=side==="L"?1:-1;
      /* rug + picture + clutter/damage (seeded, same spots) */
      ctx.fillStyle="rgba(120,90,110,.35)";
      ctx.beginPath(); ctx.ellipse(lay.bed,gy2+2,86,7,0,0,Math.PI*2); ctx.fill();
      box(ctx,lay.bed-24,gy2-118,48,34,"rgba(240,235,220,.75)","#5a4a3a");
      ctx.font="15px system-ui"; ctx.textAlign="center";
      ctx.fillText(BS.seedRand(seed*7)>0.5?"🏙️":"🌻",lay.bed,gy2-96);
      if(BS.seedRand(seed*11)>0.55){ /* crack / stain */
        ctx.strokeStyle="rgba(40,34,28,.55)"; ctx.lineWidth=1.6; ctx.beginPath();
        var cx0=lay.closet+dirS*52;
        ctx.moveTo(cx0,gy2-128); ctx.lineTo(cx0+7,gy2-104); ctx.lineTo(cx0-3,gy2-82);
        ctx.lineTo(cx0+6,gy2-60); ctx.stroke();
      }
      if(BS.seedRand(seed*13)>0.5) ctx.fillText("📦",lay.kitchen-dirS*58,gy2-6);
      /* BATHROOM */
      var bathX0=side==="L"?225:2210;
      ctx.fillStyle="rgba(180,220,235,.20)"; ctx.fillRect(bathX0,gy2-132,245,132);
      ctx.strokeStyle="rgba(120,170,195,.65)"; ctx.lineWidth=3;
      ctx.strokeRect(bathX0,gy2-132,245,132);
      ctx.font="700 11px system-ui"; ctx.fillStyle="rgba(255,255,255,.75)";
      ctx.fillText("🛁 BATHROOM",lay.bath,gy2-118);
      /* tub + water */
      var litres=BS.getTub(ff2,side);
      var tubCap=BS.TUB_CAP;
      ctx.fillStyle="#eef4f8"; ctx.strokeStyle="#7d97a8"; ctx.lineWidth=3;
      ctx.beginPath();
      ctx.moveTo(lay.bath-64,gy2-52); ctx.lineTo(lay.bath+64,gy2-52);
      ctx.lineTo(lay.bath+52,gy2-10); ctx.lineTo(lay.bath-52,gy2-10); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillRect(lay.bath-54,gy2-10,10,10); ctx.fillRect(lay.bath+44,gy2-10,10,10);
      var wl=BS.clamp(litres/tubCap,0,1);
      if(wl>0.03){ var wyTop=gy2-14-wl*34;
        ctx.fillStyle="rgba(70,170,235,.75)";
        ctx.beginPath();
        ctx.moveTo(lay.bath-56,wyTop); ctx.lineTo(lay.bath+56,wyTop);
        ctx.lineTo(lay.bath+52,gy2-12); ctx.lineTo(lay.bath-52,gy2-12); ctx.closePath(); ctx.fill();
        ctx.strokeStyle="rgba(200,240,255,.9)"; ctx.lineWidth=2; ctx.beginPath();
        ctx.moveTo(lay.bath-56,wyTop);
        ctx.quadraticCurveTo(lay.bath,wyTop-4+Math.sin(t*3+ff2)*2,lay.bath+56,wyTop); ctx.stroke();
      }
      ctx.strokeStyle="#7d97a8"; ctx.lineWidth=4; ctx.beginPath(); /* tap */
      ctx.moveTo(lay.bath-dirS*60,gy2-86); ctx.lineTo(lay.bath-dirS*60,gy2-58);
      ctx.lineTo(lay.bath-dirS*46,gy2-58); ctx.stroke();
      ctx.font=(isHome?"800 14px":"700 12px")+" system-ui"; ctx.fillStyle="#bfe6ff";
      ctx.fillText(BS.fmtL(litres)+"/"+tubCap+"L",lay.bath,gy2-62);
      /* sink + mirror + toilet by the bathroom cabinet */
      box(ctx,lay.bathCab-20,gy2-46,40,46,"#dfe8ee","#7d97a8");
      ctx.fillStyle="#bcd6e4"; ctx.beginPath();
      ctx.ellipse(lay.bathCab,gy2-46,17,5,0,0,Math.PI*2); ctx.fill();
      box(ctx,lay.bathCab-14,gy2-96,28,36,"rgba(190,220,240,.8)","#7d97a8");
      ctx.font="16px system-ui"; ctx.fillText("🚽",lay.bathCab-dirS*34,gy2-4);
      /* LIVING / BED */
      var bedKind=BS.flatBed(ff2,side);
      if(bedKind==="bed"){
        box(ctx,lay.bed-52,gy2-34,104,34,pal[0],"rgba(30,22,44,.8)");
        box(ctx,lay.bed-52,gy2-52,16,52,"#6d5138","#46331f"); /* headboard */
        box(ctx,lay.bed-48,gy2-46,34,16,"#ffffff");
        ctx.fillStyle="rgba(255,255,255,.35)"; ctx.fillRect(lay.bed-10,gy2-34,58,9);
        ctx.font="15px system-ui"; ctx.fillText("🛏️",lay.bed+dirS*34,gy2-42);
      }else if(bedKind==="mattress"){
        box(ctx,lay.bed-50,gy2-16,100,16,"#cfc4ae","#8a7a5e");
        ctx.fillStyle="rgba(140,110,70,.5)";
        ctx.beginPath(); ctx.ellipse(lay.bed+14,gy2-9,20,4.5,0,0,Math.PI*2); ctx.fill();
        box(ctx,lay.bed-46,gy2-24,28,10,"#e8e0cc","#b0a284");
        ctx.font="700 11px system-ui"; ctx.fillStyle="rgba(255,233,184,.85)";
        ctx.fillText("bare mattress",lay.bed,gy2-30);
      }else if(bedKind==="frame"){
        ctx.strokeStyle="#6d5138"; ctx.lineWidth=5; ctx.lineCap="round";
        ctx.beginPath();
        ctx.moveTo(lay.bed-50,gy2-44); ctx.lineTo(lay.bed-50,gy2);
        ctx.moveTo(lay.bed+50,gy2-30); ctx.lineTo(lay.bed+50,gy2);
        ctx.moveTo(lay.bed-50,gy2-22); ctx.lineTo(lay.bed+50,gy2-22); ctx.stroke();
        ctx.lineWidth=3;
        for(var sl=0;sl<6;sl++){ ctx.beginPath();
          ctx.moveTo(lay.bed-42+sl*17,gy2-22); ctx.lineTo(lay.bed-42+sl*17,gy2-14); ctx.stroke(); }
        ctx.font="700 11px system-ui"; ctx.fillStyle="rgba(255,233,184,.85)";
        ctx.fillText("stripped bed frame",lay.bed,gy2-52);
      }else{ /* no bed at all: just a sofa */
        box(ctx,lay.bed-52,gy2-36,104,36,"rgba(90,80,110,.8)","rgba(50,44,66,.85)");
        box(ctx,lay.bed-52,gy2-52,20,52,"rgba(90,80,110,.8)");
        box(ctx,lay.bed+32,gy2-52,20,52,"rgba(90,80,110,.8)");
        ctx.font="700 11px system-ui"; ctx.fillStyle="rgba(255,255,255,.65)";
        ctx.fillText("no bed",lay.bed,gy2-60);
      }
      /* CLOSET */
      box(ctx,lay.closet-34,gy2-104,68,104,"#8a6d4b","#5a4630");
      ctx.strokeStyle="#5a4630"; ctx.lineWidth=2; ctx.beginPath();
      ctx.moveTo(lay.closet,gy2-104); ctx.lineTo(lay.closet,gy2); ctx.stroke();
      ctx.font="15px system-ui"; ctx.fillText("👕",lay.closet,gy2-112);
      /* KITCHEN: counter + stove + fridge + wall cabinet */
      box(ctx,lay.kitchen-42,gy2-56,84,56,pal[1],"#5f7484");
      ctx.fillStyle="#3c4450";
      [[-24,-50],[-4,-50],[-24,-38],[-4,-38]].forEach(function(bn){
        ctx.beginPath(); ctx.arc(lay.kitchen+bn[0],gy2+bn[1]+56-56,6,0,Math.PI*2); ctx.fill(); });
      ctx.strokeStyle="#5f7484"; ctx.lineWidth=2;
      ctx.strokeRect(lay.kitchen+12,gy2-50,24,42); /* oven door */
      box(ctx,lay.kitchen-40,gy2-104,80,30,"rgba(150,130,105,.9)","#6d5a40");
      ctx.font="15px system-ui"; ctx.fillText("🍳",lay.kitchen-14,gy2-64);
      ctx.font="700 11px system-ui"; ctx.fillStyle="rgba(255,255,255,.75)";
      ctx.fillText("KITCHEN",lay.kitchen,gy2-112);
      var fridgeX=lay.kitchen-dirS*92-17;
      box(ctx,fridgeX,gy2-98,34,98,"#cfd8e0","#7d8a96");
      ctx.strokeStyle="#7d8a96"; ctx.beginPath();
      ctx.moveTo(fridgeX,gy2-66); ctx.lineTo(fridgeX+34,gy2-66); ctx.stroke();
      ctx.font="14px system-ui"; ctx.fillText("🧊",fridgeX+17,gy2-104);
      /* room-zone hints: partition stubs + labels */
      ctx.strokeStyle="rgba(58,51,45,.55)"; ctx.lineWidth=5; ctx.beginPath();
      [lay.bathCab+dirS*65,lay.kitchen+dirS*78,lay.closet+dirS*58,lay.bed+dirS*96].forEach(function(px3){
        ctx.moveTo(px3,gy2-132); ctx.lineTo(px3,gy2-94);
      });
      ctx.stroke();
      ctx.font="700 11px system-ui"; ctx.fillStyle="rgba(255,255,255,.72)";
      ctx.fillText("LIVING",lay.bed-dirS*104,gy2-118);
      ctx.fillText("ENTRANCE",lay.entrance,gy2-118);
      /* secret flats: somebody's life, left behind */
      if(ff2===BS.NERD_FLAT.floor&&side===BS.NERD_FLAT.side){
        ctx.font="26px system-ui"; ctx.fillText("🖥️",lay.bed-dirS*104,gy2-112);
        ctx.font="17px system-ui"; ctx.fillText("🎮 🚀 👾",lay.bed+dirS*20,gy2-122);
        ctx.font="700 11px system-ui"; ctx.fillStyle="rgba(160,230,255,.9)";
        ctx.fillText("gadgets everywhere…",lay.bed,gy2-134);
      }
      if(ff2===BS.GARDENER_FLAT.floor&&side===BS.GARDENER_FLAT.side){
        ctx.font="24px system-ui";
        ctx.fillText("🪴",lay.entrance-dirS*40,gy2-6);
        ctx.fillText("🌻",lay.balcony+dirS*52,gy2-6);
        ctx.font="700 11px system-ui"; ctx.fillStyle="rgba(184,255,208,.9)";
        ctx.fillText("a gardener lived here",lay.bed,gy2-134);
      }
      if(ff2===BS.SPORTS_FLAT.floor&&side===BS.SPORTS_FLAT.side){
        ctx.font="22px system-ui"; ctx.fillText("⚾ 🏆",lay.bed+dirS*10,gy2-122);
      }
      /* little sofa + TV in the living area */
      var sofaX=lay.bed-dirS*104;
      box(ctx,sofaX-30,gy2-34,60,34,"rgba(90,80,110,.85)","rgba(50,44,66,.85)");
      box(ctx,sofaX-30,gy2-50,14,50,"rgba(90,80,110,.85)");
      box(ctx,sofaX+16,gy2-50,14,50,"rgba(90,80,110,.85)");
      box(ctx,sofaX-24,gy2-104,48,30,"#141a26","#3a4454");
      if(G.powerOn&&isHome){ /* NEWS is on! */
        ctx.fillStyle="#1d4e89"; ctx.fillRect(sofaX-20,gy2-100,40,22);
        ctx.fillStyle="#c81e2b"; ctx.fillRect(sofaX-20,gy2-86,40,8);
        ctx.font="800 8.5px system-ui"; ctx.fillStyle="#fff";
        ctx.fillText("BREAKING",sofaX,gy2-79.5);
        ctx.font="13px system-ui"; ctx.fillText("🎙️",sofaX,gy2-88);
      }else{
        ctx.fillStyle=day>0.4?"rgba(120,170,220,.35)":"rgba(70,90,140,.25)";
        ctx.fillRect(sofaX-20,gy2-100,40,22);
      }
      /* entrance hall: coat hooks + shoe rack by the front door */
      ctx.strokeStyle="#5a4630"; ctx.lineWidth=3; ctx.beginPath();
      ctx.moveTo(lay.entrance-34,gy2-92); ctx.lineTo(lay.entrance+34,gy2-92); ctx.stroke();
      ctx.font="15px system-ui";
      ctx.fillText("🧥",lay.entrance-18,gy2-62);
      ctx.fillText("🎒",lay.entrance+16,gy2-62);
      box(ctx,lay.entrance-36,gy2-22,72,22,"rgba(110,84,56,.9)","#5a4630");
      ctx.font="12px system-ui"; ctx.fillText("👟 👞",lay.entrance,gy2-7);
      /* ---- BALCONY: sky, railing, sliding glass door, rain bucket ---- */
      var b0=lay.balcony0,b1=lay.balcony1;
      ctx.fillStyle="rgba(90,96,110,.55)"; ctx.fillRect(b0,gy2-5,b1-b0,5); /* balcony tiles */
      ctx.strokeStyle="rgba(40,48,64,.8)"; ctx.lineWidth=2; ctx.beginPath();
      for(var tx2=b0+24;tx2<b1;tx2+=24){ ctx.moveTo(tx2,gy2-5); ctx.lineTo(tx2,gy2); }
      ctx.stroke();
      /* railing: top + mid rail, posts, outer corner post */
      ctx.strokeStyle="#33404f"; ctx.lineWidth=4; ctx.lineCap="round"; ctx.beginPath();
      ctx.moveTo(b0+6,gy2-56); ctx.lineTo(b1-6,gy2-56);
      ctx.moveTo(b0+6,gy2-30); ctx.lineTo(b1-6,gy2-30);
      for(var rp=b0+10;rp<=b1-8;rp+=24){ ctx.moveTo(rp,gy2-56); ctx.lineTo(rp,gy2-2); }
      ctx.stroke();
      ctx.fillStyle="#26313f";
      ctx.fillRect((side==="L"?b0+2:b1-10),gy2-64,8,64);
      ctx.font="700 11px system-ui"; ctx.fillStyle="rgba(255,255,255,.85)";
      ctx.fillText("🌤️ BALCONY",lay.balcony,gy2-122);
      /* sliding glass door in the outer wall */
      var bd2=BS.balconyDoorAt(ff2,side), bAnim=(bd2.anim==null?(bd2.open?1:0):bd2.anim);
      var slideX=lay.sliding+dirS*bAnim*36;
      ctx.fillStyle="#2c2622"; ctx.fillRect(lay.sliding-4,gy2-116,8,116);
      ctx.fillStyle="rgba(165,215,245,"+(0.42-bAnim*0.18)+")";
      ctx.fillRect(slideX-26,gy2-112,52,112);
      ctx.strokeStyle="#46586a"; ctx.lineWidth=3; ctx.strokeRect(slideX-26,gy2-112,52,112);
      ctx.beginPath(); ctx.moveTo(slideX,gy2-112); ctx.lineTo(slideX,gy2);
      ctx.moveTo(slideX-26,gy2-58); ctx.lineTo(slideX+26,gy2-58); ctx.stroke();
      ctx.fillStyle="#ffd678"; ctx.beginPath();
      ctx.arc(slideX-dirS*18,gy2-54,3.6,0,Math.PI*2); ctx.fill();
      if(day>0.35){ ctx.fillStyle="rgba(255,246,200,.28)";
        ctx.beginPath();
        ctx.moveTo(slideX-20,gy2-108); ctx.lineTo(slideX+2,gy2-108);
        ctx.lineTo(slideX-14,gy2-30); ctx.lineTo(slideX-24,gy2-30);
        ctx.closePath(); ctx.fill(); }
      /* plant pot or laundry line, seeded per flat */
      if(BS.seedRand(seed*19)>0.45){
        ctx.font="22px system-ui";
        ctx.fillText("🪴",lay.balcony+dirS*60,gy2-4);
      }else{
        ctx.strokeStyle="rgba(240,240,240,.75)"; ctx.lineWidth=1.8; ctx.beginPath();
        ctx.moveTo(b0+14,gy2-104); ctx.quadraticCurveTo(lay.balcony,gy2-96,b1-14,gy2-104); ctx.stroke();
        ctx.fillStyle=pal[0]; ctx.fillRect(lay.balcony-34,gy2-102,22,26);
        ctx.fillStyle=pal[1]; ctx.fillRect(lay.balcony+8,gy2-101,20,22);
        ctx.strokeStyle="rgba(0,0,0,.35)"; ctx.lineWidth=1.4;
        ctx.strokeRect(lay.balcony-34,gy2-102,22,26); ctx.strokeRect(lay.balcony+8,gy2-101,20,22);
      }
      /* the rain bucket on its spot (or the empty spot) */
      var bk2=BS.bucketAt(ff2,side);
      if(bk2.placed) drawBucket(ctx,lay.balcony,gy2,bk2.level,bk2.cap,t,{});
      else{
        ctx.strokeStyle="rgba(255,233,184,.75)"; ctx.lineWidth=2; ctx.setLineDash([5,4]);
        ctx.beginPath(); ctx.ellipse(lay.balcony,gy2-3,26,6,0,0,Math.PI*2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.font="700 10.5px system-ui"; ctx.fillStyle="rgba(255,233,184,.9)";
        ctx.fillText("bucket spot",lay.balcony,gy2-16);
      }
      if(G.weather==="rain"){ /* splashes on the balcony floor */
        ctx.strokeStyle="rgba(190,225,255,.85)"; ctx.lineWidth=1.6;
        for(var sp2=0;sp2<6;sp2++){
          var sph=((t*1.8+sp2/6+ff2*0.13)%1), spx=b0+18+((sp2*37+ff2*11)%150);
          ctx.beginPath();
          ctx.ellipse(spx,gy2-3,3+sph*8,1.4+sph*2.4,0,0,Math.PI*2);
          ctx.globalAlpha=1-sph; ctx.stroke(); ctx.globalAlpha=1;
        }
      }
      if(isHome){ /* solar panel on your balcony railing */
        ctx.save(); ctx.translate(36,gy2-68); ctx.rotate(-0.38);
        box(ctx,-24,-5,48,10,"#2456a8","#12305e");
        ctx.strokeStyle="rgba(255,255,255,.5)"; ctx.lineWidth=1.4;
        for(var pi2=-2;pi2<=2;pi2++){ ctx.beginPath(); ctx.moveTo(pi2*9,-5); ctx.lineTo(pi2*9,5); ctx.stroke(); }
        ctx.restore();
        ctx.font="13px system-ui"; ctx.fillText(G.solarRate>1?"☀️+":"☀️",36,gy2-88);
      }
    });
  }
  /* home extra: journal on the bedside table (bucket + solar are
     out on the balcony now, drawn with the flat template) */
  var hgy=BS.groundY(BS.HOME.floor);
  if(Math.abs(p.floor-BS.HOME.floor)<=4){
    box(ctx,906,hgy-40,24,40,"#6d5138","#46331f");
    ctx.save(); ctx.translate(918,hgy-44); ctx.rotate(-0.08);
    box(ctx,-13,-7,26,9,"#7a2e35","#4a1a20");
    box(ctx,-11,-6,22,3,"#eadfc2");
    ctx.strokeStyle="#d8b25e"; ctx.lineWidth=1.6;
    ctx.beginPath(); ctx.moveTo(4,-7); ctx.lineTo(4,2); ctx.stroke();
    ctx.restore();
    ctx.font="15px system-ui"; ctx.textAlign="center"; ctx.fillText("📓",918,hgy-58);
  }
  /* buckets set down on the floor */
  (G.droppedBuckets||[]).forEach(function(drop){
    if(drop.floor<fMin||drop.floor>fMax) return;
    drawBucket(ctx,drop.x,BS.groundY(drop.floor),drop.level,drop.cap,t,{});
  });

  /* parking cars (side view) */
  (G.cars||[]).forEach(function(car){
    if(car.floor<fMin||car.floor>fMax) return;
    var cgy=BS.groundY(car.floor), cx=car.x;
    ctx.fillStyle="rgba(0,0,0,.4)";
    ctx.beginPath(); ctx.ellipse(cx,cgy+4,86,8,0,0,Math.PI*2); ctx.fill();
    ctx.globalAlpha=BS.carEmpty(car)?0.55:1;
    /* body by shape: 0 sedan, 1 hatch, 2 van/SUV */
    ctx.fillStyle=car.color; ctx.strokeStyle="rgba(0,0,0,.55)"; ctx.lineWidth=2.5;
    ctx.beginPath();
    if(car.shape===2){ ctx.moveTo(cx-82,cgy-14); ctx.lineTo(cx-82,cgy-58); ctx.lineTo(cx+58,cgy-58);
      ctx.lineTo(cx+82,cgy-34); ctx.lineTo(cx+82,cgy-14); }
    else if(car.shape===1){ ctx.moveTo(cx-80,cgy-14); ctx.lineTo(cx-76,cgy-38); ctx.lineTo(cx-34,cgy-62);
      ctx.lineTo(cx+30,cgy-62); ctx.lineTo(cx+70,cgy-36); ctx.lineTo(cx+80,cgy-14); }
    else { ctx.moveTo(cx-84,cgy-14); ctx.lineTo(cx-80,cgy-34); ctx.lineTo(cx-38,cgy-40);
      ctx.lineTo(cx-18,cgy-62); ctx.lineTo(cx+34,cgy-62); ctx.lineTo(cx+56,cgy-40); ctx.lineTo(cx+84,cgy-32); ctx.lineTo(cx+84,cgy-14); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    /* windows */
    ctx.fillStyle="rgba(170,215,240,.75)";
    if(car.shape===2) ctx.fillRect(cx-72,cgy-54,104,20);
    else { ctx.beginPath(); ctx.moveTo(cx-28,cgy-58); ctx.lineTo(cx+28,cgy-58);
      ctx.lineTo(cx+44,cgy-42); ctx.lineTo(cx-38,cgy-42); ctx.closePath(); ctx.fill(); }
    /* wheels */
    [-52,52].forEach(function(wo){
      ctx.fillStyle="#191919"; ctx.beginPath(); ctx.arc(cx+wo,cgy-13,15,0,Math.PI*2); ctx.fill();
      ctx.fillStyle="#9aa4ae"; ctx.beginPath(); ctx.arc(cx+wo,cgy-13,6.5,0,Math.PI*2); ctx.fill();
    });
    ctx.fillStyle="rgba(255,240,170,.9)"; ctx.fillRect(cx+76,cgy-30,7,8); /* headlight */
    ctx.globalAlpha=1;
    var carSearch=G.search&&G.search.car===car;
    var bootAmt=carSearch?Math.min(1,G.search.t/G.search.dur*1.6):(car.searched?1:0);
    if(bootAmt>0.02){ /* boot lid swings up while you rummage */
      ctx.fillStyle="#14161c";
      ctx.beginPath(); ctx.ellipse(cx-72,cgy-34,17,7,-0.25,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle=car.color; ctx.lineWidth=6; ctx.lineCap="round"; ctx.beginPath();
      ctx.moveTo(cx-58,cgy-38);
      ctx.lineTo(cx-58-34*bootAmt,cgy-38-30*bootAmt); ctx.stroke();
      ctx.strokeStyle="rgba(0,0,0,.5)"; ctx.lineWidth=2; ctx.beginPath();
      ctx.moveTo(cx-58,cgy-35);
      ctx.lineTo(cx-58-34*bootAmt,cgy-35-30*bootAmt); ctx.stroke();
      if(carSearch) drawSearchSparkles(ctx,cx-72,cgy-42,t);
    }
    if(car.searched){
      ctx.font="700 12px system-ui"; ctx.textAlign="center";
      ctx.fillStyle=BS.remainingOf(car).length?"#ffe9b8":"rgba(255,255,255,.6)";
      ctx.fillText(BS.remainingOf(car).length?BS.remainingOf(car).length+" left":"searched",cx,cgy-72);
    }else{
      ctx.font="16px system-ui"; ctx.textAlign="center";
      ctx.fillText(car.locked?"🔒":"✦",cx,cgy-72);
    }
  });


  /* the dead robber, B2 corner — a still shape, hat over his face */
  if(fMin<=0&&fMax>=0){
    var dgy2=BS.groundY(0);
    ctx.fillStyle="rgba(0,0,0,.45)";
    ctx.beginPath(); ctx.ellipse(120,dgy2+4,58,7,0,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle="#26202a"; ctx.lineCap="round";
    ctx.lineWidth=13; ctx.strokeStyle="#2c313c";
    ctx.beginPath(); ctx.moveTo(78,dgy2-10); ctx.lineTo(140,dgy2-12); ctx.stroke(); /* torso */
    ctx.lineWidth=9; ctx.strokeStyle="#23262e";
    ctx.beginPath(); ctx.moveTo(140,dgy2-11); ctx.lineTo(178,dgy2-6); ctx.stroke(); /* legs */
    ctx.beginPath(); ctx.moveTo(140,dgy2-13); ctx.lineTo(172,dgy2-18); ctx.stroke();
    ctx.fillStyle="#d9a878"; ctx.strokeStyle="#26202a"; ctx.lineWidth=2.4;
    ctx.beginPath(); ctx.arc(66,dgy2-13,10,0,Math.PI*2); ctx.fill(); ctx.stroke(); /* head */
    ctx.font="19px system-ui"; ctx.textAlign="center"; ctx.fillText("🧢",66,dgy2-16);
    if(!G.deadRobberSearched){
      var tw3=0.6+0.4*Math.sin(t*4);
      ctx.fillStyle="rgba(255,230,140,"+tw3+")"; ctx.font="15px system-ui";
      ctx.fillText("✦",120,dgy2-36);
    }
    ctx.font="700 11.5px system-ui"; ctx.fillStyle="rgba(255,255,255,.7)";
    ctx.fillText("dead robber",120,dgy2-50);
  }
  /* containers */
  G.containers.forEach(function(c){
    if(c.floor<fMin||c.floor>fMax) return;
    var cgy=BS.groundY(c.floor);
    ctx.fillStyle="rgba(10,10,20,.28)";
    ctx.beginPath(); ctx.ellipse(c.x+20,cgy+4,34,6,0,0,Math.PI*2); ctx.fill();
    box(ctx,c.x-24,cgy-44,48,44,BS.containerEmpty(c)?"rgba(110,100,90,.55)":"rgba(146,110,66,.9)","rgba(60,44,26,.9)");
    /* lid/drawer opens while searching (stays ajar once searched) */
    var cSearch=G.search&&G.search.c===c;
    var lidAmt=cSearch?Math.min(1,G.search.t/G.search.dur*1.7):(c.searched?0.5:0);
    if(lidAmt>0.02){
      ctx.fillStyle="#241a10"; ctx.fillRect(c.x-21,cgy-46,42,7); /* dark interior */
      ctx.beginPath(); /* lid hinged at the back, swinging up */
      var lidLean=(cSearch?-G.player.face:-1)*14*lidAmt; /* opens away from you */
      ctx.moveTo(c.x-24,cgy-44); ctx.lineTo(c.x+24,cgy-44);
      ctx.lineTo(c.x+24+lidLean,cgy-44-25*lidAmt);
      ctx.lineTo(c.x-24+lidLean,cgy-44-25*lidAmt);
      ctx.closePath();
      ctx.fillStyle="rgba(120,88,50,.96)"; ctx.fill();
      ctx.strokeStyle="rgba(60,44,26,.95)"; ctx.lineWidth=2.4; ctx.stroke();
      ctx.strokeStyle="rgba(255,230,180,.35)"; ctx.lineWidth=1.6; ctx.beginPath();
      ctx.moveTo(c.x-18+lidLean*0.8,cgy-47-20*lidAmt);
      ctx.lineTo(c.x+18+lidLean*0.8,cgy-47-20*lidAmt); ctx.stroke();
      if(cSearch) drawSearchSparkles(ctx,c.x,cgy-50,t);
    }
    ctx.font="22px system-ui"; ctx.textAlign="center";
    ctx.globalAlpha=BS.containerEmpty(c)?0.45:1;
    ctx.fillText(c.icon,c.x,cgy-14);
    ctx.globalAlpha=1;
    if(BS.remainingOf(c).length){
      ctx.font="700 12px system-ui"; ctx.fillStyle="#ffe9b8";
      ctx.fillText(BS.remainingOf(c).length+" left",c.x,cgy-52);
    }
    if(!c.searched){
      var tw=0.6+0.4*Math.sin(t*4+c.x);
      ctx.fillStyle="rgba(255,230,140,"+tw+")"; ctx.font="15px system-ui";
      ctx.fillText("✦",c.x+22,cgy-48);
    }
  });
  /* items dropped / left on the floor — pick them back up anytime */
  (G.ground||[]).forEach(function(g){
    if(g.floor<fMin||g.floor>fMax) return;
    var ggy=BS.groundY(g.floor);
    ctx.fillStyle="rgba(0,0,0,.35)";
    ctx.beginPath(); ctx.ellipse(g.x,ggy+3,16,4,0,0,Math.PI*2); ctx.fill();
    if(g.id==="axe"){ /* same proper axe, propped on the floor */
      drawAxeShape(ctx,g.x-14,ggy-7,-0.55,42);
    }else{
      ctx.font="20px system-ui"; ctx.textAlign="center";
      ctx.fillText(BS.ITEMS[g.id].icon,g.x,ggy-4);
    }
    var tw2=0.6+0.4*Math.sin(t*4+g.x);
    ctx.fillStyle="rgba(255,230,140,"+tw2+")"; ctx.font="13px system-ui";
    ctx.fillText("✦",g.x+14,ggy-22);
  });
  /* ---- can't see through walls or closed doors: hidden rooms are FULLY
     black — no furniture, people, labels or remembered contents, even if
     explored before, even in daylight, even with a flashlight. ---- */
  var pGroup=BS.groupAt(p.floor,p.x);
  var visibleRects=[], doorRects=[];
  /* floors with someone mid-climb: the open stairwell is visible on
     both the floor they left and the one they're arriving at */
  var climberFloors={};
  [p,G.dog].concat(G.neighbours,G.enemies).forEach(function(e){
    if(e&&e.climb){ climberFloors[e.climb.from]=1; climberFloors[e.climb.to]=1; }
  });
  for(var ff=fMin;ff<=fMax;ff++){
    var segs=BS.segments(ff), fceil=BS.groundY(ff)-BS.FLOOR_H+18;
    segs.forEach(function(seg){
      if(BS.isSegmentVisible(ff,seg.group)){
        if(ff>=3&&ff<BS.ROOF&&(seg.group==="L"||seg.group==="R")){
          var layV=BS.flatLayout(seg.group);
          visibleRects.push({x:layV.balcony0,y:fceil,w:BS.BALCONY_W,h:BS.FLOOR_H-18,floor:ff,group:"balcony"});
          visibleRects.push({x:layV.inner0,y:fceil,w:layV.inner1-layV.inner0,h:BS.FLOOR_H-18,floor:ff,group:seg.group});
        }else visibleRects.push({x:seg.x0,y:fceil,w:seg.x1-seg.x0,h:BS.FLOOR_H-18,floor:ff,group:seg.group});
        return;
      }
      ctx.fillStyle="#020309";
      if(seg.group==="mid"&&climberFloors[ff]){
        /* black out the corridor but leave the stairwell open */
        ctx.fillRect(seg.x0,fceil,(BS.STAIR_X-92)-seg.x0,BS.FLOOR_H-18);
        ctx.fillRect(BS.STAIR_X+92,fceil,seg.x1-(BS.STAIR_X+92),BS.FLOOR_H-18);
        visibleRects.push({x:BS.STAIR_X-92,y:fceil,w:184,h:BS.FLOOR_H-18,floor:ff,group:"mid"});
      }else{
        ctx.fillRect(seg.x0,fceil,seg.x1-seg.x0,BS.FLOOR_H-18);
      }
    });
  }
  /* Doors swing on their hinge — TRUE oblique projection, no
     width-scaling hacks. Think in 3D: X runs along the building,
     Y runs into the screen (depth), Z is up. The partition wall is
     the Y-Z plane at door.x; the doorway is a rectangle in it. The
     leaf is a rigid W x H rectangle rotating about the vertical
     hinge line (s=0, pixel-fixed forever). A leaf point at distance
     s from the hinge and height z, at swing angle theta (0 = closed,
     leaf lying along Y in the partition; ~72deg = open into the
     flat, mostly along X), has 3D position
        x3 = -dir * s * sin(theta)     (toward the flat)
        y3 =        s * cos(theta)     (depth into the screen)
     projected obliquely (depth axis drawn toward the flat side and
     up, matching the room perspective):
        screenX = hingeX + x3 - dir * 0.42 * y3
        screenY = floorY - z  - 0.18 * y3
     Every corner, panel inset and the handle go through this same
     formula every frame. Closed, the leaf is the narrow acute-angle
     panelled trapezoid from ch's reference pictures, exactly
     covering the doorway; opening, the free edge and handle sweep
     down-and-out in a true arc and the leaf ends as an angled
     trapezoid against the flat wall — never a flat frontal panel.
     People are drawn after doors, so the leaf never swallows anyone;
     toggleDoor also steps you back out of the swing path. */
  function easeSwing(a){
    /* slow start, faster middle, soft latch at the end */
    a=Math.max(0,Math.min(1,a));
    return a*a*(3-2*a);
  }
  function mixHex(h1,h2,k){
    function rgb(h){ var n=parseInt(h.slice(1),16); return [(n>>16)&255,(n>>8)&255,n&255]; }
    var a=rgb(h1),b=rgb(h2);
    return "rgb("+a.map(function(v,i){return Math.round(v+(b[i]-v)*k);}).join(",")+")";
  }
  G.doors.forEach(function(door){
    if(door.floor!==p.floor) return;
    if(!BS.isSegmentVisible(door.floor,door.side)&&!BS.isSegmentVisible(door.floor,"mid")) return;
    var dgy=BS.groundY(door.floor), dir=door.side==="L"?1:-1; /* +dir = corridor side */
    var raw=(door.anim==null?(door.open?1:0):door.anim);
    var anim=easeSwing(raw);
    var doorW=68, doorH=104, theta=anim*72*Math.PI/180;
    var sinT=Math.sin(theta), cosT=Math.cos(theta);
    /* leaf point: u 0 hinge..1 free edge, v 0 top..1 bottom */
    var rattle=door.rattle||0;
    var shakeX=rattle?Math.sin(t*57+door.x)*2.6*rattle:0;   /* frame juddering */
    var shakeY=rattle?Math.cos(t*71+door.x)*1.1*rattle:0;
    function leafPt(u,v){
      var sDist=u*doorW, z=(1-v)*doorH;
      var x3=-dir*sDist*sinT, y3=sDist*cosT;
      return [door.x + x3 - dir*0.42*y3 + shakeX*u, dgy - z - 0.18*y3 + shakeY*u];
    }
    /* doorway rectangle in the partition plane (theta=0 projection) */
    function doorPt(u,v){
      var sDist=u*doorW, z=(1-v)*doorH;
      return [door.x - dir*0.42*sDist, dgy - z - 0.18*sDist];
    }
    function quad(pts,fill,stroke,lw){
      ctx.beginPath();
      pts.forEach(function(pt,i){ if(i===0) ctx.moveTo(pt[0],pt[1]); else ctx.lineTo(pt[0],pt[1]); });
      ctx.closePath();
      if(fill){ ctx.fillStyle=fill; ctx.fill(); }
      if(stroke){ ctx.strokeStyle=stroke; ctx.lineWidth=lw||2; ctx.stroke(); }
    }
    var openFree=leafPt(1,1);
    doorRects.push({x:Math.min(door.x,openFree[0],doorPt(1,1)[0])-14,y:dgy-doorH-30,
      w:Math.abs(openFree[0]-door.x)+Math.abs(doorPt(1,1)[0]-door.x)+28,
      h:doorH+30,floor:door.floor,group:"mid"});
    /* partition wall edge at the hinge */
    ctx.fillStyle="#2c2622"; ctx.fillRect(door.x-5,dgy-doorH-10,10,doorH+10);
    /* dark doorway opening + frame, revealed as the leaf swings away */
    if(anim>0.02){
      quad([doorPt(0,0),doorPt(1,0),doorPt(1,1),doorPt(0,1)],"#05070f",null);
      ctx.strokeStyle="#4a3319"; ctx.lineWidth=4; ctx.lineJoin="round";
      ctx.beginPath(); /* frame: hinge post, slanted head, far post */
      var f0=doorPt(0,1),f1=doorPt(0,0),f2=doorPt(1,0),f3=doorPt(1,1);
      ctx.moveTo(f0[0],f0[1]); ctx.lineTo(f1[0],f1[1]);
      ctx.lineTo(f2[0],f2[1]); ctx.lineTo(f3[0],f3[1]); ctx.stroke();
      ctx.fillStyle="rgba(255,214,140,"+(0.20*Math.min(1,anim))+")"; /* threshold light */
      ctx.fillRect(Math.min(door.x,doorPt(1,1)[0]),dgy-4,Math.abs(doorPt(1,1)[0]-door.x),3.5);
    }
    /* floor shadow projected from the leaf's bottom edge */
    var fb=leafPt(1,1), hb=leafPt(0,1);
    var shDir=dir*(10+22*sinT);
    quad([[hb[0],dgy+3],[fb[0],Math.min(fb[1]+2,dgy+3)],
          [fb[0]+shDir,dgy+7],[hb[0]+shDir*0.4,dgy+7]],
         "rgba(0,0,0,"+(0.20+0.16*sinT)+")",null);
    /* shading by angle: face catches light as it turns toward viewer */
    var lit=sinT;
    var faceCol=door.locked?mixHex("#633434","#8a4a44",lit):mixHex("#573b1f","#7d5732",lit);
    var panelCol=door.locked?mixHex("#7d4a43","#a86a5e",lit):mixHex("#7d623c","#a9835a",lit);
    var panelIn=door.locked?mixHex("#8f5f52","#ba8672",lit):mixHex("#8f7349","#bc9868",lit);
    /* free-edge thickness, visible while the leaf is turned */
    var th=1.5+5.5*sinT;
    quad([leafPt(1,0),[leafPt(1,0)[0]+dir*th,leafPt(1,0)[1]-2.5*sinT],
          [leafPt(1,1)[0]+dir*th,leafPt(1,1)[1]-2.5*sinT],leafPt(1,1)],
         mixHex("#3d2a16","#54391e",lit),"#2c1e0f",1.6);
    /* leaf face + hinge-side shade + free-edge highlight */
    quad([leafPt(0,0),leafPt(1,0),leafPt(1,1),leafPt(0,1)],faceCol,"#33220f",2.6);
    quad([leafPt(0,0),leafPt(0.15,0),leafPt(0.15,1),leafPt(0,1)],
         "rgba(0,0,0,"+(0.32-0.15*lit)+")",null);
    quad([leafPt(0.88,0),leafPt(1,0),leafPt(1,1),leafPt(0.88,1)],
         "rgba(255,232,190,"+(0.06+0.10*lit)+")",null);
    /* 3 inset panels, projected with the leaf */
    [[0.07,0.29],[0.37,0.68],[0.76,0.93]].forEach(function(v){
      quad([leafPt(0.18,v[0]),leafPt(0.82,v[0]),leafPt(0.82,v[1]),leafPt(0.18,v[1])],
           panelCol,"#42300f",1.8);
      quad([leafPt(0.27,v[0]+0.035),leafPt(0.73,v[0]+0.035),
            leafPt(0.73,v[1]-0.035),leafPt(0.27,v[1]-0.035)],
           panelIn,null);
    });
    /* hinge hardware on the fixed hinge edge */
    [0.24,0.74].forEach(function(v){
      var hp0=leafPt(0,v), hp1=leafPt(0.09,v);
      ctx.strokeStyle="#20242c"; ctx.lineWidth=4.4; ctx.lineCap="round";
      ctx.beginPath(); ctx.moveTo(hp0[0],hp0[1]); ctx.lineTo(hp1[0],hp1[1]); ctx.stroke();
      ctx.fillStyle="#c8cfda"; ctx.beginPath(); ctx.arc(hp0[0],hp0[1],2.6,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle="#20242c"; ctx.lineWidth=1.2; ctx.stroke();
    });
    /* lever handle near the free edge, following its true arc;
       the lever itself points back along the leaf toward the hinge */
    var hp=leafPt(0.88,0.52), hpHinge=leafPt(0.72,0.52);
    if(rattle){ hp[0]+=Math.sin(t*83)*2.2*rattle; hp[1]+=Math.cos(t*97)*1.6*rattle; } /* handle jiggling */
    var lvx=hpHinge[0]-hp[0], lvy=hpHinge[1]-hp[1];
    var lvLen=Math.hypot(lvx,lvy)||1;
    ctx.strokeStyle="#d8dde6"; ctx.lineWidth=3.4; ctx.lineCap="round";
    ctx.beginPath(); ctx.moveTo(hp[0],hp[1]);
    ctx.lineTo(hp[0]+lvx/lvLen*13,hp[1]+lvy/lvLen*13-1); ctx.stroke();
    ctx.fillStyle="#ffd678"; ctx.beginPath(); ctx.arc(hp[0],hp[1],4,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle="#8a6d2c"; ctx.lineWidth=1.3; ctx.stroke();
    /* barricade planks across your closed door */
    if(door.floor===BS.HOME.floor&&door.side==="L"&&G.barricade>0&&anim<0.5){
      ctx.strokeStyle="#a9825a"; ctx.lineWidth=6; ctx.lineCap="round";
      for(var bi=0;bi<G.barricade;bi++){
        var bp1=leafPt(0.02,0.22+bi*0.28), bp2=leafPt(0.98,0.34+bi*0.28);
        ctx.beginPath(); ctx.moveTo(bp1[0],bp1[1]); ctx.lineTo(bp2[0],bp2[1]); ctx.stroke();
      }
    }
    /* flat-number plaque above the doorway */
    var plaqueX=door.x-dir*10;
    ctx.fillStyle="#26335c"; ctx.fillRect(plaqueX-18,dgy-doorH-26,36,16);
    ctx.strokeStyle="rgba(255,233,184,.6)"; ctx.lineWidth=1.2;
    ctx.strokeRect(plaqueX-18,dgy-H-26,36,16);
    ctx.font="800 11px system-ui"; ctx.textAlign="center"; ctx.fillStyle="#ffe9b8";
    ctx.fillText(BS.FLOOR_NAME[door.floor]+door.side,plaqueX,dgy-doorH-14);
    if(door.locked){ /* padlock + chain across the leaf */
      var lp=leafPt(0.5,0.5);
      ctx.strokeStyle="rgba(200,210,225,.85)"; ctx.lineWidth=3; ctx.setLineDash([5,3]);
      var ch1=leafPt(0.06,0.38), ch2=leafPt(0.94,0.58);
      ctx.beginPath(); ctx.moveTo(ch1[0],ch1[1]); ctx.lineTo(ch2[0],ch2[1]); ctx.stroke();
      ctx.setLineDash([]);
      ctx.font="19px system-ui"; ctx.fillText("🔒",lp[0],lp[1]-4);
    }
    if(door.damaged&&!door.locked){ /* splintered frame from axe chopping */
      ctx.strokeStyle="rgba(216,178,120,.9)"; ctx.lineWidth=2.2;
      for(var spI=0;spI<4;spI++){
        var spP=leafPt(0.9,0.3+spI*0.14);
        ctx.beginPath(); ctx.moveTo(spP[0],spP[1]);
        ctx.lineTo(spP[0]+dir*(7+spI*2),spP[1]-5+spI*3); ctx.stroke();
      }
    }
    if(G.knock&&G.knock.floor===door.floor&&G.knock.side===door.side){
      ctx.font="800 16px system-ui"; ctx.textAlign="center"; ctx.fillStyle="#ffe9b8";
      ctx.fillText("✊"+".".repeat(1+Math.floor(t*2)%3),door.x-dir*26,dgy-doorH-40);
    }
    if(door.floor===BS.HOME.floor&&door.side==="L"&&G.barricade>0){
      ctx.font="13px system-ui"; ctx.fillText("🔩×"+G.barricade,plaqueX,dgy-doorH-32);
    }
    if(rattle>0.08){ /* dust puffs shaken from the frame */
      for(var di=0;di<6;di++){
        var dp=((t*1.4+di/6)%1);
        ctx.fillStyle="rgba(220,205,180,"+(0.55*(1-dp)*rattle)+")";
        ctx.beginPath();
        ctx.arc(door.x-dir*8+Math.sin(di*7.3)*16, dgy-doorH+6+dp*26, 2.4+dp*4.5, 0, Math.PI*2);
        ctx.fill();
      }
      ctx.font="800 15px system-ui"; ctx.textAlign="center"; ctx.fillStyle="#ff8a94";
      ctx.fillText("🚪💢",door.x-dir*22,dgy-doorH-38);
    }
  });
  /* neighbours, enemies, dog, player */
  var sunDx=BS.clamp((h-12.5)*3.2,-34,34); /* shadows fall away from window sun */
  function entPos(e){ return e.climb?{x:e.drawX,y:e.drawY}:{x:e.x,y:BS.groundY(e.floor)}; }
  function entVisible(e){
    if(e.climb&&(e.climb.from===p.floor||e.climb.to===p.floor)) return true;
    return BS.isSegmentVisible(e.floor,BS.groupAt(e.floor,e.x));
  }
  G.neighbours.forEach(function(n){
    if(n.floor<fMin-1||n.floor>fMax+1) return;
    if(!entVisible(n)) return; /* no people through closed doors */
    var np=entPos(n);
    drawPerson(ctx,np.x,np.y,{kind:n.id,color:n.color,hat:n.hat,scarf:n.scarf,face:n.face,bag:n.state!=="home",t:t,
      light:(n.state!=="home"&&day<0.55)?"flashlight":null,beamTilt:0.10,
      shadowDx:sunDx,walk:n.walk,flash:n.flash,searching:!!n.searching,searchAmt:n.searchAmt,climbing:!!n.climb,
      moving:!n.searching&&(n.state!=="home"||Math.abs((n.tx||n.x)-n.x)>8),
      hp:(n.hp!=null&&n.hp<n.maxHp)?n.hp:null,maxHp:n.maxHp,
      label:n.name+" "+"♥".repeat(n.friend)+(n.state!=="home"?" 🎒":"")+(n.weak?" 😩":"")});
    if(n.searching) drawSearchRing(ctx,np.x,np.y-104,Math.min(1,(n.searchT||0)/2.2));
    if(n.bubble){ ctx.font="700 13px system-ui"; ctx.textAlign="center";
      var nbw=ctx.measureText(n.bubble).width+16;
      ctx.fillStyle="rgba(255,250,235,.94)";
      ctx.beginPath();
      if(ctx.roundRect) ctx.roundRect(np.x-nbw/2,np.y-132,nbw,20,9); else ctx.rect(np.x-nbw/2,np.y-132,nbw,20);
      ctx.fill();
      ctx.fillStyle="#2c2a3e"; ctx.fillText(n.bubble,np.x,np.y-118); }
  });
  G.enemies.forEach(function(e){
    if(e.floor<fMin-1||e.floor>fMax+1) return;
    if(!entVisible(e)) return;
    var ep=entPos(e);
    if(e.kind==="robber")
      drawPerson(ctx,ep.x,ep.y,{kind:"robber",bag:true,face:e.face,shadowDx:sunDx,t:t,
        walk:e.walk,moving:e.state!=="steal"&&e.state!=="stealNb",flash:e.flash,hp:e.hp,maxHp:e.maxHp,label:"Robber",
        searching:e.state==="steal"||e.state==="stealNb",searchAmt:e.searchAmt,climbing:!!e.climb});
    else
      drawPerson(ctx,ep.x,ep.y,{kind:"mutant",face:e.face,shadowDx:sunDx,t:t,
        walk:e.walk,moving:true,flash:e.flash,hp:e.hp,maxHp:e.maxHp,label:"Mutant",scale:1.12,
        climbing:!!e.climb});
  });
  var dogPos=entPos(G.dog);
  var dogOpts={ sniff:!!G.search&&G.dog.floor===p.floor,
    hop:G.dog.climb?Math.abs(Math.sin(G.dog.walk*1.4))*6:0,
    alert:(G.dog.alertT||0)>0||G.dog.state==="alertDoor"||G.dog.state==="fight",
    bite:(G.dog.biteT||0)>0, hurt:(G.dog.hurtT||0)>0, shake:(G.dog.shakeT||0)>0,
    hide:G.dog.state==="hide" };
  /* player + bucket in both hands / lift / pour / place animation */
  function drawPlayerBucket(){
    var a=G.bucketAnim, phase=a?Math.min(1,a.t/a.dur):0;
    var _bp=BS.flashlightParams();
    drawPerson(ctx,pDrawX,pDrawY,{kind:"player",scarf:"#ffd166",shadowDx:sunDx,t:t,hurt:p.hurtT>0,
      crouch:BS.isSneaking(),face:p.face,walk:p.walk,moving:p.moving,atkT:p.atkT,atkDur:p.atkDur,
      weapon:G.pry?"axe":p.weapon,
      light:p.light,beamTilt:Math.atan2(Math.sin(_bp.ang),p.face*Math.cos(_bp.ang)),
      label:"You",searching:!!G.search,searchAmt:p.searchAmt,climbing:!!G.climb,
      carry:!!G.carryBucket,bucketPose:a?a.kind:null,bucketPhase:phase,sick:!!G.sick,
      injured:!!G.injured,injuredTreated:!!(G.injured&&G.injured.treated)});
    var carryX=pDrawX+p.face*30, carryY=pDrawY-20;
    if(a&&(a.kind==="lift"||a.kind==="place")){
      var srcX=a.drop?a.drop.x:BS.flatLayout(a.side).balcony, srcY=BS.groundY(a.floor);
      var u=a.kind==="lift"?Math.max(0,(phase-0.4)/0.6):Math.max(0,(phase-0.35)/0.65);
      u=u*u*(3-2*u);
      var bx=a.kind==="lift"?srcX+(carryX-srcX)*u:carryX+(srcX-carryX)*u;
      var by=a.kind==="lift"?srcY+(carryY-srcY)*u:carryY+(srcY-carryY)*u;
      drawBucket(ctx,bx,by,a.level,a.cap,t,{tilt:p.face*Math.sin(phase*Math.PI)*0.14});
    }else if(a&&a.kind==="pour"&&G.carryBucket){
      var layP=BS.flatLayout(a.side), tubX=layP.bath, tubY=BS.groundY(a.floor)-46;
      var pourX=pDrawX+p.face*42, pourY=pDrawY-88;
      var tilt=p.face*(0.25+Math.min(1,phase*1.6)*0.75);
      /* water stream arc + splash */
      if(phase>0.12&&phase<0.97){
        ctx.strokeStyle="rgba(130,210,255,.92)"; ctx.lineCap="round";
        ctx.lineWidth=5.5;
        ctx.beginPath();
        ctx.moveTo(pourX+p.face*14,pourY-8);
        ctx.quadraticCurveTo((pourX+tubX)/2+p.face*18,Math.min(pourY,tubY)-34,tubX,tubY+4);
        ctx.stroke();
        ctx.strokeStyle="rgba(225,248,255,.9)"; ctx.lineWidth=2.2;
        ctx.beginPath();
        ctx.moveTo(pourX+p.face*14,pourY-10);
        ctx.quadraticCurveTo((pourX+tubX)/2+p.face*18,Math.min(pourY,tubY)-38,tubX-4,tubY+2);
        ctx.stroke();
        for(var spi=0;spi<10;spi++){
          var sph2=((t*2.4+spi/10)%1);
          ctx.fillStyle="rgba(170,225,255,"+(0.95-sph2*0.7)+")";
          ctx.beginPath();
          ctx.arc(tubX+Math.sin(spi*2.7)*30*sph2,tubY+2-Math.sin(sph2*Math.PI)*20,2.4,0,Math.PI*2);
          ctx.fill();
        }
        ctx.strokeStyle="rgba(200,240,255,.9)"; ctx.lineWidth=2;
        ctx.beginPath(); ctx.ellipse(tubX,tubY+5,20+Math.sin(t*9)*5,4.5,0,0,Math.PI*2); ctx.stroke();
      }
      drawBucket(ctx,pourX,pourY,G.carryBucket.level,G.carryBucket.cap,t,{tilt:tilt});
    }else if(G.carryBucket){
      drawBucket(ctx,carryX,carryY+Math.sin(p.walk*1.4)*1.6,G.carryBucket.level,G.carryBucket.cap,t,
        {tilt:p.face*(p.moving?Math.sin(p.walk)*0.06:0)});
    }
  }
  if(G.sleep&&p.floor===(G.sleep.bedFloor!=null?G.sleep.bedFloor:BS.HOME.floor)) drawSleepingScene(ctx,t);
  else{
    if(entVisible(G.dog)||G.climb||(G.dog.state==="hide"&&p.floor===BS.HOME.floor&&BS.groupAt(p.floor,p.x)==="L"))
      drawDog(ctx,G.dog.state==="hide"?815:dogPos.x,
        G.dog.state==="hide"?BS.groundY(BS.HOME.floor):dogPos.y,G.dog,t,dogOpts);
    drawPlayerBucket();
  }
  if(G.search) drawSearchRing(ctx,pDrawX,pDrawY-98,Math.min(1,G.search.t/G.search.dur));
  if(G.knock) drawSearchRing(ctx,pDrawX,pDrawY-98,Math.min(1,G.knock.t/G.knock.dur));
  if(G.pry) drawSearchRing(ctx,pDrawX,pDrawY-98,Math.min(1,G.pry.t/G.pry.dur));
  if(G.playerBubble){ ctx.font="700 13.5px system-ui"; ctx.textAlign="center";
    var pbw=ctx.measureText(G.playerBubble.text).width+16;
    ctx.fillStyle="rgba(255,250,235,.94)";
    ctx.beginPath();
    if(ctx.roundRect) ctx.roundRect(pDrawX-pbw/2,pDrawY-140,pbw,21,9); else ctx.rect(pDrawX-pbw/2,pDrawY-140,pbw,21);
    ctx.fill();
    ctx.fillStyle="#2c2a3e"; ctx.fillText(G.playerBubble.text,pDrawX,pDrawY-125); }
  if(p.atkT>0.12){ /* HIT swing arc — the axe leaves a trail behind its head */
    ctx.lineCap="round";
    if(p.weapon==="axe"||G.pry){
      var swPh=1-Math.min(1,p.atkT/(p.atkDur||0.5));
      var swNow=BS.axeSwingAngle(swPh), swFrom=Math.max(-2.9,swNow-1.6);
      var shCX=pDrawX+p.face*3, shCY=pDrawY-50;
      [[64,"rgba(255,214,120,.40)",9],[64,"rgba(255,236,190,.75)",4]].forEach(function(tr){
        ctx.strokeStyle=tr[1]; ctx.lineWidth=tr[2];
        ctx.beginPath();
        if(p.face>0) ctx.arc(shCX,shCY,tr[0],swFrom,swNow,false);
        else ctx.arc(shCX,shCY,tr[0],Math.PI-swFrom,Math.PI-swNow,true);
        ctx.stroke();
      });
    }else{
      ctx.strokeStyle="rgba(255,230,160,.9)"; ctx.lineWidth=5;
      ctx.beginPath();
      ctx.arc(pDrawX,pDrawY-46,62,p.face>0?-1.25:Math.PI-0.55,p.face>0?0.85:Math.PI+1.25,p.face<0);
      ctx.stroke();
    }
  }
  /* current room name */
  ctx.font="700 16px system-ui"; ctx.textAlign="center"; ctx.fillStyle="rgba(255,255,255,.85)";
  if(!G.climb) ctx.fillText(BS.roomName(p.floor,p.x)||"",p.x,BS.groundY(p.floor)-BS.FLOOR_H+44);

  ctx.restore();

  /* ===== LIGHTING: total blackout. Sun/moon through windows, your
     one-direction flashlight beam, a tiny home lamp — nothing else.
     Light never passes through walls. ===== */
  if(!overlayCv) overlayCv=document.createElement("canvas");
  if(overlayCv.width!==W||overlayCv.height!==H){ overlayCv.width=W; overlayCv.height=H; }
  var octx=overlayCv.getContext("2d");
  octx.clearRect(0,0,W,H);
  function lerp(a,b,k){ return a+(b-a)*k; }
  var rainDim=G.weather==="rain"?0.10:G.weather==="cloudy"?0.05:0;
  visibleRects.concat(doorRects).forEach(function(r){
    var dayA,nightA;
    if(r.floor===BS.ROOF||r.group==="balcony"){ dayA=0; nightA=0.42; } /* open sky */
    else if(r.floor<2){ dayA=0.90; nightA=0.97; }              /* parking: near pitch dark always */
    else if(r.group==="mid"){ dayA=0.60; nightA=0.95; }        /* corridor: one stair window */
    else { dayA=0.44; nightA=0.945; }                          /* flats: window light only */
    var a=lerp(nightA,Math.min(0.92,dayA+rainDim),day);
    if(G.powerOn) a*=0.16; /* electric light everywhere */
    else if(G.ending&&G.ending.stage==="flicker")
      a*=0.45+0.55*Math.abs(Math.sin(t*17+r.floor)); /* lights stuttering back */
    octx.fillStyle="rgba(2,4,14,"+a+")";
    octx.fillRect((r.x-camX)*scale,(r.y-camY)*scale,r.w*scale,r.h*scale);
  });
  var px=(pDrawX-camX)*scale, py=(pDrawY-46-camY)*scale;
  octx.save();
  octx.beginPath();
  visibleRects.concat(doorRects).forEach(function(r){
    octx.rect((r.x-camX)*scale,(r.y-camY)*scale,r.w*scale,r.h*scale);
  });
  octx.clip();
  octx.globalCompositeOperation="destination-out";
  /* window light shafts (v2.2.4): the WHOLE window extruded along
     parallel sun rays — all four corners, bottom-left included.
     Sunny = strong warm shaft, cloudy = soft diffuse, rain = dim
     grey-blue with no hard shaft, night = faint cool moonlight. */
  var shaftSlope=lerp(0.62,BS.sunSlopeAt(h),day);
  var shaftBase=day<0.05?0.16
    :G.weather==="sunny"?0.88:G.weather==="cloudy"?0.30:0.10;
  if(day>=0.05) shaftBase*=0.30+0.70*day; /* dawn/dusk fade */
  var shaftTint=day<0.05?"140,180,255"
    :G.weather==="sunny"?"255,216,140"
    :G.weather==="cloudy"?"205,220,240":"160,185,215";
  var shafts=[];
  function cutShaft(sh,str,r){
    if(str<=0.01) return;
    sh.str=str; sh.tint=shaftTint; shafts.push(sh);
    octx.save();
    octx.beginPath(); /* stops at this room's walls/floor/ceiling */
    octx.rect((r.x-camX)*scale,(r.y-camY)*scale,r.w*scale,r.h*scale);
    octx.clip();
    function trace(){
      octx.beginPath();
      sh.poly.forEach(function(pt,i){
        var sx3=(pt[0]-camX)*scale, sy3=(pt[1]-camY)*scale;
        if(i===0) octx.moveTo(sx3,sy3); else octx.lineTo(sx3,sy3);
      });
      octx.closePath();
    }
    octx.fillStyle="rgba(0,0,0,"+str+")";
    trace(); octx.fill();
    /* feathered edge so the shaft melts into the room, wider and
       softer when the sky is cloudy or raining */
    octx.strokeStyle="rgba(0,0,0,"+(str*0.38)+")";
    octx.lineWidth=(G.weather==="sunny"&&day>=0.05?7:16)*scale;
    octx.lineJoin="round";
    trace(); octx.stroke();
    /* bright pool where the projected window lands on the floor */
    var pcx=(sh.patch[0]+sh.patch[1])/2, prx=(sh.patch[1]-sh.patch[0])/2+30;
    var pool=octx.createRadialGradient((pcx-camX)*scale,(sh.floorY-4-camY)*scale,4,
                                       (pcx-camX)*scale,(sh.floorY-4-camY)*scale,prx*scale);
    pool.addColorStop(0,"rgba(0,0,0,"+(str*0.55)+")"); pool.addColorStop(1,"rgba(0,0,0,0)");
    octx.fillStyle=pool;
    octx.beginPath();
    octx.ellipse((pcx-camX)*scale,(sh.floorY-4-camY)*scale,prx*scale,22*scale,0,0,Math.PI*2);
    octx.fill();
    octx.restore();
  }
  visibleRects.forEach(function(r){
    if(r.floor===BS.ROOF||r.floor<2) return; /* parking: no windows, flashlight only */
    var gy2=BS.groundY(r.floor), ceil2=gy2-BS.FLOOR_H+18;
    var wins=r.floor===BS.LOBBY?[430,700,1906,2176]:[470,760,1846,2136];
    wins.forEach(function(wx3){
      if(wx3+74<r.x||wx3>r.x+r.w) return;
      var wy=ceil2+26, wh=66;
      var sh=BS.sunShaft(wx3,wy,74,wh,shaftSlope,gy2);
      /* window frame/mullions cast their own shadow lines along the
         same parallel rays, across the floor patch */
      sh.mullions=[
        [wx3+37,wy,wx3+37+shaftSlope*(gy2-wy),gy2],
        [wx3,wy+wh/2,wx3+shaftSlope*(gy2-wy-wh/2),gy2],
        [wx3+74,wy+wh/2,wx3+74+shaftSlope*(gy2-wy-wh/2),gy2]
      ];
      cutShaft(sh,shaftBase*BS.sideSunAt(wx3+37,h,day),r);
    });
    if((r.group==="L"||r.group==="R")&&r.floor>=3){
      /* balcony sliding glass door: same extrusion, with the extra
         inward push of light coming in from the balcony side */
      var layS=BS.flatLayout(r.group), dirS2=r.group==="L"?1:-1;
      var dsh=BS.sunShaft(layS.sliding-26,gy2-112,52,112,
                          shaftSlope+dirS2*0.55,gy2);
      dsh.mullions=[[layS.sliding,gy2-112,
                     layS.sliding+(shaftSlope+dirS2*0.55)*112,gy2]];
      cutShaft(dsh,shaftBase*BS.sideSunAt(layS.sliding,h,day)*0.85,r);
    }
  });
  function cutCircle(wx3,wy,radius,strength){
    var cx3=(wx3-camX)*scale, cy3=(wy-camY)*scale, rr=radius*scale;
    var rg=octx.createRadialGradient(cx3,cy3,rr*0.18,cx3,cy3,rr);
    rg.addColorStop(0,"rgba(0,0,0,"+strength+")");
    rg.addColorStop(0.72,"rgba(0,0,0,"+(strength*0.55)+")");
    rg.addColorStop(1,"rgba(0,0,0,0)");
    octx.fillStyle=rg;
    octx.beginPath(); octx.arc(cx3,cy3,rr,0,Math.PI*2); octx.fill();
  }
  /* ---- your flashlight: a cone, one direction only ---- */
  var bp=BS.flashlightParams();
  /* TRIANGULAR cone: apex at the flashlight, straight edges shooting
     out in the facing direction. Linear falloff along the axis only —
     no radial blob, so it can never read as a circle round the player. */
  function conePath(c2,ox,oy,ang,len,half){
    c2.beginPath(); c2.moveTo(ox,oy);
    c2.lineTo(ox+Math.cos(ang-half)*len,oy+Math.sin(ang-half)*len);
    c2.lineTo(ox+Math.cos(ang+half)*len,oy+Math.sin(ang+half)*len);
    c2.closePath();
  }
  function cutCone(ox,oy,ang,len,half,strength){
    var ex=ox+Math.cos(ang)*len, ey=oy+Math.sin(ang)*len;
    var cg=octx.createLinearGradient(ox,oy,ex,ey);
    cg.addColorStop(0,"rgba(0,0,0,"+strength+")");
    cg.addColorStop(0.55,"rgba(0,0,0,"+(strength*0.94)+")");
    cg.addColorStop(0.85,"rgba(0,0,0,"+(strength*0.72)+")");
    cg.addColorStop(1,"rgba(0,0,0,"+(strength*0.30)+")");
    octx.fillStyle=cg;
    conePath(octx,ox,oy,ang,len,half); octx.fill();
  }
  /* nearest wall/door partition the beam would cross: the beam stops
     there, except a wedge spilling through an open doorway (or the
     balcony glass). Nothing leaks around the frame. */
  function beamPartition(){
    if(!bp.on) return null;
    var dirx=Math.cos(bp.ang); if(Math.abs(dirx)<0.12) return null;
    var best=null;
    function consider(x,open,top,bot){
      var d=(x-bp.ox)*dirx;
      if(d>14&&d<bp.len&&(!best||d<best.d)) best={x:x,open:open,top:top,bot:bot,d:d};
    }
    var floors=p.climb?[p.climb.from,p.climb.to]:[p.floor];
    G.doors.forEach(function(d){
      if(floors.indexOf(d.floor)<0) return;
      var gy=BS.groundY(d.floor);
      consider(d.x,d.open||(d.anim||0)>0.3,gy-106,gy+2);
    });
    if(p.floor>=3&&p.floor<BS.ROOF){
      ["L","R"].forEach(function(sd){
        var bd=BS.balconyDoorAt(p.floor,sd), sx=BS.flatLayout(sd).sliding;
        var gy=BS.groundY(p.floor);
        consider(sx,true,gy-112,gy+2); /* glass: beam passes, doorway-shaped */
        void bd;
      });
    }
    return best;
  }
  var part=beamPartition();
  /* v2.2.1: the beam lives inside ONE floor band — it can never light
     through the ceiling slab or the floor slab into another storey.
     (Climbing: the band spans both floors so stairs still aim.) */
  function beamBand(){
    var floors=p.climb?[p.climb.from,p.climb.to]:[p.floor];
    var top=1e9, bot=-1e9;
    floors.forEach(function(f){
      var gy=BS.groundY(f);
      top=Math.min(top,f===BS.ROOF?gy-260:gy-BS.FLOOR_H+18);
      bot=Math.max(bot,gy+4);
    });
    return {top:top,bot:bot};
  }
  function clipBeam(screen){
    var conv=screen?function(wx,wy){return [(wx-camX)*scale,(wy-camY)*scale];}
                   :function(wx,wy){return [wx,wy];};
    var band=beamBand();
    var bTop=conv(0,band.top)[1], bBot=conv(0,band.bot)[1];
    ctx2.beginPath();
    ctx2.rect(screen?-200:-600,bTop,(screen?W:BS.W+400)-(screen?-200:-600),bBot-bTop);
    ctx2.clip();
    /* then clip to: before the partition, plus the doorway wedge beyond */
    if(!part) return;
    var dirx=Math.cos(bp.ang);
    var lim=screen?W:BS.W+400, limY=screen?H:BS.FLOORS*BS.FLOOR_H+400;
    var topY=screen?-200:-600;
    var pxp=conv(part.x,0)[0];
    ctx2.beginPath();
    if(dirx>0) ctx2.rect(screen?-200:-600,topY,pxp-(screen?-200:-600),limY-topY);
    else ctx2.rect(pxp,topY,lim-pxp,limY-topY);
    if(part.open){
      var o=conv(bp.ox,bp.oy), a=conv(part.x,part.top), b=conv(part.x,part.bot);
      var ext=1.9;
      var a2=[o[0]+(a[0]-o[0])*ext,o[1]+(a[1]-o[1])*ext];
      var b2=[o[0]+(b[0]-o[0])*ext,b[1]+(b[1]-o[1])*ext];
      ctx2.moveTo(a[0],a[1]); ctx2.lineTo(a2[0],a2[1]);
      ctx2.lineTo(b2[0],b2[1]); ctx2.lineTo(b[0],b[1]); ctx2.closePath();
    }
    ctx2.clip();
  }
  var ctx2=octx;
  /* tiny ambient pool at your feet so prompts stay usable; behind
     the beam it is near pitch dark */
  cutCircle(pDrawX,pDrawY-8,lerp(bp.on?34:62,150,day),lerp(bp.on?0.26:0.42,0.30,day)); /* tiny pool at your feet only */
  if(p.floor===BS.HOME.floor&&pGroup==="L"&&G.power>0&&day<0.55)
    cutCircle(840,BS.groundY(BS.HOME.floor)-64,152,0.80);     /* tiny solar lamp by the bed */
  G.neighbours.forEach(function(n){
    if(day>=0.55||!BS.isSegmentVisible(n.floor,BS.groupAt(n.floor,n.x))) return;
    if(n.state==="home"&&n.floor===n.homeFloor)
      cutCircle(n.homeX,BS.groundY(n.floor)-62,138,0.52);    /* their little home lamp/candle */
    else if(n.state!=="home"){                                /* scavenger's own flashlight cone */
      var nox=(n.x+n.face*18-camX)*scale, noy=(BS.groundY(n.floor)-46-camY)*scale;
      octx.save(); octx.beginPath();
      octx.rect(-200,(BS.groundY(n.floor)-BS.FLOOR_H+18-camY)*scale,W+400,(BS.FLOOR_H-14)*scale);
      octx.clip();
      cutCone(nox,noy,n.face>0?0.10:Math.PI-0.10,235*scale,0.36,0.62);
      octx.restore();
      cutCircle(n.x,BS.groundY(n.floor)-46,62,0.5);
    }
  });
  /* v2.2.1: gentler beam; in daylight the sun does the work and the
     flashlight is just a faint warm tint (parking stays properly dark) */
  var beamDim=1-0.65*(p.floor<2?0:day);
  if(bp.on){
    octx.save(); ctx2=octx; clipBeam(true);
    var bx=(bp.ox-camX)*scale, by=(bp.oy-camY)*scale, bl=bp.len*scale;
    cutCone(bx,by,bp.ang,bl,bp.half,(0.34+0.26*bp.bright)*beamDim);           /* soft outer triangle */
    cutCone(bx,by,bp.ang,bl*0.97,bp.half*0.55,(0.48+0.30*bp.bright)*beamDim); /* warmer core triangle */
    /* hotspot ellipse where the beam lands, clipped INSIDE the cone */
    octx.save(); conePath(octx,bx,by,bp.ang,bl,bp.half); octx.clip();
    var hx=bx+Math.cos(bp.ang)*bl*0.68, hy=by+Math.sin(bp.ang)*bl*0.68;
    var hg=octx.createRadialGradient(hx,hy,4,hx,hy,bl*0.30);
    hg.addColorStop(0,"rgba(0,0,0,"+(0.45*bp.bright*beamDim)+")");
    hg.addColorStop(1,"rgba(0,0,0,0)");
    octx.fillStyle=hg; octx.beginPath();
    octx.ellipse(hx,hy,bl*0.30,bl*0.19,bp.ang,0,Math.PI*2); octx.fill();
    octx.restore();
    cutCircle(bp.ox,bp.oy,22,0.28*bp.bright*beamDim);                           /* faint spill at your hands */
    octx.restore();
  }
  octx.restore();
  ctx.drawImage(overlayCv,0,0);

  /* warm/cool tints + faint outlines so you & dog never vanish */
  ctx.save(); ctx.scale(scale,scale); ctx.translate(-camX,-camY);
  /* warm sun / cool moon tint inside each shaft, clipped to the
     rooms you can actually see — never leaking through a wall */
  ctx.save();
  ctx.beginPath();
  visibleRects.forEach(function(r){ ctx.rect(r.x,r.y,r.w,r.h); });
  ctx.clip();
  shafts.forEach(function(sh){
    var k=sh.str/0.88;
    ctx.fillStyle="rgba("+sh.tint+","+(0.15*k)+")";
    ctx.beginPath();
    sh.poly.forEach(function(pt,i){ if(i===0) ctx.moveTo(pt[0],pt[1]); else ctx.lineTo(pt[0],pt[1]); });
    ctx.closePath(); ctx.fill();
    /* frame/mullion shadow lines lying in the light patch */
    if(sh.mullions&&k>0.25){
      ctx.save();
      ctx.beginPath();
      sh.poly.forEach(function(pt,i){ if(i===0) ctx.moveTo(pt[0],pt[1]); else ctx.lineTo(pt[0],pt[1]); });
      ctx.closePath(); ctx.clip();
      ctx.strokeStyle="rgba(40,34,28,"+(0.16*k)+")";
      ctx.lineWidth=3; ctx.lineCap="round";
      ctx.beginPath();
      sh.mullions.forEach(function(m){ ctx.moveTo(m[0],m[1]); ctx.lineTo(m[2],m[3]); });
      ctx.stroke();
      ctx.restore();
    }
    /* dust motes drifting in a sunny shaft */
    if(G.weather==="sunny"&&day>0.5&&k>0.4){
      for(var dmi=0;dmi<14;dmi++){
        var du=((dmi*0.61803)%1), dv=((dmi*0.75488+t*0.008*(1+dmi%3))%1);
        var mx=sh.rect[0]+du*sh.rect[2]+sh.slope*dv*(sh.floorY-sh.rect[1])
               +Math.sin(t*0.9+dmi*2.1)*3;
        var my=sh.rect[1]+dv*(sh.floorY-sh.rect[1]);
        if(my>sh.floorY-4) continue;
        ctx.fillStyle="rgba(255,246,214,"+(0.30*k*(1-dv*0.6))+")";
        ctx.beginPath(); ctx.arc(mx,my,1.2+(dmi%3)*0.5,0,Math.PI*2); ctx.fill();
      }
    }
  });
  ctx.restore();
  if(bp.on){
    ctx.save(); ctx2=ctx; clipBeam(false);
    var tg=ctx.createLinearGradient(bp.ox,bp.oy,
      bp.ox+Math.cos(bp.ang)*bp.len,bp.oy+Math.sin(bp.ang)*bp.len);
    tg.addColorStop(0,"rgba(255,244,200,"+(0.20*bp.bright*beamDim)+")");
    tg.addColorStop(0.55,"rgba(255,238,184,"+(0.14*bp.bright*beamDim)+")");
    tg.addColorStop(1,"rgba(255,238,184,"+(0.05*bp.bright*beamDim)+")");
    ctx.fillStyle=tg;
    ctx.beginPath(); ctx.moveTo(bp.ox,bp.oy);
    ctx.lineTo(bp.ox+Math.cos(bp.ang-bp.half)*bp.len,bp.oy+Math.sin(bp.ang-bp.half)*bp.len);
    ctx.lineTo(bp.ox+Math.cos(bp.ang+bp.half)*bp.len,bp.oy+Math.sin(bp.ang+bp.half)*bp.len);
    ctx.closePath(); ctx.fill();
    /* straight bright edges so the triangle reads at a glance */
    ctx.strokeStyle="rgba(255,242,196,"+(0.20*bp.bright*beamDim)+")"; ctx.lineWidth=2; ctx.lineCap="round";
    ctx.beginPath();
    ctx.moveTo(bp.ox,bp.oy);
    ctx.lineTo(bp.ox+Math.cos(bp.ang-bp.half)*bp.len*0.98,bp.oy+Math.sin(bp.ang-bp.half)*bp.len*0.98);
    ctx.moveTo(bp.ox,bp.oy);
    ctx.lineTo(bp.ox+Math.cos(bp.ang+bp.half)*bp.len*0.98,bp.oy+Math.sin(bp.ang+bp.half)*bp.len*0.98);
    ctx.stroke();
    /* long shadows thrown away from the beam */
    function beamShadow(x,gy,w){
      if(!BS.inBeam(p.floor,x,gy-42)) return;
      var dx=x-bp.ox, dy=(gy-30)-bp.oy, dd=Math.hypot(dx,dy)||1;
      var ux=dx/dd, uy=dy/dd, sl=105+Math.min(90,dd*0.22);
      var pxn=-uy, pyn=ux;
      ctx.fillStyle="rgba(2,4,14,0.34)";
      ctx.beginPath();
      ctx.moveTo(x+pxn*w,gy-6); ctx.lineTo(x-pxn*w,gy-6);
      ctx.lineTo(x-pxn*w*0.4+ux*sl,gy-6+uy*sl*0.35);
      ctx.lineTo(x+pxn*w*0.4+ux*sl,gy-6+uy*sl*0.35);
      ctx.closePath(); ctx.fill();
    }
    G.neighbours.forEach(function(n){ if(n.floor===p.floor) beamShadow(n.x,BS.groundY(n.floor),15); });
    G.enemies.forEach(function(e){ if(e.floor===p.floor) beamShadow(e.x,BS.groundY(e.floor),16); });
    if(G.dog.floor===p.floor) beamShadow(G.dog.x,BS.groundY(p.floor),20);
    (G.cars||[]).forEach(function(car){ if(car.floor===p.floor) beamShadow(car.x,BS.groundY(car.floor),72); });
    G.containers.forEach(function(c){ if(c.floor===p.floor) beamShadow(c.x,BS.groundY(c.floor),24); });
    /* dust motes drifting in the beam */
    if(day<0.75||p.floor<2){
      for(var mi=0;mi<34;mi++){
        var frac=((mi*0.61803+t*0.011*(1+mi%3))%1);
        var md=36+frac*(bp.len-56);
        var ma=bp.ang+Math.sin(mi*12.9898)*bp.half*0.82+Math.sin(t*0.7+mi*1.7)*0.02;
        ctx.fillStyle="rgba(255,246,214,"+((1-frac)*0.32*bp.bright*beamDim)+")";
        ctx.beginPath();
        ctx.arc(bp.ox+Math.cos(ma)*md,bp.oy+Math.sin(ma)*md+Math.sin(t*1.3+mi)*3,
                1.3+(mi%3)*0.55,0,Math.PI*2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  if(day<0.6){
    if(G.sleep&&p.floor===(G.sleep.bedFloor!=null?G.sleep.bedFloor:BS.HOME.floor)) drawSleepingScene(ctx,t);
    else{
      if(BS.isSegmentVisible(G.dog.floor,BS.groupAt(G.dog.floor,G.dog.x))||G.climb||(G.dog.state==="hide"&&p.floor===BS.HOME.floor&&BS.groupAt(p.floor,p.x)==="L"))
        drawDog(ctx,G.dog.state==="hide"?815:dogPos.x,
          G.dog.state==="hide"?BS.groundY(BS.HOME.floor):dogPos.y,G.dog,t,dogOpts);
      drawPlayerBucket();
    }
    /* what the dark gives you: eye-shine and silhouettes.
       In the beam they are lit properly; outside it, this is all. */
    G.enemies.forEach(function(e){
      if(e.litByBeam) return;
      if(!BS.isSegmentVisible(e.floor,BS.groupAt(e.floor,e.x))) return;
      var egy=BS.groundY(e.floor), edist=Math.abs(e.x-p.x);
      if(e.floor!==p.floor||edist>560) return;
      ctx.fillStyle="rgba(4,6,14,0.42)"; /* barely-there silhouette */
      ctx.beginPath();
      ctx.ellipse(e.x,egy-42,e.kind==="mutant"?21:16,e.kind==="mutant"?46:42,0,0,Math.PI*2);
      ctx.fill();
      if(e.kind==="mutant"){ /* paired eye-shine, day 61+ horror */
        ctx.fillStyle="rgba(160,255,120,0.95)";
        ctx.beginPath(); ctx.arc(e.x+e.face*4,egy-68,2.5,0,Math.PI*2);
        ctx.arc(e.x-e.face*5,egy-72,2.3,0,Math.PI*2); ctx.fill();
        ctx.fillStyle="rgba(160,255,120,0.28)";
        ctx.beginPath(); ctx.arc(e.x,egy-70,9,0,Math.PI*2); ctx.fill();
      }else{ /* robber: pale eyes in the mask slit */
        ctx.fillStyle="rgba(235,240,255,0.75)";
        ctx.beginPath(); ctx.arc(e.x+e.face*3,egy-64,1.8,0,Math.PI*2);
        ctx.arc(e.x-e.face*4,egy-64,1.6,0,Math.PI*2); ctx.fill();
      }
    });
    /* Biscuit behind you: eye-shine + gold tag glint so he never vanishes */
    if(G.dog.state!=="hide"&&G.dog.floor===p.floor&&
       BS.isSegmentVisible(G.dog.floor,BS.groupAt(G.dog.floor,G.dog.x))&&
       !BS.inBeam(G.dog.floor,G.dog.x,BS.groundY(p.floor)-34)&&
       Math.abs(G.dog.x-p.x)<300){
      var dgy2=BS.groundY(p.floor), dhx=G.dog.x+G.dog.face*30;
      ctx.fillStyle="rgba(190,255,220,0.9)";
      ctx.beginPath(); ctx.arc(dhx,dgy2-38,2.1,0,Math.PI*2);
      ctx.arc(dhx-G.dog.face*7,dgy2-39,1.9,0,Math.PI*2); ctx.fill();
      var glint=0.45+0.55*Math.abs(Math.sin(t*2.7));
      ctx.fillStyle="rgba(255,210,74,"+glint+")";
      ctx.beginPath(); ctx.arc(G.dog.x+G.dog.face*20,dgy2-24,2.6,0,Math.PI*2); ctx.fill();
    }
  }
  /* axe wood chips + sparks, over the darkness so they pop */
  (G.fx||[]).forEach(function(f){
    if(!BS.isSegmentVisible(f.floor,BS.groupAt(f.floor,f.x))) return;
    var fa=1-f.t/f.dur;
    ctx.save(); ctx.translate(f.x,f.y); ctx.rotate(f.rot);
    if(f.kind==="spark"){ ctx.strokeStyle="rgba(255,214,90,"+fa+")"; ctx.lineWidth=2;
      ctx.beginPath(); ctx.moveTo(-6,0); ctx.lineTo(6,0); ctx.stroke(); }
    else{ ctx.fillStyle="rgba(196,138,74,"+fa+")"; ctx.fillRect(-4,-1.8,8,3.6);
      ctx.fillStyle="rgba(140,92,46,"+fa+")"; ctx.fillRect(-4,-1.8,3,3.6); }
    ctx.restore();
  });
  var spotted=G.enemies.some(function(e){return e.seesYou;});
  ctx.font="700 17px system-ui"; ctx.textAlign="center";
  if(spotted){ ctx.fillStyle="#ff5566"; ctx.fillText("👁️ SPOTTED!",pDrawX,pDrawY-112); }
  else if(BS.isSneaking()){ ctx.fillStyle="rgba(190,230,255,.95)";
    ctx.fillText("🤫 sneaking",pDrawX,pDrawY-112); }
  ctx.restore();

  /* rain streaks over everything */
  if(G.weather==="rain"){
    ctx.strokeStyle="rgba(170,210,255,.55)"; ctx.lineWidth=1.6; ctx.beginPath();
    for(var ri2=0;ri2<70;ri2++){
      var rx3=((ri2*137+t*420)%(W+60))-30, ry3=((ri2*89+t*640)%(H+40))-20;
      ctx.moveTo(rx3,ry3); ctx.lineTo(rx3-5,ry3+16);
    }
    ctx.stroke();
  }
  /* hurt vignette */
  if(p.hp<30){
    var vg=ctx.createRadialGradient(W/2,H/2,H*0.32,W/2,H/2,H*0.75);
    vg.addColorStop(0,"rgba(180,0,20,0)"); vg.addColorStop(1,"rgba(180,0,20,"+(0.4+0.2*Math.sin(t*5))+")");
    ctx.fillStyle=vg; ctx.fillRect(0,0,W,H);
  }
};

