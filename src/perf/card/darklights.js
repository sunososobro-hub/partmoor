/* Lamps that are off still cost: three.js puts every light of the scene into every shader, and a game that must not build shaders anew when
 * night falls keeps its lamps in the scene by day, at intensity 0. Then each pixel of each leaf works out eight lamps and multiplies them
 * with nothing; in one game that was half of all the work of the picture. Here a point or spot light is only worked out where it
 * shines: not while it is black, and not beyond its `distance`, where its light is 0 by definition. The picture is the same to the bit, no
 * shader is built anew when a lamp goes on. Lights with a shadow or a picture (`map`), and those without a `distance` while they burn, are
 * worked out everywhere as before. For three.js's WebGPURenderer, WebGL 2 under it too; no import of three.js. */

/**
 * Once, before the first shader of a renderer.
 * @param TSL    three/tsl
 * @param lights classes of lights, THREE.PointLight and THREE.SpotLight
 * @returns how many of the classes are done this way from now on: 0 when three.js is not as known (r187 or newer), then nothing was touched
 */
export function skipDarkLights(TSL, lights) {
  let done = 0;
  for (const light of lights) {
    const Own = light?.prototype?._lightNode, its = Own?.prototype;
    if (typeof light?.registerNode !== 'function' || typeof its?.setup !== 'function' || typeof its.getLightVector !== 'function' || Own.skipsDark) continue;
    light.registerNode(class extends Own {
      static get type() { return Own.type; }
      static get skipsDark() { return true; }
      setup(builder) {
        const { light: lamp, cutoffDistanceNode: reach } = this, colour = this.baseColorNode || this.colorNode;
        if (lamp.castShadow || lamp.map || !reach || !colour) return super.setup(builder);
        const way = this.getLightVector(builder).toVar(), burns = TSL.vec3(colour).notEqual(TSL.vec3(0)).any();
        TSL.If(burns.and(reach.lessThanEqual(0).or(way.dot(way).lessThan(reach.mul(reach)))), () => { super.setup(builder); });
      }
    });
    done++;
  }
  return done;
}
