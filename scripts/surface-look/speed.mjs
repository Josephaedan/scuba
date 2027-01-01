import { chromium } from "@playwright/test";import { resolve } from "node:path";import { countFrames } from "../frame-rate.mjs";import { startDistServer } from "../serve-dist.mjs";
const srv=await startDistServer(resolve("dist"),0);
const browser=await chromium.launch({channel:"chrome",headless:true,args:["--enable-unsafe-webgpu","--force-high-performance-gpu","--disable-frame-rate-limit","--disable-gpu-vsync"]});
const sites={"fujikawa-maru":[[20.735,-18.523,22.449,-1.918,-0.119],[35.673,-16.616,17.046,-1.918,-0.119]],"richelieu-rock":[[-15.506,-14.248,-7.739,0.532,-0.151],[-21.02,-12.594,1.634,0.532,-0.151]]};
for(const [site,views] of Object.entries(sites))for(const look of ["now","new","new","now"]){
 const c=await browser.newContext({viewport:{width:2560,height:1440}});const p=await c.newPage();let n="";p.on("console",m=>{if(/^stands/.test(m.text()))n=m.text()});
 const t=Date.now();await p.goto(`${srv.url}/dive.html?site=${site}&quality=full&loading=off&cam=${views[0]}${look==="new"?"&look=natural&growth=photo":""}`);
 await p.waitForFunction(()=>window.__ready===1,null,{timeout:60000});const load=(Date.now()-t)/1000;const f=[];
 for(const view of views)f.push((await countFrames(p,{warmup:1200,total:3700,view})).fps.toFixed(0));
 console.log(site,look,"load",load.toFixed(2)+"s","fps near/far",f.join(" / "),n);await c.close();}
await browser.close();srv.close();
