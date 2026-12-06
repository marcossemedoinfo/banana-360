/**
 * worlds.js — Os 5 mundos panorâmicos 360° de Ache a Banana 360°
 * Cada mundo gera céu, horizonte 360°, astros, cenário em camadas, elementos animados,
 * iscas amarelas (decoys) e a banana escondida em coordenadas esféricas.
 */

import { createRNG, sphericalToVec3, normAngleDeg } from './math.js';

export const WORLDS = [
  {
    id: 'selva',
    name: 'Selva Tropical',
    subtitle: 'Copa esmeralda, tucanos e cachoeiras',
    difficulty: 'Fácil',
    starsTarget: [15, 30, 50],
    icon: '🌴',
    accent: '#22c55e',
    bananaScale: 0.052,
    skyStops: [
      [0.0, '#0c4a6e'],
      [0.28, '#0284c7'],
      [0.46, '#7dd3fc'],
      [0.505, '#fef08a'],
      [0.53, '#166534'],
      [0.72, '#14532d'],
      [1.0, '#052e16'],
    ],
    horizonLayers: [
      { color: '#15803d', amp: 0.14, freq1: 3, freq2: 7, base: 0.01, type: 'hills' },
      { color: '#166534', amp: 0.09, freq1: 5, freq2: 11, base: -0.02, type: 'canopy' },
    ],
    celestial: { type: 'sun', lon: 42, lat: 46, size: 0.11, color: '#fef08a', glow: 'rgba(253,224,71,0.45)' },
    seed: 1011,
    bananaLatRange: [-22, 34],
  },
  {
    id: 'praia',
    name: 'Praia Paradisíaca',
    subtitle: 'Mar turquesa, coqueiros e veleiros',
    difficulty: 'Fácil',
    starsTarget: [18, 35, 55],
    icon: '🏖️',
    accent: '#06b6d4',
    bananaScale: 0.048,
    skyStops: [
      [0.0, '#0369a1'],
      [0.26, '#38bdf8'],
      [0.45, '#bae6fd'],
      [0.50, '#fef3c7'],
      [0.508, '#0284c7'],
      [0.64, '#0891b2'],
      [0.76, '#f5d08a'],
      [1.0, '#d4a359'],
    ],
    horizonLayers: [
      { color: '#0e7490', amp: 0.03, freq1: 4, freq2: 9, base: -0.005, type: 'islands' },
      { color: '#0369a1', amp: 0.012, freq1: 12, freq2: 23, base: -0.015, type: 'waves' },
    ],
    celestial: { type: 'sun', lon: 315, lat: 38, size: 0.12, color: '#fff7d6', glow: 'rgba(251,191,36,0.5)' },
    seed: 2027,
    bananaLatRange: [-28, 28],
  },
  {
    id: 'neon',
    name: 'Cidade Neon',
    subtitle: 'Arranha-céus luminosos e drones à noite',
    difficulty: 'Médio',
    starsTarget: [22, 42, 65],
    icon: '🌃',
    accent: '#00e5ff',
    bananaScale: 0.043,
    skyStops: [
      [0.0, '#020617'],
      [0.28, '#0f172a'],
      [0.46, '#164e63'],
      [0.50, '#0e7490'],
      [0.52, '#0b1120'],
      [0.75, '#090d16'],
      [1.0, '#030712'],
    ],
    horizonLayers: [
      { color: '#0f172a', amp: 0.22, freq1: 9, freq2: 19, base: 0.0, type: 'skyline' },
      { color: '#020617', amp: 0.14, freq1: 13, freq2: 27, base: -0.02, type: 'skyline' },
    ],
    celestial: { type: 'moon', lon: 145, lat: 48, size: 0.085, color: '#e2e8f0', glow: 'rgba(148,163,184,0.35)' },
    seed: 3049,
    bananaLatRange: [-24, 42],
  },
  {
    id: 'mar',
    name: 'Fundo do Mar',
    subtitle: 'Recifes de corais, cardumes e bolhas',
    difficulty: 'Difícil',
    starsTarget: [25, 48, 75],
    icon: '🐠',
    accent: '#38bdf8',
    bananaScale: 0.039,
    skyStops: [
      [0.0, '#67e8f9'],
      [0.18, '#0ea5e9'],
      [0.42, '#0369a1'],
      [0.55, '#0c4a6e'],
      [0.78, '#082f49'],
      [1.0, '#1e293b'],
    ],
    horizonLayers: [
      { color: '#0b3b5c', amp: 0.15, freq1: 4, freq2: 11, base: -0.02, type: 'reef' },
      { color: '#072a42', amp: 0.09, freq1: 7, freq2: 17, base: -0.06, type: 'reef' },
    ],
    celestial: { type: 'caustics', lon: 0, lat: 78, size: 0.24, color: '#bae6fd', glow: 'rgba(125,211,252,0.45)' },
    seed: 4073,
    bananaLatRange: [-34, 34],
  },
  {
    id: 'espaco',
    name: 'Estação Espacial',
    subtitle: 'Órbita cósmica, nebulosas e asteroides',
    difficulty: 'Mestre',
    starsTarget: [28, 55, 85],
    icon: '🚀',
    accent: '#f59e0b',
    bananaScale: 0.035,
    skyStops: [
      [0.0, '#020617'],
      [0.35, '#090d1f'],
      [0.50, '#0f172a'],
      [0.68, '#0c2340'],
      [0.86, '#0369a1'],
      [1.0, '#38bdf8'],
    ],
    horizonLayers: [
      { color: 'rgba(14, 165, 233, 0.28)', amp: 0.02, freq1: 2, freq2: 5, base: -0.24, type: 'atmosphere' },
    ],
    celestial: { type: 'planet', lon: 220, lat: 36, size: 0.17, color: '#fb923c', glow: 'rgba(251,146,60,0.3)' },
    seed: 5099,
    bananaLatRange: [-45, 52],
  },
];

