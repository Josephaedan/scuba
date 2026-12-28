// The magnified view. It looks closely at the patch in the crosshair, as a diver's macro lens does: the eye moves
// up the line of sight it already had, the view narrows, and what is out of focus goes soft. The diver holds their
// place from when it is asked for (see frame.ts).
//
// Where the patch is comes from the depth that was drawn, so it is the same for shaped rock, growth, wrecks and
// sand, and the eye's way to it is one already seen to be clear.
import { hypot2 } from "../maths/hypot";
import type { Vec3 } from "../maths/types";
import { clamp } from "../maths/util";
import { add, cross, dot, len, norm, sub } from "../maths/vec";
import { HF } from "../render/gpu";
import { LENS, PROBE } from "../shaders/lens";

/** Seconds to move in or out. */
const MOVE_S = 0.7;
/** How far from the diver a patch may be, m. */
const REACH = 2.3;
/** How far the eye stands from the patch, m, where there is room. */
const STAND = 0.34;
/** Half the height of the patch that fills the view, m, when no small animal is picked out. */
const PATCH = 0.065;

export interface Camera3 {
  eye: number[];
  /** Where it looks, a unit vector. */
  F: number[];
  /** Half the view's height, at 1 m. */
  tn: number;
}

/** A small thing that can be picked out: where its middle is and how long it is, m. */
export interface Subject {
  p: number[];
  z: number;
  /**
   * Of one that sits on a host, which the surge bends: where its middle is now, and the ways from it, unit
   * vectors, that the host leaves open.
   */
  host?: { now: () => number[]; open: number[][] };
}

interface Target {
  p: Vec3;
  /** The eye's place, and half the patch's height, m. */
  eye: Vec3;
  half: number;
  /** How far in front of the eye is sharp, m. 0 while the lens is left to find it in the picture. */
  focus: number;
  /** A small animal, which needs no second look. */
  animal: boolean;
  /** Whether the depth has been read again from where the eye ends up, and what that changes. */
  looked: boolean;
  to: { eye: Vec3; half: number; soft: number };
  /** The animal looked at, where it moves with its host: the eye goes with it. */
  follow?: () => number[];
  /** A place the eye's way bends toward, to keep it out of the rock. */
  via?: Vec3;
  /** The share of the ordinary blur: less where a branch stands before open gaps, so that more of it reads. */
  soft: number;
}

export interface Magnifier {
  /** True from when the view is asked for, before a patch is found, until E or a kick. The diver holds their place. */
  readonly asked: boolean;
  /** True while there is a patch to look at, from when it is found until E or a kick. */
  readonly open: boolean;
  /** From 0 (not magnified) to 1, eased. */
  readonly amount: number;
  /** When the view was last asked for, on the dive's clock. */
  readonly since: number;
  /** Asks for the view, which opens when there is something near enough to look at. */
  set(on: boolean, now: number): void;
  toggle(now: number): void;
  /** Turns the mouse's movement into a look round the patch. False when the view is closed. */
  look(x: number, y: number): boolean;
  /** Steps the move in or out and returns the camera: the diver's own when the view is closed. */
  camera(own: Camera3, asp: number, dt: number): Camera3;
  /** The point looked at, while there is one. */
  readonly point: Vec3 | null;
  /**
   * For the growth shaders: the point, and how far the view is open, less than 0 when no animal is looked at. All
   * 0 while the view is closed.
   */
  readonly clearing: readonly number[];
  /** Reads the drawn depth, when the view has been asked for. Call after the scene's pass. */
  probe(
    encoder: GPUCommandEncoder,
    at: {
      depth: GPUTextureView;
      W: number;
      H: number;
      camera: Camera3;
      asp: number;
      diver: number[];
      /** The way the diver looks, and whether it is from behind them that the picture is seen. */
      sight: number[];
      third: boolean;
      /** The small animals being drawn. Asked for only when there is a patch to find. */
      subjects: () => readonly Subject[];
      distance: (p: number[]) => number;
      now: number;
    },
  ): void;
  /** For the tests: how far along the view `p` is, and how far what was drawn at its pixel is, m. */
  depthAt(p: number[]): Promise<{ drawn: number; along: number }>;
  /** Call once the frame's commands are submitted. */
  submitted(): void;
  /**
   * Softens what is out of focus. Returns the picture to post-process: `hdr` itself while the view is closed
   * or its shaders are not yet compiled.
   */
  lens(
    encoder: GPUCommandEncoder,
    hdr: GPUTextureView,
    depth: GPUTextureView,
    W: number,
    H: number,
  ): GPUTextureView;
}

