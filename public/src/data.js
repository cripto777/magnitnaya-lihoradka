// ============================================================================
//  ДАННЫЕ БАЛАНСА — аналог ScriptableObject в Unity.
//
//  Всё, что поддаётся балансировке, лежит в этом файле: снаряжение, магазин,
//  находки, локации, палитры сцен. Логика игры ничего не знает о конкретных
//  предметах — она перебирает массивы ниже.
//
//  Чтобы добавить находку: допишите объект в FINDS и её id в loot нужных
//  локаций. Чтобы добавить локацию: объект в LOCATIONS (+ иконку в ui.js и,
//  при желании, новые props в render.js).
//
//  Поля снаряжения:
//    Магнит:  pullForce (кг), radius (м), throwPenalty (0..1), price
//    Верёвка: durability (кг), pullSpeed (множитель), price
//
//  Поля находки:
//    weight (кг), price (монет), size (px), shape, color, spawn (частота)
// ============================================================================

export const WORLD = {
  height: 900, // логическая высота кадра (ширина считается от пропорций экрана)

  waterLine: 0.455, // уровень воды (доля высоты кадра)
  bedLine: 0.845, // дно реки
  shoreFrac: 0.115, // где кончается берег
  shoreMin: 104,
  shoreMax: 236,

  // Радиус магнита задан в метрах. На экране 1.5 м = 18% ширины воды.
  radiusScale: 0.18,

  maxPullFactor: 0.3,
  maxPullMin: 110,
  maxPullMax: 320,

  flightMin: 0.62,
  flightMax: 1.35,
  sinkTime: 1.55,
  pullBaseTime: 2.7,
  strainTime: 1.35,
  snapTime: 1.5,

  // Здоровье: каждый заброс отнимает силы, еда их возвращает.
  healthMax: 100,
  healthPerCast: 6,
  lowHealth: 30, // ниже — бросок заметно слабее, пора есть

  // Дальность ограничена длиной верёвки: 1 метр = 5% ширины воды.
  ropeMeters: 0.05,

  // Бобр: всегда плавает у поверхности, иногда ныряет в норку (тогда заброс
  // безопасен) и время от времени бросается на магнит.
  beaverSpeed: 44,
  beaverAttackSpeed: 165,
  beaverAttackChance: 0.5,
  beaverHideChance: 0.45,
  beaverHideTime: [4.5, 9],
  beaverSafeTime: 7,
  beaverAttackDamage: 0.45, // шанс потерять одну находку при ударе по магниту

  // Своровские болота: бобр валит ольхи, брёвна перехватывают заброс.
  swampLogEvery: [15, 24],
  swampLogLife: 22,

  // Мурена на Пляжах Египта: плавает у дна, бросается на магнит и кусается.
  moraySpeed: 74,
  morayLungeSpeed: 220,
  morayBiteRange: 40,
  morayBiteCooldown: 4.6,
  morayDamage: 7,
  morayDropChance: 0.75,
};

// ============================================================================
//  ВЕРЁВКИ
// ============================================================================
export const ROPES = [
  {
    id: 'rope_cotton',
    name: 'Бечёвка',
    durability: 10,
    length: 9,
    pullSpeed: 0.8,
    color: '#e6d6b4',
    accent: '#b9a47c',
    tag: 'Стартовая, короткая',
  },
  {
    id: 'rope_hemp',
    name: 'Пеньковая',
    durability: 25,
    length: 14,
    pullSpeed: 1.0,
    color: '#d3ae72',
    accent: '#9c7742',
    tag: 'Рабочая лошадка',
  },
  {
    id: 'rope_nylon',
    name: 'Капроновая',
    durability: 50,
    length: 19,
    pullSpeed: 1.2,
    color: '#9fe0d4',
    accent: '#5fa89b',
    tag: 'Быстрая и прочная',
  },
  {
    id: 'rope_steel',
    name: 'Стальной трос',
    durability: 120,
    length: 25,
    pullSpeed: 0.6,
    color: '#a9b4c2',
    accent: '#66717f',
    tag: 'Тяжёлый, но самый длинный',
  },
];

// ============================================================================
//  ЕДА. Покупается в магазине и сразу съедается: меняет здоровье.
//  good — полезное, junk — вредное (дешёвое, но отнимает силы).
// ============================================================================
export const FOOD = [
  { id: 'food_cucumber', name: 'Огурцы', health: 8, good: true, tag: 'Свежие, хрустящие' },
  { id: 'food_tomato', name: 'Помидоры', health: 10, good: true, tag: 'Пара штук' },
  { id: 'food_apple', name: 'Яблоки', health: 12, good: true, tag: 'Хруст и витамины' },
  { id: 'food_bread', name: 'Хлеб', health: 18, good: true, tag: 'Сытно и просто' },
  { id: 'food_tea', name: 'Чай', health: 15, good: true, tag: 'Термос, горячий' },
  { id: 'food_chicken', name: 'Курица', health: 30, good: true, tag: 'Много белка' },
  { id: 'food_sushi', name: 'Суши', health: 38, good: true, tag: 'Щедрый набор' },
  { id: 'food_chips', name: 'Чипсы', health: -12, good: false, tag: 'Солёные, вредные' },
  { id: 'food_chocolate', name: 'Шоколадка', health: -10, good: false, tag: 'Сладкий допинг' },
  { id: 'food_soda', name: 'Газировка', health: -8, good: false, tag: 'Сахар и пузыри' },
  { id: 'food_candy', name: 'Конфеты', health: -9, good: false, tag: 'Горсть карамели' },
];

// ============================================================================
//  СНАРЯЖЕНИЕ (одежда). Покупается один раз, эффект постоянный.
// ============================================================================
export const GEAR_ITEMS = [
  {
    id: 'gear_gloves',
    name: 'Перчатки',
    effect: '+10% к силе удержания',
    desc: 'Прорезиненные, не скользят на верёвке.',
    icon: 'gloves',
  },
  {
    id: 'gear_sneakers',
    name: 'Кроссовки',
    effect: '+10 к максимуму здоровья',
    desc: 'Удобные беговые кроссовки. Больше сил про запас.',
    icon: 'sneakers',
  },
  {
    id: 'gear_jacket',
    name: 'Куртка',
    effect: '+20 к максимуму здоровья',
    desc: 'Тёплая, не промокает. Больше сил про запас.',
    icon: 'jacket',
  },
  {
    id: 'gear_glasses',
    name: 'Очки от солнца',
    effect: '+10% к дальности броска',
    desc: 'Блики не мешают целиться.',
    icon: 'glasses',
  },
  {
    id: 'gear_bucket',
    name: 'Ведро для находок',
    effect: 'Удерживает золото из горшочков',
    desc: 'Без ведра золото рассыпается и падает обратно в воду.',
    icon: 'bucket',
  },
  {
    id: 'gear_lifevest',
    name: 'Спасательный жилет',
    effect: 'Патруль МЧС не штрафует',
    desc: 'Ярко-оранжевый жилет. Без него патруль МЧС выпишет штраф.',
    icon: 'vest',
  },
  {
    id: 'gear_winch',
    name: 'Лебёдка',
    effect: 'Нужна для тяжёлого: корабль и колесо трактора',
    desc: 'Ручная лебёдка с тросом. Сдвигает тяжёлые предметы: разбитый корабль на рифе Мальдив и колесо трактора на Водопадах Минска.',
    icon: 'winch',
  },
  {
    id: 'gear_bicycle',
    name: 'Велосипед',
    effect: 'Переправа по Цнянке без лодки',
    desc: 'Складной велосипед для дамбы: с берега на остров и на другой пляж можно ездить без лодки.',
    icon: 'bike',
  },
  {
    id: 'gear_pinpointer',
    name: 'Пинпойнтер',
    effect: 'Находит металл под скамейкой',
    desc: 'Ручной металлоискатель. С ним под скамейкой на острове Цнянки отыщется алюминиевая педаль, а на дне — мелкие грузы.',
    icon: 'pinpointer',
  },
  {
    id: 'gear_mask',
    name: 'Маска для ныряния',
    effect: 'Погружение с яхты и корабля',
    desc: 'Стекло в резиновой оправе и трубка. Вместе с пинпойнтером позволяет нырять с палубы яхты или корабля и собирать мелкие грузы.',
    icon: 'mask',
  },
  {
    id: 'gear_harpoon',
    name: 'Подводное ружьё',
    effect: 'Стрельба под водой',
    desc: 'Пневматическое ружьё для подводной охоты. Отгоняет акулу, ската и осьминога. В кита стрелять нельзя — штраф 1000 монет. Мурену ружьё не берёт.',
    icon: 'harpoon',
  },
];

// ============================================================================
//  ПАТРОНЫ. Покупаются в магазине за монеты и расходуются при стрельбе.
// ============================================================================
export const AMMO_ITEMS = [
  {
    id: 'ammo_harpoon',
    name: 'Патроны для ружья',
    pack: 5,
    desc: 'Рожок на 5 выстрелов для подводного ружья. Стреляет по акуле, скату и осьминогу.',
  },
];

// ============================================================================
//  МАГНИТЫ
// ============================================================================
export const MAGNETS = [
  {
    id: 'magnet_ferrite',
    name: 'Керамика',
    pullForce: 10,
    radius: 0.5,
    throwPenalty: 0,
    color: '#4c5057',
    pole: '#b9c1ca',
    repairCost: 20,
    tag: 'Летит далеко, тянет мало',
  },
  {
    id: 'magnet_neodym35',
    name: 'Неодим N35',
    pullForce: 60,
    radius: 1.2,
    throwPenalty: 0.2,
    color: '#c3c9d2',
    pole: '#8d97a4',
    repairCost: 90,
    tag: 'Сильный, летит ближе',
  },
  {
    id: 'magnet_neodym52',
    name: 'Неодим N52',
    pullForce: 180,
    radius: 1.5,
    throwPenalty: 0.4,
    color: '#ffb545',
    pole: '#b87418',
    repairCost: 220,
    tag: 'Тянет всё, но падает у берега',
  },
  {
    id: 'magnet_grapple',
    name: 'Кошка-трезубец',
    pullForce: 110,
    radius: 1.3,
    throwPenalty: 0.3,
    color: '#7a8a96',
    pole: '#e2e8ec',
    repairCost: 140,
    tag: 'Четыре лапы: цепляет то, что не прилипает',
  },
];

