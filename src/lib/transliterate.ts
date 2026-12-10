/**
 * Hebrew → Latin transliteration.
 *
 * Two sources of truth:
 *  1. The nikud engine below – accurate for any text written with vowel marks.
 *  2. A generated dictionary (transliterationDictionary.ts) – built from every
 *     pointed string that already exists in this repo, keyed by its unpointed
 *     spelling. It lets unpointed words be read the same way the app points them.
 *
 * A word that is unpointed AND missing from the dictionary is reported as
 * unknown, so callers can decide whether to show a partial reading or nothing.
 */

const NIKUD = /[\u05B0-\u05C7]/;
const HEBREW = /[\u0590-\u05F4]/;

/** Vowel marks → the Latin letter an Israeli ear hears. */
const VOWEL_OF: Record<string, string> = {
  "\u05B7": "a", // patah
  "\u05B8": "a", // qamats
  "\u05B6": "e", // segol
  "\u05B5": "e", // tsere
  "\u05B4": "i", // hiriq
  "\u05B9": "o", // holam
  "\u05BB": "u", // qubuts
  "\u05B2": "a", // hataf patah
  "\u05B1": "e", // hataf segol
  "\u05B3": "o", // hataf qamats
  "\u05B0": "E", // shva – "E" means "pronounced", "" means silent; decided later
};

/** Letters whose pronunciation hardens under a dagesh. */
const HARD_SOFT: Record<string, [string, string]> = {
  "\u05D1": ["b", "v"], // bet
  "\u05D2": ["g", "g"], // gimel
  "\u05D3": ["d", "d"], // dalet
  "\u05DB": ["k", "kh"], // kaf
  "\u05F3": ["kh", "kh"], // final kaf placeholder (unused)
  "\u05E4": ["p", "f"], // pe
  "\u05E3": ["f", "f"], // final pe
  "\u05EA": ["t", "t"], // tav
};

/** Plain consonants. */
const CONSONANT: Record<string, string> = {
  "\u05D0": "", // alef – silent carrier
  "\u05D4": "h", // he
  "\u05D5": "v", // vav
  "\u05D6": "z", // zayin
  "\u05D7": "ch", // het
  "\u05D8": "t", // tet
  "\u05D9": "y", // yod
  "\u05DC": "l", // lamed
  "\u05DE": "m", // mem
  "\u05DD": "m", // final mem
  "\u05E0": "n", // nun
  "\u05DF": "n", // final nun
  "\u05E1": "s", // samekh
  "\u05E2": "", // ayin – silent in modern reading
  "\u05E6": "ts", // tsadi
  "\u05E5": "ts", // final tsadi
  "\u05E7": "k", // qof
  "\u05E8": "r", // resh
  "\u05E9": "sh", // shin (sin dot handled below)
  "\u05EA": "t", // tav
  "\u05DB": "kh", // kaf (soft default)
  "\u05DA": "kh", // final kaf
  "\u05E4": "f", // pe (soft default)
  "\u05D1": "v", // bet (soft default)
  "\u05D2": "g", // gimel
  "\u05D3": "d", // dalet
  "\u05E2": "", // ayin
  "\u05D0": "", // alef
};

const TSERE = "\u05B5";

interface Seg {
  base: string;
  vowel: string;
  vowelMark: string;
  dagesh: boolean;
  sin: boolean;
}

/** Split a word into base letters with the marks that belong to each of them. */
function toSegments(word: string): Seg[] {
  const segs: Seg[] = [];
  for (const ch of word) {
    const cp = ch.codePointAt(0) ?? 0;
    const isMark = cp >= 0x0591 && cp <= 0x05c7;
    if (isMark && segs.length) {
      const s = segs[segs.length - 1];
      if (VOWEL_OF[ch] !== undefined) {
        s.vowel = VOWEL_OF[ch];
        s.vowelMark = ch;
      } else if (ch === "\u05BC") {
        s.dagesh = true;
      } else if (ch === "\u05C2") {
        s.sin = true;
      }
      continue;
    }
    if (cp >= 0x05d0 && cp <= 0x05ea) {
      segs.push({ base: ch, vowel: "", vowelMark: "", dagesh: false, sin: false });
    }
    // anything else (geresh, gershayim, punctuation) is dropped
  }
  return segs;
}

/**
 * Read one Hebrew word.
 * Returns null when the word is unpointed and the dictionary has nothing on it,
 * because guessing vowels would teach a wrong pronunciation.
 */
