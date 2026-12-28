// Body patterns: the named, parameterised ways of painting a hide. Each has one definition of the traits it
// takes, and the WGSL it paints with. In scope: q.s along the body, q.y belly -1 to back 1, q.a the angle,
// q.p position; it sets the colour c, silver sil, gloss gl and relief h.
import { z } from "zod";
import { at, f, num, rgb, span, v2, v3 } from "./values";

const pattern = <
  N extends string,
  C extends z.ZodRawShape,
  S extends z.ZodRawShape,
>(
  name: N,
  colours: C,
  numbers: S,
) =>
  z.strictObject({
    name: z.literal(name),
    colours: z.strictObject(colours),
    ...numbers,
  });

const shaded = { back: rgb, flank: rgb, belly: rgb };

export const jack = pattern(
  "jack",
  { ...shaded, scutes: rgb },
  {
    silver: num,
    scute: span,
    speckles: z
      .strictObject({
        colour: rgb,
        density: num,
        radius: span,
        rarity: num,
        mottle: span,
        mottleScale: num,
      })
      .optional(),
    spot: z.strictObject({ colour: rgb, at, radius: span }).optional(),
  },
);
export const lined = pattern(
  "lined",
  { ...shaded, band: rgb, lines: rgb },
  { silver: num, bandHeight: num, upperLine: num, lowerLine: num },
);
export const chevrons = pattern(
  "chevrons",
  { ...shaded, bars: rgb },
  { silver: num, frequency: num, strength: num },
);
export const billfish = pattern(
  "billfish",
  { back: rgb, belly: rgb, stripe: rgb, bars: rgb },
  { silver: num, barFrequency: num, barStrength: num },
);
export const reefShark = pattern(
  "reef-shark",
  { back: rgb, belly: rgb, flash: rgb },
  { gillSlits: z.int().min(0).max(8), slitSpacing: num },
);
export const stripedSnapper = pattern(
  "striped-snapper",
  { ...shaded, stripe: rgb, lines: rgb },
  { silver: num, stripeHeight: num, stripeSlope: num, lineFrequency: num },
);
export const twinSpot = pattern(
  "twin-spot",
  { ...shaded, stripe: rgb, lowerLine: rgb, spots: rgb },
  { silver: num, spots: z.tuple([at, at]), spotRadius: span },
);
export const mottled = pattern(
  "mottled",
  { ...shaded, cheekLines: rgb },
  { silver: num, blotchShade: num },
);
export const spotted = pattern(
  "spotted",
  { ...shaded, rim: rgb, spots: rgb },
  { density: num, radius: num, variation: num },
);
export const demoiselle = pattern(
  "demoiselle",
  { ...shaded, sheen: rgb, spot: rgb, tail: rgb },
  { spot: at, spotRadius: span, tailStart: num },
);
const bar = z.strictObject({ at: num, halfWidth: num });
export const bars = pattern(
  "bars",
  { back: rgb, belly: rgb, edge: rgb, bar: rgb },
  { head: bar, middle: bar, tail: bar },
);
export const saddle = pattern(
  "saddle",
  { back: rgb, belly: rgb, saddle: rgb },
  { at, radius: span },
);
export const backStripe = pattern(
  "back-stripe",
  { back: rgb, belly: rgb, stripe: rgb },
  { stripeEdge: span },
);
export const zebra = pattern(
  "zebra",
  { pale: rgb, dark: rgb, core: rgb },
  { frequency: num },
);
export const banded = pattern(
  "banded",
  { ...shaded, band: rgb, rear: rgb, spot: rgb },
  { silver: num, eyeBand: bar, bodyBand: bar, spot: at },
);
export const rings = pattern(
  "rings",
  { back: rgb, belly: rgb, lines: rgb },
  { centre: at, frequency: num, eyeRing: z.strictObject({ at, radius: num }) },
);
export const imperator = pattern(
  "imperator",
  {
    ground: rgb,
    stripes: rgb,
    front: rgb,
    snout: rgb,
    cheek: rgb,
    mask: rgb,
    edges: rgb,
  },
  { stripeFrequency: num, maskAt: num, shoulderAt: num, shoulderLine: num },
);
const band = z.strictObject({ from: span, to: span });
export const idol = pattern(
  "idol",
  {
    front: rgb,
    rear: rgb,
    bands: rgb,
    lines: rgb,
    saddle: rgb,
    snout: rgb,
  },
  { frontBand: band, rearBand: band },
);
export const blotched = pattern(
  "blotched",
  { ...shaded, spots: rgb, mask: rgb, snout: rgb },
  {
    density: at,
    radius: num,
    variation: num,
    rarity: num,
  },
);
export const polka = pattern(
  "polka",
  { back: rgb, belly: rgb, spots: rgb },
  { density: at, radius: span },
);
export const eel = pattern(
  "eel",
  { back: rgb, belly: rgb, blotches: rgb, head: rgb },
  { grain: num, gillSpot: num },
);

