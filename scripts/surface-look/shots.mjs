// Viewpoints for #144: each subject near, at middle distance and far, looking at one point of it.
import { writeFileSync } from "node:fs";
// name, site, the point looked at, the way from it to the camera, metres away for near / middle / far
const SUBJECTS = [
  ["spiegel", "uss-spiegel-grove", [33, -21.5, -20.9], [-0.35, 0.4, -0.85], [3, 11, 24]],
  ["fujikawa", "fujikawa-maru", [17, -19, 23.8], [0.94, 0.12, -0.34], [4, 10, 20]],
  ["eagan", "james-eagan-layne", [41, -15, -39], [0.77, 0.05, -0.63], [4.5, 8, 14]],
  ["rock2", "richelieu-rock", [-13, -15, -12], [-0.5, 0.15, 0.85], [5, 9, 16]],
  ["rock", "richelieu-rock", [-1, -16, -13], [0.05, 0.1, 1], [4, 9, 17]],
];
const [out, looks = "now,painted,shapes,living,soft", only, extra = ""] = process.argv.slice(2);
const shots = [];
for (const look of looks.split(","))
  for (const [name, site, at, way, far] of SUBJECTS) {
    if (only && only !== "all" && !only.split(",").includes(name)) continue;
    const L = Math.hypot(...way);
    const views = ["near", "mid", "far"].map((d, i) => {
      const p = at.map((x, k) => x + (way[k] / L) * far[i]);
      p[1] = Math.min(p[1], -1.5);
      const to = at.map((x, k) => x - p[k]), R = Math.hypot(...to);
      return { name: `${name}-${d}-${look}`,
        cam: [...p, Math.atan2(to[0], -to[2]), Math.asin(to[1] / R)].map((x) => +x.toFixed(3)) };
    });
    shots.push({ name: `${name}-${look}`, frames: 25, width: 1280, height: 720, views,
      query: `site=${site}&cam=${views[0].cam}${look === "now" ? "" : `&look=${look}`}${extra}` });
  }
writeFileSync(out, JSON.stringify(shots, null, 1));
console.log(shots.length, "shots");
