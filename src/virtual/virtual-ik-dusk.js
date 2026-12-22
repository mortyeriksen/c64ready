// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';
import { fetchSceneAsset, mergeStatic } from './virtual-scene-common.js';

const WIDTH = 160, HEIGHT = 80, COLS = 14, ROWS = 10;
const PIXEL = 8.4 / WIDTH;
const DEPTH = 2 * PIXEL;

// One row per second. Repeated cells hold a stance without duplicating
// artwork or uploading the same rim twice. Cell zero is the resting guard.
const BOUT = new Uint8Array([
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 4, 5, 5, 6,
  6, 7, 7, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13, 13, 14,
  14, 15, 15, 16, 16, 17, 17, 18, 18, 19, 19, 20, 20, 21, 21, 22,
  22, 23, 23, 24, 24, 25, 25, 26, 26, 27, 27, 28, 28, 29, 29, 30,
  30, 10, 10, 10, 31, 31, 32, 32, 33, 33, 34, 34, 35, 35, 36, 36,
  37, 37, 38, 38, 39, 39, 40, 40, 41, 41, 42, 42, 43, 43, 44, 44,
  45, 45, 46, 46, 47, 47, 48, 48, 49, 49, 49, 49, 49, 50, 50, 51,
  51, 52, 52, 53, 53, 54, 54, 55, 55, 56, 56, 56, 57, 57, 58, 58,
  59, 59, 60, 60, 61, 61, 62, 62, 63, 63, 64, 64, 65, 65, 66, 66,
  67, 67, 68, 68, 69, 69, 70, 70, 71, 71, 72, 72, 73, 73, 74, 74,
  75, 75, 76, 76, 77, 77, 78, 78, 79, 79, 80, 80, 81, 81, 81, 82,
  82, 82, 82, 82, 81, 81, 81, 83, 83, 84, 84, 0, 0, 0, 0, 0,
]);

// Each four-second exchange starts and finishes in guard. A shuffled
// round can therefore interrupt neither a strike nor a landing.
const EXCHANGES = new Uint8Array([
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 85, 85, 86, 86,
  87, 87, 88, 88, 89, 89, 89, 88, 88, 90, 90, 91, 91, 92, 92, 93,
  93, 94, 94, 95, 95, 96, 96, 96, 96, 97, 97, 98, 98, 99, 99, 100,
  100, 101, 101, 102, 102, 103, 103, 104, 104, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 105, 105, 106, 106,
  107, 107, 107, 108, 108, 109, 109, 110, 110, 111, 111, 112, 112, 113, 113, 114,
  114, 115, 115, 116, 116, 117, 117, 118, 118, 119, 119, 120, 120, 121, 121, 103,
  103, 104, 104, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 122, 122, 123, 123,
  124, 124, 125, 125, 126, 126, 127, 127, 128, 128, 129, 129, 130, 130, 131, 131,
  132, 132, 133, 133, 134, 134, 135, 135, 136, 136, 137, 137, 138, 138, 139, 139,
  103, 103, 104, 104, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
]);
const ORDERS = new Uint8Array([0,1,2, 1,2,0, 2,0,1, 0,2,1, 2,1,0, 1,0,2]);

// One short burst per contact. Each row gives tick and image coordinates.
// A ground contact raises dust, a high block scatters a few bright flecks.
const hitsX = new Uint8Array(384), hitsY = new Uint8Array(384);
const strikes = new Int16Array(384);
for (const [tick,x,y] of [
  [17,95,40], [61,106,0], [94,67,38], [104,38,0], [144,95,49],
  [229,47,0], [272,65,48], [291,65,0], [346,101,0],
]) {
  for (let i=0; i<(y ? 3 : 6); i++) strikes[tick+i] = tick;
  // Positions use the same pixel scale as the sprite edges.
  hitsX[tick] = x;
  hitsY[tick] = y;
}

