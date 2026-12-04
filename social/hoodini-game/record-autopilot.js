const { chromium } = require('playwright'); const fs=require('fs');
(async()=>{
 const out=process.argv[2], lv=+process.argv[3], dur=+process.argv[4], tag=process.argv[5]||'a';
 const dir=`${out}/auto_${lv}_${tag}`; fs.rmSync(dir,{recursive:true,force:true}); fs.mkdirSync(dir,{recursive:true});
 const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1280,height:720}});
 const p=await ctx.newPage(); p.on('pageerror',e=>console.log('ERR',e.message));
 await p.addInitScript(()=>{window.__NOPAD=1}); await p.addInitScript(l=>{localStorage.setItem('ih_hoodini_level','5');localStorage.setItem('ih_hoodini_last',String(l));localStorage.setItem('ih_hoodini_mute','1')},lv);
 await p.goto('http://localhost:8787/uk/escape-room/stealth'); await p.waitForTimeout(700);
 await p.evaluate(()=>{const d=document.getElementById('dzis'); d&&d.click(); document.getElementById('pgplay').click()}); await p.waitForTimeout(900);
 const cdp=await ctx.newCDPSession(p); const frames=[];
 cdp.on('Page.screencastFrame',f=>{frames.push([f.metadata.timestamp,f.data]); cdp.send('Page.screencastFrameAck',{sessionId:f.sessionId}).catch(()=>{})});
 await cdp.send('Page.startScreencast',{format:'jpeg',quality:92,maxWidth:1280,maxHeight:720});
 await p.evaluate(()=>document.getElementById('pggo').click()); await p.waitForTimeout(400);
 // in-page autopilot: synthesises key events
 await p.evaluate(()=>{
   const kd=k=>dispatchEvent(new KeyboardEvent('keydown',{key:k})), ku=k=>dispatchEvent(new KeyboardEvent('keyup',{key:k}));
   kd('ArrowRight'); let jumpUntil=0, log=[];
   window.__ap=setInterval(()=>{const g=__G(); if(!g||!g.P) return; const P=g.P,M=g.L.map,now=performance.now();
     const row=Math.round(P.y), x=P.x; const ch=(xx,yy)=>(M[yy]||'')[Math.floor(xx)]||'.';
     let want=false;
     if(P.ground){
       for(let d=0.6; d<=2.2; d+=0.2){ if(ch(x+d,row+1)!=='#' && ch(x+d,row+1)!=='=' ) {want=true;break} }   // gap ahead
       for(let d=0.8; d<=2.6; d+=0.2){ const c=ch(x+d,row), c2=ch(x+d,row-1); if(/[A-Z]/.test(c)&&c!=='S'&&c!=='K'||/[A-Z]/.test(c2)&&c2!=='K') {want=true;break} } // person ahead
       for(let d=0.5; d<=1.6; d+=0.2){ for(let up=1;up<=3;up++){ if(ch(x+d,row-up)==='e'){want=true;break} } }  // keys overhead
     }
     if(want && now>jumpUntil){ kd(' '); jumpUntil=now+420; setTimeout(()=>ku(' '),300); }
   },40);
 });
 await p.waitForTimeout(dur*1000);
 await cdp.send('Page.stopScreencast');
 const st=await p.evaluate(()=>{const g=__G(); return {x:g.P.x,keys:g.S.keys,hits:g.S.hits,batt:g.S.batt,mode:g.S.mode}});
 frames.forEach(([t,d],i)=>fs.writeFileSync(`${dir}/${String(i).padStart(5,'0')}.jpg`,Buffer.from(d,'base64')));
 fs.writeFileSync(`${dir}/ts.json`,JSON.stringify(frames.map(f=>f[0])));
 console.log(lv,tag,frames.length,JSON.stringify(st));
 await b.close();})();