/* ---- marks: one pattern made of layers, for any fish or creature ---- */
const part = <N extends string, S extends z.ZodRawShape>(type: N, shape: S) =>
  z.strictObject({ type: z.literal(type), colour: rgb, ...shape });
/** One marking, painted over those before it. s runs from snout (0) to tail base (1), y from belly (-1) to back (1). */
const mark = z.discriminatedUnion("type", [
  /** An upright band, `width` to each side of s = at. A slant leans its top towards the tail. */
  part("bar", {
    at: num,
    width: num,
    slant: num.optional(),
    soft: num.optional(),
  }),
  /** A lengthwise band at height y, from one s to another, `slope` rising towards the tail. */
  part("stripe", {
    y: num,
    width: num,
    from: num,
    to: num,
    slope: num.optional(),
    soft: num.optional(),
  }),
  /** A round spot at [s, y], with an optional ring around it. */
  part("spot", { at, radius: num, rim: rgb.optional() }),
  /** Scattered dots. `density` is dots along the body, `radius` part of the space between them. */
  part("dots", {
    density: num,
    radius: num,
    from: num.optional(),
    to: num.optional(),
    /** How close they are packed round the body against along it. Default 0.45. */
    around: num.positive().optional(),
  }),
  /** Fine parallel lines. `angle` 0 makes upright lines, 1.57 lengthwise ones. `warp` is how wavy they are. */
  part("lines", {
    frequency: num,
    angle: num,
    width: num,
    warp: num.optional(),
    /** How many waves the wavering makes to a body length. Default 14. */
    wave: num.optional(),
    /** How gradually the lines start and stop. Default 0.015. */
    soft: num.positive().optional(),
    from: num.optional(),
    to: num.optional(),
  }),
  /** A filled region between two positions and two heights. */
  part("area", {
    from: num,
    to: num,
    low: num,
    high: num,
    soft: num.optional(),
  }),
  /** Irregular blotches covering about `cover` of the body (0 to 1). */
  part("mottle", { scale: num, cover: num }),
  /** A darker or lighter edge to every scale. */
  part("net", { density: num, width: num }),
]);
export const marks = z.strictObject({
  name: z.literal("marks"),
  colours: z.strictObject(shaded),
  silver: num,
  gloss: num,
  /** Height of small bumps in the skin. */
  bumps: num.optional(),
  marks: z.array(mark).max(24),
});

