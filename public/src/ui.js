// ============================================================================
//  UI: карта локаций, магазин, выбор снаряжения, шкала веса, кнопка «тянуть»
//  и экран результата.
//
//  Карточки магнитов/верёвок и узлы карты строятся из массивов data.js —
//  новый предмет или локация появятся в интерфейсе автоматически.
// ============================================================================

import {
  VESSELS,
  VESSEL_SKINS,
  FOOD,
  GEAR_ITEMS,
  AMMO_ITEMS,
  LOCATIONS,
  MAGNETS,
  ROPES,
  WORLD,
  vesselDef,
  priceOf,
  currencyOf,
  findDef,
  MALDIVES_HINTS,
  CHEST_REWARD,
  GEM_PACKS,
  GEM_ITEMS,
  MUSEUM_SETS,
  museumSetOf,
  GEAR_UPGRADE,
} from './data.js?v=74';

const fmtCoins = (n) => new Intl.NumberFormat('ru-RU').format(Math.round(n));
const fmtKg = (n) => (Math.round(n * 10) / 10).toFixed(1);
const coinHTML = (n) => `<span class="coin"></span>${fmtCoins(n)}`;
const escapeHtml = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

// --- английский на время чтения ------------------------------------------
//  Пока книга из библиотеки держит лодку на месте, показываем короткие
//  английские слова и фразы с переводом — 30 секунд с пользой.
const READING_CARDS = [
  { en: 'river', ru: 'река' },
  { en: 'bridge', ru: 'мост' },
  { en: 'library', ru: 'библиотека' },
  { en: 'waterfall', ru: 'водопад' },
  { en: 'magnet', ru: 'магнит' },
  { en: 'rope', ru: 'верёвка' },
  { en: 'boat', ru: 'лодка' },
  { en: 'fisherman', ru: 'рыбак' },
  { en: 'treasure', ru: 'сокровище' },
  { en: 'island', ru: 'остров' },
  { en: 'deep water', ru: 'глубокая вода' },
  { en: 'good morning', ru: 'доброе утро' },
  { en: 'thank you', ru: 'спасибо' },
  { en: 'how are you?', ru: 'как дела?' },
  { en: 'see you later', ru: 'до встречи' },
  { en: 'let us go', ru: 'пойдём' },
  { en: 'be careful', ru: 'будь осторожен' },
  { en: 'i am reading', ru: 'я читаю' },
  { en: 'what is this?', ru: 'что это?' },
  { en: 'a lot of fish', ru: 'много рыбы' },
  { en: 'it is cold', ru: 'холодно' },
  { en: 'hold the rope', ru: 'держи верёвку' },
  { en: 'well done', ru: 'молодец' },
  { en: 'good luck', ru: 'удачи' },
];

const EGYPT_WORDS = [
  { en: 'pyramid', ru: 'пирамида' },
  { en: 'camel', ru: 'верблюд' },
  { en: 'mummy', ru: 'мумия' },
  { en: 'treasure', ru: 'сокровище' },
  { en: 'fish', ru: 'рыба' },
  { en: 'water', ru: 'вода' },
  { en: 'sand', ru: 'песок' },
  { en: 'sword', ru: 'меч' },
  { en: 'gold', ru: 'золото' },
  { en: 'pharaoh', ru: 'фараон' },
];

const READING_SECONDS = 30;
const READING_CARD_SEC = 4;

