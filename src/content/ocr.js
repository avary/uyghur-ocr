/**
 * Labels of the OCR page's workspace (tabs and buttons), in one place for
 * review. Each entry is { ug, en }: Uyghur first, English second.
 *
 * DRAFT — the Uyghur is for native-speaker review.
 */

/** Tabs of the document pane (the text side). */
export const docTabs = {
  text: { ug: 'تېكىست', en: 'Text' },
  readingCopy: { ug: 'ئوقۇش نۇسخىسى', en: 'Reading copy' },
  flagged: { ug: 'خاتا سۆزلەر', en: 'Flagged words' },
  original: { ug: 'ئەسلى رەسىم', en: 'Original image' },
  compare: { ug: 'سېلىشتۇرۇش', en: 'Compare' },
};

/** Tabs of the tools pane, in the order of the work. */
export const toolTabs = {
  spelling: { ug: 'ئىملا تەكشۈرۈش', en: 'Spelling check' },
  quick: { ug: 'تېز تەكشۈرۈش', en: 'Quick check' },
  format: { ug: 'ئوقۇش شەكلى', en: 'Reading format' },
  ai: { ug: 'سۈنئىي ئەقىل', en: 'AI reading' },
};

/** The source bar's buttons. */
export const sourceBar = {
  readAgain: { ug: 'قايتا ئوقۇش', en: 'Read again' },
  allPages: { ug: 'بارلىق بەتلەر', en: 'All pages' },
  thisPage: { ug: 'بۇ بەت', en: 'This page' },
};

/** The keyboard shortcuts dialog. */
export const shortcuts = {
  title: { ug: 'قىسقا كۇنۇپكىلار', en: 'Keyboard shortcuts' },
  close: { ug: 'يېپىش', en: 'Close' },
  items: [
    { key: 'Ctrl + V', ug: 'رەسىمنى چاپلاش', en: 'Paste an image from the clipboard' },
    { key: 'Ctrl + Enter', ug: 'تېكىست ئېلىش (OCR)', en: 'Read the page (OCR)' },
    { key: 'Ctrl + C', ug: 'تېكىستنى كۆچۈرۈش', en: 'Copy the extracted text' },
    { key: 'Ctrl + S', ug: 'تېكىست ھۆججىتىنى چۈشۈرۈش', en: 'Download the text file' },
    { key: 'Ctrl + F', ug: 'تېكىستتىن ئىزدەش ۋە ئالماشتۇرۇش', en: 'Find and replace in the text' },
    { key: 'Ctrl + Z  /  Ctrl + Y', ug: 'ئەمەلدىن قالدۇرۇش / قايتا ئىشلىتىش', en: 'Undo / redo a change (outside the text box)' },
    { key: '[  /  ]', ug: 'ئالدىنقى / كېيىنكى بەت', en: 'Previous / next page' },
    { key: '?', ug: 'قىسقا كۇنۇپكىلارنى كۆرسىتىش', en: 'Show the shortcuts' },
    { key: 'Esc', ug: 'كۆزنەكنى يېپىش', en: 'Close dialogs' },
  ],
};

/** The legend of the Flagged view: what the two kinds of marks mean. */
export const flaggedLegend = {
  spelling: { ug: 'ئىملا خاتالىقى', en: 'Misspelled (Imla)' },
  unsure: { ug: 'ئىشەنچسىز ئوقۇلغان', en: 'Unsure reading' },
  unsureHint: {
    ug: 'سېرىق سۆزنى چېكىپ تېكىستتە تۈزىتىڭ',
    en: 'Click an amber word to fix it in the text',
  },
  runCheck: {
    ug: 'ئىملا تەكشۈرۈش خاتا يېزىلغان سۆزلەرنىمۇ بەلگىلەيدۇ',
    en: 'Run the spelling check to also mark misspelled words',
  },
};

/** Image Tools: straighten a photographed page. */
export const straighten = {
  label: { ug: 'بەتنى تۈزلەش', en: 'Straighten page' },
  hint: {
    ug: 'يانتۇ تارتىلغان بەتنى تېپىپ تۈز قىلىدۇ',
    en: 'Finds a page photographed at an angle and flattens it',
  },
  on: { ug: 'ئاپتوماتىك', en: 'Auto' },
  off: { ug: 'تاقاق', en: 'Off' },
  done: { ug: 'بەت تۈزلەندى', en: 'page straightened' },
};

/** Reading only part of the page. */
export const area = {
  select: { ug: 'بىر قىسمىنى تاللاش', en: 'Select an area to read' },
  hint: { ug: 'ئوقۇيدىغان قىسمىنى بەت ئۈستىدە سىزىپ تاللاڭ', en: 'Drag on the page to choose the part to read' },
  done: { ug: 'تامام', en: 'Done' },
  cancel: { ug: 'بىكار قىلىش', en: 'Cancel' },
  selected: { ug: 'پەقەت تاللانغان قىسمى ئوقۇلىدۇ', en: 'Only the selected area will be read' },
  change: { ug: 'ئۆزگەرتىش', en: 'Change area' },
  whole: { ug: 'پۈتۈن بەتنى ئوقۇش', en: 'Read the whole page' },
};

/**
 * The rest of the OCR page's interface (stage 1 of the language switch:
 * the page, the source card, Image Tools, the toolbar, the history list).
 */