// ============================================================================
//  ПОГОДА. Выпадает случайно каждый раз, когда выходишь с карты в локацию
//  (см. Game.enterLocation). Влияет на видимость кладов, верёвку, лёд, людей.
//  Набор допустимой погоды задаётся в LOCATIONS.climates.
// ============================================================================
export const WEATHER = [
  {
    id: 'clear',
    name: 'Ясно',
    short: 'Ясно',
    icon: '☼',
    desc: 'Спокойная вода. Клады видно по золотому блеску на дне.',
  },
  {
    id: 'snow',
    name: 'Снегопад',
    short: 'Снег',
    icon: '❄',
    desc: 'Снег и муть: клады почти не видны, блеск едва пробивается.',
    glow: 0.18,
  },
  {
    id: 'rain',
    name: 'Дождь',
    short: 'Дождь',
    icon: '☂',
    desc: 'Верёвка мокрая и скользит: прочность −20% и риск сорвать улов.',
    rope: 0.8,
    slip: 0.3,
  },
  {
    id: 'frost',
    name: 'Мороз',
    short: 'Мороз',
    icon: '✳',
    desc: 'Воду сковало льдом. Пробивай лёд забросами — только потом достанешь дно.',
    ice: 3,
  },
  {
    id: 'heat',
    name: 'Жара',
    short: 'Жара',
    icon: '☀',
    desc: 'На воду выбегают купальщики. Попал в человека — плати штраф.',
    swimmers: true,
    fine: 200,
  },
];

// ============================================================================
//  ТРАНСПОРТ. Любое судно покупается один раз, даёт бонус к дальности броска
//  и позволяет сесть в него и плавать по воде, забрасывая магнит с борта.
//  Самая первая лодка открывает атоллы (локация «Мальдивы»).
//  tier влияет только на вид корпуса в render.js.
// ============================================================================
export const VESSELS = [
  {
    id: 'vessel_boat',
    name: 'Лодка',
    rangeBonus: 0.12,
    tier: 1,
    tag: 'Плоскодонка с мотором',
    desc: 'Достаёт до дальней воды: +12% к дальности и открывает Мальдивы.',
    hull: '#5a4632',
    trim: '#2f6b6f',
    sail: null,
  },
  {
    id: 'vessel_motorboat',
    name: 'Катер',
    rangeBonus: 0.2,
    tier: 2,
    tag: 'Быстрый и устойчивый',
    desc: 'Стеклопластиковый катер: +20% к дальности и больше воды за один заброс.',
    hull: '#d8dde2',
    trim: '#2f5f8f',
    sail: null,
  },
  {
    id: 'vessel_yacht',
    name: 'Яхта',
    rangeBonus: 0.28,
    tier: 3,
    tag: 'Паруса и полированный тик',
    desc: 'Прогулочная яхта: +28% к дальности. С палубы видно всю акваторию.',
    hull: '#f0ece0',
    trim: '#8a5a34',
    sail: '#f6f0e0',
  },
  {
    id: 'vessel_ship',
    name: 'Корабль',
    rangeBonus: 0.35,
    tier: 4,
    tag: 'Ныряние с палубы и лебёдка на борту',
    desc: 'Двухмачтовый шлюп: с палубы можно нырять, на борт ставят лебёдку, +35% к дальности броска.',
    hull: '#4a3524',
    trim: '#c8a24a',
    sail: '#e8dcc0',
  },
];

// ============================================================================
//  СКИНЫ СУДОВ. Только внешний вид: бонусы и характеристики не меняются.
//  ownedSkins и skinId хранятся в сохранении, цена — в CATALOG.
// ============================================================================
export const VESSEL_SKINS = [
  {
    id: 'skin_boat',
    vesselId: 'vessel_boat',
    name: 'Вёсельная лодка',
    tag: 'Скин для лодки',
    desc: 'Зелёный корпус с неоновой окантовкой, вёсла, эмблема-магнит и молнии. Меняет только вид лодки: дальность и бонусы прежние.',
  },
  {
    id: 'skin_motorboat',
    vesselId: 'vessel_motorboat',
    name: 'Неоновый катер',
    tag: 'Скин для катера',
    desc: 'Синий корпус с языками пламени, неоновой подсветкой, лобовым стеклом и эмблемой-магнитом. Меняет только вид катера: дальность и бонусы прежние.',
  },
  {
    id: 'skin_yacht',
    vesselId: 'vessel_yacht',
    name: 'Яхта',
    tag: 'Скин для яхты',
    desc: 'Белый корпус с синей волной, золотые перила, спасательный круг и флаг с якорем. Меняет только вид яхты: дальность и бонусы прежние.',
  },
  {
    id: 'skin_ship',
    vesselId: 'vessel_ship',
    name: 'Неоновый магнит',
    tag: 'Скин для корабля',
    desc: 'Тёмный корпус с розовой и голубой неоновой подсветкой, эмблемы-магниты на носу и рубке, антенна и светящиеся окна. Меняет только вид корабля: дальность и бонусы прежние.',
  },
];