/**
 * Gera a cena completa 360° para o mundo escolhido, com uma posição aleatória
 * e desafiadora para a banana escondida.
 */
export function buildWorldScene(worldId) {
  const world = WORLDS.find((w) => w.id === worldId) || WORLDS[0];
  const rng = createRNG(world.seed);
  const props = [];

  const addProp = (item) => {
    const dir = sphericalToVec3(item.lon, item.lat);
    props.push({
      ...item,
      dir,
      baseLon: item.lon,
      baseLat: item.lat,
    });
  };

  if (world.id === 'selva') {
    // Nuvens
    for (let i = 0; i < 14; i++) {
      addProp({
        kind: 'cloud',
        layer: 0,
        lon: rng() * 360,
        lat: 18 + rng() * 44,
        size: 0.14 + rng() * 0.14,
        driftLon: 0.7 + rng() * 0.6,
        alpha: 0.78,
      });
    }
    // Árvores tropicais & palmeiras em volta do horizonte
    for (let i = 0; i < 28; i++) {
      addProp({
        kind: i % 3 === 0 ? 'palm' : 'jungleTree',
        layer: 1,
        lon: (i * 360) / 28 + (rng() - 0.5) * 9,
        lat: -12 + rng() * 14,
        size: 0.2 + rng() * 0.12,
        hue: 120 + rng() * 32,
        flip: rng() > 0.5 ? 1 : -1,
      });
    }
    // Cipós pendurados no topo
    for (let i = 0; i < 16; i++) {
      addProp({
        kind: 'vine',
        layer: 2,
        lon: rng() * 360,
        lat: 26 + rng() * 32,
        size: 0.16 + rng() * 0.1,
        phase: rng() * Math.PI * 2,
      });
    }
    // Flores tropicais & cachoeiras
    for (let i = 0; i < 16; i++) {
      addProp({
        kind: 'flower',
        layer: 2,
        lon: rng() * 360,
        lat: -32 + rng() * 24,
        size: 0.055 + rng() * 0.03,
        color: ['#f43f5e', '#fb7185', '#f97316', '#facc15'][Math.floor(rng() * 4)],
      });
    }
    // Tucanos voando
    for (let i = 0; i < 7; i++) {
      addProp({
        kind: 'toucan',
        layer: 2,
        lon: rng() * 360,
        lat: 8 + rng() * 32,
        size: 0.075 + rng() * 0.025,
        driftLon: (rng() > 0.5 ? 1 : -1) * (4 + rng() * 4),
        bobAmp: 2.2,
        bobFreq: 1.8 + rng(),
        phase: rng() * 6.28,
      });
    }
    // Iscas amarelas (mangas douradas e flores amarelas)
    for (let i = 0; i < 9; i++) {
      addProp({
        kind: 'decoyMango',
        layer: 2,
        lon: rng() * 360,
        lat: -20 + rng() * 48,
        size: 0.048 + rng() * 0.014,
        rot: (rng() - 0.5) * 1.4,
        isDecoy: true,
        decoyLabel: 'Ops! Isso é uma manga dourada 🥭',
      });
    }
    // Vaga-lumes / pólen dourado
    for (let i = 0; i < 24; i++) {
      addProp({
        kind: 'sparkle',
        layer: 3,
        lon: rng() * 360,
        lat: -25 + rng() * 65,
        size: 0.015 + rng() * 0.012,
        color: '#fde047',
        bobAmp: 3,
        bobFreq: 1.2 + rng() * 1.4,
        phase: rng() * 6.28,
      });
    }
  } else if (world.id === 'praia') {
    for (let i = 0; i < 16; i++) {
      addProp({
        kind: 'cloud',
        layer: 0,
        lon: rng() * 360,
        lat: 16 + rng() * 42,
        size: 0.15 + rng() * 0.15,
        driftLon: 0.9 + rng() * 0.7,
        alpha: 0.9,
      });
    }
    for (let i = 0; i < 16; i++) {
      addProp({
        kind: 'palm',
        layer: 1,
        lon: (i * 360) / 16 + (rng() - 0.5) * 14,
        lat: -10 + rng() * 12,
        size: 0.22 + rng() * 0.1,
        flip: rng() > 0.5 ? 1 : -1,
      });
    }
    for (let i = 0; i < 9; i++) {
      addProp({
        kind: 'sailboat',
        layer: 1,
        lon: rng() * 360,
        lat: -3 - rng() * 5,
        size: 0.08 + rng() * 0.04,
        driftLon: (rng() > 0.5 ? 1 : -1) * (1.2 + rng() * 1.2),
        color: ['#ef4444', '#f97316', '#eab308', '#06b6d4', '#f43f5e'][i % 5],
      });
    }
    for (let i = 0; i < 11; i++) {
      addProp({
        kind: 'umbrella',
        layer: 2,
        lon: rng() * 360,
        lat: -26 + rng() * 10,
        size: 0.1 + rng() * 0.04,
        color: ['#ef4444', '#0ea5e9', '#f59e0b', '#10b981', '#ec4899'][i % 5],
      });
    }
    for (let i = 0; i < 10; i++) {
      addProp({
        kind: 'seagull',
        layer: 2,
        lon: rng() * 360,
        lat: 10 + rng() * 36,
        size: 0.055 + rng() * 0.025,
        driftLon: (rng() > 0.5 ? 1 : -1) * (5 + rng() * 4),
        bobAmp: 1.8,
        bobFreq: 2.2 + rng(),
        phase: rng() * 6.28,
      });
    }
    // Iscas (estrelas-do-mar amarelas e pranchas)
    for (let i = 0; i < 10; i++) {
      addProp({
        kind: 'decoyStarfish',
        layer: 2,
        lon: rng() * 360,
        lat: -36 + rng() * 48,
        size: 0.046 + rng() * 0.014,
        rot: rng() * Math.PI * 2,
        isDecoy: true,
        decoyLabel: 'Quase! Isso é uma estrela-do-mar ⭐',
      });
    }
  } else if (world.id === 'neon') {
    // Estrelas no céu noturno
    for (let i = 0; i < 65; i++) {
      addProp({
        kind: 'star',
        layer: 0,
        lon: rng() * 360,
        lat: 12 + rng() * 72,
        size: 0.008 + rng() * 0.012,
        phase: rng() * 6.28,
      });
    }
    // Torres e arranha-céus neon
    for (let i = 0; i < 24; i++) {
      addProp({
        kind: 'skyscraper',
        layer: 1,
        lon: (i * 360) / 24 + (rng() - 0.5) * 6,
        lat: -6 + rng() * 14,
        size: 0.22 + rng() * 0.16,
        accent: ['#00e5ff', '#f59e0b', '#fb7185', '#34d399', '#38bdf8'][i % 5],
      });
    }
    // Letreiros holográficos flutuantes
    const neonColors = ['#00e5ff', '#facc15', '#fb7185', '#34d399', '#fb923c'];
    for (let i = 0; i < 18; i++) {
      addProp({
        kind: 'neonSign',
        layer: 2,
        lon: rng() * 360,
        lat: -10 + rng() * 40,
        size: 0.08 + rng() * 0.05,
        color: neonColors[i % neonColors.length],
        shape: i % 3,
      });
    }
    // Carros voadores / drones
    for (let i = 0; i < 12; i++) {
      addProp({
        kind: 'drone',
        layer: 2,
        lon: rng() * 360,
        lat: 4 + rng() * 36,
        size: 0.05 + rng() * 0.025,
        driftLon: (rng() > 0.5 ? 1 : -1) * (6 + rng() * 6),
        bobAmp: 1.2,
        bobFreq: 1.5 + rng(),
        phase: rng() * 6.28,
        color: i % 2 === 0 ? '#00e5ff' : '#fb923c',
      });
    }
    // Iscas (crescentes neon amarelos)
    for (let i = 0; i < 10; i++) {
      addProp({
        kind: 'decoyNeonArc',
        layer: 2,
        lon: rng() * 360,
        lat: -20 + rng() * 58,
        size: 0.044 + rng() * 0.015,
        rot: rng() * Math.PI * 2,
        isDecoy: true,
        decoyLabel: 'Pegadinha! Era um neon amarelo 💡',
      });
    }
  } else if (world.id === 'mar') {
    // Algas gigantes
    for (let i = 0; i < 24; i++) {
      addProp({
        kind: 'kelp',
        layer: 1,
        lon: (i * 360) / 24 + (rng() - 0.5) * 10,
        lat: -28 + rng() * 14,
        size: 0.2 + rng() * 0.14,
        phase: rng() * 6.28,
      });
    }
    // Corais coloridos
    const coralColors = ['#fb7185', '#f97316', '#34d399', '#f43f5e', '#38bdf8'];
    for (let i = 0; i < 20; i++) {
      addProp({
        kind: 'coral',
        layer: 1,
        lon: rng() * 360,
        lat: -36 + rng() * 18,
        size: 0.1 + rng() * 0.07,
        color: coralColors[i % coralColors.length],
      });
    }
    // Águas-vivas brilhantes
    for (let i = 0; i < 9; i++) {
      addProp({
        kind: 'jellyfish',
        layer: 2,
        lon: rng() * 360,
        lat: 6 + rng() * 44,
        size: 0.08 + rng() * 0.04,
        bobAmp: 3.5,
        bobFreq: 0.9 + rng() * 0.7,
        phase: rng() * 6.28,
        color: i % 2 === 0 ? '#67e8f9' : '#fda4af',
      });
    }
    // Peixes tropicais
    for (let i = 0; i < 18; i++) {
      addProp({
        kind: 'fish',
        layer: 2,
        lon: rng() * 360,
        lat: -22 + rng() * 52,
        size: 0.05 + rng() * 0.03,
        driftLon: (rng() > 0.5 ? 1 : -1) * (3 + rng() * 5),
        bobAmp: 1.5,
        bobFreq: 1.8 + rng(),
        phase: rng() * 6.28,
        color: ['#fb923c', '#38bdf8', '#f43f5e', '#34d399'][i % 4],
      });
    }
    // Iscas (peixes-cirurgião amarelos)
    for (let i = 0; i < 10; i++) {
      addProp({
        kind: 'decoyYellowFish',
        layer: 2,
        lon: rng() * 360,
        lat: -28 + rng() * 58,
        size: 0.045 + rng() * 0.015,
        driftLon: (rng() > 0.5 ? 1 : -1) * (2.5 + rng() * 2.5),
        bobAmp: 1.4,
        bobFreq: 1.4 + rng(),
        phase: rng() * 6.28,
        isDecoy: true,
        decoyLabel: 'Glub! Isso é um peixe amarelo 🐠',
      });
    }
    // Bolhas subindo
    for (let i = 0; i < 32; i++) {
      addProp({
        kind: 'bubble',
        layer: 3,
        lon: rng() * 360,
        lat: -40 + rng() * 100,
        size: 0.016 + rng() * 0.02,
        bobAmp: 4,
        bobFreq: 0.6 + rng() * 0.8,
        phase: rng() * 6.28,
      });
    }
  } else if (world.id === 'espaco') {
    // Campo estelar denso 360°
    for (let i = 0; i < 120; i++) {
      addProp({
        kind: 'star',
        layer: 0,
        lon: rng() * 360,
        lat: -60 + rng() * 138,
        size: 0.006 + rng() * 0.014,
        phase: rng() * 6.28,
      });
    }
    // Nebulosas coloridas
    const nebColors = ['rgba(56,189,248,0.18)', 'rgba(251,146,60,0.16)', 'rgba(52,211,153,0.14)', 'rgba(244,63,94,0.14)'];
    for (let i = 0; i < 10; i++) {
      addProp({
        kind: 'nebula',
        layer: 0,
        lon: rng() * 360,
        lat: -15 + rng() * 75,
        size: 0.34 + rng() * 0.22,
        color: nebColors[i % nebColors.length],
      });
    }
    // Asteroides flutuantes
    for (let i = 0; i < 22; i++) {
      addProp({
        kind: 'asteroid',
        layer: 1,
        lon: rng() * 360,
        lat: -42 + rng() * 94,
        size: 0.065 + rng() * 0.065,
        rot: rng() * Math.PI * 2,
        driftLon: (rng() - 0.5) * 2.2,
      });
    }
    // Satélites e módulos espaciais
    for (let i = 0; i < 8; i++) {
      addProp({
        kind: 'satellite',
        layer: 2,
        lon: rng() * 360,
        lat: -18 + rng() * 62,
        size: 0.09 + rng() * 0.04,
        driftLon: (rng() > 0.5 ? 1 : -1) * (1.8 + rng() * 2.2),
        rot: (rng() - 0.5) * 0.6,
      });
    }
    // Astronauta flutuando
    addProp({
      kind: 'astronaut',
      layer: 2,
      lon: 65,
      lat: 14,
      size: 0.11,
      bobAmp: 2.5,
      bobFreq: 0.8,
      phase: 0,
    });
    // Iscas (luas crescentes douradas)
    for (let i = 0; i < 11; i++) {
      addProp({
        kind: 'decoyCrescent',
        layer: 2,
        lon: rng() * 360,
        lat: -42 + rng() * 92,
        size: 0.038 + rng() * 0.015,
        rot: rng() * Math.PI * 2,
        isDecoy: true,
        decoyLabel: 'Engano cósmico! Era uma lua crescente 🌙',
      });
    }
  }

  // Escolhe posição aleatória real (Math.random) para a banana escondida,
  // garantindo que não nasça bem na frente do jogador (0°), para incentivar explorar 360°!
  const rawLon = 40 + Math.random() * 280; // entre 40° e 320°
  const lon = normAngleDeg(rawLon);
  const [minLat, maxLat] = world.bananaLatRange;
  const lat = minLat + Math.random() * (maxLat - minLat);

  const banana = {
    kind: 'banana',
    layer: 2,
    lon,
    lat,
    baseLon: lon,
    baseLat: lat,
    dir: sphericalToVec3(lon, lat),
    size: world.bananaScale,
    rot: (Math.random() - 0.5) * 1.1,
    found: false,
    foundAnim: 0,
  };

  return {
    world,
    props,
    banana,
  };
}
