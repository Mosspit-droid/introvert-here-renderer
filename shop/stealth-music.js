// Hoodini's music, written in code and played by the browser, in the old handheld style (Barry, 3 Dec: "I want to hear it
// before it gets attached"). So this file is NOT wired into the game yet: it only serves a listening page, ?music=1 on the preview.
// A tune is bars of 16 steps. Each track is one string per bar: a note name (A4, C#5, Bb3), "-" for silence, "." to hold the last note.
// ch is the chord for the bar (played softly on the given steps); drums: k kick, s rim click, h hat.
const AM = "A2 - - - E2 - - - A2 - - - C3 - E3 -", DM = "D2 - - - A2 - - - D2 - - - F2 - A2 -", FM = "F2 - - - C3 - - - F2 - - - A2 - C3 -", E7 = "E2 - - - B2 - - - E2 - - - G#2 - B2 -";
const oct = (n) => `${n}2 - ${n}3 - ${n}2 - ${n}3 - ${n}2 - ${n}3 - ${n}2 - ${n}3 -`;
export const TUNES = [
  { id: "tiptoe", name: "1. Tiptoe", about: "Sneaky and a bit daft, like creeping past someone in an old cartoon. Minor key, plucked bass, a melody that keeps looking over its shoulder.", bpm: 104, swing: .28, leadType: "square", leadVol: .045,
    lead: ["A4 - - C5 - - E5 - D#5 - E5 - - - - -", "C5 - - E5 - - A5 - G#5 - A5 - - - - -", "D5 - - F5 - - A5 - G#5 - A5 - F5 - D5 -", "E5 - - C5 - - A4 - - - - - E4 - G#4 -",
      "A4 - - C5 - - F5 - E5 - F5 - - - - -", "G#4 - - B4 - - E5 - D5 - B4 - G#4 - - -", "A4 - C5 - E5 - A5 - - - E5 - C5 - - -", "B4 - - - G#4 - - - E4 - - - - - - -"],
    bass: [AM, AM, DM, AM, FM, E7, AM, E7],
    drums: ["k - h - s - h - k - h - s - h h"] },
  { id: "tiptoe-shh", name: "2. Tiptoe with a shh now and then", about: "The same tune. Every fourth bar the music hushes itself with one long shhh.", bpm: 104, swing: .28, leadType: "square", leadVol: .045,
    lead: ["A4 - - C5 - - E5 - D#5 - E5 - - - - -", "C5 - - E5 - - A5 - G#5 - A5 - - - - -", "D5 - - F5 - - A5 - G#5 - A5 - F5 - D5 -", "E5 - - C5 - - A4 - - - - - E4 - G#4 -",
      "A4 - - C5 - - F5 - E5 - F5 - - - - -", "G#4 - - B4 - - E5 - D5 - B4 - G#4 - - -", "A4 - C5 - E5 - A5 - - - E5 - C5 - - -", "B4 - - - G#4 - - - E4 - - - - - - -"],
    bass: [AM, AM, DM, AM, FM, E7, AM, E7],
    drums: ["k - h - s - h - k - h - s - h h", "k - h - s - h - k - h - s - h h", "k - h - s - h - k - h - s - h h", "k - h - s - h - k - h - S - - -"] },
  { id: "tiptoe-sh", name: "3. Tiptoe with shh as the beat", about: "The same tune, but the drum clicks are replaced by short sh sounds, with the long shhh every fourth bar as well.", bpm: 104, swing: .28, leadType: "square", leadVol: .045,
    lead: ["A4 - - C5 - - E5 - D#5 - E5 - - - - -", "C5 - - E5 - - A5 - G#5 - A5 - - - - -", "D5 - - F5 - - A5 - G#5 - A5 - F5 - D5 -", "E5 - - C5 - - A4 - - - - - E4 - G#4 -",
      "A4 - - C5 - - F5 - E5 - F5 - - - - -", "G#4 - - B4 - - E5 - D5 - B4 - G#4 - - -", "A4 - C5 - E5 - A5 - - - E5 - C5 - - -", "B4 - - - G#4 - - - E4 - - - - - - -"],
    bass: [AM, AM, DM, AM, FM, E7, AM, E7],
    drums: ["k - h - x - h - k - h - x - h h", "k - h - x - h - k - h - x - h h", "k - h - x - h - k - h - x - h h", "k - h - x - h - k - h - S - - -"] },
  { id: "bouncy", hide: true, name: "Bouncy", about: "Bright and cheerful, a spring in the step. Major key, bouncing bass. Closer to a classic platform-game tune.", bpm: 126, swing: 0, leadType: "square", leadVol: .04,
    lead: ["E5 - G5 - C6 - G5 - E5 - G5 - - - - -", "C5 - E5 - A5 - E5 - C5 - E5 - - - - -", "A4 - C5 - F5 - A5 - G5 - F5 - E5 - D5 -", "D5 - - - G5 - - - B5 - A5 - G5 - - -",
      "E5 - G5 - C6 - - - D6 - C6 - G5 - - -", "C5 - E5 - A5 - - - B5 - A5 - E5 - - -", "F5 - A5 - C6 - A5 - F5 - - - A5 - - -", "G5 - - - D5 - - - G4 - B4 - D5 - G5 -"],
    bass: [oct("C"), oct("A"), oct("F"), oct("G"), oct("C"), oct("A"), oct("F"), oct("G")],
    drums: ["k - h - s - h - k - h k s - h -"] },
  { id: "lift", hide: true, name: "Lift music", about: "Gentle and lazy, like being on hold. The joke being that this is what calm sounds like to Hoodini. Soft lead, slow bass.", bpm: 96, swing: .12, leadType: "triangle", leadVol: .11,
    lead: ["A4 . . . C5 . . . A4 . F4 . - - - -", "Bb4 . . . D5 . . . Bb4 . G4 . - - - -", "E5 . . D5 . . C5 . . Bb4 . . G4 . . .", "A4 . . . . . . . - - - - C5 . A4 .",
      "C5 . . . F5 . . . E5 . C5 . - - - -", "D5 . . . G5 . . . F5 . D5 . - - - -", "E5 . . G5 . . Bb5 . . A5 . . G5 . E5 .", "F5 . . . . . . . - - - - - - - -"],
    bass: ["F2 - - - - - C3 - F2 - - - - - C3 -", "G2 - - - - - D3 - G2 - - - - - D3 -", "C2 - - - - - G2 - C2 - - - - - G2 -", "F2 - - - - - C3 - F2 - - - C3 - A2 -"],
    ch: [["A3", "C4", "E4"], ["Bb3", "D4", "F4"], ["Bb3", "E4", "G4"], ["A3", "C4", "E4"]], chSteps: [0, 3, 6, 10, 13],
    drums: ["k - - h - - s - k - h - - - s h"] },
];

