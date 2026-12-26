// Все тексты игры и справки собраны здесь: меняй слова, не трогая код.
// Разметку в HTML-строках (kbd, strong, span) сохраняй, иначе кнопки и иконки сломаются.

const SHOVEL = '<span class="shovel-ico" aria-hidden="true"></span>';

// Картинки для карточек справки. Это SVG, а не текст: их можно заменить своими.
const GUIDE_ART = [
  `<svg viewBox="0 0 160 96" role="img" aria-label="Первый крокодиломорф на закате">
    <defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff8a3d"/><stop offset="1" stop-color="#5b2140"/></linearGradient></defs>
    <rect width="160" height="96" fill="url(#g1)"/>
    <circle cx="122" cy="28" r="17" fill="#ffe066" opacity=".9"/>
    <path d="M0 72 Q40 58 80 70 T160 64 V96 H0Z" fill="#251322"/>
    <g fill="#0f1f1a" stroke="#00f2ea" stroke-width="1.6" stroke-linejoin="round">
      <path d="M34 66 Q38 52 52 54 L72 58 L88 54 L104 60 Q110 64 104 68 L82 68 L62 72Z"/>
      <path d="M44 64 L40 78 L47 78 L51 66Z"/><path d="M64 66 L62 80 L69 80 L72 68Z"/>
      <path d="M78 65 L82 79 L89 79 L84 66Z"/><path d="M92 64 L101 76 L107 74 L99 62Z"/>
      <path d="M34 66 L18 60 L14 66 L34 72Z"/>
    </g>
    <circle cx="43" cy="59" r="2" fill="#ffe066"/>
    <path d="M10 84 H150" stroke="#ff4d6d" stroke-width="2" stroke-dasharray="4 6" opacity=".8"/>
  </svg>`,
  `<svg viewBox="0 0 160 96" role="img" aria-label="Древний крокодил быстро бежит на длинных ногах">
    <defs><linearGradient id="g2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0d3b52"/><stop offset="1" stop-color="#2a1445"/></linearGradient></defs>
    <rect width="160" height="96" fill="url(#g2)"/>
    <path d="M0 76 H160 V96 H0Z" fill="#1a1028"/>
    <path d="M8 38 H52 M4 50 H40 M14 62 H46" stroke="#00f2ea" stroke-width="3" stroke-linecap="round" opacity=".55"/>
    <g fill="#ffd166" stroke="#10151b" stroke-width="2" stroke-linejoin="round">
      <path d="M52 46 Q68 28 92 38 L112 44 L128 36 Q138 36 134 44 L116 52 L96 56 L70 54Z"/>
      <path d="M72 52 L64 74 L73 75 L82 54Z"/><path d="M88 54 L98 73 L107 70 L96 52Z"/>
      <path d="M60 50 L46 68 L53 72 L69 52Z"/><path d="M102 50 L116 66 L122 61 L108 48Z"/>
      <path d="M54 44 L34 36 L30 42 L52 50Z"/>
    </g>
    <circle cx="124" cy="39" r="2.4" fill="#ff4d6d"/>
    <path d="M28 84 Q80 78 132 84" stroke="#ffe066" stroke-width="2" fill="none" stroke-dasharray="2 7" stroke-linecap="round"/>
  </svg>`,
  `<svg viewBox="0 0 160 96" role="img" aria-label="Гигантский дейнозух у воды">
    <defs><linearGradient id="g3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f1747"/><stop offset="1" stop-color="#0a2630"/></linearGradient></defs>
    <rect width="160" height="96" fill="url(#g3)"/>
    <circle cx="34" cy="24" r="14" fill="#ff8a3d" opacity=".85"/>
    <path d="M0 66 Q36 58 72 66 T160 62 V96 H0Z" fill="#0b6672"/>
    <path d="M0 74 Q34 68 70 74 T160 72" stroke="#9cecff" stroke-width="2" fill="none" opacity=".6"/>
    <path d="M112 62 L118 40 L124 58 L130 44 L136 62Z" fill="#251322"/>
    <g fill="#4f7a48" stroke="#10151b" stroke-width="2.2" stroke-linejoin="round">
      <path d="M30 70 Q42 38 86 34 L120 36 Q140 38 156 46 L128 52 L94 56 Q60 64 42 74Z"/>
      <path d="M54 63 Q64 54 78 58 L70 66Z M80 55 Q94 48 108 51 L100 59Z" fill="#f4f7f8"/>
    </g>
    <path d="M58 58 L62 66 L66 57 M84 50 L88 58 L92 49" stroke="#f4f7f8" stroke-width="2" fill="none" stroke-linecap="round"/>
    <circle cx="134" cy="41" r="2.6" fill="#ffe066"/>
  </svg>`,
  `<svg viewBox="0 0 160 96" role="img" aria-label="Астероид и крокодил, уходящий под воду">
    <defs><linearGradient id="g4" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff4d6d"/><stop offset=".55" stop-color="#5b1638"/><stop offset="1" stop-color="#07131c"/></linearGradient></defs>
    <rect width="160" height="96" fill="url(#g4)"/>
    <path d="M18 8 L78 60" stroke="#ffe066" stroke-width="7" stroke-linecap="round" opacity=".35"/>
    <path d="M20 8 L78 60" stroke="#fff6d6" stroke-width="3" stroke-linecap="round"/>
    <circle cx="84" cy="65" r="12" fill="#ffe066"/>
    <circle cx="88" cy="62" r="3" fill="#ff8a3d"/><circle cx="80" cy="69" r="2" fill="#ff8a3d"/>
    <path d="M0 76 Q40 68 80 76 T160 72 V96 H0Z" fill="#0b6672"/>
    <path d="M0 74 Q36 68 70 74 T160 70" stroke="#9cecff" stroke-width="2" fill="none" opacity=".6"/>
    <g fill="#2d6a3e" stroke="#10151b" stroke-width="2" stroke-linejoin="round">
      <path d="M52 80 Q64 64 92 68 L116 72 L130 66 Q136 70 128 76 L106 80 L78 84Z"/>
      <path d="M64 72 L56 84 L63 85 L72 74Z"/><path d="M84 76 L88 86 L95 86 L92 76Z"/>
    </g>
    <circle cx="122" cy="70" r="2" fill="#ffe066"/>
    <path d="M112 88 Q128 82 148 88" stroke="#00f2ea" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  </svg>`,
];