// ============================================================================
//  НАХОДКИ. Все с тегом Metal. spawn — относительная частота в пуле локации.
// ============================================================================
export const FINDS = [
  // --- универсальная мелочь -------------------------------------------------
  { id: 'item_bottlecap', name: 'Пробка', weight: 0.1, price: 2, size: 20, shape: 'cap', color: '#e2b04a', spawn: 22 },
  { id: 'item_coin', name: 'Монета', weight: 0.05, price: 6, size: 18, shape: 'coin', color: '#c9a24a', spawn: 24 },
  { id: 'item_spoon', name: 'Ложка', weight: 0.3, price: 10, size: 32, shape: 'spoon', color: '#c9ced6', spawn: 18 },
  { id: 'item_can', name: 'Алюминиевая банка', weight: 0.05, price: 3, size: 22, shape: 'can', color: '#b8c0c8', spawn: 14 },

  // --- Амстердам -----------------------------------------------------------
  { id: 'item_bell', name: 'Велосипедный звонок', weight: 0.15, price: 14, size: 20, shape: 'bell', color: '#b08a3a', spawn: 12 },
  { id: 'item_bike_chain', name: 'Велосипедная цепь', weight: 1.2, price: 32, size: 30, shape: 'chain', color: '#5a5f63', spawn: 10 },
  { id: 'item_silver_spoon', name: 'Серебряная ложка', weight: 0.25, price: 30, size: 34, shape: 'spoon', color: '#dfe4ea', spawn: 9 },
  { id: 'item_phone', name: 'Нокиа 3310', weight: 0.4, price: 40, size: 24, shape: 'phone', color: '#4f6f8f', spawn: 8 },
  { id: 'item_candlestick', name: 'Медный подсвечник', weight: 2.5, price: 55, size: 34, shape: 'vase', color: '#b08a4a', spawn: 6 },
  { id: 'item_casket', name: 'Шкатулка', weight: 6, price: 180, size: 40, shape: 'safe', color: '#6a4a2a', spawn: 3 },

  // --- Мельница ------------------------------------------------------------
  { id: 'item_horseshoe', name: 'Подкова', weight: 1.2, price: 45, size: 32, shape: 'horseshoe', color: '#6a6f72', spawn: 16 },
  { id: 'item_old_coin', name: 'Червонец', weight: 0.05, price: 70, size: 18, shape: 'coin', color: '#d8b65a', spawn: 14 },
  { id: 'item_sickle', name: 'Ржавый серп', weight: 2, price: 55, size: 36, shape: 'sickle', color: '#7a8380', spawn: 11 },
  { id: 'item_bolt', name: 'Мельничный болт', weight: 3, price: 25, size: 22, shape: 'coin', color: '#7a7f84', spawn: 10 },
  { id: 'item_chest', name: 'Сундук', weight: 30, price: 700, size: 58, shape: 'chest', color: '#6a4a2a', spawn: 3 },

  // --- Фонтаны Минска: мелочь со дна городского водоёма -------------------
  { id: 'item_lighter', name: 'Зажигалка', weight: 0.08, price: 9, size: 22, shape: 'lighter', color: '#c9483a', spawn: 18 },
  {
    id: 'item_coin_1980',
    name: 'Монета 1980 года',
    weight: 0.05,
    price: 250,
    size: 24,
    shape: 'coin1980',
    color: '#e0bd62',
    spawn: 0,
    quest: true,
    questLabel: 'монета',
  },

  // --- Минск ---------------------------------------------------------------
  { id: 'item_old_key', name: 'Старинный ключ', weight: 0.2, price: 60, size: 26, shape: 'keys', color: '#b08a3a', spawn: 10 },
  { id: 'item_wrench', name: 'Ключ', weight: 1.5, price: 25, size: 36, shape: 'wrench', color: '#9fa8b2', spawn: 12 },
  { id: 'item_bronze_gate', name: 'Бронзовая деталь', weight: 12, price: 170, size: 48, shape: 'wrench', color: '#9a7a3a', spawn: 6 },
  { id: 'item_safe', name: 'Сейф', weight: 20, price: 2000, size: 62, shape: 'safe', color: '#3f6b5c', spawn: 1 },

  // --- Цнянка --------------------------------------------------------------
  { id: 'item_watch', name: 'Пляжные часы', weight: 0.25, price: 80, size: 24, shape: 'watch', color: '#c8b06a', spawn: 13 },
  { id: 'item_badge', name: 'Советский значок', weight: 0.05, price: 45, size: 18, shape: 'badge', color: '#b0342a', spawn: 14 },
  { id: 'item_sinker', name: 'Рыболовное грузило', weight: 0.3, price: 12, size: 18, shape: 'coin', color: '#6a7078', spawn: 16 },
  { id: 'item_gold_chain', name: 'Золотая цепочка', weight: 0.1, price: 140, size: 26, shape: 'chain', color: '#e0c060', spawn: 6 },
  { id: 'item_mangal', name: 'Мангал', weight: 8, price: 35, size: 36, shape: 'safe', color: '#4a4a44', spawn: 6 },

  // --- задания Цнянского водохранилища -------------------------------------
  { id: 'item_brass_key', name: 'Массивный латунный ключ', weight: 1.4, price: 0, size: 34, shape: 'keys', color: '#c9a24a', spawn: 0, quest: true, questLabel: 'ключ' },
  { id: 'item_rebus_tablet', name: 'Железная табличка с ребусом', weight: 2.2, price: 0, size: 46, shape: 'steelTablet', color: '#9aa6ae', spawn: 0, quest: true, questLabel: 'табличка' },
  {
    id: 'item_disk_phone',
    name: 'Тяжёлый дисковый телефон',
    weight: 9,
    price: 0,
    size: 44,
    shape: 'rotaryPhone',
    color: '#3f4a44',
    spawn: 0,
    quest: true,
    questLabel: 'телефон',
    reqMagnet: ['magnet_ferrite'],
    reqText: 'Клад хрупкий: нужен только самый слабый магнит «Керамика»',
  },
  {
    id: 'item_amber_coin',
    name: 'Янтарь с советской монетой',
    weight: 13,
    price: 0,
    size: 48,
    shape: 'amber',
    color: '#d99a3a',
    spawn: 0,
    quest: true,
    questLabel: 'янтарь',
    reqMagnet: ['magnet_neodym52'],
    reqRope: ['rope_steel'],
    reqText: 'Нужен магнит N52 и стальной трос',
  },
  { id: 'item_bike_pedal', name: 'Педаль велосипеда «Аист»', weight: 0.5, price: 0, size: 30, shape: 'pedal', color: '#b8c0c6', spawn: 0, quest: true, questLabel: 'педаль' },
  { id: 'item_bottle_net', name: 'Сетка с бутылками', weight: 3, price: 0, size: 42, shape: 'net', color: '#7d8a6a', spawn: 0, quest: true, questLabel: 'сетка' },

  // --- Египет --------------------------------------------------------------
  { id: 'item_piastre', name: 'Пиастр', weight: 0.05, price: 35, size: 18, shape: 'coin', color: '#c9a24a', spawn: 22 },
  { id: 'item_dive_reg', name: 'Деталь снаряжения', weight: 1, price: 70, size: 32, shape: 'wrench', color: '#d8a030', spawn: 12 },
  { id: 'item_bangle', name: 'Золотой браслет', weight: 0.3, price: 260, size: 26, shape: 'ring', color: '#e8c060', spawn: 5 },
  { id: 'item_hookah', name: 'Медный кальян', weight: 45, price: 320, size: 56, shape: 'vase', color: '#a8763a', spawn: 4 },
  { id: 'item_grapnel', name: 'Якорь-кошка', weight: 10, price: 60, size: 36, shape: 'anchor', color: '#6a7078', spawn: 7 },

  // --- задания Пляжей Египта ------------------------------------------------
  { id: 'item_spearhead', name: 'Железный наконечник копья времён фараонов', weight: 1.8, price: 0, size: 42, shape: 'spearhead', color: '#8b989e', spawn: 0, quest: true, questLabel: 'наконечник' },
  {
    id: 'item_sword_kladdenets',
    name: 'Меч-кладенец',
    weight: 12,
    price: 0,
    size: 58,
    shape: 'sword',
    color: '#cfd8dc',
    spawn: 0,
    quest: true,
    questLabel: 'меч',
    reqMagnet: ['magnet_neodym52'],
    reqRope: ['rope_steel'],
    reqText: 'Клинок застрял в камне: нужен магнит N52 и стальной трос',
  },
  { id: 'item_bronze_belt', name: 'Бронзовый пояс с арабской надписью', weight: 3.2, price: 0, size: 48, shape: 'belt', color: '#bd8a44', spawn: 0, quest: true, questLabel: 'пояс' },
  { id: 'item_ramses_seal', name: 'Свинцовая печать с оттиском картуша Рамсеса II', weight: 0.6, price: 0, size: 34, shape: 'seal', color: '#9aa09a', spawn: 0, quest: true, questLabel: 'печать' },
  {
    id: 'item_mummy_thutmose',
    name: 'Мумия фараона Тутмоса',
    weight: 34,
    price: 0,
    size: 66,
    shape: 'mummy',
    color: '#d8c9a0',
    spawn: 0,
    quest: true,
    questLabel: 'мумия',
    reqMagnet: ['magnet_neodym52'],
    reqRope: ['rope_steel'],
    reqText: 'Мумия тяжёлая: нужен магнит N52 и стальной трос',
  },
  { id: 'item_egypt_jewelry', name: 'Украшения из мумии Тутмоса', weight: 2.1, price: 4500, size: 46, shape: 'necklace', color: '#f0c65a', spawn: 0, treasure: true, treasureOnly: true },

  // 10 табличек с английскими словами: вытянул — увидел слово и перевод.
  { id: 'item_en_tablet_1', name: 'Табличка «pyramid»', weight: 0.8, price: 40, size: 36, shape: 'wordTablet', color: '#d8c08a', spawn: 0, tablet: true, tabletIndex: 0, en: 'pyramid', ru: 'пирамида' },
  { id: 'item_en_tablet_2', name: 'Табличка «camel»', weight: 0.8, price: 40, size: 36, shape: 'wordTablet', color: '#d8c08a', spawn: 0, tablet: true, tabletIndex: 1, en: 'camel', ru: 'верблюд' },
  { id: 'item_en_tablet_3', name: 'Табличка «mummy»', weight: 0.8, price: 40, size: 36, shape: 'wordTablet', color: '#d8c08a', spawn: 0, tablet: true, tabletIndex: 2, en: 'mummy', ru: 'мумия' },
  { id: 'item_en_tablet_4', name: 'Табличка «treasure»', weight: 0.8, price: 40, size: 36, shape: 'wordTablet', color: '#d8c08a', spawn: 0, tablet: true, tabletIndex: 3, en: 'treasure', ru: 'сокровище' },
  { id: 'item_en_tablet_5', name: 'Табличка «fish»', weight: 0.8, price: 40, size: 36, shape: 'wordTablet', color: '#d8c08a', spawn: 0, tablet: true, tabletIndex: 4, en: 'fish', ru: 'рыба' },
  { id: 'item_en_tablet_6', name: 'Табличка «water»', weight: 0.8, price: 40, size: 36, shape: 'wordTablet', color: '#d8c08a', spawn: 0, tablet: true, tabletIndex: 5, en: 'water', ru: 'вода' },
  { id: 'item_en_tablet_7', name: 'Табличка «sand»', weight: 0.8, price: 40, size: 36, shape: 'wordTablet', color: '#d8c08a', spawn: 0, tablet: true, tabletIndex: 6, en: 'sand', ru: 'песок' },
  { id: 'item_en_tablet_8', name: 'Табличка «sword»', weight: 0.8, price: 40, size: 36, shape: 'wordTablet', color: '#d8c08a', spawn: 0, tablet: true, tabletIndex: 7, en: 'sword', ru: 'меч' },
  { id: 'item_en_tablet_9', name: 'Табличка «gold»', weight: 0.8, price: 40, size: 36, shape: 'wordTablet', color: '#d8c08a', spawn: 0, tablet: true, tabletIndex: 8, en: 'gold', ru: 'золото' },
  { id: 'item_en_tablet_10', name: 'Табличка «pharaoh»', weight: 0.8, price: 40, size: 36, shape: 'wordTablet', color: '#d8c08a', spawn: 0, tablet: true, tabletIndex: 9, en: 'pharaoh', ru: 'фараон' },

  // --- Болота --------------------------------------------------------------
  { id: 'item_hook', name: 'Рыбацкий крючок', weight: 0.05, price: 8, size: 18, shape: 'hook', color: '#8a9090', spawn: 18 },
  { id: 'item_chain', name: 'Чугунная цепь', weight: 18, price: 110, size: 44, shape: 'chain', color: '#4a4f4f', spawn: 8 },
  { id: 'item_compass', name: 'Латунный компас', weight: 0.4, price: 130, size: 26, shape: 'watch', color: '#b08a4a', spawn: 8 },

  // --- Своровские болота: находки в водорослях и на дне -------------------
  {
    id: 'treasure_bell',
    name: 'Затопленный колокол',
    weight: 52,
    price: 1800,
    size: 56,
    shape: 'bell',
    color: '#6f7a5a',
    spawn: 0,
    quest: true,
    treasure: true,
    reqMagnet: ['magnet_grapple'],
    reqRope: ['rope_steel'],
    reqText: 'Колокол ушёл в ил и оброс водорослями: нужна «Кошка-трезубец» и стальной трос',
  },
  {
    id: 'treasure_miller_chest',
    name: 'Сундук мельника',
    weight: 38,
    price: 1500,
    size: 54,
    shape: 'chest',
    color: '#5a4026',
    spawn: 0,
    quest: true,
    treasure: true,
    reqMagnet: ['magnet_grapple', 'magnet_neodym52'],
    reqRope: ['rope_steel'],
    reqHealth: 0.6,
    reqText: 'Сундук затянуло под корягу: нужен N52 или кошка, стальной трос и больше 60% здоровья',
  },
  {
    id: 'item_silver_belt',
    name: 'Серебряный пояс с надписью «Ефросиня»',
    weight: 1.6,
    price: 1650,
    size: 44,
    shape: 'belt',
    color: '#d8dde2',
    spawn: 0,
    quest: true,
    reqMagnet: ['magnet_neodym35', 'magnet_neodym52', 'magnet_grapple'],
    reqRope: ['rope_nylon', 'rope_steel'],
    reqText: 'Пояс в водорослях: нужен магнит от N35 и капроновая верёвка',
  },
  {
    id: 'item_alder_bracelet',
    name: 'Ольховый браслет с бриллиантами',
    weight: 0.3,
    price: 2400,
    size: 30,
    shape: 'ring',
    color: '#e8d8b0',
    spawn: 0,
    quest: true,
    reqGear: ['gear_pinpointer'],
    reqRope: ['rope_nylon', 'rope_steel'],
    reqText: 'Браслет почти врос в ольховые корни: без пинпойнтера его не найти',
  },
  {
    id: 'item_carpenter_box',
    name: 'Ящик с плотницким инструментом',
    weight: 11,
    price: 800,
    size: 44,
    shape: 'chest',
    color: '#8a6a3c',
    spawn: 0,
    quest: true,
    reqMagnet: ['magnet_neodym35', 'magnet_neodym52', 'magnet_grapple'],
    reqRope: ['rope_nylon', 'rope_steel'],
    reqText: 'Ящик придавило бревном: оттолкни бревно магнитом',
  },
  {
    id: 'item_minsk_moto',
    name: 'Мотоцикл «Минск»',
    weight: 95,
    price: 3200,
    size: 62,
    shape: 'bicycle',
    color: '#7a2f24',
    spawn: 0,
    quest: true,
    treasure: true,
    reqMagnet: ['magnet_grapple'],
    reqRope: ['rope_steel'],
    reqHealth: 0.8,
    reqText: 'Мотоцикл утонул у пирса: нужна «Кошка-трезубец», стальной трос и больше 80% здоровья',
  },
  { id: 'item_algae_chest', name: 'Кованый ларец в водорослях', weight: 5.5, price: 900, size: 40, shape: 'chest', color: '#4f6b52', spawn: 0, treasure: true },
  { id: 'item_algae_jewelry', name: 'Украшения в водорослях', weight: 0.4, price: 1200, size: 30, shape: 'necklace', color: '#e8c86a', spawn: 0 },
  { id: 'item_gold_horseshoe', name: 'Золотая подкова', weight: 0.7, price: 1200, size: 32, shape: 'horseshoe', color: '#ffd257', spawn: 0, quest: true },
  { id: 'item_swamp_tablet', name: 'Табличка с ребусом на ольхе', weight: 2.4, price: 0, size: 46, shape: 'tablet', color: '#9aa6ae', spawn: 0, quest: true },
  {
    id: 'item_mangrove_anchor',
    name: 'Якорь «Чёрной жемчужины»',
    weight: 24,
    price: 1800,
    size: 56,
    shape: 'anchor',
    color: '#7a8388',
    spawn: 0,
    quest: true,
    reqMagnet: ['magnet_grapple'],
    reqRope: ['rope_steel'],
    reqText: 'Якорь запутался в мангровых корнях: нужна «Кошка-трезубец» и стальной трос',
  },

  // --- клады локаций: редкая, дорогая добыча ---------------------------------
  { id: 'treasure_amsterdam', name: 'Ларец смотрителя моста', weight: 9, price: 2600, size: 52, shape: 'chest', color: '#8a6a3a', spawn: 0, treasure: true },
  { id: 'treasure_mill', name: 'Мельничный ларец', weight: 8, price: 1400, size: 48, shape: 'chest', color: '#6a5232', spawn: 0, treasure: true },
  { id: 'treasure_minsk', name: 'Бронзовый венок', weight: 5, price: 1800, size: 42, shape: 'ring', color: '#b08a4a', spawn: 0, treasure: true },
  { id: 'treasure_tsnyansk', name: 'Пляжный клад', weight: 7, price: 1600, size: 46, shape: 'safe', color: '#4f6f7a', spawn: 0, treasure: true },
  { id: 'treasure_egypt', name: 'Золотой скарабей', weight: 1.2, price: 3200, size: 34, shape: 'badge', color: '#e8c35a', spawn: 0, treasure: true },
  { id: 'treasure_swamps', name: 'Янтарный идол', weight: 4, price: 2400, size: 38, shape: 'vase', color: '#c88a3a', spawn: 0, treasure: true },
  { id: 'treasure_maldives', name: 'Жемчужина лагуны', weight: 0.2, price: 5200, size: 26, shape: 'ring', color: '#f4f0e4', spawn: 0, treasure: true },

  // --- Пляж Занзибара -------------------------------------------------------
  { id: 'item_zanz_sapphire', name: 'Сапфир султана', weight: 0.1, price: 1200, size: 24, shape: 'ring', color: '#4a8fe8', spawn: 6 },
  { id: 'item_zanz_amber', name: 'Старинный янтарь', weight: 0.2, price: 750, size: 26, shape: 'amber', color: '#e0a03a', spawn: 5 },
  { id: 'treasure_zanzibar', name: 'Ларец торговца пряностями', weight: 1.6, price: 4200, size: 42, shape: 'chest', color: '#7a4a24', spawn: 0, treasure: true },

  // --- Мирский замок -------------------------------------------------------
  { id: 'item_mir_gate_key', name: 'Ключ от ворот замка', weight: 0.3, price: 0, size: 26, shape: 'keys', color: '#e8c060', spawn: 0 },
  { id: 'item_empty_armor', name: 'Пустой доспех', weight: 16, price: 3, size: 52, shape: 'armor', color: '#7c848c', spawn: 0 },
  { id: 'item_knight_spur', name: 'Рыцарская шпора', weight: 1.2, price: 900, size: 34, shape: 'spur', color: '#e0c060', spawn: 0 },
  { id: 'item_silver_horseshoe', name: 'Серебряная подкова', weight: 0.7, price: 700, size: 34, shape: 'horseshoe', color: '#dfe4ea', spawn: 0 },
  { id: 'item_mir_casket', name: 'Кованый ларец', weight: 6, price: 1300, size: 42, shape: 'chest', color: '#4c5258', spawn: 0 },
  { id: 'item_mir_gold', name: 'Золотая монета из зеркала', weight: 0.05, price: 80, size: 18, shape: 'coin', color: '#ffd257', spawn: 0 },
  { id: 'treasure_radziwill', name: 'Ларец Радзивилла', weight: 12, price: 6000, size: 58, shape: 'chest', color: '#8a5a2c', spawn: 0, treasure: true },

  // --- золотой ключ и задания Амстердама ------------------------------------
  { id: 'item_gold_key', name: 'Золотой ключ', weight: 0.3, price: 0, size: 28, shape: 'keys', color: '#ffd257', spawn: 0, quest: true, questLabel: 'ключ' },
  { id: 'item_bronze_mermaid', name: 'Бронзовый флюгер-русалка', weight: 9.5, price: 0, size: 46, shape: 'mermaid', color: '#c49a4a', spawn: 0, quest: true, questLabel: 'задание' },
  {
    id: 'item_bicycle',
    name: 'Велосипед со дна',
    weight: 18,
    price: 0,
    size: 54,
    shape: 'bicycle',
    color: '#4a565c',
    spawn: 0,
    quest: true,
    questLabel: 'задание',
    reqMagnet: ['magnet_neodym35', 'magnet_neodym52'],
    reqRope: ['rope_nylon', 'rope_steel'],
    reqText: 'Нужен магнит N35 и капроновая верёвка',
  },
  {
    id: 'item_banker_safe',
    name: 'Сейф беглого банкира',
    weight: 26,
    price: 0,
    size: 58,
    shape: 'safe',
    color: '#4a5a52',
    spawn: 0,
    quest: true,
    questLabel: 'задание',
    reqMagnet: ['magnet_neodym52'],
    reqRope: ['rope_steel'],
    reqText: 'Нужен стальной трос и самый мощный магнит N52',
  },
  { id: 'item_amphora_map', name: 'Железная амфора с картой', weight: 8.5, price: 0, size: 42, shape: 'amphora', color: '#6f786f', spawn: 0, quest: true, questLabel: 'задание' },

  // --- пиратский клад Мальдив (после разгаданной карты) ---------------------
  { id: 'treasure_pirates', name: 'Сокровища пиратов', weight: 30, price: 6000, size: 58, shape: 'chest', color: '#7a4a24', spawn: 0, treasure: true },

  // --- задания Водопадов Минска ---------------------------------------------
  { id: 'item_clock_pendulum', name: 'Маятник башенных часов', weight: 12, price: 0, size: 44, shape: 'pendulum', color: '#c9a24a', spawn: 0, quest: true, questLabel: 'маятник' },
  {
    id: 'item_kolobike',
    name: 'Стальной велосипед «Kolobike»',
    weight: 16,
    price: 0,
    size: 54,
    shape: 'bicycle',
    color: '#b9c2cc',
    spawn: 0,
    quest: true,
    questLabel: 'велосипед',
    reqMagnet: ['magnet_neodym35'],
    reqRope: ['rope_nylon'],
    reqText: 'Нужен магнит N35 и капроновая верёвка',
  },
  {
    id: 'item_tractor_track',
    name: 'Гусеница трактора МТЗ',
    weight: 48,
    price: 0,
    size: 66,
    shape: 'track',
    color: '#5f5148',
    spawn: 0,
    quest: true,
    questLabel: 'гусеница',
    reqMagnet: ['magnet_neodym52'],
    reqRope: ['rope_steel'],
    reqHealth: 0.7,
    reqText: 'Нужен стальной трос, магнит N52 и здоровье больше 70%',
  },
  { id: 'item_minsk_tablet', name: 'Металлическая табличка', weight: 3, price: 0, size: 48, shape: 'steelTablet', color: '#9aa6ae', spawn: 0, quest: true, questLabel: 'табличка' },
  { id: 'item_metro_jar', name: 'Горшочек с жетонами метро', weight: 7, price: 0, size: 42, shape: 'jar', color: '#a8763a', spawn: 0, quest: true, questLabel: 'жетоны' },
  {
    id: 'item_lib_glass',
    name: 'Осколок стеклянного фасада',
    weight: 9,
    price: 0,
    size: 52,
    shape: 'glassShard',
    color: '#8fd6e8',
    spawn: 0,
    quest: true,
    questLabel: 'осколок',
    reqMagnet: ['magnet_neodym52'],
    reqRope: ['rope_steel'],
    reqHealth: 0.7,
    reqText: 'Нужен стальной трос, магнит N52 и здоровье больше 70%',
  },
  { id: 'item_frog_marker', name: 'Бронзовый «лягушонок»', weight: 6, price: 0, size: 42, shape: 'marker', color: '#b08a4a', spawn: 0, quest: true, questLabel: 'указатель' },

  // --- задания Старой мельницы ----------------------------------------------
  { id: 'item_clay_tablet', name: 'Глиняная табличка', weight: 1, price: 0, size: 44, shape: 'tablet', color: '#b98a5a', spawn: 0, quest: true, questLabel: 'табличка' },
  { id: 'item_miller_mask', name: 'Маска мельника', weight: 2, price: 0, size: 42, shape: 'mask', color: '#7fb7c8', spawn: 0, quest: true, questLabel: 'маска' },
  {
    id: 'item_millstone',
    name: 'Жернова',
    weight: 45,
    price: 0,
    size: 64,
    shape: 'millstone',
    color: '#8a857a',
    spawn: 0,
    quest: true,
    questLabel: 'жернова',
    reqMagnet: ['magnet_neodym35', 'magnet_neodym52'],
    reqRope: ['rope_steel'],
    reqText: 'Нужен мощный магнит и стальной трос',
  },
  { id: 'item_cart_wheel', name: 'Колесо старой телеги', weight: 8.5, price: 0, size: 52, shape: 'wheel', color: '#6a4a2a', spawn: 0, quest: true, questLabel: 'колесо' },
  { id: 'item_bird_iron', name: 'Железный флюгер-птица', weight: 4, price: 0, size: 36, shape: 'bird', color: '#5a6068', spawn: 0 },
  { id: 'item_bird_bronze', name: 'Бронзовый флюгер-птица', weight: 4, price: 0, size: 36, shape: 'bird', color: '#c49a4a', spawn: 0, quest: true, questLabel: 'бронзовая птица' },
  { id: 'item_gold_pot', name: 'Горшочек с золотом', weight: 9.5, price: 0, size: 42, shape: 'pot', color: '#9a6a3a', spawn: 0, quest: true, questLabel: 'горшочек' },

  // --- Мальдивы ------------------------------------------------------------
  { id: 'item_cleat', name: 'Деталь яхты', weight: 4, price: 150, size: 34, shape: 'wrench', color: '#c8ccd0', spawn: 10 },
  { id: 'item_yacht_anchor', name: 'Якорь яхты', weight: 35, price: 450, size: 58, shape: 'anchor', color: '#8a9298', spawn: 4 },
  { id: 'item_ingot', name: 'Золотой слиток', weight: 2, price: 950, size: 36, shape: 'ingot', color: '#e8c35a', spawn: 6 },
  { id: 'item_boat_keys', name: 'Ключи от катера', weight: 0.1, price: 420, size: 24, shape: 'keys', color: '#d8d8d8', spawn: 6 },
  { id: 'item_waterproof_phone', name: 'Смартфон в чехле', weight: 0.3, price: 280, size: 24, shape: 'phone', color: '#2a6f8f', spawn: 8 },
  { id: 'item_ring', name: 'Перстень с жемчугом', weight: 0.05, price: 380, size: 20, shape: 'ring', color: '#e8c860', spawn: 5 },
  { id: 'item_ballast', name: 'Балласт яхты', weight: 12, price: 80, size: 30, shape: 'ingot', color: '#5a6068', spawn: 6 },

  // --- Пиратские находки Мальдив -----------------------------------------
  { id: 'item_coral_key', name: 'Коралловый ключ «Чёрной Бороды»', weight: 0.3, price: 0, size: 30, shape: 'keys', color: '#f08a6a', spawn: 0, quest: true, questLabel: 'коралловый ключ' },
  { id: 'item_ship_wheel', name: 'Штурвал корабля', weight: 7, price: 0, size: 52, shape: 'wheel', color: '#7a5230', spawn: 0, quest: true, questLabel: 'штурвал' },
  {
    id: 'item_blackpearl_anchor',
    name: 'Якорь «Чёрной жемчужины»',
    weight: 24,
    price: 0,
    size: 56,
    shape: 'anchor',
    color: '#5a666e',
    spawn: 0,
    quest: true,
    questLabel: 'якорь «Чёрной жемчужины»',
    reqMagnet: ['magnet_grapple'],
    reqRope: ['rope_steel'],
    reqText: 'Якорь запутался в мангровых корнях: нужна «Кошка-трезубец» и стальной трос',
  },
  {
    id: 'item_boat_motor',
    name: 'Мотор от лодки',
    weight: 18,
    price: 0,
    size: 42,
    shape: 'wrench',
    color: '#6a747c',
    spawn: 0,
    quest: true,
    questLabel: 'мотор от лодки',
    reqMagnet: ['magnet_neodym52'],
    reqRope: ['rope_steel'],
    reqHealth: 0.7,
    reqText: 'Мотор тяжёлый: нужен магнит N52, стальной трос и здоровье больше 70%',
  },
  { id: 'item_barbossa_chest', name: 'Сундук Барбоссы', weight: 22, price: 3500, size: 58, shape: 'chest', color: '#6a3f1e', spawn: 0, quest: true, questLabel: 'сундук Барбоссы' },
  { id: 'item_glass_eye', name: 'Искусственный глаз', weight: 0.1, price: 0, size: 22, shape: 'ring', color: '#cfe8ea', spawn: 0, quest: true, questLabel: 'искусственный глаз' },
  { id: 'item_pirate_cutlass', name: 'Пиратский кортик', weight: 2.2, price: 0, size: 46, shape: 'sword', color: '#b8c2c8', spawn: 0, quest: true, questLabel: 'кортик' },
  { id: 'item_rum_goblet', name: 'Чаша для рома', weight: 0.6, price: 0, size: 30, shape: 'vase', color: '#c9a24a', spawn: 0, quest: true, questLabel: 'чаша для рома' },
  { id: 'item_rum_corks', name: 'Пробка от рома', weight: 0.15, price: 0, size: 18, shape: 'cap', color: '#b98a52', spawn: 0, quest: true, questLabel: 'пробки от рома' },
  { id: 'item_pirate_buckle', name: 'Пряжка от пиратского ремня', weight: 0.3, price: 0, size: 26, shape: 'belt', color: '#c9a24a', spawn: 0, quest: true, questLabel: 'пряжка' },
];

