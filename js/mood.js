// Auto ambience: reads the words on the current page and picks a matching
// soundscape + scene. Pure keyword scoring — fast, private, works offline.

export const MOODS = [
  { id: 'rain', label: 'Rain', sound: 'rain', scene: 'rain',
    words: { rain: 3, rains: 3, raining: 3, rained: 2, rainy: 3, drizzle: 3, downpour: 4, storm: 3, stormy: 3, thunder: 3, lightning: 2, puddle: 2, puddles: 2, umbrella: 2, drenched: 2, soaked: 1, showers: 2, wet: 1, raindrops: 3, monsoon: 4, gutter: 1 } },
  { id: 'snow', label: 'Snow', sound: 'brown', scene: 'snow',
    words: { snow: 4, snowing: 4, snowfall: 4, snowflake: 3, snowflakes: 3, blizzard: 4, frost: 2, frozen: 2, ice: 1, icy: 2, winter: 2, sleigh: 3, sledge: 2, christmas: 2, cold: 1, freezing: 2, shiver: 1, shivered: 1, white: 0.3 } },
  { id: 'fire', label: 'Fireside', sound: 'fire', scene: 'dust',
    words: { fire: 2, fireplace: 4, hearth: 4, flames: 3, flame: 2, embers: 4, ember: 3, candle: 2, candles: 2, candlelight: 3, crackle: 3, crackling: 3, firelight: 4, logs: 1, warmth: 1, cosy: 2, cozy: 2, kettle: 1, tea: 1, blanket: 1, inn: 1, tavern: 2 } },
  { id: 'ocean', label: 'Ocean', sound: 'ocean', scene: 'none',
    words: { sea: 3, ocean: 4, waves: 3, wave: 2, shore: 3, beach: 3, tide: 3, harbour: 3, harbor: 3, sail: 2, sailed: 2, sailing: 2, ship: 2, boat: 2, deck: 1, gulls: 3, seagulls: 3, salt: 1, coast: 2, cliffs: 1, surf: 3, sand: 1, island: 1, anchor: 2 } },
  { id: 'forest', label: 'Forest', sound: 'forest', scene: 'leaves',
    words: { forest: 4, woods: 3, wood: 1, trees: 2, tree: 1, leaves: 2, branches: 2, birds: 3, bird: 2, birdsong: 4, moss: 2, meadow: 3, garden: 2, gardens: 2, path: 1, glade: 3, oak: 2, pine: 2, river: 1, stream: 2, brook: 3, fern: 2, ferns: 2, autumn: 2, spring: 1, blossom: 2, grass: 1 } },
  { id: 'night', label: 'Night', sound: 'night', scene: 'fireflies',
    words: { night: 2, midnight: 3, moon: 3, moonlight: 4, moonlit: 4, stars: 3, starlight: 4, starry: 4, dark: 1, darkness: 2, dusk: 2, twilight: 3, owl: 3, crickets: 4, fireflies: 5, lantern: 2, lanterns: 2, evening: 1, sleep: 1, dreams: 1, quiet: 0.5, summer: 1 } },
  { id: 'sun', label: 'Sunlight', sound: 'off', scene: 'dust',
    words: { sun: 2, sunlight: 4, sunshine: 4, sunny: 3, morning: 2, dawn: 3, sunrise: 3, golden: 1, warm: 1, bright: 1, light: 0.5, afternoon: 1, library: 2, books: 1, dust: 2, attic: 2 } },
];

/** Score text against every mood. Returns the best match, or null if nothing stands out. */
export function detectMood(text) {
  const counts = new Map();
  for (const w of (text.toLowerCase().match(/[a-z]+/g) || [])) counts.set(w, (counts.get(w) || 0) + 1);
  let best = null, second = 0;
  for (const m of MOODS) {
    let s = 0;
    for (const [w, wt] of Object.entries(m.words)) { const c = counts.get(w); if (c) s += wt * Math.min(c, 3); }
    if (!best || s > best.score) { second = best?.score || 0; best = { ...m, score: s }; } else if (s > second) second = s;
  }
  if (!best || best.score < 4 || best.score < second * 1.25) return null;
  return best;
}
