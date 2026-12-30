import * as THREE from 'three';

// Shared by the static website and the self-contained build. Keep panoramas
// in their encoded space until the sky shader converts them to scene light.
const loader = new THREE.TextureLoader();
const [sand, relief, day, sunset] = await Promise.all([
  loader.loadAsync('./assets/coast/sand.jpg'),
  loader.loadAsync('./assets/coast/relief.jpg'),
  loader.loadAsync('./assets/coast/day.webp'),
  loader.loadAsync('./assets/coast/sunset.webp'),
]);
for (const map of [sand, relief]) {
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  map.repeat.setScalar(1.38);
}
sand.colorSpace = THREE.SRGBColorSpace;
for (const sky of [day, sunset]) {
  sky.wrapS = THREE.RepeatWrapping;
  sky.generateMipmaps = false;
  sky.minFilter = THREE.LinearFilter;
}
export { sand, relief, day, sunset };