// ============================================================================
//  МУЗЕЙ. Редкие находки со склада можно не продавать, а сдавать в музей.
//  Каждая коллекция — тематический набор. Полная коллекция = все её предметы.
//  В музей попадают только находки с ценой больше нуля (они бывают на складе).
// ============================================================================
export const MUSEUM_SETS = [
  {
    id: 'gold',
    name: 'Золото и монеты',
    icon: '🪙',
    items: [
      'item_old_coin',
      'item_gold_chain',
      'item_bangle',
      'item_gold_horseshoe',
      'item_ingot',
      'item_egypt_jewelry',
    ],
  },
  {
    id: 'gems',
    name: 'Драгоценности',
    icon: '💎',
    items: [
      'item_ring',
      'item_zanz_amber',
      'item_zanz_sapphire',
      'item_alder_bracelet',
      'item_algae_jewelry',
      'treasure_maldives',
    ],
  },
  {
    id: 'chests',
    name: 'Клады и ларцы',
    icon: '🧰',
    items: [
      'item_chest',
      'item_algae_chest',
      'item_safe',
      'treasure_amsterdam',
      'treasure_mill',
      'treasure_minsk',
    ],
  },
  {
    id: 'seas',
    name: 'Сокровища морей',
    icon: '⚓',
    items: [
      'treasure_bell',
      'treasure_miller_chest',
      'treasure_tsnyansk',
      'treasure_egypt',
      'treasure_swamps',
      'treasure_pirates',
    ],
  },
  {
    id: 'relics',
    name: 'Реликвии',
    icon: '🏺',
    items: [
      'item_silver_belt',
      'item_carpenter_box',
      'item_minsk_moto',
      'item_mangrove_anchor',
      'item_barbossa_chest',
      'treasure_zanzibar',
    ],
  },
];

