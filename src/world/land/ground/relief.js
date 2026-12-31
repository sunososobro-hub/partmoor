// ground: light and shade of hill slopes.

/**
 * Opt-in diffuse terrain relief, evaluated at the vertex if slope/height are already
 * available there. Multiplier in linear light, not a change to geometry or material masks.
 * slope is rise/run in world x,z, sun is the unit vector towards the light (y up).
 * height and horizontal distance use the caller's world units. The caller provides
 * heightRange, distanceRange, daylightRange (ordered pairs), contrast >= 0 and
 * maxShade/maxLight (0..1). Flat ground and overhead sun are neutral; back-facing
 * slopes darken, sun-facing slopes brighten. At night and near the camera it is 1.
 * No textures, derivatives or additional draw calls. Apply to the final diffuse
 * color after mixing surfaces in linear space; optionally fade across built-up land.
 * This enhances existing DEM form, not a cast-shadow or a substitute for finer DEM.
 */
export function groundRelief(TSL, { slope, sun, height, distance }, profile) {
  const { float, smoothstep } = TSL;
  const { heightRange, distanceRange, daylightRange, contrast, maxShade, maxLight } = profile;
  // A horizontal sun dot the downhill direction. The vertical term of the
  // Lambert normal is deliberately omitted: a flat plateau must stay neutral.
  const form = slope.dot(sun.xz).mul(-Math.max(0, contrast)).clamp(-Math.min(1, Math.max(0, maxShade)), Math.min(1, Math.max(0, maxLight)));
  const weight = smoothstep(...heightRange, height).mul(smoothstep(...distanceRange, distance))
    .mul(smoothstep(...daylightRange, sun.y));
  return float(1).add(form.mul(weight));
}
