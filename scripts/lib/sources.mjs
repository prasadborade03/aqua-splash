export const DEFAULT_TIMEOUT_MS = 8000;
export const DEFAULT_PREVIEW_TIMEOUT_MS = 6000;
export const DEFAULT_DOWNLOAD_TIMEOUT_MS = 10000;
export const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_BASE_BACKOFF_MS = 500;
const DEFAULT_MAX_PAGES_PER_QUERY = 5;
const MIN_CREATIVE_DIMENSION = 450;
const PIPELINE_USER_AGENT =
  'AquaSplashExplorer/1.0 (https://github.com/prasadborade03/aqua-splash)';

export const QUERY_MODIFIERS = [
  '',
  'minimalist',
  'aesthetic',
  'studio',
  'illustration',
  'pastel',
  'vintage',
  'art',
  'design',
  'painting',
];

const CREATIVE_CATEGORY_QUERIES = {
  'oil-watercolor-paintings': [
    'turquoise oil painting',
    'aqua watercolor painting',
    'mint impressionist painting',
    'teal acrylic canvas art',
    'cyan gouache painting',
    'pastel blue landscape painting',
    'turquoise fine art painting',
    'mint portrait painting',
  ],
  'ukiyoe-ink-prints': [
    'turquoise woodblock print',
    'aqua ukiyo e art',
    'mint japanese ink painting',
    'teal linocut print',
    'cyan screenprint art',
    'pastel blue lithograph',
    'turquoise etching print',
    'mint botanical print',
  ],
  '3d-renders': [
    'pastel cyan 3d render',
    'aqua geometric 3d art',
    'mint surreal 3d sculpture',
    'teal isometric 3d room',
    'cyan abstract 3d shapes',
    'turquoise glossy 3d',
    'aqua low poly 3d',
    'mint blender 3d art',
  ],
  'digital-illustrations': [
    'turquoise digital illustration',
    'aqua minimal poster art',
    'mint vector landscape',
    'teal flat illustration',
    'cyan editorial art',
    'pastel blue concept art',
    'turquoise character design',
    'mint storybook illustration',
  ],
  'anime-game-art': [
    'teal anime background art',
    'cyan pixel art scene',
    'aqua retro game sprite',
    'turquoise fantasy environment',
    'mint indie game art',
    'cyan cyberpunk anime',
    'pastel blue visual novel',
    'turquoise isometric game',
  ],
  'street-murals': [
    'turquoise graffiti mural',
    'aqua street art wall',
    'mint painted alley',
    'teal geometric mural',
    'cyan urban art',
    'pastel blue mural portrait',
    'turquoise skatepark art',
    'mint stencil art',
  ],
  'stained-glass-mosaics': [
    'turquoise stained glass',
    'aqua cathedral window',
    'mint mosaic art',
    'teal glass mosaic',
    'cyan tiffany lamp',
    'pastel blue rose window',
    'turquoise tile mural',
    'mint kaleidoscopic glass',
  ],
  'neon-night': [
    'cyan neon sign night',
    'turquoise neon light',
    'aqua cyberpunk alley',
    'teal neon reflection',
    'mint diner sign',
    'cyan glowing geometry',
    'pastel blue night window',
    'turquoise laser light',
  ],
  'surreal-collage': [
    'turquoise surreal collage',
    'aqua retro futurism art',
    'mint vaporwave aesthetic',
    'teal mixed media art',
    'cyan dreamscape art',
    'pastel blue dada collage',
    'turquoise pop art',
    'mint optical illusion',
  ],
  'geometric-abstract': [
    'aqua bauhaus poster',
    'turquoise geometric pattern',
    'mint minimalist lines',
    'teal op art',
    'cyan memphis design',
    'pastel blue color block',
    'turquoise abstract composition',
    'mint architectural shadow',
  ],
  'typography-posters': [
    'turquoise swiss typography',
    'aqua vintage poster',
    'mint graphic design print',
    'teal exhibition poster',
    'cyan neon lettering',
    'pastel blue retro sign',
    'turquoise travel poster',
    'mint minimalist poster',
  ],
  'cinema-film-art': [
    'teal cinema projector',
    'turquoise retro movie theater',
    'aqua film reel vintage',
    'mint clapperboard',
    'cyan cinematic neon frame',
    'pastel blue drive in theater',
    'turquoise film camera',
    'mint storyboard art',
  ],
  'dance-theater-ballet': [
    'aqua ballet costume',
    'turquoise theater stage',
    'mint contemporary dance',
    'teal ballerina studio',
    'cyan stage curtain',
    'pastel blue theatrical mask',
    'turquoise dance shoes',
    'mint choreography studio',
  ],
  'concerts-stage-music': [
    'cyan stage lighting concert',
    'turquoise dj booth',
    'aqua live music spotlight',
    'teal orchestra stage',
    'mint festival stage lights',
    'cyan microphone stage',
    'pastel blue opera house',
    'turquoise music studio',
  ],
  'music-vinyl-audio': [
    'turquoise vinyl record',
    'mint cassette tape',
    'aqua album cover art',
    'teal jukebox retro',
    'cyan guitar pedals',
    'pastel blue studio headphones',
    'turquoise synthesizer',
    'mint turntable',
  ],
  'calligraphy-manuscripts': [
    'turquoise calligraphy art',
    'mint illuminated manuscript',
    'aqua vintage map',
    'teal antique globe',
    'cyan postage stamp collection',
    'pastel blue typography art',
    'turquoise handwritten letter',
    'mint bookbinding',
  ],
  'pottery-kintsugi': [
    'turquoise kintsugi bowl',
    'mint raku pottery',
    'aqua ceramic tea set',
    'teal celadon vase',
    'cyan terracotta painted',
    'pastel blue porcelain',
    'turquoise clay pitcher',
    'mint stoneware mug',
  ],
  'vintage-maps-globes': [
    'turquoise antique map',
    'mint pastel world globe',
    'aqua nautical chart art',
    'teal cartography print',
    'cyan topographic art',
    'pastel blue atlas page',
    'turquoise compass map',
    'mint celestial chart',
  ],
};

const WATER_SKY_EXCLUDED_SLUGS = new Set([
  'ocean',
  'sea',
  'wave',
  'waves',
  'beach',
  'lagoon',
  'water',
  'cloud',
  'clouds',
  'horizon',
  'river',
  'lake',
  'pond',
]);

