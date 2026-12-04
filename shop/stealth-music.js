// Hoodini's music, written in code and played by the browser, in the old handheld style (Barry, 3 Dec: "I want to hear it
// before it gets attached"). So this file is NOT wired into the game yet: it only serves a listening page, ?music=1 on the preview.
// A tune is bars of 16 steps. Each track is one string per bar: a note name (A4, C#5, Bb3), "-" for silence, "." to hold the last note.
// ch is the chord for the bar (played softly on the given steps); drums: k kick, s rim click, h hat.
// Hoodini's theme is "Tiptoe" with one long shhh every fourth bar (Barry picked it, 3 Dec). Every level plays its own version of it.
const B = (root, third, fifth) => `${root}2 - - - ${fifth}2 - - - ${root}2 - - - ${third}3 - ${fifth}3 -`;                       // plucked bass
const pump = (n) => `${n}2 - ${n}3 - ${n}2 - ${n}3 - ${n}2 - ${n}3 - ${n}2 - ${n}3 -`, oom = (r, f) => `${r}2 - - - - - - - ${f}2 - - - - - - -`, bossa = (r, f) => `${r}2 - - - - - ${f} - ${r}2 - - - - - ${f} -`;
const MINOR = ["A4 - - C5 - - E5 - D#5 - E5 - - - - -", "C5 - - E5 - - A5 - G#5 - A5 - - - - -", "D5 - - F5 - - A5 - G#5 - A5 - F5 - D5 -", "E5 - - C5 - - A4 - - - - - E4 - G#4 -",
  "A4 - - C5 - - F5 - E5 - F5 - - - - -", "G#4 - - B4 - - E5 - D5 - B4 - G#4 - - -", "A4 - C5 - E5 - A5 - - - E5 - C5 - - -", "B4 - - - G#4 - - - E4 - - - - - - -"];