export const TEXTS = {
  meta: {
    title: 'КРОКОПАТА, стрим из зоопарка',
    description: 'КРОКОПАТА, прямой эфир из зоопарка: тиктокер с лопатой против крокодилов. Набирай просмотры, пока тебя не съели.',
  },

  a11y: {
    game: 'Игровое поле КРОКОПАТА',
    pause: 'Пауза',
    muteOn: 'Включить звук',
    muteOff: 'Выключить звук',
    muteTitle: 'Звук (M)',
    trailer: 'Трейлер КРОКОПАТЫ',
    skip: 'Пропустить',
    close: 'Закрыть',
    qteDodge: 'Уворот',
    btnSwing: 'Лопата: бонк, песок и бросок',
    btnSneak: 'Присесть',
  },

  title: {
    handle: '@krokopata_live',
    live: 'LIVE',
    leadHtml: 'Хайп на крокодилах. <strong>Снимаю с хоуми, пока не сожрут.</strong>',
    start: 'В ЭФИР ▶',
    startKey: 'Enter',
    help: '❓ УПРАВЛЕНИЕ',
    guide: '📖 СПРАВКА',
    trailer: '🎬 ОБУЧЕНИЕ',
    bestLabel: '🏆 Рекорд:',
    footTikTok: 'TikTok: @krokopata_live ↗',
    footTags: '#крокопата #эфир',
  },

  // Короткая шпаргалка: одна кнопка делает всё по ситуации
  controls: {
    aria: 'Управление',
    ariaTouch: 'Управление на телефоне',
    desktop: [
      { ico: '🕹️', key: 'WASD + МЫШЬ', text: 'беги и целься' },
      { ico: 'shovel', key: 'ЛКМ', text: 'бонк, песок и бросок' },
    ],
    touch: [
      { ico: '🕹️', key: 'ДЖОЙСТИК', text: 'беги и целься' },
      { ico: 'shovel', key: 'ЛОПАТА', text: 'бонк, песок и бросок' },
    ],
  },

  guide: {
    kicker: '@krokopata_live · познавательный',
    stamp: '30 СЕКУНД',
    title: 'КТО ТАКИЕ КРОКОДИЛЫ?',
    lead: 'Они старше динозавров, пережили все возможные вымирания, а теперь некоторые из них обитают в зоопарке и крайне этим недовольны. Восемь фактов о крокодилах и их древних родственниках:',
    steps: [
      {
        era: 'ТРИАС',
        when: '230 млн лет назад',
        title: 'СТАРТ НА 4 ЛАПАХ',
        text: 'Первые крокодиломорфы были размером с кошку. Юркие, сухопутные и почти ничем не напоминающие ужасных монстров.',
        art: GUIDE_ART[0],
      },
      {
        era: 'ЮРА',
        when: '200 млн лет назад',
        title: 'НАЗЕМНЫЕ СУЕТОЛОГИ',
        text: 'Длинные ноги, лёгкое тело, быстрый бег. Берега водоёмов приютили крокодилов и превратили их в чудовищ намного позже.',
        art: GUIDE_ART[1],
      },
      {
        era: 'МЕЛ',
        when: '100 млн лет назад',
        title: 'ТЕРМИНАТОР ТИРЕКСОВ',
        text: 'Дейнозух размером 10 метров охотился на динозавров у воды. В морях плавали крокодилы с ластами и рыбьим хвостом.',
        art: GUIDE_ART[2],
      },
      {
        era: '66 МЛН ЛЕТ НАЗАД',
        when: 'АСТЕРОИД',
        title: 'ДИВНЫЙ НОВЫЙ МИР',
        text: 'Динозавры вымерли, но крокодилы выжили. Кого ещё переживут эти машины смерти???',
        art: GUIDE_ART[3],
      },
    ],
    facts: [
      { ico: '🐊', title: '25 видов', text: 'Настоящие крокодилы, аллигаторы, кайманы и гавиалы.' },
      { ico: '🦷', title: '3000 зубов', text: 'Вырастают за жизнь. Жевать крокодил не умеет.' },
      { ico: '💪', title: '3 тонны', text: 'Сжимает пасть страшно, да и сам не красавец.' },
      { ico: '🏃', title: '17 км/ч', text: 'Рывок на суше. В воде до 30 км/ч, но быстро выдыхается.' },
      { ico: '🦕', title: '230 млн лет', text: 'Крокодилы появились раньше динозавров и пережили их.' },
      { ico: '🦖', title: 'Дейнозух', text: '10-метровый крокодил мелового периода охотился на динозавров.' },
      { ico: '🌊', title: 'Морские родичи', text: 'У древних крокодилов были ласты и рыбьи хвосты.' },
      { ico: '🐦', title: 'Родня птицам', text: 'Крокодилы ближе к птицам, чем к ящерицам.' },
    ],
    note: 'В дикой природе держись от крокодилов подальше. В вольере КРОКОПАТЫ правило проще: бей первым, пока пасть не открылась.',
    close: 'ВСЁ ПОНЯТНО',
  },

  hud: {
    views: 'Просмотры',
    objectiveLabel: '🌊 В бассейн',
    onLand: 'на суше',
    health: 'Здоровье',
    shovel: 'Лопата',
    ready: 'ГОТОВ',
    lockHint: 'Кликни по полю, чтобы целиться',
    pauseTitle: 'Пауза',
    sand: {
      poop: 'ГОВНО',
      sand: 'ПЕСОК',
      empty: 'ПУСТО',
      cooldown: (s) => `${s}с`,
    },
    stealth: {
      sneak: '🤫 ТИХО: ×2',
      noise: '🔊 ШУМНО!',
    },
    tutorial: {
      day: {
        title: '🐊 ОКНО ПАСТИ',
        stepsHtml: '<span><b>😮</b> пасть открыл → бей или кидай</span><span><kbd>ЛКМ</kbd> по песку ' + SHOVEL + ' → ещё раз бросок в пасть</span>',
      },
      night: {
        title: '🤫 НОЧЬ: ТИХО = ×2',
        stepsHtml: '<span><kbd>SHIFT</kbd> присесть</span><span><kbd>ЛКМ</kbd> 😴 спящему → ×2</span>',
      },
    },
    aim: {
      dig: 'ЛКМ: ПЕСОК',
      digMobile: 'ЛОПАТА: ПЕСОК',
      scoop: 'ЧЕРПНУТЬ',
      crit: (word) => `КРИТ / ${word}`,
      sneak: 'ТИХИЙ!',
      poop: 'ГОВНО!',
      sand: 'ПЕСОК!',
    },
    labels: {
      windup: 'КУСЬ ЧЕРЕЗ МГНОВЕНИЕ',
      lunge: 'КУСЬ!',
      recover: 'ПРОЗЕВАЛ, БЕЙ!',
      stir: 'ПРОСЫПАЕТСЯ…',
      stunnedOpen: 'В АУТЕ · ПАСТЬ ОТКРЫТА',
      stunned: 'В АУТЕ',
      flee: 'УДИРАЕТ! ЛОВИ!',
      sleep: 'СПИТ · Z-z-z',
    },
  },

  announce: {
    shift: (n) => `РОЛИК ${String(n).padStart(2, '0')}`,
    nightTag: 'НОЧЬ',
  },

  qte: {
    mouseKey: 'ЛКМ',
    dodge: 'УВОРОТ!',
    pressMobile: 'ЖМИ ЛОПАТУ',
    pressDesktop: 'ЖМИ!',
    late: 'ПОЗДНО!',
    early: 'РАНО!',
    failed: 'НЕ УСПЕЛ',
    counter: 'КОНТРАТАКА!',
    pressCounterMobile: 'ЖМИ ЕЩЁ РАЗ',
    pressCounterDesktop: 'ЕЩЁ РАЗ!',
    clean: 'ЧИСТО!',
    noCounter: 'БЕЗ КОНТРАТАКИ',
    counterToast: 'КОНТРАТАКА! ⛏️',
    counterBonus: 'КОНТРАТАКА',
  },

  popups: {
    sandLoaded: 'ПЕСОК НАБРАН!',
    sandLoadedSubPc: 'ЛКМ ещё раз, швырнуть в пасть',
    sandLoadedSubMobile: 'лопата ещё раз, швырнуть в пасть',
    scoopSub: (pts, key) => `+${pts}  жми ${key} ещё раз`,
    scoopToast: 'Куча на лопате! ⛏️',
    critTag: '  КРИТ ×2',
    sneakTag: '  ТИХИЙ ×2',
    chaseTag: '  ДОГОН!',
    poopBonkTag: '  ГОВНО-БОНК',
    bossFleeTag: '  БОСС УХОДИТ!',
    angryTag: '  ЗЛИТСЯ',
    chaseToast: 'ДОГОН! ⛏️',
    poopBonkToast: 'ГОВНО-БОНК! 💩',
    critToast: 'КРИТ! 🔥',
    bonkToast: 'БОНК! ⛏️',
    poopFaceTag: '  ГОВНО В ПАСТЬ!',
    bossDownTag: '  БОСС ПОВЕРЖЕН!',
    poopFaceToast: 'ГОВНО В ПАСТЬ! 💩',
    sandFaceToast: 'ПЕСОК В ПАСТЬ! 🏖️',
    faceTag: '  В ХАРЮ!',
    stinkTag: '  ВОНЬ ДОБИЛА!',
    stinkToast: 'ВОНЬ ДОБИЛА КРОКОДИЛА! 💩',
    poopFaceToast2: 'ГОВНО В ХАРЮ! 💩',
    needOpenMouth: 'нужна открытая пасть',
    toPool: (pts) => `+${pts}  в бассейн`,
    crocDownToast: 'МИНУС КРОКОДИЛ, ПЛЮС ПРОСМОТРЫ! 🐊',
    missWindow: 'ПРОЗЕВАЛ, БЕЙ!',
    bite: 'КУСЬ!',
    damage: (d) => `−${d} здоровья`,
  },

  death: {
    operatorName: 'оператор',
    operatorLines: [
      [0.3, 'я же говорил, не лезь к ним!'],
      [1.5, 'всё, всё, я сваливаю!'],
      [2.8, 'ты мне за камеру заплатишь!'],
    ],
    operatorEaten: 'ОПЕРАТОРА ТОЖЕ СЪЕЛИ!',
    gameoverTitle: 'ЭФИР ОБОРВАН!',
    gameoverLead: (shift, shiftName, poops) =>
      `Ролик ${shift} · «${shiftName}». ${poops > 0 ? 'Говно-бонков: ' + poops + '. ' : ''}Чат требует ещё дубль.`,
    result: {
      newBest: 'НОВЫЙ РЕКОРД!',
      top: 'В ТОПЕ!',
      leads: {
        clean: 'Чисто! Крокодилы не поняли, что стрим уже в топе.',
        flawless: 'Ни царапины. Чат в восторге, алгоритм в шоке.',
        crits: 'Криты по пасти решают: чат сходит с ума.',
        balanced: 'Лопата и песок, идеальный дуэт. Видос разлетится.',
        hard: 'Одна лопата против всех. Жёстко.',
        sand: 'Песок и дипломатия. Крокодилы уважают.',
        oneBite: 'Один укус для драмы.',
      },
      badge: 'ЛЕГЕНДА ТИКТОКА',
      next: (n) => `СЛЕДУЮЩИЙ РОЛИК ${String(n).padStart(2, '0')} ▶ <span class="btn__key">Enter</span>`,
      stats: {
        time: '⏱ Время',
        views: '👁 Просмотры',
        bonks: 'Бонки',
        sand: '⛱️ Песок в пасть',
        combo: '🔥 Комбо',
        bonus: '❤️ Бонус HP',
        shift: '🎬 Ролик',
        sent: '🌊 В бассейн',
      },
      total: 'Всего просмотров',
    },
  },

  pause: {
    title: 'ПАУЗА',
    resumeHtml: '▶ СМОТРЕТЬ <span class="btn__key">Enter</span>',
    restart: '↻ ЗАНОВО',
    menu: '🏠 МЕНЮ',
  },

  resultScreen: {
    stampTop: 'В ТОПЕ!',
    title: 'ЭФИР ЗАВЕРШЁН!',
    watch: '📹 ВИДЕО ДЛЯ TIKTOK',
    menu: '🏠 МЕНЮ',
    nextSuffix: ' <span class="btn__key">Enter</span>',
  },

  gameover: {
    kickerSuffix: ' · эфир прерван',
    title: 'ТЕБЯ СЪЕЛИ',
    watch: '📹 ВИДЕО ДЛЯ TIKTOK',
    retryHtml: 'ЕЩЁ ДУБЛЬ ▶ <span class="btn__key">Enter</span>',
    menu: '🏠 МЕНЮ',
  },

  clip: {
    kicker: '@krokopata_live · эфир',
    title: 'ТВОЙ РОЛИК',
    optHud: 'С ИНТЕРФЕЙСОМ',
    optClean: 'БЕЗ ИНТЕРФЕЙСА',
    collecting: 'Собираем ролик для TikTok...',
    error: 'Видео не записалось. Попробуй ещё дубль.',
    metaSize: 'МБ',
    download: '⬇ СКАЧАТЬ ДЛЯ TIKTOK',
    close: '← НАЗАД',
    link: 'Выложи ролик в TikTok: @krokopata_live ↗',
  },

  rotate: {
    title: 'ПОВЕРНИ ТЕЛЕФОН',
    sub: 'Крокопата играется только лёжа на боку. Кнопки и джойстик уже ждут.',
  },

  cutscenes: {
    intro: [
      {
        shot: 'intro1',
        kicker: '06:40 · LIVE',
        chapter: 'РОЛИК 01',
        title: 'ЗАЛЕЗ В ВОЛЬЕР',
        text: 'Камера включена. Чат уже смотрит.',
      },
      {
        shot: 'intro2',
        kicker: 'ПРАВИЛА ХАЙПА',
        chapter: 'ЭКШЕН!',
        title: 'СНИМАЙ ВСЁ',
        text: '⛏️ ЛКМ: бонк, песок и бросок · 🎯 в слоу-мо: ЛКМ · 🤫 SHIFT',
      },
    ],
    boss: [
      {
        shot: 'boss1',
        kicker: 'ТОП-КРОКОДИЛ',
        chapter: 'РОЛИК 03',
        title: 'ГЕНА ГЕННАДЬЕВИЧ',
        text: 'Толстая шкура. Открывает пасть: туда песком или ⛏️.',
      },
    ],
    night: [
      {
        shot: 'night1',
        kicker: '23:40 · LIVE',
        chapter: 'НОЧНОЙ СТРИМ',
        title: 'ОНИ СПЯТ. ТЫ НЕТ',
        text: '🤫 SHIFT присесть · 😴 спящего бей первым · 🔊 шум будит',
      },
    ],
    next: 'ДАЛЬШЕ ▶',
    go: 'ПОШЛИ! ▶',
  },

  shifts: [
    'Залаз в вольер',
    'Ночной стрим',
    'Босс на связи',
    'Сонный час',
    'Хайп в вольере',
    'Свет выключили',
    'Вольер в огне',
    'Последний дубль',
  ],

  crocNames: [
    'Гена', 'Клавдия', 'Борис', 'Люся', 'Аркадий', 'Зина', 'Толян', 'Марго',
    'Фёдор', 'Снежана', 'Кузя', 'Роза', 'Тоня', 'Гоша', 'Лариса',
    'Барсик', 'Мурка', 'Чебурашка', 'Шрек', 'Дракоша', 'Годзилла', 'Крок',
    'Патрик', 'Джордж', 'Матильда', 'Вася', 'Петя', 'Катя', 'Оля', 'Маша',
    'Димон', 'Лёха', 'Света', 'Наташа', 'Игорь', 'Олег', 'Саша',
	"Егор", "Лера", "Ксения", "Сергей", "Пашка", "Иосиф", "Петрушка",
	"Веган", "Жопич", "Огурчик", "Шкет", "Баклан", "Бендер", "Морфеус"
  ],
  bossName: 'Гена Геннадьевич',

  viewerNames: [
    'shovel_god', 'krok_fan_228', 'lolita_2007', 'zalipator', 'mama_v_kurse',
    'den4ik_zoo', 'tihiy_bonk', 'pool_watcher', 'pops_ohoho', 'kaban_zritel',
    'anon_iz_chata', 'sasha_plushka', 'grib_lesnoy', 'krot_ivan', 'kefir_v_tube',
    'zritel_777', 'sumka_s_edoy', 'boss_gena_fan', 'ooo_vatrushka', 'turist_pasha',
  ],
  viewerColors: ['#8be9fd', '#ffb86c', '#bd93f9', '#50fa7b', '#ff79c6', '#f1fa8c', '#7dd3fc', '#fdba74'],
  autoChat: [
    'ааа он идёт!', 'лопата имба', 'жаль крокодила', 'плюс в карму',
    'давай по пасти!', 'готовь песок!', 'чёрт, близко!', 'жёстко',
    'стрим года', 'а кучки вкусные?', 'крокодил недоволен', 'в слоу-мо не зевай!',
    'это легально?', 'уже репостнул', 'ещё раз по башке!', 'в чате пахнет',
    'кто видел эту лопату?', 'зрители ликуют', 'алгоритм, покажи всем!', 'бонк!',
    'он мимо проплыл, не считается', 'этот зелёный грустный',
    'гена, отомсти!', 'закинь кого-нибудь в бассейн', 'ночью страшнее',
    'камера трясётся, мне нравится', 'ставлю лайк за хруст', 'песок это классика',
	"го в майн", "это лучше аниме", "вы мои кумиры", "я там был с экскурсией"
  ],

  // Друг за камерой: короткие реплики в чат и озвучку. Между репликами держится пауза.
  operator: {
    cooldown: 3.2,
    rate: 1.16,
    pitch: 1.08,
    lines: {
      start: ['вы готовы, дети?', 'пошёл, пошёл, пошёл!', 'чё каво сучара!', "ну чё народ? погнали нах!", "братка, жги!!!", "всем разойтись!", "человек лопата вернулся!"],
      climb: ['он реально это сделает!', 'я снимаю!', "бро, это залетит!", "хэштег крокохайп", "сделай сальтуху", "босс вольера", "батя в здании!"],
      night: ['ночной эфир, потише!', 'темно, как в жопе крокодила...', "тишины!", "по стелсу", "тссс"],
      loaded: ['готово - швыряй!', 'м-м, вкусняшка!', "давай прямо в пасть!"],
      bonk: ['вот это бонк!', 'слышал?', "прям по башке!"],
      crit: ['ай лев', 'кританул!', 'минус крокодил!', "воу, полегче", 'так его!'],
      sneak: ['не ожидал?', 'богатырский сон', "ля ты крыса"],
      sand: ['жри песок!!!', 'сухарики хрустеам', 'дал ему на клык!'],
      poop: ['фу бля!', 'чат визжит!', 'вонь на весь вольер!', "сладкий хлеб, братишка"],
      hurt: ['ДИМОООООН!', 'бейся, гладиатор...', 'не подставляйся!', "тик ток такое не пропустит"],
      lowHp: ['соберись, тряпка!', "врача, врача, позовите врача"],
      combo: ['пошла жара!', 'ебашь комбуху!'],
      counter: ['слоу-мо и контратака, это в топ!', 'вот за это и снимаем!'],
      win: ['ролик готов, уходим красиво!', 'вот это дубль, заливаю!', "вот это прикол!", "я заснял, я заснял!", "пацаны обзавидуются...", "валим, валим!", "ай, красавчик!"],
    },
  },

  tiktok: {
    live: 'LIVE',
    viewers: ' зрителей',
    follow: 'Подписаться',
    descHtml: 'залез в вольер ради хайпа <span class="shovel-ico" aria-hidden="true"></span>🐊 <b>#крокопата</b> <b>#эфир</b>',
    soundOriginal: 'оригинальный звук',
    soundNight: 'ночной эфир · krokopata_live',
    operatorName: 'оператор',
    climbLines: [
      'я на заборе, снимаю!',
      'ааа, не подходи!',
    ],
  },

  popupWords: {
    bonk: ['ХЛОБЫСЬ!', 'БОНК!', 'ХРЯСЬ!', 'ШЛЁП!', 'БАМ!', 'БОНЬК!', 'ЧПОК!', 'ХЛОБ!'],
    crit: ['БОНК В ЧЕЛЮСТЬ!', 'КРИТ-БОНК!', 'БОНК-БОНК!', 'ХЛОБЫСЬ ПО ПАСТИ!'],
    sand: ['ПЕСОК В ПАСТЬ!', 'ПЕСОЧНЫЙ ОБЕД!', 'ХРУМ-ХРУМ!', 'ПОЛНЫЙ РОТ!'],
    miss: ['ПЫХ!', 'МИМО!', 'В ГЛАЗА!', 'ПЕСОЧНАЯ АТАКА!'],
    water: ['БУЛЬК!', 'В ВОДУ!', 'ПЛЮХ!'],
    dodge: ['МИМО!', 'УВЕРНУЛСЯ!', 'НЕ СЕГОДНЯ!', 'ЗУБЫ В ВОЗДУХЕ!'],
    chase: ['ДОГНАЛ!', 'ПО ПЯТАМ!', 'НЕ УЙДЁШЬ!', 'БЕГИ, БЕГИ!'],
    sneak: ['ТИХИЙ БОНК!', 'ШЁПОТОМ ПО МОРДЕ!', 'СПЯЩИЙ НЕ ПОНЯЛ!'],
    scoop: ['ПОДДЕТО!', 'КУЧА НА ЛОПАТЕ!', 'ЧЕРПНУЛ!'],
    poop: ['ГОВНО-БОНК!', 'ВОНЮЧИЙ ХЛОБЫСЬ!', 'ФУУУ! ОТБИРАЕТ!'],
    counter: ['КОНТРАТАКА!', 'ОБРАТКА!', 'ПОЛУЧИ!', 'НА ЛОПАТЕ!'],
    flee: ['СДАЮСЬ!', 'ВСЁ, ПЛЫВУ!', 'НЕ БЕЙ, Я В ВОДУ!', 'ТРУБА, СДАЮСЬ!'],
  },

  trailer: {
    card: {
      kicker: 'Инструкция по выживанию',
      title: 'Как не стать обедом',
      sub: 'Крокодилы · 22 секунды',
      foot: 'КРОКОПАТА',
    },
    mark: 'Инструктаж диктора',
    skip: 'Пропустить ✕',
    // Реплики диктора: from/to в секундах трейлера, tag это плашка слева
    cues: [
      { from: 0.1, to: 1.5, tag: 'ЗАЦЕП', line: 'Крокодил быстрее, чем кажется.' },
      { from: 1.6, to: 3.7, tag: 'ПРАВИЛО 1', line: 'Не подходи к нему спереди.' },
      { from: 3.75, to: 5.95, tag: 'ФАКТ', line: 'Спереди у него только пасть и рывок.' },
      { from: 6.1, to: 8.4, tag: 'ПРИЁМ 1', line: 'Открыл пасть? Засыпь её песком.' },
      { from: 8.45, to: 11.5, tag: 'ПРИЁМ 2', line: 'Пока трясёт головой, готовь лопату.' },
      { from: 11.7, to: 13.9, tag: 'ПРИЁМ 3', line: 'Рывок в сторону. Он промахнулся.' },
      { from: 13.95, to: 16.9, tag: 'ПРИЁМ 4', line: 'И хлопок по носу. Лопата решает.' },
      { from: 17.1, to: 19.3, tag: 'ПРИЁМ 5', line: 'Не хочешь драться? Гони его в бассейн.' },
      { from: 19.35, to: 21.7, tag: 'ИТОГ', line: 'Крокодил в воде, ролик в топе.' },
    ],
    end: {
      kicker: 'Правила простые',
      lead: 'Лопата в руки, и в эфир. Крокодилы уже ждут.',
      voice: 'Правила простые. Лопата в руки, и в эфир.',
      play: '▶ В ЭФИР',
      menu: '← В МЕНЮ',
    },
  },
};