export const ui = {
  pick: { ug: 'تىل تاللاڭ ۋە رەسىم يۈكلەڭ', en: 'Select language and upload images or a PDF' },
  pasteHint: { ug: 'Ctrl+V بىلەن چاپلاڭ', en: 'Ctrl+V to paste' },
  textLanguage: { ug: 'تېكىستنىڭ تىلى', en: 'Language of the text' },
  opening: { ug: 'ھۆججەت ئېچىلىۋاتىدۇ…', en: 'Opening file…' },
  imageTools: { ug: 'رەسىم قوراللىرى', en: 'Image Tools' },
  remove: { ug: 'بۇ ھۆججەتنى چىقىرىۋېتىش', en: 'Remove this file' },
  enhance: { ug: 'تازىلاش', en: 'Enhance' },
  layout: { ug: 'تېكىست ئورۇنلاشتۇرۇلۇشى', en: 'Text layout' },
  brightness: { ug: 'يورۇقلۇق', en: 'Brightness' },
  contrast: { ug: 'سېلىشتۇرما', en: 'Contrast' },
  rotation: { ug: 'ئايلاندۇرۇش', en: 'Rotation' },
  extract: { ug: 'تېكىست ئېلىش', en: 'Extract text' },
  allPages: { ug: 'بارلىق بەتلەر', en: 'All pages' },
  thisPage: { ug: 'بۇ بەت', en: 'This page' },
  page: { ug: 'بەت', en: 'Page' },
  readAll: { ug: 'ھەممە بەتنى قايتا ئوقۇش', en: 'Read every page again' },
  readOne: { ug: 'پەقەت كۆرۈنۈۋاتقان بەتنى ئوقۇش (Ctrl+Enter)', en: 'Read only the page on screen (Ctrl+Enter)' },
  readAgainTitle: {
    ug: 'بەتنى قايتا ئوقۇش (Ctrl+Enter)، مەسىلەن تىل ياكى رەسىم قوراللىرى ئۆزگەرگەندىن كېيىن',
    en: 'Read the page again (Ctrl+Enter), e.g. after changing the language or Image Tools',
  },
  pageRead: { ug: 'بەت ئوقۇلدى', en: 'Page read' },
  pagesRead: { ug: '{done} / {total} بەت ئوقۇلدى', en: '{done} of {total} pages read' },
  showOriginalPage: { ug: 'ئەسلى بەتنى كۆرسىتىش', en: 'Show the original page' },
  showProcessed: { ug: 'تازىلانغاننى كۆرسىتىش', en: 'Show processed' },
  showOriginal: { ug: 'ئەسلىنى كۆرسىتىش', en: 'Show original' },
  engineSees: { ug: 'تونۇش قورالى كۆرىدىغىنى', en: 'What the OCR engine sees' },
  enhancedAs: { ug: 'تازىلاش ئۇسۇلى:', en: 'Enhanced as' },
  readBy: { ug: 'ئوقۇغان قورال:', en: 'Read by' },
  straightenedBy: { ug: 'تۈزلەندى', en: 'straightened' },
  stepsApplied: { ug: '{n} قەدەم ئىشلىتىلدى', en: '{n} steps applied' },
  rendering: { ug: '{n}-بەت كۆرسىتىلىۋاتىدۇ…', en: 'Rendering page {n}…' },
  noImage: { ug: 'بۇ بەتنىڭ رەسىمى تارىختا ساقلانمىغان', en: 'Image not kept in history for this page' },
  notReadYet: { ug: '{n}-بەت تېخى ئوقۇلمىدى.', en: 'Page {n} has not been read yet.' },
  result: { ug: 'نەتىجە', en: 'Result' },
  words: { ug: '{n} سۆز', en: '{n} words' },
  chars: { ug: '{n} ھەرپ', en: '{n} chars' },
  confidence: { ug: 'ئىشەنچ {n}%', en: '{n}% confidence' },
  copy: { ug: 'كۆچۈرۈش', en: 'Copy' },
  copyOriginal: { ug: 'ئەسلىنى كۆچۈرۈش', en: 'Copy original' },
  copied: { ug: 'كۆچۈرۈلدى!', en: 'Copied!' },
  speak: { ug: 'ئاۋازلىق ئوقۇش', en: 'Text-to-Speech' },
  whatsapp: { ug: 'WhatsApp قا ھەمبەھىرلەش', en: 'Share to WhatsApp' },
  telegram: { ug: 'Telegram غا ھەمبەھىرلەش', en: 'Share to Telegram' },
  undo: { ug: 'ئەمەلدىن قالدۇرۇش', en: 'Undo' },
  redo: { ug: 'قايتا ئىشلىتىش', en: 'Redo' },
  undoTitle: { ug: 'ئاخىرقى ئۆزگەرتىشنى ئەمەلدىن قالدۇرۇش (تېكىست قۇتىسى سىرتىدا Ctrl+Z)', en: 'Undo the last change (Ctrl+Z outside the text box)' },
  redoTitle: { ug: 'قايتا ئىشلىتىش (تېكىست قۇتىسى سىرتىدا Ctrl+Shift+Z ياكى Ctrl+Y)', en: 'Redo (Ctrl+Shift+Z or Ctrl+Y outside the text box)' },
  edited: { ug: 'تۈزىتىلگەن', en: 'edited' },
  fixOnImage: { ug: 'رەسىم ئۈستىدە تۈزىتىش', en: 'Fix on image' },
  fixOnImageTitle: { ug: 'سۆزلەرنى بەت رەسىمى ئۈستىدە بىرمۇبىر تۈزىتىش', en: 'Fix words one by one on the page image' },
  restore: { ug: 'ئەسلى نەتىجىگە قايتۇرۇش', en: 'Restore' },
  restoreTitle: { ug: 'تېكىستنى تونۇلغان ھالىتىگە قايتۇرۇش', en: 'Restore the text as it was recognised' },
  restoreConfirm: {
    ug: 'بۇ بەتتىكى تۈزىتىشلىرىڭىزنى تاشلاپ، تونۇلغان تېكىستكە قايتامسىز؟',
    en: 'Discard your edits on this page and restore the recognised text?',
  },
  editHint: { ug: 'تېكىستنى چېكىپ بىۋاسىتە تۈزىتەلەيسىز', en: 'Click the text to edit it directly' },
  editLabel: { ug: 'ئېلىنغان تېكىست، تەھرىرلىگىلى بولىدۇ', en: 'Extracted text, editable' },
  howToEdit: { ug: 'تېكىستنى قانداق تۈزىتىمەن؟', en: 'How do I edit the text?' },
  flaggedOnPage: { ug: 'بۇ بەتتە {n} سۆز بەلگىلەندى · سۆزنى چېكىپ تىزىملىكتىن تېپىڭ', en: '{n} flagged on this page · click a word to find it in the list' },
  docTabsLabel: { ug: 'تېكىست ياكى بەتنى كۆرسىتىش', en: 'Show the text or the page' },
  toolTabsLabel: { ug: 'تېكىست قوراللىرى', en: 'Tools for the text' },
  readFirst: { ug: 'ئاۋۋال بۇ بەتنى ئوقۇڭ.', en: 'Read this page first.' },
  noText: {
    ug: 'بۇ رەسىمدىن تېكىست تېپىلمىدى. تېكىست ئېنىق ۋە يېتەرلىك چوڭ چىققان، يېقىنراقتىن تارتىلغان رەسىمنى سىناپ بېقىڭ.',
    en: 'No text was found in this picture. Try one taken from closer, with the text sharp and large enough.',
  },
  batchNoText: { ug: '{n} بەتتىن تېكىست چىقمىدى', en: '{n} of {total} pages gave no text' },
  batchEmpty: { ug: 'قۇرۇق', en: 'empty' },
  batchFailed: { ug: 'مەغلۇپ', en: 'failed' },
  batchAdvice: {
    ug: 'شۇ بەتلەرنىڭ يۇقىرىدا سكانېرنى كۆرسىتىدىغانلىقىنى تەكشۈرۈڭ. بەت ئاق ياكى رەسىم سۇس بولسا، Photo ياكى Scan تازىلاشنى ياكى AI نى سىناڭ. ئۇلار ئىزدىگىلى بولىدىغان PDF دا رەسىم بولۇپ قالىدۇ.',
    en: 'Check that those pages show the scan above. If a page looks blank or the photo is faint, try the Photo or Scan cleanup, or read it with AI. They stay in the searchable PDF as images.',
  },
  dismiss: { ug: 'يېپىش', en: 'Dismiss' },
  historyTitle: { ug: 'تارىخ', en: 'History' },
  historyEmpty: { ug: 'تېخى تارىخ يوق', en: 'No history yet' },
  historyImport: { ug: 'تارىخنى ئەكىرىش (.json)', en: 'Import history (.json)' },
  historyExport: { ug: 'تارىخنى چىقىرىش (.json)', en: 'Export history (.json)' },
  historyClear: { ug: 'تارىخنى تازىلاش', en: 'Clear history' },
  close: { ug: 'يېپىش', en: 'Close' },
  pagesCount: { ug: '{n} بەت', en: '{n} pages' },
};

