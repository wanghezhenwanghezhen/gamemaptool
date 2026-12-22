import * as waterModule from './water.mjs';
import {addFinanceWater} from './finance-water.mjs';

// The scene and renderer belong to the host. This binding owns only the added basin.
export function attachFinanceBWater(THREE, scene, renderer, site, options = {}) {
  const basin = addFinanceWater(THREE, scene, renderer, site, waterModule, options);
  let mode = 'original';
  let closed = false;
  function assertOpen() {
    if (closed) throw new Error('Water binding is closed');
  }
  return {
    group: basin.group,
    surface: basin.surface,
    setMode(value) {
      assertOpen();
      if (!['original', 'lowpoly'].includes(value)) throw new RangeError('Unknown finance water mode');
      mode = value;
    },
    prepare(camera, frame = {}) {
      assertOpen();
      return basin.prepare(camera, {...frame, mode});
    },
    readback: () => ({...basin.readback(), mode}),
    dispose() {
      if (closed) return;
      closed = true;
      basin.dispose();
    }
  };
}
