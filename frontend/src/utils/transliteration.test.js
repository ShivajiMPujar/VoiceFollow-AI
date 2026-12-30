import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestLatinTransliteration } from './transliteration.js';

test('transliterates common Hindi personal names naturally', () => {
  assert.equal(suggestLatinTransliteration('सुब्रमन्यम्'), 'Subramanyam');
  assert.equal(suggestLatinTransliteration('महेश पटेल'), 'Mahesh Patel');
  assert.equal(suggestLatinTransliteration('सुरेश कुमार'), 'Suresh Kumar');
  assert.equal(suggestLatinTransliteration('रमेश शर्मा'), 'Ramesh Sharma');
  assert.equal(suggestLatinTransliteration('शिवाजी'), 'Shivaji');
  assert.equal(suggestLatinTransliteration('लक्ष्मी'), 'Lakshmi');
  assert.equal(suggestLatinTransliteration('वेंकटेश'), 'Venkatesh');
});

test('transliterates Kannada and mixed-script names', () => {
  assert.equal(suggestLatinTransliteration('ಸುಬ್ರಮಣ್ಯಂ'), 'Subramanyam');
  assert.equal(suggestLatinTransliteration('ಮಹೇಶ್ ಪಟೇಲ್'), 'Mahesh Patel');
  assert.equal(suggestLatinTransliteration('ಸುರೇಶ್ ಕುಮಾರ್'), 'Suresh Kumar');
  assert.equal(suggestLatinTransliteration('ಶರ್ಮಾ Traders'), 'Sharma Traders');
});

test('preserves English and rejects uncertain empty input', () => {
  assert.equal(suggestLatinTransliteration('Mahesh Patel'), 'Mahesh Patel');
  assert.equal(suggestLatinTransliteration(''), '');
  assert.equal(suggestLatinTransliteration('   '), '');
});

test('company names receive readable English suggestions', () => {
  assert.equal(suggestLatinTransliteration('शर्मा ट्रेडर्स'), 'Sharma Traders');
  assert.equal(suggestLatinTransliteration('पटेल एंटरप्राइजेज'), 'Patel Enterprises');
  assert.equal(suggestLatinTransliteration('ಶರ್ಮಾ ಟ್ರೇಡರ್ಸ್'), 'Sharma Traders');
});