/** Uyghur names for the cleanup presets and text layouts (English in the engine). */
export const presetNames = {
  auto: { ug: 'ئاپتوماتىك', en: 'Auto' },
  document: { ug: 'سكانېر', en: 'Scan' },
  photo: { ug: 'سۈرەت', en: 'Photo' },
  screenshot: { ug: 'ئېكران', en: 'Screen' },
  handwriting: { ug: 'قول يازمىسى', en: 'Handwriting' },
  none: { ug: 'تاقاق', en: 'Off' },
  // Not a setting: the page was read by the line reader (ocr/neural).
  lines: { ug: 'ئۇيغۇرچە قۇر ئوقۇغۇچ', en: 'the Uyghur line reader' },
};
export const presetHints = {
  auto: { ug: 'رەسىمنى تەكشۈرۈپ ئۆزى تاللايدۇ', en: 'Inspect the image and choose' },
  document: { ug: 'سكانېر ۋە پاكىز بەتلەر', en: 'Flatbed scans and clean pages' },
  photo: { ug: 'تېلېفون سۈرىتى، تەكشى بولمىغان يورۇقلۇق', en: 'Phone photos, uneven lighting' },
  screenshot: { ug: 'ئېكران سۈرىتى ۋە رەقەملىك ھۆججەت', en: 'Screenshots and digital exports' },
  handwriting: { ug: 'قەلەم-سىياھ، قېلىنلىقى ئوخشىمىغان سىزىق', en: 'Pen and ink, variable stroke weight' },
  none: { ug: 'رەسىمنى ئۆزگەرتمەي ئەۋەتىش', en: 'Send the image untouched' },
  // For Uyghur, instead of `auto`.
  lines: { ug: 'يېڭى ئۇيغۇرچە قۇر ئوقۇغۇچ؛ باشقىلىرى كونا ماتور بىلەن ئوقۇيدۇ', en: 'The new Uyghur line reader; the others read with the older engine' },
};
export const layoutNames = {
  auto: { ug: 'بەت', en: 'Page' },
  columns: { ug: 'ئىستون', en: 'Columns' },
  block: { ug: 'بۆلەك', en: 'Block' },
  line: { ug: 'قۇر', en: 'Line' },
  word: { ug: 'سۆز', en: 'Word' },
  sparse: { ug: 'تارقاق', en: 'Sparse' },
};
export const layoutHints = {
  auto: { ug: 'تولۇق ئورۇنلاشتۇرۇش تەھلىلى (كۆڭۈلدىكى)', en: 'Full layout analysis (default)' },
  columns: { ug: 'گېزىت ۋە كىتاب — ئىستونلار يېزىق تەرتىپىدە', en: 'Newspapers and books — columns read in script order' },
  block: { ug: 'بىر بۆلەك — ھەر قۇر باشتىن ئاخىرغىچە ئوقۇلىدۇ (بېيىت، جەدۋەل)', en: 'One block — each row read straight across (couplets, tables)' },
  line: { ug: 'بىر قۇر — تاختا، ئىزاھات', en: 'A single line — signs, captions' },
  word: { ug: 'بىر سۆز', en: 'A single word' },
  sparse: { ug: 'تارقاق تېكىست، ئورۇنلاشتۇرۇش يوق', en: 'Scattered text, no layout' },
};

/** Fill {name} placeholders in a translated string. */
export function fill(text, values) {
  return String(text).replace(/\{(\w+)\}/g, (match, key) => (key in values ? values[key] : match));
}

/** Reading-format names, for the download menu and the reading copy. */
export const readingModeNames = {
  auto: { ug: 'ئاپتوماتىك', en: 'Auto' },
  prose: { ug: 'ماقالە / ھېكايە', en: 'Article / Story' },
  poem: { ug: 'شېئىر', en: 'Poem' },
};

