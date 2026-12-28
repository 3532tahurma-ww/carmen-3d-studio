// Runs in a worker: sculpts one character per message.
import { build } from './person.js';

onmessage = ({ data: { job, spec } }) => {
  try { const { data, index, rig, parts } = build(spec); postMessage({ job, data, index, rig, parts }, [data.buffer, index.buffer]); } catch (e) { postMessage({ job, error: e.stack || String(e) }); }
};