const MAJOR = MINOR.map((b) => b.replace(/C(\d)/g, "C#$1").replace(/F(\d)/g, "F#$1"));                                       // the same tune in a sunnier key
const smooth = (b) => { const t = b.split(" "); let on = false; return t.map((x, k) => { if (x !== "-") { on = true; return x; } return on && k < 14 ? "." : "-"; }).join(" "); };   // held notes, for the shop
const MIN_BASS = [B("A", "C", "E"), B("A", "C", "E"), "D2 - - - A2 - - - D2 - - - F2 - A2 -", B("A", "C", "E"), "F2 - - - C3 - - - F2 - - - A2 - C3 -", "E2 - - - B2 - - - E2 - - - G#2 - B2 -", B("A", "C", "E"), "E2 - - - B2 - - - E2 - - - G#2 - B2 -"];
const MAJ_BASS = [B("A", "C#", "E"), B("A", "C#", "E"), "D2 - - - A2 - - - D2 - - - F#2 - A2 -", B("A", "C#", "E"), "F#2 - - - C#3 - - - F#2 - - - A2 - C#3 -", "E2 - - - B2 - - - E2 - - - G#2 - B2 -", B("A", "C#", "E"), "E2 - - - B2 - - - E2 - - - G#2 - B2 -"];
const MAJ_CH = [["A3", "C#4", "E4"], ["A3", "C#4", "E4"], ["A3", "D4", "F#4"], ["A3", "C#4", "E4"], ["A3", "C#4", "F#4"], ["G#3", "B3", "E4"], ["A3", "C#4", "E4"], ["G#3", "B3", "E4"]];
const MIN_CH = [["A3", "C4", "E4"], ["A3", "C4", "E4"], ["A3", "D4", "F4"], ["A3", "C4", "E4"], ["A3", "C4", "F4"], ["G#3", "B3", "E4"], ["A3", "C4", "E4"], ["G#3", "B3", "E4"]];
const four = (a, last) => [a, a, a, last];                                                                                      // three bars of the beat, then the bar with the shhh in it
export const TUNES = [
  { id: "office", name: "Level 1: The Office", about: "Tiptoe as you chose it: sneaky, plucked bass, a long shhh every fourth bar.", bpm: 104, swing: .28, lead: MINOR, bass: MIN_BASS,
    drums: four("k - h - s - h - k - h - s - h h", "k - h - s - h - k - h - S - - -") },
  { id: "street", name: "Level 2: The High Street", about: "The same tune in a brighter key, a little quicker, with a busier beat.", bpm: 116, swing: .2, lead: MAJOR, bass: MAJ_BASS,
    drums: four("k - h h s - h - k - h h s - h h", "k - h h s - h - k - h - S - - -") },
  { id: "party", name: "Level 3: The House Party", about: "Back in the sneaky key, with a party beat thumping underneath as if through a wall.", bpm: 114, swing: 0, lead: MINOR, leadVol: .035, leadCut: 1500, kickVol: .26,
    bass: [pump("A"), pump("A"), pump("D"), pump("A"), pump("F"), pump("E"), pump("A"), pump("E")],
    drums: four("k - h - k - h - k - h - k - h h", "k - h - k - h - k - h - S - - -") },
  { id: "park", name: "Level 4: The Park", about: "Lighter and sunnier, played soft like a flute, with a brass band going oom-pah behind it.", bpm: 100, swing: .3, lead: MAJOR, leadType: "triangle", leadVol: .1,
    bass: [oom("A", "E"), oom("A", "E"), oom("D", "A"), oom("A", "E"), oom("F#", "C#"), oom("E", "B"), oom("A", "E"), oom("E", "B")], ch: MAJ_CH, chSteps: [4, 12], chType: "sawtooth", chVol: .022, chCut: 1300,
    drums: four("- - - - h - - - - - - - h - - -", "- - - - h - - - - - - - S - - -") },
  { id: "shop", name: "Level 5: The Supermarket", about: "The tune as bland shop music: slow, smooth and inoffensive. He still gets shushed.", bpm: 92, swing: .12, lead: MAJOR.map(smooth), leadType: "triangle", leadVol: .1,
    bass: [bossa("A", "E3"), bossa("A", "E3"), bossa("D", "A2"), bossa("A", "E3"), bossa("F#", "C#3"), bossa("E", "B2"), bossa("A", "E3"), bossa("E", "B2")], ch: MAJ_CH, chSteps: [0, 3, 6, 10, 13],
    drums: four("k - - h - - s - k - h - - - s h", "k - - h - - s - k - h - S - - -") },
  { id: "train", name: "Level 6: The Train Home", about: "The sneaky key again, at night, over a clickety-clack rhythm like wheels on the rails, with a chugging bass.", bpm: 112, swing: 0, lead: MINOR, leadVol: .042,
    bass: ["A", "A", "D", "A", "F", "E", "A", "E"].map((n) => `${n}2 - ${n}2 ${n}2 - - ${n}2 - ${n}2 - ${n}2 ${n}2 - - ${n}3 -`),
    drums: four("h h - k h h - s h h - k h h - s", "h h - k h h - s h h - k S - - -") },
  // Level 7 (4 Dec): Barry heard it on the listening page first and said yes.
  { id: "home", name: "Level 7: The Home Run", about: "The sneaky key, slowed right down for a quiet street at night: soft held notes, a slow two-note bass like footsteps, hardly any drums.", bpm: 84, swing: .22, lead: MINOR.map(smooth), leadType: "triangle", leadVol: .09,
    bass: [oom("A", "E"), oom("A", "E"), oom("D", "A"), oom("A", "E"), oom("F", "C"), oom("E", "B"), oom("A", "E"), oom("E", "B")], ch: MIN_CH, chSteps: [0], chVol: .02, chCut: 900,
    drums: four("- - - - - - - - h - - - - - - -", "- - - - - - - - h - - - S - - -") },
];

