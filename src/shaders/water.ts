// What a site changes in the shared shader text. See shaderEdits in src/render/gpu.ts.
import { SNOW_COUNT } from "./snow";

/** The water's deep, level, overhead and sunward colours, as common.ts writes them, and their blue forms. */
const BLUE: [string, string][] = [
  ["vec3f(.0015,.020,.027)", "vec3f(.002,.026,.066)"],
  ["vec3f(.005,.070,.086)", "vec3f(.008,.090,.215)"],
  ["vec3f(.050,.310,.315)", "vec3f(.085,.350,.610)"],
  ["vec3f(.12,.30,.25)", "vec3f(.20,.36,.42)"],
];

/** Bright clear tropical turquoise water (Great Barrier Reef), lighter cyan overhead toward the surface. */
const TURQUOISE: [string, string][] = [
  ["vec3f(.0015,.020,.027)", "vec3f(.004,.075,.120)"],
  ["vec3f(.005,.070,.086)", "vec3f(.004,.215,.315)"],
  ["vec3f(.050,.310,.315)", "vec3f(.022,.530,.690)"],
  ["vec3f(.12,.30,.25)", "vec3f(.16,.54,.60)"],
];

/** Clear cyan eastern Mediterranean water over pale sand, sampled from photos of the MS Zenobia. */
const LEVANT: [string, string][] = [
  ["vec3f(.0015,.020,.027)", "vec3f(.002,.032,.115)"],
  ["vec3f(.005,.070,.086)", "vec3f(.002,.120,.315)"],
  ["vec3f(.050,.310,.315)", "vec3f(.018,.480,.770)"],
  ["vec3f(.12,.30,.25)", "vec3f(.18,.52,.66)"],
  ["exp(g.cam.y*.022)", "exp(g.cam.y*.008)"],
  ["const KD=vec3f(.068,.031,.036);", "const KD=vec3f(.115,.019,.030);"],
  // Its photos show no beams to speak of, and looking down from the sun they would fan out strongly.
  ["*s*.060*", "*s*.024*"],
  // Pale sand, not the dark grit of the other wrecks' seabed.
  [
    "var sc=vec3f(.34,.31,.27)*grain*",
    "var sc=vec3f(.92,.86,.70)*(.55+.45*grain)*",
  ],
];

/** Bright coastal California teal kelp-forest water so dark olive-brown kelp columns silhouette crisply against it. */
const KELP: [string, string][] = [
  ["vec3f(.0015,.020,.027)", "vec3f(.004,.045,.050)"],
  ["vec3f(.005,.070,.086)", "vec3f(.018,.150,.155)"],
  ["vec3f(.050,.310,.315)", "vec3f(.095,.460,.450)"],
  ["vec3f(.12,.30,.25)", "vec3f(.24,.46,.42)"],
  ["const KD=vec3f(.068,.031,.036);", "const KD=vec3f(.085,.036,.038);"],
];

/**
 * Canopy light filtering for kelp forest sites: breaks surface light into bright sunlit openings and darker
 * patches under the floating canopy, turning shafts and caustics golden-emerald.
 */
const CANOPY: [string, string][] = [
  [
    "fn sunCaus(p:vec3f)->f32{let q=p.xz-g.sun.xz/max(g.sun.y,.12)*p.y;return mix(1.,.45+1.7*caustic(q,g.cam.w*.6),exp(p.y*.055)*g.ambCol.w);}",
    "fn canopyOpen(xz:vec2f)->f32{let s=xz+vec2f(sin(g.cam.w*.38+xz.y*.05),cos(g.cam.w*.34+xz.x*.05))*1.1;let p=vn(vec3f(s*.085,g.cam.w*.04))*.58+vn(vec3f(s*.21+11.,g.cam.w*.07))*.42;return mix(.12,1.0,smoothstep(.52,.78,p));}\nfn sunCaus(p:vec3f)->f32{let q=p.xz-g.sun.xz/max(g.sun.y,.12)*p.y;let gap=canopyOpen(q);return mix(1.,(.42+1.85*caustic(q,g.cam.w*.6))*gap,exp(p.y*.05)*g.ambCol.w);}",
  ],
  [
    "let m=vn(vec3f(q*.42,g.cam.w*.16))*vn(vec3f(q*1.05+5.,g.cam.w*.24));s+=smoothstep(.27,.55,m)*exp(-t*2.2/g.fwd.w)*exp(p.y*.045)*st;",
    "let m=vn(vec3f(q*.36,g.cam.w*.12))*vn(vec3f(q*.92+5.,g.cam.w*.18));let gap=canopyOpen(q);s+=smoothstep(.20,.50,m)*gap*gap*1.55*exp(-t*1.9/g.fwd.w)*exp(p.y*.035)*st;",
  ],
  [
    "c+=vec3f(.16,.50,.44)*g.rayCol.rgb*g.sunCol.w*exp(g.cam.y*.02)*s*.060*(.5+1.3*pow(max(dot(d,g.sun.xyz),0.),2.));",
    "c+=vec3f(.24,.50,.22)*g.rayCol.rgb*g.sunCol.w*exp(g.cam.y*.018)*s*.082*(.55+1.4*pow(max(dot(d,g.sun.xyz),0.),2.));",
  ],
  [
    "c=mix(c,mix(water(vec3f(d.x,-d.y,d.z))*1.4,sky+vec3f(1.,.95,.85)*g.sunCol.rgb*sg,win),T*vec3f(.75,.95,1.));}",
    "let co=canopyOpen(h.xz);c=mix(c,mix(water(vec3f(d.x,-d.y,d.z))*1.2,(sky*vec3f(.86,1.02,.76)+vec3f(1.,.96,.72)*g.sunCol.rgb*sg)*mix(.28,1.05,co),win),T*vec3f(.75,.95,1.));}",
  ],
];