/** The Imla spelling panel (online, 441,000 words). */
export const imla = {
  title: { ug: 'ئىملا تەكشۈرۈش', en: 'Imla spelling check' },
  about: {
    ug: 'ئۇيغۇرچە سۆزلەرنى {link} نىڭ 441 مىڭ سۆزلۈك لۇغىتى بىلەن سېلىشتۇرىدۇ. imla.idirak.com غا پەقەت ئوخشىمىغان سۆزلەرلا ئەۋەتىلىدۇ، رەسىم ئەۋەتىلمەيدۇ.',
    en: 'Checks the Uyghur words against {link}\u2019s 441,000-word dictionary. Only the distinct words are sent to imla.idirak.com, never the image.',
  },
  imlaName: { ug: 'ئىملا', en: 'Imla' },
  tabTitle: { ug: 'ئىملا بىلەن ئىملانى تەكشۈرۈش (441 مىڭ سۆزلۈك لۇغەت، تور ئارقىلىق)', en: 'Check spelling with Imla (441,000-word dictionary, online)' },
  stacked: { ug: 'ئۈستى-ئاستى', en: 'Stacked' },
  sideBySide: { ug: 'يانمۇيان', en: 'Side by side' },
  stackedTitle: { ug: 'نەتىجىنى يەنە بەتنىڭ ئاستىدا كۆرسىتىش', en: 'Show the results under the page again' },
  sideBySideTitle: { ug: 'سېلىشتۇرۇش ئۈچۈن نەتىجىنى بەت رەسىمىنىڭ يېنىدا كۆرسىتىش', en: 'Show the results next to the page image, to compare' },
  pagesToCheck: { ug: 'تەكشۈرىدىغان بەتلەر', en: 'Pages to check' },
  thisPage: { ug: 'بۇ بەت', en: 'This page' },
  allPages: { ug: 'بارلىق {n} بەت', en: 'All {n} pages' },
  cancel: { ug: 'توختىتىش', en: 'Cancel' },
  check: { ug: 'ئىملا تەكشۈرۈش', en: 'Check spelling with Imla' },
  checkAgain: { ug: 'قايتا تەكشۈرۈش', en: 'Check again' },
  checking: { ug: '{done} / {total} سۆز تەكشۈرۈلۈۋاتىدۇ…', en: 'Checking {done} / {total} words…' },
  failed: { ug: 'ئىملا تەكشۈرۈش مەغلۇپ بولدى. قايتا سىناڭ.', en: 'The spelling check failed. Please try again.' },
  unreachable: { ug: 'ئىملا مۇلازىمىتىگە ئۇلانغىلى بولمىدى. تور ئۇلىنىشىنى تەكشۈرۈپ قايتا سىناڭ.', en: 'Could not reach the Imla spelling service. Check your connection and try again.' },
  serviceDown: { ug: 'ئىملا مۇلازىمىتى ھازىر ئىشلىمەيۋاتىدۇ ({status}). «تېز تەكشۈرۈش» تورسىزمۇ ئىشلەيدۇ؛ ئىملانى كېيىن قايتا سىناڭ.', en: 'The Imla spelling service is not working right now ({status}). Quick check still works offline; try Imla again later.' },
  noneInDocument: { ug: 'ھۆججەتتە ئىملا خاتالىقى تېپىلمىدى.', en: 'No spelling mistakes found in the document.' },
  noneOnPage: { ug: 'بۇ بەتتە ئىملا خاتالىقى تېپىلمىدى.', en: 'No spelling mistakes found on this page.' },
  found: { ug: '{n} خاتا سۆز ({count} قېتىم)', en: '{n} misspelled {words} ({count} {times})' },
  acrossPages: { ug: '، {n} بەتتە', en: ' across {n} pages' },
  onPage: { ug: '، {n}-بەتتە', en: ' on page {n}' },
  changedSince: { ug: 'تەكشۈرگەندىن كېيىن {n} سۆز ئۆزگەردى', en: '{n} {words} changed since the check' },
  notCheckedYet: { ug: 'بۇ بەتلەر تېخى تەكشۈرۈلمىدى', en: 'Not checked yet for these pages' },
  checkAgainLink: { ug: 'قايتا تەكشۈرۈش', en: 'check again' },
  pageWord: { ug: 'بەت', en: 'page' },
  replaceAll: { ug: '{n} يەردىكىنىڭ ھەممىسىنى ئالماشتۇرۇش', en: 'Replace all {n} occurrences' },
  replace: { ug: 'ئالماشتۇرۇش', en: 'Replace' },
  noSuggestion: { ug: 'تەۋسىيە يوق. تېكىستتە تۈزىتىڭ ياكى توغرا سۆز دەپ بەلگىلەڭ.', en: 'No suggestion. Correct it in the text, or mark it as a word.' },
  learn: { ug: 'بۇ توغرا سۆز: لۇغىتىمگە قوشۇش', en: 'It\u2019s a real word: add it to my dictionary' },
  ignore: { ug: 'ھازىرچە ئۆتكۈزۈۋېتىش', en: 'Ignore for now' },
  showMore: { ug: 'يەنە {n} نى كۆرسىتىش ({rest} دىن)', en: 'Show {n} more of {rest}' },
  footer: {
    ug: 'تەۋسىيە ھەممە يەردىكىنى ئالماشتۇرىدۇ، ئەمەلدىن قالدۇرغىلى بولىدۇ. ئىملا سانلىق مەلۇماتى: UyghurEdit++ ،',
    en: 'Suggestions replace every occurrence and can be undone. Spelling data: UyghurEdit++ via',
  },
  sources: {
    explicit: { ug: 'مەلۇم خاتالىق', en: 'Known misspelling' },
    script: { ug: 'ئوخشاش ھەرپ', en: 'Look-alike letter' },
    dictionary: { ug: 'لۇغەتتە يوق', en: 'Not in dictionary' },
  },
};

