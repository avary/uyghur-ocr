import { useEffect, useRef } from 'react';
import { useDialogFocus } from './ui/useDialogFocus';
import {
  X, Upload, SlidersHorizontal, ScanText, PencilLine, SpellCheck, BookOpenText, Languages, FileDown,
  Sparkles, WifiOff, Lightbulb, ScanLine, Wand2, Newspaper, Feather, Undo, Redo, Undo2, ImagePlus,
  Camera, FileText, Keyboard, History, ArrowRight, Crop, Columns2, Highlighter, Eye, Zap, BookPlus, Globe, Search, Rows3, Save, CheckCircle,
} from 'lucide-react';
import { T, useT } from '../i18n/language';

/**
 * The feature guide, opened from the header (#guide) or from a "What is
 * this?" link (#guide-<section>).
 *
 * In the interface language, one language at a time. The Uyghur is a DRAFT
 * for review by a native speaker, like the other Uyghur labels in the app.
 * The samples of the reading formats are Uyghur text in either language.
 */

/** One step in the quick start. */
const QUICK_START = [
  { icon: Upload, ug: 'رەسىم ياكى PDF يۈكلەڭ', en: 'Upload a photo, scan or PDF' },
  { icon: ScanText, ug: '«تېكىست ئېلىش» نى بېسىڭ', en: 'Press “Extract text”' },
  { icon: PencilLine, ug: 'خاتالىقنى تۈزىتىڭ', en: 'Fix any mistakes' },
  { icon: FileDown, ug: 'چۈشۈرۈڭ ياكى كۆچۈرۈڭ', en: 'Download or copy' },
];

const READING_MODES = [
  {
    icon: ScanLine,
    ug: 'ئەسلى',
    en: 'Original',
    whatUg: 'تېكىست رەسىمدىكىدەك قۇرمۇقۇر قالىدۇ. تۈزىتىش ئۈچۈن ئەڭ ياخشى.',
    whatEn: 'Line for line, exactly as recognised. Best for correcting.',
    sample: 'ئادەم بۇ دۇنيادا ياخشىراق\nياشىشى ئۈچۈن چوقۇم ئوقۇ-\nشى كېرەك.',
  },
  {
    icon: Wand2,
    ug: 'ئاپتوماتىك',
    en: 'Auto',
    whatUg: 'ماقالىنى ئابزاسقا قوشىدۇ، شېئىرنى ئۆز پېتى قالدۇرىدۇ. ئېنىق بولمىسا ئۆزگەرتمەيدۇ.',
    whatEn: 'Joins clear prose, keeps verse and anything it is unsure of.',
    sample: null,
  },
  {
    icon: Newspaper,
    ug: 'ماقالە / ھېكايە',
    en: 'Article / Story',
    whatUg: 'قۇرلارنى ئابزاسقا ئۇلايدۇ، قۇر ئاخىرىدىكى سىزىقچىنى ئېلىۋېتىدۇ.',
    whatEn: 'Joins wrapped lines into paragraphs and removes line-end hyphens.',
    sample: 'ئادەم بۇ دۇنيادا ياخشىراق ياشىشى ئۈچۈن چوقۇم ئوقۇشى كېرەك.',
  },
  {
    icon: Feather,
    ug: 'شېئىر',
    en: 'Poem',
    whatUg: 'ھەر مىسرا ۋە كۇپلېتلار ئارىسىدىكى بوشلۇق ساقلىنىدۇ.',
    whatEn: 'Keeps every verse line and the gaps between stanzas.',
    sample: 'ئەقىل كۆركى تىلدۇر، بۇ تىل كۆركى سۆز،\nكىشى كۆركى يۈزدۇر، بۇ يۈز كۆركى كۆز.',
  },
];

