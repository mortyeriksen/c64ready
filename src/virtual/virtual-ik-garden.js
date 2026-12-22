// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';

// A small volume under the maple. Camera-facing slices integrate sunlight
// through the canopy using the directional light's existing shadow depth.
// The regular depth test stops the light behind solid objects.
export function mapleLight(env, sun, dusk) {
  const count = 28;
  const geometry = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  geometry.setIndex(quad.index);
  geometry.setAttribute('position', quad.attributes.position);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 7);
  geometry.instanceCount = count;
  const depth = { value: null };
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { depth, lightSpace: { value: sun.shadow.matrix }, dusk },
    vertexShader: `
      uniform mat4 lightSpace;
      varying vec3 local, projected;
      void main(){
        vec3 offset=vec3(position.xy, (float(gl_InstanceID)+.5)/${count}. - .5)*13.;
        local=offset*mat3(modelViewMatrix)/dot(modelViewMatrix[0].xyz,modelViewMatrix[0].xyz);
        vec4 world=modelMatrix*vec4(local,1.);
        projected=(lightSpace*world).xyz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `
      uniform highp sampler2DShadow depth;
      uniform vec4 dusk;
      varying vec3 local, projected;
      void main(){
        vec3 p=local*vec3(.208,.303,.19);
        float density=max(0.,1.-dot(p,p));
        float lit=texture(depth,projected);
        float amber=(1.-dusk.y)*(.42+.58*dusk.x);
        gl_FragColor=vec4(1.,.54,.206,density*lit*amber*.014);
      }`,
  });
  const rays = new THREE.Mesh(geometry, material);
  rays.position.set(17.4, 7.5, -5.8);
  rays.onBeforeRender = () => { depth.value = sun.shadow.map?.depthTexture || null; };
  env.add(rays);
  return rays;
}

export function garden(env, bx, cyl, wood, stone, groundY, dusk, detailed) {
  const stalk = new THREE.MeshStandardMaterial({ color: 0x556330, roughness: .8 });
  const joint = new THREE.MeshStandardMaterial({ color: 0x869050, roughness: .94 });
  const blades = [];
  const copies = detailed ? 11 : 6;
  // Bamboo only on the flanks, away from the gate and the C64.
  for (const side of [-1,1]) {
    const soil = bx(5.68,.26,5.74,wood);
    soil.position.set(21.5*side,groundY(21.5,5.35)+.034,5.35);
    env.add(soil);
    for (const edge of [-1,1]) {
      const along = bx(.26,.32,6.22,stone);
      along.position.set(21.5*side+edge*2.97,4.23,5.35);
      env.add(along);
      const end = bx(5.69,.32,.24,stone);
      end.position.set(21.5*side,4.23,5.35+edge*2.98);
      env.add(end);
    }
    for (let i = 0; i < copies; i++) {
      const x = side*(21.5+Math.sin(i*2.2)*2.4), z = 3+i*4.7/(copies-1);
      const h = 3.6+1.1*Math.sin(i*1.7)+i*.11, y = groundY(x,z);
      for (let j=0; j<11; j++) blades.push([x,y+.13,z,j*2.4,.41+.08*Math.cos(j),.84]);
      const cane = cyl(.042,.094,h,stalk);
      cane.position.set(x,y+h*.5,z);
      env.add(cane);
      for (let j = 1; j < 7; j++) {
        const r = .109-.008*j;
        const node = cyl(r,r,.045,joint);
        node.position.set(x,y+j*h/7,z);
        env.add(node);
        if (j >= 3) {
          const twig = bx(.66,.026,.03,wood);
          const dir = (i+j)%2 ? 1 : -1;
          twig.position.set(x+dir*.27,node.position.y+.17,z);
          twig.rotation.z = dir*.54;
          env.add(twig);
          for (let k = 0; k < (detailed ? 14 : 8); k++) {
            const a = k*2.4+i+j*.83;
            blades.push([x+dir*.53,node.position.y+.34,z,a,.89+.24*Math.sin(a),-.59+.66*Math.cos(k*.7+i)]);
          }
        }
      }
    }
  }
  // Broad wet boulders at the retaining wall, including submerged feet.
  for (let i = 0; i < (detailed ? 44 : 20); i++) {
    const x = (i%2 ? 1 : -1)*(3.1+Math.abs(Math.sin(i*2.34))*20);
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1,detailed ? 1 : 0),stone);
    rock.position.set(x,-.18,-14.63-.32*Math.cos(i*3.2));
    rock.rotation.y = i*1.73;
    rock.scale.set(.4+.36*Math.sin(i*4.1)**2,.27+.42*Math.cos(i*.73)**2,.52);
    rock.receiveShadow = true;
    env.add(rock);
  }
  const tuftCount = detailed ? 36 : 14;
  for (let i = 0; i < tuftCount; i++) {
    const x = (i%2 ? 1 : -1)*(4.8+Math.abs(Math.cos(i*.82))*16.5);
    const z = i%3 ? -13.6+Math.sin(i*2.15)*.22 : .85+Math.sin(i)*3;
    for (let j=0; j<(detailed ? 19 : 11); j++) {
      blades.push([x,groundY(x,z)-.03,z,j*2.4,.34+.6*Math.sin(j*3.78)**2,.74]);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([
    -.015,0,0, .015,0,0, -.044,.32,.21, .044,.32,.21, 0,.4,.73,
  ],3));
  geometry.setIndex([0,1,2,2,1,3,2,3,4]);
  geometry.computeVertexNormals();
  const leaf = new THREE.MeshLambertMaterial({color:0x778538,side:THREE.DoubleSide});
  leaf.onBeforeCompile = shader => {
    shader.uniforms.dusk = dusk;
    shader.vertexShader = 'uniform vec4 dusk;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed.x+=position.z*.103*sin(dusk.z*.83+instanceMatrix[3].x*.57+instanceMatrix[3].z);`);
  };
  const grass = new THREE.InstancedMesh(geometry,leaf,blades.length);
  const o = new THREE.Object3D();
  for (let i=0; i<blades.length; i++) {
    const [x,y,z,a,h,tilt] = blades[i];
    o.position.set(x,y,z);
    o.rotation.set(-tilt,a,0,'YXZ');
    o.scale.set(y>4.5 ? 1.42 : .86,h,h);
    o.updateMatrix();
    grass.setMatrixAt(i,o.matrix);
  }
  grass.receiveShadow = true;
  env.add(grass);
}

