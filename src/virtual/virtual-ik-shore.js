// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import { POST_X } from './virtual-ik-torii.js';

// Water is a horizontal plane in stage space. Keep the shore in the same
// coordinates as the torii, independent of camera position and C64 scale.
export function shadeShore(water, scale, tile, dusk, boat, detailed) {
  const m = water.material;
  m.uniforms.uBed = { value: tile };
  m.uniforms.uScale = { value: scale };
  m.uniforms.uDusk = dusk;
  m.uniforms.uBoat = { value: boat.position };
  if (detailed) m.defines.DETAILED_SHORE = 1;
  m.vertexShader = 'uniform float uScale; varying vec2 bayPoint;\n' + m.vertexShader
    .replace('worldPosition = mirrorCoord.xyzw;', `
      worldPosition = mirrorCoord.xyzw;
      bayPoint = vec2(position.x,-position.y)/uScale + vec2(0.,8.);`);
  m.fragmentShader = `
    varying vec2 bayPoint;
    uniform sampler2D uBed;
    uniform vec4 uDusk;
    uniform vec3 uBoat;

    // A slow oval patrol. Draw head, tapering body and forked tail in the
    // refracted pebble coordinates, so the same waves bend both profiles.
    vec3 koi(vec3 bed, vec2 point, float phase, float size) {
      vec2 path = vec2(cos(phase),sin(phase));
      vec2 p = point - path*vec2(2.8,1.04);
      vec2 dir = normalize(vec2(-2.8*path.y,1.04*path.x));
      vec2 q = vec2(dot(p,dir),dot(p,vec2(-dir.y,dir.x)))/size;
      q.y += sin(q.x*7.+uDusk.z*3.)*.11*max(.0,-q.x);
      float width = max(0.,.155-.18*abs(q.x-.14));
      float tail = clamp((-q.x-.51)*.57,.0,.13);
      float body = 1.-smoothstep(.94,1.,length(vec2((q.x-.08)*1.65,q.y/max(.04,width))));
      float fin = (1.-smoothstep(.012,.035,abs(abs(q.y)-tail*.53)))*step(-.76,q.x)*step(q.x,-.46);
      float spots = sin(18.*q.x+10.*q.y)+cos(q.x*12.-q.y*21.);
      vec3 scales = mix(vec3(.48,.083,.027),vec3(.61,.52,.35),smoothstep(.0,.3,spots));
      scales *= .67+.33*smoothstep(.0,.13,.13-abs(q.y));
      return mix(bed,scales,.78*max(body,fin*.69));
    }
  ` + m.fragmentShader
    .replace('100.0, 2.0, 0.5', '188.0, 1.31, 0.32')
    .replace('worldPosition.xz * size', 'vec2(dot(worldPosition.xz, vec2(-sunDirection.z, sunDirection.x)), dot(worldPosition.xz, sunDirection.xz) * 2.9) * size')
    .replace('uv / vec2( 8907.0, 9803.0 )', 'uv / vec2( 482., 334. )')
    .replace('uv / vec2( 1091.0, 1027.0 )', 'uv.yx / vec2( 71., 183. )')
    .replace('reflectionSample + specularLight', 'reflectionSample * .42 + specularLight * (.21 + 1.23 * smoothstep(.027,.31,abs(noise.r)))')
    .replace('vec3 outgoingLight = albedo;', `
      float t = uDusk.z;
      vec2 p = bayPoint;
      float shoal = (1.-smoothstep(1.,11.,-14.-p.y))*(1.-smoothstep(21.,27.,abs(p.x)));
      float light = 1.-.86*uDusk.y;
      vec2 stoneUV = p*.26;
      vec2 dx = dFdx(stoneUV), dy = dFdy(stoneUV);
      if (shoal > .0) {
        vec2 bedPoint = p + surfaceNormal.xz*.28;
        #ifdef DETAILED_SHORE
          bedPoint -= eyeDirection.xz*(.73-.47*shoal);
          bedPoint += surfaceNormal.xz*(.46-.35*shoal);
        #endif
        vec3 rock = textureGrad(uBed,bedPoint*.26,dx,dy).rgb;
        float rocks = rock.b;
        #ifdef DETAILED_SHORE
          vec2 uv = mat2(.41,.26,-.26,.41)*bedPoint;
          rocks = mix(rocks,textureGrad(uBed,uv,dx*2.,dy*2.).b,.33);
        #endif
        vec3 bed = mix(vec3(.012,.032,.039),vec3(.135,.166,.139),rocks*rocks);
        #ifdef DETAILED_SHORE
          // The brightest folds occur where two travelling wave fields cross.
          vec2 q = bedPoint*5.8;
          vec2 wave = sin(q*1.4 + t*.64 + cos(q.yx*.81-t*.42)) + cos(q.yx+t*.33);
          float caustic = 1.-smoothstep(.0,.24,abs(wave.x+wave.y*.58));
          bed += vec3(.061,.073,.043)*caustic*(.2+.8*rocks)*(1.-uDusk.y);
        #endif
        if (abs(p.x-8.) < 4.9 && abs(p.y+17.) < 2.9) {
          vec2 pool = bedPoint-vec2(8.,-17.);
          bed = koi(bed,pool,t*.142,1.08);
          #ifdef DETAILED_SHORE
            bed = koi(bed,pool+vec2(.36,-.14),t*.142-1.48,.81);
          #endif
        }
        albedo = mix(albedo,bed*light,shoal*.67*smoothstep(.14,.69,theta));
        // Broken wave crests at the stone footings and end of the jetty.
        float post = length(vec2(abs(p.x)-${POST_X},p.y+19.))-.78;
        float jetty = length(max(abs(p-vec2(0.,-17.6))-vec2(1.9,3.5),0.));
        float d = min(post,jetty);
        float crest = sin(d*9.-t*2.1+noise.g*12.+sin(p.y*4.+p.x)+1.8*rock.g);
        albedo *= .71+.29*smoothstep(.0,.49,d);
        albedo += vec3(.23,.17,.115)*light*(1.-smoothstep(.04,1.8,d))
          *smoothstep(.47,.96,crest)*smoothstep(.18,.71,noise.r+rock.g*.62);
        float lip = abs(p.y+14.69+.19*noise.g+.09*sin(p.x*2.6+t*.61));
        float foam = (1.-smoothstep(.0,.32,lip))*smoothstep(.28,.73,rock.g+.21*sin(p.x+t*.41));
        albedo += vec3(.164,.138,.12)*foam*light;
      } else {
        albedo *= 1.-.24*smoothstep(13.,44.,-p.y);
        vec2 wake = p-uBoat.xz;
        if (abs(wake.x)<8. && abs(wake.y)<5.) {
          float line = abs(wake.y-.48*wake.x)-.49-.14*abs(wake.x);
          float wave = sin(line*16.-t*2.4+noise.g*5.);
          albedo += vec3(.29,.22,.18)*light*smoothstep(.56,1.,wave)
            *(1.-smoothstep(1.8,7.5,abs(wake.x)))*(1.-smoothstep(.02,.79,abs(line)));
        }
      }
      // Village windows and the boat lantern stretch across broken wavelets.
      if (uDusk.y>.04 && p.y < -14.) {
        vec2 view = eyeDirection.xz/max(.1,length(eyeDirection.xz));
        float glow = 0.;
        for (int j=0;j<4;j++) {
          vec2 lamp = j==0 ? vec2(-14.5,-36.1) : j==1 ? vec2(-18.,-39.6)
            : j==2 ? vec2(-21.,-37.) : uBoat.xz+vec2(1.94,.94);
          vec2 delta = p-lamp;
          float range = dot(delta,view);
          float transverse = abs(dot(delta,vec2(-view.y,view.x))+.31*noise.r);
          float spread = .15 + max(.0,range)*.027;
          glow += (1.-smoothstep(.0,spread,transverse))*smoothstep(0.,.65,range)
            *(1.-smoothstep(.7,11.,range))*smoothstep(.08,.36,abs(noise.g));
        }
        albedo += vec3(.72,.32,.091)*glow*uDusk.y;
      }
      vec3 outgoingLight = albedo;`);
}
