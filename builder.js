// Runs in a worker: sculpts one character per message.
import { build } from './person.js';

onmessage = ({ data: { job, spec } }) => {
  try { const { data, index, rig } = build(spec); postMessage({ job, data, index, rig }, [data.buffer, index.buffer]); } catch (e) { postMessage({ job, error: e.stack || String(e) }); }
};
