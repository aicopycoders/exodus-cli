export const REPTILE_TRIGGER_NAMES = [
  'Ultra Real',
  'Bizarre',
  'Voyeur',
  'Suffering',
  'Gory',
  'Sexual',
  'Primal Fear',
  'Inside Joke',
  'Vintage',
  'Victory Lap',
  'Selfie',
  'Uncanny Object',
  'Wildcard',
] as const;

export type ReptileTriggerName = (typeof REPTILE_TRIGGER_NAMES)[number];

export type ReptileTriggerDefinition = {
  readonly name: ReptileTriggerName;
  readonly definition: string;
  readonly defaultMedium: string;
};

export const REPTILE_TRIGGERS: readonly ReptileTriggerDefinition[] = [
  {
    name: 'Ultra Real',
    definition:
      'Raw phone-photo quality of unstaged daily reality — a real person grabbing a phone to snap a genuine moment of suffering, mundanity, or vulnerability in an actual lived-in room. NEVER styled lifestyle or studio stock.',
    defaultMedium: 'raw unedited handheld phone snap with plain ambient room light and zero studio polish',
  },
  {
    name: 'Bizarre',
    definition: 'Unexpected juxtapositions or surreal-yet-physical visual contradictions that break feed autopilot instantly.',
    defaultMedium: 'sharp deadpan physical photograph of an unmistakable visual contradiction',
  },
  {
    name: 'Voyeur',
    definition: 'Feels like peering candidly at something private, overheard, or unguarded that the viewer was not meant to see.',
    defaultMedium: 'unguarded over-the-shoulder or doorway candid phone shot with natural indoor shadows',
  },
  {
    name: 'Suffering',
    definition: 'Visible physical pain, discomfort, exhaustion, or daily struggle shown honestly without melodrama.',
    defaultMedium: 'raw handheld phone snap in an ordinary room showing honest physical discomfort',
  },
  {
    name: 'Gory',
    definition: 'Visceral bodily discomfort, raw inflammation, injury, grossness, or stark biological inspection that stops thumbs.',
    defaultMedium: 'unflinching clinical macro photograph or candid close-up texture inspection',
  },
  {
    name: 'Sexual',
    definition: 'Suggestive, cheeky, or playfully provocative framing (never explicit) that jolts demographic expectations.',
    defaultMedium: 'confident candid editorial portrait with crisp natural daylight and cheeky framing',
  },
  {
    name: 'Primal Fear',
    definition: 'Deep evolutionary threat cues — hidden dangers, decay, sudden breakdown, entrapment, or loss of control.',
    defaultMedium: 'high-contrast stark documentary photograph or stark scientific warning visual',
  },
  {
    name: 'Inside Joke',
    definition: 'Hyper-specific niche recognition ("if you know, you know") that makes the exact target reader smirk and feel seen.',
    defaultMedium: 'authentic dry-erase whiteboard sketch, napkin doodle, or candid everyday niche-recognition scene',
  },
  {
    name: 'Vintage',
    definition: 'Authentic old-photograph aesthetic (aged 1950s–1980s film grain, sepia print, family-album snapshot) anchoring a "what we lost" frame.',
    defaultMedium: 'genuine aged 1970s 35mm film photograph with authentic paper grain and faded warm tint',
  },
  {
    name: 'Victory Lap',
    definition: 'Unmistakable physical triumph, relief, or raw after-moment proving the struggle finally ended.',
    defaultMedium: 'candid unposed phone photo capturing real relief and regained physical freedom',
  },
  {
    name: 'Selfie',
    definition: 'First-person, arm-length intimate camera perspective that feels like a real friend texting a photo.',
    defaultMedium: 'front-facing handheld smartphone selfie with natural indoor lighting and slight lens distortion',
  },
  {
    name: 'Uncanny Object',
    definition: 'A single familiar everyday object presented slightly wrong or out of context so it becomes a visceral metaphor for the hidden mechanism.',
    defaultMedium: 'tactile close-up photograph of a real physical object on an ordinary household surface with sharp realistic texture',
  },
  {
    name: 'Wildcard',
    definition: 'Weird, unclassifiable scroll-stopper that breaks every category convention and forces a double-take.',
    defaultMedium: 'unexpected physical mixed-media or deadpan candid documentary frame',
  },
] as const;

export const LANDER_VISUAL_SHAPE_IDS = [
  'anatomy-diagram',
  'whiteboard-sketch',
  'uncanny-object',
  'pattern-interrupt',
  'diy-rig',
  'body-part-montage',
  'vintage-photo',
  'pets',
  'raw-contact',
  'writing-on-body',
  'phone-before-after',
  'suffering-in-place',
] as const;

export type LanderVisualShapeId = (typeof LANDER_VISUAL_SHAPE_IDS)[number];

export type LanderVisualShape = {
  readonly id: LanderVisualShapeId;
  readonly label: string;
  readonly description: string;
  readonly defaultTriggers: readonly ReptileTriggerName[];
  readonly leansUltraReal: boolean;
  readonly mediumTreatment: string;
};

export const LANDER_VISUAL_SHAPES: readonly LanderVisualShape[] = [
  {
    id: 'anatomy-diagram',
    label: 'Anatomy Diagram',
    description:
      'Detailed textbook cross-section of the affected layer or hidden biological/structural system with the mechanism visibly exposed.',
    defaultTriggers: ['Bizarre', 'Inside Joke'],
    leansUltraReal: false,
    mediumTreatment: 'clean medical/technical textbook cutaway illustration with crisp layers and zero plastic CGI gloss',
  },
  {
    id: 'whiteboard-sketch',
    label: 'Whiteboard Sketch',
    description:
      'Authentic hand-drawn black and red dry-erase marker sketch on a slightly smudged office whiteboard explaining the counter-intuitive mechanism.',
    defaultTriggers: ['Inside Joke', 'Bizarre'],
    leansUltraReal: false,
    mediumTreatment: 'authentic hand-drawn black and red dry-erase marker sketch on a slightly smudged wall whiteboard under plain fluorescent light',
  },
  {
    id: 'uncanny-object',
    label: 'Uncanny Object',
    description:
      'Single familiar physical object shown out of context or visibly wrong as a visceral lateral metaphor for the hidden root cause.',
    defaultTriggers: ['Uncanny Object', 'Bizarre'],
    leansUltraReal: true,
    mediumTreatment: 'tactile close-up photograph of a real everyday object on a lived-in wooden or tile surface with realistic grit and shadows',
  },
  {
    id: 'pattern-interrupt',
    label: 'Demographic Pattern-Interrupt',
    description:
      'Unexpected demographic juxtaposition or candid real-life consequence that shatters category expectations without stock-photo grins.',
    defaultTriggers: ['Victory Lap', 'Inside Joke'],
    leansUltraReal: false,
    mediumTreatment: 'candid unpolished natural-light photograph with authentic real-world texture and zero studio staging',
  },
  {
    id: 'diy-rig',
    label: 'Copper-and-Duct-Tape DIY Rig',
    description:
      'Handmade, low-tech contraption of ordinary household materials showing a raw home-hack or messy trial-and-error fix.',
    defaultTriggers: ['Bizarre', 'Inside Joke'],
    leansUltraReal: true,
    mediumTreatment: 'unstaged handheld phone close-up of a rough handmade household rig in plain indoor kitchen or bathroom light',
  },
  {
    id: 'body-part-montage',
    label: 'Symptom Close-Up Montage',
    description:
      'Three unpolished camera-roll close-ups of unmistakable daily symptom cues cut into a stark recognition grid.',
    defaultTriggers: ['Suffering', 'Ultra Real'],
    leansUltraReal: true,
    mediumTreatment: 'unpolished 3-panel handheld phone camera-roll grid in ordinary indoor light with zero retouching',
  },
  {
    id: 'vintage-photo',
    label: 'Vintage Archive Photo',
    description:
      'Aged 1960s–1970s 35mm family-album or documentary photograph anchoring a "what we lost / what changed" narrative.',
    defaultTriggers: ['Vintage', 'Voyeur'],
    leansUltraReal: false,
    mediumTreatment: 'genuine aged 1970s 35mm film print with warm faded grain, mild edge wear, and soft vintage lens falloff',
  },
  {
    id: 'pets',
    label: 'Pets / Animal Contrast',
    description:
      'An animal naturally living out the effortless calm or vitality the reader struggles to get — a disarming pattern-interrupt.',
    defaultTriggers: ['Inside Joke', 'Wildcard'],
    leansUltraReal: false,
    mediumTreatment: 'candid unposed natural-light snapshot of a real pet in an everyday yard or home with zero commercial staging',
  },
  {
    id: 'raw-contact',
    label: 'Raw Skin / Surface Contact',
    description:
      'Intimate close-up shot of weathered hands or bare skin making direct tactile contact with the real physical trigger surface.',
    defaultTriggers: ['Voyeur', 'Uncanny Object'],
    leansUltraReal: true,
    mediumTreatment: 'intimate close-up handheld photograph showing real pores, grain, and grounded surface texture in plain daylight',
  },
  {
    id: 'writing-on-body',
    label: 'Writing-on-Body Diagram',
    description:
      'Hand-drawn black felt-tip marker lines and directional arrows drawn directly onto real skin or a tactile prop to make an invisible pathway visible.',
    defaultTriggers: ['Bizarre', 'Uncanny Object'],
    leansUltraReal: false,
    mediumTreatment: 'close-up realistic photograph of hand-drawn black felt-tip marker arrows and zones under plain natural room light',
  },
  {
    id: 'phone-before-after',
    label: 'Raw Phone Before/After',
    description:
      'Matching unpolished smartphone snapshots showing stark contrasting states under identical honest indoor lighting.',
    defaultTriggers: ['Victory Lap', 'Voyeur'],
    leansUltraReal: true,
    mediumTreatment: 'matching unedited handheld phone snapshots in identical ordinary indoor lighting with zero glamour retouching',
  },
  {
    id: 'suffering-in-place',
    label: 'Suffering-in-Place',
    description:
      'A real person caught mid-struggle in their actual everyday room showing honest, unmelodramatic lived-in frustration.',
    defaultTriggers: ['Suffering', 'Ultra Real', 'Voyeur'],
    leansUltraReal: true,
    mediumTreatment: 'unstaged handheld phone snap from eye-height or doorway angle in dim lived-in home lighting — never posed',
  },
] as const;

