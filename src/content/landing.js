/**
 * Every new piece of text on the landing page (and the small additions to the
 * header and the OCR page), in one place for review.
 *
 * Each entry is { ug, en }: Uyghur first (shown RTL in the Alkatip font),
 * English second, the same pattern as the hero.
 *
 * DRAFT — the Uyghur is for native-speaker review.
 */

export const header = {
  /** The first Tab stop on every page: past the header to the content. */
  skip: { ug: 'مەزمۇنغا ئۆتۈش', en: 'Skip to content' },
  /** Link to the OCR tool, in the header on both pages. */
  ocrLink: { ug: 'تېكىست ئېلىش', en: 'OCR' },
  /** Screen-reader label of the logo, which links home. */
  homeLink: { ug: 'باش بەت', en: 'home' },
  guide: { ug: 'قوللانما', en: 'Guide' },
  guideTitle: { ug: 'Uyghur OCR نى قانداق ئىشلىتىش', en: 'How to use Uyghur OCR' },
  offline: { ug: 'تورسىز', en: 'Offline' },
  offlineTitle: {
    ug: 'تورسىز ھالەتتە. ئۈسكۈنىدىكى تونۇش يەنىلا ئىشلەيدۇ؛ AI ئۈچۈن تور كېرەك.',
    en: 'You are offline. On-device OCR still works; the AI fallback needs a connection.',
  },
  shortcuts: { ug: 'قىسقا كۇنۇپكىلار', en: 'Keyboard shortcuts' },
  history: { ug: 'تارىخ', en: 'History' },
  toLight: { ug: 'يورۇق ئۇسلۇبقا ئۆتۈش', en: 'Switch to light theme' },
  toDark: { ug: 'قاراڭغۇ ئۇسلۇبقا ئۆتۈش', en: 'Switch to dark theme' },
  language: { ug: 'تىل', en: 'Language' },
  mainNav: { ug: 'ئاساسىي يول', en: 'Main' },
};

export const hero = {
  badge: { ug: 'سۈنئىي ئەقىل ئارقىلىق تېكىست تونۇش', en: 'AI-Powered Text Recognition' },
  title: { ug: 'رەسىمدىن تېكىست ئېلىش', en: 'Extract text from images' },
  subtitle: {
    ug: 'ئۇيغۇرچە، ئەرەبچە، ئىنگلىزچە تېكىستنى ئاپتوماتىك تونۇش',
    en: 'Recognise Uyghur, Arabic and English text automatically',
  },
  tagline: {
    ug: 'رەسىم ۋە PDF دىن تېكىستنى دەرھال ئېلىڭ — ئۈسكۈنىڭىزدە، تورسىزمۇ',
    en: 'Extract text from images and PDFs instantly — on your device, even offline',
  },
  start: { ug: 'باشلاش', en: 'Get Started' },
  /** Secondary link under "Get Started", scrolls to the features. */
  learnMore: { ug: 'تەپسىلاتى ↓', en: 'Learn more ↓' },
};

export const features = {
  title: { ug: 'ئىقتىدارلار', en: 'Features' },
  subtitle: {
    ug: 'ئۇيغۇرچە ھۆججەتلەر ئۈچۈن ياسالغان ھەقسىز OCR قورالى',
    en: 'A free OCR tool made for Uyghur documents',
  },
  items: [
    {
      id: 'script',
      title: { ug: 'ئۇيغۇر يېزىقى ئۈچۈن ياسالغان', en: 'Built for Uyghur Arabic script' },
      text: {
        ug: 'ئۇيغۇرچە ئوقۇش ئۈچۈن تەربىيىلەنگەن مودېل، 60 مىڭ سۆزلۈك لۇغەت ۋە ئىملا تەكلىپلىرى بىلەن',
        en: 'A reader taught on printed Uyghur, a 60,000-word lexicon and spelling suggestions.',
      },
    },
    {
      id: 'languages',
      title: { ug: '5 خىل تىل', en: '5 languages' },
      text: {
        ug: 'ئۇيغۇرچە، ئەرەبچە، ئىنگلىزچە، رۇسچە ۋە تۈركچە',
        en: 'Uyghur, Arabic, English, Russian and Turkish.',
      },
    },
    {
      id: 'private',
      title: { ug: 'ئۈسكۈنىڭىزدە، تورسىزمۇ ئىشلەيدۇ', en: 'On your device, even offline' },
      text: {
        ug: 'رەسىملىرىڭىز ھېچقاچان يۈكلەنمەيدۇ',
        en: 'Recognition runs in your browser, so images are never uploaded.',
      },
    },
    {
      id: 'pdf',
      title: { ug: 'PDF ۋە كۆپ بەتلىك ھۆججەت', en: 'PDF & multi-page support' },
      text: {
        ug: 'PDF نىڭ ھەممە بېتىنى ياكى بىر قانچە رەسىمنى بىراقلا ئوقۇيدۇ',
        en: 'Read every page of a PDF, or several images, in one go.',
      },
    },
    {
      id: 'paste',
      title: { ug: 'چاپلاش ياكى كامېرا', en: 'Paste or use the camera' },
      text: {
        ug: 'Ctrl+V بىلەن چاپلاڭ ياكى كامېرادا رەسىمگە تارتىڭ',
        en: 'Paste a screenshot with Ctrl+V, or take a photo with your camera.',
      },
    },
    {
      id: 'free',
      title: { ug: 'ھەقسىز، تىزىملىتىش يوق', en: 'Free, no sign-up' },
      text: {
        ug: 'ھېسابات ئېچىش ھاجەتسىز، ئوچۇق مەنبەلىك',
        en: 'No account needed. Free and open source.',
      },
    },
  ],
};