const SECTIONS = [
  {
    id: 'upload',
    icon: Upload,
    ug: 'يۈكلەش',
    en: 'Upload',
    items: [
      { icon: ImagePlus, ug: 'رەسىمنى سۆرەپ تاشلاڭ، تاللاڭ ياكى Ctrl+V بىلەن چاپلاڭ. باش بەتتە چاپلىسىڭىزمۇ بولىدۇ.', en: 'Drag an image in, choose one, or paste it with Ctrl+V, even on the home page.' },
      { icon: Camera, ug: '«كامېرا» كىتاب سكانېرىنى ئاچىدۇ: بەتنى رامكىغا كىرگۈزۈپ بېسىڭ، بەتنى ئېچىپ يەنە بېسىڭ. بەتلەرنى رەتلەش، ئۆچۈرۈش ياكى قايتا ئېلىش مۇمكىن؛ «تامام» نى باسسىڭىز ھەممىسى بىر ھۆججەت بولىدۇ.', en: 'Camera opens the book scanner: frame the page and press, turn the page and press again. Reorder, remove or retake pages; Done makes them one document.' },
      { icon: FileText, ug: 'PDF ياكى بىر قانچە رەسىم يۈكلىسىڭىز، ھەر بىرى ئايرىم بەت بولىدۇ. «بۇ بەت» ياكى «بارلىق بەتلەر» نى ئوقۇيالايسىز؛ [ ۋە ] بىلەن بەت ئالماشتۇرىسىز.', en: 'A PDF or several images become pages. Read This page or All pages; [ and ] move between them.' },
    ],
  },
  {
    id: 'cleanup',
    icon: SlidersHorizontal,
    ug: 'رەسىم قوراللىرى',
    en: 'Image Tools',
    items: [
      { icon: Crop, ug: '«بەتنى تۈزلەش»: يانتۇ تارتىلغان بەتنى تېپىپ، قىرلىرىنى كېسىپ تۈز قىلىدۇ. تېلېفون سۈرىتى ئۈچۈن ئەڭ مۇھىم. ئۇ ئاپتوماتىك ئوچۇق.', en: 'Straighten page finds a page photographed at an angle, crops it and flattens it. It matters most for phone photos, and is on by default.' },
      { ug: 'ئۇيغۇرچە ئۈچۈن «ئاپتوماتىك» ھالىتىدە قالدۇرۇڭ: يېڭى ئوقۇغۇچ رەسىمنى ئۆز پېتى ئوقۇيدۇ. «سكانېر»، «سۈرەت» ۋە «ئېكران» رەسىمنى ئاۋۋال تازىلاپ، كونا ماتور بىلەن ئوقۇيدۇ؛ ئۇلار باشقا تىللاردا پايدىلىق.', en: 'Keep Auto for Uyghur: the new reader takes the picture as it is. Scan, Photo and Screen clean the picture first and read it with the older engine; they help with other languages.' },
      { icon: SpellCheck, ug: '«ئاپتوماتىك تۈزىتىش»: ئوقۇغاندىن كېيىن، خاتا ئوقۇلغان ھەرپلەرنى ئۇيغۇرچە سۆز تىزىملىكى بىلەن تۈزىتىدۇ. تۈزىتىلگەن سۆزلەر «خاتا سۆزلەر» دا يېشىل كۆرۈنىدۇ؛ چېكىپ ئەسلىنى كۆرۈپ، قايتۇرالايسىز. ھازىرچە كۆڭۈلدىكى ھالىتى تاقاق.', en: 'Fix OCR slips automatically: after reading, fixes misread letters with a Uyghur word list. Corrected words show in green under Flagged words; click one to see the original and undo it. Off by default for now.' },
      { ug: 'يورۇقلۇق، سېلىشتۇرما ۋە ئايلاندۇرۇشنى قولدا تەڭشىگىلى بولىدۇ. «تونۇش قورالى كۆرىدىغىنى» دا تازىلانغان رەسىمنى كۆرەلەيسىز.', en: 'Brightness, contrast and rotation can be set by hand. “What the OCR engine sees” shows the cleaned image.' },
    ],
  },
  {
    id: 'read',
    icon: ScanText,
    ug: 'تېكىست ئېلىش',
    en: 'Extract text',
    items: [
      { ug: 'تونۇش پۈتۈنلەي ئۈسكۈنىڭىزدە بولىدۇ: رەسىم ھېچقاياققا يوللانمايدۇ.', en: 'Recognition runs on your device: your image is not uploaded anywhere.' },
      { ug: 'ئۇيغۇرچە، ئەرەبچە، ئىنگلىزچە ۋە باشقا تىللارنى تونۇيدۇ. ئاۋۋال تېكىستنىڭ تىلىنى تاللاڭ.', en: 'Reads Uyghur, Arabic, English and more. Choose the language of the text first.' },
      { icon: Crop, ug: '«بىر قىسمىنى تاللاش»: بەتنىڭ پەقەت بىر بۆلىكىنى ئوقۇماقچى بولسىڭىز، ئۇنى بەت ئۈستىدە سىزىپ تاللاڭ.', en: 'Select an area to read: drag on the page to read only one part of it, such as a column or a caption.' },
      { ug: 'ئىستونلار، جەدۋەللەر، گېزىت بەتلىرى ۋە كىتابتىن تارتىلغان سۈرەتلەرمۇ ئوقۇلىدۇ. ھەر بىر ئۇيغۇرچە بەت ئىككى قېتىم ئوقۇلىدۇ: ئىككىنچى قېتىمدا شۇ بەتنىڭ خەت نۇسخىسى ئېتىبارغا ئېلىنىدۇ.', en: 'Columns, tables, newspaper pages and photos of open books are read, too. Every Uyghur page is read twice: the second time with what the first showed about its typeface.' },
    ],
  },
  {
    id: 'view',
    icon: Columns2,
    ug: 'تېكىست ۋە بەتنى كۆرۈش',
    en: 'See the text and the page',
    items: [
      { icon: Columns2, ug: '«سېلىشتۇرۇش»: بەت رەسىمى بىلەن تېكىست يانمۇيان چىقىدۇ؛ رەسىمگە قاراپ تۇرۇپ تېكىستنى تۈزىتەلەيسىز.', en: 'Compare puts the page image beside the text, so you can correct the text while looking at the page.' },
      { icon: Rows3, ug: '«قۇرلارنى باغلاش»: سېلىشتۇرۇشتا تېكىستتىكى قۇرنى چەكسىڭىز، ئۇ بەتتە يورۇتۇلىدۇ؛ بەتتىكى قۇرنى چەكسىڭىز، تېكىستتە تاللىنىدۇ.', en: 'Link lines: in Compare, click a line of the text to light it up on the page, or click a line on the page to select it in the text.' },
      { icon: Highlighter, ug: '«خاتا سۆزلەر»: سېرىق سۆزلەر ئىشەنچسىز ئوقۇلغان، قىزىل سۆزلەر ئىملا خاتالىقى. سۆزنى چېكىپ تېكىستتىن تېپىڭ.', en: 'Flagged words: amber words were read with low confidence, red ones are misspelled. Click a word to find it in the text.' },
      { icon: Eye, ug: '«ئەسلى رەسىم»: يۈكلىگەن رەسىمنى چوڭ كۆرسىتىدۇ.', en: 'Original image shows the page you uploaded, large.' },
    ],
  },
  {
    id: 'edit',
    icon: PencilLine,
    ug: 'تەھرىرلەش',
    en: 'Edit',
    items: [
      { icon: PencilLine, ug: '«تېكىست» بەتكۈچىدە تېكىستنى چېكىپ، خۇددى خاتىرە دەپتىرىدەك بىۋاسىتە يېزىڭ.', en: 'On the Text tab, click the text and type, like any text editor.' },
      { icon: Search, ug: '«ئىزدەش» (Ctrl+F): بىر سۆزنى ھەممە بەتتىن تېپىپ، بىراقلا ئالماشتۇرالايسىز. «پۈتۈن سۆز» پەقەت ئايرىم سۆزنى تاپىدۇ.', en: 'Find (Ctrl+F) finds a word on every page and replaces it in one go. Whole word skips longer words that contain it.' },
      { icon: Undo, ug: '«ئەمەلدىن قالدۇرۇش» ئاخىرقى ئۆزگەرتىشنى بىكار قىلىدۇ؛ «قايتا ئىشلىتىش» ئۇنى قايتۇرىدۇ.', en: 'Undo takes back the last change; Redo brings it back.' },
      { icon: ScanText, ug: '«رەسىم ئۈستىدە تۈزىتىش»: ھەر بىر سۆز رەسىمدىكى ئورنى بىلەن كۆرسىتىلىدۇ؛ ئىشەنچسىز سۆزلەر رەڭلىك.', en: 'Fix on image shows every word on the page; doubtful words are highlighted.' },
      { icon: Undo2, ug: '«ئەسلى نەتىجىگە قايتۇرۇش» بارلىق تۈزىتىشنى ئۆچۈرۈپ، تونۇلغان تېكىستنى قايتۇرىدۇ.', en: 'Restore discards your edits and brings back the recognised text.' },
    ],
  },
  {
    id: 'check',
    icon: SpellCheck,
    ug: 'ئىملا ۋە تېكىست تەكشۈرۈش',
    en: 'Spelling and text check',
    items: [
      { icon: SpellCheck, ug: '«ئىملا تەكشۈرۈش»: سۆزلەرنى ئىملانىڭ 441 مىڭ سۆزلۈك لۇغىتى بىلەن تەكشۈرىدۇ. تور كېرەك؛ پەقەت سۆزلەر ئەۋەتىلىدۇ، رەسىم ئەۋەتىلمەيدۇ.', en: 'Spelling check compares the words with Imla’s 441,000-word dictionary. It needs a connection; only the words are sent, never the image.' },
      { ug: 'تەۋسىيەنى چەكسىڭىز، شۇ سۆز ھەممە يەردە ئالماشتۇرۇلىدۇ؛ ئەمەلدىن قالدۇرغىلى بولىدۇ.', en: 'Choosing a suggestion replaces the word everywhere it appears, and can be undone.' },
      { icon: Zap, ug: '«تېز تەكشۈرۈش»: تورسىز، ئۈسكۈنىدىلا ئىشلەيدۇ. OCR دا ئوخشاش كۆرۈنىدىغان ھەرپلەرنى (ە/ھ، ى/ي، ۇ/ۈ) ۋە كودلاش خاتالىقلىرىنى تاپىدۇ.', en: 'Quick check works offline, on your device. It finds letters OCR confuses (ە/ھ, ى/ي, ۇ/ۈ) and encoding slips.' },
      { icon: BookPlus, ug: 'توغرا سۆزنى شەخسىي لۇغىتىڭىزگە قوشسىڭىز، ئۇ قايتا بەلگىلەنمەيدۇ.', en: 'Add a correct word to your own dictionary and it will not be flagged again.' },
    ],
  },
  {
    id: 'reading',
    icon: BookOpenText,
    ug: 'ئوقۇش شەكلى',
    en: 'Reading format',
    intro: {
      ug: 'كىتاب بېتىدە قۇرلار بەت كەڭلىكىدە ئۈزۈلىدۇ. بۇ ئىقتىدار ئوقۇشقا قۇلايلىق نۇسخا تەييارلايدۇ؛ ئەسلى تېكىست ئۆزگەرمەيدۇ. ئوقۇش نۇسخىسىنى بىۋاسىتە تەھرىرلىگىلى بولىدۇ، «قۇر ئۇلاش ياكى ئايرىش» بىلەن ھەر بىر قۇر ئاخىرىنى ئۆزىڭىز بەلگىلىيەلەيسىز.',
      en: 'A printed page breaks lines at the edge of the page. This makes a reading copy that flows; the recognised text itself is not changed. You can type in the reading copy, and Join or keep breaks lets you decide each line end yourself.',
    },
    modes: true,
  },
  {
    id: 'script',
    icon: Languages,
    ug: 'يېزىق ئالماشتۇرۇش',
    en: 'Change script',
    items: [
      { ug: 'نەتىجىنى ئەرەب يېزىقى (UEY)، لاتىن يېزىقى (ULY) ياكى كىرىل يېزىقى (USY) دا كۆرسىتەلەيسىز.', en: 'Show the result in Arabic (UEY), Latin (ULY) or Cyrillic (USY) script.' },
    ],
  },
  {
    id: 'export',
    icon: FileDown,
    ug: 'چۈشۈرۈش',
    en: 'Export',
    items: [
      { ug: 'تېكىست \u2066(.txt)\u2069: ئاددىي تېكىست. ئوقۇش شەكلى تاللانغان بولسا، فورماتلانغان تېكىستنىمۇ چۈشۈرگىلى بولىدۇ.', en: 'Text (.txt): plain text. With a reading format chosen, the formatted text can be downloaded too.' },
      { ug: '\u2066Word (.docx)\u2069 ۋە Markdown: ماۋزۇ، ئابزاس ۋە جەدۋەل ساقلىنىدۇ.', en: 'Word (.docx) and Markdown: headings, paragraphs and tables kept.' },
      { ug: 'ئىزدىگىلى بولىدىغان PDF: بەت رەسىمى ئۆز پېتى، ئەمما ئىچىدىن ئىزدىگىلى ۋە كۆچۈرگىلى بولىدۇ.', en: 'Searchable PDF: looks like the scan, but you can search and copy its text.' },
      { ug: 'مەشىق سانلىق مەلۇماتى: OCR مودېلىنى تەربىيىلەش ئۈچۈن قۇر رەسىملىرى ۋە تۈزىتىلگەن تېكىستى.', en: 'Training data: line images with their corrected text, for improving the OCR model.' },
    ],
  },
  {
    id: 'ai',
    icon: Sparkles,
    ug: 'AI بىلەن ئوقۇش',
    en: 'Read with AI',
    items: [
      { ug: 'بەت ناچار ئوقۇلسا، AI ئارقىلىق قايتا ئوقۇتۇش تاللىمىسى چىقىدۇ. ئۇ پەقەت سىز باسقاندا ئىشلەيدۇ، رەسىمنى ئەۋەتىدۇ ۋە تور تەلەپ قىلىدۇ.', en: 'When a page reads poorly you are offered an AI read. It only runs when you press it, sends the image, and needs a connection.' },
    ],
  },
  {
    id: 'offline',
    icon: WifiOff,
    ug: 'تىل، تورسىز ۋە تارىخ',
    en: 'Language, offline and history',
    items: [
      { icon: Globe, ug: 'بەتنىڭ ئۈستىدىكى «ئۇ | EN» بىلەن كۆرۈنمە يۈز تىلىنى ئۇيغۇرچە ياكى ئىنگلىزچىگە ئالماشتۇرۇڭ. تاللىشىڭىز ئېسىدە قالىدۇ.', en: 'Switch the interface between Uyghur and English with ئۇ | EN at the top. Your choice is remembered.' },
      { icon: WifiOff, ug: 'بىر قېتىم ئاچقاندىن كېيىن، تورسىزمۇ ئىشلەيدۇ. ئۇنى ئەپ سۈپىتىدە ئورنىتالايسىز.', en: 'After the first visit it works offline, and can be installed as an app.' },
      { icon: Save, ug: 'ئىشىڭىز ئۈسكۈنىڭىزدە ئاپتوماتىك ساقلىنىدۇ. بەتنى تاقىسىڭىزمۇ، كېيىن «قالغان يەردىن داۋاملاشتۇرۇش» تىن ئېچىپ، ئۇزۇن كىتابنى بىرنەچچە كۈندە تۈگىتەلەيسىز.', en: 'Your work is saved on your device as you go. Close the tab and pick it up later from “Continue where you left off”, so a long book can take several days.' },
      { icon: CheckCircle, ug: '«تەكشۈرۈلدى دەپ بەلگىلەش» بىلەن تۈگىگەن بەتلەرنى بەلگىلەڭ؛ «تەكشۈرۈلمىگەن كېيىنكى بەت» قالغىنىغا ئاپىرىدۇ.', en: 'Mark as reviewed tracks the pages you have finished; Next unreviewed page takes you to the rest.' },
      { icon: History, ug: 'ئىلگىرىكى نەتىجىلەر «تارىخ» تا ساقلىنىدۇ (پەقەت ئۈسكۈنىڭىزدە).', en: 'Past results are kept in History, on your device only.' },
      { icon: Keyboard, ug: 'قىسقا كۇنۇپكىلارنى كۆرۈش ئۈچۈن ? نى بېسىڭ.', en: 'Press ? to see the keyboard shortcuts.' },
    ],
  },
];

