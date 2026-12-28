// Все тексты игры и справки собраны здесь: меняй слова, не трогая код.
// Разметку в HTML-строках (kbd, strong, span) сохраняй, иначе кнопки и иконки сломаются.
// Здесь русская основа (RU). Английский и белорусский переводы лежат в src/locales,
// а scripts/i18n-sync.mjs при сборке и запуске сам добавляет заглушки для новых строк.
import { localize, applyLangDoc } from './i18n.js';

const SHOVEL = '<span class="shovel-ico" aria-hidden="true"></span>';

// Картинки для карточек справки. Это SVG, а не текст: их можно заменить своими.
const GUIDE_ART = [
  `<svg viewBox="10 0 140 96" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Первый крокодиломорф на закате">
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
  `<svg viewBox="12 0 136 96" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Древний крокодил быстро бежит на длинных ногах">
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
  `<svg viewBox="22 0 136 96" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Гигантский дейнозух у воды">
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
  `<svg viewBox="12 0 140 96" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Астероид и крокодил, уходящий под воду">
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
  `<svg viewBox="4 0 140 96" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Древняя рыба выбирается из воды на берег">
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
  `<svg viewBox="8 0 148 96" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Небольшой архозавр на суше в пермском периоде">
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
  `<svg viewBox="12 0 140 96" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Птица в небе и крокодил в воде: ближайшие родственники">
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

const RU = {
  meta: {
    title: 'КРОКОПАТА, live из крокопарка',
    description: 'КРОКОПАТА, live из крокопарка: лопата против крокодилов. Хайпуй, пока не сожрали!',
  },

  a11y: {
    game: 'Игровое поле КРОКОПАТА',
    pause: 'Пауза',
    muteBtn: 'Звуки игры',
    muteOn: 'Включить звуки игры',
    muteOff: 'Выключить звуки игры',
    muteTitle: 'Звуки игры (M)',
    musicBtn: 'Музыка',
    musicOn: 'Включить музыку',
    musicOff: 'Выключить музыку',
    musicTitle: 'Музыка',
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
    boom: 'БУМ!',
    leadHtml: 'Лопата vs крокодилы. <strong>Хайпую, пока не сожрут.</strong>',
    start: 'В ЭФИР ▶',
    startKey: 'Enter',
    help: '❓ УПРАВЛЕНИЕ',
    guide: '📖 СПРАВКА',
    trailer: '🎬 ОБУЧЕНИЕ',
    bestLabel: '🏆 Рекорд:',
    footTikTok: 'TikTok: @krokopata_live ↗',
    footTags: '#крокопата #эфир #хайп #пета',
    clipCamLabel: 'Камера ролика:',
    clipCamOperator: '🎥 Оператор',
    clipCamHead: '📱 На лбу героя',
    clipCamHint: 'Кто снимает ролик и чьи реплики звучат: оператор со стороны (его голос) или камера на лбу героя (мысли и комментарии героя). Выбор до старта забега',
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
        desc: 'Одно гнездо с яйцами в дальнем углу вольера под охраной трёх дремлющих крокодилов: подхвати яйцо лопатой, балансируй мышью, чтобы не уронить, донеси до оператора и брось яйцо в его сумку - пока яйцо на штыке, лопатой ничего не сделать.',
      },
      selfie: {
        chip: '🤳 СЕЛФИ',
        name: 'СЕЛФИ С КРОКОДИЛОМ',
        desc: 'Тихо (Shift) прокрадись к крокодилу со звездой ★ мимо патрульных: они ходят вокруг и смотрят жёлтым конусом, а заметив героя, бросаются в погоню. У цели спереди задержи шаг: оператор встанет напротив, выбери нужную позу из задания мышкой и жми «Снять кадр» (Пробел или ЛКМ). За смену нужна одна фотография цели, лопата в селфи не шумит.',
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
      eggs: { label: '🥚 Кража яиц', word: 'яиц осталось', rule: 'Подкрадись к гнезду в дальнем углу (Shift - тихий шаг), наведись и кликни по яйцу: держи баланс мышью, донеси до оператора и брось яйцо в сумку (ЛКМ)' },
      selfie: { label: '🤳 Селфи с крокодилом ★', word: 'фото осталось', rule: 'Найди крокодила со звездой ★ и тихо (Shift) подкрадись к нему спереди мимо патрульных с конусами: позу выбери мышкой и жми «Снять кадр»' },
      sand: { label: '🏖️ Только песок', word: 'на суше', rule: 'Лопата не бьёт: работает только песок в пасти' },
      poop: { label: '💩 Только говно', word: 'на суше', rule: 'Песок не работает: черпай кучки и бросай в пасть' },
      boss: { label: '👑 Босс', word: 'босс на суше', rule: '' },
    },
    popups: {
      egg: 'ЯЙЦО!',
      eggSub: (pts) => `+${pts}`,
      eggPick: 'ЯЙЦО НА ЛОПАТЕ!',
      eggPickSub: 'не урони - донеси до сумки',
      eggDelivered: 'ЯЙЦО СДАНО!',
      eggDropped: 'ЯЙЦО РАЗБИЛОСЬ!',
      eggDroppedSub: 'аккуратнее с мышкой',
      eggCarry: 'Яйцо на лопате · до сумки',
      eggAll: 'ВСЕ ЯЙЦА СДАНЫ!',
      eggWake: 'ОХРАНА ПРОСНУЛАСЬ!',
      eggWakeSub: 'хватай остатки и беги',
      eggTooFar: 'ДАЛЕКО ДО СУМКИ!',
      eggTooFarSub: 'подойди ближе к оператору',
      eggNoAim: 'СУМКА НЕ В ПРИЦЕЛЕ!',
      eggNoAimSub: 'наведись на оператора',
      onlyEgg: 'ЯЙЦО НА ЛОПАТЕ!',
      onlyEggSub: 'не урони - брось в сумку',
      selfie: 'СЕЛФИ!',
      selfieSub: (pts) => `+${pts}`,
      selfieAim: 'держи кадр',
      selfieCalm: 'СНОВА СПИТ',
      selfieCalmSub: 'можно фотать',
      selfieEaten: 'Тише надо было! Съеден.',
      onlySand: 'ТОЛЬКО ПЕСОК!',
      onlySandSub: 'лопата не бьёт',
      onlyPoop: 'ТОЛЬКО ГОВНО!',
      onlyPoopSub: 'черпай говно',
      onlySelfie: 'ТОЛЬКО СЕЛФИ!',
      onlySelfieSub: 'спящего не бей — фоткай',
      selfieWrong: 'НЕ ТА ПОЗА!',
      selfieWrongSub: (name) => `нужна поза: ${name}`,
      selfieTooSoon: 'ЗАМРИ!',
      selfieTooSoonSub: 'подержи позу секунду',
      selfieSpotted: 'ЗАМЕЧЕН!',
      selfieSpottedSub: 'патруль гонится — беги и прячься',
      selfieNotTarget: 'НЕ ТА ЦЕЛЬ!',
      selfieNotTargetSub: 'фоткай крокодила со звездой ★',
    },
    selfiePoses: {
      title: '🤳 ПОЗА ДЛЯ КАДРА',
      hint: 'Жми позу или зелёную кнопку задания · «Снять кадр», Пробел или ЛКМ · S — отойти',
      snap: '📸 Снять кадр',
      task: 'Задание',
      photoAlt: 'Финальное селфи с крокодилом',
      names: ['Сикс-севен', 'Голова в пасть', 'Мир', 'Обнимашки', 'Двойной бицепс', 'Сладкий сон', 'Пистолетики', 'Сердечко', 'Козырёк', 'Супермен', 'Звезда', 'Рок-звезда', 'Лапки-царапки', 'Йога', 'Поклон', 'Самолётик'],
    },
    eggHud: {
      title: '🥚 ЯЙЦО НА ЛОПАТЕ',
      hint: 'Веди мышь против наклона - не урони! Shift: идти ровнее. Донеси до оператора и брось в сумку',
      hintMobile: 'Свайпай против наклона - не урони! Донеси до оператора и брось в сумку',
      ready: 'ЛКМ: бросок в сумку!',
      readyMobile: 'Кнопка лопаты: бросок в сумку!',
      close: 'Отдай оператору!',
      danger: 'Яйцо на краю! Веди мышь в обратную сторону',
      dangerMobile: 'Яйцо на краю! Свайпай в обратную сторону',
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
      armor: true,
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
    stamp: 'это интересно!',
    title: 'КТО ТАКИЕ КРОКОДИЛЫ?',
    lead: 'Они старше динозавров, пережили все вымирания, а их ближайшие родственники сегодня рассекают небеса. Семь карточек об эволюционном пути от рыб до крокодилов, которые очень недовольны тем, что их держат в крокопарке:',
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
        text: 'Крокодилы ближе всего к птицам: их общие предки жили ещё до динозавров. Одни порхнули с ветки в небо, но человечество приземлило их в курятник. Другие же остались на земле, и до сих пор не покорились воле людей. 1000 человек в год - такова статистика смертей от крокодилов!',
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
    objectiveLabel: '🌊 В бассейн',
    onLand: 'на суше',
    health: 'Здоровье',
    shovel: 'Лопата',
    ready: 'ГОТОВ',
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
      critStrike: 'КРИТ! БЕЙ',
      sneak: 'ТИХИЙ!',
      poop: 'ГОВНО!',
      sand: 'ПЕСОК!',
      eggPick: 'ЛКМ: ВЗЯТЬ ЯЙЦО',
      eggPickMobile: 'ЛОПАТА: ВЗЯТЬ',
      eggCarry: 'ЛКМ: БРОСОК В СУМКУ!',
      eggCarryMobile: 'КНОПКА: БРОСОК В СУМКУ!',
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
      watch: 'СЛЕДИТ…',
      crit: 'КРИТ! ⚡',
    },
  },

  announce: {
    shift: (n) => `РОЛИК ${String(n).padStart(2, '0')}`,
    nightTag: 'НОЧЬ',
    topCroc: 'ТОП-КРОКОДИЛ',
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
    scoopKeyDesktop: 'ЛКМ',
    scoopKeyMobile: 'ЛОПАТУ',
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
    bossResistTag: '  БОСС УСТОЯЛ!',
    bossResistToast: 'БОСС УСТОЯЛ! БЕЙ ЕЩЁ! 👑',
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
    armorBlock: 'БРОНЯ!',
    armorBlockSub: 'только крит или говно',
    armorBlockToast: 'БРОНЯ! НУЖЕН КРИТ ИЛИ ГОВНО! 🛡️',
    bossRage: 'БОСС В ЯРОСТИ!',
    bossRageSub: 'вторая фаза',
    bossRageToast: 'БОСС В ЯРОСТИ! ВТОРАЯ ФАЗА! 🔥',
  },

  death: {
    operatorName: 'оператор',
    operatorLines: [
      [0.3, 'я же говорил, не лезь к ним!'],
      [1.5, 'всё, всё, я сваливаю!'],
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
      poopsSuffix: (n) => `Говно-бонков: ${n}.`,
      eggsSuffix: (n) => `Яиц сдано: ${n}.`,
      selfiesSuffix: (n) => `Селфи сделано: ${n}.`,
      streakSuffix: (n) => `Серия побед: ${n}.`,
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
    // Подпись-крючок в самом начале ролика
    povHook: 'POV: вышел на смену',
    // Служебные слова: по ним субтитр выбирает самое длинное значимое слово для акцента
    stop: [
      'и', 'а', 'но', 'в', 'во', 'на', 'не', 'ни', 'с', 'со', 'к', 'о', 'об', 'от', 'до', 'по', 'за', 'из', 'у',
      'же', 'бы', 'ли', 'то', 'это', 'этот', 'эта', 'эти', 'как', 'что', 'чтобы', 'ты', 'я', 'он', 'она', 'они',
      'мы', 'вы', 'мне', 'тебя', 'его', 'её', 'их', 'так', 'там', 'тут', 'вот', 'уже', 'ещё', 'еще', 'или', 'да',
      'нет', 'оу', 'ой', 'ах', 'вау', 'ну', 'всё', 'все', 'мой', 'моя', 'твой', 'свой', 'сам', 'меня', 'тебе',
    ],
    // Комиксные стикеры монтажа ролика по типу события
    stamps: {
      bonk: ['БОНК!', 'ХРЯСЬ!', 'ТЮК!', 'БАМ!'],
      crit: ['КРИТ!', 'ХРУСТЬ!', 'НОКАУТ!', 'ХЛОП!'],
      ko: ['ЛЕТИТ!', 'НОКАУТ!', 'ВСЁ!', 'ВЫРУБОН!'],
      sand: ['В ТОЧКУ!', 'ШЛЁП!', 'ПЛЮХ!', 'ЗАЛЕПИЛ!'],
      poop: ['ФУУУ!', 'ПЛЮХ!', 'ПОЗОРИЩЕ!', 'ФУ!'],
      egg: ['+1 ЯЙЦО', 'ЕСТЬ!', 'ТИХО!', 'КРАЖА!'],
      selfie: ['СЕЛФИ!', 'ЩЁЛК!', 'В КАДРЕ!', 'КРАСАВА!'],
      qte: ['QTE!', 'ЖМИ!', 'ВНИМАНИЕ!', 'НЕ ЗЕВАЙ!'],
      dodge: ['УВОРОТ!', 'МИМО!', 'ШУСТРО!', 'ВОТ ЭТО ДА!'],
      hurt: ['АЙ!', 'ОЙ!', 'БОЛЬНО!', 'ХРУСТЬ!'],
      win: ['ПОБЕДА!', 'ХАЙП!', 'ИЗИ!', 'ГГ!'],
      death: ['СЪЕЛИ!', 'F', 'КОНЕЦ!', 'ПОЗОР!'],
    },
    // Мемные подписи в духе POV-роликов: показываются сверху по случаю
    memes: {
      bonk: ['POV: ты тут главный', 'он этого не ожидал', 'слишком громко'],
      crit: ['POV: критический', 'вот это замах', 'кажется, больно'],
      ko: ['POV: он улетел', 'минус один', 'быстрее, чем кажется'],
      sand: ['POV: в яблочко', 'с первой попытки', 'песок решает'],
      poop: ['POV: позор', 'запахло', 'без комментариев'],
      egg: ['POV: тихая кража', 'яйцо в кармане', 'никто не видел'],
      selfie: ['POV: кадр века', 'улыбочку', 'он спит, я в кадре'],
      qte: ['POV: он идёт за тобой', 'не зевай', 'сейчас прыгнет'],
      dodge: ['POV: почти', 'мимо', 'ещё поживём'],
      hurt: ['POV: боль', 'ай', 'это было больно'],
      win: ['POV: смена закрыта', 'хайп пойман', 'он выжил'],
      death: ['POV: всё', 'ну вот и всё', 'оператор в шоке'],
    },
  },

  // Надписи в 3D-мире: вывески, щиты и плакаты на заборе (рисуются на canvas при сборке мира)
  world: {
    info: {
      title: 'ПАМЯТКА ПОСЕТИТЕЛЮ',
      line1: 'ЭТО КРОКОДИЛ.',
      line2: 'ОН БЫСТРЕЕ, ЧЕМ КАЖЕТСЯ.',
      line3: 'НЕ КОРМИТЬ. НЕ ГЛАДИТЬ. НЕ ДОГОНЯТЬ.',
      line4: 'ПРИ ВСТРЕЧЕ УЛЫБАЙТЕСЬ. ОН ЭТО ЛЮБИТ.',
    },
    arch: {
      kicker: 'КРОКОПАРК',
      name: '«ЗУБАСТИК»',
      sub: 'ВОЛЬЕР С КРОКОДИЛАМИ · ОСТОРОЖНО, ОНИ МИЛЫЕ',
    },
    ticket: {
      title: 'КАССА',
      sub: 'БИЛЕТЫ · СУВЕНИРЫ · НАКЛЕЙКИ',
    },
    signpost: {
      pool: 'БАССЕЙН',
      ticket: 'КАССА',
      exit: 'ВЫХОД',
    },
    inventory: {
      title: 'ИНВЕНТАРЬ',
      sub: 'лопаты · вёдра · песок',
    },
    program: {
      title: 'СЕГОДНЯ В КРОКОПАРКЕ',
      feed: '12:00 КОРМЛЕНИЕ КРОКОДИЛОВ',
      swim: '15:00 ПЛАНОВОЕ КУПАНИЕ',
      escape: '18:00 ПОБЕГ СМОТРИТЕЛЯ (ЕСЛИ ПОЛУЧИТСЯ)',
      note: 'БИЛЕТЫ НЕ ВОЗВРАЩАЮТСЯ. КРОКОДИЛЫ ТОЖЕ.',
    },
    backSign: {
      title: 'КРОКОПАРК «ЗУБАСТИК»',
      sub: 'ПЛАНОВОЕ КУПАНИЕ · ЕЖЕДНЕВНО · ПРИ ЛЮБОЙ ПОГОДЕ',
    },
    rules: {
      title: 'ПРАВИЛА УБОРКИ',
      r1: '1. НЕ КОРМИТЬ КРОКОДИЛОВ.',
      r2: '2. НЕ БИТЬ ИХ ЛОПАТОЙ.',
      r3: '3. ПЕСОК В ПАСТЬ, НЕ АРГУМЕНТ.',
      r4: '4. НО ЕСЛИ ОЧЕНЬ ХОЧЕТСЯ...',
      joke: '(ПУНКТ 4, ШУТКА. НАВЕРНОЕ.)',
    },
    caution: {
      title: 'ОСТОРОЖНО: КРОКОДИЛЫ',
      sub: 'ЗАДУМАЛИСЬ · НЕ ПОВОРАЧИВАЙСЯ К НИМ СПИНОЙ',
    },
    feed: {
      title: 'НЕ КОРМИТЬ!',
      sub: 'КРОКОДИЛЫ И ТАК ЗЛЫЕ. ПРОВЕРЕНО.',
    },
    swim: {
      title: 'НЕ КУПАТЬСЯ!',
      sub: 'ЗДЕСЬ КУПАЮТСЯ ТОЛЬКО КРОКОДИЛЫ.',
    },
    service: {
      title: 'СЛУЖЕБНЫЙ ВХОД',
      sub: 'ПОСТОРОННИМ НЕЛЬЗЯ. ЛАЗИТЬ ТЕМ БОЛЕЕ.',
    },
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
    'vova_2009', 'nastya_2011', 'dimka_2005', 'oleg_1998', 'katya_2012',
    'zheka_2007', 'sanya_2004', 'masha_2010', 'pasha_2006', 'tolik_1999',
    'lyoha_2008', 'grisha_2003', 'sveta_2011', 'yulia_2009', 'kostya_2005',
    'artem_2013', 'nikita_2007', 'dasha_2010', 'roma_2008', 'igor_1995',
    'lena_2012', 'tima_2014', 'stas_2006', 'gosha_2009', 'vera_2011',
    'anya_2008', 'zhenya_2010', 'maks_2012', 'ilya_2007', 'sonya_2013',
    'dimka_pups', 'sanya_bublik', 'zheka_hlop', 'vovka_tapok', 'sashka_shlep',
    'olezhka_myau', 'katka_plyush', 'mashka_hrust', 'pashka_puf', 'tolik_bum',
    'lyoha_tyk', 'grisha_pysh', 'kostya_zhyk', 'tema_bip', 'nikitos_hlop',
    'dashka_pum', 'romka_pshenka', 'igorek_tyk', 'lenka_bam', 'stasik_puf',
    'gosha_dzyn', 'verka_plyuh', 'anka_hrust', 'yurka_bulb', 'petka_psh',
    'vadya_bum', 'senya_puf', 'fedya_tyk', 'boris_bublik', 'valera_vaflya',
    'pelmen_228', 'sosiska_v_teste', 'baton_hrust', 'kefir_top', 'syr_ok',
    'kompot_man', 'ponchik_777', 'tvorog_2000', 'salo_fan', 'grechka_boy',
    'makaronina_1', 'sous_ne_tot', 'hleb_hrust', 'ogurec_2007', 'pomidor_king',
    'kotleta_v_teste', 'blin_gorel', 'kasha_na_vode', 'chai_s_pechenem', 'pryanik_228',
    'zefirka_2010', 'vafelka_top', 'krendel_777', 'korzhik_puf', 'pirog_s_nichem',
    'kisel_v_stakane', 'limon_kisly', 'arbuz_puzo', 'banan_zhelty', 'mandarin_2011',
    'sushka_228', 'baranka_boy', 'semechki_top', 'popkorn_2009', 'sahar_v_chae',
    'sol_ne_peresol', 'sup_iz_paketa', 'lapsha_bistraya', 'pure_iz_paketa', 'mayonez_fan',
    'kot_puzo', 'kotik_myau_228', 'pes_gav_gav', 'sharik_gav', 'zhirniy_gus',
    'homa_krut', 'krolik_puf', 'kura_kud', 'gus_shhhh', 'utka_krya_228',
    'ezh_kolkiy', 'mysh_pish', 'kot_na_stule', 'pes_na_divane', 'kot_v_tazike',
    'sobaka_ulybaka', 'barsik_2009', 'murka_2011', 'tuzik_gav', 'rex_2008',
    'pushok_top', 'lapylya', 'hvostik_puf', 'usya_plyush', 'zhirniy_barsik',
    'kot_i_pult', 'pes_i_tapok', 'homyak_2010', 'rybka_bul', 'popugay_228',
    'cherepaha_puf', 'ulitka_2007', 'tapok_228', 'nosok_v_stirke', 'pult_ot_televizora',
    'divan_expert', 'krovat_king', 'odeyalo_team', 'podushka_puf', 'shkaf_skripit',
    'stul_tuda', 'okno_otkryto', 'kovyor_puf', 'lampochka_228', 'rozetka_tyk',
    'provod_gde', 'zarjadka_1', 'wifi_lovit', 'telefon_5_procent', 'budilnik_net',
    'utro_ne_nado', 'spat_hochu_228', 'kofe_ne_pomog', 'chai_ostyl', 'pylesos_gudit',
    'stirka_opyat', 'nosok_propal', 'tapok_odin', 'gde_vtoroy', 'kovrik_u_dveri',
    'zerkalo_vret', 'pol_skripit', 'prosto_zritel', 'zritel_228', 'zritel_1000',
    'ya_tut_sluchayno', 'ne_ponyal_no_ok', 'chitau_no_molchu', 'zalip_i_usnul', 'skroll_do_utra',
    'layk_i_spal', 'pishu_perviy', 'a_chto_tut', 'gde_knopka', 'kak_vyyti',
    'chto_proishodit', 'ya_iz_lifta', 'anon_2007', 'bez_nika_228', 'nik_ne_pridumal',
    'tut_byl_ya', 'privet_iz_tuly', 'smotryu_s_kuhni', 'zvuk_gromche', 'zashel_na_5_min',
    'ostalsya_do_utra', 'smotryu_i_em', 'ne_pishu_no_ya', 'ya_vse_videl', 'morgnul_i_propustil',
    'peresmotrel_2_raz', 'ekran_zavis', 'soap_boy', 'fork_man', 'spoon_king',
    'chair_fan', 'bread_god', 'milk_watcher', 'sock_lord', 'door_watcher',
    'wall_fan_228', 'floor_boss', 'soup_enjoyer', 'nap_master', 'sleep_fan',
    'snack_god', 'juice_boy', 'egg_man_2007', 'rice_fan', 'pasta_king',
    'cheese_head', 'toast_lord', 'mop_hero', 'bucket_man', 'broom_god',
    'lamp_fan', 'fridge_watcher', 'kettle_boy', 'pillow_fan', 'blanket_god',
    'table_king', 'window_fan', 'plant_dad', 'cactus_mom', 'bus_rider',
    'train_fan_228', 'puddle_watcher', 'grass_fan', 'rock_collector', 'stick_man_2009',
    'leaf_boy', 'cloud_watcher', 'rain_fan', 'snow_dude', 'sun_guy',
    'moon_fan_228', 'duck_lord', 'frog_fan', 'snail_king', 'bug_watcher',
    'moth_fan', 'goose_god', 'pig_boss', 'cow_fan_228', 'sheep_boy',
    'crab_king', 'fish_watcher', 'worm_god', 'mud_boy', 'dust_fan',
    'box_man', 'bag_lady', 'hat_guy', 'shoe_fan', 'belt_boss',
    'zip_zap_man', 'bip_bop_228', 'tyk_tyk_tyk', 'puf_puf_puf', 'shlep_shlep',
    'bom_bom_boy', 'dzyn_dzyn', 'hlop_hlop', 'myau_myau_2007', 'gav_gav_228',
    'krya_krya_krya', 'ku_ku_2010', 'be_be_be', 'mu_mu_mu_228', 'pi_pi_pi',
    'tra_ta_ta', 'op_op_op', 'ay_ay_ay', 'ohohoh_228', 'ehehe_2007',
    'hihihi_boy', 'nu_i_nu', 'ok_ok_ok_228', 'da_da_ya', 'ne_ne_ne',
    'zhuzhuzhu', 'brbrbr_228', 'shshsh_tishe', 'pspsps_kot', 'tsss_ya_splyu',
    'bam_bam_2009', 'top_top_top', 'zhmah_zhmah', 'hrust_hrust', 'bul_bul_228',
    'prosto_oleg', 'prosto_katya', 'prosto_vova', 'obychniy_pasha', 'ne_tot_igor',
    'tot_samyi_dima', 'kakoy_to_sasha', 'chey_to_kostya', 'umniy_gosha_228', 'pochti_umen',
    'umen_no_molchu', 'dobriy_no_zloy', 'zloy_kak_kot', 'veselyy_grustnyy', 'ustal_no_zdes',
    'hochu_domoy_228', 'gde_moi_tapki', 'chto_za_den', 'nu_chto_za', 'ladno_poka',
    'vsem_poka', 'ya_ushel', 'ya_vernulsya', 'ne_ponyal_no_za', 'mne_norm',
    'nu_ok_228', 'poka_vse', 'spat_pora', 'utro_dobroe', 'den_norm',
    'noch_dlinna', 'vse_ravno_ya', 'vitalik_2004', 'vitalya_1999', 'sergey_1997',
    'serega_2003', 'seryoga_2008', 'andrey_2002', 'andryuha_2010', 'dimon_2005',
    'dimas_2009', 'olezhka_2007', 'oleg_2013', 'maksim_2004', 'maksimka_2011',
    'kirill_2008', 'kirya_2006', 'vlad_2010', 'vladik_2007', 'vlados_2005',
    'slava_2009', 'slavik_2012', 'ruslan_2006', 'rusik_2010', 'timur_2008',
    'timka_2011', 'marat_2007', 'damir_2012', 'artur_2005', 'arturka_2009',
    'denis_2004', 'deniska_2011', 'denchik_2007', 'egor_2010', 'egorka_2006',
    'egorik_2013', 'gleb_2008', 'glebik_2011', 'matvey_2012', 'matveyka_2009',
    'misha_2005', 'mishka_2010', 'petya_2007', 'petya_2012', 'kolya_2006',
    'kolka_2009', 'nikolay_2004', 'boriska_2007', 'vadim_2005', 'vadik_2011',
    'valerka_2012', 'vitya_2009', 'viktor_2001', 'yura_2010', 'yuriy_2004',
    'yarik_2009', 'yaroslav_2006', 'yan_2012', 'ilyusha_2008', 'stepa_2010',
    'stepka_2007', 'fedor_2005', 'sema_2011', 'semen_2008', 'sava_2013',
    'lev_2010', 'leva_2006', 'zakhar_2011', 'zhenya_2005', 'tolik_2011',
    'roma_2013', 'igor_2008', 'stas_2012', 'tima_2007', 'maks_2006',
    'ilya_2011', 'artem_2009', 'nikita_2012', 'kostya_2010', 'grisha_2008',
    'lyoha_2013', 'pasha_2011', 'sanya_2009', 'zheka_2012', 'vova_2005',
    'dimka_2010', 'oleg_2007', 'gosha_2011', 'nastenka_2010', 'anastasiya_2004',
    'katenka_2011', 'katyuha_2009', 'mashenka_2012', 'maria_2005', 'dashenka_2011',
    'darya_2004', 'olya_2009', 'olga_2002', 'olyushka_2012', 'lenusya_2011',
    'elena_2001', 'svetka_2012', 'svetlana_2003', 'tanya_2006', 'tanyusha_2011',
    'tatyana_2004', 'yulka_2010', 'natasha_2008', 'natashka_2011', 'ira_2009',
    'irina_2005', 'irinka_2012', 'oksana_2006', 'ksyusha_2010', 'ksenia_2008',
    'alina_2009', 'alinka_2012', 'polina_2010', 'polinka_2008', 'vika_2006',
    'viktoria_2009', 'vikusya_2012', 'veronika_2007', 'nika_2010', 'sofya_2011',
    'sofia_2013', 'milana_2010', 'milena_2012', 'milashka_2008', 'anna_2005',
    'anyuta_2012', 'verochka_2010', 'nadya_2008', 'nadezhda_2004', 'lyuda_2006',
    'lyudmila_2003', 'lyusya_2010', 'galina_2005', 'galya_2009', 'zhanna_2007',
    'ella_2010', 'elina_2012', 'diana_2009', 'dianka_2012', 'kamila_2010',
    'karina_2007', 'kristina_2008', 'kristya_2006', 'larisa_2005', 'lida_2010',
    'maya_2011', 'rita_2010', 'tamara_2005', 'toma_2012', 'valya_2009',
    'valyuha_2011', 'zoya_2007', 'zlata_2012', 'yana_2008', 'yanka_2011',
    'zarina_2009', 'nastya_2007', 'katya_2008', 'masha_2006', 'dasha_2007',
    'lena_2007', 'sveta_2008', 'yulia_2007', 'anya_2011', 'vera_2007',
    'sonya_2009', 'vovka_puf', 'sanyok_hrust', 'zheka_bublik', 'tolik_tapok',
    'lyoha_puf', 'grisha_bum', 'kostya_tyk', 'tema_hlop', 'nikitos_puf',
    'dashka_bam', 'romka_tyk', 'igorek_puf', 'lenka_pysh', 'stasik_bum',
    'gosha_hlop', 'verka_tyk', 'anka_puf', 'yurka_bam', 'petka_tyk',
    'vadya_pysh', 'senya_bum', 'fedya_hlop', 'boris_puf', 'valera_tyk',
    'dimka_bam', 'sanya_pysh', 'zheka_puf', 'mashka_bum', 'katka_tyk',
    'pashka_hlop', 'olezhka_bam', 'sashka_puf', 'vovka_pysh', 'grisha_bublik',
    'tolik_hrust', 'lyoha_bublik', 'nikitos_bublik', 'tema_pelmen', 'nikitos_ponchik',
    'dashka_vaflya', 'romka_baton', 'igorek_kefir', 'lenka_zefirka', 'stasik_kompot',
    'gosha_pryanik', 'verka_sushka', 'anka_baranka', 'yurka_krendel', 'petka_korzhik',
    'vadya_ponchik', 'senya_vaflya', 'fedya_baton', 'boris_pelmen', 'valera_kefir',
    'dimka_kompot', 'sanya_zefirka', 'zheka_pryanik', 'mashka_ponchik', 'katka_vaflya',
    'pashka_baton', 'olezhka_kefir', 'sashka_kompot', 'vovka_ponchik', 'grisha_vaflya',
    'tolik_pelmen', 'lyoha_baton', 'tema_tapok', 'nikitos_tapok', 'dashka_tapok',
    'romka_tapok', 'varenik_228', 'syrnik_top', 'zapekanka_2010', 'oladi_2007',
    'kulebyaka_boy', 'morkovka_hrust', 'kapusta_228', 'svekla_top', 'kartoshka_2009',
    'chesnok_fan', 'ukrop_top', 'petrushka_228', 'redis_2010', 'tykva_puzo',
    'kabachok_2007', 'baklazhan_boy', 'perets_228', 'goroh_fan', 'fasol_top',
    'ovsyanka_2011', 'manka_228', 'perlovka_boy', 'bulgur_fan', 'ris_hrust',
    'testo_top', 'muka_228', 'izyum_fan', 'kuraga_2009', 'kompotik_2012',
    'kakao_2008', 'kofe_top', 'chaiok_228', 'limonad_2007', 'kvas_fan',
    'mors_top', 'sok_iz_paketa', 'voda_s_gazom', 'gazirovka_228', 'pechenka_2010',
    'pechenye_hrust', 'konfeta_228', 'konfetka_top', 'shokolad_fan', 'shokoladka_2009',
    'karamel_228', 'iriska_2007', 'hurma_fan', 'granat_top', 'kivi_228',
    'mango_boy', 'avokado_2011', 'kokos_top', 'finik_228', 'arahis_fan',
    'keshyu_2009', 'fistashka_2012', 'oreh_hrust', 'semechka_228', 'chipsy_2007',
    'chipsy_hrust', 'suhariki_228', 'kukuruzka_top', 'popkorn_hrust', 'sladkaya_vata',
    'morozhenoe_228', 'plombir_2010', 'eskimo_fan', 'keks_228', 'keksik_2009',
    'rulet_2012', 'bublik_228', 'bublik_hrust', 'kalach_2007', 'lavash_fan',
    'lepeshka_228', 'cheburek_228', 'belyash_2010', 'samsa_fan', 'manty_228',
    'pelmeni_2008', 'vareniki_2011', 'galushki_228', 'kletski_top', 'kotik_2010',
    'kotya_228', 'kotenok_2009', 'kotofey_2012', 'kotik_puf', 'koshka_228',
    'koshak_2007', 'kotara_2011', 'pusya_228', 'pusya_top', 'murzik_2010',
    'murzik_top', 'vaska_228', 'vaska_kot', 'barsik_puf', 'tishka_2009',
    'tishka_kot', 'dymka_2012', 'dymok_2008', 'pesik_228', 'pesik_top',
    'sobachka_2010', 'shchenok_2009', 'gavka_228', 'bobik_2007', 'bobik_gav',
    'sharik_2011', 'tuzik_2010', 'druzhok_2008', 'polkan_228', 'rex_top',
    'zhuchka_2012', 'zhuchka_gav', 'kashtanka_2007', 'kashtanka_top', 'belka_228',
    'belka_hrust', 'zayka_2010', 'zayka_puf', 'zaichka_228', 'ushastik_2009',
    'hvostik_2012', 'lapka_top', 'lapochka_228', 'ezhik_228', 'ezhik_puf',
    'ezhik_top', 'homa_2011', 'homa_top', 'homyak_puf', 'homyachok_228',
    'myshka_228', 'myshka_pish', 'krot_top', 'barsuk_228', 'bobr_2009',
    'bobr_top', 'vydra_228', 'lisa_2010', 'lisichka_2007', 'volk_228',
    'zayac_2011', 'medved_228', 'mishka_2009', 'mishka_top', 'los_2012',
    'kozyol_2007', 'koza_228', 'koza_be_be', 'ovca_228', 'baran_2009',
    'korova_228', 'korova_mu', 'byk_2011', 'telenok_2009', 'losyash_228',
    'svinka_2010', 'porosenok_228', 'hrusha_2007', 'hrusha_top', 'loshadka_228',
    'loshadka_igo', 'poni_2010', 'poni_puf', 'oslik_228', 'oslik_ia_ia',
    'kozyavka_228', 'zhuk_2009', 'zhuk_top', 'muha_228', 'muha_zhzh',
    'komar_2011', 'komar_zzz', 'pauk_228', 'chervyak_2009', 'ulitka_top',
    'rybka_228', 'rybka_2010', 'karas_2007', 'karas_top', 'okun_228',
    'som_2011', 'schuka_228', 'krab_228', 'krevetka_2010', 'osminog_228',
    'meduza_2007', 'pingvin_228', 'pingvin_top', 'sova_2011', 'sova_uh',
    'filin_228', 'vorobey_2009', 'vorona_228', 'galka_2010', 'sinica_228',
    'golub_2007', 'golub_kur', 'kurlyk_228', 'chirik_2010', 'lastochka_228',
    'dyatel_228', 'dyatel_tyk', 'kukushka_2010', 'kuku_228', 'petushok_228',
    'kurochka_2009', 'cyplenok_2011', 'gusya_228', 'utyata_2009', 'indyuk_228',
    'pavlin_2010', 'straus_228', 'flamingo_2009', 'popugaychik_228', 'kesha_2010',
    'kesha_top', 'kanareika_228', 'tapok_2009', 'tapki_228', 'nosok_2010',
    'noski_228', 'nosok_top', 'shapka_228', 'shapka_2009', 'kurtka_228',
    'kurtka_top', 'shorty_2011', 'futbolka_228', 'futbolka_2007', 'mayka_228',
    'pidzhak_2009', 'palto_228', 'shuba_top', 'valenki_228', 'sapogi_2010',
    'botinki_228', 'krossovki_2009', 'kedy_228', 'slantsy_2011', 'shlyapa_228',
    'sharf_2009', 'perchatki_228', 'platok_228', 'sumka_2010', 'ryukzak_228',
    'ryukzak_top', 'paket_s_paketami', 'paket_228', 'korobka_2009', 'banka_228',
    'butylka_2011', 'kruzhka_228', 'kruzhka_top', 'stakan_2009', 'lozhka_228',
    'vilka_2010', 'tarelka_228', 'tarelka_top', 'miska_2009', 'kastrulya_228',
    'skovoroda_2011', 'chaynik_228', 'chaynik_top', 'termos_2009', 'polovnik_228',
    'durshlag_2010', 'terka_228', 'lopatka_2009', 'venchik_228', 'gubka_2011',
    'tryapka_228', 'shvabra_2009', 'vedro_228', 'tazik_2010', 'tazik_top',
    'metla_228', 'pylesos_2007', 'stiralka_228', 'holodilnik_2011', 'mikrovolnovka_228',
    'plita_2009', 'duhovka_228', 'rakovina_2010', 'smesitel_228', 'vanna_228',
    'polotentse_2011', 'mylo_228', 'shampun_2009', 'schetka_228', 'rascheska_2010',
    'fen_228', 'zerkalo_2009', 'kovyor_228', 'shtory_2011', 'podushka_228',
    'odeyalo_2009', 'prostynya_228', 'matras_2010', 'divan_228', 'kreslo_2009',
    'stul_228', 'taburetka_2011', 'stol_228', 'polka_2009', 'shkaf_228',
    'komod_2010', 'vechalka_228', 'kovrik_2009', 'lampa_228', 'torsher_2011',
    'rozetka_228', 'udlinitel_2010', 'provod_228', 'zarjadka_2009', 'powerbank_228',
    'naushniki_2011', 'kolonka_228', 'pult_2009', 'televizor_228', 'telefon_2010',
    'planshet_228', 'nout_2009', 'klava_228', 'myshka_2011', 'monitor_228',
    'printer_2009', 'wifi_228', 'router_2010', 'internet_228', 'selfi_2009',
    'kamera_228', 'shtativ_2011', 'lampochka_2009', 'ya_tut_2007', 'ya_prosto_tut',
    'ya_sluchayno', 'ya_ne_ya', 'eto_ne_ya', 'ya_ne_pisal', 'ya_molchu',
    'molchu_no_ya', 'ya_vse_ponyal', 'nichego_ne_ponyal', 'ponyal_no_net', 'nu_ponyatno',
    'aa_ponyatno', 'a_ya_tut', 'privet_vsem', 'vsem_privet_228', 'zdarova_vsem',
    'ku_vsem', 'hi_vsem', 'pishu_iz_lifta', 'pishu_s_uroka', 'pishu_s_raboty',
    'smotryu_s_raboty', 'rabota_ne_zhdet', 'nachalnik_ne_vidit', 'urok_idet', 'sidim_na_pare',
    'ekzamen_zavtra', 'zachet_ne_sdal', 'domashka_ne_gotova', 'ne_spal_2_dnya', 'splyu_na_uroke',
    'usnul_pod_video', 'prosnulsya_i_ushel', 'video_ne_gruzit', 'internet_upal', 'zvuk_propal',
    'ekran_pogas', 'batareya_sela', 'telefon_greetsya', 'perezagruzil', 'vse_zavislo',
    'lagi_228', 'ping_999', 'fps_5', 'kachestvo_144', 'vkluchil_i_usnul',
    'vyklyuchil_i_spal', 'dosmotrel_do_konca', 'smotryu_10_raz', 'postavil_na_pauzu', 'pauza_228',
    'na_pauze_splyu', 'snova_ya', 'opyat_ya', 'ya_snova_tut', 'tretiy_raz_ya',
    'nikto_ne_pishet', 'vse_molchat', 'chat_usnul', 'chat_228', 'perviy_228',
    'vtoroy_2009', 'tretiy_2011', 'ya_chetvertiy', 'pyatiy_228', 'shestoy_2007',
    'sedmoy_2010', 'vosmoy_228', 'devyatiy_2009', 'desyatiy_2011', 'soup_boy',
    'salad_man', 'butter_fan', 'jam_god', 'honey_boy', 'sugar_man',
    'salt_fan', 'pepper_god', 'noodle_boy', 'dumpling_man', 'pancake_fan',
    'waffle_god', 'muffin_boy', 'cookie_man', 'donut_fan', 'pizza_god',
    'burger_boy', 'fries_man', 'ketchup_fan', 'mustard_god', 'yogurt_boy',
    'cereal_man', 'oatmeal_fan', 'pickle_god', 'olive_boy', 'bean_man',
    'corn_fan', 'peas_god', 'carrot_boy', 'potato_man', 'onion_fan',
    'garlic_god', 'cabbage_boy', 'melon_fan', 'grape_god', 'apple_boy',
    'pear_man', 'peach_fan', 'plum_god', 'cherry_boy', 'berry_man',
    'nut_fan', 'seed_god', 'crumb_boy', 'crust_man', 'dough_fan',
    'flour_god', 'plate_man', 'cup_fan', 'mug_god', 'bowl_boy',
    'pan_man', 'pot_fan', 'lid_god', 'sink_boy', 'tap_man',
    'pipe_fan', 'drain_god', 'towel_boy', 'brush_fan', 'comb_god',
    'mirror_boy', 'shelf_man', 'drawer_fan', 'closet_god', 'hanger_boy',
    'button_man', 'zipper_fan', 'pocket_god', 'sleeve_boy', 'collar_man',
    'shoelace_fan', 'sandal_god', 'boot_boy', 'slipper_man', 'scarf_fan',
    'mitten_god', 'cap_boy', 'helmet_man', 'goggle_fan', 'umbrella_god',
    'raincoat_boy', 'puddle_man', 'dirt_god', 'sand_boy', 'pebble_man',
    'brick_fan', 'plank_god', 'nail_boy', 'screw_man', 'hammer_fan',
    'glue_boy', 'tape_man', 'string_fan', 'rope_god', 'knot_boy',
    'loop_man', 'hole_fan', 'patch_god', 'stain_boy', 'dust_bunny',
    'lint_man', 'fuzz_fan', 'napkin_boy', 'wrapper_man', 'label_fan',
    'sticker_god', 'paper_boy', 'pencil_man', 'eraser_fan', 'ruler_god',
    'stapler_boy', 'clip_man', 'folder_fan', 'binder_god', 'envelope_boy',
    'stamp_man', 'mailbox_fan', 'doorbell_god', 'key_boy', 'lock_man',
    'gate_fan', 'fence_god', 'porch_boy', 'curb_fan', 'bench_boy',
    'swing_man', 'slide_fan', 'sandbox_god', 'kite_boy', 'balloon_man',
    'bubble_fan', 'pogo_boy', 'yo_yo_man', 'marble_fan', 'block_god',
    'puzzle_boy', 'dice_man', 'card_fan', 'token_god', 'bip_bip_228',
    'bop_bop_2009', 'tyk_tyk_228', 'puf_puf_2010', 'shlep_228', 'bom_bom_2011',
    'dzyn_228', 'hlop_2009', 'myau_228', 'myau_2010', 'gav_228',
    'gav_2007', 'krya_228', 'krya_2011', 'mu_228', 'mu_2009',
    'be_228', 'be_2010', 'ku_ku_228', 'kuku_2009', 'pi_pi_228',
    'tra_ta_2010', 'op_op_228', 'ay_ay_2007', 'ohoho_228', 'ehehe_228',
    'hihihi_2010', 'nu_nu_228', 'ok_ok_2009', 'da_da_228', 'ne_ne_2011',
    'zhzhzh_228', 'brrr_2009', 'shshsh_228', 'psps_2010', 'tsss_228',
    'bam_bam_228', 'top_top_2007', 'zhmah_228', 'hrust_228', 'bul_bul_2010',
    'bip_bop_2009', 'tyk_bam_228', 'puf_bam_2010', 'shlep_bum_228', 'dzyn_bam_2007',
    'hlop_top_228', 'myau_gav_228', 'gav_myau_2011', 'krya_mu_228', 'mu_be_2009',
    'be_mu_228', 'ku_pi_2010', 'tra_bam_228', 'op_pa_2007', 'oh_228',
    'ah_2009', 'eh_228', 'uh_2010', 'mmm_228', 'aaa_2009',
    'eee_228', 'ooo_2010', 'uuu_228', 'yyy_2007', 'prosto_dimka',
    'prosto_sanya', 'prosto_zheka', 'prosto_tolik', 'prosto_lyoha', 'prosto_grisha',
    'prosto_kostya', 'prosto_tema', 'prosto_nikitos', 'prosto_dashka', 'prosto_romka',
    'prosto_igorek', 'prosto_lenka', 'prosto_stasik', 'prosto_gosha', 'prosto_verka',
    'prosto_anka', 'prosto_yurka', 'prosto_petka', 'prosto_vadya', 'ne_tot_sasha',
    'ne_tot_pasha', 'ne_tot_oleg', 'ne_tot_dimka', 'tot_samyi_vova', 'tot_samyi_zheka',
    'tot_samyi_tolik', 'kakoy_to_oleg', 'kakoy_to_dimka', 'chey_to_pasha', 'chey_to_vova',
    'ochen_ustal', 'ustal_228', 'ustal_2009', 'spat_228', 'spat_2010',
    'hochu_est_228', 'hochu_chai', 'hochu_pelmen', 'hochu_domoy', 'gde_moi_nosok',
    'gde_moi_kot', 'gde_moi_chai', 'gde_moi_pult', 'chto_za_shum', 'nu_i_ladno',
    'ladno_228', 'ladno_2009', 'poka_228', 'vsem_poka_2010', 'ya_poka',
    'ya_opyat', 'ya_uzhe_ushel', 'ya_eshe_tut', 'vse_ya', 'tolko_ya',
    'ya_i_kot', 'ya_i_tapok', 'ya_i_divan', 'ya_i_chai', 'mne_len',
    'mne_skuchno', 'mne_veselo', 'mne_norm_228', 'norm_228', 'norm_2009',
    'poydet_228', 'soydet_2010', 'kak_to_tak', 'nu_tak_sebe', 'tak_sebe_228',
    'vse_tak_sebe', 'ok_no_net', 'net_no_ok', 'da_no_net', 'nu_da_228',
    'nu_net_2009',
  ],
  
  viewerColors: ['#8be9fd', '#ffb86c', '#bd93f9', '#50fa7b', '#ff79c6', '#f1fa8c', '#7dd3fc', '#fdba74'],
  
   autoChat: [
    'ааа он идёт!', 'лопата имба', 'жаль крокодила', 'плюс в карму',
    'давай по пасти!', 'готовь песок!', 'чёрт, близко!', 'жёстко',
    'стрим года', 'а кучки вкусные?', 'крокодил недоволен', 'в слоу-мо не зевай!',
    'это легально?', 'уже репостнул', 'ещё раз по башке!', 'в чате пахнет',
    'кто видел эту лопату?', 'зрители ликуют', 'алгоритм, покажи всем!', 'бонк!',
    'он мимо проплыл, не считается', 'этот зелёный грустный', 'гена, отомсти!', 'закинь кого-нибудь в бассейн',
    'ночью страшнее', 'камера трясётся, мне нравится', 'ставлю лайк за хруст', 'песок это классика',
    'го в майн', 'это лучше аниме', 'вы мои кумиры', 'я там был с экскурсией',
    'передаю привет лере', 'вы крутые!', 'давай ноу скоп 360', 'по яйцам!!!',
    'привет', 'всем привет', 'привет чат', 'здарова',
    'здаров', 'ку', 'ку всем', 'хай',
    'хеллоу', 'йо', 'о, стрим идёт', 'я пришёл',
    'я тут', 'зашёл', 'залетел', 'о, живой',
    'кто тут живой', 'народ есть?', 'чат живой?', 'есть кто?',
    'я вернулся', 'я снова тут', 'опять я', 'не уходил',
    'отошёл на минуту', 'я за чаем был', 'вернулся с кухни', 'привет из автобуса',
    'привет с работы', 'привет с дачи', 'привет из деревни', 'привет из минска',
    'привет из тулы', 'привет из омска', 'привет из питера', 'привет из москвы',
    'привет всем кто не спит', 'маме привет', 'привет брату', 'передаю привет соседке',
    'ааааа', 'аааааааа', 'АААААА', 'ору',
    'ору громко', 'ржу', 'ржу не могу', 'лол',
    'лооол', 'кек', 'кекче', 'хахаха',
    'хахахахах', 'ахахахах', 'азаза', 'хех',
    'ыхых', 'жесть', 'ЖЕСТЬ', 'капец',
    'ого', 'огого', 'вау', 'ничего себе',
    'ну ты даёшь', 'ну ничего себе', 'красава', 'красавчик',
    'КРАСАВА', 'легенда', 'уважаю', 'моё почтение',
    'топ', 'топчик', 'топ стрим', 'огонь',
    'ОГОНЬ', 'пушка', 'бомба', 'жесть конечно',
    'вот это да', 'не ожидал', 'я в шоке', 'шок',
    'сюр', 'что за', 'это что', 'серьёзно?',
    'да ладно', 'не может быть', 'ладно, красиво', 'ну круто',
    'круто', 'крутяк', 'зачёт', 'мощно',
    'сильно', 'жёстко конечно', 'ну и ну', 'вот это поворот',
    'я с работы смотрю', 'ем и смотрю', 'чай пью', 'кофе пью',
    'лежу в кровати', 'на уроке сижу', 'на паре сижу', 'в автобусе еду',
    'в очереди стою', 'в метро еду', 'телефон на пять процентов', 'зарядка кончается',
    'кот рядом лежит', 'кот смотрит со мной', 'пёс храпит', 'мама зовёт ужинать',
    'пойду поем', 'вернусь через минуту', 'я на кухне', 'ем пельмени',
    'ем бутерброд', 'жарко сегодня', 'у нас дождь', 'у нас снег',
    'у нас солнце', 'хочу спать', 'спать пора', 'не сплю вторые сутки',
    'кофе не помогает', 'завтра на работу', 'завтра на учёбу', 'понедельник опять',
    'пятница наконец', 'выходные прошли быстро', 'отпуск кончился', 'я в отпуске смотрю',
    'сижу на балконе', 'на даче интернет плохой', 'сосед сверлит', 'за окном орут',
    'чайник закипел', 'пицца приехала', 'курьер пришёл, я отошёл', 'я вернулся, курьер ушёл',
    'посуду мою и смотрю', 'глажу бельё под это', 'носки стираются', 'будильник на шесть',
    'встал в пять, зря', 'на улице темно', 'фонарь мигает', 'у меня свет мигнул',
    'окно открыто, шумно', 'комар летает', 'муха жужжит', 'я в пледе',
    'ноги замёрзли', 'чай остыл', 'печенье кончилось', 'пойду за добавкой',
    'а что тут происходит', 'я пропустил начало', 'что было до меня', 'долго ещё?',
    'а музыка будет?', 'а звук у всех есть?', 'у кого лагает?', 'у меня лагает',
    'интернет плохой', 'вайфай отвалился', 'опять зависло', 'отпустило',
    'качество мыльное', 'поставил на паузу', 'смотрю с телефона', 'смотрю с компа',
    'со второго монитора', 'на фоне включил', 'работаю и смотрю', 'учусь и смотрю',
    'а во сколько начало было?', 'кто давно тут?', 'я тут с самого начала', 'я с первой минуты',
    'а сколько зрителей?', 'зрителей много', 'чат летит', 'чат тупит',
    'чат спит', 'чат, разбуди себя', 'кто нибудь читает?', 'пишите чаще',
    'тишина в чате', 'а тут всегда так?', 'первый раз у вас', 'подписался недавно',
    'давно смотрю', 'каждый день захожу', 'уведомление пришло', 'колокольчик нажал',
    'случайно зашёл', 'из рекомендаций пришёл', 'друг скинул ссылку', 'ссылку киньте',
    'а где ссылка?', 'нашёл, спасибо', 'спасибо за стрим', 'спасибо, подняло настроение',
    'мне нравится тут', 'атмосфера уютная', 'останусь до конца', 'я до конца',
    'уходить не хочу', 'ладно, я спать', 'всем спокойной ночи', 'го в доту',
    'го в контру', 'кто играет?', 'я вчера играл до трёх', 'это база',
    'кринж', 'имба', 'скилл', 'изи',
    'читер', 'лагает но красиво', 'монтажёр постарался', 'звук отдельный кайф',
    'сохранил', 'скриню', 'клипайте', 'в рекомендации',
    'алгоритм любит', 'репостнул', 'подписался', 'лайк поставил',
    'лайк за старание', 'колокольчик работает', 'донат будет потом', 'денег нет но вы держитесь',
    'это лучше телевизора', 'это лучше сериалов', 'аниме нервно курит', 'кино отдыхает',
    'поставьте фонк', 'фонк заходит', 'лоу фай под это', 'музыка тихая, добавьте',
    'звук потише, плиз', 'наушники в шоке', 'у меня мурашки', 'смеюсь в голос',
    'сосед спросил что смешного', 'показал маме, она не поняла', 'показал коту, кот ушёл', 'скинул другу',
    'друг орёт', 'друг сказал зайти', 'теперь смотрим вдвоём', 'нас тут трое',
    'смотрю с девушкой', 'девушка не оценила', 'жена говорит выключить', 'выключаю, но не хочу',
    'ещё пять минут и спать', 'ладно, ещё одно', 'не могу оторваться', 'залип',
    'залипаю', 'залипательно', 'руки чешутся попробовать', 'скачаю попробую',
    'а это бесплатно?', 'а на телефоне пойдёт?', 'требования нормальные', 'ыыыы',
    'эээ', 'ммм', 'ага', 'угу',
    'ну да', 'не', 'да', 'нет',
    'ок', 'окей', 'пон', 'понятно',
    'ясно', 'ладно', 'ну ок', 'бывает',
    'жиза', 'рил', 'факт', 'согласен',
    'не согласен', 'спорим', 'плюсую', 'минусую',
    'плюс', 'минус', 'лайк', 'дизлайк',
    'первый', 'не первый', 'я первый был', 'кто со мной',
    'чат ошибается', 'ну такое', 'так себе', 'норм',
    'нормально', 'сойдёт', 'пойдёт', 'хорошо',
    'плохо', 'не очень', 'зато весело', 'зато бесплатно',
    'ща', 'щас', 'чё', 'чо',
    'ну чё', 'да ну', 'ай', 'ой',
    'уй', 'эх', 'ох', 'ух',
    'бу', 'тык', 'тук', 'превет',
    'здарово', 'привтт', 'хахахха', 'аххаха',
    'лоооол', 'оруу', 'жееесть', 'красаво',
    'топчег', 'НОРМ', 'ЗАЧЁТ', 'ОГО',
    'ВАУ', 'ЛУЧШИЙ', 'ЛУЧШИЕ', 'СПАСИБО',
    'ЕЩЁ', 'ДАВАЙ', 'ЖГИ', '🔥',
    '🔥🔥🔥', '😂', '😂😂😂', '💀',
    '😭', '❤️', '❤️❤️❤️', '👍',
    '👏👏👏', '🤣', '😳', '🙃',
    '🫡', '🐐', '☕', '🌚',
    '🤡', '+', '+++', 'а помните времена',
    'ностальгия', 'раньше было лучше', 'раньше было хуже', 'сейчас тоже норм',
    'не хочу на работу', 'хочу на море', 'хочу отпуск', 'лето когда',
    'зима надоела', 'снег растаял', 'опять лужи', 'грибы растут',
    'я на рыбалке смотрю', 'клюёт не очень', 'дед рядом спит', 'бабушка спрашивает что смотрю',
    'объяснил, не поняла', 'сын смотрит со мной', 'ребёнок спит наконец', 'жена ушла спать',
    'я один на кухне', 'тихо, все спят', 'ночь, а я тут', 'три ночи, пора спать',
    'четыре утра, что я делаю', 'пять утра, я не спал', 'рассвет, я залип', 'птички поют за окном',
    'просыпаюсь под это', 'уснул на минуту', 'проснулся, а вы тут', 'что я пропустил',
    'повторите кто-нибудь', 'спасибо, объяснили', 'теперь понял', 'а, вот оно что',
    'дошло наконец', 'туплю сегодня', 'голова не варит', 'мозг отключился',
    'думаю о пельменях', 'хочу пиццу', 'заказал пиццу', 'пицца едет, я счастлив',
    'пицца приехала, всем пока', 'вернулся, пицца съедена', 'теперь могу смотреть', 'хорошо пошла',
    'чай с печеньем', 'печенье крошится на клаву', 'клава в крошках', 'мышка залипает',
    'куплю новую мышку', 'когда нибудь куплю', 'денег нет', 'зарплата в пятницу',
    'аванс кончился', 'копилка пустая', 'главное настроение',
  ],
  
  // Друг за камерой: короткие реплики в чат и озвучку. Между репликами держится пауза.
  operator: {
    cooldown: 3.2,
    rate: 1.16,
    pitch: 1.08,
    lines: {
      start: [
        'вы готовы, дети?', 'пошёл, пошёл, пошёл!', 'чё каво сучара!', 'ну чё народ? погнали на!',
        'братка, жги!!!', 'всем разойтись!', 'человек-лопата вернулся!', 'епикаей!',
        'здарова!', 'камера, мотор!', 'ща будет мясо!', 'я пишу, жги!',
        'хайп пошёл!', 'всем смотреть!', 'эфир, детка!',
        'банзай!', 'я в деле!', 'придурки, погнали!', 'запись пошла!',
        'врубай музло!', 'в ад!', 'мясо, выходи!',
        'чиназес!', 'прогрев пошёл!',
        'хочу в рек!', 'суета!'
      ],
      climb: [
        'он реально это сделает!', 'я снимаю!', 'бро, залёт!', 'хэштег крокохайп',
        'сделай сальтуху', 'босс вольера', 'батя в здании!',
        'паркур', 'премию дарвина!', 'ну ты и жук!',
        'минус штаны!',
        'ты чё творишь!',
        'спайдермен!', 'аккуратней, пёс!', 'человек паук!'
      ],
      night: [
        'ночной эфир!', 'темно, как в жопе крокодила...', 'тишины!', 'по стелсу',
        'тссс', 'тсс, психи!', 'тише, мышь!',
        'они спят!', 'не дыши!', 
        'луна палит!', 'шухер!', 'хрустнул, палево!',
        'страшно, жесть!',
        'ночной вайб!', 'палево, брат!', 'крипово, жесть!'
      ],
      loaded: [
        'готово - швыряй!', 'м-м, вкусняшка!', 'давай прямо в пасть!', 'черпак готов!',
        'полная лопата!', 'чиназес!',
        'обед подъехал!', 'добавка!', 'жри!',
        'не просыпь!', 'целься, пёс!',
        'гарнир готов!', 'доставка!', 'обед по расписанию!',
        'гарнир подъехал!', 'приятного аппетита!',
        'жри!', 'это имба!'
      ],
      bonk: [
        'вот это бонк!', 'слышал?', 'прям по башке!', 'хлобысь!',
        'хрясь!', 'бонк!', 'в табло!',
        'хедшот!', 'гг!', 'жесть!',
        'минус зубы!', 'ну ты бычара!',
        'бам по морде!', 'в нарезку!',
        'череп в кашу!', 'больно!', 'есть пробитие!', 'ваншот!',
        'рикошет!', 'финиш хим!', 'хедшот!', "наводчик контужен, видимость снижена",
        'имба!', 'нерф лопаты!', 'банхаммер!', "башка будет болеть наутро",
        'у тебя аим?', 'чувак это репчик!', 'крит в табло!'
      ],
      crit: [
        'ай лев', 'кританул!', 'минус крокодил!', 'воу, полегче',
        'так его!', 'по яйцам!!!', 'фаталити!', 'бруталити!',
        'саша ты ювелир!',
        'ноускоп 360!'
      ],
      sneak: [
        'не ожидал?', 'богатырский сон', 'ля ты крыса', 'побудка!',
        'ниндзя!', 
        'будильник!',
        'сонный паралич!',
        'разбуди его!',  'ну ты и соня!'
      ],
      sand: [
        'жри песок!!!', 'сухарики хрустеам', 'дал ему на клык!', 'жри песок!',
        'пляж во рту!', 'хрум хрум!', 'лунный сахар!'
      ],
      poop: [
        'фу!', 'чат визжит!', 'вонь на весь вольер!', 'сладкий хлеб, братишка',
        'биооружие!', 'урожай!', 'это треш!'
      ],
      hurt: [
        'ДИМОООООН!', 'бейся, гладиатор...', 'не подставляйся!', 'тик ток такое не пропустит',
        'выходим',
        'ай, больно же!', 'мамочки!', 'мама, я в шоке!', 'тебя отменили!',
        'минус вайб!', 'ты в ауте!'
      ],
      lowHp: [
        'соберись, тряпка!', 'врача, врача, позовите врача', 'ты какой-то бледный!',
        'не сдохни!', "из тебя что-то красное льётся",
        'соберись!', 'реанимация!', 'лайками откачаю!',
        'последний рывок!', 
        'живи, брат!', 'держись!', 'ты легенда!',
        'аптечка!', 'хил, срочно!', 'ты в тильте!', 'не сливай!', 'реснись, брат!'
      ],
      combo: [
        'пошла жара!', 'крути комбуху!', 'конвейер!', 'пылесос, блин!',
        'как семечки!', 'лопата дымит!', 'эйс, брат!', 'не тильтуй!',
        'ван дамм!', 'берсерк!', 'серия, жесть!', 'мясорубка!',
        'машина, блин!', 'ещё, ещё!', 'мясо, мясо, мясо!', 'конвейер, детка!',
        'это база!', 'имба, блин!', 'изи катка!', 'раш, брат!',
        'вантап!', 'серия, ауф!', 'сигма флекс!', 'ауф, серия!',
        'мясо, ауф!', 'конвейер, рил!', 'смурф, блин!', 'катка потная!',
        'имба патч!',
      ],
      counter: [
        'все это видели?', 'не верю своим глазам!', 'обратка!', 'сдача, ха!',
        'вернул, гад!', 'дарк соулс!', 'парировал!', 'клатч!',
        'фрейм в фрейм!', 'читер, блин!', 'камеру выронил!', 'в табло ему!',
        'ноу, крокодил!', 'тайминг, бог!', 'сдача, детка!', 'обратка, ауф!',
        'клатч, детка!', 'парировал, имба!', 'ты сигма!', 'читер, рил!',
        'банхаммер ему!', 'обратка, рил!', 'клатч, ауф!', 'скилл, а не чит!',
      ],
      win: [
        'уходим красиво!', 'заливаю!', 'вот это прикол!', 'я заснял, я заснял!',
        'пацаны обзавидуются...', 'валим, валим!', 'ай, красавчик!', 'красава, валим!',
        'в топ!', 'на аву!', 'в кусты!', 'ужин на мне!',
        'миллион, чую!', 'ролик готов!', 'каску в кусты!', 'уходим, легенда!',
        'статью не дали!', 'заснял, залил!', 'мы легенды!', 'лайк, подписка, колокол!',
        'в реки, я чую!', '+100500 к карме!', 'это залетит!', 'клип года!',
        'в закреп!', 'на аву, рил!', 'прогрев удался!', 'донат прилетел!',
        'мы сигмы!', 'харош, брат!', 'ауф, ушли!', 'охваты, детка!',
      ],
    },
  },

  // Герой в ролике с камерой на лбу: личные комментарии от первого лица вместо реплик оператора
  hero: {
    name: 'герой',
    cooldown: 3.0,
    rate: 1.06,
    pitch: 0.96,
    climbLines: [
      'камера на лбу, пошёл!',
      'ааа, не подходи!',
    ],
    deathLines: [
      [0.3, 'ай, отпусти!'],
      [1.5, 'всё, я в пасть...'],
    ],
    lines: {
      start: [
        'так, погнали!', 'я в вольере, поехали!', 'лопата при мне, вперёд!', 'ну что, крокодилы, я пришёл!',
        'погнали, пока никто не видит!', 'сегодня мой день!', 'главное, не в пасть!', 'поехали!',
        'надо заснять всё!', 'работаем, братцы!', 'эфир пошёл!', 'пора наводить шум!',
      ],
      climb: [
        'я на заборе, погнали!', 'перелез, теперь аккуратно!', 'так, приземлился...',
        'залез, теперь тихо!', 'сверху всё видно!',
      ],
      night: [
        'ночь, темно... где мой фонарик?', 'тихо, они спят!', 'ночной вольер, жуть',
        'фонарик на лбу, вперёд!', 'не дышать...', 'темно, как в пасти',
        'главное, не разбудить!', 'луна светит, я вижу', 'ночная смена, поехали', 'тише мыши!',
      ],
      loaded: [
        'сейчас ка-ак дам!', 'заряд есть!', 'готов к бою!', 'лопата наготове!',
        'ну, кто первый?', 'сейчас будет больно... не мне',
      ],
      bonk: [
        'получи!', 'хлоп!', 'вот тебе!', 'по морде!', 'минус один!',
        'так тебе!', 'удар!', 'есть контакт!', 'не лезь!', 'бонк!',
      ],
      crit: [
        'прямо в челюсть!', 'критический!', 'вот это замах!', 'вырубаю!',
        'красавчик я!', 'в яблочко!', 'мощно!', 'с одного удара!',
      ],
      sneak: [
        'тихо-тихо...', 'спи, родной', 'не проснись!', 'тихий бонк!',
        'шёпотом по морде!', 'тс-с-с...', 'сонный ты мой!',
      ],
      sand: [
        'песок в пасть!', 'хрусти!', 'жри песок!', 'пляж во рту!',
        'получай!', 'сухарики!', 'песочный обед!',
      ],
      poop: [
        'фу, вонючка!', 'это было мерзко...', 'зато смешно!', 'биооружие!',
        'фу-фу-фу!', 'на, подавись!',
      ],
      hurt: [
        'ай!', 'больно же!', 'твою ж...', 'зубастый!', 'ой-ой-ой!',
        'не кусайся!', 'больно!', 'отпусти!',
      ],
      lowHp: [
        'так, спокойно...', 'ещё чуть-чуть!', 'надо лечиться...', 'дыши, дыши!',
        'почти всё...', 'соберись!', 'не сейчас!', 'я ещё повоюю!',
      ],
      combo: [
        'серия пошла!', 'пошла жара!', 'конвейер!', 'ещё разок!',
        'не останавливайся!', 'вот это темп!', 'раз, два, три!', 'лопата дымит!',
      ],
      counter: [
        'обратка!', 'получи в ответ!', 'не меня!', 'вернул!',
        'парировал!', 'сам напросился!', 'назад!',
      ],
      win: [
        'всё, уходим!', 'смена закрыта!', 'я это сделал!', 'пора сваливать!',
        'достойный дубль!', 'в кусты!', 'ролик будет огонь!', 'оператор, снимай!',
        'победа!', 'уходим, пока целы!',
      ],
    },
  },

  tiktok: {
    live: 'LIVE',
    viewers: ' зрителей',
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
      sub: 'Крокодилы · лопата · песок',
      foot: 'КРОКОПАТА',
    },
    mark: 'Инструктаж',
    skip: 'Пропустить ✕',
    next: 'Дальше',
    nextEnd: 'Финал',
    nextAria: 'Следующая реплика',
    // Реплики диктора: from/to в секундах трейлера, tag это плашка слева
    cues: [
      { from: 0.1, to: 1.5, tag: 'ЗАЦЕП', line: 'Крокодил опаснее, чем кажется.' },
      { from: 1.6, to: 3.7, tag: 'ПРАВИЛО 1', line: 'Не подходи к нему спереди, там много зубов.' },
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
  applyLangDoc(doc);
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

// Итоговые тексты: русская основа, поверх неё выбранный язык (по умолчанию русский)
export const TEXTS = localize(RU);

export { RU, SHOVEL as SHOVEL_ICO, setPath };
