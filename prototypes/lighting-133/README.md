# Lighting ideas for #133 (throwaway)

Not for merging. Real engine renders: the page's own WGSL is patched in the browser as it is compiled.
`variants.mjs` holds the ideas, `shoot.mjs` takes the pictures, `sheet.mjs` lays them out.
Run from the repo root after `npm run build`, with `node scripts/serve-dist.mjs` running and the scripts copied to
`test-output/light/`: `node test-output/light/shoot.mjs thistle,liberty,layne,rock now,a,b,c,d near,mid,far`.
