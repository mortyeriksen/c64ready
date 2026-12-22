// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';

const { smoothstep } = THREE.MathUtils;

// All three materials read the same clock. Depth, burnt ground and heat
// recover independently, leaving an untouched hill before the next flight.
export function coolCrater(impact, age) {
  const { scar, smoke } = impact;
  smoke.visible = age > 0 && age < 48;
  if (age <= 0 || age >= 60) {
    scar.value.set(0, 0, 0, 0);
    return;
  }
  const shock = smoothstep(age, 0, 0.18);
  const depth = shock * (1 - smoothstep(age, 22, 54));
  const char = shock * (1 - smoothstep(age, 32, 60));
  const heat = shock * Math.exp(-age * 0.045) * (1 - smoothstep(age, 21, 42));
  scar.value.set(depth, char, heat, age);
}

// Keep the outer grid spacing. Only add rows and columns across the strike
// so that even the Small hill has enough vertices to form a lip and hollow.
export function meadowGrid(grid, detailed, hit) {
  const extra = detailed ? 32 : 16;
  const segments = grid + extra;
  const plane = new THREE.PlaneGeometry(150, 150, segments, segments);
  const p = plane.attributes.position;
  const step = 150 / grid;
  function coordinate(i, centre) {
    const mid = Math.round((centre + 75) / step);
    const first = mid - Math.ceil(2.1 / step + 0.5);
    const last = mid + Math.ceil(2.1 / step + 0.5) + extra;
    if (i <= first) return i * step - 75;
    if (i >= last) return (i - extra) * step - 75;
    return centre + ((i - mid - extra / 2) * 2.1) / (last - mid - extra / 2);
  }
  for (let i = 0; i < p.count; i++) {
    p.setXYZ(i, coordinate(i % (segments + 1), hit.x), 0, coordinate(Math.floor(i / (segments + 1)), hit.z));
  }
  return plane;
}

// The same offset cuts the soil and the scorch boundary. The shallower
// east edge follows the meteor's approach.
const profile = `
  float radiusAt(vec2 p) {
    p.y *= 1.09;
    float fracture = sin(4.3*p.y+2.2*p.x)*cos(5.6*p.x-1.8*p.y);
    return length(p)*(1.+.18*fracture+.06*sin(p.x*9.+p.y*13.));
  }
`;

const noise = `
  float hash(vec2 p) {
    vec3 q = fract(p.xyx * vec3(.1031,.103,.0973));
    q += dot(q, q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
               mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
  }
`;

export function craterSurface(shader, impact) {
  shader.uniforms.uHit = { value: impact.hit };
  shader.uniforms.uScar = impact.scar;
  shader.vertexShader =
    'uniform vec3 uHit; uniform vec4 uScar; varying vec2 vStrike;\n' +
    profile +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vStrike = position.xz - uHit.xz;
      if (uScar.x > 0. && dot(vStrike,vStrike) < 5.) {
        float grit = sin(vStrike.x*7.+vStrike.y*5.) * cos(vStrike.y*9.);
        float d = radiusAt(vStrike);
        float lip = 1.-smoothstep(.02,.47,abs(d-1.18));
        float pit = 1.-smoothstep(.28,1.18,d);
        transformed.y += uScar.x*((.22+.135*grit-.084*vStrike.x)*lip-(.54+.06*grit)*pit);
      }
    `,
    );
  shader.fragmentShader =
    'uniform vec4 uScar; varying vec2 vStrike;\n' +
    profile +
    noise +
    shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      if (uScar.y > 0. && dot(vStrike,vStrike) < 5.76) {
        float ash = noise(vStrike*7.2);
        float cinders = noise(vStrike*25.3);
        float rock = noise(vStrike*3.1);
        float d = radiusAt(vStrike)+.31*(ash-.5)+.13*(cinders-.5);
        float burn = uScar.y*(1.-smoothstep(1.49,2.19,d));
        float hotBed = smoothstep(.19,.81,rock+.34*ash-.23);
        float coal = smoothstep(.48,.89,.55*cinders+.45*ash);
        float seam = 1.-smoothstep(.018,.105,abs(cinders-.24));
        float pulse = .78+.22*sin(uScar.w*3.1+vStrike.x*13.+vStrike.y*7.);
        float heat = uScar.z*pulse*hotBed*(1.-smoothstep(1.27,1.9,d));
        float hot = heat*(.05+coal*1.75+.46*seam);
        vec3 soil = vec3(.006,.004,.009)+vec3(.092,.061,.057)*ash*cinders;
        soil += hot*vec3(4.9,.54,.03) + hot*hot*vec3(.96,.86,.15);
        outgoingLight = mix(outgoingLight, soil, burn);
      }
      #include <opaque_fragment>
    `,
    );
}