const MUSEUM_SET_BY_ITEM = {};
for (const set of MUSEUM_SETS) {
  for (const id of set.items) MUSEUM_SET_BY_ITEM[id] = set;
}

/** Коллекция музея, в которую входит находка (или null). */
export function museumSetOf(id) {
  return MUSEUM_SET_BY_ITEM[id] || null;
}

/** Пять вымышленных коллекционеров для рейтинга. Никнеймы скрыты в интерфейсе. */
const setItems = (...indexes) => indexes.flatMap((i) => MUSEUM_SETS[i].items);
export const MUSEUM_RIVALS = [
  { id: 'rival_1', items: setItems(0, 1, 2, 3) },
  { id: 'rival_2', items: setItems(1, 3, 4) },
  { id: 'rival_3', items: setItems(0, 2) },
  { id: 'rival_4', items: [...setItems(2), ...MUSEUM_SETS[4].items.slice(0, 3)] },
  { id: 'rival_5', items: MUSEUM_SETS[0].items.slice(0, 4) },
];

// ============================================================================
//  УЛУЧШЕНИЯ СНАСТИ ЗА МОНЕТЫ.
//  Прокачиваются только магниты и верёвки. Алмазные товары не затрагиваются:
//  удача, здоровье, ремонт, кислород и прочие эффекты за 💎 остаются их силу.
//  Цена растёт вдвое за уровень, поэтому монеты всегда есть куда тратить.
// ============================================================================
export const GEAR_UPGRADE = {
  maxLevel: 50,
  baseCost: 150, // минимальная база для стартовой бесплатной снасти
  startFactor: 0.75, // цена уровня L → L+1: база * 0.75 * 2^L
  growth: 2,
  magnetForce: 0.08, // +8% силы магнита за уровень
  magnetRadius: 0.02, // +2% радиуса магнита за уровень
  ropeDurability: 0.08, // +8% прочности верёвки за уровень
  ropeSpeed: 0.015, // +1.5% скорости сматывания за уровень
};