const TIPS = [
  { ug: 'بەتنى تۈز ۋە يورۇق يەردە رەسىمگە ئېلىڭ؛ سايە چۈشمىسۇن.', en: 'Photograph the page flat and in even light, without shadows.' },
  { ug: 'بىر رەسىمدە بىر بەت بولسۇن، بەتنىڭ ھەممىسى كۆرۈنسۇن.', en: 'One page per photo, with the whole page in frame.' },
  { ug: 'خەت ئۇششاق بولسا، يېقىنراق ئېلىڭ.', en: 'If the print is small, move closer.' },
  { ug: 'بەت ئارقا كۆرۈنۈشتىن ئېنىق ئايرىلىپ تۇرسا، «بەتنى تۈزلەش» ياخشىراق ئىشلەيدۇ.', en: 'Straighten page works best when the page stands out clearly from what is behind it.' },
];

const GUIDE = {
  title: { ug: 'قوللانما', en: 'Guide' },
  close: { ug: 'تاقاش', en: 'Close' },
  start: { ug: 'تۆت قەدەمدە باشلاڭ', en: 'Start in four steps' },
  contents: { ug: 'قوللانما مۇندەرىجىسى', en: 'Guide contents' },
  tips: { ug: 'ياخشى نەتىجە ئۈچۈن', en: 'For the best results' },
  go: { ug: 'باشلايلى', en: 'Get started' },
};

