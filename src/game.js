// ============================================================================
//  ЯДРО ИГРЫ. Конечный автомат заброса:
//
//    menu → aim → flying → sinking → bottom → retrieving → result
//                                   ↘ straining → broken → result
//
//  Здесь живёт вся математика броска (парабола y = ax² + bx + c), тайминги
//  вытягивания, проверка прочности верёвки, тряска камеры и партиклы.
// ============================================================================

import {
  VESSELS,
  VESSEL_SKINS,
  FOOD,
  GEAR_ITEMS,
  MAGNETS,
  ROPES,
  LOCATIONS,
  GEM_ITEMS,
  AMMO_ITEMS,
  gemItemDef,
  MUSEUM_SETS,
  MUSEUM_RIVALS,
  museumSetOf,
  GEAR_UPGRADE,
  WORLD,
  START,
  foodDef,
  findDef,
  gearDef,
  locationDef,
  magnetDef,
  ropeDef,
  vesselDef,
  vesselSkinDef,
  weatherDef,
  priceOf,
  currencyOf,
  dayPriceMultiplier,
  CHEST_CODE,
  CHEST_REWARD,
  HEAT_INTERVAL,
  MALDIVES_HINTS,
  PIRATE_WORDS,
} from './data.js?v=74';
import { AudioKit } from './audio.js?v=74';
import { PlayerController } from './player.js?v=74';
import { River } from './river.js?v=74';
import { Renderer } from './render.js?v=74';
import { UI } from './ui.js?v=74';
import {
  SAVE_KEY,
  scheduleSave,
  flushNow,
  resetServerSave,
  getWallet,
  isOnline,
  buyGemPack,
  buyLocationStars,
  buyGemItem as netBuyGemItem,
  useGemItem as netUseGemItem,
  getPlayerName,
} from './net.js?v=74';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - (1 - t) * (1 - t);
const TAU = Math.PI * 2;

const OLD_SAVE_KEY = 'magnet-fever-save-v1';
// 4: добавлены улучшения снасти и коллекция музея.
const SAVE_VERSION = 4;

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.audio = new AudioKit();
    this.renderer = new Renderer(canvas);
    this.player = new PlayerController();

    this.coins = 0;
    // Склад находок: id находки → количество. Продаётся по ценам дня.
    this.warehouse = new Map();
    // Улучшения снасти: id магнита/верёвки → уровень (1 — без улучшений).
    this.upgrades = {};
    // Коллекция музея: id сданных редких находок.
    this.museum = new Set();
    this.casts = 0;
    this.bestHaul = 0;
    this.health = START.health;

    // Алмазы (💎) и «Платный скарб». Главные данные — на сервере (net.js).
    this.gems = 0;
    this.gemOwned = new Set();
    this.gemCharges = {};
    this.harpoonAmmo = 0;
    this.god = false;
    this.doubleUntil = 0;
    this.waterLevelId = null;
    this.airT = 0;
    this.godToastShown = false;

    // Прогрессия: что куплено, что открыто, где игрок сейчас.
    this.ownedMagnets = new Set(START.ownedMagnets);
    this.ownedRopes = new Set(START.ownedRopes);
    this.ownedGear = new Set(START.ownedGear);
    this.ownedVessels = new Set(START.ownedVessels);
    this.vesselId = START.vesselId;
    this.ownedSkins = new Set(START.ownedSkins);
    this.skinId = START.skinId;
    this.aboard = START.aboard;
    // Что из еды игрок уже пробовал: до первой покупки эффект скрыт.
    this.knownFood = new Set(START.knownFood);
    // Ребус Амстердама: ключ → дверь на мосту → другая сторона → клад.
    this.quests = {
      fountains: { ...START.quests.fountains },
      amsterdam: { ...START.quests.amsterdam },
      mill: { ...START.quests.mill },
      minsk: { ...START.quests.minsk },
      tsnyansk: { ...START.quests.tsnyansk },
      egypt: { ...START.quests.egypt, tablets: [] },
      swamps: { ...START.quests.swamps },
      maldives: { ...START.quests.maldives, hints: [] },
    };
    this.riddleMode = '';
    this.boat = false;
    this.boatT = 0.34;
    this.sailDir = 0;
    this.unlocked = new Set(START.unlocked);
    this.paidLocations = new Set();
    this.payingLocation = false;
    this.locationId = START.location;
    this.selectedId = START.location;
    this.locationStats = {};
    this.loadout = { magnetId: START.magnetId, ropeId: START.ropeId };
    this.shopReturn = 'map';
    this.load();

    // Погода и клады на дне: пересобираются каждый раз при выходе с карты.
    this.weather = null;
    this.iceHp = 0;
    this.swimmers = [];
    this.fined = 0;
    this.lowHealthSnap = false;
    this.treasureStock = {};
    this.treasureUid = 0;
    // Положение на мосту (0 — ближний настил, 1 — дальний) и ходьба по нему.
    this.bridgePos = this.quest.crossed ? 1 : 0;
    this.walkDir = 0;
    // Кладоискатель, который высыпает свежие клады и мусор в воду.
    this.restocker = null;
    this.trash = [];
    this.pendingPour = false;
    // Мельница: мешки с мукой, сом и провал жерновов.
    this.flour = [];
    this.flourTimer = 2.2;
    this.catfishFleeT = 0;
    this.millstoneSnap = false;
    this.spillGold = false;
    // Водопады Минска: патруль МЧС, щука, книги и чтение.
    this.patrol = { checkT: 3.5, fineT: 0 };
    this.pike = { x: 0, dir: 1, y: 0, flash: 0 };
    this.books = [];
    this.bookTimer = 3.6;
    this.readingT = 0;
    this.pikeSnap = false;
    // Цнянское водохранилище: остров, утки, пляж и водолаз МЧС.
    this.lake = this.makeLakeState();
    this.duckDropped = false;
    this.rollWeather();
    this.refillTreasures(this.locationId);
    this.pendingPour = (this.location.treasureCount || 0) > 0;

    this.player.setLoadout(this.magnetFor(this.loadout.magnetId), this.ropeFor(this.loadout.ropeId));

    this.scene = null;
    this.river = null;

    this.state = 'map';
    this.time = 0;
    this.dt = 1 / 60;
    this.shake = 0;
    this.tension = 0;

    this.magnet = { x: 0, y: 0, visible: false, inWater: false };
    this.fx = [];
    this.haul = [];
    this.attachedWeight = 0;

    this.aimPointer = null;
    this.bubbleTimer = 0;
    this.reelTimer = 0;
    this.creakTimer = 0;

    this.flight = null;
    this.sinkX = 0;
    this.landX = 0;
    this.sinkT = 0;
    this.retrieveT = 0;
    this.retrieveDur = 1;
    this.retrieveFrom = { x: 0, y: 0 };
    this.retrieveTo = { x: 0, y: 0 };
    this.lootDone = false;
    this.strainT = 0;
    this.strainX = 0;
    this.brokenT = 0;
    this.ropeBroken = false;

    // Коряги и бобр — помехи на дне и на поверхности.
    this.snagged = false;
    this.snag = null;
    this.snagT = 0;
    this.beaverDropped = false;
    this.safeCast = false;
    this.beaver = {
      x: 0,
      y: 0,
      dir: -1,
      mode: 'swim', // swim | hide | hidden | attack | retreat
      timer: 3,
      hideT: 0,
      slapT: 0,
    };
    // Мурена Пляжей Египта: живёт на дне и отбивает клады с магнита.
    this.moray = {
      x: 0,
      y: 0,
      dir: -1,
      mode: 'swim', // swim | lunge | retreat
      timer: 3,
      biteT: 0,
      attackX: 0,
    };
    // Погружение с яхты/корабля: маска, пинпойнтер и мелкие грузы.
    // Мальдивы: жара, лебедка, сундук под кораблём и пиратская лодка.
    this.heat = { value: 0, warnT: 0, burnT: 0 };
    this.tow = null;
    this.pirates = {
      active: false,
      timer: 24,
      x: 0,
      dir: -1,
      throwT: 1.4,
      bottles: [],
      passT: 0,
    };
    this.pirateQuiz = null;
    // Пляж Занзибара: раунд на 5 минут, прилив, крабы, пираты и «Лихорадка».
    this.zanzibar = this.makeZanzibarState();
    // Мирский замок: замок на воротах, три зала и таймер 3 минуты.
    this.mir = this.makeMirState();
    // Погружение с яхты/корабля: маска, пинпойнтер и мелкие грузы.
    this.dive = {
      active: false,
      x: 0,
      y: 0,
      target: null,
      oxy: 0,
      t: 0,
      cargo: [],
      collected: [],
      animals: [],
      inWreck: false,
      hurtT: 0,
      hurtFlash: 0,
      shotFx: null,
      gunHintT: 0,
      noAmmoT: 0,
      face: 1,
      pin: 0,
      value: 0,
    };
    this.ui = null;

    this.resize();
    this.swamp = this.makeSwampState();

    this.ui = new UI(this);
    this.ui.updateMoney(this.coins);
    this.ui.showMap();

    this.bindInput();
    this.bindSaveFlush();
    this.bindAudioUnlock();
    this.applyDevParams();
    this.last = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  // =========================================================================
  //  Сохранение и прогрессия
  // =========================================================================

  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const data = JSON.parse(raw);

        // Новый формат: permanent — куплено навсегда, consumable — потрачено.
        // Старые плоские поля поддерживаются как есть.
        if (data.permanent) {
          data.ownedMagnets = data.permanent.magnets;
          data.ownedRopes = data.permanent.ropes;
          data.ownedGear = data.permanent.gear;
          data.ownedVessels = data.permanent.vessels;
          data.vesselId = data.permanent.vesselId;
          data.ownedSkins = data.permanent.skins;
          data.skinId = data.permanent.skinId;
          data.unlocked = data.permanent.unlocked;
          data.quests = data.permanent.quests;
          data.stats = data.permanent.stats;
          data.upgrades = data.permanent.upgrades;
          data.museum = data.permanent.museum;
        }
        if (data.consumable) {
          data.coins = data.consumable.coins;
          data.health = data.consumable.health;
          data.knownFood = data.consumable.knownFood;
          data.casts = data.consumable.casts;
          data.warehouse = data.consumable.warehouse;
          data.harpoonAmmo = data.consumable.harpoonAmmo;
        }

        if (typeof data.coins === 'number') this.coins = Math.max(0, data.coins);
        if (data.warehouse && typeof data.warehouse === 'object') {
          this.warehouse = new Map();
          for (const id of Object.keys(data.warehouse)) {
            const def = findDef(id);
            const n = Math.floor(Number(data.warehouse[id]));
            if (def.id === id && n > 0) this.warehouse.set(id, n);
          }
        }
        if (data.upgrades && typeof data.upgrades === 'object') {
          this.upgrades = {};
          for (const id of Object.keys(data.upgrades)) {
            if (magnetDef(id).id !== id && ropeDef(id).id !== id) continue;
            const lvl = Math.floor(Number(data.upgrades[id]));
            if (lvl > 1) this.upgrades[id] = Math.min(lvl, GEAR_UPGRADE.maxLevel);
          }
        }
        if (Array.isArray(data.museum)) {
          this.museum = new Set(data.museum.filter((id) => museumSetOf(id)));
        }
        if (typeof data.casts === 'number') this.casts = Math.max(0, data.casts);
        if (typeof data.bestHaul === 'number') this.bestHaul = Math.max(0, data.bestHaul);
        if (typeof data.health === 'number') this.health = clamp(data.health, 0, 999);
        if (typeof data.harpoonAmmo === 'number') {
          this.harpoonAmmo = Math.max(0, Math.floor(data.harpoonAmmo));
        }
        if (Array.isArray(data.ownedMagnets)) {
          this.ownedMagnets = new Set(data.ownedMagnets.filter((id) => magnetDef(id).id === id));
        }
        if (Array.isArray(data.ownedRopes)) {
          this.ownedRopes = new Set(data.ownedRopes.filter((id) => ropeDef(id).id === id));
        }
        if (Array.isArray(data.ownedGear)) {
          // Старые сапоги теперь в «Платном скарбе», но у кого они уже есть — оставляем.
          this.ownedGear = new Set(
            data.ownedGear.filter((id) => id === 'gear_boots' || gearDef(id).id === id)
          );
        }
        if (Array.isArray(data.ownedVessels)) {
          this.ownedVessels = new Set(data.ownedVessels.filter((id) => vesselDef(id)));
        } else if (data.boat) {
          // Старое сохранение: была одна лодка.
          this.ownedVessels = new Set(['vessel_boat']);
          this.vesselId = 'vessel_boat';
        }
        if (this.ownedVessels.has(data.vesselId)) this.vesselId = data.vesselId;
        if (Array.isArray(data.ownedSkins)) {
          this.ownedSkins = new Set(data.ownedSkins.filter((id) => vesselSkinDef(id)));
        }
        if (typeof data.skinId === 'string' && this.ownedSkins.has(data.skinId)) {
          this.skinId = data.skinId;
        }
        this.aboard = !!data.aboard;
        if (Array.isArray(data.knownFood)) {
          this.knownFood = new Set(data.knownFood.filter((id) => foodDef(id).id === id));
        }
        if (data.quests && typeof data.quests === 'object') {
          for (const id of Object.keys(this.quests)) {
            if (data.quests[id]) this.quests[id] = { ...this.quests[id], ...data.quests[id] };
          }
        }
        if (typeof data.boatT === 'number') this.boatT = clamp(data.boatT, 0, 1);
        if (Array.isArray(data.unlocked)) {
          this.unlocked = new Set(data.unlocked.filter((id) => locationDef(id).id === id));
        }
        if (data.location) this.locationId = locationDef(data.location).id;
        if (data.selected) this.selectedId = locationDef(data.selected).id;
        if (data.gear) {
          this.loadout.magnetId = data.gear.magnetId || this.loadout.magnetId;
          this.loadout.ropeId = data.gear.ropeId || this.loadout.ropeId;
        }
        if (data.stats && typeof data.stats === 'object') this.locationStats = data.stats;
        this.doubleUntil = Number(data.doubleUntil) || 0;
        if (typeof data.waterLevelId === 'string') this.waterLevelId = data.waterLevelId;
      } else {
        // Миграция старого сохранения: там были просто деньги и любая снасть.
        const oldRaw = localStorage.getItem(OLD_SAVE_KEY);
        if (oldRaw) {
          const data = JSON.parse(oldRaw);
          this.coins = Math.max(0, data.money || 0);
          this.casts = Math.max(0, data.casts || 0);
          this.bestHaul = Math.max(0, data.bestHaul || 0);
          if (data.magnetId) {
            this.ownedMagnets.add(data.magnetId);
            this.loadout.magnetId = data.magnetId;
          }
          if (data.ropeId) {
            this.ownedRopes.add(data.ropeId);
            this.loadout.ropeId = data.ropeId;
          }
        }
      }
    } catch (e) {
      /* повреждённое сохранение — начинаем заново */
    }

    // Страховки от битого сохранения.
    if (!this.ownedMagnets.has(this.loadout.magnetId)) this.loadout.magnetId = START.magnetId;
    if (!this.ownedRopes.has(this.loadout.ropeId)) this.loadout.ropeId = START.ropeId;
    this.ownedMagnets.add(START.magnetId);
    this.ownedRopes.add(START.ropeId);
    // Пляж Занзибара открывается только за 100 звёзд: старую бесплатную
    // отметку убираем. Купленный уровень вернёт сервер (wallet.locations).
    if (this.unlocked.has('zanzibar') && !this.god) this.unlocked.delete('zanzibar');
    // Мирский замок теперь за 100 000 монет: старую бесплатную отметку
    // убираем, открыть его можно только покупкой (или богом/пропуском).
    if (this.unlocked.has('mir') && !this.god && !this.gemOwned?.has('all_locations')) {
      this.unlocked.delete('mir');
    }
    if (!this.vesselId || !this.ownedVessels.has(this.vesselId)) {
      this.vesselId = this.ownedVessels.size ? [...this.ownedVessels][0] : null;
    }
    if (!this.vesselId) this.aboard = false;
    this.boat = this.ownedVessels.size > 0;
    this.unlocked.add(START.location);
    if (!this.unlocked.has(this.locationId)) this.locationId = START.location;
    if (!this.unlocked.has(this.selectedId)) this.selectedId = this.locationId;
    if (this.location.requiresBoat && !this.boat && !this.canEnterLocation(this.location)) {
      this.locationId = START.location;
    }
    this.health = clamp(this.health, 0, this.maxHealth);
  }

  // =========================================================================
  //  Алмазы, «Платный скарб» и режим «бог»
  // =========================================================================

  /** Есть ли постоянный платный товар (или включён режим «бог»). */
  hasGemItem(id) {
    return this.god || this.gemOwned.has(id);
  }

  /** «Двойная добыча» действует 5 минут после активации. */
  get doubleActive() {
    return this.doubleUntil > Date.now();
  }

  /** «Живая вода» защищает здоровье до конца текущего уровня. */
  get waterGuard() {
    return this.waterLevelId === this.locationId;
  }

  /** «Баллон воздуха»: на Мальдивах кислород не расходуется. */
  get airBalloon() {
    return this.isMaldives && this.hasGemItem('balloon_air');
  }

  /** Надбавка к шансу редкой находки от кепки «Profeshional». */
  get luckBoost() {
    return (
      (this.hasGemItem('cap_professional') ? 0.1 : 0) +
      (this.hasGemItem('flashlight') ? 0.15 : 0)
    );
  }

  /** Сколько алмазов показывать в магазине. */
  get gemBalance() {
    return this.god ? 9999 : this.gems;
  }

  /** Сколько зарядов расходуемого товара осталось. */
  gemCharge(id) {
    return this.god ? Math.max(1, this.gemCharges[id] || 0) : this.gemCharges[id] || 0;
  }

  /** Можно ли войти в локацию: она открыта и не нужна лодка (или есть пропуск/бог). */
  canEnterLocation(loc) {
    if (!this.unlocked.has(loc.id)) return false;
    if (!loc.requiresBoat) return true;
    return this.boat || this.hasGemItem('all_locations') || this.god;
  }

  /** Применить кошелёк с сервера: алмазы, купленные товары, заряды, режим «бог». */
  applyWallet(wallet) {
    const w = wallet || getWallet();
    if (!w) return;
    const before = this.gemOwned;
    this.gems = Math.max(0, Number(w.gems) || 0);
    this.god = !!w.god;
    this.gemOwned = new Set(Array.isArray(w.owned) ? w.owned : []);
    this.gemCharges = w.charges && typeof w.charges === 'object' ? { ...w.charges } : {};

    let changed = false;
    if (this.gemOwned.has('tackle_set')) {
      if (!this.ownedMagnets.has('magnet_neodym52')) {
        this.ownedMagnets.add('magnet_neodym52');
        this.player.setLoadout(this.magnetFor('magnet_neodym52'), this.player.rope);
        changed = true;
      }
      if (!this.ownedRopes.has('rope_steel')) {
        this.ownedRopes.add('rope_steel');
        this.player.setLoadout(this.player.magnet, this.ropeFor('rope_steel'));
        changed = true;
      }
    }
    if (this.gemOwned.has('all_locations')) {
      for (const loc of LOCATIONS) {
        if (!this.unlocked.has(loc.id)) {
          this.unlocked.add(loc.id);
          changed = true;
        }
      }
    }
    // Платные уровни за звёзды: открываем только купленные (или по богу/пропуску).
    this.paidLocations = new Set(Array.isArray(w.locations) ? w.locations : []);
    for (const loc of LOCATIONS) {
      if (currencyOf(loc.id) !== 'stars') continue;
      const open = this.paidLocations.has(loc.id) || this.gemOwned.has('all_locations') || this.god;
      if (open && !this.unlocked.has(loc.id)) {
        this.unlocked.add(loc.id);
        changed = true;
      } else if (!open && this.unlocked.has(loc.id)) {
        this.unlocked.delete(loc.id);
        changed = true;
      }
    }
    if (!this.unlocked.has(this.locationId)) {
      this.locationId = START.location;
      if (!this.unlocked.has(this.selectedId)) this.selectedId = this.locationId;
    }
    // Еда и накидка поднимают максимум здоровья — доливаем разницу сразу.
    if (!before.has('food_set') && this.gemOwned.has('food_set')) {
      this.health = Math.min(this.maxHealth, this.health + 30);
      changed = true;
    }
    if (!before.has('cloak_magic') && this.gemOwned.has('cloak_magic')) {
      this.health = Math.min(this.maxHealth, this.health + 20);
      changed = true;
    }
    if (this.god) this.applyGod();
    if (changed) this.save();
  }

  /** Режим «бог»: все локации, вся снасть, много монет — для проверки игры. */
  applyGod() {
    if (!this.god) return;
    for (const loc of LOCATIONS) this.unlocked.add(loc.id);
    for (const m of MAGNETS) this.ownedMagnets.add(m.id);
    for (const r of ROPES) this.ownedRopes.add(r.id);
    for (const g of GEAR_ITEMS) this.ownedGear.add(g.id);
    for (const v of VESSELS) this.ownedVessels.add(v.id);
    for (const s of VESSEL_SKINS) this.ownedSkins.add(s.id);
    if (!this.vesselId && this.ownedVessels.size) this.vesselId = [...this.ownedVessels][0];
    this.boat = this.ownedVessels.size > 0;
    this.coins = Math.max(this.coins, 999999);
    this.health = this.maxHealth;
    this.save();
    if (this.ui) {
      this.ui.updateMoney(this.coins);
      this.ui.updateHealth();
      this.ui.refreshMap();
      if (!this.godToastShown) {
        this.godToastShown = true;
        this.ui.toast('👑 Режим БОГ: все локации и снасть открыты, 999 999 монет', 3200);
      }
    }
  }

  /** Пополнить алмазы за Telegram Stars. */
  async buyGems(stars) {
    if (this.god) {
      this.ui.toast('👑 В режиме БОГ алмазы бесплатны — покупай скарб', 2000);
      return;
    }
    if (!isOnline()) {
      this.ui.toast('Алмазы покупаются только внутри Telegram', 2400);
      this.audio.fail();
      return;
    }
    try {
      this.ui.toast(`Открываю оплату: ${stars} ⭐ → ${stars} 💎…`, 1600);
      const status = await buyGemPack(stars);
      this.applyWallet(getWallet());
      this.ui.refreshShop();
      if (status === 'paid') {
        this.audio.buy();
        this.haptic('success');
        this.ui.toast(`💎 Алмазы зачислены. Баланс: ${this.gems} 💎`, 2400);
      } else if (status === 'cancelled' || status === 'failed') {
        this.ui.toast('Оплата не прошла', 1800);
      }
    } catch (e) {
      this.ui.toast('Не удалось создать счёт. Попробуй ещё раз', 2400);
      this.audio.fail();
    }
  }

  /** Купить товар из «Платного скарба» за алмазы. */
  async buyGemItem(id) {
    const item = gemItemDef(id);
    if (!item) return;
    if (item.permanent && this.hasGemItem(id)) {
      this.ui.toast('Этот товар уже есть', 1500);
      return;
    }
    if (this.god) {
      this.applyGemPurchase(item, true);
      this.ui.refreshShop();
      this.ui.updateHealth();
      this.audio.buy();
      this.ui.toast(`👑 Выдано: ${item.name}`, 1700);
      return;
    }
    if (!isOnline()) {
      this.ui.toast('Покупки за алмазы работают только в Telegram', 2400);
      this.audio.fail();
      return;
    }
    if (this.gems < item.price) {
      this.ui.toast(`Не хватает ${item.price - this.gems} 💎`, 1800);
      this.audio.fail();
      return;
    }
    try {
      const wallet = await netBuyGemItem(id);
      this.applyWallet(wallet);
      this.applyGemPurchase(item, false);
      this.ui.updateHealth();
      this.ui.refreshShop();
      this.audio.buy();
      this.haptic('success');
      this.ui.toast(
        item.instant
          ? `Куплено: ${item.name} · +1000 монет`
          : item.charge
            ? `Куплено: ${item.name}. Нажми «ИСПОЛЬЗОВАТЬ»`
            : `Куплено: ${item.name}`,
        2200
      );
    } catch (e) {
      if (e.data && e.data.wallet) this.applyWallet(e.data.wallet);
      this.ui.refreshShop();
      this.ui.toast(e.message === 'no gems' ? 'Не хватает алмазов' : 'Покупка не прошла', 1900);
      this.audio.fail();
    }
  }

  /** Выдать эффект купленного товара (после оплаты или бесплатно в режиме «бог»). */
  applyGemPurchase(item, free) {
    if (item.instant) {
      this.coins += 1000;
      this.save();
      if (this.ui) this.ui.updateMoney(this.coins);
      return;
    }
    if (item.charge) {
      if (free) this.gemCharges[item.id] = (this.gemCharges[item.id] || 0) + 1;
      return;
    }
    this.gemOwned.add(item.id);
    if (item.id === 'tackle_set') {
      this.ownedMagnets.add('magnet_neodym52');
      this.ownedRopes.add('rope_steel');
      this.player.setLoadout(this.magnetFor('magnet_neodym52'), this.ropeFor('rope_steel'));
    } else if (item.id === 'all_locations') {
      for (const loc of LOCATIONS) this.unlocked.add(loc.id);
    }
    // Еда и накидка уже подняли здоровье в applyWallet; просто выравниваем по максимуму.
    this.health = Math.min(this.health, this.maxHealth);
    this.save();
  }

  /** Использовать расходуемый товар из «Платного скарба». */
  async useGemItem(id) {
    const item = gemItemDef(id);
    if (!item || !item.charge) return;
    if (this.gemCharge(id) <= 0) {
      this.ui.toast('Сначала купи товар', 1700);
      return;
    }
    if (id === 'water_live' && this.waterGuard && this.health >= this.maxHealth) {
      this.ui.toast('Живая вода уже действует на этом уровне', 1900);
      return;
    }
    if (id === 'double_harvest' && this.doubleActive) {
      this.ui.toast('Двойная добыча уже действует', 1700);
      return;
    }

    try {
      if (this.god) {
        if (!this.gemCharges[id]) this.gemCharges[id] = 1;
        this.gemCharges[id] -= 1;
        if (this.gemCharges[id] <= 0) delete this.gemCharges[id];
      } else {
        const wallet = await netUseGemItem(id);
        this.applyWallet(wallet);
      }
    } catch (e) {
      if (e.data && e.data.wallet) this.applyWallet(e.data.wallet);
      this.ui.refreshShop();
      this.ui.toast('Не удалось использовать товар', 1800);
      this.audio.fail();
      return;
    }

    if (id === 'water_live') {
      this.health = this.maxHealth;
      this.waterLevelId = this.locationId;
      this.ui.toast('💧 Живая вода: здоровье полное и не тратится до конца уровня', 2600);
    } else if (id === 'double_harvest') {
      this.doubleUntil = Date.now() + 5 * 60 * 1000;
      this.ui.toast('💰 Двойная добыча: ×2 монет на 5 минут', 2400);
    }
    this.save();
    this.ui.updateHealth();
    this.ui.refreshShop();
    this.audio.buy();
    this.haptic('success');
  }

  /** На телефоне звук включается только после касания: ловим первое касание
   *  в любом месте экрана и будим звук ещё раз при возврате из фона. */
  bindAudioUnlock() {
    const unlock = () => this.audio.unlock();
    // click и touchend нужны iPhone: в Telegram iOS pointerdown не всегда
    // считается жестом для запуска звука.
    for (const ev of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'click', 'keydown']) {
      document.addEventListener(ev, unlock, { passive: true });
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.audio.unlock();
    });
  }

  /** Здоровье на нуле: тревожный сигнал, пока силы не вернутся. */
  syncHealthAlarm() {
    const zero = this.health <= 0 && this.state !== 'menu' && this.state !== 'shop';
    if (zero === !!this.healthAlarmOn) return;
    this.healthAlarmOn = zero;
    if (zero) this.audio.startAlarm();
    else this.audio.stopAlarm();
  }

  /** Перегрев на Мальдивах: звук идёт, пока жара на пике. Ныряние и
   *  «Окунуться» сбрасывают жару и выключают сигнал. */
  syncHeatAlarm() {
    const on =
      this.isMaldives &&
      this.heat.value >= 100 &&
      this.state === 'aim' &&
      !this.dive.active &&
      this.airT <= 0;
    if (on === !!this.heatAlarmOn) return;
    this.heatAlarmOn = on;
    if (on) this.audio.startHeatAlarm();
    else this.audio.stopHeatAlarm();
  }

  // Сохранение перед сворачиванием Telegram или закрытием вкладки: последний
  // заброс и покупки не теряются, даже если игра не успела сохранить их сама.
  bindSaveFlush() {
    const flush = () => {
      // Во время сброса не записываем старую партию обратно в сейв.
      if (this.resetting) return;
      if (this.state !== 'menu') this.save();
      flushNow();
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush();
    });
    window.addEventListener('pagehide', flush);
  }

  // «Начать сначала»: стираем сейв этого устройства и поднимаем игру заново.
  // Перезагрузка гарантирует чистое состояние всех сцен и кладов, без хвостов
  // от старой партии в памяти.
  async startOver() {
    if (this.resetting) return;
    this.resetting = true;
    try {
      localStorage.removeItem(SAVE_KEY);
      localStorage.removeItem(OLD_SAVE_KEY);
    } catch (e) {
      /* приватный режим — игра и так без сохранения */
    }
    if (this.ui) {
      this.ui.closeReset();
      this.ui.toast('Прогресс сброшен. Новая партия…', 1200);
    }
    // Сначала стираем сохранение на сервере, потом перезагружаем игру:
    // иначе сервер вернёт старую партию.
    await Promise.all([
      resetServerSave(),
      new Promise((resolve) => setTimeout(resolve, 500)),
    ]);
    try {
      window.location.reload();
    } catch (e) {
      /* без перезагрузки игра останется в старом состоянии */
    }
  }

  save() {
    // После «Начать сначала» старую партию в сейв не записываем.
    if (this.resetting) return;
    const payload = {
      version: SAVE_VERSION,

      // Куплено навсегда: снасть, одежда, транспорт, карты и прогресс.
      permanent: {
        magnets: [...this.ownedMagnets],
        ropes: [...this.ownedRopes],
        gear: [...this.ownedGear],
        vessels: [...this.ownedVessels],
        vesselId: this.vesselId,
        skins: [...this.ownedSkins],
        skinId: this.skinId,
        unlocked: [...this.unlocked],
        quests: this.quests,
        stats: this.locationStats,
        upgrades: { ...this.upgrades },
        museum: [...this.museum],
      },

      // Расходуемое: деньги, здоровье, съеденная еда, счётчики, склад.
      consumable: {
        coins: this.coins,
        health: this.health,
        knownFood: [...this.knownFood],
        casts: this.casts,
        warehouse: Object.fromEntries(this.warehouse),
        harpoonAmmo: this.harpoonAmmo,
      },

      bestHaul: this.bestHaul,
      doubleUntil: this.doubleUntil,
      waterLevelId: this.waterLevelId,
      aboard: this.aboard,
      boatT: this.boatT,
      boat: this.boat,
      location: this.locationId,
      selected: this.selectedId,
      gear: { magnetId: this.player.magnet.id, ropeId: this.player.rope.id },
    };
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    } catch (e) {
      /* приватный режим — играем без локального сохранения */
    }
    // В Telegram то же сохранение уходит на сервер.
    scheduleSave(payload);
  }

  // =========================================================================
  //  Склад находок и цены дня
  // =========================================================================

  /** Общий для всех множитель цен на сегодня (0.80–1.40). */
  dayPriceMultiplier() {
    return dayPriceMultiplier();
  }

  // =========================================================================
  //  Улучшения снасти за монеты
  // =========================================================================

  /** Уровень магнита или верёвки: 1 — базовый, выше — улучшенный. */
  upgradeLevel(id) {
    const lvl = Math.floor(Number(this.upgrades[id]) || 1);
    return clamp(lvl, 1, GEAR_UPGRADE.maxLevel);
  }

  /** Цена следующего уровня. Растёт вдвое за каждый уровень. */
  upgradeCost(id) {
    const base = Math.max(priceOf(id), GEAR_UPGRADE.baseCost);
    const lvl = this.upgradeLevel(id);
    return Math.round(base * GEAR_UPGRADE.startFactor * Math.pow(GEAR_UPGRADE.growth, lvl));
  }

  /** Магнит с учётом уровня: сила и радиус растут, остальное не меняется. */
  magnetFor(id) {
    const def = magnetDef(id);
    const lvl = this.upgradeLevel(def.id);
    if (lvl <= 1) return def;
    return {
      ...def,
      pullForce: Math.round(def.pullForce * (1 + GEAR_UPGRADE.magnetForce * (lvl - 1))),
      radius: Math.round(def.radius * (1 + GEAR_UPGRADE.magnetRadius * (lvl - 1)) * 100) / 100,
    };
  }

  /** Верёвка с учётом уровня: прочность и сматывание растут, остальное не меняется. */
  ropeFor(id) {
    const def = ropeDef(id);
    const lvl = this.upgradeLevel(def.id);
    if (lvl <= 1) return def;
    return {
      ...def,
      durability: Math.round(def.durability * (1 + GEAR_UPGRADE.ropeDurability * (lvl - 1))),
      pullSpeed: Math.round(def.pullSpeed * (1 + GEAR_UPGRADE.ropeSpeed * (lvl - 1)) * 100) / 100,
    };
  }

  /** Улучшить снасть на один уровень за монеты. */
  upgradeGear(kind, id) {
    const isMagnet = kind === 'magnet';
    const def = isMagnet ? magnetDef(id) : ropeDef(id);
    const owned = isMagnet ? this.ownedMagnets : this.ownedRopes;
    if (!def || !owned.has(id)) {
      this.ui.toast('Сначала купи эту снасть', 1600);
      this.audio.fail();
      return false;
    }
    const lvl = this.upgradeLevel(id);
    if (lvl >= GEAR_UPGRADE.maxLevel) {
      this.ui.toast('У снасти уже максимальный уровень', 1700);
      this.audio.fail();
      return false;
    }
    const cost = this.upgradeCost(id);
    if (this.coins < cost) {
      this.ui.toast(`Не хватает ${cost - this.coins} монет`, 1800);
      this.audio.fail();
      return false;
    }
    this.coins -= cost;
    this.upgrades[id] = lvl + 1;
    // Если снасть надета — сразу подставляем её новые характеристики.
    if (isMagnet && this.player.magnet && this.player.magnet.id === id) {
      this.player.setLoadout(this.magnetFor(id), this.player.rope);
    } else if (!isMagnet && this.player.rope && this.player.rope.id === id) {
      this.player.setLoadout(this.player.magnet, this.ropeFor(id));
    }
    this.save();
    this.ui.updateMoney(this.coins);
    this.ui.refreshShop();
    this.ui.refreshLoadout();
    this.audio.buy();
    this.haptic('success');
    this.ui.toast(`${def.name}: уровень ${lvl + 1}`, 1600);
    return true;
  }

  // =========================================================================
  //  Музей редких находок и рейтинг коллекционеров
  // =========================================================================

  /** Итоги музея: полные коллекции, число экспонатов и их стоимость. */
  museumTotals() {
    let full = 0;
    for (const set of MUSEUM_SETS) {
      if (set.items.every((id) => this.museum.has(id))) full += 1;
    }
    let value = 0;
    let exhibits = 0;
    for (const id of this.museum) {
      const def = findDef(id);
      if (def.id !== id || !museumSetOf(id)) continue;
      exhibits += 1;
      value += Number(def.price) || 0;
    }
    return { full, value, exhibits, totalSets: MUSEUM_SETS.length };
  }

  /** Рейтинг: пять вымышленных игроков и сам игрок. Никнеймы чужих скрыты в UI. */
  museumLeaderboard() {
    const mine = this.museumTotals();
    const rows = MUSEUM_RIVALS.map((rival) => {
      const donated = new Set(rival.items);
      let full = 0;
      for (const set of MUSEUM_SETS) {
        if (set.items.every((id) => donated.has(id))) full += 1;
      }
      let value = 0;
      for (const id of donated) {
        const def = findDef(id);
        if (def.id === id && museumSetOf(id)) value += Number(def.price) || 0;
      }
      return { me: false, full, value };
    });
    rows.push({ me: true, name: getPlayerName(), full: mine.full, value: mine.value });
    rows.sort((a, b) => b.full - a.full || b.value - a.value || (a.me ? -1 : b.me ? 1 : 0));
    return rows.map((row, i) => ({ ...row, place: i + 1 }));
  }

  /** Продать все копии одной находки со склада. */
  sellWarehouseItem(id) {
    const def = findDef(id);
    const n = this.warehouse.get(id) || 0;
    if (def.id !== id || !(n > 0)) return 0;
    const total = this.warehouseUnitPrice(def) * n;
    this.coins += total;
    this.warehouse.delete(id);
    this.save();
    this.ui.updateMoney(this.coins);
    this.ui.toast(`Продано: ${def.name} · ${n} шт. +${total.toLocaleString('ru-RU')} монет`, 2200);
    this.audio.buy();
    this.haptic('success');
    return total;
  }

  /** Сдать одну редкую находку со склада в музей. */
  donateToMuseum(id) {
    const def = findDef(id);
    const set = museumSetOf(id);
    const n = this.warehouse.get(id) || 0;
    if (def.id !== id || !set) {
      this.ui.toast('Эта находка не подходит для музея', 1800);
      this.audio.fail();
      return false;
    }
    if (this.museum.has(id)) {
      this.ui.toast('Этот экспонат уже в музее', 1700);
      this.audio.fail();
      return false;
    }
    if (!(n > 0)) {
      this.ui.toast('Этой находки нет на складе', 1700);
      this.audio.fail();
      return false;
    }
    if (n <= 1) this.warehouse.delete(id);
    else this.warehouse.set(id, n - 1);
    this.museum.add(id);
    const totals = this.museumTotals();
    const complete = set.items.every((item) => this.museum.has(item));
    this.save();
    this.ui.updateMoney(this.coins);
    this.ui.refreshShop();
    this.audio.buy();
    this.haptic('success');
    this.ui.toast(
      complete
        ? `Коллекция «${set.name}» собрана! Полных коллекций: ${totals.full} из ${totals.totalSets}`
        : `В музей: ${def.name}`,
      complete ? 2800 : 1800
    );
    return true;
  }

  /** Цена находки на сегодня, за одну штуку. */
  warehouseUnitPrice(def) {
    const base = Number(def && def.price) || 0;
    if (base <= 0) return 0;
    return Math.max(1, Math.round(base * this.dayPriceMultiplier()));
  }

  /** Положить улов на склад. times — сколько раз (двойная добыча). */
  storeHaul(haul, times = 1) {
    let count = 0;
    let value = 0;
    for (const it of haul || []) {
      const def = it.def;
      if (!def || !(def.price > 0)) continue;
      const n = Math.max(1, Math.floor(times));
      this.warehouse.set(def.id, (this.warehouse.get(def.id) || 0) + n);
      count += n;
      value += this.warehouseUnitPrice(def) * n;
    }
    return { count, value };
  }

  /** Сколько лежит на складе по ценам дня: количество и сумма. */
  warehouseTotals() {
    let count = 0;
    let total = 0;
    for (const [id, n] of this.warehouse) {
      const def = findDef(id);
      if (def.id !== id || !(n > 0)) continue;
      total += this.warehouseUnitPrice(def) * n;
      count += n;
    }
    return { count, total };
  }

  /** Продать всё со склада по ценам дня. Возвращает выручку. */
  sellWarehouse() {
    let total = 0;
    let items = 0;
    for (const [id, n] of this.warehouse) {
      const def = findDef(id);
      if (def.id !== id || !(n > 0)) continue;
      total += this.warehouseUnitPrice(def) * n;
      items += n;
    }
    if (!items) {
      if (this.ui) this.ui.toast('Склад пуст', 1600);
      return 0;
    }
    this.coins += total;
    this.warehouse.clear();
    this.save();
    if (this.ui) this.ui.updateMoney(this.coins);
    if (this.ui) {
      this.ui.toast(`Продано: ${items} шт. +${total.toLocaleString('ru-RU')} монет`, 2400);
    }
    this.audio.buy();
    this.haptic('success');
    return total;
  }

  get location() {
    return locationDef(this.locationId);
  }

  get selectedLocation() {
    return locationDef(this.selectedId);
  }

  /** Выбранное судно (или null, если флота ещё нет). */
  get vessel() {
    return vesselDef(this.vesselId);
  }

  get vesselRangeBonus() {
    return this.vessel ? this.vessel.rangeBonus : 0;
  }

  /** Купленный скин для указанного судна: выбранный или первый подходящий. */
  skinForVessel(vesselId) {
    if (!vesselId) return null;
    const current = this.skinId ? vesselSkinDef(this.skinId) : null;
    if (current && current.vesselId === vesselId && this.ownedSkins.has(current.id)) return current;
    return VESSEL_SKINS.find((s) => s.vesselId === vesselId && this.ownedSkins.has(s.id)) || null;
  }

  /** Косметический скин, который сейчас надет на выбранное судно (или null). */
  get vesselSkin() {
    if (!this.vessel) return null;
    return this.skinForVessel(this.vessel.id);
  }

  /** Задание Фонтанов Минска: одна монета 1980 года. */
  get fountainsQuest() {
    return this.quests.fountains;
  }

  /** Чаша фонтана: общая геометрия для отрисовки и проверки броска. */
  fountainRect() {
    const s = this.scene || { waterW: 1000, shoreX: 140, waterY: 410 };
    const cfg = (this.location.theme && this.location.theme.fountain) || {
      frac: 0.2,
      half: 0.075,
      height: 190,
    };
    const half = s.waterW * cfg.half;
    return {
      x: s.shoreX + s.waterW * cfg.frac,
      half,
      w: half * 2,
      top: s.waterY - cfg.height,
    };
  }

  /** Текущая глава ребуса Амстердама. */
  get quest() {
    return this.quests.amsterdam;
  }

  /** Задания Старой мельницы. */
  get millQuest() {
    return this.quests.mill;
  }

  /** Задания Водопадов Минска. */
  get minskQuest() {
    return this.quests.minsk;
  }

  /** Задания Цнянского водохранилища. */
  get tsnyanskQuest() {
    return this.quests.tsnyansk;
  }

  /** Задания Пляжей Египта. */
  get egyptQuest() {
    return this.quests.egypt;
  }

  /** Задания Своровских болот. */
  get swampQuest() {
    return this.quests.swamps;
  }

  get isSwamp() {
    return this.location.id === 'swamps';
  }

  /** Сейчас герой читает книгу и не может плыть. */
  get isReading() {
    return this.readingT > 0;
  }

  /** Прочность верёвки с учётом мокрой погоды. */
  get ropeCapacity() {
    const base = this.player.rope ? this.player.rope.durability : 0;
    if (!this.weather || !this.weather.rope) return base;
    return Math.round(base * this.weather.rope);
  }

  /** Сколько кладов ещё лежит на дне в этой локации. */
  get treasuresLeft() {
    return (this.treasureStock[this.locationId] || []).length;
  }

  get treasureTotal() {
    return this.location.treasureCount || 0;
  }

  /** Бобр сейчас в норке — заброс безопасен. В Египте бобра нет. */
  get beaverSafe() {
    return this.beaver.mode === 'hide' || this.beaver.mode === 'hidden';
  }

  /**
   * Плавающий бобр-хулиган есть везде, кроме Египта, болот и Мальдив.
   * На болотах живёт свой бобр-плотник, а на Мальдивах его нет вовсе.
   */
  get hasBeaver() {
    return (
      this.location.id !== 'egypt' &&
      this.location.id !== 'swamps' &&
      this.location.id !== 'maldives' &&
      this.location.id !== 'fountains' &&
      this.location.id !== 'zanzibar' &&
      this.location.id !== 'mir'
    );
  }

  /** Задания Мальдив: корабль, сундук, жара и пираты. */
  get maldivesQuest() {
    return this.quests.maldives;
  }

  get isMaldives() {
    return this.location.id === 'maldives';
  }

  // =========================================================================
  //  Пляж Занзибара: платный уровень с таймером прилива
  // =========================================================================

  get isZanzibar() {
    return this.location.id === 'zanzibar';
  }

  /** Магнит раскалён: большой радиус и мгновенное вытягивание. */
  get zanzibarFeverActive() {
    return !!(this.zanzibar && this.zanzibar.feverT > 0);
  }

  makeZanzibarState(baseWaterY = null) {
    const base = baseWaterY == null && this.scene ? this.scene.waterY : baseWaterY;
    return {
      active: false,
      timeLeft: 300,
      elapsed: 0,
      score: 0,
      weight: 0,
      casts: 0,
      streak: 0,
      bestStreak: 0,
      feverT: 0,
      autoPullT: 0,
      tide: 0,
      baseWaterY: base,
      playerX: null,
      crab: null,
      crabTimer: 14,
      crabsRepelled: 0,
      pirates: [],
      pirateSpawns: 0,
      piratesSunk: 0,
      pirateLoot: 0,
      robbed: 0,
      piratesRobbed: 0,
      // Морские встречи: идут по очереди, по одной за раз.
      enc: null,
      encBag: [],
      encGap: 7,
      grab: null,
      under: null,
      seaRepelled: 0,
      dolphinsPetted: 0,
      octoDodged: 0,
      // Шторм последней минуты: молнии бьют в воду.
      storm: false,
      stormNext: 3,
      bolt: null,
      lightning: 0,
      // Сундук мертвеца на дне: открывается магнитом и закрывается перед штормом.
      chest: null,
      chestLoot: 0,
      chestDips: 0,
    };
  }

  /** Начать раунд при первом забросе на Занзибаре. */
  startZanzibarRound() {
    const base = this.scene ? this.scene.waterY : null;
    this.zanzibar = this.makeZanzibarState(base);
    const z = this.zanzibar;
    z.active = true;
    z.timeLeft = 300;
    z.crabTimer = 12 + Math.random() * 4;
    z.playerX = this.scene ? Math.max(46, this.scene.shoreX - 46) : null;
    z.encGap = 7;
    z.encBag = [
      'dolphin', 'ray', 'octopus', 'whale', 'pirates', 'shark',
      'dolphin', 'octopus', 'pirates', 'whale', 'ray', 'shark', 'pirates', 'octopus',
    ];
    z.chest = {
      frac: 0.62 + Math.random() * 0.06,
      open: false,
      closed: false,
      cool: 0,
      touched: false,
      pool: 5000,
    };
    if (this.ui) {
      this.ui.updateMoney(this.coins);
      this.ui.toast('Прилив начался! 5 минут: сундук мертвеца на дне, звери и пираты', 3000);
    }
  }

  /** Закончить раунд Занзибара и показать итог. */
  endZanzibarRound() {
    const z = this.zanzibar;
    if (!z || !z.active) return;
    z.active = false;
    this.cancelAim();
    this.river.releaseItems();
    this.haul = [];
    this.attachedWeight = 0;
    this.magnet.visible = false;
    this.ropeBroken = false;
    this.shake = 0;
    this.tension = 0;
    this.state = 'result';
    if (this.scene && z.baseWaterY != null) this.scene.waterY = z.baseWaterY;
    z.tide = 0;
    z.crab = null;
    z.pirates = [];
    z.feverT = 0;
    z.enc = null;
    z.encBag = [];
    z.grab = null;
    if (z.under && this.scene) z.playerX = clamp(this.scene.shoreX + 262, 20, this.scene.shoreX + 280);
    z.under = null;
    z.storm = false;
    z.bolt = null;
    z.chest = null;
    this.walkDir = 0;
    if (this.ui) this.ui.updateWalk();

    const stat = this.locationStats.zanzibar || { best: 0, casts: 0 };
    stat.bestScore = Math.max(stat.bestScore || 0, Math.round(z.score));
    this.locationStats.zanzibar = stat;
    this.save();

    this.ui.updateMoney(this.coins);
    this.ui.setPull('hidden');
    this.ui.setWeight(0, this.ropeCapacity, false);
    this.ui.showResult({
      success: true,
      empty: false,
      loot: [],
      weight: z.weight,
      price: Math.round(z.score),
      magnet: this.player.magnet,
      rope: this.player.rope,
      lostCost: 0,
      location: this.location,
      coins: this.coins,
      reason: '',
      note: '',
      zanzibarRound: {
        score: Math.round(z.score),
        casts: z.casts,
        crabs: z.crabsRepelled,
        sea: z.seaRepelled,
        dolphins: z.dolphinsPetted,
        pirates: z.piratesSunk,
        pirateLoot: z.pirateLoot,
        robbed: z.robbed,
        lightning: z.lightning,
        chestLoot: z.chestLoot,
        chestDips: z.chestDips,
        bestStreak: z.bestStreak,
        best: stat.bestScore || 0,
      },
    });
    this.audio.success();
    this.haptic('success');
  }

  /** Сбросить раунд при уходе с уровня или перезаходе. */
  stopZanzibarRound() {
    const z = this.zanzibar;
    if (z && z.baseWaterY != null && this.scene) this.scene.waterY = z.baseWaterY;
    this.zanzibar = this.makeZanzibarState(this.scene ? this.scene.waterY : null);
  }

  // =========================================================================
  //  Мирский замок: замок на воротах, три зала, таймер 3 минуты и выкуп
  // =========================================================================

  get isMir() {
    return this.location.id === 'mir';
  }

  makeMirState() {
    // Зеркала Зеркального зала: семь рам, в одной спрятан кованый ларец.
    const mirrorFracs = [0.08, 0.2, 0.32, 0.44, 0.56, 0.68, 0.8];
    // Ларец прячем в одном из ближних зеркал — его достанет даже стартовая снасть.
    const goodMirror = 1 + Math.floor(Math.random() * 2);
    const mirrors = mirrorFracs.map((frac, i) => {
      const loot = [];
      if (i === goodMirror) loot.push({ id: 'item_mir_casket', uid: `mir${i}-0` });
      loot.push({ id: 'item_mir_gold', uid: `mir${i}-g0` });
      loot.push({ id: 'item_mir_gold', uid: `mir${i}-g1` });
      return { frac, broken: false, good: i === goodMirror, taken: [], loot };
    });
    // Ключ от ворот лежит в одном случайном колодце.
    const gateKeyWell = Math.floor(Math.random() * 5);
    return {
      lockDone: false,
      gateKeyWell,
      gateKey: false,
      active: false,
      timeLeft: 180,
      room: 0, // 0 — стены и ворота, 1 — Оружейная, 2 — Зеркальный зал, 3 — Спальня
      playerX: null,
      hintShown: false,
      lock: {
        hits: 0,
        pos: 0,
        dir: 1,
        zone: 0.6,
        width: 0.24,
        speed: 1.15,
        running: false,
        flashT: 0,
        failT: 0,
      },
      spur: false,
      mirrorFound: false,
      lady: false,
      ladyCatches: 0,
      ladyTimer: 9,
      fall: null,
      radziwill: false,
      inscription: false,
      // Стены замка: пять колодцев под деревянными люками.
      wells: [
        { frac: 0.2, open: false, taken: [], loot: ['item_old_coin', 'item_old_key'] },
        { frac: 0.35, open: false, taken: [], loot: ['item_silver_spoon', 'item_old_coin'] },
        { frac: 0.5, open: false, taken: [], loot: ['item_casket', 'item_old_key'] },
        { frac: 0.65, open: false, taken: [], loot: ['item_candlestick', 'item_old_coin'] },
        { frac: 0.8, open: false, taken: [], loot: ['item_spoon', 'item_old_coin'] },
      ].map((well, i) => {
        if (i === gateKeyWell) well.loot.push('item_mir_gate_key');
        return well;
      }),
      // Верхний ход Оружейной: летучие мыши и рыцарь с мечом.
      bats: [],
      batTimer: 1.4,
      knight: { frac: 0.62, dir: -1, alive: true, swing: 0, cooldown: 0 },
      // Спальня Чёрной дамы: мост, по которому герой ходит сам, и падающие мечи с ножами.
      bridge3: { on: false, pos: 0 },
      blades: [],
      bladeTimer: 1.4,
      // Лабиринт Оружейной: две дороги, внизу ходы закрыты каменными стенами.
      labRoute: 1,
      labX: 0,
      // Зеркальный зал: мост ездит по воде туда-сюда, на него можно запрыгнуть.
      bridge: { t: 0, dir: 1, on: false },
      walls: [
        {
          frac: 0.27,
          hp: 2,
          broken: false,
          taken: [],
          loot: [
            { id: 'item_old_coin', uid: 'lab0-0' },
            { id: 'item_candlestick', uid: 'lab0-1' },
          ],
        },
        {
          frac: 0.52,
          hp: 2,
          broken: false,
          taken: [],
          loot: [
            { id: 'item_knight_spur', uid: 'lab1-0' },
            { id: 'item_old_key', uid: 'lab1-1' },
          ],
        },
        {
          frac: 0.76,
          hp: 2,
          broken: false,
          taken: [],
          loot: [
            { id: 'item_silver_spoon', uid: 'lab2-0' },
            { id: 'item_old_coin', uid: 'lab2-1' },
          ],
        },
      ],
      mirrors,
      // Чёрная дама: летает по Спальне и бросает клады.
      ghostT: 0,
      ghostThrowT: 0,
      casts: 0,
      lootIds: [],
    };
  }

  /** Сбросить заход в замок при уходе с уровня или перезаходе. */
  stopMirRound() {
    this.mir = this.makeMirState();
  }

  /** Где в стене ворота замка (посередине, для искр и подсказок). */
  mirGateX() {
    const w = this.scene ? this.scene.worldW : 1200;
    return w * 0.5;
  }

  /** Где в Спальне окно Чёрной дамы (фон). */
  mirWindowX() {
    const s = this.scene || { shoreX: 140, waterW: 1000 };
    return s.shoreX + s.waterW * 0.4;
  }

  /** Где на верхнем ходу Оружейной стоит рыцарь с мечом. */
  mirKnightX() {
    const w = this.scene ? this.scene.worldW : 1200;
    const k = this.mir && this.mir.knight;
    const frac = k ? k.frac : 0.62;
    return 50 + frac * (w - 100);
  }

  /** Мост в Спальне: длинный настил через воду, по нему герой ходит сам. */
  mirBridge3Rect() {
    const s = this.scene || { waterY: 410, shoreX: 140, waterW: 1000 };
    const x0 = s.shoreX + s.waterW * 0.04;
    const w = s.waterW * 0.66;
    return { x: x0, y: s.waterY - 6, w, h: 26, cx: x0 + w / 2, endX: x0 + w };
  }

  /** Сбросить верхний ход Оружейной: мыши и рыцарь появляются заново. */
  resetMirLab() {
    const m = this.mir;
    if (!m) return;
    m.bats = [];
    m.batTimer = 1.4;
    m.knight = { frac: 0.62, dir: -1, alive: true, swing: 0, cooldown: 0 };
  }

  /** Показать табличку замка: 'key' — подсказка про ключ, 'chest' — надпись о замке. */
  showMirInscription(kind) {
    const m = this.mir;
    if (!m) return;
    m.inscription = kind;
    if (this.ui) this.ui.updateMir();
  }

  /** Герой получил урон в замке: мышь, рыцарь или упавший меч. */
  mirHurt(dmg, label, x, y) {
    const d = this.waterGuard ? 0 : dmg;
    if (d > 0) {
      this.health = clamp(this.health - d, 0, this.maxHealth);
      this.save();
      this.ui.updateHealth();
    }
    const ty = y != null ? y : this.scene.waterY - 180;
    this.addText(x, ty, d ? `−${d} HP` : '0 HP', '#ff8a6a', 16, 1.4);
    this.shake = 0.45;
    this.audio.fail();
    this.haptic('error');
    this.ui.toast(d ? `${label}: −${d} здоровья` : 'Живая вода защитила от удара', 2200);
  }

  /** Где в Спальне летает Чёрная дама. */
  mirGhostPos(t = this.mir ? this.mir.ghostT : 0) {
    const s = this.scene || { waterY: 410, shoreX: 140, waterW: 1000 };
    // Держим полёт в пределах видимой воды: на узком экране правый край обрезан.
    const cx = s.shoreX + s.waterW * 0.3;
    const rx = s.waterW * 0.15;
    return {
      x: cx + Math.cos(t * 0.62) * rx,
      y: s.waterY - 188 + Math.sin(t * 1.35) * 62 + Math.sin(t * 0.9) * 16,
    };
  }

  /** Мировая X завала в лабиринте Оружейной. */
  mirWallX(frac) {
    const w = this.scene ? this.scene.worldW : 1200;
    return 50 + frac * (w - 100);
  }

  /** Какие зеркала сейчас в Зеркальном зале. */
  mirMirrorRects() {
    const m = this.mir;
    const s = this.scene || { waterY: 410, shoreX: 140, waterW: 1000 };
    const w = 56;
    const h = 100;
    const mirrors = (m && m.mirrors) || [];
    return mirrors.map((mir, i) => {
      const cx = s.shoreX + s.waterW * mir.frac;
      return {
        x: cx - w / 2,
        y: s.waterY - h + 2,
        w,
        h,
        cx,
        good: mir.good,
        broken: mir.broken,
        index: i,
      };
    });
  }

  /** Мост в Зеркальном зале: ездит по воде от берега к дальнему зеркалу. */
  mirBridgeRect() {
    const m = this.mir;
    const s = this.scene || { waterY: 410, shoreX: 140, waterW: 1000 };
    const t = m && m.bridge ? m.bridge.t : 0;
    const cx = s.shoreX + s.waterW * (0.05 + 0.68 * t);
    const w = 190;
    return { x: cx - w / 2, y: s.waterY - 6, w, h: 26, cx };
  }

  /** Запрыгнуть на движущийся мост в Зеркальном зале или сойти с него. */
  mirToggleBridge() {
    const m = this.mir;
    const s = this.scene;
    if (!this.isMir || !m || m.room !== 2 || !m.bridge || this.state !== 'aim') return false;
    m.bridge.on = !m.bridge.on;
    this.cancelAim();
    this.applyLocationGeometry();
    this.magnet.x = s.handX;
    this.magnet.y = s.handY;
    const br = this.mirBridgeRect();
    if (m.bridge.on) {
      this.addSparks(br.cx, s.waterY - 10, 12, '#ffe2a8');
      this.addText(br.cx, s.waterY - 52, 'НА МОСТУ!', '#ffe2a8', 16, 1.6);
      this.ui.toast('Ты запрыгнул на мост: он подвезёт к дальнему зеркалу. Тапни по мосту, чтобы сойти', 3000);
      this.haptic('success');
    } else {
      this.addText(br.cx, s.waterY - 52, 'НА БЕРЕГУ', '#ffe2a8', 15, 1.4);
      this.ui.toast('Ты сошёл с моста на берег', 1800);
      this.haptic('light');
    }
    this.audio.ui();
    this.ui.updateMir();
    return true;
  }

  /** Начать снятие замка: мини-игра с бегунком (по нажатию на замок). */
  startMirLock() {
    const m = this.mir;
    if (!m || m.lockDone) return;
    m.lock = {
      hits: 0,
      pos: 0,
      dir: 1,
      zone: 0.3 + Math.random() * 0.4,
      width: 0.42,
      speed: 0.95,
      running: true,
      flashT: 0,
      failT: 0,
    };
    this.state = 'mirLock';
    this.cancelAim();
    this.magnet.visible = false;
    this.magnet.x = this.scene.handX;
    this.magnet.y = this.scene.handY;
    this.ui.showPlay();
    this.ui.setWeight(0, this.ropeCapacity, false);
    this.ui.setPull('hidden');
    this.ui.toast(
      'Ключ подошёл! Замок на воротах: жми «РВАНУТЬ» или тапни по шкале, когда бегунок в зелёной зоне. Нужно 3 рывка. Коснись сцены, чтобы отойти',
      4600
    );
  }

  /** Отойти от замка: закрыть мини-игру и вернуться к прогулке по стенам. */
  cancelMirLock() {
    const m = this.mir;
    if (!this.isMir || !m || !m.lock.running) return false;
    m.lock.running = false;
    m.lock.hits = 0;
    m.lock.pos = 0;
    m.lock.flashT = 0;
    m.lock.failT = 0;
    this.resumePlay();
    this.ui.updateMir();
    return true;
  }

  /** Рывок в мини-игре замка. Возвращает true, если рывок зачтён. */
  mirTug() {
    const m = this.mir;
    if (!this.isMir || !m || !m.lock.running) return false;
    const l = m.lock;
    if (l.failT > 0 || l.flashT > 0) return false;
    const hit = Math.abs(l.pos - l.zone) <= l.width / 2;
    if (hit) {
      l.hits += 1;
      l.flashT = 0.28;
      this.audio.clank(l.hits);
      this.haptic('light');
      this.addSparks(this.mirGateX(), this.scene.waterY - 70, 10, '#ffe2a8');
      if (l.hits >= 3) {
        this.mirUnlock();
      } else {
        l.zone = 0.25 + Math.random() * 0.5;
        l.width = Math.max(0.32, l.width - 0.05);
        l.pos = 0;
        l.dir = 1;
        this.ui.toast(`Рывок ${l.hits}/3 — цепь треснула`, 1400);
      }
    } else {
      l.hits = 0;
      l.failT = 0.75;
      l.zone = 0.25 + Math.random() * 0.5;
      l.pos = 0;
      l.dir = 1;
      this.ui.toast('Мимо! Верёвка сорвалась — тяни заново', 1800);
      this.audio.fail();
      this.haptic('error');
      this.addText(this.mirGateX(), this.scene.waterY - 96, 'МИМО!', '#ff9b7a', 16, 1.2);
    }
    return true;
  }

  /** Замок снят: ворота открыты, пошло время 3 минуты, игрок в Оружейной. */
  mirUnlock() {
    const m = this.mir;
    m.lock.running = false;
    m.lockDone = true;
    m.active = true;
    m.timeLeft = 180;
    m.room = 1;
    // Нижний лабиринт под водой: без маски для ныряния остаётся верхний ход.
    m.labRoute = this.ownedGear.has('gear_mask') ? 1 : 0;
    m.labX = 0;
    this.resetMirLab();
    m.ladyTimer = 3 + Math.random() * 2;
    m.lootIds = [];
    const s = this.scene;
    this.addSparks(this.mirGateX(), s.waterY - 24, 22, '#ffe2a8');
    this.addText(this.mirGateX(), s.waterY - 64, 'ЗАМОК СНЯТ!', '#ffd257', 18, 2);
    this.audio.buy();
    this.haptic('success');
    this.river.setLocation(this.location);
    this.river.setSpecials(this.specialSpawns());
    this.river.reset();
    this.resumePlay();
    this.ui.toast('Замок снят! Ворота открыты. У тебя 3 минуты: три зала и выход', 3800);
  }

  /** Перейти в другой зал замка (0 — ворота, 1–3 — залы). */
  mirGoRoom(room) {
    const m = this.mir;
    if (!this.isMir || !m) return false;
    if (!m.active || m.inscription) return false;
    if (this.state !== 'aim') {
      this.ui.toast('Сначала вытяни снасть', 1500);
      return false;
    }
    if (room < 0 || room > 3 || room === m.room) return false;
    if (room === 2 && !m.spur) {
      this.ui.toast('Дверь в Зеркальный зал заперта: найди клад в Оружейной', 2400);
      this.audio.fail();
      return false;
    }
    if (room === 3 && !m.mirrorFound) {
      this.ui.toast('Дверь в Спальню заперта: найди клад в Зеркальном зале', 2400);
      this.audio.fail();
      return false;
    }
    this.cancelAim();
    m.room = room;
    // На узком экране панель закрывает зеркала и Чёрную даму — сворачиваем её в кружок с таймером.
    if (room >= 1 && this.ui && window.innerWidth < 720) this.ui.mirCollapsed = true;
    m.fall = null;
    if (room === 1) {
      m.labX = 0;
      if (m.labRoute === 1 && !this.ownedGear.has('gear_mask')) m.labRoute = 0;
      this.resetMirLab();
    }
    if (room === 2) m.bridge = { t: 0, dir: 1, on: false };
    if (room === 3) {
      m.ladyTimer = 3 + Math.random() * 2;
      m.bridge3 = { on: false, pos: 0 };
      m.blades = [];
      m.bladeTimer = 1.4;
    }
    this.river.setLocation(this.location);
    this.river.setSpecials(this.specialSpawns());
    this.river.reset();
    this.resumePlay();
    const tips = {
      0: m.radziwill
        ? 'Ворота замка. Ларец Радзивилла у тебя — выходи, пока идёт время!'
        : 'Ворота замка. «Выйти из замка» — забрать находки и завершить заход.',
      1: m.spur
        ? 'Оружейная: клад уже найден. Можно идти дальше.'
        : 'Оружейная. Внизу лабиринт под водой (нужна маска): разбей белые стены тапом или магнитом. Наверху мыши и рыцарь — тапай по ним. Иди ◀ ▶.',
      2: m.mirrorFound
        ? 'Зеркальный зал: кованый ларец уже найден. Ещё можно разбить зеркала и собрать золото.'
        : 'Зеркальный зал: тапни по движущемуся мосту — запрыгни и подъедь к дальнему зеркалу. Зеркала разбивай тапом.',
      3: m.radziwill
        ? 'Спальня: ларец открыт. По мосту ходи ◀ ▶ и уворачивайся от мечей и ножей. «ВЫХОД К ВОРОТАМ» — таймер остановится.'
        : 'Спальня Чёрной дамы: Чёрная дама летает и бросает клады — лови их тапом по предмету.',
    };
    this.ui.toast(tips[room] || '', 3400);
    return true;
  }

  /** Выбрать дорогу в лабиринте Оружейной: 0 — верхний ход, 1 — нижний с кладами. */
  mirSetPath(route) {
    const m = this.mir;
    if (!this.isMir || !m || !m.active || m.room !== 1 || m.inscription) return false;
    if (this.state !== 'aim') {
      this.ui.toast('Сначала вытяни снасть', 1500);
      return false;
    }
    if (route !== 0 && route !== 1) return false;
    if (route === 1 && !this.ownedGear.has('gear_mask')) {
      this.ui.toast('Нижний ход затоплен: нужна маска для ныряния — купи её в магазине', 3000);
      this.audio.fail();
      return false;
    }
    if (route === m.labRoute) return true;
    if (m.labX > 0.2) {
      this.ui.toast('Дорогу меняют у входа в лабиринт: вернись назад ◀', 2400);
      this.audio.fail();
      return false;
    }
    m.labRoute = route;
    m.labX = 0;
    if (route === 0) this.resetMirLab();
    this.applyLocationGeometry();
    this.magnet.x = this.scene.handX;
    this.magnet.y = this.scene.handY;
    this.audio.ui();
    this.ui.updateWalk();
    this.ui.toast(
      route === 0
        ? 'Верхний ход: летают летучие мыши и ходит рыцарь с мечом — тапай по ним!'
        : 'Нижний ход: подводный лабиринт, ходы закрыты белыми стенами — разбей их',
      2800
    );
    return true;
  }

  /** Нажатие по сцене замка: замок, завал, зеркало, ларец или падающий клад. */
  tapMir(x, y) {
    if (!this.isMir || !this.mir) return false;
    const m = this.mir;
    const s = this.scene;
    if (m.inscription) return false;
    if (m.lock.running) {
      this.cancelMirLock();
      return true;
    }
    // Замок на воротах посередине: пока ключа нет — табличка, с ключом — бегунок.
    if (!m.lockDone) {
      if (this.state !== 'aim') return false;
      const gx = this.mirGateX();
      const gy = s.waterY - 2;
      if (x >= gx - 66 && x <= gx + 66 && y >= gy - 168 && y <= gy + 8) {
        if (!m.gateKey) {
          this.showMirInscription('key');
          this.audio.ui();
          return true;
        }
        this.startMirLock();
        return true;
      }
      return false;
    }
    if (!m.active) return false;
    if (this.state !== 'aim') return false;
    if (m.room === 1 && m.labRoute === 0) {
      // Верхний ход: тап по мыши или по рыцарю убирает их.
      for (let i = m.bats.length - 1; i >= 0; i--) {
        const b = m.bats[i];
        if (Math.hypot(x - b.x, y - b.y) <= 36) {
          this.killMirBat(i);
          return true;
        }
      }
      if (m.knight && m.knight.alive) {
        const kx = this.mirKnightX();
        const feet = s.waterY - 84;
        if (x >= kx - 46 && x <= kx + 46 && y >= feet - 150 && y <= feet + 12) {
          this.hitMirKnight();
          return true;
        }
      }
    }
    if (m.room === 1 && m.labRoute === 1) {
      for (let i = 0; i < m.walls.length; i++) {
        const w = m.walls[i];
        if (w.broken) continue;
        const wx = this.mirWallX(w.frac);
        if (x >= wx - 46 && x <= wx + 46 && y >= s.waterY - 190 && y <= s.bedY + 10) {
          this.mirHitWall(i);
          return true;
        }
      }
    }
    if (m.room === 2) {
      // Мост ездит по воде: тап по нему — запрыгнуть или сойти.
      const br = this.mirBridgeRect();
      if (y >= s.waterY - 16 && y <= s.waterY + 86 && x >= br.x - 10 && x <= br.x + br.w + 10) {
        this.mirToggleBridge();
        return true;
      }
      const rects = this.mirMirrorRects();
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        if (x >= r.x - 12 && x <= r.x + r.w + 12 && y >= r.y - 12 && y <= r.y + r.h - 16) {
          if (!m.mirrors[i].broken) this.mirBreakMirror(i);
          return true;
        }
      }
    }
    if (m.room === 3) {
      // Ларец Радзивилла в нише стены: история и копейка за каждое нажатие.
      if (m.radziwill) {
        const nx = s.worldW * 0.2;
        const ny = s.waterY - 150;
        if (x >= nx - 62 && x <= nx + 62 && y >= ny - 62 && y <= ny + 66) {
          this.mirTapChest();
          return true;
        }
      }
      if (m.fall && !m.fall.caught) {
        const f = m.fall;
        if (Math.hypot(x - f.x, y - f.y) < 58) {
          this.catchMirFall(f);
          return true;
        }
      }
      // Мост в Спальне: тап — встать на него или сойти на берег.
      if (m.bridge3) {
        const br = this.mirBridge3Rect();
        if (y >= s.waterY - 16 && y <= s.waterY + 86 && x >= br.x - 30 && x <= br.x + br.w + 30) {
          this.mirToggleBridge3();
          return true;
        }
      }
    }
    return false;
  }

  /** Встать на мост в Спальне или сойти с него. */
  mirToggleBridge3() {
    const m = this.mir;
    if (!this.isMir || !m || m.room !== 3 || !m.bridge3 || this.state !== 'aim') return false;
    const b = m.bridge3;
    b.on = !b.on;
    b.pos = 0;
    this.cancelAim();
    this.applyLocationGeometry();
    this.magnet.x = this.scene.handX;
    this.magnet.y = this.scene.handY;
    this.ui.toast(b.on ? 'Ты на мосту: жми ◀ ▶, чтобы идти по нему' : 'Ты сошёл с моста на берег', 2200);
    this.audio.ui();
    this.ui.updateMir();
    return true;
  }

  /** Кнопка «ВЫХОД К ВОРОТАМ» из Зала 3: ворота, таймер стоит, колодцы доступны. */
  mirGoGates() {
    const m = this.mir;
    if (!this.isMir || !m || !m.active || m.room !== 3) return false;
    if (this.state !== 'aim' || m.inscription) return false;
    this.cancelAim();
    m.room = 0;
    m.fall = null;
    m.blades = [];
    m.bridge3 = { on: false, pos: 0 };
    if (m.playerX == null) m.playerX = this.scene.worldW * 0.36;
    this.river.setLocation(this.location);
    this.river.setSpecials(this.specialSpawns());
    this.river.reset();
    this.resumePlay();
    this.ui.toast('Ты вышел к воротам. Таймер остановлен: собирай клады из колодцев и выходи, когда готов', 3600);
    this.audio.ui();
    this.ui.updateMir();
    this.save();
    return true;
  }

  /** Колодец у стены замка под точкой падения магнита (или -1). */
  mirWellAt(x) {
    const m = this.mir;
    const s = this.scene;
    if (!m || !s) return -1;
    for (let i = 0; i < m.wells.length; i++) {
      const wx = s.shoreX + m.wells[i].frac * s.waterW;
      if (Math.abs(x - wx) <= 38) return i;
    }
    return -1;
  }

  /** Выложить клады на дно открытого колодца: их видно и можно достать магнитом. */
  spawnWellLoot(i) {
    const m = this.mir;
    const s = this.scene;
    const w = m && m.wells[i];
    if (!w || !s) return;
    const cx = s.shoreX + w.frac * s.waterW;
    const n = w.loot.length;
    w.loot.forEach((id, k) => {
      const uid = `w${i}-${k}`;
      if (w.taken.includes(uid)) return;
      if (this.river.items.some((it) => it.wellUid === uid && !it.taken)) return;
      const def = findDef(id);
      if (!def) return;
      const item = this.river.addSpecial(def, w.frac, uid, cx + (k - (n - 1) / 2) * 21, {
        well: i,
        wellUid: uid,
        wellPhase: i * 1.3 + k * 2.1,
        drift: true,
      });
      if (item) item.homeX = null;
    });
  }

  /** Первый удар по люку: крышка разбита, колодец открыт. */
  mirBreakLid(i, x) {
    const m = this.mir;
    const s = this.scene;
    const well = m && m.wells[i];
    if (!well || well.open) return;
    well.open = true;
    this.spawnWellLoot(i);
    this.addSplash(x, s.waterY, 0.75);
    this.addSparks(x, s.waterY - 12, 22, '#e0c48a');
    this.addText(x, s.waterY - 54, 'ЛЮК РАЗБИТ!', '#ffe2a8', 16, 1.7);
    this.audio.creak();
    this.haptic('light');
    this.shake = 0.35;
    this.ui.toast(
      'Крышка люка разбита! Брось магнит ещё раз прямо в колодец — на дне лежат клады',
      3200
    );
  }

  /** Магнит отскочил от люка или завала и вернулся в руку. */
  mirBounceBack(x) {
    const s = this.scene;
    this.state = 'mirBounce';
    this.bounceT = 0;
    this.bounceFrom = { x, y: s.waterY - 8 };
    this.magnet.visible = true;
    this.magnet.inWater = false;
    this.magnet.x = this.bounceFrom.x;
    this.magnet.y = this.bounceFrom.y;
    this.flight = null;
    this.addSplash(x, s.waterY, 0.45);
    this.ui.setPull('hidden');
    this.ui.setWeight(0, this.ropeCapacity, false);
  }

  /** Удар по завалу в лабиринте: первый ломает, второй разбирает и открывает клады. */
  mirHitWall(i) {
    const m = this.mir;
    const s = this.scene;
    const w = m && m.walls[i];
    if (!w || w.broken) return false;
    const wx = this.mirWallX(w.frac);
    w.hp = Math.max(0, w.hp - 1);
    this.addDust(wx, s.waterY + 12, 10);
    this.addSparks(wx, s.waterY - 40, w.hp === 0 ? 22 : 10, '#d8c8a0');
    this.addSplash(wx, s.waterY, 0.35);
    this.audio.clank(w.hp === 0 ? 2 : 1);
    this.haptic('light');
    this.shake = 0.3;
    if (w.hp > 0) {
      this.addText(wx, s.waterY - 96, 'ЗАВАЛ ТРЕЩИТ!', '#ffe2a8', 15, 1.4);
      this.ui.toast('Завал треснул: ударь ещё раз', 1400);
      return true;
    }
    w.broken = true;
    this.addText(wx, s.waterY - 96, 'ЗАВАЛ РАЗОБРАН!', '#8affa8', 16, 1.8);
    this.haptic('success');
    this.spawnWallLoot(i);
    if (w.loot.some((l) => l.id === 'item_knight_spur')) {
      this.ui.toast('Из-под завала видна рыцарская шпора — вытащи её магнитом!', 2600);
      this.audio.success();
    } else {
      this.ui.toast('Завал разобран: клад в воде — тащи магнитом!', 2200);
    }
    return true;
  }

  /** Выложить оставшиеся клады разобранного завала на дно рядом с ним. */
  spawnWallLoot(i) {
    const m = this.mir;
    const s = this.scene;
    const w = m && m.walls[i];
    if (!w || !s) return;
    const wx = this.mirWallX(w.frac);
    w.loot.forEach((l, k) => {
      if (w.taken.includes(l.uid)) return;
      if (this.river.items.some((it) => it.labUid === l.uid && !it.taken)) return;
      const def = findDef(l.id);
      if (!def) return;
      const x = wx + 30 + k * 30;
      const frac = (x - s.shoreX) / s.waterW;
      this.river.addSpecial(def, frac, l.uid, x, { lab: i, labUid: l.uid });
    });
  }

  /** Разбить зеркало: золото (и ларец) высыпается в воду. */
  mirBreakMirror(i) {
    const m = this.mir;
    const s = this.scene;
    const mir = m && m.mirrors[i];
    if (!mir || mir.broken) return false;
    mir.broken = true;
    const r = this.mirMirrorRects()[i];
    this.addSparks(r.cx, r.y + r.h * 0.45, 28, '#cfe8ff');
    this.addText(r.cx, r.y - 14, 'ЗЕРКАЛО РАЗБИТО!', '#bfe6ff', 15, 1.6);
    this.audio.clank(2);
    this.haptic('success');
    this.shake = 0.3;
    mir.loot.forEach((l, k) => {
      if (mir.taken.includes(l.uid)) return;
      if (this.river.items.some((it) => it.mirrorUid === l.uid && !it.taken)) return;
      const def = findDef(l.id);
      if (!def) return;
      const frac = mir.frac + (k - 0.5) * 0.03;
      const it = this.river.addSpecial(def, frac, l.uid, r.cx + (k - 0.5) * 26, {
        mirror: i,
        mirrorUid: l.uid,
      });
      if (it) this.river.dropItem(it, s.waterY - 14);
    });
    if (mir.good) {
      this.ui.toast('Из зеркала посыпалось золото и кованый ларец! Тащи магнитом', 2800);
    } else {
      this.ui.toast('Из зеркала высыпалось золото в воду — опусти магнит и собери', 2400);
    }
    return true;
  }

  /** Убить летучую мышь (тап или бросок магнита). */
  killMirBat(i) {
    const m = this.mir;
    if (!m || !m.bats || !m.bats[i]) return false;
    const b = m.bats.splice(i, 1)[0];
    this.addSparks(b.x, b.y, 12, '#cfe8ff');
    this.addText(b.x, b.y - 24, 'МЫШЬ ПРОЧЬ!', '#cfe8ff', 14, 1.3);
    this.audio.clank(1);
    this.haptic('success');
    return true;
  }

  /** Победить рыцаря на верхнем ходу (тап или бросок магнита). */
  hitMirKnight() {
    const m = this.mir;
    if (!m || !m.knight || !m.knight.alive) return false;
    m.knight.alive = false;
    const kx = this.mirKnightX();
    const s = this.scene;
    const y = s.waterY - 84;
    this.addSparks(kx, y - 70, 26, '#ffe2a8');
    this.addText(kx, y - 130, 'РЫЦАРЬ ПОВЕРЖЕН!', '#ffe2a8', 16, 1.8);
    this.shake = 0.35;
    this.audio.clank(2);
    this.haptic('success');
    this.ui.toast('Рыцарь рассыпался: путь по верхнему ходу свободен', 2200);
    return true;
  }

  /** Уронить меч или нож сверху в Спальне (после открытия ларца). */
  spawnMirBlade() {
    const m = this.mir;
    const s = this.scene;
    if (!m || !s) return;
    const sword = Math.random() < 0.45;
    const x = s.shoreX + s.waterW * (0.06 + Math.random() * 0.66);
    m.blades.push({
      x,
      y: s.waterY - 340 + Math.random() * 40,
      vy: sword ? 280 + Math.random() * 80 : 340 + Math.random() * 90,
      kind: sword ? 'sword' : 'knife',
      rot: (Math.random() - 0.5) * 0.5,
      spin: (Math.random() - 0.5) * 2.2,
      t: 0,
      hit: false,
    });
  }

  /** Падающие мечи и ножи: бьют по здоровью, если не увернуться. */
  updateMirBlades(dt) {
    const m = this.mir;
    const s = this.scene;
    if (!m || !s) return;
    if (m.radziwill) {
      m.bladeTimer -= dt;
      if (m.bladeTimer <= 0 && m.blades.length < 4) {
        this.spawnMirBlade();
        m.bladeTimer = 0.7 + Math.random() * 0.6;
      }
    }
    const px = s.playerX;
    const feet = s.feetY;
    for (let i = m.blades.length - 1; i >= 0; i--) {
      const b = m.blades[i];
      b.t += dt;
      b.y += b.vy * dt;
      b.rot += b.spin * dt;
      if (!b.hit && Math.abs(b.x - px) < 26 && b.y >= feet - 112 && b.y <= feet + 6) {
        b.hit = true;
        this.mirHurt(b.kind === 'sword' ? 12 : 8, b.kind === 'sword' ? 'Меч упал' : 'Нож упал', b.x, feet - 96);
      }
      if (b.y >= s.waterY + 8) {
        this.addSplash(b.x, s.waterY, 0.4);
        if (!b.hit) this.audio.plop();
        m.blades.splice(i, 1);
      }
    }
  }

  /** Верхний ход Оружейной: летучие мыши кусают, рыцарь бьёт мечом. */
  updateMirUpper(dt) {
    const m = this.mir;
    const s = this.scene;
    if (!m || !s) return;
    const px = s.playerX;
    const feet = s.waterY - 84;
    const cx = px;
    const cy = feet - 58;
    const W = s.worldW;
    const k = m.knight;
    if (k && k.alive) {
      k.frac += k.dir * dt * 0.05;
      if (k.frac >= 0.94) {
        k.frac = 0.94;
        k.dir = -1;
      } else if (k.frac <= 0.06) {
        k.frac = 0.06;
        k.dir = 1;
      }
      k.swing += dt * 5;
      k.cooldown = Math.max(0, k.cooldown - dt);
      const kx = this.mirKnightX();
      if (k.cooldown <= 0 && Math.abs(kx - px) < 58 && this.state === 'aim') {
        k.cooldown = 2.4;
        k.dir = kx > px ? -1 : 1;
        this.mirHurt(10, 'Рыцарь ударил мечом', kx, feet - 140);
      }
    }
    if (m.bats.length < 3) {
      m.batTimer -= dt;
      if (m.batTimer <= 0) {
        m.batTimer = 2.2 + Math.random() * 1.6;
        const side = Math.random() < 0.5 ? -1 : 1;
        const x = clamp(px + side * (240 + Math.random() * 140), 40, W - 40);
        m.bats.push({
          x,
          y: s.waterY - 168 + Math.random() * 46,
          phase: Math.random() * 6,
          cooldown: 0.4,
          t: 0,
        });
      }
    }
    for (let i = m.bats.length - 1; i >= 0; i--) {
      const b = m.bats[i];
      b.t += dt;
      b.cooldown = Math.max(0, b.cooldown - dt);
      const dx = cx - b.x;
      const dy = cy - b.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d > 30) {
        b.x += (dx / d) * 96 * dt;
        b.y += (dy / d) * 96 * dt + Math.sin(b.t * 7 + b.phase) * 26 * dt;
      }
      if (d < 34 && b.cooldown <= 0 && this.state === 'aim') {
        b.cooldown = 2.6;
        b.x += (b.x >= cx ? 1 : -1) * 26;
        b.y -= 26;
        this.mirHurt(6, 'Летучая мышь укусила', b.x, b.y - 24);
      }
    }
  }

  /** Нажатие на Ларец Радзивилла: без таблички, каждая монетка сразу на счёт. */
  mirTapChest() {
    const m = this.mir;
    const s = this.scene;
    if (!this.isMir || !m || !m.active || m.room !== 3 || !m.radziwill) return false;
    this.coins += 1;
    const nx = s.worldW * 0.2;
    const ny = s.waterY - 150;
    this.addFx({
      type: 'coin',
      x: nx + 12,
      y: ny - 26,
      vx: 120 + Math.random() * 90,
      vy: -260 - Math.random() * 60,
      size: 7,
      life: 1.3,
      grav: 760,
    });
    this.addText(nx, ny - 80, '+1 КОПЕЙКА', '#ffd257', 15, 1.4);
    this.addSparks(nx, ny - 14, 12, '#ffd257');
    this.audio.buy();
    this.haptic('light');
    this.save();
    this.ui.updateMoney(this.coins);
    if (this.ui) this.ui.updateMir();
    return true;
  }

  /** Чёрная дама летает по Спальне и бросает очередной клад. */
  spawnMirFall() {
    const m = this.mir;
    const s = this.scene;
    if (!m || !s) return;
    const ids = ['item_silver_horseshoe', 'item_old_key', 'item_old_coin'];
    const id = ids[Math.min(m.ladyCatches, ids.length - 1)];
    const def = findDef(id);
    const g = this.mirGhostPos();
    const x0 = g.x + (Math.random() - 0.5) * 18;
    const y0 = g.y + 26;
    m.fall = {
      id,
      def,
      x: x0,
      x0,
      vx: (Math.random() - 0.5) * 60,
      y: y0,
      y0,
      t: 0,
      dur: 1.55 + Math.random() * 0.35,
      caught: false,
    };
    m.ghostThrowT = 0.55;
    this.addText(g.x, g.y - 44, 'ЧЁРНАЯ ДАМА БРОСАЕТ!', '#cfe8ff', 14, 1.5);
    this.audio.plop();
  }

  /** Поймать падающий предмет Чёрной дамы. */
  catchMirFall(f) {
    const m = this.mir;
    if (!m || !m.active || !f || f.caught) return false;
    f.caught = true;
    const def = f.def || findDef(f.id);
    this.warehouse.set(def.id, (this.warehouse.get(def.id) || 0) + 1);
    m.lootIds.push(def.id);
    m.ladyCatches += 1;
    m.fall = null;
    m.ladyTimer = 5 + Math.random() * 2;
    this.addSparks(f.x, f.y, 14, '#ffe2a8');
    this.addText(f.x, f.y - 26, 'ПОЙМАНО!', '#8affa8', 16, 1.6);
    this.audio.buy();
    this.haptic('success');
    if (m.ladyCatches >= 3) {
      m.lady = true;
      m.radziwill = true;
      this.warehouse.set('treasure_radziwill', (this.warehouse.get('treasure_radziwill') || 0) + 1);
      m.lootIds.push('treasure_radziwill');
      this.addText(f.x, f.y - 52, 'ЛАРЕЦ РАДЗИВИЛЛА!', '#ffd257', 18, 2.2);
      this.ui.toast('Чёрная дама довольна: Ларец Радзивилла открыт! Тапни по нему — выпрыгнет монетка', 3400);
      // Надпись о замке с важной цифрой показывается один раз — при открытии ларца.
      this.showMirInscription('chest');
      this.audio.success();
    } else {
      const names = ['серебряная подкова', 'старинный ключ', 'червонец'];
      this.ui.toast(`Поймано: ${names[m.ladyCatches - 1] || def.name} (${m.ladyCatches}/3)`, 2200);
    }
    this.save();
    return true;
  }

  /** Закрыть надпись о Ларце Радзивилла и вернуть время в игру. */
  closeMirInscription() {
    const m = this.mir;
    if (!m || !m.inscription) return;
    m.inscription = false;
    if (this.ui) this.ui.updateMir();
    this.save();
  }

  /** Игрок нажал «ВЫЙТИ ИЗ ЗАМКА» у ворот. */
  mirExit() {
    const m = this.mir;
    if (!this.isMir || !m || !m.active || m.room !== 0) return false;
    if (this.state !== 'aim' || m.inscription) return false;
    this.endMirRound('exit');
    return true;
  }

  /** Короткая сводка заброса в замке и сразу новый прицел, без экрана итога. */
  mirAfterCast(haul, price, note) {
    const m = this.mir;
    const loot = haul || [];
    if (m) {
      m.casts += 1;
      for (const it of loot) {
        if (it.def && it.def.price > 0) m.lootIds.push(it.def.id);
      }
    }
    const gain = Math.round(price);
    let msg;
    if (gain > 0) {
      msg = `На склад: ${gain.toLocaleString('ru-RU')} 🪙`;
    } else if (loot.length) {
      msg = 'Находка без цены';
    } else {
      msg = 'Пусто — магнит вернулся без добычи';
    }
    this.ui.toast(msg, 2400);
    if (this.scene && gain > 0) {
      this.addText(this.scene.handX, this.scene.handY - 44, `+${gain.toLocaleString('ru-RU')}`, '#ffd257', 18, 1.8);
    }
    this.haul = [];
    this.attachedWeight = 0;
    this.resumePlay();
    if (loot.length) {
      this.audio.success();
      this.haptic('success');
    } else {
      this.audio.fail();
    }
  }

  /** Конец захода в замок: выход или время вышло (платный выход). */
  endMirRound(reason = 'exit') {
    const m = this.mir;
    if (!m || !m.active) return;
    m.active = false;
    m.inscription = false;
    m.fall = null;
    m.lock.running = false;
    this.cancelAim();
    this.river.releaseItems();
    this.haul = [];
    this.attachedWeight = 0;
    this.magnet.visible = false;
    this.ropeBroken = false;
    this.shake = 0;
    this.tension = 0;
    this.state = 'result';
    this.walkDir = 0;

    let paid = 0;
    let takenName = '';
    let takenValue = 0;
    if (reason === 'timeout') {
      const pay = Math.min(200, this.coins);
      this.coins -= pay;
      paid = pay;
      if (pay < 200) {
        // Монет не хватило — забираем самую дорогую находку этого захода.
        const uniq = [...new Set(m.lootIds)].sort(
          (a, b) => (findDef(b).price || 0) - (findDef(a).price || 0)
        );
        for (const id of uniq) {
          const def = findDef(id);
          if (def.id !== id) continue;
          const have = this.warehouse.get(id) || 0;
          if (have <= 0) continue;
          if (have <= 1) this.warehouse.delete(id);
          else this.warehouse.set(id, have - 1);
          takenName = def.name;
          takenValue = this.warehouseUnitPrice(def);
          break;
        }
      }
    }

    const lootDefs = [];
    for (const id of m.lootIds) {
      const def = findDef(id);
      if (def && def.id === id) lootDefs.push({ def });
    }
    const value = lootDefs.reduce((sum, it) => sum + this.warehouseUnitPrice(it.def), 0);
    const weight = lootDefs.reduce((sum, it) => sum + it.def.weight, 0);

    const summary = {
      timeout: reason === 'timeout',
      paid,
      takenName,
      takenValue,
      timeLeft: Math.max(0, Math.round(m.timeLeft)),
      casts: m.casts,
      spur: m.spur,
      mirrorFound: m.mirrorFound,
      lady: m.lady,
      ladyCatches: m.ladyCatches,
      radziwill: m.radziwill,
    };

    const stat = this.locationStats.mir || { best: 0, casts: 0 };
    stat.casts = (stat.casts || 0) + (m.casts || 0);
    this.locationStats.mir = stat;

    this.save();
    this.mir = this.makeMirState();
    this.ui.updateMoney(this.coins);
    this.ui.setPull('hidden');
    this.ui.setWeight(0, this.ropeCapacity, false);
    this.ui.showResult({
      success: true,
      empty: false,
      loot: lootDefs,
      weight,
      price: value,
      reason: '',
      magnet: this.player.magnet,
      rope: this.player.rope,
      lostCost: 0,
      location: this.location,
      coins: this.coins,
      note: '',
      mirRound: summary,
    });
    if (reason === 'timeout') {
      this.audio.fail();
      this.haptic('error');
    } else {
      this.audio.success();
      this.haptic('success');
    }
  }

  updateMir(dt) {
    if (this.ui) this.ui.updateMir();
    if (!this.isMir || !this.mir) return;
    const m = this.mir;
    const s = this.scene;

    // Мини-игра замка: бегунок ходит по шкале.
    if (m.lock.running) {
      const l = m.lock;
      l.flashT = Math.max(0, l.flashT - dt);
      l.failT = Math.max(0, l.failT - dt);
      if (this.state === 'mirLock' && l.failT <= 0) {
        l.pos += l.dir * l.speed * dt;
        if (l.pos >= 1) {
          l.pos = 1;
          l.dir = -1;
        } else if (l.pos <= 0) {
          l.pos = 0;
          l.dir = 1;
        }
      }
      return;
    }
    if (!m.active) return;

    // Табличка замка открыта — время в замке стоит.
    if (m.inscription) return;

    const playing =
      this.state === 'aim' ||
      this.state === 'flying' ||
      this.state === 'sinking' ||
      this.state === 'bottom' ||
      this.state === 'retrieving' ||
      this.state === 'straining' ||
      this.state === 'snagged' ||
      this.state === 'broken' ||
      this.state === 'mirBounce';
    if (!playing) return;

    // У ворот замка таймер не идёт: после выхода из Зала 3 можно спокойно
    // собирать клады из колодцев.
    if (m.room !== 0) {
      m.timeLeft = Math.max(0, m.timeLeft - dt);
      if (m.timeLeft <= 0) {
        this.endMirRound('timeout');
        return;
      }
    }

    // Оружейная, верхний ход: летучие мыши и рыцарь.
    if (m.room === 1 && m.labRoute === 0) this.updateMirUpper(dt);

    // Зеркальный зал: мост ездит по воде туда-сюда.
    if (m.room === 2 && m.bridge) {
      const b = m.bridge;
      b.t += b.dir * dt * 0.11;
      if (b.t >= 1) {
        b.t = 1;
        b.dir = -1;
      } else if (b.t <= 0) {
        b.t = 0;
        b.dir = 1;
      }
      if (b.on && this.state === 'aim') {
        this.applyLocationGeometry();
        this.magnet.x = s.handX;
        this.magnet.y = s.handY;
      }
    }

    // Спальня: Чёрная дама летает по залу и бросает подкову, ключ и монету.
    if (m.room === 3) {
      this.updateMirBlades(dt);
      m.ghostT += dt;
      if (m.ghostThrowT > 0) m.ghostThrowT = Math.max(0, m.ghostThrowT - dt);
      if (m.fall) {
        const f = m.fall;
        f.t += dt;
        const k = clamp(f.t / f.dur, 0, 1);
        f.x = f.x0 + f.vx * k;
        f.y = lerp(f.y0, s.waterY - 6, k);
        if (f.t >= f.dur) {
          m.fall = null;
          m.ladyTimer = 4 + Math.random() * 2;
          this.addSplash(f.x, s.waterY, 0.4);
          if (m.ladyCatches < 3) {
            this.ui.toast('Не успел: клад упал в воду. Чёрная дама бросит снова', 1800);
          }
          this.audio.plop();
        }
      } else if (m.ladyCatches < 3) {
        m.ladyTimer -= dt;
        if (m.ladyTimer <= 0) this.spawnMirFall();
      }
    } else if (m.fall) {
      m.fall = null;
    }
  }

  /** Течение под открытыми колодцами: клады плавают по кругу у дна. */
  updateMirCurrent() {
    if (!this.isMir || !this.mir || !this.river) return;
    const m = this.mir;
    const s = this.scene;
    if (!s || m.room !== 0) return;
    for (const it of this.river.items) {
      if (it.well == null || it.taken || it.attached || it.wasAttached) continue;
      const w = m.wells[it.well];
      if (!w || !w.open) continue;
      const cx = s.shoreX + w.frac * s.waterW;
      const x = cx + Math.sin(this.time * 1.7 + (it.wellPhase || 0)) * 24;
      const y = s.bedY - it.radius - 4 + Math.sin(this.time * 2.3 + (it.wellPhase || 0)) * 3;
      this.river.moveItemTo(it, x, y);
    }
  }

  /** Очки за удачный заброс и серия ценных находок. */
  zanzibarOnCast(haul, price, weight) {
    const z = this.zanzibar;
    if (!this.isZanzibar || !z || !z.active) return;
    z.score += Math.round(price);
    z.weight += weight;
    const valuable = (haul || []).some(
      (it) => it.def && (it.def.treasure || (it.def.price || 0) >= 700)
    );
    if (valuable) {
      z.streak += 1;
      z.bestStreak = Math.max(z.bestStreak, z.streak);
      if (z.streak >= 3) {
        z.streak = 0;
        z.feverT = 15;
        z.autoPullT = 0;
        this.ui.toast('🔥 ЛИХОРАДКА! Магнит раскалён на 15 секунд', 2600);
        this.addText(this.scene.handX, this.scene.handY - 30, 'ЛИХОРАДКА!', '#ff7a3a', 19, 2);
        this.audio.buy();
        this.haptic('success');
      } else {
        this.addText(this.scene.handX, this.scene.handY - 26, `ЦЕННОЕ ${z.streak}/3`, '#ffd257', 15, 1.6);
      }
    } else {
      z.streak = 0;
    }
  }

  /** Неудачный заброс рвёт серию ценных находок. */
  zanzibarBreakStreak() {
    const z = this.zanzibar;
    if (z && z.active) z.streak = 0;
  }

  updateZanzibar(dt) {
    if (this.ui) this.ui.updateZanzibar();
    if (!this.isZanzibar || !this.zanzibar || !this.zanzibar.active) return;
    const z = this.zanzibar;
    const playing =
      this.state === 'aim' ||
      this.state === 'flying' ||
      this.state === 'sinking' ||
      this.state === 'bottom' ||
      this.state === 'retrieving' ||
      this.state === 'straining' ||
      this.state === 'snagged' ||
      this.state === 'broken' ||
      this.state === 'ice' ||
      this.state === 'zgrabbed' ||
      this.state === 'zunder';
    if (!playing) return;

    z.elapsed += dt;
    z.timeLeft = Math.max(0, z.timeLeft - dt);
    z.tide = clamp(1 - z.timeLeft / 300, 0, 1);

    // Прилив поднимает воду и сносит магнит в сторону.
    const s = this.scene;
    if (s && z.baseWaterY != null) s.waterY = z.baseWaterY - z.tide * 62;
    if (z.under) this.updateZanzibarUnder(dt);
    const drift = (5 + z.tide * 40) * dt;
    const minX = s ? s.shoreX + 24 : 0;
    const maxX = s ? s.worldW - 28 : 0;
    if (this.state === 'sinking') this.sinkX = clamp(this.sinkX + drift, minX, maxX);
    else if (this.state === 'bottom') this.landX = clamp(this.landX + drift, minX, maxX);
    else if (this.state === 'straining' || this.state === 'snagged') {
      this.strainX = clamp(this.strainX + drift, minX, maxX);
    } else if (this.state === 'retrieving') {
      this.retrieveFrom.x = clamp(this.retrieveFrom.x + drift, minX, maxX);
    }

    // «Лихорадка»: таймер и мгновенное вытягивание груза.
    if (z.feverT > 0) z.feverT = Math.max(0, z.feverT - dt);
    if (this.state === 'bottom' && z.autoPullT > 0) {
      z.autoPullT -= dt;
      if (z.autoPullT <= 0) this.pullRope();
    }

    // Осьминог утащил героя: 15 секунд под водой, монеты исчезают.
    if (z.grab) {
      this.updateZanzibarGrab(dt);
      if (z.timeLeft <= 0) this.endZanzibarRound();
      return;
    }

    // Крабы: выбегают на берег и грызут верёвку у ног.
    if (!z.crab) {
      z.crabTimer -= dt;
      if (z.crabTimer <= 0 && z.timeLeft > 5) {
        z.crabTimer = 19 + Math.random() * 7;
        const rawPx = s ? s.playerX : 60;
        const px = s ? Math.min(rawPx, s.shoreX - 30) : rawPx;
        const by = s ? s.bankY : 396;
        z.crab = {
          x: px + 46 + Math.random() * 14,
          x0: px + 96 + Math.random() * 18,
          x1: px + 40 + Math.random() * 14,
          y: by + 16,
          t: 0,
          life: 4.3,
          state: 'run',
          dir: 1,
        };
        this.addText(z.crab.x, z.crab.y - 34, 'КРАБ!', '#ffb545', 14, 1.4);
      }
    } else {
      const c = z.crab;
      c.t += dt;
      if (c.state === 'flee') {
        c.x += c.dir * 150 * dt;
        if (c.t >= c.life) z.crab = null;
      } else {
        const k = clamp(c.t / 0.55, 0, 1);
        c.x = lerp(c.x0, c.x1, 1 - (1 - k) * (1 - k));
        if (c.t >= c.life) {
          z.crab = null;
          this.crabBite();
        }
      }
    }

    // Пиратские лодки: плывут к берегу. Не попал магнитом — пираты высаживаются
    // на мост и грабят героя на 1000 монет, потом уходят.
    for (let i = z.pirates.length - 1; i >= 0; i--) {
      const p = z.pirates[i];
      p.t += dt;
      if (p.hit) {
        p.boomT -= dt;
        if (p.boomT <= 0) z.pirates.splice(i, 1);
        continue;
      }
      const shoreStop = (s ? s.shoreX : 140) + 40;
      const rightEdge = (s ? s.worldW : 1200) + 100;
      if (p.raiding) {
        p.raidT -= dt;
        if (!p.raided && p.raidT <= 0) {
          p.raided = true;
          p.raidT = 1.3;
          this.zanzibarPiratesRaid(p);
        } else if (p.raided && p.raidT <= 0) {
          p.raiding = false;
          p.fleeing = true;
          p.dir = 1;
          p.speed = 200;
        }
      } else if (p.fleeing) {
        p.x += p.speed * dt;
        if (p.x > rightEdge) z.pirates.splice(i, 1);
      } else {
        p.x -= p.speed * dt;
        if (p.x <= shoreStop) {
          p.x = shoreStop;
          p.raiding = true;
          p.raidT = 1.5;
          if (s) this.addText(shoreStop, s.waterY - 74, 'ПИРАТЫ ПРИЧАЛИЛИ!', '#ffb07a', 16, 1.8);
          this.ui.toast('Пираты причалили! Успей попасть магнитом, иначе ограбят на 1000 монет!', 2800);
          this.audio.fail();
          this.haptic('error');
        }
      }
    }

    // Морские встречи: по одной за раз, строго по очереди.
    if (z.enc) this.updateZanzibarEncounter(dt);
    else {
      z.encGap -= dt;
      if (z.encGap <= 0 && z.timeLeft > 14) this.spawnZanzibarEncounter();
    }

    // Сундук мертвеца: таймер отката и закрытие за 65 секунд до конца раунда.
    if (z.chest) {
      if (z.chest.cool > 0) z.chest.cool = Math.max(0, z.chest.cool - dt);
      if (!z.chest.closed && z.timeLeft <= 65) this.closeZanzibarChest();
    }

    // Шторм последней минуты: молнии бьют в воду.
    if (!z.storm && z.timeLeft <= 65) this.startZanzibarStorm();
    if (z.storm) this.updateZanzibarStorm(dt);

    // Попадание магнитом по зверям и пиратским лодкам.
    this.zanzibarMagnetChecks();

    if (z.timeLeft <= 0) this.endZanzibarRound();
  }

  /** Осьминог утащил героя: тикает таймер 15 секунд и тают монеты. */
  updateZanzibarGrab(dt) {
    const z = this.zanzibar;
    const g = z.grab;
    if (!g) return;
    g.t -= dt;
    if (g.rate > 0) {
      g.acc += g.rate * dt;
      const whole = Math.floor(g.acc);
      if (whole >= 1) {
        g.acc -= whole;
        const lost = Math.min(this.coins, whole);
        this.coins -= lost;
        g.lost += lost;
        if (lost > 0) {
          this.ui.updateMoney(this.coins);
          z.score = Math.max(0, z.score - lost);
        }
      }
    }
    g.bubbleT = (g.bubbleT || 0) - dt;
    const s = this.scene;
    if (g.bubbleT <= 0 && s) {
      g.bubbleT = 0.45;
      this.addBubble(s.playerX + (Math.random() - 0.5) * 44, s.bankY - 16 - Math.random() * 24);
    }
    if (g.t <= 0) {
      z.grab = null;
      this.state = 'aim';
      this.ui.toast(`Осьминог отпустил тебя! Пропало монет: −${g.lost}`, 2800);
      this.audio.fail();
      if (this.ui) this.ui.updateWalk();
    }
  }

  /** Осьминог дотянулся до героя и утаскивает его под воду. */
  zanzibarGrabPlayer() {
    const z = this.zanzibar;
    const s = this.scene;
    if (!z || !z.active || z.grab) return;
    this.zanzibarBreakStreak();
    this.cancelAim();
    if (this.state !== 'aim') {
      if (this.river) this.river.releaseItems();
      this.haul = [];
      this.attachedWeight = 0;
      this.magnet.visible = false;
      this.magnet.inWater = false;
      this.ui.setPull('hidden');
      this.ui.setWeight(0, this.ropeCapacity, false);
    }
    this.walkDir = 0;
    this.state = 'zgrabbed';
    const rate = Math.max(1, Math.round(this.coins * 0.02));
    z.grab = { t: 15, total: 15, rate, acc: 0, lost: 0, bubbleT: 0 };
    this.shake = 0.5;
    if (s) {
      this.addText(s.playerX, s.bankY - 92, 'ОСЬМИНОГ СХВАТИЛ!', '#ff7a63', 19, 2.2);
      this.addSplash(s.playerX, s.waterY, 1.2);
    }
    this.ui.toast('Осьминог утащил тебя под воду на 15 секунд — монеты исчезают!', 3200);
    this.audio.fail();
    this.haptic('error');
    if (this.ui) this.ui.updateWalk();
  }

  /** Герой ушёл за край моста и упал в море: погружается на дно. */
  zanzibarFallIntoSea() {
    const z = this.zanzibar;
    const s = this.scene;
    if (!z || !z.active || z.under || !s) return;
    this.zanzibarBreakStreak();
    this.cancelAim();
    if (this.state !== 'aim') {
      if (this.river) this.river.releaseItems();
      this.haul = [];
      this.attachedWeight = 0;
      this.magnet.visible = false;
      this.magnet.inWater = false;
      this.ui.setPull('hidden');
      this.ui.setWeight(0, this.ropeCapacity, false);
    }
    this.walkDir = 0;
    this.state = 'zunder';
    const chest = this.zanzibarChestPos();
    const fromX = s.playerX;
    const toX = chest
      ? clamp(chest.x - 150, s.shoreX + 70, s.worldW - 90)
      : s.shoreX + 180;
    z.under = { t: 0, dur: 1.15, k: 0, x: fromX, fromX, toX, bubbleT: 0, dir: 1 };
    this.magnet.visible = false;
    this.addSplash(fromX, s.waterY, 1.2);
    this.addText(fromX, s.waterY - 48, 'БУЛТЫХ!', '#bfeaff', 18, 1.8);
    this.ui.toast('Ты упал с моста в море! Осьминог и пираты не достанут — жми ВЫНЫРНУТЬ', 3200);
    this.audio.plop();
    this.haptic('light');
    if (this.ui) this.ui.updateWalk();
  }

  /** Анимация погружения: герой опускается на дно к сундуку. */
  updateZanzibarUnder(dt) {
    const z = this.zanzibar;
    const s = this.scene;
    const u = z && z.under;
    if (!u || !s) return;
    u.t = Math.min(1, u.t + dt / u.dur);
    u.k = u.t;
    const ease = u.t * u.t * (3 - 2 * u.t);
    if (u.t < 1) {
      u.x = lerp(u.fromX, u.toX, ease);
    } else if (this.walkDir) {
      // Под водой можно плыть влево и вправо: только осмотреться.
      u.x = clamp(u.x + this.walkDir * 160 * dt, s.shoreX + 60, s.worldW - 60);
      u.dir = this.walkDir < 0 ? -1 : 1;
    }
    this.applyLocationGeometry();
    u.bubbleT -= dt;
    if (u.bubbleT <= 0) {
      u.bubbleT = 0.16;
      const sy = lerp(s.bankY - 10, s.bedY - 16, ease);
      this.addBubble(u.x + (Math.random() - 0.5) * 36, sy - 24 - Math.random() * 24);
      if (Math.random() < 0.3) this.audio.bubbles();
    }
  }

  /** Вынырнуть из-под воды обратно на мост. */
  zanzibarSurface() {
    const z = this.zanzibar;
    const s = this.scene;
    if (!z || !z.under || !s) return;
    z.under = null;
    z.playerX = clamp(s.shoreX + 262, 20, s.shoreX + 280);
    this.walkDir = 0;
    this.state = 'aim';
    this.applyLocationGeometry();
    this.magnet.visible = true;
    this.magnet.inWater = false;
    this.magnet.x = s.handX;
    this.magnet.y = s.handY;
    this.addSplash(s.playerX, s.waterY, 0.7);
    this.addText(s.playerX, s.bankY - 60, 'ВЫНЫРНУЛ!', '#bfeaff', 17, 1.8);
    this.ui.toast('Ты вынырнул и снова на мосту', 2000);
    this.audio.plop();
    if (this.ui) {
      this.ui.updateWalk();
      this.ui.updateSail();
    }
  }

  /** Сбросить улов в воду (акула, скат). */
  zanzibarDropHaul(msg, toast) {
    const z = this.zanzibar;
    const s = this.scene;
    if (z) this.zanzibarBreakStreak();
    if (this.river) this.river.releaseItems();
    this.haul = [];
    this.attachedWeight = 0;
    if (z) z.autoPullT = 0;
    this.ui.setWeight(0, this.ropeCapacity, true);
    if (s) {
      const mx = this.magnet.x || s.shoreX + 80;
      this.addText(mx, s.waterY - 34, msg || 'УЛОВ СБРОШЕН!', '#ff7a63', 16, 2);
      this.addSplash(mx, s.waterY, 0.6);
    }
    if (toast) this.ui.toast(toast, 2600);
    this.audio.fail();
    this.haptic('error');
  }

  /** Очередная морская встреча: дельфин, скат, осьминог, кит, акула или пираты. */
  spawnZanzibarEncounter() {
    const z = this.zanzibar;
    const s = this.scene;
    if (!z || !s) return;
    if (!z.encBag || !z.encBag.length) {
      z.encBag = ['dolphin', 'ray', 'octopus', 'whale', 'pirates', 'shark'];
    }
    const kind = z.encBag.shift();
    const wl = s.waterY;
    if (kind === 'dolphin') {
      const x = s.shoreX + s.waterW * (0.42 + Math.random() * 0.25);
      z.enc = {
        kind,
        t: 0,
        dur: 9,
        x,
        dir: Math.random() < 0.5 ? 1 : -1,
        speed: 44,
        pats: 0,
        angry: false,
        leaving: false,
        leaveT: 0,
        phase: Math.random() * 6,
      };
      this.ui.toast('Дельфин! Погладь его — нажми 3 раза', 2400);
      this.addText(x, wl - 64, 'ДЕЛЬФИН', '#8fe3ff', 15, 1.6);
    } else if (kind === 'ray') {
      const x = s.shoreX + s.waterW * (0.35 + Math.random() * 0.3);
      z.enc = {
        kind,
        t: 0,
        dur: 10,
        x,
        dir: Math.random() < 0.5 ? 1 : -1,
        speed: 82,
        zapped: false,
        fleeing: false,
        leaving: false,
        leaveT: 0,
      };
      this.ui.toast('Скат в воде! Не подпускай к нему магнит или попади по скату', 2600);
      this.addText(x, wl + 20, 'СКАТ', '#a8e8ff', 14, 1.4);
    } else if (kind === 'octopus') {
      const x = s.shoreX + 34;
      z.enc = { kind, t: 0, dur: 4.2, x, y: wl };
      this.ui.toast('Осьминог вылезает из воды! Отойди влево как можно дальше ◀', 3000);
      this.addText(x - 20, wl - 70, 'ОСЬМИНОГ!', '#ff8a6a', 17, 1.8);
    } else if (kind === 'whale') {
      const x = s.shoreX + s.waterW * (0.5 + Math.random() * 0.2);
      z.enc = {
        kind,
        t: 0,
        dur: 9,
        x,
        dir: -1,
        speed: 32,
        fleeing: false,
        leaveT: 0,
        knocked: false,
        spouting: false,
      };
      this.ui.toast('Кит! Фонтан сбивает магнит — попади в кита', 2600);
      this.addText(x, wl - 80, 'КИТ', '#9fc8ff', 16, 1.6);
    } else if (kind === 'shark') {
      const x = s.shoreX + s.waterW * (0.6 + Math.random() * 0.2);
      z.enc = {
        kind,
        t: 0,
        dur: 10,
        x,
        dir: -1,
        speed: 105,
        bit: false,
        fleeing: false,
        leaving: false,
        leaveT: 0,
      };
      this.ui.toast('Акула в воде! Попади в неё магнитом', 2400);
      this.addText(x, wl - 52, 'АКУЛА', '#d8dde6', 15, 1.5);
    } else if (kind === 'pirates') {
      z.pirateSpawns += 1;
      z.pirates.push({
        x: s.worldW + 70,
        dir: -1,
        speed: 100,
        t: 0,
        boomT: 0,
        loot: 0,
        hit: false,
        raiding: false,
        raided: false,
        raidT: 0,
        fleeing: false,
      });
      z.enc = { kind: 'pirates', t: 0, dur: 30 };
      this.ui.toast('Пиратская лодка! Попади магнитом, иначе пираты высадятся и ограбят на 1000 монет', 3000);
    }
  }

  endZanzibarEncounter(gap = null) {
    const z = this.zanzibar;
    if (!z) return;
    z.enc = null;
    z.encGap = gap == null ? 4.5 + Math.random() * 3 : gap;
  }

  updateZanzibarEncounter(dt) {
    const z = this.zanzibar;
    const s = this.scene;
    const e = z.enc;
    if (!e || !s) return;
    const wl = s.waterY;
    e.t += dt;
    const minC = s.shoreX + 80;
    const maxC = s.worldW - 80;
    const midX = s.shoreX + s.waterW * 0.5;

    if (e.kind === 'dolphin') {
      if (e.leaving) {
        e.leaveT += dt;
        e.x += e.dir * 190 * dt;
        if (e.leaveT >= 1.4) this.endZanzibarEncounter();
      } else {
        e.x += e.dir * e.speed * dt;
        if (e.x < minC + 20) {
          e.x = minC + 20;
          e.dir = 1;
        } else if (e.x > maxC - 20) {
          e.x = maxC - 20;
          e.dir = -1;
        }
        if (e.t >= e.dur) {
          e.leaving = true;
          e.leaveT = 0;
          e.dir = e.x < midX ? -1 : 1;
        }
      }
      return;
    }

    if (e.kind === 'ray' || e.kind === 'shark') {
      if (e.fleeing || e.leaving) {
        e.leaveT += dt;
        e.x += e.dir * 240 * dt;
        if (e.leaveT >= 1.1) this.endZanzibarEncounter();
      } else {
        e.x += e.dir * e.speed * dt;
        if (e.x < minC) {
          e.x = minC;
          e.dir = 1;
        } else if (e.x > maxC) {
          e.x = maxC;
          e.dir = -1;
        }
        if (e.t >= e.dur) {
          e.fleeing = true;
          e.leaving = true;
          e.leaveT = 0;
          e.dir = e.x < midX ? -1 : 1;
        }
      }
      return;
    }

    if (e.kind === 'octopus') {
      if (e.t >= e.dur) {
        const px = s.playerX;
        // Осьминог хватает только на морской стороне моста и не достаёт того, кто на судне.
        const onVessel = this.aboard && !!this.vessel;
        const under = !!z.under;
        const onSeaSide = px > s.shoreX;
        if (!onVessel && !under && onSeaSide && px > e.x - 135) {
          this.endZanzibarEncounter(8 + Math.random() * 4);
          this.zanzibarGrabPlayer();
        } else {
          z.octoDodged += 1;
          z.seaRepelled += 1;
          const bonus = 100;
          this.coins += bonus;
          z.score += bonus;
          this.save();
          this.ui.updateMoney(this.coins);
          this.addText(px, s.bankY - 60, 'УСПЕЛ! +100', '#8affa8', 16, 1.8);
          this.ui.toast(
            onVessel
              ? 'Осьминог не достал: ты на судне'
              : under
                ? 'Осьминог не достал: ты под водой'
                : 'Осьминог промахнулся! Ты успел отойти',
            2200
          );
          this.audio.buy();
          this.endZanzibarEncounter();
        }
      }
      return;
    }

    if (e.kind === 'whale') {
      if (e.fleeing) {
        e.leaveT += dt;
        e.x += e.dir * 130 * dt;
        e.spouting = false;
        if (e.leaveT >= 1.5) this.endZanzibarEncounter();
      } else {
        e.x += e.dir * e.speed * dt;
        if (e.x < s.shoreX + 220) e.dir = 1;
        else if (e.x > s.worldW - 190) e.dir = -1;
        const cyc = e.t % 6.5;
        e.spouting = e.t < e.dur - 0.8 && cyc < 4.2;
        if (!e.spouting) e.knocked = false;
        if (e.t >= e.dur) {
          e.fleeing = true;
          e.leaveT = 0;
          e.dir = e.x < midX ? -1 : 1;
        }
      }
      return;
    }

    if (e.kind === 'pirates') {
      if (!z.pirates.length) this.endZanzibarEncounter(3.5 + Math.random() * 2.5);
      return;
    }
  }

  /** Попадание магнитом по морским зверям и пиратским лодкам. */
  zanzibarMagnetChecks() {
    const z = this.zanzibar;
    const s = this.scene;
    if (!z || !s || !z.active || z.grab) return;
    const m = this.magnet;
    if (!m || !m.visible) return;
    const wl = s.waterY;
    const st = this.state;
    const inWater =
      st === 'sinking' ||
      st === 'bottom' ||
      st === 'retrieving' ||
      st === 'straining' ||
      st === 'snagged';
    const nearSurface = st === 'flying' && m.y > wl - 70;
    const deep = st === 'bottom' || st === 'retrieving' || st === 'straining';
    const e = z.enc;
    const midX = s.shoreX + s.waterW * 0.5;

    // Сундук мертвеца на дне: первый удар открывает, следующие достают лут.
    if (st === 'bottom' || st === 'retrieving') this.zanzibarChestCheck(m, st);

    // Кит: струя фонтана сбивает магнит в полёте.
    if (e && e.kind === 'whale' && st === 'flying' && e.spouting && !e.knocked && this.flight) {
      const jx = e.x + 58;
      if (Math.abs(m.x - jx) < 34 && this.flight.to.x > jx - 34) {
        e.knocked = true;
        const tx = clamp(jx - 44, s.shoreX + 20, s.worldW - 26);
        this.flight = {
          from: { x: m.x, y: m.y },
          to: { x: tx, y: wl },
          curve: this.buildParabola(m.x, m.y, tx, wl, 24),
          t: 0,
          dur: 0.24,
        };
        this.addText(jx, wl - 170, 'СБИТО ФОНТАНОМ!', '#bfeaff', 17, 1.9);
        this.addSplash(jx, wl, 0.8);
        this.audio.plop();
        this.haptic('error');
        return;
      }
    }

    if (e) {
      // Дельфин: попадание магнитом злит его, клады уплывают дальше от берега.
      if (e.kind === 'dolphin' && !e.leaving && !e.angry && (nearSurface || inWater)) {
        if (Math.abs(m.x - e.x) < 55 && m.y > wl - 60) {
          e.angry = true;
          e.leaving = true;
          e.leaveT = 0;
          e.dir = e.x < midX ? -1 : 1;
          const moved = this.river.dragTreasures(150, s.shoreX + 40, s.worldW - 70);
          this.addText(e.x, wl - 70, 'ДЕЛЬФИН ЗЛИТСЯ!', '#ff9b7a', 17, 2);
          this.ui.toast(
            moved > 0
              ? 'Дельфин разозлился и утащил клады дальше от берега!'
              : 'Дельфин разозлился и уплыл!',
            2800
          );
          this.audio.fail();
          this.haptic('error');
          return;
        }
      }

      // Осьминог: магнит прогоняет его.
      if (e.kind === 'octopus' && (nearSurface || inWater)) {
        if (Math.abs(m.x - e.x) < 90 && m.y > wl - 70) {
          this.zanzibarRepelEncounter('octopus');
          return;
        }
      }

      // Скат: прямое попадание прогоняет, иначе бьёт током и сбрасывает находки.
      if (e.kind === 'ray' && !e.fleeing && inWater) {
        const ry = wl + 58;
        if (Math.hypot(m.x - e.x, m.y - ry) < 58) {
          this.zanzibarRepelEncounter('ray');
          return;
        }
        if (deep && !e.zapped && Math.abs(m.x - e.x) < 120) {
          e.zapped = true;
          this.zanzibarZapRay();
          return;
        }
      }

      // Акула: попадание прогоняет, иначе вырывает улов.
      if (e.kind === 'shark' && !e.fleeing && inWater) {
        const sy = wl + 84;
        if (Math.hypot(m.x - e.x, m.y - sy) < 64) {
          this.zanzibarRepelEncounter('shark');
          return;
        }
        if (deep && !e.bit && Math.abs(m.x - e.x) < 105) {
          e.bit = true;
          e.fleeing = true;
          e.leaving = true;
          e.leaveT = 0;
          e.dir = e.x < midX ? -1 : 1;
          this.zanzibarDropHaul('АКУЛА!', 'Акула вырвала улов — находки упали обратно в воду!');
          return;
        }
      }

      // Кит: попадание магнитом прогоняет его.
      if (e.kind === 'whale' && !e.fleeing && (nearSurface || inWater)) {
        if (Math.abs(m.x - e.x) < 88 && m.y > wl - 20) {
          this.zanzibarRepelEncounter('whale');
          return;
        }
      }
    }

    // Пиратские лодки: попадание магнитом взрывает лодку.
    for (const p of z.pirates) {
      if (p.hit || p.fleeing || p.raided) continue;
      if (Math.abs(m.x - p.x) < 74 && m.y > wl - 120 && m.y < wl + 30) {
        this.zanzibarSinkPirate(p);
        return;
      }
    }
  }

  /** Точка большого сундука мертвеца на дне. */
  zanzibarChestPos() {
    const z = this.zanzibar;
    const s = this.scene;
    if (!z || !z.chest || !s) return null;
    return {
      x: s.shoreX + s.waterW * z.chest.frac,
      y: s.bedY,
      w: 152,
      h: 58,
    };
  }

  /** Магнит попал в сундук мертвеца: открывает его или вытаскивает лут. */
  zanzibarChestCheck(m, st) {
    const z = this.zanzibar;
    const c = z && z.chest;
    if (!c || c.closed) return;
    const p = this.zanzibarChestPos();
    if (!p) return;
    const inside = st === 'bottom' || st === 'retrieving';
    const half = c.open && c.pool > 0 ? 50 : 76;
    const boxTop = p.y - (c.open ? 108 : 124);
    const inChest = inside && Math.abs(m.x - p.x) < half && m.y > boxTop && m.y < p.y + 10;
    if (!inChest) {
      c.touched = false;
      return;
    }
    if (c.touched || c.cool > 0) return;
    c.touched = true;
    if (!c.open) {
      this.openZanzibarChest();
    } else if (c.pool > 0) {
      this.lootZanzibarChest();
    } else {
      c.cool = 0.8;
      this.ui.toast('Сундук мертвеца пуст — всё пиратское золото уже вытащено', 2000);
    }
  }

  /** Первый удар магнитом по сундуку: крышка открывается, внутри гора монет. */
  openZanzibarChest() {
    const z = this.zanzibar;
    const c = z && z.chest;
    const p = this.zanzibarChestPos();
    if (!c || !p || c.open || c.closed) return;
    c.open = true;
    c.cool = 0.9;
    const take = Math.min(c.pool, 1200);
    c.pool -= take;
    z.chestLoot += take;
    z.chestDips += 1;
    z.score += take;
    this.coins += take;
    this.save();
    this.ui.updateMoney(this.coins);
    this.addSparks(p.x, p.y - 96, 26, '#ffd257');
    this.addBubble(p.x - 20, p.y - 120);
    this.addBubble(p.x + 26, p.y - 132);
    this.addText(p.x, p.y - 156, `СУНДУК ОТКРЫТ! +${take}`, '#ffe08a', 19, 2.4);
    this.shake = Math.max(this.shake, 0.45);
    this.ui.toast(
      `Сундук мертвеца открыт! Внутри ещё ${c.pool} монет пиратов — загляни магнитом внутрь`,
      3200
    );
    this.audio.clank(2);
    this.audio.buy();
    this.haptic('success');
  }

  /** Магнит снова нырнул в открытый сундук: вытаскивает порцию пиратского лута. */
  lootZanzibarChest() {
    const z = this.zanzibar;
    const c = z && z.chest;
    const p = this.zanzibarChestPos();
    if (!c || !p || !c.open || c.closed || c.pool <= 0) return;
    const take = Math.min(c.pool, 400 + Math.floor(Math.random() * 5) * 100);
    c.pool -= take;
    c.cool = 1.1;
    z.chestLoot += take;
    z.chestDips += 1;
    z.score += take;
    this.coins += take;
    this.save();
    this.ui.updateMoney(this.coins);
    this.addSparks(p.x, p.y - 84, 18 + Math.floor(take / 100), '#ffd257');
    this.addBubble(p.x + (Math.random() - 0.5) * 40, p.y - 108);
    this.addText(p.x, p.y - 156, `ИЗ СУНДУКА +${take}`, '#ffe08a', 17, 2.1);
    this.audio.buy();
    this.haptic('success');
    if (c.pool <= 0) {
      this.ui.toast('Сундук мертвеца пуст — всё награбленное пиратами золото твоё!', 3000);
    } else {
      this.ui.toast(`Из сундука вытащено +${take} монет. Внутри осталось ${c.pool}`, 2200);
    }
  }

  /** За 65 секунд до конца сундук захлопывается перед штормом. */
  closeZanzibarChest() {
    const z = this.zanzibar;
    const c = z && z.chest;
    if (!c || c.closed) return;
    c.closed = true;
    c.open = false;
    const p = this.zanzibarChestPos();
    if (p) {
      this.addText(p.x, p.y - 156, 'СУНДУК ЗАХЛОПНУЛСЯ!', '#cfeaff', 18, 2.4);
      this.addBubble(p.x, p.y - 120);
    }
    this.ui.toast('Сундук мертвеца закрылся! Скоро начнётся шторм с молниями', 2800);
    this.audio.creak();
  }

  /** Попадание магнитом по зверю: зверь уходит, герой получает награду. */
  zanzibarRepelEncounter(kind) {
    const z = this.zanzibar;
    const s = this.scene;
    const e = z && z.enc;
    if (!e || e.kind !== kind) return;
    const bonus =
      kind === 'octopus' ? 200 : kind === 'ray' ? 150 : kind === 'shark' ? 200 : kind === 'whale' ? 250 : 100;
    const label =
      kind === 'octopus'
        ? 'ОСЬМИНОГ УШЁЛ'
        : kind === 'ray'
        ? 'СКАТ УПЛЫЛ'
        : kind === 'shark'
        ? 'АКУЛА УПЛЫЛА'
        : kind === 'whale'
        ? 'КИТ УПЛЫЛ'
        : 'ЗВЕРЬ УШЁЛ';
    z.seaRepelled += 1;
    z.score += bonus;
    this.coins += bonus;
    this.save();
    this.ui.updateMoney(this.coins);
    const midX = s ? s.shoreX + s.waterW * 0.5 : 0;
    if (s) {
      this.addSparks(e.x, s.waterY - 10, 18, '#ffd257');
      this.addText(e.x, s.waterY - 60, `${label} +${bonus}`, '#8affa8', 15, 1.8);
    }
    this.ui.toast(`${label}: +${bonus} монет`, 2000);
    this.audio.buy();
    this.haptic('success');
    if (kind === 'octopus') {
      this.endZanzibarEncounter();
    } else {
      e.fleeing = true;
      e.leaving = true;
      e.leaveT = 0;
      e.dir = e.x < midX ? -1 : 1;
    }
  }

  /** Скат бьёт током: находки сбрасываются в воду. */
  zanzibarZapRay() {
    const z = this.zanzibar;
    const s = this.scene;
    const e = z && z.enc;
    if (!e) return;
    e.zapped = true;
    e.fleeing = true;
    e.leaving = true;
    e.leaveT = 0;
    e.dir = s && e.x < s.shoreX + s.waterW * 0.5 ? -1 : 1;
    if (s) {
      this.addSparks(e.x, s.waterY + 40, 22, '#9fe8ff');
      this.addSplash(e.x, s.waterY, 0.7);
      this.addText(e.x, s.waterY - 40, 'ТОК!', '#9fe8ff', 18, 1.8);
    }
    this.zanzibarDropHaul('ТОК! УЛОВ СБРОШЕН!', 'Скат ударил током — находки упали обратно в воду!');
  }

  /** Взрыв пиратской лодки от попадания магнитом. */
  zanzibarSinkPirate(p) {
    const z = this.zanzibar;
    const s = this.scene;
    if (!p || p.hit) return;
    p.hit = true;
    p.boomT = 0.9;
    const loot = 350 + Math.floor(Math.random() * 5) * 100;
    p.loot = loot;
    z.piratesSunk += 1;
    z.pirateLoot += loot;
    z.score += loot;
    this.coins += loot;
    this.save();
    this.ui.updateMoney(this.coins);
    const wl = s ? s.waterY : 0;
    this.addSparks(p.x, wl - 24, 34, '#ffd257');
    this.addText(p.x, wl - 70, `БУМ! +${loot}`, '#ffe08a', 19, 2.2);
    this.shake = 0.7;
    this.ui.toast(`Пиратская лодка взорвана! Из обломков высыпался лут: +${loot} монет`, 2600);
    this.audio.buy();
    this.haptic('success');
  }

  /** Пираты высадились на мост: грабят героя на 1000 монет. */
  zanzibarPiratesRaid(p) {
    const z = this.zanzibar;
    const s = this.scene;
    if (!z || !z.active) return;
    if (z.under) {
      // Герой под водой: пираты с моста его не достают.
      if (s) this.addText(p ? p.x : s.shoreX, s.waterY - 86, 'ПИРАТЫ НЕ ДОСТАЛИ', '#bfeaff', 17, 2);
      this.ui.toast('Пираты не достали: ты под водой', 2200);
      return;
    }
    const loss = Math.min(this.coins, 1000);
    this.coins -= loss;
    z.robbed += loss;
    z.piratesRobbed = (z.piratesRobbed || 0) + 1;
    z.score = Math.max(0, z.score - loss);
    this.zanzibarBreakStreak();
    this.save();
    this.ui.updateMoney(this.coins);
    if (s) {
      this.addText(p ? p.x : s.shoreX, s.waterY - 86, `ОГРАБЛЕН! −${loss}`, '#ff7a63', 19, 2.2);
      this.addSparks(s.shoreX + 6, s.bankY - 60, 12, '#ffd257');
    }
    this.shake = Math.max(this.shake, 0.7);
    this.ui.toast(`Пираты высадились на мост и ограбили тебя на ${loss} монет!`, 3200);
    this.audio.fail();
    this.haptic('error');
  }

  /** Последняя минута: над Занзибаром собирается шторм. */
  startZanzibarStorm() {
    const z = this.zanzibar;
    const s = this.scene;
    if (!z || z.storm) return;
    z.storm = true;
    z.stormNext = 2.4;
    z.bolt = null;
    if (s) this.addText(s.playerX, s.bankY - 120, 'ШТОРМ!', '#cfeaff', 21, 2.2);
    this.ui.toast('⚡ ШТОРМ! Последняя минута: веди магнит под удар молнии', 3200);
    this.audio.creak();
    this.haptic('heavy');
  }

  /** Молнии шторма: сначала мишень на воде, через 1.35 с — удар. */
  updateZanzibarStorm(dt) {
    const z = this.zanzibar;
    const s = this.scene;
    if (!z || !s) return;
    if (z.bolt) {
      z.bolt.t += dt;
      if (!z.bolt.struck && z.bolt.t >= z.bolt.warn) this.zanzibarLightningStrike(z.bolt);
      if (z.bolt.t >= z.bolt.warn + 0.6) z.bolt = null;
      return;
    }
    z.stormNext -= dt;
    if (z.stormNext <= 0 && z.timeLeft > 3.5) {
      const span = Math.max(60, s.waterW - 150);
      z.bolt = {
        x: s.shoreX + 80 + Math.random() * span,
        t: 0,
        warn: 3,
        struck: false,
        hit: false,
        seed: Math.random(),
      };
      z.stormNext = 3.4 + Math.random() * 2.2;
    }
  }

  /** Удар молнии: если магнит в воде под мишенью — заряд и награда. */
  zanzibarLightningStrike(b) {
    const z = this.zanzibar;
    const s = this.scene;
    const m = this.magnet;
    if (!z || !s || !b) return;
    b.struck = true;
    this.shake = Math.max(this.shake, 0.6);
    this.addSplash(b.x, s.waterY, 0.9);
    this.addSparks(b.x, s.waterY - 8, 20, '#fff3b0');
    this.audio.thunder();
    const st = this.state;
    const inWater =
      !!m &&
      m.visible &&
      (st === 'sinking' ||
        st === 'bottom' ||
        st === 'retrieving' ||
        st === 'straining' ||
        st === 'snagged' ||
        (st === 'flying' && m.y > s.waterY - 50));
    if (inWater && Math.abs(m.x - b.x) < 130) {
      b.hit = true;
      z.lightning += 1;
      const bonus = 300;
      z.score += bonus;
      this.coins += bonus;
      z.feverT = Math.max(z.feverT, 9);
      z.autoPullT = 0;
      this.save();
      this.ui.updateMoney(this.coins);
      this.addText(b.x, s.waterY - 88, `МОЛНИЯ В МАГНИТ! +${bonus}`, '#fff3a0', 19, 2.3);
      this.ui.toast('⚡ Молния зарядила магнит: +300 монет и Лихорадка на 9 секунд!', 3000);
      this.audio.buy();
      this.haptic('success');
    } else {
      this.addText(b.x, s.waterY - 34, 'ГРОМ!', '#cfeaff', 15, 1.2);
      this.haptic('light');
    }
  }

  /** Краб перекусил верёвку: улов уходит обратно в воду. */
  crabBite() {
    const z = this.zanzibar;
    if (!z || !z.active) return;
    if (z.under) return;
    this.zanzibarBreakStreak();
    const had =
      this.haul.length > 0 &&
      (this.state === 'bottom' || this.state === 'retrieving' || this.state === 'straining');
    if (had) {
      this.river.releaseItems();
      this.haul = [];
      this.attachedWeight = 0;
      z.autoPullT = 0;
      this.ui.setWeight(0, this.ropeCapacity, true);
      const s = this.scene;
      if (s) {
        this.addText(s.playerX + 40, s.bankY - 10, 'УЛОВ СОРВАЛСЯ!', '#ff7a63', 16, 2);
        this.addSplash(s.shoreX + 10, s.waterY, 0.5);
      }
      this.ui.toast('Краб перекусил верёвку — добыча ушла обратно в воду!', 2500);
    } else {
      this.ui.toast('Краб пробежал мимо — не зевай в следующий раз', 1800);
    }
    this.audio.fail();
    this.haptic('error');
  }

  /** Нажатие на краба или дельфина. Возвращает true, если попал. */
  tapZanzibar(x, y) {
    if (!this.isZanzibar || !this.zanzibar || !this.zanzibar.active) return false;
    if (this.state === 'zgrabbed' || this.state === 'zunder') return false;
    const z = this.zanzibar;
    const s = this.scene;
    if (!s) return false;

    // Дельфин: три касания — погладили, и он уплывает.
    const e = z.enc;
    if (e && e.kind === 'dolphin' && !e.leaving && !e.angry) {
      if (Math.abs(x - e.x) < 58 && y > s.waterY - 78 && y < s.waterY + 34) {
        e.pats += 1;
        this.addSparks(e.x, s.waterY - 24, 8, '#ffb8d8');
        if (e.pats >= 3) {
          e.leaving = true;
          e.leaveT = 0;
          e.dir = e.x < s.shoreX + s.waterW * 0.5 ? -1 : 1;
          z.dolphinsPetted += 1;
          z.seaRepelled += 1;
          const bonus = 200;
          z.score += bonus;
          this.coins += bonus;
          this.save();
          this.ui.updateMoney(this.coins);
          this.addText(e.x, s.waterY - 64, 'ДЕЛЬФИН ДОВОЛЕН +200', '#8affa8', 15, 1.9);
          this.ui.toast('Дельфин доволен и уплыл! +200 монет', 2200);
          this.audio.buy();
          this.haptic('success');
        } else {
          this.addText(e.x, s.waterY - 64, `ГЛАДИМ ${e.pats}/3`, '#ffd0e4', 14, 1.3);
          this.audio.plop();
        }
        return true;
      }
    }

    const c = z.crab;
    if (c && c.state !== 'flee') {
      if (Math.abs(x - c.x) < 52 && Math.abs(y - (c.y - 8)) < 48) {
        c.state = 'flee';
        c.t = 0;
        c.life = 0.6;
        c.dir = x < c.x ? -1 : 1;
        if (c.dir === 0) c.dir = 1;
        z.crabsRepelled += 1;
        const bonus = 150;
        this.coins += bonus;
        z.score += bonus;
        this.save();
        this.ui.updateMoney(this.coins);
        this.addText(c.x, c.y - 34, 'ОТБРОШЕН +150', '#8affa8', 15, 1.6);
        this.addSparks(c.x, c.y - 12, 12, '#ffd257');
        this.audio.buy();
        this.haptic('success');
        return true;
      }
    }

    return false;
  }

  // =========================================================================
  //  Мальдивы: разбитый корабль, лебёдка, сундук с кодом, жара и пираты
  // =========================================================================

  /** Корпус разбитого корабля: до оттаскивания — поперёк лагуны. */
  maldivesWreckPos() {
    const s = this.scene || { worldW: 1400, waterW: 1000, shoreX: 140, waterY: 410, bankY: 396 };
    const q = this.maldivesQuest;
    const frac = q.wreckTowed ? 0.86 : 0.62;
    return {
      x: s.shoreX + s.waterW * frac,
      y: s.waterY + (q.wreckTowed ? 0 : 6),
      tilt: q.wreckTowed ? 0.06 : -0.1,
      w: 150,
      h: 74,
    };
  }

  /** Кованый сундук под килем: виден после оттаскивания корабля. */
  maldivesChestPos() {
    const s = this.scene || { waterY: 410, bedY: 640, shoreX: 140, waterW: 1000 };
    const w = this.maldivesWreckPos();
    return { x: w.x - 24, y: s.waterY + 14, w: 62, h: 44 };
  }

  /** Якорь «Чёрной жемчужины» ждёт в мангровых корнях: подсказка с болотного ребуса. */
  get mangroveAnchorPending() {
    return this.isMaldives && this.swampQuest.rebus && !this.maldivesQuest.anchor;
  }

  /** Якорь запутался в корнях на дальнем краю лагуны — только под водой. */
  mangroveAnchorPos() {
    const s = this.scene || { worldW: 1400, bedY: 640 };
    return { x: s.worldW * 0.94, y: s.bedY - 40 };
  }

  /** Поднять якорь из мангровых корней: доступно только во время ныряния. */
  takeMangroveAnchor() {
    if (!this.mangroveAnchorPending) return false;
    const q = this.maldivesQuest;
    q.anchor = true;
    this.swampQuest.anchor = true;
    this.save();
    this.ui.refreshQuest();
    this.ui.toast('Якорь «Чёрной жемчужины» поднят из мангровых корней', 3200);
    this.audio.clank(1);
    this.haptic('success');
    return true;
  }

  /** Где сейчас пиратская лодка. */
  pirateBoatX() {
    const s = this.scene || { shoreX: 140, waterW: 1000 };
    return s.shoreX + s.waterW * this.pirates.x;
  }

  /** Нажатие по воде Мальдив: корабль, сундук и лебёдка. */
  tapMaldivesProp(x, y) {
    if (!this.isMaldives) return false;
    const chest = this.maldivesChestPos();
    const q = this.maldivesQuest;
    // Сундук под килем: открывается кодом.
    if (q.wreckTowed && !q.chestOpen) {
      if (Math.abs(x - chest.x) < chest.w * 0.8 && Math.abs(y - chest.y) < chest.h * 1.2) {
        this.openWreckChest();
        return true;
      }
    }
    const w = this.maldivesWreckPos();
    if (Math.abs(x - w.x) < w.w * 0.7 && y > this.scene.waterY - 120 && y < this.scene.waterY + 30) {
      if (!q.wreckTowed) {
        this.towWreck();
        return true;
      }
      this.takeWreckLoot();
      return true;
    }
    return false;
  }

  /** Оттащить корабль лебёдкой: нужна купленная лебёдка. */
  towWreck() {
    const q = this.maldivesQuest;
    if (q.wreckTowed) return false;
    if (!this.ownedGear.has('gear_winch')) {
      this.ui.toast('Корабль не сдвинуть вручную — нужна лебёдка из магазина', 3000);
      this.audio.fail();
      return false;
    }
    if (this.tow) return true;
    this.cancelAim();
    this.tow = { t: 0, dur: 3.4 };
    this.magnet.visible = false;
    this.state = 'towing';
    this.ui.setPull('busy', 0);
    this.ui.toast('Лебедка натянула трос — тащи разбитый корабль с рифа!', 3400);
    this.audio.creak();
    this.haptic('heavy');
    return true;
  }

  updateTow(dt) {
    if (!this.tow) return;
    this.tow.t += dt;
    const p = clamp(this.tow.t / this.tow.dur, 0, 1);
    this.ui.setPull('busy', p);
    this.tension = 0.7;
    this.shake = 0.08 + p * 0.22;
    this.audio.creak();
    if (Math.random() < 0.25) this.addBubble(this.maldivesWreckPos().x, this.scene.waterY + 6);
    if (p >= 1) {
      this.tow = null;
      const q = this.maldivesQuest;
      q.wreckTowed = true;
      this.state = 'aim';
      this.tension = 0;
      this.magnet.visible = true;
      this.magnet.x = this.scene.handX;
      this.magnet.y = this.scene.handY;
      this.ui.setPull('hidden');
      this.addSplash(this.maldivesWreckPos().x, this.scene.waterY, 1.1);
      this.addSparks(this.maldivesWreckPos().x, this.scene.waterY, 16, '#ffe08a');
      this.save();
      this.ui.toast('Корабль оттащен! Под килем — кованый сундук с кодовым замком', 4200);
      this.ui.refreshLoadout();
      this.audio.success();
      this.haptic('success');
    }
  }

  /** Штурвал и чаша для рома — на самом корабле после оттаскивания. */
  takeWreckLoot() {
    const q = this.maldivesQuest;
    if (!q.wheel) {
      q.wheel = true;
      this.save();
      this.ui.refreshLoadout();
      this.addSparks(this.maldivesWreckPos().x, this.scene.waterY - 40, 14, '#ffd257');
      this.addText(this.maldivesWreckPos().x, this.scene.waterY - 90, 'ШТУРВАЛ!', '#ffe2a8', 16, 2);
      this.ui.toast('Снят штурвал корабля. В трюме блестит чаша для рома — нажми на корпус ещё раз', 3600);
      this.audio.clank(2);
      return;
    }
    if (!q.goblet) {
      q.goblet = true;
      this.save();
      this.ui.refreshLoadout();
      this.addSparks(this.maldivesWreckPos().x, this.scene.waterY - 20, 12, '#ffe08a');
      this.addText(this.maldivesWreckPos().x, this.scene.waterY - 60, 'ЧАША!', '#ffe2a8', 16, 2);
      this.ui.toast('Из трюма достали чашу для рома. Корпус пуст — пора к сундуку', 3200);
      this.audio.clank(1);
      return;
    }
    this.ui.toast('Корпус пуст. Сундук с кодом ждёт под килем', 2200);
  }

  /** Экран сундука с кодовым словом. */
  openWreckChest() {
    const q = this.maldivesQuest;
    if (!q.wreckTowed) {
      this.ui.toast('Сначала оттащи корабль лебёдкой', 2200);
      return false;
    }
    if (q.chestOpen) return false;
    this.chestReturn = this.state === 'menu' ? 'menu' : 'aim';
    this.cancelAim();
    this.state = 'chest';
    this.aimPointer = null;
    this.magnet.visible = false;
    this.ui.showChest();
    this.audio.ui();
    return true;
  }

  closeChest() {
    if (this.state !== 'chest') return;
    this.state = this.chestReturn === 'menu' || !this.scene ? 'menu' : 'aim';
    this.ui.hideScreens();
    if (this.state === 'aim') {
      this.magnet.visible = true;
      this.magnet.x = this.scene.handX;
      this.magnet.y = this.scene.handY;
      this.ui.showPlay();
      this.ui.updateSail();
    } else {
      this.ui.showLoadout();
    }
    this.audio.ui();
  }

  /** Купить подсказку к коду сундука. */
  buyChestHint(index) {
    const q = this.maldivesQuest;
    const hint = MALDIVES_HINTS[index];
    if (!hint) return false;
    if (q.hints.includes(hint.key)) return true;
    if (this.coins < hint.cost) {
      this.ui.toast(`Не хватает монет: подсказка стоит ${hint.cost}`, 2400);
      this.audio.fail();
      return false;
    }
    this.coins -= hint.cost;
    q.hints.push(hint.key);
    this.save();
    this.ui.updateMoney(this.coins);
    this.ui.refreshChest();
    this.ui.toast(`Подсказка куплена: ${hint.text}`, 3600);
    this.audio.buy();
    this.haptic('success');
    return true;
  }

  /** Проверить кодовое слово. */
  solveChest(word) {
    const q = this.maldivesQuest;
    if (q.chestOpen) return true;
    const norm = String(word || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9]/g, '');
    if (norm !== CHEST_CODE) return false;
    q.chestOpen = true;
    this.coins += CHEST_REWARD;
    this.save();
    this.ui.updateMoney(this.coins);
    this.ui.refreshChest();
    this.ui.refreshLoadout();
    this.addSparks(this.maldivesChestPos().x, this.maldivesChestPos().y, 30, '#ffd257');
    this.addText(this.maldivesChestPos().x, this.maldivesChestPos().y - 40, '+100 000', '#ffe08a', 22, 3);
    this.audio.buy();
    this.haptic('success');
    return true;
  }

  // --- жара ---------------------------------------------------------------

  /** Окунуться с берега или с борта: сбрасывает жару. */
  coolDown() {
    if (!this.isMaldives) return false;
    if (this.state !== 'aim') return false;
    const q = this.maldivesQuest;
    this.heat.value = 0;
    this.heat.warnT = 0;
    this.heat.burnT = 0;
    q.cooledOnce = true;
    const sx = this.scene.playerX;
    this.addSplash(sx, this.scene.waterY, 1);
    this.addBubble(sx, this.scene.waterY + 8);
    this.audio.plop();
    this.haptic('light');
    this.ui.toast('Ты окунулся: жара спала ещё на две минуты', 2200);
    this.save();
    return true;
  }

  updateHeat(dt) {
    if (!this.isMaldives) return;
    const h = this.heat;
    if (this.airT > 0) {
      this.airT = Math.max(0, this.airT - dt);
      h.value = 0;
      this.ui.updateHeat();
      return;
    }
    if (this.state !== 'aim' || this.dive.active) return;
    h.value = Math.min(100, h.value + (100 / HEAT_INTERVAL) * dt);
    if (h.value >= 100) {
      h.burnT -= dt;
      if (!this.waterGuard) this.health = Math.max(0, this.health - 4 * dt);
      if (h.burnT <= 0) {
        h.burnT = 6;
        this.ui.updateHealth();
        this.ui.toast('Перегрев! Ныряй, чтобы остыть — здоровье тает', 2800);
      }
    } else if (h.value > 72) {
      h.warnT -= dt;
      if (h.warnT <= 0) {
        h.warnT = 18;
        this.ui.toast('Жарко: скоро понадобится нырнуть', 2400);
      }
    }
    this.ui.updateHeat();
  }

  // --- пираты -------------------------------------------------------------

  startPirates() {
    const p = this.pirates;
    if (p.active) return;
    p.active = true;
    p.x = 1.12;
    p.dir = -1;
    p.throwT = 1.2;
    p.bottles = [];
    p.passT = 0;
    this.maldivesQuest.piratesMet = true;
    this.ui.toast('Пиратская лодка! Магнит бросать нельзя — только плыть и уклоняться', 4000);
    this.audio.fail();
    this.haptic('error');
  }

  updatePirates(dt) {
    if (!this.isMaldives) return;
    const p = this.pirates;
    if (this.state === 'pirateQuiz') return;
    if (this.state !== 'aim') return;
    if (!p.active) {
      if (this.aboard && this.vessel && this.state === 'aim') {
        p.timer -= dt;
        if (p.timer <= 0) this.startPirates();
      }
      return;
    }
    p.x += p.dir * dt * 0.055;
    p.passT += dt;
    p.throwT -= dt;
    if (p.throwT <= 0 && p.x > 0.12 && p.x < 0.9) {
      p.throwT = 1.5 + Math.random() * 0.8;
      this.throwBottle();
    }
    // Бутылки летят по дуге в сторону игрока.
    for (const b of p.bottles) {
      b.t += dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vy += 520 * dt;
      b.rot += dt * 7;
      if (!b.hit && b.t > 0.15) {
        const px = this.scene.playerX;
        const py = this.scene.waterY - 16;
        if (Math.abs(b.x - px) < 26 && b.y > py - 34 && b.y < py + 26) {
          b.hit = true;
          this.startPirateQuiz();
          break;
        }
      }
      if (b.y > this.scene.waterY + 6 && !b.hit) {
        b.hit = true;
        this.addSplash(b.x, this.scene.waterY, 0.4);
      }
    }
    p.bottles = p.bottles.filter((b) => b.y < this.scene.waterY + 12 && b.t < 4);
    if (p.x < -0.14) {
      p.active = false;
      p.timer = 45 + Math.random() * 20;
      p.bottles = [];
      this.ui.toast('Пиратская лодка ушла за горизонт — можно снова бросать магнит', 3000);
    }
  }

  throwBottle() {
    const p = this.pirates;
    const bx = this.pirateBoatX();
    const by = this.scene.waterY - 46;
    const tx = this.scene.playerX;
    p.bottles.push({
      x: bx,
      y: by,
      vx: (tx - bx) / 1.15,
      vy: -210 + Math.random() * 40,
      rot: 0,
      t: 0,
      hit: false,
    });
    this.audio.whoosh();
  }

  startPirateQuiz() {
    const q = this.newPirateWord();
    this.pirateQuiz = q;
    this.cancelAim();
    this.state = 'pirateQuiz';
    this.magnet.visible = false;
    this.ui.showPirateQuiz();
    this.audio.ui();
  }

  newPirateWord() {
    const pair = PIRATE_WORDS[Math.floor(Math.random() * PIRATE_WORDS.length)];
    const lie = Math.random() < 0.5;
    let ru = pair.ru;
    if (lie) {
      const other = PIRATE_WORDS.filter((w) => w.ru !== pair.ru);
      ru = other[Math.floor(Math.random() * other.length)].ru;
    }
    return { en: pair.en, ru, correct: !lie, tries: 0 };
  }

  /** Ответ «да»/«нет» на пиратский вопрос. */
  answerPirate(yes) {
    const q = this.pirateQuiz;
    if (!q) return false;
    const right = yes === q.correct;
    if (!right) {
      this.pirateQuiz = this.newPirateWord();
      this.ui.refreshPirateQuiz();
      this.ui.toast('Не угадал! Держи следующее слово', 2000);
      this.audio.fail();
      this.haptic('error');
      return false;
    }
    const mq = this.maldivesQuest;
    mq.wordsGuessed += 1;
    mq.piratesWon = true;
    this.pirateQuiz = null;
    this.state = 'aim';
    this.pirates.active = false;
    this.pirates.timer = 60 + Math.random() * 20;
    this.pirates.bottles = [];
    this.magnet.visible = true;
    this.magnet.x = this.scene.handX;
    this.magnet.y = this.scene.handY;
    this.ui.hidePirateQuiz();
    this.ui.showPlay();
    this.ui.updateSail();
    this.ui.refreshLoadout();
    this.save();
    this.addText(this.scene.playerX, this.scene.waterY - 80, 'ВЕРНО!', '#8affa8', 20, 2.2);
    this.audio.buy();
    this.haptic('success');
    this.ui.toast('Верно! Пираты уходят. На дне остался их сундук — ищи его магнитом', 4200);
    return true;
  }

  // =========================================================================
  //  Пляжи Египта: пирамиды, табличка, мумия и погружение
  // =========================================================================

  /** Три пирамиды на горизонте. Координаты общие для отрисовки и нажатий. */
  egyptPyramids() {
    const s = this.scene || {
      worldW: 1400,
      waterW: 1000,
      shoreX: 140,
      waterY: 410,
      bankY: 396,
    };
    const wl = s.waterY;
    return [
      { x: s.worldW * 0.55, w: clamp(s.worldW * 0.19, 170, 320), h: clamp(wl * 0.34, 100, 230), back: true },
      { x: s.worldW * 0.775, w: clamp(s.worldW * 0.25, 220, 420), h: clamp(wl * 0.46, 140, 300), main: true },
      { x: s.worldW * 0.955, w: clamp(s.worldW * 0.15, 130, 250), h: clamp(wl * 0.27, 80, 180), back: true },
    ];
  }

  /** Железная табличка висит на передней грани большой пирамиды. */
  egyptSignPos() {
    const s = this.scene || { waterY: 410 };
    const p = this.egyptPyramids()[1];
    return {
      x: p.x - p.w * 0.11,
      y: s.waterY - p.h * 0.74,
      w: 58,
      h: 40,
    };
  }

  /** Нажатие на табличку у пирамиды: магнит сдёргивает её, открывается ребус. */
  tapEgyptProp(x, y) {
    if (this.location.id !== 'egypt') return false;
    const sign = this.egyptSignPos();
    if (x < sign.x - 54 || x > sign.x + 54 || y < sign.y - 46 || y > sign.y + 46) {
      return false;
    }
    this.takeEgyptTablet();
    return true;
  }

  takeEgyptTablet() {
    const q = this.egyptQuest;
    const sign = this.egyptSignPos();
    if (q.tablet) {
      this.openRiddle('egypt');
      return true;
    }
    q.tablet = true;
    this.save();
    this.ui.refreshLoadout();
    this.addSparks(sign.x, sign.y, 12, '#ffe08a');
    this.addText(sign.x, sign.y - 34, 'ТАБЛИЧКА!', '#ffe2a8', 16, 2);
    this.audio.clank(2);
    this.haptic('success');
    this.ui.toast('Магнит сдёрнул табличку с пирамиды. На ней ребус: крокодил, «Н» и Око Гора', 3800);
    this.openRiddle('egypt');
    return true;
  }

  /** Мумия на берегу и меч в руках: разбить и забрать украшения. */
  breakMummy() {
    const q = this.egyptQuest;
    if (q.jewelry) return false;
    if (!q.mummy) {
      this.ui.toast('Сначала вытащи мумию Тутмоса на берег', 2400);
      this.audio.fail();
      return false;
    }
    if (!q.sword) {
      this.ui.toast('Нужен меч-кладенец: он застрял в камне на дне', 2600);
      this.audio.fail();
      return false;
    }
    q.jewelry = true;
    this.coins += 4500;
    this.save();
    this.ui.refreshLoadout();
    this.ui.updateMoney(this.coins);
    this.addText(this.scene.handX, this.scene.handY - 30, 'КЛАД +4 500', '#ffe08a', 18, 2.4);
    this.addSparks(this.scene.handX, this.scene.handY - 10, 22, '#ffd257');
    this.audio.buy();
    this.haptic('success');
    this.ui.toast('Мумия разбита мечом: внутри золотые украшения Тутмоса. +4 500 монет', 3600);
    return true;
  }

  /**
   * Отладочный вход в локацию для превью: ?loc=egypt&demo=1&play=1.
   * В обычной игре без параметров ничего не меняется.
   */
  applyDevParams() {
    let params;
    try {
      params = new URLSearchParams(window.location.search);
    } catch (e) {
      return;
    }
    const locId = params.get('loc');
    if (params.get('demo') === '1') {
      this.coins = Math.max(this.coins, 40000);
      this.ownedGear = new Set([
        ...this.ownedGear,
        'gear_mask',
        'gear_pinpointer',
        'gear_gloves',
        'gear_jacket',
        'gear_winch',
      ]);
      this.ownedMagnets.add('magnet_neodym52');
      this.ownedRopes.add('rope_steel');
      this.loadout.magnetId = 'magnet_neodym52';
      this.loadout.ropeId = 'rope_steel';
      this.ownedVessels = new Set([...this.ownedVessels, 'vessel_yacht', 'vessel_ship']);
      this.vesselId = 'vessel_yacht';
      this.boat = true;
      this.aboard = true;
      this.boatT = 0.45;
      this.health = this.maxHealth;
      this.player.setLoadout(this.magnetFor('magnet_neodym52'), this.ropeFor('rope_steel'));
    }
    if (locId === 'maldives') {
      // Превью Мальдив: лебёдка, кошка-трезубец и пинпойнтер уже в рюкзаке.
      this.ownedGear = new Set([...this.ownedGear, 'gear_winch', 'gear_pinpointer']);
      this.ownedMagnets.add('magnet_grapple');
      this.ownedRopes.add('rope_steel');
    }
    if (locId === 'fountains') {
      // Первый уровень: герой на берегу с самым простым снаряжением.
      this.ownedVessels = new Set();
      this.vesselId = null;
      this.boat = false;
      this.aboard = false;
      this.ownedMagnets = new Set(['magnet_ferrite']);
      this.ownedRopes = new Set(['rope_cotton']);
      this.loadout.magnetId = 'magnet_ferrite';
      this.loadout.ropeId = 'rope_cotton';
      this.player.setLoadout(this.magnetFor('magnet_ferrite'), this.ropeFor('rope_cotton'));
    }
    if (locId === 'swamps') {
      // Для превью болота: кошка-трезубец, пинпойнтер и трос уже в рюкзаке.
      this.ownedGear = new Set([...this.ownedGear, 'gear_pinpointer']);
      this.ownedMagnets.add('magnet_grapple');
      this.ownedRopes.add('rope_steel');
      this.loadout.magnetId = 'magnet_grapple';
      this.loadout.ropeId = 'rope_steel';
      this.player.setLoadout(this.magnetFor('magnet_grapple'), this.ropeFor('rope_steel'));
      // Чистый вид болота без яхты у берега — лодка здесь только мешает превью.
      this.ownedVessels = new Set();
      this.vesselId = null;
      this.boat = false;
      this.aboard = false;
    }
    if (locId === 'zanzibar') {
      // Для проверки уровня: магнит побольше, капроновая верёвка и перчатки.
      // Режим «демо» уже даёт N52 и стальной трос — их не понижаем.
      this.ownedGear.add('gear_gloves');
      if (this.ownedMagnets.size <= 1) {
        this.ownedMagnets.add('magnet_neodym35');
        this.loadout.magnetId = 'magnet_neodym35';
      }
      if (this.ownedRopes.size <= 1) {
        this.ownedRopes.add('rope_nylon');
        this.loadout.ropeId = 'rope_nylon';
      }
      this.player.setLoadout(this.magnetFor(this.loadout.magnetId), this.ropeFor(this.loadout.ropeId));
    }
    if (locId) {
      const def = locationDef(locId);
      this.unlocked.add(def.id);
      this.locationId = def.id;
      this.selectedId = def.id;
      this.enterLocation();
      // Превью пиратов: ?loc=maldives&demo=1&pirates=1
      if (params.get('pirates') === '1') this.pirates.timer = 1;
      if (params.get('play') === '1') this.startCast();
    }
  }

  /** Можно ли перейти мост на другую сторону. */
  get canCross() {
    return this.location.id === 'amsterdam' && this.quest.door && !this.quest.crossed;
  }

  /** После ребуса можно ходить по мосту туда-сюда. */
  get canWalk() {
    if (this.location.id === 'amsterdam' && this.quest.crossed && !this.aboard) return true;
    if (this.isMir && this.mir && !this.aboard) {
      // Стены замка, лабиринт Оружейной и мост в Спальне: герой ходит сам.
      if (this.mir.room === 0 || this.mir.room === 1 || this.mir.room === 3) return true;
    }
    if (this.isZanzibar && this.zanzibar && this.zanzibar.active && !this.aboard) {
      if (this.state === 'zunder' && this.zanzibar.under) return true;
      return [
        'aim',
        'flying',
        'sinking',
        'bottom',
        'retrieving',
        'straining',
      ].includes(this.state);
    }
    return false;
  }

  foodKnown(id) {
    return this.knownFood.has(id);
  }

  get maxHealth() {
    return (
      WORLD.healthMax +
      (this.ownedGear.has('gear_jacket') ? 20 : 0) +
      (this.ownedGear.has('gear_sneakers') ? 10 : 0) +
      (this.hasGemItem('food_set') ? 30 : 0) +
      (this.hasGemItem('cloak_magic') ? 20 : 0)
    );
  }

  /** Сила удержания с учётом перчаток. */
  get pullForce() {
    return this.player.magnet.pullForce * (this.ownedGear.has('gear_gloves') ? 1.1 : 1);
  }

  /** Множитель силы броска: 0.55 в изнеможении … 1.0 полным сил. */
  get healthFactor() {
    return 0.55 + 0.45 * (this.health / this.maxHealth);
  }

  // --- магазин -----------------------------------------------------------

  equip(kind, id) {
    if (kind === 'magnet') {
      if (!this.ownedMagnets.has(id)) return false;
      this.player.setLoadout(this.magnetFor(id), this.player.rope);
    } else {
      if (!this.ownedRopes.has(id)) return false;
      this.player.setLoadout(this.player.magnet, this.ropeFor(id));
    }
    this.save();
    return true;
  }

  /**
   * Единственная точка выдачи покупки.
   *
   * Сюда же будет приходить подтверждение от сервера после оплаты Stars:
   * сервер проверяет платёж и вызывает grantPurchase, а клиентские buy*()
   * только просят открыть оплату. Поэтому выдача не зависит от localStorage.
   */
  grantPurchase(kind, id) {
    switch (kind) {
      case 'magnet':
        if (!magnetDef(id)) return false;
        this.ownedMagnets.add(id);
        this.player.setLoadout(this.magnetFor(id), this.player.rope);
        break;
      case 'rope':
        if (!ropeDef(id)) return false;
        this.ownedRopes.add(id);
        this.player.setLoadout(this.player.magnet, this.ropeFor(id));
        break;
      case 'gear': {
        const gear = gearDef(id);
        if (!gear) return false;
        this.ownedGear.add(id);
        if (id === 'gear_jacket') this.health = Math.min(this.maxHealth, this.health + 20);
        if (id === 'gear_sneakers') this.health = Math.min(this.maxHealth, this.health + 10);
        this.health = Math.min(this.health, this.maxHealth);
        break;
      }
      case 'vessel': {
        if (!vesselDef(id)) return false;
        this.ownedVessels.add(id);
        this.vesselId = id;
        const skin = this.skinForVessel(id);
        if (skin) this.skinId = skin.id;
        this.boat = true;
        this.aboard = true;
        break;
      }
      case 'skin':
        if (!vesselSkinDef(id)) return false;
        this.ownedSkins.add(id);
        this.skinId = id;
        break;
      case 'food': {
        const food = foodDef(id);
        if (!food) return false;
        this.knownFood.add(id);
        this.health = clamp(this.health + food.health, 0, this.maxHealth);
        break;
      }
      case 'location':
        this.unlocked.add(id);
        this.selectedId = id;
        break;
      default:
        return false;
    }

    this.save();
    return true;
  }

  /** Покупка магнита или верёвки (сразу надеваем). */
  buyGear(kind, id) {
    const def = kind === 'magnet' ? magnetDef(id) : ropeDef(id);
    const owned = kind === 'magnet' ? this.ownedMagnets : this.ownedRopes;
    if (!def) return false;

    if (owned.has(id)) {
      this.equip(kind, id);
      this.ui.refreshShop();
      this.ui.refreshLoadout();
      this.audio.ui();
      return true;
    }

    const price = priceOf(id);
    if (this.coins < price) {
      this.ui.toast(`Не хватает ${price - this.coins} монет`, 1800);
      this.audio.fail();
      return false;
    }

    this.coins -= price;
    this.grantPurchase(kind, id);
    this.ui.updateMoney(this.coins);
    this.ui.refreshShop();
    this.ui.refreshLoadout();
    this.audio.buy();
    this.ui.toast(`Куплено: ${def.name}`, 1600);
    this.haptic('success');
    return true;
  }

  /** Покупка рожка патронов для подводного ружья. */
  buyAmmo(id = 'ammo_harpoon') {
    const item = AMMO_ITEMS.find((a) => a.id === id);
    if (!item) return false;
    if (this.infiniteAmmo) {
      this.ui.toast('Бесконечные патроны уже действуют', 1800);
      this.audio.ui();
      return false;
    }
    const price = priceOf(id);
    if (this.coins < price) {
      this.ui.toast(`Не хватает ${price - this.coins} монет`, 1800);
      this.audio.fail();
      return false;
    }
    this.coins -= price;
    this.harpoonAmmo += item.pack || 5;
    this.save();
    this.ui.updateMoney(this.coins);
    this.ui.refreshShop();
    this.audio.buy();
    this.haptic('success');
    this.ui.toast(`Куплено: патроны +${item.pack} шт. В запасе ${this.harpoonAmmo}`, 2200);
    return true;
  }

  /** Покупка судна: лодка, катер, яхта или корабль. */
  buyVessel(id) {
    const def = vesselDef(id);
    if (!def) return false;

    if (this.ownedVessels.has(id)) {
      this.vesselId = id;
      const skin = this.skinForVessel(id);
      if (skin) this.skinId = skin.id;
      this.save();
      this.ui.refreshShop();
      this.ui.refreshLoadout();
      this.audio.ui();
      return true;
    }

    const price = priceOf(id);
    if (this.coins < price) {
      this.ui.toast(`Не хватает ${price - this.coins} монет`, 1800);
      this.audio.fail();
      return false;
    }

    this.coins -= price;
    this.grantPurchase('vessel', id);
    this.ui.updateMoney(this.coins);
    this.ui.refreshShop();
    this.ui.refreshLoadout();
    this.audio.buy();
    this.ui.toast(`${def.name}: +${Math.round(def.rangeBonus * 100)}% к дальности`, 2200);
    this.haptic('success');
    return true;
  }

  /** Выбрать судно в лоадауте. */
  selectVessel(id) {
    if (!this.ownedVessels.has(id)) return false;
    this.vesselId = id;
    const skin = this.skinForVessel(id);
    if (skin) this.skinId = skin.id;
    this.save();
    this.ui.refreshShop();
    this.ui.refreshLoadout();
    this.audio.ui();
    return true;
  }

  /** Покупка косметического скина судна за монеты. */
  buyVesselSkin(id) {
    const skin = vesselSkinDef(id);
    if (!skin) return false;
    if (!this.ownedVessels.has(skin.vesselId)) {
      const vessel = vesselDef(skin.vesselId);
      this.ui.toast(`Сначала купи «${vessel ? vessel.name : 'судно'}» в разделе «Транспорт»`, 2400);
      this.audio.fail();
      return false;
    }
    if (this.ownedSkins.has(id)) return this.selectVesselSkin(id);

    const price = priceOf(id);
    if (this.coins < price) {
      this.ui.toast(`Не хватает ${price - this.coins} монет`, 1800);
      this.audio.fail();
      return false;
    }

    this.coins -= price;
    this.grantPurchase('skin', id);
    this.ui.updateMoney(this.coins);
    this.ui.refreshShop();
    this.ui.refreshLoadout();
    this.audio.buy();
    this.ui.toast(`Куплен скин: ${skin.name}. Только вид — характеристики судна прежние`, 2300);
    this.haptic('success');
    return true;
  }

  /** Надеть купленный скин судна. */
  selectVesselSkin(id) {
    if (!this.ownedSkins.has(id)) return false;
    this.skinId = id;
    this.save();
    this.ui.refreshShop();
    this.ui.refreshLoadout();
    this.audio.ui();
    return true;
  }

  /** Сесть в судно или выйти на берег/мост. */
  toggleAboard() {
    this.cancelAim();
    if (!this.vessel) {
      // На Цнянке без флота садятся на купленный велосипед.
      if (this.isLake && this.bikeOwned) return this.toggleBike();
      this.ui.toast('Сначала купи судно в магазине', 1700);
      this.audio.fail();
      return false;
    }
    if (!this.aboard && this.isReading) {
      this.ui.toast(`Сначала дочитай книгу: ещё ${Math.ceil(this.readingT)} сек.`, 2200);
      this.audio.fail();
      return false;
    }
    // На Водопадах Минска патруль не пускает на воду при слабом здоровье.
    if (!this.aboard && this.location.id === 'minsk' && this.health <= this.maxHealth * 0.5) {
      this.ui.toast('Патруль МЧС: здоровье должно быть больше 50% — лови только с берега', 3200);
      this.audio.fail();
      return false;
    }
    // На Цнянке в лодку садятся только с берега или с острова, не в пути.
    if (this.isLake && this.lake.moving) return false;
    // Герой на велосипеде: эта кнопка снимает его с велосипеда.
    if (this.isLake && this.aboard && this.lake.riding === 'bike') return this.toggleBike();
    this.aboard = !this.aboard;
    if (this.aboard) this.boat = true;
    if (this.isLake) this.lake.riding = this.aboard ? 'boat' : '';
    this.patrol.checkT = this.aboard && this.location.id === 'minsk' ? 1.2 : 3.5;
    this.applyLocationGeometry();
    this.flour = [];
    this.flourTimer = 1.6;
    this.books = [];
    this.bookTimer = 2.4;
    this.save();
    this.ui.refreshLoadout();
    this.audio.ui();
    this.ui.toast(
      this.aboard ? `${this.vessel.name} на воде — можно плыть` : 'Ты снова на берегу',
      1800
    );
    return true;
  }

  /** Купленный складной велосипед для дамбы на Цнянке. */
  get bikeOwned() {
    return this.ownedGear.has('gear_bicycle');
  }

  /**
   * Герой едет по дамбе на велосипеде.
   *
   * Раньше проверялось «нет купленного судна», поэтому после покупки лодки
   * велосипед на Цнянке больше не использовался. Теперь решает то, на чём
   * герой едет сейчас.
   */
  get onBike() {
    return this.isLake && this.aboard && this.bikeOwned && this.lake.riding === 'bike';
  }

  /** Сесть на велосипед или сойти с него. */
  toggleBike() {
    this.cancelAim();
    if (!this.bikeOwned) {
      this.ui.toast('Сначала купи велосипед в магазине', 1700);
      this.audio.fail();
      return false;
    }
    if (!this.isLake) {
      this.ui.toast('Велосипед пригодится на дамбе Цнянки', 2000);
      this.audio.fail();
      return false;
    }
    if (this.lake.moving) return false;

    this.aboard = !this.aboard;
    this.lake.riding = this.aboard ? 'bike' : '';
    if (this.aboard) this.boat = true;
    this.applyLocationGeometry();
    this.save();
    this.ui.refreshLoadout();
    this.ui.updateSail();
    this.audio.ui();
    this.ui.toast(
      this.aboard ? 'Сел на велосипед: жми ◀ ▶, чтобы ехать по дамбе' : 'Велосипед оставлен у берега',
      2200
    );
    return true;
  }

  /** Плавание: -1 влево, +1 вправо, 0 — стоп. На Цнянке — переправа. */
  sail(dir) {
    if (this.isReading) return;
    if (this.isLake) {
      if (dir !== 0) this.lakeTravel(dir);
      return;
    }
    this.sailDir = this.aboard ? dir : 0;
  }

  /** Еда покупается и сразу съедается — меняет здоровье. */
  eatFood(id) {
    const food = foodDef(id);
    if (!food) return false;
    const price = priceOf(id);
    if (this.coins < price) {
      this.ui.toast(`Не хватает ${price - this.coins} монет`, 1800);
      this.audio.fail();
      return false;
    }

    this.coins -= price;
    const before = this.health;
    const firstTime = !this.knownFood.has(food.id);
    this.grantPurchase('food', id);
    const delta = this.health - before;
    this.ui.updateMoney(this.coins);
    this.ui.updateHealth();
    this.ui.refreshShop();
    this.ui.refreshLoadout();

    if (food.health > 0) {
      this.audio.buy();
      this.ui.toast(`${food.name}: +${delta} здоровья${firstTime ? ' — теперь эффект известен' : ''}`, 1900);
      this.haptic('success');
    } else {
      this.audio.fail();
      this.ui.toast(`${food.name}: ${delta} здоровья. Это вредно!`, 2100);
      this.haptic('error');
    }
    return true;
  }

  /** Покупка одежды: эффект постоянный, надевается сразу. */
  buyEquipment(id) {
    const gear = gearDef(id);
    if (!gear || this.ownedGear.has(gear.id)) return false;
    const price = priceOf(id);
    if (this.coins < price) {
      this.ui.toast(`Не хватает ${price - this.coins} монет`, 1800);
      this.audio.fail();
      return false;
    }

    this.coins -= price;
    this.grantPurchase('gear', gear.id);
    this.ui.updateMoney(this.coins);
    this.ui.updateHealth();
    this.ui.refreshShop();
    this.ui.refreshLoadout();
    this.audio.buy();
    this.ui.toast(`Куплено: ${gear.name}. ${gear.effect}`, 2300);
    this.haptic('success');
    return true;
  }

  /** Заброс отнимает силы. В резиновых сапогах здоровье не уменьшается. */
  spendHealthForCast() {
    if (this.ownedGear.has('gear_boots') || this.hasGemItem('gear_boots')) return;
    if (this.hasGemItem('cloak_magic')) return;
    if (this.waterGuard) return;
    const cost = WORLD.healthPerCast;
    this.health = Math.max(0, this.health - cost);
    this.save();
  }

  // --- карта -------------------------------------------------------------

  selectLocation(id) {
    this.selectedId = locationDef(id).id;
    this.save();
    this.ui.refreshMap();
    this.audio.ui();
  }

  /** Открыть локацию за монеты или Telegram Stars (с учётом требования лодки). */
  unlockLocation(id) {
    const loc = locationDef(id);
    if (this.unlocked.has(loc.id)) return true;

    if (currencyOf(loc.id) === 'stars') return this.unlockLocationStars(loc);

    if (loc.requiresBoat && !this.boat && !this.hasGemItem('all_locations') && !this.god) {
      this.ui.toast(`Нужна лодка — купите её в магазине`, 2200);
      this.audio.fail();
      return false;
    }
    const price = priceOf(loc.id);
    if (this.coins < price) {
      this.ui.toast(`Не хватает ${price - this.coins} монет`, 1800);
      this.audio.fail();
      return false;
    }

    this.coins -= price;
    this.grantPurchase('location', loc.id);
    this.ui.updateMoney(this.coins);
    this.ui.refreshMap();
    this.audio.buy();
    this.ui.toast(`Открыто: ${loc.name}`, 2200);
    this.haptic('success');
    return true;
  }

  /** Открыть уровень за Telegram Stars (например, Пляж Занзибара за 100 ⭐). */
  async unlockLocationStars(loc) {
    const price = priceOf(loc.id);
    if (this.god) {
      this.unlocked.add(loc.id);
      this.save();
      this.ui.refreshMap();
      this.audio.buy();
      this.ui.toast(`👑 Выдано: ${loc.name}`, 1700);
      return true;
    }
    if (this.payingLocation) return false;
    if (!isOnline()) {
      this.ui.toast(`«${loc.name}» открывается за ${price} ⭐ Telegram Stars — зайди в игру через Telegram`, 3000);
      this.audio.fail();
      return false;
    }
    this.payingLocation = true;
    try {
      this.ui.toast(`Открываю оплату: ${price} ⭐…`, 1800);
      const status = await buyLocationStars(loc.id);
      this.applyWallet(getWallet());
      this.ui.refreshMap();
      if (status === 'paid') {
        this.audio.buy();
        this.haptic('success');
        this.ui.toast(`🗺 Открыто: ${loc.name} за ${price} ⭐`, 2600);
        return true;
      }
      this.ui.toast(status === 'cancelled' ? 'Оплата отменена' : 'Оплата не прошла', 1800);
      this.audio.fail();
      return false;
    } catch (e) {
      if (e.data && e.data.wallet) this.applyWallet(e.data.wallet);
      this.ui.refreshMap();
      this.ui.toast(
        e.data && e.data.error === 'already'
          ? `«${loc.name}» уже открыт`
          : 'Не удалось создать счёт. Попробуй ещё раз',
        2400
      );
      this.audio.fail();
      return false;
    } finally {
      this.payingLocation = false;
    }
  }

  /** Главная кнопка на карте. */
  mapAction() {
    const loc = this.selectedLocation;
    if (!this.unlocked.has(loc.id)) {
      const ok = this.unlockLocation(loc.id);
      if (ok) this.ui.refreshMap();
      return;
    }
    this.travelTo(loc.id);
  }

  travelTo(id) {
    const loc = locationDef(id);
    if (!this.unlocked.has(loc.id)) return;
    if (loc.requiresBoat && !this.boat && !this.hasGemItem('all_locations') && !this.god) return;
    this.locationId = loc.id;
    this.selectedId = loc.id;
    this.enterLocation();
  }

  openShop(fromPlay = false) {
    const prev = this.state;
    if (prev !== 'shop') {
      // С карты локации (игра, экран результата) возвращаем на ту же карту,
      // а не на главную страницу. В меню снаряжения возвращаем в меню.
      const inLocation = prev !== 'menu' && prev !== 'map';
      this.shopReturn = prev === 'menu' ? 'menu' : inLocation || fromPlay ? 'play' : 'map';
    }
    this.cancelAim();
    this.state = 'shop';
    this.magnet.visible = false;
    this.ui.showShop();
  }

  /** Магазин прямо из игры — после закрытия возвращаемся к забросу. */
  openShopFromHud() {
    if (this.state === 'shop') return;
    if (this.state !== 'aim' && this.state !== 'result') {
      this.ui.toast('Сначала вытяни снасть', 1500);
      return;
    }
    this.openShop(true);
  }

  closeShop() {
    if (this.shopReturn === 'menu') {
      this.state = 'menu';
      this.ui.showLoadout();
    } else if (this.shopReturn === 'play') {
      this.resumePlay();
    } else {
      this.state = 'map';
      this.ui.showMap();
    }
  }

  /** Вернуться к забросу после магазина, не теряя снасть и место. */
  resumePlay() {
    this.applyLocationGeometry();
    this.state = 'aim';
    this.aimPointer = null;
    this.sailDir = 0;
    this.walkDir = 0;
    this.flight = null;
    this.fx = [];
    this.haul = [];
    this.attachedWeight = 0;
    this.ropeBroken = false;
    this.tension = 0;
    this.shake = 0;
    this.lootDone = false;
    this.magnet.visible = true;
    this.magnet.inWater = false;
    this.magnet.x = this.scene.handX;
    this.magnet.y = this.scene.handY;
    this.ui.showPlay();
    this.ui.updateMoney(this.coins);
    this.ui.updateHealth();
    this.ui.setWeight(0, this.ropeCapacity, false);
    this.ui.setPull('hidden');
    this.ui.updateSail();
    this.ui.updateWalk();
  }

  toMap() {
    this.waterLevelId = null;
    this.cancelAim();
    this.stopZanzibarRound();
    this.stopMirRound();
    this.state = 'map';
    this.magnet.visible = false;
    this.ropeBroken = false;
    this.aimPointer = null;
    this.shake = 0;
    this.tension = 0;
    this.fx = [];
    this.haul = [];
    this.sailDir = 0;
    this.walkDir = 0;
    if (this.isLake) {
      this.lake.moving = 0;
      this.lake.travelT = 1;
    }
    this.trash = [];
    this.flour = [];
    this.books = [];
    this.readingT = 0;
    this.applyLocationGeometry();
    this.resetBeaver();
    this.river.setLocation(this.location);
    this.river.reset();
    this.ui.setPull('hidden');
    this.ui.setWeight(0, this.ropeCapacity, false);
    this.ui.setReading(0);
    this.ui.showMap();
  }

  // =========================================================================
  //  Геометрия сцены
  // =========================================================================

  resize() {
    const info = this.renderer.resize();
    // Мир фиксированный: 1200×900 минимум, камера показывает его часть.
    const worldW = info.worldW;
    const worldH = info.worldH;

    const waterY = worldH * WORLD.waterLine;
    // Цнянка — мелководное озеро: дно заметно выше, чем в реках.
    const bedY =
      this.location.id === 'tsnyansk'
        ? waterY + (worldH * WORLD.bedLine - waterY) * 0.68
        : worldH * WORLD.bedLine;
    const bankY = waterY - 14;
    // Занзибар: берег шире, по нему идёт длинный мост — есть куда отойти.
    const shoreX =
      this.location.id === 'zanzibar'
        ? clamp(worldW * 0.24, 220, 360)
        : clamp(worldW * WORLD.shoreFrac, WORLD.shoreMin, WORLD.shoreMax);
    const playerX = Math.max(46, shoreX - 46);
    const waterW = Math.max(130, worldW - shoreX - 20);

    this.scene = {
      worldW,
      worldH,
      waterY,
      bedY,
      bankY,
      shoreX,
      playerX,
      feetY: bankY,
      handX: playerX + 26,
      handY: bankY - 62,
      waterW,
      mode: 'shore',
    };

    // Озеро: границы воды и остров — нужны и физике находок.
    if (this.location.id === 'tsnyansk') {
      this.scene.island = this.lakeIsland();
      this.scene.waterRight = this.lakeBeachEdge();
    }

    if (this.zanzibar) {
      this.zanzibar.baseWaterY = this.scene.waterY;
      if (this.zanzibar.active) {
        this.scene.waterY = this.zanzibar.baseWaterY - this.zanzibar.tide * 62;
      }
    }
    this.applyLocationGeometry();

    if (!this.river) {
      this.river = new River(this.scene, this.location);
      this.river.reset();
    } else {
      this.river.resize(this.scene);
    }
    this.river.luck = this.luckBoost;

    if (this.state === 'menu' || this.state === 'aim') {
      this.magnet.x = this.scene.handX;
      this.magnet.y = this.scene.handY;
    } else {
      this.magnet.x = clamp(this.magnet.x, this.scene.shoreX + 16, this.scene.worldW - 20);
    }

    if (this.ui) {
      this.ui.updateMoney(this.coins);
      this.ui.updateSail();
    }

    // Первый расчёт сцены: расставляем бобра на воде.
    if (!this.beaver.x) this.resetBeaver();
  }

  /** Где сейчас точка заброса: берег, мост, борт судна или остров. */
  applyLocationGeometry() {
    const s = this.scene;
    if (!s) return;
    s.jumpLift = 0;

    // Ширина берега зависит от локации: на Занзибаре длинный мост.
    const shoreX =
      this.location.id === 'zanzibar'
        ? clamp(s.worldW * 0.24, 220, 360)
        : clamp(s.worldW * WORLD.shoreFrac, WORLD.shoreMin, WORLD.shoreMax);
    if (Math.abs(s.shoreX - shoreX) > 0.01) {
      s.shoreX = shoreX;
      s.waterW = Math.max(130, s.worldW - shoreX - 20);
    }

    // Мирский замок: стены и ворота (0), лабиринт Оружейной (1).
    if (this.isMir && this.mir) {
      const m = this.mir;
      s.mode = 'mir';
      s.facing = 1;
      if (m.room === 0) {
        if (m.playerX == null) m.playerX = s.worldW * 0.36;
        s.playerX = clamp(m.playerX, 40, s.worldW - 44);
        s.feetY = s.waterY - 132; // верх стены замка
      } else if (m.room === 1) {
        const span = s.worldW - 100;
        s.playerX = clamp(50 + m.labX * span, 46, s.worldW - 46);
        // Верхний ход — сухая галерея, нижний — лабиринт под водой (в маске).
        s.feetY = m.labRoute === 0 ? s.waterY - 84 : s.bedY - 10;
      } else if (m.room === 2 && m.bridge && m.bridge.on) {
        // Герой стоит на движущемся мосту: он подвозит к дальнему зеркалу.
        s.playerX = s.shoreX + s.waterW * (0.05 + 0.68 * m.bridge.t);
        s.feetY = s.waterY - 4;
      } else if (m.room === 3 && m.bridge3 && m.bridge3.on) {
        // Спальня: герой сам ходит по мосту ◀ ▶.
        s.playerX = s.shoreX + s.waterW * (0.04 + 0.66 * clamp(m.bridge3.pos, 0, 1));
        s.feetY = s.waterY - 4;
      } else {
        s.playerX = Math.max(46, s.shoreX - 46);
        s.feetY = s.bankY;
      }
      s.handX = s.playerX + 26;
      s.handY = s.feetY - 62;
      this.player.bindScene(s);
      return;
    }

    if (this.isLake) {
      const l = this.lake;
      const island = this.lakeIsland();
      // Лодка — только когда герой именно в лодке, а не на велосипеде.
      if (this.aboard && this.vessel && l.riding === 'boat') {
        s.mode = 'boat';
        s.facing = 1;
        s.playerX = this.boatPosX();
        s.feetY = s.waterY + 10;
        s.handX = s.playerX + 22;
        s.handY = s.waterY - 44;
      } else if (l.moving) {
        // Переправа на велосипеде идёт по дамбе у самой воды.
        s.mode = 'lake';
        s.facing = l.moving > 0 ? 1 : -1;
        s.playerX = this.lakePosX();
        s.feetY = s.waterY - 2;
        s.handX = s.playerX + s.facing * 26;
        s.handY = s.bankY - 62;
      } else if (l.stop === 1) {
        s.mode = 'lake';
        s.facing = 1;
        s.playerX = island.x - island.w * 0.42;
        s.feetY = island.topY;
        s.handX = s.playerX + 26;
        s.handY = s.feetY - 62;
      } else if (l.stop === 2) {
        s.mode = 'lake';
        s.facing = -1;
        s.playerX = this.lakeBeachEdge() + 26;
        s.feetY = s.bankY;
        s.handX = s.playerX - 26;
        s.handY = s.bankY - 62;
      } else {
        s.mode = 'shore';
        s.playerX = Math.max(46, s.shoreX - 46);
        s.feetY = s.bankY;
        s.facing = 1;
        s.handX = s.playerX + 26;
        s.handY = s.bankY - 62;
      }
      this.player.bindScene(s);
      return;
    }

    if (this.aboard && this.vessel) {
      s.mode = 'boat';
      s.facing = 1;
      s.playerX = this.boatPosX();
      s.feetY = s.waterY + 10;
      s.handX = s.playerX + 22;
      s.handY = s.waterY - 44;
    } else if (this.location.id === 'amsterdam') {
      s.mode = 'bridge';
      const nearX = s.shoreX + s.waterW * 0.1;
      const farX = s.worldW - 124;
      if (this.quest.crossed) {
        // После ребуса герой ходит по мосту; лицом всегда к воде.
        s.playerX = lerp(nearX, farX, clamp(this.bridgePos, 0, 1));
        s.facing = this.bridgePos < 0.5 ? 1 : -1;
      } else {
        s.playerX = nearX;
        s.facing = 1;
      }
      s.feetY = s.bankY;
      s.handX = s.playerX + s.facing * 26;
      s.handY = s.bankY - 62;
    } else if (this.isZanzibar && this.zanzibar) {
      s.mode = 'shore';
      const defX = Math.max(46, s.shoreX - 46);
      const z = this.zanzibar;
      const u = z.under;
      s.playerX = clamp(
        z.playerX != null ? z.playerX : defX,
        20,
        s.shoreX + 280
      );
      s.facing = 1;
      s.feetY = s.bankY;
      if (this.state === 'zunder' && u) {
        s.playerX = u.x;
        s.facing = u.dir < 0 ? -1 : 1;
        const kk = u.k * u.k * (3 - 2 * u.k);
        s.feetY = lerp(s.bankY - 2, s.bedY - 6, kk);
      }
      s.handX = s.playerX + 26;
      s.handY = s.feetY - 62;
    } else {
      s.mode = 'shore';
      s.playerX = Math.max(46, s.shoreX - 46);
      s.feetY = s.bankY;
      s.facing = 1;
      s.handX = s.playerX + 26;
      s.handY = s.bankY - 62;
    }

    // Своровские болота: герой может стоять на кочке посреди воды.
    if (this.isSwamp && this.swamp && this.swamp.perch >= 0 && !this.aboard) {
      const h = this.swampHummocks()[this.swamp.perch];
      if (h) {
        s.mode = 'shore';
        s.facing = 1;
        s.playerX = h.x - 26;
        s.feetY = h.top - 2;
        s.handX = h.x + 6;
        s.handY = h.top - 60;
      }
    }

    this.player.bindScene(s);
  }

  /** Позиция судна по горизонтали (доля 0..1 ширины воды). */
  boatPosX() {
    const s = this.scene;
    if (this.isLake) return this.lakePosX();
    return clamp(s.shoreX + 54 + this.boatT * (s.waterW - 108), s.shoreX + 46, s.worldW - 54);
  }

  /** Колесо мельницы: на нём висит глиняная табличка. */
  millWheel() {
    const s = this.scene;
    return {
      x: s.worldW - Math.max(170, s.worldW * 0.3),
      y: s.waterY - 22,
      r: Math.max(84, Math.min(116, s.worldW * 0.21)),
      angle: this.time * 0.22,
    };
  }

  /** Сом лежит на дне и охраняет маску мельника. */
  catfishPos() {
    const s = this.scene;
    return { x: s.shoreX + s.waterW * 0.57, y: s.bedY - 26 };
  }

  // =========================================================================
  //  Своровские болота: бобр-плотник, кочки с клюквой, ольхи с находками
  // =========================================================================

  /** Свежее состояние болота: брёвна, кочки, вороны, запасы в водорослях. */
  makeSwampState() {
    const sw = {
      perch: -1,
      jump: null,
      logs: [],
      logTimer: 8 + Math.random() * 4,
      gnawT: 0,
      gnawSoundT: 0.8,
      eaten: [0, 0, 0, 0],
      berryT: 16,
      crows: [
        { x: 0.16, y: 0.18, v: 0.02, ph: 0, s: 1 },
        { x: 0.48, y: 0.1, v: 0.014, ph: 1.7, s: 0.78 },
        { x: 0.74, y: 0.22, v: 0.024, ph: 3.1, s: 1.15 },
        { x: 0.9, y: 0.14, v: 0.017, ph: 4.4, s: 0.9 },
      ],
      croakT: 1.2,
      cawT: 4.5,
      algaeStock: [],
    };
    this.refillSwampFinds(sw);
    return sw;
  }

  /** Что лежит в водорослях: только то, что ещё не поднято. */
  refillSwampFinds(sw) {
    const q = this.quests.swamps;
    const algae = [0.12, 0.34, 0.58, 0.76, 0.9];
    const list = [];
    const push = (id, frac) => list.push({ uid: ++this.treasureUid, id, frac });
    if (!q.bell) push('treasure_bell', algae[0]);
    if (!q.millerChest) push('treasure_miller_chest', algae[1]);
    if (!q.belt) push('item_silver_belt', algae[2]);
    if (!q.bracelet) push('item_alder_bracelet', algae[3]);
    if (!q.toolbox) push('item_carpenter_box', algae[3] + 0.016);
    if (!q.moto) push('item_minsk_moto', 0.48);
    push('item_algae_chest', algae[4] - 0.022);
    push('item_algae_jewelry', algae[4] + 0.022);
    sw.algaeStock = list;
    return list;
  }

  /** Кочки: по ним прыгают, на двух растёт клюква. */
  swampHummocks() {
    const s = this.scene;
    if (!s) return [];
    return [0.17, 0.3, 0.43, 0.56].map((frac, i) => ({
      frac,
      x: s.shoreX + s.waterW * frac,
      r: i % 2 ? 32 : 38,
      top: s.waterY - (9 + (i % 3) * 3),
      berry: i >= 2,
      i,
    }));
  }

  /** Две ольхи: на одной подкова, на другой табличка с ребусом. */
  swampTrees() {
    const s = this.scene;
    if (!s) return [];
    return [
      { x: s.shoreX + s.waterW * 0.22, h: 225, thick: 14, lean: -8 },
      { x: s.shoreX + s.waterW * 0.64, h: 255, thick: 17, lean: 10 },
    ];
  }

  swampHorseshoePos() {
    const t = this.swampTrees()[0];
    if (!t || !this.scene) return { x: 0, y: 0, r: 22 };
    return { x: t.x + 20, y: this.scene.waterY - t.h * 0.42, r: 22 };
  }

  swampTabletPos() {
    const t = this.swampTrees()[1];
    if (!t || !this.scene) return { x: 0, y: 0, w: 54, h: 40 };
    return { x: t.x - 18, y: this.scene.waterY - t.h * 0.46, w: 54, h: 40 };
  }

  swampCranberryPos(i) {
    const h = this.swampHummocks()[i];
    if (!h) return { x: 0, y: 0, r: 18 };
    return { x: h.x, y: h.top - 14, r: 18 };
  }

  /** Центр водорослей: по нему рисуются заросли и лежат находки. */
  swampAlgae() {
    const s = this.scene;
    if (!s) return [];
    return [0.12, 0.34, 0.58, 0.76, 0.9].map((frac, i) => ({
      frac,
      x: s.shoreX + s.waterW * frac,
      w: clamp(s.waterW * 0.07, 34, 78),
      i,
    }));
  }

  /** Нажатия на болоте: брёвна, подкова, табличка, клюква и кочки. */
  tapSwampProp(x, y) {
    if (!this.isSwamp || this.state !== 'aim') return false;
    const s = this.scene;
    const sw = this.swamp;
    if (!sw) return false;
    // Пока герой в воздухе, не принимаем новые тапы по болоту.
    if (sw.jump) return true;

    // Бревно бобра на воде: магнит сталкивает его, и заброс снова свободен.
    for (let i = sw.logs.length - 1; i >= 0; i--) {
      const l = sw.logs[i];
      const lx = s.shoreX + s.waterW * l.frac;
      if (Math.abs(x - lx) < 46 && Math.abs(y - s.waterY) < 30) {
        if (Math.abs(lx - s.handX) > 300) {
          this.ui.toast('Бревно далеко: подойди по кочкам ближе', 1800);
          return true;
        }
        sw.logs.splice(i, 1);
        this.swampQuest.logPushed = true;
        this.addSplash(lx, s.waterY, 0.5);
        this.addSparks(lx, s.waterY, 8, '#d8c9a0');
        this.audio.splash(false);
        this.save();
        this.ui.refreshLoadout();
        this.ui.toast('Магнит столкнул бревно — вода свободна', 2000);
        return true;
      }
    }

    // Золотая подкова на ольхе.
    const hs = this.swampHorseshoePos();
    if (!this.swampQuest.horseshoe && Math.hypot(x - hs.x, y - hs.y) < 32) {
      this.takeSwampHorseshoe();
      return true;
    }

    // Табличка с ребусом на второй ольхе.
    const tp = this.swampTabletPos();
    if (
      x > tp.x - tp.w / 2 - 12 &&
      x < tp.x + tp.w / 2 + 12 &&
      y > tp.y - tp.h / 2 - 12 &&
      y < tp.y + tp.h / 2 + 12
    ) {
      this.takeSwampTablet();
      return true;
    }

    // Клюква: едят, только стоя на этой кочке. Тап по ягодам с берега или
    // с соседней кочки сначала приводит героя на неё.
    const hums = this.swampHummocks();
    for (let i = 0; i < hums.length; i++) {
      if (!hums[i].berry) continue;
      const cp = this.swampCranberryPos(i);
      if (
        sw.perch === i &&
        sw.eaten[i] < 3 &&
        Math.abs(x - cp.x) < 30 &&
        Math.abs(y - cp.y) < 30
      ) {
        this.eatCranberries(i);
        return true;
      }
    }

    // Прыжок на кочку и обратно на берег. Зона тапа шире самого мха,
    // чтобы срабатывали и трава, и ягоды, и основание кочки.
    for (const h of hums) {
      if (
        Math.abs(x - h.x) < h.r + 16 &&
        y > h.top - 46 &&
        y < s.waterY + 50
      ) {
        this.jumpToHummock(h.i);
        return true;
      }
    }
    if (sw.perch >= 0 && x < s.shoreX + 26 && y > s.bankY - 60) {
      this.jumpToHummock(-1);
      return true;
    }
    return false;
  }

  jumpToHummock(i) {
    const sw = this.swamp;
    if (!sw) return;
    if (sw.jump) return;
    if (this.aboard) {
      this.ui.toast('Сойди с судна на берег — и прыгай по кочкам', 2000);
      this.audio.fail();
      return;
    }
    if (i >= 0 && i === sw.perch) {
      this.ui.toast('Ты уже на этой кочке. Тапни по соседней', 1600);
      return;
    }
    const s = this.scene;
    const hums = this.swampHummocks();
    const from = sw.perch >= 0 && hums[sw.perch] ? hums[sw.perch].x : s.playerX + 26;
    if (i >= 0) {
      const h = hums[i];
      if (!h) return;
      // Дальность прыжка масштабируется вместе с водой: на широком экране
      // кочки стоят дальше друг от друга, и фиксированные 290 юнитов
      // не давали перепрыгнуть даже через одну.
      const maxJump = Math.max(170, s.waterW * 0.36);
      if (Math.abs(h.x - from) > maxJump) {
        this.audio.fail();
        this.ui.toast('Слишком далеко: прыгай по ближайшим кочкам', 2000);
        return;
      }
    }

    const fromX = s.playerX;
    const fromY = s.feetY;
    const h = i >= 0 ? hums[i] : null;
    const toX = h ? h.x - 26 : Math.max(46, s.shoreX - 46);
    const toY = h ? h.top - 2 : s.bankY;

    sw.perch = i;
    this.cancelAim();
    this.applyLocationGeometry();
    s.playerX = fromX;
    s.feetY = fromY;
    s.jumpLift = 0;
    s.handX = fromX + 26;
    s.handY = fromY - 62;
    this.player.bindScene(s);
    this.magnet.x = s.handX;
    this.magnet.y = s.handY;
    sw.jump = {
      t: 0,
      dur: 0.4,
      fromX,
      fromY,
      toX,
      toY,
      arc: h ? 44 : 26,
      splashX: h ? h.x : null,
    };
    this.haptic('light');
    this.updateAimHint();
    if (h) {
      this.ui.toast('Прыжок на кочку. С неё удобнее забрасывать и есть клюкву', 2200);
    } else {
      this.ui.toast('Ты спрыгнул на берег', 1600);
    }
  }

  eatCranberries(i) {
    const sw = this.swamp;
    if (!sw) return;
    if (this.health >= this.maxHealth) {
      this.ui.toast('Сил и так полно — клюкву оставь на потом', 1800);
      this.audio.plop();
      return;
    }
    sw.eaten[i] = (sw.eaten[i] || 0) + 1;
    this.health = clamp(this.health + 7, 0, this.maxHealth);
    this.swampQuest.cranberry = true;
    this.updateAimHint();
    this.save();
    const cp = this.swampCranberryPos(i);
    this.addText(cp.x, cp.y - 18, '+7 HP', '#e8f0a0', 14, 1.6);
    this.addSparks(cp.x, cp.y, 7, '#c83a3a');
    this.audio.buy();
    this.ui.updateHealth();
    this.ui.refreshLoadout();
    this.ui.toast('Клюква кислая, но силы вернула: +7 здоровья', 2200);
  }

  takeSwampHorseshoe() {
    const q = this.swampQuest;
    if (q.horseshoe) return;
    q.horseshoe = true;
    const hs = this.swampHorseshoePos();
    this.coins += 1200;
    this.save();
    this.ui.updateMoney(this.coins);
    this.ui.refreshLoadout();
    this.addSparks(hs.x, hs.y, 16, '#ffd257');
    this.addText(hs.x, hs.y - 26, 'ПОДКОВА +1200', '#ffe08a', 15, 2.2);
    this.audio.clank(3);
    this.audio.buy();
    this.haptic('success');
    this.ui.toast('Магнит снял с ольхи золотую подкову: +1 200 монет', 3000);
  }

  takeSwampTablet() {
    const q = this.swampQuest;
    if (q.tablet) {
      this.openRiddle('yakor');
      return;
    }
    q.tablet = true;
    this.save();
    this.ui.refreshLoadout();
    const tp = this.swampTabletPos();
    this.addSparks(tp.x, tp.y, 12, '#dfe8ec');
    this.addText(tp.x, tp.y - 30, 'ТАБЛИЧКА!', '#ffe2a8', 15, 2);
    this.audio.clank(2);
    this.haptic('success');
    this.ui.toast('Магнит сдёрнул табличку с ольхи: як, кора, Р и Ь. Разгадай ребус', 3800);
    this.openRiddle('yakor');
  }

  /** Бобр валит ольху: бревно падает на воду и перехватывает заброс. */
  dropSwampLog() {
    const sw = this.swamp;
    const s = this.scene;
    if (!sw || !s) return;
    const frac = clamp(0.3 + Math.random() * 0.56, 0.08, 0.94);
    sw.logs.push({
      frac,
      dir: Math.random() < 0.5 ? -1 : 1,
      life: WORLD.swampLogLife,
      angle: (Math.random() - 0.5) * 0.22,
    });
    if (sw.logs.length > 3) sw.logs.shift();
    this.swampQuest.treeFallen = true;
    const x = s.shoreX + s.waterW * frac;
    this.addSplash(x, s.waterY, 0.8);
    this.addText(x, s.waterY - 44, 'ДЕРЕВО УПАЛО!', '#e8d8a0', 15, 2.2);
    this.audio.splash(true);
    this.haptic('light');
    this.shake = 0.28;
  }

  /** Магнит влетел в бревно — заброс потерян. */
  hitSwampLog(x) {
    this.flight = null;
    this.state = 'result';
    this.magnet.visible = false;
    this.magnet.x = x;
    this.magnet.y = this.scene.waterY;
    this.shake = 0.5;
    this.addSplash(x, this.scene.waterY, 0.6);
    this.addText(x, this.scene.waterY - 40, 'БРЕВНО!', '#ffcf8a', 18, 2);
    this.audio.fail();
    this.ui.setPull('hidden');
    this.ui.setWeight(0, this.ropeCapacity, false);
    this.ui.showResult({
      success: false,
      empty: true,
      beaver: false,
      snag: true,
      loot: [],
      weight: 0,
      price: 0,
      magnet: this.player.magnet,
      rope: this.player.rope,
      lostCost: 0,
      location: this.location,
      coins: this.coins,
      reason:
        'Бобр уронил ольху прямо на воду: бревно перехватило магнит. Пока целишься, нажми на бревно — магнит столкнёт его, и заброс снова свободен.',
      note: '',
      canCross: false,
    });
  }

  /** Жизнь болота: вороны, бобр, брёвна, клюква и болотный звук. */
  updateSwamp(dt) {
    const sw = this.swamp;
    if (!sw) return;
    const s = this.scene;

    // Клюква понемногу снова наливается — и на берегу, и на болоте.
    sw.berryT -= dt;
    if (sw.berryT <= 0) {
      sw.berryT = 16;
      for (let i = 0; i < sw.eaten.length; i++) {
        if (sw.eaten[i] > 0) sw.eaten[i] -= 1;
      }
    }

    if (!this.isSwamp) return;

    // Прыжок по кочкам: короткая дуга вместо мгновенного перемещения.
    if (sw.jump) {
      const j = sw.jump;
      j.t = Math.min(1, j.t + dt / j.dur);
      const k = j.t;
      const ease = k * k * (3 - 2 * k);
      s.playerX = lerp(j.fromX, j.toX, ease);
      s.feetY = lerp(j.fromY, j.toY, ease);
      s.jumpLift = Math.sin(k * Math.PI) * j.arc;
      s.handX = s.playerX + 26;
      s.handY = s.feetY - 62 - s.jumpLift;
      this.player.bindScene(s);
      this.magnet.x = s.handX;
      this.magnet.y = s.handY;
      if (j.t >= 1) {
        sw.jump = null;
        this.applyLocationGeometry();
        this.magnet.x = s.handX;
        this.magnet.y = s.handY;
        if (j.splashX !== null) this.addSplash(j.splashX, s.waterY, 0.32);
        this.audio.plop();
      }
    }

    for (const c of sw.crows) {
      c.x += c.v * dt;
      if (c.x > 1.12) c.x = -0.12;
      c.ph += dt * 7;
    }

    const q = this.swampQuest;
    sw.gnawT += dt;
    if (!q.beaverGone) {
      sw.logTimer -= dt;
      if (sw.logTimer <= 0) {
        sw.logTimer =
          WORLD.swampLogEvery[0] +
          Math.random() * (WORLD.swampLogEvery[1] - WORLD.swampLogEvery[0]);
        this.dropSwampLog();
      }
    } else if (sw.logs.length) {
      sw.logs = [];
    }

    for (let i = sw.logs.length - 1; i >= 0; i--) {
      const l = sw.logs[i];
      l.life -= dt;
      l.frac += l.dir * dt * 0.006;
      if (l.frac < 0.06 || l.frac > 0.95) l.dir *= -1;
      if (l.life <= 0) sw.logs.splice(i, 1);
    }

    // Живой болотный фон: кваканье лягушек, карканье ворон и работа бобра.
    sw.croakT -= dt;
    if (sw.croakT <= 0) {
      this.audio.croak();
      if (Math.random() < 0.55) this.audio.croak(0.3);
      sw.croakT = 1.4 + Math.random() * 3.4;
    }
    sw.cawT -= dt;
    if (sw.cawT <= 0) {
      this.audio.caw();
      sw.cawT = 5 + Math.random() * 7;
    }
    if (!q.beaverGone) {
      sw.gnawSoundT -= dt;
      if (sw.gnawSoundT <= 0) {
        sw.gnawSoundT = 1.4 + Math.random() * 1.8;
        this.audio.gnaw();
      }
    }
  }

  /** Подсказка управления: на болоте объясняем прыжки, пока не попробовали клюкву. */
  updateAimHint() {
    const swampTip = this.isSwamp && !this.swampQuest.cranberry;
    const show = this.casts < 2 || swampTip;
    this.ui.showAimHint(
      show,
      swampTip
        ? 'Тапни по кочке — прыжок · ягоды — еда'
        : 'Зажми игрока и потяни назад'
    );
  }

  // =========================================================================
  //  Погода: снег, дождь, мороз, жара
  // =========================================================================

  /** Новая погода при выходе с карты. Всегда не та же, что была. */
  rollWeather() {
    const loc = this.location;
    const climates = loc.climates || ['clear'];
    const pool = climates.filter((id) => !this.weather || id !== this.weather.id);
    const list = pool.length ? pool : climates;
    this.weather = weatherDef(list[Math.floor(Math.random() * list.length)]);
    this.iceHp = this.weather.ice || 0;
    this.fined = 0;
    this.swimmers = [];

    if (this.weather.swimmers) {
      const n = 2 + Math.floor(Math.random() * 2);
      for (let i = 0; i < n; i++) {
        this.swimmers.push({
          frac: 0.24 + Math.random() * 0.64,
          dir: Math.random() < 0.5 ? -1 : 1,
          speed: 0.02 + Math.random() * 0.03,
          phase: Math.random() * Math.PI * 2,
          color: ['#ff8a5b', '#5bc8ff', '#ffd05b', '#8ae08a'][i % 4],
        });
      }
    }
  }

  updateSwimmers(dt) {
    for (const s of this.swimmers) {
      s.frac += s.dir * s.speed * dt;
      if (s.frac < 0.16) {
        s.frac = 0.16;
        s.dir = 1;
      } else if (s.frac > 0.94) {
        s.frac = 0.94;
        s.dir = -1;
      }
    }
  }

  swimmerX(s) {
    return this.scene.shoreX + s.frac * this.scene.waterW;
  }

  // =========================================================================
  //  Клады на дне: фиксированное количество, уменьшается при вытягивании
  // =========================================================================

  /** Пересобрать клады локации. Вызывается при выходе с карты. */
  refillTreasures(locId) {
    const loc = locationDef(locId);
    const count = loc.treasureCount || 0;
    const snagFracs = [0.3, 0.55, 0.82];
    const list = [];

    // На Цнянке клады не могут лежать на острове и на пляже.
    const lakeFracs = [0.12, 0.24, 0.34, 0.72, 0.8, 0.88];
    for (let i = 0; i < count; i++) {
      let frac = 0.5;
      if (loc.id === 'tsnyansk') {
        frac = lakeFracs[Math.floor(Math.random() * lakeFracs.length)];
      } else {
        for (let tries = 0; tries < 24; tries++) {
          frac = 0.2 + Math.random() * 0.7;
          if (snagFracs.every((f) => Math.abs(f - frac) > 0.075)) break;
        }
      }
      list.push({ uid: ++this.treasureUid, id: loc.treasure, frac });
    }

    this.treasureStock[locId] = list;
    return list;
  }

  /** Выход с карты в локацию: новая погода, свежие клады на дне. */
  enterLocation() {
    if (this.waterLevelId && this.waterLevelId !== this.locationId) this.waterLevelId = null;
    this.stopZanzibarRound();
    this.stopMirRound();
    // Герой всегда выходит из лодки при входе на уровень: на воде он не может
    // ходить по берегу, мосту и стенам замка. Сама лодка остаётся купленной.
    this.aboard = false;
    this.sailDir = 0;
    this.rollWeather();
    this.refillTreasures(this.locationId);
    this.state = 'menu';
    this.magnet.visible = false;
    this.sailDir = 0;
    this.applyLocationGeometry();
    this.resetBeaver();
    this.resetMoray();
    this.river.setLocation(this.location);
    this.river.setSpecials({ key: null, treasures: [] });
    this.river.reset();
    if (this.location.id === 'swamps') this.swamp = this.makeSwampState();
    this.save();
    this.ui.showLoadout();
    this.ui.toast(`${this.weather.icon} ${this.weather.name}: ${this.weather.desc}`, 3200);

    // Первый уровень: короткое знакомство с задачей.
    if (this.location.id === 'fountains' && !this.fountainsQuest.coin) {
      this.ui.toast('Первый уровень: натяни магнит сильнее и перебрось через фонтан — на другой стороне лежит монета 1980 года', 4600);
    }

    // Свежие клады высыпает кладоискатель — покажем это на первом забросе.
    if (!this.quest.crossed) this.bridgePos = 0;
    this.walkDir = 0;
    this.restocker = null;
    this.trash = [];
    this.flour = [];
    this.flourTimer = 1.8;
    this.catfishFleeT = 0;
    this.books = [];
    this.readingT = 0;
    this.patrol.checkT = 3.5;
    this.patrol.fineT = 0;
    this.pikeSnap = false;
    // Свежий заход на Цнянку: утки на острове, отдыхающие на лежаках, водолаз в воде.
    this.lake = this.makeLakeState();
    // Сохранённый «на воде» герой снова садится в лодку или на велосипед.
    this.lake.riding = this.aboard ? (this.vessel ? 'boat' : this.bikeOwned ? 'bike' : '') : '';
    if (!this.lake.riding) this.aboard = false;
    this.duckDropped = false;
    this.pendingPour = this.treasuresLeft > 0;
    // Мальдивы: свежая жара, пираты за горизонтом, лебедка сложена.
    this.heat = { value: 0, warnT: 0, burnT: 0 };
    this.pirates = { active: false, timer: 24, x: 1.12, dir: -1, throwT: 1.4, bottles: [], passT: 0 };
    this.pirateQuiz = null;
    this.tow = null;
  }

  /** Передвижение по мосту после ребуса: -1 влево, +1 вправо, 0 — стоп. */
  walk(dir) {
    this.walkDir = this.canWalk ? dir : 0;
  }

  /** Кладоискатель вышел, высыпал мусор и свежие клады в воду. */
  startPour() {
    this.pendingPour = false;
    const count = this.treasuresLeft;
    if (!count) return;

    this.trash = [];
    this.restocker = { t: 0, dur: 3.8, next: 0.5, spawned: 0, x: 0, tip: 0 };
    this.ui.toast(`Кладоискатель высыпал в воду мусор и клады: ${count}`, 2800);
    this.audio.buy();
    this.haptic('light');
  }

  updateRestocker(dt) {
    const r = this.restocker;
    if (!r) return;

    r.t += dt;
    const s = this.scene;
    const dur = r.dur;
    const walkIn = Math.min(1, r.t / 0.55);
    const walkOut = r.t > dur - 0.6 ? (r.t - (dur - 0.6)) / 0.6 : 0;
    // На Амстердаме он стоит на берегу у начала моста — не перекрывает игрока.
    const onBridge = this.location.id === 'amsterdam';
    const baseX = onBridge ? s.shoreX + s.waterW * 0.3 - 34 : s.shoreX - 74;
    r.x = baseX - 46 * (1 - walkIn) - 70 * walkOut;
    r.tip = r.t > 0.55 && r.t < 3.1 ? Math.min(1, (r.t - 0.55) / 0.6) : 0;

    // Из мешка сыплются отдельные предметы — их видно до самого всплеска.
    while (r.t >= r.next && r.t < 3.1 && r.spawned < 28) {
      this.spawnTrashPiece();
      r.spawned += 1;
      r.next += 0.08;
    }

    if (r.t >= r.dur) this.restocker = null;
  }

  /** Кусок мусора из мешка кладоискателя. */
  spawnTrashPiece() {
    const r = this.restocker;
    const s = this.scene;
    if (!r || !s) return;

    const kinds = ['can', 'bottle', 'boot', 'tire', 'scrap', 'can', 'bottle', 'gold'];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    this.trash.push({
      x: r.x + 20 + Math.random() * 10,
      y: s.bankY - 70 - Math.random() * 8,
      vx: 150 + Math.random() * 120,
      vy: -200 + Math.random() * 80,
      rot: Math.random() * TAU,
      vr: (Math.random() - 0.5) * 9,
      size: 9 + Math.random() * 7,
      kind,
      phase: 'fall',
      life: 3,
      alpha: 1,
    });
  }

  updateTrash(dt) {
    const s = this.scene;
    if (!s) return;

    for (let i = this.trash.length - 1; i >= 0; i--) {
      const p = this.trash[i];
      p.life -= dt;

      if (p.phase === 'fall') {
        p.vy += 980 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;

        if (p.y >= s.waterY) {
          p.y = s.waterY;
          p.phase = 'sink';
          p.vy = 18 + Math.random() * 22;
          p.vx *= 0.18;
          p.life = 1.4 + Math.random() * 0.45;
          this.addSplash(p.x, s.waterY, 0.32);
          if (Math.random() < 0.7) this.addBubble(p.x, s.waterY + 8);
        }
      } else {
        p.vy += 80 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt * 0.35;
        p.alpha = Math.min(1, Math.max(0, p.life / 0.7));
        if (Math.random() < dt * 4) this.addBubble(p.x + (Math.random() - 0.5) * 6, p.y);
      }

      if (p.life <= 0) this.trash.splice(i, 1);
    }
  }

  /** Проверка требований задания к снасти. Возвращает текст или null. */
  gearGate(def) {
    if (!def) return null;
    if (def.id === 'item_frog_marker' && !this.minskQuest.wheelMoved) {
      return 'Колесо трактора придавило указатель — отодвинь его лебёдкой';
    }
    if (def.id === 'item_carpenter_box' && !this.swampQuest.logPushed) {
      return 'Ящик придавило бревном — оттолкни бревно магнитом';
    }
    if (!def.reqMagnet && !def.reqRope && !def.reqHealth && !def.reqGear) return null;
    const magnet = this.player.magnet ? this.player.magnet.id : '';
    const rope = this.player.rope ? this.player.rope.id : '';
    const magnetOk = !def.reqMagnet || def.reqMagnet.includes(magnet);
    const ropeOk = !def.reqRope || def.reqRope.includes(rope);
    const healthOk = !def.reqHealth || this.health > this.maxHealth * def.reqHealth;
    const gearOk = !def.reqGear || def.reqGear.every((g) => this.ownedGear.has(g));
    if (magnetOk && ropeOk && healthOk && gearOk) return null;
    return def.reqText || 'Нужна другая снасть';
  }

  radiusPx() {
    const base = (this.player.magnet.radius / 1.5) * this.scene.waterW * WORLD.radiusScale;
    return this.zanzibarFeverActive ? base * 2.2 : base;
  }

  // =========================================================================
  //  Ввод
  // =========================================================================

  /**
   * Снять застрявшее прицеливание.
   *
   * Если событие отпускания пальца потерялось (книга из окна, высадка
   * патруля, уход в магазин), aimPointer остаётся занятым и любые новые
   * касания игнорируются — магнит «не кидается», человечек замирает.
   */
  cancelAim() {
    if (this.aimPointer !== null) {
      try {
        this.canvas.releasePointerCapture(this.aimPointer);
      } catch (e) {
        /* указатель уже отпущен */
      }
      this.aimPointer = null;
    }
    if (this.player.aiming) this.player.reset();
    if (this.ui) this.ui.showAimHint(false);
  }

  bindInput() {
    const c = this.canvas;

    const toWorld = (e) => {
      const r = c.getBoundingClientRect();
      return {
        x: (e.clientX - r.left) / this.renderer.scale + this.renderer.camX,
        y: (e.clientY - r.top) / this.renderer.scale + this.renderer.camY,
      };
    };

    c.addEventListener('pointerdown', (e) => {
      this.audio.unlock();
      if (this.isMir) {
        const p = toWorld(e);
        if (this.tapMir(p.x, p.y)) {
          e.preventDefault();
          return;
        }
      }
      if (this.state === 'dive' && this.dive.active) {
        const p = toWorld(e);
        if (this.tryDiveShot(p.x, p.y)) {
          e.preventDefault();
          return;
        }
        this.dive.target = { x: p.x, y: p.y };
        this.dive.pin = 1;
        e.preventDefault();
        return;
      }
      if (this.isZanzibar) {
        const p = toWorld(e);
        if (this.tapZanzibar(p.x, p.y)) {
          e.preventDefault();
          return;
        }
      }
      if (this.state !== 'aim' || this.isReading) return;
      if (this.location.id === 'egypt') {
        const p = toWorld(e);
        if (this.tapEgyptProp(p.x, p.y)) {
          e.preventDefault();
          return;
        }
      }
      if (this.location.id === 'swamps') {
        const p = toWorld(e);
        if (this.tapSwampProp(p.x, p.y)) {
          e.preventDefault();
          return;
        }
      }
      if (this.location.id === 'maldives') {
        const p = toWorld(e);
        if (this.tapMaldivesProp(p.x, p.y)) {
          e.preventDefault();
          return;
        }
      }
      if (this.isLake) {
        const p = toWorld(e);
        // Знак с табличкой, домик спасателей и скамейка на острове.
        if (this.tapLakeProp(p.x, p.y)) {
          e.preventDefault();
          return;
        }
        // На острове касание яблони — съесть яблоко и поправить здоровье.
        if (this.eatLakeApple(p.x, p.y)) {
          e.preventDefault();
          return;
        }
      }
      if (this.aimPointer !== null) {
        let held = false;
        try {
          held = c.hasPointerCapture(this.aimPointer);
        } catch (err) {
          held = false;
        }
        // Второй палец не мешает, а вот «потерянный» указатель надо снять.
        if (held) return;
        this.cancelAim();
      }
      e.preventDefault();
      this.aimPointer = e.pointerId;
      try {
        c.setPointerCapture(e.pointerId);
      } catch (err) {
        /* старые WebView */
      }
      this.player.beginAim(toWorld(e));
    });

    c.addEventListener('pointermove', (e) => {
      if (this.state !== 'aim' || e.pointerId !== this.aimPointer) return;
      e.preventDefault();
      this.player.moveAim(toWorld(e));
    });

    const end = (e) => {
      if (e.pointerId !== this.aimPointer) return;
      this.aimPointer = null;
      if (this.state !== 'aim') return;
      const spec = this.player.release();
      this.ui.showAimHint(false);
      if (spec) this.throwMagnet(spec);
      else this.audio.plop();
    };

    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('contextmenu', (e) => e.preventDefault());

    // Страховка: отпускание может прийти мимо canvas (уведомление, свёрнутое
    // приложение, переключение вкладки) — снимаем прицеливание.
    window.addEventListener('pointercancel', () => this.cancelAim());
    window.addEventListener('blur', () => this.cancelAim());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.cancelAim();
    });

    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 220));

    const tg = window.Telegram && window.Telegram.WebApp;
    if (tg && tg.onEvent) {
      try {
        tg.onEvent('viewportChanged', () => this.resize());
      } catch (e) {
        /* не критично */
      }
    }
  }

  haptic(type) {
    const tg = window.Telegram && window.Telegram.WebApp;
    try {
      if (type === 'heavy') tg.HapticFeedback.impactOccurred('heavy');
      else if (type === 'light') tg.HapticFeedback.impactOccurred('light');
      else if (type === 'success') tg.HapticFeedback.notificationOccurred('success');
      else if (type === 'error') tg.HapticFeedback.notificationOccurred('error');
    } catch (e) {
      /* браузер без Telegram */
    }
  }

  // =========================================================================
  //  Фазы
  // =========================================================================

  startCast() {
    this.cancelAim();
    if (this.isZanzibar) {
      if (!this.zanzibar || !this.zanzibar.active) this.startZanzibarRound();
      this.zanzibar.casts += 1;
    }
    if (this.isMir) {
      const m = this.mir;
      if (!m) return;
      if (m.lock.running) return;
              if (m.inscription) {
        this.ui.toast('Сначала закрой табличку замка', 1800);
        return;
      }
    }
    if (this.river) this.river.luck = this.luckBoost;
    if (this.isReading) {
      this.ui.toast(`Читаешь книгу: ещё ${Math.ceil(this.readingT)} сек.`, 2000);
      this.audio.fail();
      return;
    }
    // Пиратская лодка рядом: заброс запрещён, только вёсла.
    if (this.isMaldives && this.pirates.active) {
      this.ui.toast('Пираты рядом! Магнит бросать нельзя — уходи на лодке', 2600);
      this.audio.fail();
      return;
    }
    // На Минске с борта ловят только при здоровье выше 50%. Если сил мало,
    // патруль ссаживает на берег и заброс продолжается уже с берега — иначе
    // после «Ещё заброс» игра оставалась в мёртвом состоянии без магнита.
    if (this.aboard && this.location.id === 'minsk' && this.health <= this.maxHealth * 0.5) {
      this.ui.toast('Патруль МЧС: здоровье ниже 50% — лови с берега', 3000);
      this.audio.fail();
      this.patrolCheck();
    }
    this.spendHealthForCast();
    this.applyLocationGeometry();
    this.player.reset();
    this.player.setLoadout(this.player.magnet, this.player.rope);
    this.player.boatBonus = this.vesselRangeBonus;
    this.player.gearBonus = this.ownedGear.has('gear_glasses') ? 0.1 : 0;
    this.player.healthFactor = this.healthFactor;
    this.river.setLocation(this.location);
    this.river.setSpecials(this.specialSpawns());
    this.river.reset();

    this.snagged = false;
    this.snag = null;
    this.beaverDropped = false;
    this.beaver.slapT = 0;
    if (this.location.id === 'egypt') this.resetMoray();

    // Бобр в норке — заброс безопасен. Держим его там до конца заброса.
    this.safeCast = this.hasBeaver && this.beaverSafe;
    if (this.safeCast) {
      this.beaver.mode = 'hidden';
      this.beaver.hideT = Math.max(this.beaver.hideT, WORLD.beaverSafeTime);
      this.ui.toast('Бобр в норке — заброс безопасен', 2000);
    }
    this.state = 'aim';
    this.haul = [];
    this.fx = [];
    this.attachedWeight = 0;
    this.shake = 0;
    this.tension = 0;
    this.ropeBroken = false;
    this.lootDone = false;
    this.lowHealthSnap = false;
    this.fined = 0;
    this.iceT = 0;
    this.walkDir = 0;
    this.restocker = null;
    this.trash = [];
    this.flour = [];
    this.millstoneSnap = false;
    this.spillGold = false;
    this.pikeSnap = false;
    this.books = [];
    this.flight = null;
    this.bubbleTimer = 0;
    this.aimPointer = null;
    this.duckDropped = false;
    if (this.isLake) {
      // Переправа могла остаться незаконченной — фиксируем её на месте.
      this.lake.moving = 0;
      this.lake.travelT = 1;
      this.lake.diver.target = null;
      this.lake.diver.t = 0;
      this.applyLocationGeometry();
    }

    this.magnet.x = this.scene.handX;
    this.magnet.y = this.scene.handY;
    this.magnet.visible = true;
    this.magnet.inWater = false;

    this.ui.showPlay();
    this.ui.updateMoney(this.coins);
    this.ui.updateHealth();
    this.ui.setWeight(0, this.ropeCapacity, false);
    this.ui.setPull('hidden');
    this.updateAimHint();
    this.ui.updateSail();
    this.ui.updateWalk();

    if (this.pendingPour) this.startPour();

    if (this.health <= 0) {
      this.ui.toast('Здоровье на нуле: клады не вытянуть — верёвка оборвётся', 2600);
    } else if (this.health <= WORLD.lowHealth) {
      this.ui.toast('Сил мало — бросок будет слабым. Поешь в магазине', 2400);
    } else if (this.isMir && this.mir && !this.mir.lockDone && !this.mir.hintShown) {
      this.mir.hintShown = true;
      this.ui.toast(
        'Стены замка: тапни по мигающему замку на воротах. А можно гулять по стене ◀ ▶ и бросать магнит в колодцы',
        4600
      );
    }
  }

  /** Уход в меню снаряжения (с текущим забросом можно попрощаться). */
  toLoadout() {
    this.cancelAim();
    this.state = 'menu';
    this.magnet.visible = false;
    this.ropeBroken = false;
    this.aimPointer = null;
    this.shake = 0;
    this.tension = 0;
    this.fx = [];
    this.haul = [];
    this.sailDir = 0;
    this.walkDir = 0;
    if (this.isLake) {
      this.lake.moving = 0;
      this.lake.travelT = 1;
    }
    this.trash = [];
    this.flour = [];
    this.books = [];
    this.readingT = 0;
    this.applyLocationGeometry();
    this.resetBeaver();
    this.resetMoray();
    this.river.setLocation(this.location);
    this.river.reset();
    this.ui.setPull('hidden');
    this.ui.setWeight(0, this.ropeCapacity, false);
    this.ui.setReading(0);
    this.ui.showAimHint(false);
    this.ui.showLoadout();
  }

  /** «Ещё заброс» с экрана результата — без возврата на карту. */
  retryCast() {
    if (this.state !== 'result') return;
    this.ui.hideResult();
    this.startCast();
  }

  openLoadoutFromHud() {
    if (this.state === 'aim' || this.state === 'result') {
      this.toLoadout();
    } else if (this.state === 'menu') {
      return;
    } else {
      this.ui.toast('Сначала вытяни снасть', 1500);
    }
  }

  throwMagnet(spec) {
    if (this.isMaldives && this.pirates.active) {
      this.cancelAim();
      this.ui.toast('Пираты рядом! Магнит бросать нельзя — только плыть', 2600);
      this.audio.fail();
      return;
    }
    const scene = this.scene;
    const startX = scene.handX;
    const startY = scene.handY;

    // Совсем слабый бросок не долетает до воды — это подсказка поесть.
    if (spec.misses) {
      this.audio.plop();
      this.audio.fail();
      this.ui.toast('Не докинул: силы на нуле. Поешь в магазине', 2600);
      this.addText(startX, startY - 48, 'СЛАБО', '#ff9b7a', 18, 1.2);
      return;
    }

    const facing = scene.facing || 1;
    let endX;
    if (facing < 0) {
      // Дальняя сторона моста или южный пляж: бросок влево, в воду.
      let minX = 20;
      let maxX = scene.handX - 8;
      if (this.isLake) {
        const island = this.lakeIsland();
        minX = island.x + island.w * 0.62;
        maxX = this.lakeBeachEdge() - 16;
        if (maxX < minX) maxX = minX + 10;
      }
      endX = clamp(spec.targetX, minX, maxX);
    } else if (this.isLake) {
      // С острова магнит падает только в воду за его краем.
      const island = this.lakeIsland();
      const minX = this.lake.stop === 1 ? island.x + island.w * 0.6 : scene.shoreX + 14;
      endX = clamp(spec.targetX, minX, scene.worldW - 20);
    } else {
      const minX = scene.mode === 'shore' ? scene.shoreX + 14 : scene.handX + 8;
      endX = clamp(spec.targetX, minX, scene.worldW - 20);
    }
    const endY = scene.waterY;

    const short = [];
    if (spec.limited) short.push('верёвка короче');
    if (this.health <= WORLD.lowHealth) short.push('силы на исходе');
    if (short.length) {
      this.ui.toast(`Бросок вышел короче: ${short.join(', ')}. Поешь или купи верёвку длиннее`, 2800);
    }

    const rad = (spec.angle * Math.PI) / 180;
    const apex = Math.min(300, 40 + spec.power * 260 * Math.sin(rad));

    this.flight = {
      from: { x: startX, y: startY },
      to: { x: endX, y: endY },
      curve: this.buildParabola(startX, startY, endX, endY, apex),
      t: 0,
      dur: clamp(0.5 + (endX - startX) / 1700, WORLD.flightMin, WORLD.flightMax),
    };

    this.casts += 1;
    this.save();
    this.ui.updateMoney(this.coins);

    this.state = 'flying';
    this.sailDir = 0;
    this.walkDir = 0;
    this.ui.updateSail();
    this.ui.updateWalk();
    this.magnet.visible = true;
    this.magnet.inWater = false;
    this.magnet.x = startX;
    this.magnet.y = startY;
    this.audio.whoosh();
    this.haptic('light');
  }

  /**
   * Парабола через точки старта и падения.
   * Возвращает коэффициенты y = a*x² + b*x + c.
   * apex — насколько вершина выше точки старта.
   */
  buildParabola(x0, y0, x1, y1, apex) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    if (Math.abs(dx) < 0.0001) return { a: 0, b: 0, c: y0 };

    const m = dy / dx;
    const k = (4 * (dy / 2 + apex)) / (dx * dx);

    const a = k;
    const b = -2 * k * x0 + m - k * dx;
    const c = k * x0 * x0 - (m - k * dx) * x0 + y0;
    return { a, b, c };
  }

  enterWater() {
    const scene = this.scene;
    const endX = this.flight ? this.flight.to.x : this.magnet.x;

    // Мирский замок: люки колодцев на стенах и завалы в лабиринте.
    if (this.isMir && this.mir) {
      const m = this.mir;
      if (m.active && m.room === 1 && m.labRoute === 1) {
        for (let i = 0; i < m.walls.length; i++) {
          const w = m.walls[i];
          if (w.broken) continue;
          if (Math.abs(endX - this.mirWallX(w.frac)) <= 42) {
            this.flight = null;
            this.mirHitWall(i);
            this.mirBounceBack(endX);
            return;
          }
        }
      }
      if (m.active && m.room === 1 && m.labRoute === 0) {
        // Верхний ход: магнит бьёт по рыцарю и летучим мышам.
        if (m.knight && m.knight.alive && Math.abs(endX - this.mirKnightX()) <= 42) {
          this.hitMirKnight();
        }
        for (let i = m.bats.length - 1; i >= 0; i--) {
          if (Math.abs(endX - m.bats[i].x) <= 48) this.killMirBat(i);
        }
      }
      if (m.room === 0) {
        const idx = this.mirWellAt(endX);
        if (idx >= 0) {
          const well = m.wells[idx];
          if (!well.open) {
            this.flight = null;
            this.mirBreakLid(idx, endX);
            this.mirBounceBack(endX);
            return;
          }
          m.wellDrop = idx;
          this.addText(endX, scene.waterY - 40, 'В КОЛОДЕЦ!', '#bfe6ff', 15, 1.4);
        } else {
          m.wellDrop = -1;
        }
      }
    }

    // Фонтаны Минска: магнит обязан перелететь чашу фонтана.
    if (this.location.id === 'fountains' && this.flight && endX > this.fountainRect().x) {
      const f = this.fountainRect();
      const c = this.flight.curve;
      const yAtFountain = c.a * f.x * f.x + c.b * f.x + c.c;
      if (yAtFountain > f.top - 6) {
        this.flight.to.x = Math.max(scene.shoreX + 18, f.x - f.half - 14);
        this.ui.toast('Магнит задел фонтан и упал у подножия. Бросай выше — через чашу', 2800);
        this.addText(f.x, f.top - 14, 'ВЫШЕ!', '#ffd27a', 17, 1.6);
        this.audio.plop();
        this.haptic('error');
        return this.enterWater();
      }
    }

    // Болота: бобр уронил ольху — бревно перехватывает магнит.
    if (this.location.id === 'swamps' && this.swamp) {
      const s = this.scene;
      const hit = this.swamp.logs.find(
        (l) => Math.abs(s.shoreX + s.waterW * l.frac - endX) < 44
      );
      if (hit) {
        this.hitSwampLog(endX);
        return;
      }
    }

    // Мельница: глиняная табличка висит на колесе. Попал по колесу — снял.
    if (this.location.id === 'mill' && !this.millQuest.tablet) {
      const wheel = this.millWheel();
      if (Math.abs(endX - wheel.x) < wheel.r * 0.75) {
        this.millQuest.tablet = true;
        this.save();
        this.ui.toast('Глиняная табличка снята с колеса. Открой её в заданиях.', 3200);
        this.addText(wheel.x, wheel.y - 70, 'ТАБЛИЧКА!', '#ffe2a8', 17, 2.1);
        this.addSparks(wheel.x, wheel.y - 20, 18, '#ffd27a');
        this.audio.buy();
        this.haptic('success');
        this.ui.refreshLoadout();
      }
    }

    // Мороз: магнит бьётся о лёд, пока не пробьёшь полынью.
    if (this.weather && this.weather.ice && this.iceHp > 0) {
      this.flight = null;
      this.hitIce(endX);
      return;
    }

    // Жара: купальщики. Попал — штраф.
    if (this.swimmers.length) this.hitSwimmer(endX);

    this.state = 'sinking';
    this.sinkT = 0;
    this.sinkX = endX;
    this.magnet.x = this.sinkX;
    this.magnet.y = scene.waterY;
    this.magnet.inWater = true;
    this.flight = null;

    this.addSplash(this.magnet.x, scene.waterY, 0.9);
    this.audio.splash(true);
    this.haptic('light');
    this.shake = 0.35;
  }

  /** Удар магнита о лёд: трещина и один заброс в минус. */
  hitIce(x) {
    this.state = 'ice';
    this.iceT = 0;
    this.iceHp = Math.max(0, this.iceHp - 1);
    this.magnet.x = x;
    this.magnet.y = this.scene.waterY - 8;
    this.magnet.inWater = false;
    this.magnet.visible = true;
    this.shake = 0.45;

    this.addText(
      x,
      this.scene.waterY - 46,
      this.iceHp > 0 ? 'ЛЁД ТРЕСНУЛ' : 'ЛЁД ПРОБИТ!',
      '#d8f2ff',
      17,
      1.9
    );
    this.addSparks(x, this.scene.waterY - 4, 18, '#dff6ff');
    this.audio.creak();
    this.haptic('light');
    this.ui.updateWeather();
  }

  finishIce() {
    this.state = 'result';
    this.magnet.visible = false;
    this.shake = 0;
    this.ui.setPull('hidden');
    this.ui.setWeight(0, this.ropeCapacity, false);
    this.ui.updateWeather();
    this.ui.showResult({
      success: false,
      empty: true,
      ice: true,
      beaver: false,
      snag: false,
      loot: [],
      weight: 0,
      price: 0,
      magnet: this.player.magnet,
      rope: this.player.rope,
      lostCost: 0,
      location: this.location,
      coins: this.coins,
      reason:
        this.iceHp > 0
          ? `Лёд треснул, но ещё держит. Осталось ударов: ${this.iceHp}.`
          : 'Полынья пробита! Лёд разошёлся, следующий заброс уйдёт на дно.',
      note: this.iceHp === 0 ? 'Лёд пробит — забрасывай ещё раз.' : '',
      canCross: false,
    });
    this.audio.plop();
  }

  /** Попадание в купальщика: штраф из кошелька. */
  hitSwimmer(x) {
    let hit = null;
    for (const s of this.swimmers) {
      if (Math.abs(this.swimmerX(s) - x) < 30) {
        hit = s;
        break;
      }
    }

    // Цнянка: отдыхающие с лежаков тоже плавают у пляжа.
    let bather = null;
    if (!hit && this.isLake) {
      for (const b of this.lake.beach) {
        if (b.mode !== 'swim') continue;
        if (Math.abs(b.x - x) < 30) {
          bather = b;
          break;
        }
      }
    }
    if (!hit && !bather) return;
    if (bather) {
      bather.hitT = 1.2;
      bather.dir *= -1;
    }

    const fine = Math.min(this.coins, this.weather.fine || (this.isLake ? 150 : 200));
    this.coins = Math.max(0, this.coins - fine);
    this.fined = fine;
    this.save();
    this.ui.updateMoney(this.coins);
    this.ui.toast(`Попал в купальщика! Штраф ${fine} монет`, 2400);
    this.addText(x, this.scene.waterY - 30, `ШТРАФ −${fine}`, '#ff9b7a', 16, 2);
    this.audio.fail();
    this.haptic('error');
  }

  landOnBottom() {
    const scene = this.scene;
    this.magnet.y = scene.bedY - 14;
    this.magnet.inWater = true;
    this.landX = this.magnet.x;
    this.river.moveMagnet(this.magnet.x, this.magnet.y);

    // Сом на мельнице охраняет маску: тяжёлый магнит его прогоняет.
    if (this.location.id === 'mill' && !this.millQuest.catfish) {
      const fish = this.catfishPos();
      const d = Math.hypot(this.magnet.x - fish.x, this.magnet.y - fish.y);
      if (d < 72) {
        if (this.pullForce >= 60) {
          this.millQuest.catfish = true;
          this.catfishFleeT = 1.6;
          this.save();
          this.ui.toast('Сом уплыл — под ним маска мельника!', 2600);
          this.addText(fish.x, fish.y - 44, 'СОМ УПЛЫЛ', '#9fe0d4', 16, 1.9);
          this.addSplash(fish.x, scene.waterY, 0.45);
          this.haptic('light');
        } else {
          this.ui.toast('Сом не сдвинулся: нужен тяжёлый магнит', 2400);
          this.addText(fish.x, fish.y - 44, 'СОМ', '#ffb080', 16, 1.5);
        }
      }
    }

    const res = this.river.attachNear(
      this.magnet,
      this.radiusPx(),
      this.pullForce,
      (def, item) => {
        const req = this.gearGate(def);
        if (req) return req;
        if (def.id === 'item_miller_mask' && !this.millQuest.catfish) {
          return 'Сом охраняет маску — нужен тяжёлый магнит';
        }
        // Клады со дна колодцев достаются только магнитом, опущенным в колодец.
        if (
          item &&
          item.well != null &&
          this.isMir &&
          this.mir &&
          this.mir.room === 0 &&
          this.mir.wellDrop !== item.well
        ) {
          return 'Клад на дне колодца: опусти магнит прямо в колодец';
        }
        return null;
      }
    );
    this.haul = res.grabbed;
    this.attachedWeight = this.haul.reduce((s, it) => s + it.def.weight, 0);

    this.state = 'bottom';
    this.tension = clamp(this.attachedWeight / this.ropeCapacity, 0, 1);

    this.ui.setWeight(this.attachedWeight, this.ropeCapacity, true);
    this.ui.setPull('ready');

    // Коряга: магнит зацепился, попытка вытянуть его только загубит.
    this.snagged = false;
    this.snag = this.river.snagAt(this.magnet.x, this.magnet.y);
    if (this.snag) {
      this.snagged = true;
      this.addText(this.magnet.x, this.magnet.y - 58, 'КОРЯГА!', '#ff9b6a', 19, 1.8);
      this.ui.toast('Магнит зацепился за корягу. Потянешь — останется на дне', 3000);
      this.audio.creak();
      this.haptic('error');
    }

    if (this.isZanzibar && this.zanzibarFeverActive && this.haul.length && !this.snagged) {
      this.zanzibar.autoPullT = 0.35;
    }

    if (this.haul.length) {
      this.audio.clank(this.haul.length);
      this.haptic('light');
      for (const it of this.haul) {
        this.addSparks(it.body.position.x, it.body.position.y, 5, '#ffe08a');
      }
      const w = Math.round(this.attachedWeight * 10) / 10;
      this.addText(this.magnet.x, this.magnet.y - 44, `+${w} кг`, '#ffe2a8', 18, 1.4);
    } else {
      this.audio.plop();
    }

    if (res.blocked.length) {
      this.ui.toast('Магнит не берёт слишком тяжёлое', 2100);
      this.addText(this.magnet.x, this.magnet.y - 70, 'ТЯЖЕЛО', '#ff9b7a', 15, 1.5);
    }

    if (res.restricted && res.restricted.length) {
      const msg = res.restricted[0].msg;
      this.ui.toast(msg, 3000);
      this.addText(this.magnet.x, this.magnet.y - 82, 'НУЖНА СНАСТЬ', '#ffb545', 14, 1.9);
    }

    this.addDust(this.magnet.x, scene.bedY - 2, 6);
  }

  pullRope() {
    if (this.state !== 'bottom') return;

    if (this.snagged) {
      this.pullSnag();
      return;
    }

    // «Лихорадка» Занзибара: груз вытаскивается мгновенно.
    if (this.zanzibarFeverActive) {
      this.beginRetrieve();
      return;
    }

    const capacity = this.ropeCapacity;
    let weight = this.river.totalWeight();
    this.haul = this.river.items.filter((it) => it.attached && !it.taken);
    this.attachedWeight = weight;

    // Щука на Водопадах Минска перекусывает бечёвку и пеньковую верёвку.
    if (this.pikeBites(this.haul)) {
      this.pikeSnap = true;
      this.pike.flash = 1.6;
      this.pike.dir = this.magnet.x < this.pike.x ? 1 : -1;
      this.state = 'straining';
      this.strainT = 0;
      this.strainX = this.landX;
      this.ui.setPull('strain');
      this.ui.toast('Щука перекусила верёвку! Надёжнее капрон или стальной трос', 3200);
      this.addText(this.landX, this.scene.waterY - 44, 'ЩУКА!', '#9fe0d4', 17, 1.9);
      this.audio.creak();
      this.haptic('error');
      return;
    }

    // На нуле здоровья клады не вытянуть: верёвка рвётся всегда.
    if (this.health <= 0 && this.haul.some((it) => it.def.treasure)) {
      this.lowHealthSnap = true;
      this.state = 'straining';
      this.strainT = 0;
      this.strainX = this.landX;
      this.ui.setPull('strain');
      this.ui.toast('Здоровье на нуле: клад не вытянуть, верёвка не выдержит', 2700);
      this.addText(this.magnet.x, this.magnet.y - 52, 'НЕТ СИЛ!', '#ff7a63', 17, 1.9);
      this.audio.creak();
      this.haptic('error');
      return;
    }

    // Жернова: поднять можно только с запасом здоровья больше 80%.
    if (this.haul.some((it) => it.def.id === 'item_millstone') && this.health <= this.maxHealth * 0.8) {
      this.millstoneSnap = true;
      this.state = 'straining';
      this.strainT = 0;
      this.strainX = this.landX;
      this.ui.setPull('strain');
      this.ui.toast('Жернова не вытянуть: нужно больше 80% здоровья. Поешь или купи продукты.', 3400);
      this.addText(this.magnet.x, this.magnet.y - 54, 'МАЛО СИЛ!', '#ff9b6a', 17, 2);
      this.audio.creak();
      this.haptic('error');
      return;
    }

    // Дождь: мокрая верёвка скользит — тяжёлая находка может сорваться.
    if (this.weather && this.weather.slip && weight > capacity * 0.62) {
      if (Math.random() < this.weather.slip) {
        const dropped = this.river.dropHeaviest();
        if (dropped) {
          this.ui.toast(`Мокрая верёвка проскользнула — ${dropped.def.name} сорвался`, 2500);
          this.addText(this.magnet.x, this.magnet.y - 46, 'СОРВАЛОСЬ!', '#9fd8ff', 15, 1.7);
          this.audio.creak();
          this.haptic('error');
        }
        weight = this.river.totalWeight();
        this.haul = this.river.items.filter((it) => it.attached && !it.taken);
        this.attachedWeight = weight;
        this.tension = clamp(weight / capacity, 0, 1);
        this.ui.setWeight(weight, capacity, true);
      }
    }

    if (weight > capacity) {
      this.state = 'straining';
      this.strainT = 0;
      this.strainX = this.landX;
      this.ui.setPull('strain');
      this.audio.creak();
      this.haptic('error');
      return;
    }

    this.beginRetrieve();
  }

  beginRetrieve() {
    this.state = 'retrieving';
    this.retrieveT = 0;
    this.retrieveDur = this.zanzibarFeverActive
      ? 0.3
      : WORLD.pullBaseTime / this.player.rope.pullSpeed;
    this.retrieveFrom = { x: this.magnet.x, y: this.magnet.y };
    this.retrieveTo = { x: this.scene.handX, y: this.scene.handY };
    this.retrieveSplit = false;
    this.lootDone = false;
    this.reelTimer = 0;
    this.sailDir = 0;

    // Бобр больше не «ролл при вытягивании»: он плавает всё время и решает
    // напасть сам. Смотри updateBeaver().
    this.ui.setPull('busy', 0);
  }

  pullSnag() {
    this.state = 'snagged';
    this.snagT = 0;
    this.ui.setPull('strain');
    this.ui.setWeight(this.attachedWeight, this.ropeCapacity, false);
    this.audio.creak();
    this.haptic('error');
    this.addText(this.magnet.x, this.magnet.y - 46, 'НЕ ВЫТЯНУТЬ!', '#ff9b6a', 16, 1.8);
  }

  /** Магнит навсегда остаётся на коряге, улов теряется. */
  finishSnag() {
    this.zanzibarBreakStreak();
    const rope = this.player.rope;
    const repair = this.hasGemItem('cap_professional') ? 0 : this.player.magnet.repairCost;
    const cost = Math.min(this.coins, repair);
    this.coins = Math.max(0, this.coins - cost);
    this.save();

    const locId = this.location.id;
    const stat = this.locationStats[locId] || { best: 0, casts: 0 };
    stat.casts += 1;
    this.locationStats[locId] = stat;

    this.river.releaseItems();
    this.haul = [];
    this.attachedWeight = 0;
    this.shake = 0;
    this.tension = 0;
    this.state = 'result';

    // Магнит остаётся лежать на дне — так и задумано.
    this.magnet.visible = true;
    this.magnet.inWater = true;
    this.magnet.y = this.scene.bedY - 14;

    this.ui.updateMoney(this.coins);
    this.ui.setPull('hidden');
    this.ui.setWeight(0, this.ropeCapacity, false);
    this.ui.showResult({
      success: false,
      empty: true,
      snag: true,
      beaver: false,
      loot: [],
      weight: 0,
      price: 0,
      magnet: this.player.magnet,
      rope,
      lostCost: cost,
      location: this.location,
      coins: this.coins,
      reason:
        'Магнит намертво зацепился за корягу и остался на дне. Улов сорвался — пришлось оставить магнит.',
    });

    this.audio.fail();
    this.haptic('error');
    this.addText(this.magnet.x, this.magnet.y - 40, 'МАГНИТ ОСТАЛСЯ', '#ff9b6a', 15, 2.4);
  }

  // =========================================================================
  //  Бобр: всегда плавает, иногда прячется в норке, иногда бьёт по магниту.
  // =========================================================================

  resetBeaver() {
    const s = this.scene;
    this.beaver.x = s ? s.shoreX + s.waterW * 0.58 : 0;
    this.beaver.y = s ? s.waterY + 4 : 0;
    this.beaver.dir = Math.random() < 0.5 ? -1 : 1;
    this.beaver.mode = 'swim';
    this.beaver.timer = 2.5 + Math.random() * 3;
    this.beaver.hideT = 0;
    this.beaver.slapT = 0;
    this.safeCast = false;
  }

  /** Норка бобра: у кромки воды, на Амстердаме — между мостовыми настилами. */
  burrowX() {
    const s = this.scene;
    if (this.location.id === 'amsterdam') return s.shoreX + s.waterW * 0.5;
    return s.shoreX + Math.max(10, s.waterW * 0.04);
  }

  isCastActive() {
    return ['sinking', 'bottom', 'straining', 'retrieving'].includes(this.state);
  }

  updateBeaver(dt) {
    if (this.location.id === 'egypt') return;
    const b = this.beaver;
    const s = this.scene;
    if (!s) return;

    b.slapT = Math.max(0, b.slapT - dt);

    // Безопасный заброс: бобр сидит в норке, пока магнит не вернётся.
    if (this.safeCast) {
      if (this.isCastActive()) {
        b.mode = 'hidden';
        b.hideT = Math.max(b.hideT, 0.6);
      } else {
        this.safeCast = false;
      }
    }

    switch (b.mode) {
      case 'swim': {
        b.x += b.dir * WORLD.beaverSpeed * dt;
        b.y = s.waterY + 4 + Math.sin(this.time * 1.9 + b.x * 0.03) * 1.1;
        const minX = s.shoreX + s.waterW * 0.1;
        const maxX = s.worldW - 46;
        if (b.x < minX) {
          b.x = minX;
          b.dir = 1;
        } else if (b.x > maxX) {
          b.x = maxX;
          b.dir = -1;
        }
        b.timer -= dt;
        if (b.timer <= 0) this.chooseBeaverMode();
        break;
      }
      case 'hide': {
        const tx = this.burrowX();
        b.x += Math.sign(tx - b.x) * Math.min(Math.abs(tx - b.x), WORLD.beaverSpeed * 1.4 * dt);
        b.y = s.waterY + 4 + Math.sin(this.time * 2.2) * 0.9;
        if (Math.abs(b.x - tx) < 8) {
          b.mode = 'hidden';
          b.hideT = Math.max(2, b.hideT);
          this.addSplash(tx, s.waterY, 0.4);
          if (this.isCastActive() && !this.safeCast) {
            this.safeCast = true;
            this.ui.toast('Бобр спрятался в норку — теперь заброс безопасен', 2100);
          }
        }
        break;
      }
      case 'hidden': {
        b.x = this.burrowX();
        b.hideT -= dt;
        if (Math.random() < dt * 1.6) this.addBubble(b.x + 4, s.waterY + 8);
        if (b.hideT <= 0 && !(this.safeCast && this.isCastActive())) {
          b.mode = 'swim';
          b.dir = 1;
          b.timer = 2.6 + Math.random() * 3;
          this.addSplash(b.x, s.waterY, 0.5);
        }
        break;
      }
      case 'attack': {
        const target = clamp(this.magnet.x, s.shoreX + 30, s.worldW - 34);
        const dx = target - b.x;
        const step = WORLD.beaverAttackSpeed * dt;
        b.dir = dx >= 0 ? 1 : -1;
        b.x += Math.sign(dx) * Math.min(Math.abs(dx), step);
        b.y = s.waterY + 3 + Math.sin(this.time * 11) * 1.4;
        b.timer -= dt;
        if (Math.abs(dx) < 26 || b.timer <= 0) {
          this.beaverHitMagnet();
          b.mode = 'retreat';
          b.timer = 1.1 + Math.random() * 0.6;
        }
        break;
      }
      case 'retreat': {
        b.x += b.dir * WORLD.beaverSpeed * 1.6 * dt;
        b.y = s.waterY + 4 + Math.sin(this.time * 3.1) * 1.2;
        b.timer -= dt;
        if (b.timer <= 0) {
          b.mode = 'swim';
          b.timer = 2.2 + Math.random() * 3;
        }
        break;
      }
      default:
        b.mode = 'swim';
        break;
    }

    b.x = clamp(b.x, s.shoreX + 6, s.worldW - 30);
  }

  chooseBeaverMode() {
    const b = this.beaver;
    const canAttack =
      this.isCastActive() &&
      !this.safeCast &&
      (this.state === 'bottom' || this.state === 'retrieving') &&
      this.river.totalWeight() > 0;

    if (canAttack && Math.random() < WORLD.beaverAttackChance) {
      b.mode = 'attack';
      b.timer = 3.4;
      this.addText(b.x, this.scene.waterY - 24, 'БОБР!', '#ffb080', 15, 1.2);
      this.audio.creak();
      return;
    }

    if (Math.random() < WORLD.beaverHideChance) {
      b.mode = 'hide';
      b.hideT = WORLD.beaverHideTime[0] +
        Math.random() * (WORLD.beaverHideTime[1] - WORLD.beaverHideTime[0]);
      return;
    }

    b.timer = 2.6 + Math.random() * 3.4;
  }

  /** Бобр добрался до магнита и шлёпнул по нему. */
  beaverHitMagnet() {
    if (this.hasGemItem('repeller_beaver')) return;
    const b = this.beaver;
    const s = this.scene;
    b.slapT = 0.7;
    this.addSplash(b.x, s.waterY, 0.8);
    this.audio.plop();
    this.haptic('error');
    this.shake = Math.max(this.shake, 0.3);

    if (this.state === 'retrieving' && !this.lootDone && this.river.totalWeight() > 0) {
      this.beaverDropped = true;
      this.river.releaseItems();
      this.haul = [];
      this.attachedWeight = 0;
      this.ui.setWeight(0, this.ropeCapacity, false);
      this.ui.toast('Бобр дёрнул снасть — улов соскользнул обратно', 2500);
      this.addText(this.magnet.x, this.magnet.y - 46, 'БОБР СБРОСИЛ УЛОВ!', '#ffb080', 15, 1.9);
      return;
    }

    if (this.state === 'bottom' && this.river.totalWeight() > 0) {
      const lost = Math.random() < WORLD.beaverAttackDamage ? this.river.dropLightest() : null;
      this.landX = clamp(this.landX + (Math.random() < 0.5 ? -1 : 1) * 28, s.shoreX + 20, s.worldW - 24);
      this.magnet.x = this.landX;
      this.river.moveMagnet(this.magnet.x, this.magnet.y);
      this.haul = this.river.items.filter((it) => it.attached && !it.taken);
      this.attachedWeight = this.river.totalWeight();
      this.ui.setWeight(this.attachedWeight, this.ropeCapacity, true);
      if (lost) {
        this.ui.toast(`Бобр отбил ${lost.def.name} — снова на дне`, 2200);
        this.addText(this.magnet.x, this.magnet.y - 44, 'МИНУС НАХОДКА', '#ffb080', 14, 1.7);
      } else {
        this.ui.toast('Бобр шлёпнул по магниту — его снесло в сторону', 1900);
        this.addText(this.magnet.x, this.magnet.y - 44, 'ШЛЁП!', '#ffb080', 15, 1.4);
      }
      return;
    }

    this.ui.toast('Бобр шлёпает хвостом по воде', 1500);
    this.addText(b.x, s.waterY - 22, 'ШЛЁП', '#ffd5a8', 14, 1.2);
  }

  // =========================================================================
  //  Мурена: плавает у дна, отбивает находки с магнита и кусается
  // =========================================================================

  resetMoray() {
    const s = this.scene;
    if (!s) return;
    this.moray.x = s.shoreX + s.waterW * (0.62 + Math.random() * 0.2);
    this.moray.y = s.bedY - 22;
    this.moray.dir = Math.random() < 0.5 ? -1 : 1;
    this.moray.mode = 'swim';
    this.moray.timer = 2.5 + Math.random() * 2;
    this.moray.biteT = 2.4;
    this.moray.attackX = this.moray.x;
  }

  updateMoray(dt) {
    if (this.location.id !== 'egypt' || !this.scene) return;
    const m = this.moray;
    const s = this.scene;
    if (!m.x) this.resetMoray();

    m.biteT = Math.max(0, m.biteT - dt);
    const haul = this.river ? this.river.totalWeight() : 0;
    const canAttack =
      !this.hasGemItem('repeller_moray') &&
      (this.state === 'bottom' || this.state === 'retrieving') && haul > 0 && m.biteT <= 0;

    if (m.mode === 'swim') {
      m.x += m.dir * WORLD.moraySpeed * dt;
      m.y = s.bedY - 24 + Math.sin(this.time * 1.8 + m.x * 0.02) * 7;
      const minX = s.shoreX + s.waterW * 0.22;
      const maxX = s.worldW - 36;
      if (m.x < minX) {
        m.x = minX;
        m.dir = 1;
      } else if (m.x > maxX) {
        m.x = maxX;
        m.dir = -1;
      }
      if (canAttack && Math.random() < dt * 1.15) {
        m.mode = 'lunge';
        m.timer = 2.6;
        m.attackX = this.magnet.x;
        this.addText(m.x, m.y - 26, 'МУРЕНА!', '#d8f08a', 14, 1.3);
        this.audio.creak();
      }
    } else if (m.mode === 'lunge') {
      const tx = clamp(this.magnet.x, s.shoreX + 24, s.worldW - 30);
      const ty = clamp(this.magnet.y + 10, s.waterY + 40, s.bedY - 16);
      const dx = tx - m.x;
      const dy = ty - m.y;
      const len = Math.hypot(dx, dy) || 1;
      const step = WORLD.morayLungeSpeed * dt;
      m.x += (dx / len) * Math.min(len, step);
      m.y += (dy / len) * Math.min(len, step);
      m.dir = dx >= 0 ? 1 : -1;
      m.timer -= dt;
      if (Math.hypot(dx, dy) < WORLD.morayBiteRange) this.morayBite();
      if (m.timer <= 0) {
        m.mode = 'retreat';
        m.timer = 1.5;
      }
    } else {
      m.x += m.dir * WORLD.moraySpeed * 1.7 * dt;
      m.y = s.bedY - 26 + Math.sin(this.time * 2.2) * 5;
      m.timer -= dt;
      if (m.timer <= 0) {
        m.mode = 'swim';
        m.dir = Math.random() < 0.5 ? -1 : 1;
      }
    }
    m.x = clamp(m.x, s.shoreX + 20, s.worldW - 28);
    m.y = clamp(m.y, s.waterY + 30, s.bedY - 14);
  }

  /** Мурена добралась до магнита: кусает и сбрасывает одну находку. */
  morayBite() {
    const m = this.moray;
    if (m.biteT > 0) return;
    m.biteT = WORLD.morayBiteCooldown;
    m.mode = 'retreat';
    m.timer = 1.4;

    if (!this.waterGuard) this.health = Math.max(0, this.health - WORLD.morayDamage);
    this.ui.updateHealth();
    this.shake = Math.max(this.shake, 0.4);
    this.audio.fail();
    this.haptic('error');
    this.addText(m.x, m.y - 24, 'КУСЬ!', '#ff8a70', 16, 1.5);

    const lost =
      Math.random() < WORLD.morayDropChance && this.river ? this.river.dropAnyAttached() : null;
    if (lost) {
      this.haul = this.river.items.filter((it) => it.attached && !it.taken);
      this.attachedWeight = this.river.totalWeight();
      this.ui.setWeight(this.attachedWeight, this.ropeCapacity, true);
      this.ui.toast(`Мурена укусила и сбросила с магнита: ${lost.def.name}`, 2800);
      this.addText(this.magnet.x, this.magnet.y - 48, 'МИНУС НАХОДКА', '#d8f08a', 13, 1.8);
    } else {
      this.ui.toast('Мурена укусила за руку — здоровье просело', 2200);
    }
  }

  // =========================================================================
  //  Погружение с яхты или корабля: маска, пинпойнтер и мелкие грузы
  // =========================================================================

  get canDive() {
    return (
      this.health > 0 &&
      this.aboard &&
      !!this.vessel &&
      this.vessel.tier >= 3 &&
      this.ownedGear.has('gear_mask') &&
      this.ownedGear.has('gear_pinpointer')
    );
  }

  /** Подводное ружьё из магазина. */
  get hasHarpoon() {
    return this.ownedGear.has('gear_harpoon');
  }

  /** Бесконечные патроны из «Платного скарба». */
  get infiniteAmmo() {
    return this.hasGemItem('harpoon_infinite_ammo');
  }

  toggleDive() {
    if (this.state === 'dive') {
      this.endDive();
      return true;
    }
    return this.startDive();
  }

  startDive() {
    if (this.state !== 'aim' || !this.aboard || !this.vessel) {
      this.ui.toast('Нырять можно только с палубы судна', 2200);
      this.audio.fail();
      return false;
    }
    if (this.vessel.tier < 3) {
      this.ui.toast('Для погружения нужна яхта или корабль', 2400);
      this.audio.fail();
      return false;
    }
    if (!this.ownedGear.has('gear_mask')) {
      this.ui.toast('Нужна маска для ныряния — продаётся в магазине', 2600);
      this.audio.fail();
      return false;
    }
    if (!this.ownedGear.has('gear_pinpointer')) {
      this.ui.toast('Нужен пинпойнтер, чтобы искать мелкие грузы', 2600);
      this.audio.fail();
      return false;
    }
    if (this.health <= 0) {
      this.ui.toast('Здоровье на нуле — поешь и наберёшься сил, чтобы нырять', 2800);
      this.audio.fail();
      return false;
    }

    const s = this.scene;
    const d = this.dive;
    d.active = true;
    d.t = 0;
    d.oxy = 34;
    d.target = null;
    d.pin = 0;
    d.value = 0;
    d.collected = [];
    d.x = this.boatPosX();
    d.y = s.waterY + 44;
    d.inWreck = false;
    d.hurtT = 0;
    d.hurtFlash = 0;
    d.shotFx = null;
    d.gunHintT = 0;
    d.noAmmoT = 0;
    d.face = 1;
    const wreck = this.diveWreck();
    const frac = (f) => s.shoreX + s.waterW * f;
    const depth = s.bedY - s.waterY;
    d.animals = [
      {
        kind: 'moray',
        x: frac(0.78),
        y: s.bedY - 34,
        homeX: frac(0.78),
        homeY: s.bedY - 34,
        dir: -1,
        phase: 0,
        biteT: 2.5,
        biteR: 36,
        biteCd: 3.8,
        damage: WORLD.morayDamage,
        speed: 58,
        aggro: 170,
        alive: true,
      },
      {
        kind: 'shark',
        x: frac(0.28),
        y: s.waterY + depth * 0.42,
        homeX: frac(0.28),
        homeY: s.waterY + depth * 0.42,
        dir: 1,
        phase: 1.2,
        biteT: 1.8,
        biteR: 46,
        biteCd: 3.6,
        damage: 14,
        speed: 72,
        aggro: 210,
        alive: true,
      },
      {
        kind: 'octopus',
        x: frac(0.86),
        y: s.waterY + depth * 0.62,
        homeX: frac(0.86),
        homeY: s.waterY + depth * 0.62,
        dir: -1,
        phase: 2.1,
        biteT: 2.2,
        biteR: 38,
        biteCd: 3.4,
        damage: 9,
        speed: 54,
        aggro: 165,
        alive: true,
      },
      {
        kind: 'ray',
        x: frac(0.18),
        y: s.bedY - 54,
        homeX: frac(0.18),
        homeY: s.bedY - 54,
        dir: 1,
        phase: 0.6,
        biteT: 2.8,
        biteR: 40,
        biteCd: 3.8,
        damage: 8,
        speed: 50,
        aggro: 160,
        alive: true,
      },
      {
        kind: 'whale',
        x: frac(0.58),
        y: s.waterY + depth * 0.22,
        homeX: frac(0.58),
        homeY: s.waterY + depth * 0.22,
        dir: -1,
        phase: 0,
        biteT: 0,
        biteR: 0,
        biteCd: 0,
        damage: 0,
        speed: 22,
        aggro: 0,
        alive: true,
        fineT: 0,
      },
    ];
    d.cargo = [];
    const values = [45, 70, 120, 180, 260, 340];
    for (let i = 0; i < 8; i++) {
      d.cargo.push({
        x: s.shoreX + s.waterW * (0.14 + i * 0.095) + (Math.random() - 0.5) * 30,
        y: s.bedY - 24 - Math.random() * 120,
        value: values[i % values.length],
        color: ['#ffd257', '#8ae0d0', '#e88a5a', '#d8c8a0'][i % 4],
        bob: Math.random() * TAU,
        taken: false,
      });
    }
    // Клады в трюме разбитого корабля.
    const inner = wreck.inside;
    const wreckValues = [260, 340, 420, 500];
    for (let i = 0; i < 4; i++) {
      d.cargo.push({
        x: inner.x + inner.w * (0.16 + i * 0.22),
        y: inner.y + inner.h * (i % 2 ? 0.4 : 0.68),
        value: wreckValues[i],
        color: ['#ffe08a', '#ffd257', '#f6c04a', '#ffe9a8'][i],
        bob: Math.random() * TAU,
        taken: false,
        wreck: true,
      });
    }
    this.state = 'dive';
    this.sailDir = 0;
    // Погружение в жару — лучшее охлаждение.
    if (this.isMaldives) {
      this.heat.value = 0;
      this.heat.burnT = 0;
      this.maldivesQuest.cooledOnce = true;
    }
    this.magnet.visible = false;
    this.magnet.inWater = false;
    this.ui.setDive(true);
    this.ui.showDive();
    this.ui.toast(
      this.isMaldives && this.mangroveAnchorPending
        ? 'Ныряй к мангровым корням справа: пинпойнтер найдёт якорь «Чёрной жемчужины»'
        : 'Ты нырнул. Прячься в трюме корабля. Нажми на акулу, ската или осьминога — выстрел. Кита не стреляй: штраф 1000 монет!',
      4200
    );
    this.audio.plop();
    this.haptic('light');
    return true;
  }

  endDive(reason = '') {
    if (!this.dive.active) return;
    const d = this.dive;
    d.active = false;
    this.state = 'aim';
    this.ui.setDive(false);
    this.ui.showPlay();
    this.ui.updateMoney(this.coins);
    this.ui.refreshLoadout();
    this.applyLocationGeometry();
    this.magnet.visible = true;
    this.magnet.x = this.scene.handX;
    this.magnet.y = this.scene.handY;
    if (d.value > 0) {
      this.coins += d.value;
      this.save();
      this.ui.updateMoney(this.coins);
      this.ui.toast(
        `Ты всплыл с добычей: мелкие грузы на ${d.value} монет${reason ? `. ${reason}` : ''}`,
        reason ? 3600 : 3000
      );
      this.audio.buy();
      this.haptic('success');
    } else {
      this.ui.toast(reason || 'Ты всплыл пустой: грузы остались на дне', 2400);
      this.audio.plop();
    }
    d.target = null;
    d.inWreck = false;
    d.shotFx = null;
    d.value = 0;
    this.save();
  }

  updateDive(dt) {
    const d = this.dive;
    const s = this.scene;
    d.t += dt;
    if (!this.airBalloon) d.oxy = Math.max(0, d.oxy - dt);
    if (d.hurtT > 0) d.hurtT = Math.max(0, d.hurtT - dt);
    if (d.hurtFlash > 0) d.hurtFlash = Math.max(0, d.hurtFlash - dt);
    if (d.gunHintT > 0) d.gunHintT = Math.max(0, d.gunHintT - dt);
    if (d.noAmmoT > 0) d.noAmmoT = Math.max(0, d.noAmmoT - dt);
    if (d.shotFx) {
      d.shotFx.t -= dt;
      if (d.shotFx.t <= 0) d.shotFx = null;
    }

    if (d.target) {
      const dx = d.target.x - d.x;
      const dy = d.target.y - d.y;
      const len = Math.hypot(dx, dy);
      if (len > 2) {
        const step = Math.min(len, 190 * dt);
        d.x += (dx / len) * step;
        d.y += (dy / len) * step;
        d.face = dx < 0 ? -1 : 1;
      }
    }
    d.x = clamp(d.x, s.shoreX + 22, s.worldW - 22);
    d.y = clamp(d.y, s.waterY + 36, s.bedY - 20);

    // Трюм разбитого корабля: укрытие от морских зверей.
    const wreck = this.diveWreck();
    const inner = wreck.inside;
    const inside =
      d.x >= inner.x &&
      d.x <= inner.x + inner.w &&
      d.y >= inner.y &&
      d.y <= inner.y + inner.h;
    if (inside && !d.inWreck) {
      this.ui.toast('Ты в трюме разбитого корабля: здесь звери не достанут', 2800);
    }
    d.inWreck = inside;

    // Пинпойнтер подсвечивает ближайший груз.
    let nearest = null;
    let nearD = 9999;
    for (const it of d.cargo) {
      if (it.taken) continue;
      const dist = Math.hypot(it.x - d.x, it.y - d.y);
      if (dist < nearD) {
        nearD = dist;
        nearest = it;
      }
      if (dist < 28) {
        it.taken = true;
        d.collected.push(it);
        d.value += it.value;
        this.addSparks(it.x, it.y, 8, '#ffe08a');
        this.audio.clank(1);
      }
    }
    d.pin = nearest ? clamp(1 - nearD / 280, 0, 1) : 0;

    // Якорь «Чёрной жемчужины» в мангровых корнях: взять можно только под водой.
    if (this.mangroveAnchorPending) {
      const a = this.mangroveAnchorPos();
      const anchorD = Math.hypot(a.x - d.x, a.y - d.y);
      d.pin = Math.max(d.pin, clamp(1 - anchorD / 320, 0, 1));
      if (anchorD < 46) this.takeMangroveAnchor();
    }

    // Морские звери: патрулируют, атакуют и кусают.
    if (!Array.isArray(d.animals)) d.animals = [];
    for (const a of d.animals) {
      if (a.fineT > 0) a.fineT = Math.max(0, a.fineT - dt);
      if (a.fleeT > 0) {
        a.fleeT = Math.max(0, a.fleeT - dt);
        a.x += (a.dir || 1) * 26 * dt;
        a.y = Math.max(s.waterY + 30, a.y - 18 * dt);
        if (a.fleeT <= 0) a.gone = true;
        continue;
      }
      if (!a.alive) continue;
      a.phase += dt;
      if (a.biteT > 0) a.biteT = Math.max(0, a.biteT - dt);

      if (a.kind === 'whale') {
        // Кит мирно плавает и не нападает.
        a.x += a.dir * a.speed * dt;
        a.y = a.homeY + Math.sin(a.phase * 0.55) * 10;
        if (a.x < s.shoreX + s.waterW * 0.35) a.dir = 1;
        if (a.x > s.shoreX + s.waterW * 0.72) a.dir = -1;
        a.x = clamp(a.x, s.shoreX + 30, s.worldW - 30);
        continue;
      }

      const dx = d.x - a.x;
      const dy = d.y - a.y;
      const dist = Math.hypot(dx, dy) || 1;
      const morayRepelled = a.kind === 'moray' && this.hasGemItem('repeller_moray');
      const hunt = !morayRepelled && !inside && dist < a.aggro + 90 && (d.t > 2.2 || dist < a.aggro);

      if (morayRepelled) {
        // Отпугиватель: мурена обходит ныряльщика стороной.
        if (dist < 150) {
          a.x -= (dx / dist) * a.speed * dt;
          a.y -= (dy / dist) * a.speed * 0.6 * dt;
          a.dir = dx >= 0 ? -1 : 1;
        } else {
          a.x += a.dir * a.speed * 0.35 * dt;
          if (a.x < s.shoreX + s.waterW * 0.55 || a.x > s.worldW - 50) a.dir *= -1;
        }
      } else if (hunt) {
        const speed = a.speed * (1 + Math.min(0.55, d.t * 0.012));
        // Звери подплывают с разных сторон и не сливаются в одну точку.
        const ang =
          a.kind === 'shark' ? -0.38 : a.kind === 'octopus' ? 0.4 : a.kind === 'ray' ? 0.22 : -0.22;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const ux = (dx * ca - dy * sa) / dist;
        const uy = (dx * sa + dy * ca) / dist;
        a.x += ux * speed * dt;
        a.y += uy * speed * dt;
        a.dir = dx >= 0 ? 1 : -1;
      } else {
        a.x += a.dir * a.speed * 0.45 * dt;
        a.y += Math.sin(a.phase * 0.9) * 10 * dt;
        if (a.x < s.shoreX + 30 || a.x > s.worldW - 30) a.dir *= -1;
      }
      a.x = clamp(a.x, s.shoreX + 24, s.worldW - 24);
      a.y = clamp(a.y, s.waterY + 40, s.bedY - 18);
      this.keepOutOfWreck(a, wreck);

      if (!inside && !morayRepelled && dist < a.biteR && a.biteT <= 0 && d.hurtT <= 0) {
        if (this.diveBite(a)) return;
      }
    }

    if (d.oxy <= 0 && !this.airBalloon) {
      this.endDive('Закончился воздух — пришлось всплыть');
    } else if (this.health <= 0) {
      this.endDive('Звери искусали — еле выбрался на палубу');
    }
  }

  /** Разбитый корабль на дне во время ныряния: в трюм можно заплыть и спрятаться. */
  diveWreck() {
    const s = this.scene || {
      shoreX: 140,
      waterW: 1040,
      worldW: 1400,
      waterY: 410,
      bedY: 640,
    };
    const depth = Math.max(120, s.bedY - s.waterY);
    const w = Math.min(310, Math.max(230, s.waterW * 0.28));
    const h = Math.min(178, Math.max(126, depth * 0.46));
    const bottom = s.bedY - 2;
    const top = bottom - h;
    const x = clamp(s.shoreX + s.waterW * 0.5, s.shoreX + w * 0.65, s.worldW - w * 0.62);
    const inside = {
      x: x - w * 0.22,
      y: top + 26,
      w: w * 0.46,
      h: Math.max(54, h - 52),
    };
    return { x, top, bottom, w, h, inside };
  }

  /** Не пускать морских зверей в корпус корабля. */
  keepOutOfWreck(a, wreck) {
    if (a.kind === 'whale') return;
    const pad = 22;
    const left = wreck.x - wreck.w * 0.5 - pad;
    const right = wreck.x + wreck.w * 0.5 + pad;
    const top = wreck.top - pad;
    const bottom = wreck.bottom;
    if (a.x > left && a.x < right && a.y > top && a.y < bottom) {
      const dl = a.x - left;
      const dr = right - a.x;
      const dt = a.y - top;
      if (dl <= dr && dl <= dt) a.x = left;
      else if (dr <= dt) a.x = right;
      else a.y = top;
    }
  }

  /** Укус морского зверя под водой. Возвращает true, если здоровье упало до нуля. */
  diveBite(a) {
    const d = this.dive;
    const names = { shark: 'Акула', octopus: 'Осьминог', ray: 'Скат', moray: 'Мурена' };
    a.biteT = a.biteCd || 3.6;
    d.hurtT = 0.7;
    d.hurtFlash = 0.55;
    if (!this.waterGuard) this.health = Math.max(0, this.health - a.damage);
    this.ui.updateHealth();
    this.shake = 0.5;
    this.audio.fail();
    this.haptic('error');
    const dx = d.x - a.x;
    const dy = d.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    d.target = {
      x: clamp(d.x + (dx / len) * 150, this.scene.shoreX + 22, this.scene.worldW - 22),
      y: clamp(d.y + (dy / len) * 110, this.scene.waterY + 36, this.scene.bedY - 20),
    };
    const hint =
      a.kind === 'moray' && !this.hasGemItem('repeller_moray')
        ? ' Отпугиватель мурены продаётся за алмазы.'
        : '';
    this.ui.toast(`${names[a.kind] || 'Зверь'} укусил! Здоровье −${a.damage}.${hint}`, 2600);
    if (this.health <= 0) {
      this.endDive(`${names[a.kind] || 'Звери'} искусали — еле выбрался на палубу`);
      return true;
    }
    return false;
  }

  /** Выстрел из подводного ружья по нажатию на зверя. */
  tryDiveShot(x, y) {
    const d = this.dive;
    if (!d.active || !Array.isArray(d.animals)) return false;
    let target = null;
    let best = 9999;
    for (const a of d.animals) {
      if (!a.alive || a.gone || a.fleeT > 0) continue;
      const r = a.kind === 'whale' ? 96 : 48;
      const clickD = Math.hypot(x - a.x, y - a.y);
      if (clickD > r) continue;
      if (Math.hypot(a.x - d.x, a.y - d.y) > 440) continue;
      if (clickD < best) {
        best = clickD;
        target = a;
      }
    }
    if (!target) return false;

    if (!this.hasHarpoon) {
      if (d.gunHintT <= 0) {
        d.gunHintT = 2.5;
        this.ui.toast('Нужно подводное ружьё — продаётся в магазине за 5000 монет', 2600);
        this.audio.fail();
      }
      return true;
    }

    if (!this.infiniteAmmo && this.harpoonAmmo <= 0) {
      if (d.noAmmoT <= 0) {
        d.noAmmoT = 2.5;
        this.ui.toast('Патроны кончились — купи рожок на 5 патронов в магазине', 2600);
        this.audio.fail();
      }
      return true;
    }

    if (!this.infiniteAmmo) {
      this.harpoonAmmo = Math.max(0, this.harpoonAmmo - 1);
      this.save();
    }
    d.target = null;
    d.face = target.x < d.x ? -1 : 1;
    d.shotFx = {
      x1: d.x + d.face * 26,
      y1: d.y - 2,
      x2: target.x,
      y2: target.y,
      t: 0.22,
      max: 0.22,
      hit: true,
    };
    this.audio.clank(1);

    // Мурену ружьё не берёт: помогает только отпугиватель за алмазы.
    if (target.kind === 'moray') {
      d.shotFx.hit = false;
      this.ui.toast('Мурену ружьё не берёт. Только отпугиватель мурены за алмазы!', 2800);
      this.haptic('error');
      return true;
    }

    // Кита убивать нельзя: штраф 1000 монет.
    if (target.kind === 'whale') {
      if (target.fineT > 0) return true;
      target.fineT = 1.2;
      const fine = Math.min(this.coins, 1000);
      this.coins = Math.max(0, this.coins - fine);
      this.save();
      this.ui.updateMoney(this.coins);
      this.ui.toast(`Кита убивать нельзя! Штраф ${fine} монет`, 3000);
      this.audio.fail();
      this.haptic('error');
      this.shake = 0.6;
      return true;
    }

    // Акула, скат и осьминог отгоняются одним выстрелом.
    target.alive = false;
    target.fleeT = 0.9;
    target.dir = target.x >= d.x ? 1 : -1;
    const down = {
      shark: 'Акула отогнана — больше не помешает',
      octopus: 'Осьминог отогнан — больше не помешает',
      ray: 'Скат отогнан — больше не помешает',
    };
    this.ui.toast(down[target.kind] || 'Зверь отогнан', 2200);
    this.haptic('success');
    this.save();
    return true;
  }

  /** Спецнаходки заброса: золотой ключ, задания и оставшиеся клады локации. */
  specialSpawns() {
    const quest = this.quest;
    const aims = this.location.id === 'amsterdam';
    const key = aims && !quest.key ? 'item_gold_key' : null;
    const treasures = [];

    // --- Фонтаны Минска: одна задача — монета за фонтаном -------------------
    if (this.location.id === 'fountains') {
      const q = this.fountainsQuest;
      if (!q.coin) treasures.push({ id: 'item_coin_1980', frac: 0.34, quest: true });
    }

    if (aims) {
      // Клад смотрителя — награда ребуса, один раз.
      if (quest.crossed && !quest.treasure) {
        treasures.push({ id: 'treasure_amsterdam', frac: 0.9, quest: true });
      }
      // Задания уровня. Лежат на дне, пока не вытащены.
      if (quest.crossed && !quest.vane) {
        treasures.push({ id: 'item_bronze_mermaid', frac: 0.72, quest: true });
      }
      if (!quest.bike) treasures.push({ id: 'item_bicycle', frac: 0.48, quest: true });
      if (!quest.safe) treasures.push({ id: 'item_banker_safe', frac: 0.62, quest: true });
      if (!quest.amphora) treasures.push({ id: 'item_amphora_map', frac: 0.36, quest: true });
    }

    // --- задания Старой мельницы -------------------------------------------
    if (this.location.id === 'mill') {
      const q = this.millQuest;
      if (!q.millstone) treasures.push({ id: 'item_millstone', frac: 0.93, quest: true });
      if (!q.wheel) treasures.push({ id: 'item_cart_wheel', frac: 0.4, quest: true });
      if (!q.gold) treasures.push({ id: 'item_gold_pot', frac: 0.82, quest: true });
      if (!q.bird) {
        // Пять птиц: одна бронзовая, остальные — железные обманки.
        const fracs = [0.25, 0.33, 0.47, 0.65, 0.73];
        const bronze = Math.floor(Math.random() * fracs.length);
        fracs.forEach((frac, i) => {
          treasures.push({
            id: i === bronze ? 'item_bird_bronze' : 'item_bird_iron',
            frac,
            quest: true,
          });
        });
      }
      if (q.maskRiddle && !q.mask) {
        treasures.push({ id: 'item_miller_mask', frac: 0.57, quest: true });
      }
    }

    // --- задания Водопадов Минска -------------------------------------------
    if (this.location.id === 'minsk') {
      const q = this.minskQuest;
      if (!q.pendulum) treasures.push({ id: 'item_clock_pendulum', frac: 0.28, quest: true });
      if (!q.kolobike) treasures.push({ id: 'item_kolobike', frac: 0.52, quest: true });
      if (!q.track) treasures.push({ id: 'item_tractor_track', frac: 0.9, quest: true });
      if (!q.tablet) treasures.push({ id: 'item_minsk_tablet', frac: 0.76, quest: true });
      if (!q.tokens) treasures.push({ id: 'item_metro_jar', frac: 0.42, quest: true });
      if (!q.glass) treasures.push({ id: 'item_lib_glass', frac: 0.65, quest: true });
      if (!q.marker) treasures.push({ id: 'item_frog_marker', frac: 0.82, quest: true });
    }

    // Пиратский клад на Мальдивах — после разгаданной карты и ласт из Минска.
    if (
      this.location.id === 'maldives' &&
      quest.mapSolved &&
      this.minskQuest.finsRiddle &&
      !quest.pirate
    ) {
      treasures.push({ id: 'treasure_pirates', frac: 0.66, quest: true });
    }

    // Якорь «Чёрной жемчужины» магнит не берёт: он лежит в мангровых корнях
    // и достаётся только нырянием с пинпойнтером (см. mangroveAnchorPos).

    // --- пиратские находки Мальдив -----------------------------------------
    if (this.location.id === 'maldives') {
      const q = this.maldivesQuest;
      if (q.wreckTowed && !q.coralKey) {
        treasures.push({ id: 'item_coral_key', frac: 0.3, quest: true });
      }
      if (!q.motor) {
        treasures.push({ id: 'item_boat_motor', frac: 0.52, quest: true });
      }
      if (q.wreckTowed && !q.cutlass) {
        treasures.push({ id: 'item_pirate_cutlass', frac: 0.7, quest: true });
      }
      if (q.cooledOnce && !q.eye) {
        treasures.push({ id: 'item_glass_eye', frac: 0.16, quest: true });
      }
      if (!q.buckle) {
        treasures.push({ id: 'item_pirate_buckle', frac: 0.1, quest: true });
      }
      if (q.corks < 3) {
        for (let i = q.corks; i < 3; i++) {
          treasures.push({ id: 'item_rum_corks', frac: 0.4 + i * 0.09, quest: true });
        }
      }
      if (q.piratesWon && !q.barbossa) {
        treasures.push({ id: 'item_barbossa_chest', frac: 0.66, quest: true });
      }
    }

    // --- задания Цнянского водохранилища -----------------------------------
    if (this.location.id === 'tsnyansk') {
      const q = this.tsnyanskQuest;
      if (!q.key) treasures.push({ id: 'item_brass_key', frac: 0.16, quest: true });
      // Телефон лежит не просто на дне, а в камышах — та же точка, что и куст.
      if (!q.phone) {
        const reed = this.lakeReedBed();
        treasures.push({ id: 'item_disk_phone', frac: 0.44, x: reed.x, quest: true });
      }
      if (!q.amber) treasures.push({ id: 'item_amber_coin', frac: 0.6, quest: true });
      if (!q.bottles) treasures.push({ id: 'item_bottle_net', frac: 0.08, quest: true });
    }

    // --- задания Пляжей Египта --------------------------------------------
    if (this.location.id === 'egypt') {
      const q = this.egyptQuest;
      if (!q.spearhead) treasures.push({ id: 'item_spearhead', frac: 0.18, quest: true });
      if (!q.belt) treasures.push({ id: 'item_bronze_belt', frac: 0.34, quest: true });
      if (!q.seal) treasures.push({ id: 'item_ramses_seal', frac: 0.88, quest: true });
      if (!q.mummy) treasures.push({ id: 'item_mummy_thutmose', frac: 0.52, quest: true });
      // Меч появляется в камне только после разгаданного ребуса на пирамиде.
      if (q.rebus && !q.sword) {
        treasures.push({ id: 'item_sword_kladdenets', frac: 0.76, quest: true });
      }
      // Десять табличек с английскими словами лежат на дне, пока их не вытянут.
      const found = Array.isArray(q.tablets) ? q.tablets : [];
      for (let i = 0; i < 10; i++) {
        if (found.includes(i)) continue;
        treasures.push({
          id: `item_en_tablet_${i + 1}`,
          frac: 0.1 + i * 0.082,
          quest: true,
          tablet: i,
        });
      }
    }

    // --- Своровские болота: находки в водорослях ----------------------------
    if (this.location.id === 'swamps' && this.swamp) {
      for (const t of this.swamp.algaeStock || []) {
        treasures.push({ id: t.id, frac: t.frac, uid: t.uid, algae: true });
      }
    }

    // --- Мирский замок: колодцы, лабиринт и зеркала ---------------------------
    if (this.location.id === 'mir' && this.mir) {
      const m = this.mir;
      const sc = this.scene;
      if (m.room === 0) {
        // Под открытыми колодцами в сильном течении плавают клады.
        m.wells.forEach((w, i) => {
          if (!w.open) return;
          w.loot.forEach((id, k) => {
            const uid = `w${i}-${k}`;
            if (w.taken.includes(uid)) return;
            treasures.push({
              id,
              frac: w.frac + (k - 0.5) * 0.035,
              uid,
              meta: { well: i, wellUid: uid, wellPhase: i * 1.3 + k * 2.1, drift: true },
            });
          });
        });
      } else if (m.room === 1) {
        // Клады видны только после того, как завал разобран.
        m.walls.forEach((w, i) => {
          if (!w.broken) return;
          w.loot.forEach((l, k) => {
            if (w.taken.includes(l.uid)) return;
            const x = this.mirWallX(w.frac) + 30 + k * 30;
            treasures.push({
              id: l.id,
              x,
              frac: sc ? (x - sc.shoreX) / sc.waterW : 0.5,
              uid: l.uid,
              meta: { lab: i, labUid: l.uid },
            });
          });
        });
      } else if (m.room === 2) {
        // Золото и ларец из разбитых зеркал лежат на дне, пока их не соберут.
        m.mirrors.forEach((mir, i) => {
          if (!mir.broken) return;
          const cx = sc ? sc.shoreX + sc.waterW * mir.frac : 400;
          mir.loot.forEach((l, k) => {
            if (mir.taken.includes(l.uid)) return;
            treasures.push({
              id: l.id,
              x: cx + (k - 0.5) * 26,
              frac: mir.frac,
              uid: l.uid,
              meta: { mirror: i, mirrorUid: l.uid },
            });
          });
        });
      }
    }

    // Обычные клады: пока лежат на дне, попадают в каждый заброс.
    for (const t of this.treasureStock[this.locationId] || []) {
      treasures.push({ id: t.id, frac: t.frac, uid: t.uid });
    }

    return { key, treasures };
  }

  takeLootAtSurface() {
    this.lootDone = true;
    const scene = this.scene;
    this.addSplash(this.magnet.x, scene.waterY, 0.7);
    this.audio.splash(false);

    const loot = this.river.takeLoot();
    if (loot.length) {
      this.haul = loot;
      for (const it of loot) {
        this.addText(this.magnet.x + (Math.random() - 0.5) * 60, scene.waterY - 20, it.def.name, '#ffe2a8', 13, 1.2);
      }
    }
    this.attachedWeight = 0;
    this.ui.setWeight(0, this.ropeCapacity, false);
  }

  finishSuccess() {
    // --- горшочек с золотом: без ведра золото не удержать -----------------
    const notes = [];
    let riddle = false;
    let riddleLabel = '';
    let spill = false;
    let bonus = 0;

    const goldPot = this.haul.find((it) => it.def.id === 'item_gold_pot');
    if (goldPot && !this.ownedGear.has('gear_bucket')) {
      this.haul = this.haul.filter((it) => it !== goldPot);
      spill = true;
      notes.push('Золото рассыпалось и ушло обратно в воду: без ведра его не удержать. Купи ведро и попробуй снова.');
    } else if (goldPot) {
      this.millQuest.gold = true;
      bonus += 2500;
      notes.push('Горшочек с золотом поднят в ведре: +2 500 монет.');
    }

    // --- жетоны метро: без ведра высыпаются обратно в реку ------------------
    let spillKind = spill ? 'gold' : '';
    const metroJar = this.haul.find((it) => it.def.id === 'item_metro_jar');
    if (metroJar && !this.ownedGear.has('gear_bucket')) {
      this.haul = this.haul.filter((it) => it !== metroJar);
      spill = true;
      spillKind = 'tokens';
      notes.push('Жетоны метро высыпались обратно в реку: без ведра их не удержать. Купи ведро и попробуй снова.');
    } else if (metroJar) {
      this.minskQuest.tokens = true;
      notes.push('Горшочек с жетонами метро поднят в ведре.');
    }

    const weight = this.haul.reduce((s, it) => s + it.def.weight, 0);
    let price = this.haul.reduce((s, it) => s + it.def.price, 0) + bonus;
    const ids = this.haul.map((it) => it.def.id);

    if (this.location.id === 'amsterdam') {
      if (ids.includes('item_gold_key')) {
        this.quest.key = true;
        this.quest.door = true;
        notes.push('Золотой ключ открыл дверь на мосту. Перейди на другую сторону.');
      }
      if (ids.includes('item_bronze_mermaid')) {
        this.quest.vane = true;
        notes.push('Задание выполнено: бронзовый флюгер-русалка.');
      }
      if (ids.includes('item_bicycle')) {
        this.quest.bike = true;
        notes.push('Задание выполнено: велосипед со дна.');
      }
      if (ids.includes('item_banker_safe')) {
        this.quest.safe = true;
        notes.push('Задание выполнено: сейф беглого банкира.');
      }
      if (ids.includes('item_amphora_map')) {
        this.quest.amphora = true;
        riddle = true;
        notes.push('В железной амфоре — старая карта с загадкой. Открой её.');
      }

      // Клад-награда ребуса (без uid) — отдельно от обычных кладов на дне.
      const questTreasure = this.haul.find((it) => it.def.treasure && !it.stockUid);
      if (questTreasure) {
        this.quest.treasure = true;
        notes.push('Клад смотрителя моста найден — ребус пройден.');
      }
    }

    // --- задание Фонтанов Минска -------------------------------------------
    if (this.location.id === 'fountains') {
      if (ids.includes('item_coin_1980')) {
        this.fountainsQuest.coin = true;
        notes.push('Задание выполнено: монета 1980 года поднята со дна.');
      }
    }

    // --- задания Старой мельницы ------------------------------------------
    if (this.location.id === 'mill') {
      const q = this.millQuest;
      if (ids.includes('item_miller_mask')) {
        q.mask = true;
        notes.push('Маска мельника с цветными стёклами найдена — она пригодится для погружений на Мальдивах.');
      }
      if (ids.includes('item_millstone')) {
        q.millstone = true;
        notes.push('Задание выполнено: жернова подняты.');
      }
      if (ids.includes('item_cart_wheel')) {
        q.wheel = true;
        notes.push('Задание выполнено: колесо старой телеги.');
      }
      if (ids.includes('item_bird_bronze')) {
        q.bird = true;
        notes.push('Задание выполнено: бронзовая механическая птица.');
      } else if (ids.includes('item_bird_iron')) {
        notes.push('Это железная птица, а нужна бронзовая.');
      }
      if (q.tablet && !q.maskRiddle) {
        riddle = true;
        riddleLabel = 'ОТКРЫТЬ ТАБЛИЧКУ';
        notes.push('С колеса снята глиняная табличка — открой её и разгадай загадку.');
      }
    }

    // --- задания Водопадов Минска ------------------------------------------
    if (this.location.id === 'minsk') {
      const q = this.minskQuest;
      if (ids.includes('item_clock_pendulum')) {
        q.pendulum = true;
        notes.push('Задание выполнено: маятник старинных башенных часов с гербом БССР.');
      }
      if (ids.includes('item_kolobike')) {
        q.kolobike = true;
        notes.push('Задание выполнено: стальной велосипед «Kolobike» поднят со дна.');
      }
      if (ids.includes('item_tractor_track')) {
        q.track = true;
        notes.push('Задание выполнено: огромная гусеница от трактора МТЗ.');
      }
      if (ids.includes('item_lib_glass')) {
        q.glass = true;
        notes.push('Задание выполнено: осколок стеклянного фасада Национальной библиотеки.');
      }
      if (ids.includes('item_frog_marker')) {
        q.marker = true;
        notes.push('Задание выполнено: бронзовый «лягушонок» — указатель километража.');
      }
      if (ids.includes('item_minsk_tablet')) {
        q.tablet = true;
        notes.push('Металлическая табличка из водопада в руках — открой и разгадай загадку.');
      }
      if (q.tablet && !q.finsRiddle) {
        riddle = true;
        riddleLabel = 'ОТКРЫТЬ ТАБЛИЧКУ';
      }
    }

    // --- задания Цнянского водохранилища ------------------------------------
    if (this.location.id === 'tsnyansk') {
      const q = this.tsnyanskQuest;
      if (ids.includes('item_brass_key')) {
        q.key = true;
        notes.push(
          'Задание выполнено: массивный латунный ключ от амбарного замка с выцветшим брелоком. Ключ пополнил коллекцию Цнянки.'
        );
      }
      if (ids.includes('item_disk_phone')) {
        q.phone = true;
        notes.push('Задание выполнено: тяжёлый дисковый телефонный аппарат поднят без повреждений.');
      }
      if (ids.includes('item_amber_coin')) {
        q.amber = true;
        notes.push('Задание выполнено: огромный кусок янтаря с советской золотой монетой внутри.');
      }
      if (ids.includes('item_bottle_net')) {
        q.bottles = true;
        bonus += 700;
        notes.push('Задание выполнено: в сетке с бутылками нашлись золотые монеты — +700 монет.');
      }
    }

    // --- Своровские болота -------------------------------------------------
    if (this.location.id === 'swamps') {
      const q = this.swampQuest;
      if (ids.includes('treasure_bell')) {
        q.bell = true;
        q.beaverGone = true;
        q.logPushed = true;
        this.swamp.logs = [];
        notes.push(
          'Затопленный колокол поднят. Его низкий звон унял бобра-плотника — деревья больше не падают на воду.'
        );
        this.audio.bell();
      }
      if (ids.includes('treasure_miller_chest')) {
        q.millerChest = true;
        notes.push('Сундук мельника поднят: внутри мельничные грамоты и серебро.');
      }
      if (ids.includes('item_silver_belt')) {
        q.belt = true;
        notes.push('Серебряный пояс с надписью «Ефросиня» — тяжёлая музейная находка.');
      }
      if (ids.includes('item_alder_bracelet')) {
        q.bracelet = true;
        notes.push('Ольховый браслет с бриллиантами вынут из корней — теперь он в коллекции.');
      }
      if (ids.includes('item_carpenter_box')) {
        q.toolbox = true;
        notes.push('Ящик с плотницким инструментом поднят из-под бревна.');
      }
      if (ids.includes('item_minsk_moto')) {
        q.moto = true;
        notes.push('Мотоцикл «Минск» вытащен со дна кошкой-трезубцем: тридцать лет пролежал у пирса.');
      }
    }

    // --- задания Пляжей Египта --------------------------------------------
    if (this.location.id === 'egypt') {
      const q = this.egyptQuest;
      if (ids.includes('item_spearhead')) {
        q.spearhead = true;
        notes.push('Находка: железный наконечник копья времён фараонов.');
      }
      if (ids.includes('item_bronze_belt')) {
        q.belt = true;
        notes.push('Находка: бронзовый пояс с арабской надписью.');
      }
      if (ids.includes('item_ramses_seal')) {
        q.seal = true;
        notes.push('Находка: свинцовая печать с картушем Рамсеса II.');
      }
      if (ids.includes('item_sword_kladdenets')) {
        q.sword = true;
        notes.push('Меч-кладенец вытащен из камня. Теперь им можно разбить мумию.');
      }
      if (ids.includes('item_mummy_thutmose')) {
        q.mummy = true;
        notes.push('Мумия Тутмоса на берегу. Разбей её мечом-кладенцом и забери украшения.');
      }

      const tablets = this.haul.filter((it) => it.def.tablet);
      if (tablets.length) {
        const found = new Set(Array.isArray(q.tablets) ? q.tablets : []);
        const words = [];
        for (const it of tablets) {
          found.add(it.def.tabletIndex);
          words.push(`${it.def.en} — ${it.def.ru}`);
        }
        q.tablets = [...found].sort((a, b) => a - b);
        notes.push(`Английские таблички (${q.tablets.length}/10): ${words.join(', ')}.`);
        this.ui.toast(`Слово и перевод: ${words.join(' · ')}`, 3600);
      }

      if (q.rebus && !q.sword) {
        notes.push('Меч-кладенец ждёт в камне на дне: нужен магнит N52 и стальной трос.');
      }
      if (q.mummy && q.sword && !q.jewelry) {
        notes.push('Мумия и меч у тебя — открой задания и разбей мумию.');
      }
    }

    // --- Мирский замок ------------------------------------------------------
    if (this.location.id === 'mir' && this.mir) {
      const m = this.mir;
      if (ids.includes('item_knight_spur')) {
        m.spur = true;
        notes.push('Клад Оружейной найден: рыцарская шпора! Дверь в Зеркальный зал открыта.');
        this.ui.toast('Оружейная пройдена! Рыцарская шпора у тебя', 2600);
      }
      if (ids.includes('item_mir_casket')) {
        m.mirrorFound = true;
        notes.push('Клад Зеркального зала найден: кованый ларец! Дверь в Спальню открыта.');
        this.ui.toast('Зеркальный зал пройден! Кованый ларец у тебя', 2600);
      }
      if (ids.includes('item_empty_armor')) {
        notes.push('Пустой доспех — ловушка: тяжёлый и почти ничего не стоит.');
      }
      if (ids.includes('item_mir_gate_key')) {
        m.gateKey = true;
        notes.push('Ключ от ворот замка поднят из колодца! Тапни по замку на воротах и сорви цепь.');
        this.ui.toast('Ключ от ворот замка у тебя! Тапни по замку на воротах', 3000);
      }
      // Отмечаем собранные находки колодцев, лабиринта и зеркал.
      for (const it of this.haul) {
        if (it.wellUid && m.wells[it.well] && !m.wells[it.well].taken.includes(it.wellUid)) {
          m.wells[it.well].taken.push(it.wellUid);
          notes.push(`Из колодца поднято: ${it.def.name}.`);
        }
        if (it.labUid && m.walls[it.lab] && !m.walls[it.lab].taken.includes(it.labUid)) {
          m.walls[it.lab].taken.push(it.labUid);
          notes.push(`Из-под завала поднято: ${it.def.name}.`);
        }
        if (it.mirrorUid && m.mirrors[it.mirror] && !m.mirrors[it.mirror].taken.includes(it.mirrorUid)) {
          m.mirrors[it.mirror].taken.push(it.mirrorUid);
          notes.push(`Из зеркала собрано: ${it.def.name}.`);
        }
      }
    }

    // Сокровища пиратов на Мальдивах.
    if (ids.includes('treasure_pirates')) {
      this.quest.pirate = true;
      notes.push('Сокровища пиратов подняты со дна лагуны!');
    }

    // Якорь «Чёрной жемчужины» в мангровых зарослях — подсказка с болотного ребуса.
    if (ids.includes('item_blackpearl_anchor') || ids.includes('item_mangrove_anchor')) {
      this.maldivesQuest.anchor = true;
      this.swampQuest.anchor = true;
      notes.push(
        'Якорь «Чёрной жемчужины» поднят. На его лапе процарапано: «Кто нашёл меня — тому и клад».'
      );
    }

    // --- пиратские находки Мальдив ----------------------------------------
    if (this.location.id === 'maldives') {
      const q = this.maldivesQuest;
      if (ids.includes('item_coral_key')) {
        q.coralKey = true;
        notes.push('Находка: коралловый ключ «Чёрной Бороды» из кораллового рифа.');
      }
      if (ids.includes('item_boat_motor')) {
        q.motor = true;
        notes.push('Находка: мотор от лодки — тяжёлый трофей, его еле вытянули.');
      }
      if (ids.includes('item_pirate_cutlass')) {
        q.cutlass = true;
        notes.push('Находка: пиратский кортик, застрявший в рифе.');
      }
      if (ids.includes('item_glass_eye')) {
        q.eye = true;
        notes.push('Находка: искусственный глаз — стекло в оправе, будто живое.');
      }
      if (ids.includes('item_pirate_buckle')) {
        q.buckle = true;
        notes.push('Находка: пряжка от пиратского ремня, вымытая в песок.');
      }
      if (ids.includes('item_rum_corks')) {
        const n = ids.filter((id) => id === 'item_rum_corks').length;
        q.corks = Math.min(3, q.corks + n);
        notes.push(`Пробки от рома: ${q.corks} из 3.`);
      }
      if (ids.includes('item_barbossa_chest')) {
        q.barbossa = true;
        notes.push('Сундук Барбоссы поднят со дна — пиратская коллекция почти собрана.');
      }
    }

    // Находки из водорослей: вынул — из запаса убрать.
    const pulledAlgae = this.haul.filter((it) => it.algae && it.stockUid);
    if (pulledAlgae.length && this.swamp) {
      for (const it of pulledAlgae) {
        const i = this.swamp.algaeStock.findIndex((t) => t.uid === it.stockUid);
        if (i >= 0) this.swamp.algaeStock.splice(i, 1);
      }
      const names = [...new Set(pulledAlgae.map((it) => it.def.name))].join(', ');
      notes.push(`Из водорослей поднято: «${names}».`);
    }

    // Клады на дне конечны: вытянул — количество уменьшилось.
    const pulled = this.haul.filter((it) => it.def.treasure && it.stockUid && !it.algae);
    if (pulled.length) {
      const stock = this.treasureStock[this.location.id] || [];
      for (const it of pulled) {
        const i = stock.findIndex((t) => t.uid === it.stockUid);
        if (i >= 0) stock.splice(i, 1);
      }
      const names = [...new Set(pulled.map((it) => it.def.name))].join(', ');
      notes.push(`Клад: «${names}». Осталось на дне: ${stock.length} из ${this.treasureTotal}.`);
    }

    if (this.fined > 0) {
      notes.push(`Штраф за купальщика: −${this.fined} монет.`);
    }
    if (this.duckDropped) {
      notes.push('Утка уселась на магнит — улов сорвался и ушёл обратно на дно.');
    }

    const doubled = this.doubleActive;
    if (doubled) {
      price *= 2;
      bonus *= 2;
      notes.push('Двойная добыча: улов и монеты удвоены!');
    }
    // Находки идут на склад, а монеты — только особые надбавки (горшочек, сетка).
    const stored = this.storeHaul(this.haul, doubled ? 2 : 1);
    if (this.isZanzibar) this.zanzibarOnCast(this.haul, price, weight);
    const note = notes.join(' ');

    if (bonus > 0) this.coins += bonus;
    this.bestHaul = Math.max(this.bestHaul, weight);
    const locId = this.location.id;
    const stat = this.locationStats[locId] || { best: 0, casts: 0 };
    stat.casts += 1;
    stat.best = Math.max(stat.best, weight);
    this.locationStats[locId] = stat;
    this.save();

    this.state = 'result';
    this.magnet.visible = false;
    this.shake = 0;
    this.tension = 0;
    this.ui.updateMoney(this.coins);
    this.ui.setPull('hidden');
    this.ui.setWeight(0, this.ropeCapacity, false);
    if (this.isZanzibar && this.zanzibar && this.zanzibar.active) {
      this.zanzibarAfterCast(this.haul, stored.value, note);
      return;
    }
    if (this.isMir && this.mir) {
      this.mirAfterCast(this.haul, stored.value, note);
      return;
    }
    this.ui.showResult({
      success: true,
      empty: this.haul.length === 0 && !this.beaverDropped,
      beaver: this.beaverDropped,
      snag: false,
      loot: this.haul,
      weight,
      price: stored.value,
      magnet: this.player.magnet,
      rope: this.player.rope,
      lostCost: 0,
      reason: '',
      location: this.location,
      coins: this.coins,
      note,
      riddle,
      riddleLabel,
      spill,
      spillKind,
      canCross: this.canCross,
    });

    if (note) this.ui.refreshLoadout();

    if (this.haul.length) {
      this.audio.success();
      this.haptic('success');
    } else {
      this.audio.fail();
    }
  }

  /** Занзибар: короткая сводка заброса и сразу новый прицел, без экрана итога. */
  zanzibarAfterCast(haul, price, note) {
    const loot = haul || [];
    const byName = new Map();
    for (const it of loot) {
      const name = it.def.name;
      if (!byName.has(name) || byName.get(name) < (it.def.price || 0)) byName.set(name, it.def.price || 0);
    }
    const names = [...byName.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
    const short = names.length > 3 ? `${names.slice(0, 3).join(', ')}…` : names.join(', ');
    const gain = Math.round(price);
    let msg;
    if (gain > 0) msg = `На склад: ${gain.toLocaleString('ru-RU')} 🪙${short ? ` · ${short}` : ''}`;
    else if (short) msg = `На склад: ${short}`;
    else msg = 'Пусто — магнит вернулся без добычи';
    this.ui.toast(msg, 2600);
    if (this.scene && gain > 0) {
      this.addText(this.scene.handX, this.scene.handY - 44, `+${gain.toLocaleString('ru-RU')}`, '#ffd257', 18, 1.8);
    }
    this.haul = [];
    this.attachedWeight = 0;
    this.resumePlay();
    if (loot.length) {
      this.audio.success();
      this.haptic('success');
    } else {
      this.audio.fail();
    }
  }

  /** Открыть загадку: карта, глиняная табличка мельницы или табличка из Минска. */
  openRiddle(mode = 'auto') {
    let kind = mode;
    if (mode === 'auto') {
      if (this.millQuest.tablet && !this.millQuest.maskRiddle) kind = 'mask';
      else if (this.minskQuest.tablet && !this.minskQuest.finsRiddle) kind = 'fins';
      else if (this.tsnyanskQuest.tablet && !this.tsnyanskQuest.rebus) kind = 'rebus';
      else if (this.swampQuest.tablet && !this.swampQuest.rebus) kind = 'yakor';
      else if (this.egyptQuest.tablet && !this.egyptQuest.rebus) kind = 'egypt';
      else if (this.quest.amphora) kind = 'map';
      else kind = '';
    }

    if (kind === 'mask' && !this.millQuest.tablet) {
      this.ui.toast('Сначала сними глиняную табличку с колеса мельницы', 2400);
      this.audio.fail();
      return false;
    }
    if (kind === 'fins' && !this.minskQuest.tablet) {
      this.ui.toast('Сначала достань металлическую табличку из водопада', 2400);
      this.audio.fail();
      return false;
    }
    if (kind === 'rebus' && !this.tsnyanskQuest.tablet) {
      this.ui.toast('Сначала сними табличку со знака «Северный берег»', 2400);
      this.audio.fail();
      return false;
    }
    if (kind === 'yakor' && !this.swampQuest.tablet) {
      this.ui.toast('Сначала сними табличку с ольхи на Своровских болотах', 2600);
      this.audio.fail();
      return false;
    }
    if (kind === 'egypt' && !this.egyptQuest.tablet) {
      this.ui.toast('Сначала сними табличку с пирамиды магнитом', 2600);
      this.audio.fail();
      return false;
    }
    if (kind === 'map' && (this.location.id !== 'amsterdam' || !this.quest.amphora)) {
      this.ui.toast('Сначала достань железную амфору со дна', 2200);
      this.audio.fail();
      return false;
    }
    if (!kind) return false;

    this.riddleMode = kind;
    this.state = 'riddle';
    this.magnet.visible = false;
    this.aimPointer = null;
    this.walkDir = 0;
    this.ui.hideResult();
    this.ui.showRiddle(kind);
    this.audio.ui();
    return true;
  }

  closeRiddle() {
    this.state = 'menu';
    this.ui.showLoadout();
    this.audio.ui();
  }

  /** Ответ: «Мальдивы» для карты, «Маска» или «Ласты» для табличек. */
  solveRiddle(answer) {
    const norm = String(answer || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^a-zа-я0-9]/g, '');

    // Болотный ребус: ЯК + КОРА + Р + Ь = ЯКОРЬ.
    if (this.riddleMode === 'yakor') {
      const q = this.swampQuest;
      if (q.rebus) return true;
      if (norm !== 'якорь') return false;
      q.rebus = true;
      this.save();
      this.ui.refreshRiddle('yakor');
      this.ui.refreshLoadout();
      this.audio.buy();
      this.haptic('success');
      this.ui.toast(
        'Ребус разгадан: ЯКОРЬ. На обороте: «Якорь на Мальдивах возле мангровых зарослей»',
        5200
      );
      return true;
    }

    const finsMode =
      this.riddleMode === 'fins' ||
      (this.riddleMode !== 'map' &&
        this.riddleMode !== 'mask' &&
        this.riddleMode !== 'rebus' &&
        this.riddleMode !== 'yakor' &&
        this.riddleMode !== 'egypt' &&
        this.minskQuest.tablet &&
        !this.minskQuest.finsRiddle);
    if (finsMode) {
      if (this.minskQuest.finsRiddle) return true;
      if (norm !== 'ласты') return false;
      this.minskQuest.finsRiddle = true;
      this.save();
      this.ui.refreshRiddle('fins');
      this.ui.refreshLoadout();
      this.audio.buy();
      this.haptic('success');
      return true;
    }

    if (
      this.riddleMode === 'mask' ||
      (this.riddleMode !== 'map' &&
        this.riddleMode !== 'rebus' &&
        this.riddleMode !== 'yakor' &&
        this.riddleMode !== 'egypt' &&
        this.millQuest.tablet &&
        !this.millQuest.maskRiddle)
    ) {
      if (this.millQuest.maskRiddle) return true;
      if (norm !== 'маска') return false;
      this.millQuest.maskRiddle = true;
      this.save();
      this.ui.refreshRiddle('mask');
      this.ui.refreshLoadout();
      this.audio.buy();
      this.haptic('success');
      return true;
    }

    if (this.riddleMode === 'rebus') {
      const q = this.tsnyanskQuest;
      if (q.rebus) return true;
      if (norm !== 'ключ') return false;
      q.rebus = true;
      this.save();
      this.ui.refreshRiddle('rebus');
      this.ui.refreshLoadout();
      this.audio.buy();
      this.haptic('success');
      return true;
    }

    if (this.riddleMode === 'egypt') {
      const q = this.egyptQuest;
      if (q.rebus) return true;
      if (norm !== 'нож') return false;
      q.rebus = true;
      this.save();
      this.ui.refreshRiddle('egypt');
      this.ui.refreshLoadout();
      this.audio.buy();
      this.haptic('success');
      this.ui.toast('Ребус разгадан: НОЖ. Тайник открыт — меч-кладенец торчит из камня на дне', 3800);
      return true;
    }

    if (this.quest.mapSolved) return true;
    if (norm !== 'мальдивы') return false;

    this.quest.mapSolved = true;
    this.save();
    this.ui.refreshRiddle('map');
    this.ui.refreshLoadout();
    this.audio.buy();
    this.haptic('success');
    return true;
  }

  /** Перейти мост на другую сторону (после золотого ключа). */
  crossBridge() {
    if (!this.canCross) return false;
    this.quest.crossed = true;
    this.bridgePos = 1;
    this.walkDir = 0;
    this.aboard = false;
    this.applyLocationGeometry();
    this.resetBeaver();
    this.state = 'menu';
    this.ui.hideResult();
    this.save();
    this.ui.showLoadout();
    this.ui.toast('Ты на другой стороне моста. Клад ждёт под аркой.', 2600);
    this.audio.buy();
    this.haptic('success');
    return true;
  }

  snap() {
    this.zanzibarBreakStreak();
    const rope = this.player.rope;
    const weight = this.haul.reduce((s, it) => s + it.def.weight, 0);
    const repair = this.hasGemItem('cap_professional') ? 0 : this.player.magnet.repairCost;
    const cost = Math.min(this.coins, repair);

    this.coins = Math.max(0, this.coins - cost);
    this.save();

    const locId = this.location.id;
    const stat = this.locationStats[locId] || { best: 0, casts: 0 };
    stat.casts += 1;
    this.locationStats[locId] = stat;

    this.state = 'broken';
    this.brokenT = 0;
    this.ropeBroken = true;
    this.attachedWeight = 0;
    this.shake = 1;
    this.tension = 1;

    this.river.releaseItems();
    this.audio.snap();
    this.haptic('heavy');
    this.addSparks(this.magnet.x, this.magnet.y, 22, '#ffd27a');
    this.addText(this.magnet.x, this.magnet.y - 46, 'ПОРВАЛАСЬ!', '#ff7a63', 22, 1.6);
    this.ui.setPull('hidden');
    this.ui.setWeight(0, this.ropeCapacity, false);

    this.pendingFail = {
      success: false,
      empty: false,
      duck: this.duckDropped,
      loot: this.haul,
      weight,
      price: 0,
      magnet: this.player.magnet,
      rope,
      lostCost: cost,
      location: this.location,
      coins: this.coins,
      reason: this.pikeSnap
        ? `Щука перекусила «${rope.name}»: на Водопадах Минска она не трогает только капроновую верёвку и стальной трос. Магнит и улов остались на дне.`
        : this.millstoneSnap
        ? `Жернова слишком тяжелы: нужно больше 80% здоровья. Верёвка «${rope.name}» оборвалась — поешь или купи продукты и попробуй снова.`
        : this.lowHealthSnap
        ? `Здоровье на нуле — клад не вытянуть. Верёвка «${rope.name}» оборвалась, магнит и улов остались на дне.`
        : `Вес ${weight.toFixed(1)} кг — больше, чем выдержала «${rope.name}» (${this.ropeCapacity} кг). Магнит и улов остались на дне.`,
    };
  }

  finishFail() {
    // Табличка снимается с колеса ещё до вытягивания — даже если верёвка порвалась.
    if (this.location.id === 'mill' && this.millQuest.tablet && !this.millQuest.maskRiddle) {
      this.pendingFail.riddle = true;
      this.pendingFail.riddleLabel = 'ОТКРЫТЬ ТАБЛИЧКУ';
      this.pendingFail.note =
        'Глиняная табличка снята с колеса. Открой её и разгадай загадку.';
      this.pendingFail.spill = false;
    }
    // Занзибар: раунд идёт по времени, поэтому после обрыва сразу новый прицел.
    if (this.isZanzibar && this.zanzibar && this.zanzibar.active) {
      this.ropeBroken = false;
      this.haul = [];
      this.attachedWeight = 0;
      this.ui.toast('Верёвка порвалась! Улов остался на дне', 2600);
      this.resumePlay();
      this.audio.fail();
      this.haptic('error');
      return;
    }
    // Мирский замок: заход идёт по времени — после обрыва сразу новый прицел.
    if (this.isMir && this.mir && this.mir.active) {
      this.ropeBroken = false;
      this.haul = [];
      this.attachedWeight = 0;
      this.ui.toast('Верёвка порвалась! Улов остался на дне', 2200);
      this.resumePlay();
      this.audio.fail();
      this.haptic('error');
      return;
    }
    this.state = 'result';
    this.magnet.visible = false;
    this.shake = 0;
    this.tension = 0;
    this.ui.updateMoney(this.coins);
    this.ui.setWeight(0, this.ropeCapacity, false);
    this.ui.setPull('hidden');
    this.ui.showResult(this.pendingFail);
    this.audio.fail();
  }

  // =========================================================================
  //  Обновление
  // =========================================================================

  update(dt) {
    this.time += dt;
    this.player.update(dt);
    this.updateFx(dt);

    if (this.state === 'dive' && this.dive.active) {
      this.updateDive(dt);
      return;
    }

    this.updateZanzibar(dt);
    this.updateMir(dt);

    switch (this.state) {
      case 'aim': {
        this.magnet.x = this.scene.handX;
        this.magnet.y = this.scene.handY;
        break;
      }
      case 'flying': {
        const f = this.flight;
        if (!f) break;
        f.t = Math.min(1, f.t + dt / f.dur);
        const x = lerp(f.from.x, f.to.x, f.t);
        const y = f.curve.a * x * x + f.curve.b * x + f.curve.c;
        this.magnet.x = x;
        this.magnet.y = Math.min(y, this.scene.waterY);
        if (f.t >= 1) this.enterWater();
        break;
      }
      case 'sinking': {
        this.sinkT = Math.min(1, this.sinkT + dt / WORLD.sinkTime);
        const k = easeOut(this.sinkT);
        const scene = this.scene;
        this.magnet.x = this.sinkX + Math.sin(this.time * 6) * (1 - k) * 1.6;
        this.magnet.y = lerp(scene.waterY, scene.bedY - 14, k);

        this.bubbleTimer -= dt;
        if (this.bubbleTimer <= 0) {
          this.bubbleTimer = 0.13;
          this.addBubble(this.magnet.x + (Math.random() - 0.5) * 22, this.magnet.y - 8);
          if (Math.random() < 0.35) this.audio.bubbles();
        }
        this.shake = Math.max(0, this.shake - dt * 1.4);

        if (this.sinkT >= 1) this.landOnBottom();
        break;
      }
      case 'bottom': {
        const scene = this.scene;
        this.magnet.y = scene.bedY - 14 + Math.sin(this.time * 2.4) * 1.6;
        this.magnet.x = this.landX + Math.sin(this.time * 1.3) * 1.2;
        this.river.moveMagnet(this.magnet.x, this.magnet.y);

        this.bubbleTimer -= dt;
        if (this.bubbleTimer <= 0) {
          this.bubbleTimer = 0.55 + Math.random() * 0.4;
          this.addBubble(this.magnet.x + (Math.random() - 0.5) * 20, this.magnet.y - 10);
        }

        this.tension = clamp(this.attachedWeight / this.ropeCapacity, 0, 1);
        this.shake = this.tension > 0.85 ? (this.tension - 0.85) * 0.9 : 0.02;
        break;
      }
      case 'straining': {
        this.strainT += dt;
        const p = clamp(this.strainT / WORLD.strainTime, 0, 1);
        const scene = this.scene;
        this.magnet.x = this.strainX + Math.sin(this.time * 55) * 0.9;
        this.magnet.y = scene.bedY - 14 + Math.sin(this.time * 47) * 1.4;
        this.river.moveMagnet(this.magnet.x, this.magnet.y);

        this.tension = Math.min(1, 0.72 + p * 0.35);
        this.shake = 0.18 + p * 0.75;

        this.creakTimer -= dt;
        if (this.creakTimer <= 0) {
          this.creakTimer = 0.34;
          this.audio.creak();
        }
        this.addBubble(this.magnet.x + (Math.random() - 0.5) * 26, this.magnet.y - 6);

        if (this.strainT >= WORLD.strainTime) this.snap();
        break;
      }
      case 'retrieving': {
        this.retrieveT += dt;
        const p = clamp(this.retrieveT / this.retrieveDur, 0, 1);
        const scene = this.scene;

        if (p < 0.72) {
          const k = easeOut(p / 0.72);
          this.magnet.x = this.retrieveFrom.x;
          this.magnet.y = lerp(this.retrieveFrom.y, scene.waterY - 8, k);
        } else {
          if (!this.lootDone) this.takeLootAtSurface();
          const k = (p - 0.72) / 0.28;
          this.magnet.x = lerp(this.retrieveFrom.x, this.retrieveTo.x, easeOut(k));
          this.magnet.y = lerp(scene.waterY - 8, this.retrieveTo.y, easeOut(k));
        }
        this.magnet.inWater = p < 0.72;
        this.river.moveMagnet(this.magnet.x, this.magnet.y);

        this.reelTimer -= dt;
        if (this.reelTimer <= 0) {
          this.reelTimer = 0.14 / Math.max(0.4, this.player.rope.pullSpeed);
          this.audio.reel();
        }

        const ratio = clamp(this.attachedWeight / this.ropeCapacity, 0, 1);
        this.tension = ratio;
        this.shake = Math.max(0.02, ratio > 0.7 ? ((ratio - 0.7) / 0.3) * 0.7 : 0);

        this.ui.setPull('busy', p);
        this.ui.setWeight(this.attachedWeight, this.ropeCapacity, !this.lootDone);

        this.bubbleTimer -= dt;
        if (this.bubbleTimer <= 0 && p < 0.72) {
          this.bubbleTimer = 0.12;
          this.addBubble(this.magnet.x + (Math.random() - 0.5) * 20, this.magnet.y - 6);
          if (Math.random() < 0.3) this.addSplash(this.magnet.x, scene.waterY, 0.25);
        }

        if (p >= 1) this.finishSuccess();
        break;
      }
      case 'snagged': {
        this.snagT += dt;
        const scene = this.scene;
        const p = clamp(this.snagT / 1.2, 0, 1);
        this.magnet.x = this.landX + Math.sin(this.time * 42) * 1.3;
        this.magnet.y = scene.bedY - 14 + Math.sin(this.time * 36) * 1.6;
        this.river.moveMagnet(this.magnet.x, this.magnet.y);
        this.tension = 0.8 + p * 0.2;
        this.shake = 0.35 + p * 0.5;
        if (this.snagT >= 1.2) this.finishSnag();
        break;
      }
      case 'mirBounce': {
        this.bounceT += dt;
        const p = clamp(this.bounceT / 0.55, 0, 1);
        const k = easeOut(p);
        const s = this.scene;
        this.magnet.x = lerp(this.bounceFrom.x, s.handX, k);
        this.magnet.y = lerp(this.bounceFrom.y, s.handY, k) - Math.sin(k * Math.PI) * 70;
        if (p >= 1) {
          this.state = 'aim';
          this.magnet.x = s.handX;
          this.magnet.y = s.handY;
          this.magnet.inWater = false;
          this.haul = [];
          this.attachedWeight = 0;
        }
        break;
      }
      case 'ice': {
        this.iceT += dt;
        this.magnet.y = this.scene.waterY - 8 + Math.sin(this.time * 13) * 1.1;
        this.shake = Math.max(0, this.shake - dt * 1.6);
        this.tension = 0;
        if (this.iceT >= 1.15) this.finishIce();
        break;
      }
      case 'broken': {
        this.brokenT += dt;
        const p = clamp(this.brokenT / WORLD.snapTime, 0, 1);
        this.magnet.visible = true;
        this.magnet.y = Math.min(this.scene.bedY - 14, this.magnet.y + (120 + p * 900) * dt);
        this.magnet.inWater = true;
        this.shake = Math.max(0, this.shake - dt * 1.3);
        this.tension = Math.max(0, this.tension - dt * 0.8);

        this.bubbleTimer -= dt;
        if (this.bubbleTimer <= 0) {
          this.bubbleTimer = 0.1;
          this.addBubble(this.magnet.x + (Math.random() - 0.5) * 20, this.magnet.y - 8);
        }

        if (this.brokenT >= WORLD.snapTime) this.finishFail();
        break;
      }
      default:
        break;
    }

    // Плавание на судне: пока целишься, лодка слушается кнопок ◀ ▶.
    if (this.sailDir !== 0 && this.aboard && this.state === 'aim') {
      this.boatT = clamp(this.boatT + this.sailDir * dt * 0.24, 0, 1);
      this.applyLocationGeometry();
      this.magnet.x = this.scene.handX;
      this.magnet.y = this.scene.handY;
    }

    // Ходьба по мосту после ребуса — туда и обратно.
    if (this.walkDir !== 0 && this.canWalk && this.state === 'aim') {
      if (this.isMir && this.mir && (this.mir.room === 0 || this.mir.room === 1 || this.mir.room === 3)) {
        const mr = this.mir;
        const s = this.scene;
        if (mr.room === 0) {
          mr.playerX = clamp(mr.playerX + this.walkDir * dt * 180, 40, s.worldW - 44);
        } else if (mr.room === 1) {
          let nx = mr.labX + this.walkDir * dt * 0.2;
          if (mr.labRoute === 1) {
            // Стоящий завал не пускает дальше.
            for (const w of mr.walls) {
              if (w.broken) continue;
              if (w.frac > mr.labX - 0.02 && nx > w.frac - 0.065) nx = w.frac - 0.065;
            }
          }
          mr.labX = clamp(nx, 0, 1);
        } else {
          // Спальня: с берега шаг на мост, по мосту ◀ ▶ туда-сюда.
          const b = mr.bridge3;
          if (!b.on) {
            if (this.walkDir > 0) {
              b.on = true;
              b.pos = 0;
              this.ui.toast('Ты ступил на мост: жми ◀ ▶, чтобы идти по нему', 2000);
            }
          } else {
            const np = b.pos + this.walkDir * dt * 0.26;
            if (np <= 0 && this.walkDir < 0) {
              b.on = false;
              b.pos = 0;
              this.ui.toast('Ты сошёл с моста на берег', 1600);
            } else {
              b.pos = clamp(np, 0, 1);
            }
          }
        }
        this.applyLocationGeometry();
        this.magnet.x = s.handX;
        this.magnet.y = s.handY;
      } else {
        this.bridgePos = clamp(this.bridgePos + this.walkDir * dt * 0.3, 0, 1);
        this.applyLocationGeometry();
        this.magnet.x = this.scene.handX;
        this.magnet.y = this.scene.handY;
      }
    }

    // Занзибар: герой отходит по пляжу от воды (осьминог, прилив).
    if (this.walkDir !== 0 && this.isZanzibar && this.zanzibar && this.zanzibar.active) {
      const z = this.zanzibar;
      const s = this.scene;
      if (this.canWalk && !z.under) {
        const cur = s.playerX;
        if (this.walkDir > 0 && cur >= s.shoreX + 279) {
          // Ушёл кнопкой ▶ за край моста — падает в море.
          this.zanzibarFallIntoSea();
        } else {
          z.playerX = clamp(cur + this.walkDir * dt * 130, 20, s.shoreX + 280);
          this.applyLocationGeometry();
          if (this.state === 'aim') {
            this.magnet.x = this.scene.handX;
            this.magnet.y = this.scene.handY;
          }
        }
      }
    }

    this.updateRestocker(dt);
    this.updateTrash(dt);
    this.updateTow(dt);
    this.updateHeat(dt);
    this.updatePirates(dt);
    if (this.ui) this.ui.updateHeat();
    if (this.hasBeaver) this.updateBeaver(dt);
    this.updateMoray(dt);
    this.updateMinsk(dt);
    this.updateLake(dt);
    this.updateSwimmers(dt);
    this.updateFlour(dt);
    this.updateSwamp(dt);

    // Физика всегда живёт: находки должны лежать на дне, а не висеть.
    this.river.update(dt);
    this.updateMirCurrent(dt);

    if (this.state === 'bottom' || this.state === 'retrieving' || this.state === 'straining') {
      const w = this.river.totalWeight();
      if (w !== this.attachedWeight && this.state !== 'straining') {
        this.attachedWeight = w;
        this.ui.setWeight(w, this.ropeCapacity, true);
      }
    }
  }

  // =========================================================================
  //  Мельница: мешки с мукой
  // =========================================================================

  /** Пока сидишь в лодке, с мельницы падают мешки — уворачивайся. */
  updateFlour(dt) {
    const active = this.location.id === 'mill' && this.aboard && this.state === 'aim';
    if (!active) {
      if (this.flour.length) this.flour = [];
      this.flourTimer = 1.2;
      return;
    }

    this.flourTimer -= dt;
    if (this.flourTimer <= 0) {
      this.spawnFlour();
      this.flourTimer = 1.7 + Math.random() * 1.1;
    }

    const s = this.scene;
    const bx = this.boatPosX();
    for (let i = this.flour.length - 1; i >= 0; i--) {
      const f = this.flour[i];
      f.t += dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vy += 420 * dt;
      f.rot += f.spin * dt;

      if (!f.hit && f.y >= s.waterY + 4) {
        f.hit = true;
        f.life = 0.5;
        this.addSplash(f.x, s.waterY, 0.25);
        if (Math.abs(f.x - bx) < 48) this.flourHit(f);
      }
      if (f.hit) f.life -= dt;

      if (f.life <= 0 || f.y > s.worldH + 20) this.flour.splice(i, 1);
    }
  }

  spawnFlour() {
    const s = this.scene;
    const wheel = this.millWheel();
    const x = wheel.x - 58 + Math.random() * 96;
    const bx = this.boatPosX();
    this.flour.push({
      x,
      y: s.waterY - 150 - Math.random() * 30,
      vx: (bx - x) / 1.25 + (Math.random() - 0.5) * 36,
      vy: 60 + Math.random() * 50,
      rot: Math.random() * TAU,
      spin: (Math.random() - 0.5) * 5,
      hit: false,
      life: 0.6,
      t: 0,
    });
    this.addText(x, s.waterY - 176, 'МЕШОК!', '#ffe2a8', 13, 0.9);
  }

  flourHit(f) {
    const dmg = this.waterGuard ? 0 : 10;
    this.health = clamp(this.health - dmg, 0, this.maxHealth);
    this.save();
    this.ui.updateHealth();
    this.ui.toast(
      dmg ? 'Мешок с мукой накрыл лодку: −10 здоровья' : 'Живая вода защитила от удара',
      2000
    );
    this.addText(f.x, this.scene.waterY - 26, dmg ? '−10 HP' : '0 HP', '#ff8a6a', 17, 1.5);
    this.addDust(f.x, this.scene.waterY - 8, 8);
    this.shake = 0.55;
    this.audio.fail();
    this.haptic('error');
  }

  // =========================================================================
  //  Водопады Минска: библиотека, патруль МЧС, щука и книги
  // =========================================================================

  /** Рамка здания библиотеки: по ней рисуется фон и летят книги. */
  libraryFrame() {
    const s = this.scene || { worldW: 1400, waterY: 410 };
    const w = Math.min(400, s.worldW * 0.46);
    const h = w * 0.62;
    return { x: s.worldW * 0.4, y: s.waterY - h - 30, w, h };
  }

  /** Патрульная лодка МЧС медленно ходит по реке. */
  patrolPos() {
    const s = this.scene;
    const k = 0.5 + 0.4 * Math.sin(this.time * 0.24);
    return { x: s.shoreX + s.waterW * k, y: s.waterY + 6 };
  }

  /** Щука кусает только бечёвку и пеньковую верёвку. */
  pikeBites(haul) {
    if (this.location.id !== 'minsk') return false;
    const rope = this.player.rope ? this.player.rope.id : '';
    if (rope !== 'rope_cotton' && rope !== 'rope_hemp') return false;
    if (!haul || !haul.length) return false;
    const kolobike = haul.some((it) => it.def.id === 'item_kolobike');
    return Math.random() < (kolobike ? 0.9 : 0.45);
  }

  /** Патруль проверяет жилет и здоровье, пока герой в лодке. */
  patrolCheck() {
    if ((this.location.id !== 'minsk' && this.location.id !== 'tsnyansk') || !this.aboard) return;
    // Велосипед едет по дамбе, а не плывёт: жилет и здоровье патруль не проверяет.
    if (this.onBike) return;

    if (this.health <= this.maxHealth * 0.5) {
      this.cancelAim();
      this.aboard = false;
      this.sailDir = 0;
      this.books = [];
      this.readingT = 0;
      this.ui.setReading(0);
      this.applyLocationGeometry();
      this.ui.updateSail();
      this.ui.refreshLoadout();
      this.save();
      this.ui.toast('Патруль МЧС: здоровье ниже 50% — тебя ссадили на берег', 3400);
      this.addText(this.scene.playerX, this.scene.waterY - 56, 'НА БЕРЕГ!', '#ff9b7a', 16, 2.2);
      this.audio.fail();
      this.haptic('error');
      return;
    }

    if (!this.ownedGear.has('gear_lifevest') && this.patrol.fineT <= 0) {
      const fine = Math.min(this.coins, 180);
      this.coins = Math.max(0, this.coins - fine);
      this.fined += fine;
      this.patrol.fineT = 12;
      this.save();
      this.ui.updateMoney(this.coins);
      this.ui.toast(`Патруль МЧС: нет спасательного жилета. Штраф ${fine} монет`, 3400);
      this.addText(this.scene.playerX, this.scene.waterY - 62, `ШТРАФ −${fine}`, '#ff9b7a', 15, 2.2);
      this.audio.fail();
      this.haptic('error');
    }
  }

  /** Из окна библиотеки вылетает книга. */
  spawnBook() {
    const frame = this.libraryFrame();
    const bx = this.boatPosX();
    const x = frame.x + frame.w * (0.42 + Math.random() * 0.24);
    const y = frame.y + frame.h * 0.36;
    this.books.push({
      x,
      y,
      vx: (bx - x) / 1.2 + (Math.random() - 0.5) * 36,
      vy: 30 + Math.random() * 40,
      rot: Math.random() * TAU,
      spin: (Math.random() - 0.5) * 7,
      color: ['#c94a3a', '#3f6fae', '#e0c060', '#5f9a6a'][Math.floor(Math.random() * 4)],
      t: 0,
      hit: false,
    });
    this.addText(x, y - 16, 'КНИГА!', '#ffe2a8', 13, 1);
  }

  /** Книга попала в человека в лодке — он читает 30 секунд. */
  bookHit(b) {
    b.hit = true;
    this.cancelAim();
    this.readingT = 30;
    this.sailDir = 0;
    this.ui.setReading(this.readingT);
    this.ui.updateSail();
    this.ui.toast('Книга попала в тебя: человек и лодка стоят, чтение 30 секунд', 3200);
    this.addText(this.scene.playerX, this.scene.waterY - 70, 'ЧТЕНИЕ 30 СЕК', '#ffe2a8', 16, 2.4);
    this.audio.buy();
    this.haptic('light');
  }

  /** Отодвинуть колесо трактора лебёдкой. */
  moveTractorWheel() {
    if (this.location.id !== 'minsk') return false;
    const q = this.minskQuest;
    if (q.wheelMoved) return true;
    if (!this.ownedGear.has('gear_winch')) {
      this.ui.toast('Сначала купи лебёдку в магазине', 2400);
      this.audio.fail();
      return false;
    }
    q.wheelMoved = true;
    this.save();
    this.ui.refreshLoadout();
    this.ui.toast('Лебёдка отодвинула колесо трактора — указатель свободен', 3000);
    this.audio.buy();
    this.haptic('success');
    return true;
  }

  /** Патруль, щука, книги и таймер чтения. */
  updateMinsk(dt) {
    const s = this.scene;
    if (!s) return;

    // Чтение: человек и лодка не двигаются.
    if (this.readingT > 0) {
      this.readingT = Math.max(0, this.readingT - dt);
      this.sailDir = 0;
      this.ui.setReading(this.readingT);
      if (this.readingT === 0) {
        this.ui.toast('Книга дочитана — можно плыть дальше', 2000);
        this.ui.updateSail();
      }
    } else {
      this.ui.setReading(0);
      // Кнопки вёсел могли скрыться из-за книги — возвращаем их.
      if (this.aboard) this.ui.updateSail();
    }

    if (this.location.id !== 'minsk') {
      if (this.books.length) this.books = [];
      return;
    }

    if (this.state === 'aim') {
      this.patrol.checkT -= dt;
      if (this.patrol.checkT <= 0) {
        this.patrol.checkT = 7.5;
        this.patrolCheck();
      }
      this.patrol.fineT = Math.max(0, this.patrol.fineT - dt);
    }

    // Щука плавает в толще воды.
    const pike = this.pike;
    const span = s.bedY - s.waterY;
    pike.x += pike.dir * 34 * dt;
    const minX = s.shoreX + s.waterW * 0.12;
    const maxX = s.worldW - 60;
    if (pike.x < minX || pike.x > maxX) {
      pike.dir *= -1;
      pike.x = clamp(pike.x, minX, maxX);
    }
    if (!pike.y) pike.x = s.shoreX + s.waterW * 0.62;
    pike.y = s.waterY + span * 0.52 + Math.sin(this.time * 1.4) * 8;
    pike.flash = Math.max(0, pike.flash - dt);

    // Книги летят из окна библиотеки только в лодке.
    if (this.aboard && this.state === 'aim' && this.readingT <= 0) {
      this.bookTimer -= dt;
      if (this.bookTimer <= 0) {
        this.bookTimer = 4.2 + Math.random() * 2.4;
        this.spawnBook();
      }
    }

    // Книга может попасть только в человека в лодке.
    if (!this.aboard && this.books.length) this.books = [];

    const bx = this.boatPosX();
    for (let i = this.books.length - 1; i >= 0; i--) {
      const b = this.books[i];
      b.t += dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vy += 240 * dt;
      b.rot += b.spin * dt;

      if (
        this.aboard &&
        this.state === 'aim' &&
        !this.isReading &&
        !b.hit &&
        Math.abs(b.x - bx) < 46 &&
        b.y > s.waterY - 90 &&
        b.y < s.waterY + 16
      ) {
        this.bookHit(b);
      }
      if (b.t > 4.5 || b.y > s.worldH + 20) this.books.splice(i, 1);
    }
  }

  // =========================================================================
  //  Цнянское водохранилище: остров, утки, пляж, водолаз и переправа
  // =========================================================================

  /** Свежее состояние озера: остановки переправы, птицы, отдыхающие, водолаз. */
  makeLakeState() {
    return {
      stop: 0, // 0 — Северный берег, 1 — остров, 2 — Южный пляж
      fromStop: 0,
      targetStop: 0,
      moving: 0,
      travelT: 0,
      riding: '',
      apples: 6,
      appleT: 6,
      ducks: [
        { offX: -30, mode: 'island', x: 0, dir: 1, phase: 0.2, hitT: 0 },
        { offX: -12, mode: 'island', x: 0, dir: -1, phase: 1.4, hitT: 0 },
        { offX: 8, mode: 'island', x: 0, dir: 1, phase: 2.7, hitT: 0 },
      ],
      beach: [
        { frac: 0.15, color: '#ff8a5b', mode: 'rest', x: 0, dir: -1, phase: 0.4, hitT: 0 },
        { frac: 0.35, color: '#5bc8ff', mode: 'rest', x: 0, dir: 1, phase: 1.7, hitT: 0 },
        { frac: 0.55, color: '#ffd05b', mode: 'rest', x: 0, dir: -1, phase: 3.1, hitT: 0 },
        { frac: 0.75, color: '#8ae08a', mode: 'rest', x: 0, dir: 1, phase: 4.4, hitT: 0 },
      ],
      rescuers: [
        { frac: 0.32, dir: 1, phase: 0.5, mode: 'station', x: 0, y: 0, t: 0, target: null, goalX: 0, x0: 0 },
        { frac: 0.68, dir: -1, phase: 2.2, mode: 'station', x: 0, y: 0, t: 0, target: null, goalX: 0, x0: 0 },
      ],
      rescueAlarmT: 0,
      rescueCount: 0,
      diver: { mode: 'hunt', t: 0, x: 0, y: 0, dir: 1, target: null, steals: 0 },
      patrolT: 3.5,
      fineT: 0,
      ducksJumped: false,
      beachJumped: false,
    };
  }

  get isLake() {
    return this.location.id === 'tsnyansk';
  }

  /** Переправа доступна на любом судне или на купленном велосипеде. */
  get canLakeTravel() {
    return this.isLake && (!!this.vessel || this.ownedGear.has('gear_bicycle'));
  }

  /** На чём герой сейчас на Цнянке: 'boat', 'bike' или пусто (пешком). */
  get lakeRiding() {
    return (this.lake && this.lake.riding) || '';
  }

  /** Остров посередине водохранилища. */
  lakeIsland() {
    const s = this.scene || { worldW: 1400, waterW: 1000, shoreX: 140, waterY: 410, bankY: 396 };
    return {
      x: s.shoreX + s.waterW * 0.42,
      w: clamp(s.waterW * 0.16, 52, 140),
      topY: s.waterY - clamp(s.waterW * 0.035, 20, 44),
    };
  }

  /** Три остановки переправы: северный берег, остров и южный пляж. */
  lakeStops() {
    const s = this.scene;
    return [
      { x: s.shoreX + s.waterW * 0.14, name: 'Северный берег' },
      { x: this.lakeIsland().x, name: 'Остров' },
      { x: this.lakeBeachEdge() - 18, name: 'Южный пляж' },
    ];
  }

  /** Где начинается песок южного пляжа. */
  lakeBeachEdge() {
    const s = this.scene;
    return s.worldW - clamp(s.waterW * 0.2, 100, 360);
  }

  /**
   * Спасательная станция на южном пляже.
   *
   * topY — уровень песка: будка стоит на пляже, а не висит над водой.
   * Раньше он был на 44 пикселя выше берега, и домик парил в воздухе.
   */
  rescueStation() {
    const s = this.scene;
    const w = clamp(s.waterW * 0.16, 76, 170);
    return {
      w,
      x: s.worldW - w / 2 - 6,
      x0: s.worldW - w + 2,
      x1: s.worldW - 8,
      landX: s.worldW - w * 0.6,
      topY: s.bankY + 2,
    };
  }

  /**
   * Камыши на дне Цнянки: в них лежит старый дисковый телефон.
   *
   * Один и тот же куст рисуется и в кадре, и служит точкой спавна телефона,
   * поэтому клад всегда оказывается внутри камышей.
   */
  lakeReedBed() {
    const s = this.scene || { worldW: 1400, waterW: 1000, shoreX: 140 };
    const island = this.lakeIsland();
    const maxX = (s.waterRight || s.worldW) - 40;
    let x = clamp(s.shoreX + s.waterW * 0.44, s.shoreX + 40, maxX);
    // На острове камыши не растут — сдвигаем куст к правому берегу.
    if (x > island.x - island.w - 26 && x < island.x + island.w + 26) {
      const right = island.x + island.w + 44;
      x = right < maxX - 20 ? right : island.x - island.w - 48;
    }
    return { x, w: clamp(s.waterW * 0.1, 42, 96) };
  }

  /** Яблоня: центр кроны для нажатий и отрисовки. */
  appleTreePos() {
    const island = this.lakeIsland();
    return { x: island.x + island.w * 0.1, y: island.topY - 78, r: 64 };
  }

  /** Нажатия на знак «Северный берег», станцию МЧС и скамейку на острове. */
  tapLakeProp(x, y) {
    if (!this.isLake || this.lake.moving) return false;
    const s = this.scene;

    // Железная табличка с ребусом висит на деревянном знаке.
    const sx = Math.max(10, s.shoreX - 104);
    const sy = s.bankY + 2 - 132;
    if (x > sx - 16 && x < sx + 110 && y > sy - 26 && y < sy + 24) {
      if (this.lake.stop !== 0) {
        this.ui.toast('Знак «Северный берег» — на северной остановке переправы', 2500);
        this.audio.fail();
        return true;
      }
      this.takeRebusTablet();
      return true;
    }

    // Домик спасателей: сирена и спасение купальщиков. Подпись
    // «НАЖМИ: СИРЕНА» нарисована ниже крыльца и тоже должна нажиматься.
    const st = this.rescueStation();
    if (x > st.x0 - 16 && x < st.x1 + 16 && y > st.topY - 96 && y < st.topY + 28) {
      this.rescueAlarm();
      return true;
    }

    // Скамейка с лежаками на острове: педаль «Аиста» под ней.
    const island = this.lakeIsland();
    for (let i = 0; i < this.lake.beach.length; i++) {
      const bx = island.x + island.w * (0.14 + i * 0.3);
      const by = island.topY + 9;
      if (Math.abs(x - bx) < 28 && Math.abs(y - by) < 24) {
        this.searchBench();
        return true;
      }
    }
    return false;
  }

  /** Снять железную табличку со знака и открыть ребус. */
  takeRebusTablet() {
    const q = this.tsnyanskQuest;
    if (q.tablet) {
      this.openRiddle('rebus');
      return true;
    }

    q.tablet = true;
    this.save();
    this.ui.refreshLoadout();
    const stop = this.lakeStops()[0];
    const y = this.scene.bankY - 132;
    this.addText(stop.x - 40, y - 18, 'ТАБЛИЧКА!', '#ffe2a8', 16, 1.9);
    this.addSparks(stop.x - 40, y, 9, '#e8f0f4');
    this.audio.clank(2);
    this.haptic('success');
    this.ui.toast('Со знака снята железная табличка: КЛЮКВА, В зачёркнута, рядом чашка', 3600);
    this.openRiddle('rebus');
    return true;
  }

  /** Под скамейкой на острове: педаль «Аиста» ищется только пинпойнтером. */
  searchBench() {
    const q = this.tsnyanskQuest;
    const island = this.lakeIsland();
    const x = island.x + island.w * 0.44;
    const y = island.topY + 9;

    if (this.lake.stop !== 1) {
      this.ui.toast('Скамейка с лежаками — на острове', 2300);
      this.audio.fail();
      return true;
    }
    if (q.pedal) {
      this.ui.toast('Под скамейкой уже пусто', 1600);
      return true;
    }
    if (!this.ownedGear.has('gear_pinpointer')) {
      this.ui.toast('Под скамейкой что-то алюминиевое: нужен пинпойнтер из магазина', 3200);
      this.addText(x, y - 34, 'НУЖЕН ПИНПОЙНТЕР', '#ffb545', 13, 2);
      this.audio.fail();
      return true;
    }

    q.pedal = true;
    this.save();
    this.ui.refreshLoadout();
    this.addText(x, y - 30, 'ПЕДАЛЬ «АИСТ»', '#ffe2a8', 15, 2);
    this.addSparks(x, y, 10, '#ffe08a');
    this.audio.buy();
    this.haptic('success');
    this.ui.toast('Пинпойнтер пискнул: под скамейкой алюминиевая педаль «Аиста»', 3200);
    return true;
  }

  /** Сирена на станции: спасатели прыгают в воду и вытаскивают купальщиков. */
  rescueAlarm() {
    const l = this.lake;
    const s = this.scene;
    const st = this.rescueStation();
    const island = this.lakeIsland();
    const edge = this.lakeBeachEdge();

    // Сирена звучит на любое нажатие по домику — даже если спасатели уже
    // на воде. Раньше в этом случае мигалка горела, а вой не включался.
    this.audio.unlock();
    this.audio.siren();
    if (this.audio.muted) {
      this.ui.toast('Звук выключен — включи его кнопкой с динамиком вверху', 2600);
    }

    // На суше свободны и те, кто стоит у станции, и те, кто уже возвращается к ней.
    // Иначе нажатие включало тревогу, а спасатели просто доходили до места.
    const free = l.rescuers.filter((r) => r.mode === 'station' || r.mode === 'back');
    if (!free.length) {
      this.ui.toast(
        l.rescueAlarmT > 0 ? 'Спасатели уже на воде' : 'Спасатели заняты — попробуй через пару секунд',
        1800
      );
      this.haptic('light');
      return true;
    }

    // Если на воде никого нет, отдыхающие с острова прыгают в воду.
    let swimmers = l.beach.filter((b) => b.mode === 'swim');
    if (!swimmers.length) {
      l.beach.forEach((b, i) => {
        // Того, кого уже буксируют, не отправляем купаться заново.
        if (b.mode === 'towed') return;
        b.mode = 'swim';
        b.x = island.x + island.w + 16 + i * 12;
        b.dir = i % 2 ? -1 : 1;
      });
      if (l.beach.some((b) => b.mode === 'swim')) {
        this.addSplash(island.x + island.w + 24, s.waterY, 0.6);
        this.audio.splash(false);
      }
      swimmers = l.beach.filter((b) => b.mode === 'swim');
    }

    l.rescueAlarmT = 10;
    l.rescueCount = 0;
    this.addText(st.x, st.topY - 96, 'СИРЕНА!', '#ffd257', 17, 2);
    this.ui.toast('Сирена! Спасатели прыгают в воду и вытаскивают купальщиков', 3200);
    this.haptic('heavy');

    free.forEach((r, i) => {
      // Каждому спасателю — свой купальщик: одного человека не спасают дважды.
      const target = swimmers[i] || null;
      const fromX = r.x || st.landX;
      r.mode = 'run';
      r.t = 0;
      r.x0 = fromX;
      r.target = target;
      r.goalX = target ? target.x : edge - 48 - i * 30;
      r.waterT = 0;
      if (target) target.mode = 'towed';
    });
    return true;
  }

  /** Спасатели: бегут к воде, плывут, буксируют человека и возвращаются. */
  updateRescuers(dt) {
    const l = this.lake;
    const s = this.scene;
    const st = this.rescueStation();
    const edge = this.lakeBeachEdge();
    l.rescueAlarmT = Math.max(0, l.rescueAlarmT - dt);

    for (const r of l.rescuers) {
      if (r.mode === 'station') {
        const span = st.x1 - st.x0;
        const base = st.x0 + 16 + r.frac * span;
        const wiggle = Math.sin(this.time * 0.55 + r.phase) * span * 0.18;
        r.x = clamp(base + wiggle, st.x0 + 12, st.x1 - 12);
        r.y = st.topY + 2;
        r.dir = Math.cos(this.time * 0.55 + r.phase) >= 0 ? 1 : -1;
        continue;
      }

      r.t += dt;
      // Страховка: спасатель не должен навсегда остаться на воде (например,
      // если купальщика уже спасли или его увели с собой).
      r.waterT = r.mode === 'back' ? 0 : (r.waterT || 0) + dt;
      if (r.waterT > 16) {
        if (r.target) r.target.mode = 'swim';
        r.target = null;
        r.mode = 'return';
        r.t = 0;
        r.waterT = 0;
      }

      if (r.mode === 'run') {
        const k = clamp(r.t / 0.75, 0, 1);
        r.x = lerp(r.x0, edge - 12, k);
        r.y = st.topY + 2;
        r.dir = 1;
        if (k >= 1) {
          r.mode = 'dive';
          r.t = 0;
          this.addSplash(r.x, s.waterY, 0.55);
          this.audio.splash(false);
        }
      } else if (r.mode === 'dive') {
        const k = clamp(r.t / 0.45, 0, 1);
        r.y = lerp(st.topY + 2, s.waterY + 2, k);
        if (k >= 1) {
          r.mode = 'swim';
          r.t = 0;
          r.y = s.waterY + 2;
        }
      } else if (r.mode === 'swim') {
        const dx = r.goalX - r.x;
        r.dir = dx >= 0 ? 1 : -1;
        r.x += r.dir * Math.min(Math.abs(dx), 80 * dt);
        r.y = s.waterY + 2 + Math.sin(this.time * 3.2 + r.phase) * 1.3;
        if (Math.abs(dx) < 8) {
          r.mode = r.target ? 'tow' : 'return';
          r.t = 0;
          if (r.target) this.addText(r.target.x, s.waterY - 24, 'ДЕРЖИСЬ!', '#ffe2a8', 14, 1.6);
        }
      } else if (r.mode === 'tow') {
        const tx = edge - 26;
        const dir = tx >= r.x ? 1 : -1;
        r.dir = -dir;
        r.x += dir * 58 * dt;
        r.y = s.waterY + 2 + Math.sin(this.time * 3.4 + r.phase) * 1.3;
        if (r.target) {
          r.target.x = r.x - dir * 18;
          r.target.dir = dir;
        }
        if (Math.abs(tx - r.x) < 5) {
          if (r.target) {
            const saved = r.target;
            saved.mode = 'saved';
            saved.x = edge + 20 + (r.phase % 1) * 28;
            saved.savedT = 0;
            l.rescueCount += 1;
            this.addText(saved.x, s.waterY - 26, 'СПАСЁН', '#9fe0a0', 15, 1.9);
            r.target = null;
          }
          r.mode = 'climb';
          r.t = 0;
        }
      } else if (r.mode === 'return') {
        // Возвращение к берегу без купальщика: раньше этот режим никто не
        // обрабатывал, и спасатель навсегда застревал в воде.
        const tx = edge - 12;
        const dir = tx >= r.x ? 1 : -1;
        r.dir = dir;
        r.x += dir * Math.min(Math.abs(tx - r.x), 66 * dt);
        r.y = s.waterY + 2 + Math.sin(this.time * 3.6 + r.phase) * 1.2;
        if (Math.abs(tx - r.x) < 5) {
          r.mode = 'climb';
          r.t = 0;
        }
      } else if (r.mode === 'climb') {
        const k = clamp(r.t / 0.6, 0, 1);
        r.y = lerp(s.waterY + 2, st.topY + 2, k);
        if (k >= 1) {
          r.mode = 'back';
          r.t = 0;
          r.y = st.topY + 2;
        }
      } else if (r.mode === 'back') {
        const tx = st.x0 + 16 + r.frac * (st.x1 - st.x0 - 32);
        const dir = tx >= r.x ? 1 : -1;
        r.dir = dir;
        r.x += dir * Math.min(Math.abs(tx - r.x), 52 * dt);
        if (Math.abs(tx - r.x) < 3) {
          r.mode = 'station';
          r.t = 0;
          r.waterT = 0;
        }
      }
    }
  }

  /** Текущая точка переправы по горизонтали. */
  lakePosX() {
    const l = this.lake;
    const stops = this.lakeStops();
    if (l.moving) {
      const a = stops[l.fromStop].x;
      const b = stops[l.targetStop].x;
      return lerp(a, b, easeOut(clamp(l.travelT, 0, 1)));
    }
    return stops[l.stop].x;
  }

  /** ◀ ▶ на Цнянке: поездка к соседней остановке на лодке или велосипеде. */
  lakeTravel(dir) {
    const l = this.lake;
    if (!this.canLakeTravel) {
      this.ui.toast('Сюда можно добраться только на велосипеде или лодке', 2600);
      this.audio.fail();
      return false;
    }
    if (this.state !== 'aim' || this.isReading || l.moving) return false;

    const target = clamp(l.stop + dir, 0, 2);
    if (target === l.stop) {
      this.ui.toast(dir > 0 ? 'Дальше берега нет' : 'Это начало берега', 1500);
      return false;
    }

    this.cancelAim();
    l.fromStop = l.stop;
    l.targetStop = target;
    l.moving = dir > 0 ? 1 : -1;
    l.travelT = 0;
    // Едем на том, на чём герой уже стоит. Если он сошёл с лодки на берег,
    // а велосипед куплен — дальше он едет на велосипеде, а не снова в лодке.
    if (!l.riding) l.riding = this.bikeOwned ? 'bike' : this.vessel ? 'boat' : '';
    this.aboard = true;
    this.applyLocationGeometry();
    this.audio.ui();
    return true;
  }

  /** Прибытие на остановку: утки и отдыхающие прыгают в воду. */
  arriveLakeStop() {
    const l = this.lake;
    const s = this.scene;
    l.stop = l.targetStop;
    l.moving = 0;
    l.travelT = 1;
    // Приехали: и с лодки, и с велосипеда сходим на берег остановки.
    this.aboard = false;
    l.riding = '';
    this.applyLocationGeometry();
    this.magnet.x = s.handX;
    this.magnet.y = s.handY;
    this.audio.splash(true);
    this.shake = Math.max(this.shake, 0.22);

    if (l.stop === 1) {
      const island = this.lakeIsland();
      for (const d of l.ducks) {
        if (d.mode !== 'island') continue;
        d.mode = 'water';
        d.x = island.x + d.offX;
        d.dir = d.offX < 0 ? -1 : 1;
      }
      l.ducksJumped = true;
      // Отдыхающие с лежаков на острове тоже прыгают в воду.
      l.beach.forEach((b, i) => {
        b.mode = 'swim';
        b.x = island.x + island.w + 16 + i * 12;
        b.dir = i % 2 ? -1 : 1;
      });
      l.beachJumped = true;
      this.addSplash(island.x, s.waterY, 0.7);
      this.addText(island.x, s.waterY - 16, 'КРЯ!', '#ffe2a8', 15, 1.4);
      // Каждая утка крякает, когда плюхается в воду.
      l.ducks.forEach((d, i) => this.audio.quack(i * 0.17));
      this.ui.toast('Утки с кряканьем прыгнули в воду острова', 2600);
    } else if (l.stop === 2) {
      this.ui.toast('Южный берег: спасательная станция МЧС', 2200);
    } else {
      this.ui.toast('Северный берег: дома и яблони', 1800);
    }

    this.ui.updateSail();
    this.save();
  }

  /** Съесть яблоко с яблони на острове: здоровье растёт. */
  eatLakeApple(x, y) {
    const l = this.lake;
    if (!this.isLake || l.stop !== 1 || l.moving) return false;
    const tree = this.appleTreePos();
    if (Math.hypot(x - tree.x, y - tree.y) > tree.r) return false;

    if (l.apples <= 0) {
      this.ui.toast('Яблоки ещё не поспели', 1500);
      return false;
    }

    l.apples -= 1;
    l.appleT = 5;
    const before = this.health;
    this.health = clamp(this.health + 9, 0, this.maxHealth);
    const heal = Math.round(this.health - before);
    this.save();
    this.ui.updateHealth();
    this.ui.refreshLoadout();
    this.ui.toast(`Съел яблоко: +${heal} здоровья. Осталось: ${l.apples}`, 2200);
    this.addText(tree.x, tree.y - 24, `+${heal} HP`, '#9fe0a0', 16, 1.6);
    this.addSparks(tree.x, tree.y, 8, '#ffd27a');
    this.audio.buy();
    this.haptic('success');
    return true;
  }

  /** Водолаз не трогает только предметы прохождения. */
  diverTarget() {
    if (!this.river) return null;
    let best = null;
    let bestD = Infinity;
    for (const it of this.river.items) {
      if (it.taken || it.attached) continue;
      if (it.def.quest) continue;
      // Клады для прохождения уровня водолаз не трогает — только мелочь и сейфы.
      if (it.def.treasure) continue;
      const d = Math.abs(it.body.position.x - this.lake.diver.x);
      if (d < bestD) {
        best = it;
        bestD = d;
      }
    }
    return best;
  }

  /** Водолаз забрал находку — она больше не вернётся в этот заход. */
  diverSteals(it) {
    const l = this.lake;
    const x = it.body.position.x;
    const y = it.body.position.y;
    this.river.stealItem(it);
    if (it.stockUid) {
      const stock = this.treasureStock[this.locationId] || [];
      const i = stock.findIndex((t) => t.uid === it.stockUid);
      if (i >= 0) stock.splice(i, 1);
      this.ui.updateWeather();
    }
    l.diver.steals += 1;
    l.diver.target = null;
    l.diver.mode = 'hunt';
    l.diver.t = 0;
    this.addText(x, y - 28, 'ВОДОЛАЗ ЗАБРАЛ', '#8fd8ff', 14, 1.9);
    this.addBubble(x, y - 12);
    this.ui.toast(`Водолаз МЧС забрал: ${it.def.name}`, 2400);
    this.audio.fail();
    this.haptic('error');
  }

  /** Водолаз МЧС: ныряет, собирает мелочь, выходит на берег на две минуты. */
  updateDiver(dt) {
    const l = this.lake;
    const s = this.scene;
    const d = l.diver;
    const station = this.rescueStation();
    if (!d.x) {
      // Водолаз стартует у станции и идёт вглубь — время на первый клад есть.
      d.x = this.lakeBeachEdge() - 90;
      d.y = s.bedY - 34;
    }

    if (d.mode === 'hunt') {
      d.t += dt;
      if (!d.target || d.target.taken || d.target.attached) d.target = this.diverTarget();
      const fallbackX = s.shoreX + s.waterW * 0.36;
      const tx = d.target ? d.target.body.position.x : fallbackX;
      const step = 26 * dt;
      if (Math.abs(tx - d.x) > 2) d.x += Math.sign(tx - d.x) * Math.min(step, Math.abs(tx - d.x));
      d.dir = tx >= d.x ? 1 : -1;
      d.y = s.bedY - 34 + Math.sin(this.time * 1.2) * 7;

      if (d.target && d.t > 5 && Math.abs(d.target.body.position.x - d.x) < 24) {
        this.diverSteals(d.target);
      } else if (d.t > 26) {
        d.mode = 'climb';
        d.t = 0;
        d.target = null;
        this.ui.toast('Водолаз МЧС всплывает: две минуты на берегу', 2600);
      }
    } else if (d.mode === 'climb') {
      d.t += dt;
      const k = clamp(d.t / 2.4, 0, 1);
      d.x = lerp(d.x, station.landX, Math.min(1, dt * 1.6));
      d.y = lerp(s.bedY - 34, station.topY - 6, k);
      if (d.t >= 2.4) {
        d.mode = 'ashore';
        d.t = 0;
        d.x = station.landX;
      }
    } else if (d.mode === 'ashore') {
      d.t += dt;
      d.x += d.dir * 12 * dt;
      if (d.x < station.x0 + 14) {
        d.x = station.x0 + 14;
        d.dir = 1;
      } else if (d.x > station.x1 - 14) {
        d.x = station.x1 - 14;
        d.dir = -1;
      }
      if (d.t >= 120) {
        d.mode = 'dive';
        d.t = 0;
        d.x = station.landX;
      }
    } else if (d.mode === 'dive') {
      d.t += dt;
      const k = clamp(d.t / 1.4, 0, 1);
      d.y = lerp(station.topY - 6, s.bedY - 34, k);
      if (d.t >= 1.4) {
        d.mode = 'hunt';
        d.t = 0;
        d.y = s.bedY - 34;
        this.addSplash(d.x, s.waterY, 0.5);
        this.ui.toast('Водолаз снова под водой — забирай клады быстрее', 2600);
      }
    }
  }

  /** Утка уселась на магнит: улов срывается и уходит обратно на дно. */
  duckDrop(d) {
    d.hitT = 3;
    d.dir *= -1;
    this.river.releaseItems();
    this.haul = [];
    this.attachedWeight = 0;
    this.duckDropped = true;
    this.ui.setWeight(0, this.ropeCapacity, false);
    this.ui.toast('Утка уселась на магнит — улов сорвался', 2600);
    this.addText(this.magnet.x, this.magnet.y - 36, 'УТКА!', '#ffe2a8', 16, 1.6);
    this.addSplash(this.magnet.x, this.scene.waterY, 0.5);
    this.shake = Math.max(this.shake, 0.35);
    this.audio.fail();
    this.haptic('error');
  }

  /** Идёт ли сейчас сам заброс — только тогда водолаз и патруль активны. */
  get lakePlaying() {
    return (
      this.state === 'aim' ||
      this.state === 'flying' ||
      this.state === 'sinking' ||
      this.state === 'bottom' ||
      this.state === 'retrieving' ||
      this.state === 'straining' ||
      this.state === 'snagged' ||
      this.state === 'broken'
    );
  }

  /** Жизнь озера: переправа, яблоки, птицы, отдыхающие, водолаз и патруль. */
  updateLake(dt) {
    if (!this.isLake) return;
    const l = this.lake;
    const s = this.scene;

    // Путь по дамбе/воде: плавно между остановками.
    if (l.moving) {
      l.travelT = Math.min(1, l.travelT + dt / 1.7);
      this.applyLocationGeometry();
      this.magnet.x = s.handX;
      this.magnet.y = s.handY;
      if (l.travelT >= 1) this.arriveLakeStop();
    }

    // Яблоки поспевают снова.
    if (l.apples < 6) {
      l.appleT -= dt;
      if (l.appleT <= 0) {
        l.apples += 1;
        l.appleT = 5;
      }
    }

    // Утки: сидят на острове или плавают и держатся на воде.
    const island = this.lakeIsland();
    const minDuck = s.shoreX + 18;
    const maxDuck = this.lakeBeachEdge() - 18;
    for (const d of l.ducks) {
      d.hitT = Math.max(0, d.hitT - dt);
      if (d.mode === 'island') {
        d.x = island.x + d.offX;
        continue;
      }
      d.x += d.dir * (d.hitT > 0 ? 46 : 20) * dt;
      if (d.x < minDuck) {
        d.x = minDuck;
        d.dir = 1;
      } else if (d.x > maxDuck) {
        d.x = maxDuck;
        d.dir = -1;
      }
    }

    // Отдыхающие плавают в воде справа от острова.
    for (const b of l.beach) {
      b.hitT = Math.max(0, b.hitT - dt);
      if (b.mode !== 'swim') continue;
      b.x += b.dir * 14 * dt;
      const minX = island.x + island.w + 10;
      const maxX = this.lakeBeachEdge() - 12;
      if (b.x < minX) {
        b.x = minX;
        b.dir = 1;
      } else if (b.x > maxX) {
        b.x = maxX;
        b.dir = -1;
      }
    }

    // Спасатели: ходят у станции, по сирене плывут за купальщиками.
    this.updateRescuers(dt);
    // Спасённые отдыхают на песке, пока их снова не позовут купаться.
    for (const b of l.beach) {
      if (b.mode === 'saved') b.savedT = (b.savedT || 0) + dt;
    }

    if (this.lakePlaying) this.updateDiver(dt);

    // Патруль МЧС со станции: жилет и здоровье.
    if (this.state === 'aim') {
      l.patrolT -= dt;
      l.fineT = Math.max(0, l.fineT - dt);
      if (l.patrolT <= 0) {
        l.patrolT = 7.5;
        this.patrolCheck();
      }
    }

    // Утка на поверхности накрывает магнит — улов срывается.
    if (
      (this.state === 'bottom' || this.state === 'retrieving' || this.state === 'straining') &&
      this.haul.length &&
      this.magnet.y > s.waterY - 70
    ) {
      for (const d of l.ducks) {
        if (d.mode !== 'water' || d.hitT > 0) continue;
        if (Math.abs(d.x - this.magnet.x) < 28) {
          this.duckDrop(d);
          break;
        }
      }
    }
  }

  // =========================================================================
  //  Партиклы
  // =========================================================================

  addFx(fx) {
    fx.maxLife = fx.life;
    this.fx.push(fx);
  }

  addSplash(x, y, strength = 1) {
    const scene = this.scene;
    this.addFx({ type: 'ring', x, y: scene.waterY, r: 6, vx: 0, vy: 0, life: 0.65 });

    const n = Math.round(8 + strength * 10);
    for (let i = 0; i < n; i++) {
      this.addFx({
        type: 'drop',
        x: x + (Math.random() - 0.5) * 26,
        y: scene.waterY - 2,
        vx: (Math.random() - 0.5) * 190 * strength,
        vy: -(120 + Math.random() * 320) * strength,
        size: 1.5 + Math.random() * 2.8,
        life: 0.5 + Math.random() * 0.4,
        grav: 900,
      });
    }
  }

  addBubble(x, y) {
    this.addFx({
      type: 'bubble',
      x,
      y,
      vx: (Math.random() - 0.5) * 10,
      vy: -30 - Math.random() * 40,
      size: 1.6 + Math.random() * 3,
      life: 0.9 + Math.random() * 0.9,
      wobble: Math.random() * TAU,
    });
  }

  addSparks(x, y, n, color) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const sp = 50 + Math.random() * 180;
      this.addFx({
        type: 'spark',
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 2,
        color,
        life: 0.25 + Math.random() * 0.35,
      });
    }
  }

  addDust(x, y, n) {
    for (let i = 0; i < n; i++) {
      this.addFx({
        type: 'drop',
        x: x + (Math.random() - 0.5) * 40,
        y,
        vx: (Math.random() - 0.5) * 60,
        vy: -10 - Math.random() * 30,
        size: 2 + Math.random() * 3,
        life: 0.4 + Math.random() * 0.4,
        grav: -10,
      });
    }
  }

  addText(x, y, text, color, size, life = 1.2) {
    this.addFx({ type: 'text', x, y, text, color, size, vx: 0, vy: -26, life });
  }

  updateFx(dt) {
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const fx = this.fx[i];
      fx.life -= dt;
      if (fx.life <= 0) {
        this.fx.splice(i, 1);
        continue;
      }
      if (fx.type === 'ring') {
        fx.r += dt * 180;
      } else {
        if (fx.grav) fx.vy += fx.grav * dt;
        fx.x += (fx.vx || 0) * dt;
        fx.y += (fx.vy || 0) * dt;
        if (fx.type === 'bubble') {
          fx.x += Math.sin(this.time * 5 + fx.wobble) * 0.6;
        }
      }
    }
  }

  // =========================================================================
  //  Цикл
  // =========================================================================

  loop(now) {
    // Следующий кадр заказываем до работы: одна ошибка в update/draw не должна
    // навсегда останавливать анимацию и оставлять игру «зависшей».
    requestAnimationFrame(this.loop);

    // На дисплеях 90/120 Гц лишние кадры только греют телефон: держим ~60 к/с.
    if (this.frameGate == null) this.frameGate = 0;
    this.frameGate += Math.max(0, now - this.last);
    if (this.frameGate < 13.5) return;
    const raw = this.frameGate / 1000;
    this.frameGate = 0;
    this.last = now;
    const dt = clamp(raw || 0.016, 0.001, 0.05);
    this.dt = dt;
    this.syncHealthAlarm();
    this.syncHeatAlarm();

    // Логика и отрисовка ловятся по отдельности: ошибка в update раньше
    // пропускала draw, и картинка «замерзала» навсегда.
    try {
      this.update(dt);
      this.updateError = null;
    } catch (err) {
      if (this.updateError !== err) {
        this.updateError = err;
        console.error('Кадр игры упал:', err);
      }
    }
    try {
      this.renderer.draw(this);
    } catch (err) {
      if (this.drawError !== err) {
        this.drawError = err;
        console.error('Отрисовка упала:', err);
      }
    }
  }
}