/** The on-device text check (quick, offline). */
export const textCheck = {
  title: { ug: 'تېكىست تەكشۈرۈش', en: 'Text check' },
  tabTitle: { ug: 'بۇ ئۈسكۈنىدە دەرھال، تورسىز تەكشۈرۈش: تونۇشتىكى خاتالىقلار ۋە تازىلاش', en: 'Instant check on this device, offline: likely recognition errors and clean-ups' },
  cleanups: { ug: '{n} تازىلاش', en: '{n} {cleanups}' },
  suggestions: { ug: '{n} تەۋسىيە', en: '{n} {suggestions}' },
  noIssues: { ug: 'مەسىلە تېپىلمىدى', en: 'No issues found' },
  encoding: { ug: 'كودلاش تازىلىقى', en: 'Encoding cleanup' },
  applyAll: { ug: 'ھەممىسىنى قوللىنىش', en: 'Apply all' },
  encodingSafe: { ug: 'بۇلار بىخەتەر: ھەر بىرى ئوخشاش ھەرپنىڭ باشقا كودى، شۇڭا ھېچنېمە يوقالمايدۇ.', en: 'These are safe: each is the same letter in a different encoding, so nothing can be lost.' },
  suggestionsHeading: { ug: 'تەۋسىيەلەر', en: 'Suggestions' },
  review: { ug: 'ھەر بىرىنى كۆرۈپ چىقىڭ — بۇلار پەرەز، تۈزىتىش ئەمەس. {n} سۆز بىلەن سېلىشتۇرۇلدى.', en: 'Review each one — these are guesses, not corrections. Checked against {n} words.' },
  addWord: { ug: 'بۇ سۆز توغرا — لۇغىتىمگە قوشۇش', en: 'This word is correct — add it to my dictionary' },
  ignore: { ug: 'ئۆتكۈزۈۋېتىش', en: 'Ignore' },
  confused: { ug: 'ئېھتىمال ئارىلاشقان: {reason}', en: 'Likely confused: {reason}' },
  more: { ug: '…يەنە {n} سى بار. ئاۋۋال بۇلارنى تۈزىتىپ قايتا تەكشۈرۈڭ.', en: '…and {n} more. Fix these first and re-check.' },
  starterNote: {
    ug: 'ئىچىدىكى ئۇيغۇرچە سۆز تىزىملىكى كىچىك، شۇڭا بىر سۆز بەلگىلەنسە خاتا دېگەنلىك ئەمەس. سىز تاللىمىسىڭىز ھېچنېمە ئۆزگەرمەيدۇ.',
    en: 'The bundled Uyghur word list is a small starter set, so a word being flagged does not mean it is wrong. Nothing changes unless you choose it.',
  },
  dictionary: { ug: 'شەخسىي لۇغەت', en: 'Personal dictionary' },
  learned: { ug: '{n} ئۆگىنىلگەن سۆز', en: '{n} learned {words}' },
  download: { ug: 'لۇغىتىمنى چۈشۈرۈش (ھەر قۇردا بىر سۆز)', en: 'Download my dictionary (one word per line)' },
  forget: { ug: 'ئۆگىنىلگەن سۆزلەرنىڭ ھەممىسىنى ئۇنتۇش', en: 'Forget all learned words' },
  forgetConfirm: { ug: 'ئۆگىنىلگەن سۆزلەرنىڭ ھەممىسىنى ئۇنتامسىز؟', en: 'Forget every learned word?' },
};

/** Notes and reasons from the spelling library, which writes them in English. */
export const spellNotes = {
  'ه is not a Uyghur letter; it is either ھ (the consonant h) or ە (the vowel e).': 'ه ئۇيغۇر ھەرپى ئەمەس؛ ئۇ يا ھ (ئۈزۈك تاۋۇش)، يا ە (سوزۇق تاۋۇش).',
  'ی is not a Uyghur letter; it is either ى (the vowel i) or ي (the consonant y).': 'ی ئۇيغۇر ھەرپى ئەمەس؛ ئۇ يا ى (سوزۇق تاۋۇش)، يا ي (ئۈزۈك تاۋۇش).',
  'Decomposed hamza should be the composed carrier ئ.': 'ئايرىم يېزىلغان ھەمزە بىر پۈتۈن ئ بولۇشى كېرەك.',
  '› is not used in Uyghur text; OCR commonly produces it for the Arabic comma ،.': '› ئۇيغۇرچىدا ئىشلىتىلمەيدۇ؛ تونۇش ئادەتتە پەش ، نىڭ ئورنىغا شۇنى چىقىرىدۇ.',
  'ة is Arabic; in Uyghur the ending is written ە or ت.': 'ة ئەرەبچە؛ ئۇيغۇرچىدا ئاخىرى ە ياكى ت يېزىلىدۇ.',
  'Arabic presentation forms folded to base letters.': 'ئەرەبچە شەكىل ھەرپلىرى ئاساسىي ھەرپكە ئۆزگەرتىلدى.',
  'Zero-width characters removed.': 'كۆرۈنمەس ھەرپلەر ئۆچۈرۈلدى.',
  'shared tooth skeleton, differing only in dots': 'گەۋدىسى ئوخشاش، پەقەت چېكىتى پەرقلىق',
  'shared body, differing in dots': 'گەۋدىسى ئوخشاش، چېكىتى پەرقلىق',
  'similar body, differing in dots': 'گەۋدىسى ئوخشىشىپ كېتىدۇ، چېكىتى پەرقلىق',
  'shared kaf skeleton, differing in stroke and dots': 'ك گەۋدىسى ئوخشاش، سىزىقى ۋە چېكىتى پەرقلىق',
  'waw with differing diacritics': 'ۋاۋ شەكلى، بەلگىسى پەرقلىق',
  'rounded vowels differing only in their dots': 'لەۋلەشكەن سوزۇق تاۋۇشلار، پەقەت چېكىتى پەرقلىق',
  'Arabic waw with hamza read for ۇ': 'ئەرەبچە ھەمزىلىك ۋاۋ ۇ دەپ ئوقۇلغان',
  'yeh-family vowels and glide': 'ي تۈركۈمىدىكى ھەرپلەر',
  'heh-family letters with similar contours': 'ھ تۈركۈمىدىكى ئوخشاش شەكىللىك ھەرپلەر',
  'ain-family bodies, differing in dots': 'غ تۈركۈمىدىكى گەۋدىلەر، چېكىتى پەرقلىق',
  'short descender bodies': 'ئاستىغا قىسقا چۈشىدىغان گەۋدىلەر',
  'bare vertical strokes': 'يالىڭاچ تىك سىزىقلار',
};

/** A library note in the interface language; unknown notes stay as written. */
export function spellNote(note, lang) {
  if (!note || lang !== 'ug') return note;
  if (spellNotes[note]) return spellNotes[note];
  const replaced = /^(.+) replaced with the Uyghur standard (.+)\.$/.exec(note);
  if (replaced) return `${replaced[1]} ئۇيغۇرچە ئۆلچەملىك ${replaced[2]} گە ئالماشتۇرۇلدى.`;
  const removed = /^(.+) removed\.$/.exec(note);
  if (removed) return `${removed[1]} ئۆچۈرۈلدى.`;
  return note;
}

