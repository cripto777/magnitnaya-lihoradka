// ============================================================================
//  ГЛАВНЫЙ КОНТРОЛЛЕР ИГРОКА.
//  Отвечает за: выбор снаряжения, натяжение «резинки» (фаза прицеливания),
//  расчёт силы/угла броска и точку падения магнита.
//
//  Физика броска:
//    power  = |pull| / maxPull                 (0..1, «Сила броска»)
//    angle  = угол вектора натяжения            (0..90°, «angleFromPull»)
//    range  = sin(2*angle) * power * (1 - throwPenalty)
//  Дальность умножается на ширину воды, поэтому на любом экране бросок
//  масштабируется одинаково. Сама траектория строится в game.js как
//  парабола y = ax² + bx + c через точку старта и точку падения.
// ============================================================================

import { WORLD } from './data.js?v=12';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const DEG = 180 / Math.PI;

export class PlayerController {
  constructor() {
    this.scene = null;
    this.magnet = null;
    this.rope = null;

    this.hand = { x: 0, y: 0 };
    this.maxPull = 160;

    this.aiming = false;
    this.power = 0;
    this.angle = 45;
    this.rawAngle = 45;
    this.pull = { x: 0, y: 0 };
    this.pointer = null;

    this.lean = 0; // наклон корпуса при натяжении (0..1)
    this.throwT = 0; // анимация замаха после отпускания (1..0)
    this.throwDir = 1;
    this.boatBonus = 0; // бонус дальности от купленной лодки (0.12)
    this.gearBonus = 0; // бонус дальности от очков (0.10)
    this.healthFactor = 1; // потолок силы броска при усталости (0.55…1)
  }

  // Пересчёт при изменении размера окна.
  bindScene(scene) {
    this.scene = scene;
    this.hand.x = scene.handX;
    this.hand.y = scene.handY;
    this.maxPull = clamp(scene.waterW * WORLD.maxPullFactor, WORLD.maxPullMin, WORLD.maxPullMax);
  }

  setLoadout(magnet, rope) {
    this.magnet = magnet;
    this.rope = rope;
  }

  reset() {
    this.aiming = false;
    this.power = 0;
    this.pull.x = 0;
    this.pull.y = 0;
    this.pointer = null;
    this.lean = 0;
    this.throwT = 0;
  }

  // --- фаза 2: прицеливание ---------------------------------------------

  beginAim(point) {
    if (!this.magnet || !this.scene) return;
    this.aiming = true;
    this.throwT = 0;
    this.moveAim(point);
  }

  moveAim(point) {
    if (!this.aiming) return;
    this.pointer = { x: point.x, y: point.y };

    let dx = point.x - this.hand.x;
    let dy = point.y - this.hand.y;
    const len = Math.hypot(dx, dy);

    if (len < 8) {
      this.power = 0;
      return;
    }

    // Ограничиваем длину «резинки» — дальше натяжение не растёт.
    // Усталость бьёт по потолку силы: на нуле здоровья тянется только на 55%.
    const clamped = Math.min(len, this.maxPull);
    this.power = Math.min(clamped / this.maxPull, this.healthFactor);
    const shown = this.power * this.maxPull;
    this.pull.x = (dx / len) * shown;
    this.pull.y = (dy / len) * shown;

    // Вектор броска противоположен натяжению (рогатка). Ось Y смотрит вниз,
    // поэтому угол над горизонтом = atan2(pull.y, -pull.x).
    this.rawAngle = Math.atan2(this.pull.y, -this.pull.x) * DEG;
    this.angle = clamp(this.rawAngle, 6, 84);
  }

  /**
   * Отпускание «резинки». Возвращает параметры броска или null, если
   * натяжение слишком слабое (бросок отменяется).
   */
  release() {
    if (!this.aiming) return null;
    this.aiming = false;

    const power = this.power;
    this.power = 0;
    this.pull.x = 0;
    this.pull.y = 0;
    this.pointer = null;
    this.lean = 0;

    if (power < 0.05) return null;

    this.throwT = 1;
    this.throwDir = Math.cos(this.angle / DEG) >= 0 ? 1 : -1;

    const rad = (this.angle * Math.PI) / 180;
    const reach = Math.sin(2 * rad) * power * (1 - this.magnet.throwPenalty);
    let dist = this.scene.waterW * Math.max(0, reach) * (1 + this.boatBonus + this.gearBonus);

    // С берега рука на 20 юнитов левее кромки воды; с моста и с борта судна
    // бросок идёт прямо от руки.
    const mode = this.scene.mode || 'shore';
    const shoreLead = mode === 'shore' ? 20 : 0;

    // Магнит не улетит дальше верёвки: длина в метрах → доля ширины воды.
    const ropeReach = this.rope
      ? this.rope.length * WORLD.ropeMeters * this.scene.waterW
      : Infinity;
    const maxDist = Math.max(0, ropeReach - shoreLead);
    const limited = dist > maxDist;
    if (limited) dist = maxDist;

    // Широкий берег: при слабом броске магнит падает на землю. С моста и с
    // лодки любой бросок попадает в воду.
    // На дальней стороне моста герой смотрит и бросает в воду — влево.
    const facing = this.scene.facing || 1;
    const misses = dist < 34 && mode === 'shore';
    const targetX = clamp(this.hand.x + facing * (shoreLead + dist), 20, this.scene.worldW - 18);

    return {
      power,
      angle: this.angle,
      rawAngle: this.rawAngle,
      dist,
      targetX,
      misses,
      limited,
      magnet: this.magnet,
      rope: this.rope,
    };
  }

  update(dt) {
    const targetLean = this.aiming ? Math.min(1, this.power * 1.25) : 0;
    this.lean += (targetLean - this.lean) * Math.min(1, dt * 12);
    if (this.throwT > 0) this.throwT = Math.max(0, this.throwT - dt * 3.2);
  }
}