// ============================================================================
//  ЛОКАЦИИ. Каждая — отдельная сцена, свой пул находок и своя цена открытия.
//  theme — палитра и декор для render.js (props/weather).
// ============================================================================
export const LOCATIONS = [
  {
    id: 'fountains',
    name: 'Фонтаны Минска',
    short: 'Фонтаны',
    tagline: 'Город, машины и большой фонтан в парке',
    desc: 'Первый, самый спокойный уровень. Городской парк Минска: за деревьями стоят дома, по набережной едут машины, а посреди водоёма бьёт большой фонтан. На дне лежат монеты, пробки, значки, зажигалки, часы и другая мелочь. Коряг, рыб, раков и бобра здесь нет — никто не мешает. Одна задача: перебросить магнит через фонтан и достать с другой стороны монету 1980 года.',
    requiresBoat: false,
    treasure: null,
    treasureCount: 0,
    climates: ['clear'],
    loot: ['item_coin', 'item_bottlecap', 'item_badge', 'item_watch', 'item_lighter', 'item_can', 'item_spoon'],
    theme: {
      sky: ['#123a6a', '#3f80b2', '#a6d4de', '#ffe9c4'],
      sun: { x: 0.22, y: 0.3, r: 26, color: '#fff6d8', glow: 'rgba(255,236,184,0.42)' },
      stars: 0,
      water: ['#4f93a6', '#2c687d', '#0d3446'],
      wave: 'rgba(232,250,255,0.6)',
      haze: ['rgba(190,235,240,0.08)', 'rgba(30,110,130,0.1)', 'rgba(4,36,48,0.26)'],
      bed: ['#c9b088', '#8e7a58'],
      bank: ['#93a07c', '#637050', '#3a432f'],
      grass: '#5f8a4a',
      reed: '#8fa85e',
      far: '#8799a8',
      mid: '#5f7386',
      accent: '#ffe2a0',
      props: ['city', 'fountain'],
      fountain: { frac: 0.2, half: 0.075, height: 190 },
      weather: null,
      fog: 0.06,
    },
  },
  {
    id: 'amsterdam',
    name: 'Амстердамские мосты',
    short: 'Амстердам',
    tagline: 'Туман, кованые арки, серебро в иле',
    desc: 'Узкий гранитный парапет старого канала. В воде отражаются покосившиеся домики с черепичными крышами и арки кованых мостов, увитых диким плющом. На дне среди ила и старых велосипедов тускло поблескивает серебро.',
    requiresBoat: false,
    treasure: 'treasure_amsterdam',
    treasureCount: 2,
    climates: ['clear', 'rain', 'snow', 'frost'],
    loot: ['item_bottlecap', 'item_coin', 'item_spoon', 'item_bell', 'item_bike_chain', 'item_silver_spoon', 'item_phone', 'item_candlestick', 'item_casket'],
    theme: {
      sky: ['#081019', '#26384c', '#7d8ea0', '#e3c7a4'],
      sun: { x: 0.68, y: 0.5, r: 16, color: '#ffe6bd', glow: 'rgba(255,205,150,0.32)' },
      stars: 0.25,
      water: ['#3d5a60', '#213f49', '#0b2028'],
      wave: 'rgba(200,235,235,0.45)',
      haze: ['rgba(140,175,180,0.12)', 'rgba(35,65,75,0.16)', 'rgba(4,16,22,0.45)'],
      bed: ['#2b363a', '#0a1216'],
      bank: ['#4a463c', '#26221c', '#131110'],
      grass: '#59684a',
      reed: '#7b875e',
      far: '#22333f',
      mid: '#152630',
      accent: '#f5c67a',
      props: ['houses', 'bridge', 'lamps', 'bikes'],
      weather: 'fog',
      fog: 0.35,
    },
  },
  {
    id: 'mill',
    name: 'Старая мельница',
    short: 'Мельница',
    tagline: 'Золотая осень, скрип колеса, омут',
    desc: 'Заброшенная водяная мельница на заросшей иной реке. Скрипучие деревянные лопасти колеса наполовину погружены в бурлящую воду. Берег усыпан пожелтевшим камышом и гнилыми досками. В омуте под колесом застряли ржавые подковы и старинные монеты.',
    requiresBoat: false,
    treasure: 'treasure_mill',
    treasureCount: 3,
    climates: ['clear', 'rain', 'snow', 'frost'],
    loot: ['item_bottlecap', 'item_spoon', 'item_horseshoe', 'item_old_coin', 'item_sickle', 'item_bolt', 'item_chest', 'item_casket'],
    theme: {
      sky: ['#213a52', '#5a6f80', '#c98e52', '#f2c878'],
      sun: { x: 0.24, y: 0.54, r: 30, color: '#ffe6b0', glow: 'rgba(255,190,110,0.4)' },
      stars: 0,
      water: ['#42624e', '#244638', '#0d2620'],
      wave: 'rgba(225,240,210,0.45)',
      haze: ['rgba(150,180,130,0.1)', 'rgba(40,70,50,0.15)', 'rgba(6,20,14,0.45)'],
      bed: ['#3a3a2a', '#10120c'],
      bank: ['#5a4a30', '#302418', '#171208'],
      grass: '#8a7a3a',
      reed: '#b09a4a',
      far: '#2a3a30',
      mid: '#1a2a22',
      accent: '#ffcf7a',
      props: ['willows', 'wheel', 'leaves'],
      weather: 'leaves',
      fog: 0.1,
    },
  },
  {
    id: 'minsk',
    name: 'Водопады Минска',
    short: 'Минск',
    tagline: 'Парковые дубы, брызги, бронза',
    desc: 'Стеклянный куб Национальной библиотеки поднимается над парком, а вода каскадом падает на замшелые валуны. По реке ходит патруль МЧС, из окон летят книги, а в омуте притаилась щука. На дне — маятник с гербом БССР, стальной «Kolobike» и гусеница трактора МТЗ.',
    requiresBoat: false,
    treasure: 'treasure_minsk',
    treasureCount: 2,
    climates: ['clear', 'rain', 'snow', 'frost'],
    loot: ['item_can', 'item_bottlecap', 'item_coin', 'item_old_key', 'item_wrench', 'item_phone', 'item_bronze_gate', 'item_safe'],
    theme: {
      sky: ['#17334a', '#3c6f78', '#86b79a', '#d8e8c8'],
      sun: { x: 0.72, y: 0.32, r: 22, color: '#fff4d8', glow: 'rgba(255,245,200,0.35)' },
      stars: 0,
      water: ['#3b7a72', '#1f5a58', '#0b3034'],
      wave: 'rgba(210,245,230,0.55)',
      haze: ['rgba(150,220,200,0.12)', 'rgba(30,80,70,0.14)', 'rgba(4,20,22,0.4)'],
      bed: ['#2c3a30', '#0c1610'],
      bank: ['#3f4a30', '#22301c', '#0f180c'],
      grass: '#5a8a4a',
      reed: '#7aa050',
      far: '#22402e',
      mid: '#16301f',
      accent: '#c8f0a0',
      props: ['oaks', 'waterfall', 'rocks', 'library'],
      weather: 'spray',
      fog: 0.05,
    },
  },
  {
    id: 'tsnyansk',
    name: 'Цнянское водохранилище',
    short: 'Цнянка',
    tagline: 'Мелководье, остров с яблоней, спасательная станция',
    desc: 'Тёплое мелководное озеро с неровным песчаным дном. Посередине — остров с одинокой яблоней и утками, на северном берегу — дома с надписью «Северный берег», а на южном — пляж с лежаками и спасательная станция МЧС. По воде ходит патруль, под водой работает водолаз: он забирает мелкие находки и сейфы, пока ты тянешь своё.',
    requiresBoat: false,
    treasure: 'treasure_tsnyansk',
    treasureCount: 3,
    climates: ['clear', 'rain', 'snow', 'frost', 'heat'],
    loot: ['item_can', 'item_bottlecap', 'item_badge', 'item_sinker', 'item_watch', 'item_phone', 'item_gold_chain', 'item_wrench', 'item_mangal', 'item_safe'],
    theme: {
      sky: ['#1d3f58', '#4f7f9c', '#9cc4d4', '#eadfc2'],
      sun: { x: 0.78, y: 0.3, r: 26, color: '#fff8e0', glow: 'rgba(255,245,200,0.4)' },
      stars: 0,
      water: ['#3f7f88', '#25646f', '#0e3742'],
      wave: 'rgba(230,248,245,0.6)',
      haze: ['rgba(160,210,210,0.12)', 'rgba(40,90,95,0.12)', 'rgba(4,22,28,0.38)'],
      bed: ['#7a7050', '#3a3424'],
      bank: ['#a89870', '#7a6a48', '#4a4030'],
      grass: '#8a9a6a',
      reed: '#a8a878',
      far: '#4a6b78',
      mid: '#35525e',
      accent: '#f0e0b0',
      props: ['skyline', 'cranes', 'gulls', 'slabs'],
      lake: true,
      weather: null,
      fog: 0.05,
    },
  },
  {
    id: 'egypt',
    name: 'Пляжи Египта',
    short: 'Египет',
    tagline: 'Белый песок, кораллы, бирюза',
    desc: 'Раскалённый белый песок Синайского полуострова. Над бирюзовой водой поднимаются три пирамиды, по дальней отмели бредёт караван верблюдов, а у подножия большой пирамиды висит железная табличка с ребусом. В воде — коралловые рифы, разноцветные рыбы, тяжёлая мумия фараона Тутмоса и меч-кладенец, застрявший в камне. Осторожно: в расщелине живёт мурена.',
    requiresBoat: false,
    treasure: 'treasure_egypt',
    treasureCount: 2,
    climates: ['clear', 'clear', 'heat'],
    loot: ['item_coin', 'item_piastre', 'item_watch', 'item_gold_chain', 'item_dive_reg', 'item_bangle', 'item_grapnel', 'item_hookah'],
    theme: {
      sky: ['#1a4a7a', '#2f86ad', '#79cfd0', '#ffe6b0'],
      sun: { x: 0.76, y: 0.24, r: 34, color: '#fffbe8', glow: 'rgba(255,250,210,0.5)' },
      stars: 0,
      water: ['#28b4bc', '#0d8a9c', '#064e64'],
      wave: 'rgba(230,255,255,0.7)',
      haze: ['rgba(180,240,240,0.08)', 'rgba(20,120,140,0.1)', 'rgba(3,40,55,0.25)'],
      bed: ['#e6d6ae', '#b0a078'],
      bank: ['#f0e2bc', '#cdb98c', '#8e7c58'],
      grass: '#d8c89a',
      reed: '#c8b080',
      far: '#c8a878',
      mid: '#a4865c',
      accent: '#ffd27a',
      props: ['dunes', 'pyramids', 'camels', 'corals', 'fish', 'egyptFish', 'palms'],
      fish: '#ffcf6a',
      weather: 'heat',
      fog: 0.02,
    },
  },
  {
    id: 'swamps',
    name: 'Своровские болота',
    short: 'Своровские болота',
    tagline: 'Кочки, клюква, бобр-плотник и клады в водорослях',
    desc: 'Тихая торфяная заводь, поросшая ольхой и берёзой. Над водой клубится зеленоватый туман, по небу тянут вороны, а на кочках краснеет клюква. В чёрной воде плавают сомы, раки, пиявки и лягушки, на дне колышутся водоросли, в которых тускло поблёскивают клады и украшения. Старый пирс уходит в воду, с ольхи свисают золотая подкова и железная табличка с ребусом, а под берегом бобр валит деревья — упавшие брёвна перехватывают заброс.',
    requiresBoat: false,
    treasure: 'treasure_swamps',
    treasureCount: 3,
    climates: ['clear', 'clear', 'rain'],
    loot: ['item_can', 'item_sinker', 'item_hook', 'item_chain', 'item_compass', 'item_old_coin', 'item_casket'],
    theme: {
      sky: ['#0e1b18', '#26382f', '#52664d', '#b6b47c'],
      sun: { x: 0.74, y: 0.4, r: 24, color: '#f4e7b4', glow: 'rgba(226,214,150,0.34)' },
      stars: 0.12,
      water: ['#4a6040', '#2b4230', '#0d1a12'],
      wave: 'rgba(212,226,174,0.4)',
      haze: ['rgba(150,170,120,0.12)', 'rgba(40,64,42,0.18)', 'rgba(4,14,8,0.45)'],
      bed: ['#2f3724', '#0c1108'],
      bank: ['#43402a', '#242216', '#0e0f08'],
      grass: '#738043',
      reed: '#a4a65e',
      far: '#33402c',
      mid: '#1d2a1c',
      accent: '#ece0a4',
      props: ['birches', 'pier', 'lilies', 'sunken'],
      weather: 'fireflies',
      fog: 0.42,
    },
  },
  {
    id: 'maldives',
    name: 'Мальдивы',
    short: 'Мальдивы',
    tagline: 'Бирюзовая лагуна, разбитый корабль и пираты',
    desc: 'Уединённая лагуна частного острова: бирюзовая вода, белый песок, пальмы и мангровые заросли. На рифе лежит старый разбитый корабль — его корпус перегородил лагуну, а под килем угадывается кованый сундук. Жара здесь не шутит: каждые две минуты нужно нырять, чтобы остыть. Время от времени мимо проходит пиратская лодка: пока она рядом, магнит бросать нельзя — только плыть и уклоняться от бутылок.',
    requiresBoat: true,
    treasure: 'treasure_maldives',
    treasureCount: 3,
    climates: ['clear', 'rain', 'heat'],
    loot: ['item_coin', 'item_gold_chain', 'item_cleat', 'item_ballast', 'item_yacht_anchor', 'item_ingot', 'item_boat_keys', 'item_waterproof_phone', 'item_ring'],
    theme: {
      sky: ['#1466b8', '#3f9fd8', '#8fdcf0', '#fff4dc'],
      sun: { x: 0.72, y: 0.2, r: 32, color: '#fffbe8', glow: 'rgba(255,252,220,0.55)' },
      stars: 0,
      water: ['#5ee6dc', '#1cc2c8', '#0a7e96'],
      wave: 'rgba(255,255,255,0.85)',
      haze: ['rgba(220,255,250,0.08)', 'rgba(20,170,175,0.1)', 'rgba(2,60,78,0.2)'],
      bed: ['#f6f0dc', '#d8cba4'],
      bank: ['#fbf5e2', '#e4d4a8', '#b09c70'],
      grass: '#59b368',
      reed: '#7fd07a',
      far: '#5fb4bc',
      mid: '#3d8f98',
      accent: '#ffe08a',
      props: ['palms', 'corals', 'fish', 'starfish', 'mangroves'],
      lagoon: true,
      weather: 'sparkle',
      fog: 0.02,
      heat: true,
    },
  },
  {
    id: 'zanzibar',
    name: 'Пляж Занзибара',
    short: 'Занзибар',
    tagline: 'Прилив, пираты, морские звери и шторм',
    desc: 'Пляжный раунд на 5 минут на длинном мосту. С каждой секундой прилив поднимается выше, течение становится сильнее и сносит магнит в сторону. На мост выбегают крабы — успей нажать на краба, иначе улов сорвётся в воду. Три ценных находки подряд без промахов раскаляют магнит: 15 секунд он тянет металл в большом радиусе и вытаскивает груз мгновенно. К берегу подходят пиратские лодки: попади магнитом и взорви лодку ради лута, иначе пираты высадятся на мост и ограбят тебя на 1000 монет. В воде водятся скат, акула, кит, осьминог и дельфин — по каждому можно попасть магнитом, а от осьминога можно уйти по мосту влево или уплыть на судне: на суше и на судне он не хватает. В последнюю минуту начинается шторм: молнии бьют в воду, и если подвести магнит под удар — он заряжается, даёт монеты и «Лихорадку».',
    requiresBoat: false,
    treasure: 'treasure_zanzibar',
    treasureCount: 2,
    climates: ['clear'],
    loot: ['item_coin', 'item_piastre', 'item_watch', 'item_gold_chain', 'item_ingot', 'item_ring', 'item_bangle', 'item_compass', 'item_zanz_sapphire', 'item_zanz_amber'],
    theme: {
      sky: ['#0e3d68', '#2a7fa8', '#8bd4d0', '#ffe0a8'],
      sun: { x: 0.76, y: 0.3, r: 30, color: '#fff6d8', glow: 'rgba(255,220,150,0.45)' },
      stars: 0,
      water: ['#35c8c0', '#14909e', '#074e66'],
      wave: 'rgba(240,255,250,0.75)',
      haze: ['rgba(200,245,240,0.08)', 'rgba(20,130,140,0.1)', 'rgba(3,45,60,0.25)'],
      bed: ['#f2dfb4', '#c8ae7c'],
      bank: ['#f6e4b8', '#d8be88', '#9c8058'],
      grass: '#6aa85a',
      reed: '#8fbe6a',
      far: '#5fa8b0',
      mid: '#3d8894',
      accent: '#ffe08a',
      props: ['palms'],
      weather: 'sparkle',
      fog: 0.03,
    },
  },
  {
    id: 'mir',
    name: 'Мирский замок',
    short: 'Мир',
    tagline: 'Замок на пруду: кирпичные колодцы, лабиринт, зеркала и Чёрная дама',
    desc: 'Мирский замок стоит на пруду, и после дождей вода залила его залы. На стенах замка можно гулять и бросать магнит. У стен пять кирпичных колодцев под деревянными люками: на дне каждого лежат клады. Первый заброс в люк разбивает крышку, второй опускает магнит в колодец — только так клад и достаётся. Ключ от замка на воротах лежит в одном из колодцев: тапни по замку, найди ключ, а потом сорви цепь и войди. Внутри три зала. Оружейная: внизу подводный лабиринт, его проходят в маске для ныряния, а ходы закрыты белыми стенами — разбей их тапом или магнитом. Наверху летают летучие мыши и ходит рыцарь с мечом: тапай по ним или попади в них магнитом, иначе они бьют по здоровью. В Зеркальном зале по воде ездит мост туда-сюда: запрыгни на него и подъедь к дальнему зеркалу. Разбей зеркала — из каждого высыплется золото, а в одном спрятан кованый ларец. В Спальне Чёрной дамы призрак летает и бросает клады: поймай подкову, ключ и монету. После этого открывается Ларец Радзивилла: тапни по нему — каждая монетка сразу на счёт, и один раз показывается табличка о замке с важной цифрой. По мосту в спальне можно ходить ◀ ▶, а сверху после открытия ларца падают мечи и ножи — уворачивайся. Кнопка «ВЫХОД К ВОРОТАМ» выводит к воротам: там таймер стоит, и клады из колодцев можно собирать дальше. На заход внутри замка даётся 3 минуты. Выход — те же ворота: успел до 0:00 — все находки твои, не успел — выход платный, 200 монет.',
    requiresBoat: false,
    treasure: null,
    treasureCount: 0,
    climates: ['clear'],
    loot: ['item_spoon', 'item_silver_spoon', 'item_old_coin', 'item_old_key', 'item_bottlecap', 'item_candlestick', 'item_casket'],
    theme: {
      sky: ['#0b1b2c', '#1d3b53', '#4a6f84', '#c98e62'],
      sun: { x: 0.72, y: 0.34, r: 22, color: '#ffe6bd', glow: 'rgba(255,205,150,0.32)' },
      stars: 0.35,
      water: ['#41606e', '#213f4e', '#0a1c26'],
      wave: 'rgba(205,235,240,0.5)',
      haze: ['rgba(150,180,190,0.1)', 'rgba(35,65,80,0.14)', 'rgba(4,16,24,0.42)'],
      bed: ['#3a3d3a', '#14181a'],
      bank: ['#5a5a52', '#33342e', '#191a16'],
      grass: '#4f6a4a',
      reed: '#6f8660',
      far: '#22384a',
      mid: '#152838',
      accent: '#f5c67a',
      props: [],
      weather: null,
      fog: 0.12,
    },
  },
];

