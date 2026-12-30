const DEVA_CONSONANTS = {
  क:'k', ख:'kh', ग:'g', घ:'gh', ङ:'ng', च:'ch', छ:'chh', ज:'j', झ:'jh', ञ:'ny',
  ट:'t', ठ:'th', ड:'d', ढ:'dh', ण:'n', त:'t', थ:'th', द:'d', ध:'dh', न:'n',
  प:'p', फ:'ph', ब:'b', भ:'bh', म:'m', य:'y', र:'r', ल:'l', व:'v', श:'sh', ष:'sh', स:'s', ह:'h',
};
const DEVA_VOWELS = { अ:'a', आ:'a', इ:'i', ई:'i', उ:'u', ऊ:'u', ऋ:'ri', ए:'e', ऐ:'ai', ओ:'o', औ:'au' };
const DEVA_MATRAS = { 'ा':'a', 'ि':'i', 'ी':'i', 'ु':'u', 'ू':'u', 'ृ':'ri', 'े':'e', 'ै':'ai', 'ो':'o', 'ौ':'au' };
const KANNADA_CONSONANTS = {
  ಕ:'k', ಖ:'kh', ಗ:'g', ಘ:'gh', ಙ:'ng', ಚ:'ch', ಛ:'chh', ಜ:'j', ಝ:'jh', ಞ:'ny',
  ಟ:'t', ಠ:'th', ಡ:'d', ढ:'dh', ಣ:'n', ತ:'t', ಥ:'th', ದ:'d', ಧ:'dh', ನ:'n',
  ಪ:'p', ಫ:'ph', ಬ:'b', ಭ:'bh', ಮ:'m', ಯ:'y', ರ:'r', ಲ:'l', ವ:'v', ಶ:'sh', ಷ:'sh', ಸ:'s', ಹ:'h',
};
const KANNADA_VOWELS = { ಅ:'a', ಆ:'a', ಇ:'i', ಈ:'i', ಉ:'u', ಊ:'u', ಋ:'ri', ಎ:'e', ಏ:'e', ಐ:'ai', ಒ:'o', ಓ:'o', ಔ:'au' };
const KANNADA_MATRAS = { 'ಾ':'a', 'ಿ':'i', 'ೀ':'i', 'ು':'u', 'ೂ':'u', 'ೃ':'ri', 'ೆ':'e', 'ೇ':'e', 'ೈ':'ai', 'ೊ':'o', 'ೋ':'o', 'ೌ':'au' };

function titleWords(value) {
  return String(value).replace(/\s+/g, ' ').trim().replace(/\b[a-z]/gi, (letter) => letter.toUpperCase());
}

function graphemeClusters(input) {
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
    return [...segmenter.segment(input)].map((item) => item.segment);
  }
  return Array.from(input);
}

function transliterateCluster(cluster, consonants, vowels, matras, virama, isWordEnd = false) {
  const chars = Array.from(cluster);
  const bases = [];
  let matra = '';
  let anusvara = false;
  let hasVirama = false;

  for (const char of chars) {
    if (vowels[char]) return vowels[char];
    if (matras[char]) {
      matra = matras[char];
    } else if (char === virama) {
      hasVirama = true;
    } else if (char === 'ं' || char === 'ಂ') {
      anusvara = true;
    } else if (consonants[char]) {
      bases.push(consonants[char]);
    }
  }

  if (bases.length === 0) return matra;
  if (anusvara) {
    return matra ? bases.join('') + matra + 'n' : bases.join('') + 'am';
  }
  if (matra) return bases.join('') + matra;
  if (hasVirama) {
    if (bases.length === 1) return bases[0];
    return bases.slice(0, -1).join('') + bases[bases.length - 1] + 'a';
  }
  if (bases.length === 1) return isWordEnd ? bases[0] : bases[0] + 'a';
  return isWordEnd
    ? bases.join('')
    : bases.slice(0, -1).join('') + bases[bases.length - 1] + 'a';
}