// The player. Kept as one plain script so the same text can go into the game later.
export const MUSIC_JS = String.raw`
function HMusic(){var AC=null,out=null,tune=null,timer=0,step=0,nextT=0,noise=null,self=this;
 function f(n){var m=/^([A-G])([#b]?)(\d)$/.exec(n);if(!m)return 0;var s={C:0,D:2,E:4,F:5,G:7,A:9,B:11}[m[1]]+(m[2]==='#'?1:m[2]==='b'?-1:0);return 440*Math.pow(2,(s-9)/12+(+m[3]-4))}
 function osc(type,freq,t,d,vol,cut){var o=AC.createOscillator(),g=AC.createGain();o.type=type;o.frequency.value=freq;g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(vol,t+.006);g.gain.exponentialRampToValueAtTime(.0001,t+d);if(cut){var fl=AC.createBiquadFilter();fl.type='lowpass';fl.frequency.value=cut;o.connect(fl);fl.connect(g)}else o.connect(g);g.connect(out);o.start(t);o.stop(t+d+.03)}
 function hit(t,d,vol,type,freq){var s=AC.createBufferSource(),g=AC.createGain(),fl=AC.createBiquadFilter();s.buffer=noise;fl.type=type;fl.frequency.value=freq;g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0001,t+d);s.connect(fl);fl.connect(g);g.connect(out);s.start(t,Math.random()*.5,d+.02)}
 function shh(t,d,vol){var s=AC.createBufferSource(),g=AC.createGain(),bp=AC.createBiquadFilter(),hp=AC.createBiquadFilter();s.buffer=noise;bp.type='bandpass';bp.Q.value=1.4;bp.frequency.setValueAtTime(3400,t);bp.frequency.exponentialRampToValueAtTime(2300,t+d);hp.type='highpass';hp.frequency.value=1500;g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(vol,t+Math.min(.07,d*.3));g.gain.setValueAtTime(vol,t+d*.45);g.gain.exponentialRampToValueAtTime(.0001,t+d);s.connect(bp);bp.connect(hp);hp.connect(g);g.connect(out);s.start(t,Math.random()*.4,d+.03)}
 function kick(t){var o=AC.createOscillator(),g=AC.createGain();o.frequency.setValueAtTime(130,t);o.frequency.exponentialRampToValueAtTime(45,t+.11);g.gain.setValueAtTime(.16,t);g.gain.exponentialRampToValueAtTime(.0001,t+.14);o.connect(g);g.connect(out);o.start(t);o.stop(t+.17)}
 function bars(tr){return tr.map(function(b){return b.split(' ')})}
 function play(T,i,t,sd){var bar=Math.floor(i/16),st=i%16;
  ['lead','bass'].forEach(function(k){var B=T['_'+k];if(!B)return;var b=B[bar%B.length],n=b[st];if(!n||n==='-'||n==='.')return;var len=1;while(st+len<16&&b[st+len]==='.')len++;
   if(k==='lead')osc(T.leadType||'square',f(n),t,Math.max(.09,len*sd*.92),T.leadVol||.045,2600);else osc('triangle',f(n),t,Math.max(.2,len*sd*1.6),.13)});
  if(T.ch&&T.chSteps.indexOf(st)>=0)T.ch[bar%T.ch.length].forEach(function(n){osc('sine',f(n),t,sd*2.2,.028)});
  var d=T._drums[bar%T._drums.length][st];if(d==='k')kick(t);else if(d==='s')hit(t,.05,.05,'bandpass',1900);else if(d==='h')hit(t,.03,.022,'highpass',7000);else if(d==='S')shh(t,.62,.16);else if(d==='x')shh(t,.16,.11)}
 function tick(){if(!tune)return;var sd=60/tune.bpm/4;while(nextT<AC.currentTime+.14){play(tune,step,nextT+(step%2?sd*(tune.swing||0):0),sd);step=(step+1)%(tune._lead.length*16);nextT+=sd}}
 this.start=function(T){try{if(!AC){var A=window.AudioContext||window.webkitAudioContext;AC=new A();out=AC.createGain();out.gain.value=.9;out.connect(AC.destination);var n=AC.sampleRate,b=AC.createBuffer(1,n,n),a=b.getChannelData(0);for(var i=0;i<n;i++)a[i]=Math.random()*2-1;noise=b}if(AC.state==='suspended')AC.resume()}catch(e){return}
  self.stop();T._lead=bars(T.lead);T._bass=bars(T.bass);T._drums=bars(T.drums);tune=T;step=0;nextT=AC.currentTime+.08;timer=setInterval(tick,40);tick()};
 this.stop=function(){clearInterval(timer);timer=0;tune=null};this.shh=function(){try{self.start({id:'_',bpm:60,lead:['-'],bass:['-'],drums:['S - - - - - - - - - - - - - - -']});setTimeout(function(){self.stop()},900)}catch(e){}};this.playing=function(){return tune&&tune.id}}
`;

