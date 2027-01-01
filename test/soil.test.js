import test from 'node:test';
import assert from 'node:assert/strict';
import { groundSoil } from '../src/ground.js';

test('soil uses shared nodes and samples stone and paving only inside the edge branch', () => {
  const calls = [];
  let edge = false;
  const node = new Proxy(() => node, {get: () => node});
  const TSL = {
    vec2: node, vec3: node, float: node, smoothstep: node, mix: node,
    texture: map => { calls.push([map, edge]); return node; },
    If: (_, fn) => { edge = true; fn(); edge = false; }
  };
  const kit = {
    groundNoise: node, groundYard: node,
    groundTexture: (map, layer, place, size) => {
      calls.push([layer, size, edge]);
      return node;
    }
  };
  const profile = {
    damp: [0,0,0], dry: [1,1,1], leaf: [0,1,0], straw: [1,1,0], gravel: [1,0,0], paving: [0,0,1],
    soilLayer: 1, coarseLayer: 1, bladeLayer: 2, stoneLayer: 3, slabLayer: 4,
    soilSize: 3, coarseSize: 12, bladeSize: 2, stoneSize: 4, slabSize: 5,
    soilNormal: 5, grassNormal: 0, grassSize: 2, cover: .8, stoneMix: .6, earthMix: .7, coarseMix: .5
  };
  const result = groundSoil(TSL, {ground: {at: node, pixel: node, dx: node, dy: node}, land: 'land', grass: 'grass', usage: node}, profile, kit);
  assert.deepEqual(Object.keys(result), ['color', 'bump', 'soilBump', 'coarse', 'reached']);
  assert.deepEqual(calls, [[1,3,false], [1,12,false], [2,2,false], ['land',false], ['grass',false], [3,4,true], [4,5,true]]);
});

test('whole blocks take one slab sample less and ask the game for the mask in the middle of a block', () => {
  const calls = [];
  const node = new Proxy(() => node, {get: () => node});
  const TSL = {vec2: node, vec3: node, float: node, smoothstep: node, mix: node, floor: node, texture: map => { calls.push(map); return node; }, If: (_, fn) => fn()};
  const kit = {groundHash: node, groundNoise: node, groundYard: node, groundTexture: (map, layer) => { calls.push(layer); return node; }};
  const profile = {damp: [0,0,0], dry: [1,1,1], leaf: [0,1,0], straw: [1,1,0], gravel: [1,0,0], paving: [0,0,1], slabLayer: 4, stoneLayer: 3, block: 0.9};
  let asked = 0;
  groundSoil(TSL, {ground: {at: node, pixel: node, dx: node, dy: node}, land: 'land', grass: 'grass', usage: node, usageAt: () => { asked++; return node; }}, profile, kit);
  assert.equal(asked, 1);
  assert.equal(calls.includes(4), false);
});

test('soil hands profile.joints on to groundYard, and nothing when there are none', () => {
  const node = new Proxy(() => node, {get: () => node}), got = [];
  const TSL = {vec2: node, vec3: node, float: node, smoothstep: node, mix: node, texture: () => node, If: (_, fn) => fn()};
  const kit = {groundNoise: node, groundTexture: () => node, groundYard: (at, share, pixel, joints) => { got.push(joints); return node; }};
  const profile = {damp: [0,0,0], dry: [1,1,1], leaf: [0,1,0], straw: [1,1,0], gravel: [1,0,0], paving: [0,0,1]}, input = {ground: {at: node, pixel: node, dx: node, dy: node}, land: 'land', grass: 'grass', usage: node};
  const joints = {size: 3.6, gaps: .3};
  groundSoil(TSL, input, profile, kit); groundSoil(TSL, input, {...profile, joints}, kit);
  assert.deepEqual(got, [undefined, joints]);
});
