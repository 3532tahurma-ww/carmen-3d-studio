// Soft parts of the body: small weights that hang on a bone by a spring and carry skin and cloth with them.
import { smooth } from './engine/math.js';
import { MAT, VERTEX } from './engine/sculpt.js';
import { B } from './engine/body.js';

// at: centre, r: reach, share: how much of the bone's hold goes to the spring, hz: swings per second, damp: 1 = no swing, limit: metres, give: the person's own setting
export function softParts({ bust, hip, thigh, flexBust = 1, flexHip = 1, flexThigh = 1, flexBelly = 1 }) {
  const both = (name, parent, [x, y, z], o) => [['L', 1], ['R', -1]].map(([n, s]) => ({ ...o, name: name + n, parent: parent === 'thigh' ? parent + n : parent, at: [s * x, y, z] }));
  return [
    ...both('softChest', 'chest', [0.06, 1.25, 0.08], { r: [0.08 * bust, 0.09 * bust, 0.1], share: 0.75, hz: 3.1, damp: 0.34, limit: 0.008, give: flexBust }),
    ...both('softHip', 'hips', [0.07, 0.925, -0.075], { r: [0.1 * hip, 0.11, 0.1], share: 0.65, hz: 4, damp: 0.42, limit: 0.009, give: flexHip }),
    ...both('softThigh', 'thigh', [0.088, 0.74, 0.01], { r: [0.12, 0.17, 0.12 * thigh], share: 0.6, hz: 4.6, damp: 0.45, limit: 0.006, give: flexThigh }),
    { name: 'softBelly', parent: 'spine', at: [0, 1.085, 0.06], r: [0.1, 0.085, 0.08], share: 0.5, hz: 4.4, damp: 0.5, limit: 0.005, give: flexBelly },
  ];
}

// Hands a part of each vertex's weight over from the bone to its springs.
// Layers of cloth in one place get the same share, so they stay together.
export function soften(data, parts, first) {
  for (let o = 0; o < data.length; o += VERTEX) {
    if (data[o + 11] === MAT.HAIR || data[o + 11] === MAT.FACE) continue;
    parts.forEach((p, k) => {
      const d = Math.hypot((data[o] - p.at[0]) / p.r[0], (data[o + 1] - p.at[1]) / p.r[1], (data[o + 2] - p.at[2]) / p.r[2]);
      if (d >= 1) return;
      let from = -1, free = -1;
      for (let i = 0; i < 4; i++) { const w = data[o + 16 + i]; if (w <= 0) free = i; else if (data[o + 12 + i] === B[p.parent]) from = i; }
      if (from < 0 || free < 0) return;
      const w = data[o + 16 + from] * p.share * (1 - smooth(0.15, 1, d));
      data[o + 16 + from] -= w; data[o + 12 + free] = first + k; data[o + 16 + free] = w;
    });
  }
}
