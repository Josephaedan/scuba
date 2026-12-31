# How animals look

The owner chose this style on 26 December 2026. Follow it for every new or changed animal model.

## Shape

- Keep the real animal's shape. Body, head and characteristic features (a hammerhead's hammer, a manta's head fins, a
  dolphin's beak) come from photographs and are never changed to fit a style.
  Small animals are the exception, see below.
- Only small liberties, and only at the ends of the fins:
  - **sharper** for fast swimmers: sharks, whale sharks, hammerheads, mantas, trevally, barracuda, billfish;
  - **rounder** for dolphins and reef fish;
  - unchanged where the fins are what you know the animal by: lionfish, batfish, moorish idols, turtles, seals.
- If someone who knows the animal would say "that is not what its fin looks like", it has gone too far.

A family's fins are set in `src/fish/graphic.ts`. Add a new family there, and
say there whether it wears strips.

## Small animals

The small animals, seen through the magnifier, are the exception: they are drawn **cute**, rounder and stouter than in
life, because thin, spiky parts look unpleasant close up. This covers all of
them: nudibranchs, shrimps, mantis shrimps, crabs, snails and seahorses.

- One smooth body, without fine grain. Horns, feelers and cerata grow out of it with a soft foot in the body's colour,
  and end round, never in a point.
- Warts are soft domes of the skin itself, evenly spread, with the pattern beneath showing between them. Gills are a
  crown of a few plump plumes.
- Fewer and thicker cerata than the real animal has, so that they do not read as bristles.
- **Each keeps its own outline.** Look at photographs for what sets it apart, such as a long bare tail, a winding body,
  separate tufts or a pompom of long fingers, and exaggerate that. If two of them would look alike in one colour, it
  has gone wrong.
- Colours and markings stay the animal's own.

- Legs and feelers are short, thick and one smooth piece, with round tips (`limb` and `thread` in
  `src/macro/parts.ts`). Claws are mittens, teeth are scallops and spines are round knobs or stubby fronds.
- Eyes are a little larger than life, dark and shiny, with one spot of light. No feeler hangs over them.

A slug's outline is the `figure` in its entry; `src/macro/nudibranch.ts` draws it. The others take theirs from the
measures of the real animal, and their builders in `src/macro/` make it plumper.

## Colour

- **Plain, dark-backed swimmers** (sharks, dolphins, trevally, barracuda, billfish) wear about five wide strips, from a dark navy back through slate, blue-grey and pearl to a
  cream belly. The strips follow the body in smooth curves and blend softly into each other.
- **Every other animal** keeps its own colours and pattern, in clear flat tones: cooler on the back, warmer below.
- **Markings stay** where they identify the animal: gills, mouth, bars, spots, dark fin tips, a manta's white shoulders.
- No dark line along a shark's side, no jagged edges between strips, no photographic grain or gloss.
- Eyes are simple: a dark pupil, a clear ring and one highlight.

The colours are in `src/shaders/graphic.ts`. The natural look underneath (`animals=natural`) must stay exactly as it is,
because `npm run equivalence` compares it with the original.

## Checking a new animal

1. Find several real photographs first.
2. Look at it alone with `?fish=<id>`, from the side and from a little above, by day and at night with the torch.
3. Put it next to the photographs. It must be recognisable at once, by shape and by markings.

## Tried and turned down

- Restyled bodies (curvy, sharp, long or ribbon-like): they spoiled the look of the real animal.
- A painted look with soft brush tones.
- Narrow strips, and strips with fine light lines between them.
