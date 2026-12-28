// ============================================================================
//  РЕКА И НАХОДКИ НА ДНЕ (Matter.js).
//
//  Каждая находка — динамическое тело с тегом Metal. Магнит — статическое
//  тело-якорь: когда он оказывается на дне, все находки в радиусе получают
//  Constraint к магниту (аналог FixedJoint2D в Unity) и «прилипают».
//  Дальше магнит двигает game.js, а находки висят на нём физически.
//
//  Чтобы добавить новую находку — достаточно дописать объект в FINDS (data.js).
//  Здесь ничего переписывать не нужно: размер и вид берутся из def.
// ============================================================================

import { FINDS, findDef, locationDef } from './data.js?v=74';

const M = window.Matter;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;

// Удача (кепка «Profeshional»): редким находкам (цена от 300) шанс чуть выше.
function findWeight(f, luck) {
  const base = f.spawn || 1;
  const rare = (f.price || 0) >= 300 || f.treasure;
  return rare ? base * (1 + (luck || 0)) : base;
}

function weightedFind(pool, luck) {
  const total = pool.reduce((s, f) => s + findWeight(f, luck), 0);
  let r = Math.random() * total;
  for (const f of pool) {
    r -= findWeight(f, luck);
    if (r <= 0) return f;
  }
  return pool[0];
}

export class River {
  constructor(scene, location) {
    this.scene = scene;
    this.location = location || locationDef('amsterdam');
    this.engine = M.Engine.create({
      gravity: { x: 0, y: 1.15 },
      positionIterations: 8,
      velocityIterations: 6,
    });
    this.world = this.engine.world;
    this.items = [];
    this.constraints = [];
    this.snags = [];
    this.crayfish = [];
    this.specials = { key: null, treasure: null };
    this.acc = 0;
    this.clock = 0;
    // Бонус к шансу редкой находки (0.1 = +10% от кепки).
    this.luck = 0;

    this.bed = this.makeBed(scene);
    // Якорь магнита: участвует только в ограничениях, ни с чем не сталкивается.
    this.magnetBody = M.Bodies.circle(0, 0, 12, {
      isStatic: true,
      collisionFilter: { category: 0x0002, mask: 0 },
    });
    M.Composite.add(this.world, [this.bed, this.magnetBody]);
  }

  makeBed(scene) {
    return M.Bodies.rectangle(
      scene.worldW / 2,
      scene.bedY + 90,
      scene.worldW * 2 + 600,
      180,
      { isStatic: true, friction: 0.95, restitution: 0, label: 'bed' }
    );
  }

  // --- генерация дна -----------------------------------------------------

  setLocation(location) {
    if (!location || this.location.id === location.id) return;
    this.location = location;
  }

  /** Пул находок текущей локации. */
  pool() {
    const ids = (this.location && this.location.loot) || [];
    const pool = ids.map(findDef).filter(Boolean);
    return pool.length ? pool : FINDS;
  }

  /** Что гарантированно положить на дно в этом забросе (ключ, клады). */
  setSpecials(specials) {
    this.specials = {
      key: (specials && specials.key) || null,
      treasures: (specials && specials.treasures) || [],
    };
  }

  reset() {
    this.clearItems();
    this.spawn();
    this.makeSnags();
    this.spawnSpecials();
    this.makeCrayfish();
  }

  spawnSpecials() {
    const { key, treasures } = this.specials;
    if (key) {
      const def = findDef(key);
      // Держим ключ подальше от коряг (0.30 / 0.55 / 0.82), иначе заброс за
      // ним почти всегда заканчивался бы потерей магнита.
      if (def && def.id === key) this.addSpecial(def, 0.4 + Math.random() * 0.06);
    }
    for (const t of treasures || []) {
      const def = findDef(t.id);
      // t.x — точная точка (например, камыши на Цнянке), иначе берём долю воды.
      if (def && def.id === t.id) {
        const item = this.addSpecial(
          def,
          t.frac,
          t.uid,
          t.x,
          t.meta || (t.algae ? { algae: true } : null)
        );
        // Плавающие клады колодцев: физика не должна возвращать их в homeX —
        // их двигает течение (см. game.updateMirCurrent).
        if (item && t.meta && t.meta.drift) item.homeX = null;
      }
    }
  }

