// 레일이 지나는 문을 연다. 얼마나 여는지는 core/doors.js 가 정하고 여기서는 문짝을 돌린다.
import { openOf } from '../core/doors.js';

export function makeDoors(world, solid) {
  const gates = solid.gates.map(g => ({ g, node: world.doors.get(g.door.id)?.leaves.find(l => l.leaf === g.leaf)?.node, t: 0, goal: 0 })).filter(d => d.node);
  return {
    gates,
    /** 레일의 점들이 지나는 문만 연다. */
    follow(parts, now = false) {
      for (const d of gates) {
        d.goal = openOf(d.g, parts);
        if (now) { d.t = d.goal; d.node.rotation.y = -d.g.sweep * d.t; }
      }
    },
    swing(dt) {
      let moving = false;
      for (const d of gates) if (d.t !== d.goal) { moving = true; const k = d.goal - d.t; d.t = Math.abs(k) < dt * 1.6 ? d.goal : d.t + Math.sign(k) * dt * 1.6; d.node.rotation.y = -d.g.sweep * d.t; }
      return moving;
    },
  };
}
