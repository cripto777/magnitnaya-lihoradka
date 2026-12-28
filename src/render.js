// ============================================================================
//  ОТРИСОВКА СЦЕНЫ (canvas 2D, без картинок).
//  Всё рисуется кодом: небо, вода, дно, игрок, магнит, находки, капроновая
//  верёвка и партиклы. Единственный внешний визуальный ресурс — ничего.
//
//  Зум фиксированный и считается от КОРОТКОЙ стороны экрана: по ней всегда
//  видно ZOOM_UNITS логических единиц. Поэтому телефон вертикально и
//  горизонтально показывает предметы одного размера.
//  Мир фиксированный (не меньше 1200×900), а камера едет за магнитом —
//  кладам есть где лежать, и они не сбиваются в кучу на узком экране.
// ============================================================================

import { WORLD } from './data.js?v=73';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Сколько логических единиц видно по короткой стороне экрана. */
const ZOOM_UNITS = 700;
/** Минимальные размеры мира: уже него кладам негде разложиться. */
const WORLD_MIN_W = 1200;
const WORLD_MIN_H = WORLD.height; // 900

function mulberry(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;
    this.screenW = 0;
    this.screenH = 0;
    this.scale = 1;
    this.worldW = 1400;
    this.worldH = WORLD.height;
    this.viewW = 0;
    this.viewH = 0;
    this.camX = 0;
    this.camY = 0;
    this.grads = {};
    this.stars = [];
    this.pebbles = [];
    this.weeds = [];
    this.clouds = [];
    this.reeds = [];
    this.spin = 0;
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // Ограничиваем плотность пикселей: на телефонах с DPR 3 холст всё равно
    // огромный, а разница между 1.5 и 2 почти не видна — зато греется меньше.
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    this.screenW = w;
    this.screenH = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';

    // Зум от короткой стороны: предметы одинаковые в любой ориентации.
    this.scale = Math.min(w, h) / ZOOM_UNITS;
    this.viewW = w / this.scale;
    this.viewH = h / this.scale;

    // Мир фиксированный. Если экран шире/выше мира — мир растягивается,
    // чтобы не было пустых полей.
    this.worldW = Math.max(WORLD_MIN_W, this.viewW);
    this.worldH = Math.max(WORLD_MIN_H, this.viewH);

    this.camX = clamp(this.camX, 0, Math.max(0, this.worldW - this.viewW));
    this.camY = clamp(this.camY, 0, Math.max(0, this.worldH - this.viewH));

    this.buildScenery();
    return {
      worldW: this.worldW,
      worldH: this.worldH,
      viewW: this.viewW,
      viewH: this.viewH,
      scale: this.scale,
      w,
      h,
    };
  }

  buildScenery() {
    const rnd = mulberry(20261115);
    const W = this.worldW;
    const H = this.worldH;

    this.stars = Array.from({ length: 34 }, () => ({
      x: rnd() * W,
      y: rnd() * H * 0.24,
      r: 0.7 + rnd() * 1.3,
      a: 0.12 + rnd() * 0.4,
      tw: rnd() * TAU,
    }));

    this.clouds = Array.from({ length: 5 }, () => ({
      x: rnd() * W,
      y: 60 + rnd() * 210,
      s: 0.65 + rnd() * 0.9,
      v: 2 + rnd() * 4,
      a: 0.05 + rnd() * 0.06,
    }));

    this.pebbles = Array.from({ length: 26 }, () => ({
      x: rnd() * W,
      y: H * 0.87 + rnd() * H * 0.12,
      r: 2 + rnd() * 7,
      a: 0.1 + rnd() * 0.22,
    }));

    this.weeds = Array.from({ length: 9 }, () => ({
      x: rnd() * W,
      h: 26 + rnd() * 62,
      ph: rnd() * TAU,
      lean: (rnd() - 0.5) * 16,
    }));

    this.reeds = Array.from({ length: 7 }, (_, i) => ({
      x: rnd() * 60 - 10,
      h: 70 + rnd() * 90,
      ph: rnd() * TAU,
      lean: 4 + rnd() * 10,
      i,
    }));
  }

  // =========================================================================
  //  Камера: едет за магнитом и не выходит за границы мира
  // =========================================================================

  updateCamera(game) {
    const scene = game.scene;
    if (!scene) return;

    const dt = Math.min(0.05, game.dt || 0.016);
    const maxX = Math.max(0, this.worldW - this.viewW);
    const maxY = Math.max(0, this.worldH - this.viewH);

    let tx;
    // По вертикали кадр держим так: герой и шкала силы — ниже HUD,
    // дно с кладами — внизу кадра.
    let ty = scene.handY - this.viewH * 0.3;

    const diving = game.state === 'dive' && game.dive && game.dive.active;
    const zunder = game.state === 'zunder' && game.isZanzibar;
    if (zunder) {
      // Герой под водой: камера показывает дно с сундуком и кладами.
      tx = scene.playerX - this.viewW * 0.45;
      ty = scene.bedY - this.viewH * 0.7;
    } else if (diving) {
      tx = game.dive.x - this.viewW * 0.5;
      ty = game.dive.y - this.viewH * 0.55;
    } else if (game.state === 'menu' || game.state === 'aim') {
      // Прицеливаемся — берег с героем слева, справа видно воду.
      tx = scene.playerX - this.viewW * 0.18;
    } else {
      // Магнит летит, тонет или тянет улов — камера едет за ним.
      tx = game.magnet.x - this.viewW * 0.5;
    }

    // Мирский замок: герой ходит по стене или галерее выше воды —
    // держим в кадре и его, и дно с кладами на широких экранах.
    if (!zunder && !diving && game.isMir) {
      const needY = Math.min(maxY, Math.max(0, scene.bedY + 44 - this.viewH));
      if (ty < needY) ty = needY;
    }

    tx = clamp(tx, 0, maxX);
    ty = clamp(ty, 0, maxY);

    // Плавно, иначе камера дёргается на забросе.
    const k = Math.min(1, dt * 6);
    this.camX += (tx - this.camX) * k;
    this.camY += (ty - this.camY) * k;
    if (Math.abs(tx - this.camX) < 0.4) this.camX = tx;
    if (Math.abs(ty - this.camY) < 0.4) this.camY = ty;
  }

  // =========================================================================
  //  Кадр
  // =========================================================================

  draw(game) {
    const ctx = this.ctx;
    const W = this.worldW;
    const H = this.worldH;
    const scene = game.scene;
    const t = game.time;

    this.spin += game.dt * 9;

    this.updateCamera(game);

    // Экран чистим в пикселях, а мир рисуем со сдвигом камеры.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, 0, 0);
    ctx.translate(-this.camX, -this.camY);

    if (game.state === 'dive' && game.dive && game.dive.active) {
      this.drawDive(game);
      return;
    }

    const amp = game.shake * 15;
    const sx = amp > 0.01 ? (Math.random() * 2 - 1) * amp : 0;
    const sy = amp > 0.01 ? (Math.random() * 2 - 1) * amp : 0;

    ctx.save();
    ctx.translate(sx, sy);

    this.lastMagnet = { x: game.magnet.x, y: game.magnet.y };
    const theme = game.location.theme;

    this.drawSky(ctx, W, scene, t, theme);
    this.drawBackdrop(ctx, game, scene, t, theme);
    this.drawWaterBody(ctx, W, scene, t, theme);
    this.drawBed(ctx, W, scene, t, theme);
    this.drawUnderwaterProps(ctx, game, scene, t, theme);
    this.drawFinds(ctx, game);
    this.drawCrayfish(ctx, game, scene, t);
    this.drawRope(ctx, game, scene);
    this.drawMagnet(ctx, game, scene);
    this.drawWaterHaze(ctx, W, scene, t, theme);
    this.drawSurfaceProps(ctx, game, scene, t, theme);
    this.drawPlayer(ctx, game, scene, t);
    if (game.isMir && game.mir && game.mir.room === 1 && game.mir.labRoute === 1) {
      this.drawMirKneeWater(ctx, game, scene, t);
    }
    this.drawFx(ctx, game);
    this.drawAim(ctx, game, scene);
    this.drawWeather(ctx, game, scene, t, theme);
    if (game.location.id === 'maldives') this.drawMaldivesHeat(ctx, game, scene, t);

    ctx.restore();

    this.drawTensionVignette(ctx, game, W, H);
  }

  // --- небо --------------------------------------------------------------

  drawSky(ctx, W, scene, t, theme = {}) {
    const waterY = scene.waterY;
    const sky = theme.sky || ['#06131d', '#102f40', '#2b5a64', '#dc9159'];
    const g = ctx.createLinearGradient(0, -40, 0, waterY);
    sky.forEach((c, i) => g.addColorStop(i / (sky.length - 1), c));
    ctx.fillStyle = g;
    ctx.fillRect(-40, -60, W + 80, waterY + 60);

    // звёзды
    if ((theme.stars || 0) > 0.01) {
      for (const s of this.stars) {
        const tw = 0.6 + 0.4 * Math.sin(t * 1.4 + s.tw);
        ctx.globalAlpha = (theme.stars || 0) * tw;
        ctx.fillStyle = '#e8f6ff';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // солнце / луна
    if (theme.sun) {
      const sunX = W * theme.sun.x;
      const sunY = waterY * theme.sun.y;
      const r = theme.sun.r || 24;
      const glow = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, r * 9);
      glow.addColorStop(0, theme.sun.glow || 'rgba(255,214,156,0.5)');
      glow.addColorStop(1, 'rgba(255,180,110,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sunX - r * 10, sunY - r * 10, r * 20, r * 20);
      ctx.fillStyle = theme.sun.color || '#ffe7ba';
      ctx.beginPath();
      ctx.arc(sunX, sunY, r, 0, TAU);
      ctx.fill();
    }

    // облака
    const cloudColor = theme.cloud || '#ffd8b8';
    for (const c of this.clouds) {
      c.x += c.v * 0.006;
      if (c.x > W + 140) c.x = -140;
      ctx.globalAlpha = (theme.cloudAlpha || 0.07) * (0.6 + c.a * 4);
      ctx.fillStyle = cloudColor;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 90 * c.s, 15 * c.s, 0, 0, TAU);
      ctx.ellipse(c.x + 52 * c.s, c.y - 9 * c.s, 54 * c.s, 13 * c.s, 0, 0, TAU);
      ctx.ellipse(c.x - 56 * c.s, c.y + 4 * c.s, 46 * c.s, 10 * c.s, 0, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // дальние берега
    this.drawHills(ctx, W, waterY, 0.52, theme.far || '#173742', 1.0);
    this.drawHills(ctx, W, waterY, 0.34, theme.mid || '#0f2730', 1.7);

    // тёплое свечение у горизонта поверх холмов
    if (theme.sun) {
      const sunX = W * theme.sun.x;
      const horizon = ctx.createRadialGradient(sunX, waterY - 4, 6, sunX, waterY - 4, W * 0.85);
      horizon.addColorStop(0, theme.sun.glow || 'rgba(255,205,150,0.3)');
      horizon.addColorStop(1, 'rgba(255,190,120,0)');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = horizon;
      ctx.fillRect(0, waterY - 150, W, 150);
      ctx.restore();
    }
  }

  // --- фон локаций --------------------------------------------------------

  drawBackdrop(ctx, game, scene, t, theme) {
    const props = theme.props || [];
    const W = this.worldW;
    const wl = scene.waterY;

    if (props.includes('city')) this.drawMinskCity(ctx, game, scene, t, theme);
    if (props.includes('houses')) this.drawCanalHouses(ctx, W, wl, t, theme);
    if (props.includes('bridge')) this.drawBridgeArch(ctx, W, wl, t, theme);
    if (props.includes('skyline')) this.drawSkyline(ctx, W, wl, t, theme);
    if (props.includes('cranes')) this.drawCranes(ctx, W, wl, t, theme);
    if (props.includes('willows')) this.drawWillows(ctx, W, wl, t, theme);
    if (props.includes('oaks')) this.drawOaks(ctx, W, wl, t, theme);
    if (props.includes('birches')) this.drawBirches(ctx, W, wl, t, theme);
    if (props.includes('rocks')) this.drawRocks(ctx, W, wl, t, theme);
    if (props.includes('dunes')) this.drawDunes(ctx, W, wl, t, theme);
    if (props.includes('pyramids')) this.drawPyramids(ctx, game, W, wl, t, theme);
    if (props.includes('camels')) this.drawCamels(ctx, game, W, wl, t, theme);
    if (props.includes('gulls')) this.drawGulls(ctx, W, wl, t, theme);
    if (props.includes('waterfall')) this.drawWaterfallCliff(ctx, W, wl, t, theme);
    if (props.includes('library')) this.drawLibrary(ctx, game, W, wl, t, theme);
    if (props.includes('mangroves')) this.drawMangroves(ctx, W, wl, t, theme);
    if (game.location.id === 'maldives') this.drawMaldivesBackdrop(ctx, game, scene, t, theme);
    if (game.location.id === 'swamps') this.drawSwampBackdrop(ctx, game, scene, t, theme);
    if (game.location.id === 'mir') this.drawMirBackdrop(ctx, game, scene, t, theme);
  }

  /** Национальная библиотека: наклонный стеклянный куб и ромбовидные крылья. */
  drawLibrary(ctx, game, W, wl, t, theme) {
    const f = game.libraryFrame();
    const cx = f.x + f.w * 0.52;
    const baseY = wl - 12;
    const top = f.y;
    const wingH = f.h * 0.5;
    const cubeW = f.w * 0.5;
    const cubeH = f.h * 0.56;
    const cubeTop = top + f.h * 0.04;

    // дальний берег, на котором стоит библиотека
    const bankGrad = ctx.createLinearGradient(0, baseY - 6, 0, wl + 8);
    bankGrad.addColorStop(0, '#3a5a40');
    bankGrad.addColorStop(1, '#24382c');
    ctx.fillStyle = bankGrad;
    ctx.beginPath();
    ctx.moveTo(f.x - f.w * 0.55, baseY + 2);
    ctx.lineTo(W + 24, baseY - 2);
    ctx.lineTo(W + 24, wl + 8);
    ctx.lineTo(f.x - f.w * 0.55, wl + 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(126, 168, 116, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(f.x - f.w * 0.55, baseY + 2);
    ctx.lineTo(W + 24, baseY - 2);
    ctx.stroke();

    // газон под зданием
    ctx.fillStyle = '#2a4030';
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 4, f.w * 0.72, 13, 0, 0, TAU);
    ctx.fill();

    // два широких крыла с ромбовидной облицовкой
    const wings = [
      { dir: -1, inner: cx - cubeW * 0.34, outer: cx - f.w * 0.66 },
      { dir: 1, inner: cx + cubeW * 0.34, outer: cx + f.w * 0.66 },
    ];
    for (const wg of wings) {
      const outerTop = baseY - wingH * 0.34;
      const innerTop = baseY - wingH * 0.88;
      const g = ctx.createLinearGradient(wg.inner, baseY, wg.outer, outerTop);
      g.addColorStop(0, '#7d99a6');
      g.addColorStop(0.55, '#4a6674');
      g.addColorStop(1, '#2c4552');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(wg.inner, baseY);
      ctx.lineTo(wg.inner + wg.dir * f.w * 0.06, innerTop);
      ctx.lineTo(wg.outer, outerTop);
      ctx.lineTo(wg.outer, baseY);
      ctx.closePath();
      ctx.fill();

      // ромбы: диагональная сетка, обрезанная по контуру крыла
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(wg.inner, baseY);
      ctx.lineTo(wg.inner + wg.dir * f.w * 0.06, innerTop);
      ctx.lineTo(wg.outer, outerTop);
      ctx.lineTo(wg.outer, baseY);
      ctx.closePath();
      ctx.clip();
      ctx.strokeStyle = 'rgba(216, 238, 246, 0.2)';
      ctx.lineWidth = 1;
      const step = f.w * 0.07;
      const minX = Math.min(wg.inner, wg.outer) - wingH;
      const maxX = Math.max(wg.inner, wg.outer) + wingH;
      for (let x = minX; x < maxX; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, baseY);
        ctx.lineTo(x + wingH, baseY - wingH);
        ctx.moveTo(x, baseY - wingH);
        ctx.lineTo(x + wingH, baseY);
        ctx.stroke();
      }
      // тёплые ромбы у входа
      ctx.fillStyle = 'rgba(255, 208, 130, 0.18)';
      ctx.beginPath();
      ctx.moveTo(wg.inner, baseY - 4);
      ctx.lineTo(wg.inner + wg.dir * f.w * 0.05, baseY - wingH * 0.68);
      ctx.lineTo(wg.inner + wg.dir * f.w * 0.14, baseY - 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // тёмный стилобат и тёплый вход
    ctx.fillStyle = '#243943';
    ctx.fillRect(cx - cubeW * 0.56, baseY - 24, cubeW * 1.12, 24);
    const door = ctx.createLinearGradient(0, baseY - 24, 0, baseY);
    door.addColorStop(0, 'rgba(255, 226, 168, 0.9)');
    door.addColorStop(1, 'rgba(255, 172, 84, 0.4)');
    ctx.fillStyle = door;
    ctx.fillRect(cx - f.w * 0.055, baseY - 21, f.w * 0.11, 21);

    // наклонный стеклянный куб
    const fl = cx - cubeW * 0.48;
    const fr = cx + cubeW * 0.48;
    const ftopL = cubeTop + cubeH * 0.16;
    const ftopR = cubeTop + cubeH * 0.1;
    const fbot = cubeTop + cubeH;
    const glass = ctx.createLinearGradient(0, cubeTop, 0, fbot);
    glass.addColorStop(0, '#a8c8d4');
    glass.addColorStop(0.4, '#6f9aaa');
    glass.addColorStop(0.8, '#466a7a');
    glass.addColorStop(1, '#365563');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.moveTo(fl, ftopL);
    ctx.lineTo(fr, ftopR);
    ctx.lineTo(fr + cubeW * 0.04, fbot);
    ctx.lineTo(fl - cubeW * 0.02, fbot);
    ctx.closePath();
    ctx.fill();

    // гранёная крыша-октагон
    ctx.fillStyle = '#4f7180';
    ctx.beginPath();
    ctx.moveTo(fl, ftopL);
    ctx.lineTo(cx - cubeW * 0.24, cubeTop - cubeH * 0.1);
    ctx.lineTo(cx + cubeW * 0.26, cubeTop - cubeH * 0.14);
    ctx.lineTo(fr, ftopR);
    ctx.lineTo(cx + cubeW * 0.18, ftopR + 2);
    ctx.lineTo(cx - cubeW * 0.14, ftopL + 4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(224, 244, 250, 0.4)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // тёмные грани крыши
    ctx.fillStyle = 'rgba(28, 52, 62, 0.35)';
    ctx.beginPath();
    ctx.moveTo(cx - cubeW * 0.24, cubeTop - cubeH * 0.1);
    ctx.lineTo(cx + cubeW * 0.26, cubeTop - cubeH * 0.14);
    ctx.lineTo(fr, ftopR);
    ctx.lineTo(cx + cubeW * 0.18, ftopR + 2);
    ctx.closePath();
    ctx.fill();

    // сетка остекления
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(fl, ftopL);
    ctx.lineTo(fr, ftopR);
    ctx.lineTo(fr + cubeW * 0.04, fbot);
    ctx.lineTo(fl - cubeW * 0.02, fbot);
    ctx.closePath();
    ctx.clip();
    ctx.strokeStyle = 'rgba(230, 246, 250, 0.34)';
    ctx.lineWidth = 0.9;
    const cols = 8;
    for (let c = 1; c < cols; c++) {
      const px = fl + (cubeW * c) / cols;
      ctx.beginPath();
      ctx.moveTo(px, ftopL);
      ctx.lineTo(px + cubeW * 0.04, fbot);
      ctx.stroke();
    }
    for (let r = 1; r < 5; r++) {
      const py = ftopL + ((fbot - ftopL) * r) / 5;
      ctx.beginPath();
      ctx.moveTo(fl - cubeW * 0.02, py);
      ctx.lineTo(fr + cubeW * 0.04, py - 2);
      ctx.stroke();
    }
    // тёплые окна и блики
    ctx.fillStyle = 'rgba(255, 224, 166, 0.3)';
    for (let i = 0; i < 5; i++) {
      const px = fl + cubeW * (0.08 + (i % 3) * 0.3);
      const py = ftopL + (fbot - ftopL) * (0.28 + Math.floor(i / 3) * 0.3);
      ctx.fillRect(px, py, cubeW * 0.11, (fbot - ftopL) * 0.14);
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath();
    ctx.moveTo(fl + cubeW * 0.14, ftopL + 2);
    ctx.lineTo(fl + cubeW * 0.3, ftopL + 1);
    ctx.lineTo(fl + cubeW * 0.2, fbot);
    ctx.lineTo(fl + cubeW * 0.06, fbot);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // боковая тень куба
    ctx.fillStyle = 'rgba(18, 38, 48, 0.28)';
    ctx.beginPath();
    ctx.moveTo(fr, ftopR);
    ctx.lineTo(fr + cubeW * 0.04, fbot);
    ctx.lineTo(fr - cubeW * 0.06, fbot);
    ctx.lineTo(fr - cubeW * 0.04, ftopR + 2);
    ctx.closePath();
    ctx.fill();

    // окно, из которого летят книги
    const winX = f.x + f.w * 0.5;
    const winY = f.y + f.h * 0.3;
    ctx.fillStyle = 'rgba(255, 214, 140, 0.75)';
    ctx.fillRect(winX, winY, 17, 21);
    ctx.strokeStyle = 'rgba(28, 46, 54, 0.75)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(winX, winY, 17, 21);
    ctx.beginPath();
    ctx.moveTo(winX, winY + 10);
    ctx.lineTo(winX + 17, winY + 10);
    ctx.stroke();

    // вывеска
    ctx.fillStyle = 'rgba(236, 248, 252, 0.86)';
    ctx.font = '700 8px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('НАЦИОНАЛЬНАЯ БИБЛИОТЕКА', cx, baseY + 9);
  }

  // --- Цнянское водохранилище ---------------------------------------------

  /** Дамба-настил: по ней ездят на велосипеде с берега на остров. */
  drawLakePath(ctx, game, scene, t) {
    const island = game.lakeIsland();
    const edge = game.lakeBeachEdge();
    const y = scene.waterY + 6;
    const segments = [
      [scene.shoreX - 6, island.x - island.w * 0.96],
      [island.x + island.w * 0.96, edge + 4],
    ];
    for (const [x0, x1] of segments) {
      if (x1 <= x0) continue;
      ctx.fillStyle = 'rgba(126, 101, 70, 0.9)';
      ctx.fillRect(x0, y, x1 - x0, 5);
      ctx.strokeStyle = 'rgba(70, 54, 36, 0.55)';
      ctx.lineWidth = 1;
      for (let x = x0 + 6; x < x1; x += 11) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 5);
        ctx.stroke();
      }
      // столбики и отражение
      ctx.strokeStyle = 'rgba(66, 52, 34, 0.8)';
      ctx.lineWidth = 2;
      for (let x = x0 + 14; x < x1; x += 54) {
        ctx.beginPath();
        ctx.moveTo(x, y + 5);
        ctx.lineTo(x, y + 22);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(230, 250, 245, 0.2)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let x = x0; x <= x1; x += 12) {
        const wy = y + 6 + Math.sin(x * 0.05 + t * 2) * 1.2;
        if (x === x0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
  }

  /** Складной велосипед на дамбе: стоит у берега или едет под героем. */
  drawBicycle(ctx, x, y, t, mounted) {
    const r = mounted ? 14 : 11;
    const bob = mounted ? Math.sin(t * 5.5) * 0.6 : 0;
    const rear = -r * 1.15;
    const front = r * 1.15;

    ctx.save();
    ctx.translate(x, y + bob);

    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.95, 3, 0, 0, TAU);
    ctx.fill();

    // колёса
    ctx.strokeStyle = '#20282c';
    ctx.lineWidth = 1.8;
    for (const wx of [rear, front]) {
      ctx.beginPath();
      ctx.arc(wx, -r, r, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(wx, -r, r * 0.3, 0, TAU);
      ctx.stroke();
    }

    // рама
    ctx.strokeStyle = '#2f7f86';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(rear, -r);
    ctx.lineTo(-r * 0.15, -r * 0.55);
    ctx.lineTo(-r * 0.5, -r * 1.9);
    ctx.moveTo(-r * 0.15, -r * 0.55);
    ctx.lineTo(front * 0.62, -r * 1.75);
    ctx.lineTo(front, -r);
    ctx.stroke();

    // седло и руль
    ctx.strokeStyle = '#1c2428';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(-r * 0.5, -r * 1.9);
    ctx.lineTo(-r * 0.95, -r * 1.95);
    ctx.moveTo(front * 0.62, -r * 1.75);
    ctx.lineTo(front * 0.78, -r * 2.1);
    ctx.stroke();

    ctx.restore();
  }

  /** Северный берег: дома с надписью «Северный берег». */
  drawNorthShore(ctx, game, scene, t, theme) {
    const baseY = scene.bankY + 2;
    const houses = [
      { x: Math.max(-42, scene.shoreX - 168), w: 74, h: 52, wall: '#d9c9a8', roof: '#8a4a3a' },
      { x: Math.max(-112, scene.shoreX - 252), w: 62, h: 44, wall: '#c8b898', roof: '#4a5f72' },
    ];
    for (const h of houses) {
      ctx.fillStyle = h.wall;
      ctx.fillRect(h.x, baseY - h.h, h.w, h.h);
      ctx.fillStyle = h.roof;
      ctx.beginPath();
      ctx.moveTo(h.x - 6, baseY - h.h);
      ctx.lineTo(h.x + h.w * 0.5, baseY - h.h - 22);
      ctx.lineTo(h.x + h.w + 6, baseY - h.h);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 226, 160, 0.75)';
      ctx.fillRect(h.x + 10, baseY - h.h + 12, 14, 12);
      ctx.fillRect(h.x + h.w - 24, baseY - h.h + 12, 14, 12);
      ctx.strokeStyle = 'rgba(60, 48, 36, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(h.x + 10, baseY - h.h + 12, 14, 12);
      ctx.strokeRect(h.x + h.w - 24, baseY - h.h + 12, 14, 12);
    }

    // деревянная табличка с названием берега — над головой героя
    const sx = Math.max(10, scene.shoreX - 104);
    const sy = baseY - 132;
    ctx.strokeStyle = '#6a4a2a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(sx, baseY);
    ctx.lineTo(sx, sy + 6);
    ctx.moveTo(sx + 92, baseY);
    ctx.lineTo(sx + 92, sy + 6);
    ctx.stroke();
    ctx.fillStyle = '#a87a46';
    roundRect(ctx, sx - 6, sy - 12, 104, 26, 4);
    ctx.fill();
    ctx.strokeStyle = '#5f3f22';
    ctx.lineWidth = 1.6;
    roundRect(ctx, sx - 6, sy - 12, 104, 26, 4);
    ctx.stroke();
    ctx.fillStyle = '#f6ecd2';
    ctx.font = '800 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('СЕВЕРНЫЙ БЕРЕГ', sx + 46, sy + 1);
    ctx.textBaseline = 'alphabetic';

    // На знаке висит железная табличка с ребусом: подсказываем нажатие.
    if (
      game &&
      game.isLake &&
      !game.tsnyanskQuest.tablet &&
      !game.lake.moving &&
      game.lake.stop === 0
    ) {
      ctx.fillStyle = 'rgba(255, 214, 120, 0.92)';
      ctx.font = '700 8px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('НАЖМИ НА ЗНАК', sx + 46, sy - 20);
      ctx.textAlign = 'left';
    }
  }

  /** Южный пляж: песок, вода у кромки. */
  drawSouthBeach(ctx, game, scene, t, theme) {
    const edge = game.lakeBeachEdge();
    const W = this.worldW;
    const H = this.worldH;
    const y = scene.bankY;

    const sand = ctx.createLinearGradient(0, y - 40, 0, H);
    sand.addColorStop(0, '#efdfb4');
    sand.addColorStop(0.3, '#d8c295');
    sand.addColorStop(1, '#8f7a58');
    ctx.fillStyle = sand;
    ctx.beginPath();
    ctx.moveTo(edge - 26, scene.waterY + 8);
    ctx.quadraticCurveTo(edge - 4, y - 6, edge + 18, y);
    ctx.lineTo(W + 30, y - 3);
    ctx.lineTo(W + 30, H + 20);
    ctx.lineTo(edge + 30, H + 20);
    ctx.quadraticCurveTo(edge - 4, scene.waterY + 40, edge - 26, scene.waterY + 8);
    ctx.closePath();
    ctx.fill();

    // мокрый песок и пена у воды
    ctx.fillStyle = 'rgba(255, 248, 224, 0.4)';
    ctx.beginPath();
    ctx.ellipse(edge - 6, scene.waterY + 4, 32, 4, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(240, 250, 244, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let x = edge - 18; x < W; x += 10) {
      const wy = scene.waterY + 3 + Math.sin(x * 0.04 + t * 2.1) * 1.6;
      if (x === edge - 18) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();

    // следы на песке
    ctx.fillStyle = 'rgba(160, 138, 98, 0.28)';
    for (let i = 0; i < 8; i++) {
      const px = edge + 18 + ((i * 53) % Math.max(24, W - edge - 30));
      const py = y + 12 + ((i * 17) % 46);
      ctx.beginPath();
      ctx.ellipse(px, py, 3, 1.6, 0, 0, TAU);
      ctx.fill();
    }
  }

  /** Спасательная станция МЧС на южном пляже. */
  drawRescueStation(ctx, game, scene, t) {
    const st = game.rescueStation();
    const y = st.topY;
    const w = st.w * 0.82;
    const h = 58;
    const x = st.x - w / 2;

    // песчаная дюна под станцией
    ctx.fillStyle = 'rgba(214, 194, 148, 0.85)';
    ctx.beginPath();
    ctx.ellipse(st.x, y + 4, w * 0.78, 12, 0, 0, TAU);
    ctx.fill();

    // будка
    ctx.fillStyle = '#f0e8d8';
    ctx.fillRect(x, y - h, w, h);
    ctx.fillStyle = '#c8402e';
    ctx.fillRect(x, y - h, w, 9);
    ctx.fillStyle = '#f0e8d8';
    ctx.fillRect(x + w * 0.5 - 3, y - h, 6, h);
    ctx.fillStyle = 'rgba(90, 120, 140, 0.55)';
    ctx.fillRect(x + 10, y - h + 20, w * 0.34, 22);
    ctx.fillRect(x + w - 46, y - h + 20, w * 0.34, 22);
    ctx.strokeStyle = '#7d6a52';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(x + 10, y - h + 20, w * 0.34, 22);
    ctx.strokeRect(x + w - 46, y - h + 20, w * 0.34, 22);

    // крыша
    ctx.fillStyle = '#3e5764';
    ctx.beginPath();
    ctx.moveTo(x - 8, y - h);
    ctx.lineTo(x + w / 2, y - h - 20);
    ctx.lineTo(x + w + 8, y - h);
    ctx.closePath();
    ctx.fill();

    // вышка с флагом
    const tx = x + w - 14;
    ctx.strokeStyle = '#8a9198';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(tx, y - h);
    ctx.lineTo(tx, y - h - 56);
    ctx.stroke();
    ctx.fillStyle = '#e8702a';
    ctx.beginPath();
    ctx.moveTo(tx, y - h - 56);
    ctx.lineTo(tx + 24, y - h - 48 + Math.sin(t * 2.4) * 2);
    ctx.lineTo(tx, y - h - 40);
    ctx.closePath();
    ctx.fill();

    // вывеска
    ctx.fillStyle = '#1e4252';
    ctx.font = '800 7px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('СПАСАТЕЛЬНАЯ', x + w / 2, y - h + 38);
    ctx.fillText('СТАНЦИЯ', x + w / 2, y - h + 46);

    // Сирена на крыше мигает, пока спасатели на воде.
    const alarm = game.lake && game.lake.rescueAlarmT > 0;
    if (alarm) {
      const blink = Math.sin(t * 14) > 0;
      const lx = x + w * 0.22;
      const ly = y - h - 8;
      if (blink) {
        const glow = ctx.createRadialGradient(lx, ly, 1, lx, ly, 46);
        glow.addColorStop(0, 'rgba(255, 96, 48, 0.7)');
        glow.addColorStop(1, 'rgba(255, 96, 48, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(lx - 46, ly - 46, 92, 92);
      }
      ctx.fillStyle = blink ? '#ff5a2e' : '#7a2f22';
      ctx.beginPath();
      ctx.arc(lx, ly, 4.2, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#4a3a34';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(lx, ly, 5.4, Math.PI, TAU);
      ctx.stroke();
    } else if (!game.lake.moving) {
      ctx.fillStyle = 'rgba(255, 246, 214, 0.78)';
      ctx.font = '700 8px system-ui, sans-serif';
      ctx.fillText('НАЖМИ: СИРЕНА', st.x, y + 16);
    }
    ctx.textAlign = 'left';
  }

  /** Спасатель в оранжевой форме. */
  drawRescueFigure(ctx, x, y, dir, t, phase = 0) {
    const swing = Math.sin(t * 4 + phase) * 3;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir >= 0 ? 1 : -1, 1);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 1, 9, 3, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#2b3b3f';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-2, -16);
    ctx.lineTo(-3 + swing, -1);
    ctx.moveTo(3, -16);
    ctx.lineTo(4 - swing, -1);
    ctx.stroke();
    ctx.strokeStyle = '#e8702a';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(0, -36);
    ctx.lineTo(0, -16);
    ctx.stroke();
    ctx.fillStyle = '#e9b58f';
    ctx.beginPath();
    ctx.arc(0, -41, 5.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#c8402e';
    ctx.beginPath();
    ctx.arc(0, -43, 5.8, Math.PI, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffe27a';
    ctx.fillRect(-4.4, -38.4, 8.8, 2.2);
    ctx.restore();
  }

  /** Пляж на острове: лежаки и отдыхающие под яблоней. */
  drawLoungers(ctx, game, scene, t) {
    const island = game.lakeIsland();
    game.lake.beach.forEach((b, i) => {
      const x = island.x + island.w * (0.14 + i * 0.3);
      const y = island.topY + 9;
      const onLounger = b.mode === 'rest';

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(0.62, 0.62);

      // лежак
      ctx.strokeStyle = '#b9c4c8';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-22, -10);
      ctx.lineTo(22, -10);
      ctx.moveTo(-18, -10);
      ctx.lineTo(-15, 0);
      ctx.moveTo(18, -10);
      ctx.lineTo(15, 0);
      ctx.stroke();
      ctx.strokeStyle = '#e8eef0';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-22, -12);
      ctx.lineTo(20, -12);
      ctx.stroke();
      ctx.fillStyle = onLounger ? b.color : 'rgba(220, 226, 226, 0.5)';
      ctx.fillRect(-20, -20, 34, 8);

      if (onLounger) {
        // отдыхающий лежит лицом к воде
        ctx.fillStyle = '#e9b58f';
        ctx.beginPath();
        ctx.arc(18, -19, 5, 0, TAU);
        ctx.fill();
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.arc(18, -21, 5.2, Math.PI, TAU);
        ctx.fill();
      }
      ctx.restore();
    });

    // Подсказка про педаль: пинпойнтер ищет металл под скамейкой.
    if (game.lake.stop === 1 && !game.lake.moving && !game.tsnyanskQuest.pedal) {
      const hasPin = game.ownedGear.has('gear_pinpointer');
      ctx.fillStyle = hasPin ? 'rgba(255, 232, 150, 0.92)' : 'rgba(255, 216, 170, 0.78)';
      ctx.font = '700 8px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        hasPin ? 'ПИНПОЙНТЕР: ПОД СКАМЕЙКОЙ' : 'ПОД СКАМЕЙКОЙ ЧТО-ТО ЕСТЬ',
        island.x + island.w * 0.44,
        island.topY - 14
      );
      ctx.textAlign = 'left';
    }
  }

  /** Отдыхающие в воде, спасённые и те, кого буксирует спасатель. */
  drawLakeSwimmers(ctx, game, scene, t) {
    for (const b of game.lake.beach) {
      if (b.mode === 'saved') {
        // Спасённый сидит на песке южного пляжа.
        const sx = b.x;
        const sy = scene.bankY;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
        ctx.beginPath();
        ctx.ellipse(0, 2, 10, 3, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#e9b58f';
        ctx.lineWidth = 3.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-2, -8);
        ctx.lineTo(-8, 1);
        ctx.moveTo(2, -8);
        ctx.lineTo(8, 1);
        ctx.stroke();
        ctx.lineCap = 'butt';
        ctx.fillStyle = b.color;
        roundRect(ctx, -6, -18, 12, 12, 3);
        ctx.fill();
        ctx.fillStyle = '#e9b58f';
        ctx.beginPath();
        ctx.arc(0, -23, 5, 0, TAU);
        ctx.fill();
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.arc(0, -24.4, 5.2, Math.PI, TAU);
        ctx.fill();
        ctx.restore();
        continue;
      }
      if (b.mode !== 'swim' && b.mode !== 'towed') continue;
      const panic = b.mode === 'towed' ? 3.6 : 1;
      const y = scene.waterY + 2 + Math.sin(t * 2.4 * panic + b.phase) * 1.6;
      const swing = Math.sin(t * 3.4 + b.phase) * 6;
      ctx.strokeStyle = 'rgba(235, 250, 250, 0.4)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(b.x, y + 6, 12, 3, 0, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = '#e9b58f';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (b.mode === 'towed') {
        // Буксируемый поднимает руки и бьёт по воде.
        ctx.moveTo(b.x - 4, y - 2);
        ctx.lineTo(b.x - 10 - swing * 0.4, y - 12);
        ctx.moveTo(b.x + 4, y - 2);
        ctx.lineTo(b.x + 10 + swing * 0.4, y - 12);
      } else {
        ctx.moveTo(b.x - 4, y);
        ctx.lineTo(b.x - 11 + swing, y + 2);
        ctx.moveTo(b.x + 4, y);
        ctx.lineTo(b.x + 11 - swing, y + 2);
      }
      ctx.stroke();
      ctx.lineCap = 'butt';
      ctx.fillStyle = '#e9b58f';
      ctx.beginPath();
      ctx.arc(b.x, y - 5, 5.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(b.x, y - 5.6, 5.4, Math.PI * 1.06, Math.PI * 1.94);
      ctx.fill();
    }
  }

  /** Спасатель в воде: оранжевый жилет, кепка, гребок руками. */
  drawRescueSwimmer(ctx, r, scene, t) {
    const y = r.y || scene.waterY + 2;
    const dir = r.dir >= 0 ? 1 : -1;
    const swing = Math.sin(t * 4.6 + r.phase) * 7;

    ctx.save();
    ctx.translate(r.x, y + Math.sin(t * 2.6 + r.phase) * 0.9);
    ctx.scale(dir, 1);

    ctx.strokeStyle = 'rgba(240, 252, 250, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 7, 15, 3.2, 0, 0, TAU);
    ctx.stroke();

    // руки
    ctx.strokeStyle = '#e9b58f';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-3, -1);
    ctx.lineTo(-12, -5 + swing * 0.4);
    ctx.moveTo(4, -1);
    ctx.lineTo(12, -6 - swing * 0.4);
    ctx.stroke();
    ctx.lineCap = 'butt';

    // жилет
    ctx.fillStyle = '#e8702a';
    roundRect(ctx, -6, -8, 12, 10, 3);
    ctx.fill();
    ctx.fillStyle = '#f6f2e2';
    ctx.fillRect(-6, -4.4, 12, 2);

    // голова в красной кепке
    ctx.fillStyle = '#e9b58f';
    ctx.beginPath();
    ctx.arc(0, -12, 4.8, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#c8402e';
    ctx.beginPath();
    ctx.arc(0, -13.4, 5, Math.PI, TAU);
    ctx.fill();
    ctx.restore();
  }

  /** Остров с яблоней и сидящими утками. */
  drawIsland(ctx, game, scene, t) {
    const island = game.lakeIsland();
    const wl = scene.waterY;
    const top = island.topY;

    // тень и мокрый песок
    ctx.fillStyle = 'rgba(60, 50, 30, 0.22)';
    ctx.beginPath();
    ctx.ellipse(island.x, wl + 10, island.w * 1.2, 10, 0, 0, TAU);
    ctx.fill();

    const sand = ctx.createLinearGradient(0, top - 6, 0, wl + 14);
    sand.addColorStop(0, '#f0e0b4');
    sand.addColorStop(0.55, '#d6be92');
    sand.addColorStop(1, '#a4906c');
    ctx.fillStyle = sand;
    ctx.beginPath();
    ctx.moveTo(island.x - island.w, wl + 10);
    ctx.quadraticCurveTo(island.x - island.w * 0.95, top + 8, island.x - island.w * 0.52, top);
    ctx.quadraticCurveTo(island.x, top - 7, island.x + island.w * 0.55, top);
    ctx.quadraticCurveTo(island.x + island.w * 0.95, top + 8, island.x + island.w, wl + 10);
    ctx.closePath();
    ctx.fill();

    // травка на вершине
    ctx.fillStyle = '#7f9a5c';
    ctx.beginPath();
    ctx.ellipse(island.x - 4, top + 2, island.w * 0.62, 7, 0, 0, TAU);
    ctx.fill();

    // пена у кромки
    ctx.strokeStyle = 'rgba(244, 252, 248, 0.5)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let x = island.x - island.w; x <= island.x + island.w; x += 9) {
      const y = wl + 8 + Math.sin(x * 0.08 + t * 2) * 1.6;
      if (x === island.x - island.w) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // яблоня
    const tree = game.appleTreePos();
    const trunkBase = top + 2;
    ctx.strokeStyle = '#6b4a2c';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tree.x, trunkBase);
    ctx.quadraticCurveTo(tree.x - 5, tree.y + 36, tree.x - 2, tree.y + 6);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(tree.x - 3, tree.y + 30);
    ctx.lineTo(tree.x - 26, tree.y + 8);
    ctx.moveTo(tree.x - 3, tree.y + 20);
    ctx.lineTo(tree.x + 22, tree.y + 2);
    ctx.stroke();
    ctx.lineCap = 'butt';

    const sway = Math.sin(t * 0.8) * 2;
    const blobs = [
      { x: -26, y: 12, r: 26 },
      { x: 18, y: 6, r: 28 },
      { x: -2, y: -12, r: 32 },
      { x: 0, y: 20, r: 24 },
    ];
    for (const b of blobs) {
      ctx.fillStyle = '#4f7a3e';
      ctx.beginPath();
      ctx.arc(tree.x + b.x + sway, tree.y + b.y, b.r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(140, 190, 110, 0.45)';
      ctx.beginPath();
      ctx.arc(tree.x + b.x + sway - 4, tree.y + b.y - 5, b.r * 0.55, 0, TAU);
      ctx.fill();
    }

    // яблоки — их количество равно съедобным
    for (let i = 0; i < game.lake.apples; i++) {
      const a = (i / 6) * TAU + 0.6;
      const ax = tree.x + Math.cos(a) * 34 + sway;
      const ay = tree.y + Math.sin(a) * 22 - 4;
      ctx.fillStyle = '#d8402e';
      ctx.beginPath();
      ctx.arc(ax, ay, 4.4, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 220, 190, 0.75)';
      ctx.beginPath();
      ctx.arc(ax - 1.4, ay - 1.6, 1.3, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#5f7a3a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ax, ay - 4);
      ctx.lineTo(ax + 1.6, ay - 6.4);
      ctx.stroke();
    }

    // утки на острове
    for (const d of game.lake.ducks) {
      if (d.mode !== 'island') continue;
      this.drawDuck(ctx, island.x + d.offX, top + 1, d.offX < 0 ? -1 : 1, t, d.phase, true);
    }
  }

  /** Утка: на песке или на воде. */
  drawDuck(ctx, x, y, dir, t, phase, onLand) {
    ctx.save();
    ctx.translate(x, y + (onLand ? 0 : Math.sin(t * 2.2 + phase) * 0.8));
    ctx.scale(dir >= 0 ? 1 : -1, 1);

    if (!onLand) {
      ctx.strokeStyle = 'rgba(240, 252, 250, 0.45)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(0, 3, 13, 2.6, 0, 0, TAU);
      ctx.stroke();
    }

    // тело
    ctx.fillStyle = '#e8e4d4';
    ctx.beginPath();
    ctx.ellipse(0, -3, 10, 6, 0, 0, TAU);
    ctx.fill();
    // крыло
    ctx.fillStyle = '#b9b8a6';
    ctx.beginPath();
    ctx.ellipse(-1, -3.4, 6, 3.2, 0.2, 0, TAU);
    ctx.fill();
    // хвост
    ctx.fillStyle = '#cfccb8';
    ctx.beginPath();
    ctx.moveTo(-9, -4);
    ctx.lineTo(-15, -7);
    ctx.lineTo(-14, -1);
    ctx.closePath();
    ctx.fill();
    // шея и голова
    ctx.fillStyle = '#2f6e4a';
    ctx.beginPath();
    ctx.moveTo(5, -6);
    ctx.quadraticCurveTo(9, -13, 7, -16);
    ctx.lineTo(4, -15);
    ctx.quadraticCurveTo(5, -10, 2, -6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2f6e4a';
    ctx.beginPath();
    ctx.arc(6.5, -17, 4, 0, TAU);
    ctx.fill();
    // клюв
    ctx.fillStyle = '#e8a13a';
    ctx.beginPath();
    ctx.moveTo(9.6, -17.4);
    ctx.lineTo(14, -16);
    ctx.lineTo(9.6, -14.8);
    ctx.closePath();
    ctx.fill();
    // глаз
    ctx.fillStyle = '#14201c';
    ctx.beginPath();
    ctx.arc(7.4, -18.4, 0.9, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /** Водолаз МЧС под водой: синий гидрокостюм, шлем с фонарями, баллоны, ласты. */
  drawDiverUnderwater(ctx, game, scene, t) {
    const d = game.lake.diver;
    if (!d) return;
    if (d.mode === 'ashore') return;
    if (d.mode === 'climb' && d.y < scene.waterY + 8) return;
    const dir = d.dir >= 0 ? 1 : -1;
    const kick = Math.sin(t * 3.4) * 0.22;

    ctx.save();
    ctx.globalAlpha = d.mode === 'climb' ? 0.7 : 1;
    ctx.translate(d.x, d.y);
    ctx.scale(dir, 1);

    // пузырьки
    ctx.fillStyle = 'rgba(220, 250, 255, 0.55)';
    for (let i = 0; i < 3; i++) {
      const py = -12 - ((t * 26 + i * 14) % 40);
      ctx.beginPath();
      ctx.arc(12 + Math.sin(t * 2 + i) * 3, py, 1.4 + (i % 2) * 0.7, 0, TAU);
      ctx.fill();
    }

    // ласты
    ctx.fillStyle = '#1b2c3c';
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(-30, side * 4);
      ctx.rotate(kick * side);
      ctx.beginPath();
      ctx.ellipse(-8, 0, 12, 4.6, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // ноги
    ctx.strokeStyle = '#1f3b5c';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-22, -3);
    ctx.lineTo(-10, -2);
    ctx.moveTo(-22, 4);
    ctx.lineTo(-10, 3);
    ctx.stroke();

    // корпус
    ctx.fillStyle = '#24486e';
    roundRect(ctx, -12, -9, 30, 18, 7);
    ctx.fill();
    // оранжевые полосы
    ctx.fillStyle = '#e8702a';
    ctx.fillRect(-8, -9, 4, 18);
    ctx.fillRect(6, -9, 4, 18);
    ctx.fillStyle = 'rgba(210, 226, 236, 0.75)';
    ctx.fillRect(-13, -2, 32, 2.2);

    // баллон за спиной
    ctx.fillStyle = '#c8d4dc';
    roundRect(ctx, -8, -20, 20, 10, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.fillRect(-6, -18.5, 16, 2);

    // руки
    ctx.strokeStyle = '#24486e';
    ctx.lineWidth = 5.6;
    ctx.beginPath();
    ctx.moveTo(8, -6);
    ctx.lineTo(20, -3 + Math.sin(t * 2.4) * 2);
    ctx.stroke();
    ctx.fillStyle = '#101a22';
    ctx.beginPath();
    ctx.arc(22, -3 + Math.sin(t * 2.4) * 2, 3.4, 0, TAU);
    ctx.fill();

    // шлем
    const hx = 22;
    const hy = -6;
    ctx.fillStyle = '#24486e';
    ctx.beginPath();
    ctx.arc(hx, hy, 10.5, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#9fb3c2';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // круглый иллюминатор
    ctx.fillStyle = 'rgba(190, 230, 240, 0.85)';
    ctx.beginPath();
    ctx.arc(hx + 2.6, hy, 6.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#e9b58f';
    ctx.beginPath();
    ctx.arc(hx + 3, hy, 4.6, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#2b2b2b';
    ctx.fillRect(hx + 4, hy - 3, 1.6, 2.4);
    ctx.fillRect(hx + 7, hy - 3, 1.6, 2.4);
    // фонари
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath();
    ctx.arc(hx - 2, hy - 9, 2.2, 0, TAU);
    ctx.arc(hx + 6, hy - 9.6, 2, 0, TAU);
    ctx.fill();
    ctx.globalAlpha *= 0.35;
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath();
    ctx.arc(hx - 2, hy - 9, 7, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /** Водолаз стоит на берегу (две минуты отдыха). */
  drawDiverStanding(ctx, game, scene, t) {
    const d = game.lake.diver;
    if (!d || d.mode !== 'ashore') return;
    const x = d.x;
    const y = game.rescueStation().topY + 2;
    const sway = Math.sin(t * 1.4) * 1.2;

    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 14, 4, 0, 0, TAU);
    ctx.fill();

    // ласты
    ctx.fillStyle = '#1b2c3c';
    ctx.beginPath();
    ctx.ellipse(-9, -2, 11, 4, 0, 0, TAU);
    ctx.ellipse(9, -2, 11, 4, 0, 0, TAU);
    ctx.fill();

    // ноги
    ctx.strokeStyle = '#1f3b5c';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4, -34);
    ctx.lineTo(-6, -4);
    ctx.moveTo(4, -34);
    ctx.lineTo(6, -4);
    ctx.stroke();

    // корпус
    ctx.fillStyle = '#24486e';
    roundRect(ctx, -11, -56, 22, 24, 6);
    ctx.fill();
    ctx.fillStyle = '#e8702a';
    ctx.fillRect(-9, -56, 4, 24);
    ctx.fillRect(5, -56, 4, 24);
    ctx.fillStyle = 'rgba(210, 226, 236, 0.8)';
    ctx.fillRect(-11, -45, 22, 2.4);

    // баллон за спиной
    ctx.fillStyle = '#c8d4dc';
    roundRect(ctx, -16, -58, 9, 26, 4);
    ctx.fill();

    // шлем
    ctx.fillStyle = '#24486e';
    ctx.beginPath();
    ctx.arc(0, -64 + sway * 0.3, 10, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#9fb3c2';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = 'rgba(190, 230, 240, 0.9)';
    ctx.beginPath();
    ctx.arc(1.5, -64, 6.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#e9b58f';
    ctx.beginPath();
    ctx.arc(2, -64, 4.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#2b2b2b';
    ctx.fillRect(2, -67, 1.6, 2.2);
    ctx.fillRect(5, -67, 1.6, 2.2);
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath();
    ctx.arc(-6, -72, 2.2, 0, TAU);
    ctx.arc(4, -73, 2, 0, TAU);
    ctx.fill();
    ctx.restore();

    // табличка с оставшимся временем
    ctx.fillStyle = 'rgba(143, 216, 255, 0.9)';
    ctx.font = '700 8px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`НА БЕРЕГУ ${Math.ceil(Math.max(0, 120 - d.t))} с`, x, y - 86);
    ctx.textAlign = 'left';
  }

  /** Патрульный катер МЧС у спасательной станции. */
  drawLakePatrol(ctx, game, scene, t) {
    const st = game.rescueStation();
    const x = st.landX - 96 + Math.sin(t * 0.22) * 34;
    const y = scene.waterY + 4 + Math.sin(t * 1.8) * 1.2;

    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#c8402e';
    ctx.beginPath();
    ctx.moveTo(-26, -6);
    ctx.lineTo(26, -6);
    ctx.quadraticCurveTo(18, 8, 0, 9);
    ctx.quadraticCurveTo(-18, 8, -26, -6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f0e8d8';
    ctx.fillRect(-22, -4, 44, 2.6);
    ctx.fillStyle = '#f2f4f4';
    roundRect(ctx, -8, -18, 18, 12, 3);
    ctx.fill();
    ctx.fillStyle = 'rgba(40, 70, 90, 0.55)';
    ctx.fillRect(-5, -15, 12, 6);
    const blink = Math.sin(t * 7) > 0;
    ctx.fillStyle = blink ? '#8fd8ff' : '#3f7fa8';
    ctx.fillRect(-1, -22, 5, 4);
    ctx.restore();
  }

  /** Вся жизнь Цнянки на поверхности. */
  drawLakeProps(ctx, game, scene, t, theme) {
    this.drawLakePath(ctx, game, scene, t);

    // Велосипед: под героем во время переправы или припаркован у остановки.
    if (game.bikeOwned) {
      if (game.onBike) {
        this.drawBicycle(ctx, scene.playerX, scene.feetY, t, true);
      } else if (!game.lake.moving) {
        const stop = game.lakeStops()[game.lake.stop];
        const shift = game.lake.stop === 1 ? -game.lakeIsland().w * 0.35 : 0;
        this.drawBicycle(ctx, stop.x + shift, scene.feetY, t, false);
      }
    }

    this.drawSouthBeach(ctx, game, scene, t, theme);
    this.drawNorthShore(ctx, game, scene, t, theme);
    this.drawRescueStation(ctx, game, scene, t);

    for (const r of game.lake.rescuers) {
      if (r.mode === 'run' || r.mode === 'back' || r.mode === 'climb') {
        this.drawRescueFigure(ctx, r.x, r.y || game.rescueStation().topY + 2, r.dir, t, r.phase);
      } else if (r.mode !== 'station') {
        this.drawRescueSwimmer(ctx, r, scene, t);
      } else {
        this.drawRescueFigure(ctx, r.x, game.rescueStation().topY + 2, r.dir, t, r.phase);
      }
    }

    this.drawIsland(ctx, game, scene, t);
    this.drawLoungers(ctx, game, scene, t);
    this.drawLakeSwimmers(ctx, game, scene, t);

    // утки на воде
    for (const d of game.lake.ducks) {
      if (d.mode !== 'water') continue;
      this.drawDuck(ctx, d.x, scene.waterY + 1, d.dir, t, d.phase, false);
    }

    this.drawLakePatrol(ctx, game, scene, t);
    this.drawDiverStanding(ctx, game, scene, t);

    // подсказка у яблони, пока стоишь на острове
    if (game.lake.stop === 1 && !game.lake.moving && game.lake.apples > 0) {
      const tree = game.appleTreePos();
      ctx.fillStyle = 'rgba(255, 246, 214, 0.85)';
      ctx.font = '700 9px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('НАЖМИ НА ЯБЛОКИ', tree.x, tree.y - 46);
      ctx.textAlign = 'left';
    }
  }

  /** Бронированный речной патрульный катер МЧС с неоновым следом. */
  drawPatrol(ctx, game, scene, t) {
    if (game.location.id !== 'minsk') return;
    const { x, y } = game.patrolPos();
    const bob = Math.sin(t * 1.7) * 1.2;
    const wakePulse = 0.65 + Math.sin(t * 7) * 0.18;

    ctx.save();
    ctx.translate(x, y + bob);

    // Неоновый след за кормой — пульсирующие полосы на воде.
    ctx.save();
    ctx.globalAlpha = wakePulse;
    const wakeGlow = ctx.createRadialGradient(-45, 9, 2, -45, 9, 45);
    wakeGlow.addColorStop(0, 'rgba(67, 255, 226, 0.56)');
    wakeGlow.addColorStop(1, 'rgba(31, 205, 197, 0)');
    ctx.fillStyle = wakeGlow;
    ctx.beginPath();
    ctx.ellipse(-47, 10, 48, 10, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#44ffe2';
    ctx.lineWidth = 1.5;
    ctx.shadowColor = '#31fbe0';
    ctx.shadowBlur = 9;
    for (let i = 0; i < 3; i++) {
      const drift = (t * (15 + i * 7)) % 22;
      ctx.globalAlpha = wakePulse * (0.58 - i * 0.12);
      ctx.beginPath();
      ctx.moveTo(-29 - drift, 6 + i * 3);
      ctx.quadraticCurveTo(-48 - drift, 2 + i * 5, -71 - drift, 7 + i * 3);
      ctx.stroke();
    }
    ctx.restore();

    // Тёмный бронированный корпус с угловатым носом и усиленным килем.
    ctx.fillStyle = '#202d2b';
    ctx.beginPath();
    ctx.moveTo(-39, -9);
    ctx.lineTo(31, -9);
    ctx.lineTo(42, -5);
    ctx.lineTo(35, 3);
    ctx.quadraticCurveTo(24, 12, -8, 13);
    ctx.lineTo(-31, 8);
    ctx.lineTo(-40, 1);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#64736a';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Бортовые бронеплиты и нижняя кромка.
    ctx.fillStyle = '#394640';
    ctx.beginPath();
    ctx.moveTo(-34, -7);
    ctx.lineTo(32, -7);
    ctx.lineTo(37, -4);
    ctx.lineTo(31, 0);
    ctx.lineTo(-32, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#111a19';
    ctx.beginPath();
    ctx.moveTo(-31, 6);
    ctx.quadraticCurveTo(2, 13, 32, 2);
    ctx.lineTo(28, 7);
    ctx.quadraticCurveTo(0, 16, -27, 10);
    ctx.closePath();
    ctx.fill();

    // Царапины, заклёпки и масляные потёки на потёртой броне.
    ctx.strokeStyle = 'rgba(190, 199, 171, 0.58)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-27, -5); ctx.lineTo(-20, -2);
    ctx.moveTo(-13, -6); ctx.lineTo(-8, -3);
    ctx.moveTo(20, -5); ctx.lineTo(25, -3);
    ctx.moveTo(-24, 2); ctx.lineTo(-20, 5);
    ctx.stroke();
    ctx.fillStyle = '#a58a51';
    for (const rivetX of [-30, -18, 2, 26]) {
      ctx.beginPath();
      ctx.arc(rivetX, -3, 1, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(10, 14, 12, 0.72)';
    ctx.beginPath();
    ctx.moveTo(-5, -1); ctx.lineTo(-2, -1); ctx.lineTo(-4, 5); ctx.lineTo(-7, 7);
    ctx.moveTo(13, -2); ctx.lineTo(16, -2); ctx.lineTo(15, 3); ctx.lineTo(12, 4);
    ctx.fill();

    // Низкая рубка и бронестекло.
    ctx.fillStyle = '#303c37';
    roundRect(ctx, -15, -25, 35, 17, 4);
    ctx.fill();
    ctx.fillStyle = '#101d1d';
    roundRect(ctx, -11, -22, 27, 9, 2);
    ctx.fill();
    ctx.strokeStyle = '#77847a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-13, -22); ctx.lineTo(-13, -12);
    ctx.moveTo(2, -22); ctx.lineTo(2, -13);
    ctx.moveTo(17, -21); ctx.lineTo(17, -12);
    ctx.stroke();

    // Сотрудник МЧС в зелёной форме за бронестеклом.
    ctx.fillStyle = '#b98e6b';
    ctx.beginPath();
    ctx.arc(7, -25, 4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#315f3e';
    ctx.beginPath();
    ctx.arc(7, -28, 4, Math.PI, TAU);
    ctx.fill();
    ctx.fillStyle = '#27633f';
    ctx.beginPath();
    ctx.moveTo(1, -21); ctx.quadraticCurveTo(8, -25, 14, -20);
    ctx.lineTo(16, -11); ctx.lineTo(0, -11); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#b8d17b';
    ctx.fillRect(2, -17, 12, 1.5);
    ctx.fillStyle = '#18261f';
    ctx.fillRect(8, -20, 1.5, 8);
    // Перекладины стекла поверх фигуры оставляют её видимой в рубке.
    ctx.strokeStyle = 'rgba(145, 196, 190, 0.7)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-13, -12); ctx.lineTo(17, -12);
    ctx.stroke();

    // Усиленный носовой бампер и маркировка службы.
    ctx.strokeStyle = '#a5ad95';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(27, -8); ctx.lineTo(39, -5); ctx.lineTo(34, -1);
    ctx.stroke();
    ctx.fillStyle = '#9ba88f';
    ctx.font = '800 6px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('МЧС', -5, 5);

    // Мигающий аварийный огонь установлен на корме.
    const blink = Math.sin(t * 8) > 0;
    if (blink) {
      const glow = ctx.createRadialGradient(-29, -21, 1, -29, -21, 19);
      glow.addColorStop(0, 'rgba(255, 94, 44, 0.78)');
      glow.addColorStop(1, 'rgba(255, 65, 35, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(-49, -42, 40, 40);
    }
    ctx.fillStyle = '#151c19';
    ctx.fillRect(-34, -28, 10, 5);
    ctx.fillStyle = blink ? '#ff6638' : '#9a3827';
    ctx.fillRect(-32, -30, 6, 4);
    ctx.fillStyle = blink ? '#ffd3a4' : '#67342a';
    ctx.fillRect(-30, -29, 2, 2);

    ctx.restore();
  }

  /** Щука в толще воды. */
  drawPike(ctx, game, scene, t) {
    if (game.location.id !== 'minsk') return;
    const p = game.pike;
    if (!p || !p.y) return;
    const flash = p.flash > 0 ? 1 : 0;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(p.dir, 1);

    // тело
    const body = ctx.createLinearGradient(0, -18, 0, 16);
    body.addColorStop(0, flash ? '#8fd0b8' : '#5c7f5e');
    body.addColorStop(0.5, '#3f6248');
    body.addColorStop(1, '#263d2e');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(54, 0);
    ctx.quadraticCurveTo(36, -16, -4, -14);
    ctx.quadraticCurveTo(-42, -10, -58, 0);
    ctx.quadraticCurveTo(-42, 10, -4, 14);
    ctx.quadraticCurveTo(36, 16, 54, 0);
    ctx.closePath();
    ctx.fill();

    // хвост
    ctx.fillStyle = '#2f4a37';
    ctx.beginPath();
    ctx.moveTo(-56, 0);
    ctx.lineTo(-78, -14);
    ctx.lineTo(-72, 0);
    ctx.lineTo(-78, 14);
    ctx.closePath();
    ctx.fill();

    // пятна
    ctx.fillStyle = 'rgba(210, 230, 170, 0.22)';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.ellipse(-30 + i * 13, -2 + (i % 2) * 6, 5, 3, 0.2, 0, TAU);
      ctx.fill();
    }

    // голова и зубы
    ctx.fillStyle = '#35543c';
    ctx.beginPath();
    ctx.moveTo(54, 0);
    ctx.quadraticCurveTo(66, -6, 70, -2);
    ctx.lineTo(70, 2);
    ctx.quadraticCurveTo(64, 8, 54, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#e8f0d8';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(56 + i * 2.4, 0);
      ctx.lineTo(57 + i * 2.4, 3);
      ctx.stroke();
    }

    // глаз
    ctx.fillStyle = '#e8d9a0';
    ctx.beginPath();
    ctx.arc(44, -4, 3.6, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#1d2418';
    ctx.beginPath();
    ctx.arc(45, -4, 1.7, 0, TAU);
    ctx.fill();

    // плавники
    ctx.fillStyle = 'rgba(47, 74, 55, 0.9)';
    ctx.beginPath();
    ctx.moveTo(-2, -12);
    ctx.quadraticCurveTo(-12, -28, 10, -16);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  /** Летящие из библиотеки книги. */
  drawBooks(ctx, game, scene, t) {
    for (const b of game.books) {
      if (b.hit) continue;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot);

      ctx.fillStyle = b.color;
      roundRect(ctx, -13, -9, 26, 18, 2.5);
      ctx.fill();
      ctx.fillStyle = 'rgba(250, 244, 224, 0.92)';
      ctx.fillRect(-9, -7, 18, 14);
      ctx.strokeStyle = 'rgba(40, 40, 40, 0.35)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(-6, -3 + i * 4);
        ctx.lineTo(6, -3 + i * 4);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /** Затонувший трактор МТЗ: гусеница и большое колесо. */
  drawTractor(ctx, game, scene, t) {
    if (game.location.id !== 'minsk') return;
    const W = this.worldW;
    const bedY = scene.bedY;
    const moved = game.minskQuest.wheelMoved ? 1 : 0;
    const x = W * 0.82;

    ctx.save();
    ctx.translate(x, bedY - 6);
    ctx.globalAlpha = 0.85;

    // остов
    ctx.fillStyle = '#6a3f2a';
    ctx.beginPath();
    ctx.moveTo(-92, -18);
    ctx.lineTo(-20, -44);
    ctx.lineTo(14, -38);
    ctx.lineTo(18, -16);
    ctx.lineTo(-86, -6);
    ctx.closePath();
    ctx.fill();

    // кабина
    ctx.fillStyle = '#7a4a30';
    roundRect(ctx, -70, -70, 46, 30, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(190, 225, 230, 0.45)';
    roundRect(ctx, -64, -64, 32, 18, 3);
    ctx.fill();

    // гусеничная лента
    ctx.strokeStyle = '#2f2b26';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(-96, -2);
    ctx.lineTo(16, -2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(160, 140, 110, 0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(-92 + i * 14, -8);
      ctx.lineTo(-92 + i * 14, 4);
      ctx.stroke();
    }

    // большое колесо (лебёдка отодвигает его вправо)
    ctx.save();
    ctx.translate(40 + moved * 40, -22);
    ctx.strokeStyle = '#241f1a';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = '#5a5148';
    ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + t * 0.15;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 22, Math.sin(a) * 22);
      ctx.stroke();
    }
    ctx.fillStyle = '#7a7060';
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(120, 160, 130, 0.35)';
    ctx.beginPath();
    ctx.arc(0, 0, 27, 0.2, 2.6);
    ctx.fill();
    ctx.restore();

    ctx.restore();
    ctx.globalAlpha = 1;
  }

  drawCanalHouses(ctx, W, wl, t, theme) {
    const col = theme.mid || '#22333f';
    const baseX = W * 0.42;
    const count = Math.max(4, Math.round(W / 150));
    for (let i = 0; i < count; i++) {
      const w = 46 + ((i * 37) % 34);
      const h = 90 + ((i * 53) % 90);
      const x = baseX + i * (w + 6) + Math.sin(i * 2.1) * 10;
      if (x > W - 10) break;
      const top = wl - h;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(x, wl);
      ctx.lineTo(x, top + 14);
      ctx.lineTo(x + w / 2, top - 4);
      ctx.lineTo(x + w, top + 14);
      ctx.lineTo(x + w, wl);
      ctx.closePath();
      ctx.fill();
      // тёплые окна
      ctx.fillStyle = theme.accent || '#f5c67a';
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 2; c++) {
          const wx = x + 9 + c * (w * 0.55);
          const wy = top + 24 + r * 22;
          if (wy > wl - 10) continue;
          ctx.globalAlpha = 0.25 + 0.5 * ((i + r + c) % 3 === 0 ? 1 : 0.35);
          ctx.fillRect(wx, wy, 5, 8);
        }
      }
      ctx.globalAlpha = 1;
    }
  }

  drawBridgeArch(ctx, W, wl, t, theme) {
    const cx = W * 0.56;
    const r = Math.min(160, W * 0.16);
    ctx.strokeStyle = theme.mid || '#173742';
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.arc(cx, wl + 6, r, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    ctx.strokeStyle = theme.far || '#24404c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, wl - 10, r + 8, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    // плющ
    ctx.strokeStyle = 'rgba(70, 110, 60, 0.8)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (1.1 + (i / 9) * 0.8);
      const x = cx + Math.cos(a) * (r + 4);
      const y = wl + 6 - Math.sin(a) * -(r + 4);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + Math.sin(t + i) * 5, y + 16, x + Math.sin(t * 0.7 + i) * 8, y + 30);
      ctx.stroke();
    }
  }

  drawSkyline(ctx, W, wl, t, theme) {
    ctx.fillStyle = theme.mid || '#35525e';
    let x = W * 0.45;
    let i = 0;
    while (x < W + 20) {
      const w = 34 + ((i * 31) % 46);
      const h = 40 + ((i * 47) % 90);
      ctx.fillRect(x, wl - h, w, h);
      ctx.fillStyle = 'rgba(255, 248, 220, 0.16)';
      for (let r = 0; r < Math.floor(h / 18); r++) {
        ctx.fillRect(x + 5, wl - h + 7 + r * 16, 3, 4);
      }
      ctx.fillStyle = theme.mid || '#35525e';
      x += w + 10 + ((i * 13) % 12);
      i += 1;
    }
  }

  drawCranes(ctx, W, wl, t, theme) {
    ctx.strokeStyle = theme.far || '#4a6b78';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      const x = W * (0.6 + i * 0.18);
      const top = wl - 120 - i * 26;
      ctx.beginPath();
      ctx.moveTo(x, wl);
      ctx.lineTo(x, top);
      ctx.lineTo(x - 42, top + 16);
      ctx.moveTo(x, top + 16);
      ctx.lineTo(x + 46, top + 28);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - 30, top - 8);
      ctx.lineTo(x + 34, top - 8);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }

  drawWillows(ctx, W, wl, t, theme) {
    const x = W * 0.9;
    ctx.strokeStyle = theme.mid || '#2a3a30';
    ctx.fillStyle = theme.mid || '#2a3a30';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(x, wl + 4);
    ctx.lineTo(x + 6, wl - 130);
    ctx.stroke();
    ctx.lineWidth = 3;
    for (let i = 0; i < 12; i++) {
      const a = -0.3 + (i / 11) * 2.4;
      const ex = x + Math.cos(a) * (60 + (i % 3) * 22);
      const ey = wl - 130 + Math.sin(a) * 26;
      ctx.beginPath();
      ctx.moveTo(x + 4, wl - 130);
      ctx.quadraticCurveTo(ex * 0.7 + x * 0.3, ey - 30, ex + Math.sin(t * 0.6 + i) * 6, ey + 70);
      ctx.stroke();
    }
  }

  drawOaks(ctx, W, wl, t, theme) {
    ctx.fillStyle = theme.mid || '#16301f';
    for (let i = 0; i < 3; i++) {
      const x = W * (0.34 + i * 0.22);
      const r = 60 + i * 16;
      ctx.beginPath();
      ctx.ellipse(x, wl - 120 - i * 12, r, r * 0.55, 0, 0, TAU);
      ctx.ellipse(x - r * 0.45, wl - 100 - i * 12, r * 0.55, r * 0.4, 0, 0, TAU);
      ctx.ellipse(x + r * 0.5, wl - 105 - i * 12, r * 0.5, r * 0.38, 0, 0, TAU);
      ctx.fill();
      ctx.fillRect(x - 5, wl - 110, 10, 112);
    }
  }

  drawBirches(ctx, W, wl, t, theme) {
    for (let i = 0; i < 12; i++) {
      const x = W * (0.3 + (i / 12) * 0.66) + Math.sin(i * 3.3) * 24;
      const h = 70 + ((i * 37) % 70);
      ctx.strokeStyle = 'rgba(190, 196, 178, 0.5)';
      ctx.lineWidth = 2.4 + (i % 2);
      ctx.beginPath();
      ctx.moveTo(x, wl);
      ctx.lineTo(x + Math.sin(i) * 6, wl - h);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(30, 40, 30, 0.5)';
      ctx.lineWidth = 1.2;
      for (let k = 1; k < 4; k++) {
        ctx.beginPath();
        ctx.moveTo(x - 2, wl - (h * k) / 4);
        ctx.lineTo(x + 3, wl - (h * k) / 4);
        ctx.stroke();
      }
    }
  }

  drawRocks(ctx, W, wl, t, theme) {
    ctx.fillStyle = theme.mid || '#2a3a30';
    for (let i = 0; i < 4; i++) {
      const x = W * (0.5 + i * 0.13);
      const r = 30 + i * 12;
      ctx.beginPath();
      ctx.ellipse(x, wl - 8, r, r * 0.6, 0, Math.PI, TAU);
      ctx.fill();
    }
  }

  drawDunes(ctx, W, wl, t, theme) {
    ctx.fillStyle = theme.far || '#c8a878';
    ctx.beginPath();
    ctx.moveTo(-20, wl + 4);
    for (let x = -20; x <= W + 20; x += 24) {
      ctx.lineTo(x, wl - 40 - Math.sin(x * 0.003 + 1) * 22 - Math.sin(x * 0.0013) * 40);
    }
    ctx.lineTo(W + 20, wl + 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = theme.mid || '#a4865c';
    ctx.beginPath();
    ctx.moveTo(-20, wl + 4);
    for (let x = -20; x <= W + 20; x += 24) {
      ctx.lineTo(x, wl - 18 - Math.sin(x * 0.004 + 2.6) * 16 - Math.sin(x * 0.002) * 22);
    }
    ctx.lineTo(W + 20, wl + 4);
    ctx.closePath();
    ctx.fill();
  }

  /** Пирамиды Гизы на горизонте и железная табличка с ребусом. */
  drawPyramids(ctx, game, W, wl, t, theme) {
    const list = game.egyptPyramids();

    // тёплая дымка у подножия
    const haze = ctx.createLinearGradient(0, wl - 210, 0, wl + 6);
    haze.addColorStop(0, 'rgba(255, 226, 160, 0)');
    haze.addColorStop(0.7, 'rgba(255, 219, 150, 0.16)');
    haze.addColorStop(1, 'rgba(255, 205, 130, 0.3)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, wl - 210, W, 216);

    for (const p of list) {
      const apexY = wl - p.h;
      const left = p.x - p.w / 2;
      const right = p.x + p.w / 2;

      const g = ctx.createLinearGradient(left, apexY, right, wl);
      if (p.main) {
        g.addColorStop(0, '#f0d9a4');
        g.addColorStop(0.5, '#d9b97a');
        g.addColorStop(1, '#a8844c');
      } else {
        g.addColorStop(0, '#e2c68e');
        g.addColorStop(0.55, '#c8a568');
        g.addColorStop(1, '#9a7a46');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(left, wl + 2);
      ctx.lineTo(p.x, apexY);
      ctx.lineTo(right, wl + 2);
      ctx.closePath();
      ctx.fill();

      // солнечная грань
      ctx.fillStyle = 'rgba(255, 240, 190, 0.22)';
      ctx.beginPath();
      ctx.moveTo(p.x, apexY);
      ctx.lineTo(right, wl + 2);
      ctx.lineTo(p.x + p.w * 0.12, wl + 2);
      ctx.closePath();
      ctx.fill();

      // ряды каменных блоков
      ctx.strokeStyle = 'rgba(112, 82, 40, 0.18)';
      ctx.lineWidth = 1;
      const rows = Math.max(5, Math.round(p.h / 26));
      for (let r = 1; r < rows; r++) {
        const k = r / rows;
        const y = apexY + p.h * k;
        const half = (p.w / 2) * k;
        ctx.beginPath();
        ctx.moveTo(p.x - half, y);
        ctx.lineTo(p.x + half, y);
        ctx.stroke();
      }

      if (p.main) {
        // вход и тёмная тень у основания
        ctx.fillStyle = 'rgba(86, 60, 28, 0.55)';
        ctx.beginPath();
        ctx.moveTo(p.x - 20, wl + 2);
        ctx.lineTo(p.x - 13, wl - 26);
        ctx.lineTo(p.x + 13, wl - 26);
        ctx.lineTo(p.x + 20, wl + 2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#3a2a18';
        ctx.beginPath();
        ctx.moveTo(p.x - 10, wl + 2);
        ctx.lineTo(p.x - 7, wl - 17);
        ctx.lineTo(p.x + 7, wl - 17);
        ctx.lineTo(p.x + 10, wl + 2);
        ctx.closePath();
        ctx.fill();
      }
    }

    // железная табличка на передней грани большой пирамиды
    const sign = game.egyptSignPos();
    const taken = game.egyptQuest.tablet;
    const sway = Math.sin(t * 1.2) * 1.4;
    ctx.save();
    ctx.translate(sign.x + sway, sign.y);
    if (!taken) {
      ctx.strokeStyle = 'rgba(74, 58, 34, 0.8)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-22, -28);
      ctx.lineTo(-18, -14);
      ctx.moveTo(22, -28);
      ctx.lineTo(18, -14);
      ctx.stroke();

      ctx.fillStyle = '#7d8a8e';
      ctx.strokeStyle = '#4c585c';
      ctx.lineWidth = 1.4;
      roundRect(ctx, -30, -15, 60, 38, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      roundRect(ctx, -26, -12, 52, 8, 3);
      ctx.fill();

      // мини-ребус: крокодил, «Н» и Око Гора
      ctx.fillStyle = '#3d4a4c';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Н + ОКО', 0, 7);
      ctx.beginPath();
      ctx.ellipse(-17, -2, 7, 4, -0.2, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-24, -2);
      ctx.lineTo(-30, -6);
      ctx.lineTo(-30, 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#3d4a4c';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(10, 14);
      ctx.lineTo(16, 4);
      ctx.lineTo(22, 14);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(16, 9, 2, 0, TAU);
      ctx.stroke();

      const pulse = 0.5 + 0.5 * Math.sin(t * 3);
      ctx.fillStyle = `rgba(255, 214, 120, ${0.35 + pulse * 0.45})`;
      ctx.beginPath();
      ctx.arc(0, -34, 9 + pulse * 2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#5a3d12';
      ctx.font = '800 12px system-ui, sans-serif';
      ctx.fillText('!', 0, -30);
    } else {
      // табличку сняли — остались болты и обрывки верёвок
      ctx.fillStyle = 'rgba(70, 56, 34, 0.65)';
      ctx.beginPath();
      ctx.arc(-18, -14, 2.4, 0, TAU);
      ctx.arc(18, -14, 2.4, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(70, 56, 34, 0.7)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-22, -28);
      ctx.lineTo(-18, -16);
      ctx.moveTo(22, -28);
      ctx.lineTo(18, -16);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Караван верблюдов идёт по дальней отмели. */
  drawCamels(ctx, game, W, wl, t, theme) {
    // Дальняя песчаная отмель: на ней стоят верблюды, а не на воде.
    const bankTop = wl - 12;
    ctx.fillStyle = '#d9bd84';
    ctx.beginPath();
    ctx.moveTo(W * 0.48, wl + 2);
    ctx.lineTo(W + 20, wl + 2);
    ctx.lineTo(W + 20, bankTop + 4);
    for (let x = W + 20; x >= W * 0.48; x -= 30) {
      ctx.lineTo(x, bankTop + Math.sin(x * 0.03) * 3);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 238, 190, 0.35)';
    ctx.fillRect(W * 0.52, bankTop + 2, W * 0.48, 3);

    const baseY = bankTop + 1;
    // Караван идёт по дальней отмели справа, у подножия пирамид.
    const laneStart = W * 0.6;
    const laneLen = W * 0.34;
    for (let i = 0; i < 3; i++) {
      const x = laneStart + ((t * (9 + i * 2) + i * 130 + 40) % laneLen);
      const scale = 1.22 + i * 0.08;
      const shadow = ctx.createRadialGradient(x, baseY + 2, 2, x, baseY + 2, 46 * scale);
      shadow.addColorStop(0, 'rgba(120, 84, 42, 0.24)');
      shadow.addColorStop(1, 'rgba(120, 84, 42, 0)');
      ctx.fillStyle = shadow;
      ctx.beginPath();
      ctx.ellipse(x, baseY + 2, 46 * scale, 7 * scale, 0, 0, TAU);
      ctx.fill();
      this.drawCamel(ctx, x, baseY, scale, t * (1.4 + i * 0.08) + i * 2.1, i);
    }
  }

  drawCamel(ctx, x, baseY, s, t, phase) {
    const swing = Math.sin(t * 4 + phase) * 5;
    const swing2 = Math.sin(t * 4 + phase + Math.PI) * 5;
    const bob = Math.abs(Math.sin(t * 4 + phase)) * 1.6;

    ctx.save();
    ctx.translate(x, baseY - bob);
    ctx.scale(s, s);

    // ноги
    ctx.strokeStyle = '#8a5f34';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-18, -22);
    ctx.lineTo(-20 + swing * 0.5, 0);
    ctx.moveTo(-9, -22);
    ctx.lineTo(-8 - swing2 * 0.5, 0);
    ctx.moveTo(13, -22);
    ctx.lineTo(15 + swing2 * 0.5, 0);
    ctx.moveTo(21, -22);
    ctx.lineTo(22 - swing * 0.5, 0);
    ctx.stroke();

    // тело и горбы
    const body = ctx.createLinearGradient(0, -50, 0, -16);
    body.addColorStop(0, '#c99a58');
    body.addColorStop(1, '#9a6a38');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(0, -32, 25, 13, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-9, -43, 10, 10, 0, 0, TAU);
    ctx.ellipse(8, -42, 9, 9, 0, 0, TAU);
    ctx.fill();

    // шея и голова
    ctx.strokeStyle = '#b48246';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(21, -38);
    ctx.quadraticCurveTo(32, -48, 31, -60);
    ctx.stroke();
    ctx.fillStyle = '#b48246';
    ctx.beginPath();
    ctx.ellipse(34, -63, 7.5, 4.6, -0.15, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(39, -64, 4.6, 3.2, -0.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#3a2a18';
    ctx.beginPath();
    ctx.arc(33, -66, 1.2, 0, TAU);
    ctx.fill();

    // хвост
    ctx.strokeStyle = '#8a5f34';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-24, -32);
    ctx.quadraticCurveTo(-30, -26, -29, -18);
    ctx.stroke();

    // цветная попона
    ctx.fillStyle = '#b0443a';
    ctx.beginPath();
    ctx.moveTo(-12, -42);
    ctx.quadraticCurveTo(0, -47, 13, -42);
    ctx.lineTo(11, -31);
    ctx.quadraticCurveTo(0, -35, -10, -31);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e8c35a';
    ctx.fillRect(-9, -39, 18, 2);
    ctx.restore();
  }

  drawGulls(ctx, W, wl, t, theme) {
    ctx.strokeStyle = 'rgba(40, 55, 60, 0.55)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 4; i++) {
      const x = W * (0.35 + i * 0.17) + Math.sin(t * 0.4 + i) * 20;
      const y = wl - 150 - (i % 2) * 40 + Math.cos(t * 0.7 + i) * 8;
      ctx.beginPath();
      ctx.moveTo(x - 7, y);
      ctx.quadraticCurveTo(x - 3, y - 5, x, y);
      ctx.quadraticCurveTo(x + 3, y - 5, x + 7, y);
      ctx.stroke();
    }
  }

  drawWaterfallCliff(ctx, W, wl, t, theme) {
    const x = W - 60;
    ctx.fillStyle = theme.mid || '#16301f';
    ctx.beginPath();
    ctx.moveTo(x - 90, wl + 4);
    ctx.lineTo(x - 70, wl - 150);
    ctx.lineTo(x - 10, wl - 175);
    ctx.lineTo(x + 40, wl - 120);
    ctx.lineTo(x + 40, wl + 4);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(235, 250, 255, 0.55)';
    const bw = 54;
    for (let i = 0; i < 7; i++) {
      const px = x - 72 + i * 8;
      const ph = 90 + ((i * 17) % 50);
      ctx.beginPath();
      ctx.moveTo(px, wl - 140);
      ctx.lineTo(px + 5, wl - 140);
      ctx.lineTo(px + 9 + Math.sin(t * 3 + i) * 2, wl - 140 + ph + 30);
      ctx.lineTo(px + 2, wl - 140 + ph + 30);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.ellipse(x - 50, wl + 4, 46, 8, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(230, 250, 255, 0.28)';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(x - 64 + Math.sin(t * 2 + i) * 26, wl - 60 + Math.cos(t * 1.4 + i) * 40, 2.2, 0, TAU);
      ctx.fill();
    }
  }

  drawHills(ctx, W, waterY, height, color, phase) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-30, waterY + 2);
    for (let x = -30; x <= W + 30; x += 24) {
      const y =
        waterY -
        height * 120 -
        Math.sin(x * 0.004 + phase) * 26 -
        Math.sin(x * 0.0011 + phase * 2) * 42;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W + 30, waterY + 2);
    ctx.closePath();
    ctx.fill();
  }

  // --- вода --------------------------------------------------------------

  drawWaterBody(ctx, W, scene, t, theme = {}) {
    const top = scene.waterY;
    const bottom = scene.bedY;
    const water = theme.water || ['#3c7c86', '#225764', '#0a2029'];

    const g = ctx.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, water[0]);
    g.addColorStop(0.45, water[1]);
    g.addColorStop(1, water[2]);
    ctx.fillStyle = g;
    ctx.fillRect(-30, top, W + 60, bottom - top + 2);

    // блик солнца на воде
    const sunX = W * ((theme.sun && theme.sun.x) || 0.7);
    const refl = ctx.createRadialGradient(sunX, top + 16, 4, sunX, top + 16, 140);
    refl.addColorStop(0, (theme.sun && theme.sun.glow) || 'rgba(255, 205, 150, 0.35)');
    refl.addColorStop(1, 'rgba(255, 170, 100, 0)');
    ctx.fillStyle = refl;
    ctx.fillRect(sunX - 150, top, 300, 260);

    // дорожка бликов
    const glint = (theme.sun && theme.sun.color) || '#ffd9a8';
    for (let i = 0; i < 12; i++) {
      const y = top + 10 + i * ((bottom - top) / 13);
      const wob = Math.sin(t * 1.6 + i * 0.9) * 18;
      const w = 22 + Math.sin(t * 1.1 + i) * 10 + i * 1.4;
      ctx.globalAlpha = 0.09 * (1 - i / 14);
      ctx.fillStyle = glint;
      ctx.beginPath();
      ctx.ellipse(sunX + wob, y, w * 1.7, 1.5, 0, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // мягкие подводные лучи
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const x = W * (0.16 + i * 0.22) + Math.sin(t * 0.5 + i) * 8;
      const lg = ctx.createLinearGradient(x, top, x + 60, bottom);
      lg.addColorStop(0, 'rgba(180, 255, 245, 0.10)');
      lg.addColorStop(1, 'rgba(150, 240, 235, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(x - 14, top);
      ctx.lineTo(x + 26, top);
      ctx.lineTo(x + 130, bottom);
      ctx.lineTo(x + 60, bottom);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // поверхность
    const waterStart = scene.shoreX + 2;
    const wave = theme.wave || 'rgba(190, 245, 240, 0.55)';
    ctx.strokeStyle = wave;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = waterStart; x <= W + 20; x += 12) {
      const y = top + Math.sin(x * 0.035 + t * 2.2) * 2.2 + Math.sin(x * 0.012 - t) * 1.6;
      if (x === waterStart) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // волны ниже кромки
    for (let k = 1; k <= 3; k++) {
      ctx.globalAlpha = 0.16 - k * 0.03;
      ctx.strokeStyle = wave;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let x = waterStart; x <= W + 20; x += 16) {
        const y =
          top +
          10 * k +
          Math.sin(x * 0.03 + t * (1.4 + k * 0.2) + k) * (2 + k * 0.6) +
          Math.sin(x * 0.011 - t * 0.7) * 3;
        if (x === waterStart) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  drawWaterHaze(ctx, W, scene, t, theme = {}) {
    const haze = theme.haze || [
      'rgba(90, 190, 190, 0.10)',
      'rgba(20, 70, 85, 0.13)',
      'rgba(4, 20, 26, 0.35)',
    ];
    const g = ctx.createLinearGradient(0, scene.waterY, 0, scene.bedY);
    g.addColorStop(0, haze[0]);
    g.addColorStop(0.6, haze[1]);
    g.addColorStop(1, haze[2]);
    ctx.fillStyle = g;
    ctx.fillRect(-30, scene.waterY, W + 60, scene.bedY - scene.waterY);
  }

  // --- дно и берег -------------------------------------------------------

  drawBed(ctx, W, scene, t, theme = {}) {
    if (theme.lake) {
      this.drawLakeBed(ctx, W, scene, t, theme);
      return;
    }
    const bedY = scene.bedY;
    const H = this.worldH;
    const bed = theme.bed || ['#24322f', '#0a1213'];
    const bank = theme.bank || ['#4a3a2c', '#33261d', '#1a1310'];

    // дно реки
    const mud = ctx.createLinearGradient(0, bedY - 6, 0, H);
    mud.addColorStop(0, bed[0]);
    mud.addColorStop(0.4, bed[1]);
    mud.addColorStop(1, bed[1]);
    ctx.fillStyle = mud;
    ctx.beginPath();
    ctx.moveTo(-30, bedY + 40);
    for (let x = -30; x <= W + 30; x += 20) {
      const y = bedY + Math.sin(x * 0.012 + 1.6) * 4 + Math.sin(x * 0.03) * 1.6;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W + 30, H + 20);
    ctx.lineTo(-30, H + 20);
    ctx.closePath();
    ctx.fill();

    // камешки на дне
    for (const p of this.pebbles) {
      if (p.x < scene.shoreX + 16) continue;
      ctx.fillStyle = `rgba(190, 185, 160, ${p.a * 0.8})`;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.r, p.r * 0.62, 0, 0, TAU);
      ctx.fill();
    }

    // водоросли
    for (const wd of this.weeds) {
      if (wd.x < scene.shoreX + 24) continue;
      const sway = Math.sin(t * 1.1 + wd.ph) * 6;
      ctx.strokeStyle = 'rgba(58, 112, 82, 0.55)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(wd.x, bedY + 2);
      ctx.quadraticCurveTo(wd.x + sway + wd.lean, bedY - wd.h * 0.6, wd.x + sway, bedY - wd.h);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';

    // берег слева поверх дна
    const bankGrad = ctx.createLinearGradient(0, scene.bankY - 20, 0, H);
    bankGrad.addColorStop(0, bank[0]);
    bankGrad.addColorStop(0.35, bank[1]);
    bankGrad.addColorStop(1, bank[2]);
    ctx.fillStyle = bankGrad;
    ctx.beginPath();
    ctx.moveTo(-20, scene.bankY);
    ctx.lineTo(scene.shoreX - 30, scene.bankY + 2);
    ctx.quadraticCurveTo(scene.shoreX + 2, scene.bankY + 12, scene.shoreX + 4, scene.waterY + 34);
    ctx.lineTo(scene.shoreX + 16, H + 20);
    ctx.lineTo(-20, H + 20);
    ctx.closePath();
    ctx.fill();

    // трава на кромке
    ctx.fillStyle = theme.grass || '#4d6f43';
    ctx.beginPath();
    ctx.moveTo(-20, scene.bankY + 3);
    ctx.lineTo(scene.shoreX - 26, scene.bankY + 4);
    ctx.quadraticCurveTo(scene.shoreX, scene.bankY + 10, scene.shoreX + 3, scene.bankY + 20);
    ctx.lineTo(scene.shoreX - 8, scene.bankY + 14);
    ctx.lineTo(-20, scene.bankY + 16);
    ctx.closePath();
    ctx.fill();

    // камыши на берегу
    for (const r of this.reeds) {
      const x = scene.shoreX - 60 + r.x;
      const sway = Math.sin(t * 1.3 + r.ph) * 4;
      ctx.strokeStyle = theme.reed || 'rgba(120, 150, 92, 0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, scene.bankY + 2);
      ctx.quadraticCurveTo(x + sway, scene.bankY - r.h * 0.6, x + sway * 2 + r.lean, scene.bankY - r.h);
      ctx.stroke();
      ctx.fillStyle = theme.accent || 'rgba(160, 130, 78, 0.9)';
      ctx.globalAlpha = 0.7;
      ctx.beginPath();
      ctx.ellipse(x + sway * 2 + r.lean, scene.bankY - r.h, 2.2, 6, 0.2, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // мелкие отражения на кромке воды у берега
    ctx.strokeStyle = 'rgba(180, 235, 225, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(scene.shoreX + 2, scene.waterY + 2);
    ctx.quadraticCurveTo(scene.shoreX + 40, scene.waterY + 6, scene.shoreX + 90, scene.waterY + 1);
    ctx.stroke();
  }

  /** Цнянка: мелкое песчаное дно с буграми и ямами. */
  drawLakeBed(ctx, W, scene, t, theme) {
    const bedY = scene.bedY;
    const H = this.worldH;

    // тёплая вода мелководья
    const shallow = ctx.createLinearGradient(0, scene.waterY, 0, bedY + 30);
    shallow.addColorStop(0, 'rgba(150, 225, 215, 0.22)');
    shallow.addColorStop(0.7, 'rgba(70, 160, 160, 0.12)');
    shallow.addColorStop(1, 'rgba(30, 90, 100, 0.18)');
    ctx.fillStyle = shallow;
    ctx.fillRect(-30, scene.waterY, W + 60, bedY - scene.waterY + 30);

    // песчаное дно неровной волной
    const sand = ctx.createLinearGradient(0, bedY - 30, 0, H);
    sand.addColorStop(0, '#d8c295');
    sand.addColorStop(0.35, '#b39e74');
    sand.addColorStop(1, '#6d5f45');
    ctx.fillStyle = sand;
    ctx.beginPath();
    ctx.moveTo(-30, H + 20);
    for (let x = -30; x <= W + 30; x += 18) {
      const y =
        bedY +
        4 +
        Math.sin(x * 0.007 + 1.2) * 12 +
        Math.sin(x * 0.019 + 0.4) * 5 +
        Math.cos(x * 0.033) * 2;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W + 30, H + 20);
    ctx.closePath();
    ctx.fill();

    // песчаные бугры и ямы — дно не ровное
    for (let i = 0; i < 9; i++) {
      const x = W * (0.1 + i * 0.095);
      const rr = 40 + ((i * 17) % 34);
      const h = 12 + ((i * 11) % 18);
      ctx.fillStyle = i % 2 ? 'rgba(226, 205, 160, 0.5)' : 'rgba(140, 120, 86, 0.4)';
      ctx.beginPath();
      ctx.ellipse(x, bedY + 8, rr, h, 0, Math.PI, TAU);
      ctx.fill();
    }

    // рябь на песке
    ctx.strokeStyle = 'rgba(120, 104, 74, 0.22)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 14; i++) {
      const x = W * (0.12 + i * 0.062) + Math.sin(t * 0.4 + i) * 6;
      const y = bedY + 18 + (i % 4) * 9;
      ctx.beginPath();
      ctx.moveTo(x - 26, y);
      ctx.quadraticCurveTo(x, y - 4, x + 26, y);
      ctx.stroke();
    }

    // камешки на мелководье
    for (const p of this.pebbles) {
      if (p.x < scene.shoreX + 16) continue;
      ctx.fillStyle = `rgba(216, 206, 178, ${p.a})`;
      ctx.beginPath();
      ctx.ellipse(p.x, scene.bedY - 14 + (p.y % 40), p.r * 0.8, p.r * 0.5, 0, 0, TAU);
      ctx.fill();
    }

    // северный берег и трава
    const bankGrad = ctx.createLinearGradient(0, scene.bankY - 30, 0, H);
    bankGrad.addColorStop(0, '#a6c07a');
    bankGrad.addColorStop(0.45, '#7f9a5c');
    bankGrad.addColorStop(1, '#4f6338');
    ctx.fillStyle = bankGrad;
    ctx.beginPath();
    ctx.moveTo(-20, scene.bankY);
    ctx.lineTo(scene.shoreX - 32, scene.bankY + 2);
    ctx.quadraticCurveTo(scene.shoreX + 2, scene.bankY + 12, scene.shoreX + 4, scene.waterY + 34);
    ctx.lineTo(scene.shoreX + 18, H + 20);
    ctx.lineTo(-20, H + 20);
    ctx.closePath();
    ctx.fill();

    // песчаная полоса берега
    ctx.fillStyle = 'rgba(226, 209, 166, 0.75)';
    ctx.beginPath();
    ctx.moveTo(-20, scene.bankY + 2);
    ctx.lineTo(scene.shoreX - 24, scene.bankY + 3);
    ctx.quadraticCurveTo(scene.shoreX + 4, scene.bankY + 16, scene.shoreX + 8, scene.bankY + 40);
    ctx.lineTo(scene.shoreX - 6, scene.bankY + 26);
    ctx.closePath();
    ctx.fill();

    // редкие камыши
    for (const r of this.reeds.slice(0, 4)) {
      const x = scene.shoreX - 92 + r.x;
      const sway = Math.sin(t * 1.2 + r.ph) * 4;
      ctx.strokeStyle = theme.reed || '#9aa86e';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, scene.bankY + 2);
      ctx.quadraticCurveTo(x + sway, scene.bankY - r.h * 0.55, x + sway * 2 + r.lean, scene.bankY - r.h);
      ctx.stroke();
    }
  }

  /** Камыши на дне Цнянки: старый дисковый телефон лежит прямо в них. */
  drawLakeReeds(ctx, game, scene, t) {
    const bed = game.lakeReedBed();
    const bedY = scene.bedY;
    const top = scene.waterY - 10;
    const n = 13;

    // илистая кочка, из которой растёт куст
    ctx.fillStyle = 'rgba(74, 82, 44, 0.5)';
    ctx.beginPath();
    ctx.ellipse(bed.x, bedY + 3, bed.w * 0.62, 8, 0, 0, TAU);
    ctx.fill();

    ctx.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1) - 0.5;
      const bx = bed.x + k * bed.w * 0.9 + Math.sin(i * 3.1) * 2.4;
      const h = Math.max(26, bedY - top - 4 - (i % 4) * 8);
      const sway = Math.sin(t * 1.15 + i * 0.7) * (4 + (i % 3) * 2);
      const lean = k * bed.w * 0.16;

      // стебель
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(152, 170, 94, 0.8)' : 'rgba(112, 132, 68, 0.72)';
      ctx.lineWidth = 2.2 + (i % 2) * 0.7;
      ctx.beginPath();
      ctx.moveTo(bx, bedY + 2);
      ctx.quadraticCurveTo(bx + sway * 0.6 + lean, bedY - h * 0.55, bx + sway + lean, bedY - h);
      ctx.stroke();

      // листья-клинья у основания
      if (i % 3 === 1) {
        ctx.strokeStyle = 'rgba(96, 116, 58, 0.55)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(bx, bedY + 1);
        ctx.quadraticCurveTo(bx - 12 + lean, bedY - h * 0.32, bx - 20 + lean * 1.4, bedY - h * 0.52);
        ctx.stroke();
      }

      // початок рогоза
      if (i % 2 === 0) {
        const tx = bx + sway + lean;
        const ty = bedY - h;
        ctx.save();
        ctx.translate(tx, ty + 7);
        ctx.rotate(Math.atan2(sway, h));
        ctx.fillStyle = 'rgba(126, 92, 48, 0.9)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 3, 8.5, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(160, 124, 72, 0.55)';
        ctx.beginPath();
        ctx.ellipse(-1, -1.5, 1.1, 6, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.lineCap = 'butt';
  }

  // --- подводный декор локаций -------------------------------------------

  drawUnderwaterProps(ctx, game, scene, t, theme) {
    const props = theme.props || [];
    const W = this.worldW;
    const bedY = scene.bedY;

    this.drawSnags(ctx, game, scene, theme);

    if (props.includes('bikes')) this.drawBikes(ctx, game, scene, t);
    if (props.includes('sunken')) this.drawSunkenBoat(ctx, W, bedY, t, theme);
    if (props.includes('wreck')) this.drawWreck(ctx, W, bedY, t, theme);
    if (props.includes('corals')) this.drawCorals(ctx, W, bedY, t, theme);
    if (props.includes('starfish')) this.drawStarfish(ctx, W, bedY, t);
    if (props.includes('fish')) this.drawFish(ctx, W, scene, t, theme);
    if (props.includes('egyptFish')) this.drawEgyptFish(ctx, W, scene, t, theme);
    if (game.location.id === 'egypt') this.drawMoray(ctx, game, scene, t);
    if (game.location.id === 'tsnyansk') {
      this.drawLakeReeds(ctx, game, scene, t);
      this.drawFish(ctx, W, scene, t, { fish: '#d8d8a0' });
      this.drawDiverUnderwater(ctx, game, scene, t);
    }
    if (game.location.id === 'mill') this.drawCatfish(ctx, game, scene, t);
    if (game.location.id === 'minsk') {
      this.drawTractor(ctx, game, scene, t);
      this.drawPike(ctx, game, scene, t);
    }
    if (game.location.id === 'swamps') this.drawSwampUnderwater(ctx, game, scene, t, theme);
    if (game.location.id === 'mir') this.drawMirUnderwater(ctx, game, scene, t);
  }

  /** Сом на дне мельницы: пока он здесь, маску не видно. */
  drawCatfish(ctx, game, scene, t) {
    if (game.millQuest.catfish) return;
    const { x, y } = game.catfishPos();
    const wig = Math.sin(t * 2.3) * 5;
    const wig2 = Math.sin(t * 2.3 + 0.9) * 4;

    ctx.save();
    ctx.translate(x, y);

    // тень
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(0, 20, 58, 9, 0, 0, TAU);
    ctx.fill();

    // хвост
    ctx.fillStyle = '#3f4a3a';
    ctx.beginPath();
    ctx.moveTo(-46, 0);
    ctx.quadraticCurveTo(-70, -18 + wig, -86, -6 + wig2);
    ctx.quadraticCurveTo(-74, 0, -86, 12 + wig2);
    ctx.quadraticCurveTo(-68, 18 + wig, -46, 3);
    ctx.closePath();
    ctx.fill();

    // тело
    const body = ctx.createLinearGradient(0, -26, 0, 24);
    body.addColorStop(0, '#6b7358');
    body.addColorStop(0.55, '#4d5844');
    body.addColorStop(1, '#333c30');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(0, 0, 52, 23, 0, 0, TAU);
    ctx.fill();

    // плавники
    ctx.fillStyle = 'rgba(58, 68, 52, 0.9)';
    ctx.beginPath();
    ctx.moveTo(-6, -20);
    ctx.quadraticCurveTo(-22, -38, 8, -28);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-4, 18);
    ctx.quadraticCurveTo(-18, 34, 14, 25);
    ctx.closePath();
    ctx.fill();

    // голова и усы
    ctx.fillStyle = '#5a6650';
    ctx.beginPath();
    ctx.ellipse(40, -2, 22, 19, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40, 46, 34, 0.95)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (const [dy, len] of [
      [-10, 46],
      [-3, 58],
      [5, 44],
    ]) {
      ctx.beginPath();
      ctx.moveTo(54, dy - 2);
      ctx.quadraticCurveTo(66 + len * 0.4, dy - 12 + Math.sin(t * 1.8 + dy) * 4, 64 + len, dy + 6);
      ctx.stroke();
    }

    // глаз
    ctx.fillStyle = '#e8d9a0';
    ctx.beginPath();
    ctx.arc(47, -7, 5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#1d2118';
    ctx.beginPath();
    ctx.arc(48, -7, 2.4, 0, TAU);
    ctx.fill();

    // пятна
    ctx.fillStyle = 'rgba(30, 36, 26, 0.3)';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.ellipse(-34 + i * 16, -4 + (i % 2) * 8, 5, 3, 0.2, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  /** Мешки с мукой, которые летят с мельницы, пока сидишь в лодке. */
  drawFlour(ctx, game, scene, t) {
    for (const f of game.flour) {
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);
      ctx.globalAlpha = f.hit ? Math.max(0, f.life / 0.5) : 1;

      // мешок
      ctx.fillStyle = '#d8c49a';
      ctx.beginPath();
      ctx.moveTo(-11, -13);
      ctx.quadraticCurveTo(-2, -20, 7, -14);
      ctx.quadraticCurveTo(17, -4, 13, 12);
      ctx.quadraticCurveTo(0, 20, -13, 11);
      ctx.quadraticCurveTo(-18, -3, -11, -13);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#8a7350';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // завязка
      ctx.strokeStyle = '#6f5a3a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-8, -13);
      ctx.lineTo(6, -16);
      ctx.stroke();

      // заплатка
      ctx.fillStyle = 'rgba(255, 248, 220, 0.5)';
      ctx.fillRect(-6, -2, 12, 8);
      ctx.fillStyle = '#6f5a3a';
      ctx.font = '700 5px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('МУКА', 0, 4);

      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  drawBikes(ctx, game, scene, t) {
    const bedY = scene.bedY;
    const W = this.worldW;
    for (let i = 0; i < 2; i++) {
      const x = W * (0.28 + i * 0.36) + Math.sin(t * 0.5 + i) * 1.5;
      const y = bedY - 14;
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = '#1f2c30';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(x - 12, y, 11, 0, TAU);
      ctx.arc(x + 12, y, 11, 0, TAU);
      ctx.moveTo(x - 12, y);
      ctx.lineTo(x, y - 18);
      ctx.lineTo(x + 12, y);
      ctx.moveTo(x, y - 18);
      ctx.lineTo(x + 4, y - 2);
      ctx.moveTo(x - 16, y - 26);
      ctx.lineTo(x + 6, y - 26);
      ctx.moveTo(x - 16, y - 26);
      ctx.lineTo(x - 12, y);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawSunkenBoat(ctx, W, bedY, t, theme) {
    const x = W * 0.56;
    ctx.save();
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = theme.mid || '#1a2a22';
    ctx.beginPath();
    ctx.moveTo(x - 55, bedY - 16);
    ctx.quadraticCurveTo(x, bedY + 6, x + 55, bedY - 16);
    ctx.lineTo(x + 40, bedY - 4);
    ctx.quadraticCurveTo(x, bedY + 18, x - 40, bedY - 4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(150,170,150,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 8, bedY - 12);
    ctx.lineTo(x + 2, bedY - 62);
    ctx.stroke();
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.moveTo(x + 2, bedY - 62);
    ctx.lineTo(x + 22, bedY - 66);
    ctx.lineTo(x + 2, bedY - 52);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawWreck(ctx, W, bedY, t, theme) {
    const x = W * 0.88;
    ctx.save();
    ctx.globalAlpha = 0.62;
    ctx.translate(x, bedY - 26);
    ctx.rotate(-0.14);
    ctx.fillStyle = '#28343a';
    ctx.beginPath();
    ctx.moveTo(-90, -10);
    ctx.lineTo(90, -18);
    ctx.lineTo(64, 24);
    ctx.lineTo(-76, 26);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(210,230,230,0.25)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-80, -6);
    ctx.lineTo(80, -13);
    ctx.stroke();
    ctx.strokeStyle = '#2c3a40';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-6, -16);
    ctx.lineTo(36, -86);
    ctx.stroke();
    ctx.restore();
  }

  drawCorals(ctx, W, bedY, t, theme) {
    const cols = ['#a86ec8', '#e08a5a', '#7ac8b0', '#d8a0c8'];
    const spots = [0.42, 0.53, 0.67, 0.79, 0.92];
    for (let i = 0; i < spots.length; i++) {
      const x = W * spots[i];
      const c = cols[i % cols.length];
      ctx.strokeStyle = c;
      ctx.globalAlpha = 0.8;
      ctx.lineWidth = 3 - (i % 2);
      ctx.lineCap = 'round';
      for (let b = 0; b < 3; b++) {
        const sway = Math.sin(t * 0.9 + i + b) * 4;
        const h = 22 + ((i * 13 + b * 21) % 34);
        const bx = x + (b - 1) * 9;
        ctx.beginPath();
        ctx.moveTo(bx, bedY);
        ctx.quadraticCurveTo(bx + sway, bedY - h * 0.6, bx + sway * 1.8, bedY - h);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    ctx.lineCap = 'butt';
  }

  drawStarfish(ctx, W, bedY, t) {
    for (let i = 0; i < 3; i++) {
      const x = W * (0.34 + i * 0.24);
      const y = bedY - 5;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(i * 0.7 + Math.sin(t * 0.4 + i) * 0.08);
      ctx.fillStyle = i % 2 ? '#e07a5a' : '#f0b060';
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * TAU;
        const r = k % 2 ? 4 : 10;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  drawFish(ctx, W, scene, t, theme) {
    const col = theme.fish || '#ffcf6a';
    for (let i = 0; i < 5; i++) {
      const dir = i % 2 ? 1 : -1;
      const x = W * (0.35 + i * 0.13) + Math.sin(t * 0.5 + i * 2) * 60;
      const y = scene.waterY + 70 + ((i * 53) % 150) + Math.sin(t * 1.1 + i) * 10;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(dir, 1);
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = i % 2 ? col : '#7ac8d0';
      ctx.beginPath();
      ctx.ellipse(0, 0, 9, 4.5, 0, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-8, 0);
      ctx.lineTo(-16, -5);
      ctx.lineTo(-16, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** Разноцветные рыбки кораллового рифа: стайка из десяти штук. */
  drawEgyptFish(ctx, W, scene, t, theme) {
    const palette = ['#ffd257', '#ff8a5b', '#5bd8e8', '#b48aff', '#7ae07a', '#ff6aa8'];
    for (let i = 0; i < 10; i++) {
      const dir = i % 3 === 0 ? 1 : -1;
      const x =
        W * (0.18 + i * 0.083) +
        Math.sin(t * (0.35 + (i % 3) * 0.12) + i * 1.7) * (30 + (i % 4) * 14);
      const y =
        scene.waterY + 80 + ((i * 47) % 240) + Math.sin(t * 0.9 + i * 1.3) * 12;
      const size = 1.08 + (i % 3) * 0.26;
      const col = palette[i % palette.length];

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(dir * size, size);
      ctx.globalAlpha = 0.9;

      // хвост
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(-8, 0);
      ctx.lineTo(-16, -5 + Math.sin(t * 6 + i) * 1.4);
      ctx.lineTo(-16, 5 + Math.sin(t * 6 + i) * 1.4);
      ctx.closePath();
      ctx.fill();

      // тело
      const g = ctx.createLinearGradient(0, -5, 0, 5);
      g.addColorStop(0, '#fff6d8');
      g.addColorStop(0.45, col);
      g.addColorStop(1, col);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, 9, 4.8, 0, 0, TAU);
      ctx.fill();

      // полоски
      ctx.strokeStyle = i % 2 ? 'rgba(40, 50, 60, 0.45)' : 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1.2;
      for (let k = 0; k < 2; k++) {
        ctx.beginPath();
        ctx.moveTo(-2 + k * 4, -4.2);
        ctx.lineTo(-2 + k * 4, 4.2);
        ctx.stroke();
      }

      // плавник
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(-1, -4);
      ctx.quadraticCurveTo(2, -9, 5, -4);
      ctx.closePath();
      ctx.fill();

      // глаз
      ctx.fillStyle = '#1d2a2e';
      ctx.beginPath();
      ctx.arc(6, -0.8, 1.1, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** Мурена у дна: полосатое тело, открытая пасть и жёлтые глаза. */
  drawMoray(ctx, game, scene, t) {
    const m = game.moray;
    if (!m || !m.x) return;
    const dir = m.dir >= 0 ? 1 : -1;
    const lunging = m.mode === 'lunge';
    const wig = Math.sin(t * 3.2) * 6;

    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.scale(dir, 1);

    // тень
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.ellipse(0, 20, 34, 5, 0, 0, TAU);
    ctx.fill();

    // хвост уходит в расщелину
    ctx.strokeStyle = '#5f7a3a';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, 0);
    ctx.quadraticCurveTo(-22, wig, -38, 4 - wig * 0.5);
    ctx.stroke();

    // тело
    const g = ctx.createLinearGradient(0, -8, 0, 8);
    g.addColorStop(0, '#a8c85a');
    g.addColorStop(0.55, '#7e9a3e');
    g.addColorStop(1, '#4f6528');
    ctx.strokeStyle = g;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(-8, 0);
    ctx.quadraticCurveTo(4, -6, 16, -2);
    ctx.stroke();

    // жёлтые полосы
    ctx.strokeStyle = 'rgba(238, 214, 96, 0.85)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const x = -6 + i * 5.4;
      ctx.beginPath();
      ctx.moveTo(x, -6 + Math.abs(i - 1.5) * 0.8);
      ctx.lineTo(x + 1, 6);
      ctx.stroke();
    }

    // голова
    ctx.fillStyle = '#8fa848';
    ctx.beginPath();
    ctx.ellipse(19, -3, 9, 7, -0.1, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#c8d878';
    ctx.beginPath();
    ctx.ellipse(23, 2, 6, 3.4, 0.15, 0, TAU);
    ctx.fill();

    // пасть
    if (lunging) {
      ctx.fillStyle = '#6a2a24';
      ctx.beginPath();
      ctx.moveTo(24, -1);
      ctx.lineTo(34, -5);
      ctx.lineTo(34, 4);
      ctx.lineTo(24, 5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#f0ead0';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(26 + i * 2, 0);
        ctx.lineTo(27 + i * 2, 3);
        ctx.stroke();
      }
    } else {
      ctx.strokeStyle = '#4a2a22';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(23, 0);
      ctx.lineTo(28, 2);
      ctx.stroke();
    }

    // глаза
    ctx.fillStyle = '#f2d24a';
    ctx.beginPath();
    ctx.arc(20, -6, 2.1, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#1d2214';
    ctx.beginPath();
    ctx.arc(20.6, -6, 1.1, 0, TAU);
    ctx.fill();

    // плавник
    ctx.strokeStyle = '#6f8a3a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(6, -5);
    ctx.quadraticCurveTo(2, -12, -4, -6);
    ctx.stroke();

    ctx.restore();

    if (lunging) {
      ctx.fillStyle = 'rgba(220, 240, 120, 0.85)';
      ctx.font = '800 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('КУСЬ!', m.x, m.y - 30);
    }
  }

  // --- декор на поверхности и берегу -------------------------------------

  drawSurfaceProps(ctx, game, scene, t, theme) {
    const props = theme.props || [];
    const W = this.worldW;
    const wl = scene.waterY;

    if (game.weather && game.weather.ice) this.drawIce(ctx, game, scene, t, theme);
    if (props.includes('pier')) this.drawPier(ctx, scene, t, theme);
    if (props.includes('wheel')) this.drawMill(ctx, game, scene, t, theme);
    if (game.location.id === 'mill') this.drawFlour(ctx, game, scene, t);
    if (props.includes('waterfall')) this.drawFallsFoam(ctx, W, wl, t, theme);
    if (props.includes('lilies')) this.drawLilies(ctx, W, wl, t, theme);
    if (props.includes('slabs')) this.drawSlabs(ctx, scene, t, theme);
    if (props.includes('lamps')) this.drawLamps(ctx, game, scene, t, theme);
    if (props.includes('palms')) this.drawPalms(ctx, game, scene, t, theme);
    if (props.includes('fountain')) this.drawFountains(ctx, game, scene, t, theme);

    if (game.location.id === 'amsterdam') {
      this.drawAmsterdamBridge(ctx, game, scene, t, theme);
    }

    if (game.location.id === 'minsk') {
      this.drawPatrol(ctx, game, scene, t);
      this.drawBooks(ctx, game, scene, t);
    }

    if (game.location.id === 'tsnyansk') this.drawLakeProps(ctx, game, scene, t, theme);
    if (game.location.id === 'swamps') this.drawSwampProps(ctx, game, scene, t, theme);

    if (game.aboard && game.vessel) {
      this.drawVessel(ctx, game, scene, t, theme, {
        x: scene.playerX,
        y: scene.waterY + 12,
        aboard: true,
      });
    } else if (game.boat && game.vessel) {
      this.drawVessel(ctx, game, scene, t, theme, {
        x: scene.shoreX + 54,
        y: scene.waterY + 12,
        aboard: false,
      });
    }

    if (game.location.id === 'maldives') this.drawMaldives(ctx, game, scene, t, theme);
    if (game.location.id === 'zanzibar') this.drawZanzibar(ctx, game, scene, t, theme);
    if (game.location.id === 'mir') this.drawMirSurface(ctx, game, scene, t, theme);

    if (game.hasBeaver) this.drawBurrow(ctx, game, scene, t, theme);
    if (game.swimmers && game.swimmers.length) this.drawSwimmers(ctx, game, scene, t);
    this.drawRestocker(ctx, game, scene, t);
    this.drawTrash(ctx, game);
    if (game.hasBeaver) this.drawBeaver(ctx, game, scene, t);
  }

  /** Лёд на воде: пока цел — магнит не достаёт дно. */
  drawIce(ctx, game, scene, t, theme) {
    const y = scene.waterY;
    const left = scene.shoreX + 4;
    const right = scene.worldW;
    const width = right - left;
    const hp = game.iceHp;

    if (hp <= 0) {
      // Пробитая полынья: редкие льдины и тёмная вода посередине.
      ctx.fillStyle = 'rgba(222, 244, 255, 0.62)';
      for (let i = 0; i < 6; i++) {
        const x = left + 10 + ((i * 97 + 33) % width);
        const w = 16 + ((i * 29) % 26);
        const bobY = y - 2 + Math.sin(t * 1.4 + i) * 1.2;
        ctx.beginPath();
        ctx.ellipse(x, bobY, w, 3.4, 0, 0, TAU);
        ctx.fill();
      }
      return;
    }

    const grad = ctx.createLinearGradient(0, y - 5, 0, y + 7);
    grad.addColorStop(0, 'rgba(240, 252, 255, 0.86)');
    grad.addColorStop(0.55, 'rgba(206, 236, 248, 0.68)');
    grad.addColorStop(1, 'rgba(160, 205, 228, 0.55)');
    ctx.fillStyle = grad;
    ctx.fillRect(left, y - 5, width, 11);

    // трещины: чем меньше прочность льда, тем их больше
    const total = (game.weather && game.weather.ice) || 3;
    const cracks = (total - hp) * 5 + 2;
    ctx.strokeStyle = 'rgba(96, 146, 176, 0.55)';
    ctx.lineWidth = 1.1;
    for (let i = 0; i < cracks; i++) {
      const cx = left + ((i * 83 + 41) % width);
      const span = 8 + ((i * 17) % 22);
      ctx.beginPath();
      ctx.moveTo(cx, y - 4);
      ctx.lineTo(cx + span * 0.4, y + 1);
      ctx.lineTo(cx + span * 0.1, y + 6);
      ctx.moveTo(cx + span * 0.4, y + 1);
      ctx.lineTo(cx + span, y + 3);
      ctx.stroke();
    }

    // снежная кромка на льду
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    for (let i = 0; i < 8; i++) {
      const x = left + ((i * 61 + 19) % width);
      ctx.beginPath();
      ctx.ellipse(x, y - 4, 10 + (i % 3) * 4, 2, 0, 0, TAU);
      ctx.fill();
    }
  }

  /** Купальщики в жару: попадание магнитом = штраф. */
  drawSwimmers(ctx, game, scene, t) {
    for (const s of game.swimmers) {
      const x = scene.shoreX + s.frac * scene.waterW;
      const y = scene.waterY + 2 + Math.sin(t * 2 + s.phase) * 1.6;
      const swing = Math.sin(t * 3.1 + s.phase) * 7;

      // круги на воде
      ctx.strokeStyle = 'rgba(230, 250, 250, 0.4)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(x, y + 6, 13, 3, 0, 0, TAU);
      ctx.stroke();

      // руки
      ctx.strokeStyle = '#e9b58f';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - 4, y);
      ctx.lineTo(x - 12 + swing, y + 2 + Math.abs(swing) * 0.2);
      ctx.moveTo(x + 4, y);
      ctx.lineTo(x + 12 - swing, y + 2);
      ctx.stroke();
      ctx.lineCap = 'butt';

      // голова и шапочка
      ctx.fillStyle = '#e9b58f';
      ctx.beginPath();
      ctx.arc(x, y - 5, 5.4, 0, TAU);
      ctx.fill();
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(x, y - 5.6, 5.6, Math.PI * 1.06, Math.PI * 1.94);
      ctx.fill();
    }
  }

  snagPath(ctx) {
    ctx.beginPath();
    ctx.moveTo(-3, 2);
    ctx.lineTo(0, -20);
    ctx.lineTo(-14, -38);
    ctx.moveTo(0, -20);
    ctx.lineTo(15, -33);
    ctx.moveTo(-14, -38);
    ctx.lineTo(-23, -30);
    ctx.moveTo(-14, -38);
    ctx.lineTo(-8, -49);
  }

  /** Затонувшие коряги: контрастные, с подсветкой — чтобы их было видно. */
  drawSnags(ctx, game, scene, theme) {
    const snags = (game.river && game.river.snags) || [];
    for (const s of snags) {
      const pulse = 0.5 + 0.5 * Math.sin(game.time * 2.6 + s.frac * 7);

      ctx.save();
      ctx.translate(s.x, scene.bedY - 2);
      ctx.rotate(s.lean);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // тёмный контур на любом дне
      ctx.strokeStyle = 'rgba(10, 7, 4, 0.9)';
      ctx.lineWidth = 11;
      this.snagPath(ctx);
      ctx.stroke();

      // светлое тело коряги
      ctx.strokeStyle = '#c68b4c';
      ctx.lineWidth = 7;
      this.snagPath(ctx);
      ctx.stroke();

      // блик по верхней грани
      ctx.strokeStyle = 'rgba(255, 214, 150, 0.9)';
      ctx.lineWidth = 2.2;
      this.snagPath(ctx);
      ctx.stroke();

      // мелкие сучки
      ctx.strokeStyle = '#8a5a2f';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-2, -14);
      ctx.lineTo(-11, -20);
      ctx.moveTo(9, -27);
      ctx.lineTo(3, -34);
      ctx.stroke();

      // тёплое свечение — корягу видно издалека
      ctx.strokeStyle = `rgba(255, 186, 92, ${0.16 + pulse * 0.24})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(-4, -26, 34, 0, TAU);
      ctx.stroke();

      ctx.restore();
    }
    ctx.lineCap = 'butt';
  }

  /** Бобр: всё время плавает, иногда ныряет в норку, иногда бросается на магнит. */
  drawBeaver(ctx, game, scene, t) {
    const b = game.beaver;
    if (!b || b.mode === 'hidden') return;

    const face = b.dir >= 0 ? 1 : -1;

    ctx.save();
    ctx.translate(b.x, scene.waterY + 3 + Math.sin(t * 2.3) * 0.8);
    ctx.scale(face, 1);

    // след на воде
    ctx.strokeStyle = 'rgba(214, 245, 245, 0.3)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(-16, 4, 22, 4, 0, 0, TAU);
    ctx.stroke();

    // хвост
    ctx.fillStyle = 'rgba(52, 38, 26, 0.95)';
    ctx.beginPath();
    ctx.ellipse(-22, 2, 15, 5.4, -0.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(200, 220, 210, 0.25)';
    ctx.beginPath();
    ctx.ellipse(-24, 1, 9, 2.2, -0.2, 0, TAU);
    ctx.fill();

    // тело и голова
    ctx.fillStyle = '#6b4a32';
    ctx.beginPath();
    ctx.ellipse(0, -5, 16, 10, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(12, -13, 8.4, 0, TAU);
    ctx.fill();

    // уши
    ctx.beginPath();
    ctx.arc(9, -20, 3, 0, TAU);
    ctx.arc(15, -20, 3, 0, TAU);
    ctx.fill();

    // морда и нос
    ctx.fillStyle = '#8a6448';
    ctx.beginPath();
    ctx.ellipse(19, -12, 4.6, 3.4, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#2a1d14';
    ctx.beginPath();
    ctx.arc(23, -12, 1.6, 0, TAU);
    ctx.fill();

    // глаз
    ctx.fillStyle = '#141210';
    ctx.beginPath();
    ctx.arc(13.5, -15, 1.4, 0, TAU);
    ctx.fill();

    // блик на мокрой спине
    ctx.fillStyle = 'rgba(255, 236, 200, 0.16)';
    ctx.beginPath();
    ctx.ellipse(-2, -10, 9, 3.2, -0.2, 0, TAU);
    ctx.fill();

    // шлепок хвостом
    if (b.slapT > 0) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${b.slapT * 0.9})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(-14, 3, 10 + (0.7 - b.slapT) * 52, 0, TAU);
      ctx.stroke();
    }

    ctx.restore();

    // «!» над бобром, когда он идёт на магнит
    if (b.mode === 'attack') {
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#ffb080';
      ctx.font = '800 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', b.x, scene.waterY - 34);
      ctx.globalAlpha = 1;
    }
  }

  drawPier(ctx, scene, t, theme) {
    const wl = scene.waterY;
    const x0 = scene.shoreX - 12;
    const x1 = scene.shoreX + 130;
    ctx.fillStyle = theme.mid || '#2a2a1e';
    for (let x = x0; x < x1; x += 16) {
      ctx.fillRect(x, wl + 2, 14, 5);
    }
    ctx.fillStyle = 'rgba(20, 22, 16, 0.8)';
    for (let x = x0 + 30; x < x1; x += 50) {
      ctx.fillRect(x, wl + 4, 4, 26);
    }
  }

  drawMill(ctx, game, scene, t, theme) {
    const W = this.worldW;
    const wl = scene.waterY;
    const wheel = game.millWheel();
    const q = game.millQuest;
    const bankX = wheel.x - 94;

    // --- дальний берег, деревня и дым из труб ---
    ctx.fillStyle = '#2f2a1c';
    ctx.beginPath();
    ctx.moveTo(bankX, wl + 2);
    ctx.lineTo(bankX + 10, wl - 16);
    ctx.lineTo(W + 10, wl - 16);
    ctx.lineTo(W + 10, wl + 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(120, 140, 86, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bankX + 12, wl - 15);
    ctx.quadraticCurveTo(bankX + 90, wl - 20, W, wl - 15);
    ctx.stroke();

    const houses = [
      { x: bankX - 44, w: 36, h: 30, roof: 14, chimney: 0.72, lit: 0.7 },
      { x: bankX - 2, w: 48, h: 44, roof: 18, chimney: 0.7, lit: 0.8 },
      { x: bankX + 52, w: 40, h: 34, roof: 15, chimney: 0.32, lit: 0.55 },
      { x: wheel.x + 16, w: 34, h: 28, roof: 12, chimney: 0.8, lit: 0.4 },
    ];
    for (const h of houses) {
      if (h.x + h.w > W - 2) continue;
      const base = wl - 14;
      const top = base - h.h;
      if (h.x < bankX) {
        // домик на самом краю дальнего берега
        ctx.fillStyle = '#3a3226';
        ctx.fillRect(h.x - 4, base + 4, h.w + 8, 12);
      }
      ctx.fillStyle = '#574633';
      ctx.fillRect(h.x, top, h.w, h.h + 14);
      ctx.fillStyle = '#33261c';
      ctx.beginPath();
      ctx.moveTo(h.x - 5, top + 2);
      ctx.lineTo(h.x + h.w / 2, top - h.roof);
      ctx.lineTo(h.x + h.w + 5, top + 2);
      ctx.closePath();
      ctx.fill();
      // тёплое окно
      ctx.fillStyle = `rgba(255, 206, 122, ${h.lit})`;
      ctx.fillRect(h.x + h.w * 0.22, top + h.h * 0.34, 9, 11);
      ctx.fillRect(h.x + h.w * 0.62, top + h.h * 0.34, 7, 11);
      // труба и дым
      if (h.chimney) {
        const cx = h.x + h.w * h.chimney;
        const cy = top - h.roof * 0.7;
        ctx.fillStyle = '#3a2b20';
        ctx.fillRect(cx, cy - 14, 7, 18);
        for (let i = 0; i < 5; i++) {
          const p = (t * 0.14 + i * 0.2 + h.x * 0.003) % 1;
          ctx.globalAlpha = (1 - p) * 0.42;
          ctx.fillStyle = '#dde4dd';
          ctx.beginPath();
          ctx.arc(cx + 3 + Math.sin(t * 0.8 + i) * 7 + p * 20, cy - 20 - p * 58, 4.5 + p * 13, 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }

    // --- сама мельница: каменное тело, крыша и труба ---
    const bx = wheel.x + 12;
    const bw = Math.min(136, W - bx - 4);
    const bh = 154;
    const bodyTop = wl - bh;

    const stone = ctx.createLinearGradient(bx, bodyTop, bx + bw, wl);
    stone.addColorStop(0, '#7a6750');
    stone.addColorStop(0.55, '#5c4b38');
    stone.addColorStop(1, '#3f3326');
    ctx.fillStyle = stone;
    ctx.beginPath();
    ctx.moveTo(bx + 4, wl + 4);
    ctx.lineTo(bx + 1, bodyTop);
    ctx.lineTo(bx + bw - 2, bodyTop);
    ctx.lineTo(bx + bw - 6, wl + 4);
    ctx.closePath();
    ctx.fill();

    // каменная кладка
    ctx.strokeStyle = 'rgba(28, 20, 12, 0.28)';
    ctx.lineWidth = 1.2;
    for (let y = bodyTop + 14; y < wl; y += 15) {
      ctx.beginPath();
      ctx.moveTo(bx + 3, y);
      ctx.lineTo(bx + bw - 4, y);
      ctx.stroke();
      for (let x = bx + 14 + ((y / 15) % 2) * 12; x < bx + bw - 8; x += 30) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 15);
        ctx.stroke();
      }
    }

    // крыша
    ctx.fillStyle = '#33261b';
    ctx.beginPath();
    ctx.moveTo(bx - 18, bodyTop + 4);
    ctx.lineTo(bx + bw / 2, bodyTop - 54);
    ctx.lineTo(bx + bw + 16, bodyTop + 4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(150, 110, 70, 0.3)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx - 4, bodyTop - 4);
    ctx.lineTo(bx + bw / 2, bodyTop - 44);
    ctx.stroke();

    // труба с дымом
    ctx.fillStyle = '#4a3a2b';
    ctx.fillRect(bx + bw - 40, bodyTop - 46, 13, 26);
    for (let i = 0; i < 6; i++) {
      const p = (t * 0.13 + i * 0.17) % 1;
      ctx.globalAlpha = (1 - p) * 0.36;
      ctx.fillStyle = '#dde4dd';
      ctx.beginPath();
      ctx.arc(bx + bw - 33 + Math.sin(t * 0.7 + i) * 8 + p * 22, bodyTop - 56 - p * 64, 5 + p * 14, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // дверь и окна
    ctx.fillStyle = '#241a12';
    ctx.beginPath();
    ctx.moveTo(bx + bw * 0.42, wl + 2);
    ctx.lineTo(bx + bw * 0.42, wl - 44);
    ctx.quadraticCurveTo(bx + bw * 0.52, wl - 56, bx + bw * 0.62, wl - 44);
    ctx.lineTo(bx + bw * 0.62, wl + 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 202, 118, 0.72)';
    ctx.fillRect(bx + 18, bodyTop + 26, 13, 17);
    ctx.fillRect(bx + bw - 34, bodyTop + 26, 13, 17);
    ctx.fillStyle = 'rgba(255, 238, 180, 0.18)';
    ctx.fillRect(bx + 18, bodyTop + 26, 13, 4);
    ctx.fillRect(bx + bw - 34, bodyTop + 26, 13, 4);

    // --- ось и большое колесо ---
    ctx.strokeStyle = '#3d2d1d';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx + 12, wheel.y);
    ctx.lineTo(wheel.x + 8, wheel.y);
    ctx.stroke();

    const R = wheel.r;
    ctx.save();
    ctx.translate(wheel.x, wheel.y);
    ctx.rotate(wheel.angle);
    ctx.strokeStyle = '#5a4326';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = '#7a5c36';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, R - 9, 0, TAU);
    ctx.stroke();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      ctx.save();
      ctx.rotate(a);
      ctx.strokeStyle = '#5f4729';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(R - 4, 0);
      ctx.stroke();
      // лопасть
      ctx.fillStyle = 'rgba(74, 56, 34, 0.92)';
      ctx.fillRect(R - 12, -13, 22, 26);
      ctx.strokeStyle = 'rgba(28, 20, 12, 0.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect(R - 12, -13, 22, 26);
      ctx.restore();
    }
    ctx.fillStyle = '#3a2a1a';
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#8a6a3e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, TAU);
    ctx.stroke();

    // --- глиняная табличка с надписью «клад» на колесе ---
    if (!q.tablet) {
      const ta = wheel.angle + 0.8;
      const tx = Math.cos(ta) * (R - 5);
      const ty = Math.sin(ta) * (R - 5);
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(ta + Math.PI / 2);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      roundRect(ctx, -17, -23, 34, 46, 5);
      ctx.fill();
      ctx.fillStyle = '#b98a5a';
      roundRect(ctx, -19, -25, 36, 48, 5);
      ctx.fill();
      ctx.strokeStyle = '#6f4a2a';
      ctx.lineWidth = 2;
      roundRect(ctx, -19, -25, 36, 48, 5);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(90, 56, 30, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-9, -16);
      ctx.lineTo(9, -16);
      ctx.moveTo(-9, -9);
      ctx.lineTo(5, -9);
      ctx.moveTo(-9, 2);
      ctx.lineTo(9, 2);
      ctx.stroke();
      ctx.fillStyle = '#4c2e14';
      ctx.font = '700 8px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('клад', 0, 13);
      ctx.restore();

      // блик-подсказка: табличку видно даже в сумерках
      ctx.globalAlpha = 0.28 + 0.18 * Math.sin(t * 2.4);
      ctx.strokeStyle = '#ffd889';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, R + 10, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  drawFallsFoam(ctx, W, wl, t, theme) {
    const x = W - 92;
    ctx.fillStyle = 'rgba(240, 255, 255, 0.4)';
    ctx.beginPath();
    ctx.ellipse(x, wl + 4, 56 + Math.sin(t * 2) * 4, 9, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (let i = 0; i < 7; i++) {
      const px = x - 40 + Math.sin(t * 1.6 + i * 2.1) * 34;
      const py = wl - 20 + Math.cos(t * 2.2 + i) * 16;
      ctx.beginPath();
      ctx.arc(px, py, 1.8, 0, TAU);
      ctx.fill();
    }
  }

  drawLilies(ctx, W, wl, t, theme) {
    for (let i = 0; i < 7; i++) {
      const x = W * (0.38 + i * 0.09) + Math.sin(t * 0.3 + i) * 4;
      const y = wl + 8 + (i % 2) * 6;
      ctx.fillStyle = 'rgba(80, 128, 66, 0.75)';
      ctx.beginPath();
      ctx.ellipse(x, y, 11, 4, 0.2, 0, TAU);
      ctx.fill();
      if (i === 2 || i === 5) {
        ctx.fillStyle = 'rgba(240, 220, 220, 0.8)';
        ctx.beginPath();
        ctx.arc(x + 3, y - 3, 2.6, 0, TAU);
        ctx.fill();
      }
    }
  }

  drawSlabs(ctx, scene, t, theme) {
    const y = scene.bankY + 1;
    for (let i = 0; i < 3; i++) {
      const x = scene.shoreX - 118 + i * 32;
      ctx.fillStyle = 'rgba(150, 155, 150, 0.5)';
      ctx.fillRect(x, y, 28, 4);
    }
    ctx.fillStyle = 'rgba(220, 200, 160, 0.35)';
    ctx.fillRect(scene.shoreX - 160, y + 4, 150, 6);
  }

  drawLamps(ctx, game, scene, t, theme) {
    const wl = scene.waterY;
    const spots = [scene.shoreX + 6, scene.shoreX - 94];
    for (let i = 0; i < spots.length; i++) {
      const x = spots[i];
      const h = 78 + i * 8;
      ctx.strokeStyle = theme.mid || '#22333f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, scene.bankY + 2);
      ctx.lineTo(x, scene.bankY - h);
      ctx.stroke();
      const glow = ctx.createRadialGradient(x, scene.bankY - h - 4, 1, x, scene.bankY - h - 4, 28);
      glow.addColorStop(0, 'rgba(255, 205, 120, 0.34)');
      glow.addColorStop(1, 'rgba(255, 190, 90, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 30, scene.bankY - h - 34, 60, 60);
      ctx.fillStyle = theme.accent || '#f5c67a';
      ctx.beginPath();
      ctx.arc(x, scene.bankY - h - 4, 4, 0, TAU);
      ctx.fill();
    }
  }

  /** Фонтаны Минска: дома, набережная с машинами и парковые деревья. */
  drawMinskCity(ctx, game, scene, t, theme) {
    const W = this.worldW;
    const wl = scene.waterY;
    const base = wl - 74; // уровень улицы под домами

    // --- дома -------------------------------------------------------------
    const blocks = [
      { x: 0.02, w: 130, h: 168, c: '#b7b3a6', roof: 'flat' },
      { x: 0.14, w: 104, h: 118, c: '#c8bda4', roof: 'gable' },
      { x: 0.24, w: 150, h: 214, c: '#a9b6bd', roof: 'flat' },
      { x: 0.37, w: 96, h: 142, c: '#c2ad94', roof: 'gable' },
      { x: 0.46, w: 128, h: 186, c: '#b0b8b0', roof: 'flat' },
      { x: 0.58, w: 88, h: 132, c: '#cbbaa0', roof: 'gable' },
      { x: 0.66, w: 156, h: 232, c: '#9fb0ba', roof: 'flat' },
      { x: 0.80, w: 110, h: 154, c: '#c0ae94', roof: 'gable' },
      { x: 0.90, w: 140, h: 198, c: '#adb5ae', roof: 'flat' },
    ];
    for (const b of blocks) {
      const x = b.x * W;
      const y = base - b.h;
      const grad = ctx.createLinearGradient(x, y, x, base);
      grad.addColorStop(0, b.c);
      grad.addColorStop(1, 'rgba(80, 92, 96, 0.55)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, b.w, b.h);

      // крыша
      if (b.roof === 'gable') {
        ctx.fillStyle = '#6f5a4a';
        ctx.beginPath();
        ctx.moveTo(x - 10, y + 2);
        ctx.lineTo(x + b.w * 0.5, y - 34);
        ctx.lineTo(x + b.w + 10, y + 2);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = '#7d858a';
        ctx.fillRect(x - 6, y - 10, b.w + 12, 12);
        // антенна или труба
        ctx.fillStyle = '#6a7276';
        ctx.fillRect(x + b.w * 0.7, y - 34, 5, 26);
      }

      // окна: горят тёплым
      const cols = Math.max(2, Math.round(b.w / 30));
      const rows = Math.max(3, Math.round(b.h / 38));
      for (let r = 0; r < rows; r++) {
        for (let cIdx = 0; cIdx < cols; cIdx++) {
          const wx = x + 12 + (cIdx * (b.w - 24)) / Math.max(1, cols - 1) - 5;
          const wy = y + 20 + r * 30;
          if (wy > base - 18) continue;
          const lit = ((r * 7 + cIdx * 11 + Math.round(b.x * 100)) % 5) < 3;
          ctx.fillStyle = lit ? 'rgba(255, 226, 158, 0.85)' : 'rgba(40, 54, 64, 0.55)';
          ctx.fillRect(wx, wy, 10, 14);
        }
      }

      // блик на стекле
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.moveTo(x + b.w * 0.62, y);
      ctx.lineTo(x + b.w, y);
      ctx.lineTo(x + b.w, base);
      ctx.closePath();
      ctx.fill();
    }

    // --- набережная и дорога ----------------------------------------------
    ctx.fillStyle = '#6d7469';
    ctx.fillRect(0, base, W, 20);
    ctx.fillStyle = '#4b5156';
    ctx.fillRect(0, base + 16, W, 30);
    ctx.strokeStyle = 'rgba(245, 235, 200, 0.6)';
    ctx.lineWidth = 2;
    ctx.setLineDash([18, 16]);
    ctx.beginPath();
    ctx.moveTo(0, base + 31);
    ctx.lineTo(W, base + 31);
    ctx.stroke();
    ctx.setLineDash([]);
    // бордюр у воды
    ctx.fillStyle = '#8f9284';
    ctx.fillRect(0, base + 46, W, 8);

    // --- машины ------------------------------------------------------------
    const carColors = ['#d94f43', '#e8dcc0', '#3f6fb0', '#5aa06a', '#e0a13c', '#8a8f96'];
    for (let i = 0; i < 7; i++) {
      const dir = i % 2 ? -1 : 1;
      const speed = 46 + (i % 3) * 22;
      const span = W + 240;
      const raw = i * 211 + t * speed * dir;
      const cx = ((raw % span) + span) % span - 120;
      const cy = base + (dir > 0 ? 26 : 36);
      const cw = 50 + (i % 2) * 8;
      const ch = 15;
      const cc = carColors[i % carColors.length];

      // тень
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + ch, cw * 0.46, 4, 0, 0, TAU);
      ctx.fill();

      // кузов и крыша
      ctx.fillStyle = cc;
      roundRect(ctx, cx - cw / 2, cy - 2, cw, ch, 4);
      ctx.fill();
      ctx.fillStyle = cc;
      roundRect(ctx, cx - cw * 0.28, cy - 10, cw * 0.55, 12, 4);
      ctx.fill();
      ctx.fillStyle = 'rgba(200, 235, 245, 0.85)';
      roundRect(ctx, cx - cw * 0.24, cy - 8, cw * 0.47, 7, 2);
      ctx.fill();

      // колёса
      ctx.fillStyle = '#1c2124';
      for (const wx of [cx - cw * 0.28, cx + cw * 0.28]) {
        ctx.beginPath();
        ctx.arc(wx, cy + ch - 1, 4.2, 0, TAU);
        ctx.fill();
      }

      // фара впереди по ходу движения
      ctx.fillStyle = 'rgba(255, 246, 190, 0.95)';
      ctx.beginPath();
      ctx.arc(cx + dir * (cw / 2 - 2), cy + 3, 2.6, 0, TAU);
      ctx.fill();
    }

    // --- парковые деревья вдоль набережной ---------------------------------
    const treeXs = [0.12, 0.3, 0.5, 0.72, 0.88];
    for (let i = 0; i < treeXs.length; i++) {
      const x = treeXs[i] * W + Math.sin(i * 5.3) * 26;
      const trunkH = 54 + (i % 3) * 12;
      ctx.strokeStyle = '#5a4834';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(x, base + 54);
      ctx.lineTo(x + Math.sin(i) * 5, base + 54 - trunkH);
      ctx.stroke();
      const crownY = base + 54 - trunkH - 12;
      const greens = ['#4f7d3f', '#5f9149', '#6ca152'];
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = greens[k];
        ctx.globalAlpha = 0.95;
        ctx.beginPath();
        ctx.arc(x - 16 + k * 16, crownY + (k === 1 ? -10 : 4), 26 - k * 3, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(255, 250, 210, 0.16)';
      ctx.beginPath();
      ctx.arc(x - 8, crownY - 12, 14, 0, TAU);
      ctx.fill();
    }

    // --- передний берег: трава и дорожка ----------------------------------
    ctx.fillStyle = theme.grass || '#5f8a4a';
    ctx.fillRect(0, wl - 12, scene.shoreX - 6, 12);
    ctx.fillStyle = 'rgba(222, 208, 172, 0.75)';
    ctx.fillRect(0, wl - 4, scene.shoreX - 12, 5);
  }

  /** Большой фонтан посреди водоёма: чаша, ярусы и струи воды. */
  drawFountains(ctx, game, scene, t, theme) {
    const f = game.fountainRect();
    const wl = scene.waterY;
    const rx = f.half;
    const h = wl - f.top;

    // отражение и тень на воде
    ctx.fillStyle = 'rgba(6, 40, 52, 0.22)';
    ctx.beginPath();
    ctx.ellipse(f.x + 6, wl + 10, rx * 1.08, rx * 0.26, 0, 0, TAU);
    ctx.fill();

    // нижняя чаша (борт)
    const stone = ctx.createLinearGradient(0, wl - 26, 0, wl + 10);
    stone.addColorStop(0, '#d8d3c4');
    stone.addColorStop(0.6, '#b3ad9c');
    stone.addColorStop(1, '#7d7a6c');
    ctx.fillStyle = stone;
    ctx.beginPath();
    ctx.ellipse(f.x, wl + 2, rx, rx * 0.24, 0, 0, TAU);
    ctx.fill();

    // вода в нижней чаше
    ctx.fillStyle = 'rgba(120, 205, 220, 0.9)';
    ctx.beginPath();
    ctx.ellipse(f.x, wl - 3, rx * 0.86, rx * 0.18, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(240, 252, 255, 0.5)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(f.x, wl - 3, rx * 0.86, rx * 0.18, 0, 0, TAU);
    ctx.stroke();

    // постамент
    const pedH = h * 0.42;
    ctx.fillStyle = '#b9b3a2';
    ctx.beginPath();
    ctx.moveTo(f.x - rx * 0.17, wl - 4);
    ctx.lineTo(f.x + rx * 0.17, wl - 4);
    ctx.lineTo(f.x + rx * 0.12, wl - 4 - pedH);
    ctx.lineTo(f.x - rx * 0.12, wl - 4 - pedH);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(f.x - rx * 0.15, wl - 4 - pedH, rx * 0.06, pedH);

    // средняя чаша
    const midY = wl - 4 - pedH;
    ctx.fillStyle = '#cfc9b8';
    ctx.beginPath();
    ctx.ellipse(f.x, midY, rx * 0.56, rx * 0.13, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(120, 205, 220, 0.85)';
    ctx.beginPath();
    ctx.ellipse(f.x, midY - 2, rx * 0.47, rx * 0.1, 0, 0, TAU);
    ctx.fill();

    // верхняя колонна и чаша
    const upperY = f.top + h * 0.12;
    ctx.fillStyle = '#c4beae';
    ctx.beginPath();
    ctx.moveTo(f.x - rx * 0.09, midY - 2);
    ctx.lineTo(f.x + rx * 0.09, midY - 2);
    ctx.lineTo(f.x + rx * 0.06, upperY);
    ctx.lineTo(f.x - rx * 0.06, upperY);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#d8d2c2';
    ctx.beginPath();
    ctx.ellipse(f.x, upperY, rx * 0.3, rx * 0.08, 0, 0, TAU);
    ctx.fill();

    // струи: падают с верхней чаши в среднюю и с средней в нижнюю
    ctx.strokeStyle = 'rgba(214, 248, 255, 0.75)';
    ctx.lineWidth = 2.2;
    const sway = Math.sin(t * 2.2) * 2.5;
    for (let i = -1; i <= 1; i += 1) {
      const a = i * 0.12;
      ctx.beginPath();
      ctx.moveTo(f.x + Math.sin(a) * rx * 0.28, upperY - 2);
      ctx.quadraticCurveTo(
        f.x + Math.sin(a) * rx * (0.5 + 0.04 * sway),
        midY - h * 0.08,
        f.x + Math.sin(a) * rx * 0.44,
        midY - 2
      );
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(214, 248, 255, 0.6)';
    ctx.lineWidth = 2;
    for (let i = -2; i <= 2; i += 1) {
      const a = i * 0.09;
      ctx.beginPath();
      ctx.moveTo(f.x + Math.sin(a) * rx * 0.5, midY - 2);
      ctx.quadraticCurveTo(
        f.x + Math.sin(a) * rx * 1.02,
        wl - h * 0.12,
        f.x + Math.sin(a) * rx * 0.82,
        wl - 4
      );
      ctx.stroke();
    }

    // центральная струя и брызги
    const jetTop = f.top;
    const jetGrad = ctx.createLinearGradient(f.x, jetTop, f.x, upperY);
    jetGrad.addColorStop(0, 'rgba(240, 254, 255, 0.95)');
    jetGrad.addColorStop(1, 'rgba(150, 220, 235, 0.55)');
    ctx.strokeStyle = jetGrad;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(f.x, upperY - 1);
    ctx.quadraticCurveTo(f.x + sway, (upperY + jetTop) / 2, f.x, jetTop);
    ctx.stroke();

    ctx.fillStyle = 'rgba(235, 252, 255, 0.9)';
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + t * 0.6;
      const rr = rx * (0.16 + 0.2 * ((i * 37) % 10) / 10);
      const px = f.x + Math.cos(a) * rr;
      const py = jetTop + 6 + Math.sin(a * 2 + t * 3) * 10 + ((i * 7) % 18);
      ctx.globalAlpha = 0.5 + 0.4 * Math.sin(t * 3 + i);
      ctx.beginPath();
      ctx.arc(px, py, 1.6 + ((i * 3) % 3), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // лёгкая дымка над чашей
    const mist = ctx.createRadialGradient(f.x, f.top + 40, 4, f.x, f.top + 40, rx * 1.35);
    mist.addColorStop(0, 'rgba(225, 250, 255, 0.28)');
    mist.addColorStop(1, 'rgba(220, 245, 255, 0)');
    ctx.fillStyle = mist;
    ctx.fillRect(f.x - rx * 1.4, f.top - 30, rx * 2.8, h * 0.7);
  }

  drawPalms(ctx, game, scene, t, theme) {
    const spots = [
      { x: scene.playerX - 34, h: 150, lean: 18 },
      { x: scene.shoreX - 4, h: 128, lean: -14 },
    ];
    for (let i = 0; i < spots.length; i++) {
      const p = spots[i];
      const topX = p.x + p.lean;
      const topY = scene.bankY - p.h;
      ctx.strokeStyle = theme.mid || '#4a6a3a';
      ctx.lineWidth = 5 - i;
      ctx.beginPath();
      ctx.moveTo(p.x, scene.bankY + 2);
      ctx.quadraticCurveTo(p.x + p.lean * 0.4, scene.bankY - p.h * 0.6, topX, topY);
      ctx.stroke();
      ctx.strokeStyle = theme.grass || '#4a9a4a';
      ctx.lineWidth = 2.4;
      for (let k = 0; k < 6; k++) {
        const a = Math.PI * (0.15 + k * 0.14) + Math.sin(t * 0.6 + i + k) * 0.04;
        const len = 38 + (k % 2) * 12;
        ctx.beginPath();
        ctx.moveTo(topX, topY);
        ctx.quadraticCurveTo(topX + Math.cos(a) * len * 0.6, topY - 8, topX + Math.cos(a) * len, topY + Math.sin(a) * len * 0.5);
        ctx.stroke();
      }
    }
  }

  /** Мальдивы: дальние бунгало на сваях и линия рифа у горизонта. */
  drawMaldivesBackdrop(ctx, game, scene, t, theme) {
    const W = this.worldW;
    const wl = scene.waterY;

    // Полоса рифа: тёмная бирюза сразу за берегом.
    const reef = ctx.createLinearGradient(0, wl - 30, 0, wl + 4);
    reef.addColorStop(0, 'rgba(8, 96, 112, 0)');
    reef.addColorStop(1, 'rgba(4, 74, 92, 0.5)');
    ctx.fillStyle = reef;
    ctx.fillRect(0, wl - 30, W, 34);

    // Бунгало на сваях вдалеке справа.
    for (let i = 0; i < 3; i++) {
      const x = W * (0.62 + i * 0.11);
      const y = wl - 18 - i * 3;
      ctx.strokeStyle = 'rgba(140, 108, 66, 0.85)';
      ctx.lineWidth = 2;
      for (let k = -1; k <= 1; k += 2) {
        ctx.beginPath();
        ctx.moveTo(x + k * 14, y + 16);
        ctx.lineTo(x + k * 16, wl + 2);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(228, 210, 170, 0.9)';
      ctx.beginPath();
      ctx.moveTo(x - 22, y + 14);
      ctx.lineTo(x + 22, y + 14);
      ctx.lineTo(x + 16, y + 2);
      ctx.lineTo(x - 16, y + 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(120, 88, 52, 0.95)';
      ctx.beginPath();
      ctx.moveTo(x - 26, y + 2);
      ctx.lineTo(x + 26, y + 2);
      ctx.lineTo(x + 8, y - 10);
      ctx.lineTo(x - 10, y - 10);
      ctx.closePath();
      ctx.fill();
    }

    // Одинокая шхуна на горизонте.
    const bx = W * 0.3 + Math.sin(t * 0.08) * 18;
    ctx.strokeStyle = 'rgba(48, 76, 84, 0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx - 22, wl - 4);
    ctx.quadraticCurveTo(bx, wl + 2, bx + 22, wl - 4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bx, wl - 4);
    ctx.lineTo(bx, wl - 34);
    ctx.stroke();
    ctx.fillStyle = 'rgba(240, 228, 196, 0.7)';
    ctx.beginPath();
    ctx.moveTo(bx + 1, wl - 32);
    ctx.lineTo(bx + 16, wl - 12);
    ctx.lineTo(bx + 1, wl - 10);
    ctx.closePath();
    ctx.fill();
  }

  /** Разбитый корабль, сундук под килем, лебёдка и пиратская лодка. */
  drawMaldives(ctx, game, scene, t, theme) {
    const q = game.maldivesQuest;
    const w = game.maldivesWreckPos();
    const wl = scene.waterY;

    // --- корпус разбитого корабля ---
    ctx.save();
    ctx.translate(w.x, w.y + Math.sin(t * 1.1) * 1.4);
    ctx.rotate(w.tilt + Math.sin(t * 0.6) * 0.01);

    // тень на воде
    ctx.fillStyle = 'rgba(4, 40, 50, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 12, 92, 12, 0, 0, TAU);
    ctx.fill();

    // корпус
    const hull = ctx.createLinearGradient(0, -30, 0, 30);
    hull.addColorStop(0, '#6a4a2e');
    hull.addColorStop(0.55, '#4b331e');
    hull.addColorStop(1, '#2c1c10');
    ctx.fillStyle = hull;
    ctx.beginPath();
    ctx.moveTo(-86, -18);
    ctx.quadraticCurveTo(-60, 8, -18, 18);
    ctx.lineTo(70, 16);
    ctx.quadraticCurveTo(96, 2, 88, -22);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(20, 12, 6, 0.7)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // обшивка
    ctx.strokeStyle = 'rgba(180, 142, 96, 0.35)';
    ctx.lineWidth = 1.4;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(-74, -6 + i * 8);
      ctx.quadraticCurveTo(0, 2 + i * 9, 80, -10 + i * 7);
      ctx.stroke();
    }

    // пролом и рёбра
    ctx.fillStyle = 'rgba(10, 16, 18, 0.9)';
    ctx.beginPath();
    ctx.ellipse(-24, 2, 22, 10, 0.16, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(150, 118, 78, 0.8)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const rx = -35 + i * 13;
      ctx.beginPath();
      ctx.moveTo(rx, 12);
      ctx.lineTo(rx + 4, -18 - i * 2);
      ctx.stroke();
    }

    // мачта и рваный парус
    if (!q.wreckTowed || q.wheel) {
      ctx.strokeStyle = '#3c2a18';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(26, -14);
      ctx.lineTo(34, -104);
      ctx.stroke();
      ctx.fillStyle = 'rgba(226, 214, 184, 0.72)';
      ctx.beginPath();
      ctx.moveTo(34, -100);
      ctx.lineTo(86, -72);
      ctx.lineTo(62, -66);
      ctx.lineTo(80, -48);
      ctx.lineTo(36, -30);
      ctx.closePath();
      ctx.fill();
    }

    // обломки второй мачты
    ctx.strokeStyle = '#3c2a18';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-52, -12);
    ctx.lineTo(-72, -58);
    ctx.stroke();

    // штурвал на корме (пока не снят)
    if (!q.wheel) {
      ctx.strokeStyle = '#c9a24a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(-66, -14, 8, 0, TAU);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU;
        ctx.moveTo(-66, -14);
        ctx.lineTo(-66 + Math.cos(a) * 13, -14 + Math.sin(a) * 13);
      }
      ctx.stroke();
    }

    ctx.restore();

    // --- трос лебёдки во время оттаскивания ---
    if (game.tow) {
      const ax = scene.shoreX + 20;
      const ay = wl + 6;
      ctx.strokeStyle = 'rgba(228, 214, 180, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo((ax + w.x) / 2, wl + 18, w.x - 50, w.y + 2);
      ctx.stroke();
    }

    // --- сундук под килем ---
    if (q.wreckTowed) {
      const c = game.maldivesChestPos();
      ctx.save();
      ctx.translate(c.x, c.y + Math.sin(t * 2.1) * 1.2);
      if (!q.chestOpen) {
        // блик на воде
        ctx.fillStyle = 'rgba(255, 232, 168, 0.18)';
        ctx.beginPath();
        ctx.ellipse(0, 6, 34, 6, 0, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = q.chestOpen ? '#4a3018' : '#6a3f1e';
      ctx.beginPath();
      ctx.moveTo(-28, -2);
      ctx.lineTo(28, -2);
      ctx.lineTo(24, 18);
      ctx.lineTo(-24, 18);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = q.chestOpen ? '#3a2612' : '#7a4a24';
      ctx.beginPath();
      if (q.chestOpen) {
        ctx.moveTo(-28, -2);
        ctx.lineTo(28, -2);
        ctx.lineTo(20, -16 + Math.sin(t * 3) * 1.5);
        ctx.lineTo(-20, -16 + Math.sin(t * 3) * 1.5);
      } else {
        ctx.moveTo(-28, -2);
        ctx.quadraticCurveTo(0, -22, 28, -2);
        ctx.closePath();
      }
      ctx.fill();
      ctx.strokeStyle = '#e2b04a';
      ctx.lineWidth = 2;
      ctx.strokeRect(-6, 2, 12, 10);
      if (q.chestOpen) {
        ctx.fillStyle = 'rgba(255, 214, 90, 0.9)';
        for (let i = 0; i < 5; i++) {
          const sx2 = -14 + i * 7;
          const sy2 = -8 - Math.sin(t * 2 + i) * 3;
          ctx.beginPath();
          ctx.arc(sx2, sy2, 2.4, 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // --- пиратская лодка ---
    const p = game.pirates;
    if (p && p.active) {
      const px = game.pirateBoatX();
      const py = wl + Math.sin(t * 2.4) * 1.6;
      ctx.save();
      ctx.translate(px, py);

      // след на воде
      ctx.strokeStyle = 'rgba(220, 245, 245, 0.4)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(30, 4);
      ctx.lineTo(70, 7);
      ctx.stroke();

      // корпус
      ctx.fillStyle = '#2c2420';
      ctx.beginPath();
      ctx.moveTo(-44, -8);
      ctx.lineTo(44, -8);
      ctx.quadraticCurveTo(28, 12, 0, 14);
      ctx.quadraticCurveTo(-28, 12, -44, -8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#8a6a3a';
      ctx.fillRect(-38, -8, 76, 3);

      // чёрный парус
      ctx.strokeStyle = '#4a3420';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(0, -86);
      ctx.stroke();
      ctx.fillStyle = 'rgba(28, 24, 30, 0.94)';
      ctx.beginPath();
      ctx.moveTo(2, -82);
      ctx.quadraticCurveTo(32 + Math.sin(t * 2) * 3, -54, 4, -22);
      ctx.closePath();
      ctx.fill();

      // череп на парусе
      ctx.fillStyle = 'rgba(240, 232, 214, 0.9)';
      ctx.beginPath();
      ctx.arc(16, -54, 6, 0, TAU);
      ctx.fill();
      ctx.fillRect(12, -50, 8, 4);
      ctx.fillStyle = '#1c181e';
      ctx.beginPath();
      ctx.arc(14, -55, 1.4, 0, TAU);
      ctx.arc(18, -55, 1.4, 0, TAU);
      ctx.fill();

      // пираты
      const pirates = [
        { x: -16, y: -18, ph: 0 },
        { x: 18, y: -16, ph: 2.1 },
      ];
      for (const man of pirates) {
        const bob = Math.sin(t * 3 + man.ph) * 1.2;
        ctx.fillStyle = '#d9a878';
        ctx.beginPath();
        ctx.arc(man.x, man.y - 20 + bob, 5, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#8a2a24';
        ctx.beginPath();
        ctx.moveTo(man.x - 6, man.y - 14 + bob);
        ctx.lineTo(man.x + 6, man.y - 14 + bob);
        ctx.lineTo(man.x + 5, man.y - 2 + bob);
        ctx.lineTo(man.x - 5, man.y - 2 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#1c181e';
        ctx.beginPath();
        ctx.ellipse(man.x, man.y - 25 + bob, 8, 3, 0, 0, TAU);
        ctx.fill();
      }

      ctx.restore();

      // бутылки в полёте
      for (const b of p.bottles) {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.rot);
        ctx.fillStyle = '#7ac8a8';
        roundRect(ctx, -4, -9, 8, 15, 3);
        ctx.fill();
        ctx.fillStyle = 'rgba(240, 232, 200, 0.9)';
        ctx.fillRect(-2, -13, 4, 5);
        ctx.restore();
      }
    }

    // --- якорь «Чёрной жемчужины» ждёт в мангровых корнях справа ---
    if (game.mangroveAnchorPending) {
      const ax = scene.worldW * 0.94;
      // Метка чуть ниже воды у корней: выше её перекрывает панель жары.
      const ay = wl + 60;
      // Подпись слева от якоря, чтобы не уходить за край карты.
      const labelRight = Math.max(96, ax - 14);
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.4);
      ctx.save();
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(6, 40, 46, 0.72)';
      roundRect(ctx, labelRight - 124, ay - 26, 124, 20, 10);
      ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillText('ЯКОРЬ В КОРНЯХ', labelRight - 8, ay - 12);
      ctx.strokeStyle = `rgba(255, 224, 138, ${0.45 + pulse * 0.4})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ax, ay + 16, 12 + pulse * 3, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = `rgba(255, 224, 138, ${0.3 + pulse * 0.3})`;
      ctx.beginPath();
      ctx.arc(ax, ay + 16, 3.5, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // --- сундук Барбоссы: метка на воде, пока сундук не поднят со дна ---
    if (q && q.piratesWon && !q.barbossa) {
      const cx = scene.shoreX + scene.waterW * 0.66;
      const cy = wl - 8;
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.4);
      ctx.save();
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(6, 40, 46, 0.72)';
      roundRect(ctx, cx - 78, cy - 46, 156, 20, 10);
      ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillText('СУНДУК БАРБОССЫ', cx, cy - 32);
      ctx.strokeStyle = `rgba(255, 224, 138, ${0.45 + pulse * 0.4})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 14 + pulse * 4, 0, TAU);
      ctx.stroke();
      // Пунктир вниз — к месту сундука на дне.
      ctx.strokeStyle = `rgba(255, 224, 138, ${0.25 + pulse * 0.25})`;
      ctx.setLineDash([5, 7]);
      ctx.beginPath();
      ctx.moveTo(cx, cy + 18);
      ctx.lineTo(cx, scene.bedY - 30);
      ctx.stroke();
      ctx.restore();
    }
  }

  /** Пляж Занзибара: пирс, крабы, пиратские лодки и взрывы. */
  // =========================================================================
  //  Мирский замок: стены залов, зеркала, Чёрная дама и замок на воротах
  // =========================================================================

  drawMirBackdrop(ctx, game, scene, t, theme) {
    const m = game.mir;
    if (!m) return;
    const W = this.worldW;
    const wl = scene.waterY;
    const room = m.room;

    if (room === 0) {
      this.drawMirCastle(ctx, W, wl, m, t);
      return;
    }

    // Внутренние залы: каменные стены вместо неба.
    const palettes = {
      1: ['#232f3a', '#141d26', '#0b1118'],
      2: ['#243746', '#152630', '#0b161e'],
      3: ['#221c2c', '#15111e', '#0a0812'],
    };
    const pal = palettes[room] || palettes[1];
    const g = ctx.createLinearGradient(0, -40, 0, wl);
    g.addColorStop(0, pal[0]);
    g.addColorStop(0.6, pal[1]);
    g.addColorStop(1, pal[2]);
    ctx.fillStyle = g;
    ctx.fillRect(-40, -60, W + 80, wl + 70);

    // Кладка: горизонтальные швы и вертикальные стыки.
    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1.4;
    const bh = 46;
    let row = 0;
    for (let y = wl - 8; y > -24; y -= bh) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
      const off = row % 2 ? 46 : 0;
      for (let x = off; x < W; x += 92) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y - bh);
        ctx.stroke();
      }
      row += 1;
    }

    if (room === 1) {
      // Оружейная: затопленный лабиринт. Два хода: верхний сухой и нижний с завалами.
      const floorY = wl - 84;
      for (let i = 0; i < 5; i++) {
        const ax = W * (0.1 + i * 0.2);
        ctx.fillStyle = 'rgba(4, 8, 12, 0.55)';
        ctx.beginPath();
        ctx.moveTo(ax - 44, wl);
        ctx.lineTo(ax - 44, floorY - 104);
        ctx.quadraticCurveTo(ax, floorY - 168, ax + 44, floorY - 104);
        ctx.lineTo(ax + 44, wl);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(190, 170, 130, 0.22)';
        ctx.lineWidth = 4;
        ctx.stroke();
      }
      // Верхняя галерея: каменный пол и перила.
      ctx.fillStyle = '#3c4a56';
      ctx.fillRect(0, floorY, W, 12);
      ctx.fillStyle = '#556572';
      ctx.fillRect(0, floorY, W, 4);
      ctx.strokeStyle = 'rgba(210, 190, 150, 0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, floorY - 34);
      ctx.lineTo(W, floorY - 34);
      ctx.stroke();
      for (let x = 24; x < W; x += 46) {
        ctx.beginPath();
        ctx.moveTo(x, floorY - 34);
        ctx.lineTo(x, floorY);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255, 226, 168, 0.8)';
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ВЕРХНИЙ ХОД', W * 0.16, floorY - 46);
      ctx.fillStyle = 'rgba(160, 220, 245, 0.85)';
      ctx.fillText('НИЖНИЙ ХОД', W * 0.16, wl - 14);
      for (const fx of [0.08, 0.42, 0.92]) this.drawMirTorch(ctx, W * fx, floorY - 118, t);
    } else if (room === 2) {
      // Зеркальный зал: высокие окна и рамы-зеркала на стенах.
      for (const fx of [0.12, 0.86]) {
        const x = W * fx;
        const top = wl - 300;
        const gg = ctx.createLinearGradient(0, top, 0, wl - 70);
        gg.addColorStop(0, 'rgba(170, 220, 255, 0.5)');
        gg.addColorStop(1, 'rgba(90, 140, 190, 0.15)');
        ctx.fillStyle = gg;
        roundRect(ctx, x - 36, top, 72, 230, 30);
        ctx.fill();
        ctx.strokeStyle = 'rgba(10, 18, 26, 0.8)';
        ctx.lineWidth = 6;
        roundRect(ctx, x - 36, top, 72, 230, 30);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x, top + 4);
        ctx.lineTo(x, top + 226);
        ctx.moveTo(x - 34, top + 80);
        ctx.lineTo(x + 34, top + 80);
        ctx.stroke();
      }
      for (const fx of [0.3, 0.62]) {
        const x = W * fx;
        ctx.fillStyle = '#3d4c5a';
        roundRect(ctx, x - 34, wl - 320, 68, 150, 30);
        ctx.fill();
        ctx.fillStyle = 'rgba(150, 200, 235, 0.28)';
        roundRect(ctx, x - 26, wl - 312, 52, 134, 24);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath();
        ctx.moveTo(x - 18, wl - 300);
        ctx.lineTo(x + 6, wl - 300);
        ctx.lineTo(x - 18, wl - 210);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(150, 210, 255, 0.07)';
      ctx.beginPath();
      ctx.moveTo(W * 0.02, wl);
      ctx.lineTo(W * 0.24, wl);
      ctx.lineTo(W * 0.34, wl - 250);
      ctx.lineTo(W * 0.12, wl - 250);
      ctx.closePath();
      ctx.fill();
    } else if (room === 3) {
      // Спальня Чёрной дамы: окно с луной, занавеси и тайник в стене.
      const wx = game.mirWindowX();
      const top = wl - 320;
      const gg = ctx.createLinearGradient(0, top, 0, wl - 110);
      gg.addColorStop(0, '#3a5a84');
      gg.addColorStop(1, '#7fa8c8');
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.moveTo(wx - 46, wl - 110);
      ctx.lineTo(wx - 46, top + 60);
      ctx.quadraticCurveTo(wx, top - 30, wx + 46, top + 60);
      ctx.lineTo(wx + 46, wl - 110);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 246, 214, 0.9)';
      ctx.beginPath();
      ctx.arc(wx + 18, top + 26, 16, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#2a2030';
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(wx, top - 6);
      ctx.lineTo(wx, wl - 110);
      ctx.moveTo(wx - 46, top + 96);
      ctx.lineTo(wx + 46, top + 96);
      ctx.stroke();
      for (const side of [-1, 1]) {
        ctx.fillStyle = 'rgba(74, 30, 54, 0.85)';
        ctx.beginPath();
        ctx.moveTo(wx + side * 58, top + 24);
        ctx.quadraticCurveTo(wx + side * 96, (top + wl) / 2, wx + side * 70, wl - 96);
        ctx.lineTo(wx + side * 46, wl - 96);
        ctx.quadraticCurveTo(wx + side * 64, (top + wl) / 2, wx + side * 40, top + 24);
        ctx.closePath();
        ctx.fill();
      }
      // Тайник в стене: закрыт, пока не открыт Ларец Радзивилла.
      const nx = W * 0.2;
      const ny = wl - 150;
      ctx.fillStyle = 'rgba(6, 4, 10, 0.85)';
      roundRect(ctx, nx - 54, ny - 46, 108, 104, 12);
      ctx.fill();
      ctx.strokeStyle = m.radziwill ? 'rgba(255, 210, 120, 0.85)' : 'rgba(120, 110, 100, 0.35)';
      ctx.lineWidth = 4;
      roundRect(ctx, nx - 54, ny - 46, 108, 104, 12);
      ctx.stroke();
      if (m.radziwill) {
        const glow = ctx.createRadialGradient(nx, ny - 6, 4, nx, ny - 6, 70);
        glow.addColorStop(0, 'rgba(255, 208, 100, 0.55)');
        glow.addColorStop(1, 'rgba(255, 190, 80, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(nx, ny - 6, 70, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#8a5a2c';
        roundRect(ctx, nx - 28, ny - 8, 56, 36, 6);
        ctx.fill();
        ctx.fillStyle = '#c88a3a';
        ctx.beginPath();
        ctx.moveTo(nx - 28, ny - 8);
        ctx.quadraticCurveTo(nx, ny - 54, nx + 28, ny - 8);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffd257';
        ctx.fillRect(nx - 4, ny - 8, 8, 10);
      }
      this.drawMirTorch(ctx, W * 0.52, wl - 250, t, true);
    }
  }

  drawMirCastle(ctx, W, wl, m, t = 0) {
    const base = wl - 2;
    const wallTop = wl - 132;
    const stone = '#33465a';
    const stoneDark = '#22313f';
    const stoneLight = '#4a6478';

    const tower = (x, w, h, roofH) => {
      const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
      g.addColorStop(0, stoneDark);
      g.addColorStop(0.45, stoneLight);
      g.addColorStop(1, stoneDark);
      ctx.fillStyle = g;
      ctx.fillRect(x - w / 2, base - h, w, h);
      ctx.fillStyle = stone;
      for (let i = 0; i < 4; i++) {
        ctx.fillRect(x - w / 2 + (i * w) / 4 + 3, base - h - 8, w / 8, 8);
      }
      ctx.fillStyle = '#5a3a30';
      ctx.beginPath();
      ctx.moveTo(x - w / 2 - 6, base - h);
      ctx.lineTo(x, base - h - roofH);
      ctx.lineTo(x + w / 2 + 6, base - h);
      ctx.closePath();
      ctx.fill();
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 2; c++) {
          const wx = x - w * 0.24 + c * w * 0.3;
          const wy = base - h + 36 + r * 46;
          if (wy > base - 24) continue;
          ctx.fillStyle =
            (r + c + Math.round(x)) % 3 !== 0
              ? 'rgba(255, 200, 110, 0.85)'
              : 'rgba(10, 18, 26, 0.85)';
          roundRect(ctx, wx, wy, w * 0.18, 20, 4);
          ctx.fill();
        }
      }
    };

    // Стена замка: сверху зубчатая дорожка, по ней гуляет игрок.
    const x0 = 18;
    const x1 = W - 18;
    const wallG = ctx.createLinearGradient(0, wallTop, 0, base);
    wallG.addColorStop(0, stoneLight);
    wallG.addColorStop(0.3, stone);
    wallG.addColorStop(1, stoneDark);
    ctx.fillStyle = wallG;
    ctx.fillRect(x0, wallTop, x1 - x0, base - wallTop);
    ctx.strokeStyle = 'rgba(8, 14, 20, 0.26)';
    ctx.lineWidth = 1.4;
    for (let y = wallTop + 24; y < base; y += 28) {
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(x1, y);
      ctx.stroke();
    }
    // Зубцы по краю дорожки.
    ctx.fillStyle = stone;
    for (let x = x0 + 10; x < x1 - 10; x += 34) {
      ctx.fillRect(x, wallTop - 10, 18, 10);
    }
    // Башни по краям стены.
    tower(W * 0.17, 104, 258, 96);
    tower(W * 0.83, 110, 268, 104);

    // Ворота посередине стены.
    const gx = W * 0.5;
    ctx.fillStyle = '#182432';
    ctx.beginPath();
    ctx.moveTo(gx - 52, base);
    ctx.lineTo(gx - 52, base - 84);
    ctx.quadraticCurveTo(gx, base - 136, gx + 52, base - 84);
    ctx.lineTo(gx + 52, base);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(200, 180, 140, 0.45)';
    ctx.lineWidth = 5;
    ctx.stroke();
    if (m.lockDone) {
      // Ворота открыты: тёплый свет изнутри.
      const glow = ctx.createLinearGradient(0, base - 118, 0, base);
      glow.addColorStop(0, 'rgba(255, 205, 110, 0.62)');
      glow.addColorStop(1, 'rgba(255, 180, 80, 0.1)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.moveTo(gx - 38, base);
      ctx.lineTo(gx - 38, base - 82);
      ctx.quadraticCurveTo(gx, base - 124, gx + 38, base - 82);
      ctx.lineTo(gx + 38, base);
      ctx.closePath();
      ctx.fill();
    } else {
      // Закрытые ворота: створки, цепь и мигающий кованый замок.
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(gx - 46, base);
      ctx.lineTo(gx - 46, base - 82);
      ctx.quadraticCurveTo(gx, base - 128, gx + 46, base - 82);
      ctx.lineTo(gx + 46, base);
      ctx.closePath();
      ctx.clip();
      ctx.fillStyle = '#3a2a1a';
      ctx.fillRect(gx - 52, base - 132, 104, 134);
      ctx.strokeStyle = 'rgba(20, 12, 6, 0.8)';
      ctx.lineWidth = 2;
      for (let i = -30; i <= 30; i += 15) {
        ctx.beginPath();
        ctx.moveTo(gx + i, base - 128);
        ctx.lineTo(gx + i, base - 4);
        ctx.stroke();
      }
      ctx.restore();
      const gy = base - 70;
      const pulse = 0.5 + 0.5 * Math.sin(t * 6);
      if (!m.lock.running) {
        const glow = ctx.createRadialGradient(gx, gy, 4, gx, gy, 84 + pulse * 26);
        glow.addColorStop(0, `rgba(255, 214, 110, ${0.42 + pulse * 0.34})`);
        glow.addColorStop(1, 'rgba(255, 190, 80, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(gx, gy, 112, 0, TAU);
        ctx.fill();
      }
      ctx.strokeStyle = '#7f8a94';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(gx - 52, base - 64);
      ctx.quadraticCurveTo(gx - 20, base - 96, gx, base - 66);
      ctx.quadraticCurveTo(gx + 20, base - 96, gx + 52, base - 64);
      ctx.stroke();
      const sc = 1 + pulse * 0.14;
      ctx.save();
      ctx.translate(gx, gy);
      ctx.scale(sc, sc);
      ctx.fillStyle = m.lock.running ? '#ffe08a' : '#ffd257';
      roundRect(ctx, -18, -10, 36, 32, 9);
      ctx.fill();
      ctx.strokeStyle = '#6a4a1a';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, -10, 12, Math.PI, 0);
      ctx.stroke();
      ctx.fillStyle = '#4a3410';
      ctx.beginPath();
      ctx.arc(0, 5, 4.2, 0, TAU);
      ctx.fill();
      ctx.fillRect(-1.8, 5, 3.6, 10);
      ctx.restore();
      ctx.fillStyle = '#ffe2a8';
      ctx.font = '800 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.globalAlpha = 0.6 + pulse * 0.4;
      ctx.fillText('ТАПНИ ПО ЗАМКУ', gx, base - 152);
      ctx.globalAlpha = 1;
    }
  }

  drawMirTorch(ctx, x, y, t, candle = false) {
    const flick = 0.7 + 0.3 * Math.sin(t * 9 + x * 0.01);
    const glow = ctx.createRadialGradient(x, y, 2, x, y, 64 * flick);
    glow.addColorStop(0, 'rgba(255, 200, 110, 0.35)');
    glow.addColorStop(1, 'rgba(255, 170, 80, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 64 * flick, 0, TAU);
    ctx.fill();
    if (candle) {
      ctx.fillStyle = '#e8dcc0';
      ctx.fillRect(x - 4, y - 4, 8, 26);
      ctx.fillStyle = '#2a2030';
      ctx.fillRect(x - 12, y + 22, 24, 4);
    } else {
      ctx.fillStyle = '#3a2a18';
      ctx.fillRect(x - 3, y + 4, 6, 26);
      ctx.beginPath();
      ctx.moveTo(x - 10, y + 4);
      ctx.lineTo(x + 10, y + 4);
      ctx.lineTo(x + 6, y - 6);
      ctx.lineTo(x - 6, y - 6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#ffd27a';
    ctx.beginPath();
    ctx.ellipse(x, y - 12, 5 * flick, 10 * flick, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff0c0';
    ctx.beginPath();
    ctx.ellipse(x, y - 10, 2.4 * flick, 5 * flick, 0, 0, TAU);
    ctx.fill();
  }

  drawMirUnderwater(ctx, game, scene, t) {
    const m = game.mir;
    if (!m) return;
    // Каменные плиты дна.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
    for (let x = 0; x < this.worldW; x += 120) {
      ctx.fillRect(x, scene.bedY - 8, 2, 16);
    }
    if (m.room === 0) {
      // Кирпичные колодцы у стены замка: ствол от поверхности до дна, на дне — клады.
      const top = scene.waterY - 2;
      const bot = scene.bedY + 4;
      const half = 33;
      const bw = 11;
      const bh = 14;
      m.wells.forEach((w, i) => {
        const x = scene.shoreX + w.frac * scene.waterW;
        // Тёмная вода внутри ствола.
        const inner = ctx.createLinearGradient(0, top, 0, bot);
        inner.addColorStop(0, 'rgba(6, 18, 28, 0.94)');
        inner.addColorStop(0.55, 'rgba(14, 36, 52, 0.86)');
        inner.addColorStop(1, 'rgba(4, 12, 20, 0.95)');
        ctx.fillStyle = inner;
        ctx.fillRect(x - half, top, half * 2, bot - top);
        // Кирпичные стенки ствола (слева и справа).
        for (const side of [-1, 1]) {
          const bx = side < 0 ? x - half - bw : x + half;
          ctx.fillStyle = side < 0 ? '#8f4d38' : '#6e392a';
          ctx.fillRect(bx, top, bw, bot - top);
          ctx.strokeStyle = 'rgba(28, 12, 8, 0.6)';
          ctx.lineWidth = 1.2;
          let row = 0;
          for (let yy = top; yy < bot; yy += bh) {
            ctx.beginPath();
            ctx.moveTo(bx, yy);
            ctx.lineTo(bx + bw, yy);
            ctx.stroke();
            const off = row % 2 ? bw * 0.5 : 0;
            ctx.beginPath();
            ctx.moveTo(bx + off, yy);
            ctx.lineTo(bx + off, Math.min(bot, yy + bh));
            ctx.stroke();
            row += 1;
          }
        }
        // Кирпичное дно колодца.
        ctx.fillStyle = '#59301f';
        ctx.fillRect(x - half - bw, bot - 12, (half + bw) * 2, 16);
        ctx.fillStyle = 'rgba(255, 214, 140, 0.22)';
        ctx.fillRect(x - half - bw + 2, bot - 12, (half + bw) * 2 - 4, 3);
        // Клад на дне виден, пока не поднят. Достать его можно только магнитом в колодце.
        if (!w.open) {
          const n = w.loot.length;
          w.loot.forEach((id, k) => {
            const uid = `w${i}-${k}`;
            if (w.taken.includes(uid)) return;
            const lx = x + (k - (n - 1) / 2) * 21;
            this.drawMirWellLoot(ctx, lx, bot - 27, id, t + k * 0.7);
          });
        }
        // Сильное течение в открытом колодце: струи и стрелка.
        if (w.open) {
          ctx.save();
          ctx.strokeStyle = 'rgba(190, 235, 255, 0.26)';
          ctx.lineWidth = 2.4;
          for (let k = 0; k < 5; k++) {
            const off = Math.sin(t * 3.2 + k * 1.7 + i) * 14;
            ctx.beginPath();
            ctx.moveTo(x - 16 + off, top + 20 + k * 18);
            ctx.lineTo(x + 16 + off, top + 36 + k * 18);
            ctx.stroke();
          }
          const ay = scene.bedY - 40;
          const k = (Math.sin(t * 4 + i) + 1) / 2;
          ctx.strokeStyle = 'rgba(210, 240, 255, 0.55)';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(x - 34 + k * 12, ay);
          ctx.lineTo(x + 6 + k * 12, ay);
          ctx.moveTo(x - 2 + k * 12, ay - 7);
          ctx.lineTo(x + 6 + k * 12, ay);
          ctx.lineTo(x - 2 + k * 12, ay + 7);
          ctx.stroke();
          ctx.fillStyle = 'rgba(200, 235, 255, 0.6)';
          ctx.font = '700 11px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('ТЕЧЕНИЕ', x, ay - 18);
          ctx.restore();
        }
      });
    } else if (m.room === 1 && m.labRoute === 1) {
      // Подводный лабиринт Оружейной: белые стены и коридоры.
      this.drawMirMaze(ctx, game, scene, t);
    }
  }

  /** Верхний ход Оружейной: рыцарь с мечом и летучие мыши. */
  drawMirUpper(ctx, game, scene, t) {
    const m = game.mir;
    if (!m || m.labRoute !== 0) return;
    const floorY = scene.waterY - 84;
    const k = m.knight;
    if (k && k.alive) {
      const kx = game.mirKnightX();
      const face = k.dir >= 0 ? 1 : -1;
      const swing = Math.sin(k.swing || t * 5);
      ctx.save();
      ctx.translate(kx, floorY);
      ctx.scale(face, 1);
      // Ноги.
      ctx.fillStyle = '#6f7c88';
      ctx.fillRect(-12, -42, 9, 42);
      ctx.fillRect(4, -42, 9, 42);
      // Доспех.
      const g = ctx.createLinearGradient(-20, 0, 20, 0);
      g.addColorStop(0, '#8e9aa6');
      g.addColorStop(0.5, '#d7dee4');
      g.addColorStop(1, '#7c8894');
      ctx.fillStyle = g;
      roundRect(ctx, -20, -86, 40, 48, 10);
      ctx.fill();
      ctx.strokeStyle = '#4a5662';
      ctx.lineWidth = 2;
      roundRect(ctx, -20, -86, 40, 48, 10);
      ctx.stroke();
      // Шлем.
      ctx.fillStyle = '#b9c4cd';
      ctx.beginPath();
      ctx.arc(0, -100, 14, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#2a343e';
      ctx.fillRect(-10, -104, 20, 5);
      // Меч: машет по дуге.
      ctx.save();
      ctx.translate(18, -70);
      ctx.rotate(-0.9 + swing * 0.85);
      ctx.fillStyle = '#e8eef2';
      ctx.fillRect(-3, -64, 6, 64);
      ctx.fillStyle = '#c88a3a';
      ctx.fillRect(-10, 0, 20, 6);
      ctx.fillStyle = '#6a4a24';
      ctx.fillRect(-3, 4, 6, 14);
      ctx.restore();
      // Щит.
      ctx.fillStyle = '#8a3a3a';
      roundRect(ctx, -32, -74, 16, 30, 6);
      ctx.fill();
      ctx.restore();
      const pulse = 0.5 + 0.5 * Math.sin(t * 6);
      ctx.globalAlpha = 0.55 + pulse * 0.45;
      ctx.fillStyle = '#ffe2a8';
      ctx.font = '800 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('РЫЦАРЬ · ТАПНИ ИЛИ БЕЙ МАГНИТОМ', kx, floorY - 136 - pulse * 3);
      ctx.globalAlpha = 1;
    }
    // Летучие мыши.
    for (const b of m.bats || []) {
      const flap = Math.sin(b.t * 16 + b.phase) * 0.6;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.fillStyle = 'rgba(34, 28, 48, 0.95)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-18, -12 - flap * 10, -30, 2 + flap * 8);
      ctx.quadraticCurveTo(-16, 0, -4, 6);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(18, -12 - flap * 10, 30, 2 + flap * 8);
      ctx.quadraticCurveTo(16, 0, 4, 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#241c30';
      ctx.beginPath();
      ctx.ellipse(0, 0, 8, 10, 0, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-6, -8);
      ctx.lineTo(-8, -16);
      ctx.lineTo(-1, -10);
      ctx.moveTo(6, -8);
      ctx.lineTo(8, -16);
      ctx.lineTo(1, -10);
      ctx.fill();
      ctx.fillStyle = '#ff6a5a';
      ctx.beginPath();
      ctx.arc(-3, -1, 1.6, 0, TAU);
      ctx.arc(3, -1, 1.6, 0, TAU);
      ctx.fill();
      ctx.restore();
      const pulse = 0.5 + 0.5 * Math.sin(t * 7 + b.phase);
      ctx.globalAlpha = 0.5 + pulse * 0.5;
      ctx.fillStyle = '#ffd8a8';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ТАПНИ', b.x, b.y - 22);
      ctx.globalAlpha = 1;
    }
  }

  /** Мост в Спальне: длинный дощатый настил, по нему герой ходит сам. */
  drawMirBridge3(ctx, game, scene, t) {
    const m = game.mir;
    const r = game.mirBridge3Rect();
    const on = m.bridge3 && m.bridge3.on;
    const wl = scene.waterY;
    // Тень на воде.
    ctx.fillStyle = 'rgba(4, 10, 16, 0.3)';
    ctx.beginPath();
    ctx.ellipse(r.cx, wl + 18, r.w * 0.5, 9, 0, 0, TAU);
    ctx.fill();
    // Настил.
    ctx.fillStyle = on ? '#8a5c30' : '#7a4f28';
    roundRect(ctx, r.x, r.y, r.w, r.h, 6);
    ctx.fill();
    ctx.strokeStyle = '#3c2612';
    ctx.lineWidth = 2;
    roundRect(ctx, r.x, r.y, r.w, r.h, 6);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(40, 24, 10, 0.45)';
    ctx.lineWidth = 1.5;
    for (let x = r.x + 14; x < r.x + r.w; x += 18) {
      ctx.beginPath();
      ctx.moveTo(x, r.y + 3);
      ctx.lineTo(x, r.y + r.h - 3);
      ctx.stroke();
    }
    // Столбики и верёвка вдоль перил.
    const posts = 5;
    for (let i = 0; i < posts; i++) {
      const px = r.x + 8 + (r.w - 16) * (i / (posts - 1));
      ctx.fillStyle = '#5a3a1c';
      ctx.fillRect(px - 3, r.y - 16, 6, 20);
      ctx.fillStyle = '#c88a3a';
      ctx.beginPath();
      ctx.arc(px, r.y - 18, 4, 0, TAU);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(230, 200, 140, 0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < posts - 1; i++) {
      const x0 = r.x + 8 + (r.w - 16) * (i / (posts - 1));
      const x1 = r.x + 8 + (r.w - 16) * ((i + 1) / (posts - 1));
      ctx.moveTo(x0, r.y - 16);
      ctx.quadraticCurveTo((x0 + x1) / 2, r.y - 22 + Math.sin(t * 3 + i) * 2, x1, r.y - 16);
    }
    ctx.stroke();
    const pulse = 0.5 + 0.5 * Math.sin(t * 5);
    ctx.globalAlpha = 0.65 + pulse * 0.35;
    ctx.fillStyle = on ? '#ffe2a8' : '#fff3d6';
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(on ? 'МОСТ · ◀ ▶ ИДТИ ПО МОСТУ' : 'МОСТ · ТАПНИ ИЛИ ЖМИ ▶', r.cx, r.y + 58);
    ctx.globalAlpha = 1;
  }

  /** Падающие в Спальне мечи и ножи. */
  drawMirBlades(ctx, game, scene, t) {
    const m = game.mir;
    for (const b of m.blades || []) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot);
      if (b.kind === 'sword') {
        ctx.fillStyle = '#dfe8ee';
        ctx.beginPath();
        ctx.moveTo(0, -46);
        ctx.lineTo(6, -32);
        ctx.lineTo(4, 14);
        ctx.lineTo(-4, 14);
        ctx.lineTo(-6, -32);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#c88a3a';
        ctx.fillRect(-12, 14, 24, 5);
        ctx.fillStyle = '#6a4a24';
        ctx.fillRect(-3, 19, 6, 14);
      } else {
        ctx.fillStyle = '#e4edf2';
        ctx.beginPath();
        ctx.moveTo(0, -26);
        ctx.lineTo(7, 0);
        ctx.lineTo(0, 8);
        ctx.lineTo(-7, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#5a3a1c';
        ctx.fillRect(-4, 8, 8, 12);
        ctx.fillStyle = '#c88a3a';
        ctx.fillRect(-6, 6, 12, 4);
      }
      ctx.restore();
      // Метка на воде: сюда упадёт.
      const pulse = 0.5 + 0.5 * Math.sin(t * 9);
      ctx.globalAlpha = 0.35 + pulse * 0.3;
      ctx.strokeStyle = '#ff9b7a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(b.x - 14, scene.waterY + 4);
      ctx.lineTo(b.x + 14, scene.waterY + 4);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  /** Лабиринт внизу Оружейной: каменные стены и проходы. */
  drawMirMaze(ctx, game, scene, t) {
    const wl = scene.waterY;
    const bed = scene.bedY;
    const W = this.worldW;
    // Пол-коридор лабиринта.
    ctx.fillStyle = 'rgba(214, 226, 234, 0.1)';
    ctx.fillRect(0, bed - 46, W, 46);
    const wall = (x, y, w, h) => {
      ctx.fillStyle = 'rgba(6, 14, 22, 0.35)';
      ctx.fillRect(x + 4, y + 5, w, h);
      ctx.fillStyle = '#d8e2e8';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.fillRect(x, y, w, 3);
      ctx.fillStyle = 'rgba(86, 106, 120, 0.4)';
      ctx.fillRect(x, y + h - 3, w, 3);
      ctx.strokeStyle = 'rgba(70, 90, 104, 0.32)';
      ctx.lineWidth = 1.2;
      for (let yy = y; yy < y + h; yy += 24) {
        ctx.beginPath();
        ctx.moveTo(x, yy);
        ctx.lineTo(x + w, yy);
        ctx.stroke();
      }
    };
    // Подводный лабиринт на всю глубину: пять рядов белых стен с проходами
    // и перемычки между ними. Герой идёт по нижнему коридору у дна.
    const depth = bed - wl;
    const rowY = [0.13, 0.3, 0.47, 0.64, 0.81].map((k) => wl + depth * k);
    const rowSegs = [
      [[0.02, 0.22], [0.32, 0.5], [0.6, 0.78], [0.86, 0.99]],
      [[0.0, 0.1], [0.2, 0.4], [0.5, 0.68], [0.78, 1.0]],
      [[0.04, 0.28], [0.38, 0.56], [0.64, 0.82]],
      [[0.0, 0.14], [0.24, 0.44], [0.54, 0.72], [0.8, 1.0]],
      [[0.06, 0.3], [0.4, 0.58], [0.66, 0.88]],
    ];
    const wallH = 16;
    rowY.forEach((ry, r) => {
      for (const [a, b] of rowSegs[r]) wall(a * W, ry, (b - a) * W, wallH);
    });
    // Перемычки между рядами — получаются коридоры лабиринта.
    const links = [
      [0.26, 0],
      [0.44, 1],
      [0.6, 2],
      [0.34, 3],
      [0.76, 3],
      [0.12, 2],
      [0.9, 1],
    ];
    for (const [f, r] of links) {
      wall(f * W - 8, rowY[r] + wallH, 16, rowY[r + 1] - rowY[r] - wallH);
    }
    // Борт бассейна сверху и пол внизу.
    wall(0, wl + 6, W, 10);
    wall(0, bed - 18, W, 20);
    // Подсказка у дна: лабиринт проходят в маске.
    ctx.fillStyle = 'rgba(190, 235, 255, 0.8)';
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ПОДВОДНЫЙ ЛАБИРИНТ · ИДИ ◀ ▶', W * 0.5, wl + 34);
  }

  /** Значок клада на дне колодца: монета, ключ или ложка. */
  drawMirWellLoot(ctx, x, y, id, t) {
    const tw = 0.75 + 0.25 * Math.sin(t * 3.2);
    ctx.save();
    ctx.globalAlpha = tw;
    if (id.includes('key')) {
      ctx.strokeStyle = '#e8c060';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x - 5, y, 4.5, 0, TAU);
      ctx.moveTo(x - 1, y);
      ctx.lineTo(x + 9, y);
      ctx.moveTo(x + 9, y);
      ctx.lineTo(x + 9, y + 5);
      ctx.moveTo(x + 5, y);
      ctx.lineTo(x + 5, y + 4);
      ctx.stroke();
    } else if (id.includes('spoon')) {
      ctx.fillStyle = '#cfd6dc';
      ctx.beginPath();
      ctx.ellipse(x - 4, y - 2, 4, 6, -0.4, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#cfd6dc';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x - 1, y + 3);
      ctx.lineTo(x + 8, y + 9);
      ctx.stroke();
    } else {
      const g = ctx.createRadialGradient(x - 2, y - 2, 1, x, y, 7);
      g.addColorStop(0, '#fff0a8');
      g.addColorStop(1, '#c88a2a');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, 6.2, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#8a5a18';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = 'rgba(120, 70, 10, 0.55)';
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  drawMirSurface(ctx, game, scene, t, theme) {
    const m = game.mir;
    if (!m) return;
    if (m.room === 0) {
      this.drawMirWells(ctx, game, scene, t);
      return;
    }
    if (m.room === 1) {
      this.drawMirWalls(ctx, game, scene, t);
      if (m.labRoute === 0) this.drawMirUpper(ctx, game, scene, t);
      return;
    }
    if (m.room === 2) {
      for (const r of game.mirMirrorRects()) this.drawMirror(ctx, r, t, m);
      this.drawMirBridge(ctx, game, scene, t);
      return;
    }
    if (m.room !== 3) return;
    const wl = scene.waterY;
    this.drawMirBridge3(ctx, game, scene, t);

    // Чёрная дама летает по Спальне (а не стоит в окне).
    const g = game.mirGhostPos();
    const gx = g.x;
    const gy = g.y + Math.sin(t * 3.1) * 3;
    const face = -Math.sin(m.ghostT * 0.62) >= 0 ? 1 : -1;
    const gl = ctx.createRadialGradient(gx, gy, 4, gx, gy, 72);
    gl.addColorStop(0, 'rgba(190, 230, 255, 0.45)');
    gl.addColorStop(1, 'rgba(160, 210, 255, 0)');
    ctx.fillStyle = gl;
    ctx.beginPath();
    ctx.arc(gx, gy, 72, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.translate(gx, gy);
    ctx.scale(face, 1);
    // Волнистый шлейф.
    ctx.fillStyle = 'rgba(190, 225, 245, 0.32)';
    for (let k = 0; k < 3; k++) {
      const sw = Math.sin(t * 5 + k * 1.4) * 8;
      ctx.beginPath();
      ctx.moveTo(-14, 12 + k * 8);
      ctx.quadraticCurveTo(-34 - k * 8, 34 + k * 10 + sw, -18 - k * 6, 52 + k * 10);
      ctx.quadraticCurveTo(-8, 34 + k * 8, -4, 16 + k * 8);
      ctx.closePath();
      ctx.fill();
    }
    // Тело-саван.
    const bodyG = ctx.createLinearGradient(0, -30, 0, 48);
    bodyG.addColorStop(0, 'rgba(230, 244, 255, 0.9)');
    bodyG.addColorStop(1, 'rgba(150, 195, 225, 0.55)');
    ctx.fillStyle = bodyG;
    ctx.beginPath();
    ctx.moveTo(-12, -18);
    ctx.quadraticCurveTo(-26, 18, -18, 46);
    ctx.quadraticCurveTo(0, 36, 18, 46);
    ctx.quadraticCurveTo(26, 18, 12, -18);
    ctx.closePath();
    ctx.fill();
    // Голова и глаза.
    ctx.beginPath();
    ctx.arc(0, -28, 11, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(20, 20, 30, 0.82)';
    ctx.beginPath();
    ctx.arc(-4, -29, 1.7, 0, TAU);
    ctx.arc(4, -29, 1.7, 0, TAU);
    ctx.fill();
    // Руки: при броске одна поднята вперёд.
    ctx.strokeStyle = 'rgba(214, 238, 252, 0.85)';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    const raise = m.ghostThrowT > 0 ? 1 : 0;
    ctx.beginPath();
    ctx.moveTo(10, -6);
    ctx.lineTo(raise ? 34 : 24, raise ? -22 : 6);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-10, -6);
    ctx.lineTo(-24, 4 + Math.sin(t * 4) * 4);
    ctx.stroke();
    ctx.restore();

    // Ларец в нише: подсказка, что его можно нажать.
    if (m.radziwill) {
      const nx = scene.worldW * 0.2;
      const ny = wl - 150;
      const pulse = 0.5 + 0.5 * Math.sin(t * 4);
      ctx.globalAlpha = 0.55 + pulse * 0.45;
      ctx.fillStyle = '#ffe2a8';
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ТАПНИ: МОНЕТКА', nx, ny - 68 - pulse * 3);
      ctx.globalAlpha = 1;
    }

    // Падающие мечи и ножи после открытия ларца.
    this.drawMirBlades(ctx, game, scene, t);

    // Падающий клад и метка-луч.
    const f = m.fall;
    if (!f) return;
    const pulse = 0.5 + 0.5 * Math.sin(t * 8);
    ctx.save();
    ctx.globalAlpha = 0.45 + pulse * 0.35;
    ctx.strokeStyle = '#cfe8ff';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(f.x, f.y - 26);
    ctx.lineTo(f.x, wl);
    ctx.stroke();
    ctx.restore();
    if (f.def) this.drawFind(ctx, f.def, f.x, f.y, Math.sin(t * 6) * 0.35, null);
    const gl2 = ctx.createRadialGradient(f.x, f.y, 2, f.x, f.y, 40);
    gl2.addColorStop(0, 'rgba(255, 226, 168, 0.55)');
    gl2.addColorStop(1, 'rgba(255, 210, 130, 0)');
    ctx.fillStyle = gl2;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 40, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffe2a8';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ЛОВИ!', f.x, f.y - 34);
  }

  /** Мост в Зеркальном зале: дощатый настил ездит по воде туда-сюда. */
  drawMirBridge(ctx, game, scene, t) {
    const m = game.mir;
    const br = game.mirBridgeRect();
    const on = m.bridge && m.bridge.on;
    const wl = scene.waterY;
    // Тень на воде.
    ctx.fillStyle = 'rgba(4, 10, 16, 0.35)';
    ctx.beginPath();
    ctx.ellipse(br.cx, wl + 16, br.w * 0.48, 8, 0, 0, TAU);
    ctx.fill();
    // Настил: доски.
    ctx.fillStyle = on ? '#8a5c30' : '#7a4f28';
    roundRect(ctx, br.x, br.y, br.w, br.h, 6);
    ctx.fill();
    ctx.strokeStyle = '#3c2612';
    ctx.lineWidth = 2;
    roundRect(ctx, br.x, br.y, br.w, br.h, 6);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(40, 24, 10, 0.45)';
    ctx.lineWidth = 1.5;
    for (let x = br.x + 16; x < br.x + br.w; x += 18) {
      ctx.beginPath();
      ctx.moveTo(x, br.y + 3);
      ctx.lineTo(x, br.y + br.h - 3);
      ctx.stroke();
    }
    // Столбики и верёвка вдоль перил.
    for (const side of [0, 1]) {
      const px = side ? br.x + br.w - 10 : br.x + 10;
      ctx.fillStyle = '#5a3a1c';
      ctx.fillRect(px - 3, br.y - 16, 6, 20);
      ctx.fillStyle = '#c88a3a';
      ctx.beginPath();
      ctx.arc(px, br.y - 18, 4, 0, TAU);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(230, 200, 140, 0.7)'; 
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(br.x + 10, br.y - 16);
    ctx.quadraticCurveTo(br.cx, br.y - 22 + Math.sin(t * 3) * 2, br.x + br.w - 10, br.y - 16);
    ctx.stroke();
    // Подсказка: тап по мосту — запрыгнуть или сойти.
    const pulse = 0.5 + 0.5 * Math.sin(t * 5);
    ctx.globalAlpha = 0.65 + pulse * 0.35;
    ctx.fillStyle = on ? '#ffe2a8' : '#fff3d6';
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(on ? 'ТЫ НА МОСТУ · ТАПНИ, ЧТОБЫ СОЙТИ' : 'МОСТ · ТАПНИ, ЧТОБЫ ЗАПРЫГНУТЬ', br.cx, br.y + 58);
    ctx.globalAlpha = 1;
  }

  /** Колодцы у стены замка: кирпичный венец, деревянный люк или открытый проём. */
  drawMirWells(ctx, game, scene, t) {
    const m = game.mir;
    const wl = scene.waterY;
    const half = 33;
    const bw = 11;
    m.wells.forEach((w, i) => {
      const x = scene.shoreX + w.frac * scene.waterW;
      const bob = Math.sin(t * 1.6 + i) * 1.5;
      // Кирпичный венец вокруг устья колодца.
      ctx.fillStyle = '#59301f';
      ctx.fillRect(x - half - bw - 5, wl - 12 + bob, (half + bw + 5) * 2, 14);
      ctx.fillStyle = '#a45c42';
      ctx.fillRect(x - half - bw - 5, wl - 12 + bob, (half + bw + 5) * 2, 5);
      ctx.strokeStyle = 'rgba(28, 12, 8, 0.55)';
      ctx.lineWidth = 1.2;
      for (let xx = x - half - bw - 5 + 18; xx < x + half + bw + 5; xx += 22) {
        ctx.beginPath();
        ctx.moveTo(xx, wl - 12 + bob);
        ctx.lineTo(xx, wl + 2 + bob);
        ctx.stroke();
      }
      if (!w.open) {
        // Деревянная крышка люка с железными скобами.
        ctx.fillStyle = '#7a5a34';
        ctx.beginPath();
        ctx.ellipse(x, wl - 9 + bob, half + 2, 9, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#4a3520';
        ctx.lineWidth = 2;
        for (const dx of [-18, -6, 6, 18]) {
          ctx.beginPath();
          ctx.moveTo(x + dx, wl - 17 + bob);
          ctx.lineTo(x + dx, wl - 1 + bob);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.ellipse(x, wl - 9 + bob, half + 2, 9, 0, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = '#9aa6ae';
        ctx.fillRect(x - half + 6, wl - 12 + bob, 5, 3);
        ctx.fillRect(x + half - 11, wl - 12 + bob, 5, 3);
      } else {
        // Открытый колодец: тёмный проём и щепки от крышки.
        ctx.fillStyle = 'rgba(4, 10, 16, 0.9)';
        ctx.beginPath();
        ctx.ellipse(x, wl - 8 + bob, half - 2, 7, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#8a6a3e';
        ctx.lineWidth = 3;
        for (const [dx, dy, len] of [[-22, 2, 10], [-12, -7, 8], [16, 3, 9], [24, -4, 7]]) {
          ctx.beginPath();
          ctx.moveTo(x + dx, wl + dy + bob);
          ctx.lineTo(x + dx + len * 0.6, wl + dy - 6 + bob);
          ctx.stroke();
        }
      }
      ctx.fillStyle = w.open ? '#ffe2a8' : 'rgba(230, 216, 190, 0.8)';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(w.open ? 'КОЛОДЕЦ ОТКРЫТ' : 'ЛЮК', x, wl - 28 + bob);
    });
  }

  /** Закрытые ходы лабиринта Оружейной: белую стену надо разбить тапом или магнитом. */
  drawMirWalls(ctx, game, scene, t) {
    const m = game.mir;
    if (m.labRoute !== 1) return;
    const wl = scene.waterY;
    const bed = scene.bedY;
    m.walls.forEach((w, i) => {
      const x = 50 + w.frac * (this.worldW - 100);
      if (w.broken) {
        // Проход разбит: обломки белых блоков по краям, путь открыт.
        ctx.fillStyle = '#cfd9df';
        for (const [dx, dy, ww, hh] of [[-48, wl + 4, 20, 14], [-54, bed - 30, 24, 16], [34, wl + 34, 18, 12], [38, bed - 26, 26, 16]]) {
          ctx.fillRect(x + dx, dy, ww, hh);
        }
        ctx.strokeStyle = 'rgba(70, 90, 104, 0.4)';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(x - 48, wl + 4, 20, 14);
        ctx.strokeRect(x + 38, bed - 26, 26, 16);
        ctx.fillStyle = 'rgba(140, 255, 168, 0.85)';
        ctx.font = '700 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('ХОД ОТКРЫТ', x, wl - 20);
        return;
      }
      // Белая каменная стена, закрывшая ход лабиринта.
      const halfW = 26;
      const top = wl - 34;
      const bot = bed + 4;
      const g = ctx.createLinearGradient(x - halfW, 0, x + halfW, 0);
      g.addColorStop(0, '#b9c7d0');
      g.addColorStop(0.45, '#f1f6f9');
      g.addColorStop(1, '#a8b8c2');
      ctx.fillStyle = g;
      ctx.fillRect(x - halfW, top, halfW * 2, bot - top);
      ctx.strokeStyle = 'rgba(72, 92, 106, 0.5)';
      ctx.lineWidth = 1.6;
      const bh = 26;
      let row = 0;
      for (let yy = top; yy < bot; yy += bh) {
        ctx.beginPath();
        ctx.moveTo(x - halfW, yy);
        ctx.lineTo(x + halfW, yy);
        ctx.stroke();
        const off = row % 2 ? halfW * 0.5 : 0;
        ctx.beginPath();
        ctx.moveTo(x - halfW + off, yy);
        ctx.lineTo(x - halfW + off, Math.min(bot, yy + bh));
        ctx.stroke();
        row += 1;
      }
      // Верхний бортик стены.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - halfW - 4, top - 6, halfW * 2 + 8, 8);
      ctx.fillStyle = '#8fa2ae';
      ctx.fillRect(x - halfW - 4, top + 2, halfW * 2 + 8, 3);
      if (w.hp <= 1) {
        // Трещина после первого удара.
        ctx.strokeStyle = 'rgba(40, 56, 68, 0.85)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(x - 6, top + 10);
        ctx.lineTo(x + 4, top + 60);
        ctx.lineTo(x - 8, top + 110);
        ctx.lineTo(x + 6, top + 170);
        ctx.lineTo(x - 4, bot - 12);
        ctx.stroke();
      }
      const pulse = 0.5 + 0.5 * Math.sin(t * 5 + i);
      ctx.globalAlpha = 0.6 + pulse * 0.4;
      ctx.fillStyle = '#ffe2a8';
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(w.hp <= 1 ? 'ТАПНИ ЕЩЁ' : 'РАЗБЕЙ ХОД', x, top - 20);
      ctx.globalAlpha = 1;
    });
  }

  /** Лабиринт по колено в воде: полупрозрачная пелена поверх ног героя. */
  drawMirKneeWater(ctx, game, scene, t) {
    const wl = scene.waterY;
    const g = ctx.createLinearGradient(0, wl - 1, 0, wl + 42);
    g.addColorStop(0, 'rgba(96, 150, 170, 0.4)');
    g.addColorStop(1, 'rgba(30, 70, 92, 0.55)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, wl);
    for (let x = 0; x <= this.worldW; x += 36) {
      ctx.lineTo(x, wl + Math.sin(t * 2 + x * 0.02) * 2);
    }
    ctx.lineTo(this.worldW, wl + 42);
    ctx.lineTo(0, wl + 42);
    ctx.closePath();
    ctx.fill();
  }

  drawMirror(ctx, r, t, m) {
    const cx = r.cx;
    const top = r.y;
    const bottom = r.y + r.h;
    // Подставка.
    ctx.fillStyle = '#5a4526';
    ctx.fillRect(cx - 5, bottom + 5, 10, 14);
    ctx.fillStyle = '#7a6238';
    roundRect(ctx, cx - 24, bottom + 16, 48, 7, 4);
    ctx.fill();
    if (r.broken) {
      // Разбитое зеркало: пустая рама и осколки.
      ctx.fillStyle = '#6a5a3a';
      roundRect(ctx, r.x - 5, top - 5, r.w + 10, r.h + 10, 32);
      ctx.fill();
      ctx.fillStyle = '#8a7448';
      roundRect(ctx, r.x, top, r.w, r.h, 28);
      ctx.fill();
      ctx.fillStyle = '#18242e';
      roundRect(ctx, r.x + 8, top + 8, r.w - 16, r.h - 16, 22);
      ctx.fill();
      ctx.fillStyle = 'rgba(170, 210, 235, 0.75)';
      for (const [dx, dy] of [[-10, 22], [6, 40], [-2, 60], [10, 78]]) {
        ctx.beginPath();
        ctx.moveTo(cx + dx, top + dy);
        ctx.lineTo(cx + dx + 10, top + dy + 11);
        ctx.lineTo(cx + dx - 4, top + dy + 15);
        ctx.closePath();
        ctx.fill();
      }
      return;
    }
    ctx.fillStyle = '#6a5a3a';
    roundRect(ctx, r.x - 5, top - 5, r.w + 10, r.h + 10, 32);
    ctx.fill();
    ctx.fillStyle = '#8a7448';
    roundRect(ctx, r.x, top, r.w, r.h, 28);
    ctx.fill();
    const glass = ctx.createLinearGradient(r.x, top, r.x + r.w, bottom);
    if (r.good) {
      glass.addColorStop(0, '#b9d6ea');
      glass.addColorStop(0.5, '#7fa8c4');
      glass.addColorStop(1, '#48657c');
    } else {
      glass.addColorStop(0, '#8aa8be');
      glass.addColorStop(0.5, '#5d7d96');
      glass.addColorStop(1, '#2c3d4c');
    }
    ctx.fillStyle = glass;
    roundRect(ctx, r.x + 7, top + 7, r.w - 14, r.h - 14, 22);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.moveTo(r.x + 14, top + 62);
    ctx.lineTo(r.x + 36, top + 18);
    ctx.lineTo(r.x + 44, top + 24);
    ctx.lineTo(r.x + 20, top + 70);
    ctx.closePath();
    ctx.fill();
    // Блик на стекле у каждого целого зеркала.
    const sh = 0.5 + 0.5 * Math.sin(t * 2.8 + r.index * 1.3);
    ctx.globalAlpha = 0.15 + sh * 0.2;
    ctx.fillStyle = '#eaf6ff';
    ctx.beginPath();
    ctx.arc(cx, top + 36, 16, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
    if (r.good) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 3.2);
      // Сундук в отражении.
      ctx.fillStyle = '#6a4a24';
      roundRect(ctx, cx - 15, bottom - 54, 30, 20, 4);
      ctx.fill();
      ctx.fillStyle = '#8a6234';
      ctx.beginPath();
      ctx.moveTo(cx - 15, bottom - 54);
      ctx.quadraticCurveTo(cx, bottom - 68, cx + 15, bottom - 54);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffd257';
      ctx.fillRect(cx - 3, bottom - 50, 6, 8);
      ctx.save();
      ctx.globalAlpha = 0.35 + pulse * 0.3;
      const gl = ctx.createRadialGradient(cx, bottom - 44, 2, cx, bottom - 44, 38);
      gl.addColorStop(0, 'rgba(255, 214, 110, 0.8)');
      gl.addColorStop(1, 'rgba(255, 200, 90, 0)');
      ctx.fillStyle = gl;
      ctx.beginPath();
      ctx.arc(cx, bottom - 44, 38, 0, TAU);
      ctx.fill();
      ctx.restore();
      const bob = Math.sin(t * 2.6) * 3;
      ctx.fillStyle = '#ffe2a8';
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ТАПНИ', cx, top - 14 + bob);
    }
  }

  drawZanzibar(ctx, game, scene, t, theme) {
    const z = game.zanzibar;
    if (!z) return;
    const wl = scene.waterY;
    const baseY = z.baseWaterY != null ? z.baseWaterY : wl;

    // Длинный деревянный мост: идёт по песку от левого края и уходит пирсом в море.
    // Прилив поднимается — вода затапливает часть моста над водой.
    const sub = clamp(z.tide || 0, 0, 1);
    const bx0 = 6;
    const bx1 = scene.shoreX + 330;
    const deckY = scene.bankY;
    ctx.save();
    // тень под настилом
    ctx.fillStyle = 'rgba(40, 24, 8, 0.2)';
    ctx.fillRect(bx0, deckY + 12, bx1 - bx0, 7);
    // сваи: на песке короче, над водой длиннее (плоские цвета — без градиентов)
    for (let x = bx0 + 18; x < bx1; x += 46) {
      const overWater = x > scene.shoreX;
      const postH = overWater ? 48 : 30;
      ctx.fillStyle = overWater ? '#6a4a28' : '#5d3f20';
      ctx.fillRect(x - 3.5, deckY + 4, 7, postH);
      ctx.fillStyle = 'rgba(255, 220, 160, 0.16)';
      ctx.fillRect(x - 3.5, deckY + 4, 2, postH);
      ctx.fillStyle = 'rgba(30, 18, 6, 0.35)';
      ctx.fillRect(x + 1.5, deckY + 4, 2, postH);
    }
    // настил из досок
    for (let x = bx0; x < bx1; x += 20) {
      const shade = Math.floor(x / 20);
      ctx.fillStyle = shade % 2 ? '#c0945a' : '#b48a52';
      ctx.fillRect(x, deckY - 3, 18, 13);
      ctx.fillStyle = 'rgba(255, 236, 198, 0.28)';
      ctx.fillRect(x, deckY - 3, 18, 2);
      ctx.fillStyle = 'rgba(70, 42, 16, 0.4)';
      ctx.fillRect(x, deckY + 6, 18, 4);
      ctx.fillStyle = 'rgba(40, 22, 8, 0.35)';
      ctx.fillRect(x + 18, deckY - 3, 2, 13);
      // гвоздики
      ctx.fillStyle = 'rgba(50, 30, 12, 0.55)';
      ctx.fillRect(x + 3, deckY + 1, 1.6, 1.6);
      ctx.fillRect(x + 13, deckY + 1, 1.6, 1.6);
    }
    // блик по верхнему краю настила
    ctx.fillStyle = 'rgba(255, 240, 200, 0.42)';
    ctx.fillRect(bx0, deckY - 3, bx1 - bx0, 1.6);
    // перила сзади: столбики и провисшие канаты
    ctx.strokeStyle = 'rgba(70, 44, 20, 0.92)';
    ctx.lineWidth = 3;
    for (let x = bx0 + 26; x < bx1; x += 62) {
      ctx.beginPath();
      ctx.moveTo(x, deckY - 2);
      ctx.lineTo(x, deckY - 26);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(128, 88, 44, 0.95)';
    ctx.lineWidth = 2.4;
    for (let x = bx0 + 26; x < bx1 - 62; x += 62) {
      ctx.beginPath();
      ctx.moveTo(x, deckY - 24);
      ctx.quadraticCurveTo(x + 31, deckY - 15, x + 62, deckY - 24);
      ctx.stroke();
    }
    // фонарики на мосту: ореол один на все фонарики, чтобы не делать градиент 5 раз за кадр
    if (this._zbGlowY !== deckY) {
      this._zbGlowY = deckY;
      const gg = ctx.createRadialGradient(0, 0, 2, 0, 0, 46);
      gg.addColorStop(0, 'rgba(255, 214, 120, 0.5)');
      gg.addColorStop(1, 'rgba(255, 190, 90, 0)');
      this._zbGlow = gg;
    }
    for (const lx of [bx0 + 44, scene.shoreX - 128, scene.shoreX + 6, scene.shoreX + 150, scene.shoreX + 262]) {
      if (lx < bx0 + 20 || lx > bx1 - 24) continue;
      ctx.save();
      ctx.translate(lx, deckY - 42);
      ctx.fillStyle = this._zbGlow;
      ctx.beginPath();
      ctx.arc(0, 0, 46, 0, TAU);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#3a2a18';
      ctx.fillRect(lx - 2, deckY - 44, 4, 20);
      ctx.fillStyle = '#ffdf9a';
      roundRect(ctx, lx - 5, deckY - 56, 10, 13, 3);
      ctx.fill();
      ctx.fillStyle = 'rgba(120, 70, 20, 0.75)';
      ctx.fillRect(lx - 6, deckY - 48, 12, 1.6);
      ctx.fillStyle = '#3a2a18';
      ctx.beginPath();
      ctx.moveTo(lx - 7, deckY - 56);
      ctx.lineTo(lx, deckY - 62);
      ctx.lineTo(lx + 7, deckY - 56);
      ctx.closePath();
      ctx.fill();
    }
    // вода поверх затопленной части моста над морем
    if (sub > 0.02) {
      const wx0 = scene.shoreX - 6;
      ctx.fillStyle = `rgba(24, 160, 170, ${0.28 + sub * 0.42})`;
      ctx.beginPath();
      ctx.moveTo(wx0, deckY - 3);
      ctx.lineTo(bx1, deckY - 3);
      ctx.lineTo(bx1, deckY + 12 + sub * 22);
      ctx.lineTo(wx0, deckY + 12 + sub * 22);
      ctx.closePath();
      ctx.fill();
      // пенный гребешок у кромки
      ctx.strokeStyle = 'rgba(235, 255, 250, 0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let x = wx0; x <= bx1; x += 12) {
        const yy = deckY - 4 + Math.sin(t * 2.2 + x * 0.06) * 1.6;
        if (x === wx0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    ctx.restore();

    // Большой сундук мертвеца на дне.
    this.drawZanzibarChest(ctx, game, scene, t);

    // --- морские встречи Занзибара ---
    const enc = z.enc;
    if (enc) {
      if (enc.kind === 'ray') {
        const ry = wl + 58;
        const flap = Math.sin(t * 5 + enc.x * 0.01);
        ctx.save();
        ctx.translate(enc.x, ry);
        ctx.scale(enc.dir, 1);
        ctx.strokeStyle = '#3d5b78';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-16, 0);
        ctx.quadraticCurveTo(-40, Math.sin(t * 6) * 6, -62, Math.sin(t * 6) * 10);
        ctx.stroke();
        ctx.fillStyle = '#557a9e';
        ctx.beginPath();
        ctx.moveTo(-14, 0);
        ctx.quadraticCurveTo(0, -16 - flap * 6, 20, 0);
        ctx.quadraticCurveTo(0, 10 + flap * 2, -14, 0);
        ctx.fill();
        ctx.fillStyle = '#3f6284';
        ctx.beginPath();
        ctx.ellipse(0, 0, 22, 8, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(210, 238, 255, 0.5)';
        ctx.beginPath();
        ctx.ellipse(2, 3, 14, 3, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(14, -2, 2.4, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#14212e';
        ctx.beginPath();
        ctx.arc(14.6, -2, 1.2, 0, TAU);
        ctx.fill();
        if (enc.zapped || enc.fleeing) {
          for (let i = 0; i < 4; i++) {
            const a = t * 9 + i * 1.6;
            ctx.strokeStyle = 'rgba(150, 235, 255, 0.85)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * 26, Math.sin(a) * 12);
            ctx.lineTo(Math.cos(a) * 38, Math.sin(a) * 18);
            ctx.stroke();
          }
        }
        ctx.restore();
        if (!enc.fleeing) {
          const pulse = 0.5 + 0.5 * Math.sin(t * 6);
          ctx.save();
          ctx.strokeStyle = `rgba(140, 230, 255, ${0.35 + pulse * 0.35})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(enc.x, ry, 42 + pulse * 6, 0, TAU);
          ctx.stroke();
          ctx.fillStyle = 'rgba(8, 26, 40, 0.74)';
          roundRect(ctx, enc.x - 68, ry - 68, 136, 19, 9);
          ctx.fill();
          ctx.fillStyle = '#bfeaff';
          ctx.font = '800 10px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('СКАТ · ПОПАДИ МАГНИТОМ', enc.x, ry - 55);
          ctx.restore();
        }
      } else if (enc.kind === 'shark') {
        const sy = wl + 84;
        const wob = Math.sin(t * 4 + enc.x * 0.02) * 2;
        ctx.save();
        ctx.translate(enc.x, sy + wob);
        ctx.scale(enc.dir, 1);
        // хвост
        ctx.fillStyle = '#3a4654';
        ctx.beginPath();
        ctx.moveTo(-42, 0);
        ctx.lineTo(-64, -16 + Math.sin(t * 8) * 4);
        ctx.lineTo(-58, 0);
        ctx.lineTo(-66, 16 - Math.sin(t * 8) * 4);
        ctx.closePath();
        ctx.fill();
        // тело
        const g = ctx.createLinearGradient(0, -18, 0, 16);
        g.addColorStop(0, '#5b6b7c');
        g.addColorStop(0.6, '#3d4c5c');
        g.addColorStop(1, '#c9d4de');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-42, 0);
        ctx.quadraticCurveTo(-10, -22, 42, -6);
        ctx.quadraticCurveTo(58, 0, 42, 8);
        ctx.quadraticCurveTo(-6, 20, -42, 0);
        ctx.fill();
        // спинной плавник
        ctx.fillStyle = '#3a4654';
        ctx.beginPath();
        ctx.moveTo(-4, -16);
        ctx.lineTo(8, -40);
        ctx.lineTo(20, -12);
        ctx.closePath();
        ctx.fill();
        // зубы и глаз
        ctx.fillStyle = '#fff';
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          ctx.moveTo(26 + i * 5, 3);
          ctx.lineTo(29 + i * 5, 9 + (enc.bit ? 5 : 0));
          ctx.lineTo(32 + i * 5, 3);
          ctx.closePath();
          ctx.fill();
        }
        ctx.fillStyle = '#141a22';
        ctx.beginPath();
        ctx.arc(22, -7, 2.4, 0, TAU);
        ctx.fill();
        ctx.restore();
        if (!enc.fleeing) {
          const pulse = 0.5 + 0.5 * Math.sin(t * 6);
          ctx.save();
          ctx.strokeStyle = `rgba(255, 120, 100, ${0.3 + pulse * 0.35})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(enc.x, sy, 56 + pulse * 6, 0, TAU);
          ctx.stroke();
          ctx.fillStyle = 'rgba(20, 10, 12, 0.74)';
          roundRect(ctx, enc.x - 72, sy - 78, 144, 19, 9);
          ctx.fill();
          ctx.fillStyle = '#ffd6cc';
          ctx.font = '800 10px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('АКУЛА · ПОПАДИ МАГНИТОМ', enc.x, sy - 65);
          ctx.restore();
        }
      } else if (enc.kind === 'dolphin') {
        const phase = enc.phase || 0;
        const jump = Math.abs(Math.sin(t * 2.2 + phase));
        const dy = wl - jump * 26;
        const tilt = Math.cos(t * 2.2 + phase) * 0.3 * enc.dir;
        ctx.save();
        ctx.translate(enc.x, dy);
        ctx.scale(enc.dir, 1);
        ctx.rotate(tilt);
        // тело
        const g = ctx.createLinearGradient(0, -16, 0, 14);
        g.addColorStop(0, '#5aa9d6');
        g.addColorStop(1, '#bfe6f5');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-34, 2);
        ctx.quadraticCurveTo(-16, -18, 14, -12);
        ctx.quadraticCurveTo(34, -6, 40, 4);
        ctx.quadraticCurveTo(28, 12, 6, 12);
        ctx.quadraticCurveTo(-18, 12, -34, 2);
        ctx.fill();
        // плавник и хвост
        ctx.fillStyle = '#4a96c2';
        ctx.beginPath();
        ctx.moveTo(-2, -13);
        ctx.lineTo(2, -27);
        ctx.lineTo(12, -12);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-32, 2);
        ctx.lineTo(-46, -8);
        ctx.lineTo(-42, 4);
        ctx.lineTo(-46, 12);
        ctx.closePath();
        ctx.fill();
        // глаз и улыбка
        ctx.fillStyle = enc.angry ? '#ff3a2a' : '#12202c';
        ctx.beginPath();
        ctx.arc(22, -5, 2.2, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#2a5a78';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        if (enc.angry) ctx.moveTo(30, 2), ctx.lineTo(38, 0);
        else ctx.arc(30, 0, 6, 0.15, 1.1);
        ctx.stroke();
        ctx.restore();
        // сердечки при поглаживании
        if (enc.pats > 0 && !enc.angry) {
          ctx.fillStyle = '#ff8fb8';
          ctx.font = '800 13px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('♥'.repeat(enc.pats), enc.x, dy - 44);
        }
        if (!enc.leaving && !enc.angry) {
          const pulse = 0.5 + 0.5 * Math.sin(t * 6);
          ctx.save();
          ctx.strokeStyle = `rgba(140, 230, 255, ${0.35 + pulse * 0.35})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(enc.x, dy - 4, 38 + pulse * 5, 0, TAU);
          ctx.stroke();
          ctx.fillStyle = 'rgba(8, 30, 46, 0.74)';
          roundRect(ctx, enc.x - 58, dy - 66, 116, 19, 9);
          ctx.fill();
          ctx.fillStyle = '#c8f0ff';
          ctx.font = '800 10px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`ПОГЛАДЬ: ${enc.pats}/3`, enc.x, dy - 53);
          ctx.restore();
        }
      } else if (enc.kind === 'whale') {
        const bob = Math.sin(t * 1.5) * 2;
        const wx = enc.x;
        const wy = wl + 8 + bob;
        ctx.save();
        // фонтан
        if (enc.spouting) {
          const jx = wx + 58;
          const hgt = 205;
          const grd = ctx.createLinearGradient(0, wl, 0, wl - hgt);
          grd.addColorStop(0, 'rgba(190, 240, 255, 0.85)');
          grd.addColorStop(1, 'rgba(220, 250, 255, 0.1)');
          ctx.fillStyle = grd;
          ctx.beginPath();
          ctx.moveTo(jx - 12, wl);
          ctx.quadraticCurveTo(jx - 34, wl - hgt * 0.65, jx - 6, wl - hgt);
          ctx.lineTo(jx + 6, wl - hgt);
          ctx.quadraticCurveTo(jx + 34, wl - hgt * 0.65, jx + 12, wl);
          ctx.closePath();
          ctx.fill();
          for (let i = 0; i < 10; i++) {
            const k = (i + ((t * 1.6 + i * 0.13) % 1)) / 10;
            const dx = Math.sin(i * 2.7 + t * 3) * 34 * k;
            const dyB = wl - hgt * k;
            ctx.fillStyle = 'rgba(225, 248, 255, 0.75)';
            ctx.beginPath();
            ctx.arc(jx + dx, dyB, 2.6 - k * 1.2, 0, TAU);
            ctx.fill();
          }
          ctx.strokeStyle = 'rgba(190, 240, 255, 0.35)';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 8]);
          ctx.strokeRect(jx - 34, wl - hgt, 68, hgt);
          ctx.setLineDash([]);
        }
        // тело кита
        const g = ctx.createLinearGradient(0, wy - 48, 0, wy + 18);
        g.addColorStop(0, '#3f6a9e');
        g.addColorStop(1, '#1e3c60');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(wx - 96, wy + 10);
        ctx.quadraticCurveTo(wx - 88, wy - 44, wx - 10, wy - 48);
        ctx.quadraticCurveTo(wx + 66, wy - 44, wx + 82, wy + 6);
        ctx.quadraticCurveTo(wx + 10, wy + 22, wx - 96, wy + 10);
        ctx.fill();
        // брюхо
        ctx.fillStyle = 'rgba(190, 220, 240, 0.35)';
        ctx.beginPath();
        ctx.moveTo(wx - 88, wy + 8);
        ctx.quadraticCurveTo(wx - 10, wy + 20, wx + 74, wy + 6);
        ctx.quadraticCurveTo(wx - 10, wy + 34, wx - 88, wy + 8);
        ctx.fill();
        // хвост
        ctx.fillStyle = '#2a4d78';
        ctx.beginPath();
        ctx.moveTo(wx + 76, wy + 2);
        ctx.lineTo(wx + 112, wy - 24 + Math.sin(t * 2) * 4);
        ctx.lineTo(wx + 102, wy + 2);
        ctx.lineTo(wx + 114, wy + 20 - Math.sin(t * 2) * 4);
        ctx.closePath();
        ctx.fill();
        // глаз
        ctx.fillStyle = '#f4f8ff';
        ctx.beginPath();
        ctx.arc(wx - 58, wy - 12, 4, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#12202c';
        ctx.beginPath();
        ctx.arc(wx - 59, wy - 12, 2.2, 0, TAU);
        ctx.fill();
        // дыхалo
        ctx.fillStyle = '#1a3352';
        ctx.beginPath();
        ctx.ellipse(wx + 56, wy - 38, 6, 3, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
        if (!enc.fleeing) {
          const pulse = 0.5 + 0.5 * Math.sin(t * 5);
          ctx.save();
          ctx.fillStyle = 'rgba(8, 24, 44, 0.76)';
          roundRect(ctx, wx - 86, wy - 96, 172, 20, 10);
          ctx.fill();
          ctx.fillStyle = '#cfe6ff';
          ctx.font = '800 10px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('КИТ · ПОПАДИ МАГНИТОМ', wx, wy - 82);
          ctx.strokeStyle = `rgba(160, 220, 255, ${0.35 + pulse * 0.35})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(wx, wy - 12, 108 + pulse * 4, Math.PI, TAU);
          ctx.stroke();
          ctx.restore();
        }
      } else if (enc.kind === 'octopus') {
        const k = clamp(enc.t / enc.dur, 0, 1);
        const rise = clamp(enc.t / 0.5, 0, 1);
        const ox = enc.x;
        const headY = wl - 8 - rise * 22 + Math.sin(t * 3) * 2;
        const px = scene.playerX;
        // опасная зона только на морской стороне моста
        const dangerX = Math.max(scene.shoreX, ox - 135);
        ctx.save();
        ctx.fillStyle = `rgba(255, 70, 50, ${0.1 + k * 0.12})`;
        ctx.fillRect(dangerX, wl - 6, ox - dangerX, 26);
        ctx.strokeStyle = 'rgba(255, 110, 80, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(dangerX, wl - 6);
        ctx.lineTo(dangerX, wl + 20);
        ctx.stroke();
        ctx.setLineDash([]);
        // щупальца тянутся к герою
        ctx.strokeStyle = '#b23a6a';
        ctx.lineCap = 'round';
        for (let i = 0; i < 5; i++) {
          const a = i / 4;
          const reach = 30 + k * 105 + Math.sin(t * 5 + i) * 6;
          const endX = ox - 12 - reach * (0.45 + a * 0.55);
          const endY = wl + 6 + Math.sin(t * 4 + i * 1.3) * 8 - a * 10;
          ctx.lineWidth = 7 - i * 0.6;
          ctx.beginPath();
          ctx.moveTo(ox - 6, wl + 2);
          ctx.quadraticCurveTo(
            ox - reach * 0.5,
            wl - 26 - a * 18 + Math.sin(t * 6 + i) * 8,
            endX,
            endY
          );
          ctx.stroke();
        }
        // голова
        const hg = ctx.createRadialGradient(ox + 6, headY - 10, 4, ox, headY, 34);
        hg.addColorStop(0, '#e0608e');
        hg.addColorStop(1, '#8a2450');
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.ellipse(ox, headY - 6, 26, 23, 0, 0, TAU);
        ctx.fill();
        // глаза
        ctx.fillStyle = '#fff2e4';
        for (const sx of [-9, 9]) {
          ctx.beginPath();
          ctx.ellipse(ox + sx, headY - 10, 6, 7, 0, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = '#1a0c14';
        for (const sx of [-9, 9]) {
          ctx.beginPath();
          ctx.arc(ox + sx - 1.5, headY - 9, 2.6, 0, TAU);
          ctx.fill();
        }
        // злые брови
        ctx.strokeStyle = '#5a102c';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(ox - 16, headY - 19);
        ctx.lineTo(ox - 4, headY - 15);
        ctx.moveTo(ox + 16, headY - 19);
        ctx.lineTo(ox + 4, headY - 15);
        ctx.stroke();
        ctx.restore();
        // подсказка и таймер
        const pulse = 0.5 + 0.5 * Math.sin(t * 7);
        ctx.save();
        ctx.fillStyle = 'rgba(44, 8, 20, 0.8)';
        roundRect(ctx, ox - 100, wl - 92, 190, 22, 11);
        ctx.fill();
        ctx.fillStyle = '#ffd0d8';
        ctx.font = '800 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('ОСЬМИНОГ! ОТОЙДИ ◀ ИЛИ ПОПАДИ', ox - 5, wl - 77);
        ctx.strokeStyle = `rgba(255, 110, 90, ${0.45 + pulse * 0.4})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, scene.bankY - 24, 30 + pulse * 5, 0, TAU);
        ctx.stroke();
        // полоска времени до захвата
        ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        roundRect(ctx, ox - 30, wl - 66, 60, 5, 2.5);
        ctx.fill();
        ctx.fillStyle = k > 0.6 ? '#ff5b48' : '#ffd257';
        roundRect(ctx, ox - 30, wl - 66, 60 * (1 - k), 5, 2.5);
        ctx.fill();
        ctx.restore();
      }
    }

    // Краб у ног героя.
    const c = z.crab;
    if (c) {
      const cw = c.state === 'flee' ? 1 : 1;
      const wob = Math.sin(t * 22) * (c.state === 'flee' ? 2 : 1);
      ctx.save();
      ctx.translate(c.x, c.y - 6 + wob * 0.4);
      ctx.scale(cw, 1);
      // клешни и лапы
      ctx.strokeStyle = '#b83a26';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      for (let i = -1; i <= 1; i++) {
        if (i === 0) continue;
        for (let k = 0; k < 3; k++) {
          const lx = i * (12 + k * 5);
          const ly = 2 + k * 3;
          ctx.beginPath();
          ctx.moveTo(i * 9, 0);
          ctx.lineTo(lx, ly + Math.sin(t * 18 + k + i) * 2);
          ctx.stroke();
        }
      }
      // тело
      const body = ctx.createLinearGradient(0, -12, 0, 10);
      body.addColorStop(0, '#ff7a4a');
      body.addColorStop(1, '#b8341e');
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.ellipse(0, 0, 17, 10, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(70, 16, 8, 0.65)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      // клешни
      ctx.fillStyle = '#e0502e';
      for (const s of [-1, 1]) {
        const open = c.state === 'flee' ? 0.5 : 0.25 + 0.25 * Math.sin(t * 16 + s);
        ctx.save();
        ctx.translate(s * 17, -5);
        ctx.rotate(s * (0.5 + open));
        ctx.beginPath();
        ctx.ellipse(0, -3, 7, 4.5, 0, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(s * 8, 5);
        ctx.lineTo(s * 2, 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      // глаза на стебельках
      ctx.fillStyle = '#fff4e0';
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(s * 6, -11, 3, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#1c1410';
        ctx.beginPath();
        ctx.arc(s * 6 + 0.6, -11, 1.4, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#fff4e0';
      }
      ctx.restore();

      if (c.state !== 'flee') {
        // подсказка: нажми на краба
        const pulse = 0.5 + 0.5 * Math.sin(t * 7);
        ctx.save();
        ctx.strokeStyle = `rgba(255, 196, 90, ${0.45 + pulse * 0.45})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(c.x, c.y - 6, 27 + pulse * 5, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = 'rgba(24, 12, 6, 0.72)';
        roundRect(ctx, c.x - 38, c.y - 55, 76, 19, 9);
        ctx.fill();
        ctx.fillStyle = '#ffd98a';
        ctx.font = '800 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('НАЖМИ НА КРАБА', c.x, c.y - 42);
        // полоска времени до укуса
        if (c.life > 0) {
          const left = clamp(1 - c.t / c.life, 0, 1);
          ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
          roundRect(ctx, c.x - 20, c.y - 31, 40, 4, 2);
          ctx.fill();
          ctx.fillStyle = left > 0.4 ? '#ffd257' : '#ff5b48';
          roundRect(ctx, c.x - 20, c.y - 31, 40 * left, 4, 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // Пиратские лодки: страшные пираты с саблями и пистолетами.
    for (const p of z.pirates) {
      if (p.hit) {
        const k = clamp(1 - p.boomT / 0.9, 0, 1);
        const r = 18 + k * 78;
        const g = ctx.createRadialGradient(p.x, wl - 24, 4, p.x, wl - 24, r);
        g.addColorStop(0, `rgba(255, 244, 190, ${0.95 - k * 0.7})`);
        g.addColorStop(0.45, `rgba(255, 140, 50, ${0.8 - k * 0.6})`);
        g.addColorStop(1, 'rgba(120, 40, 20, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, wl - 24, r, 0, TAU);
        ctx.fill();
        for (let i = 0; i < 7; i++) {
          const a = -Math.PI * (0.15 + (i / 6) * 0.7);
          const d = 20 + k * (70 + (i % 3) * 22);
          const cx = p.x + Math.cos(a) * d;
          const cy = wl - 24 + Math.sin(a) * d + k * k * 60;
          ctx.fillStyle = i % 2 ? '#6a4a2a' : '#ffd257';
          ctx.beginPath();
          ctx.arc(cx, cy, i % 2 ? 4 : 5, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = 'rgba(90, 50, 10, 0.6)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        continue;
      }
      const bob = Math.sin(t * 2.4 + p.x * 0.01) * 1.8;
      ctx.save();
      ctx.translate(p.x, wl + bob);
      // след на воде
      ctx.strokeStyle = 'rgba(220, 245, 245, 0.45)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(34, 4);
      ctx.lineTo(74, 7);
      ctx.stroke();
      // чёрный корпус с острым носом
      ctx.fillStyle = '#1e1814';
      ctx.beginPath();
      ctx.moveTo(-54, -9);
      ctx.lineTo(50, -9);
      ctx.quadraticCurveTo(30, 14, -2, 16);
      ctx.quadraticCurveTo(-34, 14, -54, -9);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#8a2a24';
      ctx.fillRect(-46, -9, 90, 3);
      // бортовые шипы
      ctx.fillStyle = '#2c2420';
      for (const sx of [-36, -16, 4, 24]) {
        ctx.beginPath();
        ctx.moveTo(sx, -9);
        ctx.lineTo(sx + 5, -16);
        ctx.lineTo(sx + 10, -9);
        ctx.closePath();
        ctx.fill();
      }
      // мачта и рваный чёрный парус
      ctx.strokeStyle = '#3a2818';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(0, -88);
      ctx.stroke();
      ctx.fillStyle = 'rgba(24, 18, 22, 0.96)';
      ctx.beginPath();
      ctx.moveTo(2, -84);
      ctx.quadraticCurveTo(38 + Math.sin(t * 2) * 4, -56, 6, -22);
      ctx.lineTo(20, -26);
      ctx.lineTo(12, -34);
      ctx.lineTo(24, -38);
      ctx.closePath();
      ctx.fill();
      // череп с костями на парусе
      ctx.fillStyle = 'rgba(244, 236, 214, 0.94)';
      ctx.beginPath();
      ctx.arc(18, -54, 7, 0, TAU);
      ctx.fill();
      ctx.fillRect(13, -50, 10, 5);
      ctx.fillStyle = '#1c181e';
      ctx.beginPath();
      ctx.arc(15.5, -55, 1.7, 0, TAU);
      ctx.arc(20.5, -55, 1.7, 0, TAU);
      ctx.fill();
      // пираты: бандана, борода, повязка, сабля и пистолет
      const men = [
        { mx: -24, ph: 0, weapon: 'sabre' },
        { mx: 20, ph: 2.1, weapon: 'pistol' },
      ];
      for (const man of men) {
        const yb = Math.sin(t * 3 + man.ph) * 1.2;
        const mx = man.mx;
        // ноги
        ctx.fillStyle = '#2a1e1a';
        ctx.fillRect(mx - 5, -6 + yb, 4, 8);
        ctx.fillRect(mx + 1, -6 + yb, 4, 8);
        // камзол
        ctx.fillStyle = '#7a1f1a';
        ctx.beginPath();
        ctx.moveTo(mx - 8, -24 + yb);
        ctx.lineTo(mx + 8, -24 + yb);
        ctx.lineTo(mx + 7, -5 + yb);
        ctx.lineTo(mx - 7, -5 + yb);
        ctx.closePath();
        ctx.fill();
        // пояс
        ctx.fillStyle = '#1c1410';
        ctx.fillRect(mx - 7, -12 + yb, 14, 3);
        ctx.fillStyle = '#ffd257';
        ctx.fillRect(mx - 2, -12 + yb, 4, 3);
        // голова
        ctx.fillStyle = '#d9a878';
        ctx.beginPath();
        ctx.arc(mx, -30 + yb, 6.5, 0, TAU);
        ctx.fill();
        // борода
        ctx.fillStyle = '#1a1412';
        ctx.beginPath();
        ctx.moveTo(mx - 6, -28 + yb);
        ctx.quadraticCurveTo(mx, -16 + yb, mx + 6, -28 + yb);
        ctx.quadraticCurveTo(mx, -24 + yb, mx - 6, -28 + yb);
        ctx.fill();
        // чёрная бандана с узлом
        ctx.fillStyle = '#141014';
        ctx.beginPath();
        ctx.ellipse(mx, -35 + yb, 8.5, 4, 0, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(mx + 8, -35 + yb);
        ctx.lineTo(mx + 14, -32 + yb);
        ctx.lineTo(mx + 12, -38 + yb);
        ctx.closePath();
        ctx.fill();
        // глаз и повязка
        ctx.fillStyle = '#f4f0e4';
        ctx.beginPath();
        ctx.arc(mx - 2.4, -30.5 + yb, 1.7, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#0c0a0e';
        ctx.beginPath();
        ctx.arc(mx - 2.8, -30.5 + yb, 0.9, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#141014';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(mx + 1.5, -34 + yb);
        ctx.lineTo(mx + 6, -28 + yb);
        ctx.stroke();
        // оружие
        if (man.weapon === 'sabre') {
          ctx.save();
          ctx.translate(mx - 7, -20 + yb);
          ctx.rotate(-0.5 + Math.sin(t * 6 + man.ph) * 0.22);
          // гарда
          ctx.fillStyle = '#d8a63a';
          ctx.fillRect(-2, -4, 5, 4);
          // изогнутая сабля
          ctx.strokeStyle = '#e6edf4';
          ctx.lineWidth = 2.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(0, -3);
          ctx.quadraticCurveTo(-14, -16, -26, -24);
          ctx.stroke();
          ctx.restore();
        } else {
          ctx.save();
          ctx.translate(mx - 6, -21 + yb);
          // рука
          ctx.fillStyle = '#d9a878';
          ctx.beginPath();
          ctx.arc(0, 0, 3, 0, TAU);
          ctx.fill();
          // пистолет
          ctx.fillStyle = '#2a2a30';
          ctx.fillRect(-14, -3, 15, 4);
          ctx.fillRect(-1, -1, 4, 8);
          ctx.fillStyle = '#8a6a3a';
          ctx.fillRect(-2, 0, 3, 7);
          // вспышка выстрела
          if (Math.sin(t * 7 + 1) > 0.72) {
            ctx.fillStyle = 'rgba(255, 220, 120, 0.9)';
            ctx.beginPath();
            ctx.arc(-17, -1, 4, 0, TAU);
            ctx.fill();
          }
          ctx.restore();
        }
      }
      ctx.restore();

      // подсказка: пока лодку можно взорвать
      if (!p.raided && !p.fleeing) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 6);
        ctx.save();
        ctx.strokeStyle = `rgba(255, 110, 70, ${0.5 + pulse * 0.4})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, wl - 34, 62 + pulse * 5, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = 'rgba(36, 10, 6, 0.82)';
        roundRect(ctx, p.x - 88, wl - 132, 176, 21, 10);
        ctx.fill();
        ctx.fillStyle = p.raiding ? '#ffb08a' : '#ffd98a';
        ctx.font = '800 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          p.raiding ? 'ПОПАДИ, ПОКА НЕ ОГРАБИЛИ!' : 'ПОПАДИ МАГНИТОМ ПО ЛОДКЕ',
          p.x,
          wl - 118
        );
        ctx.restore();
      }
    }

    // Пират высадился на мост: грабит героя, если лодку не взорвали.
    for (const p of z.pirates) {
      if (!p.raiding && !p.raided) continue;
      const rx = scene.shoreX + 6;
      const ry = scene.bankY;
      const lift = p.raided ? Math.abs(Math.sin(t * 9)) * 4 : 0;
      ctx.save();
      ctx.translate(rx, ry - lift);
      // ноги
      ctx.fillStyle = '#2a1e1a';
      ctx.fillRect(-7, -12, 6, 12);
      ctx.fillRect(1, -12, 6, 12);
      // камзол
      ctx.fillStyle = '#7a1f1a';
      ctx.beginPath();
      ctx.moveTo(-12, -44);
      ctx.lineTo(12, -44);
      ctx.lineTo(10, -10);
      ctx.lineTo(-10, -10);
      ctx.closePath();
      ctx.fill();
      // пояс с пряжкой
      ctx.fillStyle = '#1c1410';
      ctx.fillRect(-10, -23, 20, 4);
      ctx.fillStyle = '#ffd257';
      ctx.fillRect(-3, -23, 6, 4);
      // голова
      ctx.fillStyle = '#d9a878';
      ctx.beginPath();
      ctx.arc(0, -54, 9, 0, TAU);
      ctx.fill();
      // борода
      ctx.fillStyle = '#1a1412';
      ctx.beginPath();
      ctx.moveTo(-8, -51);
      ctx.quadraticCurveTo(0, -34, 8, -51);
      ctx.quadraticCurveTo(0, -45, -8, -51);
      ctx.fill();
      // чёрная бандана
      ctx.fillStyle = '#141014';
      ctx.beginPath();
      ctx.ellipse(0, -61, 11.5, 5.5, 0, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(11, -61);
      ctx.lineTo(19, -57);
      ctx.lineTo(16, -64);
      ctx.closePath();
      ctx.fill();
      // глаз и повязка
      ctx.fillStyle = '#f4f0e4';
      ctx.beginPath();
      ctx.arc(-3.4, -55, 2.3, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#0c0a0e';
      ctx.beginPath();
      ctx.arc(-3.8, -55, 1.2, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#141014';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(2, -60);
      ctx.lineTo(8, -52);
      ctx.stroke();
      // пистолет, наставленный на героя
      ctx.fillStyle = '#2a2a30';
      ctx.fillRect(-30, -39, 20, 5);
      ctx.fillRect(-14, -37, 5, 10);
      ctx.fillStyle = '#d9a878';
      ctx.beginPath();
      ctx.arc(-15, -37, 4, 0, TAU);
      ctx.fill();
      // мешок с награбленным
      const bag = p.raided ? 1 : 0.7;
      ctx.fillStyle = '#8a6a3c';
      ctx.beginPath();
      ctx.ellipse(18, -24, 12 * bag, 14 * bag, 0.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#6a4f28';
      ctx.fillRect(13, -40, 8, 6);
      ctx.fillStyle = '#ffe08a';
      ctx.font = '800 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('₮', 18, -20);
      ctx.restore();
      // подпись над пиратом
      ctx.save();
      ctx.fillStyle = 'rgba(36, 8, 6, 0.86)';
      roundRect(ctx, rx - 84, ry - 110, 168, 22, 11);
      ctx.fill();
      ctx.fillStyle = p.raided ? '#ff9b8a' : '#ffd98a';
      ctx.font = '800 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        p.raided ? 'ОГРАБЛЕНО: −1000 МОНЕТ!' : `ГРАБЯТ! ПОПАДИ: ${Math.max(0, Math.ceil(p.raidT))}с`,
        rx,
        ry - 95
      );
      ctx.restore();
    }

    // Осьминог держит героя под водой.
    if (z.grab) {
      const g = z.grab;
      const px = scene.playerX;
      const py = scene.bankY;
      ctx.save();
      ctx.fillStyle = 'rgba(4, 22, 36, 0.42)';
      ctx.fillRect(0, 0, scene.worldW, scene.worldH);
      // щупальца вокруг героя
      ctx.strokeStyle = '#b23a6a';
      ctx.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        const a = -0.9 + i * 0.45 + Math.sin(t * 2.2 + i) * 0.12;
        ctx.lineWidth = 8 - i * 0.6;
        ctx.beginPath();
        ctx.moveTo(px - 18 + i * 9, py - 6);
        ctx.quadraticCurveTo(
          px + Math.cos(a) * 46,
          py - 52 + Math.sin(a) * 26,
          px + Math.cos(a + 0.3) * 26,
          py - 74
        );
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(44, 8, 20, 0.86)';
      roundRect(ctx, px - 86, py - 154, 212, 46, 12);
      ctx.fill();
      ctx.fillStyle = '#ffe0d8';
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`ОСЬМИНОГ ДЕРЖИТ: ${Math.max(0, Math.ceil(g.t))}с`, px + 20, py - 134);
      ctx.fillStyle = '#ffb0a0';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillText(`Монеты исчезают: −${g.lost}`, px + 20, py - 118);
      ctx.restore();
    }
  }

  /** Сундук мертвеца на дне Занзибара: большой, со скелетом пирата на крышке. */
  drawZanzibarChest(ctx, game, scene, t) {
    const z = game.zanzibar;
    const c = z && z.chest;
    if (!c) return;
    const p = game.zanzibarChestPos ? game.zanzibarChestPos() : null;
    if (!p) return;
    const cx = p.x;
    const by = p.y;
    const W = 152;
    const bodyH = 58;
    const topY = by - bodyH - 4;
    const open = c.open && !c.closed;
    const pulse = 0.5 + 0.5 * Math.sin(t * 3);
    const x0 = cx - W / 2;

    ctx.save();
    // тень на песке
    ctx.fillStyle = 'rgba(4, 16, 24, 0.45)';
    ctx.beginPath();
    ctx.ellipse(cx, by - 1, W * 0.62, 12, 0, 0, TAU);
    ctx.fill();
    // водоросли у днища
    ctx.strokeStyle = 'rgba(46, 120, 96, 0.7)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const gx = x0 - 10 + i * 5 + (i > 2 ? W + 14 : 0);
      ctx.beginPath();
      ctx.moveTo(gx, by - 2);
      ctx.quadraticCurveTo(gx - 10, by - 18, gx - 4 + Math.sin(t * 1.4 + i) * 6, by - 34 - (i % 3) * 6);
      ctx.stroke();
    }

    // золотое свечение из открытого сундука
    if (open) {
      const rg = ctx.createRadialGradient(cx, topY - 10, 6, cx, topY - 10, 158);
      rg.addColorStop(0, `rgba(255, 228, 130, ${0.32 + pulse * 0.16})`);
      rg.addColorStop(0.5, 'rgba(255, 202, 84, 0.12)');
      rg.addColorStop(1, 'rgba(255, 202, 84, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(cx, topY - 10, 158, 0, TAU);
      ctx.fill();
    }

    // Открытая крышка откинута назад-влево, за сундук.
    if (open) {
      ctx.save();
      ctx.translate(x0 - 2, topY + 2);
      ctx.rotate(-1.82 + Math.sin(t * 1.2) * 0.015);
      const hw = W + 8;
      const lidH = 40;
      ctx.fillStyle = '#3a2817';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -lidH * 0.55);
      ctx.quadraticCurveTo(hw * 0.5, -lidH * 1.35, hw, -lidH * 0.55);
      ctx.lineTo(hw, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#6a4a28';
      ctx.beginPath();
      ctx.moveTo(4, 0);
      ctx.lineTo(4, -lidH * 0.5);
      ctx.quadraticCurveTo(hw * 0.5, -lidH * 1.24, hw - 4, -lidH * 0.5);
      ctx.lineTo(hw - 4, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#2f3d46';
      ctx.lineWidth = 6;
      for (const bx of [hw * 0.2, hw * 0.5, hw * 0.8]) {
        ctx.beginPath();
        ctx.moveTo(bx, 0);
        ctx.lineTo(bx, -lidH * 0.5);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(20, 14, 8, 0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(4, -1);
      ctx.lineTo(hw - 4, -1);
      ctx.stroke();
      ctx.restore();
    }

    // Корпус сундука
    const bodyGrad = ctx.createLinearGradient(0, topY, 0, topY + bodyH);
    bodyGrad.addColorStop(0, '#8a5c30');
    bodyGrad.addColorStop(0.55, '#6f4824');
    bodyGrad.addColorStop(1, '#4c3018');
    ctx.fillStyle = bodyGrad;
    roundRect(ctx, x0, topY, W, bodyH, 6);
    ctx.fill();
    // вертикальные доски
    ctx.strokeStyle = 'rgba(34, 20, 8, 0.5)';
    ctx.lineWidth = 1.6;
    for (let i = 1; i < 6; i++) {
      const px = x0 + (W / 6) * i;
      ctx.beginPath();
      ctx.moveTo(px, topY + 3);
      ctx.lineTo(px, topY + bodyH - 3);
      ctx.stroke();
    }
    // железные полосы
    ctx.fillStyle = '#3c4a52';
    ctx.fillRect(x0, topY + 7, W, 7);
    ctx.fillRect(x0, topY + bodyH - 15, W, 7);
    ctx.fillStyle = 'rgba(190, 220, 232, 0.22)';
    ctx.fillRect(x0, topY + 7, W, 2);
    ctx.fillRect(x0, topY + bodyH - 15, W, 2);
    // заклёпки
    ctx.fillStyle = '#c9a34a';
    for (let i = 0; i < 8; i++) {
      const rx = x0 + 10 + i * ((W - 20) / 7);
      ctx.beginPath();
      ctx.arc(rx, topY + 10.5, 1.8, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(rx, topY + bodyH - 11.5, 1.8, 0, TAU);
      ctx.fill();
    }
    // углы окованы железом
    ctx.fillStyle = '#2f3b42';
    for (const [ux, uy] of [
      [x0, topY],
      [x0 + W - 10, topY],
      [x0, topY + bodyH - 12],
      [x0 + W - 10, topY + bodyH - 12],
    ]) {
      ctx.fillRect(ux, uy, 10, 12);
    }

    if (open) {
      // тёмное нутро и гора золота
      ctx.fillStyle = '#1c0f07';
      ctx.beginPath();
      ctx.ellipse(cx, topY + 2, W / 2 - 6, 10, 0, 0, TAU);
      ctx.fill();
      const gold = ctx.createRadialGradient(cx - 6, topY - 2, 3, cx, topY, 66);
      gold.addColorStop(0, '#fff2b0');
      gold.addColorStop(0.45, '#ffd257');
      gold.addColorStop(1, '#b47c1e');
      ctx.fillStyle = gold;
      ctx.beginPath();
      ctx.moveTo(x0 + 12, topY + 1);
      ctx.quadraticCurveTo(cx - 26, topY - 22 - pulse * 2, cx + 4, topY - 15);
      ctx.quadraticCurveTo(cx + 34, topY - 24, x0 + W - 12, topY + 1);
      ctx.closePath();
      ctx.fill();
      // монеты в горке
      for (let i = 0; i < 12; i++) {
        const mx = cx - 46 + ((i * 37) % 92);
        const my = topY - 4 - ((i * 13) % 14) - Math.sin(t * 2.4 + i) * 0.8;
        ctx.fillStyle = i % 3 === 0 ? '#fff0a8' : '#ffcf4a';
        ctx.beginPath();
        ctx.ellipse(mx, my, 5.4, 3.2, i * 0.28, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(120, 76, 12, 0.65)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }
      // самоцветы
      ctx.fillStyle = '#5fd0ff';
      ctx.beginPath();
      ctx.arc(cx - 22, topY - 12, 3.4, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ff6f8a';
      ctx.beginPath();
      ctx.arc(cx + 26, topY - 10, 3, 0, TAU);
      ctx.fill();
      // обод по переднему краю
      ctx.strokeStyle = 'rgba(255, 226, 150, 0.65)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(cx, topY + 2, W / 2 - 4, 5, 0, 0.1, Math.PI - 0.1);
      ctx.stroke();
      // искры над золотом
      for (let i = 0; i < 4; i++) {
        const sa = t * 1.6 + i * 1.7;
        if (Math.sin(sa * 2.1 + i) > 0.35) {
          ctx.fillStyle = 'rgba(255, 246, 190, 0.85)';
          ctx.beginPath();
          ctx.arc(cx - 40 + i * 26, topY - 20 - Math.abs(Math.sin(sa)) * 16, 1.8, 0, TAU);
          ctx.fill();
        }
      }
    } else {
      // Закрытая крышка: полукруглый свод.
      const lid = ctx.createLinearGradient(0, topY - 42, 0, topY + 2);
      lid.addColorStop(0, '#9a6a38');
      lid.addColorStop(0.6, '#7a5229');
      lid.addColorStop(1, '#5c3c1c');
      ctx.fillStyle = lid;
      ctx.beginPath();
      ctx.moveTo(x0 - 4, topY + 2);
      ctx.quadraticCurveTo(x0 - 4, topY - 34, cx, topY - 40);
      ctx.quadraticCurveTo(x0 + W + 4, topY - 34, x0 + W + 4, topY + 2);
      ctx.closePath();
      ctx.fill();
      // железные полосы по своду
      ctx.strokeStyle = '#3c4a52';
      ctx.lineWidth = 7;
      for (const bx of [x0 + W * 0.18, cx, x0 + W * 0.82]) {
        ctx.beginPath();
        ctx.moveTo(bx, topY + 1);
        ctx.lineTo(bx, topY - 40 + Math.abs(bx - cx) * 0.34);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(210, 234, 244, 0.22)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x0 + 8, topY + 1);
      ctx.quadraticCurveTo(cx, topY - 38, x0 + W - 8, topY + 1);
      ctx.stroke();
      // замок
      ctx.fillStyle = '#c9a34a';
      roundRect(ctx, cx - 11, topY - 4, 22, 18, 4);
      ctx.fill();
      ctx.fillStyle = '#3a2a10';
      ctx.beginPath();
      ctx.arc(cx, topY + 4, 3, 0, TAU);
      ctx.fill();
      ctx.fillRect(cx - 1.4, topY + 6, 2.8, 6);
    }

    // Скелет пирата в треуголке лежит на сундуке.
    this.drawSkeletonPirate(ctx, open ? cx + 10 : cx - 2, open ? topY - 4 : topY - 34, t, open ? 0.1 : -0.07);

    // Подписи и пульсирующая рамка.
    if (!c.closed) {
      const label = !open
        ? 'СУНДУК МЕРТВЕЦА · ОТКРОЙ МАГНИТОМ'
        : c.pool > 0
        ? 'ЗАГЛЯНИ В СУНДУК МАГНИТОМ'
        : 'СУНДУК ПУСТ';
      if (!open) {
        ctx.strokeStyle = `rgba(255, 210, 110, ${0.3 + pulse * 0.4})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(cx, by - 54, W * 0.72 + pulse * 5, 56 + pulse * 4, 0, 0, TAU);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(10, 28, 36, 0.82)';
      roundRect(ctx, cx - 110, by - 190, 220, 23, 11);
      ctx.fill();
      ctx.fillStyle = !open ? '#ffe08a' : c.pool > 0 ? '#c8ffd8' : '#b9c8cc';
      ctx.font = '800 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, cx, by - 174);
    } else {
      ctx.fillStyle = 'rgba(200, 220, 226, 0.7)';
      ctx.font = '800 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('СУНДУК МЕРТВЕЦА ЗАКРЫТ', cx, by - 150);
    }
    ctx.restore();
  }

  /** Скелет пирата в треуголке: лежит поперёк сундука. */
  drawSkeletonPirate(ctx, x, y, t, tilt = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    const bone = '#e9e3cf';
    const dark = '#b6ae92';
    ctx.strokeStyle = bone;
    ctx.fillStyle = bone;
    ctx.lineCap = 'round';

    // таз и позвоночник
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(26, 2, 9, 7, 0.2, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = bone;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(-16, 0);
    ctx.quadraticCurveTo(4, 5, 24, 2);
    ctx.stroke();
    // рёбра
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 4; i++) {
      const rx = -10 + i * 7;
      ctx.beginPath();
      ctx.moveTo(rx, 1);
      ctx.quadraticCurveTo(rx + 4, -10 - i * 0.6, rx + 9, -1);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(rx + 1, 3);
      ctx.quadraticCurveTo(rx + 5, 12, rx + 9, 4);
      ctx.stroke();
    }
    // руки
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-12, -2);
    ctx.lineTo(-2, 10);
    ctx.lineTo(10, 12);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-12, 2);
    ctx.lineTo(2, 18 + Math.sin(t * 1.6) * 1.2);
    ctx.stroke();
    // ноги
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(32, 0);
    ctx.lineTo(56, 8);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(32, 5);
    ctx.lineTo(54, 17);
    ctx.stroke();
    // суставы
    ctx.fillStyle = bone;
    for (const [jx, jy] of [[-12, -1], [-12, 3], [26, -1], [26, 5], [56, 8], [54, 17], [-2, 10]]) {
      ctx.beginPath();
      ctx.arc(jx, jy, 2.6, 0, TAU);
      ctx.fill();
    }
    // череп и челюсть
    ctx.fillStyle = bone;
    ctx.beginPath();
    ctx.arc(-34, -2, 13, 0, TAU);
    ctx.fill();
    roundRect(ctx, -43, 4, 17, 9, 3);
    ctx.fill();
    // глазницы и нос
    ctx.fillStyle = '#1c2226';
    ctx.beginPath();
    ctx.arc(-39, -4, 3.6, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-30, -4, 3.6, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-34.6, 1);
    ctx.lineTo(-32, 5);
    ctx.lineTo(-37.2, 5);
    ctx.closePath();
    ctx.fill();
    // зубы
    ctx.strokeStyle = '#8a8268';
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-40 + i * 3.6, 5);
      ctx.lineTo(-40 + i * 3.6, 12);
      ctx.stroke();
    }
    // пиратская треуголка
    ctx.fillStyle = '#211a1c';
    ctx.beginPath();
    ctx.moveTo(-58, -10);
    ctx.quadraticCurveTo(-48, -30, -34, -22);
    ctx.quadraticCurveTo(-20, -30, -10, -10);
    ctx.quadraticCurveTo(-24, -2, -34, -8);
    ctx.quadraticCurveTo(-44, -2, -58, -10);
    ctx.closePath();
    ctx.fill();
    // золотой кант
    ctx.strokeStyle = '#d8a63a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-56, -10);
    ctx.quadraticCurveTo(-44, -3, -34, -9);
    ctx.quadraticCurveTo(-24, -3, -12, -10);
    ctx.stroke();
    // маленький череп на шляпе
    ctx.fillStyle = '#f0e6c8';
    ctx.beginPath();
    ctx.arc(-34, -16, 3.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#211a1c';
    ctx.beginPath();
    ctx.arc(-35.2, -16.4, 1, 0, TAU);
    ctx.arc(-32.8, -16.4, 1, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /** Шторм Занзибара: тучи, ливень, мишень и удар молнии. */
  drawZanzibarStorm(ctx, game, scene, t) {
    const z = game.zanzibar;
    const W = this.worldW;
    const H = this.worldH;
    const wl = scene.waterY;
    const b = z.bolt;

    // общий холодный тон и потемневшее небо
    ctx.save();
    ctx.fillStyle = 'rgba(12, 30, 58, 0.16)';
    ctx.fillRect(-20, -60, W + 40, H + 120);
    const dark = ctx.createLinearGradient(0, -40, 0, wl + 140);
    dark.addColorStop(0, 'rgba(6, 16, 34, 0.66)');
    dark.addColorStop(0.55, 'rgba(10, 30, 55, 0.3)');
    dark.addColorStop(1, 'rgba(10, 30, 55, 0)');
    ctx.fillStyle = dark;
    ctx.fillRect(-20, -60, W + 40, wl + 200);

    // тяжёлые тучи у верха кадра
    for (let i = 0; i < 7; i++) {
      const cx = ((i * 0.19 * W + t * (9 + i * 3)) % (W + 280)) - 140;
      const cy = 36 + (i % 3) * 28 + Math.sin(t * 0.6 + i) * 4;
      ctx.fillStyle = `rgba(18, 30, 50, ${0.42 + (i % 2) * 0.14})`;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 140 + i * 10, 30 + (i % 2) * 8, 0, 0, TAU);
      ctx.ellipse(cx + 76, cy + 10, 96, 22, 0, 0, TAU);
      ctx.fill();
    }

    // косой ливень: все капли одним путём и одним штрихом
    ctx.strokeStyle = 'rgba(190, 224, 244, 0.42)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (let i = 0; i < 64; i++) {
      const x = ((i * 53 + t * 300) % (W + 120)) - 60;
      const y = ((t * 780 + i * 97) % (wl + 90)) - 20;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 9, y + 26);
    }
    ctx.stroke();

    // вспышка после удара
    if (b && b.struck) {
      const k = clamp(1 - (b.t - b.warn) / 0.45, 0, 1);
      if (k > 0) {
        ctx.fillStyle = `rgba(210, 236, 255, ${0.4 * k})`;
        ctx.fillRect(-20, -60, W + 40, H + 120);
      }
    }
    ctx.restore();

    if (!b) return;
    if (!b.struck) {
      // мишень: сюда ударит молния — подведи магнит
      const pulse = 0.5 + 0.5 * Math.sin(t * 18);
      const left = clamp(1 - b.t / b.warn, 0, 1);
      ctx.save();
      ctx.strokeStyle = `rgba(190, 236, 255, ${0.28 + pulse * 0.35})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.moveTo(b.x, 0);
      ctx.lineTo(b.x, wl);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = `rgba(255, 238, 150, ${0.5 + pulse * 0.4})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(b.x, wl, 130, 32, 0, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = 'rgba(10, 24, 44, 0.84)';
      roundRect(ctx, b.x - 98, wl - 88, 196, 23, 11);
      ctx.fill();
      ctx.fillStyle = '#ffe9a0';
      ctx.font = '800 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⚡ МОЛНИЯ! ВЕДИ МАГНИТ', b.x, wl - 72);
      // полоска времени до удара
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      roundRect(ctx, b.x - 60, wl - 58, 120, 7, 3.5);
      ctx.fill();
      ctx.fillStyle = '#ffe081';
      roundRect(ctx, b.x - 60, wl - 58, 120 * left, 7, 3.5);
      ctx.fill();
      ctx.restore();
    } else {
      const age = b.t - b.warn;
      if (age < 0.28) {
        const a = clamp(1 - age / 0.28, 0, 1);
        ctx.save();
        ctx.globalAlpha = a;
        // ветвящаяся молния от неба до воды
        ctx.strokeStyle = 'rgba(255, 250, 210, 0.95)';
        ctx.lineWidth = 6;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.shadowColor = 'rgba(180, 230, 255, 0.95)';
        ctx.shadowBlur = 22;
        let x = b.x;
        ctx.beginPath();
        ctx.moveTo(b.x, -20);
        for (let i = 1; i <= 7; i++) {
          const yy = -20 + ((wl + 20) * i) / 7;
          x = b.x + Math.sin(i * 2.7 + b.seed * 6) * (16 - i * 0.8);
          ctx.lineTo(x, yy);
        }
        ctx.stroke();
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
        ctx.stroke();
        // отблеск на воде
        const rg = ctx.createRadialGradient(b.x, wl, 2, b.x, wl, 90);
        rg.addColorStop(0, `rgba(220, 244, 255, ${0.6 * a})`);
        rg.addColorStop(1, 'rgba(180, 230, 255, 0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.ellipse(b.x, wl, 90, 26, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  /** Жаркое марево и оранжевая кайма при перегреве. */
  drawMaldivesHeat(ctx, game, scene, t) {
    const heat = game.heat.value;
    if (heat < 55) return;
    const W = this.worldW;
    const H = this.worldH;
    const k = clamp((heat - 55) / 45, 0, 1);

    ctx.save();
    ctx.globalAlpha = 0.1 + k * 0.12;
    ctx.strokeStyle = '#fff2c8';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 7; i++) {
      const y = scene.waterY - 60 + i * 22 + Math.sin(t * 2 + i) * 4;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 40) {
        const yy = y + Math.sin(t * 1.7 + x * 0.02 + i) * 3;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    ctx.restore();

    if (heat >= 90) {
      const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.8);
      v.addColorStop(0, 'rgba(255, 90, 40, 0)');
      v.addColorStop(1, `rgba(255, 80, 30, ${0.16 + k * 0.2})`);
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, W, H);
    }
  }

  /** Судно игрока: лодка, катер, яхта или корабль. */
  drawVessel(ctx, game, scene, t, theme, { x, y, aboard }) {
    const v = game.vessel;
    if (!v) return;

    // Яхта и корабль заметно крупнее лодки и катера.
    const s = v.tier >= 4 ? 2.3 : v.tier === 3 ? 1.85 : 1 + (v.tier - 1) * 0.16;
    const bob = Math.sin(t * 1.6 + (aboard ? 0 : 1.2)) * (aboard ? 1.1 : 1.6);

    ctx.save();
    ctx.translate(x, y + bob);
    ctx.scale(s, s);

    // кильватерный след
    if (aboard && game.sailDir !== 0) {
      ctx.strokeStyle = 'rgba(220, 245, 245, 0.35)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const dir = game.sailDir > 0 ? -1 : 1;
        ctx.beginPath();
        ctx.moveTo(dir * (44 + i * 10), 4 + i * 3);
        ctx.lineTo(dir * (78 + i * 16), 8 + i * 4);
        ctx.stroke();
      }
    }

    // Косметический скин: свой вид, бонусы судна не меняются.
    if (game.vesselSkin && game.vesselSkin.id === 'skin_boat') {
      this.drawRowingBoatSkin(ctx, t, aboard);
    } else if (game.vesselSkin && game.vesselSkin.id === 'skin_motorboat') {
      this.drawMotorboatSkin(ctx, t, aboard);
    } else if (game.vesselSkin && game.vesselSkin.id === 'skin_yacht') {
      this.drawYachtSkin(ctx, t, aboard);
    } else if (game.vesselSkin && game.vesselSkin.id === 'skin_ship') {
      this.drawShipSkin(ctx, t, aboard);
    } else {
      // корпус
      ctx.fillStyle = v.hull;
      ctx.beginPath();
      ctx.moveTo(-42, -10);
      ctx.lineTo(44, -10);
      ctx.quadraticCurveTo(34, 12, 2, 15);
      ctx.quadraticCurveTo(-32, 12, -42, -10);
      ctx.closePath();
      ctx.fill();

      // бортовая полоса
      ctx.fillStyle = v.trim;
      ctx.beginPath();
      ctx.moveTo(-39, -8);
      ctx.lineTo(40, -8);
      ctx.lineTo(38, -3);
      ctx.lineTo(-38, -3);
      ctx.closePath();
      ctx.fill();

      // палуба
      ctx.fillStyle = 'rgba(244, 232, 204, 0.22)';
      ctx.fillRect(-30, -11, 62, 2.4);

      if (v.tier >= 2) {
        // рубка катера
        ctx.fillStyle = v.tier >= 3 ? '#e8e2d2' : '#eef2f5';
        roundRect(ctx, -12, -30, 30, 20, 5);
        ctx.fill();
        ctx.fillStyle = 'rgba(40, 70, 90, 0.55)';
        ctx.fillRect(-8, -26, 22, 8);
      }

      if (v.tier >= 3) {
        // мачта и парус
        ctx.strokeStyle = '#8a6a44';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(2, -12);
        ctx.lineTo(2, -74);
        ctx.stroke();
        ctx.fillStyle = v.sail || '#f2ead6';
        ctx.beginPath();
        ctx.moveTo(4, -70);
        ctx.quadraticCurveTo(34, -46, 6, -20);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(120, 100, 70, 0.5)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      if (v.tier >= 4) {
        ctx.strokeStyle = '#8a6a44';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-26, -12);
        ctx.lineTo(-26, -60);
        ctx.moveTo(-42, -34);
        ctx.lineTo(-12, -34);
        ctx.stroke();
        ctx.fillStyle = v.sail || '#e8dcc0';
        ctx.beginPath();
        ctx.moveTo(-24, -58);
        ctx.quadraticCurveTo(-6, -42, -24, -26);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = v.trim;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-46, -12);
        ctx.quadraticCurveTo(-60, -20, -58, -26);
        ctx.stroke();
      }
    }

    // лебёдка на корме: покупается в магазине и видна на любом судне
    if (game.ownedGear && game.ownedGear.has('gear_winch')) {
      ctx.save();
      ctx.translate(-26, -15);
      // станина
      ctx.fillStyle = '#5f6b74';
      roundRect(ctx, -9, -4, 18, 12, 3);
      ctx.fill();
      // барабан с тросом
      ctx.fillStyle = '#8b98a2';
      roundRect(ctx, -9, -4, 18, 3, 1.5);
      ctx.fill();
      ctx.fillStyle = '#39434a';
      ctx.beginPath();
      ctx.ellipse(0, -8, 7, 3.2, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(228, 214, 180, 0.85)';
      ctx.lineWidth = 1.2;
      for (let i = -4; i <= 4; i += 2.6) {
        ctx.beginPath();
        ctx.moveTo(i, -10.4);
        ctx.lineTo(i, -5.6);
        ctx.stroke();
      }
      // рукоять
      ctx.strokeStyle = '#c8ccd2';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(6, -3);
      ctx.lineTo(11, -8);
      ctx.stroke();
      ctx.fillStyle = '#c4502f';
      ctx.beginPath();
      ctx.arc(11.6, -8.6, 2, 0, TAU);
      ctx.fill();
      // трос к носу
      ctx.strokeStyle = 'rgba(228, 214, 180, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-4, -8);
      ctx.quadraticCurveTo(12, -18, 30, -13);
      ctx.stroke();
      ctx.restore();
    }

    // швартовый конец, если судно у берега
    if (!aboard) {
      ctx.strokeStyle = 'rgba(230, 210, 170, 0.7)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-40, -10);
      ctx.quadraticCurveTo(scene.shoreX - 2, y - 24, scene.shoreX + 2, scene.bankY + 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  /** Скин лодки «Вёсельная лодка»: зелёный корпус, вёсла, эмблема-магнит и молнии. */
  drawRowingBoatSkin(ctx, t, aboard) {
    // неоновое зелёное свечение на воде под корпусом
    const glowPulse = 0.14 + Math.sin(t * 2) * 0.04;
    const waterGlow = ctx.createRadialGradient(0, 12, 2, 0, 12, 46);
    waterGlow.addColorStop(0, `rgba(90, 255, 80, ${glowPulse})`);
    waterGlow.addColorStop(1, 'rgba(90, 255, 80, 0)');
    ctx.fillStyle = waterGlow;
    ctx.beginPath();
    ctx.ellipse(0, 12, 46, 7, 0, 0, TAU);
    ctx.fill();

    // вёсла: два весла по диагонали с ярко-зелёными лопастями
    const oar = (dir) => {
      ctx.save();
      ctx.scale(dir, 1);
      ctx.strokeStyle = '#3a4044';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(4, -14);
      ctx.lineTo(38, 10);
      ctx.stroke();
      ctx.fillStyle = '#56e63a';
      ctx.beginPath();
      ctx.moveTo(34, 6);
      ctx.quadraticCurveTo(46, 2, 54, 10);
      ctx.quadraticCurveTo(50, 18, 40, 16);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(20, 70, 20, 0.5)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#3a4044';
      ctx.beginPath();
      ctx.arc(4, -14, 2.4, 0, TAU);
      ctx.fill();
      ctx.restore();
    };
    oar(1);
    oar(-1);

    // зелёный корпус
    ctx.fillStyle = '#2fbf3f';
    ctx.beginPath();
    ctx.moveTo(-48, -13);
    ctx.lineTo(46, -11);
    ctx.quadraticCurveTo(44, 4, 30, 14);
    ctx.quadraticCurveTo(2, 18, -32, 14);
    ctx.quadraticCurveTo(-46, 7, -48, -13);
    ctx.closePath();
    ctx.fill();

    // тёмная нижняя часть и киль
    ctx.fillStyle = '#0f3a1c';
    ctx.beginPath();
    ctx.moveTo(-45, 4);
    ctx.lineTo(42, 3);
    ctx.quadraticCurveTo(40, 9, 30, 14);
    ctx.quadraticCurveTo(2, 18, -32, 14);
    ctx.quadraticCurveTo(-41, 10, -45, 4);
    ctx.closePath();
    ctx.fill();

    // камуфляжные пятна на борту
    ctx.fillStyle = '#1c7a2c';
    ctx.beginPath();
    ctx.moveTo(-38, -10);
    ctx.quadraticCurveTo(-26, -6, -22, -9);
    ctx.quadraticCurveTo(-28, -2, -36, -3);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(10, -8);
    ctx.quadraticCurveTo(24, -6, 34, -8);
    ctx.quadraticCurveTo(28, -1, 14, -2);
    ctx.closePath();
    ctx.fill();

    // неоновая окантовка борта
    ctx.strokeStyle = '#6cff3f';
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-47, -11);
    ctx.lineTo(45, -9);
    ctx.stroke();

    // тёмный внутренний борт и банки
    ctx.fillStyle = '#1c2a1c';
    ctx.beginPath();
    ctx.moveTo(-43, -13);
    ctx.lineTo(44, -11);
    ctx.lineTo(41, -7.5);
    ctx.lineTo(-41, -9);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#4a4034';
    roundRect(ctx, -28, -10, 16, 3, 1.4);
    ctx.fill();
    roundRect(ctx, -4, -9.4, 18, 3, 1.4);
    ctx.fill();

    // эмблема-магнит и молнии на борту
    const mx = 24;
    const my = -2;
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#e23b2e';
    ctx.beginPath();
    ctx.moveTo(mx - 4.6, my - 5);
    ctx.lineTo(mx - 4.6, my);
    ctx.stroke();
    ctx.strokeStyle = '#2a7be0';
    ctx.beginPath();
    ctx.moveTo(mx + 4.6, my - 5);
    ctx.lineTo(mx + 4.6, my);
    ctx.arc(mx, my, 4.6, 0, Math.PI, false);
    ctx.stroke();
    ctx.fillStyle = '#e8e8e8';
    ctx.fillRect(mx - 5.6, my - 6, 2, 2.2);
    ctx.fillRect(mx + 3.6, my - 6, 2, 2.2);
    ctx.fillStyle = '#ffd21e';
    ctx.beginPath();
    ctx.moveTo(4, -4);
    ctx.lineTo(0, 1.6);
    ctx.lineTo(3, 1.6);
    ctx.lineTo(1, 6);
    ctx.lineTo(7, -1.4);
    ctx.lineTo(4, -1.4);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(11, -4);
    ctx.lineTo(7, 1.6);
    ctx.lineTo(10, 1.6);
    ctx.lineTo(8, 6);
    ctx.lineTo(14, -1.4);
    ctx.lineTo(11, -1.4);
    ctx.closePath();
    ctx.fill();
  }

  /** Скин катера «Неоновый катер»: синий корпус с пламенем и неоновой подсветкой. */
  drawMotorboatSkin(ctx, t, aboard) {
    // неоновое голубое свечение на воде
    const glowPulse = 0.18 + Math.sin(t * 2.2) * 0.05;
    const waterGlow = ctx.createRadialGradient(0, 14, 2, 0, 14, 52);
    waterGlow.addColorStop(0, `rgba(40, 160, 255, ${glowPulse})`);
    waterGlow.addColorStop(1, 'rgba(40, 160, 255, 0)');
    ctx.fillStyle = waterGlow;
    ctx.beginPath();
    ctx.ellipse(0, 14, 52, 8, 0, 0, TAU);
    ctx.fill();

    // корпус
    ctx.fillStyle = '#0d2f8f';
    ctx.beginPath();
    ctx.moveTo(-50, -13);
    ctx.lineTo(48, -11);
    ctx.quadraticCurveTo(46, 4, 32, 15);
    ctx.quadraticCurveTo(4, 19, -30, 15);
    ctx.quadraticCurveTo(-46, 8, -50, -13);
    ctx.closePath();
    ctx.fill();

    // тёмная нижняя часть
    ctx.fillStyle = '#061a44';
    ctx.beginPath();
    ctx.moveTo(-46, 5);
    ctx.lineTo(44, 4);
    ctx.quadraticCurveTo(42, 10, 32, 15);
    ctx.quadraticCurveTo(4, 19, -30, 15);
    ctx.quadraticCurveTo(-41, 11, -46, 5);
    ctx.closePath();
    ctx.fill();

    // языки пламени на борту
    ctx.fillStyle = '#2a7bff';
    ctx.beginPath();
    ctx.moveTo(-44, 1);
    ctx.quadraticCurveTo(-34, -7, -24, -1);
    ctx.quadraticCurveTo(-16, -8, -6, 0);
    ctx.quadraticCurveTo(-14, 4, -24, 2);
    ctx.quadraticCurveTo(-34, 6, -44, 1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#4fb0ff';
    ctx.beginPath();
    ctx.moveTo(8, 2);
    ctx.quadraticCurveTo(18, -6, 28, 0);
    ctx.quadraticCurveTo(38, -4, 44, 3);
    ctx.quadraticCurveTo(32, 7, 22, 4);
    ctx.quadraticCurveTo(14, 7, 8, 2);
    ctx.closePath();
    ctx.fill();

    // неоновая голубая полоса по борту
    ctx.save();
    ctx.shadowColor = '#2ad9ff';
    ctx.shadowBlur = 6;
    ctx.strokeStyle = '#39dcff';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-48, -8);
    ctx.quadraticCurveTo(-26, -9, 0, -8.4);
    ctx.quadraticCurveTo(24, -7.6, 45, -8);
    ctx.stroke();
    ctx.restore();

    // палуба
    ctx.fillStyle = '#16264a';
    ctx.beginPath();
    ctx.moveTo(-48, -13);
    ctx.lineTo(48, -11);
    ctx.lineTo(45, -8);
    ctx.lineTo(-46, -10);
    ctx.closePath();
    ctx.fill();

    // лобовое стекло
    ctx.fillStyle = '#0c1c34';
    ctx.beginPath();
    ctx.moveTo(-22, -13);
    ctx.lineTo(-14, -27);
    ctx.lineTo(12, -29);
    ctx.lineTo(20, -13);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#39dcff';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = 'rgba(130, 210, 255, 0.28)';
    ctx.beginPath();
    ctx.moveTo(-18, -15);
    ctx.lineTo(-12, -25.6);
    ctx.lineTo(-4, -26);
    ctx.lineTo(-6, -15);
    ctx.closePath();
    ctx.fill();

    // сиденья
    ctx.fillStyle = '#1c2a48';
    roundRect(ctx, -6, -25, 9, 11, 2);
    ctx.fill();
    roundRect(ctx, 6, -25, 9, 11, 2);
    ctx.fill();

    // дуга-каркас на корме
    ctx.strokeStyle = '#1f4fa8';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(10, -14);
    ctx.lineTo(16, -34);
    ctx.lineTo(34, -34);
    ctx.lineTo(36, -14);
    ctx.stroke();
    ctx.strokeStyle = '#39dcff';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(16.4, -33);
    ctx.lineTo(33.6, -33);
    ctx.stroke();

    // эмблема-магнит и молнии на борту
    const mx = 28;
    const my = -1;
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#e23b2e';
    ctx.beginPath();
    ctx.moveTo(mx - 4.8, my - 5);
    ctx.lineTo(mx - 4.8, my);
    ctx.stroke();
    ctx.strokeStyle = '#2a7be0';
    ctx.beginPath();
    ctx.moveTo(mx + 4.8, my - 5);
    ctx.lineTo(mx + 4.8, my);
    ctx.arc(mx, my, 4.8, 0, Math.PI, false);
    ctx.stroke();
    ctx.fillStyle = '#e8e8e8';
    ctx.fillRect(mx - 5.8, my - 6.2, 2, 2.2);
    ctx.fillRect(mx + 3.8, my - 6.2, 2, 2.2);
    ctx.fillStyle = '#ffd21e';
    ctx.beginPath();
    ctx.moveTo(4, -6);
    ctx.lineTo(-1, 0);
    ctx.lineTo(2.4, 0);
    ctx.lineTo(0, 5);
    ctx.lineTo(7, -2.4);
    ctx.lineTo(3.6, -2.4);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(11, -6);
    ctx.lineTo(6, 0);
    ctx.lineTo(9.4, 0);
    ctx.lineTo(7, 5);
    ctx.lineTo(14, -2.4);
    ctx.lineTo(10.6, -2.4);
    ctx.closePath();
    ctx.fill();
  }

  /** Скин яхты: белый корпус с синей волной, золотые перила и флаг с якорем. */
  drawYachtSkin(ctx, t, aboard) {
    // белая надводная часть корпуса
    ctx.fillStyle = '#f2f5f9';
    ctx.beginPath();
    ctx.moveTo(-48, -13);
    ctx.lineTo(48, -11);
    ctx.quadraticCurveTo(46, 2, 30, 13);
    ctx.quadraticCurveTo(4, 17, -34, 12);
    ctx.quadraticCurveTo(-46, 3, -48, -13);
    ctx.closePath();
    ctx.fill();

    // синяя нижняя часть корпуса
    ctx.fillStyle = '#173a70';
    ctx.beginPath();
    ctx.moveTo(-46, -6);
    ctx.lineTo(47, -5);
    ctx.quadraticCurveTo(42, 5, 30, 13);
    ctx.quadraticCurveTo(4, 17, -34, 12);
    ctx.quadraticCurveTo(-43, 5, -46, -6);
    ctx.closePath();
    ctx.fill();

    // белая волна на борту
    ctx.fillStyle = '#eaf1f8';
    ctx.beginPath();
    ctx.moveTo(-40, -1);
    ctx.quadraticCurveTo(-16, 1, 2, -3);
    ctx.quadraticCurveTo(20, -7, 42, -6);
    ctx.lineTo(40, -2.6);
    ctx.quadraticCurveTo(20, -3.4, 4, 0.6);
    ctx.quadraticCurveTo(-16, 4.6, -38, 2.6);
    ctx.closePath();
    ctx.fill();

    // золотая полоса у носа и якорь
    ctx.fillStyle = '#d7a94a';
    ctx.beginPath();
    ctx.moveTo(-47, -8);
    ctx.lineTo(-36, -8);
    ctx.lineTo(-35, -6);
    ctx.lineTo(-46, -6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#d7a94a';
    ctx.lineWidth = 1.3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-30, -5);
    ctx.lineTo(-30, 0.6);
    ctx.moveTo(-32.6, -3);
    ctx.lineTo(-27.4, -3);
    ctx.moveTo(-32.6, 0.2);
    ctx.quadraticCurveTo(-30, 2.8, -27.4, 0.2);
    ctx.stroke();

    // светящаяся полоса-иллюминатор
    ctx.fillStyle = 'rgba(150, 232, 255, 0.92)';
    roundRect(ctx, 20, -3.6, 9, 1.8, 0.9);
    ctx.fill();

    // тиковая палуба на носу
    ctx.fillStyle = '#c79a62';
    ctx.beginPath();
    ctx.moveTo(-48, -13);
    ctx.lineTo(-16, -14);
    ctx.lineTo(-12, -11);
    ctx.lineTo(44, -10);
    ctx.lineTo(44, -8);
    ctx.lineTo(-46, -8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(96, 62, 28, 0.35)';
    ctx.lineWidth = 0.7;
    for (let x = -42; x < -16; x += 6) {
      ctx.beginPath();
      ctx.moveTo(x, -13.2);
      ctx.lineTo(x + 2, -8.4);
      ctx.stroke();
    }

    // белая рубка
    ctx.fillStyle = '#f7f9fc';
    ctx.beginPath();
    ctx.moveTo(-14, -12);
    ctx.quadraticCurveTo(-12, -26, -6, -29);
    ctx.lineTo(24, -29);
    ctx.quadraticCurveTo(30, -27, 33, -21);
    ctx.lineTo(36, -10);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(120, 140, 165, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-14, -12);
    ctx.quadraticCurveTo(-12, -26, -6, -29);
    ctx.stroke();

    // лобовое и боковые стёкла
    ctx.fillStyle = '#1c344e';
    ctx.beginPath();
    ctx.moveTo(-10, -15);
    ctx.quadraticCurveTo(-9, -22, -5, -26);
    ctx.lineTo(3, -26);
    ctx.lineTo(2, -15);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(6, -15);
    ctx.lineTo(7, -26);
    ctx.lineTo(22, -26);
    ctx.quadraticCurveTo(26, -24, 28, -20);
    ctx.lineTo(30, -15);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(150, 220, 245, 0.25)';
    ctx.beginPath();
    ctx.moveTo(-8, -17);
    ctx.quadraticCurveTo(-7, -22, -4, -24.5);
    ctx.lineTo(-1, -24.5);
    ctx.lineTo(-2, -17);
    ctx.closePath();
    ctx.fill();

    // верхняя палуба с тентом и золотыми перилами
    ctx.fillStyle = '#f7f9fc';
    roundRect(ctx, 0, -37, 24, 8, 3);
    ctx.fill();
    ctx.fillStyle = '#c79a62';
    roundRect(ctx, 3, -36.5, 18, 2.4, 1.2);
    ctx.fill();
    ctx.strokeStyle = '#d7a94a';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(1, -42);
    ctx.lineTo(23, -42);
    for (const x of [2, 9, 16, 22]) {
      ctx.moveTo(x, -42);
      ctx.lineTo(x, -37.5);
    }
    ctx.stroke();

    // белая арка с радаром
    ctx.fillStyle = '#eef2f7';
    ctx.beginPath();
    ctx.moveTo(16, -36);
    ctx.lineTo(23, -36);
    ctx.lineTo(21.5, -52);
    ctx.lineTo(17.5, -52);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f7f9fc';
    ctx.beginPath();
    ctx.ellipse(19.5, -54, 5, 2.2, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#dfe6ef';
    roundRect(ctx, 17, -57.5, 5, 3.6, 1.6);
    ctx.fill();

    // флаг с якорем, слегка колышется
    ctx.strokeStyle = '#dfe6ef';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(24, -54);
    ctx.lineTo(24, -70);
    ctx.stroke();
    ctx.fillStyle = '#1c3f7a';
    const wave = Math.sin(t * 3) * 1.2;
    ctx.beginPath();
    ctx.moveTo(24, -70);
    ctx.quadraticCurveTo(32, -71 + wave, 39, -66 + wave);
    ctx.lineTo(24, -60);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(28.5, -66.8);
    ctx.lineTo(28.5, -62.8);
    ctx.moveTo(26.8, -65.6);
    ctx.lineTo(30.2, -65.6);
    ctx.moveTo(26.6, -63.4);
    ctx.quadraticCurveTo(28.5, -61.4, 30.4, -63.4);
    ctx.stroke();

    // спасательный круг на борту
    ctx.fillStyle = '#f7f9fc';
    ctx.beginPath();
    ctx.arc(33, -17, 4.2, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#e8552f';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(33, -17, 3, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = '#f7f9fc';
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 4; i++) {
      const a = Math.PI * 0.25 + i * (Math.PI / 2);
      ctx.beginPath();
      ctx.arc(33, -17, 3, a - 0.28, a + 0.28);
      ctx.stroke();
    }
    ctx.fillStyle = '#f7f9fc';
    ctx.beginPath();
    ctx.arc(33, -17, 1.5, 0, TAU);
    ctx.fill();

    // золотые леера на носу
    ctx.strokeStyle = '#d7a94a';
    ctx.lineWidth = 1.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-47, -21);
    ctx.lineTo(-15, -21);
    for (const x of [-45, -37, -29, -21, -15]) {
      ctx.moveTo(x, -21);
      ctx.lineTo(x, x === -15 ? -14 : -13);
    }
    ctx.stroke();
  }

  /** Скин корабля «Неоновый магнит»: тёмный корпус, неон и эмблемы-магниты. */
  drawShipSkin(ctx, t, aboard) {
    ctx.save();
    const glow = (color, blur = 7) => {
      ctx.shadowColor = color;
      ctx.shadowBlur = blur;
    };
    const noGlow = () => {
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
    };

    // Мягкое неоновое пятно на воде под кормой.
    const pulse = 0.16 + Math.sin(t * 2.2) * 0.05;
    const waterGlow = ctx.createRadialGradient(4, 15, 2, 4, 15, 58);
    waterGlow.addColorStop(0, `rgba(70, 210, 255, ${pulse})`);
    waterGlow.addColorStop(0.45, `rgba(255, 60, 210, ${pulse * 0.55})`);
    waterGlow.addColorStop(1, 'rgba(255, 60, 210, 0)');
    ctx.fillStyle = waterGlow;
    ctx.beginPath();
    ctx.ellipse(4, 15, 58, 8, 0, 0, TAU);
    ctx.fill();

    // Тёмный корпус.
    ctx.fillStyle = '#181a2b';
    ctx.beginPath();
    ctx.moveTo(-55, -13);
    ctx.lineTo(55, -11);
    ctx.quadraticCurveTo(53, 3, 36, 14);
    ctx.quadraticCurveTo(8, 18, -26, 15);
    ctx.quadraticCurveTo(-48, 11, -55, -13);
    ctx.closePath();
    ctx.fill();

    // Тёмная нижняя часть и киль.
    ctx.fillStyle = '#0d0e1a';
    ctx.beginPath();
    ctx.moveTo(-48, 5);
    ctx.lineTo(50, 4);
    ctx.quadraticCurveTo(48, 9, 36, 14);
    ctx.quadraticCurveTo(8, 18, -26, 15);
    ctx.quadraticCurveTo(-42, 12, -48, 5);
    ctx.closePath();
    ctx.fill();

    // Неоновая полоса по борту: розовая на носу, голубая к корме.
    const strip = ctx.createLinearGradient(-54, 0, 55, 4);
    strip.addColorStop(0, '#ff2bd6');
    strip.addColorStop(0.42, '#ff3bd4');
    strip.addColorStop(0.58, '#2ad9ff');
    strip.addColorStop(1, '#27c8ff');
    glow('#2ad9ff', 6);
    ctx.strokeStyle = strip;
    ctx.lineWidth = 2.3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-52, -3);
    ctx.quadraticCurveTo(-34, 1.4, -10, 2.2);
    ctx.quadraticCurveTo(18, 3.4, 40, 5.6);
    ctx.stroke();
    noGlow();

    // Палуба.
    ctx.fillStyle = '#2b2f47';
    ctx.beginPath();
    ctx.moveTo(-55, -13);
    ctx.lineTo(55, -11);
    ctx.lineTo(52, -8);
    ctx.lineTo(-51, -9.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(140, 160, 200, 0.35)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(-51, -9.5);
    ctx.lineTo(52, -8);
    ctx.stroke();

    // Кормовые ящики с розовой подсветкой.
    ctx.fillStyle = '#30344f';
    roundRect(ctx, 39, -25, 10, 13, 2);
    ctx.fill();
    ctx.fillStyle = '#252840';
    roundRect(ctx, 48, -21, 6, 9, 1.6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(160, 175, 215, 0.3)';
    ctx.lineWidth = 0.7;
    ctx.strokeRect(39.5, -24.5, 9, 12);
    glow('#ff2bd6', 5);
    ctx.strokeStyle = '#ff2bd6';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(39, -25);
    ctx.lineTo(49, -25);
    ctx.stroke();
    noGlow();
    ctx.fillStyle = '#3c4160';
    roundRect(ctx, 41, -21, 6, 5, 1);
    ctx.fill();

    // Рубка: угловатый тёмный силуэт.
    ctx.fillStyle = '#252940';
    ctx.beginPath();
    ctx.moveTo(-17, -12);
    ctx.lineTo(-10, -31);
    ctx.lineTo(20, -35);
    ctx.lineTo(34, -26);
    ctx.lineTo(40, -12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#353a58';
    ctx.beginPath();
    ctx.moveTo(-10, -31);
    ctx.lineTo(20, -35);
    ctx.lineTo(34, -26);
    ctx.lineTo(31, -24);
    ctx.lineTo(19, -32);
    ctx.lineTo(-7, -28.6);
    ctx.closePath();
    ctx.fill();

    // Лобовое стекло.
    const glass = ctx.createLinearGradient(0, -28, 0, -15);
    glass.addColorStop(0, '#1a556b');
    glass.addColorStop(1, '#0c2233');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.moveTo(-11, -16);
    ctx.lineTo(-6.5, -28);
    ctx.lineTo(3, -28);
    ctx.lineTo(1.6, -16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(120, 225, 255, 0.25)';
    ctx.beginPath();
    ctx.moveTo(-9, -18);
    ctx.lineTo(-5.5, -26.5);
    ctx.lineTo(-2, -26.5);
    ctx.lineTo(-3, -18);
    ctx.closePath();
    ctx.fill();

    // Боковое окно.
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.moveTo(5.6, -16);
    ctx.lineTo(7, -28);
    ctx.lineTo(19, -29.4);
    ctx.lineTo(29, -23.6);
    ctx.lineTo(32, -16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(120, 225, 255, 0.22)';
    ctx.beginPath();
    ctx.moveTo(8.5, -18);
    ctx.lineTo(9.4, -26.4);
    ctx.lineTo(13, -26.8);
    ctx.lineTo(12, -18);
    ctx.closePath();
    ctx.fill();

    // Неоновая рамка окон.
    glow('#2ad9ff', 6);
    ctx.strokeStyle = '#39dcff';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(1.6, -16);
    ctx.lineTo(3, -28);
    ctx.lineTo(19, -29.4);
    ctx.lineTo(29, -23.6);
    ctx.lineTo(32, -16);
    ctx.stroke();
    noGlow();

    // Розовый неоновый кант по крыше рубки.
    glow('#ff2bd6', 7);
    ctx.strokeStyle = '#ff39da';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(-9, -31.2);
    ctx.lineTo(20, -35.2);
    ctx.stroke();
    noGlow();

    // Ходовая рубка и антенна.
    ctx.fillStyle = '#2d314c';
    ctx.beginPath();
    ctx.moveTo(6, -34.6);
    ctx.lineTo(8, -43);
    ctx.lineTo(17, -44);
    ctx.lineTo(20, -35.2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#3c4265';
    ctx.beginPath();
    ctx.moveTo(8, -43);
    ctx.lineTo(17, -44);
    ctx.lineTo(17.6, -41.8);
    ctx.lineTo(8.8, -41);
    ctx.closePath();
    ctx.fill();
    glow('#2ad9ff', 6);
    ctx.strokeStyle = '#46e2ff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(9.4, -39.8);
    ctx.lineTo(15.6, -40.4);
    ctx.stroke();
    noGlow();
    ctx.strokeStyle = '#9aa3c7';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(12.4, -44);
    ctx.lineTo(12.4, -62);
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(12.4, -55);
    ctx.lineTo(16.4, -55);
    ctx.moveTo(12.4, -50);
    ctx.lineTo(9.6, -50);
    ctx.stroke();
    ctx.fillStyle = '#ff39da';
    ctx.beginPath();
    ctx.arc(12.4, -63, 1.5, 0, TAU);
    ctx.fill();

    // Эмблема-магнит на борту рубки.
    const uPath = (cx, cy, r, top) => {
      ctx.beginPath();
      ctx.moveTo(cx - r, top);
      ctx.lineTo(cx - r, cy);
      ctx.arc(cx, cy, r, Math.PI, 0, false);
      ctx.lineTo(cx + r, top);
    };
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.1;
    glow('#2ad9ff', 6);
    ctx.strokeStyle = '#2ad9ff';
    uPath(24.4, -23.2, 2.5, -28.4);
    ctx.stroke();
    glow('#ff2bd6', 6);
    ctx.strokeStyle = '#ff2bd6';
    ctx.beginPath();
    ctx.moveTo(21.9, -28.4);
    ctx.lineTo(21.9, -23.2);
    ctx.arc(24.4, -23.2, 2.5, Math.PI, Math.PI / 2, false);
    ctx.stroke();
    noGlow();

    // Большая эмблема-магнит на носу.
    ctx.lineWidth = 3.2;
    glow('#2ad9ff', 8);
    ctx.strokeStyle = '#2ad9ff';
    uPath(-36, -18, 4.2, -24.8);
    ctx.stroke();
    glow('#ff2bd6', 8);
    ctx.strokeStyle = '#ff2bd6';
    ctx.beginPath();
    ctx.moveTo(-40.2, -24.8);
    ctx.lineTo(-40.2, -18);
    ctx.arc(-36, -18, 4.2, Math.PI, Math.PI / 2, false);
    ctx.stroke();
    noGlow();

    // Розовые леера на носу.
    glow('#ff2bd6', 5);
    ctx.strokeStyle = '#ff39da';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-52, -22);
    ctx.lineTo(-18, -23.4);
    for (const x of [-50, -42, -34, -26, -18]) {
      ctx.moveTo(x, x === -18 ? -23.4 : -22.4);
      ctx.lineTo(x, x === -18 ? -13 : -12.2);
    }
    ctx.stroke();
    noGlow();

    // Голубая неоновая линия у кормы.
    glow('#2ad9ff', 6);
    ctx.strokeStyle = '#2ad9ff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(42, -6.4);
    ctx.lineTo(52, -8.4);
    ctx.stroke();
    noGlow();

    ctx.restore();
  }

  /** Мост Амстердама: два настила, перила и дверь с золотым замком. */
  drawAmsterdamBridge(ctx, game, scene, t, theme) {
    const deckY = scene.bankY;
    const nearL = scene.shoreX - 46;
    const nearR = scene.shoreX + scene.waterW * 0.3;
    const farL = scene.worldW - 150;
    const farR = scene.worldW - 8;

    this.drawBridgehead(ctx, nearL, nearR, deckY, t, theme);
    this.drawBridgehead(ctx, farL, farR, deckY, t, theme);

    // После ребуса мост сомкнут — по нему можно ходить туда-сюда.
    if (game.quest.crossed) this.drawBridgeSpan(ctx, nearR - 6, farL + 6, deckY, t, theme);

    this.drawBridgeDoor(ctx, nearR - 8, deckY, game.quest.door, t, theme, false);
    this.drawBridgeDoor(ctx, farL + 8, deckY, game.quest.door, t, theme, true);
  }

  drawBridgehead(ctx, x0, x1, deckY, t, theme) {
    const w = x1 - x0;
    if (w <= 0) return;

    // каменный настил
    const stone = ctx.createLinearGradient(0, deckY - 8, 0, deckY + 16);
    stone.addColorStop(0, '#6c6a60');
    stone.addColorStop(1, '#33322c');
    ctx.fillStyle = stone;
    ctx.fillRect(x0, deckY - 6, w, 18);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.fillRect(x0, deckY + 10, w, 5);

    // арка под настилом
    ctx.strokeStyle = 'rgba(20, 26, 28, 0.55)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc((x0 + x1) / 2, deckY + 16, Math.max(10, w * 0.35), Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();

    // перила
    ctx.strokeStyle = 'rgba(28, 32, 30, 0.9)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x0 + 4, deckY - 30);
    ctx.lineTo(x1 - 4, deckY - 30);
    ctx.stroke();
    ctx.lineWidth = 2;
    for (let x = x0 + 10; x < x1 - 4; x += 18) {
      ctx.beginPath();
      ctx.moveTo(x, deckY - 30);
      ctx.lineTo(x, deckY - 6);
      ctx.stroke();
    }

    // плющ на перилах
    ctx.strokeStyle = 'rgba(74, 112, 62, 0.85)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < Math.ceil(w / 26); i++) {
      const x = x0 + 16 + i * 26;
      ctx.beginPath();
      ctx.moveTo(x, deckY - 28);
      ctx.quadraticCurveTo(x + Math.sin(t * 0.8 + i) * 5, deckY - 18, x + Math.sin(t * 0.6 + i) * 7, deckY - 5);
      ctx.stroke();
    }
  }

  drawBridgeSpan(ctx, x0, x1, deckY, t, theme) {
    const w = x1 - x0;
    if (w <= 0) return;

    const g = ctx.createLinearGradient(0, deckY - 7, 0, deckY + 12);
    g.addColorStop(0, '#8a8578');
    g.addColorStop(0.5, '#5e5a50');
    g.addColorStop(1, '#34322c');
    ctx.fillStyle = g;
    ctx.fillRect(x0, deckY - 7, w, 19);

    // стыки плит
    ctx.strokeStyle = 'rgba(18, 18, 16, 0.42)';
    ctx.lineWidth = 1;
    for (let x = x0 + 20; x < x1; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, deckY - 7);
      ctx.lineTo(x, deckY + 12);
      ctx.stroke();
    }

    // перила
    ctx.strokeStyle = 'rgba(24, 28, 26, 0.92)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(x0 + 4, deckY - 31);
    ctx.lineTo(x1 - 4, deckY - 31);
    ctx.stroke();
    ctx.lineWidth = 2;
    for (let x = x0 + 12; x < x1 - 4; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, deckY - 31);
      ctx.lineTo(x, deckY - 7);
      ctx.stroke();
    }

    // плющ
    ctx.strokeStyle = 'rgba(74, 112, 62, 0.8)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < Math.ceil(w / 40); i++) {
      const x = x0 + 18 + i * 40;
      ctx.beginPath();
      ctx.moveTo(x, deckY - 28);
      ctx.quadraticCurveTo(x + Math.sin(t * 0.8 + i) * 5, deckY - 18, x + Math.sin(t * 0.6 + i) * 6, deckY - 6);
      ctx.stroke();
    }
  }

  /** Кладоискатель выходит на берег и высыпает клады в воду. */
  drawRestocker(ctx, game, scene, t) {
    const r = game.restocker;
    if (!r) return;

    const dur = r.dur;
    const walkIn = Math.min(1, r.t / 0.55);
    const walkOut = r.t > dur - 0.6 ? (r.t - (dur - 0.6)) / 0.6 : 0;
    const onBridge = game.location.id === 'amsterdam';
    const baseX = onBridge ? scene.shoreX + scene.waterW * 0.3 - 34 : scene.shoreX - 74;
    const fallbackX = baseX - 46 * (1 - walkIn) - 70 * walkOut;
    const x = r.x || fallbackX;
    const feet = scene.bankY;
    const tip = r.tip !== undefined ? r.tip : r.t > 0.55 && r.t < 1.9 ? Math.min(1, (r.t - 0.55) / 0.6) : 0;

    ctx.save();
    ctx.translate(x, feet);
    ctx.scale(1.08, 1.08);

    // тёплый ореол, чтобы фигура не терялась на фоне моста
    const halo = ctx.createRadialGradient(0, -46, 4, 0, -46, 48);
    halo.addColorStop(0, 'rgba(255, 200, 120, 0.2)');
    halo.addColorStop(1, 'rgba(255, 180, 80, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, -46, 48, 0, TAU);
    ctx.fill();

    // тень
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 20, 5, 0, 0, TAU);
    ctx.fill();

    // ноги
    ctx.strokeStyle = '#2d3436';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-5, -28);
    ctx.lineTo(-7, -4);
    ctx.moveTo(6, -28);
    ctx.lineTo(8, -4);
    ctx.stroke();
    ctx.lineCap = 'butt';

    // яркая куртка
    ctx.fillStyle = '#d39a3a';
    roundRect(ctx, -15, -58, 30, 31, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 240, 200, 0.55)';
    ctx.fillRect(-15, -48, 30, 3);

    // голова и кепка
    ctx.fillStyle = '#e0aa82';
    ctx.beginPath();
    ctx.arc(0, -68, 10, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#a8432e';
    ctx.beginPath();
    ctx.arc(0, -71, 10.5, Math.PI, TAU);
    ctx.fill();
    ctx.fillRect(-12, -72, 16, 3);

    // мешок и высыпающиеся клады
    ctx.save();
    ctx.translate(14, -42);
    ctx.scale(1.16, 1.16);
    ctx.rotate(-0.5 - tip * 0.9);
    ctx.fillStyle = '#9a7a4a';
    ctx.beginPath();
    ctx.moveTo(-3, -12);
    ctx.quadraticCurveTo(11, -12, 13, 2);
    ctx.quadraticCurveTo(6, 12, -4, 8);
    ctx.quadraticCurveTo(-9, -2, -3, -12);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.beginPath();
    ctx.ellipse(4, -4, 7, 4, 0.2, 0, TAU);
    ctx.fill();
    ctx.restore();

    if (tip > 0.25) {
      for (let i = 0; i < 7; i++) {
        const p = (r.t * 2.2 + i * 0.13) % 1;
        const gx = x + 20 + i * 2.4 + Math.sin(t * 3 + i) * 2;
        const gy = feet - 44 + p * 40;
        ctx.fillStyle = `rgba(255, 214, 120, ${0.85 - p * 0.55})`;
        ctx.beginPath();
        ctx.arc(gx, gy, 1.8 + (i % 2) * 0.8, 0, TAU);
        ctx.fill();
      }
    }

    // подпись
    if (r.t > 0.4 && r.t < dur - 0.5) {
      ctx.fillStyle = 'rgba(255, 226, 168, 0.9)';
      ctx.font = '800 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('клады!', x + 6, feet - 96);
    }

    ctx.restore();
  }

  /** Летящий и тонущий мусор из мешка кладоискателя. */
  drawTrash(ctx, game) {
    if (!game.trash || !game.trash.length) return;

    for (const p of game.trash) {
      const s = p.size;
      ctx.save();
      ctx.globalAlpha = p.phase === 'fall' ? 1 : Math.max(0, p.alpha);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.shadowColor = 'rgba(225, 245, 250, 0.55)';
      ctx.shadowBlur = 7;

      switch (p.kind) {
        case 'can': {
          ctx.fillStyle = '#aeb9bd';
          roundRect(ctx, -s * 0.42, -s * 0.6, s * 0.84, s * 1.2, s * 0.18);
          ctx.fill();
          ctx.fillStyle = '#c94a3a';
          ctx.fillRect(-s * 0.42, -s * 0.16, s * 0.84, s * 0.28);
          ctx.fillStyle = 'rgba(255,255,255,0.4)';
          ctx.fillRect(-s * 0.3, -s * 0.5, s * 0.1, s);
          break;
        }
        case 'bottle': {
          ctx.fillStyle = 'rgba(78, 132, 96, 0.92)';
          roundRect(ctx, -s * 0.3, -s * 0.42, s * 0.6, s * 1.02, s * 0.16);
          ctx.fill();
          ctx.fillRect(-s * 0.12, -s * 0.78, s * 0.24, s * 0.4);
          ctx.fillStyle = '#d8c86a';
          ctx.fillRect(-s * 0.14, -s * 0.86, s * 0.28, s * 0.1);
          ctx.fillStyle = 'rgba(255,255,255,0.3)';
          ctx.fillRect(-s * 0.2, -s * 0.28, s * 0.09, s * 0.7);
          break;
        }
        case 'boot': {
          ctx.fillStyle = '#2c3438';
          ctx.beginPath();
          ctx.moveTo(-s * 0.22, -s * 0.56);
          ctx.lineTo(s * 0.16, -s * 0.56);
          ctx.lineTo(s * 0.16, s * 0.12);
          ctx.quadraticCurveTo(s * 0.16, s * 0.42, s * 0.48, s * 0.44);
          ctx.lineTo(s * 0.44, s * 0.62);
          ctx.lineTo(-s * 0.3, s * 0.62);
          ctx.lineTo(-s * 0.26, s * 0.16);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.16)';
          ctx.fillRect(-s * 0.2, -s * 0.5, s * 0.1, s * 0.9);
          break;
        }
        case 'tire': {
          ctx.strokeStyle = '#2a2e30';
          ctx.lineWidth = s * 0.3;
          ctx.beginPath();
          ctx.arc(0, 0, s * 0.5, 0, TAU);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(180, 170, 150, 0.25)';
          ctx.lineWidth = s * 0.07;
          ctx.beginPath();
          ctx.arc(0, 0, s * 0.62, 0, TAU);
          ctx.stroke();
          break;
        }
        case 'scrap': {
          ctx.fillStyle = '#8a5a3a';
          ctx.beginPath();
          ctx.moveTo(-s * 0.6, -s * 0.1);
          ctx.lineTo(-s * 0.1, -s * 0.55);
          ctx.lineTo(s * 0.55, -s * 0.2);
          ctx.lineTo(s * 0.4, s * 0.4);
          ctx.lineTo(-s * 0.45, s * 0.5);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(60, 30, 16, 0.6)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          break;
        }
        default: {
          ctx.fillStyle = '#ffd257';
          ctx.shadowColor = 'rgba(255, 210, 90, 0.85)';
          ctx.shadowBlur = 8;
          ctx.beginPath();
          ctx.arc(0, 0, s * 0.42, 0, TAU);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.strokeStyle = 'rgba(140, 90, 20, 0.7)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(0, 0, s * 0.28, 0, TAU);
          ctx.stroke();
        }
      }

      ctx.restore();
    }
  }

  drawBridgeDoor(ctx, x, deckY, open, t, theme, mirror) {
    const dir = mirror ? -1 : 1;
    const w = 30;
    const h = 50;

    ctx.save();
    ctx.translate(x, deckY - 6);
    ctx.scale(dir, 1);

    // тёплый свет из открытой двери
    if (open) {
      const glow = ctx.createRadialGradient(4, -22, 2, 4, -22, 56);
      glow.addColorStop(0, 'rgba(255, 201, 108, 0.5)');
      glow.addColorStop(1, 'rgba(255, 170, 60, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(-50, -80, 100, 90);
    }

    // рама
    ctx.fillStyle = '#2a2620';
    ctx.beginPath();
    ctx.moveTo(-w / 2 - 3, 0);
    ctx.lineTo(-w / 2 - 3, -h + 10);
    ctx.quadraticCurveTo(-w / 2 - 3, -h - 6, 0, -h - 6);
    ctx.quadraticCurveTo(w / 2 + 3, -h - 6, w / 2 + 3, -h + 10);
    ctx.lineTo(w / 2 + 3, 0);
    ctx.closePath();
    ctx.fill();

    if (open) {
      // распахнутая створка
      ctx.fillStyle = '#5a3f28';
      ctx.beginPath();
      ctx.moveTo(-w / 2, 0);
      ctx.lineTo(-w / 2 - 20, -6);
      ctx.lineTo(-w / 2 - 20, -h + 4);
      ctx.lineTo(-w / 2, -h + 10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(12, 10, 8, 0.85)';
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 1, -2);
      ctx.lineTo(w / 2 - 1, -2);
      ctx.lineTo(w / 2 - 1, -h + 10);
      ctx.quadraticCurveTo(0, -h - 2, -w / 2 + 1, -h + 10);
      ctx.closePath();
      ctx.fill();
    } else {
      // закрытая дверь с железными полосами
      const wood = ctx.createLinearGradient(0, -h, 0, 0);
      wood.addColorStop(0, '#6b4a2d');
      wood.addColorStop(1, '#3e2a1b');
      ctx.fillStyle = wood;
      ctx.beginPath();
      ctx.moveTo(-w / 2, 0);
      ctx.lineTo(-w / 2, -h + 10);
      ctx.quadraticCurveTo(0, -h - 2, w / 2, -h + 10);
      ctx.lineTo(w / 2, 0);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(26, 26, 26, 0.75)';
      ctx.lineWidth = 2.6;
      for (const yy of [-12, -30]) {
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 1, yy);
        ctx.lineTo(w / 2 - 1, yy);
        ctx.stroke();
      }

      // замок и замочная скважина
      const pulse = 0.6 + 0.4 * Math.sin(t * 2.4);
      ctx.fillStyle = `rgba(255, 205, 100, ${0.55 + pulse * 0.4})`;
      ctx.beginPath();
      ctx.ellipse(w / 2 - 8, -20, 3.2, 3.2, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 215, 130, 0.9)';
      ctx.fillRect(w / 2 - 8.6, -18, 1.2, 4.4);
    }

    ctx.restore();
  }

  /** Норка бобра у кромки воды. */
  drawBurrow(ctx, game, scene, t, theme) {
    const x = game.burrowX ? game.burrowX() : scene.shoreX + 12;
    const y = scene.waterY + 2;

    ctx.fillStyle = 'rgba(22, 18, 14, 0.92)';
    ctx.beginPath();
    ctx.moveTo(x - 16, y + 6);
    ctx.quadraticCurveTo(x - 14, y - 14, x, y - 15);
    ctx.quadraticCurveTo(x + 14, y - 14, x + 16, y + 6);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(74, 58, 40, 0.75)';
    for (let i = 0; i < 5; i++) {
      const a = Math.PI + (i / 4) * Math.PI;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * 17, y + Math.sin(a) * 8 - 6, 3 + (i % 2), 0, TAU);
      ctx.fill();
    }

    if (game.beaver && game.beaver.mode === 'hidden') {
      ctx.fillStyle = 'rgba(190, 235, 235, 0.35)';
      for (let i = 0; i < 3; i++) {
        const ph = (t * 0.7 + i * 0.37) % 1;
        ctx.globalAlpha = (1 - ph) * 0.6;
        ctx.beginPath();
        ctx.arc(x + 6 + Math.sin(t + i) * 4, y + 4 - ph * 16, 1.6 + ph * 1.6, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  // --- погода и атмосфера -------------------------------------------------

  drawWeather(ctx, game, scene, t, theme) {
    const W = this.worldW;
    const wl = scene.waterY;
    const weather = theme.weather;
    const mode = game.weather ? game.weather.id : null;

    if (mode === 'snow') this.drawSnowfall(ctx, W, wl, t);
    if (mode === 'rain') this.drawRainfall(ctx, W, wl, t);
    if (mode === 'heat') this.drawHeatShimmer(ctx, W, wl, t);
    if (mode === 'frost') this.drawFrostAir(ctx, W, wl, t);

    // Финал раунда Занзибара: шторм, ливень и молнии.
    if (game.isZanzibar && game.zanzibar && game.zanzibar.active && game.zanzibar.storm) {
      this.drawZanzibarStorm(ctx, game, scene, t);
    }

    if (theme.fog) {
      const a = theme.fog;
      for (let i = 0; i < 3; i++) {
        const y = wl - 90 + i * 46 + Math.sin(t * 0.25 + i) * 6;
        const g = ctx.createLinearGradient(0, y - 20, 0, y + 26);
        g.addColorStop(0, 'rgba(210, 225, 225, 0)');
        g.addColorStop(0.5, `rgba(205, 225, 225, ${0.07 * a})`);
        g.addColorStop(1, 'rgba(210, 225, 225, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(-20 + Math.sin(t * 0.15 + i) * 40, y - 24, W + 60, 50);
      }
    }

    if (weather === 'leaves') {
      for (let i = 0; i < 10; i++) {
        const x = ((W * 0.15 + i * 71 + t * (12 + (i % 4) * 5)) % (W + 80)) - 40;
        const y = wl - 210 + ((i * 37 + t * 18) % 240);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(t * 0.9 + i);
        ctx.fillStyle = i % 2 ? 'rgba(210, 150, 60, 0.55)' : 'rgba(180, 110, 45, 0.5)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 4, 2, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    } else if (weather === 'fireflies') {
      for (let i = 0; i < 12; i++) {
        const x = W * (0.2 + (i * 0.063)) + Math.sin(t * 0.5 + i * 1.7) * 34;
        const y = wl - 110 + Math.sin(t * 0.7 + i * 2.3) * 60;
        const glow = ctx.createRadialGradient(x, y, 0, x, y, 10);
        glow.addColorStop(0, 'rgba(220, 240, 140, 0.65)');
        glow.addColorStop(1, 'rgba(200, 230, 120, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(x - 10, y - 10, 20, 20);
        ctx.fillStyle = '#eaf8a0';
        ctx.beginPath();
        ctx.arc(x, y, 1.2, 0, TAU);
        ctx.fill();
      }
    } else if (weather === 'heat') {
      ctx.strokeStyle = 'rgba(255, 250, 220, 0.16)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        for (let x = 0; x < W; x += 18) {
          const y = wl - 30 - i * 26 + Math.sin(x * 0.03 + t * 2 + i) * 3;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    } else if (weather === 'sparkle') {
      for (let i = 0; i < 16; i++) {
        const x = (W * (0.2 + (i * 0.049)) + Math.sin(t * 0.8 + i) * 20) % W;
        const y = wl + 6 + ((i * 13) % 10);
        ctx.globalAlpha = 0.35 + 0.35 * Math.sin(t * 2 + i * 1.3);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x - 3, y);
        ctx.lineTo(x + 3, y);
        ctx.moveTo(x, y - 3);
        ctx.lineTo(x, y + 3);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (weather === 'spray') {
      ctx.fillStyle = 'rgba(235, 255, 255, 0.5)';
      for (let i = 0; i < 8; i++) {
        const x = W - 130 + Math.sin(t * 1.4 + i * 2.2) * 50;
        const y = wl - 30 - ((i * 17 + t * 40) % 90);
        ctx.beginPath();
        ctx.arc(x, y, 1.5, 0, TAU);
        ctx.fill();
      }
    }
  }

  // --- находки -----------------------------------------------------------

  drawSnowfall(ctx, W, wl, t) {
    ctx.save();
    ctx.fillStyle = 'rgba(222, 236, 245, 0.1)';
    ctx.fillRect(0, 0, W, wl + 30);
    for (let i = 0; i < 74; i++) {
      const sp = 0.35 + ((i * 37) % 13) / 13;
      const y = ((t * 42 * sp + i * 97) % (wl + 40)) - 20;
      const x = ((i * 73 + Math.sin(t * 0.6 + i) * 22) % W + W) % W;
      ctx.fillStyle = `rgba(244, 252, 255, ${0.35 + sp * 0.45})`;
      ctx.beginPath();
      ctx.arc(x, y, 1 + sp * 1.9, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  drawRainfall(ctx, W, wl, t) {
    ctx.save();
    ctx.fillStyle = 'rgba(60, 90, 110, 0.14)';
    ctx.fillRect(0, 0, W, wl + 30);
    ctx.strokeStyle = 'rgba(196, 228, 242, 0.34)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 88; i++) {
      const x = ((i * 53 + t * 260) % (W + 80)) - 40;
      const y = ((t * 720 + i * 83) % (wl + 50));
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 6, y + 20);
      ctx.stroke();
    }

    // круги от капель на воде
    ctx.strokeStyle = 'rgba(200, 235, 245, 0.28)';
    for (let i = 0; i < 10; i++) {
      const x = ((i * 121 + t * 30) % W + W) % W;
      const r = 3 + ((i * 17 + t * 90) % 9);
      ctx.beginPath();
      ctx.ellipse(x, wl + 3, r, r * 0.34, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawHeatShimmer(ctx, W, wl, t) {
    ctx.save();
    const g = ctx.createLinearGradient(0, wl - 120, 0, wl + 40);
    g.addColorStop(0, 'rgba(255, 190, 90, 0)');
    g.addColorStop(0.6, 'rgba(255, 200, 110, 0.12)');
    g.addColorStop(1, 'rgba(255, 170, 60, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, wl - 120, W, 160);

    ctx.strokeStyle = 'rgba(255, 235, 190, 0.12)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 8; i++) {
      const x = (i / 8) * W + Math.sin(t * 0.9 + i) * 8;
      ctx.beginPath();
      ctx.moveTo(x, wl - 90);
      ctx.quadraticCurveTo(x + Math.sin(t * 2 + i) * 10, wl - 40, x + Math.sin(t * 1.4 + i) * 6, wl + 4);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawFrostAir(ctx, W, wl, t) {
    ctx.save();
    ctx.fillStyle = 'rgba(180, 220, 245, 0.07)';
    ctx.fillRect(0, 0, W, wl + 20);
    ctx.fillStyle = 'rgba(235, 250, 255, 0.5)';
    for (let i = 0; i < 22; i++) {
      const x = ((i * 71 + Math.sin(t * 0.4 + i) * 14) % W + W) % W;
      const y = ((i * 43 + t * 9) % (wl * 0.8)) + 10;
      ctx.beginPath();
      ctx.arc(x, y, 0.9 + (i % 3) * 0.4, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  // =========================================================================
  //  СВОРОВСКИЕ БОЛОТА: вороны, ольхи, кочки, бобр, водоросли и живность
  // =========================================================================

  /** Дальние мёртвые ольхи, полоса тумана и вороны в небе. */
  drawSwampBackdrop(ctx, game, scene, t, theme) {
    const W = this.worldW;
    const wl = scene.waterY;

    const mist = ctx.createLinearGradient(0, wl - 130, 0, wl + 8);
    mist.addColorStop(0, 'rgba(190,205,160,0)');
    mist.addColorStop(0.62, 'rgba(188,202,158,0.16)');
    mist.addColorStop(1, 'rgba(214,222,178,0.3)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, wl - 130, W, 140);

    ctx.strokeStyle = 'rgba(46,60,40,0.72)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const x = W * (0.28 + i * 0.08) + Math.sin(i * 2.7) * 18;
      const h = 54 + ((i * 31) % 48);
      ctx.lineWidth = 2.6 - (i % 2);
      ctx.beginPath();
      ctx.moveTo(x, wl + 1);
      ctx.lineTo(x + Math.sin(i) * 8, wl - h);
      ctx.stroke();
      if (i % 2 === 0) {
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x + Math.sin(i) * 8, wl - h * 0.7);
        ctx.lineTo(x - 12 + Math.sin(i) * 8, wl - h * 0.86);
        ctx.stroke();
      }
    }
    ctx.lineCap = 'butt';

    const sw = game.swamp;
    if (!sw) return;
    for (const c of sw.crows) {
      const x = c.x * W;
      const y = c.y * wl;
      const flap = Math.sin(c.ph) * 0.55;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(c.s, c.s);
      ctx.strokeStyle = 'rgba(16, 22, 18, 0.82)';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-9, 0);
      ctx.quadraticCurveTo(-5, -6 - flap * 5, 0, 0);
      ctx.quadraticCurveTo(5, -6 - flap * 5, 9, 0);
      ctx.stroke();
      ctx.fillStyle = 'rgba(16,22,18,0.9)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 3.2, 2.2, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  /** Мангровые заросли на дальнем краю лагуны Мальдив. */
  drawMangroves(ctx, W, wl, t, theme) {
    const x0 = W * 0.91;
    for (let i = 0; i < 5; i++) {
      const x = x0 + i * 18;
      const h = 54 + (i % 3) * 16;
      ctx.strokeStyle = 'rgba(52, 82, 52, 0.85)';
      ctx.lineWidth = 3.2 - (i % 2);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, wl + 2);
      ctx.quadraticCurveTo(x - 14, wl - h * 0.4, x - 6, wl - h);
      ctx.stroke();
      // воздушные корни-арки
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x - 4, wl - h * 0.45);
      ctx.quadraticCurveTo(x + 16, wl - 12, x + 24, wl - 2);
      ctx.moveTo(x + 2, wl - h * 0.3);
      ctx.quadraticCurveTo(x - 20, wl - 16, x - 28, wl - 2);
      ctx.stroke();
      // крона
      ctx.fillStyle = 'rgba(46, 88, 52, 0.8)';
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.ellipse(x - 6 + (k - 1) * 14, wl - h - 4 + Math.sin(t * 0.7 + i + k) * 1.6, 16, 10, 0, 0, TAU);
        ctx.fill();
      }
    }
    ctx.lineCap = 'butt';
  }

  /** Водоросли, сомы и пиявки под водой. */
  drawSwampUnderwater(ctx, game, scene, t, theme) {
    const bedY = scene.bedY;
    const patches = game.swampAlgae();

    for (const a of patches) {
      // илистая подушка
      ctx.fillStyle = 'rgba(36, 48, 26, 0.55)';
      ctx.beginPath();
      ctx.ellipse(a.x, bedY - 2, a.w * 0.9, 8, 0, 0, TAU);
      ctx.fill();

      ctx.lineCap = 'round';
      for (let i = 0; i < 9; i++) {
        const k = i / 8 - 0.5;
        const bx = a.x + k * a.w * 1.2;
        const h = 26 + ((i * 17 + a.i * 11) % 44);
        const sway = Math.sin(t * 1.1 + i * 0.9 + a.i) * 7;
        ctx.strokeStyle = i % 3 === 0 ? 'rgba(96, 140, 66, 0.8)' : 'rgba(66, 108, 52, 0.7)';
        ctx.lineWidth = 2.2 + (i % 2);
        ctx.beginPath();
        ctx.moveTo(bx, bedY);
        ctx.quadraticCurveTo(bx + sway * 0.6, bedY - h * 0.6, bx + sway, bedY - h);
        ctx.stroke();
        if (i % 3 === 1) {
          ctx.strokeStyle = 'rgba(86, 126, 58, 0.55)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(bx + sway * 0.5, bedY - h * 0.55);
          ctx.quadraticCurveTo(bx + sway + 12, bedY - h * 0.75, bx + sway + 18, bedY - h * 0.66);
          ctx.stroke();
        }
      }
      ctx.lineCap = 'butt';

      // золотой блик, если в водорослях ещё что-то лежит
      const hasLoot = (game.swamp.algaeStock || []).some(
        (s) => Math.abs(s.frac - a.frac) < 0.03
      );
      if (hasLoot) {
        const pulse = 0.45 + 0.55 * Math.sin(t * 2.4 + a.i * 1.7);
        ctx.fillStyle = `rgba(255, 216, 110, ${0.12 + pulse * 0.16})`;
        ctx.beginPath();
        ctx.ellipse(a.x, bedY - 16, a.w * 0.5, 16, 0, 0, TAU);
        ctx.fill();
      }
    }

    // корни ольх уходят в воду
    for (const tree of game.swampTrees()) {
      ctx.strokeStyle = 'rgba(48, 38, 26, 0.55)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const sway = Math.sin(t * 0.8 + i) * 4;
        ctx.beginPath();
        ctx.moveTo(tree.x, scene.waterY + 8);
        ctx.quadraticCurveTo(tree.x - 26 + i * 22, scene.waterY + 90, tree.x - 34 + i * 30 + sway, bedY - 2);
        ctx.stroke();
      }
      ctx.lineCap = 'butt';
    }

    this.drawSwampCatfish(ctx, scene, t, 0.5, 1, 1);
    this.drawSwampCatfish(ctx, scene, t, 0.79, -1, 0.7);

    // пиявки: тёмные волнистые ленты у дна
    for (let i = 0; i < 5; i++) {
      const x = scene.shoreX + scene.waterW * (0.18 + i * 0.16) + Math.sin(t * 0.5 + i) * 14;
      const y = bedY - 26 - (i % 2) * 18;
      const bend = Math.sin(t * 2.2 + i * 1.3) * 8;
      ctx.strokeStyle = '#3a1f22';
      ctx.lineWidth = 3.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - 12, y);
      ctx.quadraticCurveTo(x, y - 10 + bend, x + 6, y + 3);
      ctx.quadraticCurveTo(x + 12, y + 12 - bend, x + 22, y + 4);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(120, 54, 58, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x - 10, y);
      ctx.quadraticCurveTo(x, y - 9 + bend, x + 6, y + 3);
      ctx.stroke();
      ctx.lineCap = 'butt';
    }
  }

  drawSwampCatfish(ctx, scene, t, frac, dir, scale) {
    const x = scene.shoreX + scene.waterW * frac + Math.sin(t * 0.22 + frac * 9) * 46;
    const y = scene.waterY + (scene.bedY - scene.waterY) * 0.6 + Math.sin(t * 0.8 + frac * 5) * 12;
    const wig = Math.sin(t * 1.7 + frac) * 5;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir * scale, scale);
    ctx.globalAlpha = 0.9;

    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(0, 20, 44, 6, 0, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#3f4a38';
    ctx.beginPath();
    ctx.moveTo(-34, 0);
    ctx.quadraticCurveTo(-56, -12 + wig, -70, -4 + wig);
    ctx.quadraticCurveTo(-58, 0, -70, 8 + wig);
    ctx.quadraticCurveTo(-54, 14 + wig, -34, 3);
    ctx.closePath();
    ctx.fill();

    const body = ctx.createLinearGradient(0, -20, 0, 18);
    body.addColorStop(0, '#68745a');
    body.addColorStop(1, '#333d2c');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(0, 0, 40, 18, 0, 0, TAU);
    ctx.fill();

    ctx.fillStyle = 'rgba(56, 66, 48, 0.9)';
    ctx.beginPath();
    ctx.moveTo(-4, -16);
    ctx.quadraticCurveTo(-18, -30, 8, -22);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#5a6650';
    ctx.beginPath();
    ctx.ellipse(30, -2, 17, 14, 0, 0, TAU);
    ctx.fill();

    // усы
    ctx.strokeStyle = 'rgba(38, 44, 32, 0.95)';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    for (const [dy, len] of [[-7, 34], [0, 44], [6, 32]]) {
      ctx.beginPath();
      ctx.moveTo(42, dy);
      ctx.quadraticCurveTo(52 + len * 0.4, dy - 8 + Math.sin(t * 1.5 + dy) * 4, 50 + len, dy + 5);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';

    ctx.fillStyle = '#e8d9a0';
    ctx.beginPath();
    ctx.arc(36, -6, 3.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#1b2014';
    ctx.beginPath();
    ctx.arc(37, -6, 1.4, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = 'rgba(210, 224, 180, 0.18)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(4, -4, 30, 10, -0.06, Math.PI * 1.1, Math.PI * 1.75);
    ctx.stroke();

    ctx.restore();
  }

  /** Ольхи с подковой и табличкой, кочки, клюква, лягушки, брёвна и бобр. */
  drawSwampProps(ctx, game, scene, t, theme) {
    const wl = scene.waterY;
    const q = game.swampQuest;
    const sw = game.swamp;
    const trees = game.swampTrees();

    trees.forEach((tree, idx) => {
      const topX = tree.x + tree.lean;
      const topY = wl - tree.h;

      ctx.fillStyle = 'rgba(10, 20, 12, 0.35)';
      ctx.beginPath();
      ctx.ellipse(tree.x, wl + 20, tree.thick * 1.7, tree.thick, 0, 0, TAU);
      ctx.fill();

      const trunk = ctx.createLinearGradient(tree.x - tree.thick, 0, tree.x + tree.thick, 0);
      trunk.addColorStop(0, '#3a2f22');
      trunk.addColorStop(0.45, '#6a5740');
      trunk.addColorStop(1, '#2e2519');
      ctx.strokeStyle = trunk;
      ctx.lineCap = 'round';
      ctx.lineWidth = tree.thick;
      ctx.beginPath();
      ctx.moveTo(tree.x, wl + 24);
      ctx.quadraticCurveTo(tree.x + tree.lean * 0.4, wl - tree.h * 0.55, topX, topY);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(146, 164, 104, 0.25)';
      ctx.lineWidth = 2;
      for (let k = 1; k < 5; k++) {
        const ky = wl - (tree.h * k) / 5;
        ctx.beginPath();
        ctx.moveTo(tree.x - tree.thick * 0.3, ky);
        ctx.lineTo(tree.x + tree.thick * 0.3, ky - 8);
        ctx.stroke();
      }

      ctx.strokeStyle = '#4a3a28';
      ctx.lineWidth = tree.thick * 0.42;
      ctx.beginPath();
      ctx.moveTo(topX, topY + 6);
      ctx.lineTo(topX - 44, topY + 46);
      ctx.moveTo(topX, topY + 18);
      ctx.lineTo(topX + 52, topY + 40);
      ctx.stroke();

      ctx.fillStyle = 'rgba(58, 78, 42, 0.85)';
      for (const [dx, dy, r] of [[-40, 44, 26], [34, 34, 30], [-4, 14, 34]]) {
        ctx.beginPath();
        ctx.ellipse(topX + dx, topY + dy, r, r * 0.72, 0, 0, TAU);
        ctx.fill();
      }

      const item = idx === 0 ? game.swampHorseshoePos() : game.swampTabletPos();
      const anchorY = idx === 0 ? topY + 58 : topY + 96;
      const taken = idx === 0 ? q.horseshoe : q.tablet;
      const sway = Math.sin(t * 1.1 + idx) * 3;

      ctx.strokeStyle = 'rgba(44, 46, 32, 0.85)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(idx === 0 ? topX - 24 : topX + 26, anchorY);
      ctx.lineTo(item.x + sway * 0.5, item.y - (idx === 0 ? 18 : 24));
      ctx.stroke();

      if (taken) {
        ctx.strokeStyle = 'rgba(52, 56, 38, 0.7)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(item.x - 3, item.y - 22);
        ctx.lineTo(item.x + 2, item.y - 4);
        ctx.stroke();
        return;
      }

      if (idx === 0) {
        ctx.save();
        ctx.translate(item.x + sway, item.y);
        ctx.strokeStyle = '#7a5a12';
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.arc(0, 0, 12, Math.PI * 0.82, Math.PI * 2.18);
        ctx.stroke();
        ctx.strokeStyle = '#ffd257';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(0, 0, 12, Math.PI * 0.82, Math.PI * 2.18);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 247, 190, 0.9)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(-2, -2, 11, Math.PI * 1.05, Math.PI * 1.65);
        ctx.stroke();
        ctx.fillStyle = '#b98a24';
        for (const [nx, ny] of [[-12, 3], [12, 3], [0, 14]]) {
          ctx.beginPath();
          ctx.arc(nx, ny, 1.6, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(item.x + sway, item.y);
        ctx.rotate(sway * 0.01);
        roundRect(ctx, -27, -20, 54, 40, 5);
        ctx.fillStyle = '#8d99a0';
        ctx.fill();
        ctx.strokeStyle = '#4d5a61';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = 'rgba(40, 52, 56, 0.9)';
        ctx.font = '700 8px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillText('ЯК,', -13, -4);
        ctx.fillText('КОРА,,', 9, -4);
        ctx.fillText('Р + Ь', 0, 11);
        ctx.restore();
      }
    });

    const hums = game.swampHummocks();
    for (const h of hums) {
      const active = sw && sw.perch === h.i;
      // круги на воде вокруг кочки — видно, куда прыгать
      ctx.strokeStyle = 'rgba(222, 240, 208, 0.2)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(h.x, h.top + 10, h.r + 17, 6, 0, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(h.x, h.top + 12, h.r + 30, 8, 0, 0, TAU);
      ctx.stroke();

      // тёмное основание и моховая шапка
      ctx.fillStyle = '#2f3d1e';
      ctx.beginPath();
      ctx.ellipse(h.x, h.top + 8, h.r, 13, 0, 0, TAU);
      ctx.fill();

      const moss = ctx.createLinearGradient(0, h.top - 12, 0, h.top + 12);
      moss.addColorStop(0, active ? '#9cae5c' : '#78894a');
      moss.addColorStop(1, '#39481f');
      ctx.fillStyle = moss;
      ctx.beginPath();
      ctx.ellipse(h.x, h.top, h.r * 0.94, 10, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = active ? 'rgba(232, 244, 180, 0.75)' : 'rgba(30, 40, 18, 0.6)';
      ctx.lineWidth = active ? 2.2 : 1.6;
      ctx.beginPath();
      ctx.ellipse(h.x, h.top, h.r * 0.94, 10, 0, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = 'rgba(196, 214, 140, 0.22)';
      ctx.beginPath();
      ctx.ellipse(h.x - h.r * 0.24, h.top - 4, h.r * 0.45, 4, 0, 0, TAU);
      ctx.fill();

      ctx.strokeStyle = '#93a656';
      ctx.lineWidth = 2;
      for (let i = 0; i < 5; i++) {
        const bx = h.x - h.r * 0.6 + (i / 4) * h.r * 1.2;
        const sway = Math.sin(t * 1.6 + i + h.i) * 3;
        ctx.beginPath();
        ctx.moveTo(bx, h.top - 2);
        ctx.quadraticCurveTo(bx + sway, h.top - 16, bx + sway * 1.8, h.top - 26 - (i % 2) * 6);
        ctx.stroke();
      }

      if (h.berry) {
        const left = 3 - ((sw && sw.eaten[h.i]) || 0);
        const cp = game.swampCranberryPos(h.i);
        ctx.fillStyle = 'rgba(64, 84, 38, 0.9)';
        ctx.beginPath();
        ctx.ellipse(cp.x, cp.y + 6, 16, 7, 0, 0, TAU);
        ctx.fill();
        for (let i = 0; i < Math.max(0, left); i++) {
          const bx = cp.x - 10 + (i % 3) * 9 + Math.sin(t * 1.2 + i) * 1.2;
          const by = cp.y - 2 - Math.floor(i / 3) * 7;
          ctx.fillStyle = '#b32b2b';
          ctx.beginPath();
          ctx.arc(bx, by, 3.4, 0, TAU);
          ctx.fill();
          ctx.fillStyle = 'rgba(255, 150, 140, 0.7)';
          ctx.beginPath();
          ctx.arc(bx - 1, by - 1, 1.1, 0, TAU);
          ctx.fill();
        }
      }
    }

    const frogs = [
      { x: scene.shoreX + scene.waterW * 0.71, y: wl + 7, s: 1, ph: 0.4 },
      { x: scene.shoreX + scene.waterW * 0.79, y: wl + 11, s: 0.8, ph: 2.2 },
    ];
    for (const f of frogs) {
      const puff = 1 + Math.max(0, Math.sin(t * 2.6 + f.ph)) * 0.16;
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.scale(f.s, f.s);
      ctx.fillStyle = '#5f8a3a';
      ctx.beginPath();
      ctx.ellipse(0, 0, 7.5, 5, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#c8e08a';
      ctx.beginPath();
      ctx.ellipse(0, 2.4, 5.6 * puff, 2.4 * puff, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#f2f0a0';
      ctx.beginPath();
      ctx.arc(-2.6, -4.4, 1.7, 0, TAU);
      ctx.arc(2.6, -4.4, 1.7, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#1d2414';
      ctx.beginPath();
      ctx.arc(-2.6, -4.4, 0.8, 0, TAU);
      ctx.arc(2.6, -4.4, 0.8, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    if (sw) {
      for (const l of sw.logs) {
        const x = scene.shoreX + scene.waterW * l.frac;
        const y = wl + 2;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(l.angle || 0);
        ctx.fillStyle = 'rgba(220, 240, 220, 0.18)';
        ctx.beginPath();
        ctx.ellipse(0, 5, 56, 5, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#4a3623';
        roundRect(ctx, -54, -7, 108, 13, 6);
        ctx.fill();
        ctx.fillStyle = '#6d5232';
        roundRect(ctx, -50, -5, 92, 5, 3);
        ctx.fill();
        ctx.fillStyle = '#c8b080';
        ctx.beginPath();
        ctx.ellipse(48, 0, 4.5, 6.5, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(60, 44, 26, 0.7)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(48, 0, 2.2, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(104, 128, 62, 0.75)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-26, -6);
        ctx.lineTo(-18, -13);
        ctx.moveTo(6, -6);
        ctx.lineTo(12, -12);
        ctx.stroke();
        ctx.restore();
      }
    }

    this.drawSwampBeaver(ctx, game, scene, t);
  }

  /** Бобр-плотник: сидит у ольхи и грызёт ствол, а не плавает. */
  drawSwampBeaver(ctx, game, scene, t) {
    const q = game.swampQuest;
    const tree = game.swampTrees()[1];
    if (!tree) return;
    const bx = tree.x - 30;
    const by = scene.waterY + 2;

    if (q.beaverGone) {
      ctx.fillStyle = '#4a3623';
      ctx.beginPath();
      ctx.moveTo(bx - 12, by + 8);
      ctx.lineTo(bx - 8, by - 16);
      ctx.lineTo(bx + 8, by - 14);
      ctx.lineTo(bx + 12, by + 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#c8b080';
      ctx.beginPath();
      ctx.ellipse(bx, by - 15, 8, 3.4, 0, 0, TAU);
      ctx.fill();
      return;
    }

    // надгрызенная ольха: ствол торчит из воды, бобр сидит у него
    ctx.save();
    ctx.translate(bx + 18, by);
    ctx.fillStyle = '#5a442c';
    ctx.beginPath();
    ctx.moveTo(-9, 28);
    ctx.lineTo(2, -38);
    ctx.lineTo(18, -35);
    ctx.lineTo(11, 28);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#c8b080';
    ctx.beginPath();
    ctx.ellipse(10, -36, 8, 3.4, -0.08, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#a08050';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(3, -28);
    ctx.lineTo(10, -21);
    ctx.lineTo(17, -28);
    ctx.stroke();
    ctx.restore();

    const chew = Math.sin(t * 9) * 1.6;
    ctx.save();
    ctx.translate(bx, by + chew * 0.4);

    ctx.fillStyle = '#3c2b1c';
    ctx.beginPath();
    ctx.ellipse(-16, 4, 12, 4, 0.1, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#6b4a32';
    ctx.beginPath();
    ctx.ellipse(0, -4, 17, 13, 0, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.translate(15, -12 + chew);
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#8a6448';
    ctx.beginPath();
    ctx.ellipse(6, 2, 4.6, 3.4, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#1d150f';
    ctx.beginPath();
    ctx.arc(7.5, 2, 1.6, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#f0e6c8';
    ctx.beginPath();
    ctx.moveTo(8, 4);
    ctx.lineTo(12, 4.6);
    ctx.lineTo(8, 5.6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#141210';
    ctx.beginPath();
    ctx.arc(2, -3, 1.5, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#6b4a32';
    ctx.beginPath();
    ctx.arc(9, -20, 3, 0, TAU);
    ctx.arc(16, -19, 3, 0, TAU);
    ctx.fill();

    if (Math.sin(t * 9) > 0.7) {
      ctx.fillStyle = 'rgba(226, 205, 158, 0.85)';
      for (let i = 0; i < 3; i++) {
        const a = t * 4 + i * 2;
        ctx.fillRect(22 + Math.cos(a) * 10, -6 + Math.sin(a) * 8, 3, 1.8);
      }
    }
    ctx.restore();

    if (!q.treeFallen) {
      ctx.fillStyle = 'rgba(232, 224, 184, 0.75)';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('грызёт ольху', bx + 4, by - 40);
    }
  }

  drawFinds(ctx, game) {
    // Рисуем только то, что рядом с кадром: остальное всё равно за краем экрана.
    const left = this.camX - 140;
    const right = this.camX + this.viewW + 140;
    const top = this.camY - 140;
    const bottom = this.camY + this.viewH + 140;
    for (const item of game.river.items) {
      if (item.taken) continue;
      const b = item.body;
      if (b.position.x < left || b.position.x > right || b.position.y < top || b.position.y > bottom) {
        continue;
      }

      // Пока кладоискатель высыпает клады, их ещё «нет» в воде.
      if (
        item.def.treasure &&
        item.stockUid &&
        game.restocker &&
        game.restocker.t < 1.35
      ) {
        continue;
      }

      // Маска спрятана под сомом, пока его не прогнали тяжёлым магнитом.
      if (item.def.id === 'item_miller_mask' && !game.millQuest.catfish) continue;

      // Ключ и клады подсвечиваются золотым ореолом, но в снегопад — еле-еле.
      // Пустые доспехи в Оружейной — ловушки, им ореол не нужен.
      if (item.special && item.def.id !== 'item_empty_armor') {
        const pulse = 0.5 + 0.5 * Math.sin(game.time * 3 + b.position.x * 0.05);
        const weatherGlow = game.weather && game.weather.glow ? game.weather.glow : 1;
        ctx.save();
        ctx.globalAlpha = (0.18 + pulse * 0.26) * weatherGlow;
        const glow = ctx.createRadialGradient(
          b.position.x,
          b.position.y,
          2,
          b.position.x,
          b.position.y,
          item.radius + 22
        );
        glow.addColorStop(0, item.def.quest ? '#ffd257' : '#ffe08a');
        glow.addColorStop(1, 'rgba(255, 210, 110, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(b.position.x, b.position.y, item.radius + 22, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      this.drawFind(ctx, item.def, b.position.x, b.position.y, b.angle, item);

      if (item.blockedT > 0) {
        const a = Math.min(1, item.blockedT * 2);
        ctx.globalAlpha = a;
        ctx.fillStyle = '#ff8a70';
        ctx.font = '700 15px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('!', b.position.x, b.position.y - item.radius - 10);
        ctx.globalAlpha = 1;
      }
    }
  }

  /** Раки на дне: ползают и перетаскивают обычные находки. */
  drawCrayfish(ctx, game, scene, t) {
    const raks = game.river && game.river.crayfish;
    if (!raks || !raks.length) return;

    for (const rak of raks) {
      const dir = rak.dir >= 0 ? 1 : -1;
      ctx.save();
      ctx.translate(rak.x, rak.y);
      ctx.scale(dir, 1);

      // тень
      ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
      ctx.beginPath();
      ctx.ellipse(0, 3, 17, 4, 0, 0, TAU);
      ctx.fill();

      // хвост веером
      ctx.fillStyle = '#a63f2b';
      ctx.beginPath();
      ctx.moveTo(-8, -1);
      ctx.lineTo(-19, -6);
      ctx.lineTo(-16, 0);
      ctx.lineTo(-19, 6);
      ctx.lineTo(-8, 2);
      ctx.closePath();
      ctx.fill();

      // тело
      ctx.fillStyle = '#c4502f';
      ctx.beginPath();
      ctx.ellipse(0, -1, 10, 5.2, 0, 0, TAU);
      ctx.fill();

      // сегменты панциря
      ctx.strokeStyle = 'rgba(92, 26, 14, 0.5)';
      ctx.lineWidth = 1;
      for (let i = -5; i <= 6; i += 4) {
        ctx.beginPath();
        ctx.moveTo(i, -5.4);
        ctx.quadraticCurveTo(i + 1.6, -1, i, 3.6);
        ctx.stroke();
      }

      // клешни
      ctx.fillStyle = '#d2603a';
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(8, -2 + side * 4);
        ctx.rotate(side * 0.55);
        ctx.beginPath();
        ctx.ellipse(4, 0, 5.6, 2.8, 0, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(8, -2.6);
        ctx.lineTo(12.5, -0.6);
        ctx.lineTo(8, 1.2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // глазки
      ctx.fillStyle = '#191110';
      ctx.beginPath();
      ctx.arc(6.6, -4.2, 1.25, 0, TAU);
      ctx.arc(8.2, -2.4, 1.1, 0, TAU);
      ctx.fill();

      // лапки перебирают
      ctx.strokeStyle = '#8e3524';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(-2 + i * 4, 3);
        ctx.lineTo(
          -3 + i * 4 + Math.sin(t * 7 + rak.phase + i) * 2.4,
          8 + Math.cos(t * 5 + i) * 0.8
        );
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  drawFind(ctx, def, x, y, angle, item) {
    const s = def.size;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // тень на дне
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(2, s * 0.34, s * 0.38, s * 0.12, 0, 0, TAU);
    ctx.fill();

    const c = def.color;

    // Новая находка? Добавьте её форму сюда (case 'my_shape'). Если забыть —
    // сработает default и предмет отрисуется кружком, игра не сломается.
    switch (def.shape) {
      case 'cap': {
        const r = s * 0.4;
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 1.4;
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82);
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(255, 240, 200, 0.35)';
        ctx.beginPath();
        ctx.arc(-r * 0.28, -r * 0.3, r * 0.3, 0, TAU);
        ctx.fill();
        break;
      }
      case 'spoon': {
        ctx.strokeStyle = c;
        ctx.lineWidth = s * 0.09;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, s * 0.36);
        ctx.lineTo(0, -s * 0.06);
        ctx.stroke();
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.ellipse(0, -s * 0.24, s * 0.19, s * 0.26, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.beginPath();
        ctx.ellipse(-s * 0.05, -s * 0.3, s * 0.06, s * 0.12, -0.3, 0, TAU);
        ctx.fill();
        break;
      }
      case 'wrench': {
        ctx.strokeStyle = c;
        ctx.lineWidth = s * 0.11;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, s * 0.42);
        ctx.lineTo(0, -s * 0.12);
        ctx.stroke();
        ctx.lineWidth = s * 0.13;
        ctx.beginPath();
        ctx.arc(0, -s * 0.26, s * 0.17, Math.PI * 0.22, Math.PI * 1.78);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.beginPath();
        ctx.arc(-s * 0.04, -s * 0.3, s * 0.05, 0, TAU);
        ctx.fill();
        break;
      }
      case 'phone': {
        roundRect(ctx, -s * 0.22, -s * 0.36, s * 0.44, s * 0.72, s * 0.1);
        ctx.fillStyle = c;
        ctx.fill();
        roundRect(ctx, -s * 0.15, -s * 0.28, s * 0.3, s * 0.2, s * 0.04);
        ctx.fillStyle = '#a8d8b0';
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.arc(0, s * 0.02 + i * s * 0.09, s * 0.035, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillRect(-s * 0.22, -s * 0.36, s * 0.07, s * 0.72);
        break;
      }
      case 'safe': {
        roundRect(ctx, -s * 0.4, -s * 0.36, s * 0.8, s * 0.72, s * 0.09);
        ctx.fillStyle = c;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 2;
        roundRect(ctx, -s * 0.31, -s * 0.27, s * 0.62, s * 0.54, s * 0.05);
        ctx.stroke();
        ctx.fillStyle = '#1d3129';
        ctx.beginPath();
        ctx.arc(-s * 0.06, 0, s * 0.12, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#d8c188';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(-s * 0.06, 0, s * 0.06, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = '#d8c188';
        ctx.fillRect(s * 0.14, -s * 0.07, s * 0.07, s * 0.14);
        break;
      }
      case 'coin': {
        const r = s * 0.34;
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(90, 60, 20, 0.55)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.72, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 245, 200, 0.5)';
        ctx.font = `700 ${Math.round(s * 0.4)}px Georgia, serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('$', 0, s * 0.02);
        break;
      }
      case 'lighter': {
        roundRect(ctx, -s * 0.17, -s * 0.34, s * 0.34, s * 0.66, s * 0.05);
        ctx.fillStyle = c;
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fillRect(-s * 0.17, -s * 0.34, s * 0.07, s * 0.66);
        // крышка и колёсико
        ctx.fillStyle = '#c9ced4';
        roundRect(ctx, -s * 0.17, -s * 0.42, s * 0.34, s * 0.1, s * 0.03);
        ctx.fill();
        ctx.fillStyle = '#6a7078';
        ctx.beginPath();
        ctx.arc(s * 0.05, -s * 0.37, s * 0.04, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 220, 140, 0.5)';
        ctx.fillRect(-s * 0.09, -s * 0.34, s * 0.04, s * 0.3);
        break;
      }
      case 'coin1980': {
        const r = s * 0.36;
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(110, 78, 26, 0.65)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.78, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = 'rgba(70, 48, 16, 0.85)';
        ctx.font = `700 ${Math.round(s * 0.3)}px Georgia, serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('1980', 0, s * 0.01);
        ctx.fillStyle = 'rgba(255, 248, 210, 0.5)';
        ctx.beginPath();
        ctx.arc(-r * 0.32, -r * 0.34, r * 0.18, 0, TAU);
        ctx.fill();
        break;
      }
      case 'bell': {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(-s * 0.26, s * 0.16);
        ctx.quadraticCurveTo(-s * 0.2, -s * 0.3, 0, -s * 0.34);
        ctx.quadraticCurveTo(s * 0.2, -s * 0.3, s * 0.26, s * 0.16);
        ctx.closePath();
        ctx.fill();
        ctx.fillRect(-s * 0.3, s * 0.14, s * 0.6, s * 0.08);
        ctx.beginPath();
        ctx.arc(0, s * 0.3, s * 0.09, 0, TAU);
        ctx.fill();
        break;
      }
      case 'chain': {
        ctx.strokeStyle = c;
        ctx.lineWidth = s * 0.12;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.ellipse(0, -s * 0.26 + i * s * 0.24, s * 0.15, s * 0.17, i % 2 ? 0.4 : -0.4, 0, TAU);
          ctx.stroke();
        }
        break;
      }
      case 'vase': {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(-s * 0.16, -s * 0.34);
        ctx.lineTo(s * 0.16, -s * 0.34);
        ctx.lineTo(s * 0.12, -s * 0.14);
        ctx.quadraticCurveTo(s * 0.34, s * 0.04, s * 0.22, s * 0.3);
        ctx.lineTo(-s * 0.22, s * 0.3);
        ctx.quadraticCurveTo(-s * 0.34, s * 0.04, -s * 0.12, -s * 0.14);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-s * 0.16, -s * 0.1);
        ctx.quadraticCurveTo(0, s * 0.02, s * 0.16, -s * 0.1);
        ctx.stroke();
        break;
      }
      case 'horseshoe': {
        ctx.strokeStyle = c;
        ctx.lineWidth = s * 0.16;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, -s * 0.02, s * 0.26, Math.PI * 0.82, Math.PI * 0.18, true);
        ctx.stroke();
        ctx.fillStyle = 'rgba(40, 40, 40, 0.35)';
        for (let i = 0; i < 3; i++) {
          const a = Math.PI * (0.88 + i * 0.12);
          ctx.beginPath();
          ctx.arc(Math.cos(a) * s * 0.26, -s * 0.02 + Math.sin(a) * s * 0.26, s * 0.03, 0, TAU);
          ctx.fill();
        }
        break;
      }
      case 'sickle': {
        ctx.strokeStyle = c;
        ctx.lineWidth = s * 0.1;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-s * 0.06, 0, s * 0.28, Math.PI * 0.28, Math.PI * 1.1);
        ctx.stroke();
        ctx.lineWidth = s * 0.07;
        ctx.beginPath();
        ctx.moveTo(-s * 0.06, s * 0.28);
        ctx.lineTo(s * 0.16, s * 0.34);
        ctx.stroke();
        break;
      }
      case 'chest': {
        ctx.fillStyle = c;
        roundRect(ctx, -s * 0.34, -s * 0.16, s * 0.68, s * 0.42, s * 0.05);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.beginPath();
        ctx.moveTo(-s * 0.34, -s * 0.16);
        ctx.quadraticCurveTo(0, -s * 0.42, s * 0.34, -s * 0.16);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#d8b060';
        ctx.fillRect(-s * 0.03, -s * 0.06, s * 0.06, s * 0.1);
        ctx.fillRect(-s * 0.3, -s * 0.1, s * 0.05, s * 0.34);
        ctx.fillRect(s * 0.25, -s * 0.1, s * 0.05, s * 0.34);
        break;
      }
      case 'armor': {
        // Пустой доспех: нагрудник, плечи и шлем.
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(-s * 0.34, -s * 0.12);
        ctx.quadraticCurveTo(-s * 0.24, -s * 0.36, 0, -s * 0.34);
        ctx.quadraticCurveTo(s * 0.24, -s * 0.36, s * 0.34, -s * 0.12);
        ctx.lineTo(s * 0.22, s * 0.34);
        ctx.lineTo(0, s * 0.42);
        ctx.lineTo(-s * 0.22, s * 0.34);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, -s * 0.44, s * 0.16, Math.PI, 0);
        ctx.lineTo(s * 0.16, -s * 0.38);
        ctx.lineTo(-s * 0.16, -s * 0.38);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(10, 16, 22, 0.55)';
        ctx.fillRect(-s * 0.11, -s * 0.45, s * 0.22, s * 0.05);
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.beginPath();
        ctx.arc(-s * 0.16, -s * 0.02, s * 0.035, 0, TAU);
        ctx.arc(s * 0.16, -s * 0.02, s * 0.035, 0, TAU);
        ctx.fill();
        break;
      }
      case 'spur': {
        // Рыцарская шпора: дужка и звёздочка.
        ctx.strokeStyle = c;
        ctx.lineWidth = s * 0.11;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-s * 0.08, 0, s * 0.25, Math.PI * 0.2, Math.PI * 1.25, true);
        ctx.stroke();
        ctx.fillStyle = c;
        const rx = s * 0.26;
        const ry = s * 0.04;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          ctx.beginPath();
          ctx.moveTo(rx + Math.cos(a) * s * 0.05, ry + Math.sin(a) * s * 0.05);
          ctx.lineTo(rx + Math.cos(a) * s * 0.17, ry + Math.sin(a) * s * 0.17);
          ctx.lineTo(rx + Math.cos(a + 0.4) * s * 0.05, ry + Math.sin(a + 0.4) * s * 0.05);
          ctx.closePath();
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(rx, ry, s * 0.08, 0, TAU);
        ctx.fill();
        break;
      }
      case 'keys': {
        ctx.strokeStyle = c;
        ctx.lineWidth = s * 0.08;
        ctx.beginPath();
        ctx.arc(-s * 0.16, -s * 0.16, s * 0.12, 0, TAU);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-s * 0.08, -s * 0.08);
        ctx.lineTo(s * 0.24, s * 0.24);
        ctx.moveTo(s * 0.12, s * 0.12);
        ctx.lineTo(s * 0.24, 0);
        ctx.moveTo(s * 0.2, s * 0.2);
        ctx.lineTo(s * 0.32, s * 0.08);
        ctx.stroke();
        break;
      }
      case 'watch': {
        ctx.fillStyle = c;
        ctx.fillRect(-s * 0.07, -s * 0.4, s * 0.14, s * 0.14);
        ctx.fillRect(-s * 0.07, s * 0.26, s * 0.14, s * 0.14);
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.24, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#d8e8e0';
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.17, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = c;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -s * 0.11);
        ctx.moveTo(0, 0);
        ctx.lineTo(s * 0.08, s * 0.04);
        ctx.stroke();
        break;
      }
      case 'badge': {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(-s * 0.26, -s * 0.3);
        ctx.lineTo(s * 0.26, -s * 0.3);
        ctx.lineTo(s * 0.26, s * 0.1);
        ctx.lineTo(0, s * 0.36);
        ctx.lineTo(-s * 0.26, s * 0.1);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(30, 40, 45, 0.55)';
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + (i / 10) * TAU;
          const r = i % 2 ? s * 0.04 : s * 0.11;
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r + s * 0.01);
        }
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'hook': {
        ctx.strokeStyle = c;
        ctx.lineWidth = s * 0.1;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.36);
        ctx.lineTo(0, s * 0.06);
        ctx.arc(-s * 0.1, s * 0.06, s * 0.1, 0, Math.PI, false);
        ctx.stroke();
        break;
      }
      case 'ring': {
        ctx.strokeStyle = c;
        ctx.lineWidth = s * 0.1;
        ctx.beginPath();
        ctx.ellipse(0, s * 0.06, s * 0.2, s * 0.24, 0, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = '#9fe0ff';
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.32);
        ctx.lineTo(s * 0.08, -s * 0.2);
        ctx.lineTo(0, -s * 0.08);
        ctx.lineTo(-s * 0.08, -s * 0.2);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'mermaid': {
        // Бронзовый флюгер: стержень с розами ветров и русалка сверху.
        ctx.strokeStyle = c;
        ctx.lineWidth = s * 0.07;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.18);
        ctx.lineTo(0, s * 0.46);
        ctx.moveTo(-s * 0.3, -s * 0.36);
        ctx.lineTo(s * 0.3, -s * 0.36);
        ctx.moveTo(-s * 0.2, -s * 0.46);
        ctx.lineTo(0, -s * 0.36);
        ctx.lineTo(-s * 0.2, -s * 0.26);
        ctx.moveTo(s * 0.2, -s * 0.46);
        ctx.lineTo(0, -s * 0.36);
        ctx.lineTo(s * 0.2, -s * 0.26);
        ctx.stroke();

        // русалка: голова, корпус и изогнутый хвост с плавником
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(-s * 0.02, -s * 0.53, s * 0.09, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-s * 0.1, -s * 0.43);
        ctx.quadraticCurveTo(-s * 0.16, -s * 0.24, -s * 0.04, -s * 0.14);
        ctx.quadraticCurveTo(s * 0.1, -s * 0.06, s * 0.12, s * 0.06);
        ctx.quadraticCurveTo(s * 0.06, s * 0.02, s * 0.02, s * 0.1);
        ctx.quadraticCurveTo(-s * 0.12, -s * 0.02, -s * 0.14, -s * 0.18);
        ctx.quadraticCurveTo(-s * 0.16, -s * 0.32, -s * 0.06, -s * 0.43);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(s * 0.1, s * 0.04);
        ctx.quadraticCurveTo(s * 0.26, s * 0.1, s * 0.3, s * 0.24);
        ctx.lineTo(s * 0.16, s * 0.2);
        ctx.quadraticCurveTo(s * 0.16, s * 0.12, s * 0.02, s * 0.1);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 240, 190, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-s * 0.04, -s * 0.4);
        ctx.quadraticCurveTo(s * 0.02, -s * 0.2, s * 0.1, -s * 0.02);
        ctx.stroke();
        break;
      }
      case 'bicycle': {
        ctx.strokeStyle = c;
        ctx.lineWidth = s * 0.07;
        ctx.lineCap = 'round';
        for (const dx of [-s * 0.32, s * 0.32]) {
          ctx.beginPath();
          ctx.arc(dx, s * 0.16, s * 0.22, 0, TAU);
          ctx.stroke();
        }
        ctx.lineWidth = s * 0.06;
        ctx.beginPath();
        ctx.moveTo(-s * 0.32, s * 0.16);
        ctx.lineTo(-s * 0.06, s * 0.16);
        ctx.lineTo(-s * 0.18, -s * 0.12);
        ctx.lineTo(-s * 0.32, s * 0.16);
        ctx.moveTo(-s * 0.06, s * 0.16);
        ctx.lineTo(s * 0.14, -s * 0.12);
        ctx.lineTo(s * 0.32, s * 0.16);
        ctx.moveTo(-s * 0.18, -s * 0.12);
        ctx.lineTo(s * 0.14, -s * 0.12);
        ctx.moveTo(-s * 0.18, -s * 0.12);
        ctx.lineTo(-s * 0.22, -s * 0.22);
        ctx.lineTo(-s * 0.08, -s * 0.22);
        ctx.moveTo(s * 0.14, -s * 0.12);
        ctx.lineTo(s * 0.18, -s * 0.28);
        ctx.lineTo(s * 0.28, -s * 0.3);
        ctx.stroke();
        ctx.lineWidth = s * 0.035;
        ctx.beginPath();
        ctx.moveTo(-s * 0.02, -s * 0.02);
        ctx.lineTo(-s * 0.12, -s * 0.02);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 220, 160, 0.35)';
        ctx.beginPath();
        ctx.arc(-s * 0.32, s * 0.16, s * 0.05, 0, TAU);
        ctx.fill();
        break;
      }
      case 'amphora': {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(-s * 0.14, -s * 0.34);
        ctx.lineTo(s * 0.14, -s * 0.34);
        ctx.lineTo(s * 0.18, -s * 0.2);
        ctx.quadraticCurveTo(s * 0.36, s * 0.02, s * 0.2, s * 0.3);
        ctx.lineTo(-s * 0.2, s * 0.3);
        ctx.quadraticCurveTo(-s * 0.36, s * 0.02, -s * 0.18, -s * 0.2);
        ctx.closePath();
        ctx.fill();
        // ручки
        ctx.strokeStyle = c;
        ctx.lineWidth = s * 0.07;
        ctx.beginPath();
        ctx.arc(-s * 0.22, -s * 0.18, s * 0.13, Math.PI * 0.4, Math.PI * 1.5);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(s * 0.22, -s * 0.18, s * 0.13, Math.PI * 1.5, Math.PI * 0.6);
        ctx.stroke();
        // горло и обручи
        ctx.fillStyle = '#59625c';
        ctx.fillRect(-s * 0.16, -s * 0.4, s * 0.32, s * 0.08);
        ctx.strokeStyle = 'rgba(230, 240, 220, 0.3)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-s * 0.28, s * 0.02);
        ctx.quadraticCurveTo(0, s * 0.12, s * 0.28, s * 0.02);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-s * 0.18, -s * 0.06);
        ctx.quadraticCurveTo(0, s * 0.04, s * 0.18, -s * 0.06);
        ctx.stroke();
        break;
      }
      case 'ingot': {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(-s * 0.36, s * 0.14);
        ctx.lineTo(-s * 0.26, -s * 0.16);
        ctx.lineTo(s * 0.2, -s * 0.16);
        ctx.lineTo(s * 0.34, s * 0.14);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.beginPath();
        ctx.moveTo(-s * 0.26, -s * 0.16);
        ctx.lineTo(s * 0.2, -s * 0.16);
        ctx.lineTo(s * 0.12, -s * 0.04);
        ctx.lineTo(-s * 0.18, -s * 0.04);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'anchor': {
        ctx.strokeStyle = c;
        ctx.lineWidth = s * 0.08;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, -s * 0.32, s * 0.08, 0, TAU);
        ctx.moveTo(0, -s * 0.24);
        ctx.lineTo(0, s * 0.26);
        ctx.moveTo(-s * 0.18, -s * 0.1);
        ctx.lineTo(s * 0.18, -s * 0.1);
        ctx.moveTo(-s * 0.26, s * 0.06);
        ctx.quadraticCurveTo(-s * 0.2, s * 0.3, 0, s * 0.3);
        ctx.quadraticCurveTo(s * 0.2, s * 0.3, s * 0.26, s * 0.06);
        ctx.stroke();
        break;
      }
      case 'can': {
        ctx.fillStyle = c;
        roundRect(ctx, -s * 0.2, -s * 0.26, s * 0.4, s * 0.52, s * 0.06);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.beginPath();
        ctx.ellipse(0, -s * 0.26, s * 0.2, s * 0.07, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.fillRect(-s * 0.2, -s * 0.02, s * 0.4, s * 0.05);
        break;
      }
      case 'tablet': {
        // Старая глиняная табличка с водяным клеймом.
        roundRect(ctx, -s * 0.3, -s * 0.37, s * 0.6, s * 0.74, s * 0.06);
        ctx.fillStyle = c;
        ctx.fill();
        ctx.strokeStyle = '#6f4a2a';
        ctx.lineWidth = 2;
        roundRect(ctx, -s * 0.3, -s * 0.37, s * 0.6, s * 0.74, s * 0.06);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(90, 56, 30, 0.55)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.2, 0, TAU);
        ctx.moveTo(-s * 0.18, -s * 0.15);
        ctx.lineTo(s * 0.16, -s * 0.15);
        ctx.moveTo(-s * 0.14, -s * 0.05);
        ctx.lineTo(s * 0.1, -s * 0.05);
        ctx.stroke();
        ctx.fillStyle = '#4c2e14';
        ctx.font = `700 ${Math.round(s * 0.15)}px Georgia, serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('клад', 0, s * 0.22);
        break;
      }
      case 'mask': {
        // Маска мельника с красным и синим стеклом.
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 0.34, s * 0.4, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(20, 40, 46, 0.7)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 0.34, s * 0.4, 0, 0, TAU);
        ctx.stroke();
        // стёкла
        ctx.fillStyle = '#d05a52';
        ctx.beginPath();
        ctx.ellipse(-s * 0.14, -s * 0.03, s * 0.11, s * 0.09, 0.1, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#3f6fae';
        ctx.beginPath();
        ctx.ellipse(s * 0.14, -s * 0.03, s * 0.11, s * 0.09, -0.1, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(230, 245, 255, 0.6)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-s * 0.2, -s * 0.08);
        ctx.lineTo(-s * 0.09, s * 0.02);
        ctx.moveTo(s * 0.08, -s * 0.08);
        ctx.lineTo(s * 0.19, s * 0.02);
        ctx.stroke();
        // ремешок
        ctx.strokeStyle = 'rgba(40, 50, 45, 0.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-s * 0.34, -s * 0.12);
        ctx.quadraticCurveTo(-s * 0.52, 0, -s * 0.34, s * 0.16);
        ctx.moveTo(s * 0.34, -s * 0.12);
        ctx.quadraticCurveTo(s * 0.52, 0, s * 0.34, s * 0.16);
        ctx.stroke();
        break;
      }
      case 'millstone': {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.4, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(40, 34, 26, 0.6)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.4, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = '#2c2620';
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.1, 0, TAU);
        ctx.fill();
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU;
          ctx.strokeStyle = 'rgba(40, 34, 26, 0.35)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * s * 0.14, Math.sin(a) * s * 0.14);
          ctx.lineTo(Math.cos(a) * s * 0.38, Math.sin(a) * s * 0.38);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.beginPath();
        ctx.arc(-s * 0.14, -s * 0.17, s * 0.08, 0, TAU);
        ctx.fill();
        break;
      }
      case 'wheel': {
        ctx.strokeStyle = c;
        ctx.lineWidth = s * 0.09;
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.4, 0, TAU);
        ctx.stroke();
        ctx.lineWidth = s * 0.05;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * s * 0.38, Math.sin(a) * s * 0.38);
          ctx.stroke();
        }
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.1, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 230, 180, 0.26)';
        ctx.beginPath();
        ctx.arc(-s * 0.08, -s * 0.1, s * 0.04, 0, TAU);
        ctx.fill();
        break;
      }
      case 'bird': {
        // Механический флюгер-птица.
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 0.26, s * 0.13, -0.1, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(s * 0.24, -s * 0.1, s * 0.09, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(s * 0.32, -s * 0.1);
        ctx.lineTo(s * 0.46, -s * 0.04);
        ctx.lineTo(s * 0.32, 0);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-s * 0.2, 0);
        ctx.lineTo(-s * 0.44, -s * 0.16);
        ctx.lineTo(-s * 0.4, 0);
        ctx.lineTo(-s * 0.44, s * 0.16);
        ctx.closePath();
        ctx.fill();
        // стойка
        ctx.strokeStyle = c;
        ctx.lineWidth = s * 0.05;
        ctx.beginPath();
        ctx.moveTo(0, s * 0.12);
        ctx.lineTo(0, s * 0.4);
        ctx.moveTo(-s * 0.16, s * 0.2);
        ctx.lineTo(s * 0.16, s * 0.2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 245, 190, 0.3)';
        ctx.beginPath();
        ctx.arc(s * 0.26, -s * 0.13, s * 0.03, 0, TAU);
        ctx.fill();
        break;
      }
      case 'pendulum': {
        // Маятник башенных часов: латунный диск на стержне, герб БССР.
        ctx.strokeStyle = '#8a6a2a';
        ctx.lineWidth = s * 0.06;
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.42);
        ctx.lineTo(0, s * 0.06);
        ctx.stroke();
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(0, s * 0.12, s * 0.26, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(90, 60, 16, 0.6)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, s * 0.12, s * 0.26, 0, TAU);
        ctx.stroke();
        // герб: красно-зелёный щит
        ctx.fillStyle = '#b0342a';
        ctx.beginPath();
        ctx.arc(0, s * 0.1, s * 0.12, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#3f8a4a';
        ctx.fillRect(-s * 0.1, s * 0.1, s * 0.2, s * 0.07);
        ctx.fillStyle = 'rgba(255, 235, 170, 0.9)';
        ctx.beginPath();
        ctx.arc(-s * 0.03, s * 0.05, s * 0.02, 0, TAU);
        ctx.arc(s * 0.03, s * 0.05, s * 0.02, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.beginPath();
        ctx.arc(-s * 0.08, s * 0.02, s * 0.05, 0, TAU);
        ctx.fill();
        break;
      }
      case 'steelTablet': {
        // Металлическая табличка с рисунками-загадкой.
        roundRect(ctx, -s * 0.32, -s * 0.36, s * 0.64, s * 0.72, s * 0.07);
        ctx.fillStyle = c;
        ctx.fill();
        ctx.strokeStyle = '#4f5c64';
        ctx.lineWidth = 2;
        roundRect(ctx, -s * 0.32, -s * 0.36, s * 0.64, s * 0.72, s * 0.07);
        ctx.stroke();
        ctx.fillStyle = '#4f5c64';
        for (const dx of [-1, 1]) {
          for (const dy of [-1, 1]) {
            ctx.beginPath();
            ctx.arc(dx * s * 0.22, dy * s * 0.24, s * 0.035, 0, TAU);
            ctx.fill();
          }
        }
        // лампочка и стакан
        ctx.strokeStyle = '#3c4a52';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(-s * 0.1, -s * 0.06, s * 0.1, 0, TAU);
        ctx.moveTo(-s * 0.14, s * 0.05);
        ctx.lineTo(-s * 0.06, s * 0.05);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(s * 0.04, -s * 0.16);
        ctx.lineTo(s * 0.22, -s * 0.16);
        ctx.lineTo(s * 0.18, s * 0.06);
        ctx.lineTo(s * 0.08, s * 0.06);
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = '#3c4a52';
        ctx.font = `700 ${Math.round(s * 0.15)}px Georgia, serif`;
        ctx.textAlign = 'center';
        ctx.fillText('Ы', s * 0.18, s * 0.28);
        break;
      }
      case 'jar': {
        // Глиняный горшочек, из которого выглядывают жетоны с буквой М.
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(-s * 0.24, -s * 0.14);
        ctx.lineTo(s * 0.24, -s * 0.14);
        ctx.quadraticCurveTo(s * 0.34, s * 0.18, s * 0.16, s * 0.32);
        ctx.lineTo(-s * 0.16, s * 0.32);
        ctx.quadraticCurveTo(-s * 0.34, s * 0.18, -s * 0.24, -s * 0.14);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#6b4526';
        roundRect(ctx, -s * 0.27, -s * 0.2, s * 0.54, s * 0.09, s * 0.03);
        ctx.fill();
        // жетоны
        for (let i = 0; i < 4; i++) {
          const tx = -s * 0.16 + i * s * 0.1;
          const ty = -s * 0.22 - (i % 2) * s * 0.05;
          ctx.fillStyle = '#c9d2d8';
          ctx.beginPath();
          ctx.arc(tx, ty, s * 0.07, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = '#6f7a82';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(tx, ty, s * 0.07, 0, TAU);
          ctx.stroke();
          ctx.fillStyle = '#3c4a52';
          ctx.font = `700 ${Math.round(s * 0.08)}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText('М', tx, ty + s * 0.025);
        }
        break;
      }
      case 'glassShard': {
        // Осколок стеклянного фасада: голубые грани.
        ctx.fillStyle = 'rgba(143, 214, 232, 0.82)';
        ctx.beginPath();
        ctx.moveTo(-s * 0.28, s * 0.24);
        ctx.lineTo(-s * 0.1, -s * 0.34);
        ctx.lineTo(s * 0.16, -s * 0.12);
        ctx.lineTo(s * 0.24, s * 0.26);
        ctx.lineTo(0, s * 0.1);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(228, 248, 252, 0.9)';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-s * 0.12, -s * 0.24);
        ctx.lineTo(s * 0.02, s * 0.08);
        ctx.moveTo(s * 0.02, -s * 0.08);
        ctx.lineTo(s * 0.18, s * 0.16);
        ctx.stroke();
        break;
      }
      case 'marker': {
        // Бронзовый «лягушонок» — столбик-указатель километража.
        ctx.strokeStyle = '#6a4a24';
        ctx.lineWidth = s * 0.08;
        ctx.beginPath();
        ctx.moveTo(0, s * 0.12);
        ctx.lineTo(0, s * 0.4);
        ctx.stroke();
        // указатель
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(-s * 0.3, -s * 0.2);
        ctx.lineTo(s * 0.3, -s * 0.2);
        ctx.lineTo(s * 0.38, -s * 0.08);
        ctx.lineTo(s * 0.3, s * 0.04);
        ctx.lineTo(-s * 0.3, s * 0.04);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(70, 46, 18, 0.6)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        // лягушонок сверху
        ctx.fillStyle = '#c9a24a';
        ctx.beginPath();
        ctx.ellipse(0, -s * 0.28, s * 0.14, s * 0.1, 0, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(-s * 0.09, -s * 0.36, s * 0.05, 0, TAU);
        ctx.arc(s * 0.09, -s * 0.36, s * 0.05, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#3c3a20';
        ctx.beginPath();
        ctx.arc(-s * 0.09, -s * 0.37, s * 0.02, 0, TAU);
        ctx.arc(s * 0.09, -s * 0.37, s * 0.02, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(60, 40, 16, 0.65)';
        ctx.font = `700 ${Math.round(s * 0.1)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('М', 0, -s * 0.04);
        break;
      }
      case 'track': {
        // Поросшая ракушками гусеница трактора.
        ctx.strokeStyle = c;
        ctx.lineWidth = s * 0.2;
        ctx.beginPath();
        ctx.moveTo(-s * 0.34, -s * 0.06);
        ctx.lineTo(s * 0.24, -s * 0.06);
        ctx.arc(s * 0.24, s * 0.04, s * 0.1, -Math.PI / 2, Math.PI / 2);
        ctx.lineTo(-s * 0.34, s * 0.14);
        ctx.arc(-s * 0.34, s * 0.04, s * 0.1, Math.PI / 2, (Math.PI * 3) / 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(40, 34, 26, 0.6)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 7; i++) {
          const tx = -s * 0.3 + i * s * 0.08;
          ctx.beginPath();
          ctx.moveTo(tx, -s * 0.18);
          ctx.lineTo(tx, s * 0.22);
          ctx.stroke();
        }
        // ракушки
        ctx.fillStyle = 'rgba(220, 232, 220, 0.55)';
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          ctx.arc(-s * 0.22 + i * s * 0.11, -s * 0.09 + (i % 2) * s * 0.07, s * 0.035, 0, TAU);
          ctx.fill();
        }
        break;
      }
      case 'pot': {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(-s * 0.24, -s * 0.18);
        ctx.lineTo(s * 0.24, -s * 0.18);
        ctx.quadraticCurveTo(s * 0.36, s * 0.16, s * 0.18, s * 0.34);
        ctx.lineTo(-s * 0.18, s * 0.34);
        ctx.quadraticCurveTo(-s * 0.36, s * 0.16, -s * 0.24, -s * 0.18);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#6b4526';
        roundRect(ctx, -s * 0.27, -s * 0.24, s * 0.54, s * 0.1, s * 0.03);
        ctx.fill();
        ctx.fillStyle = '#ffd257';
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          ctx.arc(-s * 0.16 + i * s * 0.08, -s * 0.2 + (i % 2) * s * 0.03, s * 0.055, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(255, 230, 150, 0.32)';
        ctx.beginPath();
        ctx.ellipse(-s * 0.1, s * 0.06, s * 0.06, s * 0.14, -0.2, 0, TAU);
        ctx.fill();
        break;
      }
      case 'rotaryPhone': {
        // Тяжёлый дисковый телефонный аппарат.
        ctx.fillStyle = c;
        roundRect(ctx, -s * 0.4, s * 0.02, s * 0.8, s * 0.26, s * 0.06);
        ctx.fill();
        ctx.strokeStyle = c;
        ctx.lineWidth = s * 0.13;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-s * 0.34, -s * 0.18);
        ctx.quadraticCurveTo(0, -s * 0.38, s * 0.34, -s * 0.18);
        ctx.stroke();
        ctx.lineCap = 'butt';
        // диск набора
        ctx.fillStyle = '#e8e0cc';
        ctx.beginPath();
        ctx.arc(0, s * 0.15, s * 0.2, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#2b3330';
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * s * 0.12, s * 0.15 + Math.sin(a) * s * 0.12, s * 0.028, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = '#7a4030';
        ctx.beginPath();
        ctx.arc(0, s * 0.15, s * 0.045, 0, TAU);
        ctx.fill();
        break;
      }
      case 'amber': {
        // Кусок янтаря с советской золотой монетой внутри.
        const amber = ctx.createLinearGradient(-s * 0.4, -s * 0.4, s * 0.4, s * 0.4);
        amber.addColorStop(0, '#f2c666');
        amber.addColorStop(0.5, c);
        amber.addColorStop(1, '#8a5a1c');
        ctx.fillStyle = amber;
        ctx.beginPath();
        ctx.moveTo(-s * 0.34, -s * 0.06);
        ctx.lineTo(-s * 0.14, -s * 0.36);
        ctx.lineTo(s * 0.18, -s * 0.3);
        ctx.lineTo(s * 0.36, -s * 0.02);
        ctx.lineTo(s * 0.22, s * 0.32);
        ctx.lineTo(-s * 0.16, s * 0.3);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 236, 180, 0.7)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        // монета внутри янтаря
        ctx.fillStyle = '#e8c24a';
        ctx.beginPath();
        ctx.arc(s * 0.04, s * 0.04, s * 0.13, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(120, 80, 20, 0.65)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(s * 0.04, s * 0.04, s * 0.13, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = 'rgba(120, 80, 20, 0.7)';
        ctx.font = `700 ${Math.round(s * 0.13)}px Georgia, serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('★', s * 0.04, s * 0.05);
        break;
      }
      case 'pedal': {
        // Алюминиевая педаль велосипеда «Аист».
        ctx.fillStyle = c;
        roundRect(ctx, -s * 0.32, -s * 0.14, s * 0.46, s * 0.28, s * 0.04);
        ctx.fill();
        ctx.strokeStyle = '#8a949c';
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.moveTo(-s * 0.28 + i * s * 0.1, -s * 0.12);
          ctx.lineTo(-s * 0.28 + i * s * 0.1, s * 0.12);
          ctx.stroke();
        }
        ctx.strokeStyle = '#6d777e';
        ctx.lineWidth = s * 0.09;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(s * 0.14, 0);
        ctx.lineTo(s * 0.36, -s * 0.14);
        ctx.stroke();
        ctx.lineCap = 'butt';
        ctx.fillStyle = '#4f5a62';
        ctx.beginPath();
        ctx.arc(s * 0.14, 0, s * 0.06, 0, TAU);
        ctx.fill();
        break;
      }
      case 'net': {
        // Сетка с бутылками: одна бутылка с золотыми монетами.
        ctx.strokeStyle = c;
        ctx.lineWidth = s * 0.05;
        ctx.beginPath();
        ctx.moveTo(-s * 0.3, -s * 0.28);
        ctx.quadraticCurveTo(-s * 0.4, 0, -s * 0.26, s * 0.3);
        ctx.quadraticCurveTo(0, s * 0.38, s * 0.28, s * 0.26);
        ctx.quadraticCurveTo(s * 0.4, 0, s * 0.28, -s * 0.26);
        ctx.closePath();
        ctx.stroke();
        ctx.strokeStyle = 'rgba(70, 80, 60, 0.75)';
        ctx.lineWidth = s * 0.025;
        for (let i = 1; i < 4; i++) {
          const k = -0.3 + i * 0.15;
          ctx.beginPath();
          ctx.moveTo(k * s, -s * 0.26);
          ctx.lineTo(k * s, s * 0.3);
          ctx.moveTo(-s * 0.28, k * s);
          ctx.lineTo(s * 0.28, k * s);
          ctx.stroke();
        }
        for (let i = 0; i < 3; i++) {
          const bx = -s * 0.15 + i * s * 0.15;
          const by = -s * 0.04 + (i % 2) * s * 0.1;
          ctx.fillStyle = i === 1 ? '#c8a84a' : '#5f8a5a';
          roundRect(ctx, bx - s * 0.04, by - s * 0.1, s * 0.08, s * 0.2, s * 0.03);
          ctx.fill();
        }
        break;
      }
      case 'spearhead': {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.44);
        ctx.quadraticCurveTo(s * 0.18, -s * 0.1, s * 0.1, s * 0.2);
        ctx.lineTo(0, s * 0.34);
        ctx.lineTo(-s * 0.1, s * 0.2);
        ctx.quadraticCurveTo(-s * 0.18, -s * 0.1, 0, -s * 0.44);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(50, 60, 64, 0.65)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.38);
        ctx.lineTo(0, s * 0.24);
        ctx.stroke();
        ctx.fillStyle = '#5f6a6e';
        ctx.beginPath();
        ctx.ellipse(0, s * 0.28, s * 0.09, s * 0.14, 0, 0, TAU);
        ctx.fill();
        break;
      }
      case 'sword': {
        const g = ctx.createLinearGradient(-s * 0.1, 0, s * 0.1, 0);
        g.addColorStop(0, '#8d989e');
        g.addColorStop(0.5, '#eef3f4');
        g.addColorStop(1, '#a8b2b6');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.62);
        ctx.lineTo(s * 0.1, -s * 0.48);
        ctx.lineTo(s * 0.08, s * 0.06);
        ctx.lineTo(-s * 0.08, s * 0.06);
        ctx.lineTo(-s * 0.1, -s * 0.48);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.58);
        ctx.lineTo(0, s * 0.02);
        ctx.stroke();
        ctx.fillStyle = '#c9a24a';
        ctx.fillRect(-s * 0.3, s * 0.06, s * 0.6, s * 0.08);
        ctx.fillStyle = '#6a4a2a';
        roundRect(ctx, -s * 0.055, s * 0.14, s * 0.11, s * 0.24, s * 0.03);
        ctx.fill();
        ctx.fillStyle = '#c9a24a';
        ctx.beginPath();
        ctx.arc(0, s * 0.44, s * 0.065, 0, TAU);
        ctx.fill();
        break;
      }
      case 'belt': {
        ctx.strokeStyle = c;
        ctx.lineWidth = s * 0.14;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-s * 0.42, s * 0.12);
        ctx.quadraticCurveTo(0, -s * 0.22, s * 0.42, s * 0.1);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 236, 180, 0.65)';
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 7; i++) {
          const k = i / 6;
          const x = -s * 0.3 + k * s * 0.6;
          const y = s * 0.02 - Math.sin(k * Math.PI) * s * 0.1;
          ctx.beginPath();
          ctx.moveTo(x, y - 3);
          ctx.lineTo(x + 3, y + 3);
          ctx.stroke();
        }
        ctx.fillStyle = '#e8c35a';
        ctx.beginPath();
        ctx.arc(0, s * 0.02, s * 0.1, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#7a5a20';
        ctx.beginPath();
        ctx.arc(0, s * 0.02, s * 0.05, 0, TAU);
        ctx.fill();
        break;
      }
      case 'seal': {
        ctx.strokeStyle = '#6a5a3a';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-s * 0.2, -s * 0.34);
        ctx.quadraticCurveTo(0, -s * 0.5, s * 0.2, -s * 0.34);
        ctx.stroke();
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 0.3, s * 0.38, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(50, 55, 50, 0.7)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 0.22, s * 0.29, 0, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = 'rgba(60, 65, 58, 0.75)';
        ctx.beginPath();
        ctx.ellipse(0, -s * 0.06, s * 0.1, s * 0.15, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(60, 65, 58, 0.75)';
        ctx.fillRect(-s * 0.13, s * 0.1, s * 0.26, s * 0.04);
        ctx.beginPath();
        ctx.arc(-s * 0.06, s * 0.17, s * 0.03, 0, TAU);
        ctx.arc(s * 0.06, s * 0.17, s * 0.03, 0, TAU);
        ctx.fill();
        break;
      }
      case 'mummy': {
        // спелёнатое тело с головой, полосами бинтов и золотым амулетом
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.ellipse(0, s * 0.08, s * 0.26, s * 0.44, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#e8dcc0';
        ctx.beginPath();
        ctx.ellipse(0, -s * 0.32, s * 0.17, s * 0.2, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(150, 130, 90, 0.7)';
        ctx.lineWidth = 1.4;
        for (let i = 0; i < 6; i++) {
          const y = -s * 0.16 + i * s * 0.11;
          ctx.beginPath();
          ctx.moveTo(-s * 0.22, y);
          ctx.quadraticCurveTo(0, y - s * 0.04, s * 0.22, y);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(110, 95, 60, 0.65)';
        ctx.beginPath();
        ctx.moveTo(-s * 0.13, -s * 0.4);
        ctx.lineTo(s * 0.12, -s * 0.42);
        ctx.stroke();
        ctx.fillStyle = '#e8c35a';
        ctx.beginPath();
        ctx.arc(0, -s * 0.02, s * 0.08, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#2c3a4a';
        ctx.beginPath();
        ctx.arc(0, -s * 0.02, s * 0.035, 0, TAU);
        ctx.fill();
        break;
      }
      case 'necklace': {
        ctx.strokeStyle = c;
        ctx.lineWidth = s * 0.055;
        ctx.beginPath();
        ctx.arc(0, -s * 0.04, s * 0.32, Math.PI * 0.12, Math.PI * 0.88, true);
        ctx.stroke();
        for (let i = 0; i < 9; i++) {
          const a = Math.PI * (0.12 + (i / 8) * 0.76);
          ctx.fillStyle = i % 2 ? '#e88a5a' : '#5bd8e8';
          ctx.beginPath();
          ctx.arc(Math.cos(a) * s * 0.32, -s * 0.04 - Math.sin(a) * s * 0.32, s * 0.045, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.3);
        ctx.lineTo(s * 0.12, -s * 0.12);
        ctx.lineTo(0, s * 0.04);
        ctx.lineTo(-s * 0.12, -s * 0.12);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#8a3a24';
        ctx.beginPath();
        ctx.arc(0, -s * 0.12, s * 0.035, 0, TAU);
        ctx.fill();
        break;
      }
      case 'wordTablet': {
        ctx.fillStyle = c;
        roundRect(ctx, -s * 0.36, -s * 0.3, s * 0.72, s * 0.6, s * 0.07);
        ctx.fill();
        ctx.strokeStyle = 'rgba(120, 94, 52, 0.45)';
        ctx.lineWidth = 1.2;
        roundRect(ctx, -s * 0.3, -s * 0.24, s * 0.6, s * 0.48, s * 0.04);
        ctx.stroke();
        ctx.fillStyle = '#4a3a22';
        ctx.font = `700 ${Math.max(6, s * 0.16)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(def.en || 'word', 0, 0);
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.fillRect(-s * 0.28, -s * 0.2, s * 0.56, 2);
        break;
      }
      default: {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.36, 0, TAU);
        ctx.fill();
      }
    }

    // блик металла
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-s * 0.2, s * 0.22);
    ctx.lineTo(-s * 0.06, s * 0.1);
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.restore();

    // пунктир прилипания
    if (item && item.attached && item.grabT < 0.9) {
      const a = 1 - item.grabT / 0.9;
      const m = this.lastMagnet;
      if (m) {
        ctx.save();
        ctx.globalAlpha = a * 0.8;
        ctx.strokeStyle = '#ffe08a';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(m.x, m.y);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // --- погружение ---------------------------------------------------------

  /** Подводная сцена ныряния с яхты или корабля. */
  drawDive(game) {
    const ctx = this.ctx;
    const W = this.worldW;
    const H = this.worldH;
    const scene = game.scene;
    const d = game.dive;
    const t = game.time;

    ctx.save();

    // глубина
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#39c4cc');
    bg.addColorStop(0.35, '#0f8fa2');
    bg.addColorStop(0.72, '#075c72');
    bg.addColorStop(1, '#04303f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // поверхность и лучи
    ctx.fillStyle = 'rgba(220, 255, 255, 0.22)';
    for (let i = 0; i < 6; i++) {
      const x = W * (0.08 + i * 0.17) + Math.sin(t * 0.8 + i) * 20;
      ctx.beginPath();
      ctx.ellipse(x, 18 + Math.sin(t * 1.1 + i) * 3, 80, 7, 0, 0, TAU);
      ctx.fill();
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const x = W * (0.08 + i * 0.14);
      const g = ctx.createLinearGradient(x, 0, x + 80, H * 0.8);
      g.addColorStop(0, 'rgba(200, 255, 250, 0.13)');
      g.addColorStop(1, 'rgba(200, 255, 250, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x - 20, 0);
      ctx.lineTo(x + 20, 0);
      ctx.lineTo(x + 150, H * 0.85);
      ctx.lineTo(x + 40, H * 0.85);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // дальние рифы в синеве
    ctx.fillStyle = 'rgba(5, 78, 96, 0.55)';
    for (let i = 0; i < 5; i++) {
      const rx = W * (i / 4.4) + Math.sin(i * 2.1) * 30;
      ctx.beginPath();
      ctx.ellipse(rx, H * 0.8, W * 0.16, H * 0.1, 0, Math.PI, TAU);
      ctx.fill();
    }

    // песчаное дно
    const bedY = scene.bedY + 20;
    const bed = ctx.createLinearGradient(0, bedY - 40, 0, H);
    bed.addColorStop(0, '#d8c79a');
    bed.addColorStop(1, '#8a7a52');
    ctx.fillStyle = bed;
    ctx.beginPath();
    ctx.moveTo(-20, H);
    ctx.lineTo(-20, bedY - 10);
    for (let x = 0; x <= W; x += 40) {
      ctx.lineTo(x, bedY - 14 + Math.sin(x * 0.012) * 14 + Math.sin(x * 0.03) * 4);
    }
    ctx.lineTo(W + 20, H);
    ctx.closePath();
    ctx.fill();

    // кораллы и камни
    this.drawCorals(ctx, W, bedY - 4, t, { mid: '#6a5a3a' });
    for (let i = 0; i < 5; i++) {
      const x = W * (0.12 + i * 0.19);
      ctx.fillStyle = i % 2 ? '#8a7a5a' : '#6f6a52';
      ctx.beginPath();
      ctx.ellipse(x, bedY - 6, 22 + (i % 3) * 6, 10, 0, Math.PI, TAU);
      ctx.fill();
    }

    // подводные растения
    for (let i = 0; i < 12; i++) {
      const x = W * (0.04 + i * 0.083);
      const hh = 34 + ((i * 37) % 46);
      ctx.strokeStyle = i % 2 ? 'rgba(60, 150, 92, 0.75)' : 'rgba(40, 124, 110, 0.7)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      const sway = Math.sin(t * 1.4 + i) * 9;
      ctx.beginPath();
      ctx.moveTo(x, bedY);
      ctx.quadraticCurveTo(x + sway, bedY - hh * 0.55, x + sway * 1.7, bedY - hh);
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 3, bedY);
      ctx.quadraticCurveTo(x + 10 + sway, bedY - hh * 0.4, x + 9 + sway * 1.3, bedY - hh * 0.8);
      ctx.stroke();
      ctx.lineCap = 'butt';
    }

    // стайка мелких рыбок у рифа
    for (let i = 0; i < 14; i++) {
      const x = W * (0.1 + ((i * 0.073) % 0.86)) + Math.sin(t * 1.1 + i * 1.7) * 24;
      const y = H * (0.3 + ((i * 0.137) % 0.46)) + Math.cos(t * 0.9 + i) * 9;
      const dir = i % 2 ? 1 : -1;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(dir, 1);
      ctx.fillStyle = ['#ffd257', '#ff8a5b', '#5bd8e8', '#b48aff', '#8affb0'][i % 5];
      ctx.beginPath();
      ctx.ellipse(0, 0, 7, 3.4, 0, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-5, 0);
      ctx.lineTo(-11, -4);
      ctx.lineTo(-11, 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#14242a';
      ctx.beginPath();
      ctx.arc(4, -0.8, 1, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // медузы
    for (let i = 0; i < 3; i++) {
      const jx = W * (0.22 + i * 0.27) + Math.sin(t * 0.5 + i * 2) * 28;
      const jy = H * (0.26 + i * 0.09) + Math.sin(t * 0.8 + i) * 14;
      ctx.save();
      ctx.translate(jx, jy);
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = 'rgba(205, 240, 255, 0.55)';
      ctx.beginPath();
      ctx.arc(0, 0, 13, Math.PI, TAU);
      ctx.quadraticCurveTo(0, 8, -13, 0);
      ctx.fill();
      ctx.strokeStyle = 'rgba(220, 250, 255, 0.45)';
      ctx.lineWidth = 1.4;
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath();
        ctx.moveTo(k * 4, 2);
        ctx.quadraticCurveTo(k * 4 + Math.sin(t * 3 + k) * 5, 16, k * 4 + Math.sin(t * 2.4 + k) * 7, 28);
        ctx.stroke();
      }
      ctx.restore();
    }

    // светящиеся частички планктона
    for (let i = 0; i < 26; i++) {
      const px = W * ((i * 0.171) % 1) + Math.sin(t * 0.6 + i) * 16;
      const py = H * ((i * 0.263) % 0.9) + Math.cos(t * 0.5 + i * 1.3) * 12;
      ctx.fillStyle = i % 3 ? 'rgba(210, 255, 250, 0.35)' : 'rgba(255, 240, 180, 0.4)';
      ctx.beginPath();
      ctx.arc(px, py, 1 + (i % 3) * 0.5, 0, TAU);
      ctx.fill();
    }

    // мангровые корни на дальнем краю лагуны — в них лежит якорь «Чёрной жемчужины»
    const anchor = game.mangroveAnchorPending ? game.mangroveAnchorPos() : null;
    if (anchor) {
      ctx.strokeStyle = 'rgba(62, 100, 60, 0.9)';
      ctx.lineCap = 'round';
      for (let i = -2; i <= 2; i++) {
        ctx.lineWidth = 6 - Math.abs(i);
        ctx.beginPath();
        ctx.moveTo(anchor.x + i * 16, 0);
        ctx.quadraticCurveTo(anchor.x + i * 20 - 14, bedY * 0.55, anchor.x + i * 18, bedY - 8);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(86, 132, 76, 0.8)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 5; i++) {
        const ry = bedY - 26 - i * 26;
        ctx.beginPath();
        ctx.moveTo(anchor.x - 34, ry);
        ctx.quadraticCurveTo(anchor.x, ry + 12, anchor.x + 34, ry - 4);
        ctx.stroke();
      }
      ctx.lineCap = 'butt';

      // сам якорь в корнях, с пульсирующим бликом
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.6);
      const glow = ctx.createRadialGradient(anchor.x, anchor.y, 4, anchor.x, anchor.y, 54);
      glow.addColorStop(0, `rgba(255, 226, 150, ${0.25 + pulse * 0.3})`);
      glow.addColorStop(1, 'rgba(255, 214, 90, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(anchor.x, anchor.y, 54, 0, TAU);
      ctx.fill();

      ctx.save();
      ctx.translate(anchor.x, anchor.y + Math.sin(t * 1.6) * 2);
      ctx.strokeStyle = '#cfd8dc';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, -30, 5, 0, TAU);
      ctx.moveTo(0, -24);
      ctx.lineTo(0, 24);
      ctx.moveTo(-14, -10);
      ctx.lineTo(14, -10);
      ctx.moveTo(-22, 4);
      ctx.quadraticCurveTo(-16, 28, 0, 28);
      ctx.quadraticCurveTo(16, 28, 22, 4);
      ctx.stroke();
      ctx.restore();

      // пинпойнтер пищит громче, когда якорь рядом
      const anchorD = Math.hypot(anchor.x - d.x, anchor.y - d.y);
      if (anchorD < 260) {
        ctx.save();
        ctx.globalAlpha = 0.4 + (1 - anchorD / 260) * 0.6;
        ctx.strokeStyle = '#f0ff9a';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.arc(anchor.x, anchor.y, 34 + Math.sin(t * 5) * 3, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }

      ctx.fillStyle = '#ffe9a8';
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ЯКОРЬ', anchor.x, anchor.y - 58);
    }

    // стайка рыб
    for (let i = 0; i < 8; i++) {
      const x = W * (0.15 + i * 0.1) + Math.sin(t * 0.7 + i * 1.9) * 50;
      const y = H * (0.2 + (i % 4) * 0.11) + Math.cos(t * 0.9 + i) * 12;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(i % 2 ? 1 : -1, 1);
      ctx.fillStyle = ['#ffd257', '#ff8a5b', '#5bd8e8', '#b48aff'][i % 4];
      ctx.beginPath();
      ctx.ellipse(0, 0, 10, 4.6, 0, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-8, 0);
      ctx.lineTo(-16, -5);
      ctx.lineTo(-16, 5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#1d2a2e';
      ctx.beginPath();
      ctx.arc(6, -1, 1.2, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // разбитый корабль на дне: в трюм можно заплыть и спрятаться
    this.drawDiveWreck(ctx, game, t);

    // мелкие грузы
    for (const it of d.cargo) {
      if (it.taken) continue;
      const bob = Math.sin(t * 2 + it.bob) * 3;
      const y = it.y + bob;
      ctx.save();
      ctx.globalAlpha = 0.92;
      const glowR = it.wreck ? 46 : 28;
      const glow = ctx.createRadialGradient(it.x, y, 2, it.x, y, glowR);
      glow.addColorStop(0, it.wreck ? 'rgba(255, 220, 110, 0.7)' : 'rgba(255, 230, 140, 0.5)');
      glow.addColorStop(1, 'rgba(255, 220, 120, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(it.x, y, glowR, 0, TAU);
      ctx.fill();
      if (it.wreck) {
        // сундучок с золотом в трюме
        ctx.fillStyle = '#7a4a24';
        roundRect(ctx, it.x - 15, y - 10, 30, 20, 5);
        ctx.fill();
        ctx.fillStyle = '#e8b84a';
        roundRect(ctx, it.x - 15, y - 12, 30, 8, 4);
        ctx.fill();
        ctx.fillStyle = '#ffe08a';
        roundRect(ctx, it.x - 4, y - 2, 8, 8, 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(60, 38, 18, 0.7)';
        ctx.lineWidth = 1.2;
        roundRect(ctx, it.x - 15, y - 10, 30, 20, 5);
        ctx.stroke();
      } else {
        ctx.fillStyle = it.color;
        roundRect(ctx, it.x - 11, y - 9, 22, 18, 4);
        ctx.fill();
        ctx.strokeStyle = 'rgba(60, 48, 26, 0.7)';
        ctx.lineWidth = 1.2;
        roundRect(ctx, it.x - 11, y - 9, 22, 18, 4);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(60, 48, 26, 0.5)';
        ctx.beginPath();
        ctx.moveTo(it.x - 8, y - 2);
        ctx.lineTo(it.x + 8, y - 2);
        ctx.moveTo(it.x, y - 9);
        ctx.lineTo(it.x, y + 9);
        ctx.stroke();
      }
      ctx.restore();

      if (d.pin > 0.25) {
        const dist = Math.hypot(it.x - d.x, it.y - d.y);
        if (dist < 230) {
          ctx.save();
          ctx.globalAlpha = 0.35 + d.pin * 0.5;
          ctx.strokeStyle = '#f0ff9a';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 5]);
          ctx.beginPath();
          ctx.arc(it.x, y, 18 + Math.sin(t * 5) * 2, 0, TAU);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // морские звери: мурена, акула, осьминог, скат и кит
    for (const a of d.animals || []) this.drawDiveAnimal(ctx, game, a, t);

    // вспышка выстрела из подводного ружья
    if (d.shotFx) {
      const f = d.shotFx;
      const k = Math.max(0, f.t / f.max);
      ctx.save();
      ctx.globalAlpha = 0.35 + k * 0.65;
      ctx.strokeStyle = f.hit ? '#fff2a8' : 'rgba(200, 240, 255, 0.7)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(f.x1, f.y1);
      ctx.lineTo(f.x2, f.y2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(f.x1, f.y1);
      ctx.lineTo(f.x2, f.y2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(220,255,255,0.7)';
      for (let i = 0; i < 5; i++) {
        const bx = f.x2 + Math.sin(t * 9 + i * 1.7) * (12 + i * 4);
        const by = f.y2 - 8 - i * 7 - ((t * 30 + i * 9) % 18);
        ctx.beginPath();
        ctx.arc(bx, by, 2 + (i % 2), 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    // ныряльщик с маской и подводным ружьём
    const face = d.face || (d.target && d.target.x < d.x ? -1 : 1);
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.scale(face, 1);
    const kick = Math.sin(t * 7) * 0.18;
    // ласты
    ctx.save();
    ctx.translate(-34, 2);
    ctx.rotate(kick);
    ctx.fillStyle = '#2f6f8f';
    ctx.beginPath();
    ctx.ellipse(-12, 0, 15, 5, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
    // тело
    ctx.fillStyle = '#2a5872';
    roundRect(ctx, -30, -7, 52, 15, 7);
    ctx.fill();
    // голова и маска
    ctx.fillStyle = '#e8b98a';
    ctx.beginPath();
    ctx.arc(26, -1, 8, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(160, 235, 245, 0.75)';
    roundRect(ctx, 25, -7, 9, 7, 3);
    ctx.fill();
    ctx.strokeStyle = '#1d4a5f';
    ctx.lineWidth = 1.6;
    roundRect(ctx, 25, -7, 9, 7, 3);
    ctx.stroke();
    // трубка
    ctx.strokeStyle = '#ffd257';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(24, -6);
    ctx.quadraticCurveTo(18, -22, 28, -24);
    ctx.stroke();
    // рука с подводным ружьём или пинпойнтером
    ctx.strokeStyle = '#2a5872';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(14, 5);
    ctx.lineTo(30, 13);
    ctx.stroke();
    if (game.hasHarpoon) {
      ctx.fillStyle = '#3c4650';
      roundRect(ctx, 26, 8, 34, 6, 3);
      ctx.fill();
      ctx.fillStyle = '#6b7a86';
      roundRect(ctx, 54, 9.5, 20, 3.4, 1.7);
      ctx.fill();
      ctx.fillStyle = '#f0b040';
      roundRect(ctx, 34, 15, 10, 8, 2);
      ctx.fill();
      ctx.strokeStyle = '#ffd257';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(39, 23);
      ctx.lineTo(42, 29);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#3f4a52';
      roundRect(ctx, 29, 10, 14, 5, 2.5);
      ctx.fill();
      ctx.fillStyle = d.pin > 0.35 ? '#a8f06a' : '#f06a5a';
      ctx.beginPath();
      ctx.arc(44, 12.5, 2, 0, TAU);
      ctx.fill();
    }
    // баллон
    ctx.fillStyle = '#c8ccd2';
    roundRect(ctx, -22, -16, 20, 9, 4.5);
    ctx.fill();
    ctx.restore();

    // пузырьки
    for (let i = 0; i < 7; i++) {
      const bx = d.x - 8 + Math.sin(t * 3 + i) * 8;
      const by = d.y - 18 - (((t * 40 + i * 26) % 120));
      ctx.strokeStyle = 'rgba(220, 255, 255, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(bx, by, 2 + (i % 3), 0, TAU);
      ctx.stroke();
    }

    // HUD: воздух, здоровье, грузы, патроны и подсказка.
    // Рисуем в координатах экрана, чтобы он не уезжал вместе с камерой.
    ctx.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, 0, 0);
    const SW = this.viewW;
    const SH = this.viewH;
    const pad = 26;
    const panelW = Math.min(440, SW - pad * 2);
    const panelH = 104;
    ctx.fillStyle = 'rgba(3, 30, 40, 0.62)';
    roundRect(ctx, pad, pad, panelW, panelH, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(140, 235, 240, 0.25)';
    ctx.lineWidth = 1;
    roundRect(ctx, pad, pad, panelW, panelH, 14);
    ctx.stroke();

    const barW = Math.max(70, Math.min(240, panelW - 190));
    ctx.textAlign = 'left';
    ctx.fillStyle = '#d8f8ff';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText('ВОЗДУХ', pad + 16, pad + 22);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    roundRect(ctx, pad + 84, pad + 13, barW, 10, 5);
    ctx.fill();
    const oxyK = game.airBalloon ? 1 : clamp(d.oxy / 34, 0, 1);
    ctx.fillStyle = oxyK > 0.35 ? '#7ae0e0' : '#ff8a70';
    roundRect(ctx, pad + 84, pad + 13, Math.max(2, barW * oxyK), 10, 5);
    ctx.fill();
    ctx.fillStyle = game.airBalloon ? '#9affd0' : '#9fdfe8';
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillText(game.airBalloon ? '∞' : `${Math.ceil(d.oxy)} с`, pad + 94 + barW, pad + 22);

    const hpK = clamp(game.health / game.maxHealth, 0, 1);
    ctx.fillStyle = '#ffd0d0';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText('ЗДОРОВЬЕ', pad + 16, pad + 48);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    roundRect(ctx, pad + 104, pad + 39, barW, 10, 5);
    ctx.fill();
    ctx.fillStyle = hpK > 0.6 ? '#5fd97b' : hpK > 0.3 ? '#ffb545' : '#ff5b48';
    roundRect(ctx, pad + 104, pad + 39, Math.max(2, barW * hpK), 10, 5);
    ctx.fill();
    ctx.fillStyle = '#ffe1a8';
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillText(`${Math.round(game.health)} / ${game.maxHealth}`, pad + 114 + barW, pad + 48);

    ctx.fillStyle = '#d8f8ff';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillText(`Грузы: ${d.collected.length} · ${d.value} монет`, pad + 16, pad + 74);
    const ammoText = game.infiniteAmmo
      ? 'Патроны: ∞'
      : game.hasHarpoon
        ? `Патроны: ${game.harpoonAmmo}`
        : 'Ружьё: нет';
    ctx.textAlign = 'right';
    ctx.fillStyle = game.infiniteAmmo
      ? '#9affd0'
      : game.hasHarpoon && game.harpoonAmmo > 0
        ? '#ffe08a'
        : '#ffb0a0';
    ctx.fillText(ammoText, pad + panelW - 16, pad + 74);
    ctx.textAlign = 'left';
    ctx.fillStyle = d.inWreck ? '#9affd0' : 'rgba(200, 240, 245, 0.75)';
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.fillText(
      d.inWreck ? 'ТРЮМ КОРАБЛЯ · звери не достанут' : 'В воде кусают. Трюм — укрытие.',
      pad + 16,
      pad + 94
    );

    // красная вспышка при укусе
    if (d.hurtFlash > 0) {
      const g = ctx.createRadialGradient(
        SW / 2,
        SH / 2,
        Math.min(SW, SH) * 0.25,
        SW / 2,
        SH / 2,
        Math.max(SW, SH) * 0.7
      );
      g.addColorStop(0, 'rgba(255, 40, 40, 0)');
      g.addColorStop(1, `rgba(255, 30, 30, ${clamp(d.hurtFlash / 0.55, 0, 1) * 0.55})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, SW, SH);
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(230, 255, 255, 0.78)';
    ctx.font = '600 11px system-ui, sans-serif';
    const hintLines = game.mangroveAnchorPending
      ? ['Плыви к корням справа: там якорь. Берегись мурены!']
      : game.hasHarpoon
        ? [
            'Нажми на акулу, ската или осьминога — выстрел.',
            'В кита не стреляй: штраф 1000! Мурену ружьё не берёт.',
          ]
        : [
            'Веди пальцем — плыви. Прячься в трюме корабля.',
            'Для охоты купи подводное ружьё в магазине.',
          ];
    hintLines.forEach((line, i) => {
      ctx.fillText(line, SW / 2, SH - 34 - (hintLines.length - 1 - i) * 15);
    });

    // Якорь за краем экрана: стрелка у края показывает, куда плыть.
    if (game.mangroveAnchorPending) {
      const a = game.mangroveAnchorPos();
      const ax = a.x - this.camX;
      const ay = clamp(a.y - this.camY, 110, SH - 90);
      if (ax > SW - 20 || ax < 20) {
        const toRight = ax >= SW / 2;
        const ex = toRight ? SW - 46 : 46;
        const pulse = 0.5 + 0.5 * Math.sin(t * 5);
        ctx.save();
        ctx.globalAlpha = 0.7 + pulse * 0.3;
        ctx.fillStyle = 'rgba(6, 40, 46, 0.78)';
        roundRect(ctx, ex - 42, ay - 14, 84, 28, 14);
        ctx.fill();
        ctx.fillStyle = '#ffe9a8';
        ctx.font = '700 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(toRight ? 'ЯКОРЬ ▶' : '◀ ЯКОРЬ', ex, ay + 4);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  /** Разбитый корабль на дне во время ныряния. */
  drawDiveWreck(ctx, game, t) {
    const w = game.diveWreck();
    const left = w.x - w.w * 0.5;
    const right = w.x + w.w * 0.5;
    const top = w.top;
    const bottom = w.bottom;
    const inner = w.inside;
    ctx.save();

    // тень на песке
    ctx.fillStyle = 'rgba(4, 30, 36, 0.38)';
    ctx.beginPath();
    ctx.ellipse(w.x, bottom + 6, w.w * 0.58, 16, 0, 0, TAU);
    ctx.fill();

    // тёмный трюм: в него можно заплыть
    const cabin = ctx.createLinearGradient(0, top, 0, bottom);
    cabin.addColorStop(0, 'rgba(3, 20, 28, 0.94)');
    cabin.addColorStop(0.6, 'rgba(8, 34, 38, 0.95)');
    cabin.addColorStop(1, 'rgba(20, 42, 38, 0.96)');
    ctx.fillStyle = cabin;
    ctx.beginPath();
    ctx.moveTo(left + w.w * 0.1, top + 20);
    ctx.quadraticCurveTo(w.x, top - 6, right - w.w * 0.04, top + 16);
    ctx.quadraticCurveTo(right + 10, top + w.h * 0.6, right - w.w * 0.02, bottom - 22);
    ctx.lineTo(left + w.w * 0.12, bottom - 22);
    ctx.closePath();
    ctx.fill();

    // мягкий свет в трюме
    const glow = ctx.createRadialGradient(
      inner.x + inner.w * 0.4,
      inner.y + inner.h * 0.5,
      4,
      inner.x + inner.w * 0.4,
      inner.y + inner.h * 0.5,
      inner.w * 0.9
    );
    glow.addColorStop(0, 'rgba(255, 214, 120, 0.22)');
    glow.addColorStop(1, 'rgba(255, 214, 120, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(inner.x - 20, inner.y - 10, inner.w + 40, inner.h + 20);

    // рёбра корпуса внутри
    ctx.strokeStyle = 'rgba(120, 80, 46, 0.35)';
    ctx.lineWidth = 5;
    for (let i = 0; i < 4; i++) {
      const rx = left + w.w * (0.34 + i * 0.15);
      ctx.beginPath();
      ctx.moveTo(rx, top + 16);
      ctx.quadraticCurveTo(rx + 8, (top + bottom) / 2, rx, bottom - 22);
      ctx.stroke();
    }

    // обшивка корпуса: толстые доски
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#5d3c22';
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(left + w.w * 0.13, top + 10);
    ctx.quadraticCurveTo(w.x, top - 12, right - w.w * 0.05, top + 10);
    ctx.stroke();

    ctx.strokeStyle = '#4a2d18';
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(left + w.w * 0.06, bottom - 24);
    ctx.quadraticCurveTo(w.x, bottom + 16, right - w.w * 0.03, bottom - 24);
    ctx.stroke();

    ctx.strokeStyle = '#5d3c22';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(right - w.w * 0.055, bottom - 22);
    ctx.quadraticCurveTo(right + 14, top + w.h * 0.55, right - w.w * 0.05, top + 10);
    ctx.stroke();

    // швы досок
    ctx.strokeStyle = 'rgba(30, 16, 8, 0.5)';
    ctx.lineWidth = 1.6;
    for (let i = 1; i <= 3; i++) {
      const yy = bottom - 22 + i * 7;
      ctx.beginPath();
      ctx.moveTo(left + w.w * 0.14, yy - 2);
      ctx.quadraticCurveTo(w.x, yy + 16, right - w.w * 0.06, yy - 4);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255, 210, 150, 0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left + w.w * 0.16, top + 3);
    ctx.quadraticCurveTo(w.x, top - 17, right - w.w * 0.07, top + 4);
    ctx.stroke();

    // иллюминаторы
    for (let i = 0; i < 2; i++) {
      const px = right - w.w * 0.17 - i * w.w * 0.11;
      const py = top + w.h * 0.5 + i * 6;
      ctx.fillStyle = 'rgba(140, 225, 240, 0.25)';
      ctx.beginPath();
      ctx.arc(px, py, 12, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#c8a24a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(px, py, 10, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = 'rgba(20, 70, 86, 0.8)';
      ctx.beginPath();
      ctx.arc(px, py, 7, 0, TAU);
      ctx.fill();
    }

    // сломанная мачта с лоскутом паруса
    const mastX = w.x + w.w * 0.16;
    ctx.strokeStyle = '#4a2f1a';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(mastX, top + 12);
    ctx.quadraticCurveTo(mastX + 12, top - 28, mastX + 30, top - 58);
    ctx.stroke();
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(mastX + 4, top - 26);
    ctx.lineTo(mastX + 54, top - 40);
    ctx.stroke();
    ctx.fillStyle = 'rgba(216, 204, 170, 0.5)';
    ctx.beginPath();
    ctx.moveTo(mastX + 10, top - 24);
    ctx.quadraticCurveTo(mastX + 30 + Math.sin(t * 1.6) * 5, top - 6, mastX + 48, top - 34);
    ctx.quadraticCurveTo(mastX + 26, top - 28, mastX + 10, top - 24);
    ctx.fill();

    // вывеска у входа
    const lx = w.x - w.w * 0.25;
    const ly = top - 16;
    ctx.fillStyle = 'rgba(4, 34, 44, 0.78)';
    roundRect(ctx, lx - 58, ly - 16, 132, 24, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 224, 138, 0.45)';
    ctx.lineWidth = 1.2;
    roundRect(ctx, lx - 58, ly - 16, 132, 24, 12);
    ctx.stroke();
    ctx.fillStyle = '#ffe8a8';
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ТРЮМ · ВХОД', lx + 8, ly);

    // укрытие внутри: пунктирная рамка и подпись
    ctx.strokeStyle = 'rgba(150, 255, 220, 0.3)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([6, 7]);
    roundRect(ctx, inner.x, inner.y, inner.w, inner.h, 14);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(170, 255, 225, 0.65)';
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.fillText('УКРЫТИЕ', inner.x + inner.w * 0.5, inner.y + 13);
    ctx.restore();
  }

  /** Морские звери в подводном мире: мурена, акула, осьминог, скат и кит. */
  drawDiveAnimal(ctx, game, a, t) {
    if (a.gone) return;
    const fade = a.fleeT > 0 ? clamp(a.fleeT / 0.9, 0, 1) : 1;
    const dir = a.dir >= 0 ? 1 : -1;
    const wig = Math.sin(t * 5 + a.phase) * 6;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(a.x, a.y);

    if (a.kind === 'moray') {
      ctx.scale(dir, 1);
      const mw = Math.sin(t * 4 + a.phase) * 7;
      ctx.strokeStyle = '#7e9a3e';
      ctx.lineWidth = 12;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.quadraticCurveTo(8, -10, 26, -2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(238, 214, 96, 0.8)';
      ctx.lineWidth = 2.2;
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.moveTo(-4 + i * 6, -7);
        ctx.lineTo(-2 + i * 6, 7);
        ctx.stroke();
      }
      ctx.strokeStyle = '#5f7a3a';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(-8, 0);
      ctx.quadraticCurveTo(-26, mw, -42, 4 - mw * 0.6);
      ctx.stroke();
      ctx.fillStyle = '#8fa848';
      ctx.beginPath();
      ctx.ellipse(30, -3, 10, 8, -0.1, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#5a1f1a';
      ctx.beginPath();
      ctx.moveTo(35, -2);
      ctx.lineTo(45, -6);
      ctx.lineTo(45, 4);
      ctx.lineTo(35, 5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#f0ead0';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(37, 0);
      ctx.lineTo(38, 4);
      ctx.stroke();
      ctx.fillStyle = '#f2d24a';
      ctx.beginPath();
      ctx.arc(31, -7, 2.4, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#1d2214';
      ctx.beginPath();
      ctx.arc(31.6, -7, 1.2, 0, TAU);
      ctx.fill();
      if (game.hasGemItem('repeller_moray')) {
        ctx.strokeStyle = 'rgba(140, 240, 220, 0.6)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, 54 + Math.sin(t * 3) * 3, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    } else if (a.kind === 'shark') {
      ctx.scale(dir, 1);
      const tail = Math.sin(t * 4 + a.phase) * 0.35;
      ctx.save();
      ctx.translate(-42, 0);
      ctx.rotate(tail);
      ctx.fillStyle = '#5d7184';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-26, -22);
      ctx.quadraticCurveTo(-14, 0, -26, 22);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      const body = ctx.createLinearGradient(0, -24, 0, 26);
      body.addColorStop(0, '#7f96a8');
      body.addColorStop(0.6, '#5c7284');
      body.addColorStop(1, '#d6e0e4');
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(46, 2);
      ctx.quadraticCurveTo(30, -24, -8, -20);
      ctx.quadraticCurveTo(-40, -14, -46, 2);
      ctx.quadraticCurveTo(-40, 18, -8, 22);
      ctx.quadraticCurveTo(32, 24, 46, 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(235,245,250,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-30, 10);
      ctx.quadraticCurveTo(0, 20, 36, 8);
      ctx.stroke();
      ctx.fillStyle = '#4e6172';
      ctx.beginPath();
      ctx.moveTo(-2, -19);
      ctx.quadraticCurveTo(6, -48, 24, -19);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(8, 10);
      ctx.quadraticCurveTo(0, 34, 24, 16);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(40, 60, 74, 0.65)';
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(14 - i * 5, 2);
        ctx.lineTo(13 - i * 5, 12);
        ctx.stroke();
      }
      ctx.strokeStyle = '#28343d';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(26, 10);
      ctx.quadraticCurveTo(38, 16, 46, 5);
      ctx.stroke();
      ctx.fillStyle = '#f4f8f8';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(31 + i * 4, 11 + i * 0.8);
        ctx.lineTo(33 + i * 4, 17 + i * 0.5);
        ctx.lineTo(35 + i * 4, 12 + i * 0.6);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#0e181f';
      ctx.beginPath();
      ctx.arc(26, -5, 3.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#e8f4f8';
      ctx.beginPath();
      ctx.arc(27, -6, 1, 0, TAU);
      ctx.fill();
    } else if (a.kind === 'octopus') {
      ctx.scale(dir, 1);
      const head = ctx.createRadialGradient(-2, -12, 4, 0, 0, 32);
      head.addColorStop(0, '#c76a9a');
      head.addColorStop(1, '#7d3566');
      ctx.fillStyle = head;
      ctx.beginPath();
      ctx.ellipse(0, -8, 22, 20, 0, 0, TAU);
      ctx.fill();
      for (const ex of [-9, 9]) {
        ctx.fillStyle = '#f7ead8';
        ctx.beginPath();
        ctx.ellipse(ex, -4, 6, 4.6, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#1b1a24';
        ctx.beginPath();
        ctx.ellipse(ex, -4, 2.4, 3.6, 0, 0, TAU);
        ctx.fill();
      }
      ctx.strokeStyle = '#a34e86';
      ctx.lineCap = 'round';
      for (let i = 0; i < 7; i++) {
        const baseX = -20 + i * 7;
        const phase = t * 3.4 + i * 0.8 + a.phase;
        ctx.lineWidth = 5.5 - (i % 2);
        ctx.beginPath();
        ctx.moveTo(baseX * 0.7, 6);
        ctx.quadraticCurveTo(
          baseX + Math.sin(phase) * 12,
          26,
          baseX + Math.sin(phase + 0.8) * 18,
          42 + (i % 3) * 4
        );
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255, 220, 235, 0.6)';
      for (let i = 0; i < 5; i++) {
        const sx = -14 + i * 8 + Math.sin(t * 3.4 + i) * 4;
        ctx.beginPath();
        ctx.arc(sx, 30 + (i % 2) * 6, 1.8, 0, TAU);
        ctx.fill();
      }
    } else if (a.kind === 'ray') {
      ctx.scale(dir, 1);
      const flap = Math.sin(t * 3.2 + a.phase) * 0.22;
      ctx.save();
      ctx.rotate(flap * 0.2);
      const grad = ctx.createLinearGradient(0, -28, 0, 24);
      grad.addColorStop(0, '#5e7f9c');
      grad.addColorStop(1, '#c8d8de');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, -30);
      ctx.quadraticCurveTo(38, -16, 54, 4);
      ctx.quadraticCurveTo(26, 10, 0, 22);
      ctx.quadraticCurveTo(-26, 10, -54, 4);
      ctx.quadraticCurveTo(-38, -16, 0, -30);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(210, 235, 240, 0.35)';
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(-16 + i * 8, -8 + (i % 2) * 6, 2.4, 0, TAU);
        ctx.fill();
      }
      ctx.strokeStyle = '#4f6c84';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-2, 20);
      ctx.quadraticCurveTo(-10, 48 + wig, -26, 62);
      ctx.stroke();
      ctx.fillStyle = '#17222c';
      ctx.beginPath();
      ctx.arc(12, -12, 2.4, 0, TAU);
      ctx.fill();
      ctx.restore();
    } else if (a.kind === 'whale') {
      ctx.scale(dir, 1);
      const fluke = Math.sin(t * 1.5 + a.phase) * 0.22;
      ctx.save();
      ctx.translate(-96, 2);
      ctx.rotate(fluke);
      ctx.fillStyle = '#2f5875';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-18, -28, -40, -30);
      ctx.quadraticCurveTo(-26, -10, -24, 0);
      ctx.quadraticCurveTo(-26, 10, -40, 30);
      ctx.quadraticCurveTo(-18, 28, 0, 0);
      ctx.fill();
      ctx.restore();
      const wgrad = ctx.createLinearGradient(0, -42, 0, 46);
      wgrad.addColorStop(0, '#4a7d9e');
      wgrad.addColorStop(0.65, '#2f5f82');
      wgrad.addColorStop(1, '#c8dce4');
      ctx.fillStyle = wgrad;
      ctx.beginPath();
      ctx.moveTo(112, 2);
      ctx.quadraticCurveTo(86, -44, 10, -42);
      ctx.quadraticCurveTo(-58, -38, -98, 0);
      ctx.quadraticCurveTo(-58, 38, 8, 42);
      ctx.quadraticCurveTo(86, 40, 112, 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(235, 246, 250, 0.45)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.moveTo(28, 22 + i * 3.6);
        ctx.quadraticCurveTo(62, 26 + i * 3, 96, 10 + i * 1.4);
        ctx.stroke();
      }
      ctx.fillStyle = '#2c5878';
      ctx.beginPath();
      ctx.moveTo(28, 24);
      ctx.quadraticCurveTo(8, 56, 54, 32);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#0c1922';
      ctx.beginPath();
      ctx.arc(72, 2, 4, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#dff4ff';
      ctx.beginPath();
      ctx.arc(73.4, 0.6, 1.3, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#1e3a4d';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(110, 8);
      ctx.quadraticCurveTo(96, 12, 86, 6);
      ctx.stroke();
      ctx.fillStyle = 'rgba(220, 250, 255, 0.55)';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(58 + Math.sin(t * 2 + i) * 5, -44 - i * 9 - ((t * 18 + i * 8) % 16), 2 + (i % 2), 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();

    if (a.kind === 'whale' && a.alive) {
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = 'rgba(4, 34, 48, 0.72)';
      roundRect(ctx, a.x - 66, a.y - 86, 132, 22, 11);
      ctx.fill();
      ctx.fillStyle = '#ffe8a8';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('КИТ · НЕ СТРЕЛЯТЬ', a.x, a.y - 71);
      ctx.restore();
    }
  }

  drawPlayer(ctx, game, scene, t) {
    if (game.state === 'zunder' && game.isZanzibar && game.zanzibar && game.zanzibar.under) {
      this.drawZanzibarUnder(ctx, game, scene, t);
      return;
    }
    if (game.aboard) {
      this.drawSeatedPlayer(ctx, game, scene, t);
      return;
    }

    const p = game.player;
    const gear = game.ownedGear;
    const x = scene.playerX;
    const y = scene.feetY;
    const bob = Math.sin(t * 2.1) * 1.2;
    const face = scene.facing || 1;
    const lift = scene.jumpLift || 0;

    // Тень остаётся на земле, пока герой летит по дуге.
    if (lift > 0.5) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(x, y + 2, 26, 6, 0, 0, TAU);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(x, y + bob - lift);
    ctx.scale(face, 1);
    ctx.rotate(-p.lean * 0.1);

    // тень
    if (lift <= 0.5) {
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.beginPath();
      ctx.ellipse(0, 2, 30, 7, 0, 0, TAU);
      ctx.fill();
    }

    // ноги
    ctx.strokeStyle = '#2b3b3f';
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, -34);
    ctx.lineTo(-8, -8);
    ctx.moveTo(7, -34);
    ctx.lineTo(9, -8);
    ctx.stroke();

    // обувь: резиновые сапоги из «Платного скарба» или кроссовки из магазина
    const hasBoots = gear.has('gear_boots') || game.hasGemItem('gear_boots');
    const hasSneakers = gear.has('gear_sneakers');
    ctx.fillStyle = hasBoots ? '#e8c34a' : hasSneakers ? '#f1f1ec' : '#14201f';
    ctx.beginPath();
    ctx.ellipse(-10, -4, 10, 5, 0, 0, TAU);
    ctx.ellipse(11, -4, 10, 5, 0, 0, TAU);
    ctx.fill();
    if (hasSneakers && !hasBoots) {
      ctx.fillStyle = '#2f8fbf';
      ctx.fillRect(-18, -5, 15, 3);
      ctx.fillRect(3, -5, 15, 3);
    }
    if (hasBoots) {
      ctx.fillStyle = '#c9a433';
      ctx.fillRect(-17, -26, 14, 8);
      ctx.fillRect(4, -26, 14, 8);
      ctx.fillStyle = 'rgba(255, 245, 190, 0.55)';
      ctx.fillRect(-16, -24, 12, 2);
      ctx.fillRect(5, -24, 12, 2);
    }

    // куртка (после покупки — тёплая рыжая)
    const hasJacket = gear.has('gear_jacket');
    const coat = ctx.createLinearGradient(0, -66, 0, -30);
    coat.addColorStop(0, hasJacket ? '#c47a3a' : '#3b8189');
    coat.addColorStop(1, hasJacket ? '#8a4a1e' : '#245a63');
    ctx.fillStyle = coat;
    roundRect(ctx, -19, -66, 38, 36, 10);
    ctx.fill();
    if (hasJacket) {
      // меховой воротник и теплая оторочка
      ctx.fillStyle = '#e8dcc2';
      ctx.beginPath();
      ctx.ellipse(0, -66, 17, 4.5, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 236, 200, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -60);
      ctx.lineTo(0, -32);
      ctx.stroke();
    }

    // шарф
    ctx.fillStyle = '#f0a63a';
    roundRect(ctx, -16, -68, 32, 9, 4);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(8, -64);
    ctx.lineTo(18, -50);
    ctx.lineTo(11, -48);
    ctx.lineTo(5, -60);
    ctx.closePath();
    ctx.fill();

    // голова
    ctx.fillStyle = '#e9b58f';
    ctx.beginPath();
    ctx.arc(0, -78, 12.5, 0, TAU);
    ctx.fill();

    // борода
    ctx.fillStyle = '#d8cbb4';
    ctx.beginPath();
    ctx.arc(0, -73, 12, 0, Math.PI);
    ctx.fill();

    // шляпа
    ctx.fillStyle = '#d9b673';
    ctx.beginPath();
    ctx.ellipse(0, -88, 21, 5.5, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, -94, 12, 8, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.fillRect(-12, -92, 24, 3);

    // глаз и очки
    ctx.fillStyle = '#22323a';
    ctx.beginPath();
    ctx.arc(5, -80, 1.8, 0, TAU);
    ctx.fill();
    if (gear.has('gear_glasses')) {
      ctx.strokeStyle = '#1b2a33';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-10, -82);
      ctx.lineTo(-1, -82);
      ctx.stroke();
      ctx.fillStyle = 'rgba(24, 40, 52, 0.92)';
      roundRect(ctx, 1, -86, 14, 9, 4);
      ctx.fill();
      ctx.fillStyle = 'rgba(180, 230, 250, 0.35)';
      roundRect(ctx, 3, -84.5, 6, 3, 2);
      ctx.fill();
    }

    // рука к верёвке
    const hand = { x: (scene.handX - x) * face, y: scene.handY - y - bob };
    const swing = p.throwT > 0 ? Math.sin(p.throwT * Math.PI) * 14 : 0;
    ctx.strokeStyle = hasJacket ? '#b06a34' : '#2f6b73';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(6, -58);
    ctx.quadraticCurveTo(hand.x * 0.6 + swing, hand.y + 8, hand.x, hand.y);
    ctx.stroke();

    // кисть или перчатка
    if (gear.has('gear_gloves')) {
      ctx.fillStyle = '#2d6272';
      ctx.beginPath();
      ctx.arc(hand.x, hand.y, 6, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#f0a63a';
      roundRect(ctx, hand.x - 6, hand.y + 3, 12, 4, 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#e9b58f';
      ctx.beginPath();
      ctx.arc(hand.x, hand.y, 5.2, 0, TAU);
      ctx.fill();
    }

    ctx.restore();

    // ведро
    const bx = x - face * 40;
    ctx.fillStyle = '#83949a';
    ctx.beginPath();
    ctx.moveTo(bx - 11, y - 22);
    ctx.lineTo(bx + 11, y - 22);
    ctx.lineTo(bx + 8, y - 2);
    ctx.lineTo(bx - 8, y - 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(bx, y - 22, 10, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(bx, y - 22, 11, 3, 0, 0, TAU);
    ctx.fill();
  }

  /** Занзибар: герой упал с моста в море — слой воды, пловец у дна и пузырьки. */
  drawZanzibarUnder(ctx, game, scene, t) {
    const u = game.zanzibar.under;
    const wl = scene.waterY;
    const W = scene.worldW;
    const H = scene.worldH;
    const sx = scene.playerX;
    const sy = scene.feetY;

    ctx.save();
    const g = ctx.createLinearGradient(0, wl, 0, H + 100);
    g.addColorStop(0, 'rgba(20, 130, 160, 0.42)');
    g.addColorStop(0.55, 'rgba(10, 78, 120, 0.56)');
    g.addColorStop(1, 'rgba(4, 28, 58, 0.72)');
    ctx.fillStyle = g;
    ctx.fillRect(-300, wl + 1, W + 600, H - wl + 300);
    // солнечные лучи сверху
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const rx = (i * 173 + 90) % W;
      const sway = Math.sin(t * 0.6 + i * 1.3) * 26;
      const ray = ctx.createLinearGradient(rx, wl, rx + 90 + sway, H);
      ray.addColorStop(0, 'rgba(150, 235, 255, 0.16)');
      ray.addColorStop(1, 'rgba(150, 235, 255, 0)');
      ctx.fillStyle = ray;
      ctx.beginPath();
      ctx.moveTo(rx - 22, wl);
      ctx.lineTo(rx + 22, wl);
      ctx.lineTo(rx + 110 + sway, H);
      ctx.lineTo(rx + 20 + sway, H);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // пловец у дна: лежит горизонтально, ноги болтаются
    const k = clamp(u.k || 0, 0, 1);
    const bob = Math.sin(t * 2.4) * (3 + k * 2);
    const kick = Math.sin(t * 7) * 6;
    const jacket = game.ownedGear.has('gear_jacket');
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.ellipse(sx + 4, scene.bedY + 2, 42, 7, 0, 0, TAU);
    ctx.fill();
    ctx.translate(sx, sy - 26 + bob);
    if (u.dir < 0) ctx.scale(-1, 1);
    ctx.rotate(-0.1 + (1 - k) * 0.5);
    // ноги
    ctx.strokeStyle = '#2b3b3f';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-18, 0);
    ctx.lineTo(-40, -6 + kick * 0.5);
    ctx.moveTo(-18, 4);
    ctx.lineTo(-40, 12 - kick * 0.5);
    ctx.stroke();
    ctx.fillStyle = '#14201f';
    ctx.beginPath();
    ctx.ellipse(-44, -7 + kick * 0.5, 9, 5, -0.2, 0, TAU);
    ctx.ellipse(-44, 13 - kick * 0.5, 9, 5, 0.2, 0, TAU);
    ctx.fill();
    // куртка
    const coat = ctx.createLinearGradient(0, -18, 0, 16);
    coat.addColorStop(0, jacket ? '#c47a3a' : '#3b8189');
    coat.addColorStop(1, jacket ? '#8a4a1e' : '#245a63');
    ctx.fillStyle = coat;
    roundRect(ctx, -22, -17, 44, 32, 13);
    ctx.fill();
    // рука вперёд
    ctx.strokeStyle = jacket ? '#b06a34' : '#2f6b73';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(12, -6);
    ctx.lineTo(34, -2 + Math.sin(t * 3.2) * 5);
    ctx.stroke();
    ctx.fillStyle = '#e9b58f';
    ctx.beginPath();
    ctx.arc(36, -1 + Math.sin(t * 3.2) * 5, 5.2, 0, TAU);
    ctx.fill();
    // голова, борода, шляпа
    ctx.fillStyle = '#e9b58f';
    ctx.beginPath();
    ctx.arc(30, -18, 12.5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#d8cbb4';
    ctx.beginPath();
    ctx.arc(31, -13, 11, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = '#d9b673';
    ctx.beginPath();
    ctx.ellipse(28, -30, 20, 5.5, -0.25, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(27, -35, 11, 7.5, -0.25, 0, TAU);
    ctx.fill();
    ctx.restore();

    // пузырьки к поверхности
    ctx.save();
    for (let i = 0; i < 7; i++) {
      const ph = (t * 0.55 + i * 0.143) % 1;
      const bx = sx + 36 + Math.sin(t * 2 + i * 1.7) * 8 - ph * 10;
      const by = sy - 54 - ph * 170;
      const r = 2 + ph * 4;
      ctx.strokeStyle = `rgba(200, 245, 255, ${0.65 * (1 - ph)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Игрок сидит за вёслами/на палубе и забрасывает магнит с борта. */
  drawSeatedPlayer(ctx, game, scene, t) {
    const p = game.player;
    const gear = game.ownedGear;
    const x = scene.playerX;
    const y = scene.feetY;
    const bob = Math.sin(t * 1.9) * 0.7;

    ctx.save();
    ctx.translate(x, y + bob);
    ctx.rotate(-p.lean * 0.08);

    // куртка (после покупки — тёплая рыжая)
    const hasJacket = gear.has('gear_jacket');
    const coat = ctx.createLinearGradient(0, -52, 0, -16);
    coat.addColorStop(0, hasJacket ? '#c47a3a' : '#3b8189');
    coat.addColorStop(1, hasJacket ? '#8a4a1e' : '#245a63');
    ctx.fillStyle = coat;
    roundRect(ctx, -17, -50, 34, 34, 10);
    ctx.fill();
    if (hasJacket) {
      ctx.fillStyle = '#e8dcc2';
      ctx.beginPath();
      ctx.ellipse(0, -50, 15.5, 4, 0, 0, TAU);
      ctx.fill();
    }

    // спасжилет поверх куртки
    if (gear.has('gear_lifevest')) {
      ctx.fillStyle = '#e8702a';
      roundRect(ctx, -16, -46, 32, 28, 7);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 240, 200, 0.75)';
      ctx.fillRect(-16, -36, 32, 3);
      ctx.fillRect(-16, -26, 32, 3);
      ctx.fillStyle = '#2b3b3f';
      ctx.fillRect(-2, -46, 4, 28);
    }

    // шарф
    ctx.fillStyle = '#f0a63a';
    roundRect(ctx, -15, -52, 28, 8, 4);
    ctx.fill();

    // голова
    ctx.fillStyle = '#e9b58f';
    ctx.beginPath();
    ctx.arc(0, -60, 11.5, 0, TAU);
    ctx.fill();

    // борода
    ctx.fillStyle = '#d8cbb4';
    ctx.beginPath();
    ctx.arc(0, -55, 11, 0, Math.PI);
    ctx.fill();

    // шляпа
    ctx.fillStyle = '#d9b673';
    ctx.beginPath();
    ctx.ellipse(0, -69, 19, 5, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, -75, 11, 7.5, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.fillRect(-11, -73, 22, 2.6);

    // глаз и очки
    ctx.fillStyle = '#22323a';
    ctx.beginPath();
    ctx.arc(4.5, -62, 1.7, 0, TAU);
    ctx.fill();
    if (gear.has('gear_glasses')) {
      ctx.fillStyle = 'rgba(24, 40, 52, 0.92)';
      roundRect(ctx, 1, -67, 13, 8, 3.5);
      ctx.fill();
      ctx.fillStyle = 'rgba(180, 230, 250, 0.35)';
      roundRect(ctx, 3, -65.8, 5.5, 2.8, 2);
      ctx.fill();
    }

    // рука к верёвке
    const hand = { x: scene.handX - x, y: scene.handY - y - bob };
    const swing = p.throwT > 0 ? Math.sin(p.throwT * Math.PI) * 12 : 0;
    ctx.strokeStyle = hasJacket ? '#b06a34' : '#2f6b73';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(6, -42);
    ctx.quadraticCurveTo(hand.x * 0.6 + swing, hand.y + 8, hand.x, hand.y);
    ctx.stroke();

    // кисть или перчатка
    if (gear.has('gear_gloves')) {
      ctx.fillStyle = '#2d6272';
      ctx.beginPath();
      ctx.arc(hand.x, hand.y, 5.6, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#f0a63a';
      roundRect(ctx, hand.x - 5.5, hand.y + 3, 11, 3.6, 1.8);
      ctx.fill();
    } else {
      ctx.fillStyle = '#e9b58f';
      ctx.beginPath();
      ctx.arc(hand.x, hand.y, 4.8, 0, TAU);
      ctx.fill();
    }

    ctx.restore();

    // ведро на палубе
    const bx = x - 32;
    ctx.fillStyle = '#83949a';
    ctx.beginPath();
    ctx.moveTo(bx - 6, y - 14);
    ctx.lineTo(bx + 6, y - 14);
    ctx.lineTo(bx + 4.5, y - 4);
    ctx.lineTo(bx - 4.5, y - 4);
    ctx.closePath();
    ctx.fill();
  }

  // --- верёвка -----------------------------------------------------------

  drawRope(ctx, game, scene) {
    const magnet = game.magnet;
    if (!magnet.visible) return;

    const hx = scene.handX;
    const hy = scene.handY;
    const mx = magnet.x;
    const my = magnet.y;
    const rope = game.player.rope;
    if (!rope) return;

    ctx.save();
    ctx.lineCap = 'round';

    if (game.state === 'broken') {
      this.drawBrokenRope(ctx, hx, hy, mx, my, game, rope);
      ctx.restore();
      return;
    }

    // Провис: свободная верёвка провисает, натянутая — вибрирует.
    let sag = 0;
    if (game.state === 'flying') sag = 18;
    else if (game.state === 'sinking') sag = 24;
    else if (game.state === 'bottom') sag = clamp(26 - game.attachedWeight * 2, 6, 26);
    else if (game.state === 'retrieving') sag = 0;

    const dx = mx - hx;
    const dy = my - hy;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const vib = game.state === 'retrieving' || game.state === 'straining' || game.state === 'bottom'
      ? game.tension * 5
      : 0;
    const jitter = vib > 0 ? Math.sin(game.time * 58) * vib : 0;
    const cx = (hx + mx) / 2 + nx * (sag + jitter);
    const cy = (hy + my) / 2 + ny * (sag + jitter);

    const width = 3.4 + game.tension * 0.9;

    // тёмный контур
    ctx.strokeStyle = rope.accent;
    ctx.lineWidth = width + 1.8;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.quadraticCurveTo(cx, cy, mx, my);
    ctx.stroke();

    // сама верёвка
    ctx.strokeStyle = rope.color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.quadraticCurveTo(cx, cy, mx, my);
    ctx.stroke();

    // витые волокна капрона
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.9;
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.quadraticCurveTo(cx, cy, mx, my);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  drawBrokenRope(ctx, hx, hy, mx, my, game, rope) {
    const t = game.time;
    const dx = mx - hx;
    const dy = my - hy;

    const a1x = hx + dx * 0.46 + Math.sin(t * 15) * 8;
    const a1y = hy + dy * 0.46 + Math.cos(t * 13) * 6;
    const b1x = hx + dx * 0.2 + Math.sin(t * 9) * 4;
    const b1y = hy + dy * 0.2;

    ctx.strokeStyle = rope.color;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.quadraticCurveTo(b1x, b1y, a1x, a1y);
    ctx.stroke();

    const a2x = mx - dx * 0.12 + Math.sin(t * 11) * 6;
    const a2y = my - dy * 0.12;
    const b2x = mx - dx * 0.42 + Math.sin(t * 7) * 10;
    const b2y = my - dy * 0.42;

    ctx.strokeStyle = rope.accent;
    ctx.beginPath();
    ctx.moveTo(mx, my);
    ctx.quadraticCurveTo(b2x, b2y, a2x, a2y);
    ctx.stroke();

    // оборванные концы
    ctx.strokeStyle = rope.color;
    ctx.lineWidth = 2;
    for (const [x, y] of [
      [a1x, a1y],
      [a2x, a2y],
    ]) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 6, y - 3);
      ctx.moveTo(x, y);
      ctx.lineTo(x + 5, y + 4);
      ctx.stroke();
    }
  }

  // --- магнит ------------------------------------------------------------

  drawMagnet(ctx, game, scene) {
    const m = game.magnet;
    if (!m.visible) return;
    const def = game.player.magnet;
    if (!def) return;

    // «Лихорадка» Занзибара: раскалённый магнит с большим ореолом.
    if (game.zanzibarFeverActive) {
      const pulse = 0.75 + 0.25 * Math.sin(game.time * 9);
      const glow = ctx.createRadialGradient(m.x, m.y, 2, m.x, m.y, 74 * pulse);
      glow.addColorStop(0, 'rgba(255, 220, 140, 0.55)');
      glow.addColorStop(0.45, 'rgba(255, 100, 40, 0.35)');
      glow.addColorStop(1, 'rgba(255, 60, 20, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 74 * pulse, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = `rgba(255, 140, 60, ${0.4 + 0.25 * Math.sin(game.time * 11)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 30 + pulse * 8, 0, TAU);
      ctx.stroke();
    }

    let rot = 0;
    if (game.state === 'aim') rot = -0.35;
    else if (game.state === 'flying') rot = this.spin;
    else if (game.state === 'sinking') rot = Math.PI * 2 * 0.1 * Math.sin(game.time * 2);
    else rot = 0;

    const scale = game.state === 'aim' ? 0.9 : 1.05;

    // Радиус притяжения — видно, куда дотянется магнит.
    if (game.state === 'bottom' || game.state === 'sinking') {
      const r = game.radiusPx();
      ctx.save();
      ctx.globalAlpha = game.state === 'sinking' ? 0.12 : 0.16;
      ctx.strokeStyle = '#ffe1a0';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([7, 9]);
      ctx.beginPath();
      ctx.arc(m.x, m.y, r, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.05;
      ctx.fillStyle = '#ffe1a0';
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(rot);
    ctx.scale(scale, scale);

    // свечение в воде
    if (m.inWater) {
      const glow = ctx.createRadialGradient(0, 4, 4, 0, 4, 46);
      glow.addColorStop(0, 'rgba(255, 210, 120, 0.18)');
      glow.addColorStop(1, 'rgba(255, 210, 120, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 4, 46, 0, TAU);
      ctx.fill();
    }

    // U-образный корпус
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = def.color;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(-10, -12);
    ctx.lineTo(-10, 2);
    ctx.quadraticCurveTo(-10, 11, 0, 11);
    ctx.quadraticCurveTo(10, 11, 10, 2);
    ctx.lineTo(10, -12);
    ctx.stroke();

    // полюса
    ctx.fillStyle = def.pole;
    ctx.fillRect(-14, -15, 8, 6);
    ctx.fillRect(6, -15, 8, 6);

    // блик
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-6.6, -10);
    ctx.lineTo(-6.6, 1);
    ctx.quadraticCurveTo(-6.4, 6.6, -1, 7.2);
    ctx.stroke();

    // ушко для верёвки
    ctx.strokeStyle = 'rgba(220, 235, 240, 0.6)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 11, 2.6, 0, TAU);
    ctx.stroke();

    ctx.restore();
  }

  // --- прицеливание ------------------------------------------------------

  drawAim(ctx, game, scene) {
    const p = game.player;

    // моток верёвки у ног
    if (game.state === 'aim') {
      ctx.strokeStyle = p.rope ? p.rope.color : '#ddd';
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.ellipse(scene.playerX - 14 * (scene.facing || 1), scene.feetY - 5 + i * 3, 14 - i * 2.5, 4 - i * 0.6, 0, 0, TAU);
        ctx.stroke();
      }
    }

    if (!p.aiming) return;

    // резинка
    const hx = scene.handX;
    const hy = scene.handY;
    const tx = hx + p.pull.x;
    const ty = hy + p.pull.y;

    ctx.strokeStyle = 'rgba(20, 24, 24, 0.55)';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    ctx.strokeStyle = p.rope ? p.rope.color : '#e5d7b6';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    // «кожемялка»
    ctx.fillStyle = '#6b4e35';
    roundRect(ctx, tx - 8, ty - 5, 16, 10, 4);
    ctx.fill();

    // направление броска
    const rad = (p.angle * Math.PI) / 180;
    const ax = Math.cos(rad) * (scene.facing || 1);
    const ay = -Math.sin(rad);
    const len = 46 + p.power * 26;
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = '#ffe2a8';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(hx + ax * len, hy + ay * len);
    ctx.stroke();
    ctx.setLineDash([]);

    // наконечник
    ctx.save();
    ctx.translate(hx + ax * len, hy + ay * len);
    ctx.rotate(Math.atan2(ay, ax));
    ctx.fillStyle = '#ffe2a8';
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-4, 4.5);
    ctx.lineTo(-4, -4.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
    ctx.lineCap = 'round';

    // шкала силы — над шляпой игрока, чтобы не мешать прицелу
    const bw = 96;
    const bh = 9;
    const bx = scene.playerX - 40;
    const by = scene.feetY - 158;

    ctx.fillStyle = 'rgba(7, 20, 27, 0.72)';
    roundRect(ctx, bx - 6, by - 6, bw + 12, bh + 12, 8);
    ctx.fill();

    const fillW = Math.max(0, bw * p.power);
    if (fillW > 2) {
      const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      grad.addColorStop(0, '#5fd97b');
      grad.addColorStop(0.55, '#ffd257');
      grad.addColorStop(1, '#ff5b48');
      ctx.fillStyle = grad;
      roundRect(ctx, bx, by, fillW, bh, 4.5);
      ctx.fill();
    }

    ctx.fillStyle = '#f6ecdc';
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(p.power * 100)}%`, bx + bw, by - 12);

    ctx.fillStyle = '#ffcd7d';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${Math.round(p.angle)}°`, bx, by + 24);
  }

  // --- партиклы ----------------------------------------------------------

  drawFx(ctx, game) {
    for (const fx of game.fx) {
      const a = clamp(fx.life / fx.maxLife, 0, 1);
      if (fx.type === 'ring') {
        ctx.globalAlpha = a * 0.8;
        ctx.strokeStyle = '#c9f4f0';
        ctx.lineWidth = 2 + a * 2;
        ctx.beginPath();
        ctx.ellipse(fx.x, fx.y, fx.r, fx.r * 0.32, 0, 0, TAU);
        ctx.stroke();
      } else if (fx.type === 'drop') {
        ctx.globalAlpha = a;
        ctx.fillStyle = '#cdeeef';
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, fx.size, 0, TAU);
        ctx.fill();
      } else if (fx.type === 'bubble') {
        ctx.globalAlpha = a * 0.65;
        ctx.strokeStyle = '#bfe9ec';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, fx.size, 0, TAU);
        ctx.stroke();
      } else if (fx.type === 'spark') {
        ctx.globalAlpha = a;
        ctx.strokeStyle = '#ffe08a';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(fx.x, fx.y);
        ctx.lineTo(fx.x + fx.vx * 0.04, fx.y + fx.vy * 0.04);
        ctx.stroke();
      } else if (fx.type === 'coin') {
        ctx.globalAlpha = Math.min(1, a * 2);
        ctx.save();
        ctx.translate(fx.x, fx.y);
        ctx.rotate((fx.life || 0) * 9);
        ctx.fillStyle = '#ffd257';
        ctx.beginPath();
        ctx.arc(0, 0, fx.size || 7, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#b8862c';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, (fx.size || 7) - 1.4, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = '#b8862c';
        ctx.fillRect(-1, -3.5, 2, 7);
        ctx.restore();
      } else if (fx.type === 'text') {
        ctx.globalAlpha = Math.min(1, a * 2);
        ctx.font = `800 ${fx.size || 16}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = fx.color || '#ffe2a8';
        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
        ctx.lineWidth = 3;
        ctx.strokeText(fx.text, fx.x, fx.y);
        ctx.fillText(fx.text, fx.x, fx.y);
      }
    }
    ctx.globalAlpha = 1;
  }

  drawTensionVignette(ctx, game, W, H) {
    if (game.tension < 0.02) return;
    const vw = this.viewW || W;
    const vh = this.viewH || H;
    const g = ctx.createRadialGradient(vw / 2, vh * 0.5, vh * 0.22, vw / 2, vh * 0.5, vh * 0.78);
    g.addColorStop(0, 'rgba(255, 60, 40, 0)');
    g.addColorStop(1, `rgba(255, 50, 30, ${0.34 * game.tension})`);
    // Рамка напряжения — поверх камеры, в координатах экрана.
    ctx.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, 0, 0);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, vw, vh);
  }
}
