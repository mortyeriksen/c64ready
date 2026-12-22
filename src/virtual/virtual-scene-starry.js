// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { fetchSceneAsset, wantsLargeModels } from './virtual-scene-common.js';
import { addCrtLight, animateCrtLight } from './virtual-crt-light.js';

const BASE = (import.meta.env?.BASE_URL || '/') + 'models/';
const PLAIN_YAW = -Math.PI / 4;
const files = (large = wantsLargeModels()) => {
  const size = large ? '' : '_small';
  return [BASE + 'starry' + size + '.glb', BASE + 'starry_sky' + size + '.webp', BASE + 'starry_ground' + size + '.webp'];
};

// The plain stays level under the whole rig. The same falloff carries the
// rocks and the grid down to the horizon without tilting the computer.
const slope = 'float drop(float r){float d=max(0.,r-7.);return .30*d*d/(d+5.);}';
const tint = `
  uniform vec3 uTint;
  vec3 haze(){return vec3(.265,.431,.598)*mix(uTint,vec3(1.),.32);}
`;

const skyLookup = `
  uniform sampler2D uSky;
  uniform bool uHasSky;
  vec3 lookup(vec3 ray){
    float az=atan(ray.x,-ray.z);
    float el=asin(clamp(ray.y,-1.,1.));
    float v=clamp((el+.29)/1.8607963,0.,1.);
    vec2 uv=vec2(.5+(az+.56*sin(az))*.15915494,v+.16552114*sin(3.141593*v));
    vec2 dx=dFdx(uv), dy=dFdy(uv);
    dx.x-=round(dx.x); dy.x-=round(dy.x);
    if(!uHasSky) return mix(haze(),vec3(.012,.022,.065),smoothstep(.0,.35,v));
    // Cool the dust lanes and their reflection while preserving white highlights.
    vec3 c=textureGrad(uSky,uv,dx,dy).rgb;
    float dust=max(0.,c.r-c.g);
    return vec3(.84*c.r-.53*dust,.94*c.g+.20*c.b+.39*dust,1.09*c.b+.29*dust);
  }
`;

function dome(uniforms) {
  // The panorama concentrates texels around the planet and the horizon.
  // Its lookup and the star positions use the same local sky coordinates.
  const sky = new THREE.Mesh(new THREE.SphereGeometry(550, 40, 24), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false,
    vertexShader: `
      varying vec3 vDir;
      void main(){
        vDir=position;
        gl_Position=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.);
      }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uSatellite;
      ${tint}
      ${skyLookup}
      void main(){
        vec3 ray=normalize(vDir);
        vec3 c=lookup(ray);
        c*=mix(uTint,vec3(1.),smoothstep(.28,.86,c.b));
        vec3 delta=ray-uSatellite;
        c+=vec3(.68,.83,.99)*exp(-dot(delta,delta)*520000.);
        gl_FragColor=vec4(c,1.);
      }`,
  }));
  sky.frustumCulled = false;
  sky.renderOrder = 1;
  return sky;
}