const RAW_CONCRETE_CLASSES = [
  'flower', 'nature', 'model', 'car', 'bottle', 'glasses', 'painting', 'mountain', 'chair',
  'lamp', 'book', 'clock', 'mirror', 'guitar', 'camera', 'window', 'bridge', 'forest', 'lantern',
  'pillow', 'castle', 'bicycle', 'feather', 'compass', 'candle', 'marble', 'statue', 'desert',
  'umbrella', 'notebook', 'keyboard', 'anchor', 'balloon', 'sunset', 'violin', 'love', 'art',
  'body', 'comb', 'dress', 'bag', 'shirt', 'leg', 'cake', 'pen', 'bike', 'mango', 'cap',
  'mobile', 'game', 'nut', 'fly', 'bus', 'star', 'button', 'eyes', 'cartoon', 'anime', 'movie',
  'popular', 'actor', 'human', 'hollywood', 'bollywood', 'india', 'america', 'planet', 'monkey',
  'screen', 'joy', 'fire', 'lotus', 'sign', 'cat', 'dog', 'elephant', 'fish', 'goat', 'hen',
  'icecream', 'ice', 'joker', 'language', 'lion', 'london', 'money', 'master', 'gta', 'nope',
  'nine', 'nest', 'night', 'ox', 'queen', 'rat', 'comic', 'tv', 'tiger', 'tape', 'title', 'van',
  'yoga', 'hack', 'wallpaper', 'photo', 'image', 'video', 'wall', 'cover', 'sticker', 'ad',
  'wraper', 'product', 'bix', 'cone', 'spear', 'hexagone', 'height', 'healingpebble', 'trophy',
  'blanket', 'telescope', 'island', 'ribbon', 'diamond', 'wallet', 'volcano', 'backpack',
  'hammer', 'curtain', 'waterfall', 'pencil', 'cactus', 'helmet', 'suitcase', 'glacier', 'spoon',
  'garden', 'magnet', 'rocket', 'shadow', 'kettle', 'canyon', 'bracelet', 'ladder', 'snowflake',
  'ticket', 'fountain', 'carpet', 'basket', 'whistle', 'meadow', 'sculpture', 'thunder',
  'necklace', 'trolley', 'journal', 'fortress', 'lighthouse', 'canvas', 'scissors', 'harbour',
  'perfume', 'meteor', 'envelope', 'bamboo', 'cushion', 'rainbow', 'sandcastle', 'balcony',
  'chandelier', 'butterfly', 'submarine', 'apron', 'microscope', 'hammock', 'pendulum', 'orchid',
  'terrarium', 'sailboat', 'tapestry', 'typewriter', 'origami', 'pavilion', 'sapphire',
  'carousel', 'avalanche', 'binoculars', 'cathedral', 'dragonfly', 'escalator', 'fireplace',
  'gondola', 'hourglass', 'inkwell', 'kaleidoscope', 'labyrinth', 'magnolia', 'observatory',
  'parachute', 'silhouette', 'trampoline', 'vineyard', 'windmill', 'xylophone', 'yacht',
  'zeppelin', 'acorn', 'blueprint', 'cobblestone', 'dandelion', 'emerald', 'firefly',
  'greenhouse', 'hazelnut', 'icicle', 'jasmine', 'keyhole', 'monolith', 'nightingale', 'oasis',
  'porcelain', 'quartz', 'rosemary', 'sundial', 'turntable', 'unicorn', 'velvet', 'yarrow',
  'albatross', 'bonsai', 'chameleon', 'driftwood', 'eclipse', 'flamingo', 'gargoyle',
  'hedgehog', 'iguana', 'jellyfish', 'kingfisher', 'lavender', 'moonstone', 'nautilus',
  'obsidian', 'pelican', 'quiver', 'redwood', 'seahorse', 'tangerine', 'wisteria', 'zinnia',
  'beehive', 'cinnamon', 'domino', 'espresso', 'gazebo', 'horseshoe', 'igloo', 'jukebox',
  'kayak', 'locket', 'mosaic', 'noodle', 'olive', 'pineapple', 'quilt', 'raccoon', 'scarecrow',
  'teapot', 'ukulele', 'vanilla', 'walnut', 'apple', 'table', 'shoe', 'hat', 'tree', 'sun',
  'moon', 'door', 'key', 'cup', 'plate', 'fork', 'knife', 'bread', 'milk', 'road', 'train',
  'boat', 'plane', 'bird', 'horse', 'leaf', 'grass', 'stone', 'sand', 'snow', 'rain', 'wind',
  'coat', 'sock', 'ring', 'watch', 'box', 'coin', 'paper', 'desk', 'bed', 'sofa', 'rug',
  'towel', 'soap', 'brush', 'toothbrush', 'phone', 'radio', 'battery', 'wire', 'plug', 'wheel',
  'tire', 'engine', 'bell', 'drum', 'horn', 'flute', 'ball', 'bat', 'net', 'goal', 'card',
  'dice', 'toy', 'doll', 'kite', 'swing', 'slide', 'park', 'bench', 'gate', 'fence', 'roof',
  'floor', 'stairs', 'room', 'kitchen', 'oven', 'stove', 'fridge', 'sink', 'pot', 'pan',
  'bowl', 'jar', 'can', 'lid', 'straw', 'napkin', 'sugar', 'salt', 'pepper', 'butter',
  'cheese', 'egg', 'rice', 'soup', 'salad', 'cookie', 'candy', 'honey', 'jam', 'tea', 'coffee',
  'juice', 'lemon', 'orange', 'banana', 'grape', 'peach', 'pear', 'cherry', 'berry', 'melon',
  'tomato', 'potato', 'carrot', 'onion', 'garlic', 'corn', 'bean', 'pea', 'root', 'seed',
  'branch', 'bush', 'vine', 'rose', 'tulip', 'lily', 'daisy', 'shell', 'crab', 'whale',
  'shark', 'dolphin', 'frog', 'turtle', 'snake', 'lizard', 'bear', 'wolf', 'fox', 'deer',
  'rabbit', 'mouse', 'squirrel', 'giraffe', 'zebra', 'cow', 'pig', 'sheep', 'chicken', 'duck',
  'goose', 'owl', 'eagle', 'hawk', 'crow', 'swan', 'pigeon', 'bee', 'ant', 'spider', 'worm',
  'snail', 'map', 'flag', 'stamp', 'letter', 'chalk', 'glue', 'string', 'rope', 'chain',
];

const SLUG_NOUN_OVERRIDES = {
  icecream: 'ice cream',
  healingpebble: 'healing pebble',
};

/**
 * Convert a category slug into a clean human noun and build 9 Aqua Splash query variants.
 * @param {string} slug
 * @returns {string[]}
 */
function buildConcreteClassQueries(slug) {
  const noun = SLUG_NOUN_OVERRIDES[slug] || slug.replace(/[-_]+/g, ' ').trim();
  return [
    `turquoise ${noun}`,
    `aqua ${noun}`,
    `mint ${noun}`,
    `cyan ${noun}`,
    `teal ${noun}`,
    `pastel blue ${noun}`,
    `${noun} turquoise aesthetic`,
    `${noun} aqua illustration`,
    `${noun} cyan minimal`,
  ];
}

export const CATEGORY_QUERIES = (() => {
  const merged = { ...CREATIVE_CATEGORY_QUERIES };
  for (const rawSlug of RAW_CONCRETE_CLASSES) {
    const slug = String(rawSlug).trim().toLowerCase().replace(/\s+/g, '-');
    if (!slug || WATER_SKY_EXCLUDED_SLUGS.has(slug) || merged[slug]) {
      continue;
    }
    merged[slug] = buildConcreteClassQueries(slug);
  }
  return merged;
})();

export const CURATED_QUERIES = Object.values(CATEGORY_QUERIES).flat();

export const BLOCKED_WATER_TERMS =
  /\b(ocean|sea|seascape|beach|shoreline|waves|lagoon|swimming pool|underwater|coral reef|sky|clouds|horizon|water surface)\b/i;

export const BLOCKED_IMAGE_HOSTS = ['geograph.org.uk'];

export const DEFAULT_SOURCES = ['openverse', 'wikimedia', 'met', 'nasa', 'unsplash'];

export const SOURCE_CONFIGS = {
  unsplash: {
    envKey: 'UNSPLASH_ACCESS_KEY',
    perPage: 30,
    rateLimitMs: 750,
  },
  openverse: {
    envKey: null,
    perPage: 20,
    rateLimitMs: 650,
    maxRetries: 1,
  },
  wikimedia: {
    envKey: null,
    perPage: 30,
    rateLimitMs: 600,
  },
  met: {
    envKey: null,
    perPage: 10,
    rateLimitMs: 250,
    maxRetries: 1,
  },
  nasa: {
    envKey: null,
    perPage: 25,
    rateLimitMs: 250,
    maxRetries: 1,
  },
  pexels: {
    envKey: 'PEXELS_API_KEY',
    perPage: 80,
    rateLimitMs: 350,
  },
  pixabay: {
    envKey: 'PIXABAY_API_KEY',
    perPage: 100,
    rateLimitMs: 400,
  },
};

/**
 * Pause execution for a given number of milliseconds.
 * @param {number} ms
 * @returns {Promise<void>}
 */
