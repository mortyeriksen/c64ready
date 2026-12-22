// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';
import { fetchSceneAsset } from './virtual-scene-common.js';

const BASE = (import.meta.env?.BASE_URL || '/') + 'models/';
const SURFACES = BASE + 'ik_surfaces.webp';
const RELIEF = BASE + 'ik_relief.webp';

export function materialFiles(large) {
  return large ? [SURFACES, RELIEF] : [SURFACES];
}

function tile() {
  const map = new THREE.Texture();
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

async function readTile(group, url, map) {
  try {
    const blob = await fetchSceneAsset(url);
    const image = await createImageBitmap(blob, { colorSpaceConversion: 'none' });
    if (!group.parent) { image.close(); return false; }
    map.image = image;
    map.needsUpdate = true;
    return true;
  } catch (e) {
    console.warn('IK+ Sunset: material unavailable.', url, e);
    return false;
  }
}

// One linear tile holds timber fibres in red, stone grain in green and the
// pebble bed in blue. The shader key separates materials using the same map.
const finish = {
  granite: `
    vec3 grain = texture2D(map, vMapUv).rgb;
    float lichen = smoothstep(.64,.9,grain.g) * (1.-smoothstep(.13,.65,vMapUv.y));
    float crack = 1.-smoothstep(.0,.018,abs(grain.g-.25-vMapUv.x*.36));
    diffuseColor.rgb *= (.54+1.08*grain.g)*(1.-.32*crack);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.082,.096,.034), lichen*.7);
    diffuseColor.rgb *= .71 + .29*smoothstep(.03,.35,vMapUv.y+grain.g*.12);`,
  wood: `
    float fibre = texture2D(map, vMapUv).r;
    float lip = min(vMapUv.y,1.-vMapUv.y);
    diffuseColor.rgb *= .38 + 1.4*fibre;
    diffuseColor.rgb += vec3(.052,.023,.009)*(1.-smoothstep(.0,.045,lip))*fibre;`,
  lacquer: `
    vec2 edge = min(vMapUv,1.-vMapUv);
    float wear = 1.-smoothstep(.0,.065,min(edge.x,edge.y));
    vec3 grain = texture2D(map, vMapUv).rgb;
    float fibre = texture2D(map, vMapUv*vec2(3.7,1.2)).r;
    diffuseColor.rgb *= .19+.92*grain.r+.72*fibre;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.238,.084,.028), wear*smoothstep(.46,.72,grain.g));`,
  post: `
    vec3 grain = texture2D(map, vMapUv.yx*vec2(1.7,1.)).rgb;
    float tide = smoothstep(.05,.21,vMapUv.y+.042*grain.g);
    float fibre = texture2D(map, vMapUv.yx*vec2(3.2,2.)+grain.gr*.017).r;
    float cracks = smoothstep(.615,.82,fibre)*smoothstep(.47,.69,grain.g);
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.186,.065,.019),cracks);
    float pores = texture2D(map, vMapUv.yx*vec2(6.4,4.)).r;
    diffuseColor.rgb *= (.33+1.19*fibre)*(.65+.7*pores);
    diffuseColor.rgb *= (.27+1.42*grain.r)*(.28+.72*tide);
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.19,.078,.029),smoothstep(.613,.886,grain.g)*(.86-.58*tide));`,
  brass: `
    vec3 grain = texture2D(map, vMapUv).rgb;
    diffuseColor.rgb = mix(diffuseColor.rgb*(.64+.86*grain.r),vec3(.043,.139,.106),smoothstep(.51,.79,grain.g));`,
  candle: `
    vec2 uv = vMapUv-.5;
    float noise = texture2D(map, vMapUv).g;
    float flicker = sin(dusk.z*7.+noise*.77);
    uv.y += .113;
    uv.x += (.031*flicker+.021*sin(dusk.z*2.3))*uv.y;
    float flame = 1.-smoothstep(.071,.122,length(vec2(uv.x*(1.+uv.y*1.63),uv.y*.42)));
    float glow = exp(-4.2*length(uv));
    totalEmissiveRadiance *= (.32+.77*glow)*(.73+.59*noise);
    totalEmissiveRadiance += vec3(1.4,1.15,.54)*flame;
    diffuseColor.rgb *= .68;`,
  paper: `
    vec2 panel = vMapUv-.5;
    float fibre = texture2D(map, vMapUv).g;
    float flame = 1.-smoothstep(.02,.36,dot(panel,panel));
    totalEmissiveRadiance *= (.28+.66*flame)*(.69+.62*fibre);
    diffuseColor.rgb *= .51+.43*fibre;`,
};

export function finishes(group, dusk) {
  const map = tile();
  const loaded = readTile(group, SURFACES, map);
  group.userData.disposeScene = () => map.image?.close();
  function coat(material, kind) {
    material.map = map;
    material.customProgramCacheKey = () => 'ik-' + kind;
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', finish[kind]);
      if (kind === 'candle') {
        shader.uniforms.dusk = dusk;
        shader.fragmentShader = 'uniform vec4 dusk;\n' + shader.fragmentShader;
      }
      if (kind === 'post' || kind === 'lacquer') {
        shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
          #include <roughnessmap_fragment>
          roughnessFactor = clamp(.58 + .36*(grain.g-fibre),.31,.86);`);
      } else if (kind === 'brass') {
        shader.fragmentShader = shader.fragmentShader.replace('#include <metalnessmap_fragment>', `
          #include <metalnessmap_fragment>
          float patina = smoothstep(.51,.79,grain.g);
          metalnessFactor *= 1.-.78*patina;
          roughnessFactor = .31+.49*patina;`);
      }
    };
    return material;
  }
  return { coat, loaded, map };
}

// Relief is authored independently from colour. RG stores the tangent
// normal, B stores roughness. One sample supplies both on the detailed path.
export async function stoneRelief(group, material) {
  const relief = tile();
  if (!await readTile(group, RELIEF, relief)) return;
  relief.repeat.set(11, 6);
  relief.anisotropy = 4;
  material.normalMap = relief;
  material.needsUpdate = true;
}

export function lightPaving(material, dusk) {
  material.onBeforeCompile = shader => {
    shader.uniforms.dusk = dusk;
    shader.vertexShader = 'attribute float pool; varying vec2 terrace;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nterrace=vec2(pool,uv.y);');
    shader.fragmentShader = 'varying vec2 terrace; uniform vec4 dusk;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `
        #include <map_fragment>
        float damp = smoothstep(.79,1.04,terrace.y + .085*diffuseColor.r);
        diffuseColor.rgb *= 1.-.31*damp;`)
      .replace('#include <normal_fragment_maps>', `
        #ifdef USE_NORMALMAP
          vec3 relief = texture2D(normalMap,vNormalMapUv).rgb;
          vec2 slope = relief.rg*2.-1.;
          normal = normalize(tbn*vec3(slope, sqrt(max(0.,1.-dot(slope,slope)))));
          roughnessFactor = clamp(relief.b,.54,.97);
        #endif
        roughnessFactor -= .12*damp;`)
      .replace('#include <opaque_fragment>', `
        outgoingLight+=terrace.x*vec3(.36,.135,.03)*(.34+dusk.y)*dusk.w;
        #include <opaque_fragment>`);
  };
}

// Bind the water glint only while this scene owns the shared hardware.
// The material, LED groups and original shader hooks survive scene switches.
export function lightCase(model, box, dusk) {
  const originals = new Map();
  model?.traverse(mesh => {
    if (!mesh.isMesh) return;
    const m = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!m?.isMeshStandardMaterial || originals.has(m)) return;
    if (m.name !== 'computer_main_body' && m.name !== 'monitor_white' &&
        !(m.name === 'peripherals' && /1541/i.test(mesh.parent?.name))) return;
    const compile = m.onBeforeCompile, key = m.customProgramCacheKey;
    const program = m.customProgramCacheKey();
    originals.set(m,{ compile, key });
    m.customProgramCacheKey = () => program + ':ik-bay';
    m.onBeforeCompile = function(shader,renderer) {
      compile.call(this,shader,renderer);
      shader.uniforms.dusk = dusk;
      shader.uniforms.deckY = { value: box.min.y };
      shader.vertexShader = 'varying vec3 vCase;\n' + shader.vertexShader
        .replace('#include <project_vertex>', `
          #include <project_vertex>
          vCase=(modelMatrix*vec4(transformed,1.)).xyz;`);
      shader.fragmentShader = 'varying vec3 vCase; uniform vec4 dusk; uniform float deckY;\n' + shader.fragmentShader
        .replace('#include <opaque_fragment>', `
          float low = 1.-smoothstep(.0,.56,vCase.y-deckY);
          float wave = sin(vCase.x*8.+dusk.z*.71)+cos(vCase.z*6.3-dusk.z*.64+vCase.y*9.);
          vec3 bounce = mix(vec3(.041,.021,.012),vec3(.009,.021,.049),dusk.y);
          outgoingLight+=bounce*low*smoothstep(.65,2.,wave);
          #include <opaque_fragment>`);
    };
    m.needsUpdate = true;
  });
  return () => {
    for (const [m, saved] of originals) {
      m.onBeforeCompile = saved.compile;
      m.customProgramCacheKey = saved.key;
      m.needsUpdate = true;
    }
    originals.clear();
  };
}