function plain(uniforms, detailed) {
  // Keep the contact map flat and roll off gently into the mist.
  const radii = [0, 7, 8, 10, 13, 18, 26, 42, 75, 224];
  const geo = new THREE.RingGeometry(0, radii.length - 1, 112, radii.length - 1);
  const p = geo.attributes.position;
  for (let i = 113; i < p.count; i++) {
    const ring = Math.floor(i / 113), k = radii[ring] / ring;
    p.setXY(i, p.getX(i) * k, p.getY(i) * k);
  }
  const mat = new THREE.ShaderMaterial({
    uniforms, defines: detailed ? { DETAILED: 1 } : {},
    vertexShader: `
      varying vec2 vP;
      varying vec3 vEye;
      ${slope}
      void main(){
        vP=position.xy;
        vEye=vec3(modelMatrix*vec4(vP,0.,1.))-cameraPosition;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,-drop(length(vP)),1.);
      }`,
    fragmentShader: `
      varying vec2 vP;
      varying vec3 vEye;
      uniform sampler2D uGround;
      uniform bool uHasGround;
      uniform vec3 uSpill;
      uniform vec2 uFacing;
      uniform vec2 uGrid;
      uniform vec3 uTime;
      ${tint}
      #ifdef DETAILED
        ${skyLookup}
      #endif
      void main(){
        vec2 p=vP*vec2(1.,-1.);
        float d=length(p);
        vec2 uv=p/14.+.5;
        vec4 tex=uHasGround?texture2D(uGround,uv):vec4(.37,.37,.37,1.);
        float ao=mix(tex.a,1.,smoothstep(6.,6.95,max(abs(p.x),abs(p.y))));
        float grain=tex.r;
        #ifdef DETAILED
          float micro=texture2D(uGround,uv.yx*3.4).r;
          grain+=.36*(micro-.37);
        #endif
        // Rotate the luminous grid independently of the baked contact shadows.
        vec2 local=vec2(dot(p,vec2(uGrid.x,-uGrid.y)),dot(p,uGrid.yx));
        vec2 cell=(local+vec2(1.32,-.8))/3.8;
        vec2 dist=abs(fract(cell+.5)-.5)*3.8;
        float line=min(dist.x,dist.y);
        float width=max(.005,fwidth(line));
        float core=(1.-smoothstep(.006,.006+width,line))*min(1.,.019/width);
        float edge=exp(-line*13.)*.22+exp(-line*3.2)*.065;
        float sweep=abs(fract(d/56.-uTime.x*.032)-.5);
        float scan=exp(-sweep*sweep*570.);
        float rough=max(.1,1.+(grain-.37)*2.55);
        vec3 ground=vec3(.045,.095,.146)*rough;
        vec3 blue=vec3(.38,.79,1.)*uTint;
        ground+=blue*(core*.7+edge*rough)*(.75+scan*.45)*(1.-smoothstep(9.,52.,d));
        vec2 q=(p-vec2(0.,1.15))*vec2(.31,.51);
        ground+=uSpill*exp(-dot(q,q))*.115*rough;
        // Grazing starlight and the underside of the luminous inlay.
        float polish=smoothstep(.32,.49,tex.r)*.75;
        vec3 viewDir=normalize(vEye);
        float fresnel=1.-abs(viewDir.y);
        vec2 shift=dist+.036*vec2(dot(viewDir.xz,vec2(uGrid.x,-uGrid.y)),dot(viewDir.xz,uGrid.yx));
        float inset=exp(-abs(min(shift.x,shift.y))*47.);
        ground+=blue*inset*polish*.36;
        #ifdef DETAILED
          vec3 bounce=reflect(viewDir,vec3(0.,1.,0.));
          bounce.xz=vec2(dot(bounce.xz,vec2(uFacing.x,-uFacing.y)),dot(bounce.xz,uFacing.yx));
          bounce.y+=(micro-.37)*.028;
          ground+=lookup(bounce)*uTint*polish*(.19+.95*fresnel*fresnel);
        #else
          ground+=blue*polish*fresnel*.052;
        #endif
        // Thin rime clings to the rough stone, away from the warm equipment.
        float frost=smoothstep(.405,.563,grain)*smoothstep(1.4,6.,d);
        ground+=vec3(.14,.2,.255)*frost;
        ground*=.09+.91*ao;
        float fog=smoothstep(7.,45.,d);
        #ifdef DETAILED
          fog+=smoothstep(11.,60.,d)*.49*(texture2D(uGround,p*.021+uTime.x*.0006).g-.37);
        #endif
        gl_FragColor=vec4(mix(ground,haze(),clamp(fog*.89,0.,1.)),1.);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

// Follow only the upper shell triangles. The layer belongs to the scenery,
// so the model, LED groups and animated keys remain untouched in other views.
function caseFrost(model, uniforms, detailed) {
  const vertices = [], indices = [];
  const point = new THREE.Vector3(), normal = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  model.updateWorldMatrix(true, true);
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    const grouped = Array.isArray(mesh.material);
    const mat = grouped ? mesh.material[0] : mesh.material;
    if (!mat) return;
    const body = mat.name === 'computer_main_body';
    const parent = mesh.parent?.name;
    const monitor = mat.name === 'monitor_white' && /1702/i.test(parent);
    const peripheral = mat.name === 'peripherals';
    const stick = peripheral && /joystick/i.test(parent);
    const power = peripheral && /power_adapter/i.test(parent);
    if (!body && !monitor && !stick && !power && !(peripheral && /1541/i.test(parent))) return;
    const { attributes: { position, normal: normals }, index } = mesh.geometry;
    if (!index || !normals) return;
    normalMatrix.getNormalMatrix(mesh.matrixWorld);
    // Local edges follow the rotated joystick. Its deck sits between
    // the sloped fire button and the raised rubber collar.
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const { min, max } = mesh.geometry.boundingBox;
    const height = max.y - min.y;
    const lower = min.y + height * (stick ? .318 : body ? .42 : power ? .89 : .91);
    const upper = stick ? min.y + height * .356 : max.y;
    const scale = stick || power ? 1.8 : 1;
    const inset = power ? (max.z - min.z) * .10 : 0;
    const ids = new Int32Array(position.count).fill(-1);
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i);
      if (point.y < lower || point.y > upper) continue;
      const { x, z } = point;
      point.applyMatrix4(mesh.matrixWorld);
      normal.fromBufferAttribute(normals, i).applyNormalMatrix(normalMatrix);
      ids[i] = vertices.length / 8;
      vertices.push(point.x, point.y, point.z, normal.y,
        (x - min.x) * scale, (max.x - x) * scale,
        (z - min.z - inset) * scale, (max.z - z - inset) * scale);
    }
    // On meshes with LED lenses only group zero is the plastic shell.
    const shell = grouped && mesh.geometry.groups.find(group => group.materialIndex === 0);
    if (grouped && !shell) return;
    const start = shell ? shell.start : 0;
    const end = shell ? start + shell.count : index.count;
    for (let i = start; i < end; i += 3) {
      const a = ids[index.getX(i)], b = ids[index.getX(i + 1)], c = ids[index.getX(i + 2)];
      if (a < 0 || b < 0 || c < 0) continue;
      if (Math.max(vertices[a * 8 + 3], vertices[b * 8 + 3], vertices[c * 8 + 3]) > .16) indices.push(a, b, c);
    }
  });
  if (!indices.length) return null;
  const geo = new THREE.BufferGeometry();
  const data = new THREE.InterleavedBuffer(new Float32Array(vertices), 8);
  geo.setAttribute('position', new THREE.InterleavedBufferAttribute(data, 3, 0));
  geo.setAttribute('up', new THREE.InterleavedBufferAttribute(data, 1, 3));
  geo.setAttribute('edges', new THREE.InterleavedBufferAttribute(data, 4, 4));
  geo.setIndex(indices);
  const material = new THREE.ShaderMaterial({
    uniforms, defines: detailed ? { DETAILED: 1 } : {},
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    vertexShader: `
      attribute float up;
      attribute vec4 edges;
      varying vec4 vEdges;
      varying vec3 vSurface;
      void main() {
        vEdges=edges;
        vSurface=vec3(position.x,position.z-.45*position.y,up);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D uGround;
      uniform bool uHasGround;
      uniform vec3 uTint;
      varying vec4 vEdges;
      varying vec3 vSurface;
      void main() {
        vec2 p=vSurface.xy;
        vec2 edge=min(vEdges.xz,vEdges.yw);
        float corner=1.-smoothstep(.1,.62,max(edge.x,edge.y));
        float field=texture2D(uGround,p*.028).r-.37;
        float grain=texture2D(uGround,p.yx*.47).r-.37;
        #ifdef DETAILED
          grain+=.65*(texture2D(uGround,p*.118).r-.37);
        #endif
        float slope=clamp(field*1.2+grain*.85,-.24,.22);
        float top=smoothstep(.14,.32,vSurface.z)*smoothstep(.31,.89,vSurface.z+slope);
        float rim=1.-smoothstep(.0,.24,min(edge.x,edge.y)-field*1.12-grain*.54-corner*.098);
        float crystals=smoothstep(-.04,.165,field+grain*1.2+corner*.042);
        float amount=top*rim*(.09+.79*crystals);
        vec3 ice=vec3(.74,.9,1.)*mix(vec3(1.),uTint,.21);
        gl_FragColor=vec4(ice,uHasGround?amount:0.);
      }`,
  });
  const frost = new THREE.Mesh(geo, material);
  frost.name = 'Case frost';
  return frost;
}

function basalt(uniforms, detailed) {
  return new THREE.ShaderMaterial({
    uniforms, vertexColors: true, side: THREE.DoubleSide,
    defines: detailed ? { DETAILED: 1 } : {},
    vertexShader: `
      varying vec3 vRock, vP;
      uniform vec4 uOrigin;
      ${slope}
      void main(){
        vRock=color;
        vec4 world=modelMatrix*vec4(position,1.);
        vP=(world.xyz-uOrigin.xyz)*uOrigin.w;
        world.y-=drop(length(vP.xz))/uOrigin.w;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `
      varying vec3 vRock, vP;
      uniform sampler2D uGround;
      uniform vec3 uTime;
      ${tint}
      void main(){
        float high=max(0.,vP.y);
        float glint=vRock.r+.62*vRock.g;
        float mist=exp(-high*.19)*(.99+.22*sin(vP.x*.41+vP.z*.23+uTime.x*.031));
        // The green vertex channel marks exposed ledges on the basalt.
        float frost=min(.49,vRock.g*.68)+smoothstep(4.,21.,high)*.34;
        #ifdef DETAILED
          vec3 normal=normalize(cross(dFdx(vP),dFdy(vP)));
          vec2 uv=vec2(vP.x+.65*vP.z,vP.y+.2*vP.z);
          float vein=texture2D(uGround,uv*.082).r;
          glint*=max(.06,.81+dot(normal,vec3(.57,.24,-.34))+4.2*(vein-.37));
          float fault=texture2D(uGround,uv*vec2(.062,.21)).r;
          float ore=smoothstep(.45,.59,vein)*smoothstep(.34,.46,fault);
          glint+=.81*ore;
          frost+=.14*normal.y+1.86*(vein-.37)+1.35*(fault-.37);
          float bank=texture2D(uGround,vP.xz*.019+vec2(uTime.x*.00074,0.)).g;
          mist+=.39*exp(-abs(high-2.4-(bank-.37)*12.)*.53);
        #endif
        vec3 rock=vec3(.019,.039,.085)+vec3(.18,.32,.465)*glint;
        vec3 ice=vec3(.19,.32,.41)+vec3(.52,.58,.59)*min(glint,1.);
        rock=mix(rock,ice,smoothstep(.28,.88,frost)*smoothstep(1.25,6.,high));
        float air=mix(.19,.025,vRock.b)+mist*.86;
        gl_FragColor=vec4(mix(rock*uTint,haze(),min(.91,air)),1.);
      }`,
  });
}

// Approximate asterisms in local angular coordinates, in radians.
const patterns = [
  // Orion, with the three stars of the belt.
  [-.49, .015, [[-.061,.068],[.045,.055],[-.026,.006],[0,0],[.026,-.006],[-.05,-.062],[.059,-.074]]],
  // The Plough and Cassiopeia.
  [1.85, .1, [[-.18,.061],[-.11,.073],[-.072,.046],[-.022,.031],[.069,.045],[.059,-.023],[-.011,-.025]]],
  [-2.64, .03, [[-.1,.031],[-.05,-.024],[0,.006],[.048,-.035],[.09,.036]]],
];

function stars(count, clock) {
  let seed = 1984;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const data = new Float32Array(count * 3), props = new Float32Array(count * 3);
  let i = 0;
  const put = (az, el, size) => {
    const x = Math.sin(az) * Math.cos(el), y = Math.sin(el), z = -Math.cos(az) * Math.cos(el);
    if (x * .2937 - y * .07792 - z * .9527 > .996) return;
    data[i] = x; data[i + 1] = y; data[i + 2] = z;
    props[i++] = size; props[i++] = rand(); props[i++] = rand() * 6.28;
  };
  for (const [az, el, points] of patterns) for (const [x, y] of points) put(az + x, el + y, 4.8 + rand());
  while (i < data.length) {
    const az = (rand() - .5) * 2 * Math.PI;
    const el = Math.asin(rand() * 1.26 - .26);
    put(az, el, .84 + rand() ** 4 * 1.6 + rand() ** 90 * 2.35);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(data, 3));
  geo.setAttribute('aProps', new THREE.BufferAttribute(props, 3));
  const field = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: { uTime: clock }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: `
      uniform vec3 uTime;
      attribute vec3 aProps;
      varying vec3 vColor;
      varying float vFlare;
      void main(){
        float power=(.89+.11*sin(uTime.x*(.4+aProps.y)+aProps.z))*smoothstep(-.26,-.075,position.y);
        vFlare=smoothstep(3.82,5.,aProps.x);
        vColor=mix(vec3(.46,.71,1.),vec3(1.,.68,.42),aProps.y*aProps.y)*power*min(1.3,aProps.x*.42);
        gl_Position=projectionMatrix*vec4(mat3(modelViewMatrix)*(position*540.),1.);
        gl_PointSize=aProps.x*(1.53+vFlare*1.96);
      }`,
    fragmentShader: `
      varying vec3 vColor;
      varying float vFlare;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float falloff=dot(p,p);
        float flare=vFlare*exp(-min(abs(p.x),abs(p.y))*64.-falloff*13.);
        gl_FragColor=vec4(vColor,exp(-falloff*(18.+vFlare*131.))+.77*flare);
      }`,
  }));
  field.frustumCulled = false;
  return field;
}

