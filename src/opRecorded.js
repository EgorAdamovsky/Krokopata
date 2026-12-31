// Тексты, которые реально звучат в записанных файлах оператора (op-<kind>-<idx>).
// Файлы записывались под старый список реплик (коммит 8d60a66); позже массив реплик
// переписали и часть строк добавили в конец (31c792f), поэтому индекс текущей строки
// уже не совпадает с номером файла. Здесь для каждого файла лежит произнесённый текст,
// а operatorLinePlan подбирает к текущим репликам файл с тем же текстом (или показывает
// старую формулировку, если для новой записи нет), чтобы субтитр всегда совпадал с голосом.
export const OP_RECORDED = {
  ru: {
    start: [
      "вы готовы, дети?", "пошёл, пошёл, пошёл!", "чё каво сучара!", "ну чё народ? погнали на!",
      "братка, жги!!!", "всем разойтись!", "человек-лопата вернулся!", "епикаей!",
      "здарова!", "камера, мотор!", "ща будет мясо!", "я пишу, жги!",
      "хайп пошёл!", "всем смотреть!", "эфир, детка!", "банзай!",
      "я в деле!", "придурки, погнали!", "запись пошла!", "врубай музло!",
      "в ад!", "мясо, выходи!", "чиназес!", "прогрев пошёл!",
      "хочу в рек!", "суета!", "хочу в рек!", "суета!",
      "гоу гоу гоу",
    ],
    climb: [
      "он реально это сделает!", "я снимаю!", "бро, залёт!", "хэштег крокохайп",
      "сделай сальтуху", "босс вольера", "батя в здании!", "паркур",
      "премию дарвина!", "ну ты и жук!", "минус штаны!", "ты чё творишь!",
      "спайдермен!", "аккуратней, пёс!", "человек паук!", "звезда в шоке",
      "я влетаю в стройку", "спайдермен!", "аккуратней, пёс!", "человек паук - малафья из рук!",
    ],
    night: [
      "ночной эфир!", "темно, как в жопе крокодила...", "тишины!", "по стелсу",
      "тссс", "тсс, психи!", "тише, мышь!", "они спят!",
      "не дыши!", "луна палит!", "шухер!", "хрустнул, палево!",
      "страшно, жесть!", "ночной вайб!", "палево, брат!", "крипово, жесть!",
      "палево, брат!", "крипово, жесть!", "сделай дэб", "давай по бырому, завтра в школу",
    ],
    loaded: [
      "готово - швыряй!", "м-м, вкусняшка!", "давай прямо в пасть!", "черпак готов!",
      "полная лопата!", "чиназес!", "обед подъехал!", "добавка!",
      "жри!", "не просыпь!", "целься, пёс!", "гарнир готов!",
      "доставка!", "обед по расписанию!", "гарнир подъехал!", "приятного аппетита!",
      "жри!", "это имба!",
    ],
    bonk: [
      "вот это бонк!", "слышал?", "прям по башке!", "хлобысь!",
      "хрясь!", "бонк!", "в табло!", "хедшот!",
      "гг!", "жесть!", "минус зубы!", "ну ты бычара!",
      "бам по морде!", "в нарезку!", "череп в кашу!", "больно!",
      "есть пробитие!", "ваншот!", "рикошет!", "финиш хим!",
      "хедшот!", "наводчик контужен, видимость снижена", "имба!", "нерф лопаты!",
      "банхаммер!", "башка будет болеть наутро", "у тебя аим?", "чувак это репчик!",
      "крит в табло!",
      "POV: ты тут главный",
      "слишком громко",
    ],
    crit: [
      "ай лев", "кританул!", "минус крокодил!", "воу, полегче",
      "так его!", "по яйцам!!!", "фаталити!", "бруталити!",
      "саша ты ювелир!", "ноускоп 360!",
      "бычара лютует на крока",
      "животинке п#зда",
      "POV: он улетел",
    ],
    sneak: [
      "не ожидал?", "богатырский сон", "ля ты крыса", "побудка!",
      "ниндзя!", "будильник!", "сонный паралич!", "разбуди его!",
      "ну ты и соня!",
      "POV: тихая кража",
      "яйцо в кармане",
    ],
    sand: [
      "жри песок!!!", "сухарики хрустеам", "дал ему на клык!", "жри песок!",
      "пляж во рту!", "хрум хрум!", "лунный сахар!",
      "POV: в яблочко",
      "песок решает",
    ],
    poop: [
      "фу!", "чат визжит!", "вонь на весь вольер!", "сладкий хлеб, братишка",
      "биооружие!", "урожай!", "это треш!", "поешь говна",
      "прорыв канализации",
      "куда смотрит #PETA",
    ],
    hurt: [
      "ДИМОООООН!", "бейся, гладиатор...", "не подставляйся!", "тик ток такое не пропустит",
      "выходим", "ай, больно же!", "мамочки!", "мама, я в шоке!",
      "тебя отменили!", "минус вайб!", "ты в ауте!",
      "этому парню больно",
      "слабонервным не смотреть",
    ],
    lowHp: [
      "соберись, тряпка!", "врача, врача, позовите врача", "ты какой-то бледный!", "не сдохни!",
      "из тебя что-то красное льётся", "соберись!", "реанимация!", "лайками откачаю!",
      "последний рывок!", "живи, брат!", "держись!", "ты легенда!",
      "аптечка!", "хил, срочно!", "ты в тильте!", "не сливай!",
      "реснись, брат!",
    ],
    combo: [
      "пошла жара!", "крути комбуху!", "конвейер!", "пылесос, блин!",
      "как семечки!", "лопата дымит!", "эйс, брат!", "не тильтуй!",
      "ван дамм!", "берсерк!", "серия, жесть!", "мясорубка!",
      "машина, блин!", "ещё, ещё!", "мясо, мясо, мясо!", "конвейер, детка!",
      "это база!", "имба, блин!", "изи катка!", "раш, брат!",
      "вантап!", "серия, ауф!", "сигма флекс!", "ауф, серия!",
      "мясо, ауф!", "конвейер, рил!", "смурф, блин!", "катка потная!",
      "имба патч!",
    ],
    counter: [
      "все это видели?", "не верю своим глазам!", "обратка!", "сдача, ха!",
      "вернул, гад!", "дарк соулс!", "парировал!", "клатч!",
      "фрейм в фрейм!", "читер, блин!", "камеру выронил!", "в табло ему!",
      "ноу, крокодил!", "тайминг, бог!", "сдача, детка!", "обратка, ауф!",
      "клатч, детка!", "парировал, имба!", "ты сигма!", "читер, рил!",
      "банхаммер ему!", "обратка, рил!", "клатч, ауф!", "скилл, а не чит!",
    ],
    win: [
      "уходим красиво!", "заливаю!", "вот это прикол!", "я заснял, я заснял!",
      "пацаны обзавидуются...", "валим, валим!", "ай, красавчик!", "красава, валим!",
      "в топ!", "на аву!", "в кусты!", "ужин на мне!",
      "миллион, чую!", "ролик готов!", "каску в кусты!", "уходим, легенда!",
      "статью не дали!", "заснял, залил!", "мы легенды!", "лайк, подписка, колокол!",
      "в реки, я чую!", "+100500 к карме!", "это залетит!", "клип года!",
      "в закреп!", "на аву, рил!", "прогрев удался!", "донат прилетел!",
      "мы сигмы!", "харош, брат!", "ауф, ушли!", "охваты, детка!",
      "смена закрыта",
      "хайп пойман",
    ],
  },
  en: {
    start: [
      "are you ready, kids?", "here we go, here we go, here we go!", "what is up, you scoundrel!", "well, what do you say, people? lets go!",
      "bro, light it up!!!", "everybody clear out!", "the shovel man is back!", "epiccc!",
      "howdy!", "camera, action!", "things are about to get wild!", "im rolling, go wild!",
      "here comes the hype!", "everybody watch!", "live stream, baby!", "bonsai!",
      "i am in!", "you fools, lets go!", "recording started!", "crank the music!",
      "to hell!", "come out, meat!", "chingazez!", "warm-up started!",
      "i wanna go viral!", "hustle!", "i wanna go viral!", "hustle!",
      "go go go",
    ],
    climb: [
      "he is really gonna do it!", "i am filming!", "bro, what a climb!", "#krokohype",
      "do a backflip", "enclosure boss", "daddy is in the house!", "parkour",
      "darwin award!", "you sneaky bug!", "there go the pants!", "what are you doing!",
      "spiderman!", "easy there, boy!", "spider-man!", "star in shock!",
      "i am crashing into the construction site!", "spiderman!", "easy there, dog!", "spider-man - spunk from the hands!",
    ],
    night: [
      "night stream!", "dark as a crocodiles backside...", "silence!", "stealth mode",
      "shhh", "shh, easy!", "quiet as a mouse!", "they are asleep!",
      "dont breathe!", "the moon is burning!", "busted!", "crunched, busted!",
      "scary as heck!", "night vibe!", "busted, bro!", "creepy as heck!",
      "busted, bro!", "creepy as heck!", "hit the dab", "make it quick, school tomorrow",
    ],
    loaded: [
      "ready - throw it!", "mmm, tasty!", "right into the mouth!", "scoop is ready!",
      "shovel full!", "chingazez!", "lunch is served!", "seconds!",
      "eat it!", "dont spill it!", "aim, boy!", "side dish is ready!",
      "delivery!", "lunch on schedule!", "side dish incoming!", "bon appetit!",
      "eat it!", "this is OP!",
    ],
    bonk: [
      "now thats a bonk!", "heard that?", "right on the head!", "thwack!",
      "crunch!", "bonk!", "right in the face!", "headshot!",
      "gg!", "savage!", "minus teeth!", "you absolute beast!",
      "bam in the snout!", "shredded!", "skull in porridge!", "that hurts!",
      "its in!", "one shot!", "ricochet!", "finish him!",
      "headshot!", "gunner is shell-shocked, visibility reduced", "OP!", "nerf the shovel!",
      "ban hammer!", "his head will hurt in the morning", "are you aimbotting?", "dude that is a rap!",
      "crit in the face!",
      "POV: you own this place",
      "way too loud",
    ],
    crit: [
      "oh boy", "critted!", "minus one croc!", "whoa, easy",
      "thats it!", "right in the eggs!!!", "fatality!", "brutality!",
      "sasha you are a jeweler!", "no-scope 360!",
      "the big guy is raging at the croc",
      "the beast is f#cked",
      "POV: he flew away",
    ],
    sneak: [
      "didnt expect that?", "heroic sleep", "you sneaky rat", "reveille!",
      "ninja!", "alarm clock!", "sleep paralysis!", "wake him up!",
      "what a sleepyhead!",
      "POV: quiet heist",
      "egg in the pocket",
    ],
    sand: [
      "eat sand!!!", "crunchy croutons", "gave him a knuckle!", "eat sand!",
      "beach in his mouth!", "crunch crunch!", "moon sugar!",
      "POV: bullseye",
      "sand solves it",
    ],
    poop: [
      "ew!", "the chat is screaming!", "stinks up the whole enclosure!", "sweet bread, brother",
      "bioweapon!", "harvest!", "thats trash!", "eat some shit",
      "sewer burst",
      "where is #PETA looking",
    ],
    hurt: [
      "DIMOOOOON!", "fight, gladiator...", "dont leave yourself open!", "tiktok will not miss that",
      "moving out", "ow, that hurts!", "oh mother!", "mom, i am in shock!",
      "you are cancelled!", "minus vibe!", "you are out!",
      "that guy is in pain",
      "not for the faint of heart",
    ],
    lowHp: [
      "pull yourself together!", "medic, medic, call a medic", "you look kinda pale!", "dont die!",
      "something red is pouring out of you", "pull yourself together!", "resuscitation!", "i will revive you with likes!",
      "final push!", "live, brother!", "hang in there!", "you are a legend!",
      "first aid kit!", "heal, urgently!", "you are on tilt!", "dont throw it!",
      "respawn, brother!",
    ],
    combo: [
      "here comes the heat!", "spin the combo!", "conveyor belt!", "a freaking vacuum cleaner!",
      "like sunflower seeds!", "the shovel is smoking!", "ace, brother!", "dont tilt!",
      "van damme!", "berserk!", "combo, savage!", "meat grinder!",
      "a freaking machine!", "more, more!", "meat, meat, meat!", "conveyor belt, baby!",
      "thats a fact!", "freaking OP!", "easy game!", "rush, brother!",
      "one tap!", "combo, auf!", "sigma flex!", "auf, combo!",
      "meat, auf!", "conveyor belt, for real!", "freaking smurf!", "sweaty game!",
      "OP patch!",
    ],
    counter: [
      "did everyone see that?", "i cant believe my eyes!", "return to sender!", "payback, ha!",
      "sent it back, you rat!", "dark souls!", "parried!", "clutch!",
      "frame perfect!", "freaking cheater!", "dropped the camera!", "right in his face!",
      "nope, crocodile!", "timing god!", "payback, baby!", "return to sender, auf!",
      "clutch, baby!", "parried, OP!", "you are sigma!", "cheater, for real!",
      "ban hammer for him!", "return to sender, for real!", "clutch, auf!", "skill, not a cheat!",
    ],
    win: [
      "we leave in style!", "uploading it!", "what a stunt!", "i got it on camera, i got it!",
      "the boys will be jealous...", "we are out, we are out!", "ay, nice one!", "nice, lets go!",
      "to the top!", "profile pic!", "into the bushes!", "dinner is on me!",
      "a million views, i can feel it!", "the clip is ready!", "helmet in the bushes!", "we are out, legend!",
      "no charges filed!", "filmed it, uploaded it!", "we are legends!", "like, subscribe, ring the bell!",
      "going viral, i can feel it!", "+100500 to karma!", "this is gonna fly!", "clip of the year!",
      "pin it!", "profile pic, for real!", "the warm-up worked!", "the donation landed!",
      "we are sigmas!", "good stuff, brother!", "auf, we are gone!", "reach, baby!",
      "shift is over",
      "hype caught",
    ],
  },
  be: {
    start: [
      "вы гатовыя, дзеці?", "пайшоў, пайшоў, пайшоў!", "чо каго, сучара!", "ну чо народ? пагналі!",
      "братка, жгі!!!", "усім разысціся!", "чалавек-лапата вярнуўся!", "эпікаей!",
      "прывітанне!", "камера, матор!", "зараз будзе мяса!", "я пішу, жгі!",
      "хайп пайшоў!", "усім глядзець!", "эфір, дзетка!", "банзай!",
      "я ў справе!", "прыдуркі, пагналі!", "запіс пайшоў!", "урубай музло!",
      "у пекла!", "мяса, выходзь!", "чыназес!", "прагрэў пайшоў!",
      "хачу ў рэк!", "суета!", "хачу ў рэк!", "мітусня!",
      "гайда гайда гайда!",
    ],
    climb: [
      "ён рэальна гэта зробіць!", "я здымаю!", "бро, залёт!", "хэштэг крокахайп",
      "зрабі сальта!", "бос вальера", "баця ў будынку!", "паркур",
      "прэмію Дарвіна!", "ну ты і жук!", "мінус штаны!", "ты што робіш!",
      "спайдэрмэн!", "акуратней, сабака!", "чалавек-павук!", "зорка ў шоку",
      "я ўлятаю ў будоўлю", "спайдэрмэн!", "акуратней, сабака!", "чалавек-павук - малаф'я з рук!",
    ],
    night: [
      "начны эфір!", "цёмна, як у дупе кракадзіла...", "цішыні!", "па стэлсу",
      "тссс", "тсс, псіхі!", "цішэй, мыш!", "яны спяць!",
      "не дыхай!", "месяц паліць!", "шухер!", "хруснуў, палева!",
      "страшна, жуць!", "начны вайб!", "палева, брат!", "крыпова, жуць!",
      "палева, брат!", "крыпова, жуць!", "зрабі дэб", "давай па хуткаму, заўтра ў школу",
    ],
    loaded: [
      "гатова - шпурляй!", "м-м, смаката!", "давай прама ў пашчу!", "чарпак гатовы!",
      "поўная лапата!", "чыназес!", "абед пад'ехаў!", "дабаўка!",
      "жры!", "не прасып!", "цэлься, сабака!", "гарнір гатовы!",
      "дастаўка!", "абед па раскладу!", "гарнір пад'ехаў!", "смачнага апетыту!",
      "жры!", "гэта імба!",
    ],
    bonk: [
      "вось гэта бонк!", "чуў?", "прама па галаве!", "хлобысь!",
      "хрась!", "бонк!", "у табло!", "хедшот!",
      "гг!", "жуць!", "мінус зубы!", "ну ты бычара!",
      "бам па мордзе!", "у наразку!", "чэрап у кашу!", "боляча!",
      "ёсць прабіццё!", "ваншот!", "рыкашэт!", "фініш хім!",
      "хедшот!", "наводчык кантужаны, бачнасць зніжана", "імба!", "нерф лапаты!",
      "банхамер!", "галава будзе балець раніцай", "у цябе аім?", "чувак гэта рэпчык!",
      "крыт у табло!",
      "POV: ты тут галоўны",
      "занадта гучна",
    ],
    crit: [
      "ай леў", "крытануў!", "мінус кракадзіл!", "воу, палягчэй",
      "так яго!", "па яйках!!!", "фаталіці!", "бруталіці!",
      "саша ты ювелір!", "ноускоп 360!",
      "бугай лютуе на крака",
      "жывёлінцы п#зда",
      "POV: ён паляцеў",
    ],
    sneak: [
      "не чакаў?", "багатырскі сон", "ля ты пацук", "пабудка!",
      "ніндзя!", "будзільнік!", "сонны параліч!", "разбудзі яго!",
      "ну ты і соня!",
      "POV: ціхая крадзеж",
      "яйка ў кішэні",
    ],
    sand: [
      "жры пясок!!!", "сухарыкі, хрусь!", "даў яму на ікл!", "жры пясок!",
      "пляж у роце!", "хрум хрум!", "месяцавы цукар!",
      "POV: у яблычка",
      "пясок вырашае",
    ],
    poop: [
      "фу!", "чат вішчыць!", "смурод на ўвесь вальер!", "салодкі хлеб, брацішка",
      "біязброя!", "ураджай!", "гэта трэш!", "паесць гамна",
      "прарыў каналізацыі",
      "куды глядзіць #PETA",
    ],
    hurt: [
      "ДЗІМОООООН!", "біся, гладыятар...", "не падстаўляйся!", "цік ток такое не прапусціць",
      "выходзім", "ай, боляча ж!", "мамачкі!", "мама, я ў шоку!",
      "цябе адмянілі!", "мінус вайб!", "ты ў аўце!",
      "гэтаму хлопцу балюча",
      "слабанервовым не глядзець",
    ],
    lowHp: [
      "сабярыся, ануча!", "лекара, лекара, паклічце лекара", "ты нейкі бледны!", "не здохні!",
      "з цябе нешта чырвонае льецца", "сабярыся!", "рэанімацыя!", "лайкамі адкачаю!",
      "апошні рывок!", "жыві, брат!", "трымайся!", "ты легенда!",
      "аптэчка!", "хіл, тэрмінова!", "ты ў тыльце!", "не злівай!",
      "рэснісь, брат!",
    ],
    combo: [
      "пайшла гарача!", "круці комбуху!", "канвеер!", "пыласос, блін!",
      "як семкі!", "лапата дыміць!", "эйс, брат!", "не тыльтуй!",
      "ван дам!", "берсерк!", "серыя, жуць!", "мясарубка!",
      "машына, блін!", "яшчэ, яшчэ!", "мяса, мяса, мяса!", "канвеер, дзетка!",
      "гэта база!", "імба, блін!", "ізі катка!", "раш, брат!",
      "вантап!", "серыя, ауф!", "сігма флекс!", "ауф, серыя!",
      "мяса, ауф!", "канвеер, рыл!", "смурф, блін!", "катка потная!",
      "імба патч!",
    ],
    counter: [
      "усе гэта бачылі?", "не веру сваім вачам!", "адваротка!", "здача, ха!",
      "вярнуў, гад!", "дарк соўлс!", "парыраваў!", "клатч!",
      "фрэйм у фрэйм!", "чыцер, блін!", "камеру выраніў!", "у табло яму!",
      "ноу, кракадзіл!", "таймінг, бог!", "здача, дзетка!", "адваротка, ауф!",
      "клатч, дзетка!", "парыраваў, імба!", "ты сігма!", "чыцер, рыл!",
      "банхамер яму!", "адваротка, рыл!", "клатч, ауф!", "скрыл, а не чыт!",
    ],
    win: [
      "сыходзім прыгожа!", "заліваю!", "вось гэта жарт!", "я засняў, я засняў!",
      "пацаны пазайздросцяць...", "валім, валім!", "ай, прыгажун!", "малайчына, валім!",
      "у топ!", "на аву!", "у кусты!", "вячэра на мне!",
      "мільён, чую!", "ролік гатовы!", "каску ў кусты!", "сыходзім, легенда!",
      "артыкула не далі!", "засняў, заліў!", "мы легенды!", "лайк, падпіска, званочак!",
      "у рэкі, я чую!", "+100500 да кармы!", "гэта заляціць!", "кліп года!",
      "у закрэп!", "на аву, рыл!", "прагрэў удаўся!", "донат прыляцеў!",
      "мы сігмы!", "харош, брат!", "ауф, пайшлі!", "ахопы, дзетка!",
      "змена зачынена",
      "хайп злоўлены",
    ],
  },
};