const SHAPE_BY_ID = new Map<LanderVisualShapeId, LanderVisualShape>(
  LANDER_VISUAL_SHAPES.map(shape => [shape.id, shape]),
);

const NON_ULTRA_REAL_SHAPES = new Set<LanderVisualShapeId>(
  LANDER_VISUAL_SHAPES.filter(shape => !shape.leansUltraReal).map(shape => shape.id),
);

export const IMAGE_IDEA_SECTIONS = [
  'hero',
  'problem',
  'story',
  'mechanism',
  'proof',
  'offer',
  'listicle',
] as const;

export type ImageIdeaSectionRole = (typeof IMAGE_IDEA_SECTIONS)[number];

export const ALL_SECTIONS_PLAN_ORDER: readonly ImageIdeaSectionRole[] = [
  'hero',
  'problem',
  'mechanism',
  'story',
  'proof',
] as const;

export type LateralAngleTag =
  | 'Literal pain'
  | 'Lateral metaphor'
  | 'Mechanism whiteboard'
  | 'Technical cutaway'
  | 'Vintage archive'
  | 'Aftermath object'
  | 'Home-hack rig'
  | 'Pattern interrupt'
  | 'Tactile close-up'
  | 'Raw proof contrast'
  | 'Clean kit reveal';

const SECTION_LABELS: Readonly<Record<ImageIdeaSectionRole, string>> = {
  hero: 'Hero (Above the Fold)',
  problem: 'Problem / Agitation',
  mechanism: 'Mechanism (Why It Happens)',
  story: 'Story / Origin',
  proof: 'Proof / Real-Life Aftermath',
  offer: 'Offer / Kit Reveal',
  listicle: 'Listicle / Pattern-Interrupt Item',
};

const SECTION_SHAPE_PREFERENCES: Readonly<Record<ImageIdeaSectionRole, readonly LanderVisualShapeId[]>> = {
  hero: [
    'uncanny-object',
    'pattern-interrupt',
    'diy-rig',
    'vintage-photo',
    'anatomy-diagram',
    'writing-on-body',
    'pets',
    'suffering-in-place',
    'whiteboard-sketch',
    'raw-contact',
    'body-part-montage',
    'phone-before-after',
  ],
  problem: [
    'suffering-in-place',
    'body-part-montage',
    'uncanny-object',
    'diy-rig',
    'raw-contact',
    'pets',
    'whiteboard-sketch',
    'writing-on-body',
    'vintage-photo',
    'anatomy-diagram',
    'pattern-interrupt',
    'phone-before-after',
  ],
  mechanism: [
    'whiteboard-sketch',
    'anatomy-diagram',
    'writing-on-body',
    'uncanny-object',
    'diy-rig',
    'raw-contact',
    'vintage-photo',
    'pattern-interrupt',
    'pets',
    'phone-before-after',
    'body-part-montage',
    'suffering-in-place',
  ],
  story: [
    'vintage-photo',
    'diy-rig',
    'raw-contact',
    'pets',
    'pattern-interrupt',
    'uncanny-object',
    'whiteboard-sketch',
    'writing-on-body',
    'suffering-in-place',
    'anatomy-diagram',
    'phone-before-after',
    'body-part-montage',
  ],
  proof: [
    'pattern-interrupt',
    'phone-before-after',
    'raw-contact',
    'whiteboard-sketch',
    'vintage-photo',
    'diy-rig',
    'pets',
    'writing-on-body',
    'uncanny-object',
    'anatomy-diagram',
    'body-part-montage',
    'suffering-in-place',
  ],
  offer: [
    'pattern-interrupt',
    'phone-before-after',
    'raw-contact',
    'uncanny-object',
    'diy-rig',
    'whiteboard-sketch',
    'vintage-photo',
    'anatomy-diagram',
    'pets',
    'writing-on-body',
    'body-part-montage',
    'suffering-in-place',
  ],
  listicle: [
    'uncanny-object',
    'whiteboard-sketch',
    'diy-rig',
    'vintage-photo',
    'writing-on-body',
    'pets',
    'anatomy-diagram',
    'pattern-interrupt',
    'raw-contact',
    'body-part-montage',
    'phone-before-after',
    'suffering-in-place',
  ],
};

const BORING_LIFESTYLE_PATTERNS: readonly RegExp[] = [
  /\b(?:pouring|holding|sipping|enjoying|steaming)\s+(?:a\s+|her\s+|his\s+)?(?:coffee|tea|morning|ceramic\s+)?(?:mug|cup)\b/i,
  /\b(?:smiling|serene|happy|relaxed)\s+(?:woman|man|person|couple|freelancer)\s+(?:[^.!?]{0,40}\s)?(?:at|on|with)\s+(?:a\s+)?laptop\b/i,
  /\b(?:corporate\s+handshake|office\s+team\s+meeting|stock\s+studio\s+grin|studio\s+stock\s+portrait|neat\s+flat[- ]?lay|cozy\s+morning\s+coffee)\b/i,
];

export function isBoringLifestyleConcept(text: string): boolean {
  return BORING_LIFESTYLE_PATTERNS.some(pattern => pattern.test(text));
}

type NicheScenePack = {
  id: string;
  literalPainTitle: string;
  literalPainScene: string;
  montageTitle: string;
  montageScene: string;
  metaphorTitle: string;
  metaphorScene: string;
  whiteboardTitle: string;
  whiteboardScene: string;
  anatomyTitle: string;
  anatomyScene: string;
  vintageTitle: string;
  vintageScene: string;
  aftermathTitle: string;
  aftermathScene: string;
  diyRigTitle: string;
  diyRigScene: string;
  writingOnBodyTitle: string;
  writingOnBodyScene: string;
  petsTitle: string;
  petsScene: string;
  rawContactTitle: string;
  rawContactScene: string;
  beforeAfterTitle: string;
  beforeAfterScene: string;
  offerRevealTitle: string;
  offerRevealScene: string;
};