// The truss, solar arrays and docking modules share a single draw. The
// station follows the same observer-centred frame as the distant stars.
function orbitalStation(clock) {
  const positions = [], colors = [];
  const panel = (x, y, width, height, shade) => {
    for (const [i, j] of [[0,0],[1,0],[0,1],[1,0],[1,1],[0,1]]) {
      positions.push(x + (i - .5) * width, y + (j - .5) * height, 0);
      colors.push(...shade);
    }
  };
  const steel = [.21,.27,.35], lit = [.81,.9,1], dark = [.012,.024,.052];
  panel(0, 0, 30, 1.1, steel);
  panel(0, 0, 4, 7.5, dark);
  panel(0, 3.6, 4, .78, lit);
  panel(0, 5, .72, 3, steel);
  panel(-2, 1.2, 1.1, 3.8, lit);
  for (const sign of [-1, 1]) {
    panel(sign * 4, 0, 2.7, 3.1, steel);
    for (let j = 0; j < 3; j++) {
      const x = sign * (7 + 3.36 * j);
      panel(x, 0, 2.84, 12, dark);
      panel(x, 5.8, 2.84, .43, [.59,.73,.92]);
      panel(x, 0, .27, 11.6, steel);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const station = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: { uTime: clock }, vertexColors: true, depthWrite: false, transparent: true,
    vertexShader: `
      uniform vec3 uTime;
      varying vec3 vTint;
      void main(){
        float a=(uTime.x-42.)*.013089969;
        float h=-.065+.15*sin(a);
        float az=.299+a;
        vec3 dir=vec3(sin(az)*cos(h),sin(h),-cos(az)*cos(h));
        vec4 p=vec4(mat3(modelViewMatrix)*dir,1.);
        p.xy+=mat2(.966,.259,-.259,.966)*position.xy*.00111;
        gl_Position=projectionMatrix*vec4(p.xyz*430.,1.);
        vTint=color*(.78+.4*pow(abs(cos(a*8.)),24.));
      }`,
    fragmentShader: `
      varying vec3 vTint;
      void main(){ gl_FragColor=vec4(vTint,1.); }`,
  }));
  station.frustumCulled = false;
  station.renderOrder = 2;
  station.name = 'Orbital station';
  return station;
}

