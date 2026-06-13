const GLYPH_SETS: string[][] = [
  // Set 0: Elder Futhark runes
  [
    'ᚠ','ᚢ','ᚦ','ᚨ','ᚱ','ᚲ','ᚷ','ᚹ','ᚺ','ᚾ','ᛁ','ᛃ',
    'ᛇ','ᛈ','ᛉ','ᛊ','ᛏ','ᛒ','ᛖ','ᛗ','ᛚ','ᛜ','ᛞ','ᛟ',
  ],
  // Set 1: Alchemy / astronomy symbols
  [
    '☉','☽','☿','♀','♂','♃','♄','♅','♆','⊕','⊖','⊗',
    '⊘','⊙','⊛','⊜','⊝','△','▽','☊','☋','⚶','⚷','⚸',
  ],
  // Set 2: Zodiac / constellation symbols
  [
    '♈','♉','♊','♋','♌','♍','♎','♏','♐','♑','♒','♓',
    '⛎','★','☆','✦','✧','⊹','⋆','✶','✷','✸','✹','✺',
  ],
  // Set 3: Geometric / arcane symbols
  [
    '✡','⬡','◈','△','☆','✧','⊛','⊕','◇','▣','⬢','⬟',
    '◉','◎','◍','◌','⊚','⊙','⌬','⏣','⏥','⏢','⎔','⟐',
  ],
];

/** Return the full glyph set (24 symbols) for a given set index. */
export function glyphSet(setIndex: number): string[] {
  return GLYPH_SETS[setIndex % GLYPH_SETS.length];
}

export function pickGlyphs(setIndex: number, count: number, seed: number): string[] {
  const set = GLYPH_SETS[setIndex % GLYPH_SETS.length];
  const result: string[] = [];
  const stride = 7; // coprime with 24
  let idx = seed % set.length;
  for (let i = 0; i < count; i++) {
    result.push(set[idx % set.length]);
    idx += stride;
  }
  return result;
}