/** The download menu. */
export const exportMenu = {
  download: { ug: 'چۈشۈرۈش', en: 'Download' },
  text: { ug: 'تېكىست \u2066(.txt)\u2069', en: 'Text (.txt)' },
  textAll: { ug: 'بارلىق {n} بەت', en: 'All {n} pages' },
  textPlain: { ug: 'ساپ UTF-8 تېكىست', en: 'Plain UTF-8 text' },
  formatted: { ug: 'فورماتلانغان تېكىست \u2066(.txt)\u2069', en: 'Formatted text (.txt)' },
  formattedHint: { ug: 'بۇ بەتنىڭ ئوقۇش نۇسخىسى · {mode}', en: 'Reading copy of this page · {mode}' },
  docx: { ug: '\u2066Word (.docx)\u2069', en: 'Word (.docx)' },
  docxHint: { ug: 'ماۋزۇ، ئابزاس ۋە جەدۋەللەر ساقلىنىدۇ', en: 'Headings, paragraphs and tables kept' },
  md: { ug: '\u2066Markdown (.md)\u2069', en: 'Markdown (.md)' },
  mdHint: { ug: 'جەدۋەللىك قۇرۇلمىلىق تېكىست', en: 'Structured text with tables' },
  pdf: { ug: 'ئىزدىگىلى بولىدىغان PDF', en: 'Searchable PDF' },
  pdfHint: { ug: 'بەت رەسىملىرى، ئاستىدا يوشۇرۇن تېكىست', en: 'Page images with a hidden text layer' },
  gt: { ug: 'مەشىق سانلىق مەلۇماتى \u2066(.zip)\u2069', en: 'Training data (.zip)' },
  gtHint: { ug: 'tesstrain ئۈچۈن قۇر رەسىملىرى + \u2066.gt.txt\u2069', en: 'Line images + .gt.txt for tesstrain' },
  gtNeedsOcr: { ug: 'ئاۋۋال تونۇڭ — سۆز ئورنى كېرەك', en: 'Run OCR first — needs word boxes' },
};

/** The word editor (fix words on the page image). */
export const wordEditor = {
  title: { ug: 'سۆز تەھرىرلىگۈچ', en: 'Word editor' },
  noGeometry: { ug: 'بۇ نەتىجىدە سۆزلەرنىڭ ئورنى يوق', en: 'No word positions in this result' },
  noGeometryHint: {
    ug: 'سۆز بويىچە تەھرىرلەش ئۈچۈن ئۈسكۈنىدىكى ماتور كېرەك — AI ئوقۇغاندا ھەر سۆزنىڭ رەسىمدىكى ئورنى بىلدۈرۈلمەيدۇ.',
    en: 'Word-level editing needs the on-device engine — AI transcriptions do not report where each word sits in the image.',
  },
  close: { ug: 'يېپىش', en: 'Close' },
  counts: { ug: '{words} سۆز · {low} ئىشەنچسىز', en: '{words} words · {low} uncertain' },
  editedCount: { ug: ' · {n} تۈزىتىلگەن', en: ' · {n} edited' },
  flagBelow: { ug: 'بۇنىڭدىن تۆۋەننى بەلگىلەش', en: 'Flag below' },
  editWord: { ug: '{word} سۆزىنى تەھرىرلەش', en: 'Edit word {word}' },
  prev: { ug: 'ئالدىنقى سۆز (Shift+Tab)', en: 'Previous word (Shift+Tab)' },
  next: { ug: 'كېيىنكى سۆز (Tab)', en: 'Next word (Tab)' },
  revertTo: { ug: '«{word}» غا قايتۇرۇش', en: 'Revert to "{word}"' },
  confidence: { ug: 'ئىشەنچ {n}%', en: '{n}% confidence' },
  was: { ug: ' · ئەسلى «{word}»', en: ' · was "{word}"' },
  jump: { ug: ' · Shift+Enter كېيىنكى ئىشەنچسىز سۆزگە ئۆتىدۇ', en: ' · Shift+Enter jumps to the next uncertain word' },
  clickAny: { ug: 'تۈزىتىش ئۈچۈن ھەرقانداق سۆزنى چېكىڭ.', en: 'Click any word to correct it.' },
  startUncertain: { ug: '{n} ئىشەنچسىز سۆزدىن باشلاش', en: 'Start with the {n} uncertain {words}' },
  noneUncertain: { ug: 'تۈزىتىش ئۈچۈن ھەرقانداق سۆزنى چېكىڭ. بۇ يەردە ئىشەنچسىز سۆز بەلگىلەنمىدى.', en: 'Click any word to correct it. Nothing here was flagged as uncertain.' },
  revertAll: { ug: 'ھەممىسىنى قايتۇرۇش', en: 'Revert all' },
  noChanges: { ug: 'تېخى ئۆزگەرتىش يوق', en: 'No changes yet' },
  changes: { ug: '{n} ئۆزگەرتىش', en: '{n} {changes}' },
  apply: { ug: 'تېكىستكە قوللىنىش', en: 'Apply to text' },
};

/** The AI second reading. {name} is the provider's label. */
export const aiCopy = {
  tabTitle: { ug: 'AI مودېلىنىڭ ئىككىنچى قېتىم ئوقۇشى', en: 'A second reading by an AI model' },
  unreliable: { ug: 'بۇ نەتىجە ئىشەنچسىزدەك كۆرۈنىدۇ.', en: 'This result looks unreliable.' },
  unreliableHint: {
    ug: '{name} قول يازمىسى ۋە بۇزۇلغان سكانېرلارنى ئۈسكۈنىدىكى ماتوردىن كۆپ ياخشى ئوقۇيدۇ.',
    en: '{name} reads handwriting and damaged scans far better than the on-device engine.',
  },
  secondOpinion: { ug: 'توغرا چىقمىدىمۇ؟ {name} دا قايتا ئوقۇتۇپ بېقىڭ.', en: 'Not quite right? Try a second opinion from {name}.' },
  reading: { ug: 'ئوقۇۋاتىدۇ…', en: 'Reading…' },
  improve: { ug: 'AI بىلەن ياخشىلاش', en: 'Improve with AI' },
  sends: { ug: 'بۇ رەسىم {name} غا ئەۋەتىلىدۇ. ھېچنېمە ساقلانمايدۇ.', en: 'Sends this image to {name} for transcription. Nothing is stored.' },
  quota: { ug: 'بۈگۈن {left} / {limit} قېتىم AI ئوقۇش قالدى', en: '{left} / {limit} AI reads left today' },
  resets: { ug: '{time} دا يېڭىلىنىدۇ', en: 'Resets {time}' },
  empty: { ug: 'مودېل بۇ رەسىمدىن ئوقۇغىلى بولىدىغان تېكىست تاپالمىدى.', en: 'The model could not find any readable text in this image.' },
  unreachable: { ug: 'ئوقۇش مۇلازىمىتىگە ئۇلانغىلى بولمىدى.', en: 'Could not reach the transcription service.' },
};