function markCode(m: z.infer<typeof mark>): string {
  const col = v3(m.colour),
    put = (amount: string) => `c=mix(c,${col},${amount});`,
    between = (from?: number, to?: number, soft = 0.015) =>
      (from === undefined
        ? ""
        : `*ss_(${f(from - soft)},${f(from + soft)},q.s)`) +
      (to === undefined ? "" : `*ss_(${f(to + soft)},${f(to - soft)},q.s)`);
  switch (m.type) {
    case "bar":
      return put(
        `bar(q.s-${f(m.at)}-${f(m.slant ?? 0)}*q.y,${f(m.width)},${f(m.soft ?? 0.01)})`,
      );
    case "stripe":
      return put(
        `bar(q.y-${f(m.y)}-${f(m.slope ?? 0)}*(q.s-.5),${f(m.width)},${f(m.soft ?? 0.04)})${between(m.from, m.to)}`,
      );
    case "spot": {
      const d = `length(vec2f(q.s-${f(m.at[0])},(q.y-${f(m.at[1])})*.15))`;
      return (
        (m.rim
          ? `c=mix(c,${v3(m.rim)},1.-ss_(${f(m.radius * 1.3)},${f(m.radius * 1.5)},${d}));`
          : "") + put(`1.-ss_(${f(m.radius * 0.85)},${f(m.radius * 1.1)},${d})`)
      );
    }
    case "dots":
      return put(
        `(1.-ss_(${f(m.radius * 0.7)},${f(m.radius)},cell(vec2f(q.s*${f(m.density)},q.a*${f(m.density * (m.around ?? 0.45))})).x))${between(m.from, m.to)}`,
      );
    case "lines":
      return put(
        `ss_(${f(1 - m.width * 2 - 0.15)},${f(1 - m.width * 2 + 0.15)},sin((q.s*${f(Math.cos(m.angle))}+q.y*${f(0.16 * Math.sin(m.angle))})*${f(m.frequency)}+${f(m.warp ?? 1.2)}*vn(q.p*${f(m.wave ?? 14)})))${between(m.from, m.to, m.soft)}`,
      );
    case "area": {
      const soft = m.soft ?? 0.03;
      return put(
        `ss_(${f(m.from - soft)},${f(m.from + soft)},q.s+.012*vn(q.p*24.))*ss_(${f(m.to + soft)},${f(m.to - soft)},q.s)*ss_(${f(m.low - soft * 4)},${f(m.low + soft * 4)},q.y)*ss_(${f(m.high + soft * 4)},${f(m.high - soft * 4)},q.y)`,
      );
    }
    case "mottle":
      return put(
        `ss_(${f(1 - m.cover - 0.06)},${f(1 - m.cover + 0.06)},vn(q.p*${f(m.scale)})*.68+vn(q.p*${f(m.scale * 2.7)}+5.)*.32)`,
      );
    case "net":
      return `{let cl=cell(vec2f(q.s*${f(m.density)},q.a*${f(m.density * 0.45)})+2.);${put(`ss_(${f(0.62 - m.width)},${f(0.78 - m.width)},cl.x)`)}h+=.6*cl.x;}`;
  }
}

export type Pattern = z.infer<
  | typeof jack
  | typeof lined
  | typeof chevrons
  | typeof billfish
  | typeof reefShark
  | typeof stripedSnapper
  | typeof twinSpot
  | typeof mottled
  | typeof spotted
  | typeof demoiselle
  | typeof bars
  | typeof saddle
  | typeof backStripe
  | typeof zebra
  | typeof banded
  | typeof rings
  | typeof imperator
  | typeof idol
  | typeof blotched
  | typeof polka
  | typeof eel
  | typeof marks
>;

type Shaded = {
  back: [number, number, number];
  flank: [number, number, number];
  belly: [number, number, number];
};
const shade = (c: Shaded) =>
  `shade3(q.y,${v3(c.back)},${v3(c.flank)},${v3(c.belly)})`;