function impactCloud(dojo) {
  const geometry = new THREE.BufferGeometry();
  const specks = new Float32Array(14*3);
  for (let i=0; i<14; i++) {
    specks[i*3] = Math.cos(i*2.4)*(.22+i*.027);
    specks[i*3+1] = Math.sin(i*2.4)*.43;
    specks[i*3+2] = i/14;
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(specks,3));
  const pulse = new THREE.Vector2();
  const points = new THREE.Points(geometry,new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { pulse:{value:pulse} },
    vertexShader: `
      uniform vec2 pulse;
      void main(){
        float t=pulse.x;
        vec3 p=vec3(position.xy*(.26+t),0.);
        p.y=mix(abs(position.y)*3.*t*(1.-t),p.y,pulse.y);
        vec4 view=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp((1.-t)*36.*(.68+position.z)/max(.1,-view.z),1.,10.);
      }`,
    fragmentShader: `
      uniform vec2 pulse;
      void main(){
        float a=1.-smoothstep(.12,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(1.,.71,.37,a*(1.-pulse.x)*(.26+.69*pulse.y));
      }`,
  }));
  points.visible = false;
  dojo.add(points);
  return points;
}

// Each exposed pixel edge is one little strip of cut card. The four bytes
// are its two endpoints. A hole between limbs has an edge of its own.
function cutEdges(alpha, stride, start, edges) {
  let n = 0;
  for (let pixel = 0; pixel < WIDTH * HEIGHT; pixel++) {
    const x = pixel % WIDTH, y = Math.floor(pixel / WIDTH);
    const a = start + y * stride + x * 4;
    if (alpha[a] < 128) continue;
    if (x === 0 || alpha[a - 4] < 128) {
      edges[n++] = x; edges[n++] = y; edges[n++] = x; edges[n++] = y + 1;
    }
    if (x === WIDTH - 1 || alpha[a + 4] < 128) {
      edges[n++] = x + 1; edges[n++] = y + 1; edges[n++] = x + 1; edges[n++] = y;
    }
    if (y === 0 || alpha[a - stride] < 128) {
      edges[n++] = x + 1; edges[n++] = y; edges[n++] = x; edges[n++] = y;
    }
    if (y === HEIGHT - 1 || alpha[a + stride] < 128) {
      edges[n++] = x; edges[n++] = y + 1; edges[n++] = x + 1; edges[n++] = y + 1;
    }
  }
  return n;
}