/** English plural: `plural(n, 'word')` → word / words. */
export function plural(n, word, many = `${word}s`) {
  return n === 1 ? word : many;
}

/** Find and replace. */
export const findCopy = {
  tab: { ug: 'ئىزدەش', en: 'Find' },
  tabTitle: { ug: 'تېكىستتىن ئىزدەش ۋە ئالماشتۇرۇش (Ctrl+F)', en: 'Find and replace in the text (Ctrl+F)' },
  find: { ug: 'ئىزدەيدىغان سۆز', en: 'Find' },
  replaceWith: { ug: 'بۇنىڭغا ئالماشتۇرۇش', en: 'Replace with' },
  matchCase: { ug: 'چوڭ-كىچىك ھەرپنى پەرقلەندۈرۈش', en: 'Match case' },
  matchCaseHint: { ug: 'لاتىن ۋە كىرىل يېزىقى ئۈچۈن', en: 'For Latin and Cyrillic script' },
  wholeWord: { ug: 'پۈتۈن سۆز', en: 'Whole word' },
  scope: { ug: 'ئىزدەش دائىرىسى', en: 'Where to look' },
  allPages: { ug: 'بارلىق {n} بەت', en: 'All {n} pages' },
  thisPage: { ug: 'بۇ بەت', en: 'This page' },
  none: { ug: 'تېپىلمىدى', en: 'Not found' },
  count: { ug: '{n} تېپىلدى', en: '{n} found' },
  countPages: { ug: '{n} تېپىلدى، {p} بەتتە', en: '{n} found on {p} pages' },
  position: { ug: '{i} / {n}', en: '{i} of {n}' },
  prev: { ug: 'ئالدىنقىسى', en: 'Previous' },
  next: { ug: 'كېيىنكىسى', en: 'Next' },
  replace: { ug: 'ئالماشتۇرۇش', en: 'Replace' },
  replaceAll: { ug: 'ھەممىسىنى ئالماشتۇرۇش', en: 'Replace all' },
  replaced: { ug: '{n} يەردە ئالماشتۇرۇلدى. «ئەمەلدىن قالدۇرۇش» بىلەن قايتۇرغىلى بولىدۇ.', en: 'Replaced {n}. Undo brings it back.' },
  hint: {
    ug: 'OCR تېكىستىدىن ئىزدەيدۇ. بىر خاتالىق كۆپ بەتتە تەكرارلانسا، ھەممىسىنى بىراقلا تۈزىتىڭ.',
    en: 'Searches the OCR text. When the same mistake repeats on many pages, fix it everywhere at once.',
  },
};

/** Compare: lines of the text linked to the page. */
export const lineLinkCopy = {
  toggle: { ug: 'قۇرلارنى باغلاش', en: 'Link lines' },
  toggleTitle: {
    ug: 'تازىلانغان بەتتە قۇرلارنى كۆرسىتىش: تېكىستتىكى قۇرنى چەكسىڭىز بەتتە، بەتتىكى قۇرنى چەكسىڭىز تېكىستتە كۆرۈنىدۇ',
    en: 'Show the lines on the cleaned page: click a line in the text to see it on the page, or a line on the page to find it in the text',
  },
  hint: { ug: 'قۇرنى چېكىپ تېكىستتىن تېپىڭ', en: 'Click a line to find it in the text' },
  line: { ug: '{n}-قۇر', en: 'Line {n}' },
  notInText: { ug: 'بۇ قۇر تېكىستتە تېپىلمىدى (ئۆچۈرۈلگەن ياكى كۆپ ئۆزگەرتىلگەن بولۇشى مۇمكىن).', en: 'This line was not found in the text (it may have been deleted or changed a lot).' },
};

/** Saved work and review marks. */
export const jobsCopy = {
  continueTitle: { ug: 'قالغان يەردىن داۋاملاشتۇرۇش', en: 'Continue where you left off' },
  continueHint: { ug: 'ئىشىڭىز بۇ ئۈسكۈنىدە ئاپتوماتىك ساقلىنىدۇ.', en: 'Your work is saved on this device automatically.' },
  continue: { ug: 'داۋاملاشتۇرۇش', en: 'Continue' },
  remove: { ug: 'ساقلانغان ئىشنى ئۆچۈرۈش', en: 'Remove saved work' },
  removeConfirm: { ug: '«{name}» نىڭ ساقلانغان ئىشىنى ئۆچۈرەمسىز؟', en: 'Remove the saved work for “{name}”?' },
  summary: { ug: '{read} / {pages} بەت ئوقۇلدى · {reviewed} تەكشۈرۈلدى', en: '{read} of {pages} pages read · {reviewed} reviewed' },
  summaryOne: { ug: 'بىر بەت', en: 'One page' },
  savedAgo: { ug: 'ساقلانغان ۋاقتى: {time}', en: 'Saved {time}' },
  opening: { ug: 'ساقلانغان ئىش ئېچىلىۋاتىدۇ…', en: 'Opening saved work…' },
  openFailed: { ug: 'ساقلانغان ئىشنى ئاچقىلى بولمىدى.', en: 'Could not open the saved work.' },
  saved: { ug: 'بۇ ئۈسكۈنىدە ساقلاندى', en: 'Saved on this device' },
  saveFailed: { ug: 'ساقلىغىلى بولمىدى (ساقلاش بوشلۇقى تولغان بولۇشى مۇمكىن)', en: 'Could not save (storage may be full)' },
  markReviewed: { ug: 'تەكشۈرۈلدى دەپ بەلگىلەش', en: 'Mark as reviewed' },
  reviewed: { ug: 'تەكشۈرۈلدى', en: 'Reviewed' },
  reviewedTitle: { ug: 'بۇ بەتنى تەكشۈرۈپ بولدىڭىزمۇ؟ بەلگىلىسىڭىز، بەتلەر تىزىملىكىدە ✓ كۆرۈنىدۇ.', en: 'Done checking this page? Marked pages show a ✓ in the page list.' },
  nextUnreviewed: { ug: 'تەكشۈرۈلمىگەن كېيىنكى بەت', en: 'Next unreviewed page' },
  reviewedCount: { ug: '{n} / {total} تەكشۈرۈلدى', en: '{n} of {total} reviewed' },
};

