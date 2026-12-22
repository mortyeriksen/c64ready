// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';
import { mergeStatic } from './virtual-scene-common.js';

export function mailbox(env, x, y, z, detailed) {
  const post = new THREE.Group();
  post.name = 'Edison mailbox';
  post.position.set(x, y, z);
  post.rotation.set(-0.024, 0.16, -0.095);
  env.add(post);
  // Use vertex colours so that the flag, hardware, paint and lettering
  // batch together. The street-facing side catches the light from the moon.
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.64, metalness: 0.14 });
  function part(geo, colour, x, y, z) {
    const n = geo.attributes.position.count;
    const colors = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    const c = new THREE.Color(colour);
    for (let i = 0; i < n; i++) colors.setXYZ(i, c.r, c.g, c.b);
    geo.setAttribute('color', colors);
    const o = new THREE.Mesh(geo, metal);
    o.position.set(x, y, z);
    post.add(o);
    return o;
  }
  function plank(colour, x, y, z, w, h, d) {
    return part(new THREE.BoxGeometry(w, h, d), colour, x, y, z);
  }
  plank(0x775149, 0, 0.59, 0, 0.17, 1.94, 0.18);
  plank(0xb19170, 0, 1.49, 0, 1.52, 0.127, 0.57);
  plank(0x765042, 0.23, 1.21, 0, 0.108, 0.7, 0.14).rotation.z = -0.83;
  const arch = new THREE.Shape();
  arch.moveTo(-0.38, 0);
  arch.lineTo(-0.38, 0.49);
  arch.absarc(0, 0.49, 0.38, Math.PI, 0, true);
  arch.lineTo(0.38, 0);
  arch.closePath();
  function shell(colour, x, depth) {
    const geo = new THREE.ExtrudeGeometry(arch, {
      depth,
      curveSegments: detailed ? 14 : 7,
      bevelSize: 0.02,
      bevelThickness: 0.018,
      bevelSegments: 2,
    });
    geo.rotateY(Math.PI / 2);
    return part(geo, colour, x, 1.56, 0);
  }
  shell(0x68788d, -0.8, 1.55);
  shell(0x985343, 0.725, 0.055).scale.set(1, 1.017, 1.03);
  shell(0x425267, 0.795, 0.041);
  plank(0xb08964, 0.795, 2.454, 0, 0.43, 0.06, 0.115);
  const flag = new THREE.Group();
  flag.name = 'Mailbox flag';
  flag.position.set(0.39, 1.88, 0.47);
  post.add(flag);
  const arm = plank(0xab4536, 0.45, 2.28, 0.444, 0.082, 0.92, 0.044);
  const banner = plank(0xfb3c29, 0.7, 2.62, 0.445, 0.4, 0.235, 0.048);
  for (const piece of [arm, banner]) {
    piece.position.sub(flag.position);
    piece.rotation.z = -0.14;
    flag.add(piece);
  }
  mergeStatic(flag);
  part(new THREE.CylinderGeometry(0.083, 0.083, 0.071, 10), 0xb19567, 0.39, 1.88, 0.47).rotation.x = Math.PI / 2;
  plank(0x1c202e, -0.2, 1.87, 0.405, 1.025, 0.324, 0.026);
  // Stencilled enamel nameplate, legible without loading a font or canvas.
  const letters = [
    [7, 4, 6, 4, 7],
    [6, 5, 5, 5, 6],
    [7, 2, 2, 2, 7],
    [7, 4, 7, 1, 7],
    [7, 5, 5, 5, 7],
    [17, 25, 21, 19, 17],
  ];
  let left = -0.663;
  for (const rows of letters) {
    const width = rows[0] > 7 ? 5 : 3;
    for (let row = 0; row < 5; row++)
      for (let col = 0; col < width; col++) {
        if (rows[row] & (1 << (width - col - 1)))
          plank(0xffe8b0, left + col * 0.036, 1.96 - row * 0.045, 0.422, 0.036, 0.045, 0.009);
      }
    left += (width + 1) * 0.036;
  }
  if (detailed)
    for (let i = 0; i < 27; i++) {
      const dx = Math.sin(i * 48.1) * 0.75;
      plank(
        0x9e5940,
        dx,
        1.6 + 0.047 * Math.cos(i * 14),
        0.402,
        0.018 + 0.045 * Math.sin(i) ** 2,
        0.017 + 0.04 * Math.cos(i * 3) ** 2,
        0.005,
      );
    }
  mergeStatic(post, [flag]);
  return flag;
}

