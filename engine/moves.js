// Gestures: key poses over time (0..1), each one ends where it began. See actor.js for the letters.
const stand = { xL: 0.085, zL: 0, xR: -0.095, zR: 0.07, hx: 0.028, hy: -0.014, hr: 0.085, hw: 0.08, sr: -0.075, cr: -0.03, k: 0.06, nr: 0.05 };
const down = { fL: 0.02, oL: 0.19, eL: 0.4, tL: 0.35, wL: 0.12 };
// Standing easy, both arms down: where a new movement of the animation editor starts
export const STAND = { ...stand, ...down, fR: 0.02, oR: 0.19, eR: 0.4, tR: 0.35, wR: 0.12 };
const breathe = o => [[0, o], [0.5, { ...o, hy: (o.hy || 0) - 0.003, cp: (o.cp || 0) + 0.018, np: (o.np || 0) - 0.012 }], [1, o]];

const hello = { ...stand, ...down, cw: 0.06, cr: 0.03, nr: -0.1, nw: -0.05, fR: 0.35, oR: 0.85, tR: 1.55, eR: 2.05, wR: 0.05 };
const helloOut = { ...hello, tR: 1.9, eR: 1.75, wR: -0.2, nr: -0.13, hr: 0.1 };
const hip = { ...stand, ...down, hr: 0.11, sr: -0.095, cr: -0.03, nw: -0.08, iR: 1, hxR: -0.185, hyR: 0.985, hzR: 0.045, wR: 0.5 };
const clasp = { ...stand, hr: 0.03, sr: -0.03, cr: 0, hx: 0.01, xL: 0.07, xR: -0.072, zR: 0.02, k: 0, iL: 1, hxL: 0.045, hyL: 1.0, hzL: 0.2, iR: 1, hxR: -0.045, hyR: 1.02, hzR: 0.215, np: 0.03 };
// The same stance, mirrored
const hipLeft = { xL: 0.095, zL: 0.07, xR: -0.085, zR: 0, hx: -0.028, hy: -0.014, hr: -0.11, sr: 0.095, cr: 0.03, hw: -0.08, k: 0.06, nr: -0.05, nw: 0.08, fR: 0.02, oR: 0.19, eR: 0.4, tR: 0.35, wR: 0.12, iL: 1, hxL: 0.185, hyL: 0.985, hzL: 0.045, wL: 0.5 };

// Seated upright, knees together, both feet to one side, hands in her lap
export const SEAT = [0, 0.415, -0.15];
const sit = { hy: -0.42, hz: -0.13, hp: -0.03, hw: -0.1, sp: 0.03, sw: 0.05, cw: 0.05, cp: -0.03, nr: 0.06, nw: 0.04, xL: 0.13, zL: 0.25, xR: 0.045, zR: 0.2, pR: 0.35, k: -0.05, iL: 1, hxL: 0.05, hyL: 0.625, hzL: 0.13, iR: 1, hxR: -0.035, hyR: 0.605, hzR: 0.12 };

// Goes down on bent knees with a straight back, picks something up and looks at it
const low = { iR: 0, hxR: -0.13, hyR: 0.3, hzR: 0.36, iL: 0, hxL: 0.1, hyL: 0.72, hzL: 0.22 };
const reach = { hy: -0.34, hz: -0.06, hp: 0.32, sp: 0.24, cp: 0.12, np: -0.02, nr: 0.05, hw: 0.12, xL: 0.07, zL: 0.12, xR: -0.045, zR: -0.17, pR: 0.8, k: -0.03, ...low, iR: 1, iL: 1 };
const found = { ...stand, ...down, zR: -0.02, hr: 0.09, nr: 0.1, np: 0.16, nw: -0.12, ...low, iR: 1, hxR: -0.07, hyR: 1.2, hzR: 0.27, wR: 0.2 };
const rise = { ...stand, ...down, ...low, fR: 0.05, oR: 0.2, eR: 0.35 };

// Curtsy: one foot behind the other, arms softly out
const poised = { ...stand, hr: 0.03, sr: -0.02, cr: 0, fL: 0.05, fR: 0.05, oL: 0.32, oR: 0.32, eL: 0.35, eR: 0.35, tL: 0.4, tR: 0.4, wL: -0.15, wR: -0.15 };
const curtsy = { ...poised, hy: -0.17, hp: 0.1, sp: 0.06, cp: 0.05, np: 0.2, nr: 0.08, xL: -0.07, zL: -0.17, pL: 0.7, xR: -0.02, zR: 0.07, k: 0.12, oL: 0.62, oR: 0.62, eL: 0.5, eR: 0.5, wL: -0.3, wR: -0.3 };