export const howItWorks = {
  title: { ug: 'قانداق ئىشلەيدۇ؟', en: 'How it works' },
  steps: [
    {
      id: 'language',
      title: { ug: 'تىل تاللاڭ', en: 'Choose a language' },
      text: {
        ug: 'رەسىمدىكى تېكىستنىڭ تىلىنى تاللاڭ',
        en: 'Pick the language of the text in your image.',
      },
    },
    {
      id: 'upload',
      title: { ug: 'يۈكلەڭ، چاپلاڭ ياكى رەسىمگە تارتىڭ', en: 'Upload, paste or take a photo' },
      text: {
        ug: 'رەسىم ياكى PDF نى سۆرەپ تاشلاڭ، Ctrl+V نى بېسىڭ ياكى كامېرانى ئىشلىتىڭ',
        en: 'Drop an image or PDF, press Ctrl+V, or use your camera.',
      },
    },
    {
      id: 'export',
      title: { ug: 'كۆچۈرۈڭ ياكى ساقلاڭ', en: 'Copy or export the text' },
      text: {
        ug: 'تېكىستنى تۈزىتىپ كۆچۈرۈڭ ياكى Word، PDF، Markdown، TXT قىلىپ ساقلاڭ',
        en: 'Correct it, copy it, or save it as Word, PDF, Markdown or plain text.',
      },
    },
  ],
};

export const why = {
  title: { ug: 'نېمە ئۈچۈن Uyghur OCR؟', en: 'Why Uyghur OCR?' },
  items: [
    {
      id: 'accuracy',
      title: { ug: 'ئۇيغۇر يېزىقىدا توغرا', en: 'Accurate on Uyghur script' },
      text: {
        ug: 'سىكاننېرلانغان بەتلەرنى، تېلېفوندا تارتىلغان رەسىملەرنى ۋە گېزىت ئىستونلىرىنى ئوقۇيدۇ، ئېھتىماللىق خاتالىقلارنى بەلگىلەپ تۈزىتىش تەكلىپ قىلىدۇ',
        en: 'Reads scans, phone photos and newspaper columns, and flags likely errors with Uyghur-aware suggestions.',
      },
    },
    {
      id: 'privacy',
      title: { ug: 'شەخسىيىتىڭىز قوغدىلىدۇ', en: 'Private by design' },
      text: {
        ug: 'تونۇش توركۆرگۈڭىزدە بولىدۇ، ھۆججەتلىرىڭىز ئۈسكۈنىڭىزدىن ئايرىلمايدۇ',
        en: 'Recognition happens in your browser; your documents stay on your device.',
      },
    },
    {
      id: 'speed',
      title: { ug: 'تېز', en: 'Fast' },
      text: {
        ug: 'تونۇش قورالى بىر قېتىم چۈشۈرۈلگەندىن كېيىن، بىر بەت بىر نەچچە سېكۇنتتا ئوقۇلىدۇ',
        en: 'Once the engine is downloaded, a page is read in seconds, with no upload or queue.',
      },
    },
  ],
  example: {
    caption: { ug: 'مىسال: رەسىمدىن تېكىستكە', en: 'Example: from image to text' },
    before: { ug: 'رەسىم', en: 'Image' },
    after: { ug: 'ئېلىنغان تېكىست', en: 'Extracted text' },
    image: '/examples/printed-uyghur.jpg',
    imageAlt: {
      ug: 'ئۇيغۇرچە بېسىلغان ئۈچ قۇر تېكىستنىڭ رەسىمى',
      en: 'Image of three lines of printed Uyghur text',
    },
    /** What the app reads from that image, letter for letter. Read it again before changing either. */
    sampleText: 'ئۇيغۇر تىلى تۈركىي تىللار ئائىلىسىگە تەۋە بولۇپ، ئەرەب يېزىقى ئاساسىدىكى ئېلىپبە بىلەن يېزىلىدۇ.',
  },
};