/** How far along the view a depth of 0 to 1 is, m. */
const linear = (z: number) => (0.1 * 200) / (200 - z * 199.9);

/** Half the height of the view a small animal fills, m. */
const frame = (s: Subject) => clamp(s.z * 0.85, 0.018, 0.1);

/** How far the eye stands from a patch this tall, when the diver's own is `away` from it, m. */
const standing = (half: number, away: number) =>
  Math.min(Math.max(STAND, half * 3), away * 0.85);

/** Whether no rock stands on the way from `a` to `b`, but for the last `short` metres. */
function clear(
  a: number[],
  b: number[],
  short: number,
  distance: (p: number[]) => number,
): boolean {
  const v = sub(b, a),
    L = len(v);
  for (let t = 0.05; t < L - short; t += 0.05)
    if (distance(add(a, v, t / L)) < 0.005) return false;
  return true;
}

/** The small animal nearest the diver's line of sight, with no rock between it and them. */
function inSight(
  subjects: readonly Subject[],
  diver: number[],
  sight: number[],
  /** The widest angle from that line, radians. */
  within: number,
  distance: (p: number[]) => number,
): Subject | null {
  let best: Subject | null = null,
    least = within;
  for (const s of subjects) {
    const v = sub(s.p, diver),
      L = len(v);
    if (L < 0.15 || L > REACH) continue;
    const off = Math.acos(clamp(dot(v, sight) / L, -1, 1));
    if (off >= least || !clear(diver, s.p, 0.08, distance)) continue;
    best = s;
    least = off;
  }
  return best;
}

/** Whether a point is on the diver, who lies along their line of sight. */
function onDiver(p: number[], diver: number[], sight: number[]): boolean {
  const t = clamp(dot(sub(p, diver), sight), -1.55, 0.48);
  return len(sub(p, add(diver, sight, t))) < 0.42;
}

