const { chromium } = require('playwright');
const X=parseFloat(process.argv[2]||'0'), Y=parseFloat(process.argv[3]||'0.162');
(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});const p=await b.newPage({viewport:{width:1024,height:1024}});
await p.goto('http://localhost:8765/pose.html');await p.waitForFunction(()=>window.ready,{timeout:60000});
const B={fov:12,D:1.72,yaw:55,pitch:0,x:X,y:Y,depth:0.04};
for(const md of ['tone','cls','tex']){ await p.evaluate(v=>shot(v),Object.assign({},B,{mode:md})); await p.screenshot({path:'axe_final_'+md+'.png',omitBackground:true}); }
await p.evaluate(v=>shot(Object.assign({},v,{slab:true})),B); await p.screenshot({path:'axe_slab.png',omitBackground:true});
const F=[[0.40,0.60,25],[0.17,0.24,10],[0.05,0.07,3]];
for(let i=0;i<F.length;i++){ for(const md of ['tone','cls','tex']){ await p.evaluate(([v,f,md])=>shot(Object.assign({},v,{x:v.x+f[0],depth:v.depth+f[1],yaw:v.yaw+f[2],mode:md})),[B,F[i],md]); await p.screenshot({path:'axe_fly'+i+'_'+md+'.png',omitBackground:true}); } }
await b.close();})();