/** The WGSL that paints a hide with this pattern. */
export function skinCode(p: Pattern): string {
  switch (p.name) {
    case "jack": {
      const s = p.speckles,
        d = p.spot;
      return (
        `c=${shade(p.colours)};sil=${f(p.silver)}*ss_(.75,.05,q.y);gl=.8;
  let sc=bar(q.y-.02,.055,.02)*ss_(${f(p.scute[0])},${f(p.scute[1])},q.s);c=mix(c,${v3(p.colours.scutes)},sc*.7);h+=sc*.6*abs(sin(q.s*260.));` +
        (s
          ? `let f=cell(q.p.xy*${f(s.density)});c=mix(c,${v3(s.colour)},(1.-ss_(${f(s.radius[0])},${f(s.radius[1])},f.x))*step(${f(s.rarity)},f.y)*ss_(-.5,.2,q.y));c*=${f(s.mottle[0])}+${f(s.mottle[1])}*vn(q.p*${f(s.mottleScale)});`
          : "") +
        (d
          ? `c=mix(c,${v3(d.colour)},1.-ss_(${f(d.radius[0])},${f(d.radius[1])},distance(q.p.xy,${v2(d.at)})));`
          : "")
      );
    }
    case "lined":
      return `c=${shade(p.colours)};sil=${f(p.silver)}*ss_(.6,-.1,q.y);gl=.8;let y=q.y;c=mix(c,${v3(p.colours.band)},bar(y-${f(p.bandHeight)},.13,.04)*ss_(.1,.25,q.s));c=mix(c,${v3(p.colours.lines)},bar(y-${f(p.upperLine)},.055,.03)+bar(y-${f(p.lowerLine)},.05,.03));`;
    case "chevrons":
      return `c=${shade(p.colours)};sil=${f(p.silver)}*ss_(.7,0.,q.y);gl=.85;let w=q.s*${f(p.frequency)}+abs(q.y-.1)*1.1;c=mix(c,${v3(p.colours.bars)},ss_(.35,.62,sin(w*3.14159))*ss_(-.35,.1,q.y)*ss_(.22,.30,q.s)*${f(p.strength)});`;
    case "billfish": {
      const k = p.colours;
      return `let e=ss_(-.12,.16,q.y+.05*vn(q.p*30.)-.1*ss_(.7,1.,q.s));c=mix(${v3(k.belly)},${v3(k.back)},e);c=mix(c,${v3(k.stripe)},bar(q.y-.12,.10,.10)*.8);sil=${f(p.silver)}*(1.-e);gl=.9;c=mix(c,${v3(k.bars)},e*${f(p.barStrength)}*ss_(.45,.9,sin(q.s*${f(p.barFrequency)}+vn(q.p*20.)))*bar(q.y-.35,.35,.2)*ss_(.32,.4,q.s));h+=.5*vn(q.p*vec3f(60.,240.,240.));`;
    }
    case "reef-shark": {
      const k = p.colours;
      return `let w=q.y+.06*vn(q.p*24.)+.05*sin(q.s*9.);let e=ss_(-.42,-.20,w);let n=vn(q.p*9.)*.5+vn(q.p*30.)*.3+vn(q.p*110.)*.2;c=mix(${v3(k.belly)},${v3(k.back)}*(.62+.76*n),e);
  c=mix(c,${v3(k.flash)},.62*bar(q.y+.12+.35*(q.s-.62),.05,.05)*ss_(.42,.52,q.s)*ss_(.95,.8,q.s));gl=.34;h=.5*vn(q.p*420.);
  for(var i=0;i<${p.gillSlits};i++){let x=q.s-.222-${f(p.slitSpacing)}*f32(i)-.010*(q.y+.1)*(q.y+.1);let g=bar(x,.0017,.0012)*bar(q.y+.12,.27-.02*f32(i),.08);c*=1.-.80*g;h-=6.*g;}
  let mx=(q.s-.070)-.055*(1.-pow(abs(q.a-1.)*3.0,2.));let mo=bar(q.s-.105+.55*pow(1.-q.a,2.),.0035,.002)*ss_(.66,.70,q.a);c*=1.-.8*mo;h-=5.*mo;let no=1.-ss_(.006,.010,length(vec2f(q.s-.040,(q.a-.80)*.25)));c*=1.-.8*no;`;
    }
    case "striped-snapper":
      return `c=${shade(p.colours)};sil=${f(p.silver)}*ss_(.6,-.2,q.y);gl=.65;let st=bar(q.y-${f(p.stripeHeight)}+${f(p.stripeSlope)}*(q.s-.4),.085,.03)*ss_(.13,.2,q.s);c=mix(c,${v3(p.colours.stripe)},st);c=mix(c,${v3(p.colours.lines)},.55*ss_(.2,.7,sin(q.y*${f(p.lineFrequency)}+q.s*5.))*ss_(.25,.32,q.s));`;
    case "twin-spot":
      return `c=${shade(p.colours)};gl=.5;sil=${f(p.silver)};let w=bar(q.y-.02+.12*(q.s-.5),.13,.03);c=mix(c,${v3(p.colours.stripe)},w);c=mix(c,${v3(p.colours.lowerLine)},bar(q.y+.52,.07,.04)*.8);let d=min(distance(q.p.xy,${v2(p.spots[0])}),distance(q.p.xy,${v2(p.spots[1])}));c=mix(c,${v3(p.colours.spots)},1.-ss_(${f(p.spotRadius[0])},${f(p.spotRadius[1])},d));`;
    case "mottled":
      return `c=${shade(p.colours)};sil=${f(p.silver)};gl=.5;let n=ss_(.52,.68,vn(q.p*vec3f(15.,13.,1.)+3.));c=mix(c,c*${f(p.blotchShade)},n*ss_(-.5,0.,q.y)*ss_(.3,.4,q.s));let l=bar(q.y-.15-2.1*(q.s-.12),.045,.03)+bar(q.y+.12-1.5*(q.s-.12),.04,.03);c=mix(c,${v3(p.colours.cheekLines)},l*ss_(.24,.2,q.s)*.6);`;
    case "spotted":
      return `c=${shade(p.colours)}*(.75+.4*vn(q.p*11.));gl=.4;let f=cell(q.p.xy*vec2f(${f(p.density)},${f(p.density)}));let r=${f(p.radius)}+${f(p.variation)}*f.y;c=mix(c,${v3(p.colours.rim)},1.-ss_(r+.03,r+.12,f.x));c=mix(c,${v3(p.colours.spots)},1.-ss_(r-.05,r+.02,f.x));`;
    case "demoiselle":
      return `c=${shade(p.colours)};gl=.5;c=mix(c,${v3(p.colours.sheen)},.35*vn(q.p*40.));c=mix(c,${v3(p.colours.spot)},1.-ss_(${f(p.spotRadius[0])},${f(p.spotRadius[1])},distance(q.p.xy,${v2(p.spot)})));c=mix(c,${v3(p.colours.tail)},ss_(${f(p.tailStart)},.98,q.s+.10*q.y));`;
    case "bars": {
      const { head, middle, tail } = p;
      return `c=mix(${v3(p.colours.belly)},${v3(p.colours.back)},ss_(-.6,.6,q.y))*(.88+.2*vn(q.p*16.));gl=.45;let w=.0022*sin(q.y*8.+1.);
  let d1=abs(q.s-${f(head.at)}+.030*q.y*q.y+w)-${f(head.halfWidth)};let d2=abs(q.s-${f(middle.at)}+.060*exp(-q.y*q.y*7.)*step(q.s,${f(middle.at)})+w)-${f(middle.halfWidth)};let d3=abs(q.s-${f(tail.at)}-w)-${f(tail.halfWidth)};let d=min(d1,min(d2,d3));c=mix(c,${v3(p.colours.edge)},1.-ss_(.008,.013,d));c=mix(c,${v3(p.colours.bar)},1.-ss_(-.004,.001,d));`;
    }
    case "saddle":
      return `c=mix(${v3(p.colours.belly)},${v3(p.colours.back)},ss_(-.5,.7,q.y));gl=.45;let d=length((q.p.xy-${v2(p.at)})*vec2f(1.,1.25))+.03*vn(q.p*18.);c=mix(${v3(p.colours.saddle)},c,ss_(${f(p.radius[0])},${f(p.radius[1])},d));`;
    case "back-stripe":
      return `c=mix(${v3(p.colours.belly)},${v3(p.colours.back)},ss_(-.6,.7,q.y));gl=.45;c=mix(c,${v3(p.colours.stripe)},ss_(${f(p.stripeEdge[0])},${f(p.stripeEdge[1])},q.y+.05*ss_(.2,.05,q.s)));`;
    case "zebra":
      return `let w=q.s*${f(p.frequency)}+3.4*vn(q.p*vec3f(9.,5.,1.))+1.4*q.y;let s=sin(w)+.75*sin(w*.47+1.3)+.35*sin(w*2.1);let k_=ss_(-.75,-.45,s);c=mix(${v3(p.colours.pale)},${v3(p.colours.dark)}*(.6+.8*vn(q.p*30.)),k_);c=mix(c,${v3(p.colours.core)},bar(s+.42,.10,.07)*.7);gl=.3;h=.6*vn(q.p*60.);`;
    case "banded": {
      const { eyeBand, bodyBand } = p;
      return `c=${shade(p.colours)}*(.85+.25*vn(q.p*10.));sil=${f(p.silver)};gl=.6;let b1=bar(q.s-${f(eyeBand.at)},${f(eyeBand.halfWidth)},.012);let b2=bar(q.s-${f(bodyBand.at)}-.03*q.y,${f(bodyBand.halfWidth)},.018);c=mix(c,${v3(p.colours.band)},max(b1,b2)*.88);sil*=1.-max(b1,b2);c=mix(c,${v3(p.colours.rear)},ss_(.80,.95,q.s)*.6);c=mix(c,${v3(p.colours.spot)},1.-ss_(.020,.028,distance(q.p.xy,${v2(p.spot)})));`;
    }
    case "rings": {
      const line = v3(p.colours.lines);
      return `c=mix(${v3(p.colours.belly)},${v3(p.colours.back)},ss_(-.6,.7,q.y))*(.85+.25*vn(q.p*20.));gl=.5;let o=q.p.xy-${v2(p.centre)};let r=length(o);let ln=ss_(.52,.80,sin(r*${f(p.frequency)}+.6*vn(q.p*5.)));c=mix(c,${line},ln*ss_(.24,.29,q.s)*ss_(.985,.95,q.s));
  let ri=abs(distance(q.p.xy,${v2(p.eyeRing.at)})-${f(p.eyeRing.radius)});c=mix(c,${line},1.-ss_(.004,.007,ri));let e1=bar(q.y-.34+.6*(q.s-.15),.032,.02)+bar(q.y+.02+.5*(q.s-.15),.032,.02);c=mix(c,${line},e1*ss_(.30,.27,q.s));`;
    }
    case "imperator": {
      const k = p.colours,
        edge = v3(k.edges),
        mask = v3(k.mask);
      return `gl=.5;let y=q.p.y-.20*(q.p.x+.1)*(q.p.x+.1)-.22*(-q.p.x);let st=ss_(-.10,.18,sin(y*${f(p.stripeFrequency)}));c=mix(${v3(k.ground)},${v3(k.stripes)},st);c=mix(${v3(k.front)},c,ss_(.27,.42,q.s+.10*q.y));
  let fa=ss_(.31,.29,q.s-.03*q.y);c=mix(c,mix(${v3(k.snout)},${v3(k.cheek)},ss_(.0,.10,q.s)),fa);let ey=q.s-${f(p.maskAt)}-.02*q.y;c=mix(c,${mask},bar(ey,.030-.012*ss_(.2,-.6,q.y),.004)*ss_(-.72,-.45,q.y));c=mix(c,${edge},(bar(ey-.036,.005,.003)+bar(ey+.036,.005,.003))*ss_(-.40,-.15,q.y));
  let sh=bar(q.s-${f(p.shoulderAt)}+.05*q.y*q.y,.036*ss_(.75,.0,q.y)+.004,.008)*ss_(.62,.30,q.y);c=mix(c,${mask},sh);c=mix(c,${edge},bar(q.s-${f(p.shoulderLine)}+.02*q.y,.004,.003)*ss_(.45,.30,q.y));`;
    }
    case "idol": {
      const k = p.colours,
        a = p.frontBand,
        b = p.rearBand;
      return `gl=.5;let x=q.s+.05*q.y;c=mix(${v3(k.front)},${v3(k.rear)},ss_(.50,.72,x));let b1=ss_(${f(a.from[0])},${f(a.from[1])},x)*ss_(${f(a.to[1])},${f(a.to[0])},x);let b2=ss_(${f(b.from[0])},${f(b.from[1])},x)*ss_(${f(b.to[1])},${f(b.to[0])},x);c=mix(c,${v3(k.bands)},max(b1,b2));c=mix(c,${v3(k.lines)},(bar(x-.432,.006,.004)+bar(x-.715,.005,.004)));let sd=length((vec2f(q.s,q.y)-vec2f(.085,.75))*vec2f(9.,1.));c=mix(c,${v3(k.saddle)},1.-ss_(.42,.52,sd));c=mix(c,${v3(k.snout)},ss_(.030,.015,q.s));`;
    }
    case "blotched":
      return `let n=vn(q.p*7.)*.6+vn(q.p*19.)*.4;c=${shade(p.colours)}*(.72+.5*n);gl=.38;let sk=vn(q.p*150.);c*=.86+.26*sk;h=1.6*sk+2.4*pow(1.-min(cell(vec2f(q.s*46.,q.a*30.)).x*1.7,1.),2.);let f=cell(vec2f(q.s*${f(p.density[0])},q.a*${f(p.density[1])})+4.);let r=${f(p.radius)}+${f(p.variation)}*f.y;c=mix(c,${v3(p.colours.spots)},(1.-ss_(r-.03,r+.05,f.x))*step(${f(p.rarity)},f.y));
  let e=length(vec2f((q.s-.175)*3.2,(q.y-.60)*.62));c=mix(c,${v3(p.colours.mask)},(1.-ss_(.13,.24,e))*.85);c=mix(c,${v3(p.colours.snout)},ss_(.085,.055,q.s)*.85);`;
    case "polka":
      return `c=mix(${v3(p.colours.belly)},${v3(p.colours.back)},ss_(-.6,.8,q.y))*(.88+.2*vn(q.p*9.));gl=.42;let hx=cell(vec2f(q.s*15.,q.a*10.));h=1.2*ss_(.1,.5,hx.x);c*=.90+.12*ss_(.5,.2,hx.x);let f=cell(vec2f(q.s*${f(p.density[0])},q.a*${f(p.density[1])})+7.);c=mix(c,${v3(p.colours.spots)},1.-ss_(${f(p.radius[0])},${f(p.radius[1])},f.x));`;
    case "marks":
      return (
        `c=${shade(p.colours)}*(.9+.2*vn(q.p*13.));sil=${f(p.silver)}*ss_(.75,-.1,q.y);gl=${f(p.gloss)};` +
        (p.bumps ? `h=${f(p.bumps)}*(vn(q.p*46.)+.6*vn(q.p*120.));` : "") +
        p.marks.map(markCode).join("")
      );
    case "eel":
      return `c=mix(${v3(p.colours.belly)},${v3(p.colours.back)},ss_(-.5,.7,q.y));gl=.55;let n=vn(q.p*${f(p.grain)})*.55+vn(q.p*190.)*.45;c=mix(c,${v3(p.colours.blotches)},ss_(.50,.62,n)*.75);c=mix(c,${v3(p.colours.head)},ss_(.085,.045,q.s)*.75);h=.5*vn(q.p*90.);let g=1.-ss_(.004,.007,length(vec2f((q.s-${f(p.gillSpot)}),(q.y+.1)*.03)));c*=1.-.85*g;`;
  }
}