// Пляж Занзибара — платный уровень за 100 звёзд: показываем его последним в списке.
{
  const zi = LOCATIONS.findIndex((l) => l.id === 'zanzibar');
  if (zi >= 0 && zi !== LOCATIONS.length - 1) {
    const [zl] = LOCATIONS.splice(zi, 1);
    LOCATIONS.push(zl);
  }
}

// ============================================================================
//  КАТАЛОГ ПОКУПОК
//
//  Единственное место, где заданы цены, валюта и срок владения. Сами предметы
//  по-прежнему лежат в массивах выше, а здесь — их платные свойства.
//
//  currency: 'coins' | 'stars' — 'stars' понадобится для Telegram Stars.
//  permanent: true — куплено навсегда; false — расходуется (еда, попытки).
//  kind: magnet | rope | gear | food | vessel | location.
// ============================================================================
export const CATALOG = {
  // --- магниты ---
  magnet_ferrite: { kind: 'magnet', price: 0, currency: 'coins', permanent: true },
  magnet_neodym35: { kind: 'magnet', price: 450, currency: 'coins', permanent: true },
  magnet_neodym52: { kind: 'magnet', price: 2400, currency: 'coins', permanent: true },
  magnet_grapple: { kind: 'magnet', price: 1600, currency: 'coins', permanent: true },

  // --- верёвки ---
  rope_cotton: { kind: 'rope', price: 0, currency: 'coins', permanent: true },
  rope_hemp: { kind: 'rope', price: 120, currency: 'coins', permanent: true },
  rope_nylon: { kind: 'rope', price: 600, currency: 'coins', permanent: true },
  rope_steel: { kind: 'rope', price: 1800, currency: 'coins', permanent: true },

  // --- одежда ---
  gear_gloves: { kind: 'gear', price: 320, currency: 'coins', permanent: true },
  gear_sneakers: { kind: 'gear', price: 450, currency: 'coins', permanent: true },
  gear_jacket: { kind: 'gear', price: 800, currency: 'coins', permanent: true },
  gear_glasses: { kind: 'gear', price: 600, currency: 'coins', permanent: true },
  gear_bucket: { kind: 'gear', price: 900, currency: 'coins', permanent: true },
  gear_lifevest: { kind: 'gear', price: 700, currency: 'coins', permanent: true },
  gear_winch: { kind: 'gear', price: 1500, currency: 'coins', permanent: true },
  gear_bicycle: { kind: 'gear', price: 900, currency: 'coins', permanent: true },
  gear_pinpointer: { kind: 'gear', price: 1100, currency: 'coins', permanent: true },
  gear_mask: { kind: 'gear', price: 1300, currency: 'coins', permanent: true },
  gear_harpoon: { kind: 'gear', price: 5000, currency: 'coins', permanent: true },

  // --- патроны для подводного ружья ---
  ammo_harpoon: { kind: 'ammo', price: 1000, currency: 'coins', permanent: false, consumable: true },

  // --- еда ---
  food_cucumber: { kind: 'food', price: 15, currency: 'coins', permanent: false, consumable: true },
  food_tomato: { kind: 'food', price: 18, currency: 'coins', permanent: false, consumable: true },
  food_apple: { kind: 'food', price: 22, currency: 'coins', permanent: false, consumable: true },
  food_bread: { kind: 'food', price: 30, currency: 'coins', permanent: false, consumable: true },
  food_tea: { kind: 'food', price: 25, currency: 'coins', permanent: false, consumable: true },
  food_chicken: { kind: 'food', price: 60, currency: 'coins', permanent: false, consumable: true },
  food_sushi: { kind: 'food', price: 90, currency: 'coins', permanent: false, consumable: true },
  food_chips: { kind: 'food', price: 20, currency: 'coins', permanent: false, consumable: true },
  food_chocolate: { kind: 'food', price: 22, currency: 'coins', permanent: false, consumable: true },
  food_soda: { kind: 'food', price: 12, currency: 'coins', permanent: false, consumable: true },
  food_candy: { kind: 'food', price: 16, currency: 'coins', permanent: false, consumable: true },

  // --- транспорт ---
  vessel_boat: { kind: 'vessel', price: 3000, currency: 'coins', permanent: true },
  vessel_motorboat: { kind: 'vessel', price: 6000, currency: 'coins', permanent: true },
  vessel_yacht: { kind: 'vessel', price: 12000, currency: 'coins', permanent: true },
  vessel_ship: { kind: 'vessel', price: 20000, currency: 'coins', permanent: true },

  // --- скины судов (только вид) ---
  skin_boat: { kind: 'skin', price: 1000, currency: 'coins', permanent: true },
  skin_motorboat: { kind: 'skin', price: 2000, currency: 'coins', permanent: true },
  skin_yacht: { kind: 'skin', price: 3000, currency: 'coins', permanent: true },
  skin_ship: { kind: 'skin', price: 5000, currency: 'coins', permanent: true },

  // --- карты (локации) ---
  fountains: { kind: 'location', price: 0, currency: 'coins', permanent: true },
  amsterdam: { kind: 'location', price: 1000, currency: 'coins', permanent: true },
  mill: { kind: 'location', price: 5000, currency: 'coins', permanent: true },
  minsk: { kind: 'location', price: 10000, currency: 'coins', permanent: true },
  tsnyansk: { kind: 'location', price: 20000, currency: 'coins', permanent: true },
  egypt: { kind: 'location', price: 30000, currency: 'coins', permanent: true },
  swamps: { kind: 'location', price: 40000, currency: 'coins', permanent: true },
  maldives: { kind: 'location', price: 50000, currency: 'coins', permanent: true },
  // Пляж Занзибара открывается за 100 звёзд Telegram.
  zanzibar: { kind: 'location', price: 100, currency: 'stars', permanent: true },
  // Мирский замок тоже бесплатный на время проверки механик.
  mir: { kind: 'location', price: 0, currency: 'coins', permanent: true },
};

// ============================================================================
//  «ПЛАТНЫЙ СКАРБ» И АЛМАЗЫ (💎).
//  1 ⭐ Telegram Stars = 1 💎. Алмазы и покупки хранит сервер (tg.js),
//  поэтому цены здесь должны совпадать с GEM_ITEMS в tg.js.
//  permanent: true — покупается один раз навсегда;
//  charge: true  — расходуется, можно купить ещё.
// ============================================================================
export const GEM_PACKS = [1, 10, 50, 100, 250, 500];

