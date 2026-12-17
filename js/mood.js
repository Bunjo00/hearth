// Auto ambience: reads the words on the current page and picks a matching
// soundscape + scene. Pure keyword scoring — fast, private, works offline.

export const MOODS = [
  // ---- weather & places ----
  { id: 'rain', label: 'Rain', sound: 'rain', scene: 'rain',
    words: { rain: 3, rains: 3, raining: 3, rained: 2, rainy: 3, drizzle: 3, downpour: 4, puddle: 2, puddles: 2, umbrella: 2, drenched: 2, soaked: 1, showers: 2, wet: 1, raindrops: 3, monsoon: 4, gutter: 1 } },
  { id: 'storm', label: 'Storm', sound: 'storm', scene: 'rain',
    words: { storm: 4, stormy: 4, thunder: 4, thunderstorm: 5, lightning: 3, gale: 4, tempest: 5, howling: 2, hurricane: 5, lashing: 2, torrent: 3 } },
  { id: 'snow', label: 'Snow', sound: 'wind', scene: 'snow',
    words: { snow: 4, snowing: 4, snowfall: 4, snowflake: 3, snowflakes: 3, blizzard: 4, frost: 2, frozen: 2, ice: 1, icy: 2, winter: 2, sleigh: 3, sledge: 2, christmas: 2, freezing: 2, shiver: 1, shivered: 1 } },
  { id: 'fire', label: 'Fireside', sound: 'fire', scene: 'embers',
    words: { fireplace: 4, hearth: 4, flames: 3, flame: 2, embers: 4, ember: 3, candle: 2, candles: 2, candlelight: 3, crackle: 3, crackling: 3, firelight: 4, logs: 1, cosy: 2, cozy: 2, kettle: 1, blanket: 1, inn: 1, tavern: 2 } },
  { id: 'ocean', label: 'Ocean', sound: 'ocean', scene: 'none',
    words: { sea: 3, ocean: 4, waves: 3, wave: 2, shore: 3, beach: 3, tide: 3, harbour: 3, harbor: 3, sail: 2, sailed: 2, sailing: 2, ship: 2, boat: 2, deck: 1, gulls: 3, seagulls: 3, salt: 1, coast: 2, surf: 3, sand: 1, island: 1, anchor: 2 } },
  { id: 'forest', label: 'Forest', sound: 'forest', scene: 'leaves',
    words: { forest: 4, woods: 3, trees: 2, tree: 1, leaves: 2, branches: 2, birds: 3, bird: 2, birdsong: 4, moss: 2, meadow: 3, garden: 2, gardens: 2, glade: 3, oak: 2, pine: 2, stream: 2, brook: 3, fern: 2, ferns: 2, autumn: 2, blossom: 2, grass: 1 } },
  { id: 'night', label: 'Night', sound: 'night', scene: 'fireflies',
    words: { night: 2, midnight: 3, moon: 3, moonlight: 4, moonlit: 4, stars: 3, starlight: 4, starry: 4, dusk: 2, twilight: 3, owl: 3, crickets: 4, fireflies: 5, lantern: 2, lanterns: 2, evening: 1, summer: 1 } },
  { id: 'cave', label: 'Cave', sound: 'cave', scene: 'fog',
    words: { cave: 4, caves: 4, cavern: 5, tunnel: 3, tunnels: 3, dungeon: 5, underground: 4, dripping: 3, drip: 2, mine: 1, mines: 2, damp: 2, echo: 2, echoed: 2, crypt: 3 } },
  { id: 'cafe', label: 'Café', sound: 'cafe', scene: 'none',
    words: { cafe: 4, café: 4, coffee: 3, restaurant: 4, bar: 2, crowd: 2, crowded: 3, street: 2, streets: 2, traffic: 3, taxi: 3, city: 2, subway: 3, waiter: 4, waitress: 4, cups: 2, chatter: 3, diner: 3, pub: 3 } },
  { id: 'library', label: 'Library', sound: 'library', scene: 'dust',
    words: { library: 5, books: 2, study: 2, clock: 3, ticking: 3, desk: 2, reading: 1, shelves: 2, manuscript: 3, ink: 2, quill: 3, scholar: 3, silence: 1, attic: 2, dust: 1 } },
  // ---- feelings ----
  { id: 'eerie', label: 'Eerie', sound: 'eerie', scene: 'fog',
    words: { ghost: 5, ghosts: 5, haunted: 5, haunting: 4, eerie: 5, creak: 4, creaked: 4, creaking: 4, shadow: 2, shadows: 2, grave: 3, graves: 3, graveyard: 5, tomb: 4, corpse: 5, skeleton: 4, blood: 3, bloody: 3, scream: 4, screamed: 4, dread: 4, terror: 4, horror: 4, afraid: 2, fear: 2, frightened: 3, witch: 3, curse: 3, cursed: 4, spider: 2, whisper: 2, whispered: 1, darkness: 2, gloom: 3, sinister: 4, monster: 4, demon: 5, undead: 5, fog: 2, mist: 1, chill: 2 } },
  { id: 'suspense', label: 'Suspense', sound: 'suspense', scene: 'none',
    words: { chase: 4, chased: 4, chasing: 4, pounding: 3, heartbeat: 4, gun: 4, pistol: 4, knife: 3, danger: 3, dangerous: 3, panic: 4, panicked: 4, hide: 2, hid: 2, hiding: 3, footsteps: 3, breathless: 3, suddenly: 2, escape: 3, trap: 3, alarm: 3, police: 2, killer: 5, murder: 4, murdered: 4, detective: 3, clue: 2, threat: 3, hunted: 3, tense: 3, waited: 1 } },
  { id: 'cheerful', label: 'Cheerful', sound: 'cheerful', scene: 'dust',
    words: { laughed: 3, laughing: 3, laughter: 4, smiled: 2, smiling: 2, smile: 1, joy: 3, joyful: 4, happy: 3, happily: 3, delighted: 3, cheerful: 4, giggled: 4, celebrate: 4, celebration: 4, party: 3, birthday: 4, picnic: 4, danced: 3, dancing: 3, grinned: 3, sunshine: 3, sunny: 3, sunlight: 2, morning: 1, bright: 1, playful: 3, festival: 3, hooray: 5 } },
  { id: 'melancholy', label: 'Melancholy', sound: 'melancholy', scene: 'rain',
    words: { tears: 4, tear: 2, wept: 5, cried: 4, crying: 4, sob: 4, sobbed: 5, grief: 5, grieving: 5, funeral: 5, sorrow: 5, lonely: 4, loneliness: 5, mourning: 5, loss: 3, goodbye: 3, died: 3, death: 3, ache: 2, heartbroken: 5, missed: 2, regret: 3, empty: 2, alone: 2, farewell: 3, sad: 4, sadness: 5 } },
  { id: 'romance', label: 'Romance', sound: 'romance', scene: 'petals',
    words: { kiss: 4, kissed: 5, kisses: 4, love: 2, loved: 2, lover: 4, lovers: 4, darling: 4, embrace: 4, embraced: 4, gaze: 2, blush: 4, blushed: 4, lips: 3, tender: 2, wedding: 4, beloved: 4, romance: 5, romantic: 5, sweetheart: 4, flirted: 4, dance: 1, roses: 2, heart: 1 } },
  { id: 'magic', label: 'Magic', sound: 'magic', scene: 'sparkles',
    words: { magic: 5, magical: 5, spell: 4, spells: 4, wand: 5, wizard: 5, wizards: 5, sorcerer: 5, sorceress: 5, enchanted: 5, enchantment: 5, fairy: 5, fairies: 5, dragon: 4, dragons: 4, potion: 5, potions: 5, rune: 4, runes: 4, prophecy: 3, elf: 4, elves: 4, glowing: 2, shimmering: 3, sparkling: 3, mage: 5, charm: 2, unicorn: 5 } },
  { id: 'adventure', label: 'Adventure', sound: 'adventure', scene: 'embers',
    words: { sword: 4, swords: 4, battle: 5, battlefield: 5, army: 4, armies: 4, war: 3, soldiers: 4, shield: 3, armor: 3, armour: 3, march: 2, marched: 3, charge: 2, charged: 3, warrior: 4, warriors: 4, knight: 3, knights: 4, gallop: 3, galloped: 3, quest: 4, journey: 2, siege: 5, arrows: 3, bow: 1, fight: 3, fought: 3, enemy: 3, enemies: 3, horn: 2, banners: 3 } },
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
