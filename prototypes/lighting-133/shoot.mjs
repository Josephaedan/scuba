import {chromium} from "@playwright/test";import {mkdirSync} from "node:fs";
import V from "./variants.mjs";
import {testPort} from "../../scripts/test-port.mjs";
const S={
 thistle:["ss-thistlegorm",{near:[[17,-19,-46],[3,-20,-38]],mid:[[21,-15,-56],[4,-19,-36]],far:[[27,-16,-62],[2,-19,-38]]}],
 layne:["james-eagan-layne",{near:[[47,-14,-38],[34,-16,-32]],mid:[[52,-14,-48],[30,-16,-28]],far:[[56,-15,-56],[32,-15,-30]]}],
 liberty:["usat-liberty",{near:[[25,-13,10],[8,-15,8]],mid:[[27,-11,14],[8,-15,0]],far:[[34,-11,14],[8,-14,2]]}],
 rock:["richelieu-rock",{near:[[-1,-21,3],[-5,-18,-9]],mid:[[4,-20,14],[0,-15,-20]],far:[[6,-19,20],[0,-14,-20]]}],
};
const [sites,vars,views,extra=""]=process.argv.slice(2);
const out="test-output/light/out";mkdirSync(out,{recursive:true});
const b=await chromium.launch({channel:"chrome",headless:true,args:["--enable-unsafe-webgpu","--force-high-performance-gpu"]});
for(const s of sites.split(","))for(const v of vars.split(",")){
 const p=await b.newPage({viewport:{width:1280,height:720}});
 p.on("console",m=>{if(m.type()=="error")console.log(s,v,m.text())});p.on("pageerror",e=>console.log(s,v,e.message));
 const [id,cams]=S[s];
 await p.exposeFunction("__noop",()=>{});
 const url=`http://127.0.0.1:${testPort}/dive.html?site=${id}&view=first&hud=0&torch=0&current=off&quality=full&loading=off&dive=1&t=20${extra}`;
 await p.route("**/*.js",async r=>{const x=await r.fetch();let t=await x.text();await r.fulfill({response:x,body:t})});
 // patch in the page: the variant functions are passed as text
 const src=(await import("node:fs")).readFileSync(new URL("./variants.mjs",import.meta.url),"utf8").replace("export default","const V=");
 await p.addInitScript(`(()=>{${src};const f=V[${JSON.stringify(v)}];const o=GPUDevice.prototype.createShaderModule;window.__hit={};GPUDevice.prototype.createShaderModule=function(d){let c=f(d.code);if(/diver/i.test(d.label||"")){const k=c.indexOf("@fragment"),b=c.indexOf("{",k)+1;c=c.slice(0,b)+"if(g.cam.w>-1.){discard;}"+c.slice(b);}if(c!==d.code)window.__hit[d.label]=1;return o.call(this,{...d,code:c})}})()`);
 await p.goto(url);await p.waitForFunction(()=>window.__ready===1,null,{timeout:120000});
 if(v!="now")console.log(s,v,Object.keys(await p.evaluate(()=>window.__hit)).join());
 for(const view of views.split(",")){const [e,t]=cams[view];
  await p.evaluate(async([e,t])=>{const d=t.map((x,i)=>x-e[i]);const yaw=Math.atan2(d[0],-d[2]),pit=Math.asin(d[1]/Math.hypot(...d));
   const end=performance.now()+500;while(performance.now()<end){window.__cam.p=[...e];window.__cam.v=[0,0,0];window.__s.v=[0,0,0];window.__cam.yaw=window.__s.yaw=yaw;window.__cam.pit=window.__s.pit=pit;await new Promise(requestAnimationFrame);}},[e,t]);
  await p.screenshot({path:`${out}/${s}-${view}-${v}.png`});}
 await p.close();}
await b.close();
