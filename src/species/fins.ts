// Fin patterns, the counterpart of patterns.ts. In scope: a across the fin, b root to tip, k which fin (0 dorsal,
// 1 anal, 2 tail, 3 pectoral, 4 pelvic, 5 first dorsal). Sets the colour c and the membrane opacity m.
import { z } from "zod";
import { f, num, rgb, v3 } from "./values";

const fins = <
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
    opacity: num,
    ...numbers,
  });

export const plain = fins("plain", { base: rgb, dorsal: rgb.optional() }, {});
export const dorsalTip = fins("dorsal-tip", { base: rgb, tip: rgb }, {});
export const fade = fins("fade", { base: rgb, tip: rgb }, { amount: num });
export const dorsalFade = fins("dorsal-fade", { base: rgb, tip: rgb }, {});
export const blackTips = fins(
  "black-tips",
  { base: rgb, band: rgb, tips: rgb },
  {},
);
/** White tips on the first dorsal fin and the tail only (a whitetip reef shark). */
export const whiteTips = fins("white-tips", { base: rgb, tips: rgb }, {});
/** Dusky tips that fade in, and on the tail a dark rear margin (grey reef shark). */
export const duskyTips = fins(
  "dusky-tips",
  { base: rgb, tips: rgb, margin: rgb.optional() },
  /** How dark the tips are, 0 to 1. */
  { dusk: num },
);
export const edged = fins("edged", { base: rgb, edge: rgb }, {});
export const dotted = fins(
  "dotted",
  { base: rgb, spots: rgb, edge: rgb, pectoral: rgb },
  {},
);
export const plume = fins(
  "plume",
  { base: rgb, tail: rgb, tailTip: rgb, dorsalEdge: rgb },
  {},
);
export const barred = fins(
  "barred",
  { pale: rgb, root: rgb, tip: rgb, spinePale: rgb, spineDark: rgb },
  {},
);
export const sail = fins(
  "sail",
  {
    root: rgb,
    tip: rgb,
    pectoral: rgb,
    pelvic: rgb,
    tail: rgb,
    tailTip: rgb,
  },
  {},
);
export const trimmed = fins(
  "trimmed",
  {
    root: rgb,
    tip: rgb,
    edge: rgb,
    tail: rgb,
    tailTip: rgb,
    pectoral: rgb,
  },
  {},
);
export const regal = fins(
  "regal",
  {
    base: rgb,
    dorsalRoot: rgb,
    dorsalTip: rgb,
    analGround: rgb,
    analStripes: rgb,
    tail: rgb,
    pectoral: rgb,
  },
  {},
);
export const pennant = fins(
  "pennant",
  {
    base: rgb,
    dorsalEdge: rgb,
    analRoot: rgb,
    analTip: rgb,
    tail: rgb,
    tailTip: rgb,
    pectoral: rgb,
    pelvic: rgb,
  },
  {},
);
export const shaded = fins("shaded", { inner: rgb, outer: rgb, root: rgb }, {});
export const gradient = fins("gradient", { inner: rgb, outer: rgb }, {});

const paint = rgb.optional();
/** Any fin its own colour, with an edge, an outer tail edge and spots. */
export const painted = fins(
  "painted",
  {
    base: rgb,
    dorsal: paint,
    anal: paint,
    tail: paint,
    pectoral: paint,
    pelvic: paint,
    /** The outer edge of the dorsal and anal fins. */
    edge: paint,
    tailEdge: paint,
    spots: paint,
    /** The first dorsal fin or banner, where it is not the colour of the others. */
    first: paint,
    /** The tip of a goby's or rockfish's first, spiny dorsal fin. */
    spineTip: paint,
  },
  /** The spots stay off the pelvic fins. */
  {
    plainPelvic: z.boolean().optional(),
    /** The spots go on the pectoral fins too. */
    spottedPectorals: z.boolean().optional(),
    /** Only a thin line along the edges. */
    thinEdge: z.boolean().optional(),
    /** How many times finer the spots are than usual. */
    spotFineness: num.positive().optional(),
  },
);