// Точечная запись текста по пути вида "title.start" или "guide.kicker".
function setPath(obj, path, value) {
  const keys = path.split('.');
  let cur = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    if (!cur || typeof cur !== 'object') return false;
    cur = cur[keys[i]];
  }
  if (!cur || !(keys[keys.length - 1] in cur)) return false;
  cur[keys[keys.length - 1]] = value;
  return true;
}

function onText(el, value) {
  if (value == null) return;
  if (typeof value === 'function') el.textContent = value(el);
  else el.textContent = String(value);
}

function onHtml(el, value) {
  if (value == null) return;
  if (typeof value === 'function') el.innerHTML = value(el);
  else el.innerHTML = String(value);
}

function renderControlGrid(grid, cards) {
  if (!grid) return;
  grid.replaceChildren();
  for (const card of cards) {
    const item = document.createElement('div');
    item.className = 'control-card' + (card.ico === 'shovel' ? ' control-card--hot' : '');
    const ico = document.createElement('b');
    ico.className = 'control-card__ico';
    if (card.ico === 'shovel') ico.innerHTML = SHOVEL;
    else ico.textContent = card.ico;
    const key = document.createElement('kbd');
    key.textContent = card.key;
    const label = document.createElement('span');
    label.textContent = card.text;
    item.append(ico, key, label);
    grid.appendChild(item);
  }
}