function sleep(ms) {
  if (!Number.isFinite(ms) || ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Return a Fisher-Yates shuffled shallow copy of an array.
 * @template T
 * @param {T[]} items
 * @returns {T[]}
 */
function shuffleArray(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Simplify a multi-word color-subject query into a crisp 2-word query
 * (e.g., "turquoise oil painting" -> "turquoise painting", "pastel blue lotus" -> "blue lotus").
 * @param {string} query
 * @returns {string}
 */
export function simplifyToTwoWordQuery(query) {
  const words = String(query ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .filter(Boolean);

  if (words.length <= 2) {
    return words.join(' ');
  }

  const firstWord =
    words[0].toLowerCase() === 'pastel' &&
    words.length >= 3 &&
    /^(blue|cyan|mint|aqua|teal|turquoise)$/i.test(words[1])
      ? words[1]
      : words[0];

  return `${firstWord} ${words[words.length - 1]}`;
}

const FALLBACK_COLOR_TERMS = ['turquoise', 'cyan', 'teal', 'pastel blue'];
const COLOR_AND_STYLE_WORDS_RE =
  /\b(turquoise|aqua|mint|teal|cyan|pastel|blue|pale|minimal|minimalist|aesthetic|vintage|retro|studio|art|design|painting|illustration|macro|style)\b/gi;

/**
 * Generate broader fallback queries (`<noun> turquoise`, `<noun> cyan`, `<noun> teal`,
 * `<noun> pastel blue`) for a category when its primary queries run dry.
 * @param {string} category
 * @param {string[]} [keywords]
 * @returns {string[]}
 */
export function generateFallbackQueriesForCategory(category, keywords = []) {
  const nouns = new Set();

  const categoryParts = String(category || '')
    .split(/[-_\s]+/)
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part.length >= 3);
  for (const part of categoryParts) {
    const cleaned = part.replace(COLOR_AND_STYLE_WORDS_RE, '').trim();
    if (cleaned.length >= 3) {
      nouns.add(cleaned);
    }
  }

  for (const rawKeyword of keywords) {
    const stripped = String(rawKeyword ?? '')
      .replace(COLOR_AND_STYLE_WORDS_RE, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    if (!stripped) {
      continue;
    }
    const words = stripped.split(' ').filter((w) => w.length >= 3);
    if (words.length > 0) {
      nouns.add(words[words.length - 1]);
      if (words.length >= 2) {
        nouns.add(words.slice(-2).join(' '));
      }
    }
  }

  const fallbacks = [];
  const seen = new Set();
  for (const noun of nouns) {
    for (const color of FALLBACK_COLOR_TERMS) {
      const q = `${noun} ${color}`;
      const key = q.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        fallbacks.push(q);
      }
    }
  }

  return fallbacks;
}

/**
 * Expand category base keywords with rotating modifiers, deduplicated and shuffled.
 * Accepts either a category map (`Record<string, string[]>`) or a flat `string[]`.
 * When `options.prioritizeTwoWord` is true (or `options.source` is `wikimedia`/`openverse`),
 * crisp 2-word queries are prioritized ahead of 3-word base and modifier-expanded queries,
 * followed by broader `<noun> <color>` fallback queries so under-filled classes never stall.
 * @param {Record<string, string[]> | string[]} [categoryQueries]
 * @param {{ prioritizeTwoWord?: boolean, source?: string }} [options]
 * @returns {{
 *   queriesByCategory: Record<string, string[]>,
 *   fallbackQueriesByCategory: Record<string, string[]>,
 *   allQueries: Array<{ category: string, query: string }>,
 *   totalUniqueCount: number,
 * }}
 */
export function expandCategoryQueries(categoryQueries = CATEGORY_QUERIES, options = {}) {
  const categoryMap = Array.isArray(categoryQueries)
    ? { default: categoryQueries }
    : categoryQueries && typeof categoryQueries === 'object'
      ? categoryQueries
      : {};

  const sourceHint = String(options?.source || '').trim().toLowerCase();
  const prioritizeTwoWord =
    Boolean(options?.prioritizeTwoWord) ||
    sourceHint === 'wikimedia' ||
    sourceHint === 'openverse';

  const seenGlobal = new Set();
  const queriesByCategory = {};
  const fallbackQueriesByCategory = {};
  const allTwoWordEntries = [];
  const allBaseEntries = [];
  const allModifiedEntries = [];
  const allFallbackEntries = [];

  for (const [category, rawKeywords] of Object.entries(categoryMap)) {
    const keywords = Array.isArray(rawKeywords) ? rawKeywords : [];
    const twoWordQueries = [];
    const baseQueries = [];
    const modifiedQueries = [];
    const fallbackQueries = [];

    if (prioritizeTwoWord) {
      for (const rawKeyword of keywords) {
        const twoWord = simplifyToTwoWordQuery(rawKeyword);
        if (!twoWord) {
          continue;
        }
        const normalizedKey = twoWord.toLowerCase();
        if (seenGlobal.has(normalizedKey)) {
          continue;
        }
        seenGlobal.add(normalizedKey);
        twoWordQueries.push(twoWord);
      }
    }

    for (const rawKeyword of keywords) {
      const base = String(rawKeyword ?? '').trim().replace(/\s+/g, ' ');
      if (!base) {
        continue;
      }

      const baseLower = base.toLowerCase();
      for (const modifier of QUERY_MODIFIERS) {
        if (modifier && baseLower.includes(modifier)) {
          continue;
        }
        const query = modifier ? `${base} ${modifier}` : base;
        const normalizedKey = query.toLowerCase();
        if (seenGlobal.has(normalizedKey)) {
          continue;
        }
        seenGlobal.add(normalizedKey);
        if (!modifier) {
          baseQueries.push(query);
        } else {
          modifiedQueries.push(query);
        }
      }
    }

    const rawFallbacks = generateFallbackQueriesForCategory(category, keywords);
    for (const fb of rawFallbacks) {
      const normalizedKey = fb.toLowerCase();
      if (seenGlobal.has(normalizedKey)) {
        continue;
      }
      seenGlobal.add(normalizedKey);
      fallbackQueries.push(fb);
    }

    const shuffledTwoWord = shuffleArray(twoWordQueries);
    const shuffledBase = shuffleArray(baseQueries);
    const shuffledModified = shuffleArray(modifiedQueries);
    const shuffledFallbacks = shuffleArray(fallbackQueries);

    fallbackQueriesByCategory[category] = shuffledFallbacks;
    queriesByCategory[category] = [
      ...shuffledTwoWord,
      ...shuffledBase,
      ...shuffledModified,
      ...shuffledFallbacks,
    ];

    for (const query of shuffledTwoWord) {
      allTwoWordEntries.push({ category, query });
    }
    for (const query of shuffledBase) {
      allBaseEntries.push({ category, query });
    }
    for (const query of shuffledModified) {
      allModifiedEntries.push({ category, query });
    }
    for (const query of shuffledFallbacks) {
      allFallbackEntries.push({ category, query });
    }
  }

  const allQueries = [
    ...shuffleArray(allTwoWordEntries),
    ...shuffleArray(allBaseEntries),
    ...shuffleArray(allModifiedEntries),
    ...shuffleArray(allFallbackEntries),
  ];

  return {
    queriesByCategory,
    fallbackQueriesByCategory,
    allQueries,
    totalUniqueCount: allQueries.length,
  };
}

const MET_PRIORITY_SUBJECT_RE =
  /\b(painting|print|poster|ceramic|textile|sculpture|illustration|architecture|glass|pottery|portrait|landscape|vase|bowl|lamp|map|globe|chair|botanical|flower|bird|mask|book|paper|jewelry|metalwork|enamel)\b/i;

const NASA_CATEGORY_RE =
  /(planet|star|moon|sun|earth|space|galaxy|cosmos|orbit|astronomy|telescope|rocket|satellite|astronaut|nebula|aurora|meteor|comet|observatory|glacier|ice|volcano|desert|mountain|snow|compass|map|globe|prism|crystal|radar|wing|plane|jet|helicopter|night|storm|lightning)/i;

/**
 * Return source-tailored expanded queries (prioritizing 2-word queries for Wikimedia/Openverse,
 * museum-subject keywords for The Met Open Access, and astronomy/Earth/science classes for NASA).
 * @param {string} sourceName
 * @param {Record<string, string[]> | string[]} [categoryQueries]
 * @returns {ReturnType<typeof expandCategoryQueries>}
 */
export function getQueriesForSource(sourceName, categoryQueries = CATEGORY_QUERIES) {
  const normalizedSource = String(sourceName || '').trim().toLowerCase();
  if (normalizedSource === 'wikimedia' || normalizedSource === 'openverse') {
    return expandCategoryQueries(categoryQueries, { prioritizeTwoWord: true });
  }

  if (normalizedSource === 'nasa') {
    const categoryMap = Array.isArray(categoryQueries)
      ? { default: categoryQueries }
      : categoryQueries && typeof categoryQueries === 'object'
        ? categoryQueries
        : {};
    const filtered = {};
    for (const [category, rawKeywords] of Object.entries(categoryMap)) {
      if (NASA_CATEGORY_RE.test(category)) {
        filtered[category] = rawKeywords;
      }
    }
    return expandCategoryQueries(
      Object.keys(filtered).length > 0 ? filtered : categoryMap,
      { prioritizeTwoWord: true }
    );
  }

  if (normalizedSource !== 'met') {
    return expandCategoryQueries(categoryQueries);
  }

  const categoryMap = Array.isArray(categoryQueries)
    ? { default: categoryQueries }
    : categoryQueries && typeof categoryQueries === 'object'
      ? categoryQueries
      : {};

  const reordered = {};
  for (const [category, rawKeywords] of Object.entries(categoryMap)) {
    const keywords = Array.isArray(rawKeywords) ? rawKeywords : [];
    const prioritized = [];
    const rest = [];
    for (const kw of keywords) {
      if (MET_PRIORITY_SUBJECT_RE.test(String(kw ?? ''))) {
        prioritized.push(kw);
      } else {
        rest.push(kw);
      }
    }
    reordered[category] = [...prioritized, ...rest];
  }

  return expandCategoryQueries(reordered);
}

/**
 * Sanitize an external ID so it is safe for R2 object keys and filenames.
 * @param {string | number} rawId
 * @returns {string}
 */
export function sanitizeSourceIdPart(rawId) {
  return String(rawId ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');
}

/**
 * Strip simple HTML tags and collapse whitespace from metadata strings.
 * @param {string | undefined | null} raw
 * @returns {string}
 */
function stripHtml(raw) {
  return String(raw ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalize tag inputs (comma-separated string, string[], or object[]) into clean strings.
 * @param {unknown} rawTags
 * @returns {string[]}
 */
function normalizeTagsList(rawTags) {
  if (!rawTags) {
    return [];
  }

  const rawArray = Array.isArray(rawTags)
    ? rawTags
    : typeof rawTags === 'string'
      ? rawTags.split(/[,|]/)
      : [];

  const cleaned = [];
  for (const entry of rawArray) {
    const rawText =
      typeof entry === 'string'
        ? entry
        : entry && typeof entry === 'object'
          ? entry.name ?? entry.title ?? entry.tag ?? entry.value ?? ''
          : '';
    const text = stripHtml(rawText);
    if (text) {
      cleaned.push(text);
    }
  }

  return [...new Set(cleaned)];
}

/**
 * Return true when a candidate's title, tags, or description match blocked ocean/sky spam terms.
 * @param {object | null | undefined} candidate
 * @returns {boolean}
 */
export function isBlockedWaterCandidate(candidate) {
  if (!candidate || typeof candidate !== 'object') {
    return false;
  }

  const tagsText = normalizeTagsList(candidate.tags).join(' ');
  const combined = [
    stripHtml(candidate.title),
    stripHtml(candidate.description),
    stripHtml(candidate.alt_description),
    stripHtml(candidate.alt),
    tagsText,
  ]
    .filter(Boolean)
    .join(' ');

  return combined.length > 0 && BLOCKED_WATER_TERMS.test(combined);
}

/**
 * Return true when a URL belongs to a slow or bot-challenged image host (exact host or subdomain).
 * @param {string | undefined | null} rawUrl
 * @returns {boolean}
 */
export function isBlockedImageHost(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return false;
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return false;
  }

  let hostname = '';
  try {
    hostname = new URL(trimmed).hostname;
  } catch {
    if (!trimmed.includes('://')) {
      try {
        hostname = new URL(`https://${trimmed}`).hostname;
      } catch {
        return false;
      }
    } else {
      return false;
    }
  }

  const normalizedHost = hostname.toLowerCase().replace(/\.+$/, '');
  if (!normalizedHost) {
    return false;
  }

  return BLOCKED_IMAGE_HOSTS.some((blocked) => {
    const target = String(blocked || '')
      .trim()
      .toLowerCase()
      .replace(/^\.+|\.+$/g, '');
    return Boolean(target) && (normalizedHost === target || normalizedHost.endsWith(`.${target}`));
  });
}

/**
 * Return true when a candidate should be skipped due to blocked water terms or blocked image hosts.
 * @param {object | null | undefined} candidate
 * @returns {boolean}
 */
function isBlockedCandidate(candidate) {
  if (!candidate || typeof candidate !== 'object') {
    return false;
  }
  return (
    isBlockedWaterCandidate(candidate) ||
    isBlockedImageHost(candidate.downloadUrl) ||
    isBlockedImageHost(candidate.previewUrl) ||
    isBlockedImageHost(candidate.sourceUrl)
  );
}

/**
 * Append Unsplash UTM referral parameters safely to a landing URL.
 * @param {string} rawUrl
 * @returns {string}
 */
function appendUnsplashReferral(rawUrl) {
  if (!rawUrl) {
    return '';
  }
  try {
    const parsed = new URL(rawUrl);
    parsed.searchParams.set('utm_source', 'aqua_splash_explorer');
    parsed.searchParams.set('utm_medium', 'referral');
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

/**
 * Normalize a raw candidate object into the canonical Aqua Splash candidate shape.
 * @param {object} candidate
 * @returns {{
 *   sourceId: string,
 *   source: string,
 *   downloadUrl: string,
 *   previewUrl?: string,
 *   width: number,
 *   height: number,
 *   author: string,
 *   sourceUrl: string,
 *   title: string,
 *   description?: string,
 *   tags?: string[],
 *   thumbUrl?: string,
 *   fullUrl?: string,
 *   hotlink?: boolean,
 * }}
 */
export function normalizeCandidate(candidate) {
  const width = Number(candidate?.width);
  const height = Number(candidate?.height);

  const normalized = {
    sourceId: String(candidate?.sourceId || '').trim(),
    source: String(candidate?.source || '').trim().toLowerCase(),
    downloadUrl: String(candidate?.downloadUrl || '').trim(),
    width: Number.isFinite(width) && width > 0 ? Math.round(width) : 0,
    height: Number.isFinite(height) && height > 0 ? Math.round(height) : 0,
    author: String(candidate?.author || 'Unknown').trim() || 'Unknown',
    sourceUrl: String(candidate?.sourceUrl || '').trim(),
    title: String(candidate?.title || 'Aqua Splash').trim() || 'Aqua Splash',
  };

  if (candidate?.previewUrl) {
    normalized.previewUrl = String(candidate.previewUrl).trim();
  }

  const description = stripHtml(candidate?.description);
  if (description) {
    normalized.description = description;
  }

  const tags = normalizeTagsList(candidate?.tags);
  if (tags.length > 0) {
    normalized.tags = tags;
  }

  if (candidate?.thumbUrl) {
    normalized.thumbUrl = String(candidate.thumbUrl).trim();
  }
  if (candidate?.fullUrl) {
    normalized.fullUrl = String(candidate.fullUrl).trim();
  }
  if (candidate?.hotlink) {
    normalized.hotlink = true;
  }

  return normalized;
}

/**
 * Normalize a Pexels photo object.
 * @param {object} photo
 * @returns {ReturnType<typeof normalizeCandidate> | null}
 */
export function normalizePexelsPhoto(photo) {
  if (!photo || photo.id == null) {
    return null;
  }

  const downloadUrl =
    photo.src?.large2x ||
    photo.src?.large ||
    photo.src?.original ||
    photo.src?.medium ||
    '';

  if (!downloadUrl) {
    return null;
  }

  const candidate = normalizeCandidate({
    sourceId: `pexels-${sanitizeSourceIdPart(photo.id)}`,
    source: 'pexels',
    downloadUrl,
    width: photo.width,
    height: photo.height,
    author: photo.photographer || 'Pexels Photographer',
    sourceUrl: photo.url || '',
    title: photo.alt || 'Aqua Splash',
    description: photo.alt || '',
  });

  return isBlockedCandidate(candidate) ? null : candidate;
}

/**
 * Normalize an Unsplash photo object.
 * @param {object} photo
 * @returns {ReturnType<typeof normalizeCandidate> | null}
 */
export function normalizeUnsplashPhoto(photo) {
  if (!photo || photo.id == null) {
    return null;
  }

  const previewUrl = photo.urls?.thumb || '';
  const thumbUrl = photo.urls?.small || photo.urls?.regular || '';
  const fullUrl = photo.urls?.regular || photo.urls?.full || photo.urls?.small || '';
  const downloadUrl = previewUrl || thumbUrl || fullUrl;

  if (!downloadUrl || !thumbUrl || !fullUrl) {
    return null;
  }

  const candidate = normalizeCandidate({
    sourceId: `unsplash-${sanitizeSourceIdPart(photo.id)}`,
    source: 'unsplash',
    previewUrl,
    downloadUrl,
    thumbUrl,
    fullUrl,
    hotlink: true,
    width: photo.width,
    height: photo.height,
    author: photo.user?.name || photo.user?.username || 'Unsplash Photographer',
    sourceUrl: appendUnsplashReferral(photo.links?.html || ''),
    title: photo.alt_description || photo.description || 'Aqua Splash',
    description: photo.description || photo.alt_description || '',
    tags: photo.tags,
  });

  return isBlockedCandidate(candidate) ? null : candidate;
}

/**
 * Normalize a Pixabay hit object.
 * @param {object} hit
 * @returns {ReturnType<typeof normalizeCandidate> | null}
 */
export function normalizePixabayHit(hit) {
  if (!hit || hit.id == null) {
    return null;
  }

  const downloadUrl =
    hit.largeImageURL ||
    hit.fullHDURL ||
    hit.webformatURL ||
    '';

  if (!downloadUrl) {
    return null;
  }

  const candidate = normalizeCandidate({
    sourceId: `pixabay-${sanitizeSourceIdPart(hit.id)}`,
    source: 'pixabay',
    downloadUrl,
    width: hit.imageWidth || hit.webformatWidth,
    height: hit.imageHeight || hit.webformatHeight,
    author: hit.user || 'Pixabay Contributor',
    sourceUrl: hit.pageURL || '',
    title: hit.tags || 'Aqua Splash',
    tags: hit.tags,
  });

  return isBlockedCandidate(candidate) ? null : candidate;
}

const NON_VISUAL_OR_DOC_EXT_RE = /\.(pdf|djvu|txt|doc|docx|rtf|csv|html|xml)(?:[?#]|$)/i;
const NON_VISUAL_OR_DOC_TYPE_RE = /\b(pdf|djvu|txt|text|doc|docx|rtf|csv|html|xml)\b/i;

/**
 * Normalize an Openverse creative media item, allowing all visual creative formats >= 450px
 * and skipping raw text/PDF documents, small dimensions, and ocean/sky spam.
 * @param {object} item
 * @returns {ReturnType<typeof normalizeCandidate> | null}
 */
export function normalizeOpenverseImage(item) {
  if (!item || item.id == null) {
    return null;
  }

  const filetype = String(item.filetype || '').toLowerCase();
  const rawUrl = String(item.url || '');
  if (NON_VISUAL_OR_DOC_TYPE_RE.test(filetype) || NON_VISUAL_OR_DOC_EXT_RE.test(rawUrl)) {
    return null;
  }

  const width = Number(item.width) || 0;
  const height = Number(item.height) || 0;
  if (
    (width > 0 && width < MIN_CREATIVE_DIMENSION) ||
    (height > 0 && height < MIN_CREATIVE_DIMENSION)
  ) {
    return null;
  }

  const previewUrl = item.thumbnail || '';
  const downloadUrl = item.url || item.thumbnail || '';
  if (!downloadUrl) {
    return null;
  }

  const candidate = normalizeCandidate({
    sourceId: `openverse-${sanitizeSourceIdPart(item.id)}`,
    source: 'openverse',
    previewUrl,
    downloadUrl,
    width,
    height,
    author: item.creator || 'Openverse Contributor',
    sourceUrl: item.foreign_landing_url || item.detail_url || item.url || '',
    title: item.title || 'Aqua Splash',
    description: item.description || '',
    tags: item.tags,
  });

  return isBlockedCandidate(candidate) ? null : candidate;
}

/**
 * Force an HTTP image URL to HTTPS when applicable.
 * @param {string | undefined | null} rawUrl
 * @returns {string}
 */
function ensureHttpsUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return '';
  }
  return trimmed.replace(/^http:\/\//i, 'https://');
}

/**
 * Normalize a Metropolitan Museum of Art Open Access object record.
 * Uses `primaryImageSmall` for fast preview analysis and `primaryImage` for WebP transcoding.
 * @param {object} obj
 * @returns {ReturnType<typeof normalizeCandidate> | null}
 */
export function normalizeMetObject(obj) {
  if (!obj || obj.objectID == null) {
    return null;
  }

  if (obj.isPublicDomain === false) {
    return null;
  }

  const primaryImage = ensureHttpsUrl(obj.primaryImage);
  const primaryImageSmall = ensureHttpsUrl(obj.primaryImageSmall);
  const downloadUrl = primaryImage || primaryImageSmall;
  const previewUrl = primaryImageSmall || primaryImage;

  if (!downloadUrl || !previewUrl) {
    return null;
  }

  const objectId = String(obj.objectID).trim();
  const sourceUrl =
    ensureHttpsUrl(obj.objectURL) ||
    `https://www.metmuseum.org/art/collection/search/${encodeURIComponent(objectId)}`;

  const title = stripHtml(obj.title) || stripHtml(obj.objectName) || 'Aqua Splash';
  const author =
    stripHtml(obj.artistDisplayName) ||
    stripHtml(obj.culture) ||
    stripHtml(obj.department) ||
    'The Metropolitan Museum of Art';
  const description = [obj.medium, obj.classification, obj.culture, obj.period]
    .map(stripHtml)
    .filter(Boolean)
    .join(' · ');
  const tags = [obj.classification, obj.objectName, obj.department]
    .map(stripHtml)
    .filter(Boolean);

  const candidate = normalizeCandidate({
    sourceId: `met-${sanitizeSourceIdPart(objectId)}`,
    source: 'met',
    previewUrl,
    downloadUrl,
    width: 0,
    height: 0,
    author,
    sourceUrl,
    title,
    description,
    tags: tags.length > 0 ? tags : undefined,
  });

  return isBlockedCandidate(candidate) ? null : candidate;
}

/**
 * Normalize a NASA Image and Video Library search item.
 * Extracts `~thumb.jpg` / `preview` link for fast analysis and medium/large/canonical asset URL
 * for full WebP transcoding.
 * @param {object} item
 * @returns {ReturnType<typeof normalizeCandidate> | null}
 */
export function normalizeNasaItem(item) {
  const meta = Array.isArray(item?.data) ? item.data[0] : null;
  const links = Array.isArray(item?.links) ? item.links : [];
  if (!meta || !meta.nasa_id || links.length === 0) {
    return null;
  }

  if (meta.media_type && String(meta.media_type).toLowerCase() !== 'image') {
    return null;
  }

  const imageLinks = links.filter(
    (link) =>
      link &&
      typeof link.href === 'string' &&
      link.href.trim() &&
      (!link.render || link.render === 'image') &&
      !/\.json(?:$|\?)/i.test(link.href)
  );

  if (imageLinks.length === 0) {
    return null;
  }

  const previewLink =
    imageLinks.find((link) => link.rel === 'preview') ||
    imageLinks.find((link) => /~thumb\./i.test(link.href)) ||
    imageLinks[0];

  const downloadLink =
    imageLinks.find((link) => /~large\./i.test(link.href)) ||
    imageLinks.find((link) => /~medium\./i.test(link.href)) ||
    imageLinks.find((link) => link.rel === 'canonical') ||
    imageLinks.find((link) => link.rel === 'alternate') ||
    previewLink;

  const previewUrl = ensureHttpsUrl(previewLink?.href);
  const downloadUrl = ensureHttpsUrl(downloadLink?.href);
  if (!downloadUrl || !previewUrl) {
    return null;
  }

  const width = Number(downloadLink?.width) || Number(previewLink?.width) || 0;
  const height = Number(downloadLink?.height) || Number(previewLink?.height) || 0;
  if (width > 0 && height > 0 && Math.max(width, height) < MIN_CREATIVE_DIMENSION) {
    return null;
  }

  const nasaId = String(meta.nasa_id).trim();
  const sourceUrl = `https://images.nasa.gov/details/${encodeURIComponent(nasaId)}`;
  const title = stripHtml(meta.title) || 'Aqua Splash';
  const author =
    stripHtml(meta.secondary_creator) ||
    stripHtml(meta.photographer) ||
    stripHtml(meta.center) ||
    'NASA';
  const description = stripHtml(meta.description_508 || meta.description || '');

  const candidate = normalizeCandidate({
    sourceId: `nasa-${sanitizeSourceIdPart(nasaId)}`,
    source: 'nasa',
    previewUrl,
    downloadUrl,
    width,
    height,
    author,
    sourceUrl,
    title,
    description,
    tags: Array.isArray(meta.keywords) ? meta.keywords : undefined,
  });

  return isBlockedCandidate(candidate) ? null : candidate;
}

/**
 * Normalize a Wikimedia Commons search result page, allowing all visual creative formats
 * >= 450px and skipping raw text/PDF/djvu documents, non-image streams, and ocean/sky spam.
 * @param {object} page
 * @returns {ReturnType<typeof normalizeCandidate> | null}
 */
export function normalizeWikimediaPage(page) {
  if (!page || page.pageid == null || !Array.isArray(page.imageinfo) || page.imageinfo.length === 0) {
    return null;
  }

  const info = page.imageinfo[0];
  const width = Number(info.width) || 0;
  const height = Number(info.height) || 0;
  if (width < MIN_CREATIVE_DIMENSION || height < MIN_CREATIVE_DIMENSION) {
    return null;
  }

  const mime = String(info.mime || '').toLowerCase();
  const rawUrl = String(info.url || '');
  if (
    mime.includes('pdf') ||
    mime.includes('djvu') ||
    mime.startsWith('text/') ||
    mime.startsWith('video/') ||
    mime.startsWith('audio/') ||
    mime.includes('ogg') ||
    mime.includes('msword') ||
    mime.includes('officedocument') ||
    NON_VISUAL_OR_DOC_EXT_RE.test(rawUrl)
  ) {
    return null;
  }

  const meta = info.extmetadata || {};
  const categories = stripHtml(meta.Categories?.value);
  const objectName = stripHtml(meta.ObjectName?.value);
  const description = stripHtml(meta.ImageDescription?.value);
  const titleText = String(page.title || '').replace(/^File:/i, '');

  const previewUrl = info.thumburl ? String(info.thumburl).trim() : '';
  const downloadUrl =
    info.width > 1200 && previewUrl.includes('/320px-')
      ? previewUrl.replace('/320px-', '/1200px-')
      : info.url || previewUrl || '';
  if (!downloadUrl) {
    return null;
  }

  const cleanTitle = (objectName || titleText.replace(/\.[^.]+$/, '').replace(/_/g, ' ')).trim();
  const author = stripHtml(meta.Artist?.value) || 'Wikimedia Commons Contributor';
  const sourceUrl =
    info.descriptionurl ||
    `https://commons.wikimedia.org/wiki/${encodeURIComponent(String(page.title || ''))}`;

  const candidate = normalizeCandidate({
    sourceId: `wikimedia-${sanitizeSourceIdPart(page.pageid)}`,
    source: 'wikimedia',
    previewUrl,
    downloadUrl,
    width,
    height,
    author,
    sourceUrl,
    title: cleanTitle || 'Aqua Splash',
    description: description || objectName || '',
    tags: categories,
  });

  if (
    isBlockedCandidate(candidate) ||
    BLOCKED_WATER_TERMS.test(`${titleText} ${objectName} ${categories} ${description}`)
  ) {
    return null;
  }

  return candidate;
}

/**
 * Parse a Retry-After header value into milliseconds.
 * @param {string | null} headerValue
 * @returns {number | null}
 */
function parseRetryAfterMs(headerValue) {
  if (!headerValue) {
    return null;
  }

  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds * 1000);
  }

  const dateMs = Date.parse(headerValue);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, dateMs - Date.now());
  }

  return null;
}

/**
 * Parse Unsplash's X-Ratelimit-Remaining header if present.
 * @param {Headers | undefined | null} headers
 * @returns {number | null}
 */
function parseRateLimitRemaining(headers) {
  const raw = headers?.get?.('x-ratelimit-remaining');
  if (raw == null || raw === '') {
    return null;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

const MAX_TIMEOUT_RETRIES = 1;
const MAX_TIMEOUT_BACKOFF_MS = 250;

/**
 * Return true when an error represents a timeout or abort failure.
 * @param {unknown} error
 * @returns {boolean}
 */
function isTimeoutOrAbortError(error) {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const name = String(error.name || '');
  const code = String(error.code || '');
  const message = String(error.message || '');
  return (
    name === 'TimeoutError' ||
    name === 'AbortError' ||
    code === 'ETIMEDOUT' ||
    code === 'ABORT_ERR' ||
    /timed?\s*out|aborted/i.test(message)
  );
}

/**
 * Build a per-attempt AbortSignal using AbortSignal.timeout(...) and combining
 * with an optional external signal via AbortSignal.any(...) with clean fallback.
 * @param {number} timeoutMs
 * @param {AbortSignal} [externalSignal]
 * @returns {{ signal: AbortSignal, cleanup: () => void }}
 */
function createAttemptSignal(timeoutMs, externalSignal) {
  const safeTimeoutMs = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS;
  const timeoutSignal =
    typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(safeTimeoutMs) : null;

  if (timeoutSignal && !externalSignal) {
    return { signal: timeoutSignal, cleanup: () => {} };
  }

  if (timeoutSignal && externalSignal && typeof AbortSignal?.any === 'function') {
    return {
      signal: AbortSignal.any([externalSignal, timeoutSignal]),
      cleanup: () => {},
    };
  }

  const controller = new AbortController();
  const onExternalAbort = () =>
    controller.abort(externalSignal?.reason ?? new DOMException('Request aborted.', 'AbortError'));
  const onTimeoutAbort = () =>
    controller.abort(
      timeoutSignal?.reason ??
        new DOMException('The operation was aborted due to timeout', 'TimeoutError')
    );

  if (externalSignal?.aborted) {
    onExternalAbort();
  } else {
    externalSignal?.addEventListener?.('abort', onExternalAbort, { once: true });
  }

  let timeoutId = null;
  if (timeoutSignal) {
    if (timeoutSignal.aborted) {
      onTimeoutAbort();
    } else {
      timeoutSignal.addEventListener('abort', onTimeoutAbort, { once: true });
    }
  } else {
    timeoutId = setTimeout(onTimeoutAbort, safeTimeoutMs);
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
      externalSignal?.removeEventListener?.('abort', onExternalAbort);
      timeoutSignal?.removeEventListener?.('abort', onTimeoutAbort);
    },
  };
}

/**
 * Execute `fetch` with per-attempt timeout and exponential backoff retries on
 * 429, 5xx, and network/timeout errors. Timeout/abort errors cap retries to 1
 * attempt with a short <= 250ms backoff.
 * @param {string} url
 * @param {object} [options]
 * @returns {Promise<Response>}
 */
async function fetchWithRetry(url, options = {}) {
  const {
    method = 'GET',
    body,
    headers = {},
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxRetries = DEFAULT_MAX_RETRIES,
    baseBackoffMs = DEFAULT_BASE_BACKOFF_MS,
    fetchImpl = globalThis.fetch,
    signal,
    stopOnRateLimitExhausted = false,
  } = options;

  if (typeof fetchImpl !== 'function') {
    throw new Error('Global fetch is unavailable in this Node runtime.');
  }

  let effectiveMaxRetries = Number.isFinite(maxRetries) && maxRetries >= 0 ? maxRetries : DEFAULT_MAX_RETRIES;
  let lastError = null;

  for (let attempt = 0; attempt <= effectiveMaxRetries; attempt++) {
    if (signal?.aborted) {
      throw new Error('Request aborted.');
    }

    const attemptSignal = createAttemptSignal(timeoutMs, signal);

    try {
      const fetchInit = {
        headers,
        signal: attemptSignal.signal,
      };
      if (method && method !== 'GET') {
        fetchInit.method = method;
      }
      if (body !== undefined) {
        fetchInit.body = body;
      }

      const response = await fetchImpl(url, fetchInit);

      if (response.ok) {
        return response;
      }

      const remaining = parseRateLimitRemaining(response.headers);
      if (stopOnRateLimitExhausted && (response.status === 403 || response.status === 429) && remaining === 0) {
        return response;
      }

      const isRetryable = response.status === 429 || response.status >= 500;
      if (!isRetryable || attempt >= effectiveMaxRetries) {
        const errorText = await response.text().catch(() => '');
        const err = new Error(
          `HTTP ${response.status} ${response.statusText || ''} for ${url}${errorText ? `: ${errorText.slice(0, 200)}` : ''}`.trim()
        );
        err.status = response.status;
        throw err;
      }

      const retryAfterMs = parseRetryAfterMs(response.headers?.get?.('retry-after'));
      const jitter = Math.floor(Math.random() * 150);
      const delayMs = retryAfterMs ?? baseBackoffMs * 2 ** attempt + jitter;
      await sleep(delayMs);
    } catch (error) {
      lastError = error;
      if (signal?.aborted) {
        throw error;
      }
      if (error?.status && error.status !== 429 && error.status < 500) {
        throw error;
      }

      const timedOutOrAborted = isTimeoutOrAbortError(error);
      if (timedOutOrAborted) {
        effectiveMaxRetries = Math.min(effectiveMaxRetries, MAX_TIMEOUT_RETRIES);
      }

      if (attempt >= effectiveMaxRetries) {
        throw error;
      }

      if (timedOutOrAborted) {
        const shortJitter = Math.floor(Math.random() * 50);
        const shortDelayMs = Math.min(
          MAX_TIMEOUT_BACKOFF_MS,
          Math.min(baseBackoffMs, 200) + shortJitter
        );
        await sleep(shortDelayMs);
      } else {
        const jitter = Math.floor(Math.random() * 150);
        await sleep(baseBackoffMs * 2 ** attempt + jitter);
      }
    } finally {
      attemptSignal.cleanup();
    }
  }

  throw lastError || new Error(`Failed to fetch ${url}`);
}

/**
 * Fetch a single paginated search page from Pexels.
 * @param {object} params
 * @returns {Promise<{ items: Array<ReturnType<typeof normalizeCandidate>>, hasMore: boolean }>}
 */
export async function fetchPexelsPage({
  apiKey,
  query,
  page = 1,
  perPage = SOURCE_CONFIGS.pexels.perPage,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxRetries = DEFAULT_MAX_RETRIES,
  fetchImpl = globalThis.fetch,
  signal,
}) {
  const url = new URL('https://api.pexels.com/v1/search');
  url.searchParams.set('query', query);
  url.searchParams.set('color', '85CED1');
  url.searchParams.set('per_page', String(perPage));
  url.searchParams.set('page', String(page));

  const response = await fetchWithRetry(url.toString(), {
    headers: { Authorization: apiKey },
    timeoutMs,
    maxRetries,
    fetchImpl,
    signal,
  });

  const data = await response.json();
  const photos = Array.isArray(data?.photos) ? data.photos : [];
  const items = photos.map(normalizePexelsPhoto).filter(Boolean);
  const totalResults = Number(data?.total_results) || 0;
  const hasMore =
    Boolean(data?.next_page) ||
    (photos.length >= perPage && (totalResults === 0 || page * perPage < totalResults));

  return { items, hasMore };
}

/**
 * Fetch a single paginated search page from Unsplash without color=teal restriction,
 * respecting X-Ratelimit-Remaining.
 * @param {object} params
 * @returns {Promise<{
 *   items: Array<ReturnType<typeof normalizeCandidate>>,
 *   hasMore: boolean,
 *   rateLimitRemaining: number | null,
 *   exhausted: boolean,
 * }>}
 */
export async function fetchUnsplashPage({
  apiKey,
  query,
  page = 1,
  perPage = SOURCE_CONFIGS.unsplash.perPage,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxRetries = DEFAULT_MAX_RETRIES,
  fetchImpl = globalThis.fetch,
  signal,
}) {
  const url = new URL('https://api.unsplash.com/search/photos');
  url.searchParams.set('query', query);
  url.searchParams.set('per_page', String(perPage));
  url.searchParams.set('page', String(page));

  const response = await fetchWithRetry(url.toString(), {
    headers: { Authorization: `Client-ID ${apiKey}` },
    timeoutMs,
    maxRetries,
    fetchImpl,
    signal,
    stopOnRateLimitExhausted: true,
  });

  const rateLimitRemaining = parseRateLimitRemaining(response.headers);
  const exhausted = rateLimitRemaining !== null && rateLimitRemaining <= 0;

  if (!response.ok) {
    return {
      items: [],
      hasMore: false,
      rateLimitRemaining,
      exhausted: true,
    };
  }

  const data = await response.json();
  const results = Array.isArray(data?.results) ? data.results : [];
  const items = results.map(normalizeUnsplashPhoto).filter(Boolean);
  const totalPages = Number(data?.total_pages) || 0;
  const hasMore = !exhausted && results.length > 0 && (totalPages === 0 ? results.length >= perPage : page < totalPages);

  return { items, hasMore, rateLimitRemaining, exhausted };
}

/**
 * Fetch a single paginated search page from Pixabay.
 * @param {object} params
 * @returns {Promise<{ items: Array<ReturnType<typeof normalizeCandidate>>, hasMore: boolean }>}
 */
export async function fetchPixabayPage({
  apiKey,
  query,
  page = 1,
  perPage = SOURCE_CONFIGS.pixabay.perPage,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxRetries = DEFAULT_MAX_RETRIES,
  fetchImpl = globalThis.fetch,
  signal,
}) {
  const url = new URL('https://pixabay.com/api/');
  url.searchParams.set('key', apiKey);
  url.searchParams.set('q', query);
  url.searchParams.set('colors', 'turquoise');
  url.searchParams.set('image_type', 'photo');
  url.searchParams.set('safesearch', 'true');
  url.searchParams.set('per_page', String(perPage));
  url.searchParams.set('page', String(page));

  const response = await fetchWithRetry(url.toString(), {
    timeoutMs,
    maxRetries,
    fetchImpl,
    signal,
  });

  const data = await response.json();
  const hits = Array.isArray(data?.hits) ? data.hits : [];
  const items = hits.map(normalizePixabayHit).filter(Boolean);
  const totalHits = Number(data?.totalHits) || 0;
  // Pixabay API limits search pagination to 500 results per query.
  const maxAccessible = Math.min(totalHits || 500, 500);
  const hasMore = hits.length > 0 && page * perPage < maxAccessible;

  return { items, hasMore };
}

/**
 * Fetch a single paginated creative media search page from Openverse without an API key.
 * @param {object} params
 * @returns {Promise<{ items: Array<ReturnType<typeof normalizeCandidate>>, hasMore: boolean }>}
 */
export async function fetchOpenversePage({
  query = CURATED_QUERIES[0],
  page = 1,
  perPage = SOURCE_CONFIGS.openverse.perPage,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxRetries = SOURCE_CONFIGS.openverse.maxRetries,
  fetchImpl = globalThis.fetch,
  signal,
} = {}) {
  const url = new URL('https://api.openverse.org/v1/images/');
  url.searchParams.set('q', query);
  url.searchParams.set('license_type', 'all');
  url.searchParams.set('page_size', String(perPage));
  url.searchParams.set('page', String(page));

  const response = await fetchWithRetry(url.toString(), {
    headers: {
      'User-Agent': PIPELINE_USER_AGENT,
      Accept: 'application/json',
    },
    timeoutMs,
    maxRetries,
    fetchImpl,
    signal,
  });

  const data = await response.json();
  const results = Array.isArray(data?.results) ? data.results : [];
  const items = results.map(normalizeOpenverseImage).filter(Boolean);
  const pageCount = Number(data?.page_count) || 0;
  const hasMore =
    results.length > 0 &&
    (pageCount > 0 ? page < pageCount : results.length >= perPage);

  return { items, hasMore };
}

const MET_OBJECT_TIMEOUT_MS = 6000;
const MET_OBJECT_CONCURRENCY = 4;

/**
 * Fetch a single paginated search page from The Metropolitan Museum of Art Open Access API
 * without an API key, resolving object details (`primaryImageSmall` / `primaryImage`) with a
 * 6000ms per-object timeout.
 * @param {object} [params]
 * @returns {Promise<{ items: Array<ReturnType<typeof normalizeCandidate>>, hasMore: boolean }>}
 */
export async function fetchMetPage({
  query = 'turquoise ceramic',
  page = 1,
  perPage = SOURCE_CONFIGS.met.perPage,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxRetries = SOURCE_CONFIGS.met.maxRetries,
  fetchImpl = globalThis.fetch,
  signal,
} = {}) {
  const offset = Math.max(0, (page - 1) * perPage);
  const url = new URL('https://collectionapi.metmuseum.org/public/collection/v1.1/search');
  url.searchParams.set('hasImages', 'true');
  url.searchParams.set('q', query);
  url.searchParams.set('offset', String(offset));
  url.searchParams.set('limit', String(perPage));

  const response = await fetchWithRetry(url.toString(), {
    headers: {
      'User-Agent': PIPELINE_USER_AGENT,
      Accept: 'application/json',
    },
    timeoutMs,
    maxRetries,
    fetchImpl,
    signal,
  });

  const data = await response.json();
  const objectIDs = Array.isArray(data?.objectIDs) ? data.objectIDs.slice(0, perPage) : [];
  if (objectIDs.length === 0) {
    return { items: [], hasMore: false };
  }

  const items = [];
  let fatalUpstreamError = null;
  let objectFailures = 0;

  for (let i = 0; i < objectIDs.length; i += MET_OBJECT_CONCURRENCY) {
    if (signal?.aborted) {
      break;
    }
    const chunk = objectIDs.slice(i, i + MET_OBJECT_CONCURRENCY);
    const settled = await Promise.allSettled(
      chunk.map(async (objectID) => {
        const objUrl = `https://collectionapi.metmuseum.org/public/collection/v1/objects/${encodeURIComponent(String(objectID))}`;
        const objRes = await fetchWithRetry(objUrl, {
          headers: {
            'User-Agent': PIPELINE_USER_AGENT,
            Accept: 'application/json',
          },
          timeoutMs: MET_OBJECT_TIMEOUT_MS,
          maxRetries: 0,
          fetchImpl,
          signal,
        });
        return objRes.json();
      })
    );

    for (const outcome of settled) {
      if (outcome.status === 'fulfilled') {
        const normalized = normalizeMetObject(outcome.value);
        if (normalized) {
          items.push(normalized);
        }
      } else {
        objectFailures += 1;
        if (!fatalUpstreamError && outcome.reason) {
          fatalUpstreamError = outcome.reason;
        }
      }
    }
  }

  if (items.length === 0 && objectFailures === objectIDs.length && fatalUpstreamError) {
    throw fatalUpstreamError;
  }

  const total = Number(data?.total) || 0;
  const hasMore = total > offset + objectIDs.length && objectIDs.length >= perPage;

  return { items, hasMore };
}

/**
 * Fetch a single paginated image search page from the NASA Image and Video Library API
 * without an API key (`8000ms` timeout).
 * @param {object} [params]
 * @returns {Promise<{ items: Array<ReturnType<typeof normalizeCandidate>>, hasMore: boolean }>}
 */
export async function fetchNasaPage({
  query = 'cyan nebula',
  page = 1,
  perPage = SOURCE_CONFIGS.nasa.perPage,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxRetries = SOURCE_CONFIGS.nasa.maxRetries,
  fetchImpl = globalThis.fetch,
  signal,
} = {}) {
  const url = new URL('https://images-api.nasa.gov/search');
  url.searchParams.set('q', query);
  url.searchParams.set('media_type', 'image');
  url.searchParams.set('page', String(page));
  url.searchParams.set('page_size', String(perPage));

  const response = await fetchWithRetry(url.toString(), {
    headers: {
      'User-Agent': PIPELINE_USER_AGENT,
      Accept: 'application/json',
    },
    timeoutMs,
    maxRetries,
    fetchImpl,
    signal,
  });

  const data = await response.json();
  const rawItems = Array.isArray(data?.collection?.items) ? data.collection.items : [];
  const items = rawItems.map(normalizeNasaItem).filter(Boolean);
  const collectionLinks = Array.isArray(data?.collection?.links) ? data.collection.links : [];
  const totalHits = Number(data?.collection?.metadata?.total_hits) || 0;
  const hasMore =
    collectionLinks.some((link) => link?.rel === 'next') ||
    (rawItems.length >= perPage && totalHits > page * perPage);

  return { items, hasMore };
}

/**
 * Fetch a single paginated creative media search page from Wikimedia Commons without an API key.
 * Requests 320px fast preview thumbnails (`iiurlwidth=320`) and derives 1200px full downloads
 * for images wider than 1200px.
 * @param {object} [params]
 * @returns {Promise<{ items: Array<ReturnType<typeof normalizeCandidate>>, hasMore: boolean }>}
 */
export async function fetchWikimediaPage({
  query = CURATED_QUERIES[0],
  page = 1,
  perPage = SOURCE_CONFIGS.wikimedia.perPage,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxRetries = DEFAULT_MAX_RETRIES,
  fetchImpl = globalThis.fetch,
  signal,
} = {}) {
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.searchParams.set('action', 'query');
  url.searchParams.set('generator', 'search');
  url.searchParams.set('gsrsearch', query);
  url.searchParams.set('gsrnamespace', '6');
  url.searchParams.set('gsrlimit', String(perPage));
  if (page > 1) {
    url.searchParams.set('gsroffset', String((page - 1) * perPage));
  }
  url.searchParams.set('prop', 'imageinfo');
  url.searchParams.set('iiprop', 'url|size|extmetadata|mime');
  url.searchParams.set('iiurlwidth', '320');
  url.searchParams.set('format', 'json');

  const response = await fetchWithRetry(url.toString(), {
    headers: {
      'User-Agent': PIPELINE_USER_AGENT,
      Accept: 'application/json',
    },
    timeoutMs,
    maxRetries,
    fetchImpl,
    signal,
  });

  const data = await response.json();
  const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
  const items = pages.map(normalizeWikimediaPage).filter(Boolean);
  const hasMore = Boolean(data?.continue?.gsroffset);

  return { items, hasMore };
}

const PAGE_FETCHERS = {
  unsplash: fetchUnsplashPage,
  openverse: fetchOpenversePage,
  wikimedia: fetchWikimediaPage,
  met: fetchMetPage,
  nasa: fetchNasaPage,
  pexels: fetchPexelsPage,
  pixabay: fetchPixabayPage,
};

/**
 * Fetch a single paginated search page for any configured source by name,
 * enforcing ocean/sky spam filtering on all returned candidates.
 * @param {object} params
 * @param {string} params.source
 * @param {string | null} [params.apiKey]
 * @param {string} params.query
 * @param {number} [params.page]
 * @param {number} [params.perPage]
 * @param {number} [params.timeoutMs]
 * @param {number} [params.maxRetries]
 * @param {typeof fetch} [params.fetchImpl]
 * @param {AbortSignal} [params.signal]
 * @returns {Promise<{
 *   source: string,
 *   items: Array<ReturnType<typeof normalizeCandidate>>,
 *   hasMore: boolean,
 *   rateLimitRemaining?: number | null,
 *   exhausted?: boolean,
 * }>}
 */
export async function fetchSourcePage({
  source,
  apiKey,
  query,
  page = 1,
  perPage,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxRetries,
  fetchImpl = globalThis.fetch,
  signal,
} = {}) {
  const sourceName = String(source || '').trim().toLowerCase();
  const config = SOURCE_CONFIGS[sourceName];
  const fetcher = PAGE_FETCHERS[sourceName];

  if (!config || !fetcher) {
    throw new Error(`Unknown image source "${source}".`);
  }

  const resolvedApiKey =
    apiKey ?? (config.envKey ? process.env?.[config.envKey]?.trim() : null);

  if (config.envKey && !resolvedApiKey) {
    throw new Error(`Missing ${config.envKey} for source "${sourceName}".`);
  }

  const resolvedMaxRetries = maxRetries ?? config.maxRetries ?? DEFAULT_MAX_RETRIES;

  const result = await fetcher({
    apiKey: resolvedApiKey,
    query,
    page,
    perPage: perPage ?? config.perPage,
    timeoutMs,
    maxRetries: resolvedMaxRetries,
    fetchImpl,
    signal,
  });

  const filteredItems = (Array.isArray(result?.items) ? result.items : []).filter(
    (item) => item && !isBlockedCandidate(item)
  );

  return {
    ...result,
    source: sourceName,
    items: filteredItems,
  };
}

/**
 * Normalize a requested source list from array or comma-separated string.
 * @param {string[] | string | undefined} sources
 * @returns {string[]}
 */
function parseSourcesList(sources) {
  if (!sources) {
    return DEFAULT_SOURCES;
  }

  const rawList = Array.isArray(sources) ? sources : String(sources).split(',');
  const cleaned = rawList
    .map((item) => String(item).trim().toLowerCase())
    .filter(Boolean);

  return cleaned.length > 0 ? [...new Set(cleaned)] : DEFAULT_SOURCES;
}

/**
 * Async generator yielding normalized, deduplicated candidates across configured
 * image sources using round-robin query/page pagination.
 * Skips any source with a missing API key with a warning instead of throwing.
 * @param {object} [options]
 * @param {string[] | string} [options.sources]
 * @param {number} [options.limit]
 * @param {Record<string, string | undefined>} [options.env]
 * @param {string[]} [options.queries]
 * @param {number} [options.maxPagesPerQuery]
 * @param {number} [options.timeoutMs]
 * @param {number} [options.maxRetries]
 * @param {Record<string, number>} [options.rateLimitMs]
 * @param {typeof fetch} [options.fetchImpl]
 * @param {AbortSignal} [options.signal]
 * @param {Pick<Console, 'warn' | 'log'>} [options.logger]
 * @returns {AsyncGenerator<ReturnType<typeof normalizeCandidate>, void, void>}
 */
export async function* fetchSourceCandidates(options = {}) {
  const {
    sources,
    limit = Infinity,
    env = process.env,
    queries,
    maxPagesPerQuery = DEFAULT_MAX_PAGES_PER_QUERY,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxRetries,
    rateLimitMs = {},
    fetchImpl = globalThis.fetch,
    signal,
    logger = console,
  } = options;

  const requestedSources = parseSourcesList(sources);
  const maxResults = Number.isFinite(limit) && limit >= 0 ? limit : Infinity;

  if (maxResults === 0 || (queries !== undefined && (!Array.isArray(queries) || queries.length === 0))) {
    return;
  }

  const customQueries = Array.isArray(queries) && queries.length > 0 ? queries : null;

  const activeStates = [];

  for (const name of requestedSources) {
    const config = SOURCE_CONFIGS[name];
    if (!config) {
      logger.warn(`[sources] Unknown source "${name}" ignored.`);
      continue;
    }

    const apiKey = config.envKey ? env?.[config.envKey]?.trim() : null;
    if (config.envKey && !apiKey) {
      logger.warn(`[sources] Skipping ${name}: missing ${config.envKey}.`);
      continue;
    }

    const sourceQueries =
      customQueries ??
      getQueriesForSource(name, CATEGORY_QUERIES).allQueries.map((entry) => entry.query);

    activeStates.push({
      name,
      apiKey,
      fetcher: PAGE_FETCHERS[name],
      queries: sourceQueries,
      perPage: config.perPage,
      delayMs: Number.isFinite(rateLimitMs[name]) ? rateLimitMs[name] : config.rateLimitMs,
      maxRetries: maxRetries ?? config.maxRetries ?? DEFAULT_MAX_RETRIES,
      queryIndex: 0,
      page: 1,
      done: false,
      hasMadeRequest: false,
    });
  }

  if (activeStates.length === 0) {
    logger.warn('[sources] No configured image sources available.');
    return;
  }

  const seenIds = new Set();
  let yieldedCount = 0;

  while (yieldedCount < maxResults && activeStates.some((state) => !state.done)) {
    for (const state of activeStates) {
      if (yieldedCount >= maxResults || signal?.aborted) {
        return;
      }
      if (state.done) {
        continue;
      }

      if (state.hasMadeRequest && state.delayMs > 0) {
        await sleep(state.delayMs);
      }

      const query = state.queries[state.queryIndex];
      state.hasMadeRequest = true;

      let result;
      try {
        result = await state.fetcher({
          apiKey: state.apiKey,
          query,
          page: state.page,
          perPage: state.perPage,
          timeoutMs,
          maxRetries: state.maxRetries,
          fetchImpl,
          signal,
        });
      } catch (error) {
        logger.warn(`[sources] ${state.name} failed on "${query}" page ${state.page}: ${error.message}`);
        state.queryIndex += 1;
        state.page = 1;
        if (state.queryIndex >= state.queries.length) {
          state.done = true;
        }
        continue;
      }

      for (const candidate of result.items) {
        if (!candidate?.sourceId || seenIds.has(candidate.sourceId) || isBlockedCandidate(candidate)) {
          continue;
        }
        seenIds.add(candidate.sourceId);
        yield candidate;
        yieldedCount += 1;
        if (yieldedCount >= maxResults) {
          return;
        }
      }

      if (result.exhausted) {
        logger.warn(`[sources] ${state.name} rate limit exhausted (X-Ratelimit-Remaining=0); stopping cleanly.`);
        state.done = true;
        continue;
      }

      if (result.hasMore && state.page < maxPagesPerQuery) {
        state.page += 1;
      } else {
        state.queryIndex += 1;
        state.page = 1;
        if (state.queryIndex >= state.queries.length) {
          state.done = true;
        }
      }
    }
  }
}

/**
 * Download an image from URL into a Node Buffer with timeout, size guard,
 * blocked-host check, and exponential retry backoff.
 * @param {string} url
 * @param {object} [options]
 * @param {number} [options.timeoutMs]
 * @param {number} [options.maxRetries]
 * @param {number} [options.baseBackoffMs]
 * @param {number} [options.maxBytes]
 * @param {typeof fetch} [options.fetchImpl]
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<Buffer>}
 */
export async function downloadImageBuffer(url, options = {}) {
  if (!url || typeof url !== 'string') {
    throw new Error('downloadImageBuffer requires a non-empty URL string.');
  }

  if (isBlockedImageHost(url)) {
    throw new Error(`Blocked image host for URL: ${url}`);
  }

  const maxBytes =
    Number.isFinite(options.maxBytes) && options.maxBytes > 0
      ? options.maxBytes
      : MAX_IMAGE_BYTES;

  const response = await fetchWithRetry(url, {
    headers: { 'User-Agent': PIPELINE_USER_AGENT },
    timeoutMs: options.timeoutMs ?? DEFAULT_DOWNLOAD_TIMEOUT_MS,
    maxRetries: options.maxRetries ?? DEFAULT_MAX_RETRIES,
    baseBackoffMs: options.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS,
    fetchImpl: options.fetchImpl ?? globalThis.fetch,
    signal: options.signal,
  });

  if (response.url && isBlockedImageHost(response.url)) {
    try {
      await response.body?.cancel?.();
    } catch {
      // Ignore body cancellation errors.
    }
    throw new Error(`Blocked image host after redirect for URL: ${response.url}`);
  }

  const contentLengthHeader = response.headers?.get?.('content-length');
  if (contentLengthHeader != null && contentLengthHeader !== '') {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      try {
        await response.body?.cancel?.();
      } catch {
        // Ignore body cancellation errors after size rejection.
      }
      throw new Error(
        `Image exceeds max size (${contentLength} bytes > ${maxBytes} bytes) for ${url}`
      );
    }
  }

  const arrayBuffer = await response.arrayBuffer();
  if (arrayBuffer.byteLength > maxBytes) {
    throw new Error(
      `Image body exceeds max size (${arrayBuffer.byteLength} bytes > ${maxBytes} bytes) for ${url}`
    );
  }

  return Buffer.from(arrayBuffer);
}