const _norm = (s) => String(s).toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/gi, ' ').trim();
const _tokens = (s) => new Set(_norm(s).split(' ').filter(Boolean));

function _matchScore(a, b) {
  const na = _norm(a);
  const nb = _norm(b);
  if (!na || !nb) return 0;
  if (na === nb) return 100;
  const ta = _tokens(a);
  const tb = _tokens(b);
  let common = 0;
  for (const t of ta) if (tb.has(t)) common++;
  const union = ta.size + tb.size - common || 1;
  let prefix = 0;
  while (prefix < na.length && prefix < nb.length && na[prefix] === nb[prefix]) prefix++;
  return (common / union) * 10 + prefix / Math.max(na.length, nb.length);
}

const _planCache = new Map();

/**
 * План реплик вида: для каждой текущей строки выбирается записанный файл, чей текст
 * совпадает с ней (тогда в чате и субтитре текущая строка), а если записи с такой
 * формулировкой нет — свободный файл с наиболее близким текстом, и тогда показывается
 * именно то, что произнесено в записи. Аудио и текст в ролике не расходятся.
 */
export function operatorLinePlan(kind, lines, lang = 'ru') {
  if (!Array.isArray(lines) || !lines.length) return [];
  const rec = (OP_RECORDED[lang] && OP_RECORDED[lang][kind]) || OP_RECORDED.ru[kind] || [];
  if (!rec.length) return lines.map((text, idx) => ({ text, idx }));
  const key = kind + '|' + lang + '|' + lines.length;
  const cached = _planCache.get(key);
  if (cached && cached.src === lines) return cached.plan;
  const used = new Array(rec.length).fill(false);
  const plan = new Array(lines.length);
  const pending = [];
  // Первый проход: точные совпадения по нормализованному тексту.
  for (let i = 0; i < lines.length; i++) {
    const want = _norm(lines[i]);
    let found = -1;
    for (let j = 0; j < rec.length; j++) {
      if (!used[j] && _norm(rec[j]) === want) { found = j; break; }
    }
    if (found >= 0) {
      used[found] = true;
      plan[i] = { text: lines[i], idx: found };
    } else {
      pending.push(i);
    }
  }
  // Второй проход: для строк без точной записи берём самый близкий свободный файл
  // и показываем записанный текст, чтобы голос и субтитр совпадали.
  for (const i of pending) {
    let best = -1;
    let bestScore = -1;
    for (let j = 0; j < rec.length; j++) {
      if (used[j]) continue;
      const score = _matchScore(lines[i], rec[j]);
      if (score > bestScore) { bestScore = score; best = j; }
    }
    if (best >= 0) {
      used[best] = true;
      plan[i] = { text: rec[best], idx: best };
    } else {
      plan[i] = { text: lines[i], idx: i };
    }
  }
  _planCache.set(key, { src: lines, plan });
  return plan;
}
