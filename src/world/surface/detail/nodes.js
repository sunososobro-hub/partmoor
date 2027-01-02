// The shader of `detail`.

/** quality: 'high' looks at the picture twice where a surface lies between two directions, 'low' once, 'off' never.
 *  fade: [all of it, nothing] at these sizes of a pixel on the surface, in metres (a screen 1080 high, 50 degrees: 1 mm is about 1.2 m away).
 *  clear: [all of it, nothing] at so many texels of the model's own picture to a pixel of the screen: from about one on that picture is as sharp as the screen.
 *  kinds: size: metres one picture covers; shade: how much lighter and darker; bump: times how steep the picture says; rough: how much rougher and smoother */
export const DETAIL = {
  quality: 'high', fade: [.002, .006], clear: [.5, 1.2],
  kinds: {
    bark: { size: .5, shade: .9, bump: 1.3, rough: .12 }, wood: { size: .35, shade: .8, bump: 1, rough: .12 }, stone: { size: .5, shade: .9, bump: 1.2, rough: .14 },
    metal: { size: .3, shade: .5, bump: 1, rough: .16 }, wall: { size: .5, shade: .7, bump: 1, rough: .08 },
  },
};

/** Metres per unit of a mesh's own corners, [x, y, z], as it stands now: squeezed files (quantized GLB) hold theirs in the scale of the mesh or of what it hangs on. Ask once, at rest */
export function detailMetres(mesh) {
  mesh.updateWorldMatrix(true, false); const e = mesh.matrixWorld.elements;
  return [0, 4, 8].map(i => Math.hypot(e[i], e[i + 1], e[i + 2]));
}

/**
 * detail(input, options) -> { color, normal, roughness, near }, nodes for a NodeMaterial. Call it once per material and give all three on.
 * With quality 'off', strength 0 or no picture the very nodes handed in come back: the shader is the one it was.
 *   input
 *     picture    createDetailPicture()
 *     kind       which of its layers, by name; or layer: number or node (bark here, wood there in one mesh), then give `size` too if it is no kind of DETAIL
 *     color, normal, roughness   what the surface has without it: vec3 linear, view space and unit, float. Left out: white (what comes back is what to multiply with), the geometry's, 1
 *     strength   number or node (1). 0 in some places (leaves on the same mesh, paint): nothing is read there
 *     --- where it lies: one of
 *     metres     metres per unit of the mesh's own corners: number, [x, y, z] or vec3 node (1); detailMetres(mesh) tells. The picture is then laid on from the sides, along the object's own axes
 *     grain      'x' | 'y' | 'z': the axis the grain of bark and wood follows ('y')
 *     place, facing   instead of the mesh's own corners and their normals: vec3 nodes that stay with the object. Needed if corners of many things were put together in one place
 *     uv, uvMetres    a good UV instead: vec2 node, and how many metres 1 of it is, number or [u, v] (1). v runs along the grain. Always one look
 *     --- when it is not needed
 *     texels     how many texels per metre the model's own picture has where it is most stretched: number or node
 *     base       or worked out per pixel: { uv, size: [width, height] } of that picture. It may change from triangle to triangle
 *     pixel      size of a pixel on the surface in metres, if you have it already
 *   options      DETAIL by name; size, shade, bump, rough go over those of the kind, each a number or a node
 */