  /** Правый край воды: на Цнянке дальше начинается песок пляжа. */
  maxWaterX() {
    const s = this.scene;
    return (s.waterRight || s.worldW) - (s.waterRight ? 26 : 30);
  }

  /** Не даём находке лечь на остров. */
  avoidIsland(x, radius) {
    const s = this.scene;
    if (!s.island) return x;
    const { x: ix, w } = s.island;
    if (x <= ix - w - radius || x >= ix + w + radius) return x;
    const maxX = this.maxWaterX();
    if (ix + w + radius + 6 < maxX) {
      return clamp(ix + w + radius + 6 + Math.random() * 30, ix + w + radius + 4, maxX);
    }
    return clamp(ix - w - radius - 8, s.shoreX + 26, ix - w - radius - 4);
  }

  addSpecial(def, frac, stockUid = null, atX = null, meta = null) {
    const s = this.scene;
    const baseX = atX == null ? s.shoreX + frac * s.waterW : atX;
    const x = this.avoidIsland(
      clamp(baseX, s.shoreX + 26, this.maxWaterX()),
      def.size * 0.42
    );
    const radius = def.size * 0.42;
    const y = s.bedY - radius - 3;
    const item = this.addItem(def, x, y, radius);
    item.special = true;
    item.stockUid = stockUid;
    // Дом задания: пока его не взяли, находка лежит там, где её положили
    // (иначе раки и соседние тела утаскивают телефон из камышей).
    item.homeX = x;
    item.homeY = y;
    if (meta) Object.assign(item, meta);
    return item;
  }

  /** Коряги на дне: за них можно зацепить магнит и потерять его. */
  makeSnags() {
    const scene = this.scene;
    // На мельнице дно чистое: там свои опасности — сом и мешки с мукой.
    // На Цнянке дно мелкое и песчаное — коряг нет, зато есть водолаз.
    if (
      this.location.id === 'mill' ||
      this.location.id === 'tsnyansk' ||
      this.location.id === 'fountains' ||
      this.location.id === 'mir'
    ) {
      this.snags = [];
      return;
    }
    this.snags = [0.3, 0.55, 0.82].map((frac, i) => ({
      frac,
      x: scene.shoreX + frac * scene.waterW,
      lean: (i % 2 ? 1 : -1) * (0.1 + i * 0.05),
    }));
  }

  /**
   * Раки на дне: ползают по дну и перетаскивают обычные находки с места
   * на место. Задания и клады они не трогают.
   */
  makeCrayfish() {
    const s = this.scene;
    this.crayfish = [];
    const count =
      this.location.id === 'swamps'
        ? 6
        : this.location.id === 'fountains' || this.location.id === 'mir'
          ? 0
          : 3;
    for (let i = 0; i < count; i++) {
      const frac = 0.2 + i * 0.28 + (Math.random() - 0.5) * 0.05;
      this.crayfish.push({
        x: clamp(s.shoreX + frac * s.waterW, s.shoreX + 30, s.worldW - 40),
        y: s.bedY - 7,
        dir: i % 2 ? 1 : -1,
        speed: 15 + Math.random() * 13,
        carry: null,
        carryT: 0,
        cool: 1 + Math.random() * 2.5,
        phase: Math.random() * TAU,
      });
    }
  }

  /** Находка, которую рак может утащить: всё, кроме заданий и кладов. */
  crayfishTarget(rak) {
    let best = null;
    let bestD = 78;
    for (const item of this.items) {
      if (item.taken || item.attached || item.def.quest || item.special) continue;
      if (item.def.weight > 18) continue;
      const d = Math.hypot(item.body.position.x - rak.x, item.body.position.y - rak.y);
      if (d < bestD) {
        best = item;
        bestD = d;
      }
    }
    return best;
  }