// Along the waterline these two nearer ridges move against the panorama
// as the camera orbits. Leave the central channel open to the horizon.
export function headlands(env,dusk) {
  const vertices = [], colours = [], indices = [];
  for (const side of [-1,1]) for (const layer of [0,1]) {
    const offset = vertices.length/3;
    for (let i = 0; i <= 100; i++) {
      const t = i/100, angle = .073+layer*.081+t*1.43;
      const radius = 79-11*layer+1.8*Math.sin(t*13+layer);
      const x = Math.sin(angle)*radius;
      const z = 8-Math.cos(angle)*radius;
      const crest = Math.min(1,t*6,(1-t)*6) * (3.7+.9*Math.sin(33*t+layer*8+side)+
        1.36*Math.sin(t*11+side*2)+.3*Math.sin(t*101)+.16*Math.cos(t*223));
      // Leave the temple rock in front of the ridge down to the water.
      const clearance = side > 0 ? THREE.MathUtils.smoothstep(Math.abs(angle-.44),.07,.31) : 1;
      vertices.push(side*x,-1,z,side*x,crest*clearance,z);
      colours.push(layer,layer);
      const k = offset + i*2;
      if (i) indices.push(k-2,k-1,k,k,k-1,k+1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('nearRidge',new THREE.Float32BufferAttribute(colours,1));
  geometry.setIndex(indices);
  const material = new THREE.ShaderMaterial({
    uniforms:{dusk}, side:THREE.DoubleSide,
    vertexShader:`
      attribute float nearRidge;
      varying vec2 ridge;
      void main(){
        ridge=vec2(nearRidge,position.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 ridge;
      uniform vec4 dusk;
      void main(){
        float mist=1.-smoothstep(.0,2.6,ridge.y);
        vec3 c=mix(vec3(.113,.032,.062),vec3(.041,.016,.044),ridge.x);
        c+=vec3(.071,.022,.024)*mist;
        gl_FragColor=vec4(mix(c,vec3(.011,.026,.065)*(1.-.53*ridge.x+.26*mist),dusk.y),1.);
      }`,
  });
  env.add(new THREE.Mesh(geometry,material));
}
