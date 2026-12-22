// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';
import { highwayLights } from './virtual-highway-lights.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { addCrtLight, animateCrtLight } from './virtual-crt-light.js';
import { fetchSceneAsset, wantsLargeModels } from './virtual-scene-common.js';

// Electric Highway. Both rigs use the same road coordinates, with the origin
// on the ground under the monitor. Only the scenery is scaled to the C64.
const RADIUS = 7.736;
const BASE = (import.meta.env?.BASE_URL || '/') + 'models/';
const files = (large = wantsLargeModels()) => large
  ? [BASE + 'synthwave.glb', BASE + 'synthwave_sky.webp', BASE + 'synthwave_road.webp']
  : [BASE + 'synthwave_small.glb', BASE + 'synthwave_sky_small.webp', BASE + 'synthwave_road_small.webp'];

// The sunset as light: violet above, the pink horizon, the sun toward -z (u
// 0.25 in three's equirect), dark ground. Baked to a PMREM once, shared.
let envMap = null;
function neonEnvMap(renderer) {
  if (envMap) return envMap;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const x = c.getContext('2d');
  const sky = x.createLinearGradient(0, 0, 0, 64);
  [[0, '#2a1450'], [0.5, '#6a2a8c'], [0.82, '#b4467e'], [1, '#d8708a']].forEach(([o, col]) => sky.addColorStop(o, col));
  x.fillStyle = sky; x.fillRect(0, 0, 256, 64);
  const ground = x.createLinearGradient(0, 64, 0, 128);
  ground.addColorStop(0, '#5a2a5e'); ground.addColorStop(1, '#2a1a34');
  x.fillStyle = ground; x.fillRect(0, 64, 256, 64);
  // The sun only warms the light: a soft glow, no hot spot for gloss to catch.
  const sun = x.createRadialGradient(64, 58, 4, 64, 58, 34);
  sun.addColorStop(0, 'rgba(255,170,120,0.45)'); sun.addColorStop(0.5, 'rgba(255,90,140,0.25)'); sun.addColorStop(1, 'rgba(255,40,140,0)');
  x.fillStyle = sun; x.fillRect(0, 0, 256, 128);
  for (const [u, colour] of [[10, '#ff2678'], [118, '#1ceeff']]) {
    x.shadowColor = x.fillStyle = colour;
    x.shadowBlur = 7;
    x.fillRect(u, 41, 4, 28);
    x.fillRect(u - 6, 40, 16, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  envMap = pmrem.fromEquirectangular(tex).texture;
  envMap._shared = true;
  pmrem.dispose(); tex.dispose();
  return envMap;
}

// A single panorama holds the city and the ridges that overlap it.
// The level deck meets the valley haze at the horizon.
const horizonShader = `
  uniform sampler2D uSky, uRoad;
  uniform bool uHasRoad;
  uniform vec4 uOrigin;
  uniform vec2 uMotion;
  uniform bool uHasSky;
  uniform vec4 uWeather;
  uniform vec4 uAtmosphere;
  varying vec3 vRay;
  vec3 valleyHaze(vec3 ray) {
    float forward=max(0.,-ray.z)/max(.001,length(ray.xz));
    vec3 dusk=mix(vec3(.13,.055,.265),vec3(.56,.14,.38),pow(forward,32.));
    return mix(dusk,vec3(.105,.065,.274),uAtmosphere.x*.78);
  }
  vec3 horizon(vec3 ray) {
    if (!uHasSky) return mix(vec3(.8,.15,.4), vec3(.03,.02,.14), smoothstep(.0,.22,ray.y));
    float phi = atan(ray.x,-ray.z);
    // Give the road ahead and the bridge behind more space in the panorama.
    vec2 bearing=ray.xz/max(.001,length(ray.xz));
    float u=.5+(phi+.355*bearing.x*(1.-bearing.y))/6.2831853;
    float elevation=atan(max(0.,ray.y)/max(.001,length(ray.xz)));
    // Keep the towers steady. Heat ripples peak just above the rooftops
    // and fade out across the lower stripes of the sun.
    vec2 uv=vec2(u,(940.-1850.*elevation)/944.);
    #ifndef LEAN
      if(uWeather.w>0. && abs(phi)<.14 && elevation<.145) {
        float strength=mix(.000055,.00017,smoothstep(.055,.09,elevation));
        float fade=(1.-smoothstep(.09,.145,elevation))*(1.-smoothstep(.1,.14,abs(phi)));
        float shimmer=sin(elevation*252.+uMotion.y*3.)+.38*sin(elevation*487.-uMotion.y*4.);
        uv.x+=strength*fade*shimmer;
      }
    #endif
    vec4 sky=texture2D(uSky,uv);
    vec3 c=sky.rgb;
    // Cool the red end of the spectrum, keeping point lights and stars bright.
    float night=uAtmosphere.x*(1.-smoothstep(.65,1.,c.b)*smoothstep(.46,.92,c.g));
    vec3 purple=vec3(.42*c.r+.07*c.b,.42*c.g+.045*c.b,.90*c.b+.27*c.r+.20*c.g);
    c=mix(c,purple,night);
    // The panorama's alpha separates open sky from ridges and city lights.
    if(uWeather.x!=0.) {
      vec2 d=(vec2(phi,elevation)-vec2(sign(uWeather.x)*.405,.204))*vec2(5.4,7.);
      c+=vec3(.42,.49,.81)*abs(uWeather.x)*smoothstep(.56,.96,sky.a)*max(0.,1.-dot(d,d));
    }
    c=mix(c,vec3(.015,.008,.082),smoothstep(.44,.55,elevation));
    // Modulate the warm and cool window lights within the distant valley.
    if((abs(phi)<.19 || abs(phi)>2.12) && elevation<.095) {
      float light=smoothstep(.29,.62,c.g)*(1.-smoothstep(.055,.078,elevation));
      float block=floor(phi*307.)+floor(elevation*358.)*17.;
      c+=light*(.17*sin(block*23.+uMotion.y*.72)+.095*uAtmosphere.x);
    }
    // A distant pair of navigation lights follows a continuous orbit.
    float dy=elevation-uAtmosphere.z;
    if(uAtmosphere.w>0. && abs(dy)<.012) {
      float dx=3.14159265-abs(abs(phi-uAtmosphere.y)-3.14159265);
      vec2 d=vec2(dx,dy);
      vec2 wing=d-vec2(.006,0.);
      float visible=smoothstep(.56,.96,sky.a);
      c+=visible*(vec3(.57,.76,1.)*exp(-dot(d,d)*255000.)+
                  vec3(1.,.09,.07)*uAtmosphere.w*exp(-dot(wing,wing)*187000.));
    }
    if(uWeather.z>0.) {
      float tail=phi-uWeather.y;
      float gap=abs(elevation-(.20+phi*.25));
      float trail=exp(-gap*1090.-abs(tail)*9.)*smoothstep(-.004,0.,tail);
      c+=vec3(.75,.91,1.)*uWeather.z*trail*smoothstep(.56,.96,sky.a);
    }
    return mix(valleyHaze(ray),c,smoothstep(0.,.012,elevation));
  }
  float line(float d,float w){
    float aa=max(.0006,fwidth(d)*.6);
    return 1.-smoothstep(w-aa,w+aa,abs(d));
  }
  float footprint(vec2 p,vec2 center,vec2 wh,float soft){
    vec2 q=abs(p-center)-wh;
    return 1.-smoothstep(-.18,soft,length(max(q,vec2(0)))+min(0.,max(q.x,q.y)));
  }
  vec3 asphalt(vec2 p,vec3 ray) {
    vec2 road=p-vec2(0.,uMotion.x);
    vec3 grit=uHasRoad?texture2D(uRoad,road/12.).rgb:vec3(.5);
    float x=abs(p.x),dist=length(p);
    vec3 side=mix(vec3(1.,.08,.55),vec3(.08,.87,1.),smoothstep(-4.,4.,p.x));
    // Matte aggregate and worn tyre paths catch a diffuse wash of neon.
    float tracks=1.-smoothstep(.09,.4,abs(abs(x-5.)-.78)+.13*(grit.r-.5));
    float grain=.69+.46*grit.b+.16*grit.g-.15*tracks;
    #ifndef LEAN
      float fine=texture2D(uRoad,road.yx*.38).r;
      grain+=.38*(fine-.5);
    #endif
    vec3 col=vec3(.105,.086,.169)*grain;
    col*=mix(vec3(1.),vec3(.79,.8,.99),uAtmosphere.x);
    col+=side*.066*smoothstep(2.8,9.,x);
    col+=vec3(.024,.026,.066)*footprint(p,vec2(0.,1.45),vec2(1.25,.85),1.35);
    float b=abs(x-10.8);
    float wear=(grit.b-.5)*.022;
    float slot=1.-smoothstep(1.23,1.32,abs(mod(-road.y+3.5,10.)-5.)+wear);
    float atten=1.-smoothstep(35.,130.,dist);
    vec2 spacing=vec2(2.7,3.);
    vec2 grid=abs(fract(road/spacing+.5)-.5)*spacing;
    vec2 aa=max(fwidth(road)*.6,vec2(.0001));
    vec2 lines=1.-smoothstep(-aa,aa,grid-.018);
    float paint=.24+.76*smoothstep(.25,.55,grit.r+.15*(grit.g-.5));
    float g=max(lines.x,lines.y)*atten*(.44+.45*paint);
    col+=mix(vec3(.27,.14,.70),side,.48)*(.50*g+.062*exp(-min(grid.x,grid.y)*6.))*atten;
    col+=side*(.16*exp(-abs(x-7.8)/.35)+line(x-7.8,.048))*atten;
    col+=mix(side,vec3(1.),.63)*paint*slot*line(x-6.1+wear,.066)*atten;
    col+=(mix(side,vec3(1.),.51)*line(b,.085)+side*(.34*exp(-b/.5)+.12*exp(-b/1.5)))*atten;
    col+=side*.065*exp(-abs(x-6.1)/1.38)*grain;

    // Fixed contact shadows for the keyboard, monitor, drive and joystick.
    float shade=max(max(footprint(p,vec2(-.28,3.08),vec2(2.45,1.17),.49),
                        footprint(p,vec2(0,-1.73),vec2(1.96,1.73),.73)),
                    max(footprint(p,vec2(-4.45,-1.24),vec2(1.16,1.87),.57),
                        footprint(p,vec2(4.4,1.4),vec2(.84,.8),.39)));
    float ao=1.;
    if(uHasRoad && max(abs(p.x),abs(p.y))<7.) ao=texture2D(uRoad,p/14.+.5).a;
    // A narrow pool of coloured light reaches the cables and case edges.
    float pool=max(0.,1.-length(vec2(x-4.6,p.y+.8)*vec2(.31,.21)));
    col+=side*.072*pool*grain;
    col*=ao*(1.-.59*shade)*(.60+.8*grit.r);
    col*=.42+.58*smoothstep(1.2,7.,length(p*vec2(.88,.83)));
    return mix(col,valleyHaze(ray),smoothstep(40.,180.,dist));
  }
  // Integrate low mist where the viewing ray crosses the gate lights.
  // Small uses one layer and the same drifting density texture.
  vec3 mist(vec3 eye,vec3 ray,float distanceToRoad){
    if(ray.z>-.05 || !uHasRoad) return vec3(0.);
    #ifdef LEAN
      const int layers=1;
    #else
      const int layers=6;
    #endif
    vec3 glow=vec3(0.);
    for(int i=0;i<layers;i++){
      float z=-10.-(float(i)+.4)*42./float(layers);
      float t=(z-eye.z)/ray.z;
      if(t<0. || t>distanceToRoad) continue;
      vec2 xy=eye.xy+t*ray.xy;
      float beam=exp(-.25*abs(abs(xy.x)-10.9));
      vec2 drift=vec2(uMotion.y*.021,z*.075);
      float density=texture2D(uRoad,vec2(xy.x*.027,xy.y*.18)+drift).g;
      float a=(.34+beam)*smoothstep(.27,.75,density)*exp(-.81*abs(xy.y-.64));
      glow+=mix(vec3(.72,.08,.39),vec3(.21,.13,.84),smoothstep(-6.,9.,xy.x))*a*smoothstep(0.,3.,distanceToRoad-t);
    }
    return glow*mix(vec3(1.04),vec3(.55,.69,1.2),uAtmosphere.x)/float(layers);
  }
  void main(){
    vec3 ray=normalize(vRay);
    vec3 eye=(cameraPosition-uOrigin.xyz)*uOrigin.w;
    float t=eye.y/max(.0001,-ray.y);
    vec3 rgb;
    if(ray.y>=0. || eye.y<=0.) rgb=horizon(ray);
    else if(t>260.) rgb=valleyHaze(ray);
    else rgb=asphalt(eye.xz+ray.xz*t,ray);
    rgb+=mist(eye,ray,ray.y>=0.?330.:t);
    gl_FragColor=vec4(pow(max(rgb,vec3(0.)),vec3(2.2)),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function makeHorizon(origin, scale, motion, lean) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uRoad: { value: null }, uHasRoad: { value: false },
      uOrigin: { value: new THREE.Vector4(origin.x, origin.y, origin.z, 1 / scale) },
      uAtmosphere: { value: new THREE.Vector4(0, 0, 0, 0) },
      uWeather: { value: new THREE.Vector4(0, 0, 0, 0) },
      uMotion: { value: motion }, uSky: { value: null }, uHasSky: { value: false },
    },
    defines: lean ? { LEAN: 1 } : {},
    side: THREE.BackSide, depthWrite: false,
    vertexShader: `
      varying vec3 vRay;
      void main(){
        vRay=position;
        vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=p.xyww;
      }`,
    fragmentShader: horizonShader,
  });
  const sky = new THREE.Mesh(new THREE.BoxGeometry(), material);
  sky.frustumCulled = false;
  sky.renderOrder = 1;  // shade background pixels after the opaque hardware
  return sky;
}

// Both meshes carry linear vertex colours. Only the luminous trim exceeds
// the bloom threshold. Feathered additive strips keep the glow on phones.
function gateMaterial(glow, detailed, { uMotion, uOrigin }) {
  return new THREE.ShaderMaterial({
    uniforms: { uMotion, uOrigin },
    defines: !glow && detailed ? { STEEL: 1 } : {},
    vertexColors: true, side: THREE.DoubleSide, transparent: true,
    forceSinglePass: true, depthWrite: !glow,
    blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `
      uniform vec2 uMotion;
      uniform vec4 uOrigin;
      varying vec3 vTint;
      varying float vDepth;
      #ifdef STEEL
        varying vec3 vLocal;
      #endif
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        #ifdef STEEL
          vLocal=(world.xyz-uOrigin.xyz)*uOrigin.w;
        #endif
        float z=(world.z-uOrigin.z)*uOrigin.w;
        // Let the viewer look through the near side of the stage on an orbit.
        vec2 eye=cameraPosition.xz-uOrigin.xz;
        vDepth=dot(world.xz-uOrigin.xz,eye)*uOrigin.w/max(.01,length(eye));
        vec4 p=viewMatrix*world;
        float wave=cos(uMotion.y-z*.089);
        float power=${glow ? '.17+.055*wave' : 'mix(1.,1.42+.12*wave,step(.5,max(color.r,color.b)))'};
        vTint=color*power*(1.-smoothstep(62.,145.,-p.z));
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      varying vec3 vTint;
      varying float vDepth;
      #ifdef STEEL
        varying vec3 vLocal;
        uniform vec4 uOrigin;
      #endif
      void main(){
        vec3 tint=vTint;
        #ifdef STEEL
          // Fine directional machining lines fade before they alias.
          float grain=dot(vLocal,vec3(64.,12.,43.));
          float fade=1.-smoothstep(1.,3.,fwidth(grain));
          vec3 n=normalize(cross(dFdx(vLocal),dFdy(vLocal)));
          if(max(tint.r,tint.b)<.38) {
            tint*=1.+.14*sin(grain)*fade;
            float rim=1.-abs(dot(n,normalize(cameraPosition-uOrigin.xyz-vLocal/uOrigin.w)));
            tint+=vec3(.08,.062,.115)*rim*rim*rim;
          }
        #endif
        float opacity=1.-smoothstep(.8,4.9,vDepth);
        if(opacity<=0.) discard;
        gl_FragColor=vec4(tint,opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export const scene = {
  name: 'Synthwave', css: 'scene-synthwave', envInt: 0.32, envMap: neonEnvMap,
  tone: 'neutral', exposure: 1,
  bloom: { strength: 0.31, radius: 0.28, threshold: 1 },
  largeDepthOnly: true,
  dof: { aperture: .0015, maxblur: .0025, closeRange: 1.18 },
  halation: [[1, 1, 1], [1, .97, 1], [1, .92, 1], [1, .85, .98], [1, .76, .91]],
  grade: { aberration: 0.0003, vignette: 0.18, grain: 0.006 },

  preload() {
    return Promise.allSettled(files().map(fetchSceneAsset));
  },

  build(g, { sphere, box, screen, lowPower, liveGlass }) {
    const large = wantsLargeModels();
    const [model, panorama, road] = files(large);
    const detailed = !lowPower && large;
    const scale = sphere.radius / RADIUS;
    const origin = new THREE.Vector3(sphere.center.x, box.min.y, sphere.center.z + 0.97 * scale);
    const motion = new THREE.Vector2();
    // The road and gates follow the hardware's Z axis, level with the C64.
    const sky = makeHorizon(origin, scale, motion, !detailed);
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const glint = liveGlass?.userData.neon;
    if (glint) glint.value = true;
    const uniforms = sky.material.uniforms;
    sky.userData.disposeScene = () => {
      if (glint) glint.value = false;
      for (const tex of [uniforms.uSky.value, uniforms.uRoad.value]) {
        if (tex) { tex.dispose(); tex.image.close(); }
      }
    };
    g.add(sky);
    const rig = new THREE.Group();
    rig.position.copy(origin);
    rig.scale.setScalar(scale);
    rig.add(highwayLights(uniforms, detailed));
    g.add(rig);
    const light = (color, intensity, x, y, z) => {
      const l = new THREE.DirectionalLight(color, intensity);
      l.position.set(x, y, z);
      rig.add(l, l.target);
      return l;
    };
    // Reuse the two side lights for local spill. Squared distance falloff
    // keeps the power at the keyboard consistent across hardware scales.
    const power = 228 * scale * scale;
    const left = new THREE.PointLight(0xff126f, power);
    const right = new THREE.PointLight(0x13dcff, power);
    left.position.set(-11.4, 1.4, -1.9);
    right.position.set(11.4, 1.4, .6);
    rig.add(left, right);
    const key = light(detailed ? 0xffe1ce : 0xffc297, detailed ? 1.45 : 1.86, 2, 7, detailed ? 6 : 2);
    g.userData.staticShadows = detailed;
    let rim = null;
    if (detailed) {
      rim = light(0xffa452, 1.96, -4, 7, -9);
      rim.castShadow = true;
      rim.shadow.mapSize.set(1024, 1024);
      const span = 8 * scale;
      Object.assign(rim.shadow.camera, { left: -span, right: span, top: span, bottom: -span, far: 3 * span });
      rim.shadow.camera.updateProjectionMatrix();
      rim.shadow.normalBias = .018 * scale;
    }
    rig.add(new THREE.HemisphereLight(0xffefed, 0x8069cf, lowPower ? 1.24 : 0.79));
    addCrtLight(g, screen, 3.6);
    g.userData.highway = {
      motion, left, right, uniforms, reduced, power, key,
      sun: rim || key, sunPower: (rim || key).intensity, falloff: detailed ? 1.36 : .35,
      sunset: key.color.clone(), midnight: new THREE.Color(0xc6bcff), start: performance.now() * .001,
    };

    const gates = fetchSceneAsset(model).then(bytes => new GLTFLoader().parseAsync(bytes, BASE)).then(({ scene }) => {
      scene.traverse(o => {
        o.updateMatrix();
        o.matrixAutoUpdate = false;
        if (!o.isMesh) return;
        o.material.dispose();
        if (!g.parent) { o.geometry.dispose(); return; }
        const glow = o.name === 'Glow';
        o.material = gateMaterial(glow, detailed, uniforms);
        o.renderOrder = glow ? 2 : 0;
      });
      if (g.parent) rig.add(scene);
    }).catch(err => console.warn('Synthwave: gates unavailable.', err));

    const load = (url, map, ready) => fetchSceneAsset(url).then(blob => createImageBitmap(blob, {
      premultiplyAlpha: 'none', colorSpaceConversion: 'none',
    })).then(bitmap => {
      if (!g.parent) { bitmap.close(); return; }
      const texture = new THREE.Texture(bitmap);
      texture.flipY = false;
      texture.wrapS = THREE.RepeatWrapping;
      if (url === road) texture.wrapT = THREE.RepeatWrapping;
      texture.needsUpdate = true;
      uniforms[map].value = texture;
      uniforms[ready].value = true;
    }).catch(err => console.warn('Synthwave: texture unavailable.', url, err));
    return Promise.all([gates, load(panorama, 'uSky', 'uHasSky'), load(road, 'uRoad', 'uHasRoad')]);
  },

  animate(g, t, powered, screenLight) {
    const state = g.userData.highway;
    const { motion, left, right, uniforms, reduced } = state;
    const elapsed = Math.max(0, t - state.start);
    // Three minutes each way, with zero rate of change at both ends.
    const night = reduced ? 0 : .5 - .5 * Math.cos(elapsed * (Math.PI / 180));
    state.key.color.lerpColors(state.sunset, state.midnight, night);
    state.sun.intensity = state.sunPower - night * state.falloff;
    // Calculate both infrequent events once per frame. A single soft glow
    // alternates sides of the valley, with no strobing or screen-wide flash.
    const weather = uniforms.uWeather.value;
    if (!reduced) {
      const bearing = (elapsed * .023 + 2.56) % (2 * Math.PI) - Math.PI;
      uniforms.uAtmosphere.value.set(night, bearing, .238 + .016 * Math.sin(bearing), .65 + .32 * Math.cos(elapsed * 2.8));
      const storm = (t + 31) % 106;
      const side = storm < 53 ? .14 : -.14;
      const pulse = side - side * Math.cos(Math.min(storm % 53, 1.4) * (2 * Math.PI / 1.4));
      const streak = Math.min((t + 46) % 83, 1.85);
      const shine = .5 - .5 * Math.cos(streak * (2 * Math.PI / 1.85));
      weather.set(pulse, .52 - .39 * streak, shine, 1);
    }
    const phase = t * 0.243;
    motion.set(t * 0.4, phase * 1.46);
    const wash = Math.sin(phase);
    left.intensity = state.power * (1 + .13 * wash - .14 * night);
    right.intensity = state.power * (1 - .12 * wash + .09 * night);
    animateCrtLight(g, t, powered, screenLight);
  },
};