  updateCrayfish(dt) {
    if (!this.crayfish.length) return;
    const s = this.scene;
    const minX = s.shoreX + 26;
    const maxX = s.worldW - 34;

    for (const rak of this.crayfish) {
      // Находку могли вытянуть магнитом или она уже в ведре — отпускаем.
      if (rak.carry && (rak.carry.taken || rak.carry.attached)) {
        rak.carry.crayfish = null;
        rak.carry = null;
        rak.cool = 2.2;
      }

      if (rak.carry) {
        rak.carryT -= dt;
        rak.x += rak.dir * rak.speed * 0.8 * dt;
        if (rak.x < minX) {
          rak.x = minX;
          rak.dir = 1;
        } else if (rak.x > maxX) {
          rak.x = maxX;
          rak.dir = -1;
        }

        const it = rak.carry;
        const x = clamp(rak.x + rak.dir * (it.radius * 0.55), s.shoreX + 22, s.worldW - 26);
        const y = s.bedY - it.radius - 2 - Math.abs(Math.sin(this.clock * 6 + rak.phase)) * 3;
        M.Body.setPosition(it.body, { x, y });
        M.Body.setVelocity(it.body, { x: rak.dir * 12, y: 0 });
        M.Body.setAngularVelocity(it.body, 0);

        if (rak.carryT <= 0) {
          it.crayfish = null;
          rak.carry = null;
          rak.cool = 1.6 + Math.random() * 2.6;
        }
      } else {
        rak.cool -= dt;
        rak.x += rak.dir * rak.speed * dt;
        if (rak.x < minX) {
          rak.x = minX;
          rak.dir = 1;
        } else if (rak.x > maxX) {
          rak.x = maxX;
          rak.dir = -1;
        }

        if (rak.cool <= 0) {
          const target = this.crayfishTarget(rak);
          if (target) {
            rak.carry = target;
            rak.carryT = 3.5 + Math.random() * 3;
            target.crayfish = rak;
            // Тащат в разные стороны: каждый рак выбирает своё направление.
            if (Math.random() < 0.5) rak.dir *= -1;
          } else {
            rak.cool = 1.2 + Math.random() * 1.5;
          }
        }
      }

      rak.y = s.bedY - 7 + Math.sin(this.clock * 4 + rak.phase) * 1.5;
    }
  }

  /** Коряга рядом с магнитом? Возвращает её или null. */
  snagAt(x) {
    for (const s of this.snags) {
      if (Math.abs(x - s.x) < 27) return s;
    }
    return null;
  }

  clearItems() {
    for (const c of this.constraints) M.Composite.remove(this.world, c);
    this.constraints.length = 0;
    for (const it of this.items) M.Composite.remove(this.world, it.body);
    this.items.length = 0;
  }

