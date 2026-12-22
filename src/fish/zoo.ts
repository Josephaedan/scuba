// The species roster and the schooling species.
import {
  Barracuda,
  BigeyeTrevally,
  BlackMarlin,
  BlacktipReefShark,
  GiantTrevally,
  RainbowRunner,
} from "./predators";
import {
  Batfish,
  BigeyeSnapper,
  BlueringAngelfish,
  CoralGrouper,
  Demoiselle,
  EmperorAngelfish,
  Lionfish,
  LongnoseEmperor,
  MoorishIdol,
  Ocellaris,
  SaddlebackAnemonefish,
  SkunkAnemonefish,
  TwospotSnapper,
} from "./reef";
import { BlackspottedPuffer, Boxfish, Moray } from "./slow";
import type { Fish } from "./base";
import type { Life, SchoolEntry, SchoolLife } from "./types";

export const ZOO: Fish[] = [
  GiantTrevally,
  LongnoseEmperor,
  CoralGrouper,
  Moray,
  Lionfish,
  Ocellaris,
  Batfish,
  Boxfish,
  SaddlebackAnemonefish,
  SkunkAnemonefish,
  BlackspottedPuffer,
  BlueringAngelfish,
  RainbowRunner,
  EmperorAngelfish,
  MoorishIdol,
  BigeyeSnapper,
  TwospotSnapper,
  Demoiselle,
  BigeyeTrevally,
  Barracuda,
  BlacktipReefShark,
  BlackMarlin,
].map((C, i) => Object.assign(new C(), { id: i }));
const hasSchool = (l: Life): l is SchoolLife => l.school !== undefined;
export const SCHOOLS: SchoolEntry[] = ZOO.flatMap((f): SchoolEntry[] =>
  hasSchool(f.life)
    ? [
        {
          fish: f,
          n: f.name,
          s: f.sci,
          o: f.seen,
          z: f.life.size,
          ...f.life.school,
        },
      ]
    : [],
);