export function detailNodes(TSL) {
  const { Fn, If, float, vec2, vec3, vec4, texture, select, smoothstep, dFdx, dFdy, cross, dot, positionView, positionGeometry, normalGeometry, normalViewGeometry, faceDirection, cameraProjectionMatrix, screenSize } = TSL;
  const many = (make, v) => typeof v === 'number' ? make(...Array(make === vec2 ? 2 : 3).fill(v)) : Array.isArray(v) ? make(...v) : make(v);
  const AXES = { y: 'xyz', x: 'yxz', z: 'xzy' };

  function detail({ picture, kind, layer, color = vec3(1), normal = normalViewGeometry.mul(faceDirection), roughness = float(1), strength = 1, metres = 1, grain = 'y', place, facing, uv, uvMetres = 1, texels, base, pixel } = {}, options = {}) {
    const o = { ...DETAIL, ...DETAIL.kinds[kind], ...options };
    if (o.quality === 'off' || strength === 0 || !picture) return { color, normal, roughness, near: float(0) };
    if (layer === undefined) { layer = (picture.userData?.kinds ?? []).indexOf(kind); if (layer < 0) throw new Error(`detail: this picture has no ${kind}`); }
    for (const k of ['size', 'shade', 'bump', 'rough']) if (o[k] === undefined) throw new Error(`detail: ${kind ?? 'a layer without a kind'} needs ${k}`);
    if (!AXES[grain]) throw new Error('detail: grain is x, y or z');
    const high = o.quality !== 'low';

    // how wide a pixel is there: from how far away it is and not from how the surface is turned, so that it goes evenly and no ring or edge shows
    const wide = (pixel === undefined ? cameraProjectionMatrix.mul(vec4(positionView, 1)).w.abs().mul(2).div(cameraProjectionMatrix.element(1).element(1).abs().mul(screenSize.y)) : float(pixel)).toVar();
    let near = smoothstep(float(o.fade[0]), float(o.fade[1]), wide).oneMinus();
    if (texels !== undefined) near = near.mul(smoothstep(float(o.clear[0]), float(o.clear[1]), wide.mul(texels)).oneMinus());
    if (base) near = near.mul(Fn(() => {
      // the shorter way across the patch of texels one pixel covers
      const t = vec2(base.uv).mul(many(vec2, base.size)), a = dFdx(t).toVar(), b = dFdy(t).toVar(), sum = dot(a, a).add(dot(b, b)).toVar(), turn = a.x.mul(b.y).sub(a.y.mul(b.x));
      return smoothstep(float(o.clear[0]), float(o.clear[1]), sum.sub(sum.mul(sum).sub(turn.mul(turn).mul(4)).max(0).sqrt()).mul(.5).max(0).sqrt()).oneMinus();
    })());
    const amount = (strength === 1 ? near : near.mul(strength)).clamp(0, 1).toVar();

    // lighter, rougher, how much higher one pixel to the right, one pixel on. -1..1 in the picture, metres in the last two
    const found = Fn(() => {
      const out = vec4(0).toVar(), size = float(o.size);
      const look = (at, gx, gy) => texture(picture, at.div(size)).depth(layer).grad(gx.div(size), gy.div(size)).mul(255 / 127).sub(128 / 127);
      const rises = (s, gx, gy) => vec4(s.x, s.w, dot(s.yz, gx), dot(s.yz, gy));
      if (uv) {
        const at = vec2(uv).mul(many(vec2, uvMetres)).toVar(), gx = dFdx(at).toVar(), gy = dFdy(at).toVar();
        If(amount.greaterThan(0), () => { const s = look(at, gx, gy).toVar(); out.assign(rises(s, gx, gy)); });
        return out;
      }
      const unit = many(vec3, metres), order = AXES[grain], at = vec3(place ?? positionGeometry).mul(unit)[order].toVar(), gx = dFdx(at).toVar(), gy = dFdy(at).toVar();
      const face = vec3(facing ?? normalGeometry).div(unit).normalize()[order].abs().toVar();
      If(amount.greaterThan(0), () => {
        // looked at along one axis: the other two lie in the picture, the grain up it. The sides are moved against each other, or they would mirror each other round a corner
        const flat = (v, x, y) => select(x, v.zy, select(y, v.xz, v.xy)), side = (x, y) => select(x, vec2(.137, .071), select(y, vec2(.053, .211), vec2(0))).mul(size);
        const x1 = face.x.greaterThanEqual(face.y).and(face.x.greaterThanEqual(face.z)).toVar(), y1 = x1.not().and(face.y.greaterThanEqual(face.z)).toVar();
        const from = (x, y) => { const dx = flat(gx, x, y).toVar(), dy = flat(gy, x, y).toVar(), s = look(flat(at, x, y).add(side(x, y)), dx, dy).toVar(); return rises(s, dx, dy); };
        const top = face.x.max(face.y).max(face.z).toVar(), least = face.x.min(face.y).min(face.z).toVar(), mid = face.x.add(face.y).add(face.z).sub(top).sub(least).toVar();
        if (!high) { out.assign(from(x1, y1).mul(smoothstep(0, .16, top.sub(mid)))); return; }   // one look: gone where the next side takes over, so no seam
        const x2 = x1.not().and(face.x.greaterThanEqual(select(y1, face.z, face.y))).toVar(), y2 = y1.not().and(x2.not()).and(select(x1, face.y.greaterThanEqual(face.z), true)).toVar();
        // the third side is left out and weighs nothing when it changes places with the second
        const b = mid.sub(least).div(top.sub(least).max(1e-4)).pow(4).toVar();
        out.assign(from(x1, y1));
        If(b.greaterThan(.004), () => { const much = smoothstep(.004, .03, b).mul(b).toVar(); out.assign(out.add(from(x2, y2).mul(much)).div(much.add(1))); });   // most of a box, and half of a trunk, is done with one look
      });
      return out;
    })().toVar();

    return {
      near: amount,
      color: vec3(color).mul(found.x.mul(amount).mul(o.shade).add(1).max(0)),
      roughness: float(roughness).sub(found.y.mul(amount).mul(o.rough)).clamp(.02, 1),
      // from what the height does from pixel to pixel (Mikkelsen 2010, as three.js' bumpMap): whatever turns, bends or scales the model is already in positionView
      normal: Fn(() => {
        const N = vec3(normal).toVar(), px = dFdx(positionView).toVar(), py = dFdy(positionView).toVar(), a = cross(py, N).toVar(), b = cross(N, px).toVar(), area = dot(px, a).toVar();
        const up = a.mul(found.z).add(b.mul(found.w)).mul(area.sign()).div(area.abs().max(1e-20)).mul(amount).mul(o.bump).toVar();
        return N.sub(up.mul(float(1.5).div(up.length().max(1e-6)).min(1))).normalize();
      })(),
    };
  }
  return { detail };
}