/** Softer Maltese Mediterranean water sampled from natural-light MV Um El Faroud photos (grey-blue to soft teal). */
const MALTA: [string, string][] = [
  ["vec3f(.0015,.020,.027)", "vec3f(.010,.034,.048)"],
  ["vec3f(.005,.070,.086)", "vec3f(.028,.112,.152)"],
  ["vec3f(.050,.310,.315)", "vec3f(.145,.375,.455)"],
  ["vec3f(.12,.30,.25)", "vec3f(.21,.39,.40)"],
  ["const KD=vec3f(.068,.031,.036);", "const KD=vec3f(.058,.029,.036);"],
];

/** Pale milky-green English Channel water sampled from natural-light SS James Eagan Layne photos. */
const CHANNEL: [string, string][] = [
  ["vec3f(.0015,.020,.027)", "vec3f(.030,.076,.050)"],
  ["vec3f(.005,.070,.086)", "vec3f(.092,.215,.138)"],
  ["vec3f(.050,.310,.315)", "vec3f(.265,.545,.365)"],
  ["vec3f(.12,.30,.25)", "vec3f(.30,.48,.34)"],
  ["exp(g.cam.y*.022)", "exp(g.cam.y*.009)"],
  ["const KD=vec3f(.068,.031,.036);", "const KD=vec3f(.052,.024,.034);"],
];

/** Deep clear Mediterranean blue, for a wreck 35 to 50 m down: more of the daylight gets to the bottom. */
const AZURE: [string, string][] = [
  ["vec3f(.0015,.020,.027)", "vec3f(.002,.020,.075)"],
  ["vec3f(.005,.070,.086)", "vec3f(.005,.058,.205)"],
  ["vec3f(.050,.310,.315)", "vec3f(.030,.200,.540)"],
  ["vec3f(.12,.30,.25)", "vec3f(.07,.20,.34)"],
  // Little of the sun gets down there as shafts: at full strength they lay a milky veil over the ship.
  ["s*.060*", "s*.018*"],
  ["exp(g.cam.y*.022)", "exp(g.cam.y*.007)"],
  ["const KD=vec3f(.068,.031,.036);", "const KD=vec3f(.019,.015,.017);"],
  // Daylight is all blue down there, which turns rust navy: nearer grey, so that the wreck keeps its red-brown.
  [
    "*.62*g.ambCol.rgb",
    "*.62*mix(g.ambCol.rgb,vec3f(dot(g.ambCol.rgb,vec3f(.4,.4,.2))),.65)*vec3f(.78,.68,.62)",
  ],
];

const AWAY = [".45,0.,0.", "0.,.45,0.", "0.,0.,.45"]
  .map((e) => `terrainDistance(p+vec3f(${e}))-terrainDistance(p-vec3f(${e}))`)
  .join(",");

/**
 * On a wreck site a school fish may not step into anything solid, however hard the others push, and one that
 * finds itself inside leaves the shortest way.
 */
