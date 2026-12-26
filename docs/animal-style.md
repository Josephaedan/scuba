# How animals look

The owner chose this style on 26 December 2026. Follow it for every new or changed animal model.

## Shape

- Keep the real animal's shape. Body, head and characteristic features (a hammerhead's hammer, a manta's head fins, a
  dolphin's beak) come from photographs and are never changed to fit a style.
- Only small liberties, and only at the ends of the fins:
  - **sharper** for fast swimmers: sharks, whale sharks, hammerheads, mantas, trevally, barracuda, billfish;
  - **rounder** for dolphins and reef fish;
  - unchanged where the fins are what you know the animal by: lionfish, batfish, moorish idols, turtles, seals.
- If someone who knows the animal would say "that is not what its fin looks like", it has gone too far.

A family's fins are set in `src/fish/graphic.ts`. Add a new family there, and
say there whether it wears strips.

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
