/**
 * math.js — Quatérnios e matemática esférica 3D para câmera 360°
 * Sem dependências externas.
 */

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function normAngleDeg(deg) {
  return ((deg % 360) + 360) % 360;
}

// ---------- Vetores 3D ----------
export function vec3(x = 0, y = 0, z = 0) {
  return { x, y, z };
}

export function dot3(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function normalize3(v) {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/**
 * Converte coordenadas esféricas (azimute lonDeg 0°=Norte/-Z, 90°=Leste/+X;
 * elevação latDeg -90°..+90°) em vetor unitário 3D.
 */
export function sphericalToVec3(lonDeg, latDeg) {
  const lon = lonDeg * DEG2RAD;
  const lat = latDeg * DEG2RAD;
  const cosLat = Math.cos(lat);
  return {
    x: cosLat * Math.sin(lon),
    y: Math.sin(lat),
    z: -cosLat * Math.cos(lon),
  };
}

/**
 * Distância angular em graus entre dois vetores unitários 3D (0°..180°).
 */
export function angularDistanceDeg(a, b) {
  return Math.acos(clamp(dot3(a, b), -1, 1)) * RAD2DEG;
}

// ---------- Quatérnios [x, y, z, w] ----------
export function quatIdentity() {
  return [0, 0, 0, 1];
}

export function quatNormalize(q) {
  const len = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / len, q[1] / len, q[2] / len, q[3] / len];
}

export function quatMultiply(a, b) {
  const ax = a[0], ay = a[1], az = a[2], aw = a[3];
  const bx = b[0], by = b[1], bz = b[2], bw = b[3];
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

export function quatConjugate(q) {
  return [-q[0], -q[1], -q[2], q[3]];
}

export function quatFromAxisAngle(ax, ay, az, rad) {
  const half = rad * 0.5;
  const s = Math.sin(half);
  return [ax * s, ay * s, az * s, Math.cos(half)];
}

/**
 * Constrói quatérnio a partir de Euler intrínseco YXZ (padrão câmera 3D / W3C DeviceOrientation).
 */
export function quatFromEulerYXZ(x, y, z) {
  const c1 = Math.cos(x * 0.5);
  const c2 = Math.cos(y * 0.5);
  const c3 = Math.cos(z * 0.5);
  const s1 = Math.sin(x * 0.5);
  const s2 = Math.sin(y * 0.5);
  const s3 = Math.sin(z * 0.5);

  return [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 - s1 * s2 * c3,
    c1 * c2 * c3 + s1 * s2 * s3,
  ];
}

/**
 * Interpolação esférica linear (SLERP) entre dois quatérnios para suavização do giroscópio.
 */
export function quatSlerp(a, b, t) {
  let bx = b[0], by = b[1], bz = b[2], bw = b[3];
  let cosHalfTheta = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw;

  if (cosHalfTheta < 0) {
    bx = -bx; by = -by; bz = -bz; bw = -bw;
    cosHalfTheta = -cosHalfTheta;
  }

  if (cosHalfTheta >= 0.9995) {
    return quatNormalize([
      lerp(a[0], bx, t),
      lerp(a[1], by, t),
      lerp(a[2], bz, t),
      lerp(a[3], bw, t),
    ]);
  }

  const halfTheta = Math.acos(clamp(cosHalfTheta, -1, 1));
  const sinHalfTheta = Math.sqrt(1 - cosHalfTheta * cosHalfTheta);
  const ratioA = Math.sin((1 - t) * halfTheta) / sinHalfTheta;
  const ratioB = Math.sin(t * halfTheta) / sinHalfTheta;

  return [
    a[0] * ratioA + bx * ratioB,
    a[1] * ratioA + by * ratioB,
    a[2] * ratioA + bz * ratioB,
    a[3] * ratioA + bw * ratioB,
  ];
}

/**
 * Rotaciona um vetor 3D por um quatérnio unitário.
 */
export function rotateVec3ByQuat(v, q) {
  const vx = v.x, vy = v.y, vz = v.z;
  const qx = q[0], qy = q[1], qz = q[2], qw = q[3];

  const ix = qw * vx + qy * vz - qz * vy;
  const iy = qw * vy + qz * vx - qx * vz;
  const iz = qw * vz + qx * vy - qy * vx;
  const iw = -qx * vx - qy * vy - qz * vz;

  return {
    x: ix * qw + iw * -qx + iy * -qz - iz * -qy,
    y: iy * qw + iw * -qy + iz * -qx - ix * -qz,
    z: iz * qw + iw * -qz + ix * -qy - iy * -qx,
  };
}

/**
 * Converte leituras DeviceOrientation (alpha, beta, gamma em graus) + screenOrientation (graus)
 * em um quatérnio de câmera livre de gimbal lock.
 */
const Q_SCREEN_ADJUST = [-Math.SQRT1_2, 0, 0, Math.SQRT1_2]; // -90° no eixo X

export function deviceOrientationToQuat(alphaDeg, betaDeg, gammaDeg, screenOrientDeg = 0) {
  const alpha = (alphaDeg || 0) * DEG2RAD;
  const beta = (betaDeg || 0) * DEG2RAD;
  const gamma = (gammaDeg || 0) * DEG2RAD;
  const orient = (screenOrientDeg || 0) * DEG2RAD;

  // Euler YXZ: X=beta, Y=alpha, Z=-gamma
  let q = quatFromEulerYXZ(beta, alpha, -gamma);
  // Aponta a câmera para fora da traseira do aparelho
  q = quatMultiply(q, Q_SCREEN_ADJUST);
  // Compensa rotação retrato/paisagem da tela
  const qOrient = quatFromAxisAngle(0, 0, 1, -orient);
  q = quatMultiply(q, qOrient);
  return quatNormalize(q);
}

/**
 * Extrai a base ortonormal (right, up, forward) da câmera a partir do quatérnio.
 */
export function cameraBasisFromQuat(q) {
  return {
    right: rotateVec3ByQuat({ x: 1, y: 0, z: 0 }, q),
    up: rotateVec3ByQuat({ x: 0, y: 1, z: 0 }, q),
    forward: rotateVec3ByQuat({ x: 0, y: 0, z: -1 }, q),
  };
}

/**
 * Calcula o azimute (heading 0°..359°) da bússola a partir do vetor forward da câmera.
 * 0° = Norte (-Z), 90° = Leste (+X), 180° = Sul (+Z), 270° = Oeste (-X).
 */
export function headingDegFromForward(forward) {
  const rad = Math.atan2(forward.x, -forward.z);
  return normAngleDeg(rad * RAD2DEG);
}

/**
 * PRNG determinístico (Mulberry32) para gerar mundos ricos e consistentes.
 */
export function createRNG(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
