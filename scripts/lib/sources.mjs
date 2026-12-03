const DEFAULT_TIMEOUT_MS = 15000;
const DEFAULT_DOWNLOAD_TIMEOUT_MS = 25000;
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

export const CATEGORY_QUERIES = {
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
  'sculptures-statues': [
    'turquoise ceramic mask',
    'mint modern bust sculpture',
    'aqua classical statue pop',
    'teal wooden totem',
    'cyan 3d printed bust',
    'pastel blue relief art',
    'turquoise bronze sculpture',
    'mint minimalist sculpture',
  ],
  'musical-instruments': [
    'turquoise electric guitar',
    'mint upright piano',
    'aqua drum kit studio',
    'teal ukulele minimal',
    'cyan trumpet brass',
    'pastel blue violin',
    'turquoise accordion',
    'mint bass guitar',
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
  'books-stationery': [
    'turquoise book cover minimal',
    'mint fountain pen notebook',
    'aqua pastel stationery',
    'teal art magazine',
    'cyan typewriter paper',
    'pastel blue sketchbook',
    'turquoise pencil flatlay',
    'mint library shelves',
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
  'vintage-cars': [
    'turquoise vintage car',
    'mint classic car',
    'aqua sports car',
    'teal retro van',
    'cyan convertible car',
    'pastel blue muscle car',
    'turquoise beetle car',
    'mint coupe street',
  ],
  'bicycles-scooters': [
    'mint vintage bicycle',
    'turquoise vespa scooter',
    'aqua fixed gear bike',
    'teal classic motorcycle',
    'cyan moped street',
    'pastel blue cruiser bike',
    'turquoise bmx',
    'mint cafe racer',
  ],
  'trains-aviation': [
    'turquoise vintage train',
    'mint retro tram',
    'aqua small airplane',
    'teal hot air balloon',
    'cyan helicopter',
    'pastel blue locomotive',
    'turquoise subway car',
    'mint cable car',
  ],
  birds: [
    'kingfisher bird',
    'turquoise parrot',
    'blue jay bird',
    'teal hummingbird',
    'cyan peacock feathers',
    'turquoise macaw',
    'mint budgerigar',
    'aqua bee eater bird',
  ],
  'insects-reptiles': [
    'blue morpho butterfly',
    'turquoise chameleon',
    'teal dragonfly macro',
    'cyan beetle insect',
    'aqua tree frog',
    'turquoise gecko',
    'mint praying mantis',
    'pastel blue moth',
  ],
  'aquatic-creatures': [
    'turquoise jellyfish',
    'aqua seahorse',
    'teal octopus art',
    'cyan koi fish',
    'mint starfish macro',
    'turquoise betta fish',
    'aqua axolotl',
    'pastel cyan turtle',
  ],
  'sneakers-footwear': [
    'turquoise sneaker studio',
    'mint running shoe',
    'aqua high top sneaker',
    'teal suede boot',
    'cyan skate shoe',
    'pastel blue heels',
    'turquoise sandals minimal',
    'mint athletic shoe',
  ],
  'streetwear-fashion': [
    'mint streetwear jacket',
    'turquoise vintage coat',
    'aqua hoodie minimal',
    'teal pleated skirt',
    'cyan silk scarf',
    'pastel blue suit editorial',
    'turquoise knit sweater',
    'mint denim jacket',
  ],
  'bags-luggage': [
    'aqua leather handbag',
    'turquoise backpack minimal',
    'mint vintage suitcase',
    'teal tote bag studio',
    'cyan crossbody bag',
    'pastel blue trunk',
    'turquoise clutch',
    'mint duffel bag',
  ],
  'eyewear-watches': [
    'teal sunglasses fashion',
    'turquoise dial watch',
    'aqua retro eyewear',
    'mint chronograph watch',
    'cyan aviator glasses',
    'pastel blue pocket watch',
    'turquoise smart watch',
    'mint optical frames',
  ],
  'jewelry-gemstones': [
    'turquoise gemstone ring',
    'aqua crystal mineral',
    'teal pendant necklace',
    'cyan raw aquamarine',
    'mint enamel earrings',
    'turquoise bead bracelet',
    'aqua opal stone',
    'pastel blue brooch',
  ],
  'cosmetics-perfume': [
    'turquoise perfume bottle',
    'mint skincare jar minimal',
    'aqua nail polish bottle',
    'teal cosmetic flatlay',
    'cyan glass dropper',
    'pastel blue lipstick',
    'turquoise soap bar',
    'mint vanity mirror',
  ],
  'drinks-cocktails': [
    'aqua cocktail glass',
    'turquoise soda can minimal',
    'mint iced matcha',
    'teal sparkling drink',
    'cyan glass bottle',
    'pastel blue smoothie',
    'turquoise tonic drink',
    'mint milkshake retro',
  ],
  'desserts-bakery': [
    'mint macaron pastel',
    'turquoise ice cream cone',
    'aqua frosted cake',
    'teal glazed donut',
    'cyan cupcake minimal',
    'pastel blue gelato',
    'turquoise candy sweets',
    'mint tart pastry',
  ],
  'fruits-culinary': [
    'teal ceramic plate food',
    'aqua bowl breakfast',
    'mint porcelain teacup',
    'turquoise espresso machine',
    'cyan kitchenware',
    'pastel blue teapot',
    'turquoise bento box',
    'mint cutlery flatlay',
  ],
  'retro-tech': [
    'turquoise vintage radio',
    'mint retro typewriter',
    'aqua gameboy console',
    'teal vinyl record player',
    'cyan rotary telephone',
    'pastel blue cassette player',
    'turquoise crt monitor',
    'mint vintage computer',
  ],
  'cameras-optics': [
    'teal vintage camera',
    'turquoise polaroid camera',
    'mint film camera studio',
    'aqua cinema lens',
    'cyan binoculars',
    'pastel blue rangefinder',
    'turquoise projector',
    'mint telescope',
  ],
  'doors-windows': [
    'turquoise painted door',
    'mint wooden shutters',
    'aqua arched window',
    'teal Moroccan doorway',
    'cyan industrial window',
    'pastel blue balcony',
    'turquoise courtyard gate',
    'mint stained glass door',
  ],
  'facades-architecture': [
    'mint pastel building facade',
    'turquoise brutalist architecture',
    'aqua geometric building',
    'teal art deco facade',
    'cyan minimalist concrete',
    'pastel blue museum exterior',
    'turquoise lighthouse',
    'mint modern pavilion',
  ],
  'stairs-corridors': [
    'aqua geometric staircase',
    'turquoise spiral stairs',
    'mint minimalist hallway',
    'teal subway station tiles',
    'cyan tunnel perspective',
    'pastel blue colonnade',
    'turquoise atrium',
    'mint escalator minimal',
  ],
  'tiles-patterns': [
    'teal zellige tiles',
    'turquoise ceramic mosaic',
    'mint terrazzo texture',
    'aqua geometric tilework',
    'cyan Moroccan pattern',
    'pastel blue brick wall',
    'turquoise subway tile',
    'mint painted wood',
  ],
  'furniture-chairs': [
    'turquoise velvet chair',
    'mint mid century armchair',
    'aqua minimalist stool',
    'teal vintage sofa',
    'cyan designer lounge chair',
    'pastel blue bench',
    'turquoise folding chair',
    'mint cafe table',
  ],
  'interiors-rooms': [
    'mint minimalist room',
    'turquoise kitchen aesthetic',
    'aqua retro living room',
    'teal studio apartment',
    'cyan boutique hotel',
    'pastel blue bathroom tiles',
    'turquoise reading nook',
    'mint sunroom',
  ],
  'lamps-lighting': [
    'aqua mid century lamp',
    'turquoise pendant light',
    'mint desk lamp minimal',
    'teal glass chandelier',
    'cyan neon tube light',
    'pastel blue lantern',
    'turquoise mushroom lamp',
    'mint floor lamp',
  ],
  'ceramics-pottery': [
    'aqua pottery bowl',
    'turquoise ceramic vase',
    'mint handmade stoneware',
    'teal porcelain pitcher',
    'cyan glaze ceramic',
    'pastel blue planter',
    'turquoise amphora',
    'mint clay sculpture',
  ],
  'blown-glass': [
    'turquoise blown glass vase',
    'aqua glass refraction art',
    'mint Murano glass',
    'teal translucent glass',
    'cyan prism light',
    'pastel blue glass sphere',
    'turquoise bottle collection',
    'mint glass sculpture',
  ],
  'succulents-cacti': [
    'blue succulent echeveria',
    'mint agave plant macro',
    'turquoise cactus pot',
    'teal aloe leaves',
    'cyan desert plant',
    'pastel blue sempervivum',
    'turquoise haworthia',
    'mint botanical macro',
  ],
  'foliage-flowers': [
    'turquoise eucalyptus leaves',
    'teal fern botanical',
    'aqua monstera leaf',
    'mint hydrangea flower',
    'cyan thistle blossom',
    'pastel blue lotus',
    'turquoise palm frond',
    'mint dried flowers',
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
  'toys-miniatures': [
    'turquoise toy car miniature',
    'mint plastic figurine',
    'aqua retro toy robot',
    'teal vinyl art toy',
    'cyan building blocks',
    'pastel blue dollhouse',
    'turquoise model train',
    'mint wind up toy',
  ],
  'board-games-chess': [
    'turquoise chess pieces',
    'mint dice tabletop',
    'aqua playing cards',
    'teal dominoes minimal',
    'cyan board game tokens',
    'pastel blue backgammon',
    'turquoise mahjong tiles',
    'mint arcade buttons',
  ],
  'space-scifi': [
    'cyan nebula space art',
    'turquoise sci fi helmet',
    'aqua planet illustration',
    'teal futuristic corridor',
    'mint astronaut art',
    'cyan spaceship concept',
    'pastel blue moon crater',
    'turquoise observatory',
  ],
  'robots-mechs': [
    'turquoise retro robot',
    'mint mech illustration',
    'aqua android sculpture',
    'teal cybernetic art',
    'cyan toy mecha',
    'pastel blue drone',
    'turquoise robotic arm',
    'mint sci fi bot',
  ],
  'sports-skate': [
    'aqua skateboard minimal',
    'turquoise tennis court',
    'mint basketball hoop',
    'teal surfboard studio',
    'cyan boxing gloves',
    'pastel blue roller skates',
    'turquoise ping pong',
    'mint golf ball minimal',
  ],
  'umbrellas-rain': [
    'turquoise umbrella street',
    'mint rain boots',
    'aqua translucent umbrella',
    'teal rainy window',
    'cyan parasol minimal',
    'pastel blue raincoat',
    'turquoise umbrella pattern',
    'mint puddle reflection',
  ],
  'textiles-weaving': [
    'turquoise silk fabric',
    'mint knitted wool texture',
    'aqua linen folds',
    'teal velvet drapery',
    'cyan woven tapestry',
    'pastel blue embroidery',
    'turquoise quilt pattern',
    'mint yarn skeins',
  ],
  'paper-origami': [
    'turquoise origami crane',
    'mint paper sculpture',
    'aqua kirigami art',
    'teal folded paper',
    'cyan paper airplane',
    'pastel blue cardboard art',
    'turquoise quilling',
    'mint paper diorama',
  ],
  'clocks-horology': [
    'turquoise wall clock minimal',
    'mint vintage alarm clock',
    'aqua hourglass sand',
    'teal station clock',
    'cyan metronome',
    'pastel blue timer',
    'turquoise sundial',
    'mint mechanical gears',
  ],
  'tools-hardware': [
    'turquoise vintage toolbox',
    'mint painted wrench',
    'aqua industrial valve',
    'teal retro fan',
    'cyan sewing machine vintage',
    'pastel blue scale',
    'turquoise padlock',
    'mint compass navigation',
  ],
  'packaging-objects': [
    'turquoise tin box vintage',
    'mint minimalist packaging',
    'aqua glass jar',
    'teal matchbox art',
    'cyan enamel mug',
    'pastel blue thermos',
    'turquoise watering can',
    'mint mailbox',
  ],
  'balloons-festive': [
    'turquoise hot air balloon',
    'mint pastel balloons',
    'aqua paper lantern',
    'teal confetti minimal',
    'cyan kite flying',
    'pastel blue pinwheel',
    'turquoise ribbon',
    'mint bunting flags',
  ],
  'science-lab': [
    'aqua chemistry flask',
    'turquoise laboratory glass',
    'mint microscope vintage',
    'teal petri dish art',
    'cyan crystal lattice',
    'pastel blue test tubes',
    'turquoise molecular model',
    'mint prism optics',
  ],
  'iconography-symbols': [
    'turquoise minimal icon',
    'aqua geometric emblem',
    'mint badge design',
    'teal crest illustration',
    'cyan app icon 3d',
    'pastel blue stamp',
    'turquoise neon symbol',
    'mint pixel icon',
  ],
  'maritime-objects': [
    'turquoise anchor minimal',
    'mint vintage compass',
    'aqua wooden oar studio',
    'teal lighthouse model',
    'cyan signal flag',
    'pastel blue buoy studio',
    'turquoise ship wheel',
    'mint telescope brass',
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

export const CURATED_QUERIES = Object.values(CATEGORY_QUERIES).flat();

export const BLOCKED_WATER_TERMS =
  /\b(ocean|sea|seascape|beach|shoreline|waves|lagoon|swimming pool|underwater|coral reef|sky|clouds|horizon|water surface)\b/i;

export const DEFAULT_SOURCES = ['unsplash', 'openverse', 'wikimedia'];

export const SOURCE_CONFIGS = {
  unsplash: {
    envKey: 'UNSPLASH_ACCESS_KEY',
    perPage: 30,
    rateLimitMs: 750,
  },
  openverse: {
    envKey: null,
    perPage: 20,
    rateLimitMs: 1200,
  },
  wikimedia: {
    envKey: null,
    perPage: 30,
    rateLimitMs: 600,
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
 * Expand category base keywords with rotating modifiers, deduplicated and shuffled.
 * Accepts either a category map (`Record<string, string[]>`) or a flat `string[]`.
 * @param {Record<string, string[]> | string[]} [categoryQueries]
 * @returns {{
 *   queriesByCategory: Record<string, string[]>,
 *   allQueries: Array<{ category: string, query: string }>,
 *   totalUniqueCount: number,
 * }}
 */
export function expandCategoryQueries(categoryQueries = CATEGORY_QUERIES) {
  const categoryMap = Array.isArray(categoryQueries)
    ? { default: categoryQueries }
    : categoryQueries && typeof categoryQueries === 'object'
      ? categoryQueries
      : {};

  const seenGlobal = new Set();
  const queriesByCategory = {};
  const allBaseEntries = [];
  const allModifiedEntries = [];

  for (const [category, rawKeywords] of Object.entries(categoryMap)) {
    const keywords = Array.isArray(rawKeywords) ? rawKeywords : [];
    const baseQueries = [];
    const modifiedQueries = [];

    for (const rawKeyword of keywords) {
      const base = String(rawKeyword ?? '').trim().replace(/\s+/g, ' ');
      if (!base) {
        continue;
      }

      for (const modifier of QUERY_MODIFIERS) {
        if (modifier && new RegExp(`\\b${modifier}\\b`, 'i').test(base)) {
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

    const shuffledBase = shuffleArray(baseQueries);
    const shuffledModified = shuffleArray(modifiedQueries);
    queriesByCategory[category] = [...shuffledBase, ...shuffledModified];

    for (const query of shuffledBase) {
      allBaseEntries.push({ category, query });
    }
    for (const query of shuffledModified) {
      allModifiedEntries.push({ category, query });
    }
  }

  const allQueries = [
    ...shuffleArray(allBaseEntries),
    ...shuffleArray(allModifiedEntries),
  ];

  return {
    queriesByCategory,
    allQueries,
    totalUniqueCount: allQueries.length,
  };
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

  return isBlockedWaterCandidate(candidate) ? null : candidate;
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

  const thumbUrl = photo.urls?.small || photo.urls?.regular || '';
  const fullUrl = photo.urls?.regular || photo.urls?.full || photo.urls?.small || '';
  const downloadUrl = photo.urls?.thumb || thumbUrl || fullUrl;

  if (!downloadUrl || !thumbUrl || !fullUrl) {
    return null;
  }

  const candidate = normalizeCandidate({
    sourceId: `unsplash-${sanitizeSourceIdPart(photo.id)}`,
    source: 'unsplash',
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

  return isBlockedWaterCandidate(candidate) ? null : candidate;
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

  return isBlockedWaterCandidate(candidate) ? null : candidate;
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

  const downloadUrl = item.url || item.thumbnail || '';
  if (!downloadUrl) {
    return null;
  }

  const candidate = normalizeCandidate({
    sourceId: `openverse-${sanitizeSourceIdPart(item.id)}`,
    source: 'openverse',
    downloadUrl,
    width,
    height,
    author: item.creator || 'Openverse Contributor',
    sourceUrl: item.foreign_landing_url || item.detail_url || item.url || '',
    title: item.title || 'Aqua Splash',
    description: item.description || '',
    tags: item.tags,
  });

  return isBlockedWaterCandidate(candidate) ? null : candidate;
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

  const downloadUrl = info.thumburl || info.url || '';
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
    isBlockedWaterCandidate(candidate) ||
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

/**
 * Execute `fetch` with per-attempt timeout and exponential backoff retries on
 * 429, 5xx, and network/timeout errors.
 * @param {string} url
 * @param {object} [options]
 * @returns {Promise<Response>}
 */
async function fetchWithRetry(url, options = {}) {
  const {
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

  let lastError = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal?.aborted) {
      throw new Error('Request aborted.');
    }

    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    signal?.addEventListener?.('abort', onExternalAbort, { once: true });
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(url, {
        headers,
        signal: controller.signal,
      });

      if (response.ok) {
        return response;
      }

      const remaining = parseRateLimitRemaining(response.headers);
      if (stopOnRateLimitExhausted && (response.status === 403 || response.status === 429) && remaining === 0) {
        return response;
      }

      const isRetryable = response.status === 429 || response.status >= 500;
      if (!isRetryable || attempt === maxRetries) {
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
      if (attempt === maxRetries) {
        throw error;
      }

      const jitter = Math.floor(Math.random() * 150);
      await sleep(baseBackoffMs * 2 ** attempt + jitter);
    } finally {
      clearTimeout(timeoutId);
      signal?.removeEventListener?.('abort', onExternalAbort);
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
  maxRetries = DEFAULT_MAX_RETRIES,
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

/**
 * Fetch a single paginated creative media search page from Wikimedia Commons without an API key.
 * @param {object} params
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
  url.searchParams.set('iiurlwidth', '1200');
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
  maxRetries = DEFAULT_MAX_RETRIES,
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

  const result = await fetcher({
    apiKey: resolvedApiKey,
    query,
    page,
    perPage: perPage ?? config.perPage,
    timeoutMs,
    maxRetries,
    fetchImpl,
    signal,
  });

  const filteredItems = (Array.isArray(result?.items) ? result.items : []).filter(
    (item) => item && !isBlockedWaterCandidate(item)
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
    maxRetries = DEFAULT_MAX_RETRIES,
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

  const defaultExpandedQueries =
    Array.isArray(queries) && queries.length > 0
      ? queries
      : expandCategoryQueries(CATEGORY_QUERIES).allQueries.map((entry) => entry.query);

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

    activeStates.push({
      name,
      apiKey,
      fetcher: PAGE_FETCHERS[name],
      queries: defaultExpandedQueries,
      perPage: config.perPage,
      delayMs: Number.isFinite(rateLimitMs[name]) ? rateLimitMs[name] : config.rateLimitMs,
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
          maxRetries,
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
        if (!candidate?.sourceId || seenIds.has(candidate.sourceId) || isBlockedWaterCandidate(candidate)) {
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
 * Download an image from URL into a Node Buffer with timeout and exponential retry backoff.
 * @param {string} url
 * @param {object} [options]
 * @param {number} [options.timeoutMs]
 * @param {number} [options.maxRetries]
 * @param {number} [options.baseBackoffMs]
 * @param {typeof fetch} [options.fetchImpl]
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<Buffer>}
 */
export async function downloadImageBuffer(url, options = {}) {
  if (!url || typeof url !== 'string') {
    throw new Error('downloadImageBuffer requires a non-empty URL string.');
  }

  const response = await fetchWithRetry(url, {
    headers: { 'User-Agent': PIPELINE_USER_AGENT },
    timeoutMs: options.timeoutMs ?? DEFAULT_DOWNLOAD_TIMEOUT_MS,
    maxRetries: options.maxRetries ?? DEFAULT_MAX_RETRIES,
    baseBackoffMs: options.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS,
    fetchImpl: options.fetchImpl ?? globalThis.fetch,
    signal: options.signal,
  });

  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}