function renderControls(root) {
  const panel = root.querySelector('#controlsPanel');
  if (!panel) return;
  const grids = panel.querySelectorAll('.controls-grid');
  if (grids[0]) renderControlGrid(grids[0], TEXTS.controls.desktop);
  if (grids[1]) renderControlGrid(grids[1], TEXTS.controls.touch);
}

function renderGuide(root) {
  const cards = root.querySelector('#guideCards');
  if (cards) {
    cards.replaceChildren();
    for (const step of TEXTS.guide.steps) {
      const item = document.createElement('article');
      item.className = 'guide-card';
      item.innerHTML =
        `<div class="guide-card__art">${step.art}</div>` +
        `<div class="guide-card__body">` +
        `<div class="guide-card__meta"><span class="guide-card__era">${step.era}</span><span class="guide-card__when">${step.when}</span></div>` +
        `<h3 class="guide-card__title">${step.title}</h3>` +
        `<p class="guide-card__text">${step.text}</p>` +
        `</div>`;
      cards.appendChild(item);
    }
  }
  const facts = root.querySelector('#guideFacts');
  if (facts) {
    facts.replaceChildren();
    for (const fact of TEXTS.guide.facts) {
      const item = document.createElement('div');
      item.className = 'guide-fact';
      item.innerHTML = `<b class="guide-fact__ico" aria-hidden="true">${fact.ico}</b><p><b>${fact.title}</b> ${fact.text}</p>`;
      facts.appendChild(item);
    }
  }
}