export const GEM_ITEMS = [
  {
    id: 'cap_professional',
    name: 'Кепка «Profeshional»',
    price: 1,
    icon: '🧢',
    permanent: true,
    effect: '+10% удачи · ремонт магнита при порыве бесплатный',
    desc: 'Самая дешёвая покупка. Удача растёт на 10%, а когда верёвка рвётся, монеты за ремонт магнита не списываются.',
  },
  {
    id: 'water_live',
    name: 'Живая вода',
    price: 10,
    icon: '💧',
    charge: true,
    effect: 'полное здоровье и защита на один уровень',
    desc: 'Полностью восстанавливает здоровье. На текущем уровне здоровье больше не уменьшается, пока ты играешь в нём.',
  },
  {
    id: 'gear_boots',
    name: 'Резиновые сапоги',
    price: 5,
    icon: '🥾',
    permanent: true,
    effect: 'здоровье не тратится на заброс',
    desc: 'В сапогах здоровье больше не уменьшается от забросов.',
  },
  {
    id: 'flashlight',
    name: 'Фонарик',
    price: 5,
    icon: '🔦',
    permanent: true,
    effect: '+15% к шансу ценной находки',
    desc: 'Яркий луч освещает дно: редкие и ценные находки попадаются чаще.',
  },
  {
    id: 'coin_bag',
    name: 'Мешочек монет',
    price: 5,
    icon: '👛',
    instant: true,
    effect: '+1000 монет на аккаунт',
    desc: 'Сразу добавляет 1000 монет на аккаунт. Можно покупать сколько угодно раз.',
  },
  {
    id: 'balloon_air',
    name: 'Баллон воздуха',
    price: 10,
    icon: '🫧',
    permanent: true,
    effect: 'ныряние без всплытия на Мальдивах',
    desc: 'На Мальдивах кислород не расходуется: можно нырять сколько угодно и не всплывать. Действует на все погружения на Мальдивах навсегда.',
  },
  {
    id: 'harpoon_infinite_ammo',
    name: 'Бесконечные патроны',
    price: 5,
    icon: '🔫',
    permanent: true,
    effect: 'бесконечные патроны для подводного ружья',
    desc: 'Патроны в подводном ружье больше не заканчиваются. Стреляй по акуле, скату и осьминогу без ограничений.',
  },
  {
    id: 'cloak_magic',
    name: 'Магическая накидка',
    price: 50,
    icon: '🧙',
    permanent: true,
    effect: '+20 к здоровью · заброс не тратит силы',
    desc: 'Накидка бережёт силы: каждый заброс больше не отнимает здоровье, а запас здоровья растёт на 20.',
  },
  {
    id: 'repeller_moray',
    name: 'Отпугиватель мурены',
    price: 50,
    icon: '📡',
    permanent: true,
    effect: 'мурена больше не нападает',
    desc: 'В Египте и на Мальдивах, а также на дне во время ныряния мурена больше не бросается на магнит и не кусает ныряльщика. Ружьё её не берёт — помогает только этот отпугиватель.',
  },
  {
    id: 'repeller_beaver',
    name: 'Отпугиватель бобра',
    price: 100,
    icon: '📢',
    permanent: true,
    effect: 'бобр больше не шлёпает по магниту',
    desc: 'Бобр перестаёт нападать на магнит: улов больше не соскальзывает и находки не теряются.',
  },
  {
    id: 'food_set',
    name: 'Набор еды',
    price: 100,
    icon: '🥘',
    permanent: true,
    effect: '+30 к максимальному здоровью навсегда',
    desc: 'Большой запас еды. Максимальное здоровье растёт на 30 и не уменьшается.',
  },
  {
    id: 'tackle_set',
    name: 'Набор снасти',
    price: 200,
    icon: '🧲',
    permanent: true,
    effect: 'магнит N52 и стальной трос сразу',
    desc: 'Выдаёт лучший магнит «Неодим 52» и стальной трос. Их не нужно покупать за монеты.',
  },
  {
    id: 'double_harvest',
    name: 'Двойная добыча',
    price: 20,
    icon: '💰',
    charge: true,
    effect: 'удвоенные монеты 5 минут',
    desc: 'Активируй в магазине: 5 минут все успешные уловы приносят в два раза больше монет.',
  },
  {
    id: 'all_locations',
    name: 'Все уровни сразу',
    price: 1000,
    icon: '🗺',
    permanent: true,
    effect: 'открывает все локации без монет',
    desc: 'Все локации открываются сразу и навсегда. Монеты за открытие платить не нужно.',
  },
];

export function gemItemDef(id) {
  return GEM_ITEMS.find((it) => it.id === id) || null;
}

export function catalogDef(id) {
  return CATALOG[id] || null;
}

export function priceOf(id) {
  const entry = CATALOG[id];
  return entry ? entry.price : 0;
}

export function currencyOf(id) {
  const entry = CATALOG[id];
  return entry ? entry.currency : 'coins';
}

export function isPermanentPurchase(id) {
  const entry = CATALOG[id];
  return entry ? entry.permanent !== false : true;
}

// ============================================================================
//  МАЛЬДИВЫ: сундук под кораблём, подсказки и пиратские слова
// ============================================================================

/** Кодовое слово на крышке сундука. */
export const CHEST_CODE = 'семья';

/** Подсказки к коду: покупаются за монеты, цена растёт. */
export const MALDIVES_HINTS = [
  { key: 'seven', cost: 300, label: 'СЕМЬ', text: 'Слово начинается с числа: семь...' },
  { key: 'ya', cost: 600, label: 'Я', text: 'Сразу после «семь» стоит буква «я».' },
  { key: 'love', cost: 900, label: 'ЛЮБОВЬ', text: 'Это главное чувство в слове — любовь.' },
  { key: 'together', cost: 1200, label: 'ВМЕСТЕ', text: 'Слово означает тех, кто всегда вместе.' },
  { key: 'parents', cost: 1500, label: 'МАМА И ПАПА', text: 'Мама и папа — кто это для ребёнка?' },
  { key: 'answer', cost: 100000, label: 'ОТВЕТ', text: 'Кодовое слово — СЕМЬЯ.' },
];

export const CHEST_REWARD = 100000;

/** Сколько секунд между погружениями в жару. */
export const HEAT_INTERVAL = 120;

/** Слова для пиратской проверки: английское слово и перевод. */
export const PIRATE_WORDS = [
  { en: 'family', ru: 'семья' },
  { en: 'treasure', ru: 'сокровище' },
  { en: 'pirate', ru: 'пират' },
  { en: 'island', ru: 'остров' },
  { en: 'anchor', ru: 'якорь' },
  { en: 'bottle', ru: 'бутылка' },
  { en: 'captain', ru: 'капитан' },
  { en: 'chest', ru: 'сундук' },
  { en: 'ship', ru: 'корабль' },
  { en: 'lagoon', ru: 'лагуна' },
  { en: 'sail', ru: 'парус' },
  { en: 'rum', ru: 'ром' },
];

// Быстрый доступ по id.
export const BY_ID = {};
for (const r of ROPES) BY_ID[r.id] = r;
for (const m of MAGNETS) BY_ID[m.id] = m;
for (const f of FINDS) BY_ID[f.id] = f;
for (const l of LOCATIONS) BY_ID[l.id] = l;
for (const f of FOOD) BY_ID[f.id] = f;
for (const g of GEAR_ITEMS) BY_ID[g.id] = g;
for (const v of VESSELS) BY_ID[v.id] = v;
for (const w of WEATHER) BY_ID[w.id] = w;

export function findDef(id) {
  return BY_ID[id] || FINDS[0];
}

// Множитель цен склада на день. Одинаков для всех игроков: считается от
// даты по UTC, шаг 0.05, диапазон 0.80–1.40. Один множитель на весь день.
export function dayPriceMultiplier(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate()
  ).padStart(2, '0')}`;
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const steps = 12; // 0.80 + 12 * 0.05 = 1.40
  return 0.8 + ((h >>> 0) % (steps + 1)) * 0.05;
}

export function locationDef(id) {
  return LOCATIONS.find((l) => l.id === id) || LOCATIONS[0];
}

export function magnetDef(id) {
  return MAGNETS.find((m) => m.id === id) || MAGNETS[0];
}

export function ropeDef(id) {
  return ROPES.find((r) => r.id === id) || ROPES[0];
}

export function foodDef(id) {
  return FOOD.find((f) => f.id === id) || FOOD[0];
}

export function gearDef(id) {
  return GEAR_ITEMS.find((g) => g.id === id) || GEAR_ITEMS[0];
}

export function vesselDef(id) {
  return VESSELS.find((v) => v.id === id) || null;
}

export function vesselSkinDef(id) {
  return VESSEL_SKINS.find((s) => s.id === id) || null;
}

export function weatherDef(id) {
  return WEATHER.find((w) => w.id === id) || WEATHER[0];
}

// ============================================================================
//  СТАРТОВОЕ СОСТОЯНИЕ
// ============================================================================
export const START = {
  coins: 0,
  health: 100,
  magnetId: 'magnet_ferrite',
  ropeId: 'rope_cotton',
  ownedMagnets: ['magnet_ferrite'],
  ownedRopes: ['rope_cotton'],
  ownedGear: [],
  ownedVessels: [],
  vesselId: null,
  ownedSkins: [],
  skinId: null,
  aboard: false,
  knownFood: [],
  quests: {
    fountains: {
      coin: false,
    },
    amsterdam: {
      key: false,
      door: false,
      crossed: false,
      treasure: false,
      vane: false,
      bike: false,
      safe: false,
      amphora: false,
      mapSolved: false,
      pirate: false,
    },
    mill: {
      tablet: false,
      maskRiddle: false,
      mask: false,
      millstone: false,
      wheel: false,
      bird: false,
      gold: false,
      catfish: false,
    },
    minsk: {
      pendulum: false,
      kolobike: false,
      track: false,
      tablet: false,
      finsRiddle: false,
      tokens: false,
      glass: false,
      wheelMoved: false,
      marker: false,
    },
    tsnyansk: {
      key: false,
      tablet: false,
      rebus: false,
      phone: false,
      amber: false,
      pedal: false,
      bottles: false,
    },
    egypt: {
      tablet: false,
      rebus: false,
      spearhead: false,
      sword: false,
      belt: false,
      seal: false,
      mummy: false,
      jewelry: false,
      tablets: [],
    },
    maldives: {
      wreckTowed: false,
      tow: false,
      chestOpen: false,
      hints: [],
      cooledOnce: false,
      piratesMet: false,
      piratesWon: false,
      wordsGuessed: 0,
      coralKey: false,
      wheel: false,
      anchor: false,
      motor: false,
      barbossa: false,
      eye: false,
      cutlass: false,
      goblet: false,
      corks: 0,
      buckle: false,
    },
    swamps: {
      horseshoe: false,
      tablet: false,
      rebus: false,
      cranberry: false,
      treeFallen: false,
      logPushed: false,
      beaverGone: false,
      bell: false,
      millerChest: false,
      belt: false,
      bracelet: false,
      toolbox: false,
      moto: false,
      anchor: false,
    },
  },
  unlocked: ['fountains', 'mir'],
  location: 'fountains',
};
