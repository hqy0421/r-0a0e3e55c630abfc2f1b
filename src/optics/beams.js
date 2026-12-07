const TAU = 2 * Math.PI;
const EPSILON = 1e-9;

function cross(ax, ay, bx, by) {
  return ax * by - ay * bx;
}

function screenCrossing(lamp, target, screen) {
  const dx = target.x - lamp.x;
  const dy = target.y - lamp.y;
  const sx = screen.b.x - screen.a.x;
  const sy = screen.b.y - screen.a.y;
  const denominator = cross(dx, dy, sx, sy);
  if (Math.abs(denominator) < EPSILON) return null;
  const ax = screen.a.x - lamp.x;
  const ay = screen.a.y - lamp.y;
  const t = cross(ax, ay, sx, sy) / denominator;
  const u = cross(ax, ay, dx, dy) / denominator;
  if (t <= EPSILON || t >= 1 - EPSILON || u < -EPSILON || u > 1 + EPSILON) return null;
  return t;
}

export function lightPath(lamp, work, screens) {
  const dx = work.x - lamp.x;
  const dy = work.y - lamp.y;
  const distance = Math.hypot(dx, dy);
  const aim = lamp.aim * Math.PI / 180;
  const delta = ((Math.atan2(dy, dx) - aim + 3 * Math.PI) % TAU) - Math.PI;
  if (distance >= lamp.reach || (distance > EPSILON && Math.abs(delta) > lamp.angle * Math.PI / 360 + EPSILON)) {
    return null;
  }

  const crossings = [];
  for (const screen of screens) {
    const t = screenCrossing(lamp, work, screen);
    if (t !== null) crossings.push({ id: screen.id, t, transmission: screen.transmission });
  }
  crossings.sort((left, right) => left.t - right.t);
  const transmission = crossings.reduce((product, item) => product * item.transmission, 1);
  return {
    rawLux: lamp.lux * (1 - distance / lamp.reach),
    transmission,
    screens: crossings.map(item => item.id)
  };
}
