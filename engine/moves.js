// Gestures: key poses over time (0..1). See actor.js for the letters.
const stand = { xL: 0.085, zL: 0, xR: -0.095, zR: 0.07, hx: 0.02, hy: -0.012, hr: 0.05, hw: 0.08, sr: -0.045, k: 0.1, nr: 0.04 };
const down = { fL: 0.02, oL: 0.2, eL: 0.32, tL: 0.25, wL: 0.1 };
const hello = { ...stand, ...down, cw: 0.06, cr: 0.03, nr: -0.08, fR: 0.35, oR: 1.0, tR: 1.6, eR: 1.95 };
const hip = { ...stand, ...down, hr: 0.09, sr: -0.08, cr: -0.03, nw: -0.08, iR: 1, hxR: -0.185, hyR: 0.985, hzR: 0.045, wR: 0.5 };
const clasp = { ...stand, hr: 0.02, sr: -0.02, xL: 0.075, xR: -0.078, zR: 0.012, k: 0.02, iL: 1, hxL: 0.045, hyL: 1.0, hzL: 0.2, iR: 1, hxR: -0.045, hyR: 1.02, hzR: 0.215, np: 0.03 };
// The same stance, mirrored
const hipLeft = { xL: 0.095, zL: 0.07, xR: -0.085, zR: 0, hx: -0.02, hy: -0.012, hr: -0.09, sr: 0.08, cr: 0.03, hw: -0.08, k: 0.1, nr: -0.05, nw: 0.08, fR: 0.02, oR: 0.2, eR: 0.32, tR: 0.25, wR: 0.1, iL: 1, hxL: 0.185, hyL: 0.985, hzL: 0.045, wL: 0.5 };
const breathe = o => [[0, o], [0.5, { ...o, hy: (o.hy || 0) - 0.003, cp: (o.cp || 0) + 0.018, np: (o.np || 0) - 0.012 }], [1, o]];

export const ACTS = {
  wave: [[0, hello], [0.25, { ...hello, tR: 1.95, eR: 1.6 }], [0.5, hello], [0.75, { ...hello, tR: 1.95, eR: 1.6 }], [1, hello]],
  hip: breathe(hip), clasp: breathe(clasp), hipLeft: breathe(hipLeft),
};
