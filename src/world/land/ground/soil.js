// ground: a soil surface in TSL, with paving.
import { groundNodes } from './nodes.js';

const bend = ({ vec2 }, groundNoise, at) => at.add(vec2(groundNoise(at.div(27).add(3)), groundNoise(at.div(48).add(9))).mul(5));
const whereTrodden = ({ smoothstep }, groundNoise, at, bent) => smoothstep(0.35, 0.8, groundNoise(bent.div(16).add(61)).mul(0.7).add(groundNoise(at.div(2.3).add(12)).mul(0.3)));
const whereGreen = ({ smoothstep }, groundNoise, at, bent, trodden, profile) => smoothstep(0.25, 0.75, groundNoise(bent.div(11)).mul(0.55)
  .add(groundNoise(bent.div(3.7).add(40)).mul(0.3)).add(groundNoise(at.div(1.1).add(80)).mul(0.15))).mul(trodden.mul(-0.6).add(1)).mul(profile.cover);

/** Where groundSoil has grass and where its earth is trodden, 0..1 each, for what has to know that before the ground is drawn (soilClose of `concrete`).
 *  Hand the whole of it to groundSoil as `grown`: then it is worked out once. Of profile only `cover` is read. Ask inside the fragment Fn. */
export function groundSoilCover(TSL, { ground: { at } }, profile, { groundNoise } = groundNodes(TSL)) {
  const bent = bend(TSL, groundNoise, at).toVar(), trodden = whereTrodden(TSL, groundNoise, at, bent).toVar();
  return { trodden, cover: whereGreen(TSL, groundNoise, at, bent, trodden, profile).toVar() };
}

/** Build a TSL soil surface once, inside the fragment Fn. All layers refer to
 * array textures. The caller supplies palette, world sizes in metres, blend
 * weights and the existing ground kit to share named shader functions.
 * usage is the paving mask. Optional groundGrime returns a colour multiplier.
 * Keep stone and slab samples inside the paving branch. No per-frame JS.
 * profile.joints: the joints of the concrete, handed to groundYard as its fourth argument; left out, as before.
 *
 * Whole blocks: with profile.block (metres) and input.usageAt(offset) (the paving mask `offset` metres from the pixel) a block is laid
 * or not as a whole, the outer ones miss here and there, have broken corners, and earth lies over their rim; far away, where a
 * block is under a pixel, it fades to the soft mask. One slab sample less, so that usageAt may take one. Without either, as before.
 * input.grown: what groundSoilCover gave for this pixel, so that grass and trodden earth are not worked out twice. Left out, as before.
 */