const REPO = 'https://github.com/WarisWorks/uyghur-ocr';

/**
 * The open-project section. The numbers are from docs/ocr-comparison.md, the row
 * "All of the above"; change them only when that table changes.
 */
export const openProject = {
  title: { ug: 'ئوچۇق تۈر', en: 'An open project' },
  subtitle: {
    ug: 'كودى ۋە سۆز تىزىملىكى ھەممەيلەنگە ئوچۇق. سىزمۇ ياردەم قىلالايسىز.',
    en: 'The code and the word list are open to everyone, and you can help.',
  },
  items: [
    {
      id: 'source',
      title: { ug: 'ئوچۇق مەنبەلىك', en: 'Open source' },
      text: {
        ug: 'كودى MIT ئىجازەتنامىسى بىلەن ئېلان قىلىنغان. ئىشلىتىڭ، ئۆزگەرتىڭ، ئۆز تۈرىڭىزگە قوشۇڭ.',
        en: 'The code is under the MIT licence: use it, change it, build on it.',
      },
      link: { ug: 'GitHub دا كۆرۈش', en: 'See it on GitHub' },
      href: REPO,
    },
    {
      id: 'accuracy',
      title: { ug: 'توغرىلىقى ئۆلچەنگەن', en: 'Measured, not promised' },
      text: {
        ug: 'كومپيۇتېردا ياسالغان ئوخشاش سىناق بەتلىرىدە بىزنىڭ قورال ھەر 100 سۆزدىن 3 نى خاتا ئوقۇدى، باشقا ھەقسىز قوراللار 20 دىن 40 قىچە. ھەقىقىي كىتابلار تېخىمۇ تەس، ئۇلارنى تېخى ئۆلچىمىدۇق.',
        en: 'On the same computer-made test pages our reader got 3 words in 100 wrong, other free tools 20 to 40. Real books are harder, and we have not measured them yet.',
      },
      link: { ug: 'قوراللارنى سېلىشتۇرۇش', en: 'See the comparison' },
      href: `${REPO}/blob/main/docs/ocr-comparison.md`,
    },
    {
      id: 'pages',
      title: { ug: 'بىر بەت تۈزىتىپ ياردەم قىلىڭ', en: 'Help with one page' },
      text: {
        ug: 'بىر بەتنى ئوقۇتۇپ، خاتالىرىنى تۈزىتىپ، بىز بىلەن ئورتاقلىشىڭ. تۈزىتىلگەن بەتلەر ئوچۇق سانلىق مەلۇمات توپلىمىغا ئايلىنىدۇ.',
        en: 'Read a page, correct it and share it. Corrected pages become an open dataset for better Uyghur OCR.',
      },
      link: { ug: 'قانداق قاتنىشىمەن؟', en: 'How to take part' },
      href: `${REPO}/blob/main/CONTRIBUTING.md`,
    },
    {
      id: 'support',
      title: { ug: 'تۈرنى قوللاڭ', en: 'Support the project' },
      text: {
        ug: 'قورال ھەقسىز. ئىئانە مۇلازىمېتىر، سىناق ۋە بەت تۈزىتىش خىراجىتىگە ئىشلىتىلىدۇ.',
        en: 'The tool is free. Donations pay for hosting, testing and correcting pages.',
      },
      link: { ug: 'Ko-fi ئارقىلىق قوللاش', en: 'Support on Ko-fi' },
      href: 'https://ko-fi.com/uyghurAI',
    },
  ],
};