function shuffleCards(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// --- иконки ---------------------------------------------------------------

function magnetIcon(def) {
  return `<svg class="card-icon" viewBox="0 0 32 32" aria-hidden="true">
    <path d="M9 27V15a7 7 0 0 1 14 0v12h-5V15a2 2 0 0 0-4 0v12z" fill="${def.color}"/>
    <path d="M9 27V15a7 7 0 0 1 14 0v12h-5V15a2 2 0 0 0-4 0v12z" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="1"/>
    <rect x="9" y="22.5" width="5" height="4.5" fill="${def.pole}"/>
    <rect x="18" y="22.5" width="5" height="4.5" fill="${def.pole}"/>
    <circle cx="16" cy="11" r="1.2" fill="rgba(255,255,255,.6)"/>
  </svg>`;
}

function ropeIcon(def) {
  return `<svg class="card-icon" viewBox="0 0 32 32" aria-hidden="true">
    <path d="M16 3c7 5-7 9 0 14s-7 9 0 12" fill="none" stroke="${def.color}" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M16 3c7 5-7 9 0 14s-7 9 0 12" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.1" stroke-dasharray="2 3"/>
  </svg>`;
}

function vesselIcon(def) {
  const sail =
    def.tier >= 3
      ? `<path d="M16 5v13M16 8l8 9h-8" fill="none" stroke="${def.sail || '#e6d6b4'}" stroke-width="1.6"/>`
      : def.tier === 2
        ? `<path d="M10 9h9v5h-9z" fill="${def.trim}" opacity=".8"/><path d="M8 18h18" stroke="${def.trim}" stroke-width="2"/>`
        : `<path d="M8 17h16" stroke="${def.trim}" stroke-width="2"/>`;
  return `<svg class="card-icon" viewBox="0 0 32 32" aria-hidden="true">
    <path d="M3 18h26l-4 7H7z" fill="${def.hull}"/>
    <path d="M3 18h26l-1.6 3H4.6z" fill="${def.trim}"/>
    ${sail}
  </svg>`;
}

function boatSkinIcon() {
  return `<svg class="card-icon" viewBox="0 0 32 32" aria-hidden="true">
    <path d="M2 21h28l-4 6H6z" fill="#2fbf3f"/>
    <path d="M4 24.6h22" stroke="#6cff3f" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M4 21h24l-.8 2.2H5z" fill="#1c2a1c"/>
    <path d="M9 22.4h6M18 22.4h6" stroke="#4a4034" stroke-width="1.2" stroke-linecap="round"/>
    <path d="M5 16l9 6M27 16l-9 6" stroke="#3a4044" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M3 15.4 5.4 13h5L8 15.6zM29 15.4 26.6 13h-5l2.4 2.6z" fill="#56e63a"/>
    <path d="M20 20.6v2.6a2 2 0 0 0 4 0v-2.6" fill="none" stroke="#e23b2e" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M20 20.6v2.6a2 2 0 0 1 2 2" fill="none" stroke="#2a7be0" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M15 18.4l-2 2.8h1.8l-1 2.4 3.2-3.4h-1.8z" fill="#ffd21e"/>
  </svg>`;
}

function motorboatSkinIcon() {
  return `<svg class="card-icon" viewBox="0 0 32 32" aria-hidden="true">
    <path d="M2 20h28l-4 7H6z" fill="#0d2f8f"/>
    <path d="M4 24h22" stroke="#39dcff" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M5 22.6c3-2.2 6-2.2 9 0-3 1.6-6 1.6-9 0zM19 22.6c3-2.2 6-2.2 9 0-3 1.6-6 1.6-9 0z" fill="#2a7bff"/>
    <path d="M9 20v-7l5-1.6L17 20z" fill="#0c1c34" stroke="#39dcff" stroke-width="1"/>
    <path d="M20 14h6l2 3v3h-8z" fill="#1c2a48"/>
    <path d="M22 14v-5h5l2 3v2" fill="none" stroke="#39dcff" stroke-width="1.3"/>
    <path d="M11 21.4v2.6a2 2 0 0 0 4 0v-2.6" fill="none" stroke="#e23b2e" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M11 21.4v2.6a2 2 0 0 1 2 2" fill="none" stroke="#2a7be0" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M7 18.4l-2 2.8h1.8l-1 2.4 3.2-3.4H7.2z" fill="#ffd21e"/>
  </svg>`;
}

function yachtSkinIcon() {
  return `<svg class="card-icon" viewBox="0 0 32 32" aria-hidden="true">
    <path d="M2 19h28l-4 6H7z" fill="#173a70"/>
    <path d="M2 18.6h28l.4 2.4H3.4z" fill="#f4f6f9"/>
    <path d="M5 18l2.4-2h5.2L15 18z" fill="#c79a62"/>
    <path d="M12 17.4V10a1.4 1.4 0 0 1 1.4-1.4h8.4L25 14.2v3.2z" fill="#f7f9fc"/>
    <path d="M14.4 10.6h5.8l1.8 2.4h-7.6z" fill="#1d334d"/>
    <path d="M21.6 10.6V4.8h6v4.4z" fill="#1c3f7a"/>
    <path d="M24.6 5.4v2.6M23.2 6.6h2.8M23.4 8.2c.8.8 1.6.8 2.4 0" stroke="#fff" stroke-width=".7" fill="none" stroke-linecap="round"/>
    <path d="M4 16.2h11" stroke="#d7a94a" stroke-width="1.2" stroke-linecap="round"/>
    <circle cx="27" cy="16.8" r="1.8" fill="#e8552f"/>
    <circle cx="27" cy="16.8" r=".8" fill="#f7f9fc"/>
  </svg>`;
}

function shipSkinIcon() {
  return `<svg class="card-icon" viewBox="0 0 32 32" aria-hidden="true">
    <path d="M2 20h28l-4 6H6z" fill="#1a1c2d"/>
    <path d="M4 23.4h21" stroke="#2ad9ff" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M11 19v-8h10l4 4v4z" fill="#2b2f49"/>
    <path d="M13.6 13h6l2 2v2.2h-8z" fill="#123f52"/>
    <path d="M16 11V4" stroke="#7c85ab" stroke-width="1.2" stroke-linecap="round"/>
    <path d="M13 6.6h6" stroke="#7c85ab" stroke-width="1"/>
    <path d="M12 17.4h10" stroke="#ff2bd6" stroke-width="1.3" stroke-linecap="round"/>
    <path d="M5 13.6v3.6a2.7 2.7 0 0 0 5.4 0v-3.6" fill="none" stroke="#2ad9ff" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M5 13.6v3.6a2.7 2.7 0 0 1 2.7 2.7" fill="none" stroke="#ff2bd6" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M23 19v-5" stroke="#ff2bd6" stroke-width="1.4" stroke-linecap="round"/>
    <path d="M26.4 19v-4" stroke="#2ad9ff" stroke-width="1.4" stroke-linecap="round"/>
  </svg>`;
}

const SKIN_ICONS = {
  skin_boat: boatSkinIcon,
  skin_motorboat: motorboatSkinIcon,
  skin_yacht: yachtSkinIcon,
  skin_ship: shipSkinIcon,
};

function vesselSkinIcon(id) {
  return (SKIN_ICONS[id] || yachtSkinIcon)();
}

function gearIcon(kind) {
  const paths = {
    harpoon:
      '<path d="M3 17l10-4 5-1.6L28 8M24 5l4 3-4 3M9 15l1.6 4-3.6 2.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M15 14l2.6 3.4M15.4 17.2l4.4-1.8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
    ammo:
      '<rect x="9" y="9" width="14" height="18" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 9V6a4 4 0 0 1 8 0v3M12 14h8M12 19h8M16 14v8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
    gloves:
      '<path d="M10 27V13a2 2 0 0 1 4 0v5-8a2 2 0 0 1 4 0v8-6a2 2 0 0 1 4 0v7-3a2 2 0 0 1 4 0v11H10z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 22h16" stroke="currentColor" stroke-width="1.4" opacity=".5"/>',
    sneakers:
      '<path d="M5 19c0-4 2-6 4-8l3 1 3-3 2 4 5 3c2 1 3 2 3 4v2H5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M5 21h18M12 12l2 2M15 13l2 2" stroke="currentColor" stroke-width="1.4" opacity=".6"/>',
    jacket:
      '<path d="M12 5 5 9v7l3-1v12h16V15l3 1V9l-7-4-4 3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 5l4 5 4-5M16 10v17" stroke="currentColor" stroke-width="1.4" opacity=".6"/>',
    glasses:
      '<circle cx="9" cy="16" r="3.6" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="23" cy="16" r="3.6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12.6 15h6.8M5.4 14 3 11M26.6 14 29 11" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    bucket:
      '<path d="M7 10h18l-2.4 15H9.4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M7 10c0-3 3.6-5 9-5s9 2 9 5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10.5 15.5c2-1.4 3.5-1.4 5.5 0s3.5 1.4 5.5 0" fill="none" stroke="currentColor" stroke-width="1.4" opacity=".6"/>',
    vest:
      '<path d="M11 5 6 8v9h4v10h12V17h4V8l-5-3-3 4h-4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M11 5l5 6 5-6M16 11v16M8 13h2M22 13h2" stroke="currentColor" stroke-width="1.3" opacity=".6"/>',
    winch:
      '<circle cx="12" cy="16" r="7" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 9v7l5 3M12 16h7" stroke="currentColor" stroke-width="1.4"/><path d="M19 16h6M22 13l3 3-3 3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    bike:
      '<circle cx="7" cy="22" r="5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="25" cy="22" r="5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M7 22l5-9h6l4 9M12 13h9M18 13l3-5h3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    pinpointer:
      '<path d="M16 4v7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><rect x="10.5" y="11" width="11" height="17" rx="4" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="16" cy="17" r="2.6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M16 20v4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
    mask:
      '<path d="M7 14h18v6a5 5 0 0 1-5 5h-8a5 5 0 0 1-5-5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M4 13c1-5 6-7 12-7s11 2 12 7" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M13 25q3 -4 6 0" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M7 14h18" stroke="currentColor" stroke-width="1.2" opacity=".5"/>',
  };
  return `<svg class="card-icon gear-icon" viewBox="0 0 32 32" aria-hidden="true">${paths[kind] || paths.gloves}</svg>`;
}

const LOC_ICONS = {
  fountains:
    '<ellipse cx="12" cy="19" rx="8" ry="2.6" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M12 19v-9M12 10c-1.6-2.6-4.4-3.6-6-6M12 10c1.6-2.6 4.4-3.6 6-6M8 19c0-2 1.4-2.6 4-2.6s4 .6 4 2.6" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/>',
  amsterdam:
    '<path d="M3 15h18M4.5 15v-4a7.5 7.5 0 0 1 15 0v4" stroke="currentColor" stroke-width="1.8" fill="none"/><path d="M3 19c2 0 2-1.4 4-1.4S9 19 11 19s2-1.4 4-1.4S17 19 19 19" stroke="currentColor" stroke-width="1.4" fill="none" opacity=".6"/>',
  mill:
    '<circle cx="12" cy="12" r="2.2" stroke="currentColor" stroke-width="1.8" fill="none"/><path d="M12 10V3M12 14v7M10 12H3M14 12h7M10.4 10.4 5.4 5.4M13.6 10.4l5-5M10.4 13.6l-5 5M13.6 13.6l5 5" stroke="currentColor" stroke-width="1.5"/>',
  minsk:
    '<path d="M4 5h7v4H4zM11 9h9v9a4.5 4.5 0 0 1-9 0z" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M14 9v9M17 9v9M6 9v7M8 9v5" stroke="currentColor" stroke-width="1.2" opacity=".7"/>',
  tsnyansk:
    '<path d="M3 9c2.4 0 2.4 1.6 4.8 1.6S10.2 9 12.6 9s2.4 1.6 4.8 1.6S19.8 9 21 9M3 14c2.4 0 2.4 1.6 4.8 1.6S10.2 14 12.6 14s2.4 1.6 4.8 1.6S19.8 14 21 14M3 19c2.4 0 2.4 1.6 4.8 1.6S10.2 19 12.6 19s2.4 1.6 4.8 1.6S19.8 19 21 19" stroke="currentColor" stroke-width="1.5" fill="none"/>',
  egypt:
    '<path d="M2 20h20M5 20l5-11 5 11M12 20l4-8 4 8" stroke="currentColor" stroke-width="1.6" fill="none"/><circle cx="8" cy="5.5" r="2" stroke="currentColor" stroke-width="1.4" fill="none"/>',
  swamps:
    '<path d="M4 21V9M4 9c0-2 1.4-2 1.4-4M9 21V7M9 7c0-2 1.4-2 1.4-4M14 21v-9M14 12c0-2 1.4-2 1.4-4M19 21V8" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M2 21h20" stroke="currentColor" stroke-width="1.6"/>',
  maldives:
    '<path d="M12 20v-8M12 12c-3 0-5-1.6-6.4-4M12 12c3 0 5-1.6 6.4-4M12 12c-1.6-2.6-1.2-5.6.4-8M2 20c2 0 2-1.2 4-1.2S8 20 10 20s2-1.2 4-1.2 2 1.2 4 1.2 2-1.2 4-1.2" stroke="currentColor" stroke-width="1.6" fill="none"/>',
  zanzibar:
    '<path d="M9 20V10M9 12c-2.6-.6-4.4-2.6-5-5M9 12c2.6-.6 4.4-2.6 5-5M5 20h9" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/><circle cx="17.5" cy="6" r="2.4" stroke="currentColor" stroke-width="1.4" fill="none"/><path d="M2 21c2 0 2-1.2 4-1.2S8 21 10 21s2-1.2 4-1.2 2 1.2 4 1.2 2-1.2 4-1.2" stroke="currentColor" stroke-width="1.4" fill="none"/>',
  mir:
    '<path d="M4 21V9h2V7h2v2h1V7h2v2h2V7h2v2h1V7h2v2h2v12M3 21h18M10 21v-5h4v5" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linejoin="round"/>',
};

function locIcon(id) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${LOC_ICONS[id] || LOC_ICONS.amsterdam}</svg>`;
}

// --- разметка карточек ----------------------------------------------------

function cardHTML(def, kind, { equipped, owned }) {
  const stats =
    kind === 'magnet'
      ? [
          ['Сила', `${def.pullForce} кг`],
          ['Радиус', `${def.radius} м`],
          ['Бросок', `${Math.round((1 - def.throwPenalty) * 100)}%`],
        ]
      : [
          ['Прочность', `${def.durability} кг`],
          ['Длина', `${def.length} м`],
          ['Сматывание', `${def.pullSpeed.toFixed(1)}×`],
        ];

  const tag = owned ? def.tag || '' : `В магазине · ${fmtCoins(priceOf(def.id))}`;

  return `<button class="card ${equipped ? 'selected' : ''} ${owned ? '' : 'locked'}" type="button" data-kind="${kind}" data-id="${def.id}">
    ${kind === 'magnet' ? magnetIcon(def) : ropeIcon(def)}
    <span class="card-name">${def.name}</span>
    <span class="card-stats">
      ${stats.map(([k, v]) => `<span class="stat"><i>${k}</i><b>${v}</b></span>`).join('')}
    </span>
    <span class="card-tag">${tag}</span>
    ${equipped ? '<span class="card-flag">НАДЕТО</span>' : ''}
  </button>`;
}

function shopCardHTML(def, kind, { equipped, owned, affordable, level = 1 }) {
  const priceValue = priceOf(def.id);
  const stats =
    kind === 'magnet'
      ? [['Сила', `${def.pullForce} кг`], ['Радиус', `${def.radius} м`]]
      : [
          ['Прочность', `${def.durability} кг`],
          ['Длина', `${def.length} м`],
          ['Сматывание', `${def.pullSpeed.toFixed(1)}×`],
        ];

  // Стартовая снасть — единственная бесплатная; всё остальное за монеты.
  const price = equipped
    ? 'НАДЕТО'
    : owned
      ? priceValue === 0
        ? 'БЕСПЛАТНО'
        : 'НАДЕТЬ'
      : `${coinHTML(priceValue)}`;

  return `<button class="card shop-card ${equipped ? 'selected' : ''} ${
    owned ? 'owned' : affordable ? 'buyable' : 'poor'
  }" type="button" data-kind="${kind}" data-id="${def.id}">
    ${kind === 'magnet' ? magnetIcon(def) : ropeIcon(def)}
    <span class="card-name">${def.name}</span>
    <span class="card-stats">
      ${stats.map(([k, v]) => `<span class="stat"><i>${k}</i><b>${v}</b></span>`).join('')}
    </span>
    <span class="card-tag">${def.tag || ''}${owned && level > 1 ? ` · ур. ${level}` : ''}</span>
    <span class="card-price">${price}</span>
  </button>`;
}

/** Для чего на карте нужен клад — одна строка на локацию. */
const QUEST_PURPOSE = {
  fountains: 'Монета продаётся за 250 монет: на них покупают первую верёвку и магнит.',
  amsterdam: 'Находки продаются за монеты: на них открывают новые карты и покупают снасть.',
  mill: 'Жернова и колесо продаются за монеты, а маска открывает следующую загадку.',
  minsk: 'Жетоны и детали сдаются за монеты, а ласты нужны для клада на Мальдивах.',
  tsnyansk: 'Ключ и ребус ведут к сундуку на Мальдивах, остальное идёт в продажу.',
  egypt: 'Меч-кладенец открывает путь в пирамиду, остальные находки продаются.',
  swamps: 'Ребус с болота указывает на якорь на Мальдивах, находки продаются.',
  maldives: 'Сокровища пиратов продаются за монеты, а кодовое слово открывает сундук на 100 000.',
};

/**
 * Детали задания по его заголовку: [что вытащить, где лежит, чем вытащить, зачем].
 * «Чем» — всегда конкретная снасть: какой магнит и какая верёвка.
 * «Зачем» — что даёт предмет: монеты или проход на другую локацию.
 */
const QUEST_INFO = {
  // --- Фонтаны Минска -----------------------------------------------------
  'Достать монету 1980 года': [
    'Советская монета 1980 года', 'На дне водоёма, на другой стороне фонтана',
    'Любой магнит и бечёвка (вес 0,05 кг); бросок должен перелететь чашу фонтана',
    'Даёт 250 монет и знакомит с игрой: прицел, бросок, вытягивание.',
  ],

  // --- Мальдивы -----------------------------------------------------------
  'Оттащить разбитый корабль лебёдкой': [
    'Разбитый корабль — его сдвигают с рифа',
    'Риф справа от лагуны', 'Лебёдка из магазина; магнит и верёвка не нужны',
    'Под килем открывается сундук с кодовым словом и 100 000 монет.',
  ],
  'Открыть сундук под килем': [
    'Сундук под килем корабля', 'Под килем оттащенного корабля',
    'Кодовое слово из подсказок сундука; магнит не нужен',
    '100 000 монет — главный приз игры.',
  ],
  'Коралловый ключ «Чёрной Бороды»': [
    'Коралловый ключ', 'В коралловом рифе, после оттаскивания корабля',
    'Любой магнит и бечёвка (вес 0,3 кг)',
    'Деталь пиратской коллекции: монет не даёт.',
  ],
  'Штурвал корабля': [
    'Штурвал', 'На корпусе оттащенного корабля',
    'Тап по корпусу; магнит и верёвка не нужны',
    'Деталь пиратской коллекции: монет не даёт.',
  ],
  'Якорь «Чёрной жемчужины»': [
    'Якорь «Чёрной жемчужины»',
    'Мангровые корни на дальнем краю лагуны, справа (метка «ЯКОРЬ В КОРНЯХ»). Сначала разгадай ребус «Якорь» на Своровских болотах',
    'Ныряние с яхты или корабля: маска и пинпойнтер. Под водой плыви вправо к метке «ЯКОРЬ»',
    'Подтверждает ребус с болот; на лапе надпись, что ведёт к кладу. Монет не даёт.',
  ],
  'Мотор от лодки': [
    'Мотор от лодки', 'На дне лагуны, у середины',
    'Магнит N52 и стальной трос, здоровье больше 70%',
    'Деталь пиратской коллекции: монет не даёт.',
  ],
  'Сундук Барбоссы': [
    'Сундук Барбоссы',
    'На дне лагуны, чуть правее середины (метка «СУНДУК БАРБОССЫ» на воде). Появляется, когда пираты уходят: ответь верно на слово, когда бутылка попадёт в лодку',
    'Любой магнит и верёвка прочностью больше 22 кг (например, N35 и капроновая)',
    '3 500 монет и последняя деталь пиратской коллекции.',
  ],
  'Искусственный глаз': [
    'Искусственный глаз', 'В песке у берега, после первого погружения в жару',
    'Ныряние с маской и пинпойнтером',
    'Деталь пиратской коллекции: монет не даёт.',
  ],
  'Пиратский кортик': [
    'Пиратский кортик', 'В рифе, после оттаскивания корабля',
    'Любой магнит и бечёвка (вес 2,2 кг)',
    'Деталь пиратской коллекции: монет не даёт.',
  ],
  'Чаша для рома': [
    'Чаша для рома', 'В трюме корабля',
    'Третий тап по корпусу; магнит не нужен',
    'Деталь пиратской коллекции: монет не даёт.',
  ],
  'Пробки от рома': [
    'Три пробки от рома', 'Плавают по лагуне',
    'Любой магнит и бечёвка',
    'Нужны все 3 для пиратской коллекции: монет не дают.',
  ],
  'Пряжка от пиратского ремня': [
    'Пряжка от ремня', 'В песке у берега',
    'Любой магнит и бечёвка',
    'Деталь пиратской коллекции: монет не даёт.',
  ],

  // --- Старая мельница ----------------------------------------------------
  'Снять глиняную табличку': [
    'Глиняная табличка', 'На колесе мельницы',
    'Магнит «Керамика» и бечёвка',
    'Загадка на табличке открывает маску мельника.',
  ],
  'Достать маску мельника': [
    'Маска мельника', 'На дне, её охраняет сом',
    'Магнит от N35 и капроновая верёвка',
    'Маска нужна для погружений на Мальдивах: с ней ныряют с яхты или корабля.',
  ],
  'Достать жернова': [
    'Жернова', 'На дне у мельничного колеса',
    'Магнит N35 или N52 и стальной трос',
    'Коллекция мельницы: монет не дают.',
  ],
  'Достать колесо телеги': [
    'Колесо старой телеги', 'На дне у берега',
    'Любой магнит и пеньковая верёвка (вес 8,5 кг)',
    'Коллекция мельницы: монет не даёт.',
  ],
  'Достать бронзовую птицу': [
    'Бронзовый флюгер-птица', 'Среди пяти птиц на дне, одна бронзовая',
    'Любой магнит и бечёвка (вес 4 кг)',
    'Коллекция мельницы: железная птица не считается, монет не даёт.',
  ],
  'Достать горшочек с золотом': [
    'Горшочек с золотом', 'На дне мельничного пруда',
    'Ведро для находок; без него золото рассыпается',
    'Даёт 2 500 монет.',
  ],

  // --- Водопады Минска ----------------------------------------------------
  'Достать маятник башенных часов': [
    'Маятник с гербом БССР', 'На дне у водопада',
    'Магнит от N35 и пеньковая верёвка (вес 12 кг)',
    'Коллекция Водопадов: монет не даёт.',
  ],
  'Достать «Kolobike»': [
    'Стальной велосипед «Kolobike»', 'На дне у водопада',
    'Только магнит N35 и капроновая верёвка',
    'Коллекция Водопадов: монет не даёт.',
  ],
  'Достать гусеницу трактора МТЗ': [
    'Гусеница трактора МТЗ', 'На дне у водопада',
    'Магнит N52 и стальной трос, здоровье больше 70%',
    'Коллекция Водопадов: монет не даёт.',
  ],
  'Достать табличку из водопада': [
    'Металлическая табличка', 'Застряла в водопаде',
    'Любой магнит и бечёвка (вес 3 кг)',
    'Загадка открывает ласты — их берут на Мальдивы.',
  ],
  'Достать жетоны метро': [
    'Горшочек с жетонами метро', 'На дне у водопада',
    'Ведро для находок; без него жетоны высыпаются',
    'Коллекция Водопадов: монет не даёт.',
  ],
  'Достать осколок фасада библиотеки': [
    'Осколок стеклянного фасада', 'На дне у водопада',
    'Магнит N52 и стальной трос, здоровье больше 70%',
    'Коллекция Водопадов: монет не даёт.',
  ],
  'Достать бронзового «лягушонка»': [
    'Бронзовый «лягушонок»', 'Под колесом трактора',
    'Лебёдка — отодвинуть колесо, потом любой магнит и пеньковая верёвка',
    'Коллекция Водопадов: монет не даёт.',
  ],

  // --- Цнянское водохранилище --------------------------------------------
  'Найти массивный латунный ключ': [
    'Латунный ключ', 'На дне у северного берега',
    'Магнит от N35 и пеньковая верёвка (вес 1,4 кг)',
    'Коллекция Цнянки: монет не даёт.',
  ],
  'Снять железную табличку со знака': [
    'Табличка с ребусом', 'На знаке «Северный берег»',
    'Тап по знаку; магнит не нужен',
    'Ребус проверяет отгадку: «Ключ». Это латунный ключ с дна Цнянки.',
  ],
  'Достать дисковый телефонный аппарат': [
    'Дисковый телефон', 'На дне водохранилища',
    'Только магнит «Керамика»: N35 и N52 ломают клад',
    'Коллекция Цнянки: монет не даёт.',
  ],
  'Достать янтарь с советской монетой': [
    'Янтарь с монетой', 'На дне водохранилища',
    'Магнит N52 и стальной трос',
    'Коллекция Цнянки: монет не даёт.',
  ],
  'Найти педаль «Аиста» под скамейкой': [
    'Педаль велосипеда «Аист»', 'Под скамейкой на острове',
    'Пинпойнтер; без него педаль не найти',
    'Коллекция Цнянки: монет не даёт.',
  ],
  'Найти сетку с бутылками': [
    'Сетка с бутылками', 'В кустах рогоза у северного берега',
    'Любой магнит и бечёвка (вес 3 кг)',
    'Коллекция Цнянки: монет не даёт.',
  ],

  // --- Своровские болота --------------------------------------------------
  'Снять золотую подкову с ольхи': [
    'Золотая подкова', 'На ольхе над водой',
    'Начни заброс и тапни по подкове; магнит не нужен',
    'Даёт 1 200 монет.',
  ],
  'Снять табличку с ребусом': [
    'Табличка с ребусом', 'На второй ольхе',
    'Начни заброс и тапни по табличке; магнит не нужен',
    'Ребус «Якорь» ведёт на Мальдивы, к мангровым корням.',
  ],
  'Прыгать по кочкам и есть клюкву': [
    'Клюква на кочках', 'Кочки по всему болоту',
    'Тап по мху и по ягодам; снасть не нужна',
    'Клюква возвращает 7 здоровья, куст снова наливается.',
  ],
  'Унять бобра-плотника': [
    'Бобр-плотник', 'У ольх на болоте',
    'Тап по бревну; колокол тоже унимает бобра',
    'Бобр валит ольхи, а брёвна перехватывают заброс.',
  ],
  'Поднять находки из водорослей': [
    'Шесть находок из водорослей', 'Водоросли по всему болоту',
    'Магнит от N35 и капроновая верёвка, для мотоцикла «Кошка-трезубец»',
    'Колокол, сундук, пояс, браслет, ящик и мотоцикл дают от 800 до 3 200 монет.',
  ],
  'Серебряный пояс «Ефросиня»': [
    'Серебряный пояс', 'В водорослях',
    'Магнит от N35 и капроновая верёвка',
    'Даёт 1 650 монет.',
  ],
  'Ольховый браслет с бриллиантами': [
    'Ольховый браслет', 'В корнях ольхи',
    'Пинпойнтер и капроновая верёвка',
    'Даёт 2 400 монет.',
  ],
  'Сундук мельника': [
    'Сундук мельника', 'Под корягой',
    'Магнит N52 или «Кошка-трезубец», стальной трос, здоровье больше 60%',
    'Даёт 1 500 монет.',
  ],
  'Ящик с плотницким инструментом': [
    'Ящик с инструментом', 'Под бревном',
    'Магнит от N35 и капроновая верёвка; сначала оттолкни бревно',
    'Даёт 800 монет.',
  ],
  'Мотоцикл «Минск»': [
    'Мотоцикл «Минск»', 'В водорослях у пирса',
    '«Кошка-трезубец», стальной трос, здоровье больше 80%',
    'Даёт 3 200 монет — самый дорогой трофей болот.',
  ],

  // --- Пляжи Египта -------------------------------------------------------
  'Снять табличку с пирамиды': [
    'Табличка с ребусом', 'На пирамиде',
    'Начни заброс и тапни по табличке; магнит не нужен',
    'Ребус открывает тайник с мечом-кладенцом.',
  ],
  'Разгадать ребус: крокодил, Н и Око Гора': [
    'Слово-ответ', 'Ребус на табличке с пирамиды',
    'Снасть не нужна: введи слово',
    'Ответ НОЖ открывает тайник с мечом.',
  ],
  'Найти наконечник копья фараонов': [
    'Железный наконечник копья', 'На дне среди кораллов',
    'Любой магнит и бечёвка (вес 1,8 кг)',
    'Коллекция Египта: монет не даёт.',
  ],
  'Найти бронзовый пояс с арабской надписью': [
    'Бронзовый пояс', 'На песчаном дне',
    'Магнит от N35 и пеньковая верёвка (вес 3,2 кг)',
    'Коллекция Египта: монет не даёт.',
  ],
  'Найти печать с картушем Рамсеса II': [
    'Свинцовая печать', 'У дальнего берега',
    'Любой магнит и бечёвка (вес 0,6 кг)',
    'Коллекция Египта: монет не даёт.',
  ],
  'Вытащить меч-кладенец из камня': [
    'Меч-кладенец', 'В камне на дне',
    'Магнит N52 и стальной трос',
    'Меч разбивает мумию и открывает украшения на 4 500 монет.',
  ],
  'Вытащить мумию Тутмоса на берег': [
    'Мумия Тутмоса', 'На дне, мурена мешает',
    'Магнит N52 и стальной трос',
    'В мумии украшения на 4 500 монет.',
  ],
  'Разбить мумию мечом и забрать украшения': [
    'Украшения Тутмоса', 'Мумия на берегу',
    'Меч-кладенец; кнопка в заданиях, магнит не нужен',
    'Даёт 4 500 монет.',
  ],

  // --- Амстердамские мосты ------------------------------------------------
  'Найти ключ и открыть ход': [
    'Золотой ключ', 'Под ближней аркой',
    'Магнит «Керамика» и бечёвка (вес 0,3 кг)',
    'Ключ смыкает мост: открыт дальний берег с флюгером, сейфом и кладом.',
  ],
  'Достать флюгер-русалку': [
    'Бронзовый флюгер в виде русалки', 'На дальней стороне канала',
    'Магнит от N35 и пеньковая верёвка (вес 9,5 кг)',
    'Коллекция Амстердама: монет не даёт.',
  ],
  'Достать велосипед со дна': [
    'Велосипед со дна', 'На дне у моста',
    'Магнит N35 или N52 и капроновая верёвка',
    'Коллекция Амстердама: монет не даёт.',
  ],
  'Достать сейф беглого банкира': [
    'Сейф банкира', 'На дне у дальней арки',
    'Магнит N52 и стальной трос',
    'Коллекция Амстердама: монет не даёт.',
  ],
  'Достать железную амфору': [
    'Железная амфора', 'На дне канала',
    'Магнит от N35 и пеньковая верёвка (вес 8,5 кг)',
    'В амфоре карта с загадкой: она ведёт на Мальдивы к кладу пиратов.',
  ],
  'Достать ларец смотрителя': [
    'Ларец смотрителя моста', 'Под дальней аркой',
    'Магнит от N35 и пеньковая верёвка (вес 9 кг)',
    'Даёт 2 600 монет.',
  ],
  'Сокровища пиратов на Мальдивах': [
    'Сокровища пиратов', 'На дне лагуны Мальдив',
    'Магнит от N35 и капроновая верёвка (вес 30 кг)',
    'Даёт 6 000 монет — награда за разгаданную карту.',
  ],
};

// Задания каждой локации для карты: их можно раскрыть и прочитать до входа.
const LOCATION_QUESTS = {
  fountains: ['Достать монету 1980 года'],
  amsterdam: [
    'Найти ключ и открыть ход',
    'Достать флюгер-русалку',
    'Достать велосипед со дна',
    'Достать сейф беглого банкира',
    'Достать железную амфору',
    'Достать ларец смотрителя',
    'Сокровища пиратов на Мальдивах',
  ],
  mill: [
    'Снять глиняную табличку',
    'Достать маску мельника',
    'Достать жернова',
    'Достать колесо телеги',
    'Достать бронзовую птицу',
    'Достать горшочек с золотом',
  ],
  minsk: [
    'Достать маятник башенных часов',
    'Достать «Kolobike»',
    'Достать гусеницу трактора МТЗ',
    'Достать табличку из водопада',
    'Достать жетоны метро',
    'Достать осколок фасада библиотеки',
    'Достать бронзового «лягушонка»',
  ],
  tsnyansk: [
    'Найти массивный латунный ключ',
    'Снять железную табличку со знака',
    'Достать дисковый телефонный аппарат',
    'Достать янтарь с советской монетой',
    'Найти педаль «Аиста» под скамейкой',
    'Найти сетку с бутылками',
  ],
  swamps: [
    'Снять золотую подкову с ольхи',
    'Снять табличку с ребусом',
    'Прыгать по кочкам и есть клюкву',
    'Унять бобра-плотника',
    'Поднять находки из водорослей',
    'Серебряный пояс «Ефросиня»',
    'Ольховый браслет с бриллиантами',
    'Сундук мельника',
    'Ящик с плотницким инструментом',
    'Мотоцикл «Минск»',
  ],
  egypt: [
    'Снять табличку с пирамиды',
    'Разгадать ребус: крокодил, Н и Око Гора',
    'Найти наконечник копья фараонов',
    'Найти бронзовый пояс с арабской надписью',
    'Найти печать с картушем Рамсеса II',
    'Вытащить меч-кладенец из камня',
    'Вытащить мумию Тутмоса на берег',
    'Разбить мумию мечом и забрать украшения',
  ],
  maldives: [
    'Оттащить разбитый корабль лебёдкой',
    'Открыть сундук под килем',
    'Коралловый ключ «Чёрной Бороды»',
    'Штурвал корабля',
    'Якорь «Чёрной жемчужины»',
    'Мотор от лодки',
    'Сундук Барбоссы',
    'Искусственный глаз',
    'Пиратский кортик',
    'Чаша для рома',
    'Пробки от рома',
    'Пряжка от пиратского ремня',
  ],
  mir: [
    'Найти ключ от замка на дне колодца',
    'Снять замок с ворот и войти в замок',
    'Стены: разбить люки 5 колодцев и половить клады в течении',
    'Оружейная: подводный лабиринт в маске или верхний ход с мышами и рыцарем',
    'Зеркальный зал: разбить зеркала и собрать золото с ларцом',
    'Спальня Чёрной дамы: поймать подкову, ключ и монету',
    'Ларец Радзивилла: копейки на счёт, уворачиваться от мечей и ножей',
    'Выйти к воротам: таймер стоит, клады из колодцев',
    'Успеть выйти из замка до 0:00',
  ],
};

/** Сколько заданий выполнено в каждой локации — для счётчика на карте. */
function locationQuestStats(game) {
  const q = game.quests;
  const f = q.fountains;
  const a = q.amsterdam;
  const m = q.mill;
  const mi = q.minsk;
  const t = q.tsnyansk;
  const s = q.swamps;
  const e = q.egypt;
  const mv = q.maldives;
  const count = (...flags) => flags.filter(Boolean).length;
  return {
    fountains: { done: count(f.coin), total: 1 },
    amsterdam: { done: count(a.crossed, a.vane, a.bike, a.safe, a.amphora, a.treasure, a.pirate), total: 7 },
    mill: { done: count(m.tablet, m.mask, m.millstone, m.wheel, m.bird, m.gold), total: 6 },
    minsk: { done: count(mi.pendulum, mi.kolobike, mi.track, mi.tablet, mi.tokens, mi.glass, mi.marker), total: 7 },
    tsnyansk: { done: count(t.key, t.rebus, t.phone, t.amber, t.pedal, t.bottles), total: 6 },
    swamps: {
      done: count(
        s.horseshoe,
        s.rebus,
        s.cranberry,
        s.bell,
        s.bell && s.millerChest && s.belt && s.bracelet && s.toolbox && s.moto,
        s.belt,
        s.bracelet,
        s.millerChest,
        s.toolbox,
        s.moto
      ),
      total: 10,
    },
    egypt: { done: count(e.tablet, e.rebus, e.spearhead, e.belt, e.seal, e.sword, e.mummy, e.jewelry), total: 8 },
    maldives: {
      done: count(
        mv.wreckTowed,
        mv.chestOpen,
        mv.coralKey,
        mv.wheel,
        mv.anchor,
        mv.motor,
        mv.barbossa,
        mv.eye,
        mv.cutlass,
        mv.goblet,
        mv.corks >= 3,
        mv.buckle
      ),
      total: 12,
    },
  };
}

/** Раскрывающийся список заданий локации для карты. */
function mapQuestsHTML(locId) {
  const titles = LOCATION_QUESTS[locId] || [];
  if (!titles.length) return '';
  const rows = titles
    .map((title) => {
      const [what, where, tool, why] = QUEST_INFO[title] || [];
      return `<details class="map-quest">
        <summary>${title}</summary>
        <div class="map-quest-body">
          <span><b>Что вытащить:</b> ${what || title}</span>
          <span><b>Где лежит:</b> ${where || 'Смотри подсказку в игре'}</span>
          <span><b>Чем вытащить:</b> ${tool || 'Любой магнит и верёвка'}</span>
          <span><b>Зачем:</b> ${why || 'Находка продаётся за монеты.'}</span>
        </div>
      </details>`;
    })
    .join('');
  return `<details class="map-quests">
    <summary>📋 Задания локации · ${titles.length}</summary>
    <div class="map-quests-list">${rows}</div>
  </details>`;
}

/** Список заданий: тап по строке раскрывает «что, где, чем, зачем». */
function questRows(tasks, locId) {
  const purpose = QUEST_PURPOSE[locId] || 'Находка продаётся за монеты.';
  return tasks
    .map((t) => {
      const [what, where, tool, why] = QUEST_INFO[t.title] || [];
      return `<div class="quest-task ${t.done ? 'done' : ''}" tabindex="0" role="button">
        <i>${t.done ? '✓' : ''}</i>
        <span><b>${t.title}</b><em>${t.hint}</em></span>
        <span class="quest-detail">
          <i><b>Что вытащить:</b> ${what || t.title}</i>
          <i><b>Где лежит:</b> ${where || 'Место подсказано выше'}</i>
          <i><b>Чем вытащить:</b> ${tool || 'Любой магнит и верёвка'}</i>
          <i><b>Зачем:</b> ${why || purpose}</i>
        </span>
      </div>`;
    })
    .join('');
}

export class UI {
  constructor(game) {
    this.game = game;
    this.el = {
      hud: document.getElementById('hud'),
      hudMoney: document.getElementById('hud-money'),
      hudLocation: document.getElementById('hud-location'),
      hudGear: document.getElementById('hud-gear'),
      hudHp: document.getElementById('hud-hp'),
      hudHpFill: document.getElementById('hud-hp-fill'),
      hudWeather: document.getElementById('hud-weather'),
      hudWarehouse: document.getElementById('hud-warehouse'),
      hudWarehouseTotal: document.getElementById('hud-warehouse-total'),
      mapWarehouse: document.getElementById('map-warehouse'),
      mapWarehouseTotal: document.getElementById('map-warehouse-total'),
      lWarehouse: document.getElementById('l-warehouse'),
      weatherCard: document.getElementById('l-weather'),
      soundBtn: document.getElementById('btn-sound'),
      gearBtn: document.getElementById('btn-gear'),
      hudShop: document.getElementById('btn-hud-shop'),

      heatPanel: document.getElementById('heat-panel'),
      heatPct: document.getElementById('heat-pct'),
      heatFill: document.getElementById('heat-fill'),
      heatNote: document.getElementById('heat-note'),
      coolBtn: document.getElementById('btn-cool'),

      zanzibarPanel: document.getElementById('zanzibar-panel'),
      zbTime: document.getElementById('zb-time'),
      zbTide: document.getElementById('zb-tide'),
      zbTideFill: document.getElementById('zb-tide-fill'),
      zbScore: document.getElementById('zb-score'),
      zbEvent: document.getElementById('zb-event'),

      mirPanel: document.getElementById('mir-panel'),
      mirCollapse: document.getElementById('btn-mir-collapse'),
      mirBubble: document.getElementById('mir-bubble'),
      mirBubbleTime: document.getElementById('mir-bubble-time'),
      mirTime: document.getElementById('mir-time'),
      mirRoomName: document.getElementById('mir-room-name'),
      mirRooms: document.getElementById('mir-rooms'),
      mirPaths: document.getElementById('mir-paths'),
      mirGoals: document.getElementById('mir-goals'),
      mirHint: document.getElementById('mir-hint'),
      mirLock: document.getElementById('mir-lock'),
      mirLockTrack: document.getElementById('mir-lock-track'),
      mirLockZone: document.getElementById('mir-lock-zone'),
      mirLockMarker: document.getElementById('mir-lock-marker'),
      mirLockDots: document.getElementById('mir-lock-dots'),
      mirTugBtn: document.getElementById('btn-mir-tug'),
      mirExitBtn: document.getElementById('btn-mir-exit'),
      mirGateExit: document.getElementById('btn-mir-gate-exit'),
      mirInscription: document.getElementById('mir-inscription'),
      mirInscriptionOverline: document.getElementById('mir-inscription-overline'),
      mirInscriptionTitle: document.getElementById('mir-inscription-title'),
      mirInscriptionBody: document.getElementById('mir-inscription-body'),
      mirInscriptionOk: document.getElementById('btn-mir-inscription-ok'),

      chest: document.getElementById('screen-chest'),
      chestForm: document.getElementById('chest-form'),
      chestInput: document.getElementById('chest-input'),
      chestHint: document.getElementById('chest-hint'),
      chestReward: document.getElementById('chest-reward'),
      chestHints: document.getElementById('chest-hints'),
      chestClose: document.getElementById('btn-chest-close'),

      pirateQuiz: document.getElementById('pirate-quiz'),
      pqEn: document.getElementById('pq-en'),
      pqRu: document.getElementById('pq-ru'),
      pqYes: document.getElementById('pq-yes'),
      pqNo: document.getElementById('pq-no'),

      weightPanel: document.getElementById('weight-panel'),
      weight: document.getElementById('w-weight'),
      durability: document.getElementById('w-durability'),
      fill: document.getElementById('w-fill'),
      hint: document.getElementById('w-hint'),

      aimHint: document.getElementById('aim-hint'),
      pullWrap: document.getElementById('pull-wrap'),
      pullBtn: document.getElementById('btn-pull'),
      pullLabel: document.getElementById('pull-label'),
      pullFill: document.getElementById('pull-fill'),

      map: document.getElementById('screen-map'),
      route: document.getElementById('route'),
      mapMoney: document.getElementById('map-money'),
      mapGems: document.getElementById('map-gems'),
      shopGems: document.getElementById('shop-gems'),
      gemPacks: document.getElementById('shop-gem-packs'),
      paidList: document.getElementById('shop-paid'),
      godBanner: document.getElementById('shop-god'),
      mapProgress: document.getElementById('map-progress'),
      mapBoat: document.getElementById('map-boat'),
      mapDetail: document.getElementById('map-detail'),
      mapWallet: document.getElementById('map-wallet'),
      shopMoneyBtn: document.getElementById('shop-money-btn'),
      shopGemsBtn: document.getElementById('shop-gems-btn'),
      walletModal: document.getElementById('wallet-modal'),
      walletBody: document.getElementById('wallet-body'),
      walletClose: document.getElementById('btn-wallet-close'),
      travelBtn: document.getElementById('btn-travel'),
      shopBtn: document.getElementById('btn-shop'),
      resetBtn: document.getElementById('btn-reset'),
      resetModal: document.getElementById('reset-modal'),
      resetYes: document.getElementById('btn-reset-yes'),
      resetNo: document.getElementById('btn-reset-no'),

      shop: document.getElementById('screen-shop'),
      shopTabs: document.getElementById('shop-tabs'),
      shopSwitch: document.getElementById('btn-shop-switch'),
      shopHealth: document.getElementById('shop-health'),
      shopWarehousePage: document.getElementById('shop-warehouse-page'),
      shopMenu: document.getElementById('shop-menu'),
      shopCategory: document.getElementById('shop-category'),
      shopCatTitle: document.getElementById('shop-cat-title'),
      shopSections: document.getElementById('btn-shop-sections'),
      shopMoney: document.getElementById('shop-money'),
      shopMagnets: document.getElementById('shop-magnets'),
      shopRopes: document.getElementById('shop-ropes'),
      shopFood: document.getElementById('shop-food'),
      shopGear: document.getElementById('shop-gear'),
      shopAmmo: document.getElementById('shop-ammo'),
      shopHp: document.getElementById('shop-hp'),
      shopHpFill: document.getElementById('shop-hp-fill'),
      shopVessels: document.getElementById('shop-vessels'),
      shopSkins: document.getElementById('shop-skins'),
      shopWarehouse: document.getElementById('shop-warehouse'),
      shopWarehouseRate: document.getElementById('shop-warehouse-rate'),
      shopWarehouseTotal: document.getElementById('shop-warehouse-total'),
      sellAllBtn: document.getElementById('btn-sell-all'),
      shopUpgradeMagnets: document.getElementById('shop-upgrade-magnets'),
      shopUpgradeRopes: document.getElementById('shop-upgrade-ropes'),
      shopMuseumPage: document.getElementById('shop-museum-page'),
      shopMuseumStats: document.getElementById('shop-museum-stats'),
      shopMuseumSets: document.getElementById('shop-museum-sets'),
      shopMuseumBoard: document.getElementById('shop-museum-board'),
      shopHint: document.getElementById('shop-hint'),
      shopBack: document.getElementById('btn-shop-back'),
      shopDone: document.getElementById('btn-shop-done'),

      loadout: document.getElementById('screen-loadout'),
      magnetCards: document.getElementById('magnet-cards'),
      ropeCards: document.getElementById('rope-cards'),
      magnetHint: document.getElementById('l-magnet-hint'),
      ropeHint: document.getElementById('l-rope-hint'),
      combo: document.getElementById('l-combo'),
      money: document.getElementById('l-money'),
      casts: document.getElementById('l-casts'),
      locBest: document.getElementById('l-loc-best'),
      locName: document.getElementById('l-loc-name'),
      locTagline: document.getElementById('l-loc-tagline'),
      locDesc: document.getElementById('l-loc-desc'),
      boatLine: document.getElementById('l-boat'),
      vesselCards: document.getElementById('vessel-cards'),
      vesselShopBtn: document.getElementById('btn-vessel-shop'),
      vesselHint: document.getElementById('l-vessel-hint'),
      aboardBtn: document.getElementById('btn-aboard'),
      quest: document.getElementById('l-quest'),
      sailWrap: document.getElementById('sail-wrap'),
      sailLeft: document.getElementById('btn-sail-left'),
      sailRight: document.getElementById('btn-sail-right'),
      diveWrap: document.getElementById('dive-wrap'),
      diveBtn: document.getElementById('btn-dive'),
      walkWrap: document.getElementById('walk-wrap'),
      walkLeft: document.getElementById('btn-walk-left'),
      walkRight: document.getElementById('btn-walk-right'),
      underWrap: document.getElementById('under-wrap'),
      surfaceBtn: document.getElementById('btn-surface'),
      exitMapBtn: document.getElementById('btn-exit-map'),
      rNote: document.getElementById('r-note'),
      crossBtn: document.getElementById('btn-cross'),
      riddleBtn: document.getElementById('btn-riddle'),

      riddle: document.getElementById('screen-riddle'),
      riddleForm: document.getElementById('riddle-form'),
      riddleInput: document.getElementById('riddle-input'),
      riddleHint: document.getElementById('riddle-hint'),
      riddleSolved: document.getElementById('riddle-solved'),
      riddleClose: document.getElementById('btn-riddle-close'),
      riddleOverline: document.getElementById('riddle-overline'),
      riddleTitle: document.getElementById('riddle-title'),
      riddleMap: document.getElementById('riddle-map'),
      riddleMask: document.getElementById('riddle-mask'),
      riddleFins: document.getElementById('riddle-fins'),
      riddleRebus: document.getElementById('riddle-rebus'),
      riddleYakor: document.getElementById('riddle-yakor'),
      riddleEgypt: document.getElementById('riddle-egypt'),
      riddleFoot: document.getElementById('riddle-foot'),
      readingBanner: document.getElementById('reading-banner'),
      readingTime: document.getElementById('reading-time'),
      readingEn: document.getElementById('reading-en'),
      readingRu: document.getElementById('reading-ru'),
      loadHp: document.getElementById('l-hp'),
      loadHpFill: document.getElementById('l-hp-fill'),
      startBtn: document.getElementById('btn-start'),
      loadoutBack: document.getElementById('btn-loadout-back'),
      loadoutShop: document.getElementById('btn-loadout-shop'),

      result: document.getElementById('screen-result'),
      rOverline: document.getElementById('r-overline'),
      rTitle: document.getElementById('r-title'),
      rSub: document.getElementById('r-sub'),
      rLoot: document.getElementById('r-loot'),
      rWeight: document.getElementById('r-weight'),
      rPrice: document.getElementById('r-price'),
      rPriceLabel: document.getElementById('r-price-label'),
      rGear: document.getElementById('r-gear'),
      rCoins: document.getElementById('r-coins'),
      rZanzibar: document.getElementById('r-zanzibar'),
      againBtn: document.getElementById('btn-again'),
      mapBtn: document.getElementById('btn-map'),

      toast: document.getElementById('toast'),
    };

    this.toastTimer = 0;
    this.readingShown = 0;
    this.readingDeck = null;
    this.readingPrev = -1;
    this.readingStep = -1;
    this.pickHandler = (e) => this.onPick(e);
    this.shopCat = '';

    this.bind();
    this.syncSound();
    this.updateMoney(game.coins);
    this.updateHealth();
    this.refreshHudLocation();
  }

  bind() {
    for (const box of [this.el.magnetCards, this.el.ropeCards, this.el.shopMagnets, this.el.shopRopes]) {
      box.addEventListener('click', this.pickHandler);
    }

    this.el.shopFood.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-food]');
      if (!btn) return;
      this.game.eatFood(btn.dataset.food);
    });

    this.el.shopGear.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-gear]');
      if (!btn) return;
      this.game.buyEquipment(btn.dataset.gear);
    });

    if (this.el.shopAmmo) {
      this.el.shopAmmo.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-ammo]');
        if (!btn) return;
        this.game.buyAmmo(btn.dataset.ammo);
      });
    }

    this.el.shopVessels.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-vessel]');
      if (!btn) return;
      const id = btn.dataset.vessel;
      if (this.game.ownedVessels.has(id)) this.game.selectVessel(id);
      else this.game.buyVessel(id);
    });

    if (this.el.shopSkins) {
      this.el.shopSkins.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-skin]');
        if (!btn) return;
        this.game.buyVesselSkin(btn.dataset.skin);
      });
    }

    if (this.el.gemPacks) {
      this.el.gemPacks.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-pack]');
        if (!btn) return;
        this.game.audio.ui();
        this.game.buyGems(Number(btn.dataset.pack));
      });
    }
    if (this.el.paidList) {
      this.el.paidList.addEventListener('click', (e) => {
        const buy = e.target.closest('[data-gem-buy]');
        if (buy) {
          this.game.audio.ui();
          this.game.buyGemItem(buy.dataset.gemBuy);
          return;
        }
        const use = e.target.closest('[data-gem-use]');
        if (use) {
          this.game.audio.ui();
          this.game.useGemItem(use.dataset.gemUse);
        }
      });
    }

    this.el.vesselCards.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-vessel-select]');
      if (!btn) return;
      const id = btn.dataset.vesselSelect;
      if (this.game.ownedVessels.has(id)) this.game.selectVessel(id);
      else {
        this.game.audio.fail();
        this.game.ui.toast('Это судно ещё не куплено', 1500);
        this.game.openShop();
      }
    });

    this.el.aboardBtn.addEventListener('click', () => this.game.toggleAboard());

    const stopSail = () => this.game.sail(0);
    const bindSail = (btn, dir) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.game.audio.unlock();
        this.game.sail(dir);
      });
      btn.addEventListener('pointerup', stopSail);
      btn.addEventListener('pointercancel', stopSail);
      btn.addEventListener('pointerleave', stopSail);
    };
    bindSail(this.el.sailLeft, -1);
    bindSail(this.el.sailRight, 1);

    if (this.el.diveBtn) {
      this.el.diveBtn.addEventListener('click', () => {
        this.game.audio.unlock();
        this.game.audio.ui();
        this.game.toggleDive();
      });
    }

    const stopWalk = () => this.game.walk(0);
    const bindWalk = (btn, dir) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.game.audio.unlock();
        this.game.walk(dir);
      });
      btn.addEventListener('pointerup', stopWalk);
      btn.addEventListener('pointercancel', stopWalk);
      btn.addEventListener('pointerleave', stopWalk);
    };
    bindWalk(this.el.walkLeft, -1);
    bindWalk(this.el.walkRight, 1);

    // Склад из шапки HUD и с карты: открываем вкладку склада в магазине.
    for (const btn of [this.el.hudWarehouse, this.el.mapWarehouse]) {
      if (btn) {
        btn.addEventListener('click', () => {
          this.game.audio.ui();
          this.game.openShop();
          this.shopCat = 'warehouse';
          this.refreshShop();
        });
      }
    }

    // Кошелёк из магазина: нажатие на монеты или алмазы открывает кошелёк.
    for (const btn of [this.el.shopMoneyBtn, this.el.shopGemsBtn]) {
      if (btn) {
        btn.addEventListener('click', () => {
          this.game.audio.ui();
          this.openWallet();
        });
      }
    }

    // Вынырнуть из-под воды обратно на мост.
    if (this.el.surfaceBtn) {
      this.el.surfaceBtn.addEventListener('click', () => {
        this.game.audio.unlock();
        this.game.audio.ui();
        this.game.zanzibarSurface();
      });
    }

    // Мирский замок: переход по залам, рывок замка, выход и надпись о ларце.
    if (this.el.mirRooms) {
      this.el.mirRooms.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-mir-room]');
        if (!btn || btn.disabled) return;
        this.game.audio.unlock();
        this.game.audio.ui();
        this.game.mirGoRoom(Number(btn.dataset.mirRoom));
      });
    }
    if (this.el.mirPaths) {
      this.el.mirPaths.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-mir-path]');
        if (!btn || btn.disabled) return;
        this.game.audio.unlock();
        this.game.audio.ui();
        this.game.mirSetPath(Number(btn.dataset.mirPath));
      });
    }
    if (this.el.mirCollapse) {
      this.el.mirCollapse.addEventListener('click', () => {
        this.game.audio.unlock();
        this.game.audio.ui();
        this.mirCollapsed = true;
        this.updateMir();
      });
    }
    if (this.el.mirBubble) {
      this.el.mirBubble.addEventListener('click', () => {
        this.game.audio.unlock();
        this.game.audio.ui();
        this.mirCollapsed = false;
        this.updateMir();
      });
    }
    if (this.el.mirTugBtn) {
      this.el.mirTugBtn.addEventListener('click', () => {
        this.game.audio.unlock();
        this.game.mirTug();
      });
    }
    if (this.el.mirLockTrack) {
      // Тап по шкале — тот же рывок, что и кнопка.
      this.el.mirLockTrack.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.game.audio.unlock();
        this.game.mirTug();
      });
    }
    if (this.el.mirExitBtn) {
      this.el.mirExitBtn.addEventListener('click', () => {
        this.game.audio.unlock();
        this.game.audio.ui();
        this.game.mirExit();
      });
    }
    if (this.el.mirGateExit) {
      this.el.mirGateExit.addEventListener('click', () => {
        this.game.audio.unlock();
        this.game.audio.ui();
        this.game.mirGoGates();
      });
    }
    if (this.el.mirInscriptionOk) {
      this.el.mirInscriptionOk.addEventListener('click', () => {
        this.game.audio.unlock();
        this.game.audio.ui();
        this.game.closeMirInscription();
      });
    }

    if (this.el.crossBtn) {
      this.el.crossBtn.addEventListener('click', () => this.game.crossBridge());
    }

    if (this.el.riddleBtn) {
      this.el.riddleBtn.addEventListener('click', () =>
        this.game.openRiddle(this.resultRiddleMode || 'auto')
      );
    }
    if (this.el.riddleForm) {
      this.el.riddleForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const value = this.el.riddleInput.value;
        if (this.game.solveRiddle(value)) {
          this.el.riddleHint.textContent = '';
        } else {
          this.el.riddleHint.textContent = 'Не то. Перечитай загадку и попробуй ещё раз.';
          this.el.riddleInput.classList.add('wrong');
          setTimeout(() => this.el.riddleInput.classList.remove('wrong'), 600);
          this.game.audio.fail();
          this.game.haptic('error');
        }
      });
    }
    if (this.el.riddleClose) {
      this.el.riddleClose.addEventListener('click', () => this.game.closeRiddle());
    }

    this.el.route.addEventListener('click', (e) => {
      const node = e.target.closest('.route-node');
      if (!node) return;
      this.game.selectLocation(node.dataset.id);
    });

    this.el.startBtn.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.audio.ui();
      this.game.startCast();
    });

    this.el.travelBtn.addEventListener('click', () => {
      this.game.audio.ui();
      if (this.game.state !== 'map') return;
      const sel = this.game.selectedLocation;
      if (this.game.unlocked.has(sel.id) && sel.id === this.game.locationId) {
        // Выход с карты: новая погода и свежие клады на дне.
        this.game.enterLocation();
      } else {
        this.game.mapAction();
      }
    });

    this.el.shopBtn.addEventListener('click', () => this.game.openShop());
    if (this.el.mapWallet) {
      this.el.mapWallet.addEventListener('click', () => {
        this.game.audio.ui();
        this.openWallet();
      });
    }
    if (this.el.walletClose) this.el.walletClose.addEventListener('click', () => this.closeWallet());
    if (this.el.walletBody) {
      this.el.walletBody.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-wallet-go]');
        if (!btn) return;
        this.game.audio.ui();
        this.closeWallet();
        this.game.openShop();
        this.shopCat = btn.dataset.walletGo === 'gems' ? 'gems' : '';
        this.refreshShop();
      });
    }
    if (this.el.vesselShopBtn) {
      this.el.vesselShopBtn.addEventListener('click', () => {
        this.game.audio.ui();
        this.game.openShop();
        this.shopCat = 'vessels';
        this.refreshShop();
      });
    }
    if (this.el.walletModal) {
      this.el.walletModal.addEventListener('click', (e) => {
        if (e.target === this.el.walletModal) this.closeWallet();
      });
    }
    if (this.el.resetBtn) this.el.resetBtn.addEventListener('click', () => this.openReset());
    if (this.el.resetNo) this.el.resetNo.addEventListener('click', () => this.closeReset());
    if (this.el.resetYes) this.el.resetYes.addEventListener('click', () => this.game.startOver());
    if (this.el.resetModal) {
      // Тап по затемнению закрывает окно: случайный сброс исключён.
      this.el.resetModal.addEventListener('click', (e) => {
        if (e.target === this.el.resetModal) this.closeReset();
      });
    }
    this.el.loadoutShop.addEventListener('click', () => this.game.openShop());
    if (this.el.shopTabs) {
      this.el.shopTabs.addEventListener('click', (e) => {
        const tab = e.target.closest('[data-shop-tab]');
        if (!tab) return;
        this.game.audio.ui();
        this.shopCat = tab.dataset.shopTab || '';
        this.refreshShop();
      });
    }
    if (this.el.shopSwitch) {
      this.el.shopSwitch.addEventListener('click', () => {
        this.game.audio.ui();
        const order = ['', 'warehouse', 'museum'];
        const next = order[(order.indexOf(this.shopCat) + 1) % order.length];
        this.shopCat = next;
        this.refreshShop();
      });
    }
    if (this.el.shopMenu) {
      this.el.shopMenu.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-shop-cat]');
        if (!btn) return;
        this.game.audio.ui();
        this.shopCat = btn.dataset.shopCat;
        this.refreshShop();
      });
    }
    if (this.el.shopSections) {
      this.el.shopSections.addEventListener('click', () => {
        this.game.audio.ui();
        this.shopCat = '';
        this.refreshShop();
      });
    }
    this.el.shopBack.addEventListener('click', () => {
      this.game.audio.ui();
      if (this.shopCat) {
        this.shopCat = '';
        this.refreshShop();
      } else {
        this.game.closeShop();
      }
    });
    if (this.el.sellAllBtn) {
      this.el.sellAllBtn.addEventListener('click', () => {
        this.game.audio.ui();
        this.game.sellWarehouse();
        this.refreshShop();
      });
    }
    if (this.el.shopWarehouse) {
      this.el.shopWarehouse.addEventListener('click', (e) => {
        const sell = e.target.closest('[data-wh-sell]');
        if (sell) {
          this.game.audio.ui();
          this.game.sellWarehouseItem(sell.dataset.whSell);
          this.refreshShop();
          return;
        }
        const donate = e.target.closest('[data-wh-museum]');
        if (donate) {
          this.game.audio.ui();
          this.game.donateToMuseum(donate.dataset.whMuseum);
        }
      });
    }
    const onUpgrade = (e) => {
      const btn = e.target.closest('[data-upgrade-id]');
      if (!btn) return;
      this.game.audio.ui();
      this.game.upgradeGear(btn.dataset.upgradeKind, btn.dataset.upgradeId);
    };
    if (this.el.shopUpgradeMagnets) this.el.shopUpgradeMagnets.addEventListener('click', onUpgrade);
    if (this.el.shopUpgradeRopes) this.el.shopUpgradeRopes.addEventListener('click', onUpgrade);
    this.el.shopDone.addEventListener('click', () => this.game.closeShop());
    this.el.loadoutBack.addEventListener('click', () => {
      this.game.audio.ui();
      this.game.toMap();
    });

    this.el.againBtn.addEventListener('click', () => {
      this.game.audio.ui();
      this.game.retryCast();
    });
    this.el.mapBtn.addEventListener('click', () => {
      this.game.audio.ui();
      this.game.toMap();
    });
    if (this.el.exitMapBtn) {
      this.el.exitMapBtn.addEventListener('click', () => {
        this.game.audio.ui();
        this.game.toMap();
      });
    }

    this.el.pullBtn.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.pullRope();
    });

    if (this.el.coolBtn) {
      this.el.coolBtn.addEventListener('click', () => {
        this.game.audio.unlock();
        this.game.coolDown();
      });
    }

    if (this.el.chestClose) {
      this.el.chestClose.addEventListener('click', () => this.game.closeChest());
    }
    if (this.el.chestForm) {
      this.el.chestForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const value = this.el.chestInput.value;
        if (this.game.solveChest(value)) {
          this.el.chestHint.textContent = '';
          this.el.chestInput.classList.remove('wrong');
        } else {
          this.el.chestHint.textContent = 'Не то слово. Купи подсказку или прислушайся к жаре.';
          this.el.chestInput.classList.add('wrong');
          setTimeout(() => this.el.chestInput.classList.remove('wrong'), 600);
          this.game.audio.fail();
          this.game.haptic('error');
        }
      });
    }
    if (this.el.chestHints) {
      this.el.chestHints.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-hint]');
        if (!btn) return;
        this.game.audio.ui();
        this.game.buyChestHint(Number(btn.dataset.hint));
      });
    }

    if (this.el.pqYes) {
      this.el.pqYes.addEventListener('click', () => this.game.answerPirate(true));
    }
    if (this.el.pqNo) {
      this.el.pqNo.addEventListener('click', () => this.game.answerPirate(false));
    }

    this.el.gearBtn.addEventListener('click', () => this.game.openLoadoutFromHud());
    if (this.el.hudShop) {
      this.el.hudShop.addEventListener('click', () => {
        this.game.audio.ui();
        this.game.openShopFromHud();
      });
    }
    this.el.soundBtn.addEventListener('click', () => {
      this.game.audio.unlock();
      this.game.audio.setMuted(!this.game.audio.muted);
      this.syncSound();
    });

    // Задание раскрывается по тапу: что вытащить, зачем и чем.
    if (this.el.quest) {
      this.el.quest.addEventListener('click', (e) => {
        const task = e.target.closest('.quest-task');
        if (task) task.classList.toggle('open');
      });
    }
  }

  onPick(e) {
    const card = e.target.closest('.card');
    if (!card) return;
    const { kind, id } = card.dataset;
    const owned =
      kind === 'magnet' ? this.game.ownedMagnets.has(id) : this.game.ownedRopes.has(id);

    if (this.game.state === 'shop') {
      this.game.buyGear(kind, id);
      return;
    }
    if (!owned) {
      this.game.audio.ui();
      this.game.toast('Сначала купите снасть в магазине', 1500);
      this.game.openShop();
      return;
    }
    this.game.equip(kind, id);
    this.game.audio.ui();
    this.refreshLoadout();
  }

  syncSound() {
    const muted = this.game.audio.muted;
    this.el.soundBtn.classList.toggle('muted', muted);
    const wave = document.getElementById('sound-wave');
    if (wave) wave.style.display = muted ? 'none' : '';
  }

  // --- деньги и HUD -------------------------------------------------------

  updateMoney(coins) {
    const text = fmtCoins(coins);
    this.el.hudMoney.textContent = text;
    this.el.mapMoney.textContent = text;
    this.el.shopMoney.textContent = text;
    this.el.money.textContent = text;
    this.updateWarehouseTotals();
    this.updateGems();
  }

  /** Сумма на складе в шапке HUD, на карте и в снаряжении. */
  updateWarehouseTotals() {
    const { total } = this.game.warehouseTotals();
    const text = fmtCoins(total);
    if (this.el.hudWarehouseTotal) this.el.hudWarehouseTotal.textContent = text;
    if (this.el.mapWarehouseTotal) this.el.mapWarehouseTotal.textContent = text;
    if (this.el.lWarehouse) this.el.lWarehouse.textContent = text;
  }

  // --- кошелёк ------------------------------------------------------------

  openWallet() {
    this.refreshWallet();
    this.el.walletModal.classList.remove('hidden');
  }

  closeWallet() {
    this.el.walletModal.classList.add('hidden');
  }

  /** Что уже куплено: снасть, одежда, транспорт, алмазные товары. */
  refreshWallet() {
    const game = this.game;
    const lit = (arr) => arr.filter(Boolean);
    const block = (title, items) => `<div class="wallet-section">
      <h3>${title}</h3>
      ${items.length ? `<ul>${items.join('')}</ul>` : '<p class="wallet-empty">Пока ничего</p>'}
    </div>`;

    const magnets = lit(MAGNETS.filter((m) => game.ownedMagnets.has(m.id)).map((m) => `<li>${m.name}</li>`));
    const ropes = lit(ROPES.filter((r) => game.ownedRopes.has(r.id)).map((r) => `<li>${r.name}</li>`));
    const gear = lit(GEAR_ITEMS.filter((g) => game.ownedGear.has(g.id)).map((g) => `<li>${g.name}</li>`));
    const vessels = lit(
      VESSELS.filter((v) => game.ownedVessels.has(v.id)).map(
        (v) => `<li>${v.name}${game.vesselId === v.id ? ' <em>· выбрано</em>' : ''}</li>`
      )
    );
    const paid = lit(
      GEM_ITEMS.filter((it) => (it.permanent && game.hasGemItem(it.id)) || (it.charge && game.gemCharge(it.id) > 0)).map(
        (it) =>
          `<li>${it.icon || '💎'} ${it.name}${
            it.charge ? ` <em>· ${game.gemCharge(it.id)} шт.</em>` : ' <em>· куплено</em>'
          }</li>`
      )
    );

    this.el.walletBody.innerHTML = `
      <div class="wallet-balance">
        <button class="wallet-bal-item" type="button" data-wallet-go="shop"><span class="coin"></span><b>${fmtCoins(game.coins)}</b><i>монеты · в магазин</i></button>
        <button class="wallet-bal-item gems" type="button" data-wallet-go="gems"><span>💎</span><b>${game.gemBalance}</b><i>алмазы · купить</i></button>
      </div>
      <p class="wallet-locs">Открыто локаций: <b>${game.unlocked.size} из ${LOCATIONS.length}</b></p>
      ${block('Магниты', magnets)}
      ${block('Верёвки', ropes)}
      ${block('Снаряжение', gear)}
      ${block('Транспорт', vessels)}
      ${block('Алмазные покупки', paid)}
    `;
  }

  /** Баланс алмазов в карте и магазине. */
  updateGems() {
    const gems = String(this.game.gemBalance);
    if (this.el.mapGems) this.el.mapGems.textContent = gems;
    if (this.el.shopGems) this.el.shopGems.textContent = gems;
  }

  refreshHudLocation() {
    const loc = this.game.location;
    this.el.hudLocation.innerHTML = `${locIcon(loc.id)}<span>${loc.short}</span>`;
  }

  updateHudGear() {
    const m = this.game.player.magnet;
    const r = this.game.player.rope;
    if (!m || !r) return;
    this.el.hudGear.innerHTML = `<b>${m.name}</b><span class="sep">·</span>${r.name}`;
  }

  /** Здоровье: чип в HUD, полоса в лоадауте и магазине. */
  updateHealth() {
    const game = this.game;
    const max = game.maxHealth;
    const hp = Math.max(0, Math.min(max, game.health));
    const pct = max > 0 ? Math.round((hp / max) * 100) : 0;
    const color = pct > 60 ? '#5fd97b' : pct > 30 ? '#ffb545' : '#ff5b48';

    this.el.hudHp.textContent = String(Math.round(hp));
    this.el.hudHpFill.style.width = `${pct}%`;
    this.el.hudHpFill.style.background = color;
    this.el.hudHp.parentElement.classList.toggle('low', pct <= 30);
    // На нуле сердечко мигает до первой еды.
    this.el.hudHp.parentElement.classList.toggle('zero', hp <= 0);

    if (this.el.shopHp) this.el.shopHp.textContent = `${Math.round(hp)} / ${max}`;
    if (this.el.shopHpFill) {
      this.el.shopHpFill.style.width = `${pct}%`;
      this.el.shopHpFill.style.background = color;
    }
    if (this.el.loadHp) this.el.loadHp.textContent = `${Math.round(hp)} / ${max}`;
    if (this.el.loadHpFill) {
      this.el.loadHpFill.style.width = `${pct}%`;
      this.el.loadHpFill.style.background = color;
    }
  }

  // --- карта --------------------------------------------------------------

  showMap() {
    this.hideScreens();
    this.el.map.classList.remove('hidden');
    this.el.hud.classList.add('hidden');
    this.el.weightPanel.classList.add('hidden');
    this.el.pullWrap.classList.add('hidden');
    this.el.aimHint.classList.add('gone');
    this.refreshMap();
  }

  refreshMap() {
    const game = this.game;
    const stats = locationQuestStats(game);

    this.el.route.innerHTML = LOCATIONS.map((loc, i) => {
      const unlocked = game.unlocked.has(loc.id);
      const selected = loc.id === game.selectedId;
      const here = loc.id === game.locationId;
      const stat = game.locationStats[loc.id];
      const meta = !unlocked
        ? loc.requiresBoat && !game.boat && !game.hasGemItem('all_locations') && !game.god
          ? 'нужна лодка'
          : currencyOf(loc.id) === 'stars'
            ? `${priceOf(loc.id)} ⭐ Telegram Stars`
            : priceOf(loc.id) > 0
              ? `${fmtCoins(priceOf(loc.id))} монет`
              : 'бесплатно'
        : here
          ? 'вы здесь'
          : stat && stat.best > 0
            ? `лучший улов ${fmtKg(stat.best)} кг`
            : 'открыто';

      return `<button class="route-node ${selected ? 'selected' : ''} ${
        unlocked ? 'open' : 'locked'
      }" type="button" data-id="${loc.id}">
        <span class="node-dot">${locIcon(loc.id)}</span>
        <span class="node-body">
          <span class="node-name">${loc.name}${
            stats[loc.id]
              ? ` <span class="node-quest-count ${stats[loc.id].done === stats[loc.id].total ? 'complete' : ''}">${stats[loc.id].done} из ${stats[loc.id].total}</span>`
              : ''
          }</span>
          <span class="node-meta">${meta}</span>
        </span>
        <span class="node-index">${String(i + 1).padStart(2, '0')}</span>
      </button>`;
    }).join('');

    const sel = game.selectedLocation;
    const unlocked = game.unlocked.has(sel.id);
    const stat = game.locationStats[sel.id];
    const here = sel.id === game.locationId;

    this.el.mapProgress.textContent = `Открыто ${game.unlocked.size} из ${LOCATIONS.length}`;
    this.el.mapBoat.textContent = game.boat ? 'Лодка в ангаре' : 'Лодки ещё нет';

    this.el.mapDetail.innerHTML = `
      <div class="detail-head">
        <span class="detail-badge">${locIcon(sel.id)}</span>
        <div>
          <h3>${sel.name}</h3>
          <p class="detail-tagline">${sel.tagline}</p>
        </div>
      </div>
      <p class="detail-desc">${sel.desc}</p>
      <div class="detail-stats">
        <div><span class="dim">Лучший улов</span><b>${stat && stat.best > 0 ? `${fmtKg(stat.best)} кг` : '—'}</b></div>
        <div><span class="dim">Забросов</span><b>${stat ? stat.casts : 0}</b></div>
        <div><span class="dim">Статус</span><b>${here ? 'вы здесь' : unlocked ? 'открыто' : 'закрыто'}</b></div>
      </div>
      ${mapQuestsHTML(sel.id)}`;

    let label = 'В ПУТЬ';
    let cls = 'primary-btn';
    if (!unlocked) {
      if (sel.requiresBoat && !game.boat && !game.hasGemItem('all_locations') && !game.god) {
        label = 'НУЖНА ЛОДКА';
        cls = 'primary-btn warn-btn';
      } else {
        label =
          currencyOf(sel.id) === 'stars'
            ? `ОТКРЫТЬ · ${priceOf(sel.id)} ⭐`
            : `ОТКРЫТЬ · ${fmtCoins(priceOf(sel.id))}`;
        cls = 'primary-btn unlock-btn';
      }
    } else if (here) {
      label = 'К СНАРЯЖЕНИЮ';
    }
    this.el.travelBtn.textContent = label;
    this.el.travelBtn.className = cls;

    this.updateMoney(game.coins);
  }

  // --- магазин ------------------------------------------------------------

  showShop() {
    this.hideScreens();
    this.shopCat = '';
    this.el.shop.classList.remove('hidden');
    this.el.hud.classList.add('hidden');
    this.el.weightPanel.classList.add('hidden');
    this.el.pullWrap.classList.add('hidden');
    this.el.aimHint.classList.add('gone');
    this.refreshShop();
  }

  refreshShop() {
    const game = this.game;
    const cat = this.shopCat || '';
    const titles = {
      magnets: 'Магниты',
      ropes: 'Верёвки',
      food: 'Еда',
      gear: 'Снаряжение',
      vessels: 'Транспорт',
      skins: 'Скины',
      warehouse: 'Склад',
      museum: 'Музей',
      gems: 'Алмазы',
      paid: 'Платный скарб',
    };
    const wh = cat === 'warehouse';
    const mu = cat === 'museum';
    const openSection = Boolean(cat) && !wh && !mu;
    if (this.el.shopMenu) this.el.shopMenu.classList.toggle('hidden', Boolean(cat));
    if (this.el.shopCategory) this.el.shopCategory.classList.toggle('hidden', !openSection);
    if (this.el.shopWarehousePage) this.el.shopWarehousePage.classList.toggle('hidden', !wh);
    if (this.el.shopMuseumPage) this.el.shopMuseumPage.classList.toggle('hidden', !mu);
    if (this.el.shopHealth) this.el.shopHealth.classList.toggle('hidden', wh || mu);
    if (this.el.shopTabs) {
      const active = wh ? 'warehouse' : mu ? 'museum' : 'shop';
      for (const tab of this.el.shopTabs.querySelectorAll('[data-shop-tab]')) {
        tab.classList.toggle('active', tab.dataset.shopTab === active);
      }
    }
    if (this.el.shopSwitch) this.el.shopSwitch.textContent = '→';
    if (this.el.shopCatTitle) this.el.shopCatTitle.textContent = titles[cat] || '';
    if (this.el.shop) {
      for (const group of this.el.shop.querySelectorAll('[data-shop-group]')) {
        group.classList.toggle('hidden', group.dataset.shopGroup !== cat);
      }
    }

    this.el.shopMagnets.innerHTML = MAGNETS.map((m) => {
      const owned = game.ownedMagnets.has(m.id);
      return shopCardHTML(owned ? game.magnetFor(m.id) : m, 'magnet', {
        equipped: game.player.magnet && game.player.magnet.id === m.id,
        owned,
        affordable: game.coins >= priceOf(m.id),
        level: game.upgradeLevel(m.id),
      });
    }).join('');

    this.el.shopRopes.innerHTML = ROPES.map((r) => {
      const owned = game.ownedRopes.has(r.id);
      return shopCardHTML(owned ? game.ropeFor(r.id) : r, 'rope', {
        equipped: game.player.rope && game.player.rope.id === r.id,
        owned,
        affordable: game.coins >= priceOf(r.id),
        level: game.upgradeLevel(r.id),
      });
    }).join('');

    if (this.el.shopUpgradeMagnets) {
      this.el.shopUpgradeMagnets.innerHTML = this.upgradeRowsHTML('magnet');
    }
    if (this.el.shopUpgradeRopes) {
      this.el.shopUpgradeRopes.innerHTML = this.upgradeRowsHTML('rope');
    }

    this.el.shopVessels.innerHTML = VESSELS.map((v) => {
      const owned = game.ownedVessels.has(v.id);
      const current = game.vesselId === v.id;
      const affordable = game.coins >= priceOf(v.id);
      return `<div class="vessel-card ${owned ? 'owned' : affordable ? 'buyable' : 'poor'} ${
        current ? 'current' : ''
      }">
        ${vesselIcon(v)}
        <div class="vessel-text">
          <b>${v.name}</b>
          <span class="dim">+${Math.round(v.rangeBonus * 100)}% к дальности · ${v.tag}</span>
          <span class="vessel-desc">${v.desc}</span>
        </div>
        <button class="vessel-buy" data-vessel="${v.id}" type="button" ${
          current ? 'disabled' : ''
        }>${current ? 'ВЫБРАНО' : owned ? 'ВЫБРАТЬ' : coinHTML(priceOf(v.id))}</button>
      </div>`;
    }).join('');

    if (this.el.shopSkins) {
      this.el.shopSkins.innerHTML = VESSEL_SKINS.map((s) => {
        const owned = game.ownedSkins.has(s.id);
        const current = game.skinId === s.id;
        const affordable = game.coins >= priceOf(s.id);
        const vessel = vesselDef(s.vesselId);
        const vesselOwned = game.ownedVessels.has(s.vesselId);
        return `<div class="vessel-card vessel-skin-card ${owned ? 'owned' : affordable ? 'buyable' : 'poor'} ${
          current ? 'current' : ''
        }">
          ${vesselSkinIcon(s.id)}
          <div class="vessel-text">
            <b>${s.name}</b>
            <span class="dim">${s.tag} · только вид</span>
            <span class="vessel-desc">${s.desc}</span>
            ${vesselOwned ? '' : `<span class="vessel-desc">Сначала купи «${vessel ? vessel.name : 'судно'}» в разделе «Транспорт».</span>`}
          </div>
          <button class="vessel-buy" data-skin="${s.id}" type="button" ${
            current ? 'disabled' : ''
          }>${current ? 'ВЫБРАНО' : owned ? 'ВЫБРАТЬ' : coinHTML(priceOf(s.id))}</button>
        </div>`;
      }).join('');
    }

    // Еда: эффект скрыт, пока игрок не купил её хотя бы раз. Вид карточки тоже
    // нейтральный — иначе цвет выдаёт вредную еду.
    this.el.shopFood.innerHTML = FOOD.map((f) => {
      const known = game.foodKnown(f.id);
      const affordable = game.coins >= priceOf(f.id);
      const cls = known ? (f.good ? 'good' : 'junk') : 'unknown';
      return `<div class="food-card ${cls}">
        <div class="food-head">
          <b>${f.name}</b>
          <span class="food-hp">${known ? `${f.health > 0 ? '+' : ''}${f.health} HP` : '? ? ?'}</span>
        </div>
        <span class="food-tag">${known ? f.tag : 'Эффект неизвестен'}</span>
        <button class="food-buy ${affordable ? '' : 'poor'}" data-food="${f.id}" type="button">
          ${coinHTML(priceOf(f.id))}
        </button>
      </div>`;
    }).join('');

    this.el.shopGear.innerHTML = GEAR_ITEMS.map((g) => {
      const owned = game.ownedGear.has(g.id);
      return `<div class="gear-card ${owned ? 'owned' : ''}">
        ${gearIcon(g.icon)}
        <div class="gear-text">
          <b>${g.name}</b>
          <span class="gear-effect">${g.effect}</span>
          <span class="gear-desc">${g.desc}</span>
        </div>
        <button class="gear-buy" data-gear="${g.id}" type="button" ${owned ? 'disabled' : ''}>
          ${owned ? 'ЕСТЬ' : coinHTML(priceOf(g.id))}
        </button>
      </div>`;
    }).join('');

    if (this.el.shopAmmo) {
      const inf = game.infiniteAmmo;
      this.el.shopAmmo.innerHTML = AMMO_ITEMS.map((a) => {
        const price = priceOf(a.id);
        const affordable = game.coins >= price;
        return `<div class="gear-card ${inf ? 'owned' : ''}">
          ${gearIcon('ammo')}
          <div class="gear-text">
            <b>${a.name} · ${a.pack} шт</b>
            <span class="gear-effect">${inf ? 'Бесконечные патроны куплены' : `В запасе: ${game.harpoonAmmo} шт`}</span>
            <span class="gear-desc">${a.desc}</span>
          </div>
          <button class="gear-buy ${affordable ? '' : 'poor'}" data-ammo="${a.id}" type="button" ${inf ? 'disabled' : ''}>
            ${inf ? '∞' : coinHTML(price)}
          </button>
        </div>`;
      }).join('');
    }

    this.el.shopHint.textContent = game.boat
      ? 'Флот в ангаре. Судно выбирается в снаряжении, там же можно сесть за вёсла.'
      : 'Снасть надевается сразу, еда съедается сразу. Эффект еды открывается после первой покупки.';

    this.refreshPaid();
    this.refreshWarehouse();
    this.refreshMuseum();
    this.updateMoney(game.coins);
    this.updateHealth();
  }

  /** Строки улучшений для купленных магнитов или верёвок. */
  upgradeRowsHTML(kind) {
    const game = this.game;
    const isMagnet = kind === 'magnet';
    const list = isMagnet ? MAGNETS : ROPES;
    const owned = isMagnet ? game.ownedMagnets : game.ownedRopes;
    const rows = list
      .filter((def) => owned.has(def.id))
      .map((def) => {
        const lvl = game.upgradeLevel(def.id);
        const max = GEAR_UPGRADE.maxLevel;
        const now = isMagnet ? game.magnetFor(def.id) : game.ropeFor(def.id);
        const curText = isMagnet
          ? `сила ${now.pullForce} кг · радиус ${now.radius.toFixed(2)} м`
          : `прочность ${now.durability} кг · сматывание ${now.pullSpeed.toFixed(2)}×`;
        let nextText = '';
        if (lvl < max) {
          if (isMagnet) {
            const nextForce = Math.round(def.pullForce * (1 + GEAR_UPGRADE.magnetForce * lvl));
            const nextRadius = Math.round(def.radius * (1 + GEAR_UPGRADE.magnetRadius * lvl) * 100) / 100;
            nextText = ` → сила ${nextForce} кг · радиус ${nextRadius.toFixed(2)} м`;
          } else {
            const nextDur = Math.round(def.durability * (1 + GEAR_UPGRADE.ropeDurability * lvl));
            const nextSpeed = Math.round(def.pullSpeed * (1 + GEAR_UPGRADE.ropeSpeed * lvl) * 100) / 100;
            nextText = ` → прочность ${nextDur} кг · сматывание ${nextSpeed.toFixed(2)}×`;
          }
        }
        const cost = game.upgradeCost(def.id);
        const afford = game.coins >= cost;
        const btn =
          lvl >= max
            ? '<button class="upgrade-btn" type="button" disabled>МАКС</button>'
            : `<button class="upgrade-btn ${afford ? '' : 'poor'}" data-upgrade-kind="${kind}" data-upgrade-id="${def.id}" type="button">УЛУЧШИТЬ · ${coinHTML(cost)}</button>`;
        return `<div class="upgrade-row">
          <span class="upgrade-info"><b>${def.name} · ур. ${lvl}${lvl >= max ? ' · МАКС' : ''}</b><i>${curText}${nextText}</i></span>
          ${btn}
        </div>`;
      });
    return rows.length ? rows.join('') : '<p class="wallet-empty">Купи снасть, чтобы её улучшать.</p>';
  }

  /** Раздел «Склад»: находки, цена за штуку, сумма и «Продать всё». */
  refreshWarehouse() {
    const game = this.game;
    const mult = game.dayPriceMultiplier();
    if (this.el.shopWarehouseRate) {
      this.el.shopWarehouseRate.textContent = `цены дня ×${mult.toFixed(2).replace('.', ',')}`;
    }
    const rows = [];
    let total = 0;
    let count = 0;
    for (const [id, n] of game.warehouse) {
      const def = findDef(id);
      if (def.id !== id || !(n > 0)) continue;
      const unit = game.warehouseUnitPrice(def);
      const sum = unit * n;
      total += sum;
      count += n;
      rows.push({ def, n, unit, sum });
    }
    rows.sort((a, b) => b.sum - a.sum);

    if (this.el.shopWarehouse) {
      if (!rows.length) {
        this.el.shopWarehouse.innerHTML =
          '<p class="wallet-empty">Склад пуст. Подними находки — они попадут сюда.</p>';
      } else {
        this.el.shopWarehouse.innerHTML = rows
          .map(({ def, n, unit, sum }) => {
            const set = museumSetOf(def.id);
            const inMuseum = game.museum.has(def.id);
            const badge = set
              ? `<em class="wh-tag rare">Редкое · ${inMuseum ? 'в музее' : 'для музея'}</em>`
              : '<em class="wh-tag common">Обычное</em>';
            const museumBtn = set
              ? `<button class="wh-btn museum" data-wh-museum="${def.id}" type="button" ${
                  inMuseum ? 'disabled' : ''
                }>${inMuseum ? 'ЕСТЬ В МУЗЕЕ' : 'В МУЗЕЙ'}</button>`
              : '<button class="wh-btn museum" type="button" disabled>В МУЗЕЙ</button>';
            return `<div class="warehouse-row ${set ? 'rare' : ''} ${inMuseum ? 'collected' : ''}">
              <span class="warehouse-swatch" style="background:${def.color}">${def.name
                .slice(0, 1)
                .toUpperCase()}</span>
              <span class="warehouse-name"><b class="wh-title">${def.name}</b>${badge}<i>${n} шт · ${coinHTML(unit)} за шт</i>
                <span class="wh-actions">
                  <button class="wh-btn sell" data-wh-sell="${def.id}" type="button">ПРОДАТЬ · ${coinHTML(sum)}</button>
                  ${museumBtn}
                </span>
              </span>
            </div>`;
          })
          .join('');
      }
    }
    if (this.el.shopWarehouseTotal) this.el.shopWarehouseTotal.textContent = fmtCoins(total);
    if (this.el.sellAllBtn) {
      this.el.sellAllBtn.disabled = count === 0;
      this.el.sellAllBtn.textContent = count ? `ПРОДАТЬ ВСЁ · ${count} шт` : 'ПРОДАТЬ ВСЁ';
    }
  }

  /** Раздел «Музей»: коллекции, прогресс и рейтинг коллекционеров. */
  refreshMuseum() {
    const game = this.game;
    const totals = game.museumTotals();
    if (this.el.shopMuseumStats) {
      this.el.shopMuseumStats.textContent = `коллекций ${totals.full} из ${totals.totalSets} · стоимость ${fmtCoins(totals.value)}`;
    }
    if (this.el.shopMuseumSets) {
      this.el.shopMuseumSets.innerHTML = MUSEUM_SETS.map((set) => {
        const done = set.items.filter((id) => game.museum.has(id)).length;
        const complete = done === set.items.length;
        const items = set.items
          .map((id) => {
            const def = findDef(id);
            const got = game.museum.has(id);
            const where = game.warehouse.get(id) > 0 ? ' · есть на складе' : '';
            return `<span class="museum-item ${got ? 'got' : ''}">${got ? '✓ ' : ''}${def.name}${
              got ? '' : where
            }</span>`;
          })
          .join('');
        return `<div class="museum-set ${complete ? 'complete' : ''}">
          <div class="museum-set-head"><b>${set.icon} ${set.name}</b><span>${done} / ${set.items.length}${
            complete ? ' · СОБРАНА' : ''
          }</span></div>
          <div class="museum-items">${items}</div>
        </div>`;
      }).join('');
    }
    if (this.el.shopMuseumBoard) {
      this.el.shopMuseumBoard.innerHTML = game
        .museumLeaderboard()
        .map(
          (row) => `<div class="museum-board-row ${row.me ? 'me' : ''}">
            <span class="mb-place">${row.place}</span>
            <span class="mb-name">${row.me ? escapeHtml(row.name) : '••••••'}</span>
            <span class="mb-full">${row.full}</span>
            <span class="mb-value">${coinHTML(row.value)}</span>
          </div>`
        )
        .join('');
    }
  }

  /** Алмазы, пакеты Stars и товары «Платного скарба». */
  refreshPaid() {
    const game = this.game;
    this.updateGems();
    if (this.el.godBanner) this.el.godBanner.classList.toggle('hidden', !game.god);
    if (this.el.gemPacks) {
      this.el.gemPacks.innerHTML = GEM_PACKS.map(
        (n) => `<button class="gem-pack" data-pack="${n}" type="button"><b>${n} 💎</b><span>${n} ⭐</span></button>`
      ).join('');
    }
    if (this.el.paidList) {
      this.el.paidList.innerHTML = GEM_ITEMS.map((it) => {
        const owned = it.permanent && game.hasGemItem(it.id);
        const charges = it.charge ? game.gemCharge(it.id) : 0;
        const afford = game.god || game.gemBalance >= it.price;
        let action = '';
        if (owned) {
          action = '<button class="paid-buy owned" type="button" disabled>ЕСТЬ</button>';
        } else if (it.charge) {
          action = `<div class="paid-actions">
            <button class="paid-buy ${afford ? '' : 'poor'}" data-gem-buy="${it.id}" type="button">КУПИТЬ · ${it.price} 💎</button>
            ${
              charges > 0
                ? `<button class="paid-use" data-gem-use="${it.id}" type="button">ИСПОЛЬЗОВАТЬ · ${charges} шт.</button>`
                : ''
            }
          </div>`;
        } else {
          action = `<button class="paid-buy ${afford ? '' : 'poor'}" data-gem-buy="${it.id}" type="button">${it.price} 💎</button>`;
        }
        return `<div class="paid-card ${owned ? 'owned' : ''} ${afford || owned ? '' : 'poor'}">
          <span class="paid-icon">${it.icon}</span>
          <div class="paid-text">
            <b>${it.name}</b>
            <span class="paid-effect">${it.effect}</span>
            <span class="paid-desc">${it.desc}</span>
          </div>
          ${action}
        </div>`;
      }).join('');
    }
  }

  // --- карта с загадкой ---------------------------------------------------

  showRiddle(mode = 'map') {
    this.hideScreens();
    this.el.toast.classList.remove('show');
    clearTimeout(this.toastTimer);
    this.el.riddle.classList.remove('hidden');
    this.el.hud.classList.add('hidden');
    this.el.weightPanel.classList.add('hidden');
    this.el.pullWrap.classList.add('hidden');
    this.el.aimHint.classList.add('gone');
    this.refreshRiddle(mode);
  }

  refreshRiddle(mode) {
    const game = this.game;
    const mask = mode === 'mask' || (!mode && game.riddleMode === 'mask');
    const fins = !mask && (mode === 'fins' || (!mode && game.riddleMode === 'fins'));
    const rebus =
      !mask && !fins && (mode === 'rebus' || (!mode && game.riddleMode === 'rebus'));
    const egypt =
      !mask && !fins && !rebus && (mode === 'egypt' || (!mode && game.riddleMode === 'egypt'));
    const yakor =
      !mask &&
      !fins &&
      !rebus &&
      !egypt &&
      (mode === 'yakor' || (!mode && game.riddleMode === 'yakor'));
    const solved = mask
      ? game.millQuest.maskRiddle
      : fins
        ? game.minskQuest.finsRiddle
        : rebus
          ? game.tsnyanskQuest.rebus
          : egypt
            ? game.egyptQuest.rebus
            : yakor
              ? game.swampQuest.rebus
              : game.quest.mapSolved;

    if (this.el.riddleMap)
      this.el.riddleMap.classList.toggle('hidden', mask || fins || rebus || egypt || yakor);
    if (this.el.riddleMask) this.el.riddleMask.classList.toggle('hidden', !mask);
    if (this.el.riddleFins) this.el.riddleFins.classList.toggle('hidden', !fins);
    if (this.el.riddleRebus) this.el.riddleRebus.classList.toggle('hidden', !rebus);
    if (this.el.riddleYakor) this.el.riddleYakor.classList.toggle('hidden', !yakor);
    if (this.el.riddleEgypt) this.el.riddleEgypt.classList.toggle('hidden', !egypt);
    if (this.el.riddleOverline) {
      this.el.riddleOverline.textContent = mask
        ? 'Глиняная табличка'
        : fins
          ? 'Табличка из водопада'
          : rebus
            ? 'Железная табличка'
            : yakor
              ? 'Табличка с ольхи'
              : egypt
                ? 'Табличка с пирамиды'
                : 'Железная амфора';
    }
    if (this.el.riddleTitle) {
      this.el.riddleTitle.textContent = mask
        ? 'ЗАГАДКА МЕЛЬНИКА'
        : fins
          ? 'ЗАГАДКА У ВОДОПАДА'
          : rebus
            ? 'РЕБУС СО ЗНАКА'
            : yakor
              ? 'РЕБУС С БОЛОТА'
              : egypt
                ? 'РЕБУС С ПИРАМИДЫ'
                : 'КАРТА С ЗАГАДКОЙ';
    }

    if (this.el.riddleSolved) {
      this.el.riddleSolved.innerHTML = mask
        ? '<b>МАСКА</b><p>Маска мельника ждёт на дне под сомом. Нырни магнитом и прогони рыбу.</p>'
        : fins
          ? '<b>ЛАСТЫ</b><p>Ласты пригодятся для поиска клада на Мальдивах. Без них сундук пиратов не найти.</p>'
          : rebus
            ? '<b>КЛЮЧ</b><p>Латунный ключ лежит на дне Цнянки, у северного берега. А на Мальдивах сокровища ищут магнитом и нырянием.</p>'
            : yakor
              ? '<b>ЯКОРЬ</b><p>ЯК без «к» + КОРА без «ра» + Р + Ь = ЯКОРЬ. На обороте процарапано: «Якорь на Мальдивах возле мангровых зарослей».</p>'
              : egypt
                ? '<b>НОЖ</b><p>Это меч-кладенец. Он торчит из камня на дне: нужен магнит N52 и стальной трос. Вытащи меч, найди мумию Тутмоса и разбей её.</p>'
                : '<b>МАЛЬДИВЫ</b><p>Отправляйся на Мальдивы, чтобы достать сокровища пиратов.</p>';
      this.el.riddleSolved.classList.toggle('hidden', !solved);
    }
    if (this.el.riddleForm) this.el.riddleForm.classList.toggle('hidden', solved);
    if (this.el.riddleHint) this.el.riddleHint.textContent = '';
    if (this.el.riddleFoot) {
      this.el.riddleFoot.textContent = mask
        ? solved
          ? 'Загадка разгадана — маска ждёт на дне, под сомом.'
          : 'Буквы М и А, скамейка без средней ножки и молоточек — четыре подсказки.'
        : fins
          ? solved
            ? 'Загадка разгадана — ласты пригодятся на Мальдивах.'
            : 'Лампочка с «ЛА», стакан и буква «Ы» — три подсказки.'
          : rebus
            ? solved
              ? 'Ребус разгадан — ключ ждёт на дне водохранилища.'
              : 'Зачёркнутая «В» и чашка — две подсказки. Что останется от слова?'
            : yakor
              ? solved
                ? 'Ребус разгадан — якорь ждёт на Мальдивах, возле мангровых зарослей.'
                : 'Як без последней буквы, кора без «ра», плюс Р и Ь. Что получится?'
              : egypt
                ? solved
                  ? 'Ребус разгадан — меч блеснул в камне на дне.'
                  : 'У фараона был жезл, у воина — это. Око Гора — вторая часть.'
                : 'Четыре рисунка — четыре части слова. Сложи его и прочитай край.';
    }
    if (this.el.riddleInput) {
      this.el.riddleInput.classList.remove('wrong');
      this.el.riddleInput.placeholder = 'впиши отгадку';
      if (!solved) this.el.riddleInput.value = '';
    }
  }

  // --- снаряжение ---------------------------------------------------------

  showLoadout() {
    this.hideScreens();
    this.el.loadout.classList.remove('hidden');
    this.el.hud.classList.add('hidden');
    this.el.weightPanel.classList.add('hidden');
    this.el.pullWrap.classList.add('hidden');
    this.el.aimHint.classList.add('gone');
    this.refreshLoadout();
  }

  refreshLoadout() {
    const game = this.game;
    const magnet = game.player.magnet;
    const rope = game.player.rope;
    const loc = game.location;
    const stat = game.locationStats[loc.id];

    this.el.magnetCards.innerHTML = MAGNETS.map((m) => {
      const owned = game.ownedMagnets.has(m.id);
      return cardHTML(owned ? game.magnetFor(m.id) : m, 'magnet', {
        equipped: magnet && magnet.id === m.id,
        owned,
      });
    }).join('');
    this.el.ropeCards.innerHTML = ROPES.map((r) => {
      const owned = game.ownedRopes.has(r.id);
      return cardHTML(owned ? game.ropeFor(r.id) : r, 'rope', {
        equipped: rope && rope.id === r.id,
        owned,
      });
    }).join('');

    this.el.locName.textContent = loc.name;
    this.el.locTagline.textContent = loc.tagline;
    this.el.locDesc.textContent = loc.desc;

    if (magnet) this.el.magnetHint.textContent = magnet.tag || '';
    if (rope) this.el.ropeHint.textContent = rope.tag || '';

    this.el.money.textContent = fmtCoins(game.coins);
    this.el.casts.textContent = String(stat ? stat.casts : 0);
    this.el.locBest.textContent = stat && stat.best > 0 ? `${fmtKg(stat.best)} кг` : '—';

    if (magnet && rope) {
      const capacity = Math.min(game.pullForce, game.ropeCapacity);
      const hpPct = Math.round((game.health / game.maxHealth) * 100);
      const tail =
        hpPct <= WORLD.lowHealth
          ? '<span class="danger">бросок слабый — поешь</span>'
          : 'силы в норме';
      this.el.combo.innerHTML = `<b>${magnet.name}</b> + <b>${rope.name}</b> · длина ${rope.length} м · до <b>${capacity} кг</b><br>Здоровье ${hpPct}% — ${tail}`;
    }

    const vessel = game.vessel;
    const bike = !vessel && game.isLake && game.bikeOwned;
    this.el.boatLine.innerHTML = vessel
      ? `<span class="boat-state on">${game.aboard ? `${vessel.name} на воде` : `${vessel.name} у берега`}</span><span class="dim">+${Math.round(
          vessel.rangeBonus * 100
        )}% к дальности${game.vesselSkin ? ` · скин: ${game.vesselSkin.name}` : ''}</span>`
      : bike
        ? `<span class="boat-state ${game.aboard ? 'on' : ''}">${
            game.aboard ? 'Велосипед на дамбе' : 'Велосипед у берега'
          }</span><span class="dim">переправа по дамбе без лодки</span>`
        : `<span class="boat-state">Без судна</span><span class="dim">Дальность обычная · транспорт в магазине</span>`;

    this.el.vesselCards.innerHTML = VESSELS.map((v) => {
      const owned = game.ownedVessels.has(v.id);
      const current = game.vesselId === v.id;
      return `<button class="vessel-chip ${current ? 'current' : ''} ${
        owned ? '' : 'locked'
      }" type="button" data-vessel-select="${v.id}">
        ${vesselIcon(v)}
        <span><b>${v.name}</b><i>${
          owned ? `+${Math.round(v.rangeBonus * 100)}%` : `купить · ${fmtCoins(priceOf(v.id))}`
        }</i></span>
      </button>`;
    }).join('');

    // На Цнянке с купленной лодкой можно ехать и на велосипеде — тогда
    // кнопка должна снимать с велосипеда, а не с лодки.
    const onBike = game.isLake && game.aboard && game.lake.riding === 'bike';
    const canBike = game.isLake && game.bikeOwned;
    this.el.aboardBtn.textContent = onBike
      ? 'СОЙТИ С ВЕЛОСИПЕДА'
      : vessel
        ? game.aboard
          ? 'ВЫЙТИ НА БЕРЕГ'
          : 'СЕСТЬ В ЛОДКУ'
        : bike
          ? game.aboard
            ? 'СОЙТИ С ВЕЛОСИПЕДА'
            : 'СЕСТЬ НА ВЕЛОСИПЕД'
          : 'СУДНА НЕТ';
    this.el.aboardBtn.disabled = !vessel && !bike && !canBike;
    this.el.aboardBtn.classList.toggle('on', game.aboard);
    if (this.el.vesselShopBtn) this.el.vesselShopBtn.classList.toggle('hidden', !!(vessel || bike));
    this.el.vesselHint.textContent = vessel
      ? game.aboard
        ? 'заброс с борта'
        : 'заброс с берега'
      : bike
        ? game.aboard
          ? 'едет по дамбе'
          : 'переправа по дамбе'
        : 'флот ещё не куплен';

    this.refreshQuest();
    this.updateWeather();

    this.updateHudGear();
    this.refreshHudLocation();
    this.updateMoney(game.coins);
    this.updateHealth();
  }

  /** Задания Амстердама и пиратский клад Мальдив. */
  refreshQuest() {
    const el = this.el.quest;
    if (!el) return;
    const game = this.game;
    const q = game.quest;

    // --- Пляж Занзибара: правила раунда на 5 минут --------------------------
    if (game.location.id === 'zanzibar') {
      const stat = game.locationStats.zanzibar || {};
      const tasks = [
        {
          done: false,
          title: 'Пережить прилив — 5 минут',
          hint: 'Вода поднимается, течение усиливается и сносит магнит в сторону',
        },
        {
          done: false,
          title: 'Отбрасывать крабов',
          hint: 'Краб грызёт верёвку у ног: успей нажать на него, иначе улов сорвётся',
        },
        {
          done: false,
          title: 'Собрать серию 3/3 ценных находок',
          hint: 'Три ценных предмета подряд без промахов — магнит раскалится на 15 секунд',
        },
        {
          done: false,
          title: 'Взрывать пиратские лодки',
          hint: 'Лодка появляется 1–2 раза за раунд: нажми на неё — из обломков высыплется лут',
        },
      ];
      const rows = questRows(tasks, game.location.id);
      el.classList.remove('hidden');
      el.className = 'quest-card open';
      el.innerHTML = `<div class="quest-head"><b>Правила · Пляж Занзибара</b><span class="quest-count">${
        stat.bestScore ? `рекорд ${fmtCoins(stat.bestScore)}` : 'новый уровень'
      }</span></div>
        <div class="quest-list">${rows}</div>
        <span class="quest-tail">Раунд идёт 5 минут. Результат — монеты за улов, отбитых крабов и взорванные пиратские лодки. Уровень пока бесплатный: платный доступ включим после проверки.</span>`;
      return;
    }

    // --- Мальдивы: корабль, сундук, жара и пиратские находки ----------------
    if (game.location.id === 'maldives') {
      const mq = game.maldivesQuest;
      const hasWinch = game.ownedGear.has('gear_winch');
      const tasks = [
        {
          done: mq.wreckTowed,
          title: 'Оттащить разбитый корабль лебёдкой',
          hint: mq.wreckTowed
            ? 'Корабль оттащен, под килем виден сундук'
            : hasWinch
              ? 'Нажми на корабль — лебёдка потянет его с рифа'
              : 'Купи лебёдку в магазине',
        },
        {
          done: mq.chestOpen,
          title: 'Открыть сундук под килем',
          hint: mq.chestOpen
            ? 'Сундук открыт: 100 000 монет получены'
            : mq.wreckTowed
              ? 'Нажми на сундук — введи кодовое слово. Подсказки покупаются'
              : 'Сначала оттащи корабль',
        },
        {
          done: mq.coralKey,
          title: 'Коралловый ключ «Чёрной Бороды»',
          hint: mq.coralKey ? 'Ключ найден' : 'В кораллах после оттаскивания корабля',
        },
        {
          done: mq.wheel,
          title: 'Штурвал корабля',
          hint: mq.wheel ? 'Штурвал снят' : 'На оттащенном корабле — нажми на корпус',
        },
        {
          done: mq.anchor,
          title: 'Якорь «Чёрной жемчужины»',
          hint: mq.anchor
            ? 'Якорь поднят'
            : !game.swampQuest.rebus
              ? 'Сначала разгадай ребус «Якорь» на Своровских болотах — он укажет на якорь'
              : game.canDive
                ? 'Мангровые корни справа: нажми «НЫРНУТЬ» и плыви под водой вправо к метке «ЯКОРЬ»'
                : 'Нужны яхта или корабль, маска и пинпойнтер — тогда ныряй у мангровых корней справа',
        },
        {
          done: mq.motor,
          title: 'Мотор от лодки',
          hint: mq.motor ? 'Мотор поднят' : 'На дне: магнит N52, стальной трос и здоровье 70%+',
        },
        {
          done: mq.barbossa,
          title: 'Сундук Барбоссы',
          hint: mq.barbossa
            ? 'Сундук Барбоссы поднят'
            : mq.piratesWon
              ? 'Пираты ушли — сундук на дне под меткой «СУНДУК БАРБОССЫ»'
              : 'Победи пиратов: ответь верно на слово, когда бутылка попадёт в лодку',
        },
        {
          done: mq.eye,
          title: 'Искусственный глаз',
          hint: mq.eye ? 'Глаз найден' : 'Окунись первый раз в жару — глаз вымоет в песок',
        },
        {
          done: mq.cutlass,
          title: 'Пиратский кортик',
          hint: mq.cutlass ? 'Кортик вытащен' : 'В рифе после оттаскивания корабля',
        },
        {
          done: mq.goblet,
          title: 'Чаша для рома',
          hint: mq.goblet ? 'Чаша в коллекции' : 'В трюме корабля — третий тап по корпусу',
        },
        {
          done: mq.corks >= 3,
          title: 'Пробки от рома',
          hint: `Собрано: ${mq.corks} из 3 — вылавливай магнитом`,
        },
        {
          done: mq.buckle,
          title: 'Пряжка от пиратского ремня',
          hint: mq.buckle ? 'Пряжка найдена' : 'В песке у берега',
        },
      ];
      const doneCount = tasks.filter((t) => t.done).length;
      const allDone = doneCount === tasks.length;
      const rows = questRows(tasks, game.location.id);

      el.classList.remove('hidden');
      el.className = `quest-card ${allDone ? 'done' : 'open'}`;
      el.innerHTML = `<div class="quest-head"><b>Задания · Мальдивы</b><span class="quest-count">${doneCount} / ${tasks.length}</span></div>
        <div class="quest-list">${rows}</div>
        ${
          mq.wreckTowed && !mq.chestOpen
            ? '<button class="quest-btn quest-chest" type="button">ОТКРЫТЬ СУНДУК С КОДОМ</button>'
            : ''
        }
        <span class="quest-tail">🌡 Жара: ныряй каждые 2 минуты · пираты кидают бутылки со словами — в лодке магнит бросать нельзя. ⚓ Якорь «Чёрной жемчужины» лежит в мангровых корнях справа: его берут только нырянием с пинпойнтером.</span>`;

      const chest = el.querySelector('.quest-chest');
      if (chest) chest.addEventListener('click', () => game.openWreckChest());
      return;
    }

    // --- Старая мельница ---------------------------------------------------
    if (game.location.id === 'mill') {
      const q = game.millQuest;
      const tasks = [
        {
          done: q.tablet,
          title: 'Снять глиняную табличку',
          hint: q.tablet
            ? q.maskRiddle
              ? 'Загадка разгадана: Маска'
              : 'Табличка в руках — открой и разгадай'
            : 'На колесе мельницы — попади метким броском',
        },
        {
          done: q.mask,
          title: 'Достать маску мельника',
          hint: q.mask
            ? 'Маска поднята со дна'
            : q.maskRiddle
              ? q.catfish
                ? 'Сом уплыл — подцепи маску магнитом'
                : 'Сом охраняет: нужен тяжёлый магнит'
              : 'Сначала разгадай табличку',
        },
        {
          done: q.millstone,
          title: 'Достать жернова',
          hint: q.millstone
            ? 'Жернова на берегу'
            : 'Нужен N35/N52, стальной трос и больше 80% здоровья',
        },
        {
          done: q.wheel,
          title: 'Достать колесо телеги',
          hint: q.wheel ? 'Колесо на берегу' : 'Любой трос и магнит',
        },
        {
          done: q.bird,
          title: 'Достать бронзовую птицу',
          hint: q.bird ? 'Бронзовый флюгер найден' : 'Среди пяти птиц на дне — одна бронзовая',
        },
        {
          done: q.gold,
          title: 'Достать горшочек с золотом',
          hint: q.gold ? 'Золото поднято в ведре: +2 500 монет' : 'Нужно ведро для находок',
        },
      ];
      const doneCount = tasks.filter((t) => t.done).length;
      const allDone = doneCount === tasks.length;
      const rows = questRows(tasks, game.location.id);

      el.classList.remove('hidden');
      el.className = `quest-card ${allDone ? 'done' : 'open'}`;
      el.innerHTML = `<div class="quest-head"><b>Задания · Старая мельница</b><span class="quest-count">${doneCount} / ${tasks.length}</span></div>
        <div class="quest-list">${rows}</div>
        ${
          q.tablet
            ? `<button class="quest-btn quest-riddle" type="button">${
                q.maskRiddle ? 'ОТКРЫТЬ ТАБЛИЧКУ' : 'ОТКРЫТЬ ТАБЛИЧКУ С ЗАГАДКОЙ'
              }</button>`
            : ''
        }
        ${
          game.aboard
            ? '<span class="quest-tail">С мельницы летят мешки с мукой — уворачивайся вёслами.</span>'
            : ''
        }`;

      const riddle = el.querySelector('.quest-riddle');
      if (riddle) riddle.addEventListener('click', () => game.openRiddle('mask'));
      return;
    }

    // --- Водопады Минска ---------------------------------------------------
    if (game.location.id === 'minsk') {
      const q = game.minskQuest;
      const hasWinch = game.ownedGear.has('gear_winch');
      const tasks = [
        {
          done: q.pendulum,
          title: 'Достать маятник башенных часов',
          hint: q.pendulum ? 'Маятник с гербом БССР на берегу' : 'Лежит на дне у водопада',
        },
        {
          done: q.kolobike,
          title: 'Достать «Kolobike»',
          hint: q.kolobike
            ? 'Стальной велосипед поднят'
            : 'Только магнит N35 и капроновая верёвка. Щука мешает',
        },
        {
          done: q.track,
          title: 'Достать гусеницу трактора МТЗ',
          hint: q.track
            ? 'Гусеница на берегу'
            : 'Стальной трос, магнит N52 и здоровье больше 70%',
        },
        {
          done: q.tablet,
          title: 'Достать табличку из водопада',
          hint: q.tablet
            ? q.finsRiddle
              ? 'Загадка разгадана: Ласты'
              : 'Табличка в руках — открой и разгадай'
            : 'Застряла в водопаде, без ограничений',
        },
        {
          done: q.tokens,
          title: 'Достать жетоны метро',
          hint: q.tokens
            ? 'Жетоны с буквой «М» в ведре'
            : 'Нужно ведро, иначе жетоны высыпаются',
        },
        {
          done: q.glass,
          title: 'Достать осколок фасада библиотеки',
          hint: q.glass
            ? 'Осколок стеклянного фасада'
            : 'Стальной трос, магнит N52 и здоровье больше 70%',
        },
        {
          done: q.marker,
          title: 'Достать бронзового «лягушонка»',
          hint: q.marker
            ? 'Указатель километража поднят'
            : q.wheelMoved
              ? 'Колесо отодвинуто — забирай указатель'
              : hasWinch
                ? 'Отодвинь колесо трактора лебёдкой'
                : 'Купи лебёдку в магазине',
        },
      ];
      const doneCount = tasks.filter((t) => t.done).length;
      const allDone = doneCount === tasks.length;
      const rows = questRows(tasks, game.location.id);

      el.classList.remove('hidden');
      el.className = `quest-card ${allDone ? 'done' : 'open'}`;
      el.innerHTML = `<div class="quest-head"><b>Задания · Водопады Минска</b><span class="quest-count">${doneCount} / ${tasks.length}</span></div>
        <div class="quest-list">${rows}</div>
        ${
          !q.wheelMoved && hasWinch
            ? `<button class="quest-btn quest-winch" type="button">ОТОДВИНУТЬ КОЛЕСО ЛЕБЁДКОЙ</button>`
            : ''
        }
        ${
          q.tablet
            ? `<button class="quest-btn quest-riddle" type="button">${
                q.finsRiddle ? 'ОТКРЫТЬ ТАБЛИЧКУ' : 'ОТКРЫТЬ ТАБЛИЧКУ С ЗАГАДКОЙ'
              }</button>`
            : ''
        }
        ${
          game.aboard
            ? '<span class="quest-tail">Патруль МЧС проверяет жилет и здоровье, а из окон библиотеки летят книги.</span>'
            : ''
        }`;

      const winch = el.querySelector('.quest-winch');
      if (winch) winch.addEventListener('click', () => game.moveTractorWheel());
      const riddle = el.querySelector('.quest-riddle');
      if (riddle) riddle.addEventListener('click', () => game.openRiddle('fins'));
      return;
    }

    // --- Цнянское водохранилище --------------------------------------------
    if (game.location.id === 'tsnyansk') {
      const q = game.tsnyanskQuest;
      const hasPin = game.ownedGear.has('gear_pinpointer');
      const tasks = [
        {
          done: q.key,
          title: 'Найти массивный латунный ключ',
          hint: q.key
            ? 'Ключ с выцветшим брелоком в руках'
            : 'Латунный ключ от амбарного замка лежит на дне у северного берега',
        },
        {
          done: q.rebus,
          title: 'Снять железную табличку со знака',
          hint: q.rebus
            ? 'Ребус разгадан: Ключ'
            : q.tablet
              ? 'Табличка в руках — открой и разгадай ребус'
              : 'Висит на знаке «Северный берег» — нажми на знак',
        },
        {
          done: q.phone,
          title: 'Достать дисковый телефонный аппарат',
          hint: q.phone
            ? 'Телефонный аппарат поднят целым'
            : 'Только самый слабый магнит «Керамика» — N35 и N52 повредят клад',
        },
        {
          done: q.amber,
          title: 'Достать янтарь с советской монетой',
          hint: q.amber
            ? 'Янтарь с золотой монетой внутри'
            : 'Нужен мощный магнит N52 и стальной трос',
        },
        {
          done: q.pedal,
          title: 'Найти педаль «Аиста» под скамейкой',
          hint: q.pedal
            ? 'Алюминиевая педаль от подросткового велосипеда'
            : hasPin
              ? 'Пинпойнтер пискнул: ищи под скамейкой на острове'
              : 'Нужен пинпойнтер — продаётся в магазине',
        },
        {
          done: q.bottles,
          title: 'Найти сетку с бутылками',
          hint: q.bottles
            ? 'В одной бутылке были золотые монеты'
            : 'Лежит в кустах рогоза у северного берега',
        },
      ];
      const doneCount = tasks.filter((t) => t.done).length;
      const allDone = doneCount === tasks.length;
      const rows = questRows(tasks, game.location.id);

      el.classList.remove('hidden');
      el.className = `quest-card ${allDone ? 'done' : 'open'}`;
      el.innerHTML = `<div class="quest-head"><b>Задания · Цнянское водохранилище</b><span class="quest-count">${doneCount} / ${tasks.length}</span></div>
        <div class="quest-list">${rows}</div>
        ${
          q.tablet
            ? `<button class="quest-btn quest-riddle" type="button">${
                q.rebus ? 'ОТКРЫТЬ ТАБЛИЧКУ' : 'ОТКРЫТЬ ТАБЛИЧКУ С РЕБУСОМ'
              }</button>`
            : ''
        }
        <span class="quest-tail">Нажми на домик спасателей: сирена, все спасатели прыгают в воду и вытаскивают купальщиков.</span>`;

      const riddle = el.querySelector('.quest-riddle');
      if (riddle) riddle.addEventListener('click', () => game.openRiddle('rebus'));
      return;
    }

    // --- Своровские болота -------------------------------------------------
    if (game.location.id === 'swamps') {
      const q = game.swampQuest;
      const hasGrapple = game.ownedMagnets.has('magnet_grapple');
      const tasks = [
        {
          done: q.horseshoe,
          title: 'Снять золотую подкову с ольхи',
          hint: q.horseshoe
            ? 'Подкова в кошельке: +1 200 монет'
            : 'Начни заброс и нажми на подкову, висящую на дереве',
        },
        {
          done: q.rebus,
          title: 'Снять табличку с ребусом',
          hint: q.rebus
            ? 'Ребус разгадан: Якорь. Надпись ведёт на Мальдивы, к мангровым зарослям'
            : q.tablet
              ? 'Табличка в руках — открой и разгадай'
              : 'Висит на второй ольхе: начни заброс и нажми на табличку',
        },
        {
          done: q.cranberry,
          title: 'Прыгать по кочкам и есть клюкву',
          hint: q.cranberry
            ? 'Клюква вернула силы: +7 здоровья, куст снова наливается'
            : 'Тапни по мху кочки — герой прыгнет. На дальних кочках встань на кочку и тапни по ягодам',
        },
        {
          done: q.bell,
          title: 'Унять бобра-плотника',
          hint: q.bell
            ? 'Колокол звякнул — бобр ушёл, деревья больше не падают'
            : q.logPushed
              ? 'Бревно уже оттолкнуто, но бобр валит новые ольхи'
              : 'Бобр грызёт ольхи: брёвна перехватывают заброс. Нажми на бревно или подними колокол',
        },
        {
          done: q.bell && q.millerChest && q.belt && q.bracelet && q.toolbox && q.moto,
          title: 'Поднять находки из водорослей',
          hint: `Колокол: ${q.bell ? '✓' : '—'} · Сундук: ${q.millerChest ? '✓' : '—'} · Пояс: ${q.belt ? '✓' : '—'} · Браслет: ${q.bracelet ? '✓' : '—'} · Ящик: ${q.toolbox ? '✓' : '—'} · Мотоцикл: ${q.moto ? '✓' : '—'}`,
        },
        {
          done: q.belt,
          title: 'Серебряный пояс «Ефросиня»',
          hint: q.belt ? 'Пояс на берегу' : 'В водорослях: магнит от N35 и капроновая верёвка',
        },
        {
          done: q.bracelet,
          title: 'Ольховый браслет с бриллиантами',
          hint: q.bracelet ? 'Браслет в коллекции' : 'В корнях ольхи: нужен пинпойнтер и прочная верёвка',
        },
        {
          done: q.millerChest,
          title: 'Сундук мельника',
          hint: q.millerChest
            ? 'Сундук поднят'
            : 'Под корягой: N52 или кошка, стальной трос и больше 60% здоровья',
        },
        {
          done: q.toolbox,
          title: 'Ящик с плотницким инструментом',
          hint: q.toolbox
            ? 'Ящик поднят'
            : q.logPushed
              ? 'Бревно отодвинуто — цепляй ящик магнитом'
              : 'Ящик придавило бревном: оттолкни бревно магнитом',
        },
        {
          done: q.moto,
          title: 'Мотоцикл «Минск»',
          hint: q.moto
            ? 'Мотоцикл на берегу'
            : hasGrapple
              ? 'Нужна «Кошка-трезубец», стальной трос и больше 80% здоровья'
              : 'Купи в магазине «Кошку-трезубец»: без неё мотоцикл не вытащить',
        },
      ];
      const doneCount = tasks.filter((t) => t.done).length;
      const allDone = doneCount === tasks.length;
      const rows = questRows(tasks, game.location.id);

      el.classList.remove('hidden');
      el.className = `quest-card ${allDone ? 'done' : 'open'}`;
      el.innerHTML = `<div class="quest-head"><b>Задания · Своровские болота</b><span class="quest-count">${doneCount} / ${tasks.length}</span></div>
        <div class="quest-list">${rows}</div>
        ${
          q.tablet
            ? `<button class="quest-btn quest-riddle" type="button">${
                q.rebus ? 'ОТКРЫТЬ ТАБЛИЧКУ' : 'ОТКРЫТЬ ТАБЛИЧКУ С РЕБУСОМ'
              }</button>`
            : ''
        }
        <span class="quest-tail">В воде плавают раки, сомы, пиявки и лягушки, по небу летают вороны, а клады и украшения прячутся в водорослях. Кочки — это дорога по болоту.</span>`;

      const riddle = el.querySelector('.quest-riddle');
      if (riddle) riddle.addEventListener('click', () => game.openRiddle('yakor'));
      return;
    }

    // --- Пляжи Египта ------------------------------------------------------
    if (game.location.id === 'egypt') {
      const q = game.egyptQuest;
      const tablets = Array.isArray(q.tablets) ? q.tablets : [];
      const tasks = [
        {
          done: q.tablet,
          title: 'Снять табличку с пирамиды',
          hint: q.tablet
            ? 'Табличка в руках — открой и разгадай ребус'
            : 'Висит на пирамиде: начни заброс и нажми на неё — магнит сдёрнет',
        },
        {
          done: q.rebus,
          title: 'Разгадать ребус: крокодил, Н и Око Гора',
          hint: q.rebus
            ? 'Ответ НОЖ — тайник с мечом открыт'
            : 'У фараона был жезл, у воина — это. Око Гора — вторая часть',
        },
        {
          done: q.spearhead,
          title: 'Найти наконечник копья фараонов',
          hint: q.spearhead ? 'Железный наконечник на берегу' : 'Лежит на дне среди кораллов',
        },
        {
          done: q.belt,
          title: 'Найти бронзовый пояс с арабской надписью',
          hint: q.belt ? 'Пояс с вязью на берегу' : 'Бронза блестит на песчаном дне',
        },
        {
          done: q.seal,
          title: 'Найти печать с картушем Рамсеса II',
          hint: q.seal ? 'Свинцовая печать в руках' : 'Маленькая и лёгкая — ищи у дальнего берега',
        },
        {
          done: q.sword,
          title: 'Вытащить меч-кладенец из камня',
          hint: q.sword
            ? 'Меч вытащен — им можно разбить мумию'
            : q.rebus
              ? 'Нужен магнит N52 и стальной трос'
              : 'Сначала разгадай ребус на пирамиде',
        },
        {
          done: q.mummy,
          title: 'Вытащить мумию Тутмоса на берег',
          hint: q.mummy
            ? 'Мумия на берегу'
            : 'Тяжёлая: нужен магнит N52 и стальной трос. Мурена мешает',
        },
        {
          done: q.jewelry,
          title: 'Разбить мумию мечом и забрать украшения',
          hint: q.jewelry
            ? 'Золотые украшения Тутмоса подняты: +4 500 монет'
            : q.mummy && q.sword
              ? 'Всё готово — жми кнопку ниже'
              : 'Нужны мумия на берегу и меч-кладенец',
        },
      ];
      const doneCount = tasks.filter((t) => t.done).length;
      const allDone = doneCount === tasks.length;
      const rows = questRows(tasks, game.location.id);
      const words = tablets
        .map((i) => EGYPT_WORDS[i])
        .filter(Boolean)
        .map((w) => `${w.en} — ${w.ru}`)
        .join(' · ');

      el.classList.remove('hidden');
      el.className = `quest-card ${allDone ? 'done' : 'open'}`;
      el.innerHTML = `<div class="quest-head"><b>Задания · Пляжи Египта</b><span class="quest-count">${doneCount} / ${tasks.length}</span></div>
        <div class="quest-list">${rows}</div>
        <div class="quest-words"><b>Английские таблички: ${tablets.length} / 10</b><span>${
          words || 'Вытяни таблички со дна — на каждой слово и перевод'
        }</span></div>
        ${
          q.tablet
            ? `<button class="quest-btn quest-riddle" type="button">${
                q.rebus ? 'ОТКРЫТЬ ТАБЛИЧКУ' : 'ОТКРЫТЬ ТАБЛИЧКУ С РЕБУСОМ'
              }</button>`
            : ''
        }
        ${
          q.mummy && q.sword && !q.jewelry
            ? '<button class="quest-btn quest-mummy" type="button">РАЗБИТЬ МУМИЮ МЕЧОМ</button>'
            : ''
        }
        <span class="quest-tail">В воде плавает мурена: кусается и сбрасывает клады с магнита. С яхты или корабля можно нырнуть с маской и пинпойнтером — кнопка «НЫРНУТЬ» внизу.</span>`;

      const riddle = el.querySelector('.quest-riddle');
      if (riddle) riddle.addEventListener('click', () => game.openRiddle('egypt'));
      const mummy = el.querySelector('.quest-mummy');
      if (mummy) mummy.addEventListener('click', () => game.breakMummy());
      return;
    }

    // --- Фонтаны Минска: первый уровень ------------------------------------
    if (game.location.id === 'fountains') {
      const q = game.fountainsQuest;
      const tasks = [
        {
          done: q.coin,
          title: 'Достать монету 1980 года',
          hint: q.coin
            ? 'Монета в кармане — первый уровень пройден'
            : 'Перебрось магнит через фонтан: монета лежит на другой стороне водоёма',
        },
      ];
      const doneCount = tasks.filter((t) => t.done).length;
      const rows = questRows(tasks, game.location.id);

      el.classList.remove('hidden');
      el.className = `quest-card ${doneCount === tasks.length ? 'done' : 'open'}`;
      el.innerHTML = `<div class="quest-head"><b>Задания · Фонтаны Минска</b><span class="quest-count">${doneCount} / ${tasks.length}</span></div>
        <div class="quest-list">${rows}</div>
        <span class="quest-tail">Первый уровень: натяни магнит посильнее и бросай выше. Фонтан стоит посреди водоёма — магнит должен перелететь чашу. Коряг, рыб, раков и бобра здесь нет.</span>`;
      return;
    }

    // --- Мирский замок: правила захода на 3 минуты ------------------------
    if (game.location.id === 'mir') {
      const m = game.mir || {};
      const tasks = [
        {
          done: !!m.lockDone,
          title: 'Найти ключ и снять замок',
          hint: 'Ключ от замка лежит в одном из колодцев на дне: разбей люк магнитом, потом вытащи ключ. Потом тапни по замку и жми «РВАНУТЬ» в зелёной зоне (3 рывка)',
        },
        {
          done: !!m.spur,
          title: 'Оружейная: доспех с гербом',
          hint: 'Нижний ход — лабиринт под водой (нужна маска). Верхний — летучие мыши и рыцарь: тапай по ним или бей магнитом. За стенами — шпора',
        },
        {
          done: !!m.mirrorFound,
          title: 'Зеркальный зал: бросок в зеркало',
          hint: 'Тапни по зеркалу, в котором виден сундук — магнит уйдёт в отражение',
        },
        {
          done: !!m.lady,
          title: 'Спальня Чёрной дамы',
          hint: 'Лови тапом падающие серебряную подкову, старинный ключ и червонец',
        },
        {
          done: !!m.radziwill,
          title: 'Ларец Радзивилла',
          hint: 'Открывается после трёх поимок. Тапай по ларцу — монетка на счёт. Сверху падают мечи и ножи — уворачивайся по мосту',
        },
        {
          done: false,
          title: 'Выйти к воротам и успеть до 0:00',
          hint: 'В Зале 3 нажми «ВЫХОД К ВОРОТАМ»: таймер остановится, можно собирать клады из колодцев. Выход из замка — у ворот',
        },
      ];
      const rows = questRows(tasks, 'mir');
      el.classList.remove('hidden');
      el.className = `quest-card ${m.radziwill ? 'done' : 'open'}`;
      el.innerHTML = `<div class="quest-head"><b>Правила · Мирский замок</b><span class="quest-count">3 минуты</span></div>
        <div class="quest-list">${rows}</div>
        <span class="quest-tail">Замок затоплен: ловишь магнитом как обычно. Сначала найди ключ от ворот в колодце. В каждом зале свой клад. После Ларца Радзивилла выходи к воротам кнопкой «ВЫХОД К ВОРОТАМ»: там таймер стоит, и клады из колодцев можно собирать дальше.</span>`;
      return;
    }

    if (game.location.id !== 'amsterdam') {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }

    const tasks = [
      {
        done: q.crossed,
        title: 'Найти ключ и открыть ход',
        hint: q.crossed
          ? 'Мост сомкнут, можно ходить кнопками ◀ ▶'
          : q.key
            ? 'Ключ в кармане — перейди мост'
            : 'Золотой ключ под ближней аркой',
      },
      {
        done: q.vane,
        title: 'Достать флюгер-русалку',
        hint: 'Бронзовый, лежит на дальней стороне',
      },
      {
        done: q.bike,
        title: 'Достать велосипед со дна',
        hint: 'Нужен магнит N35 и капроновая верёвка',
      },
      {
        done: q.safe,
        title: 'Достать сейф беглого банкира',
        hint: 'Нужен стальной трос и магнит N52',
      },
      {
        done: q.amphora,
        title: 'Достать железную амфору',
        hint: q.amphora
          ? q.mapSolved
            ? 'Карта разгадана: Мальдивы'
            : 'Карта внутри — открой и разгадай загадку'
          : 'В амфоре спрятана карта с загадкой',
      },
      {
        done: q.treasure,
        title: 'Достать ларец смотрителя',
        hint: 'Ларец ждёт под дальней аркой',
      },
    ];
    if (q.mapSolved) {
      tasks.push({
        done: q.pirate,
        title: 'Сокровища пиратов на Мальдивах',
        hint: q.pirate ? 'Сундук поднят со дна лагуны' : 'Сундук на дне лагуны',
      });
    }

    const doneCount = tasks.filter((t) => t.done).length;
    const allDone = doneCount === tasks.length;
    const rows = questRows(tasks, game.location.id);

    el.classList.remove('hidden');
    el.className = `quest-card ${allDone ? 'done' : q.crossed ? 'open' : ''}`;
    el.innerHTML = `<div class="quest-head"><b>Задания · Амстердамские мосты</b><span class="quest-count">${doneCount} / ${tasks.length}</span></div>
      <div class="quest-list">${rows}</div>
      ${game.canCross ? '<button class="quest-cross" type="button">ПЕРЕЙТИ МОСТ</button>' : ''}
      ${
        q.amphora
          ? `<button class="quest-btn quest-riddle" type="button">${
              q.mapSolved ? 'ОТКРЫТЬ КАРТУ' : 'ОТКРЫТЬ КАРТУ С ЗАГАДКОЙ'
            }</button>`
          : ''
      }
      ${
        q.mapSolved && !q.pirate
          ? '<span class="quest-tail">Карта ведёт на Мальдивы: сундук пиратов на дне лагуны.</span>'
          : ''
      }`;

    const cross = el.querySelector('.quest-cross');
    if (cross) cross.addEventListener('click', () => game.crossBridge());
    const riddle = el.querySelector('.quest-riddle');
    if (riddle) riddle.addEventListener('click', () => game.openRiddle());
  }

  /** Погодный чип в HUD и карточка погоды в снаряжении. */
  updateWeather() {
    const game = this.game;
    const w = game.weather;
    if (!w) return;

    if (this.el.hudWeather) {
      let tail = '';
      if (w.ice) tail = game.iceHp > 0 ? ` · лёд ${game.iceHp}` : ' · лёд пробит';
      this.el.hudWeather.className = `chip weather ${w.id}`;
      this.el.hudWeather.innerHTML = `<span class="w-ico">${w.icon}</span><span>${w.short}${tail}</span>`;
    }

    if (this.el.weatherCard) {
      this.el.weatherCard.className = `weather-card ${w.id}`;
      const treasures =
        game.treasureTotal > 0
          ? `<span class="w-treasures">Клады на дне: <b>${game.treasuresLeft}</b> / ${game.treasureTotal}</span>`
          : '';
      this.el.weatherCard.innerHTML = `<div class="weather-head"><b>${w.icon} ${w.name}</b>${treasures}</div><p>${w.desc}</p>`;
    }
  }

  /** Панель раунда Занзибара: таймер прилива, счёт, серия и «Лихорадка». */
  updateZanzibar() {
    const panel = this.el.zanzibarPanel;
    if (!panel) return;
    const game = this.game;
    const z = game.zanzibar;
    const playing =
      game.isZanzibar &&
      z &&
      z.active &&
      ['aim', 'flying', 'sinking', 'bottom', 'retrieving', 'straining', 'snagged', 'broken', 'ice', 'zgrabbed', 'zunder'].includes(
        game.state
      );
    // Пишем в DOM только когда значение изменилось: иначе каждый кадр
    // браузер пересчитывает стили, и телефон греется.
    const cache = this.zbCache || (this.zbCache = {});
    if (cache.playing !== playing) {
      cache.playing = playing;
      panel.classList.toggle('hidden', !playing);
    }
    if (this.el.underWrap) {
      const under = game.state === 'zunder' && game.isZanzibar && z && z.under;
      if (cache.under !== under) {
        cache.under = under;
        this.el.underWrap.classList.toggle('hidden', !under);
      }
    }
    if (this.el.exitMapBtn) {
      const exitShow = !!(game.isZanzibar && z && z.active && game.state === 'aim' && !game.isReading);
      if (cache.exit !== exitShow) {
        cache.exit = exitShow;
        this.el.exitMapBtn.classList.toggle('hidden', !exitShow);
      }
    }
    if (!playing) {
      if (cache.evText !== '') {
        cache.evText = '';
        cache.evUntil = 0;
        cache.evVisible = false;
        if (this.el.zbEvent) this.el.zbEvent.classList.add('hidden');
      }
      return;
    }
    const sec = Math.max(0, Math.ceil(z.timeLeft));
    const timeText = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    if (cache.time !== timeText) {
      cache.time = timeText;
      if (this.el.zbTime) this.el.zbTime.textContent = timeText;
    }
    const tideText = `${Math.round(z.tide * 100)}%`;
    if (cache.tide !== tideText) {
      cache.tide = tideText;
      if (this.el.zbTide) this.el.zbTide.textContent = tideText;
      if (this.el.zbTideFill) this.el.zbTideFill.style.width = tideText;
    }
    const scoreText = fmtCoins(Math.round(z.score));
    if (cache.score !== scoreText) {
      cache.score = scoreText;
      if (this.el.zbScore) this.el.zbScore.textContent = scoreText;
    }
    if (this.el.zbEvent) {
      let text = '';
      let danger = false;
      const e = z.enc;
      if (z.under) {
        text = '🌊 ПОД ВОДОЙ: сундук и клады рядом, но магнит не работает';
      } else if (z.grab) {
        text = `🐙 ОСЬМИНОГ ДЕРЖИТ: ${Math.max(0, Math.ceil(z.grab.t))}с · монеты исчезают`;
        danger = true;
      } else if (e) {
        if (e.kind === 'octopus') {
          text = `🐙 ОСЬМИНОГ! Отойди влево: ${Math.max(0, Math.ceil(e.dur - e.t))}с`;
          danger = true;
        } else if (e.kind === 'ray') text = '⚡ СКАТ в воде: попади по нему магнитом';
        else if (e.kind === 'dolphin') text = `🐬 Погладь дельфина: ${e.pats}/3`;
        else if (e.kind === 'whale') text = '🐋 КИТ: фонтан сбивает магнит! Попади в кита';
        else if (e.kind === 'shark') text = '🦈 АКУЛА в воде: попади магнитом';
        else if (e.kind === 'pirates') {
          const raiding = z.pirates.find((p) => p.raiding && !p.raided);
          const raided = z.pirates.some((p) => p.raided);
          if (raiding) {
            text = `🏴‍☠️ ПИРАТЫ ПРИЧАЛИЛИ! Успей попасть: ${Math.max(0, Math.ceil(raiding.raidT))}с`;
          } else if (raided) {
            text = '🏴‍☠️ ПИРАТЫ ОГРАБИЛИ: −1000 монет и уходят';
          } else {
            text = '🏴‍☠️ ПИРАТЫ! Попади магнитом, иначе ограбят на 1000';
          }
          danger = true;
        }
      } else if (z.storm) {
        text = z.bolt
          ? '⚡ МОЛНИЯ! Веди магнит в мишень на воде'
          : '🌩 ШТОРМ! Лови молнию магнитом ради награды';
        danger = !z.bolt;
      }
      if (!text && z.chest && !z.chest.closed) {
        if (!z.chest.open) text = '🧰 СУНДУК МЕРТВЕЦА на дне: попади в него магнитом';
        else if (z.chest.pool > 0) text = `🧰 СУНДУК ОТКРЫТ: загляни внутрь магнитом · ещё ${z.chest.pool} монет`;
        else text = '🧰 СУНДУК МЕРТВЕЦА пуст';
      }
      if (cache.evText !== text) {
        cache.evText = text;
        cache.evUntil = text ? performance.now() + (danger ? 6000 : 4200) : 0;
        if (text) this.el.zbEvent.textContent = text;
      }
      const visible = !!text && performance.now() < cache.evUntil;
      if (cache.evVisible !== visible) {
        cache.evVisible = visible;
        this.el.zbEvent.classList.toggle('hidden', !visible);
      }
      if (cache.evDanger !== danger) {
        cache.evDanger = danger;
        this.el.zbEvent.classList.toggle('danger', danger);
      }
    }
  }

  /** Панель Мирского замка: таймер 3 минуты, залы, цели и подсказки. */
  updateMir() {
    const panel = this.el.mirPanel;
    if (!panel) return;
    const game = this.game;
    const m = game.mir;
    const cache = this.mirCache || (this.mirCache = {});
    const roomNames = ['Ворота', 'Оружейная', 'Зеркальный зал', 'Спальня'];
    const playingStates = [
      'aim',
      'flying',
      'sinking',
      'bottom',
      'retrieving',
      'straining',
      'snagged',
      'broken',
      'mirBounce',
    ];
    const lockOn = !!(game.isMir && m && m.lock.running && game.state === 'mirLock');
    const roundOn = !!(game.isMir && m && m.active && playingStates.includes(game.state));
    if (lockOn) this.mirCollapsed = false;
    const collapsed = !!this.mirCollapsed && !lockOn;
    const show = lockOn || roundOn;
    if (cache.show !== show) {
      cache.show = show;
      panel.classList.toggle('lock', lockOn);
      if (!show) this.mirCollapsed = false;
    }
    const panelHidden = !show || collapsed;
    if (cache.panelHidden !== panelHidden) {
      cache.panelHidden = panelHidden;
      panel.classList.toggle('hidden', panelHidden);
    }
    if (this.el.mirCollapse && cache.panelAria !== collapsed) {
      cache.panelAria = collapsed;
      this.el.mirCollapse.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    }
    if (this.el.mirBubble) {
      const bubble = show && collapsed;
      if (cache.bubble !== bubble) {
        cache.bubble = bubble;
        this.el.mirBubble.classList.toggle('hidden', !bubble);
      }
    }
    const insc = game.isMir && m ? m.inscription : false;
    if (this.el.mirInscription && cache.insc !== insc) {
      cache.insc = insc;
      this.el.mirInscription.classList.toggle('hidden', !insc);
      if (insc) this.refreshMirInscription(insc);
    }
    if (this.el.exitMapBtn) {
      // До снятия замка можно уйти на карту; внутри замка выход — только через ворота.
      const exitShow = !!(game.isMir && m && !m.active && !m.lockDone && game.state === 'aim');
      if (cache.exit !== exitShow) {
        cache.exit = exitShow;
        this.el.exitMapBtn.classList.toggle('hidden', !exitShow);
      }
    }
    if (!show) return;

    const sec = Math.max(0, Math.ceil(m.timeLeft));
    const timeText = lockOn ? 'ЗАМОК' : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    if (cache.time !== timeText) {
      cache.time = timeText;
      if (this.el.mirTime) this.el.mirTime.textContent = timeText;
      if (this.el.mirBubbleTime) this.el.mirBubbleTime.textContent = timeText;
    }
    const roomName = lockOn ? 'Вход' : roomNames[m.room] || '';
    if (cache.roomName !== roomName) {
      cache.roomName = roomName;
      if (this.el.mirRoomName) this.el.mirRoomName.textContent = roomName;
    }
    if (cache.lockMode !== lockOn) {
      cache.lockMode = lockOn;
      panel.classList.toggle('lock', lockOn);
    }
    if (this.el.mirTugBtn) {
      if (cache.tug !== lockOn) {
        cache.tug = lockOn;
        this.el.mirTugBtn.classList.toggle('hidden', !lockOn);
        this.el.mirTugBtn.disabled = !lockOn;
      }
    }
    if (this.el.mirLock && cache.lockBar !== lockOn) {
      cache.lockBar = lockOn;
      this.el.mirLock.classList.toggle('hidden', !lockOn);
    }
    if (lockOn && this.el.mirLockTrack) {
      const l = m.lock;
      const zl = Math.max(0, Math.min(1, l.zone - l.width / 2));
      const zw = Math.min(1 - zl, l.width);
      const state = l.failT > 0 ? 'f' : l.flashT > 0 ? 'h' : 'n';
      const zKey = `${zl.toFixed(3)}|${zw.toFixed(3)}|${state}`;
      if (cache.lockZone !== zKey) {
        cache.lockZone = zKey;
        this.el.mirLockZone.style.left = `${(zl * 100).toFixed(2)}%`;
        this.el.mirLockZone.style.width = `${(zw * 100).toFixed(2)}%`;
        this.el.mirLockZone.classList.toggle('bad', state === 'f');
        this.el.mirLockZone.classList.toggle('hit', state === 'h');
      }
      const pk = Math.max(0, Math.min(1, l.pos)).toFixed(3);
      if (cache.lockPos !== pk) {
        cache.lockPos = pk;
        this.el.mirLockMarker.style.left = `${(Number(pk) * 100).toFixed(2)}%`;
      }
      const dKey = String(l.hits);
      if (cache.lockDots !== dKey) {
        cache.lockDots = dKey;
        [...this.el.mirLockDots.children].forEach((d, i) => d.classList.toggle('on', i < l.hits));
      }
    }
    if (this.el.mirExitBtn) {
      const exitBtn = roundOn && m.room === 0 && game.state === 'aim' && !m.inscription;
      if (cache.exitBtn !== exitBtn) {
        cache.exitBtn = exitBtn;
        this.el.mirExitBtn.classList.toggle('hidden', !exitBtn);
      }
    }
    if (this.el.mirGateExit) {
      const gateExit = roundOn && m.room === 3 && game.state === 'aim' && !m.inscription;
      if (cache.gateExit !== gateExit) {
        cache.gateExit = gateExit;
        this.el.mirGateExit.classList.toggle('hidden', !gateExit);
      }
    }
    if (this.el.mirRooms) {
      const canMove = roundOn && game.state === 'aim' && !m.inscription;
      const unlocked = [true, true, !!m.spur, !!m.mirrorFound];
      const key = (lockOn ? 'L' : 'R') + m.room + (canMove ? '1' : '0') + (m.spur ? 's' : '') + (m.mirrorFound ? 'm' : '');
      if (cache.roomsKey !== key) {
        cache.roomsKey = key;
        for (const btn of this.el.mirRooms.querySelectorAll('[data-mir-room]')) {
          const n = Number(btn.dataset.mirRoom);
          const labels = ['Ворота', 'Зал 1', 'Зал 2', 'Зал 3'];
          btn.textContent = unlocked[n] ? labels[n] : `🔒 ${labels[n]}`;
          btn.classList.toggle('active', !lockOn && m.room === n);
          btn.disabled = !canMove || !unlocked[n] || lockOn;
        }
      }
    }
    if (this.el.mirPaths) {
      const pathsShow = roundOn && m.room === 1 && game.state === 'aim' && !m.inscription;
      if (cache.pathsShow !== pathsShow) {
        cache.pathsShow = pathsShow;
        this.el.mirPaths.classList.toggle('hidden', !pathsShow);
      }
      const mask = game.ownedGear.has('gear_mask');
      const pKey = `${pathsShow ? 1 : 0}${m.labRoute || 0}${mask ? 1 : 0}`;
      if (cache.pathsKey !== pKey) {
        cache.pathsKey = pKey;
        const labels = ['Верхний ход', mask ? 'Нижний ход' : '🔒 Нижний ход'];
        for (const btn of this.el.mirPaths.querySelectorAll('[data-mir-path]')) {
          const n = Number(btn.dataset.mirPath);
          if (labels[n]) btn.textContent = labels[n];
          btn.classList.toggle('active', n === m.labRoute);
          btn.disabled = !pathsShow || (n === 1 && !mask);
        }
      }
    }
    if (this.el.mirGoals) {
      const g = `${m.spur ? 1 : 0}${m.mirrorFound ? 1 : 0}${m.lady ? 1 : 0}${m.radziwill ? 1 : 0}`;
      if (cache.goals !== g) {
        cache.goals = g;
        const item = (done, label) => `<span class="${done ? 'done' : ''}">${done ? '✓' : '○'} ${label}</span>`;
        this.el.mirGoals.innerHTML = [
          item(m.spur, 'Шпора'),
          item(m.mirrorFound, 'Зеркала'),
          item(m.lady, 'Подкова'),
          item(m.radziwill, 'Ларец'),
        ].join('');
      }
    }
    let hint = '';
    if (lockOn) {
      hint = `Жми «РВАНУТЬ» или тапни по шкале, когда бегунок в зелёной зоне. Рывков: ${m.lock.hits}/3`;
    } else if (m.room === 0) {
      hint = m.radziwill
        ? 'Ворота замка. Таймер остановлен: собирай клады из колодцев, потом выходи из замка'
        : 'Ворота замка. Таймер у ворот не идёт. В колодцах у стены ещё ловится клад, выход — «ВЫЙТИ ИЗ ЗАМКА»';
    } else if (m.room === 1) {
      hint = m.spur
        ? 'Клад Оружейной найден. Дверь в Зеркальный зал открыта.'
        : m.labRoute === 0
          ? 'Верхний ход: летают мыши и ходит рыцарь с мечом. Тапай по ним или попади магнитом, иначе они бьют по здоровью.'
          : 'Подводный лабиринт: разбей белые стены тапом или магнитом (◀ ▶ — идти). За стенами клады.';
    } else if (m.room === 2) {
      hint = m.mirrorFound
        ? 'Кованый ларец уже найден. Дверь в Спальню открыта, а золото в зеркалах ещё можно собрать. Мост ездит по воде — на нём ближе к дальнему зеркалу.'
        : m.bridge && m.bridge.on
          ? 'Ты на мосту: он подвозит к дальнему зеркалу. Тапни по мосту, чтобы сойти. Разбей зеркала тапом — из них золото.'
          : 'Тапни по движущемуся мосту — запрыгни и подъедь к дальнему зеркалу. Разбей зеркала тапом — из них высыплется золото, в одном ларец.';
    } else if (m.room === 3) {
      hint = m.radziwill
        ? 'Ларец открыт. По мосту ходи ◀ ▶ и уворачивайся от мечей и ножей. Кнопка «ВЫХОД К ВОРОТАМ» внизу — таймер остановится.'
        : `Чёрная дама летает и бросает клады: лови их тапом (${m.ladyCatches}/3).`;
    }
    if (cache.hint !== hint) {
      cache.hint = hint;
      if (this.el.mirHint) this.el.mirHint.textContent = hint;
    }
  }

  /** Текст таблички замка: 'key' — подсказка про ключ, 'chest' — надпись о замке. */
  refreshMirInscription(kind) {
    if (!this.el.mirInscriptionOverline) return;
    if (kind === 'key') {
      this.el.mirInscriptionOverline.textContent = 'Замок на воротах';
      if (this.el.mirInscriptionTitle) this.el.mirInscriptionTitle.textContent = 'Мирский замок';
      if (this.el.mirInscriptionBody) {
        this.el.mirInscriptionBody.innerHTML =
          '<p>Найди ключ от замка на дне колодца.</p><p>Ключ лежит в одном из пяти колодцев у стены замка. Разбей деревянный люк ударом магнита, потом опусти магнит в колодец и вытащи ключ. Потом возвращайся к воротам.</p>';
      }
      if (this.el.mirInscriptionOk) this.el.mirInscriptionOk.textContent = 'ПОНЯТНО';
    } else {
      this.el.mirInscriptionOverline.textContent = 'Ларец Радзивилла открыт';
      if (this.el.mirInscriptionTitle) this.el.mirInscriptionTitle.textContent = 'Мирский замок';
      if (this.el.mirInscriptionBody) {
        this.el.mirInscriptionBody.innerHTML =
          '<p>1434 год — первое упоминание местечка Мир (великий князь Сигизмунд Кейстутович подарил двор Сеньке Гедыгольдовичу).</p><p>1891–1939 — последние частные владельцы: князья Святополк-Мирские.</p><p class="mir-code">Важная цифра для следующего уровня: <b>1434</b></p>';
      }
      if (this.el.mirInscriptionOk) this.el.mirInscriptionOk.textContent = 'ПРОДОЛЖИТЬ';
    }
  }

  /** Шкала жары на Мальдивах: напоминает нырять каждые две минуты. */
  updateHeat() {
    const panel = this.el.heatPanel;
    if (!panel) return;
    const game = this.game;
    const show = game.isMaldives && game.state === 'aim';
    panel.classList.toggle('hidden', !show);
    if (!show) return;
    const v = Math.round(game.heat.value);
    if (this.el.heatPct) this.el.heatPct.textContent = `${v}%`;
    if (this.el.heatFill) {
      this.el.heatFill.style.width = `${v}%`;
      this.el.heatFill.className = v >= 90 ? 'hot' : v >= 72 ? 'warm' : '';
    }
    if (this.el.heatNote) {
      const left = Math.max(0, Math.ceil(((100 - game.heat.value) / 100) * 120));
      this.el.heatNote.textContent =
        v >= 100 ? 'ПЕРЕГРЕВ! Ныряй!' : `До перегрева: ${left} сек`;
    }
  }

  // --- сундук с кодом ------------------------------------------------------

  showChest() {
    this.hideScreens();
    this.el.chest.classList.remove('hidden');
    this.el.hud.classList.add('hidden');
    this.el.weightPanel.classList.add('hidden');
    this.el.pullWrap.classList.add('hidden');
    this.el.aimHint.classList.add('gone');
    this.updateHeat();
    this.refreshChest();
  }

  refreshChest() {
    const game = this.game;
    const mq = game.maldivesQuest;
    const solved = mq.chestOpen;
    if (this.el.chestReward) this.el.chestReward.classList.toggle('hidden', !solved);
    if (this.el.chestForm) this.el.chestForm.classList.toggle('hidden', solved);
    if (this.el.chestHints) {
      // Пока подсказка не куплена, видна только цена: текст скрыт. Последняя
      // карточка — слово «ОТВЕТ» за 100 000 монет.
      const lastIndex = MALDIVES_HINTS.length - 1;
      this.el.chestHints.innerHTML = MALDIVES_HINTS.map((h, i) => {
        const bought = mq.hints.includes(h.key);
        const isAnswer = i === lastIndex;
        const title = isAnswer ? 'ОТВЕТ' : `ПОДСКАЗКА ${i + 1}`;
        return `<button class="hint-card ${bought ? 'bought' : ''} ${isAnswer ? 'answer' : ''}" type="button" data-hint="${i}" ${
          bought ? 'disabled' : ''
        }><b>${title}</b><span>${bought ? h.text : coinHTML(h.cost)}</span></button>`;
      }).join('');
    }
    if (solved && this.el.chestHint) this.el.chestHint.textContent = '';
    if (solved && this.el.chestInput) this.el.chestInput.value = '';
    this.updateMoney(game.coins);
  }

  // --- пиратский вопрос ----------------------------------------------------

  showPirateQuiz() {
    if (!this.el.pirateQuiz) return;
    this.el.pirateQuiz.classList.remove('hidden');
    this.el.hud.classList.add('hidden');
    this.el.weightPanel.classList.add('hidden');
    this.el.pullWrap.classList.add('hidden');
    this.refreshPirateQuiz();
  }

  refreshPirateQuiz() {
    const q = this.game.pirateQuiz;
    if (!q) return;
    if (this.el.pqEn) this.el.pqEn.textContent = q.en;
    if (this.el.pqRu) this.el.pqRu.textContent = q.ru;
  }

  hidePirateQuiz() {
    if (this.el.pirateQuiz) this.el.pirateQuiz.classList.add('hidden');
  }

  /** Кнопки вёсел нужны в лодке, а на Цнянке — и для переправы на велосипеде. */
  updateSail() {
    if (!this.el.sailWrap) return;
    const game = this.game;
    const isLake = game.location.id === 'tsnyansk';
    const lakeTravel = isLake && game.canLakeTravel;
    const show = game.state === 'aim' && !game.isReading && ((game.aboard && !!game.vessel) || isLake);
    this.el.sailWrap.classList.toggle('hidden', !show);

    const label = this.el.sailWrap.querySelector('.sail-label');
    if (label) label.textContent = isLake ? 'ПЕРЕПРАВА' : 'ВЁСЛА';

    if (this.el.sailLeft && this.el.sailRight) {
      this.el.sailLeft.disabled = isLake && (!game.canLakeTravel || game.lake.stop <= 0);
      this.el.sailRight.disabled = isLake && (!game.canLakeTravel || game.lake.stop >= 2);
    }

    const diveShow =
      game.state === 'aim' &&
      game.aboard &&
      !!game.vessel &&
      game.vessel.tier >= 3;
    if (this.el.diveWrap) {
      this.el.diveWrap.classList.toggle('hidden', !diveShow);
      if (this.el.diveBtn) {
        this.el.diveBtn.textContent = 'НЫРНУТЬ';
        this.el.diveBtn.classList.toggle('ready', game.canDive);
      }
    }
  }

  /** Кнопка погружения: во время ныряния превращается в «ВСПЛЫТЬ». */
  setDive(on) {
    if (!this.el.diveWrap || !this.el.diveBtn) return;
    this.el.diveWrap.classList.toggle('hidden', !on);
    this.el.diveBtn.textContent = on ? 'ВСПЛЫТЬ' : 'НЫРНУТЬ';
  }

  /** Полноэкранный режим погружения: HUD и экраны убираются. */
  showDive() {
    this.hideScreens();
    this.el.hud.classList.add('hidden');
    this.el.weightPanel.classList.add('hidden');
    this.el.pullWrap.classList.add('hidden');
    this.el.aimHint.classList.add('gone');
    if (this.el.diveWrap) this.el.diveWrap.classList.remove('hidden');
    if (this.el.diveBtn) this.el.diveBtn.textContent = 'ВСПЛЫТЬ';
    // Во время ныряния панель жары не нужна: она закрывала пловца.
    this.updateHeat();
  }

  /** Таймер чтения книги и английское слово с переводом. */
  setReading(sec) {
    const el = this.el.readingBanner;
    if (!el) return;
    const n = Math.ceil(sec);
    if (n <= 0) {
      if (this.readingShown !== 0) {
        el.classList.add('hidden');
        this.readingShown = 0;
        this.readingDeck = null;
        this.readingPrev = -1;
        this.readingStep = -1;
      }
      return;
    }
    el.classList.remove('hidden');

    // Новая книга (таймер прыгнул вверх) — заново перемешиваем карточки.
    if (!this.readingDeck || sec > this.readingPrev + 0.4) {
      this.readingDeck = shuffleCards(READING_CARDS);
      this.readingStep = -1;
    }
    this.readingPrev = sec;

    if (n !== this.readingShown) {
      this.readingShown = n;
      if (this.el.readingTime) this.el.readingTime.textContent = `${n} сек`;
    }

    const step = Math.floor(Math.max(0, READING_SECONDS - sec) / READING_CARD_SEC);
    if (step !== this.readingStep) {
      this.readingStep = step;
      const card = this.readingDeck[step % this.readingDeck.length];
      if (this.el.readingEn) this.el.readingEn.textContent = card.en;
      if (this.el.readingRu) this.el.readingRu.textContent = card.ru;
    }
  }

  /** Кнопки ходьбы по мосту после ребуса. */
  updateWalk() {
    if (!this.el.walkWrap) return;
    const game = this.game;
    const show = (game.canWalk && game.state === 'aim') || (game.isZanzibar && game.canWalk);
    this.el.walkWrap.classList.toggle('hidden', !show);
    // Пока видна плашка «МОСТ», кнопка «ТЯНУТЬ» сдвигается вправо: они стоят рядом.
    document.body.classList.toggle('walk-on', show);
    const zin = game.isZanzibar;
    const under = game.state === 'zunder' && game.isZanzibar && game.zanzibar && game.zanzibar.under;
    const mir = game.isMir && game.mir ? game.mir : null;
    const label = this.el.walkWrap.querySelector('.sail-label');
    if (label) {
      label.textContent = under
        ? 'ПЛЫТЬ'
        : zin
          ? 'МОСТ'
          : mir
            ? mir.room === 1
              ? 'ЛАБИРИНТ'
              : mir.room === 3
                ? 'МОСТ'
                : 'СТЕНА'
            : 'МОСТ';
    }
    if (this.el.walkLeft) {
      this.el.walkLeft.setAttribute(
        'aria-label',
        under
          ? 'Плыть влево'
          : zin
            ? 'Идти по мосту влево — дальше от воды'
            : mir
              ? 'Идти влево'
              : 'Идти по мосту влево'
      );
    }
    if (this.el.walkRight) {
      this.el.walkRight.setAttribute(
        'aria-label',
        under
          ? 'Плыть вправо'
          : zin
            ? 'Идти по мосту вправо — к морю'
            : mir
              ? 'Идти вправо'
              : 'Идти по мосту вправо'
      );
    }
  }

  // --- экраны -------------------------------------------------------------

  hideScreens() {
    const screens = [this.el.map, this.el.shop, this.el.loadout, this.el.result, this.el.riddle];
    if (this.el.chest) screens.push(this.el.chest);
    for (const s of screens) {
      s.classList.add('hidden');
    }
    if (this.el.pirateQuiz) this.el.pirateQuiz.classList.add('hidden');
    if (this.el.zbEvent) this.el.zbEvent.classList.add('hidden');
    if (this.zbCache) {
      this.zbCache.evText = '';
      this.zbCache.evUntil = 0;
      this.zbCache.evVisible = false;
      this.zbCache.exit = false;
    }
    document.body.classList.remove('walk-on');
    this.el.sailWrap.classList.add('hidden');
    this.el.walkWrap.classList.add('hidden');
    if (this.el.underWrap) this.el.underWrap.classList.add('hidden');
    if (this.el.diveWrap) this.el.diveWrap.classList.add('hidden');
    if (this.el.exitMapBtn) this.el.exitMapBtn.classList.add('hidden');
    if (this.el.readingBanner) this.el.readingBanner.classList.add('hidden');
    this.readingShown = 0;
  }

  showPlay() {
    this.hideScreens();
    this.el.hud.classList.remove('hidden');
    this.el.weightPanel.classList.toggle('hidden', this.game.isZanzibar);
    this.refreshHudLocation();
    this.updateHudGear();
    this.updateWeather();
    this.updateSail();
    this.updateWalk();
    this.updateHeat();
    this.updateZanzibar();
    this.updateMir();
  }

  showResult(data) {
    const {
      success,
      empty,
      loot,
      weight,
      price,
      reason,
      magnet,
      rope,
      lostCost,
      location,
      coins,
      beaver,
      snag,
      note,
      riddle,
      riddleLabel,
      spill,
      spillKind,
      canCross,
      ice,
      zanzibarRound,
      mirRound,
    } = data;

    // Сцена и HUD остаются на месте: итог — карточка поверх игры.
    this.el.map.classList.add('hidden');
    this.el.shop.classList.add('hidden');
    this.el.loadout.classList.add('hidden');
    this.el.result.classList.remove('hidden');
    this.el.riddle.classList.add('hidden');
    this.el.hud.classList.remove('hidden');
    this.el.weightPanel.classList.add('hidden');
    this.el.pullWrap.classList.add('hidden');
    this.el.aimHint.classList.add('gone');
    this.el.sailWrap.classList.add('hidden');
    this.el.walkWrap.classList.add('hidden');

    if (this.el.rNote) {
      this.el.rNote.textContent = note || '';
      this.el.rNote.classList.toggle('hidden', !note);
    }
    if (this.el.crossBtn) this.el.crossBtn.classList.toggle('hidden', !canCross);
    if (this.el.riddleBtn) {
      this.el.riddleBtn.classList.toggle('hidden', !riddle);
      if (riddle) this.el.riddleBtn.textContent = riddleLabel || 'ОТКРЫТЬ КАРТУ С ЗАГАДКОЙ';
      this.resultRiddleMode =
        location.id === 'minsk' ? 'fins' : location.id === 'mill' ? 'mask' : 'auto';
    }

    this.el.rOverline.innerHTML = `${locIcon(location.id)}<span>${location.name}</span>`;
    this.el.rTitle.classList.remove('good', 'bad');
    if (this.el.againBtn) {
      this.el.againBtn.textContent = zanzibarRound
        ? 'НОВЫЙ РАУНД'
        : mirRound
          ? 'НОВЫЙ ЗАХОД'
          : 'ЕЩЁ ЗАБРОС';
    }
    if (this.el.rZanzibar) {
      this.el.rZanzibar.classList.toggle('hidden', !zanzibarRound && !mirRound);
      if (mirRound) {
        const sec = mirRound.timeLeft;
        const tstr = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
        this.el.rZanzibar.innerHTML = `
          <div><span>Осталось времени</span><b>${mirRound.timeout ? '0:00' : tstr}</b></div>
          <div><span>Забросов в замке</span><b>${mirRound.casts || 0}</b></div>
          <div><span>Рыцарская шпора</span><b>${mirRound.spur ? '✓' : '—'}</b></div>
          <div><span>Клад Зеркального зала</span><b>${mirRound.mirrorFound ? '✓' : '—'}</b></div>
          <div><span>Чёрная дама</span><b>${mirRound.lady ? '✓' : '—'}</b></div>
          <div><span>Ларец Радзивилла</span><b>${mirRound.radziwill ? '✓' : '—'}</b></div>
          ${mirRound.timeout ? `<div><span>Платный выход</span><b>−${fmtCoins(mirRound.paid || 0)}</b></div>` : ''}
          ${mirRound.takenName ? `<div><span>Забрали вместо монет</span><b>${mirRound.takenName}</b></div>` : ''}
        `;
      } else if (zanzibarRound) {
        this.el.rZanzibar.innerHTML = `
          <div><span>Результат раунда</span><b>${fmtCoins(zanzibarRound.score)}</b></div>
          <div><span>Забросов</span><b>${zanzibarRound.casts}</b></div>
          <div><span>Крабы отброшены</span><b>${zanzibarRound.crabs}</b></div>
          <div><span>Морские звери</span><b>${zanzibarRound.sea || 0} · 🐬 ${zanzibarRound.dolphins || 0}</b></div>
          <div><span>Пиратские лодки</span><b>${zanzibarRound.pirates} · +${fmtCoins(zanzibarRound.pirateLoot)}</b></div>
          ${zanzibarRound.robbed ? `<div><span>Пираты ограбили</span><b>−${fmtCoins(zanzibarRound.robbed)}</b></div>` : ''}
          ${zanzibarRound.chestLoot ? `<div><span>Сундук мертвеца</span><b>+${fmtCoins(zanzibarRound.chestLoot)} · заходов: ${zanzibarRound.chestDips}</b></div>` : ''}
          ${zanzibarRound.lightning ? `<div><span>Поймано молний</span><b>⚡ ${zanzibarRound.lightning}</b></div>` : ''}
          <div><span>Лучшая серия</span><b>${zanzibarRound.bestStreak} / 3</b></div>
          <div><span>Личный рекорд</span><b>${fmtCoins(zanzibarRound.best)}</b></div>`;
      }
    }

    if (mirRound) {
      if (mirRound.timeout) {
        this.el.rTitle.textContent = 'НЕ УСПЕЛ ВЫЙТИ';
        this.el.rTitle.classList.add('bad');
        const paidOut = mirRound.paid || 0;
        this.el.rSub.textContent = mirRound.takenName
          ? `Время вышло — ворота захлопнулись. Выход платный: 200 монет. Монет не хватило, поэтому Чёрная дама забрала находку «${mirRound.takenName}».`
          : paidOut >= 200
            ? 'Время вышло — ворота захлопнулись. Выход платный: 200 монет списаны с кошелька.'
            : paidOut > 0
              ? `Время вышло — ворота захлопнулись. Выход платный: 200 монет. В кошельке было только ${fmtCoins(paidOut)} — они и списаны.`
              : 'Время вышло — ворота захлопнулись. Выход платный: 200 монет, но платить было нечем: кошелёк пуст, а находок за заход нет.';
      } else {
        this.el.rTitle.textContent = 'ИЗ ЗАМКА ВЫШЕЛ';
        this.el.rTitle.classList.add('good');
        const got = [
          mirRound.spur ? 'рыцарская шпора' : '',
          mirRound.mirrorFound ? 'кованый ларец' : '',
          mirRound.lady ? 'клад Чёрной дамы' : '',
          mirRound.radziwill ? 'Ларец Радзивилла' : '',
        ].filter(Boolean);
        const sec = mirRound.timeLeft;
        const tstr = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
        this.el.rSub.textContent = `Ворота остались позади. Собрано: ${got.length ? got.join(', ') : 'только мелочь'}. В запасе оставалось ${tstr}. Все находки на складе.`;
      }
    } else if (zanzibarRound) {
      this.el.rTitle.textContent = 'РАУНД ЗАВЕРШЁН';
      this.el.rTitle.classList.add('good');
      this.el.rSub.textContent = `Прилив поднялся до конца. Твой результат: ${fmtCoins(
        zanzibarRound.score
      )} очков. Попробуй побить личный рекорд!`;
    } else if (ice) {
      this.el.rTitle.textContent = 'ЛЁД';
      this.el.rTitle.classList.add('bad');
      this.el.rSub.textContent = reason;
    } else if (snag) {
      this.el.rTitle.textContent = 'МАГНИТ ОСТАЛСЯ';
      this.el.rTitle.classList.add('bad');
      this.el.rSub.textContent = reason;
    } else if (beaver) {
      this.el.rTitle.textContent = 'БОБР ПОМЕШАЛ';
      this.el.rTitle.classList.add('bad');
      this.el.rSub.textContent =
        'Бобр дёрнул снасть, и улов соскользнул обратно в воду. Магнит и верёвка целы — можно забросить снова.';
    } else if (spill) {
      const tokens = spillKind === 'tokens';
      this.el.rTitle.textContent = tokens ? 'ЖЕТОНЫ РАССЫПАЛИСЬ' : 'ЗОЛОТО РАССЫПАЛОСЬ';
      this.el.rTitle.classList.add('bad');
      this.el.rSub.textContent = tokens
        ? 'Горшочек поднялся, но без ведра жетоны метро высыпались обратно в реку. Купи ведро и попробуй снова.'
        : 'Горшочек поднялся, но без ведра золото высыпалось обратно в воду. Купи ведро и попробуй снова.';
    } else if (success && empty) {
      this.el.rTitle.textContent = 'ПУСТО';
      this.el.rSub.textContent =
        'Магнит вернулся без добычи. Попробуй забросить в другое место — рыба тут ни при чём.';
    } else if (success) {
      this.el.rTitle.textContent = 'УЛОВ!';
      this.el.rTitle.classList.add('good');
      this.el.rSub.textContent = `Верёвка выдержала ${fmtKg(weight)} кг — находки уже на складе.`;
    } else {
      this.el.rTitle.textContent = 'ВЕРЁВКА ПОРВАЛАСЬ';
      this.el.rTitle.classList.add('bad');
      this.el.rSub.textContent = reason;
    }

    if (zanzibarRound && !mirRound) {
      this.el.rLoot.innerHTML = `<div class="loot-row">
        <span class="loot-name">Улов, крабы и пиратские лодки</span>
        <span class="loot-meta"><b>${fmtCoins(zanzibarRound.score)} очков</b></span>
      </div>`;
    } else if (loot.length) {
      const sign = success ? '+' : '';
      const dayMult = this.game.dayPriceMultiplier();
      const priceNow = (it) =>
        it.def.price > 0 ? Math.max(1, Math.round(it.def.price * dayMult)) : 0;
      this.el.rLoot.innerHTML = loot
        .map(
          (it) => `<div class="loot-row ${success ? '' : 'lost'}">
            <span class="loot-swatch" style="background:${it.def.color}">${it.def.name
              .slice(0, 1)
              .toUpperCase()}</span>
            <span class="loot-name">${it.def.name}</span>
            <span class="loot-meta">${
              it.def.quest
                ? `${fmtKg(it.def.weight)} кг · <b>${it.def.questLabel || 'трофей'}</b>`
                : `${fmtKg(it.def.weight)} кг · <b>${
                    success ? fmtCoins(priceNow(it)) : `${sign}${fmtCoins(it.def.price)}`
                  }</b>`
            }</span>
          </div>`
        )
        .join('');
    } else {
      const emptyText = ice
        ? 'Магнит не пробил лёд'
        : snag
          ? 'Улов остался на дне'
          : beaver
            ? 'Бобр утащил улов'
            : spill
              ? spillKind === 'tokens'
                ? 'Жетоны метро остались в реке'
                : 'Горшочек с золотом остался на дне'
              : 'Улов пуст';
      this.el.rLoot.innerHTML = `<div class="loot-row"><span class="loot-name dim">${emptyText}</span></div>`;
    }

    const gained = success && !beaver && !snag && !spill;
    this.el.rWeight.textContent = `${fmtKg(weight)} кг`;
    if (this.el.rPriceLabel) {
      this.el.rPriceLabel.textContent = mirRound
        ? 'Добыча за заход'
        : zanzibarRound
          ? 'Результат раунда'
          : 'На склад';
    }
    this.el.rPrice.textContent = mirRound
      ? fmtCoins(price)
      : zanzibarRound
        ? fmtCoins(price)
        : gained
          ? `≈ ${fmtCoins(price)}`
          : '—';
    this.el.rPrice.style.color = gained || zanzibarRound || mirRound ? '' : 'var(--red)';
    if (this.el.rCoins) this.el.rCoins.textContent = fmtCoins(coins);

    let gear = `Снаряжение: ${magnet.name} + ${rope.name} (${rope.length} м).`;
    if (snag) gear += ` Магнит остался на коряге, замена — ${fmtCoins(lostCost)} монет.`;
    else if (lostCost > 0) gear += ` Ремонт магнита обошёлся в ${fmtCoins(lostCost)} монет.`;
    else gear += ` В кошельке: ${fmtCoins(coins)}.`;
    this.el.rGear.textContent = gear;

    this.updateMoney(coins);
    this.updateHealth();
    this.updateZanzibar();
    this.updateMir();
  }

  hideResult() {
    this.el.result.classList.add('hidden');
  }

  // --- HUD в игре --------------------------------------------------------

  showAimHint(show, text) {
    if (text) this.el.aimHint.textContent = text;
    this.el.aimHint.classList.toggle('gone', !show);
  }

  setWeight(weight, durability, visible) {
    // На Занзибаре сверху показываем только прилив, волну и счёт.
    const show = visible && !this.game.isZanzibar;
    this.el.weightPanel.classList.toggle('hidden', !show);
    if (!show) return;

    this.el.weight.textContent = fmtKg(weight);
    this.el.durability.textContent = String(durability);

    const ratio = durability > 0 ? weight / durability : 0;
    const pct = Math.min(100, ratio * 100);
    const fill = this.el.fill;
    fill.style.width = `${pct}%`;

    const hue = 140 - Math.min(1, ratio) * 140;
    fill.style.background = `hsl(${hue}, 74%, 52%)`;
    fill.style.color = `hsl(${hue}, 74%, 52%)`;

    let hint = '';
    let cls = '';
    if (weight <= 0) {
      hint = '';
    } else if (ratio > 1) {
      hint = 'Вес больше прочности — верёвка порвётся!';
      cls = 'danger';
    } else if (ratio >= 0.85) {
      hint = 'На пределе! Сматывай осторожно.';
      cls = 'danger';
    } else if (ratio >= 0.6) {
      hint = 'Тяжеловато, но верёвка держит.';
      cls = 'warn';
    } else {
      hint = '';
    }
    this.el.hint.textContent = hint;
    this.el.hint.className = 'weight-hint ' + cls;
  }

  setPull(mode, progress = 0) {
    const wrap = this.el.pullWrap;
    const btn = this.el.pullBtn;

    if (mode === 'hidden') {
      wrap.classList.add('hidden');
      return;
    }
    wrap.classList.remove('hidden');
    this.el.pullFill.style.width = `${Math.round(progress * 100)}%`;

    if (mode === 'ready') {
      btn.classList.remove('busy');
      btn.disabled = false;
      this.el.pullLabel.textContent = 'ТЯНУТЬ ВЕРЁВКУ';
    } else if (mode === 'busy') {
      btn.classList.add('busy');
      btn.disabled = true;
      this.el.pullLabel.textContent = `СМАТЫВАЕМ… ${Math.round(progress * 100)}%`;
    } else if (mode === 'strain') {
      btn.classList.add('busy');
      btn.disabled = true;
      this.el.pullLabel.textContent = 'ВЕРЁВКА ТРЕЩИТ…';
    }
  }

  openReset() {
    if (!this.el.resetModal) return;
    this.el.resetModal.classList.remove('hidden');
  }

  closeReset() {
    if (!this.el.resetModal) return;
    this.el.resetModal.classList.add('hidden');
  }

  toast(text, ms = 1700) {
    const el = this.el.toast;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('show'), ms);
  }
}
