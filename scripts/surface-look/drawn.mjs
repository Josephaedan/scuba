// PROTOTYPE (#144): what each view draws by kind and level, and how long a frame keeps the page's thread busy.
import { chromium } from "@playwright/test";import { resolve } from "node:path";import { startDistServer } from "../serve-dist.mjs";
const srv=await startDistServer(resolve("dist"),0);
const browser=await chromium.launch({channel:"chrome",headless:true,args:["--enable-unsafe-webgpu","--force-high-performance-gpu","--disable-frame-rate-limit","--disable-gpu-vsync"]});
const views={"fujikawa-maru":[35.673,-16.616,17.046,-1.918,-0.119],"richelieu-rock":[-21.02,-12.594,1.634,0.532,-0.151]};
for(const [site,v] of Object.entries(views))for(const look of process.argv[2]==="both"?["now","new"]:["new"]){
 const c=await browser.newContext({viewport:{width:2560,height:1440}});
 await c.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);window.__busy=[];window.requestAnimationFrame=(f)=>raf((t)=>{const a=performance.now();f(t);window.__busy.push(performance.now()-a)})});
 const p=await c.newPage();await p.goto(`${srv.url}/dive.html?site=${site}&quality=full&loading=off&cam=${v}${look==="new"?"&look=natural&growth=photo":""}`);
 await p.waitForFunction(()=>window.__ready===1,null,{timeout:60000});
 const o=await p.evaluate((v)=>new Promise(d=>{const a=performance.now();const t=()=>{window.__cam.p=v.slice(0,3);window.__cam.v=window.__s.v=[0,0,0];window.__cam.yaw=window.__s.yaw=v[3];window.__cam.pit=window.__s.pit=v[4];if(performance.now()-a<4000)requestAnimationFrame(t);else{const b=window.__busy.slice(-60).sort((x,y)=>x-y);d({busy:b[30],rows:window.__drawn()})}};t()}),v);
 const sum=(f)=>o.rows.filter(f).reduce((t,r)=>t+r.tris,0)/1e6,n=(l)=>o.rows.filter(r=>r.level===l).reduce((t,r)=>t+r.n,0);
 console.log(`\n${site} ${look}: page busy ${o.busy.toFixed(1)} ms a frame; levels 0-4: ${[0,1,2,3,4].map(l=>n(l)+" pieces "+sum(r=>r.level===l).toFixed(2)+"M").join(", ")}`);
 for(const r of o.rows.sort((a,b)=>b.tris-a.tris).slice(0,9))console.log("  ",r.id,"level",r.level,r.n,"x",r.each,"=",(r.tris/1e6).toFixed(2)+"M");await c.close();}
await browser.close();srv.close();
