import { STEP } from '../config.ts';

export function startLoop(update: (dt: number) => void, render: () => void) {
  let last = performance.now();
  let acc = 0;
  const frame = (t: number) => {
    let d = (t - last) / 1000;
    last = t;
    if (d > 0.25) d = 0.25;
    if (d < 0) d = 0;
    if (Math.abs(d - STEP) < 0.0015) d = STEP;
    acc += d;
    let n = 0;
    while (acc >= STEP - 0.0005 && n < 6) {
      update(STEP);
      acc -= STEP;
      n++;
    }
    if (n >= 6) acc = 0;
    if (acc < 0) acc = 0;
    render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