const WRECK: [string, string][] = [
  // The torch's shadow ray must not stride over a plate: short steps, and enough of them to reach the lamp.
  // And a ray that goes into solid is stopped, or a plate far from the lit surface would only dim the light.
  ["if(s<=0.){return 0.;}t+=", "if(s<=0.||h<-.1){return 0.;}t+="],
  ["t+=max(h,L/f32(n)*.5);}", "t+=max(h,.4);}"],
  ["lampShadow(p+n*.25,8,.7)", "lampShadow(p+n*.25,28,.7)"],
  ["lampShadow(p,5,.6)", "lampShadow(p,16,.6)"],
  [
    "f.p=vec4f(p+nd*sp*dt,f.p.w)",
    `var np=p+nd*sp*dt;let d0=terrainDistance(p);if(d0<0.){np=p+normalize(vec3f(${AWAY})+vec3f(0.,1e-4,0.))*sp*dt;}else{let nh=terrainDistance(np);if(nh<.1&&nh<d0){np=p;}}f.p=vec4f(np,f.p.w)`,
  ],
];

/** Schools keep nearer the plating: a fish's own length is all the room it asks, not half a metre more. */
const CLOSE: [string, string][] = [
  ["let m=.55+f.p.w;if(h<m*2.2)", "let m=f.p.w;if(h<m*2.2)"],
];

/** Light from all round: warm from the sand below, a little blue from the water above. */
const SKY_TINT = /*wgsl*/ `fn skyTint(n:vec3f)->vec3f{return mix(vec3f(1.6,1.25,.90),vec3f(1.02,1.07,1.08),smoothstep(-.7,.75,n.y));}
`;

/**
 * Water as underwater photographs show it (the revised image formation model): what comes from a thing is lost by
 * its own rate, faster in red, while the haze in front of it grows by a gentler one. Both end at the water's own
 * colour some way past where the sight ends, so nothing is seen to stop there.
 */
const HAZE = /*wgsl*/ `fn fog(c:vec3f,p:vec3f)->vec3f{let v=p-g.cam.xyz;let d=length(v);let k=33./g.fwd.w;let e=smoothstep(.95,1.6,d/g.fwd.w);
 let T=exp(-vec3f(.090,.045,.045)*k*d)*(1.-e);let B=mix(1.-exp(-vec3f(.031,.036,.043)*k*d*(1.+.014*k*d)),vec3f(1.),e);
 return c*T+water(v/max(d,.001))*B;}`;

/** Two nets of caustics slid across one another: only where both are bright is there a thread of light. */
const NETS = /*wgsl*/ `fn sunCaus(p:vec3f)->f32{let q=p.xz-g.sun.xz/max(g.sun.y,.12)*p.y;let t=g.cam.w*.6;
 let a=caustic(q*1.15,t);let b=caustic(q.yx*.83+vec2f(3.7,1.9),t*.87+4.);
 return mix(1.,.55+1.15*(min(a,1.6)*.55+min(b,1.6)*.45+2.2*min(a*b,1.2)),exp(p.y*.045)*g.ambCol.w);}`;

/** Fine dust close by and a few soft flakes, after the snow and bubbles. See DUST in src/shaders/snow.ts. */
const MOTES = /*wgsl*/ `if(k>=${SNOW_COUNT}u){let j=k-${SNOW_COUNT}u;let h=vec3f(hash(vec3f(f,3.,1.)),hash(vec3f(f,1.,5.)),hash(vec3f(f,8.,2.)));let flake=j%23u==0u;let S=select(7.,11.,flake);
  let o=h*S+vec3f(sin(t*.4+f),-t*.03+.3*sin(t*.23+f*.7),cos(t*.31+f))*.25+cur.drift.xyz;w=g.cam.xyz+(fract((o-g.cam.xyz)/S)-.5)*S;
  let d=distance(w,g.cam.xyz);let e=fract(h.x*13.+h.y*7.);let r=select(.0009+.0022*e*e*e,.006+.011*e*e,flake);
  // never narrower than two pixels, and fainter for it instead: smaller ones would twinkle as the diver moves
  s=max(r,2.*d*length(g.up.xyz)/g.misc.w);let thin=r*r/(s*s);
  let sunward=pow(max(dot(normalize(w-g.cam.xyz),g.sun.xyz),0.),3.);let cn=cone(normalize(w-g.lamp.xyz))*g.misc.x;
  c=vec4f(vec3f(.62,.82,.86)*down(min(w.y,-1.))*(g.ambCol.rgb*.55+g.sunCol.rgb*(.35+1.6*sunward))+cn*1.5/(1.+.2*d*d),smoothstep(S*.5,S*.2,d)*smoothstep(.25,.9,d)*select(.55,.16,flake)*thin);}
 else if(k<2600u){`;

/**
 * On a reef, the sun's shadow for each pixel, from the distance field, in place of the softer one kept at each corner.
 * Not on a wreck: its field is coarser than its thin plates, which would come out in dark patches.
 */