/** The page strip of a multi-page document. */
export const pageStripCopy = {
  pages: { ug: '{n} بەت', en: '{n} pages' },
  done: { ug: '{n} / {total} ئوقۇلدى', en: '{n}/{total} done' },
  noText: { ug: '{n} بەتتە تېكىست يوق', en: '{n} with no text' },
  list: { ug: 'بەتلەر', en: 'Pages' },
  failed: { ug: '{name} — ئوقۇغىلى بولمىدى', en: '{name} — could not be read' },
  empty: { ug: '{name} — تېكىست تېپىلمىدى', en: '{name} — no text found' },
  reviewed: { ug: '{name} — تەكشۈرۈلدى', en: '{name} — reviewed' },
};

/** The book scanner (camera, page after page). */
export const scannerCopy = {
  title: { ug: 'بەت سكانېرلاش', en: 'Scan pages' },
  hint: { ug: 'بەتنى رامكىغا كىرگۈزۈپ، كۇنۇپكىنى بېسىڭ. كېيىنكى بەتنى ئېچىپ، يەنە بېسىڭ.', en: 'Fit the page in the frame and press the button. Turn the page and press again.' },
  pageFound: { ug: 'بەت تېپىلدى', en: 'Page found' },
  capture: { ug: 'رەسىمگە ئېلىش', en: 'Take photo' },
  retakeHint: { ug: '{n}-بەتنى قايتا ئالىدۇ', en: 'Retaking page {n}' },
  cancelRetake: { ug: 'قايتا ئېلىشنى بىكار قىلىش', en: 'Cancel retake' },
  retake: { ug: 'قايتا ئېلىش', en: 'Retake' },
  remove: { ug: 'بۇ بەتنى ئۆچۈرۈش', en: 'Remove this page' },
  earlier: { ug: 'ئالدىغا يۆتكەش', en: 'Move earlier' },
  later: { ug: 'كەينىگە يۆتكەش', en: 'Move later' },
  page: { ug: '{n}-بەت', en: 'Page {n}' },
  done: { ug: 'تامام · {n}', en: 'Done ({n})' },
  doneTitle: { ug: '{n} بەت بىلەن داۋاملاشتۇرۇش', en: 'Continue with {n} pages' },
  close: { ug: 'يېپىش', en: 'Close' },
  discardConfirm: { ug: 'ئېلىنغان {n} بەتنى تاشلامسىز؟', en: 'Discard the {n} pages taken?' },
  starting: { ug: 'كامېرا ئېچىلىۋاتىدۇ…', en: 'Starting the camera…' },
  noCamera: {
    ug: 'بۇ يەردە كامېرانى بىۋاسىتە ئاچقىلى بولمىدى. تېلېفوننىڭ كامېراسى بىلەن بىر-بىرلەپ رەسىمگە ئالالايسىز.',
    en: 'The camera could not be opened here. You can still take the pages one by one with your phone’s camera.',
  },
  addPhoto: { ug: 'بەتنى رەسىمگە ئېلىش', en: 'Photograph a page' },
  straightenNote: { ug: 'ئوقۇغاندا بەتلەر ئاپتوماتىك تۈزلىنىدۇ.', en: 'Pages are straightened automatically when they are read.' },
  name: { ug: 'سكانېر {date}', en: 'Scan {date}' },
};

/** Automatic post-OCR correction with the word list. */
export const autocorrectCopy = {
  label: { ug: 'ئاپتوماتىك تۈزىتىش', en: 'Fix OCR slips automatically' },
  hint: { ug: 'ئوقۇغاندىن كېيىن، خاتا ئوقۇلغان ھەرپلەرنى سۆز تىزىملىكى بىلەن تۈزىتىدۇ', en: 'After reading, fixes misread letters with a Uyghur word list' },
  on: { ug: 'ئوچۇق', en: 'On' },
  off: { ug: 'تاقاق', en: 'Off' },
  legendCorrected: { ug: 'ئاپتوماتىك تۈزىتىلدى', en: 'Corrected automatically' },
  legendUncertain: { ug: 'ئېنىق تۈزىتىش يوق', en: 'No clear correction' },
  legendHint: { ug: 'سۆزنى چېكىپ ئەسلىنى ۋە تەۋسىيەلەرنى كۆرۈڭ', en: 'Click a word to see the original and suggestions' },
  undoAll: { ug: 'ئاپتوماتىك تۈزىتىشلەرنىڭ ھەممىسىنى قايتۇرۇش', en: 'Undo all automatic corrections' },
  markCorrected: { ug: 'ئاپتوماتىك تۈزىتىلدى: OCR «{word}» دەپ ئوقۇغان', en: 'Corrected automatically: OCR read “{word}”' },
  markUncertain: { ug: 'سۆز تىزىملىكىدە يوق · تەۋسىيەلەرنى كۆرۈش', en: 'Not in the word list · see suggestions' },
  ocrRead: { ug: 'OCR ئوقۇغىنى', en: 'OCR read' },
  changedTo: { ug: 'تۈزىتىلگىنى', en: 'Changed to' },
  undo: { ug: 'ئەسلىگە قايتۇرۇش', en: 'Undo' },
  otherSuggestions: { ug: 'باشقا تەۋسىيەلەر', en: 'Other suggestions' },
  notInList: { ug: 'بۇ سۆز سۆز تىزىملىكىدە يوق، ئېنىق تۈزىتىشىمۇ يوق.', en: 'This word is not in the word list, and has no clear correction.' },
  suggestions: { ug: 'تەۋسىيەلەر', en: 'Suggestions' },
  noSuggestions: { ug: 'تەۋسىيە يوق.', en: 'No suggestions.' },
  keep: { ug: 'ئۆز پېتى قالدۇرۇش', en: 'Keep as it is' },
  close: { ug: 'يېپىش', en: 'Close' },
  unsureTitle: { ug: '{n}% ئىشەنچ بىلەن ئوقۇلدى · تېكىستتە تۈزىتىش ئۈچۈن چېكىڭ', en: 'Read with {n}% confidence · click to fix it in the text' },
  spellingTitle: { ug: 'ئىملا تىزىملىكىدە كۆرسىتىش', en: 'Show in the spelling list' },
};