export function musicPage(page, hub) {
  const j = (v) => JSON.stringify(v).replace(/</g, "\\u003c");
  const cards = TUNES.filter((t) => !t.hide).map((t) => `<div class="mt-card"><h2>${t.name}</h2><p>${t.about}</p><button class="btn" type="button" data-t="${t.id}">Play</button></div>`).join("");
  const script = MUSIC_JS + `var M=new HMusic(),T=${j(TUNES)};document.getElementById('mtshh').addEventListener('click',function(){document.querySelectorAll('[data-t]').forEach(function(q){q.textContent='Play'});M.shh()});document.querySelectorAll('[data-t]').forEach(function(b){b.addEventListener('click',function(){var id=b.getAttribute('data-t'),on=M.playing()===id;M.stop();document.querySelectorAll('[data-t]').forEach(function(q){q.textContent='Play'});if(!on){M.start(T.filter(function(q){return q.id===id})[0]);b.textContent='Stop'}})});`;
  return page("Hoodini music test", `<style>.mt{max-width:640px;margin:0 auto;padding:18px 16px 40px}.mt h1{font-size:22px;margin:0 0 6px}.mt-card{border:2px solid #1b1b2a;border-radius:14px;padding:14px 16px;margin:14px 0;background:#fff;color:#1b1b2a}.mt-card h2,.mt-card p{color:#1b1b2a}.mt-card h2{font-size:17px;margin:0 0 4px}.mt-card p{margin:0 0 10px;font-size:14px}.mt .btn{min-width:110px}</style>
<div class="mt"><h1>Hoodini: music test</h1><p class="note">Tiptoe three ways. Each loops until you press Stop. None of this is in the game yet. Turn your sound on.</p><div class="mt-card"><h2>The shh on its own</h2><p>Made in code, so it is a hiss shaped to sound like a person, not a recording.</p><button class="btn" type="button" id="mtshh">Hear it</button></div>${cards}<p class="note"><a href="${hub.path}/stealth">Back to the game</a></p></div>`, { nav: "hub", script });
}