export type FinPattern = z.infer<
  | typeof plain
  | typeof dorsalTip
  | typeof fade
  | typeof dorsalFade
  | typeof blackTips
  | typeof whiteTips
  | typeof duskyTips
  | typeof edged
  | typeof dotted
  | typeof plume
  | typeof barred
  | typeof sail
  | typeof trimmed
  | typeof regal
  | typeof pennant
  | typeof shaded
  | typeof gradient
  | typeof painted
>;

/** The WGSL that paints the fins with this pattern. */
export function finCode(p: FinPattern): string {
  const m = f(p.opacity);
  switch (p.name) {
    case "plain":
      return (
        `c=${v3(p.colours.base)};m=${m};` +
        (p.colours.dorsal ? `if(k==0u){c=${v3(p.colours.dorsal)};}` : "")
      );
    case "dorsal-tip":
      return `c=${v3(p.colours.base)};m=${m};if(k==0u&&a<.25){c=mix(c,${v3(p.colours.tip)},ss_(.80,.90,b));}`;
    case "fade":
      return `c=mix(${v3(p.colours.base)},${v3(p.colours.tip)},b*${f(p.amount)});m=${m};`;
    case "dorsal-fade":
      return `c=${v3(p.colours.base)};m=${m};if(k==0u){c=mix(c,${v3(p.colours.tip)},b);}`;
    case "black-tips":
      return `c=${v3(p.colours.base)}*(.8+.4*vn(vec3f(a*12.,b*12.,f32(k))));let t=select(select(.70,.82,k==3u),.60,k==0u);let bl=ss_(t,t+.07,b+.05*vn(vec3f(a*9.,b*9.,f32(k))));if(k==0u||k==5u||k==2u){c=mix(c,${v3(p.colours.band)},ss_(t-.16,t-.02,b)*.5);}c=mix(c,${v3(p.colours.tips)},bl);m=${m};`;
    case "white-tips":
      return `c=${v3(p.colours.base)};m=${m};if(k==0u||k==2u){c=mix(c,${v3(p.colours.tips)},ss_(.78,.84,b+.03*vn(vec3f(a*9.,b*9.,f32(k)))));}`;
    case "dusky-tips": {
      const k = p.colours;
      return (
        `c=${v3(k.base)}*(.85+.3*vn(vec3f(a*12.,b*12.,f32(k))));m=${m};c=mix(c,${v3(k.tips)},ss_(.55,.95,b)*${f(p.dusk)});` +
        (k.margin
          ? `if(k==2u){c=mix(c,${v3(k.margin)},ss_(.6,.72,a+.03*vn(vec3f(a*9.,b*9.,2.))));}`
          : "")
      );
    }
    case "edged":
      return `c=${v3(p.colours.base)};m=${m};c=mix(c,${v3(p.colours.edge)},ss_(.80,.87,b+.02*sin(a*60.)));`;
    case "dotted": {
      const k = p.colours;
      return `c=${v3(k.base)};m=${m};let f=cell(vec2f(b*5.2,a*13.+f32(k)*3.));if(k!=3u){c=mix(c,${v3(k.spots)},1.-ss_(.20,.26,f.x));}c=mix(c,${v3(k.edge)},ss_(.86,.93,b)*step(f32(k),2.5));if(k==3u){c=${v3(k.pectoral)};m=.6;}`;
    }
    case "plume": {
      const k = p.colours;
      return `c=${v3(k.base)};m=${m};if(k==2u){c=mix(${v3(k.tail)},${v3(k.tailTip)},b);m=.45;}if(k==0u){c=mix(c,${v3(k.dorsalEdge)},ss_(.70,.85,a));}`;
    }
    case "barred": {
      const k = p.colours;
      return `let w=ss_(-.80,-.45,sin(b*30.+a*4.+2.*vn(vec3f(a*14.,b*3.,f32(k)))));c=mix(${v3(k.pale)},mix(${v3(k.root)},${v3(k.tip)},b),w);m=${m};if(k==0u||k==1u||k==2u){c=mix(${v3(k.spinePale)},${v3(k.spineDark)},1.-ss_(.16,.24,cell(vec2f(b*5.,a*10.)).x));m=.35;}`;
    }
    case "sail": {
      const k = p.colours;
      return `c=mix(${v3(k.root)},${v3(k.tip)},ss_(.25,.85,b));m=${m};if(k==3u){c=${v3(k.pectoral)};m=.45;}if(k==4u){c=${v3(k.pelvic)};}if(k==2u){c=mix(${v3(k.tail)},${v3(k.tailTip)},ss_(.82,.92,b));m=.7;}`;
    }
    case "trimmed": {
      const k = p.colours;
      return `c=mix(${v3(k.root)},${v3(k.tip)},b);m=${m};c=mix(c,${v3(k.edge)},ss_(.90,.95,b));if(k==2u){c=mix(${v3(k.tail)},${v3(k.tailTip)},ss_(.8,.95,b));m=.85;}if(k==3u){c=${v3(k.pectoral)};m=.5;}`;
    }
    case "regal": {
      const k = p.colours;
      return `c=${v3(k.base)};m=${m};if(k==0u){c=mix(${v3(k.dorsalRoot)},${v3(k.dorsalTip)},b);}if(k==1u){c=mix(${v3(k.analGround)},${v3(k.analStripes)},ss_(.4,.5,sin(b*30.)));}if(k==2u){c=${v3(k.tail)};m=.80;}if(k==3u){c=${v3(k.pectoral)};m=.45;}`;
    }
    case "pennant": {
      const k = p.colours;
      return `c=${v3(k.base)};m=${m};if(k==0u){c=mix(c,${v3(k.dorsalEdge)},ss_(.60,.66,a));}if(k==1u){c=mix(${v3(k.analRoot)},${v3(k.analTip)},ss_(.30,.36,a)*ss_(.72,.66,a));}if(k==2u){c=mix(${v3(k.tail)},${v3(k.tailTip)},ss_(.88,.93,b));}if(k==3u){c=${v3(k.pectoral)};m=.35;}if(k==4u){c=${v3(k.pelvic)};}`;
    }
    case "painted": {
      const k = p.colours,
        of = (cond: string, colour: typeof k.tail, extra = "") =>
          colour ? `if(${cond}){c=${v3(colour)};${extra}}` : "";
      return (
        `c=${v3(k.base)};m=${m};` +
        of("k==0u||k==5u", k.dorsal) +
        of("k==5u", k.first) +
        of("k==1u", k.anal) +
        of("k==2u", k.tail, `m=max(m,.8);`) +
        of("k==3u", k.pectoral, "m=.4;") +
        of("k==4u", k.pelvic) +
        (k.spots
          ? `if(${p.spottedPectorals ? "true" : "k!=3u"}${p.plainPelvic ? "&&k!=4u" : ""}){c=mix(c,${v3(k.spots)},1.-ss_(.2,.28,cell(vec2f(b*${f(6 * (p.spotFineness ?? 1))},a*${f(11 * (p.spotFineness ?? 1))}+f32(k)*3.)).x));}`
          : "") +
        (k.edge
          ? `if(k==0u||k==1u||k==5u){c=mix(c,${v3(k.edge)},ss_(${p.thinEdge ? ".83,.88" : ".74,.82"},b));}`
          : "") +
        (k.spineTip
          ? `if(k==5u){c=mix(c,${v3(k.spineTip)},ss_(.62,.72,b));}`
          : "") +
        (k.tailEdge
          ? `if(k==2u){c=mix(c,${v3(k.tailEdge)},ss_(${p.thinEdge ? ".85,.9" : ".78,.86"},b));}`
          : "")
      );
    }
    case "shaded":
      return `c=mix(${v3(p.colours.inner)},${v3(p.colours.outer)},b);m=${m};c=mix(c,${v3(p.colours.root)},ss_(.15,.0,b)*.7);`;
    case "gradient":
      return `c=mix(${v3(p.colours.inner)},${v3(p.colours.outer)},b);m=${m};`;
  }
}
