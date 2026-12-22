// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';
import { mergeStatic } from './virtual-scene-common.js';

const TAU = Math.PI * 2;

export function mesh(group, geometry, material, x, y, z) {
  const node = new THREE.Mesh(geometry, material);
  node.position.set(x, y, z);
  group.add(node);
  return node;
}

// All surfaces sample the same expanding sphere in world space. The leading
// edge lights the material briefly. Each of the first three passes also leaves
// a new shade behind it, including on islands beyond the foreground.
export function spread(s, wave) {
  Object.assign(s.uniforms, wave);
  const varying = 'varying vec3 vDelta;\n';
  s.vertexShader =
    varying +
    'uniform vec4 front;\n' +
    s.vertexShader.replace(
      '#include <begin_vertex>',
      `
    #include <begin_vertex>
    vDelta = (modelMatrix*vec4(position,1.)).xyz-front.xyz;
  `,
    );
  s.fragmentShader =
    varying +
    `
    uniform vec4 front;
    uniform vec3 tint, passes;
    uniform float unitSize;
  ` +
    s.fragmentShader
      .replace(
        'void main() {',
        `
    void main() {
      float distanceToPot=length(vDelta)/unitSize;
      float edge=1.-smoothstep(0.,4.4,abs(distanceToPot-front.w));
      vec3 colours=smoothstep(vec3(0.),vec3(.13),passes-min(distanceToPot/39.2,.86));
  `,
      )
      .replace(
        '#include <opaque_fragment>',
        `
    outgoingLight += tint * (edge*.185 + edge*edge*edge*.17);
    #include <opaque_fragment>
  `,
      );
}