// The player. Kept as one plain script so the same text can go into the game later.
export const MUSIC_JS = String.raw`
function HMusic(){var AC=null,out=null,lp=null,tune=null,timer=0,step=0,nextT=0,noise=null,rate=1,self=this;
 function setup(){out=AC.createGain();out.gain.value=.9;lp=AC.createBiquadFilter();lp.type='lowpass';lp.frequency.value=18000;out.connect(lp);lp.connect(AC.destination);var n=AC.sampleRate,b=AC.createBuffer(1,n,n),a=b.getChannelData(0);for(var i=0;i<n;i++)a[i]=Math.random()*2-1;noise=b}
 function f(n){var m=/^([A-G])([#b]?)(\d)$/.exec(n);if(!m)return 0;var s={C:0,D:2,E:4,F:5,G:7,A:9,B:11}[m[1]]+(m[2]==='#'?1:m[2]==='b'?-1:0);return 440*Math.pow(2,(s-9)/12+(+m[3]-4))}
 function osc(type,freq,t,d,vol,cut){var o=AC.createOscillator(),g=AC.createGain();o.type=type;o.frequency.value=freq;g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(vol,t+.006);g.gain.exponentialRampToValueAtTime(.0001,t+d);if(cut){var fl=AC.createBiquadFilter();fl.type='lowpass';fl.frequency.value=cut;o.connect(fl);fl.connect(g)}else o.connect(g);g.connect(out);o.start(t);o.stop(t+d+.03)}
 function hit(t,d,vol,type,freq){var s=AC.createBufferSource(),g=AC.createGain(),fl=AC.createBiquadFilter();s.buffer=noise;fl.type=type;fl.frequency.value=freq;g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0001,t+d);s.connect(fl);fl.connect(g);g.connect(out);s.start(t,Math.random()*.5,d+.02)}
 function shh(t,d,vol){var s=AC.createBufferSource(),g=AC.createGain(),bp=AC.createBiquadFilter(),hp=AC.createBiquadFilter();s.buffer=noise;bp.type='bandpass';bp.Q.value=1.4;bp.frequency.setValueAtTime(3400,t);bp.frequency.exponentialRampToValueAtTime(2300,t+d);hp.type='highpass';hp.frequency.value=1500;g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(vol,t+Math.min(.07,d*.3));g.gain.setValueAtTime(vol,t+d*.45);g.gain.exponentialRampToValueAtTime(.0001,t+d);s.connect(bp);bp.connect(hp);hp.connect(g);g.connect(out);s.start(t,Math.random()*.4,d+.03)}
 function kick(t,v){var o=AC.createOscillator(),g=AC.createGain();o.frequency.setValueAtTime(130,t);o.frequency.exponentialRampToValueAtTime(45,t+.11);g.gain.setValueAtTime(v||.16,t);g.gain.exponentialRampToValueAtTime(.0001,t+.14);o.connect(g);g.connect(out);o.start(t);o.stop(t+.17)}
 function bars(tr){return tr.map(function(b){return b.split(' ')})}
 function play(T,i,t,sd){var bar=Math.floor(i/16),st=i%16;
  ['lead','bass'].forEach(function(k){var B=T['_'+k];if(!B)return;var b=B[bar%B.length],n=b[st];if(!n||n==='-'||n==='.')return;var len=1;while(st+len<16&&b[st+len]==='.')len++;
   if(k==='lead')osc(T.leadType||'square',f(n),t,Math.max(.09,len*sd*.92),T.leadVol||.045,T.leadCut||2600);else osc('triangle',f(n),t,Math.max(.2,len*sd*1.6),.13)});
  if(T.ch&&T.chSteps.indexOf(st)>=0)T.ch[bar%T.ch.length].forEach(function(n){osc(T.chType||'sine',f(n),t,sd*2.2,T.chVol||.028,T.chCut)});
  var d=T._drums[bar%T._drums.length][st];if(d==='k')kick(t,T.kickVol);else if(d==='s')hit(t,.05,.05,'bandpass',1900);else if(d==='h')hit(t,.03,.022,'highpass',7000);else if(d==='S')shh(t,.62,.16);else if(d==='x')shh(t,.16,.11)}
 function tick(){if(!tune)return;var sd=60/(tune.bpm*rate)/4;while(nextT<AC.currentTime+.14){play(tune,step,nextT+(step%2?sd*(tune.swing||0):0),sd);step=(step+1)%(tune._lead.length*16);nextT+=sd}}
 this.start=function(T,ac){try{if(!AC){if(ac)AC=ac;else{var A=window.AudioContext||window.webkitAudioContext;AC=new A()}setup()}if(AC.state==='suspended')AC.resume()}catch(e){return}
  self.stop();T._lead=bars(T.lead);T._bass=bars(T.bass);T._drums=bars(T.drums);tune=T;step=0;nextT=AC.currentTime+.08;timer=setInterval(tick,40);tick()};
 this.stop=function(){clearInterval(timer);timer=0;tune=null};this.muffle=function(on){if(lp)try{lp.frequency.setTargetAtTime(on?520:18000,AC.currentTime,.06)}catch(e){}};this.rate=function(r){rate=r||1};this.vol=function(v){if(out)try{out.gain.setTargetAtTime(v,AC.currentTime,.05)}catch(e){}};this.shh=function(){try{self.start({id:'_',bpm:60,lead:['-'],bass:['-'],drums:['S - - - - - - - - - - - - - - -']});setTimeout(function(){self.stop()},900)}catch(e){}};this.playing=function(){return tune&&tune.id}}
`;

