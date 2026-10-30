import * as THREE from 'three';

// One light rig for the game and the review page: a warm sun as the key
// light, a sky/warm-floor fill that keeps shadows soft and coloured, and a
// pink rim from behind. The sun comes from the viewer's front-left, so
// every block has a lit side and a shaded side.
export const LIGHT = {
  sky: '#d6ecff',
  ground: '#e4b98a',
  fill: 1.3,
  sun: '#ffe6c4',
  key: 2.7,
  rim: '#ffd8ea',
  back: 1.1,
};

// For the game's diorama camera, which sits off the left sideline.
export const GAME_SUN = new THREE.Vector3(-0.585, 0.81, 0.03).normalize();
export const GAME_RIM = new THREE.Vector3(0.66, 0.42, -0.62).normalize();

export function setupRenderer(renderer) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // Rolls off bright tops gently instead of clipping them to white.
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
}

// box: the sun's shadow box around `target`, { x, y, far }.
export function addLights(scene, { sun = GAME_SUN, rim = GAME_RIM, target = new THREE.Vector3(), box, mapSize = 2048, dist = 22 }) {
  const hemi = new THREE.HemisphereLight(LIGHT.sky, LIGHT.ground, LIGHT.fill);
  const key = new THREE.DirectionalLight(LIGHT.sun, LIGHT.key);
  key.position.copy(target).addScaledVector(sun, dist);
  key.target.position.copy(target);
  key.castShadow = true;
  key.shadow.mapSize.set(mapSize, mapSize);
  Object.assign(key.shadow.camera, { left: -box.x, right: box.x, top: box.y, bottom: -box.y, near: 1, far: box.far });
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.03;
  const back = new THREE.DirectionalLight(LIGHT.rim, LIGHT.back);
  back.position.copy(target).addScaledVector(rim, dist);
  back.target.position.copy(target);
  scene.add(hemi, key, key.target, back, back.target);
  return { hemi, key, back };
}