function cardEdges(image) {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  const { data } = ctx.getImageData(0, 0, image.width, image.height);
  canvas.width = canvas.height = 0;
  const frames = [];
  const scratch = new Uint8Array(WIDTH * HEIGHT * 4 * 4);
  let longest = 0;
  for (let f = 0; f < COLS * ROWS; f++) {
    const cell = (f % COLS) * WIDTH + Math.floor(f / COLS) * image.width * HEIGHT;
    const n = cutEdges(data, image.width * 4, cell * 4 + 3, scratch);
    frames.push(scratch.slice(0, n));
    longest = Math.max(longest, n);
  }
  const geometry = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  geometry.setIndex(quad.index);
  geometry.setAttribute('position', quad.attributes.position);
  geometry.setAttribute('edge', new THREE.InstancedBufferAttribute(new Uint8Array(longest), 4).setUsage(THREE.DynamicDrawUsage));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.hypot(WIDTH / 2, HEIGHT / 2, 2));
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec4 edge;
      varying float shade;
      void main() {
        vec2 p = mix(edge.xy, edge.zw, position.x + .5);
        vec2 dir = edge.zw - edge.xy;
        shade = .68 - .26 * dir.x + .10 * dir.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p.x - ${WIDTH / 2}., ${HEIGHT / 2}. - p.y, position.y, 1.);
      }`,
    fragmentShader: `
      varying float shade;
      void main() {
        gl_FragColor = vec4(vec3(.48, .278, .135) * shade, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const rim = new THREE.Mesh(geometry, material);
  rim.scale.set(PIXEL, PIXEL, DEPTH);
  rim.position.z = -DEPTH / 2;
  return { rim, frames };
}

// Each cell pairs both opponents to keep their strikes and blocks in sync.
export function sparring(env, group, url, bx, wood, stone, metal, lamp, detailed) {
  const dojo = new THREE.Group();
  dojo.name = 'Kumite';
  dojo.position.set(-19.4, 4.66, -7.5);
  const part = (x, y, z, w, h, d, m) => {
    const block = bx(w, h, d, m);
    block.position.set(x,y,z);
    dojo.add(block);
    return block;
  };
  // The front of each board catches the low sun. The ledge at the rear
  // keeps the paper lamps clear of both silhouettes at full extension.
  const boards = detailed ? 7 : 5;
  const pitch = 2.18 / boards;
  for (let i = 0; i < boards; i++) {
    const z = (i + .5)*pitch - 1.09;
    const top = .003*Math.sin(i*3.41);
    const board = part(.016*Math.cos(i),-.075+top,z,8.82,.15,pitch-.012,wood);
    const uv = board.geometry.attributes.uv;
    for (let j = 0; j < uv.count; j++) {
      uv.setXY(j, uv.getX(j)*2.6 + .173*i, (uv.getY(j) + i)*.13);
    }
    if (detailed) for (const side of [-1,1]) part(side*3.8,top-.005,z,.052,.011,.052,metal);
  }
  const height = 3.86;
  for (const x of [-3.8, -1.27, 1.27, 3.8]) {
    part(x,-.12-height*.5,0,.35,height,1.64,wood);
    part(x,-height,0,.57,.55,1.82,stone);
    part(x,-.42,.88,.47,.48,.09,metal);
    if (detailed) {
      part(x,-.42,.94,.11,.11,.054,wood);
      part(x - Math.sign(x)*.43,-1.08,.67,.16,1.51,.23,wood).rotation.z = -.74*Math.sign(x);
    }
  }
  for (const y of [-.32, -2.51]) part(0,y,0,8.38,.27,1.73,wood);
  for (const side of [-1, 1]) {
    const x = 4.03*side;
    part(x,.4,-.71,.38,.56,.38,lamp);
    for (const y of [.064,.72]) part(x,y,-.71,.56,.127,.56,wood);
    for (const dx of [-.2,.2]) for (const dz of [-.2,.2]) {
      part(x+dx,.4,-.71+dz,.046,.57,.046,wood);
    }
    part(x,.82,-.71,.21,.092,.21,metal);
  }
  // Register the print on both sides so the outlines line up from behind.
  const pair = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH * PIXEL, HEIGHT * PIXEL),
    new THREE.MeshBasicMaterial({ alphaTest: .5, toneMapped: false }));
  pair.position.set(0, (HEIGHT / 2 - 1) * PIXEL, DEPTH / 2);
  const back = new THREE.Mesh(pair.geometry, pair.material.clone());
  back.material.side = THREE.BackSide;
  back.position.z = -DEPTH;
  pair.add(back);
  pair.visible = false;
  pair.renderOrder = 1;
  dojo.add(pair);
  // Project the silhouettes towards the near edge of the deck, feet at the card.
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(8.4, .94),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .62, depthWrite: false }));
  const uv = shadow.geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  // Shear the shadow away from the sun and soften only the far edge.
  const corners = shadow.geometry.attributes.position;
  for (let i = 0; i < corners.count; i++) corners.setX(i, corners.getX(i) - .19*uv.getY(i));
  if (detailed) shadow.material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      vec2 p = vMapUv;
      vec2 tap = vec2(.0012,.0015)*(1.-fract(p.y*${ROWS}.));
      float a = texture2D(map,p).a*2. + texture2D(map,p+tap).a + texture2D(map,p-tap).a
              + texture2D(map,p+vec2(tap.x,-tap.y)).a + texture2D(map,p-vec2(tap.x,-tap.y)).a;
      diffuseColor.a *= a / 6.;`);
  };
  shadow.position.set(0, .014, .47);
  shadow.rotation.x = -Math.PI / 2;
  shadow.visible = false;
  dojo.add(shadow);
  env.add(dojo);
  const atlas = new THREE.Texture();
  atlas.flipY = false;
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.generateMipmaps = false;
  atlas.minFilter = atlas.magFilter = THREE.NearestFilter;
  atlas.repeat.set(1 / COLS, -1 / ROWS);
  atlas.offset.y = 1 / ROWS;
  pair.userData.disposeScene = () => atlas.image?.close();
  const fight = {
    atlas, frame: -1, pair, back, shadow, card: null, enabled: true,
    impact: impactCloud(dojo), order: 0, round: -1,
    show(enabled) {
      this.enabled = enabled;
      if (!enabled) this.impact.visible = false;
      pair.visible = shadow.visible = enabled && !!this.card;
    },
  };
  group.userData.kumite = fight;
  return fetchSceneAsset(url).then(blob => createImageBitmap(blob, { premultiplyAlpha: 'none' })).then(image => {
    if (!group.parent) { image.close(); return; }
    atlas.image = image;
    atlas.needsUpdate = true;
    shadow.material.map = atlas;
    pair.material.map = back.material.map = atlas;
    fight.card = cardEdges(image);
    pair.add(fight.card.rim);
    pose(fight, 0);
    fight.show(fight.enabled);
  }).catch(error => console.warn('IK+ Sunset: sparring unavailable.', error));
}

export function fishingBoat(env, wood, hull, paper, bx, detailed) {
  const boat = new THREE.Group();
  boat.name = 'Fishing boat';
  const profile = new THREE.Shape();
  profile.moveTo(-3.2, .65);
  profile.quadraticCurveTo(0, .06, 3.5, .87);
  profile.lineTo(2.35, -.23);
  profile.lineTo(-2.5, -.23);
  profile.closePath();
  const shell = new THREE.Mesh(new THREE.ExtrudeGeometry(profile, { depth: 1.18, bevelEnabled: false }), hull);
  shell.position.z = -.59;
  boat.add(shell);
  const beam = (x, y, z, w, h, d, m) => {
    const b = bx(w, h, d, m);
    b.position.set(x, y, z);
    b.castShadow = false;
    boat.add(b);
    return b;
  };
  for (const side of [-1, 1]) {
    beam(side * 1.54, .5, 0, 3.19, .09, 1.24, wood).rotation.z = side * .137;
    beam(side * .87 - .42, .94, 0, .08, 1.04, .9, wood);
  }
  beam(-.4, 1.6, 0, 2.74, .16, 1.56, hull);
  beam(-.3, 1.08, .36, 1.4, .39, .22, paper);
  beam(-.3, 1.11, .57, .12, .88, .12, wood);
  beam(1.66, 2.26, 0, .09, 4, .1, wood).rotation.z = -.07;
  beam(1.58, 3.55, 0, 1.65, .072, .07, wood).rotation.z = .17;
  beam(2.16, 3.32, 0, .21, .36, .25, paper);
  // Long oar and a net hanging between the gunwale and the deck rail.
  beam(-1.82,.64,.47,3.7,.052,.06,wood).rotation.z = .18;
  beam(-3.47,.34,.47,.61,.126,.13,wood).rotation.z = .18;
  for (const side of [-1,1]) {
    const line = new THREE.LineCurve3(new THREE.Vector3(1.63,3.28,0), new THREE.Vector3(1.9+side*1.13,.64,.24));
    const rope = new THREE.Mesh(new THREE.TubeGeometry(line,2,.019,5),wood);
    boat.add(rope);
  }
  if (detailed) for (let i=0;i<13;i++) {
    for (const side of [-1,1]) {
      beam(-1.53+.117*i,.56,.655,.017,.67,.026,wood).rotation.z = side*.47;
    }
  }
  mergeStatic(boat);
  env.add(boat);
  return boat;
}

export function pagoda(env, bx, wood, eaves, paper) {
  const shrine = new THREE.Group();
  // Sloped hips with lifted corners, deep overhangs and a finial.
  for (let level = 0; level < 5; level++) {
    const y = level * 1.65, r = 3.35 - level * .36;
    const room = bx(r, 1.75, r, wood);
    room.position.y = y + .82;
    shrine.add(room);
    for (const side of [-1, 1]) {
      const pane = bx(.21 * r, .44, .09, paper);
      pane.position.set(side * r * .22, y + .94, .51 * r);
      shrine.add(pane);
      const split = bx(.051,.49,.12,wood);
      split.position.set(pane.position.x,pane.position.y,pane.position.z+.027);
      shrine.add(split);
      const sidePane = bx(.09,.37,.21*r,paper);
      sidePane.position.set(side*r*.51,y+.94,0);
      shrine.add(sidePane);
      const ridge = bx(.13,.15,1.91*r,eaves);
      ridge.position.set(side*.96*r,y+1.57,0);
      shrine.add(ridge);
    }
    const roof = new THREE.CylinderGeometry(r * .34, r * 1.35, .93, 4, 1, false, Math.PI * .25);
    const pos = roof.attributes.position;
    for (let i = 0; i < pos.count; i++) if (pos.getY(i) < 0) pos.setY(i, -.29);
    const tiles = new THREE.Mesh(roof, eaves);
    tiles.position.y = y + 1.81;
    shrine.add(tiles);
    for (const side of [-1, 1]) {
      const tip = bx(r * .55, .125, r * 1.88, eaves);
      tip.position.set(side * r * .95, y + 1.55, 0);
      tip.rotation.z = side * .22;
      shrine.add(tip);
    }
  }
  const needle = new THREE.Mesh(new THREE.ConeGeometry(.19, 2.86, 8), eaves);
  needle.position.y = 10.1;
  shrine.add(needle);
  shrine.position.set(31, 5.3, -56);
  shrine.scale.setScalar(.8);
  shrine.rotation.y = -.19;
  env.add(shrine);
  const rock = new THREE.SphereGeometry(1, 64, 18);
  const pos = rock.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const noise = Math.sin(17 * x + 4 * z) + .56 * Math.cos(47 * x - 13 * z);
    const h = 7.8 + noise * .76 + 1.36 * Math.sin(6 * x + 2 * z);
    pos.setXYZ(i, x * 17, Math.min(5.5, pos.getY(i) * h - 1.56), z * 8.6 + noise * .92);
  }
  rock.computeVertexNormals();
  const hill = new THREE.Mesh(rock, eaves);
  hill.position.set(31, 0, -56);
  env.add(hill);
}

// Each light follows a different slow orbit. One static buffer, one draw.
export function fireflies(env, dusk, detailed, groundY) {
  const points = new Float32Array((detailed ? 72 : 28) * 3);
  for (let i = 0; i < points.length; i += 3) {
    const x = (i % 2 ? -1 : 1) * (6 + 14 * Math.random());
    const z = Math.random() * 11 - 8;
    if (i < points.length/2) {
      const lampX = (i%2 ? -1 : 1)*(i%4<2 ? 7.3 : 12);
      const lampZ = i%4<2 ? -.55 : -9;
      points[i] = lampX+.46*Math.cos(i);
      points[i+1] = groundY(lampX,lampZ)+1.61;
      points[i+2] = lampZ+.37*Math.sin(i);
      continue;
    }
    points[i] = x;
    points[i + 1] = 4.7 + 2.45 * Math.random();
    points[i + 2] = z;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(points, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: { dusk }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform vec4 dusk;
      varying float glow;
      void main(){
        float seed=float(gl_VertexID)*7.17;
        float t=dusk.z*(.32+.16*sin(seed))+seed;
        vec3 p=position+vec3(sin(t),.55*cos(1.12*t),sin(1.8*t));
        vec4 eye=modelViewMatrix*vec4(p,1.);
        glow=dusk.y*smoothstep(2.,8.,-eye.z)*smoothstep(.22,1.,sin(t*2.31));
        gl_Position=projectionMatrix*eye;
        gl_PointSize=clamp(150./max(1.,-eye.z),3.,13.);
      }`,
    fragmentShader: `
      varying float glow;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float r=dot(p,p);
        gl_FragColor=vec4(1.,.84,.29,glow*(exp(-r*16.)*.4+exp(-r*114.)));
      }`,
  });
  const lights = new THREE.Points(geo, mat);
  env.add(lights);
  return lights;
}