// Dance: weight from side to side, the arms go with it
const beat = (s, high) => {
  const [a, b] = s > 0 ? ['L', 'R'] : ['R', 'L'];
  return { hx: s * 0.075, hy: -0.03, hr: s * 0.19, hw: s * 0.14, sr: -s * 0.15, cr: -s * 0.07, sw: -s * 0.06, cw: -s * 0.1, nr: s * 0.1, nw: -s * 0.1, np: -0.03, xL: 0.085, xR: -0.085, ['z' + b]: 0.05, ['p' + b]: 0.4, k: 0.04, ['f' + a]: high ? 1.9 : 0.75, ['o' + a]: high ? 0.75 : 0.5, ['e' + a]: high ? 1.1 : 1.35, ['t' + a]: 0.5, ['w' + a]: -0.25, ['f' + b]: high ? 1.2 : 0.3, ['o' + b]: high ? 0.7 : 0.6, ['e' + b]: high ? 1.3 : 0.9, ['t' + b]: 0.5, ['w' + b]: 0.25 };
};

// Pirouette on the toes of the left foot
const TURN = Math.PI * 2;
const ready = { ...poised, xL: 0.06, xR: -0.08, zR: 0.06, hy: -0.05 };
const turning = { hy: 0.03, hx: 0.045, xL: 0.03, pL: 0.75, xR: -0.02, yR: 0.2, zR: 0.03, pR: 0.9, k: 0.2, fL: 0.75, fR: 0.75, oL: 0.6, oR: 0.6, eL: 0.95, eR: 0.95, tL: 0.6, tR: 0.6, np: -0.05, cp: -0.05 };

// Thinking: a finger at her chin, the other arm underneath
const think = { ...stand, cr: 0.01, nr: 0.11, nw: 0.12, np: -0.02, iR: 1, hxR: -0.06, hyR: 1.35, hzR: 0.17, iL: 1, hxL: -0.05, hyL: 1.12, hzL: 0.17, wR: -0.1 };
const idea = { ...think, nr: -0.07, nw: -0.18, np: -0.14, hr: 0.1 };

// Strokes her hair back over the shoulder
const calm = { ...stand, ...down, fR: 0, oR: 0.18, eR: 0.35, tR: 0.3, iR: 0, hxR: -0.215, hyR: 1.48, hzR: 0.1 };
const touch = { ...calm, iR: 1, nr: -0.12, nw: 0.1, np: 0.05, wR: 0.35 };
const stroke = { ...touch, hxR: -0.235, hyR: 1.4, hzR: -0.02, nr: 0.08, nw: -0.16, np: -0.07, cr: 0.02 };

export const ACTS = {
  wave: [[0, hello], [0.25, helloOut], [0.5, hello], [0.75, helloOut], [1, hello]],
  hip: breathe(hip), clasp: breathe(clasp), hipLeft: breathe(hipLeft),
  sit: [[0, sit], [0.3, { ...sit, cp: 0, nr: -0.04, nw: -0.16, np: 0.02 }], [0.55, { ...sit, cp: -0.02, nr: -0.07, nw: -0.2, pR: 0.5, sr: 0.02 }], [0.8, { ...sit, cp: 0.005, nr: 0.08, nw: 0.12, np: 0.03 }], [1, sit]],
  bend: [[0, rise], [0.12, rise], [0.36, reach], [0.44, { ...reach, hyR: 0.26 }], [0.68, found], [0.86, { ...found, nr: 0.02, hyR: 1.18 }], [1, rise]],
  curtsy: [[0, poised], [0.12, poised], [0.42, curtsy], [0.58, { ...curtsy, np: 0.24 }], [0.88, poised], [1, poised]],
  dance: [[0, beat(1)], [0.125, beat(-1)], [0.25, beat(1)], [0.375, beat(-1)], [0.5, beat(1, true)], [0.625, beat(-1, true)], [0.75, beat(1, true)], [0.875, beat(-1)], [1, beat(1)]],
  spin: [[0, ready], [0.16, { ...ready, hy: -0.08, cw: -0.12 }], [0.32, { ...turning, ry: TURN * 0.2 }], [0.55, { ...turning, ry: TURN * 0.75 }], [0.76, { ...ready, ry: TURN }], [1, { ...ready, ry: TURN }]],
  think: [[0, think], [0.35, { ...think, nw: 0.16, cp: 0.012 }], [0.55, idea], [0.8, { ...idea, nw: -0.14 }], [1, think]],
  hair: [[0, calm], [0.1, calm], [0.34, touch], [0.58, stroke], [0.84, calm], [1, calm]],
};
// Seconds until each one repeats
export const ROUND = { wave: 2.2, hip: 5, clasp: 5, hipLeft: 5, sit: 8, bend: 6, curtsy: 4.2, dance: 7.2, spin: 4, think: 6.5, hair: 4.8 };
