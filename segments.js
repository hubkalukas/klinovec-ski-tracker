// Reálná GPS data všech 9 sjezdových segmentů, lanovek a bodů zájmu na Klínovci
export const KLINOVEC_LIFTS = [
  {
    name: 'LD CineStar Express (B)',
    start: [50.40595, 12.97735],
    end: [50.39655, 12.96935]
  },
  {
    name: 'LD Suzuki (C)',
    start: [50.40615, 12.97225],
    end: [50.39745, 12.96775]
  },
  {
    name: 'LD Dámská (A)',
    start: [50.40325, 12.98275],
    end: [50.39645, 12.96985]
  }
];

export const KLINOVEC_LANDMARKS = [
  { name: 'Klínovec 1 244 m', lat: 50.3962, lng: 12.9685 },
  { name: 'Dolní stanice B', lat: 50.4062, lng: 12.9776 },
  { name: 'Dolní stanice C', lat: 50.4064, lng: 12.9722 },
  { name: 'Dámská nástup', lat: 50.4035, lng: 12.9830 }
];

export const KLINOVEC_SEGMENTS = [
  {
    id: 11453807,
    name: 'Klínovec: Pařezovka',
    shortName: 'Pařezovka (celá)',
    piste: 'Červená 3',
    difficulty: 'red',
    distanceM: 1290,
    dropM: 274,
    gradePct: -21.1,
    crSec: 60,
    crSpeedKmh: 77.8,
    crHolder: 'CR 1. místo',
    top10Sec: 67,
    top10SpeedKmh: 69.6,
    initialPrSec: 84,
    initialPrSpeedKmh: 55.5,
    attempts: 27865,
    status: 'open',
    gateRadiusM: 38,
    start: [50.396739, 12.969386, 1233.4],
    end: [50.405846, 12.977297, 955.2],
    path: [
      [50.396739,12.969386,1233.4],[50.397082,12.970147,1220.8],[50.397563,12.971086,1207.5],
      [50.398158,12.972283,1184.3],[50.398726,12.973509,1151.3],[50.399501,12.974848,1112.1],
      [50.400597,12.975466,1070.5],[50.401414,12.975351,1048.6],[50.402154,12.975634,1033.7],
      [50.40322,12.975843,1000.2],[50.404435,12.976352,975.1],[50.405389,12.976927,960.1],
      [50.405846,12.977297,955.2]
    ],
    crSplits: [
      { label: '0–210 m (Start)', distM: 210, crSec: 15, crKmh: 51.7 },
      { label: '210–415 m (Horní hang)', distM: 415, crSec: 26, crKmh: 71.2 },
      { label: '415–625 m (Padák -31 %)', distM: 625, crSec: 34, crKmh: 90.8 },
      { label: '625–830 m (Dolní střed)', distM: 830, crSec: 43, crKmh: 83.8 },
      { label: '830–1040 m (Spodní hang)', distM: 1040, crSec: 52, crKmh: 86.1 },
      { label: '1040–1250 m (Dojezd)', distM: 1250, crSec: 60, crKmh: 82.6 }
    ],
    tip: 'Letmý start od lanovky (50+ km/h) ušetří 3–4 s na prvních 200 m. Klíčový je padák v 420–630 m.'
  },
  {
    id: 38477795,
    name: '[Klínovec] Pařezovka (3)',
    shortName: 'Pařezovka (3)',
    piste: 'Červená 3',
    difficulty: 'red',
    distanceM: 1330,
    dropM: 267,
    gradePct: -20.0,
    crSec: 54,
    crSpeedKmh: 89.2,
    crHolder: 'CR 1. místo',
    top10Sec: 63,
    top10SpeedKmh: 76.5,
    initialPrSec: 77,
    initialPrSpeedKmh: 62.6,
    attempts: 29017,
    status: 'open',
    gateRadiusM: 38,
    start: [50.39683, 12.969759, 1228.8],
    end: [50.405768, 12.977092, 955.8],
    path: [
      [50.39683,12.969759,1228.8],[50.397312,12.970488,1214.5],[50.397737,12.971547,1200.9],
      [50.39831,12.972627,1174.7],[50.398952,12.973769,1142.5],[50.399621,12.974972,1107.0],
      [50.400597,12.975466,1070.5],[50.401298,12.975339,1051.5],[50.401937,12.975576,1040.2],
      [50.402894,12.975795,1008.4],[50.403994,12.976045,984.1],[50.404967,12.976736,965.8],
      [50.405768,12.977092,955.8]
    ],
    tip: 'Startuje o kousek níž než starší Pařezovka. Rekord vyžaduje průměr kolem 90 km/h.'
  },
  {
    id: 38572967,
    name: 'Blue upper part',
    shortName: 'Horní úsek',
    piste: 'Horní Pařezovka',
    difficulty: 'blue',
    distanceM: 400,
    dropM: 109,
    gradePct: -26.5,
    crSec: 19,
    crSpeedKmh: 76.4,
    crHolder: 'CR 1. místo (2. místo 28 s)',
    top10Sec: 31,
    top10SpeedKmh: 46.8,
    initialPrSec: 40,
    initialPrSpeedKmh: 36.3,
    attempts: 26273,
    status: 'open',
    gateRadiusM: 35,
    start: [50.396382, 12.969111, 1235.5],
    end: [50.399166, 12.974402, 1127.3],
    path: [
      [50.396382,12.969111,1235.5],[50.396739,12.969386,1233.4],[50.397131,12.970273,1218.8],
      [50.397706,12.971367,1203.4],[50.398422,12.972763,1169.6],[50.399166,12.974402,1127.3]
    ],
    tip: 'První čas 19 s je nejspíš GPS chyba. Čisté 2. místo (28 s / 51,9 km/h) je reálně k překonání.'
  },
  {
    id: 38573000,
    name: 'Red lower part',
    shortName: 'Dolní sprint',
    piste: 'Dolní Pařezovka',
    difficulty: 'red',
    distanceM: 350,
    dropM: 77,
    gradePct: -21.6,
    crSec: 15,
    crSpeedKmh: 85.6,
    crHolder: 'CR 1. místo',
    top10Sec: 18,
    top10SpeedKmh: 71.3,
    initialPrSec: 24,
    initialPrSpeedKmh: 53.5,
    attempts: 30594,
    status: 'open',
    gateRadiusM: 35,
    start: [50.401854, 12.97554, 1041.6],
    end: [50.405258, 12.976887, 961.6],
    path: [
      [50.401854,12.97554,1041.6],[50.402555,12.975728,1018.6],[50.40322,12.975843,1000.2],
      [50.40384,12.976014,987.0],[50.404435,12.976352,975.1],[50.405258,12.976887,961.6]
    ],
    tip: 'Krátký 350m sprint. Do brány v 1 041 m je potřeba přiletět už v rychlosti přes 85 km/h.'
  },
  {
    id: 38477815,
    name: '[Klínovec] Turistická (10)',
    shortName: 'Turistická (10)',
    piste: 'Modrá 10',
    difficulty: 'blue',
    distanceM: 1510,
    dropM: 237,
    gradePct: -15.6,
    crSec: 93,
    crSpeedKmh: 58.7,
    crHolder: 'CR 1. místo',
    top10Sec: 123,
    top10SpeedKmh: 44.3,
    initialPrSec: null,
    initialPrSpeedKmh: null,
    attempts: 4277,
    status: 'closed',
    gateRadiusM: 42,
    start: [50.397536, 12.967716, 1238.4],
    end: [50.406196, 12.97225, 1000.4],
    path: [
      [50.397536,12.967716,1238.4],[50.399831,12.965762,1222.1],[50.4018,12.9670,1160.0],
      [50.4038,12.9692,1090.0],[50.406196,12.97225,1000.4]
    ],
    tip: 'Zatím zavřená. Jakmile ji otevřou, má ze všech úseků nejnižší laťku na CR (58,7 km/h).'
  },
  {
    id: 8859210,
    name: 'Blaue bis zum Lift',
    shortName: 'Modrá k Suzuki',
    piste: 'Modrá 10 (k Suzuki)',
    difficulty: 'blue',
    distanceM: 1540,
    dropM: 240,
    gradePct: -15.5,
    crSec: 95,
    crSpeedKmh: 58.5,
    crHolder: 'CR 1. místo',
    top10Sec: 122,
    top10SpeedKmh: 45.5,
    initialPrSec: null,
    initialPrSpeedKmh: null,
    attempts: 3359,
    status: 'closed',
    gateRadiusM: 42,
    start: [50.397499, 12.967724, 1238.8],
    end: [50.405679, 12.972204, 1004.5],
    path: [
      [50.397499,12.967724,1238.8],[50.399831,12.965762,1222.1],[50.4018,12.9670,1160.0],
      [50.4036,12.9690,1095.0],[50.405679,12.972204,1004.5]
    ],
    tip: 'Překrývá se s Turistickou (10). Jednou čistou jízdou po otevření vezmeš oba rekordy.'
  },
  {
    id: 40775008,
    name: '[Klínovec] Turistická (10) kratší',
    shortName: 'Turistická kratší',
    piste: 'Modrá 10',
    difficulty: 'blue',
    distanceM: 1380,
    dropM: 227,
    gradePct: -16.4,
    crSec: 76,
    crSpeedKmh: 65.5,
    crHolder: 'CR 1. místo',
    top10Sec: 100,
    top10SpeedKmh: 49.8,
    initialPrSec: null,
    initialPrSpeedKmh: null,
    attempts: 5075,
    status: 'closed',
    gateRadiusM: 42,
    start: [50.398542, 12.967114, 1229.2],
    end: [50.405983, 12.972177, 1001.8],
    path: [
      [50.398542,12.967114,1229.2],[50.399831,12.965762,1222.1],[50.4018,12.9670,1160.0],
      [50.4038,12.9692,1090.0],[50.405983,12.972177,1001.8]
    ],
    tip: 'Kratší varianta Turistické bez plochého začátku. Po otevření třetí rekord na jednu jízdu.'
  },
  {
    id: 38477856,
    name: '[Klínovec] Dámská (2)',
    shortName: 'Dámská (2)',
    piste: 'Modrá 2',
    difficulty: 'blue',
    distanceM: 1360,
    dropM: 222,
    gradePct: -16.3,
    crSec: 53,
    crSpeedKmh: 92.5,
    crHolder: 'CR 1. místo',
    top10Sec: 72,
    top10SpeedKmh: 68.1,
    initialPrSec: 107,
    initialPrSpeedKmh: 45.8,
    attempts: 39219,
    status: 'open',
    gateRadiusM: 40,
    start: [50.396406, 12.969797, 1231.0],
    end: [50.403074, 12.982579, 1011.7],
    path: [
      [50.396406,12.969797,1231.0],[50.396465,12.972282,1200.2],[50.396306,12.974303,1162.4],
      [50.398065,12.97742,1121.0],[50.399883,12.979089,1086.9],[50.401778,12.98079,1039.7],
      [50.403074,12.982579,1011.7]
    ],
    tip: 'Nejvytíženější sjezdovka s extrémním CR 92,5 km/h. Dobrý cíl je TOP 10 (1:12 / 68 km/h).'
  },
  {
    id: 9118294,
    name: 'Damska (modra)',
    shortName: 'Dámská (modrá)',
    piste: 'Modrá 2',
    difficulty: 'blue',
    distanceM: 1400,
    dropM: 219,
    gradePct: -15.6,
    crSec: 54,
    crSpeedKmh: 93.7,
    crHolder: 'CR 1. místo',
    top10Sec: 73,
    top10SpeedKmh: 69.3,
    initialPrSec: 110,
    initialPrSpeedKmh: 46.0,
    attempts: 39775,
    status: 'open',
    gateRadiusM: 40,
    start: [50.396406, 12.969797, 1231.0],
    end: [50.403219, 12.982727, 1009.2],
    path: [
      [50.396406,12.969797,1231.0],[50.396419,12.972382,1198.4],[50.396371,12.974454,1159.6],
      [50.398126,12.977588,1119.8],[50.400068,12.979175,1082.7],[50.401924,12.981049,1036.0],
      [50.403219,12.982727,1009.2]
    ],
    tip: 'O 40 m delší verze Dámské až k nástupu. Cíl TOP 10 je 1:13 (69,3 km/h).'
  }
];