// Применяет тексты к разметке: data-text, data-html, data-aria-label, data-title.
export function applyTexts(root = document) {
  if (!root) return;
  const doc = root.ownerDocument || root;
  doc.title = TEXTS.meta.title;
  const desc = doc.querySelector('meta[name="description"]');
  if (desc) desc.setAttribute('content', TEXTS.meta.description);

  root.querySelectorAll('[data-text]').forEach((el) => {
    const value = el.dataset.text.split('.').reduce((o, k) => (o == null ? undefined : o[k]), TEXTS);
    onText(el, value);
  });
  root.querySelectorAll('[data-html]').forEach((el) => {
    const value = el.dataset.html.split('.').reduce((o, k) => (o == null ? undefined : o[k]), TEXTS);
    onHtml(el, value);
  });
  root.querySelectorAll('[data-aria-label]').forEach((el) => {
    const value = el.dataset.ariaLabel.split('.').reduce((o, k) => (o == null ? undefined : o[k]), TEXTS);
    if (typeof value === 'string') el.setAttribute('aria-label', value);
  });
  root.querySelectorAll('[data-title]').forEach((el) => {
    const value = el.dataset.title.split('.').reduce((o, k) => (o == null ? undefined : o[k]), TEXTS);
    if (typeof value === 'string') el.setAttribute('title', value);
  });

  renderControls(root);
  renderGuide(root);
}

export { SHOVEL as SHOVEL_ICO, setPath };
