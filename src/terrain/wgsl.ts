// The terrain query on the GPU: WGSL for `terrainDistance(p)`, the counterpart of Field.distance. It is part of
// the query module: field.ts hands it the site's shapes and the block's limits, and only field.ts calls it.
//
// Inside the sampled block it reads the half-resolution distance texture, as the prototype did, so it agrees
// with the CPU only roughly there (README, "Terrain query"). Beyond the block it works out the same shapes as
// the CPU, including its value noise, so the two agree closely. The noise here is not COMMON's `vn`, which is a
// different hash: `terrainHash` rebuilds the CPU's table entries from the seed of the random stream.

import { moundWgsl } from "./mounds";

export interface TerrainShapes {
  sand: number;
  peaks: { px: number; pz: number; top: number; rt: number; rb: number }[];
  bay: { x: number; z: number; radius: number; rise: number };
  noiseSeed: number;
  moundsFrom: number;
  blend: number;
  fade: number;
  origin: number[];
  cell: number;
  low: number[];
  high: number[];
  /** A sloping floor: its height in WGSL, of `x` and `z`, and the factor that keeps a height a safe distance. */
  slope?: { floor: string; safe: number };
  /** The box around each wreck. Beyond the block, the distance to a wreck is the distance to its box. */
  ships?: { lo: number[]; hi: number[] }[];
  /** WGSL snippets from registered terrain pieces (empty for Richelieu Rock and USAT Liberty). */
  pieces?: {
    rock: string[];
    carve: string[];
    noiseScale: string[];
    floor: string[];
  };
  pieceBlend?: number;
  carveBlend?: number;
}

/* "load": the schooling compute shader, nearest texel at binding 3. It takes the origin and texel size from the
   schooling uniform `s.o`, so the division is done on the same values as before.
   "sample": lit shaders, linear filtering at bindings 8 and 9. */
function cached(t: TerrainShapes, lookup: "load" | "sample"): string {
  return lookup === "load"
    ? `@group(0)@binding(3) var sd:texture_3d<f32>;
fn terrainCached(p:vec3f)->f32{let q=vec3i((p-s.o.xyz)/s.o.w);let m=vec3i(textureDimensions(sd));return textureLoad(sd,clamp(q,vec3i(0),m-1),0).r;}`
    : `@group(0)@binding(8) var sdf:texture_3d<f32>;@group(0)@binding(9) var sm:sampler;
fn terrainCached(p:vec3f)->f32{return textureSampleLevel(sdf,sm,(p-vec3f(${t.origin}))/(vec3f(textureDimensions(sdf))*${t.cell}),0.).r;}`;
}