export function createMagnifier(dev: GPUDevice): Magnifier {
  /** Asked for; whether a probe is out; and where the view is going. */
  let wanted = false,
    probing = false,
    since = 0,
    at = 0;
  let target: Target | null = null;
  /** The look round the patch, in half heights. */
  const pan = [0, 0];

  let pipes: { probe: GPUComputePipeline; lens: GPURenderPipeline } | undefined;
  let compiling = false;
  function compile(): void {
    if (pipes || compiling) return;
    compiling = true;
    const module = (label: string, code: string) =>
      dev.createShaderModule({ label, code });
    const lens = module("lens", LENS);
    Promise.all([
      dev.createComputePipelineAsync({
        layout: "auto",
        compute: { module: module("probe", PROBE), entryPoint: "cs" },
      }),
      dev.createRenderPipelineAsync({
        layout: "auto",
        vertex: { module: lens, entryPoint: "vs" },
        fragment: {
          module: lens,
          entryPoint: "fs",
          targets: [{ format: HF }],
        },
      }),
    ]).then(
      ([probe, lensPipe]) => (pipes = { probe, lens: lensPipe }),
      (e) => console.warn("The magnified view is not available.", e),
    );
  }

  const PIXELS = 64;
  let io:
    | {
        at: GPUBuffer;
        got: GPUBuffer;
        read: GPUBuffer;
        u: GPUBuffer;
        soft?: GPUTexture;
        softView?: GPUTextureView;
      }
    | undefined;
  const buffers = () =>
    (io ??= {
      at: dev.createBuffer({
        size: PIXELS * 8,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      }),
      got: dev.createBuffer({
        size: PIXELS * 4,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
      }),
      read: dev.createBuffer({
        size: PIXELS * 4,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      }),
      u: dev.createBuffer({
        size: 16,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      }),
    });

  /** Sets the view's course for a patch at `on`, along the line the eye at `from` has to it. */
  const aim = (on: Vec3, half: number, from: number[], animal: boolean) => {
    const line = sub(on, from),
      L = len(line),
      eye = add(from, line, (L - standing(half, L)) / L) as Vec3;
    target = {
      p: on,
      eye,
      half,
      focus: animal ? len(sub(on, eye)) : 0,
      animal,
      looked: false,
      to: { eye: [...eye] as Vec3, half, soft: 1 },
      soft: 1,
    };
    pan[0] = pan[1] = 0;
  };

  /**
   * Sets the view's course for a small animal seen from `from`. One on a host is come at from the side the host
   * leaves open that is nearest that way, or it would be behind the host.
   */
  const aimAt = (
    s: Subject,
    from: number[],
    distance: (p: number[]) => number,
  ) => {
    const line = sub(from, s.p),
      L = len(line),
      way = s.host?.open
        .filter((d) =>
          clear(add(s.p, d, standing(frame(s), L)), s.p, 0.02, distance),
        )
        .sort((a, b) => dot(b, line) - dot(a, line))[0];
    aim(s.p as Vec3, frame(s), way ? add(s.p, way, L) : from, true);
    target!.follow = s.host?.now;
  };

  /**
   * With the eye arrived at `eye`, `depths` are what is now drawn about the middle. What stands in front there
   * takes the focus. Where much is seen past it, it branches: the eye stands back and more stays sharp.
   */
  const lookAgain = (t: Target, depths: number[], eye: Vec3, F: Vec3) => {
    t.looked = true;
    const was = dot(sub(t.p, eye), F),
      // only what is as near as the patch or nearer
      seen = depths.filter((d) => d < was + 0.04).sort((a, b) => a - b);
    if (seen.length < 6) return;
    const near = seen[Math.floor(seen.length * 0.3)],
      branching =
        depths.filter((d) => d > near + 0.12).length > depths.length * 0.25;
    t.p = add(eye, F, near) as Vec3;
    t.focus = near;
    const stand = was * (branching ? 1.35 : 1),
      back = Math.max(0, stand - near);
    t.to = {
      eye: add(eye, F, -back) as Vec3,
      half: t.half * (branching ? 1.5 : 1),
      soft: branching ? 0.35 : 1,
    };
  };

  const close = () => {
    wanted = false;
  };
  const set = (on: boolean, now: number) => {
    if (on === wanted) return;
    if (!on) return close();
    compile();
    wanted = true;
    since = now;
  };

  const eased = () => at * at * (3 - 2 * at);
  /** A measurement the tests are waiting for. */
  let measure:
    | { p: number[]; done: (v: { drawn: number; along: number }) => void }
    | undefined;
  /** What the probe found, to be mapped once it is submitted. */
  let pending: (() => void) | undefined;

  /** Reads the depth at the pixels now in `at`, and calls `then` with it once the frame is submitted. */
  const read = (
    encoder: GPUCommandEncoder,
    view: GPUTextureView,
    then: (depth: Float32Array) => void,
  ) => {
    const b = buffers(),
      { probe } = pipes!;
    const pass = encoder.beginComputePass();
    pass.setPipeline(probe);
    pass.setBindGroup(
      0,
      dev.createBindGroup({
        layout: probe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: view },
          { binding: 1, resource: { buffer: b.at } },
          { binding: 2, resource: { buffer: b.got } },
        ],
      }),
    );
    pass.dispatchWorkgroups(1);
    pass.end();
    encoder.copyBufferToBuffer(b.got, 0, b.read, 0, PIXELS * 4);
    probing = true;
    pending = () =>
      b.read.mapAsync(GPUMapMode.READ).then(
        () => {
          const depth = new Float32Array(b.read.getMappedRange().slice(0));
          b.read.unmap();
          probing = false;
          then(depth);
        },
        () => (probing = false), // the dive closed while it was read
      );
  };

  return {
    get asked() {
      return wanted;
    },
    get open() {
      return wanted && !!target;
    },
    get amount() {
      return eased();
    },
    get since() {
      return since;
    },
    get point() {
      return target && target.p;
    },
    get clearing() {
      return target && at
        ? [...target.p, target.animal ? eased() : -eased()]
        : [0, 0, 0, 0];
    },
    depthAt: (p) => new Promise((done) => (measure = { p, done })),
    set,
    toggle: (now) => set(!wanted, now),
    look(x, y) {
      if (!wanted || !target) return wanted;
      // a sweep of the mouse crosses the patch, and no more than that
      pan[0] = clamp(pan[0] + x * 0.004, -1.4, 1.4);
      pan[1] = clamp(pan[1] - y * 0.004, -1, 1);
      return true;
    },
    camera(own, asp, dt) {
      const goal = wanted && target ? 1 : 0;
      // no step is longer than a thirtieth of a second, so that the eye does not jump after a slow frame, such as the
      // one that first builds the close shapes
      at = clamp(at + ((goal ? 1 : -1) * Math.min(dt, 1 / 30)) / MOVE_S, 0, 1);
      if (!at && !wanted) target = null;
      if (!target || !at) return own;
      if (target.follow) {
        const moved = sub(target.follow(), target.p);
        target.p = add(target.p, moved) as Vec3;
        target.eye = add(target.eye, moved) as Vec3;
        target.to.eye = add(target.to.eye, moved) as Vec3;
      }
      const k = 1 - Math.exp(-dt * 6),
        { to } = target;
      target.eye = add(target.eye, sub(to.eye, target.eye), k) as Vec3;
      target.half += (to.half - target.half) * k;
      target.soft += (to.soft - target.soft) * k;
      const s = eased(),
        { p, eye, half } = target;
      const ahead = norm(sub(p, eye)),
        right = norm(cross(ahead, [0, 1, 0])),
        up = cross(right, ahead),
        looked = add(add(p, right, pan[0] * half), up, pan[1] * half),
        F = norm(sub(looked, eye)),
        // a narrow screen keeps the patch's width in view
        tn = half / len(sub(p, eye)) / Math.min(1, asp * 1.2);
      const mix = (a: number[], b: number[]) => add(a, sub(b, a), s),
        { via } = target;
      return {
        eye: via ? mix(mix(own.eye, via), mix(via, eye)) : mix(own.eye, eye),
        F: norm(add(own.F, sub(F, own.F), s)),
        tn: own.tn * (tn / own.tn) ** s,
      };
    },
    probe(encoder, o) {
      if (measure && !probing && pipes) {
        const { p, done } = measure,
          { eye, F, tn } = o.camera,
          right = norm(cross(F, [0, 1, 0])),
          v = sub(p, eye),
          along = dot(v, F),
          x = dot(v, right) / (along * tn * o.asp),
          y = dot(v, cross(right, F)) / (along * tn),
          b = buffers();
        measure = undefined;
        const pixel = [
          clamp(Math.floor((x * 0.5 + 0.5) * o.W), 0, o.W - 1),
          clamp(Math.floor((0.5 - y * 0.5) * o.H), 0, o.H - 1),
        ];
        const all = new Uint32Array(PIXELS * 2);
        for (let i = 0; i < PIXELS; i++) all.set(pixel, i * 2);
        dev.queue.writeBuffer(b.at, 0, all);
        read(encoder, o.depth, (depth) =>
          done({ drawn: linear(depth[0]), along }),
        );
        return;
      }
      // one that is closing is let finish first, or the eye would jump to the new patch
      if (!wanted || probing || !pipes) return;
      // once the eye has arrived, the nearer growth that is now drawn may stand before the patch
      const again = !!target;
      if (target && (target.looked || target.animal || at < 1)) return;
      const { W, H, asp, camera, diver, distance, sight, third } = o,
        { eye, F, tn } = camera,
        right = norm(cross(F, [0, 1, 0])),
        up = cross(right, F);
      /** Where a pixel's ray goes, one metre along the view. */
      const ray = (x: number, y: number) =>
        add(add(F, right, x * tn * asp), up, y * tn);
      /** Pixels to read, as x and y from -1 to 1, the ones most wanted first. */
      const picks: { x: number; y: number; subject?: Subject }[] = [];
      const grid: typeof picks = [];
      if (again) {
        for (let i = 0; i < 64; i++)
          grid.push({
            x: ((i % 8) - 3.5) * 0.06,
            y: (Math.floor(i / 8) - 3.5) * 0.1,
          });
      } else {
        // a small animal near the crosshair is what is meant
        const near = o
          .subjects()
          .flatMap((subject) => {
            const v = sub(subject.p, eye),
              ahead = dot(v, F);
            if (ahead < 0.15 || len(sub(subject.p, diver)) > REACH) return [];
            const x = dot(v, right) / (ahead * tn * asp),
              y = dot(v, up) / (ahead * tn),
              off = hypot2(x * asp, y);
            return off < 0.22 ? [{ x, y, subject, off }] : [];
          })
          .sort((a, b) => a.off - b.off);
        picks.push(...near.slice(0, 8));
        for (let i = -3; i <= 3; i++)
          for (let j = -3; j <= 3; j++) grid.push({ x: i * 0.09, y: j * 0.15 });
        grid.sort((a, b) => hypot2(a.x * asp, a.y) - hypot2(b.x * asp, b.y));
      }
      picks.push(...grid);
      picks.length = Math.min(picks.length, PIXELS);
      // Growth may hide an animal from the picture, and from behind the diver the crosshair passes above and to one
      // side of what they look at. So one in their own line of sight is found without the picture: it is cleared
      // of what covers it. From behind, where the diver aims less exactly, it is looked for more widely.
      const front = again
        ? null
        : inSight(o.subjects(), diver, sight, third ? 0.42 : 0.2, distance);
      const pixels = new Uint32Array(PIXELS * 2);
      picks.forEach((q, i) => {
        pixels[i * 2] = clamp(Math.floor((q.x * 0.5 + 0.5) * W), 0, W - 1);
        pixels[i * 2 + 1] = clamp(Math.floor((0.5 - q.y * 0.5) * H), 0, H - 1);
      });
      const b = buffers();
      dev.queue.writeBuffer(b.at, 0, pixels);
      probing = true;
      const asked = since,
        from = [...eye],
        here = [...diver],
        along = [...sight],
        looking = target;
      const chosen = picks.map((q) => ({ ...q, ray: ray(q.x, q.y) }));
      read(encoder, o.depth, (depth) => {
        // closed, or asked for again, in the meantime
        if (!wanted || asked !== since) return;
        if (again) {
          if (looking && looking === target)
            lookAgain(
              looking,
              chosen.map((_, i) =>
                depth[i] < 1 ? linear(depth[i]) : Infinity,
              ),
              from as Vec3,
              F as Vec3,
            );
          return;
        }
        /** What a picked pixel shows that can be looked at, or nothing. */
        const seen = (q: (typeof chosen)[number], z: number) => {
          if (z >= 1) return;
          const lin = linear(z),
            p = add(from, q.ray, lin),
            way = sub(p, here);
          // in front of the diver, within reach, and on or by the reef rather than in open water
          if (dot(way, F) < 0.2 || len(way) > REACH || distance(p) > 1) return;
          // nor the diver's own body, seen from behind
          if (third && !q.subject && onDiver(p, here, along)) return;
          if (!q.subject) return { on: p as Vec3, half: PATCH, lin };
          // seen only if nothing stands in front of it
          const away = len(sub(q.subject.p, from));
          if (Math.abs(len(sub(p, from)) - away) > 0.06) return;
          return {
            on: q.subject.p as Vec3,
            half: frame(q.subject),
            lin,
          };
        };
        const found = chosen.flatMap((q, i) => {
          const got = seen(q, depth[i]);
          return got ? [{ ...q, ...got }] : [];
        });
        // The animal the diver faces comes first; only where the eye ends up need see it.
        if (front) {
          aimAt(front, here, distance);
          // the eye goes by way of the diver where rock stands on its straight way
          if (!clear(from, target!.eye, 0, distance))
            target!.via = add(here, [0, 1, 0], 0.35) as Vec3;
          return;
        }
        if (found[0]?.subject) return aimAt(found[0].subject, from, distance);
        // The first is the most wanted. But what stands well in front of it close by the crosshair, such as
        // a sea fan's branch before the rock behind, is what the diver is looking at.
        let best = found[0];
        if (best)
          for (const c of found)
            if (hypot2(c.x * asp, c.y) < 0.2 && c.lin < best.lin - 0.12)
              best = c;
        if (best?.subject) return aimAt(best.subject, from, distance);
        if (best) return aim(best.on, best.half, from, false);
        // nothing near enough: the key does nothing
        wanted = false;
      });
    },
    submitted() {
      pending?.();
      pending = undefined;
    },
    lens(encoder, hdr, depth, W, H) {
      if (!at || !pipes) return hdr;
      const b = buffers();
      if (!b.soft || b.soft.width !== W || b.soft.height !== H) {
        b.soft?.destroy();
        b.soft = dev.createTexture({
          size: [W, H],
          format: HF,
          usage:
            GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        });
        b.softView = b.soft.createView();
      }
      const focus = target && target.focus ? len(sub(target.p, target.eye)) : 0;
      dev.queue.writeBuffer(
        b.u,
        0,
        new Float32Array([eased(), target?.soft ?? 1, focus, 0]),
      );
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          { view: b.softView!, loadOp: "clear", storeOp: "store" },
        ],
      });
      pass.setPipeline(pipes.lens);
      pass.setBindGroup(
        0,
        dev.createBindGroup({
          layout: pipes.lens.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: hdr },
            { binding: 1, resource: depth },
            { binding: 2, resource: { buffer: b.u } },
          ],
        }),
      );
      pass.draw(3);
      pass.end();
      return b.softView!;
    },
  };
}