function cleanInline(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function buildNicheScenePack(niche: string, brand?: string): NicheScenePack {
  const lower = niche.toLowerCase();
  const brandPrefix = brand ? `${brand} ` : '';

  if (/\b(?:hair|scalp|bald|balding|thinning|follicle|alopecia|receding|hairline|regrowth)\b/.test(lower)) {
    return {
      id: 'hair',
      literalPainTitle: 'Harsh Mirror Crown Check',
      literalPainScene:
        'Unstaged handheld bathroom-mirror phone snap under a stark overhead bulb — a man tilting his head slightly to check a thinning crown while one hand already reaches for a worn baseball cap resting beside the faucet.',
      montageTitle: 'Three Everyday Thinning Clues',
      montageScene:
        'Unpolished 3-panel camera-roll grid: stray strands tangled on a shower drain grate, a widening part under fluorescent light, and fingers brushing back a receding temple.',
      metaphorTitle: 'Choked Roots in Cracked Dry Soil',
      metaphorScene:
        'Tactile macro photograph of pale, stunted plant roots trapped beneath sun-baked, cracked soil crust on an old terracotta saucer — a visceral lateral metaphor for starved micro-channels choking off new growth.',
      whiteboardTitle: 'Blocked Micro-Channels Whiteboard',
      whiteboardScene:
        'Slightly smudged wall-mounted office whiteboard with black and red dry-erase marker arrows contrasting "Pinched Micro-Channels (Starved Root)" on the left against "Open Nutrient Flow" on the right under plain fluorescent light.',
      anatomyTitle: 'Root-Sheath Micro-Channel Cutaway',
      anatomyScene:
        'Crisp medical textbook cross-section diagram peeling back the dermal layer to expose hardened buildup pinching tiny capillary supply channels around a dormant root bulb — zero plastic CGI gloss.',
      vintageTitle: '1974 Wood-Paneled Barbershop Print',
      vintageScene:
        'Genuine aged 1970s 35mm family-album photograph of a 66-year-old grandfather in a classic barbershop chair sporting thick, dense hair — warm faded film grain and mild edge wear anchoring what modern habits quietly broke.',
      aftermathTitle: 'Baseball Cap Tossed on Passenger Seat',
      aftermathScene:
        'Candid bright-daylight car-interior snapshot of a worn, sweat-stained baseball cap tossed carelessly onto the passenger seat as the door swings open — quiet real-life consequence of a man who finally stopped hiding.',
      diyRigTitle: 'Late-Night Bathroom Counter Home Hack',
      diyRigScene:
        'Raw bathroom-counter phone close-up of a glass rosemary-oil dropper, wooden bristle brush, and masking-tape bottle labels lined up like a desperate midnight experiment.',
      writingOnBodyTitle: 'Felt-Tip Circulation Zone Arrows',
      writingOnBodyScene:
        'Close-up natural-light photograph of black felt-tip marker arrows and numbered zones sketched directly along a temple and behind an ear mapping hidden micro-circulation pathways.',
      petsTitle: 'Thick-Coated Porch Dog Contrast',
      petsScene:
        'Unposed sunlit porch snapshot of a graying older golden retriever with an absurdly thick, glossy coat lounging calmly next to a worn wooden brush.',
      rawContactTitle: 'Serum Droplet on Textured Fingertips',
      rawContactScene:
        'Intimate handheld macro close-up of warm fingertips rubbing translucent botanical droplets against dry, textured skin in plain morning window light — zero studio glam.',
      beforeAfterTitle: 'Matching Overhead-Bulb Phone Snap',
      beforeAfterScene:
        'Side-by-side unedited handheld smartphone shots taken 90 days apart under the exact same plain bathroom overhead light showing honest crown coverage shift.',
      offerRevealTitle: 'Bathroom-Shelf Ritual Kit Without Clutter',
      offerRevealScene:
        `Candid morning bathroom-shelf snapshot showing the ${brandPrefix}daily kit standing cleanly beside a toothbrush while three half-empty gimmicky foam cans sit tossed in the under-sink bin.`,
    };
  }

  if (/\b(?:dog|puppy|canine|pet|cat)\b/.test(lower) && /\b(?:paw|yeast|itch|lick|allergy|ear|coat|skin|chew)\b/.test(lower)) {
    return {
      id: 'pet-paw',
      literalPainTitle: '11 PM Rug Paw-Chewing Snap',
      literalPainScene:
        'Raw dimly lit living-room phone snap of a dog curled on the rug obsessively licking and nibbling a red, rust-stained front paw late at night while the house is quiet.',
      montageTitle: 'Three Hidden Paw-Yeast Warnings',
      montageScene:
        'Unpolished 3-panel camera-roll grid: rust-colored fur between toes, raw pink interdigital webbing, and chewed nail beds photographed on ordinary kitchen tile.',
      metaphorTitle: 'Sour Mildew Sponge in Dark Sink Corner',
      metaphorScene:
        'Tactile close-up photograph of a damp, dark-spotted kitchen sponge forgotten in a warm sink corner — an instant physical metaphor for trapped moisture feeding relentless yeast colonies between warm folds.',
      whiteboardTitle: 'Moisture-Trap → Yeast Loop Whiteboard',
      whiteboardScene:
        'Slightly smudged clinic whiteboard with black and red dry-erase arrows diagramming the "Saliva Moisture Trap → pH Shift → Yeast Bloom → Relentless Licking" loop vs. sealing the dry barrier.',
      anatomyTitle: 'Interdigital Pad Barrier Cutaway',
      anatomyScene:
        'Clean veterinary textbook cross-section of a paw fold showing micro-moisture pockets, disrupted lipid barrier, and stubborn yeast colonies anchored deep below the surface fur.',
      vintageTitle: '1974 Muddy Farm-Dog Polaroid',
      vintageScene:
        'Faded 1970s 35mm farmyard snapshot of a muddy ranch dog trotting effortlessly across dry pasture grass — zero plastic cones, medicated wipes, or endless vet visits.',
      aftermathTitle: 'Unused Vet Cone Tossed in Hall Closet',
      aftermathScene:
        'Candid morning hallway phone snap of a scratched plastic vet e-collar cone tossed into the bottom of a closet while a calm dog sleeps stretched out in sunlit floorboards nearby.',
      diyRigTitle: 'Midnight Baking-Soda & Baby-Sock Hack',
      diyRigScene:
        'Raw kitchen-floor handheld snap of a stainless mixing bowl of vinegar-water, baking soda box, and a taped baby sock — the classic frustrated midnight home rig every dog owner recognizes.',
      writingOnBodyTitle: 'Grooming-Towel Pocket Zone Map',
      writingOnBodyScene:
        'Close-up natural-light photo of black felt-tip marker circles and arrows sketched onto a folded white grooming towel mapping the four hidden moisture pockets owners always miss.',
      petsTitle: 'Effortless Sunlit-Clover Sprint',
      petsScene:
        'Candid backyard snapshot of a dog sprawled belly-up on cool dry grass after sprinting across the yard, completely unbothered and relaxed in natural afternoon light.',
      rawContactTitle: 'Weathered Pads on Cool Stone Steps',
      rawContactScene:
        'Intimate macro handheld shot of calm, dry paw pads resting directly on rough gray garden stone steps in crisp morning daylight — tactile texture, zero irritation.',
      beforeAfterTitle: 'Matching Kitchen-Tile 21-Day Snap',
      beforeAfterScene:
        'Side-by-side unedited handheld phone snaps on the exact same kitchen floor 21 days apart — rusty stained webbing replaced by calm, clean fur.',
      offerRevealTitle: 'Mudroom Doorway Paw-Reset Kit',
      offerRevealScene:
        `Candid mudroom-bench snapshot of the ${brandPrefix}paw-care kit sitting next to a muddy leash while an unused vet cone and half-used ointment tubes sit piled in a discard basket.`,
    };
  }

  if (/\b(?:tax|audit|irs|freelanc|1099|deduction|bookkeep|account|cpa|write[- ]?off)\b/.test(lower)) {
    return {
      id: 'tax-audit',
      literalPainTitle: '11:30 PM Kitchen-Table Audit Notice',
      literalPainScene:
        'Unstaged late-night kitchen-table phone snap under a single harsh yellow bulb — a freelancer staring down an unopened official tax notice surrounded by crumpled thermal receipts and open bank statements.',
      montageTitle: 'Three Silent 1099 Red-Flag Clues',
      montageScene:
        'Unpolished 3-panel camera-roll grid: a certified-mail envelope edge, highlighter-marked commingled bank charges, and a bulging shoebox of faded paper receipts.',
      metaphorTitle: 'Hairline Foundation Crack Marked in Red Chalk',
      metaphorScene:
        'Tactile close-up photograph of a weathered concrete wall with one tiny red-chalked hairline crack spreading into a web — visceral metaphor for one sloppy write-off triggering an automated audit cascade.',
      whiteboardTitle: 'Red-Flag DIF Score Whiteboard',
      whiteboardScene:
        'Slightly smudged office whiteboard with black and red dry-erase flowcharts comparing "Commingled Solo Expenses (Audit Score Spike)" on the left vs. "Clean Audit-Proof Ledger Buckets" on the right.',
      anatomyTitle: 'Schedule C Red-Flag Layer Cutaway',
      anatomyScene:
        'Crisp forensic textbook-style cutaway peeling back a paper tax return into stacked layers exposing the exact automated ratio checks that flag solo earners.',
      vintageTitle: '1978 Small-Town Bookkeeper Ledger Print',
      vintageScene:
        'Genuine aged 1978 35mm documentary photograph of an old-school bookkeeper’s wooden desk with bound green cloth ledger books, brass lamp, and tidy fountain-pen columns.',
      aftermathTitle: '"No Change / Closed" File & Car Keys',
      aftermathScene:
        'Candid bright-daylight kitchen-counter snapshot of a single green "Closed / No Change" stamped folder resting beside a tossed-aside shredder bag and car keys headed out the door.',
      diyRigTitle: 'Sharpie-Labeled Shoebox & Binder-Clip Rig',
      diyRigScene:
        'Raw desk-level phone snap of mismatched binder clips, rubber-banded receipt stacks, and a Sharpie-scrawled cardboard shoebox taped together in a frantic pre-deadline scramble.',
      writingOnBodyTitle: 'Red-Marker Quarterly Dates on Wrist',
      writingOnBodyScene:
        'Close-up natural-light photo of three urgent quarterly tax deadline numbers scribbled in red felt-tip ink on the back of a freelancer’s hand beside a worn brass pen.',
      petsTitle: 'Asleep Beside the Closed Tax Binder',
      petsScene:
        'Candid sunlit home-office floor snapshot of a dog sound asleep on a warm rug right beside a shut, neatly tabbed tax binder — the exact calm April is supposed to feel like.',
      rawContactTitle: 'Fingertips on Heavy Cotton Notice Paper',
      rawContactScene:
        'Intimate macro handheld phone shot of dry fingertips gripping the thick textured edge of a folded official paper letter resting on a scarred wooden desk in harsh morning light.',
      beforeAfterTitle: 'Receipt Chaos vs. Single Quarterly Binder',
      beforeAfterScene:
        'Matching unpolished desk phone snapshots in plain indoor light: overflowing receipt pile and red sticky flags on the left vs. one clean, tabbed audit-ready binder on the right.',
      offerRevealTitle: 'Audit-Ready Freelancer Desk Kit',
      offerRevealScene:
        `Candid daylight desk snapshot showing the ${brandPrefix}audit-proof system neatly closed beside a stamped calendar while a battered receipt shoebox sits inside the recycling bin.`,
    };
  }

  if (/\b(?:sleep|insomnia|wake\s*up|2\s*am|3\s*am|cortisol|melatonin|restless|snor)\b/.test(lower)) {
    return {
      id: 'sleep',
      literalPainTitle: '2:14 AM Twisted Sheets & Glowing Clock',
      literalPainScene:
        'Raw dim-lit bedroom phone snap from doorway height at 2:14 AM — twisted sheets, a harsh glowing digital clock, and a hand rubbing tired temples on the edge of the mattress.',
      montageTitle: 'Three 2 AM Wake-Up Clues',
      montageScene:
        'Unpolished 3-panel camera-roll grid: a glaring 2:47 AM phone lock screen, three half-empty melatonin bottles on a cluttered nightstand, and dark under-eye shadows in harsh 6 AM bathroom light.',
      metaphorTitle: 'Rusted Wall Thermostat Jammed on High',
      metaphorScene:
        'Tactile close-up photograph of an old peeling wall thermostat with its red needle jammed permanently in the danger zone — physical metaphor for a nighttime cortisol switch stuck wide open.',
      whiteboardTitle: '2 AM Cortisol Spike Curve Whiteboard',
      whiteboardScene:
        'Slightly smudged dry-erase whiteboard sketch plotting a jagged red 2 AM adrenaline spike line vs. a smooth flat deep-recovery curve in black marker.',
      anatomyTitle: 'Brainstem Sleep-Switch Cutaway',
      anatomyScene:
        'Clean medical textbook cross-section illustrating blocked calming nerve receptors firing false wake-up alarms in the middle of the night.',
      vintageTitle: '1969 Heavy-Curtain Analog Bedroom Print',
      vintageScene:
        'Genuine faded 1969 35mm bedroom snapshot with heavy linen curtains, wind-up brass alarm clock, and zero glowing screens — anchoring what unbroken deep rest looked like.',
      aftermathTitle: 'Un-Snoozed 6:30 AM Alarm & Open Blinds',
      aftermathScene:
        'Candid bright-morning nightstand phone snap showing an untouched 6:30 AM alarm still un-snoozed beside a neatly folded sleep mask and crisp morning light through open blinds.',
      diyRigTitle: 'Taped-Over Router LEDs & Foil Window Hack',
      diyRigScene:
        'Raw bedroom handheld phone snap of black electrical tape stuck over blinking charger lights, foil over a curtain gap, and mismatched supplement jars lined up in a desperate sleep rig.',
      writingOnBodyTitle: 'Vagus Downshift Arrows on Inner Wrist',
      writingOnBodyScene:
        'Close-up natural-light photo of black felt-tip marker dots and arrows drawn along an inner wrist and collarbone mapping the hidden evening nervous-system downshift pathway.',
      petsTitle: 'Limp Deep-Sleep Cat on Sunlit Blanket',
      petsScene:
        'Unposed afternoon snapshot of a house cat sprawled completely limp in dead-to-the-world sleep on a folded quilt — the effortless shut-eye the reader envies.',
      rawContactTitle: 'Bare Feet on Cool Pre-Dawn Floorboards',
      rawContactScene:
        'Intimate handheld close-up of bare feet resting flat on cool worn wooden bedroom floorboards in quiet blue pre-dawn light.',
      beforeAfterTitle: 'Jagged Wake Graph vs. Solid Deep-Sleep Stretch',
      beforeAfterScene:
        'Matching unpolished phone snaps of nightly sleep-tracker readouts resting on a bedsheet — broken 2 AM wake bars replaced by one unbroken deep-blue stretch.',
      offerRevealTitle: 'Clean Nightstand Ritual Without Pill Clutter',
      offerRevealScene:
        `Candid nightstand snapshot showing the ${brandPrefix}evening ritual alone beside a glass of water while an armful of groggy melatonin bottles sits cleared into a drawer.`,
    };
  }

  if (/\b(?:knee|joint|back|arthritis|sciatica|neuropathy|shoulder|hip|neck|foot|heel|pain|stiff)\b/.test(lower)) {
    return {
      id: 'joint-pain',
      literalPainTitle: 'Halfway Up the Stairs Pause',
      literalPainScene:
        'Unstaged living-room phone snap of someone pausing halfway up wooden house stairs, one hand gripping the banister tight while the other braces a stiff, aching joint.',
      montageTitle: 'Three Everyday Stiffness Traps',
      montageScene:
        'Unpolished 3-panel camera-roll grid: stiff knuckles struggling with a pickle jar lid, a hand pressing the lower back beside the kitchen sink, and a swollen joint propped on a couch pillow.',
      metaphorTitle: 'Dry Corroded Steel Door Hinge',
      metaphorScene:
        'Tactile macro photograph of a dry, rust-choked iron door hinge packed with orange grit on a weathered wooden frame — unmistakable lateral metaphor for dried-out bone-on-bone friction.',
      whiteboardTitle: 'Cushion Collapse vs. Glide Whiteboard',
      whiteboardScene:
        'Slightly smudged clinic whiteboard with red and black dry-erase arrows contrasting "Dried Inflamed Grinding Gap" on the left vs. "Rehydrated Shock-Absorber Cushion" on the right.',
      anatomyTitle: 'Joint Capsule Nerve-Pinch Cutaway',
      anatomyScene:
        'Detailed medical textbook cutaway cross-section of a joint capsule showing thinned shock-absorbing fibers and inflammatory fluid pressing against surrounding pain receptors.',
      vintageTitle: '1972 Carpenter Climbing Orchard Ladder',
      vintageScene:
        'Genuine aged 1972 35mm documentary photo of a 68-year-old carpenter climbing a tall wooden orchard ladder effortlessly in worn leather boots — warm vintage film grain.',
      aftermathTitle: 'Dusty Velcro Brace Tossed in Closet',
      aftermathScene:
        'Candid hallway phone snap of a worn velcro brace and cold-pack sleeve tossed to the bottom of a closet while muddy trail shoes sit freshly used by the front door.',
      diyRigTitle: 'Ace Bandage & Frozen-Pea Kitchen Rig',
      diyRigScene:
        'Raw kitchen-table handheld snap of a stretched elastic bandage, bag of frozen peas, and taped copper sleeve laid out like a nightly patch-up routine.',
      writingOnBodyTitle: 'Felt-Tip Tension-Band Arrows on Skin',
      writingOnBodyScene:
        'Close-up realistic photograph of black felt-tip marker lines and directional pressure arrows drawn directly around a joint showing the hidden tension band causing every twinge.',
      petsTitle: 'Older Dog Leaping Over Garden Wall',
      petsScene:
        'Candid backyard snapshot of a graying older sheepdog bounding effortlessly over a low stone wall in bright afternoon daylight — disarming mobility contrast.',
      rawContactTitle: 'Weathered Hands on Cool Garden Stone',
      rawContactScene:
        'Intimate close-up handheld phone shot of bare weathered hands pressing directly onto cool textured stone steps in crisp morning light.',
      beforeAfterTitle: 'Stiff Step vs. Full Porch Crouch',
      beforeAfterScene:
        'Matching unpolished home phone snaps on the exact same porch steps 30 days apart — hesitant rail-gripping step replaced by an easy, unsupported crouch.',
      offerRevealTitle: 'Simple Daily Mobility Kit by the Door',
      offerRevealScene:
        `Candid entryway snapshot showing the ${brandPrefix}daily recovery kit beside laced walking shoes while old smelly menthol tubes sit tossed in a drawer.`,
    };
  }

  if (/\b(?:gut|bloat|digest|probiotic|stomach|acid\s*reflux|weight|metaboli|belly)\b/.test(lower)) {
    return {
      id: 'gut-metabolism',
      literalPainTitle: '8 PM Unbuttoned Waistband Mirror Snap',
      literalPainScene:
        'Raw candid bathroom-mirror phone snap at 8 PM showing hands unbuttoning a tight waistband after an ordinary home-cooked dinner under plain indoor light.',
      montageTitle: 'Three Afternoon Bloat Triggers',
      montageScene:
        'Unpolished 3-panel camera-roll grid: a half-eaten bland salad, a drawer jammed with chalky antacids, and stretched elastic waistband marks in harsh indoor light.',
      metaphorTitle: 'Kinked Clear Garden Hose Swelling Behind Pinch',
      metaphorScene:
        'Tactile outdoor close-up photograph of a clear garden hose tightly kinked in the middle, bulging taut behind the pinch while only a weak trickle escapes — physical metaphor for stalled gut transit.',
      whiteboardTitle: 'Stalled Transit → Fermentation Whiteboard',
      whiteboardScene:
        'Slightly smudged dry-erase whiteboard sketch plotting "Slow Enzyme Breakdown → Trapped Gas Pressure" in red arrows vs. "Clear Transit Flow" in black.',
      anatomyTitle: 'Intestinal Barrier Tight-Junction Cutaway',
      anatomyScene:
        'Clean medical textbook cross-section of the digestive lining exposing sluggish enzyme pockets and irritated tight junctions — crisp textbook style, zero CGI gloss.',
      vintageTitle: '1968 Stoneware Fermentation Crock Print',
      vintageScene:
        'Aged 1968 35mm family kitchen snapshot of a real stoneware crock of naturally fermented vegetables on a worn wood counter — showing the real-food cultures modern meals erased.',
      aftermathTitle: 'Emergency Stretchy Pants Pushed to Back of Closet',
      aftermathScene:
        'Candid closet-shelf phone snap showing the oversized "bloat-day" stretchy pants shoved to the dark back corner while favorite fitted jeans hang ready up front.',
      diyRigTitle: 'Late-Night Ginger, Lemon & Vinegar Counter Rig',
      diyRigScene:
        'Raw kitchen-counter handheld snap of grated ginger root, cut lemons, cloudy cider vinegar, and hand-labeled jars from desperate evening bloat experiments.',
      writingOnBodyTitle: 'Felt-Tip Digestive Turn Arrows',
      writingOnBodyScene:
        'Close-up natural-light photo of black marker arrows drawn cleanly on a fitted cotton tee mapping the exact lower-gut turn where afternoon pressure traps.',
      petsTitle: 'Calm After-Dinner Dog on Kitchen Rug',
      petsScene:
        'Candid kitchen-floor snapshot of a content dog curled peacefully right after finishing its bowl with zero restlessness.',
      rawContactTitle: 'Raw Botanicals Pinched Between Dry Fingertips',
      rawContactScene:
        'Intimate macro phone shot of raw botanical seeds and mineral flakes pinched between bare fingertips over a scarred butcher-block counter in plain window light.',
      beforeAfterTitle: 'Matching 7 PM Hallway-Mirror Snap',
      beforeAfterScene:
        'Side-by-side unedited hallway-mirror phone snaps taken at 7 PM after dinner under identical overhead light showing unmistakable evening flatness.',
      offerRevealTitle: 'One Clean Kitchen-Counter Ritual',
      offerRevealScene:
        `Candid kitchen-counter snapshot showing the ${brandPrefix}daily digestive kit beside a plain water glass while a pile of chalky antacid rolls sits tossed in the trash bin.`,
    };
  }

  if (/\b(?:skin|wrinkle|crepe|dark\s*spot|acne|rosacea|eczema|aging|collagen|serum|face)\b/.test(lower)) {
    return {
      id: 'skin',
      literalPainTitle: 'Harsh Vanity-Light Texture Check',
      literalPainScene:
        'Raw bathroom-mirror phone snap under unforgiving overhead vanity light pulling back hair to inspect stubborn dry crepe patches and redness.',
      montageTitle: 'Three Stripped-Barrier Clues',
      montageScene:
        'Unpolished 3-panel camera-roll grid: flaky dry cheek texture, stubborn fine creases in morning side-light, and a crowded bathroom shelf of half-used serums.',
      metaphorTitle: 'Sun-Cracked Dry Leather Beside Oiled Corner',
      metaphorScene:
        'Tactile macro photograph of a vintage weathered leather satchel showing parched micro-cracks on one side beside a supple, oiled section — unmistakable metaphor for moisture-barrier collapse.',
      whiteboardTitle: 'Cracked Lipid Wall Whiteboard',
      whiteboardScene:
        'Slightly smudged dry-erase whiteboard sketch illustrating "Broken Moisture Seal → Water Escaping" in red arrows vs. "Locked Lipid Barrier" in black.',
      anatomyTitle: 'Collagen Scaffolding Cross-Section',
      anatomyScene:
        'Detailed dermatology textbook cutaway showing thinned collagen support fibers and micro-fissures in the outer barrier layer — crisp medical print look.',
      vintageTitle: '1973 Sunlit Grandmother Portrait Print',
      vintageScene:
        'Genuine aged 1973 35mm sunlit portrait of a 65-year-old grandmother with resilient luminous skin and zero 12-step bathroom shelf clutter — warm authentic grain.',
      aftermathTitle: 'Discarded Serum Bin Under the Sink',
      aftermathScene:
        'Candid bathroom phone snap of a plastic bin crammed with discarded half-empty bottles shoved under the sink while one simple frosted bottle sits alone by the faucet.',
      diyRigTitle: 'Chilled Spoons & Taped Travel-Jar Counter Hack',
      diyRigScene:
        'Raw bathroom-counter phone close-up of chilled metal spoons, damp washcloths, and taped-label jars from frantic morning cover-up experiments.',
      writingOnBodyTitle: 'Cosmetic-Pencil Moisture-Loss Zone Map',
      writingOnBodyScene:
        'Close-up natural-light photo of delicate black pencil arrows and zones traced gently along a jawline mapping the exact spots where barrier moisture drains fastest.',
      petsTitle: 'Sleek Sunlit Window Cat Contrast',
      petsScene:
        'Candid morning window snapshot of a smooth, glossy cat lounging effortlessly in direct sunlight without a single rough patch.',
      rawContactTitle: 'Single Clear Droplet on Textured Skin',
      rawContactScene:
        'Intimate macro phone close-up of a single translucent serum droplet beading on real textured forearm skin in crisp overcast window light.',
      beforeAfterTitle: 'Matching Overcast Window-Light 28-Day Snap',
      beforeAfterScene:
        'Side-by-side unedited handheld phone close-ups 28 days apart in identical overcast bathroom-window light showing visibly calmer, smoother texture.',
      offerRevealTitle: 'Single-Step Sink-Edge Kit',
      offerRevealScene:
        `Candid bathroom-counter snapshot showing the ${brandPrefix}single-step bottle beside a clean linen towel while a tangled basket of abandoned 9-step jars sits packed away.`,
    };
  }

  if (/\b(?:b2b|saas|software|agency|agencies|email|deliverability|inbox|spam|outreach|cold\s+email|crm|pipeline|churn|revenue|mrr|arr|lead\s*gen|fintech|finance|financial|invest(?:ing|ment)?|crypto|sales|marketing|seo|automation|workflow|analytics|billing|payroll)\b/.test(lower)) {
    const cleanNiche = cleanInline(niche);
    return {
      id: 'b2b-digital',
      literalPainTitle: `11:30 PM Glowing Alert Queue for ${cleanNiche}`,
      literalPainScene:
        `Unstaged late-night desk phone snap under a single harsh desk lamp — printed campaign bounce logs, red highlighter circles, and sticky notes piling up around ${cleanNiche} with zero studio polish.`,
      montageTitle: `Three Silent "${cleanNiche}" Bleed Clues`,
      montageScene:
        `Unpolished 3-panel camera-roll grid isolating three painful ${cleanNiche} warning signs: red-marked printed delivery failure reports, tangled charger cords, and a crumpled legal pad of missed pipeline targets.`,
      metaphorTitle: 'Jammed Brass Mail Chute & Overloaded Power Strip',
      metaphorScene:
        `Tactile close-up photograph of a corroded brass mail-sorting chute stuffed tight with undelivered envelopes next to an overloaded power strip on scarred wood — stark physical metaphor for the hidden bottleneck behind ${cleanNiche}.`,
      whiteboardTitle: `Broken Routing vs. Clean Signal Whiteboard (${cleanNiche})`,
      whiteboardScene:
        `Slightly smudged wall-mounted conference-room whiteboard with hurried black and red dry-erase arrows contrasting the "Blocked Noise Trap" in ${cleanNiche} on the left against the "Clean Direct-Signal Path" on the right.`,
      anatomyTitle: `Hidden "${cleanNiche}" Filter-Gate Cutaway`,
      anatomyScene:
        `Crisp engineering textbook cross-section cutaway of a multi-stage signal valve exposing three silent filter gates quietly choking ${cleanNiche} output before it ever reaches the buyer — zero plastic CGI gloss.`,
      vintageTitle: '1978 Physical Mailroom Sorting Wall Print',
      vintageScene:
        `Genuine aged 1978 35mm documentary photograph with warm faded film grain showing an old-school physical mailroom wall of stamped brass cubbies and ledger slips — anchoring how clean direct communication worked before modern clutter.`,
      aftermathTitle: 'Cleared Friday Desk & Closed Notebook at 4:45 PM',
      aftermathScene:
        `Candid bright late-afternoon desk snapshot showing a single closed leather notebook, car keys ready to leave, and a printed "Target Hit" tally resting beside an empty red-ink discard tray.`,
      diyRigTitle: 'Color-Coded Sticky-Note & Binder-Clip Ops Rig',
      diyRigScene:
        `Raw desk-level phone close-up of mismatched binder clips, masking-tape monitor labels, and hand-scrawled routing checklists taped together in a frantic manual workaround for ${cleanNiche}.`,
      writingOnBodyTitle: `Red-Marker Routing Map on Kraft Desk Pad (${cleanNiche})`,
      writingOnBodyScene:
        `Close-up natural-light photograph of bold black and red felt-tip marker arrows sketched across a worn kraft desk pad mapping the exact hidden bottlenecks draining ${cleanNiche}.`,
      petsTitle: 'Calm Office Dog Asleep Beside Closed Deal Binder',
      petsScene:
        `Candid sunlit home-office floor snapshot of a dog stretched out sound asleep on a rug right next to a shut, tidy campaign binder — the calm predictability operators rarely feel.`,
      rawContactTitle: 'Red Felt-Tip Circling a Silent Metric Leak on Paper',
      rawContactScene:
        `Intimate macro handheld close-up of a weathered hand pressing a thick red marker onto a printed performance printout over a scarred oak desk in plain window light.`,
      beforeAfterTitle: 'Red-Inked Chaos Sheet vs. Clean Single-Page Scorecard',
      beforeAfterScene:
        `Matching unpolished desk phone snapshots in identical plain indoor light: a chaotic red-marked troubleshooting sheet on the left vs. one clean green-ticked weekly scorecard on the right.`,
      offerRevealTitle: `Clutter-Free "${cleanNiche}" Playbook Desk Reveal`,
      offerRevealScene:
        `Candid daylight desk snapshot showing the ${brandPrefix}${cleanNiche} system standing cleanly beside a single closed notebook while a stack of failed patchwork SOP binders sits pushed into the recycling bin.`,
    };
  }

  // Dynamic fallback for ANY arbitrary niche!
  const cleanNiche = cleanInline(niche);
  return {
    id: 'dynamic',
    literalPainTitle: `Candid Everyday "${cleanNiche}" Friction Moment`,
    literalPainScene:
      `Unstaged handheld smartphone snap in plain indoor light catching the exact frustrating moment someone hits the daily wall with ${cleanNiche} — authentic lived-in clutter, zero melodrama, zero studio staging.`,
    montageTitle: `Three Unmistakable "${cleanNiche}" Warning Clues`,
    montageScene:
      `Unpolished 3-panel camera-roll grid isolating three hyper-specific everyday signs of ${cleanNiche} photographed up close in ordinary household light.`,
    metaphorTitle: `Physical Broken-Mechanism Metaphor for ${cleanNiche}`,
    metaphorScene:
      `Tactile close-up photograph of a familiar everyday physical object visibly clogged, frayed, or jammed on a worn wooden workbench — a stark lateral metaphor for the hidden root cause behind ${cleanNiche} without repeating the literal subject.`,
    whiteboardTitle: `Why Common "${cleanNiche}" Fixes Fail Whiteboard`,
    whiteboardScene:
      `Slightly smudged wall-mounted office whiteboard with black and red dry-erase arrows contrasting the "Surface Band-Aid Trap" for ${cleanNiche} on the left against the "Root-Cause Mechanism" on the right.`,
    anatomyTitle: `Hidden "${cleanNiche}" Failure-Point Cutaway`,
    anatomyScene:
      `Crisp textbook-style technical cross-section peeling back the outer layer of ${cleanNiche} to expose the invisible bottleneck everyone overlooks — clean editorial illustration, zero plastic CGI gloss.`,
    vintageTitle: `1970s Archive Frame — Before Modern "${cleanNiche}" Shortcuts`,
    vintageScene:
      `Genuine aged 1974 35mm documentary photograph with faded warm film grain showing how an older craftsperson or household handled ${cleanNiche} effortlessly before modern shortcuts broke the system.`,
    aftermathTitle: `Abandoned Old Crutch — Real-Life Aftermath of Solving ${cleanNiche}`,
    aftermathScene:
      `Candid bright-daylight everyday snapshot of the worn-out workarounds and half-used band-aid fixes for ${cleanNiche} tossed carelessly into a discard box while life moves on unobstructed.`,
    diyRigTitle: `Kitchen-Table DIY Patch-Up Rig for ${cleanNiche}`,
    diyRigScene:
      `Raw handheld phone close-up of a makeshift household contraption (masking tape, marker labels, improvised everyday tools) showing the low-tech home hack people try when fighting ${cleanNiche}.`,
    writingOnBodyTitle: `Felt-Tip Pressure-Point Arrows for ${cleanNiche}`,
    writingOnBodyScene:
      `Close-up natural-light photograph of hand-drawn black felt-tip marker lines and numbered arrows mapping the invisible trigger zones driving ${cleanNiche}.`,
    petsTitle: `Effortless Animal Contrast Against ${cleanNiche} Stress`,
    petsScene:
      `Candid unposed natural-light snapshot of a completely relaxed pet enjoying the exact effortless ease that ${cleanNiche} readers are fighting to get back.`,
    rawContactTitle: `Tactile Hands-On Surface Contact for ${cleanNiche}`,
    rawContactScene:
      `Intimate macro handheld phone close-up of weathered hands making direct tactile contact with the real raw material or trigger surface behind ${cleanNiche} in crisp available daylight.`,
    beforeAfterTitle: `Honest Matching-Light Before/After for ${cleanNiche}`,
    beforeAfterScene:
      `Side-by-side unpolished handheld smartphone snapshots taken in identical plain room lighting showing the unmistakable before-and-after shift in ${cleanNiche}.`,
    offerRevealTitle: `Clutter-Free "${cleanNiche}" Kit Reveal`,
    offerRevealScene:
      `Candid everyday tabletop snapshot showing the ${brandPrefix}${cleanNiche} solution standing cleanly on its own while the messy pile of failed stopgap fixes sits pushed aside.`,
  };
}

export type CliImageIdeasOptions = {
  niche?: string;
  brand?: string;
  section?: string;
  copy?: string;
  adHook?: string;
  avoid?: string[];
  count?: number;
  seed?: number;
  allSections?: boolean;
};

export type CliImageIdeaConcept = {
  index: number;
  section: ImageIdeaSectionRole;
  sectionLabel: string;
  title: string;
  shape: LanderVisualShapeId;
  shapeLabel: string;
  lateralAngle: LateralAngleTag;
  literalSubject: boolean;
  reptileTriggers: ReptileTriggerName[];
  concept: string;
  whyItStopsScroll: string;
  adBridge?: string;
  redrawNote: string;
};

export type CliImageIdeasResult = {
  mode: 'single-section' | 'all-sections';
  niche: string;
  brand?: string;
  section?: ImageIdeaSectionRole;
  sections: ImageIdeaSectionRole[];
  copy?: string;
  adHook?: string;
  avoid: LanderVisualShapeId[];
  seed: number;
  ideas: CliImageIdeaConcept[];
  diversitySummary: {
    uniqueShapes: number;
    totalIdeas: number;
    literalSubjectCount: number;
    ultraRealCount: number;
    hasBoringStock: boolean;
  };
  nextFreshHint: string;
};

const VALID_SHAPE_BY_LOWER = new Map<string, LanderVisualShapeId>(
  LANDER_VISUAL_SHAPE_IDS.map(id => [id.toLowerCase(), id]),
);

const VALID_SECTION_BY_LOWER = new Map<string, ImageIdeaSectionRole>(
  IMAGE_IDEA_SECTIONS.map(role => [role.toLowerCase(), role]),
);

export function normalizeImageIdeaSection(raw: string | undefined): ImageIdeaSectionRole {
  if (raw === undefined || !raw.trim()) return 'hero';
  const normalized = raw.trim().toLowerCase();
  const exact = VALID_SECTION_BY_LOWER.get(normalized);
  if (exact) return exact;
  throw new Error(`--section must be one of: ${IMAGE_IDEA_SECTIONS.join(', ')}.`);
}

export function normalizeAvoidShapes(avoid: readonly string[] | undefined): LanderVisualShapeId[] {
  if (!avoid || !avoid.length) return [];
  const out: LanderVisualShapeId[] = [];
  for (const rawItem of avoid) {
    for (const piece of rawItem.split(',')) {
      const cleaned = piece.trim().toLowerCase().replace(/[\s_]+/g, '-');
      if (!cleaned) continue;
      const exact = VALID_SHAPE_BY_LOWER.get(cleaned);
      if (!exact) {
        throw new Error(
          `Unknown visual shape "${piece.trim()}" in --avoid. Valid shapes: ${LANDER_VISUAL_SHAPE_IDS.join(', ')}.`,
        );
      }
      if (!out.includes(exact)) out.push(exact);
    }
  }
  return out;
}

function deriveNicheFromCopy(copy: string): string {
  const cleaned = cleanInline(copy).replace(/["'“”]/g, '');
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length <= 7) return cleaned;
  return words.slice(0, 7).join(' ');
}

function isLiteralSubjectShape(shape: LanderVisualShapeId): boolean {
  return shape === 'suffering-in-place' || shape === 'body-part-montage';
}

function lateralAngleFor(shape: LanderVisualShapeId, section: ImageIdeaSectionRole): LateralAngleTag {
  if (section === 'proof' && shape === 'pattern-interrupt') {
    return 'Aftermath object';
  }
  if (section === 'offer' && shape === 'pattern-interrupt') {
    return 'Clean kit reveal';
  }
  switch (shape) {
    case 'suffering-in-place':
    case 'body-part-montage':
      return 'Literal pain';
    case 'uncanny-object':
      return 'Lateral metaphor';
    case 'whiteboard-sketch':
      return 'Mechanism whiteboard';
    case 'anatomy-diagram':
      return 'Technical cutaway';
    case 'vintage-photo':
      return 'Vintage archive';
    case 'diy-rig':
      return 'Home-hack rig';
    case 'pattern-interrupt':
    case 'pets':
      return 'Pattern interrupt';
    case 'raw-contact':
    case 'writing-on-body':
      return 'Tactile close-up';
    case 'phone-before-after':
      return 'Raw proof contrast';
  }
}

function triggersFor(
  shape: LanderVisualShapeId,
  section: ImageIdeaSectionRole,
  allowUltraReal: boolean,
): ReptileTriggerName[] {
  let raw: ReptileTriggerName[];
  if (section === 'proof' && shape === 'pattern-interrupt') {
    raw = ['Victory Lap', 'Inside Joke'];
  } else if (section === 'proof' && shape === 'raw-contact') {
    raw = ['Victory Lap', 'Voyeur'];
  } else if (section === 'offer' && shape === 'pattern-interrupt') {
    raw = ['Victory Lap', 'Bizarre'];
  } else if (shape === 'suffering-in-place') {
    raw = allowUltraReal ? ['Suffering', 'Ultra Real', 'Voyeur'] : ['Suffering', 'Voyeur'];
  } else if (shape === 'body-part-montage') {
    raw = allowUltraReal ? ['Suffering', 'Ultra Real'] : ['Suffering', 'Gory'];
  } else if (shape === 'phone-before-after') {
    raw = allowUltraReal ? ['Victory Lap', 'Ultra Real'] : ['Victory Lap', 'Voyeur'];
  } else if (shape === 'diy-rig') {
    raw = allowUltraReal ? ['Bizarre', 'Inside Joke', 'Ultra Real'] : ['Bizarre', 'Inside Joke'];
  } else if (shape === 'raw-contact') {
    raw = allowUltraReal ? ['Voyeur', 'Ultra Real'] : ['Voyeur', 'Uncanny Object'];
  } else {
    raw = [...(SHAPE_BY_ID.get(shape)?.defaultTriggers ?? ['Bizarre'])];
  }

  // Enforce strict Exodus Ultra Real exclusion rule on non-Ultra-Real shapes.
  const filtered = raw.filter(t => !(t === 'Ultra Real' && (NON_ULTRA_REAL_SHAPES.has(shape) || !allowUltraReal)));
  return filtered.length ? filtered : ['Bizarre'];
}

function pickSceneForShape(
  pack: NicheScenePack,
  shape: LanderVisualShapeId,
  section: ImageIdeaSectionRole,
): { title: string; scene: string; why: string } {
  if (section === 'proof' && shape === 'pattern-interrupt') {
    return {
      title: pack.aftermathTitle,
      scene: pack.aftermathScene,
      why: 'Proves the transformation through a candid real-life consequence object instead of repeating the symptom shot or a fake studio grin.',
    };
  }
  if (section === 'offer' && shape === 'pattern-interrupt') {
    return {
      title: pack.offerRevealTitle,
      scene: pack.offerRevealScene,
      why: 'Frames the offer in an honest lived-in setting with contrast against old failed workarounds — zero sterile catalog gloss.',
    };
  }
  switch (shape) {
    case 'suffering-in-place':
      return {
        title: pack.literalPainTitle,
        scene: pack.literalPainScene,
        why: 'Uses raw camera-roll intimacy so the reader feels caught mid-moment and instantly recognized.',
      };
    case 'body-part-montage':
      return {
        title: pack.montageTitle,
        scene: pack.montageScene,
        why: 'Stacks three hyper-specific daily symptoms in one unpolished grid for instant "that is literally me" recognition.',
      };
    case 'uncanny-object':
      return {
        title: pack.metaphorTitle,
        scene: pack.metaphorScene,
        why: 'Creates an immediate curiosity gap using a visceral physical metaphor — stops the thumb without repeating literal niche clichés.',
      };
    case 'whiteboard-sketch':
      return {
        title: pack.whiteboardTitle,
        scene: pack.whiteboardScene,
        why: 'Makes an invisible root-cause mechanism feel undeniable in 1 second with authentic hand-drawn contrast.',
      };
    case 'anatomy-diagram':
      return {
        title: pack.anatomyTitle,
        scene: pack.anatomyScene,
        why: 'Triggers clinical curiosity by peeling back the hidden biological/structural layer driving the problem.',
      };
    case 'vintage-photo':
      return {
        title: pack.vintageTitle,
        scene: pack.vintageScene,
        why: 'Breaks modern feed fatigue with warm 1970s 35mm nostalgia that anchors a "what changed" origin story.',
      };
    case 'diy-rig':
      return {
        title: pack.diyRigTitle,
        scene: pack.diyRigScene,
        why: 'Weird, tactile household ingenuity triggers instant inside-joke recognition and forces a double-take.',
      };
    case 'writing-on-body':
      return {
        title: pack.writingOnBodyTitle,
        scene: pack.writingOnBodyScene,
        why: 'Turns an invisible internal mechanism into bold physical marker arrows right on real textured skin.',
      };
    case 'pets':
      return {
        title: pack.petsTitle,
        scene: pack.petsScene,
        why: 'Disarms ad blindness with an unposed animal effortlessly doing the exact thing the reader struggles with.',
      };
    case 'raw-contact':
      return {
        title: pack.rawContactTitle,
        scene: pack.rawContactScene,
        why: 'Intimate tactile macro texture pulls viewers closer and feels 100% real rather than commercial stock.',
      };
    case 'pattern-interrupt':
      return {
        title: pack.aftermathTitle,
        scene: pack.aftermathScene,
        why: 'Shatters category expectations with an unposed real-world payoff scene instead of generic smiling stock.',
      };
    case 'phone-before-after':
      return {
        title: pack.beforeAfterTitle,
        scene: pack.beforeAfterScene,
        why: 'Matching honest indoor lighting makes the contrast believable where retouched before/afters fail.',
      };
  }
}

function truncateNote(text: string, maxLen = 470): string {
  const clean = cleanInline(text).replace(/"/g, "'");
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(' ');
  const safe = lastSpace > maxLen * 0.65 ? cut.slice(0, lastSpace) : cut;
  return `${safe.replace(/[,;:\-—\s]+$/, '')}…`;
}

function buildRedrawNote(params: {
  shape: LanderVisualShape;
  lateralAngle: LateralAngleTag;
  scene: string;
  section: ImageIdeaSectionRole;
  copy?: string;
  adHook?: string;
  isHeroBridge: boolean;
}): string {
  const parts: string[] = [];
  if (params.adHook && params.isHeroBridge) {
    parts.push(`Bridge ad hook '${cleanInline(params.adHook).slice(0, 80)}' visually.`);
  } else if (params.adHook) {
    parts.push(`Pay off ad hook '${cleanInline(params.adHook).slice(0, 65)}'.`);
  }
  parts.push(`${params.shape.label} (${params.lateralAngle}): ${params.scene}`);
  if (params.copy) {
    parts.push(`Align with copy: '${cleanInline(params.copy).slice(0, 70)}'.`);
  }
  parts.push(`Style: ${params.shape.mediumTreatment}. Zero stock smiles, mugs, or text overlays.`);
  return truncateNote(parts.join(' '), 470);
}

function rotateArray<T>(items: readonly T[], offset: number): T[] {
  if (!items.length) return [];
  const shift = ((offset % items.length) + items.length) % items.length;
  if (shift === 0) return [...items];
  return [...items.slice(shift), ...items.slice(0, shift)];
}

function buildConcept(params: {
  index: number;
  section: ImageIdeaSectionRole;
  shapeId: LanderVisualShapeId;
  pack: NicheScenePack;
  copy?: string;
  adHook?: string;
  allowUltraReal: boolean;
}): CliImageIdeaConcept {
  const shape = SHAPE_BY_ID.get(params.shapeId)!;
  const lateralAngle = lateralAngleFor(params.shapeId, params.section);
  const literalSubject = isLiteralSubjectShape(params.shapeId);
  const triggers = triggersFor(params.shapeId, params.section, params.allowUltraReal);
  const picked = pickSceneForShape(params.pack, params.shapeId, params.section);

  const isHeroBridge = params.section === 'hero';
  let conceptText = picked.scene;
  let adBridge: string | undefined;

  if (params.adHook) {
    const hookText = cleanInline(params.adHook);
    if (isHeroBridge) {
      adBridge = `Hero visual bridge: directly continues the ad hook "${hookText}" with the same visual scent and tension in the first 0.5 seconds (zero cold topic reset).`;
      conceptText = `Continues ad hook "${hookText}" right into the frame — ${picked.scene.charAt(0).toLowerCase()}${picked.scene.slice(1)}`;
    } else {
      adBridge = `Ad continuity payoff: resolves the tension opened by "${hookText}" inside the ${params.section} section.`;
    }
  }

  if (params.copy) {
    const copySnippet = cleanInline(params.copy).slice(0, 110);
    conceptText = `${conceptText} Anchored directly to section copy: "${copySnippet}".`;
  }

  const redrawNote = buildRedrawNote({
    shape,
    lateralAngle,
    scene: picked.scene,
    section: params.section,
    copy: params.copy,
    adHook: params.adHook,
    isHeroBridge,
  });

  return {
    index: params.index,
    section: params.section,
    sectionLabel: SECTION_LABELS[params.section],
    title: picked.title,
    shape: params.shapeId,
    shapeLabel: shape.label,
    lateralAngle,
    literalSubject,
    reptileTriggers: triggers,
    concept: conceptText,
    whyItStopsScroll: picked.why,
    ...(adBridge ? { adBridge } : {}),
    redrawNote,
  };
}

function buildNextFreshHint(params: {
  niche: string;
  brand?: string;
  section?: ImageIdeaSectionRole;
  allSections: boolean;
  adHook?: string;
  usedShapes: LanderVisualShapeId[];
  seed: number;
}): string {
  const tokens = ['exodus landers image-ideas', `--niche "${params.niche.replace(/"/g, '\\"')}"`];
  if (params.brand) tokens.push(`--brand "${params.brand.replace(/"/g, '\\"')}"`);
  if (params.allSections) {
    tokens.push('--all-sections');
  } else if (params.section) {
    tokens.push(`--section ${params.section}`);
  }
  if (params.adHook) tokens.push(`--ad-hook "${params.adHook.replace(/"/g, '\\"')}"`);
  if (params.usedShapes.length) {
    const avoidSlice = params.usedShapes.slice(0, 5);
    tokens.push(`--avoid ${avoidSlice.join(',')}`);
  }
  tokens.push(`--seed ${params.seed + 1}`);
  return tokens.join(' ');
}

const NON_BODY_NICHE_RE =
  /\b(?:b2b|saas|software|agency|agencies|email|deliverability|inbox|spam|outreach|cold\s+email|finance|financial|fintech|invest(?:ing|ment)?|crypto|trading|stock\s+market|tax|taxes|audit|irs|freelanc(?:er|ing)?|1099|bookkeep(?:ing|er)?|account(?:ing|ant)|cpa|crm|pipeline|churn|revenue|mrr|arr|lead\s*gen|leads|sales|marketing|seo|ppc|ads|advertis(?:ing|er)|copywriting|funnel|workflow|automation|ops|operations|analytics|dashboard|invoice|billing|payroll|legal|attorney|lawyer|real\s+estate|mortgage|credit|loan|insurance|recruiting|hiring|hr|startup|founder|enterprise|cloud|api|cybersecurity|devtools|ecommerce|shopify|dropship)\b/i;

const PHYSICAL_BODY_NICHE_RE =
  /\b(?:hair|scalp|bald|balding|thinning|follicle|skin|wrinkle|acne|rosacea|eczema|face|joint|knee|back|spine|neck|shoulder|hip|foot|heel|pain|arthritis|sciatica|neuropathy|muscle|nerve|gut|bloat|digest|stomach|belly|weight|fat|sleep|insomnia|cortisol|teeth|tooth|gum|eye|ear|tinnitus|nail|posture|workout|fitness|body|health|wellness|medical|supplement|vitamin|collagen|serum|massage|chiro|physio|stretch)\b/i;

export function isNonBodyDigitalNiche(niche: string, copy?: string): boolean {
  const combined = `${niche} ${copy ?? ''}`;
  return NON_BODY_NICHE_RE.test(combined) && !PHYSICAL_BODY_NICHE_RE.test(combined);
}

export function generateCliImageIdeas(options: CliImageIdeasOptions): CliImageIdeasResult {
  const rawNiche = options.niche?.trim() ?? '';
  const rawCopy = options.copy?.trim() ?? '';
  if (!rawNiche && !rawCopy) {
    throw new Error(
      'Provide --niche "<your topic>" or --copy "<section headline/copy>". Example: exodus landers image-ideas --niche "men\'s hair regrowth" --all-sections',
    );
  }

  const niche = rawNiche || deriveNicheFromCopy(rawCopy);
  const brand = options.brand?.trim() || undefined;
  const copy = rawCopy || undefined;
  const adHook = options.adHook?.trim() || undefined;
  const allSections = options.allSections === true;
  const section = allSections ? undefined : normalizeImageIdeaSection(options.section);
  const avoid = normalizeAvoidShapes(options.avoid);
  const excludeWritingOnBody = isNonBodyDigitalNiche(niche, copy);
  const avoidSet = new Set<LanderVisualShapeId>(avoid);
  if (excludeWritingOnBody) {
    avoidSet.add('writing-on-body');
  }

  const seedRaw = options.seed ?? 0;
  if (!Number.isSafeInteger(seedRaw) || seedRaw < 0) {
    throw new Error('--seed must be a whole number (0 or higher).');
  }
  const seed = seedRaw;

  const countRaw = options.count ?? 3;
  if (!Number.isSafeInteger(countRaw) || countRaw < 1 || countRaw > 12) {
    throw new Error('--count must be a whole number from 1 to 12.');
  }

  const availableShapes = LANDER_VISUAL_SHAPE_IDS.filter(id => !avoidSet.has(id));
  const minNeeded = allSections ? ALL_SECTIONS_PLAN_ORDER.length : 1;
  if (availableShapes.length < minNeeded) {
    throw new Error(
      `Too many shapes excluded via --avoid (${avoid.length} skipped, only ${availableShapes.length} left; need at least ${minNeeded}). Drop a few shapes from --avoid or change --seed.`,
    );
  }

  const pack = buildNicheScenePack(niche, brand);
  const ideas: CliImageIdeaConcept[] = [];

  if (allSections) {
    const usedShapes = new Set<LanderVisualShapeId>();
    let literalCount = 0;
    let ultraRealCount = 0;
    const maxLiteral = 1;
    const maxUltraReal = 1; // <=35% of 5 slots = 1 slot max!

    // Pick each of the 5 core lander sections in order: hero, problem, mechanism, story, proof.
    // On seed=0 this yields the flagship lateral arc:
    // hero(uncanny-object) -> problem(suffering-in-place, ONLY literal + Ultra Real slot)
    // -> mechanism(whiteboard-sketch) -> story(vintage-photo) -> proof(pattern-interrupt aftermath object).
    // Higher seeds rotate each section's preference order while preserving all diversity invariants!
    for (let i = 0; i < ALL_SECTIONS_PLAN_ORDER.length; i++) {
      const role = ALL_SECTIONS_PLAN_ORDER[i]!;
      const basePrefs = SECTION_SHAPE_PREFERENCES[role].filter(id => !avoidSet.has(id));
      const rotated = seed === 0 ? basePrefs : rotateArray(basePrefs, seed + i);

      // On seed=0 keep literal pain on `problem` (never hero), so hero opens with a lateral hook.
      const allowLiteralHere = literalCount < maxLiteral && (seed > 0 || role !== 'hero');
      const allowUltraRealHere = ultraRealCount < maxUltraReal && (seed > 0 || role === 'problem');

      const chosenShape =
        rotated.find(id => !usedShapes.has(id) && (allowLiteralHere || !isLiteralSubjectShape(id))) ??
        rotated.find(id => !usedShapes.has(id)) ??
        availableShapes.find(id => !usedShapes.has(id))!;

      const concept = buildConcept({
        index: i + 1,
        section: role,
        shapeId: chosenShape,
        pack,
        copy,
        adHook,
        allowUltraReal: allowUltraRealHere,
      });

      usedShapes.add(chosenShape);
      if (concept.literalSubject) literalCount++;
      if (concept.reptileTriggers.includes('Ultra Real')) ultraRealCount++;
      ideas.push(concept);
    }
  } else {
    const targetSection = section!;
    const targetCount = Math.min(countRaw, availableShapes.length);
    const maxUltraReal = Math.max(1, Math.floor(targetCount * 0.35));
    const maxLiteral = 1;

    const basePrefs = SECTION_SHAPE_PREFERENCES[targetSection].filter(id => !avoidSet.has(id));
    const rotated = rotateArray(basePrefs, seed * targetCount);

    const usedShapes = new Set<LanderVisualShapeId>();
    let literalCount = 0;
    let ultraRealCount = 0;

    for (let i = 0; i < targetCount; i++) {
      const allowLiteral = literalCount < maxLiteral;
      const allowUltraReal = ultraRealCount < maxUltraReal;

      const chosenShape =
        rotated.find(id => !usedShapes.has(id) && (allowLiteral || !isLiteralSubjectShape(id))) ??
        rotated.find(id => !usedShapes.has(id)) ??
        availableShapes.find(id => !usedShapes.has(id))!;

      const concept = buildConcept({
        index: i + 1,
        section: targetSection,
        shapeId: chosenShape,
        pack,
        copy,
        adHook,
        allowUltraReal,
      });

      usedShapes.add(chosenShape);
      if (concept.literalSubject) literalCount++;
      if (concept.reptileTriggers.includes('Ultra Real')) ultraRealCount++;
      ideas.push(concept);
    }
  }

  const uniqueShapes = new Set(ideas.map(idea => idea.shape)).size;
  const literalSubjectCount = ideas.filter(idea => idea.literalSubject).length;
  const ultraRealCount = ideas.filter(idea => idea.reptileTriggers.includes('Ultra Real')).length;
  const hasBoringStock = ideas.some(idea => isBoringLifestyleConcept(`${idea.concept} ${idea.redrawNote}`));

  const sections = allSections ? [...ALL_SECTIONS_PLAN_ORDER] : [section!];
  const nextFreshHint = buildNextFreshHint({
    niche,
    brand,
    section,
    allSections,
    adHook,
    usedShapes: ideas.map(idea => idea.shape),
    seed,
  });

  return {
    mode: allSections ? 'all-sections' : 'single-section',
    niche,
    ...(brand ? { brand } : {}),
    ...(section ? { section } : {}),
    sections,
    ...(copy ? { copy } : {}),
    ...(adHook ? { adHook } : {}),
    avoid,
    seed,
    ideas,
    diversitySummary: {
      uniqueShapes,
      totalIdeas: ideas.length,
      literalSubjectCount,
      ultraRealCount,
      hasBoringStock,
    },
    nextFreshHint,
  };
}

export function formatCliImageIdeas(result: CliImageIdeasResult): string {
  const lines: string[] = [];
  const brandTag = result.brand ? ` · Brand: ${result.brand}` : '';
  if (result.mode === 'all-sections') {
    lines.push(`Section-Smart 5-Section Visual Plan — "${result.niche}"${brandTag}`);
    lines.push(
      `Lateral diversity: ${result.diversitySummary.uniqueShapes}/${result.diversitySummary.totalIdeas} unique shapes · ${result.diversitySummary.literalSubjectCount} literal subject image · ${result.diversitySummary.ultraRealCount} Ultra Real image · 0 generic stock`,
    );
  } else {
    const label = SECTION_LABELS[result.section ?? 'hero'];
    lines.push(`Section-Smart Image Ideas (${label}) — "${result.niche}"${brandTag}`);
    lines.push(
      `Batch: ${result.ideas.length} distinct shapes (seed ${result.seed}${result.avoid.length ? ` · avoiding ${result.avoid.join(', ')}` : ''}) · 0 generic stock`,
    );
  }

  if (result.adHook) {
    lines.push(`Ad in Front hook: "${result.adHook}"`);
  }
  if (result.copy) {
    lines.push(`Section copy cue: "${result.copy}"`);
  }

  for (const idea of result.ideas) {
    lines.push('');
    const headerPrefix =
      result.mode === 'all-sections'
        ? `${idea.index}. [${idea.section.toUpperCase()}] ${idea.title}`
        : `${idea.index}. ${idea.title}`;
    lines.push(headerPrefix);
    lines.push(
      `   Angle: ${idea.lateralAngle} · Shape: ${idea.shapeLabel} (${idea.shape}) · Triggers: [${idea.reptileTriggers.join(' · ')}]`,
    );
    lines.push(`   Scene: ${idea.concept}`);
    lines.push(`   Why it stops the scroll: ${idea.whyItStopsScroll}`);
    if (idea.adBridge) {
      lines.push(`   Ad bridge: ${idea.adBridge}`);
    }
    lines.push(`   Ready --note: "${idea.redrawNote}"`);
  }

  lines.push('');
  lines.push(`Want fresh angles? Run:`);
  lines.push(`  ${result.nextFreshHint}`);
  return lines.join('\n');
}

const IMAGE_IDEA_FLAGS = [
  'niche',
  'brand',
  'section',
  'all-sections',
  'copy',
  'ad-hook',
  'avoid',
  'count',
  'seed',
  'json',
];

export const imageIdeasSwitches: Record<string, string[]> = {
  'image-ideas': IMAGE_IDEA_FLAGS,
  concepts: IMAGE_IDEA_FLAGS,
  ideas: IMAGE_IDEA_FLAGS,
};

export const imageIdeasHelp = `  exodus landers image-ideas --niche TEXT [--brand NAME] [--section hero|problem|story|mechanism|proof|offer|listicle]
      [--all-sections] [--copy TEXT] [--ad-hook TEXT] [--avoid SHAPE1,SHAPE2] [--count N] [--seed N] [--json]
      Aliases: concepts, ideas. Offline Section-Smart Clickbait Concept Pitcher (0 API cost, 0 generic stock).`;

export const imageIdeasSubcommandHelp = [
  'Usage:',
  '  exodus landers image-ideas --niche TEXT [options]',
  '  exodus landers concepts --niche TEXT [options]',
  '  exodus landers ideas --niche TEXT [options]',
  '',
  'Brainstorm scroll-stopping, non-repetitive landing-page image concepts using Exodus 13 Reptile Triggers,',
  '12 Direct-Response Visual Shapes, and Section-Smart Lateral Variety (runs 100% offline, $0 cost).',
  '',
  'Options:',
  '  --niche TEXT          Topic or offer niche (required unless --copy is given)',
  '  --brand NAME          Optional brand name for kit/offer alignment',
  `  --section ROLE        Section role: ${IMAGE_IDEA_SECTIONS.join('|')} (default: hero)`,
  '  --all-sections        Plan a cohesive 5-section lander (hero, problem, mechanism, story, proof) with guaranteed lateral variety',
  '  --copy TEXT           Optional section headline or copy snippet to align visuals with',
  '  --ad-hook TEXT        Optional Ad in Front hook so the Hero concept visually bridges your ad',
  '  --avoid SHAPES        Comma-separated visual shape IDs to skip when asking for fresh ideas',
  '  --count N             Number of concepts in single-section mode (1-12, default: 3)',
  '  --seed N              Whole number (0+) to rotate to a fresh batch of ideas',
  '  --json                Output machine-readable JSON',
  '',
  `Visual shape IDs (for --avoid): ${LANDER_VISUAL_SHAPE_IDS.join(', ')}`,
  '',
  'Examples:',
  '  exodus landers image-ideas --niche "men\'s hair regrowth" --all-sections',
  '  exodus landers image-ideas --niche "dog paw yeast" --section mechanism --count 3',
  '  exodus landers image-ideas --niche "freelancer tax audit" --section proof --ad-hook "One 1099 line triggers 74% of audits" --json',
  '  exodus landers ideas --niche "knee pain" --section hero --avoid uncanny-object,pattern-interrupt --seed 1',
  '',
  'exodus landers --help shows everything.',
].join('\n');

type Flags = Record<string, string | boolean>;

function readOptionalString(flags: Flags, key: string): string | undefined {
  const val = flags[key];
  if (val === undefined) return undefined;
  if (typeof val !== 'string' || !val.trim()) {
    throw new Error(`--${key} needs a non-empty value.`);
  }
  return val.trim();
}

function readOptionalInt(flags: Flags, key: string, min: number, max: number): number | undefined {
  const raw = readOptionalString(flags, key);
  if (raw === undefined) return undefined;
  if (!/^\d+$/.test(raw)) {
    throw new Error(`--${key} must be a whole number from ${min} to ${max}.`);
  }
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    throw new Error(`--${key} must be a whole number from ${min} to ${max}.`);
  }
  return n;
}

export function imageIdeasCommand(flags: Flags): string {
  const allSections = flags['all-sections'] === true;
  if (flags['all-sections'] !== undefined && typeof flags['all-sections'] !== 'boolean') {
    throw new Error('--all-sections does not take a value.');
  }
  const niche = readOptionalString(flags, 'niche');
  const brand = readOptionalString(flags, 'brand');
  const section = readOptionalString(flags, 'section');
  const copy = readOptionalString(flags, 'copy');
  const adHook = readOptionalString(flags, 'ad-hook');
  const avoidRaw = readOptionalString(flags, 'avoid');
  const count = readOptionalInt(flags, 'count', 1, 12);
  const seed = readOptionalInt(flags, 'seed', 0, 10_000);

  const result = generateCliImageIdeas({
    niche,
    brand,
    section,
    copy,
    adHook,
    avoid: avoidRaw ? [avoidRaw] : undefined,
    count,
    seed,
    allSections,
  });

  if (flags.json === true) {
    return JSON.stringify(result, null, 2);
  }
  return formatCliImageIdeas(result);
}
