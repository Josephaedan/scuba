// Turning on a course, for the big animals that swim on their own: no quicker than they can swim round, and each
// remembering enough of its heading to curve its body by (spine.ts).
import type { Individual } from "./population";
import { bendStep, turnLimit, turned, type Bend } from "./spine";

interface Course extends Bend {
  yaw: number;
  p: number[];
}

const courses = new WeakMap<Individual, Course>();

/** The angles of its spine, [head, tail]. */
export const bendOf = (f: Individual): [number, number] => {
  const c = courses.get(f);
  return c ? [c.head, c.tail] : [0, 0];
};

/** After a step of dt seconds: holds the turn to what it can swim, and takes it into the spine. */
export function turnOnCourse(f: Individual, dt: number): void {
  const s = f.F.supple!,
    yaw = Math.atan2(f.d[2], f.d[0]),
    c = courses.get(f),
    speed = f.sp ?? 0;
  // put somewhere else at once: nothing to remember
  if (!c || Math.hypot(...f.p.map((x, i) => x - c.p[i])) > 1.5) {
    courses.set(f, { yaw, p: [...f.p], head: 0, tail: 0 });
    return;
  }
  let dy = turned(c.yaw, yaw);
  // lying on the rock it keeps still, and is turned as the rock lies
  if (speed > 0) {
    const most = turnLimit(f.z, speed, s.radius) * dt;
    if (Math.abs(dy) > most) {
      dy = Math.sign(dy) * most;
      const level = Math.hypot(f.d[0], f.d[2]);
      f.d = [
        Math.cos(c.yaw + dy) * level,
        f.d[1],
        Math.sin(c.yaw + dy) * level,
      ];
    }
  }
  bendStep(c, speed > 0 ? dy : 0, dt, f.z, speed, s.flex);
  c.yaw += dy;
  c.p = [...f.p];
}
