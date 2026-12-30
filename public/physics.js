export const EDGE = 4.75;
const FLOOR = 0.15;
export function stepToss(p, v, dt) {
  v.y -= 11 * dt;
  p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
  if (p.y > FLOOR || v.y > 0 || p.y < -1 || Math.max(Math.abs(p.x), Math.abs(p.z)) > EDGE) return false;
  let ox = p.x + v.x * 0.25, oz = p.z + v.z * 0.25;
  let len = Math.hypot(ox, oz);
  if (len < 0.05) { ox = 1; oz = 0; len = 1; }
  const speed = Math.max(5.6, Math.hypot(v.x, v.z));
  p.y = FLOOR;
  v.x = (ox / len) * speed; v.z = (oz / len) * speed;
  v.y = Math.max(5.6, -v.y * 0.5);
  return true;
}
