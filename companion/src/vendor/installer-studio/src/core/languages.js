'use strict';
// Setup languages shared by every target. Each row names the file or culture
// each tool expects. Inno Setup and NSIS show a language picker when more than
// one is chosen; an MSI carries one user interface language, the first one.

const LANGS = [
  { id: 'en', name: 'English', inno: 'compiler:Default.isl', nsis: 'English', culture: 'en-US', lcid: 1033 },
  { id: 'fr', name: 'French', inno: 'compiler:Languages\\French.isl', nsis: 'French', culture: 'fr-FR', lcid: 1036 },
  { id: 'de', name: 'German', inno: 'compiler:Languages\\German.isl', nsis: 'German', culture: 'de-DE', lcid: 1031 },
  { id: 'es', name: 'Spanish', inno: 'compiler:Languages\\Spanish.isl', nsis: 'Spanish', culture: 'es-ES', lcid: 3082 },
  { id: 'it', name: 'Italian', inno: 'compiler:Languages\\Italian.isl', nsis: 'Italian', culture: 'it-IT', lcid: 1040 },
  { id: 'nl', name: 'Dutch', inno: 'compiler:Languages\\Dutch.isl', nsis: 'Dutch', culture: 'nl-NL', lcid: 1043 },
  { id: 'pt-BR', name: 'Portuguese (Brazil)', inno: 'compiler:Languages\\BrazilianPortuguese.isl', nsis: 'PortugueseBR', culture: 'pt-BR', lcid: 1046 },
  { id: 'pt-PT', name: 'Portuguese (Portugal)', inno: 'compiler:Languages\\Portuguese.isl', nsis: 'Portuguese', culture: 'pt-PT', lcid: 2070 },
  { id: 'pl', name: 'Polish', inno: 'compiler:Languages\\Polish.isl', nsis: 'Polish', culture: 'pl-PL', lcid: 1045 },
  { id: 'cs', name: 'Czech', inno: 'compiler:Languages\\Czech.isl', nsis: 'Czech', culture: 'cs-CZ', lcid: 1029 },
  { id: 'hu', name: 'Hungarian', inno: 'compiler:Languages\\Hungarian.isl', nsis: 'Hungarian', culture: 'hu-HU', lcid: 1038 },
  { id: 'da', name: 'Danish', inno: 'compiler:Languages\\Danish.isl', nsis: 'Danish', culture: 'da-DK', lcid: 1030 },
  { id: 'fi', name: 'Finnish', inno: 'compiler:Languages\\Finnish.isl', nsis: 'Finnish', culture: 'fi-FI', lcid: 1035 },
  { id: 'nb', name: 'Norwegian', inno: 'compiler:Languages\\Norwegian.isl', nsis: 'Norwegian', culture: 'nb-NO', lcid: 1044 },
  { id: 'sv', name: 'Swedish', inno: 'compiler:Languages\\Swedish.isl', nsis: 'Swedish', culture: 'sv-SE', lcid: 1053 },
  { id: 'tr', name: 'Turkish', inno: 'compiler:Languages\\Turkish.isl', nsis: 'Turkish', culture: 'tr-TR', lcid: 1055 },
  { id: 'ru', name: 'Russian', inno: 'compiler:Languages\\Russian.isl', nsis: 'Russian', culture: 'ru-RU', lcid: 1049 },
  { id: 'uk', name: 'Ukrainian', inno: 'compiler:Languages\\Ukrainian.isl', nsis: 'Ukrainian', culture: 'uk-UA', lcid: 1058 },
  { id: 'he', name: 'Hebrew', inno: 'compiler:Languages\\Hebrew.isl', nsis: 'Hebrew', culture: 'he-IL', lcid: 1037 },
  { id: 'ar', name: 'Arabic', inno: 'compiler:Languages\\Arabic.isl', nsis: 'Arabic', culture: 'ar-SA', lcid: 1025 },
  { id: 'ja', name: 'Japanese', inno: 'compiler:Languages\\Japanese.isl', nsis: 'Japanese', culture: 'ja-JP', lcid: 1041 },
  { id: 'ko', name: 'Korean', inno: 'compiler:Languages\\Korean.isl', nsis: 'Korean', culture: 'ko-KR', lcid: 1042 },
  { id: 'zh-CN', name: 'Chinese (Simplified)', inno: 'compiler:Languages\\ChineseSimplified.isl', nsis: 'SimpChinese', culture: 'zh-CN', lcid: 2052 },
  { id: 'zh-TW', name: 'Chinese (Traditional)', inno: 'compiler:Languages\\ChineseTraditional.isl', nsis: 'TradChinese', culture: 'zh-TW', lcid: 1028 },
];

const byId = (id) => LANGS.find((l) => l.id === id);

// The chosen languages in table order, English when none are valid.
function chosen(p) {
  const set = new Set(p.languages || []);
  const list = LANGS.filter((l) => set.has(l.id));
  return list.length ? list : [LANGS[0]];
}

module.exports = { LANGS, byId, chosen };