const REEF_SHADOW: [string, string][] = [
  [
    "fn surfLit(",
    /*wgsl*/ `fn sunDetail(p:vec3f,n:vec3f,baked:f32,d:f32)->f32{
 if(d>28.||baked<.02||dot(n,g.sun.xyz)<-.1){return baked;}
 let o=p+n*.22;var sh=1.;var t=.12;
 for(var i=0;i<28;i++){if(t>=14.){break;}let h=terrainDistance(o+g.sun.xyz*t);sh=min(sh,7.*h/t+.34);if(sh<.03){sh=0.;break;}t+=clamp(h,.14,1.2);}
 return mix(min(baked,clamp(sh,0.,1.)*.92+.08*baked),baked,smoothstep(18.,28.,d));}
fn surfLit(`,
  ],
  [
    "surfLit(alb,i.p,n,i.l.x,i.l.y,cav,gloss)",
    "surfLit(alb,i.p,n,i.l.x,sunDetail(i.p,N,i.l.y,d),cav,gloss)",
  ],
];

/**
 * The light of a clear, sunlit dive: more light from all round and up off the sand, a stronger sun, less colour lost
 * with depth, and shadows that keep their detail. The shaders as written keep the prototype's darker light, which the
 * comparison with the original needs.
 */
const SUNLIT: [string, string][] = [
  [
    "((.24+.22*n.y)*ao*ao+.05)",
    "(((.30+.20*n.y)*ao+.10+.14*max(-n.y,0.))*1.9)*skyTint(n)",
  ],
  [
    "((.3+.2*n.y)*ao*ao+.07)",
    "(((.34+.18*n.y)*ao+.11+.12*max(-n.y,0.))*1.9)*skyTint(n)",
  ],
  ["(.22+.18*n.y)*g.ambCol.rgb", "(.42+.22*n.y)*g.ambCol.rgb"],
  ["2.1*nl*sh", "3.15*nl*sh"],
  ["1.75*nl*", "2.6*nl*"],
  ["exp(KD*min(y,0.))", "exp(KD*vec3f(.45,.6,.6)*min(y,0.))"],
  ["*s*.060*", "*s*.080*"],
  // Daylight that reads through metres of haze is too much for pale sand at arm's length: pale things close by get
  // less of it, as a camera set for them would show.
  [
    "let v=g.cam.xyz-p;let d=length(v);let V=v/max(d,.001);",
    "let v=g.cam.xyz-p;let d=length(v);let V=v/max(d,.001);c*=mix(1.-.73*smoothstep(.07,.26,dot(alb,vec3f(.25,.6,.15))),1.-.42*smoothstep(.07,.26,dot(alb,vec3f(.25,.6,.15))),smoothstep(1.5,9.,d));",
  ],
  // The holds stay darker than the hull outside, though more of the day gets down to them.
  [".95*cargoFill", ".38*cargoFill"],
  ["fn cone(", SKY_TINT + "fn cone("],
  [
    "fn fog(c:vec3f,p:vec3f)->vec3f{let v=p-g.cam.xyz;let d=length(v);let T=exp(-beam()*d);return c*T+water(v/max(d,.001))*(1.-T);}",
    HAZE,
  ],
  [
    "fn sunCaus(p:vec3f)->f32{let q=p.xz-g.sun.xz/max(g.sun.y,.12)*p.y;return mix(1.,.45+1.7*caustic(q,g.cam.w*.6),exp(p.y*.055)*g.ambCol.w);}",
    NETS,
  ],
  ["if(k<2600u){", MOTES],
  [
    "c.a*select(1.,-1.,k>=2600u)",
    `c.a*select(1.,-1.,k>=2600u&&k<${SNOW_COUNT}u)`,
  ],
];

export function siteEdits(
  water:
    | "green"
    | "blue"
    | "kelp"
    | "malta"
    | "channel"
    | "turquoise"
    | "azure"
    | "levant" = "green",
  wreck = false,
  canopy = false,
  close = false,
  sunlit = true,
): [string, string][] {
  return [
    ...(water === "blue"
      ? BLUE
      : water === "kelp"
        ? KELP
        : water === "malta"
          ? MALTA
          : water === "channel"
            ? CHANNEL
            : water === "turquoise"
              ? TURQUOISE
              : water === "azure"
                ? AZURE
                : []),
    ...(water === "levant" ? LEVANT : []),
    ...(canopy ? CANOPY : []),
    ...(wreck ? WRECK : []),
    ...(close ? CLOSE : []),
    ...(sunlit ? SUNLIT : []),
    ...(sunlit && !wreck ? REEF_SHADOW : []),
  ];
}
