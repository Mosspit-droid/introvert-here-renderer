// The .xsu range logo (Barry, 29 Nov): buff frame, the standard badge shape, and an upside-down folder tab hanging
// from the bottom-right corner, flush with the right edge, carrying ".xsu". Figure: hands clutching a phone at the
// chest (fig-xs.png, drawn from fig-xs.svg). Same measurements as build-all.js. Usage: node build-xsu.js <dir>
const fs=require('fs');const {chromium}=require('playwright');
const dir=process.argv[2]||__dirname;
const png=f=>'data:image/png;base64,'+fs.readFileSync(`${dir}/${f}.png`).toString('base64');
const font=f=>'data:font/ttf;base64,'+fs.readFileSync(f).toString('base64');
const BUFF='#E2C07C';
const STD={
 wide:{frame:[117,433,4266,634],ro:165,th:[86,86,86,86],ri:80,fig:[547,951,332],text:['NTROVERT HERE...',474,4155,615,891],tab:[959,150,140]},
 stacked:{frame:[1163,38,2176,1124],ro:60,th:[72,72,179,72],ri:34,fig:[186,911,1397],l1:['NTROVERT',1583,3196,213,415],l2:['HERE',1576,3171,508,910],tab:[803,138,128]},
};
// a rounded rectangle whose bottom-right corner is square (the tab joins there)
function rrSq(X,Y,W,H,R){return `M${X+R},${Y} H${X+W-R} A${R},${R} 0 0 1 ${X+W},${Y+R} V${Y+H} H${X+R} A${R},${R} 0 0 1 ${X},${Y+H-R} V${Y+R} A${R},${R} 0 0 1 ${X+R},${Y} Z`;}
function rr(X,Y,W,H,R){return `M${X+R},${Y} H${X+W-R} A${R},${R} 0 0 1 ${X+W},${Y+R} V${Y+H-R} A${R},${R} 0 0 1 ${X+W-R},${Y+H} H${X+R} A${R},${R} 0 0 1 ${X},${Y+H-R} V${Y+R} A${R},${R} 0 0 1 ${X+R},${Y} Z`;}
function logo(k){const s=STD[k],[x,y,w,h]=s.frame,[t,r,b,l]=s.th,[tw,th,fs]=s.tab,R=s.ro;
 const xr=x+w,yb=y+h,xl=xr-tw,sl=th*0.85,tr=Math.min(R,th*0.45);
 // upside-down folder tab: its sloped left edge lines up with the middle of the R in HERE (Barry, 29 Nov);: straight down the right edge, rounded bottom-right, sloped left side
 const tab=`M${xl},${yb-1} H${xr} V${yb+th-tr} A${tr},${tr} 0 0 1 ${xr-tr},${yb+th} H${xl+sl+tr*0.4} Q${xl+sl},${yb+th} ${xl+sl-tr*0.3},${yb+th-tr*0.35} L${xl},${yb-1} Z`;
 const frame=`<path fill="${BUFF}" fill-rule="evenodd" d="${rrSq(x,y,w,h,R)} ${rr(x+l,y+t,w-l-r,h-t-b,s.ri)}"/><path fill="${BUFF}" d="${tab}"/>`;
 const lines=k==='wide'?[s.text]:[s.l1,s.l2];
 return `<svg width="4500" height="1500" style="position:absolute;left:0;top:0">${frame}
 <text x="${(xl+sl/2+xr)/2}" y="${yb+th*0.58}" text-anchor="middle" dominant-baseline="central" font-family="X" font-weight="800" font-size="${fs}" fill="#18161a">.xsu</text></svg>
 <img class="fig" data-cx="${s.fig[2]}" data-legs="0.498" src="${png('fig-xs')}" style="position:absolute;top:${s.fig[0]}px;height:${s.fig[1]-s.fig[0]}px">
 ${lines.map(([txt,x,r,cap,capb])=>`<div class="t" data-x="${x}" data-r="${r}" data-cap="${cap}" data-capb="${capb}">${txt}</div>`).join('')}`;}
const css=`@font-face{font-family:Montserrat;src:url(${font(dir+'/montserrat-700.ttf')});font-weight:700}@font-face{font-family:X;src:url(${font('/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-ExtraBold.ttf')});font-weight:800}
*{margin:0;padding:0;box-sizing:border-box}html,body{width:4500px;height:1500px;background:transparent;overflow:hidden}.t{position:absolute;font-family:'Montserrat';font-weight:700;color:#fff;white-space:nowrap;line-height:1}`;
(async()=>{const b=await chromium.launch();
 for(const k of ['wide','stacked']){const p=await b.newPage({viewport:{width:4500,height:1500}});
  await p.setContent(`<!doctype html><html><head><style>${css}</style></head><body>${logo(k)}</body></html>`,{waitUntil:'load'});
  await p.evaluate(async()=>{await document.fonts.load("700 100px Montserrat");await document.fonts.load("800 100px X");await document.fonts.ready;
   document.querySelectorAll('img.fig').forEach(im=>{const w=im.getBoundingClientRect().width;im.style.left=(+im.dataset.cx-(+im.dataset.legs)*w)+'px';});
   const c=document.createElement('canvas').getContext('2d');
   document.querySelectorAll('.t').forEach(el=>{const x=+el.dataset.x,r=+el.dataset.r,cap=+el.dataset.cap,capb=+el.dataset.capb,txt=el.textContent;
    c.font='700 100px Montserrat';const hh=c.measureText('H').actualBoundingBoxAscent;const fs=(capb-cap)/hh*100;el.style.fontSize=fs+'px';c.font=`700 ${fs}px Montserrat`;
    const m=c.measureText(txt);const ink=m.actualBoundingBoxLeft+m.actualBoundingBoxRight;el.style.letterSpacing=((r-x)-ink)/(txt.length-1)+'px';el.style.left=(x+m.actualBoundingBoxLeft)+'px';
    const fa=m.fontBoundingBoxAscent,fd=m.fontBoundingBoxDescent;el.style.top=(cap-(fa-c.measureText('H').actualBoundingBoxAscent)-(fs-(fa+fd))/2)+'px';});});
  await p.screenshot({path:`${dir}/xsu-${k}.png`,omitBackground:true});await p.close();console.log('made xsu-'+k);}
 await b.close();})();