// Golden hour, sunset, blue hour and back. The colour change eases to a
// stop at each extreme. Lighting and reflections follow the same clock.
export function animateDusk(state, clock) {
  const d = state.bay;
  const t = clock[0];
  const phase = Math.cos(t * (Math.PI / 300));
  const day = Math.max(0, phase), night = Math.max(0, -phase);
  const glow = 1 + .04 * Math.sin(t * 2.15) + .017 * Math.sin(t * 4.31);
  const sky = d.dusk.value;
  sky.x = day;
  sky.y = night;
  sky.z = t;
  sky.w = glow;
  if (d.sunset) d.sunset.value = (.65 + .35*day)*(1-night);
  lightBay(d);
  lightVillage(d);
  lightWater(d);
  driftBoat(d.boat, clock);
  d.flies.visible = night > .04 && !d.reduced;
  spar(state.kumite, clock);
}

function lightBay(d) {
  const { x: day, y: night } = d.dusk.value;
  d.rim.intensity = (.56+.42*day)*(1.-.91*night);
  d.sun.intensity = .96 + day * .42 - night * .88;
  const sun = d.sun.color;
  sun.r = 1 - .69 * night;
  sun.g = .38 + .28 * day + .05 * night;
  sun.b = .09 + .22 * day + .91 * night;
  const ambient = d.ambient.color;
  ambient.r = .38 - .19 * night;
  ambient.g = .38 + .06 * day;
  ambient.b = .61 + .28 * night;
  d.ambient.intensity = 1.4 + .32 * day - .23 * night;
}

