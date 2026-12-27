// The hair and skirts of the Carmen figures for the physics panel; offers the same as Springs of the models from outside.
import { defaults } from './outside/tune.js';

const PARTS = [[/^back/, 'back', 'Arka saç', 'Saç'], [/^front1$/, 'frontL', 'Ön saç, sol', 'Saç'], [/^front-1$/, 'frontR', 'Ön saç, sağ', 'Saç'], [/^pony/, 'pony', 'At kuyruğu', 'Saç'], [/^skirt/, 'skirt', 'Etek / hırka ucu', 'Kumaş']];
// Which part of the panel a chain of the rig belongs to
export const partOf = name => PARTS.find(([r]) => r.test(name))?.[1] || name;

export class Chains {
  constructor(actor) { this.actor = actor; }
  get setup() { return this.actor.tune; }
  set setup(v) { this.actor.tune = v; }
  chains() { return PARTS.filter(([r]) => this.actor.chains.some(c => r.test(c.name))).map(([, name, label, kind]) => ({ name, label, kind })); }
  tune(name) { return this.setup[name] || { on: true, ...defaults }; }
  nudge(names) {
    const set = new Set(names), { sim, chains } = this.actor;
    sim?.forEach((links, i) => {
      if (!set.has(partOf(chains[i].name))) return;
      links.forEach((P, k) => { const a = chains[i].points[k], b = chains[i].points[k + 1], push = 0.12 * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); P.was = [P.was[0] - push, P.was[1], P.was[2]]; });
    });
  }
}