// Long reflected strips of sky, amber rock and sunlight in the turned brass.
// The reflection follows the eye without rendering the world into a cube map.
function alloy(wave) {
  const brass = new THREE.MeshBasicMaterial();
  brass.onBeforeCompile = (s) => {
    const varying = 'varying vec3 vMetal, vEye; varying float vDepth;\n';
    s.vertexShader =
      varying +
      s.vertexShader.replace(
        '#include <project_vertex>',
        `
      #include <project_vertex>
      vMetal = transformNormalByInverseViewMatrix(normalMatrix * normal, viewMatrix);
      vDepth = position.y;
      vEye = cameraPosition - (modelMatrix * vec4(position, 1.)).xyz;
    `,
      );
    s.fragmentShader =
      varying +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 N = normalize(vMetal), V = normalize(vEye), R = reflect(-V,N);
      float side = 1. - abs(dot(V,N));
      float sun = max(0., dot(N,vec3(-.74,.59,.32)));
      float a = dot(R, vec3(.79,.07,.61));
      float b = dot(R, vec3(-.28,.19,.94));
      float glint = 1.-smoothstep(.025,.13,abs(a-.31));
      float line = 1.-smoothstep(.008,.027,abs(b-.41));
      float band = smoothstep(.65,.95,-a) + .38*smoothstep(.3,.86,b);
      float lit = .012 + sun*.13 + pow(side,3.)*.54 + .63*band*band;
      lit += .051*smoothstep(.16,.41,-R.y) + .28*smoothstep(.56,.92,R.y);
      lit *= .38 + .62*smoothstep(-.55,.3,N.y);
      lit *= .31+.69*smoothstep(-.52,.58,vDepth);
      lit += .056*(1.+sin(a*26.))*smoothstep(.07,.41,b);
      float stripe = glint*.87 + line*1.53 + pow(max(0.,R.y),18.)*2.8;
      vec3 dark = mix(vec3(.43),vec3(.62,.46,.074),colours.x);
      vec3 gold = mix(dark,vec3(1.05,.31,.026),colours.y);
      outgoingLight = gold*lit + mix(vec3(.74),vec3(1.5,1.,.45),colours.z)*stripe;
      outgoingLight += vec3(.01,.12,.15)*pow(max(0.,R.z),11.)*colours.y;
      #include <opaque_fragment>
    `,
      );
    spread(s, wave);
  };
  return brass;
}

// An island has a weathered lip, two broken strata and a tapered underside.
function ledge(group, rock, x, y, z, width, depth, thickness, count, random) {
  const pos = [],
    rgb = [],
    uv = [],
    index = [];
  const rings = [
    [0, 0, 1],
    [0.72, 0, 0.9],
    [0.98, 0, 0.92],
    [1, -0.09, 0.7],
    [0.94, -0.21, 0.24],
    [0.97, -0.26, 0.5],
    [0.86, -0.43, 0.27],
    [0.91, -0.49, 0.53],
    [0.79, -0.71, 0.19],
    [0.45, -0.88, 0.13],
    [0, -1, 0.05],
  ];
  for (let j = 0; j < count; j++) {
    const angle = (TAU * j) / count;
    const size = 0.92 + random() * 0.14;
    const crag = 0.66 + random() * 0.6;
    for (let k = 0; k < rings.length; k++) {
      const [r, h, light] = rings[k];
      const radius = r * (size + 0.09 * (random() - 0.5));
      pos.push(width * radius * Math.cos(angle), thickness * h * crag, depth * radius * Math.sin(angle));
      const pt = pos.length - 3;
      uv.push(0.22 * (pos[pt] + 0.63 * pos[pt + 1]), 0.22 * (pos[pt + 2] - 0.73 * pos[pt + 1]));
      const v = light * (0.39 + random() * 0.73) * (1 - 0.55 * Math.cos(angle));
      rgb.push(v, v * 0.81, v * 0.49);
      if (k) {
        const i = pos.length / 3 - 1,
          n = ((j + 1) % count) * rings.length + k;
        index.push(i - 1, n - 1, i, i, n - 1, n);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  mesh(group, geo, rock, x, y, z);
}

export function pipeWorld(env, wave, detailed, sandstone) {
  let seed = 1987;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const fixed = new THREE.Group();
  env.add(fixed);
  const brass = alloy(wave);
  sandstone.wrapS = sandstone.wrapT = THREE.RepeatWrapping;
  sandstone.anisotropy = detailed ? 8 : 2;
  const rock = new THREE.MeshBasicMaterial({ map: sandstone, vertexColors: true, side: THREE.DoubleSide });
  rock.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <map_fragment>',
      `
      float stone = texture2D(map, vMapUv).r;
      float grit = texture2D(map, vMapUv*5.).r;
      diffuseColor.rgb *= (.28 + .91*stone*stone) * (.68+.59*grit);
      diffuseColor.rgb *= vec3(.29+.13*colours.y+.24*colours.z,.355-.12*colours.y,.59-.53*colours.x);
    `,
    );
    spread(s, wave);
  };
  const dark = new THREE.MeshBasicMaterial({ color: 0x100907 });
  const segments = detailed ? 48 : 32;
  function lathe(group, x, y, z, path, count = segments) {
    const profile = path.map(([r, h]) => new THREE.Vector2(r, h));
    return mesh(group, new THREE.LatheGeometry(profile, count), brass, x, y, z);
  }
  function pipe(x, y, z, r, h, count = segments) {
    const stem = lathe(
      fixed,
      x,
      y,
      z,
      [
        [1, 0],
        [1, h - 0.11 * r],
        [1.032, h - 0.09 * r],
        [1.032, h - 0.025 * r],
        [0.99, h],
        [0.9, h],
        [0.87, h - 0.04 * r],
        [0.87, h - 0.46 * r],
      ],
      count,
    );
    stem.scale.set(r, 1, r);
    if (count === segments) {
      const foot = lathe(fixed, x, y, z, [
        [1.32, 0],
        [1.32, 0.08],
        [1.26, 0.12],
        [1.1, 0.12],
        [1.05, 0.27],
        [1, 0.29],
      ]);
      foot.scale.setScalar(r);
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        mesh(
          fixed,
          new THREE.CylinderGeometry(0.052 * r, 0.066 * r, 0.04 * r, 6),
          brass,
          x + 1.19 * r * Math.cos(a),
          y + 0.13 * r,
          z + 1.19 * r * Math.sin(a),
        );
      }
    }
    const mouth = mesh(fixed, new THREE.CircleGeometry(0.88 * r, count), dark, x, y + h - 0.455 * r, z);
    mouth.rotation.x = -Math.PI / 2;
  }
  function collar(x, y, z, r) {
    const ring = lathe(env, x, y, z, [
      [0.82, -0.115],
      [0.97, -0.115],
      [1, -0.076],
      [1, 0.076],
      [0.97, 0.115],
      [0.82, 0.115],
      [0.79, 0.078],
      [0.79, -0.078],
      [0.82, -0.115],
    ]);
    ring.scale.setScalar(r);
    return ring;
  }
  function bend(x, y, z, d, reach, h) {
    const path = new THREE.CurvePath();
    const a = new THREE.Vector3(x, y, z),
      b = new THREE.Vector3(x, y + h, z);
    const c = new THREE.Vector3(x + reach, y + h, z);
    const p = b.clone();
    p.y -= 0.55;
    const q = b.clone();
    q.x += 0.55 * Math.sign(reach);
    path.add(new THREE.LineCurve3(a, p));
    path.add(new THREE.QuadraticBezierCurve3(p, b, q));
    path.add(new THREE.LineCurve3(q, c));
    mesh(fixed, new THREE.TubeGeometry(path, 24, d, 16), brass, 0, 0, 0);
    const ring = new THREE.TorusGeometry(d, 0.045, 6, 20);
    mesh(fixed, ring, brass, q.x, y + h, z).rotation.y = Math.PI / 2;
    mesh(fixed, ring, brass, x, y + h - 0.6, z).rotation.x = Math.PI / 2;
  }
  function arrow(x, y, z, h, r) {
    lathe(fixed, x, y, z, [
      [r, 0],
      [r, h],
      [r * 2.5, h],
      [r * 2.5, h + r * 0.22],
      [0, h + 4 * r],
    ]);
  }
  // Keep both towers beyond the camera’s normal orbit.
  const offset = -3.35;
  const near = detailed ? 128 : 72;
  ledge(fixed, rock, -9, -0.51, -6, 4.8, 3.5, 2.6, near, random);
  ledge(fixed, rock, 9, -0.55, -6.2, 4.5, 3.7, 2.7, near, random);
  ledge(fixed, rock, 10.8, 6.94, -7.8, 4.5, 3.4, 1.1, near, random);
  const left = -7.35,
    right = 8.05,
    z = -6.1;
  pipe(left, -0.52, z, 1.13, 2.02);
  const rings = [collar(left, 2.57, z, 1.35), collar(left, 3.86, z, 1.04), collar(left, 5.04, z, 0.75)];
  bend(-10, -0.6, -4.7, 0.38, -3, 2.55);
  const towers = [
    [-10.7, -8, 0.57, 5.6],
    [-12, -8.7, 0.7, 7.3],
    [-9.8, -9.4, 0.28, 3.84],
  ].map(([x, z, r, h]) => {
    pipe(x, -0.6, z, r, h);
    return new THREE.Vector4(x, z + offset, r, h - 0.6);
  });
  arrow(-6.7, -0.55, -8.4, 1.3, 0.095);
  pipe(right, -0.56, z, 0.99, 2.51);
  pipe(10, -0.56, -4.7, 0.67, 1.72);
  bend(6.8, -0.56, -6.8, 0.35, 1.34, 2.95);
  bend(7.49, -0.56, -8, 0.26, 1.55, 4.36);
  arrow(10.85, -0.6, -6, 4.69, 0.19);
  pipe(9.5, 6.93, -8, 0.74, 2.7);
  pipe(11.25, 6.93, -8.7, 0.39, 3.6);
  const spout = lathe(fixed, right, 5.62, z, [
    [0.34, 0],
    [0.42, 0],
    [0.45, 0.07],
    [0.45, 0.16],
    [0.4, 0.17],
    [0.4, 1.6],
  ]);
  mesh(fixed, new THREE.CircleGeometry(0.35, 24), dark, spout.position.x, 5.65, z).rotation.x = Math.PI / 2;

  for (const node of fixed.children) node.position.z += offset;
  for (const ring of rings) ring.position.z += offset;

  // Each orbit sees more than one floor of the network. Keep the central
  // sight line open between the near towers and the distant reef.
  for (let i = 0; i < (detailed ? 56 : 36); i++) {
    const a = i * 2.4,
      distance = 20 + random() * 31;
    const x = Math.sin(a) * distance,
      depth = Math.cos(a) * distance;
    if (depth < 0 && Math.abs(x) < distance * 0.34) continue;
    const y = -10 + random() * 8;
    const r = 2.4 + random() * 5;
    ledge(fixed, rock, x, y, depth, r, r * 0.63, r * 0.62, detailed ? 36 : 20, random);
    for (let j = 0; j < 6; j++) {
      const px = x + r * (j - 2.5) * 0.25,
        pz = depth + r * (random() - 0.5) * 0.51;
      const h = r * (0.13 + random() * 0.72);
      if (j === 3 && i % 3 === 0) arrow(px, y, pz, h, 0.19);
      else pipe(px, y, pz, 0.15 + random() * 0.47, h, 12);
    }
  }
  // Partly submerged layers recede into the teal haze.
  for (let side = -1; side <= 1; side += 2) {
    ledge(fixed, rock, side * 15, -2.85, -23, 7, 3.1, 2.3, near, random);
    for (let k = 0; k < 10; k++)
      pipe(side * (10.1 + k), -2.87, -23 + Math.cos(k), 0.18 + random() * 0.19, 0.5 + random() * 3.6, 12);
  }
  mergeStatic(fixed);
  return { brass, rings, left, right, z: z + offset, towers };
}

// A finite sun behind the pipe bank. Accumulate scattering in slices of air
// between it and the dial. Depth testing each slice clips the haze against
// the hardware without another depth pass. The pipe profiles cast soft
// shadows into the air even where their silhouettes are off screen.
export function sunlight(env, sun, towers, drift, noise, detailed) {
  const source = sun.position;
  const layers = detailed ? 24 : 14;
  // Evaluate the shaft on a grid. The fragments only blend interpolated
  // light, including near the camera where a slice can cover the whole view.
  const slices = new THREE.PlaneGeometry(2, 2, detailed ? 72 : 48, detailed ? 48 : 32);
  const haze = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      source: { value: source },
      towers: { value: towers },
      drift,
      grain: { value: noise },
      weight: { value: 14 / layers },
    },
    vertexShader: `
      uniform vec3 source;
      uniform vec4 towers[3];
      uniform float drift, weight;
      uniform sampler2D grain;
      varying float light;
      void main(){
        float depth=(float(gl_InstanceID)+.5)*weight;
        vec2 span=vec2(.91,.66)*depth+vec2(1.,.6);
        vec3 ray=vec3(position.xy*span+depth*vec2(1.09,-.47),depth);
        vec3 p=source+ray;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        vec3 view=normalize(-mv.xyz*mat3(modelViewMatrix));
        float density=1.-smoothstep(.22,1.,length(position.xy));
        float phase=pow(max(0.,dot(normalize(ray),view)),3.);
        density*=smoothstep(.02,.48,view.z)*(.14+.86*phase);
        density*=smoothstep(-.5,1.8,p.y)*(1.-smoothstep(7.,14.,depth));
        vec2 wind=vec2(.015,-.011)*drift;
        vec2 air=p.xy*.064+p.z*vec2(.027,-.041);
        float mist=textureLod(grain,air+wind,3.4).r;
        vec2 slit=vec2(dot(ray.xy,vec2(.34,.71))/depth, .18)+wind*.35;
        float openings=textureLod(grain,slit,3.).r;
        density*=(.09+mist*mist*2.4)*(.09+smoothstep(.33,.62,openings));
        for(int i=0;i<3;i++){
          vec4 pipe=towers[i];
          vec2 o=pipe.xy-source.xz;
          float t=clamp(dot(o,ray.xz)/dot(ray.xz,ray.xz),0.,1.);
          float across=length(ray.xz*t-o)-pipe.z;
          float above=source.y+ray.y*t-pipe.w;
          float blur=.06+.42*(1.-t);
          density*=mix(.06,1.,smoothstep(-blur,blur,max(across,above)));
        }
        light=weight*.27*density/(1.+.048*dot(ray,ray));
      }`,
    fragmentShader: `
      varying float light;
      void main(){
        gl_FragColor=vec4(1.,.54,.17,light);
      }`,
  });
  const air = new THREE.InstancedMesh(slices, haze, layers);
  air.frustumCulled = false;
  env.add(air);
  air.name = 'Sunlit mist';
  const halo = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 disc;
      void main(){
        disc=position.xy;
        vec4 centre=modelViewMatrix*vec4(0.,0.,0.,1.);
        centre.xy+=disc*length(modelViewMatrix[0].xyz);
        gl_Position=projectionMatrix*centre;
      }`,
    fragmentShader: `
      varying vec2 disc;
      void main(){
        float r=length(disc);
        float core=1.-smoothstep(.33,.39,r);
        vec3 glow=vec3(1.,.46,.115)*(1.8*exp(-2.9*r)+.24*exp(-.71*r));
        gl_FragColor=vec4(vec3(5.,3.6,1.8)*core+glow*(1.-smoothstep(3.,6.,r)),1.);
      }`,
  });
  mesh(env, new THREE.PlaneGeometry(12, 12), halo, source.x, source.y, source.z);
}