/** A Uyghur sample of a reading format, the same in either language. */
const SAMPLE_CLASS = 'uyghur-text mt-3 whitespace-pre-wrap rounded-lg p-3 text-sm leading-relaxed font-[inherit] text-right';

export default function Guide({ section, darkMode, onClose, onSection }) {
  const t = useT();
  const panelRef = useRef(null);
  useDialogFocus(panelRef);

  // Jump to the asked-for section, and close on Escape.
  useEffect(() => {
    const target = section ? document.getElementById(`guide-${section}`) : null;
    if (target) target.scrollIntoView({ block: 'start' });
    else panelRef.current?.scrollTo({ top: 0 });
    panelRef.current?.focus();
  }, [section]);

  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  const text = darkMode ? 'text-white' : 'text-slate-900';
  const card = darkMode ? 'bg-white/5 border-white/10' : 'bg-white border-slate-200';
  const chip = darkMode ? 'bg-white/5 hover:bg-white/10 border-white/10 text-gray-200' : 'bg-white hover:bg-indigo-50 border-slate-200 text-slate-700';

  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-title"
      className={`fixed inset-0 z-50 overflow-y-auto overscroll-contain focus:outline-none ${darkMode ? 'bg-slate-950' : 'bg-slate-50'}`}
    >
      <div className={`sticky top-0 z-10 border-b backdrop-blur ${darkMode ? 'bg-slate-950/90 border-white/10' : 'bg-slate-50/90 border-slate-200'}`}>
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <h2 id="guide-title" className={`flex items-center gap-2.5 ${text}`}>
            <BookOpenText className="w-6 h-6 text-indigo-400" />
            <T v={GUIDE.title} className="text-xl font-bold" />
          </h2>
          <button
            type="button"
            onClick={onClose}
            className={`min-h-11 px-4 rounded-xl border flex items-center gap-2 text-sm font-medium ${chip}`}
          >
            <X className="w-4 h-4" />
            <T v={GUIDE.close} />
          </button>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
        {/* Quick start */}
        <section aria-labelledby="guide-start" className={`rounded-2xl border p-5 ${card}`}>
          <h3 id="guide-start" className={`mb-4 ${text}`}>
            <T v={GUIDE.start} className="text-lg font-bold block" />
          </h3>
          <ol className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {QUICK_START.map((step, i) => (
              <li key={step.en} className={`relative rounded-xl border p-3 text-center ${darkMode ? 'border-white/10 bg-black/20' : 'border-slate-200 bg-slate-50'}`}>
                <span className="absolute top-2 start-2 w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center">{i + 1}</span>
                <step.icon className="w-7 h-7 mx-auto mb-2 text-indigo-400" aria-hidden="true" />
                <T v={step} className={`block text-sm font-semibold ${text}`} />
              </li>
            ))}
          </ol>
        </section>

        {/* Contents */}
        <nav aria-label={t(GUIDE.contents)} className="flex flex-wrap gap-2">
          {SECTIONS.map((s) => (
            <a
              key={s.id}
              href={`#guide-${s.id}`}
              onClick={(event) => {
                if (!onSection) return;
                event.preventDefault();
                onSection(s.id);
              }}
              className={`px-3 py-2 rounded-xl border text-sm flex items-center gap-1.5 ${chip}`}
            >
              <s.icon className="w-4 h-4 text-indigo-400" aria-hidden="true" />
              <T v={s} />
            </a>
          ))}
        </nav>

        {SECTIONS.map((s) => (
          <section key={s.id} id={`guide-${s.id}`} aria-labelledby={`guide-h-${s.id}`} className={`scroll-mt-20 rounded-2xl border p-5 ${card}`}>
            <h3 id={`guide-h-${s.id}`} className={`mb-3 flex items-center gap-3 ${text}`}>
              <span className="w-10 h-10 rounded-xl bg-indigo-500/15 flex items-center justify-center shrink-0">
                <s.icon className="w-5 h-5 text-indigo-400" aria-hidden="true" />
              </span>
              <span className="flex flex-col leading-tight">
                <T v={s} className="text-lg font-bold" />
              </span>
            </h3>

            {s.intro && (
              <T v={s.intro} as="p" className={`mb-4 leading-relaxed ${text}`} />
            )}

            {s.items && (
              <ul className="space-y-3">
                {s.items.map((item) => {
                  const Icon = item.icon ?? ArrowRight;
                  return (
                    <li key={item.en} className="flex items-start gap-3">
                      <Icon className="w-4 h-4 mt-1.5 shrink-0 text-indigo-400 rtl:-scale-x-100" aria-hidden="true" />
                      <T v={item} className={`leading-relaxed ${text}`} />
                    </li>
                  );
                })}
              </ul>
            )}

            {s.modes && (
              <div className="grid sm:grid-cols-2 gap-3">
                {READING_MODES.map((m) => (
                  <div key={m.en} className={`rounded-xl border p-4 ${darkMode ? 'border-white/10 bg-black/20' : 'border-slate-200 bg-slate-50'}`}>
                    <div className={`flex items-center gap-2 mb-2 ${text}`}>
                      <m.icon className="w-5 h-5 text-indigo-400" aria-hidden="true" />
                      <T v={m} className="font-semibold" />
                    </div>
                    <T v={{ ug: m.whatUg, en: m.whatEn }} as="p" className={`text-sm leading-relaxed ${text}`} />
                    {m.sample && (
                      <pre lang="ug" dir="rtl" className={`${SAMPLE_CLASS} ${darkMode ? 'bg-black/40 text-gray-200' : 'bg-white text-slate-700 border border-slate-200'}`}>{m.sample}</pre>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        ))}

        {/* Tips */}
        <section aria-labelledby="guide-tips" className={`rounded-2xl border p-5 ${darkMode ? 'bg-amber-500/10 border-amber-500/30' : 'bg-amber-50 border-amber-200'}`}>
          <h3 id="guide-tips" className={`mb-3 flex items-center gap-2 ${text}`}>
            <Lightbulb className="w-5 h-5 text-amber-400" aria-hidden="true" />
            <T v={GUIDE.tips} className="text-lg font-bold" />
          </h3>
          <ul className="space-y-2">
            {TIPS.map((tip) => (
              <T key={tip.en} v={tip} as="li" className={`block ${text}`} />
            ))}
          </ul>
        </section>

        <div className="text-center pb-6">
          <button
            type="button"
            onClick={onClose}
            className="min-h-12 px-6 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-semibold inline-flex items-center gap-2 shadow-lg shadow-indigo-500/25"
          >
            <T v={GUIDE.go} />
          </button>
        </div>
      </div>
    </div>
  );
}