export const faq = {
  title: { ug: 'دائىم سورىلىدىغان سوئاللار', en: 'Frequently asked questions' },
  items: [
    {
      id: 'free',
      q: { ug: 'ھەقسىزمۇ؟', en: 'Is it free?' },
      a: {
        ug: 'ھەئە. پۈتۈنلەي ھەقسىز، تىزىملىتىش ياكى ھېسابات ھاجەتسىز. بۇ ئوچۇق مەنبەلىك تۈر.',
        en: 'Yes. It is completely free, with no sign-up or account. The project is open source.',
      },
    },
    {
      id: 'upload',
      q: { ug: 'رەسىملىرىم يۈكلىنەمدۇ؟', en: 'Is my data uploaded?' },
      a: {
        ug: 'ياق. تېكىست تونۇش توركۆرگۈڭىزنىڭ ئىچىدە ئېلىپ بېرىلىدۇ، رەسىم ۋە PDF لار ئۈسكۈنىڭىزدىن ئايرىلمايدۇ. پەقەت ئۆزىڭىز «AI بىلەن ياخشىلاش» كۇنۇپكىسىنى باسسىڭىزلا شۇ رەسىم AI مۇلازىمىتىگە ئەۋەتىلىدۇ؛ «Imla ئىملا تەكشۈرۈش» پەقەت سۆزلەرنىلا ئەۋەتىدۇ.',
        en: 'No. Recognition runs inside your browser, so images and PDFs stay on your device. Only if you press “Improve with AI” is that image sent to an AI service, and “Check spelling with Imla” sends only the words.',
      },
    },
    {
      id: 'files',
      q: { ug: 'قايسى ھۆججەت تۈرلىرىنى قوللايدۇ؟', en: 'Which file types are supported?' },
      a: {
        ug: 'JPG، PNG، WebP، TIFF قاتارلىق رەسىملەر ۋە كۆپ بەتلىك PDF ھۆججەتلىرى. ئېكران رەسىمىنى چاپلىسىڭىز ياكى كامېرادا تارتسىڭىزمۇ بولىدۇ.',
        en: 'Images such as JPG, PNG, WebP and TIFF, and multi-page PDFs. You can also paste a screenshot or take a photo with your camera.',
      },
    },
    {
      id: 'offline',
      q: { ug: 'تورسىز ئىشلەمدۇ؟', en: 'Does it work offline?' },
      a: {
        ug: 'ھەئە. بىرىنچى قېتىم ئىشلەتكەندە تونۇش قورالى ۋە تىل مودېلى چۈشۈرۈلۈپ ساقلىنىدۇ، ئۇنىڭدىن كېيىن تورسىزمۇ ئىشلەيدۇ. ئۇنى ئەپ سۈپىتىدە قاچىلىسىڭىزمۇ بولىدۇ.',
        en: 'Yes. The first time you read an image, the engine and language model are downloaded and cached; after that it works without a connection. You can also install it as an app.',
      },
    },
    {
      id: 'handwriting',
      q: { ug: 'قول يازمىسىنى تونۇيالامدۇ؟', en: 'Can it read handwriting?' },
      a: {
        ug: 'بۇ قورال بېسىلغان تېكىست ئۈچۈن لايىھەلەنگەن، قول يازمىسىدا نەتىجە ئادەتتە ياخشى بولمايدۇ. «AI بىلەن ياخشىلاش» كۇنۇپكىسى بار بولسا، ئۇ قول يازمىسىنى خېلى ياخشى ئوقۇيدۇ، لېكىن شۇ رەسىمنى AI مۇلازىمىتىگە ئەۋەتىدۇ.',
        en: 'It is built for printed text, so handwriting usually gives poor results. Where the “Improve with AI” button is available it reads handwriting much better, but it sends that image to an AI service.',
      },
    },
  ],
};

export const finalCta = {
  title: { ug: 'باشلاشقا تەييارمۇسىز؟', en: 'Ready to extract text?' },
  text: {
    ug: 'رەسىم ياكى PDF نى يۈكلەڭ، بىر نەچچە سېكۇنتتا تەھرىرلىگىلى بولىدىغان تېكىستكە ئايلىنىدۇ',
    en: 'Upload an image or PDF and get editable text in seconds.',
  },
  button: { ug: 'OCR نى باشلاش', en: 'Start OCR →' },
};

/** The small heading that replaces the hero on /ocr. */
export const ocrPage = {
  title: { ug: 'رەسىمدىن تېكىست ئېلىش', en: 'Uyghur OCR: images and PDFs to text' },
};

/** Loading message while the OCR tool's code downloads. */
export const loading = { ug: 'يۈكلىنىۋاتىدۇ…', en: 'Loading…' };

/**
 * Search-engine title and description of each page. The build writes them
 * into index.html and ocr/index.html (see scripts/page-meta.mjs), and the app
 * sets them again when moving between pages. Uyghur first, then English.
 */
export const meta = {
  home: {
    path: '/',
    title: 'رەسىمدىن تېكىست ئېلىش · Uyghur OCR: Free Uyghur Text Recognition | ئىدراك',
    description: 'ئۇيغۇرچە، ئەرەبچە، ئىنگلىزچە، رۇسچە ۋە تۈركچە تېكىستنى رەسىم ۋە PDF دىن ھەقسىز ئېلىڭ، ئۈسكۈنىڭىزدە، تورسىزمۇ. Free OCR for printed Uyghur Arabic script, Arabic, English, Russian and Turkish: extract text from images and PDFs on your device, even offline. No sign-up.',
  },
  ocr: {
    path: '/ocr',
    title: 'تېكىست ئېلىش قورالى · Uyghur OCR Tool: Image & PDF to Text | ئىدراك',
    description: 'رەسىم ياكى PDF نى يۈكلەڭ، چاپلاڭ ياكى كامېرادا تارتىڭ، ئۇيغۇرچە تېكىستكە ئايلاندۇرۇڭ. Upload, paste or photograph an image or PDF and turn printed Uyghur, Arabic, English, Russian or Turkish into editable text, right in your browser.',
  },
};