export function terrainWgsl(
  t: TerrainShapes,
  lookup: "load" | "sample",
): string {
  const peaks = t.peaks
    .map(
      (k) =>
        ` d=terrainPeak(d,p,vec2f(${k.px},${k.pz}),${k.top},${k.rt},${k.rb});`,
    )
    .join("\n");
  const ships = (t.ships ?? [])
    .map(
      (s) =>
        ` d=min(d,length(max(max(vec3f(${s.lo})-p,p-vec3f(${s.hi})),vec3f(0.))));`,
    )
    .join("\n");
  const pc = t.pieces;
  const pieceBlend = t.pieceBlend ?? 2.0;
  const carveBlend = t.carveBlend ?? 0.8;
  const pieceRocks = pc?.rock.length
    ? pc.rock
        .map((expr) => {
          return ` {let e=${expr};let h=clamp(.5+.5*(d-e)/${pieceBlend},0.,1.);d=d+(e-d)*h-${pieceBlend}*h*(1.-h);}`;
        })
        .join("\n")
    : "";
  const pieceNoise = pc?.noiseScale.length
    ? `let ns=${pc.noiseScale.reduce((acc, e) => `min(${acc},${e})`, "1.")};`
    : "let ns=1.;";
  const pieceCarves = pc?.carve.length
    ? pc.carve
        .map((expr) => {
          return ` {let c=-${expr};let h=clamp(.5+.5*(c-d)/${carveBlend},0.,1.);d=d+(c-d)*h+${carveBlend}*h*(1.-h);}`;
        })
        .join("\n")
    : "";
  const floorMods = pc?.floor.length
    ? pc.floor.map((expr) => ` fl=${expr};`).join("\n")
    : "";
  const floor = t.slope?.floor ?? `${t.sand}`,
    safe = t.slope ? `*${t.slope.safe}` : "";
  const floorBody = floorMods
    ? `{var fl=${floor}+${t.bay.rise}*(1.-smoothstep(0.,${t.bay.radius},length(vec2f(x-(${t.bay.x}),z-(${t.bay.z})))));\n${floorMods}\n return fl+.5*terrainNoise(vec3f(x*.07,3.,z*.07))+.15*terrainNoise(vec3f(x*.3,9.,z*.3))+terrainMound(x,z);}`
    : `{return ${floor}+${t.bay.rise}*(1.-smoothstep(0.,${t.bay.radius},length(vec2f(x-(${t.bay.x}),z-(${t.bay.z})))))+.5*terrainNoise(vec3f(x*.07,3.,z*.07))+.15*terrainNoise(vec3f(x*.3,9.,z*.3))+terrainMound(x,z);}`;
  const noiseApply = pc
    ? "{let r=ns*(2.6*n+1.25*m+.45*c+.35*sin(p.y*1.5+n*4.)+(1.9*max(0.,.2-abs(m+.1*c))/.2)*smoothstep(-.2,.5,n))*.65;d+=(r/(1.+abs(r)))*.9;}"
    : "d+=ns*(2.6*n+1.25*m+.45*c+.35*sin(p.y*1.5+n*4.)+(1.9*max(0.,.2-abs(m+.1*c))/.2)*smoothstep(-.2,.5,n));";
  // The compiler copies every call out in full, and terrainExact is most of a shader. So it is called from one
  // place in a loop, not from two: a shader compiles in half the time.
  return `
//terrain-query-begin
${cached(t, lookup)}
fn terrainHash(i:u32)->f32{let seed=${t.noiseSeed >>> 0}u+(i+1u)*0x6d2b79f5u;var v=(seed^(seed>>15u))*(1u|seed);v=(v+(v^(v>>7u))*(61u|v))^v;return f32(v^(v>>14u))/4294967296.;}
fn terrainH3(p:vec3i)->f32{return terrainHash(bitcast<u32>((p.x*374761)^(p.y*668265)^(p.z*127413))&4095u);}
fn terrainNoise(p:vec3f)->f32{let w=floor(p);let i=vec3i(w);var f=p-w;f=f*f*(3.-2.*f);
 return mix(mix(mix(terrainH3(i),terrainH3(i+vec3i(1,0,0)),f.x),mix(terrainH3(i+vec3i(0,1,0)),terrainH3(i+vec3i(1,1,0)),f.x),f.y),mix(mix(terrainH3(i+vec3i(0,0,1)),terrainH3(i+vec3i(1,0,1)),f.x),mix(terrainH3(i+vec3i(0,1,1)),terrainH3(i+vec3i(1,1,1)),f.x),f.y),f.z)*2.-1.;}
${moundWgsl(t.moundsFrom).trim()}
fn terrainFloor(x:f32,z:f32)->f32${floorBody}
fn terrainPeak(d:f32,p:vec3f,at:vec2f,top:f32,rt:f32,rb:f32)->f32{let f=clamp((top-p.y)/(top-(${t.sand})),0.,1.);let q=length(p.xz-at)-(rt+(rb-rt)*pow(max(f,1e-7),.8));let v=p.y-top;
 let e=min(max(q,v),0.)+length(vec2f(max(q+1.5,0.),max(v+1.5,0.)))-select(0.,1.5,q>-1.5||v>-1.5);let h=clamp(.5+.5*(d-e)/2.2,0.,1.);return d+(e-d)*h-2.2*h*(1.-h);}
fn terrainRock(p:vec3f)->f32{var d=1000.;
${peaks}
${pieceRocks}
 if(d<7.&&d>-7.){${pieceNoise}let n=terrainNoise(p*vec3f(.11,.13,.11));let m=terrainNoise(vec3f(p.x*.27+9.,p.y*.33,p.z*.27));let c=terrainNoise(vec3f(p.x*.7,p.y*.8+5.,p.z*.7));
  ${noiseApply}}
${pieceCarves}
${ships}
 return d;}
fn terrainExact(p:vec3f)->f32{let rock=terrainRock(p);let above=(p.y-terrainFloor(p.x,p.z))${safe};let h=clamp(.5+.5*(above-rock)/${t.blend},0.,1.);return above+(rock-above)*h-${t.blend}*h*(1.-h);}
fn terrainDistance(p:vec3f)->f32{let c=clamp(p,vec3f(${t.low}),vec3f(${t.high}));if(all(c==p)){return terrainCached(p);}
 let w=1.-length(p-c)/${t.fade}.;var d=0.;var at=p;
 for(var k=0;k<2;k++){let e=terrainExact(at);if(k==0){d=e;if(w<=0.){break;}at=c;}else{d+=(terrainCached(c)-e)*w;}}
 return d;}
//terrain-query-end
`;
}