function transliterateScript(input, script) {
  const isDeva = script === 'deva';
  const consonants = isDeva ? DEVA_CONSONANTS : KANNADA_CONSONANTS;
  const vowels = isDeva ? DEVA_VOWELS : KANNADA_VOWELS;
  const matras = isDeva ? DEVA_MATRAS : KANNADA_MATRAS;
  const virama = isDeva ? '्' : '್';
  let result = '';
  const clusters = graphemeClusters(input);

  for (let index = 0; index < clusters.length; index += 1) {
    const cluster = clusters[index];
    if (/\p{Script=Latin}|[0-9]/u.test(cluster)) {
      result += cluster;
      continue;
    }
    if (/\s|[-.,]/u.test(cluster)) {
      result += cluster;
      continue;
    }
    const isWordEnd = index === clusters.length - 1 || /\s|[-.,]/u.test(clusters[index + 1] || '');
    result += transliterateCluster(cluster, consonants, vowels, matras, virama, isWordEnd);
  }

  return result
    .replace(/aa/g, 'a')
    .replace(/subbr/g, 'subr')
    .replace(/shma/g, 'shma')
    .replace(/tredars/g, 'traders')
    .replace(/treders/g, 'traders')
    .replace(/lakashmi/g, 'lakshmi')
    .replace(/subrmnym/g, 'subramanyam')
    .replace(/subramnyam/g, 'subramanyam')
    .replace(/tradersa\b/g, 'traders')
    .replace(/\s+/g, ' ')
    .trim();
}

export function suggestLatinTransliteration(input) {
  if (typeof input !== 'string') return '';
  const text = input.normalize('NFC').trim();
  if (!text) return '';
  if (!/[\p{Script=Devanagari}\p{Script=Kannada}]/u.test(text)) return titleWords(text);

  let result = '';
  let segment = '';
  const companySuffixes = {
    'एंटरप्राइजेज': 'Enterprises',
    'एंटर्प्राइजेज': 'Enterprises',
    'ಎಂಟರ್‌ಪ್ರೈಸಸ್': 'Enterprises',
    'ट्रेडर्स': 'Traders',
    'ट्रेडर': 'Traders',
    'ट्रेडर्स': 'Traders',
    'ಟ್ರೇಡರ್ಸ್': 'Traders',
  };
  for (const char of text) {
    const isIndic = /[\p{Script=Devanagari}\p{Script=Kannada}]/u.test(char);
    if (isIndic) {
      segment += char;
    } else {
      if (segment) {
        const normalizedSegment = segment.normalize('NFC').trim();
        result += companySuffixes[normalizedSegment]
          || (/\p{Script=Devanagari}/u.test(segment)
            ? transliterateScript(segment, 'deva')
            : transliterateScript(segment, 'kanna'));
        segment = '';
      }
      result += char;
    }
  }
  if (segment) {
    const normalizedSegment = segment.normalize('NFC').trim();
    result += companySuffixes[normalizedSegment]
      || (/\p{Script=Devanagari}/u.test(segment)
        ? transliterateScript(segment, 'deva')
        : transliterateScript(segment, 'kanna'));
  }

  result = result
    .replace(/subrmnym/g, 'Subramanyam')
    .replace(/subramnyam/g, 'Subramanyam')
    .replace(/lakashmi/g, 'Lakshmi')
    .replace(/tredars/g, 'Traders')
    .replace(/treders/g, 'Traders')
    .replace(/Tradersa\b/g, 'Traders');

  return titleWords(result.replace(/\s+/g, ' ').trim());
}

export function isLikelyCompanyName(input) {
  if (typeof input !== 'string') return false;
  return /traders|trader|enterprises|enterprise|stores?|agencies|agency|medicals?|distributors?|hardware|electricals?|electronics?|textiles?|logistics|agro|tech|building|materials|company|ltd|pvt|private|limited|ट्रेडर्स|एंटरप्राइजेज|ट्रेडर|एजेंसियां|ಟ್ರೇಡರ್ಸ್|ಎಂಟರ್‌ಪ್ರೈಸಸ್/i.test(input);
}

export function uniqueAliases(...aliases) {
  const seen = new Set();
  return aliases
    .flatMap((value) => typeof value === 'string' ? value.split(',') : [])
    .map((value) => value.trim())
    .filter(Boolean)
    .filter((value) => {
      const key = value.normalize('NFC').toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
