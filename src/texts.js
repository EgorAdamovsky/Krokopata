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
  `<svg viewBox="0 0 160 96" role="img" aria-label="Древняя рыба выбирается из воды на берег">
    <defs><linearGradient id="g5" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b6178"/><stop offset="1" stop-color="#10233f"/></linearGradient></defs>
    <rect width="160" height="96" fill="url(#g5)"/>
    <path d="M0 58 Q28 50 56 58 T112 56 T160 58 V96 H0Z" fill="#12405a" opacity=".85"/>
    <path d="M0 64 Q34 58 68 64 M96 62 Q126 56 160 62" stroke="#9cecff" stroke-width="2" fill="none" opacity=".6"/>
    <path d="M0 80 Q50 70 92 78 T160 74 V96 H0Z" fill="#c98a4b"/>
    <g fill="#2fa3b8" stroke="#d9fbff" stroke-width="1.8" stroke-linejoin="round">
      <path d="M22 56 Q48 36 84 44 L108 50 Q124 52 140 46 Q132 60 108 62 L82 64 Q50 68 22 56Z"/>
      <path d="M24 55 L8 42 L12 58 L8 68 L26 60Z"/>
      <path d="M62 42 L74 30 L78 44Z"/>
      <path d="M58 62 L52 78 L60 80 L68 64Z"/><path d="M78 63 L86 78 L94 76 L86 62Z"/>
    </g>
    <circle cx="106" cy="52" r="2.4" fill="#ffe066"/>
    <path d="M126 50 Q134 54 140 50" stroke="#0a2630" stroke-width="2" fill="none"/>
    <path d="M112 20 Q118 14 124 20 M118 28 Q126 22 134 28" stroke="#9cecff" stroke-width="2" fill="none" stroke-linecap="round" opacity=".7"/>
  </svg>`,
  `<svg viewBox="0 0 160 96" role="img" aria-label="Небольшой архозавр на суше в пермском периоде">
    <defs><linearGradient id="g6" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3c1b55"/><stop offset="1" stop-color="#b34e2e"/></linearGradient></defs>
    <rect width="160" height="96" fill="url(#g6)"/>
    <circle cx="126" cy="26" r="15" fill="#ffd166" opacity=".9"/>
    <path d="M0 68 Q40 58 80 66 T160 62 V96 H0Z" fill="#2a1626"/>
    <path d="M8 76 L28 54 L34 76Z M140 74 L146 50 L154 74Z" fill="#170d1c"/>
    <g fill="#3f8a5a" stroke="#ffe066" stroke-width="1.7" stroke-linejoin="round">
      <path d="M36 64 Q48 46 76 52 L98 58 L118 50 Q130 52 124 60 L104 66 L82 70Z"/>
      <path d="M44 64 L34 80 L42 82 L52 66Z"/><path d="M66 68 L64 84 L72 84 L74 68Z"/>
      <path d="M84 68 L86 84 L94 84 L92 66Z"/><path d="M102 64 L112 78 L119 75 L108 62Z"/>
      <path d="M38 62 L18 54 L14 60 L36 68Z"/>
    </g>
    <circle cx="116" cy="56" r="2.2" fill="#ff4d6d"/>
    <path d="M122 60 L130 62 L123 64Z" fill="#ffe066"/>
  </svg>`,
  `<svg viewBox="0 0 160 96" role="img" aria-label="Птица в небе и крокодил в воде: ближайшие родственники">
    <defs><linearGradient id="g7" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#00a8c0"/><stop offset=".6" stop-color="#ff8a5b"/><stop offset="1" stop-color="#2a1430"/></linearGradient></defs>
    <rect width="160" height="96" fill="url(#g7)"/>
    <circle cx="36" cy="30" r="13" fill="#ffe066" opacity=".9"/>
    <g fill="none" stroke="#fff6d6" stroke-width="2.6" stroke-linecap="round">
      <path d="M86 26 Q94 18 102 26 Q110 18 118 26"/>
      <path d="M116 40 Q121 35 126 40 Q131 35 136 40" stroke-width="2"/>
    </g>
    <path d="M0 66 Q36 60 72 66 T160 62 V96 H0Z" fill="#0b6672"/>
    <path d="M0 68 Q36 62 72 68" stroke="#9cecff" stroke-width="2" fill="none" opacity=".6"/>
    <g fill="#2d6a3e" stroke="#10151b" stroke-width="2" stroke-linejoin="round">
      <path d="M34 80 Q48 64 78 68 L104 72 L122 66 Q130 68 122 76 L102 80 L72 86Z"/>
      <path d="M58 76 L50 86 L57 88 L66 78Z"/>
    </g>
    <path d="M96 73 L122 73" stroke="#f4f7f8" stroke-width="2" stroke-dasharray="2 3"/>
    <circle cx="114" cy="70" r="2.2" fill="#ffe066"/>
    <path d="M64 86 Q82 80 104 84 Q128 88 152 82" stroke="#ffe066" stroke-width="2" fill="none" stroke-linecap="round" opacity=".7"/>
  </svg>`,
];

