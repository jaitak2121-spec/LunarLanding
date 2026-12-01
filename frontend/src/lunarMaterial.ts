import * as THREE from "three";

// Deterministic visual grain. The MuJoCo height field remains the collision surface.
export function regolithTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const pixels = context.createImageData(512, 512);
  function hash(x: number, y: number) {
    let bits = Math.imul(x + 139, 374761393) + Math.imul(y + 91, 668265263);
    bits = Math.imul(bits ^ (bits >>> 13), 1274126177);
    return ((bits ^ (bits >>> 16)) >>> 0) / 4294967295;
  }
  function noise(x: number, y: number, size: number) {
    const ix = Math.floor(x / size),
      iy = Math.floor(y / size);
    const u = x / size - ix,
      v = y / size - iy;
    const a = u * u * (3 - 2 * u),
      b = v * v * (3 - 2 * v);
    const first = THREE.MathUtils.lerp(hash(ix, iy), hash(ix + 1, iy), a);
    const second = THREE.MathUtils.lerp(
      hash(ix, iy + 1),
      hash(ix + 1, iy + 1),
      a,
    );
    return THREE.MathUtils.lerp(first, second, b);
  }
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const index = 4 * (y * 512 + x);
      const grain =
        116 +
        41 * noise(x, y, 56) +
        23 * noise(x, y, 11) +
        14 * (hash(x, y) - 0.5);
      pixels.data[index] = grain;
      pixels.data[index + 1] = grain - 1;
      pixels.data[index + 2] = grain - 2;
      pixels.data[index + 3] = 255;
    }
  }
  context.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