export function transliterateWord(word: string): string | null {
  if (!HEBREW.test(word)) return null;

  const segs = toSegments(word);
  if (!segs.length) return null;

  const pointed = segs.some((s) => s.vowelMark !== "" || s.dagesh || s.sin);
  if (!pointed) return lookup(stripNikud(word));

  // A shva is heard only at the start of a word or right after another shva;
  // everywhere else it is silent (מִדְבָּר = midbar, not midəbar).
  segs.forEach((s, i) => {
    if (s.vowel !== "E") return;
    const prev = segs[i - 1];
    const heard = i === 0 || (prev && prev.vowelMark === "\u05B0");
    s.vowel = heard ? "e" : "";
  });

  let out = "";
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const isFirst = i === 0;
    const isLast = i === segs.length - 1;
    const prev = segs[i - 1];
    const prevHasVowel = !!prev && prev.vowelMark !== "" && prev.vowel !== "";
    const b = s.base;
    const v = s.vowel;

    // Alef and ayin never carry a consonant sound of their own.
    if (b === "\u05D0" || b === "\u05E2") {
      out += v;
      continue;
    }

    // He: the "a" ending when word-final, otherwise an h.
    if (b === "\u05D4") {
      if (s.dagesh) out += "h" + v; // mapiq – the h is pronounced
      else if (isLast) out += v;
      else out += "h" + v;
      continue;
    }

    // Vav: a vowel when it holds holam or shuruq, otherwise a v.
    if (b === "\u05D5") {
      if (s.vowelMark === "\u05B9") {
        out += "o";
        continue;
      }
      if (s.dagesh && s.vowelMark === "") {
        out += "u";
        continue;
      }
      out += "v" + v;
      continue;
    }

    // Yod: a vowel when it carries one, a mater otherwise.
    if (b === "\u05D9") {
      if (s.vowelMark !== "") {
        out += (isFirst ? "y" : "") + v;
      } else if (prev && prev.vowelMark === TSERE) {
        out += "y"; // tsere + yod = "ey"
      }
      continue;
    }

    // Shin / sin.
    if (b === "\u05E9") {
      out += (s.sin ? "s" : "sh") + v;
      continue;
    }

    // Letters that harden under a dagesh. When the text does not mark the
    // dagesh, fall back to the everyday rule: hard at the start of a word or
    // after a closed syllable, soft everywhere else.
    const pair = HARD_SOFT[b];
    if (pair) {
      const hard = s.dagesh || isFirst || !prevHasVowel;
      out += (hard ? pair[0] : pair[1]) + v;
      continue;
    }

    out += (CONSONANT[b] ?? "") + v;
  }

  return out || null;
}

/** Remove every vowel mark. */
export function stripNikud(text: string): string {
  return text.replace(/[\u05B0-\u05C7]/g, "");
}

/** Does this string contain Hebrew letters? */
export function hasHebrew(text: string): boolean {
  return HEBREW.test(text);
}

/** Does this string contain any vowel mark? */
export function hasNikud(text: string): boolean {
  return NIKUD.test(text);
}

/**
 * Read a whole line. Latin words and punctuation pass through untouched.
 * When `requireAll` is on, a single unreadable Hebrew word cancels the whole
 * line so the reader never sees half a sentence.
 */
export function transliterateText(text: string, requireAll = true): string {
  if (!hasHebrew(text)) return "";

  // A whole sentence the app already knows how to point is the best reading.
  const whole = lookupLine(text);
  if (whole) return whole;

  const tokens = text.split(/(\s+|[.,!?;:–—…()\[\]"'"'\/%])/);
  let out = "";
  for (const token of tokens) {
    if (!token) continue;
    if (!HEBREW.test(token)) {
      out += token;
      continue;
    }
    const read = transliterateWord(token);
    if (read === null) {
      if (requireAll) return "";
      out += token;
      continue;
    }
    out += read;
  }
  return out.trim();
}

// ---------------------------------------------------------------------------
// Dictionary of unpointed spellings the app already knows how to point.
// ---------------------------------------------------------------------------

import { DICTIONARY } from "./transliterationDictionary";

const DICT = new Map<string, string>();
for (const [key, value] of Object.entries(DICTIONARY)) {
  const normalized = stripNikud(key).replace(/\s+/g, " ").trim();
  if (normalized && !DICT.has(normalized)) DICT.set(normalized, value);
}

/** Readings for the letters that glue themselves onto the front of a word. */
const PREFIX_READING: Record<string, string> = {
  "\u05D4": "ha", // the
  "\u05D5": "v", // and
  "\u05D1": "b", // in
  "\u05DB": "k", // like
  "\u05DC": "l", // to
  "\u05DE": "m", // from
  "\u05E9": "sh", // that
};

/** Readings for the endings that glue themselves onto the back of a word. */
const SUFFIX_READINGS: [string, string][] = [
  ["\u05D9\u05DD", "im"], // -ים
  ["\u05D5\u05EA", "ot"], // -ות
  ["\u05DB\u05DD", "khem"], // -כם
  ["\u05D4", "a"], // -ה
  ["\u05D9", "i"], // -י
  ["\u05D5", "o"], // -ו
  ["\u05DA", "ekh"], // -ך
];

const VOWEL_CHARS = "aeiou";

/**
 * Glue a prefix onto a word. A prefix that ends in a consonant always picks up
 * a vowel, otherwise "ב" + "בוקר" would come out as "bboker".
 */
function joinParts(prefix: string, core: string): string {
  const last = prefix[prefix.length - 1];
  if (VOWEL_CHARS.includes(last)) return prefix + core;
  return prefix + (prefix === "v" ? "e" : "a") + core;
}

/** Look up a whole phrase, e.g. "אני רוצה מים". */
function lookupLine(text: string): string | null {
  const key = stripNikud(text).replace(/\s+/g, " ").trim();
  if (!key || !key.includes(" ")) return null;
  return DICT.get(key) ?? null;
}

function lookup(word: string): string | null {
  const key = stripNikud(word).replace(/\s+/g, " ").trim();
  if (!key) return null;
  const exact = DICT.get(key);
  if (exact) return exact;

  // Attached single-letter prefixes: הבית = ha + בית, בעברית = b + עברית.
  const prefix = PREFIX_READING[key[0]];
  if (prefix && key.length >= 4) {
    const rest = key.slice(1);
    const core = rest.length >= 3 ? DICT.get(rest) : null;
    if (core) return joinParts(prefix, core);
  }

  // Common endings: ספרים = ספר + im, סוכות = סוכ + ot.
  for (const [suffix, reading] of SUFFIX_READINGS) {
    if (!key.endsWith(suffix) || key.length - suffix.length < 3) continue;
    const core = DICT.get(key.slice(0, -suffix.length));
    if (core) return core + reading;
  }

  return null;
}

/** How many unpointed spellings the dictionary knows. */
export function dictionarySize(): number {
  return DICT.size;
}
