const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});const p=await b.newPage({viewport:{width:1024,height:1024}});
await p.goto('http://localhost:8765/dart.html');await p.waitForFunction(()=>window.ready,{timeout:60000});
const P=[{fov:12,D:25,yaw:42,pitch:-18,x:0,y:0,depth:-0.07},{fov:12,D:25,yaw:48,pitch:-12,x:0,y:0,depth:-0.07}];
for(let i=0;i<P.length;i++) for(const md of ['tone','cls']){ await p.evaluate(v=>shot(v),Object.assign({},P[i],{mode:md})); await p.screenshot({path:'dart'+i+'_'+md+'.png',omitBackground:true}); }
await b.close();})();