function lightVillage(d) {
  const { y: night, w: glow } = d.dusk.value;
  d.paper.emissiveIntensity = .67 + 1.55 * night;
  const maple = d.maple.color;
  maple.r = 1 - .81 * night;
  maple.g = .87 - .59 * night;
  maple.b = .73 + .17 * night;
  d.lamp.emissiveIntensity = (1.01 + 1.53 * night) * glow;
}

function lightWater(d) {
  const { x: day, y: night } = d.dusk.value;
  const sun = d.water.sunColor.value;
  sun.r = 1 - .88 * night;
  sun.g = .41 + .19 * day - .21 * night;
  sun.b = .1 + .44 * night;
  const water = d.water.waterColor.value;
  water.r = .016;
  water.g = .026 + .045 * night;
  water.b = .061 + .12 * night;
}

function driftBoat(boat, clock) {
  const t = clock[0];
  boat.position.set(40.5 + Math.sin(t * .034) * 3.1, .078 * Math.sin(t * .97), -26.4 + .75 * Math.sin(t * .15));
  boat.rotation.set(.021 * Math.sin(t * .77), -.45 + .08 * Math.sin(t * .15), .027 * Math.sin(t * .94));
}

function spar(fight, clock) {
  if (!fight.enabled) return;
  const t = clock[0];
  const tick = Math.floor(t*16), round = Math.floor(tick/BOUT.length);
  if (round !== fight.round) {
    fight.round = round;
    if (round%3) fight.order = (fight.order + 1 + Math.floor(Math.random()*5)) % 6;
  }
  const beat = tick%BOUT.length;
  const index = round%3 ? ORDERS[fight.order*3 + (beat >> 6)]*64 + (beat & 63) : beat;
  const frame = round%3 ? EXCHANGES[index] : BOUT[index];
  const strike = index + (round%3 ? BOUT.length : 0);
  const start = strikes[strike];
  const effect = fight.impact;
  effect.visible = start > 0 && !!fight.card;
  if (effect.visible) {
    const y = hitsY[start];
    effect.position.set((hitsX[start]-WIDTH/2)*PIXEL, y*PIXEL+.034, DEPTH);
    effect.material.uniforms.pulse.value.set((strike-start+t*16-tick)/(y ? 3 : 6),y ? 1 : 0);
  }
  if (frame !== fight.frame && fight.card) pose(fight, frame);
}