  spawn() {
    const scene = this.scene;
    const pool = this.pool();
    const clusters = 5;
    const picks = [];
    let heavyCount = 0;

    // Цнянка: кластеры только в воде по бокам от острова, не на пляже.
    const lakeClusters = [0.1, 0.2, 0.3, 0.7, 0.8];
    for (let c = 0; c < clusters; c++) {
      const cx =
        this.location.id === 'tsnyansk'
          ? lakeClusters[c % lakeClusters.length] + (Math.random() - 0.5) * 0.03
          : 0.16 + (c / (clusters - 1)) * 0.78 + (Math.random() - 0.5) * 0.06;
      const size = 2 + Math.floor(Math.random() * 2);
      for (let i = 0; i < size; i++) {
        let def = weightedFind(pool, this.luck);
        // Слишком много тяжёлого в одном месте — убираем лишнее.
        if (def.weight >= 20 && heavyCount >= 1) {
          def = pool.reduce((a, b) => (a.weight <= b.weight ? a : b), pool[0]);
        }
        if (def.weight >= 20) heavyCount += 1;
        picks.push({ def, frac: cx });
      }
    }

    // Гарантируем один «тяжёлый» предмет на заброс — иначе вес не имеет значения.
    const heavy = pool
      .filter((f) => f.weight >= 5 && f.weight <= 20 && f.price <= 200)
      .sort((a, b) => b.price - a.price)[0];
    if (heavy && !picks.some((p) => p.def.weight >= 5)) {
      picks[Math.floor(picks.length * 0.4)].def = heavy;
    }

    // Внутри кластера расставляем тела без пересечений.
    const used = new Map();
    for (const pick of picks) {
      const key = Math.round(pick.frac * 40);
      const entry = used.get(key) || { count: 0, lastX: 0, lastR: 0 };
      const radius = pick.def.size * 0.42;
      const baseX = scene.shoreX + pick.frac * scene.waterW;
      let x;
      if (entry.count === 0) x = baseX;
      else x = entry.lastX + entry.lastR + radius + 4 + Math.random() * 6;
      x = this.avoidIsland(clamp(x, scene.shoreX + 26, this.maxWaterX()), radius);
      entry.lastX = x;
      entry.lastR = radius;
      entry.count += 1;
      used.set(key, entry);

      const y = scene.bedY - radius - 2 - (entry.count % 2) * 7;
      this.addItem(pick.def, x, y, radius);
    }
  }

  addItem(def, x, y, radius) {
    const body = M.Bodies.circle(x, y, radius, {
      label: 'find',
      friction: 0.7,
      frictionStatic: 1,
      frictionAir: 0.14,
      restitution: 0.12,
      density: 0.0012,
    });
    M.Body.setAngle(body, (Math.random() - 0.5) * 0.5);
    M.Composite.add(this.world, body);

    const item = {
      def,
      body,
      radius,
      attached: false,
      taken: false,
      grabT: 0,
      blockedT: 0,
      constraint: null,
      special: false,
      wobble: Math.random() * TAU,
    };
    this.items.push(item);
    return item;
  }

  // --- магнит и притяжение ----------------------------------------------

  moveMagnet(x, y) {
    M.Body.setPosition(this.magnetBody, { x, y });
  }

  /** Передвинуть находку в заданную точку (течение в колодцах). */
  moveItemTo(item, x, y) {
    if (!item || item.taken) return;
    M.Body.setPosition(item.body, { x, y });
    M.Body.setVelocity(item.body, { x: 0, y: 0 });
    M.Body.setAngularVelocity(item.body, 0);
  }

  /** Уронить находку с высоты в воду: она сама дойдёт до дна. */
  dropItem(item, y) {
    if (!item || item.taken) return;
    item.homeX = null;
    item.homeY = null;
    M.Body.setPosition(item.body, { x: item.body.position.x, y });
    M.Body.setVelocity(item.body, { x: (Math.random() - 0.5) * 20, y: 10 });
    M.Body.setAngularVelocity(item.body, (Math.random() - 0.5) * 6);
  }

  /** Все находки в радиусе прилипают. Возвращает {grabbed, blocked, restricted}. */
  attachNear(pos, radius, pullForce, gate) {
    const grabbed = [];
    const blocked = [];
    const restricted = [];
    let i = 0;

    for (const item of this.items) {
      if (item.taken || item.attached) continue;
      const d = Math.hypot(item.body.position.x - pos.x, item.body.position.y - pos.y);
      if (d - item.radius > radius) continue;

      // Магнит отбирает находку у рака.
      if (item.crayfish) {
        item.crayfish.carry = null;
        item.crayfish.cool = 2;
        item.crayfish = null;
      }

      // Для части заданий нужна конкретная снасть — без неё предмет не берётся.
      if (gate) {
        const msg = gate(item.def, item);
        if (msg) {
          item.blockedT = 1.8;
          restricted.push({ item, msg });
          continue;
        }
      }

      if (item.def.weight > pullForce) {
        // Магнит слабоват для такой массы — предмет остаётся на дне.
        item.blockedT = 1.6;
        blocked.push(item);
        continue;
      }

      const a = -Math.PI / 2 + (i - 1.5) * 0.55;
      const anchor = { x: Math.cos(a) * 9, y: 6 + Math.sin(a) * 7 };
      const c = M.Constraint.create({
        bodyA: this.magnetBody,
        pointA: anchor,
        bodyB: item.body,
        pointB: { x: 0, y: 0 },
        length: 9 + item.def.size * 0.18,
        stiffness: 0.82,
        damping: 0.16,
        render: { visible: false },
      });
      M.Composite.add(this.world, c);
      this.constraints.push(c);

      item.constraint = c;
      item.attached = true;
      item.wasAttached = true;
      item.grabT = 0;
      item.wobble = Math.random() * TAU;
      grabbed.push(item);
      i += 1;
    }

    return { grabbed, blocked, restricted };
  }

