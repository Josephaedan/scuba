// Labelled comparison sheets from test-output/light/out: rows are the ideas, columns the distances.
import {chromium} from "@playwright/test";import fs from "node:fs";
const names={now:"Now",a:"A · One fog",b:"B · Brighter fill",c:"C · Clear and sunlit",d:"D · Moody silhouette"};
const sites={thistle:"SS Thistlegorm",liberty:"USAT Liberty",layne:"SS James Eagan Layne",rock:"Richelieu Rock"};
const b=await chromium.launch({channel:"chrome"});
await Promise.all(Object.entries(sites).map(async([s,title])=>{const p=await b.newPage({viewport:{width:1500,height:400}});
 await p.setContent(`<body style="margin:0;background:#101418;color:#fff;font:600 17px system-ui"><div style="padding:10px 12px">${title}: near, middle and far</div>`+Object.entries(names).map(([v,n])=>`<div style="padding:6px 12px">${n}</div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px">`+["near","mid","far"].map(w=>`<img style="width:100%;display:block" src="data:image/png;base64,${fs.readFileSync(`test-output/light/out/${s}-${w}-${v}.png`,"base64")}">`).join("")+"</div>").join(""));
 await p.screenshot({path:`prototypes/lighting-133/${s}.jpg`,type:"jpeg",quality:86,fullPage:true});}));
await b.close();