function pose(fight, frame) {
  const { rim, frames } = fight.card;
  const edge = rim.geometry.attributes.edge;
  edge.array.set(frames[frame]);
  edge.needsUpdate = true;
  rim.geometry.instanceCount = frames[frame].length / 4;
  fight.atlas.offset.set((frame % COLS) / COLS, (1 + Math.floor(frame / COLS)) / ROWS);
  fight.frame = frame;
}

// Instance matrices store landing sites. Positive fall heights select
// tumbling leaves, and negative heights select leaves drifting on the bay.
export function fallenLeaves(env, geometry, groundY, dusk, detailed) {
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  material.onBeforeCompile = shader => {
    shader.uniforms.dusk = dusk;
    shader.vertexShader = 'uniform vec4 dusk; attribute vec3 fall;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vec3 drift = vec3(0.);
        if (fall.x > 0.) {
          float p = fract(fall.y+dusk.z*fall.z);
          float t = dusk.z + fall.y*6.28;
          float roll = t*1.9;
          transformed.yz = mat2(cos(roll),sin(roll),-sin(roll),cos(roll))*position.yz;
          transformed *= smoothstep(.0,.06,p)*(1.-smoothstep(.94,1.,p));
          float crosswind = fall.z < .05 ? -instanceMatrix[3].x*1.48 : .0;
          drift = vec3(.53*sin(t*1.7)+crosswind,fall.x,.42*cos(t*1.2))*(1.-p);
        } else if (fall.x < 0.) {
          float phase = instanceMatrix[3].x*4.+dusk.z*.19;
          drift = vec3(.36*sin(phase),.006*cos(phase*4.),.19*cos(phase*.84));
        }
        // Undo the rotation and uniform scale applied by the instance.
        transformed += (drift*mat3(instanceMatrix))/dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz);`);
  };
  const count = detailed ? 185 : 77;
  const leaves = new THREE.InstancedMesh(geometry, material, count);
  const fall = new THREE.InstancedBufferAttribute(new Float32Array(count*3), 3);
  geometry.setAttribute('fall', fall);
  const leaf = new THREE.Object3D(), colour = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const water = i < (detailed ? 13 : 5);
    const angle = i*2.4, r = .7 + Math.random()**2*2.4;
    let x = 20 + Math.cos(angle)*r*1.6, z = -10 + Math.sin(angle)*r;
    if (i >= count-13 && i < count-7) {
      x = (i%2 ? -1 : 1)*(4.18 + .29*(i%3));
      z = 10.9 + Math.cos(i*1.72);
      if (i%3 === 0) fall.setXYZ(i,6.2,i*.197,.041);
    } else if (i >= count-7) {
      x = 14.4 + Math.random()*7.6;
      z = -11.5 + Math.random()*2.7;
      fall.setXYZ(i, 8.2 + Math.random()*1.6, Math.random(), .08 + Math.random()*.07);
    } else if (water) {
      fall.setX(i,-1);
      x = 4 + Math.random()*15;
      z = -15.1 - Math.random()*3.4;
    } else if (i%3 === 0) {
      x = (i%2 ? 7.3 : 12)+Math.cos(angle)*r;
      z = (i%2 ? -.55 : -9)+Math.sin(angle)*r;
    } else if (i%5 === 0) {
      x = 1.3 + Math.random()*.73;
      z = -Math.random()*12;
    }
    const slope = water ? 0 : Math.atan(groundY(x,z+.5)-groundY(x,z-.5));
    leaf.position.set(x,water ? .029 : groundY(x,z)+.031,z);
    leaf.rotation.set(-Math.PI/2-slope,0,angle);
    leaf.scale.setScalar(.82+Math.random()*.69);
    leaf.updateMatrix();
    leaves.setMatrixAt(i,leaf.matrix);
    leaves.setColorAt(i,colour.setHSL(.012+.088*Math.random(),.87,.36+Math.random()*.16));
  }
  leaves.computeBoundingSphere();
  leaves.boundingSphere.radius += 10;
  leaves.receiveShadow = true;
  env.add(leaves);
}

export function incense(env, bx, cyl, groundY, stone, wood, bronze, paper, dusk) {
  const shrine = new THREE.Group();
  shrine.position.set(-9.8,groundY(-9.8,-4.2),-4.2);
  const piece = (mesh,x,y,z) => {
    mesh.position.set(x,y,z);
    shrine.add(mesh);
    return mesh;
  };
  piece(bx(1.25,.92,1.02,stone),0,.35,0);
  piece(bx(1.48,.15,1.17,stone),0,.88,0);
  for (const side of [-1,1]) {
    piece(bx(.1,1.13,.12,wood),side*.51,1.49,-.36);
    piece(bx(.88,.12,.94,wood),side*.36,2.15,-.32).rotation.z = -side*.37;
  }
  piece(bx(.68,.68,.17,wood),0,1.47,-.35);
  piece(bx(.31,.31,.05,bronze),0,1.47,-.24).rotation.z = Math.PI/4;
  piece(cyl(.32,.19,.24,bronze),0,1.07,.22);
  piece(cyl(.013,.013,.37,wood),0,1.37,.22);
  piece(cyl(.018,.018,.033,paper),0,1.56,.22);
  // A braided rope with folded paper streamers hangs across the shrine.
  for (let strand=0; strand<2; strand++) {
    const knots = [];
    for (let i=0; i<=32; i++) {
      const x = i/32-.5, a = i*1.31+strand*Math.PI;
      knots.push(new THREE.Vector3(x,1.88+.32*x*x+.012*Math.sin(a),-.134+.012*Math.cos(a)));
    }
    piece(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(knots),40,.014,5),bronze),0,0,0);
  }
  const shide = new THREE.MeshStandardMaterial({color:0xe9ddc2,roughness:.94});
  for (const x of [-.34,.34]) for (let i=0;i<4;i++) {
    const fold = piece(bx(.07,.102,.013,shide),x+(i%2)*.042,1.881-i*.073,-.112);
    fold.rotation.z = i%2 ? -.57 : .57;
  }
  const smoke = new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.ShaderMaterial({
    uniforms: { dusk }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 v;
      void main(){
        v=uv;
        vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);
        p.x+=position.x*1.38;
        p.y+=uv.y*2.09;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      uniform vec4 dusk;
      varying vec2 v;
      void main(){
        float t=dusk.z*.83, h=v.y;
        float flow=h*11.-t;
        float x=v.x-.5-h*(.19+.13*sin(flow)+.052*sin(2.7*flow+t));
        float s=x/(.008+.114*h);
        float smoke=exp(-s*s)*(1.-h)*(.16+.04*cos(flow*2.1));
        gl_FragColor=vec4(.92,.78,.72,smoke);
      }`,
  }));
  smoke.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,1,0),1.45);
  piece(smoke,0,1.58,.22);
  env.add(shrine);
}
