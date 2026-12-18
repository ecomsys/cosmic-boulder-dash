import { INTERMISSIONS } from './src/data/intermissions';
import { solveLevel } from './tools/solver';
const im = INTERMISSIONS[3];
console.log('I' + (3+1) + ' required', im.required);
for (let d = 1; d <= 1; d++) {
  const r = solveLevel(im, d);
  console.log('d', d, r.solved, r.reason, 'actions len', r.actions.length);
  if (r.solved) console.log(r.actions);
}
