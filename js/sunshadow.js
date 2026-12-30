// The shadow that the sun throws of somebody on the road, on the way back by day: seen from the sun, laid flat on the ground, sharp at the wheels and soft at the head, and only where the sun comes through the leaves (js/forest.js).
import * as THREE from 'three';
import { scene, renderer, U } from './core.js';
import { BEND, headingAt } from './route.js';
import { NO_MIRROR } from './night.js';

const CAST = { behind: 1.2, reach: 6, half: 1.2, wide: 384, high: 144, dark: 0.86, under: 0.6, far: 70 }; // metres of ground it may cover: behind the wheels, away from the sun, to each side; dots of its picture; how dark in full sun, and right under the wheels also without sun; metres ahead from which it is drawn

const long = CAST.behind + CAST.reach, away = { value: new THREE.Vector4() }, foot = { value: new THREE.Vector3() }; // away: the way of the shadow on the ground, metres of it for each metre of height
const flat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, depthTest: false, depthWrite: false, uniforms: { uAway: away, uFoot: foot },
  vertexShader: `#include <common>
    #include <skinning_pars_vertex>
    uniform vec4 uAway; uniform vec3 uFoot;
    void main(){
      #include <begin_vertex>
      #include <skinbase_vertex>
      #include <skinning_vertex>
      vec3 p = (modelMatrix * vec4(transformed, 1.0)).xyz - uFoot; vec2 g = p.xz + uAway.xy * uAway.z * max(p.y, 0.0);
      gl_Position = vec4((dot(g, uAway.xy) + ${CAST.behind.toFixed(2)}) / ${long.toFixed(2)} * 2.0 - 1.0, dot(g, vec2(uAway.y, -uAway.x)) / ${CAST.half.toFixed(2)}, 0.0, 1.0);
    }`, fragmentShader: 'void main(){ gl_FragColor = vec4(1.0); }' }), skin = flat.clone(); skin.uniforms = flat.uniforms; // one for what has bones, one for what has none
const lens = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), was = new THREE.Color(); lens.layers.enableAll();

export function castShadow(group) { // returns what is to be called in every frame: (z of the rider, how much of the sun is out, 0 to 1)
  const target = new THREE.WebGLRenderTarget(CAST.wide, CAST.high, { depthBuffer: false }), parts = [], worn = [];
  group.traverse(o => { if (o.isMesh && o.material?.isMeshStandardMaterial) { parts.push(o); worn.push(o.material); } });
  const others = []; group.traverse(o => { if ((o.isMesh || o.isPoints || o.isSprite) && !parts.includes(o)) others.push(o); }); const seen = others.map(() => true);
  const geo = new THREE.PlaneGeometry(long, CAST.half * 2, 12, 2).rotateX(-Math.PI / 2).translate(long / 2 - CAST.behind, 0, 0), strength = { value: 0 }, axis = { value: new THREE.Vector2() };
  const mat = new THREE.MeshBasicMaterial({ color: 0x000000, map: target.texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  mat.onBeforeCompile = s => {
    s.uniforms.uStrength = strength; s.uniforms.uAxis = axis; s.fragmentShader = 'uniform float uStrength; uniform vec2 uAxis;\n' + s.fragmentShader.replace('#include <map_fragment>', `
      vec2 at = vec2(vMapUv.x * ${long.toFixed(2)} - ${CAST.behind.toFixed(2)}, (vMapUv.y - 0.5) * ${(CAST.half * 2).toFixed(2)}); float soft = 0.012 + 0.014 * max(at.x, 0.0), sum = 0.0;
      for (int i = 0; i < 12; i++) { float r = sqrt((float(i) + 0.5) / 12.0) * soft * 1.6, a = float(i) * 2.39996; sum += texture2D(map, vMapUv + r * vec2(cos(a) / ${long.toFixed(2)}, sin(a) / ${(CAST.half * 2).toFixed(2)})).r; }
      float lit = 1.0;
      #if defined(USE_FOG) && defined(DAPPLED)
        lit = clamp(dapple() * 1.1, 0.0, 1.0);
      #endif
      vec2 q = vec2(dot(at, uAxis), dot(at, vec2(-uAxis.y, uAxis.x))); float under = ${CAST.under.toFixed(2)} * exp(-q.x * q.x * 1.5 - q.y * q.y * 14.0);
      diffuseColor.a = 1.0 - (1.0 - sum / 12.0 * uStrength * lit) * (1.0 - under);`);
  };
  mat.defines = { DAPPLED: 1 };
  const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.layers.set(NO_MIRROR); m.renderOrder = 1; m.userData.rides = true; m.visible = false; scene.add(m);
  const update = (z, sunny) => {
    const p = group.position, d = U.uSunDir.value; m.visible = group.visible && sunny > 0.02 && z - p.z < CAST.far && z - p.z > -8; if (!m.visible) return;
    const turn = headingAt(p.z) - headingAt(z), az = Math.atan2(d.x, -d.z) - turn, up = Math.max(d.y, 0.3), x = -Math.sin(az), y = Math.cos(az); // towards the sun is (sin az, -cos az) on the ground
    away.value.set(x, y, Math.sqrt(1 - up * up) / up, 0); axis.value.set(y, -x); foot.value.copy(p); strength.value = CAST.dark * sunny;
    m.position.set(p.x, p.y + 0.014, p.z); m.rotation.y = Math.atan2(-y, x);
    for (let i = 0; i < parts.length; i++) parts[i].material = parts[i].isSkinnedMesh ? skin : flat; for (let i = 0; i < others.length; i++) { seen[i] = others[i].visible; others[i].visible = false; }
    const to = renderer.getRenderTarget(), clear = renderer.autoClear, a = renderer.getClearAlpha(); renderer.getClearColor(was); renderer.setClearColor(0x000000, 0); renderer.autoClear = true; renderer.setRenderTarget(target); renderer.render(group, lens);
    renderer.setRenderTarget(to); renderer.setClearColor(was, a); renderer.autoClear = clear;
    for (let i = 0; i < parts.length; i++) parts[i].material = worn[i]; for (let i = 0; i < others.length; i++) others[i].visible = seen[i];
  };
  update.mesh = m; return update;
}