function meteor(sky, clock) {
  const pos = new Float32Array(26 * 3), geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 110);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: clock },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform vec3 uTime;
      varying float vAlpha;
      void main(){
        vAlpha=1.-float(gl_VertexID)/26.;
        float seed=fract(float(gl_VertexID)*.618);
        vec3 trail=position;
        float spread=(1.-vAlpha)*uTime.z;
        trail.xy+=vec2(seed-.5,fract(seed*13.)-.5)*spread*9.;
        vAlpha*=1.-smoothstep(.42,1.,uTime.z+seed*.24)*(1.-vAlpha);
        gl_PointSize=gl_VertexID==0?6.:3.8*vAlpha;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(trail,1.);
      }`,
    fragmentShader: `
      uniform vec3 uTime;
      varying float vAlpha;
      void main(){
        vec2 p=gl_PointCoord-.5;
        gl_FragColor=vec4(.77,.9,1.,exp(-dot(p,p)*14.)*uTime.y*vAlpha*vAlpha);
      }`,
  });
  const obj = new THREE.Points(geo, mat);
  sky.add(obj);
  obj.visible = false;
  const dir = new THREE.Vector3();
  const m = { obj, mat, dir, life: 0, maxLife: 1, speed: 0 };
  return { meteor: m, spawn: spawnMeteor };
}

function spawnMeteor() {
  const m = this.meteor, { obj, dir, mat } = m;
  const geo = obj.geometry;
  const az = (Math.random() - .5) * 2 * Math.PI, el = -.03 + Math.random() * .32;
  obj.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).multiplyScalar(470);
  dir.set(Math.cos(az), -.42 - Math.random() * .4, Math.sin(az)).normalize();
  const xyz = geo.attributes.position.array;
  for (let j = 0; j < 26; j++) {
    const offset = -j * 1.74;
    xyz[j * 3] = dir.x * offset;
    xyz[j * 3 + 1] = dir.y * offset;
    xyz[j * 3 + 2] = dir.z * offset;
  }
  geo.attributes.position.needsUpdate = true;
  m.speed = 165 + Math.random() * 45;
  m.life = 0;
  m.maxLife = 1.1 + Math.random() * .65;
  mat.uniforms.uTime.value.y = 0;
  obj.visible = true;
}

function loadMaps(g, sky, uniforms, detailed, assets) {
  const [model, panorama, ground] = assets;
  const ridges = fetchSceneAsset(model).then(bytes => new GLTFLoader().parseAsync(bytes, BASE)).then(({ scene }) => {
    scene.traverse(o => {
      if (!o.isMesh) return;
      o.material.dispose();
      if (!g.parent) { o.geometry.dispose(); return; }
      o.material = basalt(uniforms, detailed);
      o.frustumCulled = false;
    });
    if (g.parent) sky.add(scene);
  }).catch(e => console.warn('Starry Plain: terrain unavailable.', e));
  const load = (url, map, ready) => fetchSceneAsset(url).then(blob => createImageBitmap(blob, {
    premultiplyAlpha: 'none', colorSpaceConversion: 'none',
  })).then(bitmap => {
    if (!g.parent) { bitmap.close(); return; }
    const tex = new THREE.Texture(bitmap);
    tex.flipY = false;
    tex.wrapS = THREE.RepeatWrapping;
    if (url === ground) tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    uniforms[map].value = tex;
    uniforms[ready].value = true;
  }).catch(e => console.warn('Starry Plain: texture unavailable.', url, e));
  return Promise.all([ridges, load(panorama, 'uSky', 'uHasSky'), load(ground, 'uGround', 'uHasGround')]);
}

export const scene = {
  name: 'Starry Plain', css: 'scene-night', envInt: .18, basic: true, tone: 'none',
  bg: [[0, '#010208'], [1, '#03040f']],
  preload() {
    return Promise.allSettled(files().map(fetchSceneAsset));
  },

  build(g, { sphere, box, lowPower, screen, model }) {
    const large = wantsLargeModels(), detailed = large && !lowPower;
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const scale = sphere.radius / 7.736;
    const rig = new THREE.Group();
    rig.position.set(sphere.center.x, box.min.y, sphere.center.z + .97 * scale);
    rig.scale.setScalar(scale);
    g.add(rig);
    const sky = new THREE.Group();
    // The planet sits just to the right of the CRT from the playing position.
    sky.rotation.y = .7 + PLAIN_YAW;
    rig.add(sky);
    const uniforms = {
      uFacing: { value: new THREE.Vector2(Math.cos(sky.rotation.y), Math.sin(sky.rotation.y)) },
      uGrid: { value: new THREE.Vector2(Math.cos(PLAIN_YAW), Math.sin(PLAIN_YAW)) },
      uSky: { value: null }, uHasSky: { value: false },
      uGround: { value: null }, uHasGround: { value: false },
      uOrigin: { value: new THREE.Vector4(rig.position.x, rig.position.y, rig.position.z, 1 / scale) },
      uTime: { value: new THREE.Vector3() }, uTint: { value: new THREE.Vector3(1, 1, 1) },
      uSpill: { value: new THREE.Color(0) }, uSatellite: { value: new THREE.Vector3() },
    };
    const milkyWay = dome(uniforms);
    milkyWay.userData.disposeScene = () => {
      for (const map of [uniforms.uSky, uniforms.uGround]) {
        if (map.value) { map.value.dispose(); map.value.image.close(); map.value = null; }
      }
    };
    sky.add(milkyWay, stars(large ? 35000 : 8000, uniforms.uTime));
    if (!reduced) sky.add(orbitalStation(uniforms.uTime));
    rig.add(plain(uniforms, detailed));
    const frost = model && caseFrost(model, uniforms, detailed);
    if (frost) g.add(frost);
    const inlay = new THREE.PointLight(0x46acff, 1.65 * scale * scale, 6 * scale);
    inlay.position.set(-1.32, .09, .8).applyAxisAngle(THREE.Object3D.DEFAULT_UP, PLAIN_YAW);
    rig.add(inlay);
    const key = new THREE.DirectionalLight(0x9acfff, 1.28);
    key.position.set(-3, 6, 3);
    const rim = new THREE.DirectionalLight(0x92e1ff, 1.78);
    rim.position.set(3, 1.9, -8);
    sky.add(rim, rim.target);
    rig.add(key, key.target, new THREE.HemisphereLight(0x84beff, 0x1954da, .87));
    addCrtLight(g, screen, 5.4);
    g.userData.starry = {
      milkyWay, frost, uniforms, rim, inlay, inlayPower: inlay.intensity, reduced, start: performance.now() * .001,
      ...meteor(sky, uniforms.uTime), nextMeteor: 12, lastT: -1,
    };
    return loadMaps(g, sky, uniforms, detailed, files(large));
  },

  animate(g, t, powered, sample) {
    const d = g.userData.starry;
    const u = d.uniforms;
    const elapsed = d.reduced ? 0 : Math.max(0, t - d.start);
    u.uTime.value.x = elapsed;
    const angle = elapsed * (Math.PI / 240);
    // Squared three-phase weights sum to one, with smooth joins at the cycle boundary.
    const violet = (1 - 2 * Math.cos(angle + Math.PI / 3)) / 3;
    const aurora = (1 - 2 * Math.cos(angle - Math.PI / 3)) / 3;
    const v = violet * violet, a = aurora * aurora;
    u.uTint.value.set(.9 + .27 * v - .2 * a, 1 - .18 * v + .23 * a, 1.06 + .2 * v - .09 * a);
    d.rim.color.setRGB(.25 + .21 * v - .13 * a, .74 - .27 * v + .23 * a, 1);
    d.inlay.intensity = d.inlayPower * (1 + .18 * Math.cos(elapsed * .201));
    animateCrtLight(g, t, powered, sample);
    const light = g.userData.crtGlow;
    if (light) u.uSpill.value.copy(light.color).multiplyScalar(light.intensity);
    if (d.reduced) return;
    const bearing = elapsed * .012 - .56;
    u.uSatellite.value.set(Math.sin(bearing), .014, -Math.cos(bearing)).normalize();
    const dt = d.lastT < 0 ? 0 : Math.max(0, Math.min(t - d.lastT, .05));
    d.lastT = t;
    d.nextMeteor -= dt;
    if (d.nextMeteor <= 0) { d.spawn(); d.nextMeteor = 22 + Math.random() * 30; }
    const m = d.meteor;
    if (m.obj.visible) {
      m.life += dt;
      m.obj.position.addScaledVector(m.dir, m.speed * dt);
      const k = m.life / m.maxLife;
      u.uTime.value.z = k;
      u.uTime.value.y = k < .15 ? k / .15 : Math.max(0, 1 - (k - .15) / .85);
      if (k >= 1) m.obj.visible = false;
    }
  },
};
