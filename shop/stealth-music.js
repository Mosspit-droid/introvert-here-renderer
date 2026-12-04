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
  // Level 7 (4 Dec): written for Barry to hear first. Not attached to the game until he says so.
  { id: "home", name: "Level 7: The Home Run", about: "The sneaky key, slowed right down for a quiet street at night: soft held notes, a slow two-note bass like footsteps, hardly any drums. New, and not in the game yet.", bpm: 84, swing: .22, lead: MINOR.map(smooth), leadType: "triangle", leadVol: .09,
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

export function musicPage(page, hub) {
  const j = (v) => JSON.stringify(v).replace(/</g, "\\u003c");
  const cards = TUNES.filter((t) => !t.hide).map((t) => `<div class="mt-card"><h2>${t.name}</h2><p>${t.about}</p><button class="btn" type="button" data-t="${t.id}">Play</button></div>`).join("");
  const script = MUSIC_JS + `var M=new HMusic(),T=${j(TUNES)};document.getElementById('mtshh').addEventListener('click',function(){document.querySelectorAll('[data-t]').forEach(function(q){q.textContent='Play'});M.shh()});document.querySelectorAll('[data-t]').forEach(function(b){b.addEventListener('click',function(){var id=b.getAttribute('data-t'),on=M.playing()===id;M.stop();document.querySelectorAll('[data-t]').forEach(function(q){q.textContent='Play'});if(!on){M.start(T.filter(function(q){return q.id===id})[0]);b.textContent='Stop'}})});`;
  return page("Hoodini music test", `<style>.mt{max-width:640px;margin:0 auto;padding:18px 16px 40px}.mt h1{font-size:22px;margin:0 0 6px}.mt-card{border:2px solid #1b1b2a;border-radius:14px;padding:14px 16px;margin:14px 0;background:#fff;color:#1b1b2a}.mt-card h2,.mt-card p{color:#1b1b2a}.mt-card h2{font-size:17px;margin:0 0 4px}.mt-card p{margin:0 0 10px;font-size:14px}.mt .btn{min-width:110px}</style>
<div class="mt"><h1>Hoodini: music test</h1><p class="note">Hoodini’s theme, one version for each level. Each loops until you press Stop. Levels 1 to 6 are in the game. Level 7 is new and is not in the game yet. Turn your sound on.</p><div class="mt-card"><h2>The shh on its own</h2><p>Made in code, so it is a hiss shaped to sound like a person, not a recording.</p><button class="btn" type="button" id="mtshh">Hear it</button></div>${cards}<p class="note"><a href="${hub.path}/stealth">Back to the game</a></p></div>`, { nav: "hub", script });
}