// Referenční CR stopa na Pařezovce (11453807) [t, d, alt, kmh, lat, lng]
export const PAREZOVKA_CR_TRACE = [
  [0,0,1231.1,29.1,50.396718,12.969448],[3,25.6,1227.6,31.7,50.396851,12.969743],[6,65.9,1220.4,42.3,50.397069,12.970194],
  [9,112.1,1213.4,52.8,50.397313,12.970721],[12,162.3,1207.1,58.7,50.397595,12.971271],[15,215.5,1197.4,62.5,50.397949,12.971771],
  [18,268.4,1183.3,63.8,50.398209,12.972391],[21,323.2,1165.6,65.2,50.398522,12.972981],[24,388.8,1146.2,72.9,50.398889,12.973705],
  [27,456.0,1125.8,78.4,50.399258,12.974451],[30,530.3,1102.1,85.8,50.399764,12.975130],[33,608.7,1077.2,92.5,50.400396,12.975612],
  [36,687.0,1055.3,94.1,50.401096,12.975604],[39,759.3,1039.5,89.6,50.401743,12.975671],[42,822.4,1027.0,79.3,50.402304,12.975811],
  [45,890.5,1011.7,78.8,50.402913,12.975912],[48,963.5,1000.0,85.8,50.403563,12.976043],[51,1035.0,987.1,86.8,50.404190,12.976267],
  [54,1111.5,974.4,91.7,50.404830,12.976659],[57,1172.7,966.2,81.5,50.405348,12.976943],[60,1243.0,959.4,78.3,50.405862,12.977103]
];