// Sink scorched blades into the soil. Roots in the hollow stay below the
// displaced surface until the earth has settled.
export function scorchBlades(shader, impact) {
  shader.uniforms.uHit = { value: impact.hit };
  shader.uniforms.uScar = impact.scar;
  shader.vertexShader =
    'uniform vec3 uHit; uniform vec4 uScar;\n' +
    shader.vertexShader.replace(
      '#include <project_vertex>',
      `
      vec2 delta = position.xz-uHit.xz;
      if (uScar.y > 0. && dot(delta, delta)<6.25) {
        float burn = uScar.y*(1.-smoothstep(1.48,2.39,length(delta)));
        transformed.y -= burn*.68 + uScar.x*.64*max(0.,1.-dot(delta,delta)*.49);
        vColor.rgb *= 1.-.92*burn;
      }
      #include <project_vertex>
    `,
    );
}

// Staggered camera-facing puffs share one draw. Centres rise in world
// space, then drift with the breeze. No CPU-side particle updates.
export function plume(env, hit, scar, detailed) {
  const count = detailed ? 15 : 8;
  const geometry = new THREE.PlaneGeometry(1, 1);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { scar },
    vertexShader: `
      uniform vec4 scar;
      varying vec2 local;
      varying vec3 mist;
      void main() {
        float id = float(gl_InstanceID);
        float t = scar.w;
        float start = id * (4.8 / ${count}.);
        float age = mod(max(0.,t-start),4.8)/4.8;
        float wind = sin(t*1.35 + id*2.38);
        float lift = age*(3.9+.45*sin(id*7.1));
        vec3 centre = vec3(age*(1.96*age+.39*wind), lift-.12, .28*cos(id*3.2+t));
        vec4 view = modelViewMatrix * vec4(centre,1.);
        view.xy += position.xy*(.68+age*2.45)*length(modelMatrix[0].xyz);
        gl_Position = projectionMatrix*view;
        local = uv*2.-1.;
        float density = smoothstep(0.,.13,age)*(1.-smoothstep(.21,1.,age));
        mist = vec3(density*(1.-smoothstep(6.,48.,t)), scar.z*(1.-age), id*1.63+t*.48);
      }`,
    fragmentShader: `
      varying vec2 local;
      varying vec3 mist;
      ${noise}
      void main() {
        vec2 q = local*2.4+vec2(mist.z,-mist.z);
        float n = .62*noise(q)+.38*noise(2.7*q+mist.z);
        float edge = 1.-smoothstep(.03,.95,dot(local,local)+.47*(n-.5));
        float alpha = edge*mist.x*(.24+.86*n)*${detailed ? '.32' : '.53'};
        vec3 ash = mix(vec3(.065,.055,.102),vec3(.38,.41,.65),n);
        gl_FragColor = vec4(ash+vec3(.69,.18,.03)*mist.y*mist.y,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const smoke = new THREE.InstancedMesh(geometry, material, count);
  smoke.name = 'Meteor smoke';
  smoke.position.copy(hit);
  smoke.boundingSphere = new THREE.Sphere(new THREE.Vector3(1, 2, 0), 5);
  smoke.visible = false;
  env.add(smoke);
  return smoke;
}