// The sound effects (4 Dec). Made in code like the music: soft bells, thuds and swishes rather than beeps. HSfx(audio, name, step); step makes the key chime climb.
export const SFX = [
  ["jump", "Jump", "A soft whup."], ["land", "Landing", "A thud after a proper drop."], ["step", "Footstep", "Very quiet, while he is walking."], ["key", "Picking up a key", "A little chime. Collect a run of them and it climbs: press New a few times quickly."],
  ["power", "Good news", "Enough keys for the way out, the cat turning up, catching the bus."], ["hurt", "Spotted", "Somebody got him. An uh-oh."], ["boing", "Bounce", "Trampolines, beds, bouncy castles."], ["hood", "Hood up", "A swish of fabric."],
  ["quiet", "Quiet room", "The door shuts, he breathes out."], ["blip", "Somebody talking at him", "A murmur, different every time."], ["fall", "Falling off the bottom", "A whistle down and a bump."], ["win", "Level done", "A small fanfare."], ["lose", "Battery flat", "The sad trombone."], ["tea", "Sound switched back on", "Two notes."],
];
export const SFX_JS = String.raw`
function HSfx(AC,n,k){if(!AC)return;try{var D=AC.destination,t0=AC.currentTime+.005;
 if(!AC._hn){var N=AC.sampleRate,nb=AC.createBuffer(1,N,N),na=nb.getChannelData(0),ni;for(ni=0;ni<N;ni++)na[ni]=Math.random()*2-1;AC._hn=nb}
 function env(g,t,a,d,v){g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(v,t+a);g.gain.exponentialRampToValueAtTime(.0001,t+a+d)}
 function o(type,f0,f1,at,d,v,a,vib){var t=t0+at,os=AC.createOscillator(),g=AC.createGain();a=a||.006;os.type=type;os.frequency.setValueAtTime(f0,t);if(f1&&f1!==f0)os.frequency.exponentialRampToValueAtTime(f1,t+a+d);if(vib){var l=AC.createOscillator(),lg=AC.createGain();l.frequency.value=vib[0];lg.gain.value=vib[1];l.connect(lg);lg.connect(os.frequency);l.start(t);l.stop(t+a+d+.05)}env(g,t,a,d,v);os.connect(g);g.connect(D);os.start(t);os.stop(t+a+d+.05)}
 function bell(f,at,d,v){o('sine',f,f,at,d,v);o('sine',f*2,f*2,at,d*.55,v*.3);o('sine',f*3.01,f*3.01,at,d*.28,v*.12)}
 function nz(at,d,v,type,f0,f1,q,a){var t=t0+at,s=AC.createBufferSource(),fl=AC.createBiquadFilter(),g=AC.createGain();a=a||.005;s.buffer=AC._hn;fl.type=type;fl.Q.value=q||.7;fl.frequency.setValueAtTime(f0,t);if(f1&&f1!==f0)fl.frequency.exponentialRampToValueAtTime(f1,t+a+d);env(g,t,a,d,v);s.connect(fl);fl.connect(g);g.connect(D);s.start(t,Math.random()*.4,a+d+.05)}
 function horn(f0,f1,at,d,v,vib){var t=t0+at,os=AC.createOscillator(),g=AC.createGain(),fl=AC.createBiquadFilter();os.type='sawtooth';os.frequency.setValueAtTime(f0,t);if(f1!==f0)os.frequency.linearRampToValueAtTime(f1,t+d);if(vib){var l=AC.createOscillator(),lg=AC.createGain();l.frequency.value=5.5;lg.gain.value=vib;l.connect(lg);lg.connect(os.frequency);l.start(t);l.stop(t+d+.1)}fl.type='lowpass';fl.frequency.setValueAtTime(500,t);fl.frequency.linearRampToValueAtTime(1300,t+.05);fl.frequency.linearRampToValueAtTime(600,t+d);g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(v,t+.03);g.gain.setValueAtTime(v,t+d*.75);g.gain.linearRampToValueAtTime(.0001,t+d);os.connect(fl);fl.connect(g);g.connect(D);os.start(t);os.stop(t+d+.05)}
 if(n==='jump'){o('sine',290,580,0,.11,.15);o('triangle',290,580,0,.07,.035)}
 else if(n==='land'){o('sine',150,58,0,.1,.24);nz(0,.06,.1,'lowpass',520)}
 else if(n==='step')nz(0,.028,.07,'lowpass',1100);
 else if(n==='key'){var sc=[1047,1175,1319,1568,1760,2093,2349,2637],kf=sc[Math.max(0,Math.min(7,k||0))];bell(kf,0,.2,.065);bell(kf*1.5,.055,.26,.04)}
 else if(n==='tea'){bell(784,0,.25,.08);bell(1047,.1,.4,.08)}
 else if(n==='power'){[523,659,784,1047].forEach(function(f,i){bell(f,i*.075,.32,.075)});nz(.22,.3,.012,'highpass',6500)}
 else if(n==='hurt'){o('sine',115,52,0,.13,.22);o('triangle',415,392,.0,.12,.15);o('triangle',294,262,.16,.26,.16,.006,[7,7])}
 else if(n==='boing'){o('sine',165,470,0,.3,.2,.006,[24,38]);o('triangle',330,940,0,.1,.03)}
 else if(n==='hood'){nz(0,.17,.28,'bandpass',420,1500,1.1,.05);o('sine',170,140,.0,.1,.04)}
 else if(n==='quiet'){o('sine',100,62,0,.12,.2);nz(0,.04,.14,'lowpass',900);nz(.16,.75,.06,'bandpass',950,380,.8,.22);bell(220,.22,.95,.05);bell(277.2,.22,.95,.03);bell(330,.22,.95,.035)}
 else if(n==='blip'){var bf=200+Math.random()*90,bi;for(bi=0;bi<3;bi++){var f3=bf*(1+(Math.random()-.4)*.3);o('triangle',f3,f3*.9,bi*.075,.055,.05)}}
 else if(n==='win'){[523,659,784].forEach(function(f,i){bell(f,i*.11,.3,.085)});[659,784,1047].forEach(function(f){bell(f,.36,.85,.06)});nz(.36,.5,.014,'highpass',6500)}
 else if(n==='lose'){horn(311,311,0,.26,.09);horn(294,294,.3,.26,.09);horn(277,277,.6,.26,.09);horn(262,233,.9,.85,.1,5)}
 else if(n==='fall'){o('sine',760,150,0,.42,.11);o('sine',130,50,.44,.13,.24);nz(.44,.08,.12,'lowpass',500)}
 }catch(e){}}
`;
const OLD_SFX_JS = String.raw`
function OTone(AC,f0,f1,d,type,vol,at){var t=AC.currentTime+(at||0),o=AC.createOscillator(),g=AC.createGain();o.type=type||'square';o.frequency.setValueAtTime(f0,t);if(f1&&f1!==f0)o.frequency.exponentialRampToValueAtTime(f1,t+d);g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(vol||.12,t+.008);g.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(g);g.connect(AC.destination);o.start(t);o.stop(t+d+.03)}
function OHiss(AC,d,vol,freq,at){var t=AC.currentTime+(at||0),n=Math.floor(AC.sampleRate*d),b=AC.createBuffer(1,n,AC.sampleRate),a=b.getChannelData(0),i;for(i=0;i<n;i++)a[i]=(Math.random()*2-1)*(1-i/n);var src=AC.createBufferSource(),g=AC.createGain(),fl=AC.createBiquadFilter();fl.type='lowpass';fl.frequency.value=freq||900;src.buffer=b;g.gain.value=vol||.2;src.connect(fl);fl.connect(g);g.connect(AC.destination);src.start(t)}
function OSfx(AC,n){var tone=function(a,b,c,d,e,f){OTone(AC,a,b,c,d,e,f)},hiss=function(a,b,c,d){OHiss(AC,a,b,c,d)};
 if(n==='jump')tone(330,660,.13,'square',.09);
 else if(n==='land')hiss(.09,.22,500);
 else if(n==='step')hiss(.03,.05,1400);
 else if(n==='tea'){tone(880,880,.07,'square',.08);tone(1320,1320,.12,'square',.08,.07)}
 else if(n==='power'){[523,659,784,1047].forEach(function(f,i){tone(f,f,.1,'square',.09,i*.07)})}
 else if(n==='hurt'){tone(300,90,.28,'sawtooth',.14);hiss(.12,.2,700)}
 else if(n==='boing')tone(180,720,.22,'sine',.2);
 else if(n==='hood')hiss(.22,.12,420);
 else if(n==='quiet'){hiss(.05,.25,1800);hiss(.5,.1,260,.08);tone(196,147,.5,'sine',.1,.08)}
 else if(n==='key'){tone(1568,1568,.05,'square',.06);tone(2093,2093,.09,'square',.06,.05)}
 else if(n==='blip')tone(520,440,.06,'square',.04);
 else if(n==='win'){[523,659,784,659,784,1047].forEach(function(f,i){tone(f,f,i===5?.4:.12,'square',.1,i*.12)})}
 else if(n==='lose'){[440,370,311,233].forEach(function(f,i){tone(f,f*.97,i===3?.5:.2,'triangle',.16,i*.2)})}
 else if(n==='fall')tone(500,80,.4,'sine',.16)}
`;

