/* audio.js */
"use strict";
/* Tiny WebAudio bleeps + rain noise. Never crashes if audio is blocked. */
window.BS = window.BS || {};
BS.audio = (function(){
  var ctx=null, master=null, rainGain=null, muted=false;
  function ensure(){
    if(ctx) { if(ctx.state==="suspended") ctx.resume().catch(function(){}); return true; }
    try{
      var AC = window.AudioContext || window.webkitAudioContext;
      if(!AC) return false;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = muted?0:0.5; master.connect(ctx.destination);
      /* looping filtered noise for rain */
      var len = ctx.sampleRate*2, buf = ctx.createBuffer(1,len,ctx.sampleRate), d=buf.getChannelData(0);
      for(var i=0;i<len;i++) d[i]=Math.random()*2-1;
      var src=ctx.createBufferSource(); src.buffer=buf; src.loop=true;
      var filt=ctx.createBiquadFilter(); filt.type="lowpass"; filt.frequency.value=900;
      rainGain=ctx.createGain(); rainGain.gain.value=0;
      src.connect(filt); filt.connect(rainGain); rainGain.connect(master); src.start();
      return true;
    }catch(e){ ctx=null; return false; }
  }
  /* short filtered-noise burst: thumps, scratches, whooshes, rattles */
  function noise(dur,vol,freq,type,slideTo,delay){
    if(!ensure()) return;
    try{
      var t=ctx.currentTime+(delay||0), len=Math.max(1,Math.floor(ctx.sampleRate*dur));
      var buf=ctx.createBuffer(1,len,ctx.sampleRate), d=buf.getChannelData(0);
      for(var i=0;i<len;i++) d[i]=(Math.random()*2-1)*(1-i/len);
      var src=ctx.createBufferSource(); src.buffer=buf;
      var f=ctx.createBiquadFilter(); f.type=type||"lowpass"; f.frequency.setValueAtTime(freq||800,t);
      if(slideTo) f.frequency.exponentialRampToValueAtTime(slideTo,t+dur);
      var g=ctx.createGain(); g.gain.setValueAtTime(vol||0.15,t);
      g.gain.exponentialRampToValueAtTime(0.001,t+dur);
      src.connect(f); f.connect(g); g.connect(master); src.start(t);
    }catch(e){}
  }
  function tone(freq,dur,type,vol,slideTo,delay){
    if(delay){ setTimeout(function(){ tone(freq,dur,type,vol,slideTo); },delay*1000); return; }
    if(!ensure()) return;
    try{
      var o=ctx.createOscillator(), g=ctx.createGain(), t=ctx.currentTime;
      o.type=type||"sine"; o.frequency.setValueAtTime(freq,t);
      if(slideTo) o.frequency.exponentialRampToValueAtTime(slideTo,t+dur);
      g.gain.setValueAtTime(vol||0.18,t);
      g.gain.exponentialRampToValueAtTime(0.001,t+dur);
      o.connect(g); g.connect(master); o.start(t); o.stop(t+dur+0.02);
    }catch(e){}
  }
  return {
    unlock:function(){ ensure(); },
    setMuted:function(m){ muted=m; if(master) master.gain.value=m?0:0.5; },
    isMuted:function(){ return muted; },
    rain:function(on){ if(rainGain&&ctx){ try{ rainGain.gain.linearRampToValueAtTime(on?0.12:0, ctx.currentTime+1); }catch(e){} } },
    /* Biscuit: alert bark (sharper, doubled), growl, yip, bite snap */
    bark:function(){ tone(520,0.08,"square",0.13,260); noise(0.07,0.10,1400,"bandpass",700);
      tone(560,0.09,"square",0.13,280,0.14); noise(0.07,0.10,1500,"bandpass",750,0.14); },
    growl:function(){ tone(92,0.55,"sawtooth",0.075,74); tone(138,0.5,"triangle",0.05,104,0.05);
      noise(0.5,0.035,420,"lowpass",240); },
    yip:function(){ tone(920,0.09,"sine",0.11,1280); tone(1080,0.1,"sine",0.10,1420,0.12); },
    bite:function(){ noise(0.06,0.20,2600,"highpass"); tone(300,0.07,"square",0.10,150);
      tone(640,0.06,"square",0.08,340,0.05); },
    dogHurt:function(){ tone(1180,0.16,"sine",0.13,640); tone(980,0.2,"sine",0.10,520,0.15); },
    /* fighting: fist thump / weapon whoosh+crack / grunts / screech */
    hit:function(){ noise(0.11,0.30,420,"lowpass",140); tone(120,0.13,"triangle",0.26,55); },
    swing:function(weapon){
      if(weapon==="axe"){ noise(0.30,0.20,1500,"bandpass",320); noise(0.12,0.10,700,"lowpass",240,0.10); }
      else{ noise(0.16,0.13,2400,"bandpass",500);
        if(weapon&&weapon!=="fist") noise(0.07,0.24,1800,"bandpass",700,0.13); } },
    chop:function(){ /* axe whoosh -> thunk -> wood crack + chips */
      noise(0.16,0.16,1600,"bandpass",420);
      noise(0.13,0.34,380,"lowpass",130,0.13); tone(96,0.16,"triangle",0.30,52,0.13);
      noise(0.07,0.20,2900,"bandpass",1300,0.15); noise(0.05,0.10,4200,"highpass",2600,0.20); },
    grunt:function(){ tone(170,0.13,"sawtooth",0.09,110); noise(0.1,0.07,600,"lowpass",300); },
    robberYelp:function(){ tone(760,0.14,"square",0.08,980); tone(620,0.16,"square",0.07,420,0.13); },
    mutantScreech:function(){ tone(1500,0.34,"sawtooth",0.07,620); tone(1900,0.26,"square",0.035,900,0.04);
      noise(0.3,0.05,3200,"highpass",1600); },
    hurt:function(){ tone(220,0.18,"sawtooth",0.14,110); noise(0.12,0.14,500,"lowpass",200); },
    /* looting: pickup pop, zip, empty thud, lid creak */
    pickup:function(){ tone(660,0.08,"sine",0.14,880); tone(990,0.11,"sine",0.14,1320,0.07);
      noise(0.05,0.06,3000,"highpass"); },
    zip:function(){ noise(0.22,0.09,3800,"highpass",2400); },
    empty:function(){ noise(0.14,0.16,300,"lowpass",120); tone(96,0.16,"triangle",0.14,62); },
    lid:function(){ tone(140,0.3,"sawtooth",0.04,210); tone(210,0.24,"triangle",0.045,150,0.06);
      noise(0.18,0.04,900,"bandpass",500); },
    door:function(){ tone(180,0.16,"triangle",0.16,120); noise(0.08,0.08,700,"lowpass",300); },
    /* break-in: handle jiggle + frame rattle + scratching at the lock */
    rattle:function(){ for(var i=0;i<3;i++){ noise(0.045,0.13,2400,"bandpass",1500,i*0.09);
        tone(190+i*30,0.05,"triangle",0.07,130,i*0.09); }
      noise(0.3,0.05,5200,"highpass",3800,0.05); },
    scratch:function(){ noise(0.16,0.07,4600,"highpass",2600); noise(0.13,0.06,4000,"highpass",2200,0.2); },
    drink:function(){ tone(420,0.1,"sine",0.10,300); tone(380,0.1,"sine",0.10,270,0.16);
      tone(340,0.12,"sine",0.09,240,0.32); },
    /* bucket work: heave + handle creak, pouring stream + glugs, clunk */
    liftBucket:function(){ tone(150,0.22,"triangle",0.10,96); noise(0.18,0.05,900,"bandpass",520);
      tone(620,0.07,"sine",0.045,840,0.16); },
    pour:function(){ noise(0.85,0.13,2600,"bandpass",1500);
      noise(0.7,0.09,4200,"highpass",2800,0.08);
      [0.05,0.3,0.55].forEach(function(dl,i){ tone(300+i*70,0.12,"sine",0.07,190+i*40,dl); }); },
    placeBucket:function(){ noise(0.12,0.20,520,"lowpass",180); tone(130,0.14,"triangle",0.14,72);
      tone(740,0.06,"sine",0.04,980,0.05); },
    splash:function(){ noise(0.22,0.10,3200,"highpass",1900); tone(520,0.1,"sine",0.05,340); },
    snore:function(){ noise(0.5,0.045,320,"lowpass",170); tone(78,0.45,"sine",0.05,62); },
    birds:function(){ [0,0.22,0.5].forEach(function(dl,i){
      tone(2100+i*260,0.09,"sine",0.05,2700+i*200,dl);
      tone(2400+i*200,0.08,"sine",0.045,1900,dl+0.1); }); },
    wake:function(){ tone(523,0.16,"sine",0.11); tone(784,0.2,"sine",0.11,null,0.14); },
    creak:function(){ tone(96,0.42,"sawtooth",0.045,64); tone(150,0.34,"triangle",0.05,210);
      setTimeout(function(){tone(320,0.05,"square",0.05,180);},400); }, /* hinge creak + latch click */
    eat:function(){ noise(0.07,0.12,1600,"bandpass",800); tone(300,0.08,"sine",0.12,200);
      noise(0.07,0.11,1400,"bandpass",700,0.13); tone(340,0.08,"sine",0.12,220,0.13);
      noise(0.06,0.09,1200,"bandpass",650,0.27); },
    good:function(){ [523,659,784].forEach(function(f,i){ setTimeout(function(){tone(f,0.16,"sine",0.15);},i*110); }); },
    bad:function(){ tone(196,0.3,"sawtooth",0.12,147); },
    search:function(){ tone(500,0.06,"sine",0.06,700); noise(0.08,0.05,2000,"bandpass",1100); },
    rummage:function(){ /* soft scratching / shuffling inside a container */
      tone(140+Math.random()*120,0.09,"triangle",0.045,90);
      noise(0.09,0.055,1500+Math.random()*900,"bandpass",800);
      if(Math.random()<0.4) tone(700+Math.random()*500,0.05,"sine",0.03,500,0.06); /* tin clink */
      setTimeout(function(){ tone(220+Math.random()*160,0.07,"sine",0.035,140); },70); },
    step:function(){ tone(90+Math.random()*40,0.07,"triangle",0.045,60);
      noise(0.05,0.035,650,"lowpass",320); },
    stairStep:function(){ tone(120+Math.random()*50,0.09,"triangle",0.07,70);
      noise(0.07,0.06,900,"bandpass",420); },
    knock:function(){ /* knock-knock-knock on a flat door */
      [0,0.28,0.62].forEach(function(dl){
        noise(0.07,0.30,520,"lowpass",220,dl); tone(150,0.09,"triangle",0.22,92,dl); }); },
    wince:function(){ tone(340,0.14,"sine",0.10,220); noise(0.08,0.06,900,"bandpass",500); },
    wrap:function(){ noise(0.5,0.08,2600,"bandpass",1600);
      tone(520,0.1,"sine",0.07,700,0.35); },
    cough:function(){ noise(0.13,0.22,1100,"bandpass",600);
      noise(0.11,0.18,900,"bandpass",480,0.19); tone(210,0.1,"sawtooth",0.05,140); },
    pry:function(){ this.chop(); }, /* legacy name: chopping a padlocked door */
    ding:function(){ tone(880,0.5,"sine",0.16); tone(1318,0.65,"sine",0.10,null,0.06); },
    cheer:function(){ [523,659,784,1046].forEach(function(f,i){
        tone(f,0.34,"triangle",0.12,null,i*0.13); });
      noise(0.9,0.05,2400,"bandpass",1600,0.1); },
    valve:function(){ noise(1.1,0.14,900,"bandpass",420);
      [0.1,0.45,0.8].forEach(function(dl,i){ tone(240+i*60,0.16,"sine",0.07,150,dl); }); },
    harvest:function(){ noise(0.16,0.12,2000,"bandpass",900);
      tone(660,0.12,"sine",0.12,880,0.08); tone(880,0.16,"sine",0.12,1100,0.2); },
    click:function(on){ noise(0.035,0.22,3400,"highpass"); tone(on?1750:1150,0.045,"square",0.07,on?1300:850); },
    gasp:function(){ noise(0.16,0.13,1500,"bandpass",2400); tone(640,0.14,"sine",0.05,920); },
    footstep:function(pan,vol){ /* unseen feet in the dark, left or right */
      if(!ensure()) return;
      try{
        var t=ctx.currentTime, len=Math.floor(ctx.sampleRate*0.09);
        var buf=ctx.createBuffer(1,len,ctx.sampleRate), d=buf.getChannelData(0);
        for(var i=0;i<len;i++) d[i]=(Math.random()*2-1)*(1-i/len);
        var src=ctx.createBufferSource(); src.buffer=buf;
        var f=ctx.createBiquadFilter(); f.type="lowpass"; f.frequency.value=520;
        var g=ctx.createGain(); g.gain.setValueAtTime(vol||0.08,t);
        g.gain.exponentialRampToValueAtTime(0.001,t+0.09);
        src.connect(f); f.connect(g);
        if(ctx.createStereoPanner){ var pn=ctx.createStereoPanner();
          pn.pan.value=Math.max(-0.85,Math.min(0.85,pan||0)); g.connect(pn); pn.connect(master); }
        else g.connect(master);
        src.start(t);
      }catch(e){}
    },
    whimper:function(){ tone(880,0.32,"sine",0.10,520);
      setTimeout(function(){tone(760,0.4,"sine",0.09,430);},420); }
  };
})();