// Five folded silhouettes leave the tree on slightly different courses.
// The entire flight is one small mesh, culled between impacts.
export function bats(env, time) {
  const points = [],
    ids = [];
  const outline = [
    [0, 0.12],
    [0.24, 0.26],
    [0.64, 0.24],
    [0.46, 0.08],
    [0.4, -0.08],
    [0.23, -0.025],
    [0.14, -0.17],
    [0, -0.11],
  ];
  for (let id = 0; id < 5; id++) {
    function vertex(x, y) {
      points.push(x, y, 0);
      ids.push(id);
    }
    for (const side of [-1, 1]) {
      for (let i = 1; i < outline.length; i++) {
        vertex(0.12 * side, 0.05);
        vertex(outline[i - 1][0] * side, outline[i - 1][1]);
        vertex(outline[i][0] * side, outline[i][1]);
      }
      vertex(0, 0);
      vertex(0.083 * side, 0.2);
      vertex(0.084 * side, 0.045);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute('bat', new THREE.Float32BufferAttribute(ids, 1));
  const mat = new THREE.MeshBasicMaterial({ color: 0x130e24, side: THREE.DoubleSide, fog: false });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader =
      'attribute float bat; uniform float uTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      float dt=mod(uTime,71.)-5.-bat*.19;
      float age=clamp(dt/6.,0.,1.);
      float wing=abs(position.x);
      float flap=sin(dt*(25.+bat*.83));
      float size=smoothstep(0.,.22,age)*(1.-smoothstep(.79,1.,age));
      vec3 transformed=position;
      transformed.y+=wing*flap*.73;
      transformed.x*=1.-.19*abs(flap);
      transformed.z+=wing*.27;
      transformed*=size;
      float rise=1.-exp(-age*6.);
      transformed+=vec3(-10.3+age*(39.-bat*1.26),3.9+rise*(.65+sin(bat*4.)*1.51)+.58*sin(15.*age+bat),-31.+sin(age*6.+bat)*rise*3.);
    `,
      );
  };
  const flock = new THREE.Mesh(geo, mat);
  flock.name = 'Bats';
  flock.frustumCulled = false;
  flock.visible = false;
  env.add(flock);
  return flock;
}

// Two tilted markers with chipped shoulders and carved crosses. Preserve
// the original face coordinates through batching for the lichen and carving.
export function gravestones(landscape, elevation, detailed) {
  const stone = new THREE.MeshStandardMaterial({ color: 0xb6b0a8, roughness: 0.95 });
  stone.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute vec3 stoneLocal; varying vec3 vStone;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vStone=stoneLocal;
    `,
      );
    shader.fragmentShader =
      `
      varying vec3 vStone;
      float grit(vec2 p) {
        vec3 q=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
        q+=dot(q,q.yzx+19.19);
        return fract((q.x+q.y)*q.z);
      }
      float engraving(vec2 p) {
        float vertical = max(abs(p.x)-.053, abs(p.y-1.19)-.31);
        float horizontal = max(abs(p.x)-.209, abs(p.y-1.28)-.05);
        float lines = max(abs(p.x)-.29,abs(p.y-.68)-.017);
        lines=min(lines,max(abs(p.x)-.215,abs(p.y-.565)-.017));
        return min(min(vertical,horizontal),lines);
      }
    ` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec2 p = vStone.xy+vec2(.33,.27)*vStone.z;
      float grain=grit(floor(p*93.));
      float moss=1.-smoothstep(.21,.83,vStone.y+.28*grit(floor(p*14.))-.23*grain);
      diffuseColor.rgb *= .55+.32*grain+.25*grit(floor(p*21.));
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.049,.084,.029),moss);
      if(vStone.z>.21){
        float edge=max(.004,fwidth(vStone.y)*.5);
        float cut=engraving(vStone.xy);
        diffuseColor.rgb *= .114+.89*smoothstep(-edge,edge,cut);
        diffuseColor.rgb += .25*(1.-smoothstep(.003,.012+edge,abs(cut-.012)));
      }
    `,
      );
  };
  for (const [x, z, scale, tilt, yaw] of [
    [-18.28, -18.59, 1.07, -0.13, 0.27],
    [-20.85, -20.1, 0.93, 0.18, 0.56],
  ]) {
    const shape = new THREE.Shape();
    shape.moveTo(-0.52, -0.73);
    shape.lineTo(-0.52, 1.09);
    shape.lineTo(-0.44, 1.16);
    shape.lineTo(-0.52, 1.19);
    shape.lineTo(-0.52, 1.35);
    if (tilt < 0) shape.absarc(0, 1.35, 0.52, Math.PI, 0, true);
    else {
      shape.quadraticCurveTo(-0.31, 1.35, -0.31, 1.57);
      shape.quadraticCurveTo(0, 1.89, 0.31, 1.57);
      shape.quadraticCurveTo(0.31, 1.35, 0.52, 1.35);
    }
    shape.lineTo(0.52, -0.73);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.24,
      bevelSize: 0.052,
      bevelThickness: 0.042,
      bevelSegments: detailed ? 3 : 1,
      curveSegments: detailed ? 12 : 5,
    });
    geo.setAttribute('stoneLocal', geo.attributes.position.clone());
    const marker = new THREE.Mesh(geo, stone);
    marker.position.set(x, elevation(x, z), z);
    marker.rotation.set(0.02, yaw, tilt, 'YXZ');
    marker.scale.setScalar(scale);
    landscape.add(marker);
  }
}

// One small batch for the insects and the eyes. The eyes only watch from
// the path side of the thicket and blink once before they disappear.
export function nightLights(env, elevation, time, detailed) {
  const count = detailed ? 18 : 9;
  const positions = [],
    seeds = [];
  for (let i = 0; i < count; i++) {
    const f = i / count;
    const z = -7.6 - f * 16;
    const x = -6.9 - f * 10 + Math.cos(i * 2.71) * 2.7;
    positions.push(x, elevation(x, z) + 0.73 + 0.4 * Math.sin(i * 1.45), z);
    seeds.push(i + 1);
  }
  const x = -6.67,
    z = -11.5,
    y = elevation(x, z) + 0.82;
  // Overlapping sprays of pointed leaves share a single mesh. The centre
  // stays dark, with brighter tips at the outer edge of each spray.
  const leaves = [],
    colours = [];
  const sprays = detailed ? 94 : 42;
  for (let i = 0; i < sprays; i++) {
    const a = i * 2.4,
      r = 0.21 + 0.87 * Math.sin(i * 4.12) ** 2;
    const dx = Math.cos(a) * r,
      dz = Math.sin(a) * r;
    const root = elevation(x + dx, z + dz);
    const height = 0.43 + 0.65 * Math.cos(i * 3.67) ** 2;
    for (let j = 0; j < 9; j++) {
      const heading = j * 2.4 + a;
      const u = Math.cos(heading),
        v = Math.sin(heading);
      const reach = 0.18 + (0.34 * j) / 9,
        w = 0.072 + 0.055 * Math.sin(j * 2.5) ** 2;
      const bx = x + dx,
        bz = z + dz;
      const ty = root + height * (1 - (0.52 * j) / 9);
      const mx = bx + u * reach * 0.48,
        mz = bz + v * reach * 0.48,
        my = ty - 0.18;
      const tx = bx + u * reach,
        tz = bz + v * reach;
      const shade = 0.29 + 0.48 * Math.sin(j * 3.27 + i) ** 2;
      leaves.push(
        bx,
        root - 0.04,
        bz,
        mx + w * v,
        my,
        mz - w * u,
        tx,
        ty,
        tz,
        bx,
        root - 0.04,
        bz,
        tx,
        ty,
        tz,
        mx - w * v,
        my,
        mz + w * u,
      );
      const green = 0.25 * shade;
      colours.push(
        0.005,
        0.018,
        0.01,
        0.03,
        green,
        0.043,
        0.12,
        green * 1.7,
        0.07,
        0.005,
        0.018,
        0.01,
        0.12,
        green * 1.7,
        0.07,
        0.02,
        green * 0.59,
        0.02,
      );
    }
  }
  const thicket = new THREE.BufferGeometry();
  thicket.setAttribute('position', new THREE.Float32BufferAttribute(leaves, 3));
  thicket.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  thicket.computeVertexNormals();
  env.add(
    new THREE.Mesh(
      thicket,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, side: THREE.DoubleSide }),
    ),
  );
  for (const sign of [-1, 1]) {
    positions.push(x + 0.21 + sign * 0.155, y, z + 1.48);
    seeds.push(-1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { time },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute float seed;
      uniform float time;
      varying float glow;
      varying float eye;
      void main(){
        vec3 centre=position;
        eye=step(seed,0.);
        if(seed>0.){
          float phase=time*(.71+.36*fract(seed*.728))+seed*2.43;
          centre+=vec3(.55*sin(phase*.63),.195*cos(phase),.32*cos(phase*.32));
          glow=pow(max(0.,sin(phase)),4.)*.84;
        } else {
          float t=mod(time,71.);
          float look=smoothstep(22.,22.6,t)*(1.-smoothstep(26.5,27.1,t));
          float blink=1.-smoothstep(.045,.14,abs(t-24.6));
          glow=look*(1.-blink);
          centre.x+=.068*smoothstep(23.6,24.25,t);
        }
        vec4 mv=modelViewMatrix*vec4(centre,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((eye>.5?290.:415.)*length(modelMatrix[0].xyz)/max(.1,-mv.z),4.,48.);
      }`,
    fragmentShader: `
      varying float glow;
      varying float eye;
      void main(){
        vec2 p = gl_PointCoord-.5;
        p.y*=1.+.43*eye;
        float r=length(p);
        float core=1.-smoothstep(.06,.145,r);
        float halo=1.-smoothstep(.04,.49,r);
        vec3 tint=mix(vec3(.84,1.,.21),vec3(1.,.61,.075),eye);
        gl_FragColor=vec4(tint*(core*2.05+halo*halo*.4),glow);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const insects = new THREE.Points(geo, mat);
  insects.name = 'Fireflies and eyes';
  env.add(insects);
}