export const TEXTS = {
  meta: {
    title: 'КРОКОПАТА, live из зоопарка',
    description: 'КРОКОПАТА, live из зоопарка: лопата против крокодилов. Хайпуй, пока не сожрали!',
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
    leadHtml: 'Лопата vs крокодилы. <strong>Хайпую, пока не сожрут.</strong>',
    start: 'В ЭФИР ▶',
    startKey: 'Enter',
    help: '❓ УПРАВЛЕНИЕ',
    guide: '📖 СПРАВКА',
    trailer: '🎬 ОБУЧЕНИЕ',
    bestLabel: '🏆 Рекорд:',
    footTikTok: 'TikTok: @krokopata_live ↗',
    footTags: '#крокопата #эфир #хайп #пета',
  },

  // Режимы игры: игрок сам выбирает, во что играть. Ночь больше не включается по чётным сменам,
  // она осталась там, где действительно нужна: в селфи со спящими и у ночного босса.
  modes: {
    aria: 'Режим игры',
    descLabel: 'РЕЖИМ',
    button: 'В ЭФИР ▶',
    list: {
      normal: {
        chip: '🎬 ОБЫЧНЫЙ',
        name: 'ОБЫЧНЫЙ ЭФИР',
        desc: 'Загони всех крокодилов в бассейн. На каждый третий забег придёт босс вольера.',
      },
      eggs: {
        chip: '🥚 ЯЙЦА',
        name: 'КРАЖА ЯИЦ',
        desc: 'Собери все яйца и перепродай барыгам, пока тупые крокодилы не очухались.',
      },
      selfie: {
        chip: '🤳 СЕЛФИ',
        name: 'СЕЛФИ С КРОКОДИЛОМ',
        desc: 'Ночное рандеву: подкрадись к спящему крокодилу, наведи камеру и сделай хайповую фотку.',
      },
      sand: {
        chip: '🏖️ ПЕСОК',
        name: 'ТОЛЬКО ПЕСОК',
        desc: 'Лопата на грани: бить нельзя, но можно бросать песок.',
      },
      poop: {
        chip: '💩 ГОВНО',
        name: 'ТОЛЬКО ГОВНО',
        desc: 'Лопата на грани: бить нельзя, но можно бросать говно.',
      },
      boss: {
        chip: '👑 БОСС',
        name: 'ВЕНДЕТТА',
        desc: 'Всего один крокодил, зато какой: у каждого босса свои фишки.',
      },
    },
    hud: {
      normal: { label: '🌊 В бассейн', word: 'на суше', rule: '' },
      eggs: { label: '🥚 Кража яиц', word: 'яиц осталось', rule: 'Собирай яйца: подойди ближе, и они твои' },
      selfie: { label: '🤳 Селфи со спящими', word: 'селфи осталось', rule: 'Наведи прицел на спящего и стой тихо, пока идёт кадр' },
      sand: { label: '🏖️ Только песок', word: 'на суше', rule: 'Лопата не бьёт: работает только песок в пасти' },
      poop: { label: '💩 Только говно', word: 'на суше', rule: 'Песок не работает: черпай кучки и бросай в пасть' },
      boss: { label: '👑 Босс', word: 'босс на суше', rule: '' },
    },
    popups: {
      egg: 'ЯЙЦО!',
      eggSub: (pts) => `+${pts}`,
      eggAll: 'ВСЕ ЯЙЦА СОБРАНЫ!',
      selfie: 'СЕЛФИ!',
      selfieSub: (pts) => `+${pts}`,
      selfieAim: 'держи кадр',
      onlySand: 'ТОЛЬКО ПЕСОК!',
      onlySandSub: 'лопата не бьёт',
      onlyPoop: 'ТОЛЬКО ГОВНО!',
      onlyPoopSub: 'черпай говно',
      onlySelfie: 'ТОЛЬКО СЕЛФИ!',
      onlySelfieSub: 'только фото',
    },
    streak: (n) => `🔥 СЕРИЯ ПОБЕД: ${n}`,
    streakLead: (n) => `Серия побед: ${n}. Следующая смена будет злее.`,
    streakNext: (n) => `СЕРИЯ ПОБЕД: ${n}`,
  },

  // Боссы вольера: у каждого свой характер. tank это размер, остальное множители к обычным параметрам.
  bosses: [
    {
      id: 'gena',
      name: 'Геннадий Сергеевич',
      trait: 'Тяжеловес',
      text: 'Толстая шкура и тяжёлая пасть. Медленный, но рядом лучше не стоять.',
      color: 0x4b652f,
      size: 1.25,
      hpBonus: 5,
      chase: 0.86,
      lunge: 0.94,
      windup: 1.12,
      bite: 1.25,
      horns: true,
      scutes: 2,
      weather: 'sunset',
    },
    {
      id: 'klavdia',
      name: 'Клавдия Ильинична',
      trait: 'Спринтер',
      text: 'Самая быстрая в вольере: бросается без раздумий и не даёт передохнуть.',
      color: 0x5f7f36,
      size: 0.98,
      hpBonus: 2,
      chase: 1.22,
      lunge: 1.16,
      windup: 0.84,
      bite: 0.95,
      horns: false,
      scutes: 1,
      weather: 'day',
    },
    {
      id: 'boris',
      name: 'Билли Гавиаллингтон',
      trait: 'Броненосец',
      text: 'Броня как бетон: обычные бонки его не возьмут, зато криты и песок работают.',
      color: 0x6a5a3a,
      size: 1.18,
      hpBonus: 7,
      chase: 0.92,
      lunge: 1.02,
      windup: 1.04,
      bite: 1.15,
      horns: true,
      scutes: 2,
      weather: 'overcast',
    },
    {
      id: 'zina',
      name: 'Зинаида Петрова',
      trait: 'Полуночница',
      text: 'Ночная бабочка: не спит даже в темноте и слышит каждый шаг.',
      color: 0x3a4a3a,
      size: 1.08,
      hpBonus: 4,
      chase: 1.05,
      lunge: 1.1,
      windup: 0.95,
      bite: 1.05,
      horns: false,
      scutes: 2,
      weather: 'night',
      night: true,
    },
    {
      id: 'tolyan',
      name: 'Толян Гроза',
      trait: 'Штормовой',
      text: 'Хозяин грозы: под дождём он быстрее всех и бьёт как молния.',
      color: 0x3f5230,
      size: 1.16,
      hpBonus: 4,
      chase: 1.1,
      lunge: 1.22,
      windup: 0.92,
      bite: 1.2,
      horns: true,
      scutes: 2,
      weather: 'storm',
      night: true,
    },
  ],

  // Короткая шпаргалка: одна кнопка делает всё по ситуации
  controls: {
    aria: 'Управление',
    ariaTouch: 'Управление на телефоне',
    desktop: [
      { ico: '🕹️', key: 'WASD + МЫШЬ', text: 'беги и целься' },
      { ico: 'shovel', key: 'ЛКМ', text: 'удар или бросок' },
    ],
    touch: [
      { ico: '🕹️', key: 'ДЖОЙСТИК', text: 'беги и целься' },
      { ico: 'shovel', key: 'ЛОПАТА', text: 'удар или бросок' },
    ],
  },

  guide: {
    kicker: '@krokopata_live · познавательный',
    stamp: '60 СЕКУНД',
    title: 'КТО ТАКИЕ КРОКОДИЛЫ?',
    lead: 'Они старше динозавров, пережили все возможные вымирания, а их ближайшие родственники сегодня летают по небу. Семь карточек о пути от рыбы до крокодила, который очень недоволен зоопарком:',
    steps: [
      {
        era: 'ДЕВОН',
        when: '375 млн лет назад',
        title: 'РИСКОВАЯ РЫБА',
        text: 'Предки четвероногих понемногу отращивали лапы и высовывались подышать. С этой рыбы начинается путь к крокодилам, птицам и людям.',
        art: GUIDE_ART[4],
      },
      {
        era: 'ПЕРМЬ',
        when: '270 млн лет назад',
        title: 'КЕНТЫ УЖЕ НА СУШЕ',
        text: 'В пермских пустынях завелись небольшие зубастые черти. Но это были не ящерицы, а предки наших любимых крокодилов.',
        art: GUIDE_ART[5],
      },
      {
        era: 'ТРИАС',
        when: '230 млн лет назад',
        title: 'СТАРТУЕМ',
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
        text: 'Дейнозух длиной 10 метров охотился на динозавров у воды. В морях плавали крокодилы с ластами и рыбьим хвостом.',
        art: GUIDE_ART[2],
      },
      {
        era: 'ПАЛЕОГЕН',
        when: 'АСТЕРОИД',
        title: 'ДИВНЫЙ НОВЫЙ МИР',
        text: 'Динозавры вымерли, но крокодилы выжили. Кого ещё переживут эти машины смерти???',
        art: GUIDE_ART[3],
      },
      {
        era: 'КАЙНОЗОЙ',
        when: 'НАШИ ДНИ',
        title: 'ПТИЦЫ И КРОКОДИЛЫ',
        text: 'Крокодилы ближе всего к птицам: их общие предки жили ещё до динозавров. Одни порхнули с ветки в небо, но человечество приземлило их в курятник. Другие же остались на земле, и до сих пор не покорились воле людей.',
        art: GUIDE_ART[6],
      },
    ],
    facts: [
      { ico: '🐊', title: '25 видов', text: 'Крокодилы, аллигаторы, кайманы и гавиалы.' },
      { ico: '🦷', title: '3000 зубов', text: 'Вырастают за всю жизнь, но жевать крокодил не умеет.' },
      { ico: '💪', title: '3 тонны', text: 'Давит со страшной силой, да и сам не красавец.' },
      { ico: '🏃', title: '17 км/ч', text: 'Это на суше. В воде до 30 км/ч, но быстро выдыхается.' }
    ],
    note: 'Бить крокодилов лопатой и трогать их яйца запрещено!!!',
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
        bonus: '❤️ Бонус и серия',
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
    link: 'Выложи ролик, отметь @krokopata_live и пришли ссылку: мы репостнём!',
  },

  rotate: {
    title: 'ПОВЕРНИ ТЕЛЕФОН',
    sub: 'Крокопата играется только на боку.',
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
	"го в майн", "это лучше аниме", "вы мои кумиры", "я там был с экскурсией",
	"передаю привет лере", "вы крутые!", "давай ноу скоп 360", "по яйцам!!!"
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
      crit: ['ай лев', 'кританул!', 'минус крокодил!', "воу, полегче", 'так его!', "по яйцам!!!"],
      sneak: ['не ожидал?', 'богатырский сон', "ля ты крыса"],
      sand: ['жри песок!!!', 'сухарики хрустеам', 'дал ему на клык!'],
      poop: ['фу бля!', 'чат визжит!', 'вонь на весь вольер!', "сладкий хлеб, братишка"],
      hurt: ['ДИМОООООН!', 'бейся, гладиатор...', 'не подставляйся!', "тик ток такое не пропустит"],
      lowHp: ['соберись, тряпка!', "врача, врача, позовите врача"],
      combo: ['пошла жара!', 'ебашь комбуху!'],
      counter: ['все это видели?', 'не верю своим глазам!'],
      win: ['уходим красиво!', 'заливаю!', "вот это прикол!", "я заснял, я заснял!", "пацаны обзавидуются...", "валим, валим!", "ай, красавчик!"],
    },
  },

  tiktok: {
    live: 'LIVE',
    viewers: ' зрителей',
    follow: 'Подписаться',
    descHtml: 'залез в вольер ради хайпа <span class="shovel-ico" aria-hidden="true"></span>🐊 <b>#крокопата</b> <b>#эфир</b> <b>@krokopata_live</b>',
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
    mark: 'Инструктаж',
    skip: 'Пропустить ✕',
    // Реплики диктора: from/to в секундах трейлера, tag это плашка слева
    cues: [
      { from: 0.1, to: 1.5, tag: 'ЗАЦЕП', line: 'Крокодил опаснее, чем кажется.' },
      { from: 1.6, to: 3.7, tag: 'ПРАВИЛО 1', line: 'Не подходи к нему спереди.' },
      { from: 3.75, to: 5.95, tag: 'ФАКТ', line: 'Там много зубов.' },
      { from: 6.1, to: 8.4, tag: 'ПРИЁМ 1', line: 'Он открыл пасть? Засыпь её чем-нибудь.' },
      { from: 8.45, to: 11.5, tag: 'ПРИЁМ 2', line: 'Пока трясёт башкой, готовь лопату.' },
      { from: 11.7, to: 13.9, tag: 'ПРИЁМ 3', line: 'Рывок в сторону - промахнулся.' },
      { from: 13.95, to: 16.9, tag: 'ПРИЁМ 4', line: 'И хлопок по морде: лопата решает.' },
      { from: 17.1, to: 19.3, tag: 'ПРИЁМ 5', line: 'Гони его в бассейн.' },
      { from: 19.35, to: 21.7, tag: 'ИТОГ', line: 'Крокодил в воде, ролик в топе.' },
    ],
    end: {
      kicker: 'Правила просты',
      lead: 'Лопата в руки, и в эфир.',
      voice: 'Лопата в руки, и в эфир.',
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