  /** Разрыв верёвки: находки отцепляются и тонут обратно. */
  releaseItems() {
    for (const c of this.constraints) M.Composite.remove(this.world, c);
    this.constraints.length = 0;
    for (const item of this.items) {
      if (!item.attached) continue;
      item.attached = false;
      item.constraint = null;
      item.grabT = 0;
      M.Body.setVelocity(item.body, { x: (Math.random() - 0.5) * 1.2, y: 1.5 });
      M.Body.setAngularVelocity(item.body, (Math.random() - 0.5) * 0.12);
    }
  }

  /** Дельфин утаскивает клады дальше от берега (сдвиг по X). */
  dragTreasures(dx, minX, maxX) {
    let moved = 0;
    for (const item of this.items) {
      if (item.taken || item.attached) continue;
      if (!item.def || !item.def.treasure) continue;
      const x = item.body.position.x;
      const nx = clamp(x + dx, minX, maxX);
      if (Math.abs(nx - x) < 1) continue;
      M.Body.setPosition(item.body, { x: nx, y: item.body.position.y });
      if (item.homeX != null) item.homeX = nx;
      moved += 1;
    }
    return moved;
  }

  /** Улов доставлен на берег — тела больше не нужны. */
  takeLoot() {
    const loot = this.items.filter((it) => it.attached && !it.taken);
    for (const c of this.constraints) M.Composite.remove(this.world, c);
    this.constraints.length = 0;
    for (const it of loot) {
      it.taken = true;
      it.attached = false;
      it.constraint = null;
      M.Composite.remove(this.world, it.body);
    }
    return loot;
  }

  /** Водолаз забирает находку со дна: связь и тело удаляются из мира. */
  stealItem(item) {
    if (!item || item.taken) return false;
    if (item.constraint) {
      M.Composite.remove(this.world, item.constraint);
      const i = this.constraints.indexOf(item.constraint);
      if (i >= 0) this.constraints.splice(i, 1);
      item.constraint = null;
    }
    if (item.crayfish) {
      item.crayfish.carry = null;
      item.crayfish.cool = 2;
      item.crayfish = null;
    }
    item.taken = true;
    item.attached = false;
    M.Composite.remove(this.world, item.body);
    return true;
  }

  /** Мокрая верёвка проскользнула — самая тяжёлая находка срывается. */
  dropHeaviest() {
    const attached = this.items.filter((it) => it.attached && !it.taken && !it.def.quest);
    if (!attached.length) return null;

    const item = attached.reduce((a, b) => (a.def.weight >= b.def.weight ? a : b));
    if (item.constraint) {
      M.Composite.remove(this.world, item.constraint);
      const i = this.constraints.indexOf(item.constraint);
      if (i >= 0) this.constraints.splice(i, 1);
      item.constraint = null;
    }
    item.attached = false;
    item.grabT = 0;
    M.Body.setVelocity(item.body, { x: (Math.random() - 0.5) * 1.2, y: 1.5 });
    return item;
  }

