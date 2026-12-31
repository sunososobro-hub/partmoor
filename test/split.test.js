// The ground functions that only the built file is run for in the browser: here they are run from src/, so a file of ground/ that
// forgets to import what it uses is caught.
import test from 'node:test'; import assert from 'node:assert/strict';
import { GROUND_GLSL, mixGround, layerGround } from '../src/ground.js';

const shader = () => ({ uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: 'uniform vec3 diffuse;\n#include <common>\n#include <map_fragment>\n#include <normal_fragment_maps>' });
test('mixGround and layerGround put GROUND_GLSL into the material they are given', () => {
  for (const change of [m => mixGround(m, { map: {} }), m => layerGround(m, { layers: [{ map: {}, amount: '1.' }] })]) {
    const material = { map: {} }, s = shader(); change(material); material.onBeforeCompile(s); assert.ok(s.fragmentShader.includes(GROUND_GLSL));
  }
});