export function groundSoil(TSL, { ground, land, grass, usage, usageAt, groundGrime, grown }, profile, kit = groundNodes(TSL)) {
  const { vec2, vec3, float, texture, smoothstep, mix, floor, If } = TSL;
  const { groundHash, groundNoise, groundTexture, groundYard } = kit;
  const { at } = ground;
  const luminance = picture => picture.rgb.dot(vec3(0.3, 0.6, 0.1));
  const bent = bend(TSL, groundNoise, at).toVar();
  const bentGround = {...ground, at: vec2(bent.y, bent.x), dx: ground.dx.yx, dy: ground.dy.yx};
  const near = smoothstep(0.08, 0.6, ground.pixel).oneMinus().toVar();

  const grain = mix(1, luminance(groundTexture(land, profile.soilLayer, ground, profile.soilSize)).div(0.35), near.mul(0.7).add(0.15));
  const coarse = luminance(groundTexture(land, profile.coarseLayer, bentGround, profile.coarseSize)).div(0.35).toVar();
  const light = grain.mul(mix(1, coarse, profile.coarseMix)).toVar();
  const straw = smoothstep(0.25, 0.75, groundNoise(bent.div(29).add(17)));
  const trodden = grown?.trodden ?? whereTrodden(TSL, groundNoise, at, bent).toVar();
  const blade = mix(1, luminance(groundTexture(land, profile.bladeLayer, ground, profile.bladeSize)).div(0.3), near.mul(0.55));
  const earth = mix(vec3(...profile.damp), vec3(...profile.dry), trodden).mul(light).toVar();
  const green = mix(vec3(...profile.leaf), vec3(...profile.straw), straw).mul(blade).mul(mix(1, coarse, 0.3));
  const cover = grown?.cover ?? whereGreen(TSL, groundNoise, at, bent, trodden, profile).toVar();

  const color = mix(earth, green, cover).mul(groundNoise(bent.div(43).add(5)).mul(0.2).add(0.9)).toVar();
  const soilBump = texture(land, at.div(profile.soilSize)).depth(profile.soilNormal).xyz;
  const bump = mix(soilBump, texture(grass, at.div(profile.grassSize)).depth(profile.grassNormal).xyz, cover).toVar();

  const reached = float(0).toVar();

  If(usage.greaterThan(0), () => {
    const ragged = groundNoise(at.div(2.9).add(23)).sub(0.5).mul(0.3).add(groundNoise(at.div(0.8).add(70)).sub(0.5).mul(0.14));
    const reach = usage.add(ragged.mul(smoothstep(0.85, 1, usage).oneMinus())).toVar();
    const stony = smoothstep(0.02, 0.55, reach)
      .mul(smoothstep(0.3, 0.75, groundNoise(at.div(1.7).add(33)).mul(0.6).add(reach.mul(0.4))));
    const gravel = vec3(...profile.gravel).mul(mix(1, luminance(groundTexture(land, profile.stoneLayer, ground, profile.stoneSize)).div(0.38), near));

    reached.assign(reach);
    color.assign(mix(color, earth, smoothstep(0.04, 0.46, reach).mul(profile.earthMix)));
    color.assign(mix(color, gravel, stony.mul(profile.stoneMix)));

    const yard = groundYard(at, float(0.5), ground.pixel, profile.joints);
    const blocks = profile.block && usageAt && groundHash;
    const slab = vec3(luminance(blocks
      ? texture(land, at.div(profile.slabSize)).depth(profile.slabLayer).grad(ground.dx.div(profile.slabSize), ground.dy.div(profile.slabSize))
      : groundTexture(land, profile.slabLayer, ground, profile.slabSize)));
    const concrete = mix(vec3(...profile.paving), slab, 0.25).mul(mix(1, yard.z, 0.6))
      .mul(groundNoise(bent.div(6)).mul(0.14).add(0.93)).toVar();
    const laid = smoothstep(0.45, 0.8, reach).toVar();

    if (blocks) {
      const size = float(profile.block), cell = floor(at.div(size)).toVar(), local = at.sub(cell.mul(size)).toVar();
      const middle = cell.add(0.5).mul(size).toVar(), there = usageAt(middle.sub(at)).toVar();
      const rough = groundNoise(middle.div(2.9).add(23)).sub(0.5).mul(0.3).add(groundNoise(middle.div(0.8).add(70)).sub(0.5).mul(0.14));
      const score = there.add(rough.mul(smoothstep(0.85, 1, there).oneMinus())).sub(groundHash(cell).sub(0.5).mul(0.3).add(0.625)).toVar();
      const outer = smoothstep(0, 0.2, score).oneMinus().toVar();
      const soft = ground.pixel.max(0.006).toVar();
      // the part of a block within `width` of a line, hard but not jagged; nothing when width is nothing
      const within = (distance, width) => smoothstep(width.sub(soft), width.add(soft), distance).oneMinus().mul(smoothstep(0, 0.02, width));
      const side = local.min(vec2(size).sub(local)).toVar(), rim = side.x.min(side.y).toVar();
      const corner = vec2(groundHash(cell.add(17)), groundHash(cell.add(53))).add(0.5).floor().mul(size);
      const away = local.sub(corner).abs().toVar();
      const broken = within(away.x.add(away.y).add(groundNoise(at.div(0.09)).sub(0.5).mul(0.08)),
        size.mul(groundHash(cell.add(91)).mul(0.75)).mul(outer));
      const lapping = within(rim, groundNoise(at.div(0.21).add(5)).sub(0.3).max(0).mul(0.45).mul(outer).toVar());
      const distant = smoothstep(0.25, 0.9, ground.pixel).toVar();
      const joint = smoothstep(0.006, ground.pixel.max(0.012).add(0.006), rim).oneMinus().mul(distant.oneMinus());

      concrete.mulAssign(mix(groundHash(cell.add(7)).mul(0.14).add(0.93), 1, distant).mul(joint.mul(0.28).oneMinus()));
      // grit and blotches up close, or a lone block at one's feet is a flat grey shape
      const worn = groundNoise(at.div(0.04)).mul(0.16).add(groundNoise(at.div(0.27).add(31)).mul(0.24)).add(0.8);
      concrete.mulAssign(mix(worn, 1, smoothstep(0.01, 0.12, ground.pixel)));
      laid.assign(mix(score.step(0).oneMinus().mul(broken.oneMinus()).mul(lapping.oneMinus()), laid, distant));
    }

    color.assign(mix(color, concrete, laid));
    if (groundGrime) color.mulAssign(groundGrime(at, laid.mul(profile.grime)));
    bump.assign(mix(bump, vec3(0.5, 0.5, 1), laid));
  });
  return { color, bump, soilBump, coarse, reached };
}
