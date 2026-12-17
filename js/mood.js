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
  // ---- more places & worlds ----
  { id: 'desert', label: 'Desert', sound: 'desert', scene: 'sand',
    words: { desert: 5, deserts: 5, dune: 4, dunes: 5, sand: 2, sands: 3, camel: 4, camels: 4, oasis: 5, mirage: 5, scorching: 3, caravan: 4, sahara: 5, nomad: 4, nomads: 4, sandstorm: 5, parched: 3, bedouin: 5 } },
  { id: 'western', label: 'Wild West', sound: 'western', scene: 'sand',
    words: { saloon: 5, sheriff: 5, cowboy: 5, cowboys: 5, ranch: 4, outlaw: 5, outlaws: 5, revolver: 4, frontier: 4, prairie: 4, cattle: 3, stagecoach: 5, rancher: 4, posse: 5, mustang: 4, spurs: 4, holster: 4, canyon: 3, tumbleweed: 5, homestead: 3 } },
  { id: 'river', label: 'River', sound: 'river', scene: 'leaves',
    words: { river: 4, rivers: 4, stream: 3, creek: 4, waterfall: 5, rapids: 5, riverbank: 5, canoe: 4, rowed: 3, rowing: 3, fishing: 2, pond: 3, lake: 3, current: 1, brook: 3, ripples: 3, bridge: 1, splash: 2 } },
  { id: 'underwater', label: 'Underwater', sound: 'underwater', scene: 'bubbles',
    words: { underwater: 5, dive: 3, dived: 3, diving: 4, submarine: 5, mermaid: 5, mermaids: 5, coral: 5, reef: 4, fish: 2, depths: 4, drowning: 4, drowned: 4, whale: 4, whales: 4, bubbles: 4, octopus: 5, kraken: 5, seabed: 5, abyss: 3 } },
  { id: 'jungle', label: 'Jungle', sound: 'jungle', scene: 'leaves',
    words: { jungle: 5, jungles: 5, vines: 4, rainforest: 5, tropical: 4, parrot: 4, parrots: 4, monkey: 4, monkeys: 4, humid: 3, swamp: 4, frogs: 3, machete: 4, tiger: 3, snakes: 2, canopy: 3, amazon: 3, mosquitoes: 3, temple: 1 } },
  { id: 'space', label: 'Deep space', sound: 'space', scene: 'stars',
    words: { spaceship: 5, starship: 5, spacecraft: 5, planet: 4, planets: 4, galaxy: 5, galaxies: 5, orbit: 4, asteroid: 5, alien: 4, aliens: 4, astronaut: 5, astronauts: 5, cosmos: 5, nebula: 5, hyperspace: 5, rocket: 3, airlock: 5, gravity: 2, cockpit: 2, mars: 4, lunar: 3, interstellar: 5, captain: 1, crew: 1, hull: 2 } },
  { id: 'cyber', label: 'Cyberpunk', sound: 'cyber', scene: 'code',
    words: { hacker: 5, hackers: 5, hacked: 5, computer: 3, computers: 3, screen: 2, screens: 3, code: 2, neon: 4, android: 5, androids: 5, robot: 4, robots: 4, cyborg: 5, network: 3, virtual: 4, digital: 4, data: 2, server: 4, drone: 3, drones: 3, implant: 4, implants: 4, hologram: 5, algorithm: 4, ai: 3, matrix: 4, corporation: 2, glitch: 4 } },
  { id: 'dystopia', label: 'Wasteland', sound: 'dystopia', scene: 'ash',
    words: { ruins: 4, ruined: 3, wasteland: 5, apocalypse: 5, ash: 3, ashes: 3, rubble: 4, survivors: 4, survivor: 3, regime: 4, rebellion: 4, rebels: 3, rations: 4, district: 2, scavenged: 5, scavenge: 5, radiation: 5, collapse: 3, infected: 4, zombies: 5, zombie: 5, bunker: 4, gas: 1, masks: 2, propaganda: 4, curfew: 4 } },
  { id: 'train', label: 'Train', sound: 'train', scene: 'none',
    words: { train: 4, trains: 4, railway: 5, carriage: 3, platform: 3, locomotive: 5, tracks: 3, conductor: 3, compartment: 4, rails: 4, steam: 2, express: 2, ticket: 2, journey: 1, whistle: 2 } },
  { id: 'noir', label: 'Noir', sound: 'noir', scene: 'rain',
    words: { whiskey: 4, whisky: 4, cigarette: 4, cigarettes: 4, smoke: 2, jazz: 5, saxophone: 5, alley: 4, alleyway: 4, dame: 5, gangster: 5, mobster: 5, mob: 2, office: 1, case: 1, fedora: 5, bourbon: 4, nightclub: 4, private: 1, investigator: 3, informant: 4, precinct: 4 } },
  { id: 'tavern', label: 'Tavern', sound: 'tavern', scene: 'embers',
    words: { tavern: 5, taverns: 5, ale: 5, mead: 5, bard: 5, innkeeper: 5, lute: 5, feast: 4, tankard: 5, tankards: 5, inn: 3, barmaid: 5, mug: 2, drinking: 2, drunk: 3, song: 1, songs: 1, travellers: 2, hearthfire: 4 } },
  { id: 'palace', label: 'Palace', sound: 'palace', scene: 'dust',
    words: { castle: 3, king: 3, queen: 3, prince: 3, princess: 3, throne: 4, court: 2, courtiers: 5, palace: 5, crown: 3, ballroom: 5, ball: 1, duke: 4, duchess: 5, earl: 4, viscount: 5, lady: 2, lord: 2, gown: 4, majesty: 4, highness: 4, regency: 5, season: 1, waltz: 5, curtsy: 5, bowed: 2, estate: 2, carriage: 2 } },
  { id: 'zen', label: 'Calm', sound: 'zen', scene: 'petals',
    words: { temple: 4, monk: 5, monks: 5, meditation: 5, meditate: 5, shrine: 4, prayer: 3, prayed: 3, incense: 4, peaceful: 4, peace: 2, serene: 4, calm: 3, lotus: 5, bamboo: 4, monastery: 5, tea: 2, stillness: 4, breathe: 3, breathed: 2, quiet: 2, gentle: 1, harmony: 3, cherry: 2 } },
  { id: 'mystery', label: 'Mystery', sound: 'mystery', scene: 'fog',
    words: { mystery: 5, mysterious: 4, secret: 3, secrets: 3, clue: 4, clues: 5, puzzle: 4, hidden: 2, suspect: 4, suspects: 5, investigate: 4, investigation: 4, strange: 2, riddle: 5, map: 2, key: 2, locked: 2, letter: 1, alibi: 5, inspector: 5, evidence: 4, motive: 4, sleuth: 5, disappeared: 3, vanished: 3 } },
  { id: 'whimsy', label: 'Whimsical', sound: 'whimsy', scene: 'bubbles',
    words: { bunny: 5, rabbit: 3, bear: 2, teddy: 5, toy: 3, toys: 4, giggle: 4, mouse: 2, kitten: 4, puppy: 4, silly: 4, tea: 1, little: 1, tiny: 2, hop: 3, hopped: 3, squeak: 4, nonsense: 4, wonderland: 5, hatter: 5, goblin: 2, cookie: 3, cookies: 3, cake: 2, bubbles: 2, balloon: 4, balloons: 4 } },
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