export function musicPage(page, hub) {
  const j = (v) => JSON.stringify(v).replace(/</g, "\\u003c");
  const cards = TUNES.filter((t) => !t.hide).map((t) => `<div class="mt-card"><h2>${t.name}</h2><p>${t.about}</p><button class="btn" type="button" data-t="${t.id}">Play</button></div>`).join("");
  const fxRows = SFX.map((q) => `<div class="mt-fx"><div><b>${q[1]}</b><span>${q[2]}</span></div><button class="btn" type="button" data-o="${q[0]}">Now</button><button class="btn" type="button" data-n="${q[0]}">New</button></div>`).join("");
  const script = MUSIC_JS + SFX_JS + OLD_SFX_JS + `var FA=null,FK=0,FT=0;function fa(){if(!FA){var A=window.AudioContext||window.webkitAudioContext;FA=new A()}if(FA.state==='suspended')FA.resume();return FA}document.querySelectorAll('[data-o]').forEach(function(b){b.addEventListener('click',function(){OSfx(fa(),b.getAttribute('data-o'))})});document.querySelectorAll('[data-n]').forEach(function(b){b.addEventListener('click',function(){var n=b.getAttribute('data-n'),now=Date.now();if(n==='key'){FK=now-FT<900?FK+1:0;FT=now}HSfx(fa(),n,FK)})});var M=new HMusic(),T=${j(TUNES)};document.getElementById('mtshh').addEventListener('click',function(){document.querySelectorAll('[data-t]').forEach(function(q){q.textContent='Play'});M.shh()});document.querySelectorAll('[data-t]').forEach(function(b){b.addEventListener('click',function(){var id=b.getAttribute('data-t'),on=M.playing()===id;M.stop();document.querySelectorAll('[data-t]').forEach(function(q){q.textContent='Play'});if(!on){M.start(T.filter(function(q){return q.id===id})[0]);b.textContent='Stop'}})});`;
  return page("Hoodini music test", `<style>.mt{max-width:640px;margin:0 auto;padding:18px 16px 40px}.mt h1{font-size:22px;margin:0 0 6px}.mt-card{border:2px solid #1b1b2a;border-radius:14px;padding:14px 16px;margin:14px 0;background:#fff;color:#1b1b2a}.mt-card h2,.mt-card p{color:#1b1b2a}.mt-card h2{font-size:17px;margin:0 0 4px}.mt-card p{margin:0 0 10px;font-size:14px}.mt .btn{min-width:110px}.mt-fx{display:flex;align-items:center;gap:8px;padding:10px 0;border-top:1px solid #ddd}.mt-fx:first-of-type{border-top:0}.mt-fx div{flex:1;min-width:0}.mt-fx b{display:block;font-size:15px}.mt-fx span{display:block;font-size:13px;opacity:.8}.mt .mt-fx .btn{min-width:64px;padding-left:10px;padding-right:10px}</style>
<div class="mt"><h1>Hoodini: music test</h1><p class="note">Hoodini’s theme, one version for each level. Each loops until you press Stop. All seven are in the game. Turn your sound on.</p><div class="mt-card"><h2>The shh on its own</h2><p>Made in code, so it is a hiss shaped to sound like a person, not a recording.</p><button class="btn" type="button" id="mtshh">Hear it</button></div>${cards}<div class="mt-card" id="fx"><h2>Sound effects</h2><p>Now is what the game plays today. New is the replacement, which is not in the game yet. Tap both and tell me which ones to keep.</p>${fxRows}</div><p class="note"><a href="${hub.path}/stealth">Back to the game</a></p></div>`, { nav: "hub", script });
}