  /** Мурена кусает магнит и сбрасывает самую лёгкую находку, даже задание. */
  dropAnyAttached() {
    const attached = this.items.filter((it) => it.attached && !it.taken);
    if (!attached.length) return null;
    const item = attached.reduce((a, b) => (a.def.weight <= b.def.weight ? a : b));
    if (item.constraint) {
      M.Composite.remove(this.world, item.constraint);
      const i = this.constraints.indexOf(item.constraint);
      if (i >= 0) this.constraints.splice(i, 1);
      item.constraint = null;
    }
    item.attached = false;
    item.grabT = 0;
    M.Body.setVelocity(item.body, { x: (Math.random() - 0.5) * 1.6, y: 1.8 });
    M.Body.setAngularVelocity(item.body, (Math.random() - 0.5) * 0.12);
    return item;
  }

  /** Бобр бьёт по магниту и отбивает самую лёгкую находку. */
  dropLightest() {
    const attached = this.items.filter((it) => it.attached && !it.taken && !it.def.quest);
    if (!attached.length) return null;

    const item = attached.reduce((a, b) => (a.def.weight <= b.def.weight ? a : b));
    if (item.constraint) {
      M.Composite.remove(this.world, item.constraint);
      const i = this.constraints.indexOf(item.constraint);
      if (i >= 0) this.constraints.splice(i, 1);
      item.constraint = null;
    }
    item.attached = false;
    item.grabT = 0;
    M.Body.setVelocity(item.body, { x: (Math.random() - 0.5) * 1.4, y: 1.6 });
    M.Body.setAngularVelocity(item.body, (Math.random() - 0.5) * 0.1);
    return item;
  }

  // --- служебное ---------------------------------------------------------

  totalWeight() {
    return this.items.reduce((s, it) => s + (it.attached && !it.taken ? it.def.weight : 0), 0);
  }

  update(dt) {
    this.clock += dt;
    for (const it of this.items) {
      if (it.attached) it.grabT += dt;
      if (it.blockedT > 0) it.blockedT = Math.max(0, it.blockedT - dt);
    }
    this.updateCrayfish(dt);

    // Задания и клады не сдвигаются с места, пока магнита на них ещё не было.
    for (const it of this.items) {
      if (!it.special || it.taken || it.attached || it.wasAttached || it.homeX == null) continue;
      const b = it.body;
      if (Math.abs(b.position.x - it.homeX) > 3 || Math.abs(b.position.y - it.homeY) > 3) {
        M.Body.setPosition(b, { x: it.homeX, y: it.homeY });
        M.Body.setVelocity(b, { x: 0, y: 0 });
      }
    }

    this.acc += dt;
    let steps = 0;
    while (this.acc >= 1 / 60 && steps < 4) {
      M.Engine.update(this.engine, 1000 / 60);
      this.acc -= 1 / 60;
      steps += 1;
    }
    if (steps === 4) this.acc = 0;
  }

  resize(scene) {
    const old = this.scene;
    this.scene = scene;
    if (!old) return;

    const oldWater = old.waterW || 1;
    M.Composite.remove(this.world, this.bed);
    this.bed = this.makeBed(scene);
    M.Composite.add(this.world, this.bed);

    for (const s of this.snags) {
      s.x = clamp(scene.shoreX + s.frac * scene.waterW, scene.shoreX + 30, scene.worldW - 30);
    }

    for (const it of this.items) {
      const frac = (it.body.position.x - old.shoreX) / oldWater;
      const x = clamp(scene.shoreX + frac * scene.waterW, scene.shoreX + 20, scene.worldW - 24);
      const y = it.attached ? it.body.position.y : scene.bedY - it.radius - 2;
      M.Body.setPosition(it.body, { x, y });
      M.Body.setVelocity(it.body, { x: 0, y: 0 });
    }

    for (const rak of this.crayfish) {
      const frac = (rak.x - old.shoreX) / oldWater;
      rak.x = clamp(scene.shoreX + frac * scene.waterW, scene.shoreX + 26, scene.worldW - 34);
      rak.y = scene.bedY - 7;
    }
  }
}
