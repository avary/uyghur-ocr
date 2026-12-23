import { useState, useRef, useEffect, useCallback, useMemo, lazy, Suspense } from 'react';
import {
  FileText, Copy, Loader2, X, CheckCircle,
  Languages, History,
  Sun, Volume2, VolumeX, Trash2,
  MessageCircle, Send, RotateCcw, Contrast, ScanText,
  Wand2, SlidersHorizontal, Sparkle, AlertTriangle,
  ChevronLeft, ChevronRight, FileUp, FileDown, PencilLine, Undo2, Undo, Redo, CircleHelp,
  Image as ImageIcon, Check, SpellCheck, Zap, BookOpenText, Columns2, ZoomIn, ZoomOut, Crop, SquareDashedMousePointer,
  Search, Rows3,
} from 'lucide-react';
import { TabBar } from '@/components/ui/tab-bar';
import {
  docTabs, toolTabs, sourceBar, flaggedLegend, straighten as straightenCopy, area as areaCopy,
  ui, presetNames, presetHints, layoutNames, layoutHints, fill,
  readingModeNames, imla as imlaCopy, textCheck as textCheckCopy, aiCopy, findCopy, lineLinkCopy, jobsCopy, scannerCopy, autocorrectCopy,
} from '@/content/ocr';
import { T, useT, useLanguage } from '@/i18n/language';
import { useGlide } from '@/components/ui/useGlide';
import { DialogPanel } from '@/components/ui/useDialogFocus';
import { convertScript, scriptOf } from '../utils/scriptConverter';
import { preprocessImage, downscaleToDataUrl, LINE_READER_PRESET, PRESETS } from '../preprocess';
import { betterResult, letterCount, MIN_LETTERS, needsOriginalFallback } from '../ocr/fallback';
import {
  recognize, terminateWorker, SEGMENTATION_MODES, setWorkerPoolSize, getWorkerPoolSize, warmUpWorker,
} from '../ocr/engine';
import { allWords } from '../ocr/document';
import {
  transcribeWithVisionModel,
  getFallbackAvailability,
  shouldSuggestFallback,
  FallbackError,
} from '../ai';
import { userDictionary, getLexicon } from '../correction';
import { openPdf, isPdfFile } from '../pdf/render';
import { isTiffFile, readTiff } from '../utils/tiff';
import { downloadBlob, joinPagesForText } from '../export/bytes';
import { directionFor } from '../ocr/layout';
import {
  loadHistory, addHistoryItem, clearHistory as clearStoredHistory, importHistory, exportHistory,
} from '../storage/history';
import { listJobs, loadJob, saveJob, removeJob, worthSaving } from '../storage/jobs';
import FileUpload from '../components/FileUpload';
import CorrectionPanel from '../components/CorrectionPanel';
import { splitLines, lineAt, linkLines, textLineFor } from '../editing/lineLink';
import { autocorrectText, warmAutocorrect } from '../autocorrect/client';
import { autocorrectSpans } from '../autocorrect/spans';
import ImlaSpellPanel, { useImlaSpellCheck } from '../components/ImlaSpellPanel';
import ExtractedTextView from '../components/ExtractedTextView';
import { ReadingFormatControl, ReadingPreview } from '../components/ReadingFormat';
import { formatForReading } from '../reading/format';
import { readingCopy, editCopy, keepCopy } from '../reading/copy';
import {
  record as recordEdit, undo as undoStep, redo as redoStep, canUndo, canRedo,
} from '../editing/history';
import PageStrip from '../components/PageStrip';
import ScriptSwitch from '../components/ScriptSwitch';
import ExportMenu from '../components/ExportMenu';
import { consumeShareParam, takeSharedFiles } from '../pwa/share';
import { takePendingFiles } from '../routing/handoff';
import { createProgressTracker } from '../ocr/progress';
import { rotateDataUrl, normalizeAngle } from '../utils/rotateImage';
import { cropDataUrl, isWholeImage } from '../utils/cropImage';
import RegionSelector from '../components/RegionSelector';
import { doubtfulWords, unsureBelow, unsureSpans } from '../ocr/unsure';
import { canReadWithNetworks, readWithNetworks, stopReaders, warmReader } from '../ocr/neural';
import { ocrPage as ocrPageCopy } from '../content/landing';

// Parts needed only after a click (or while reading) load on demand, and are
// fetched once the page is idle so they still open at once, and offline.
const loadExports = () => import('../export');
const loadFind = () => import('../components/FindReplacePanel');
const loadScanner = () => import('../components/BookScanner');
const loadBoxEditor = () => import('../components/BoxEditor');
const loadProcessingStatus = () => import('../components/ProcessingStatus');
const FindReplacePanel = lazy(loadFind);
const BookScanner = lazy(loadScanner);
const BoxEditor = lazy(loadBoxEditor);
const ProcessingStatus = lazy(loadProcessingStatus);
function prefetchOnDemandParts() {
  const idle = window.requestIdleCallback ?? ((run) => setTimeout(run, 1500));
  idle(() => {
    loadProcessingStatus();
    loadScanner();
    loadFind();
    loadBoxEditor();
    loadExports();
  });
}

/** Separator between pages in whole-document text exports. */
const PAGE_BREAK = '\n\n';


const newId = () => (typeof crypto !== 'undefined' && crypto.randomUUID
  ? crypto.randomUUID()
  : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

/**
 * One page of the current document. A single photo is a one-page document; a
 * PDF or several images are many. Everything recognition produces lives on
 * the page it came from, so paging back and forth never loses work.
 *
 * @typedef {object} Page
 * @property {string} id
 * @property {string} name
 * @property {string|null} image          data URL; null until a PDF page is rendered
 * @property {(() => Promise<string>)|null} render  lazy renderer for PDF pages
 * @property {string|null} thumb
 * @property {string} text
 * @property {object|null} ocrResult
 * @property {object|null} preprocessInfo
 * @property {number|null} confidence
 * @property {object|null} aiResult
 * @property {object|null} doc            box-editor document, once edited
 */

function makePage(fields) {
  return {
    id: newId(),
    name: '',
    image: null,
    render: null,
    thumb: null,
    text: '',
    // 'ok' | 'empty' (read, but almost no text) | 'failed' (an error), once read.
    outcome: null,
    ocrResult: null,
    preprocessInfo: null,
    confidence: null,
    aiResult: null,
    doc: null,
    // The part of the page to read (fractions of the image), or null for all.
    region: null,
    ...fields,
  };
}


/** "1–7, 9, 12" from a sorted list of page numbers. */
function pageList(numbers) {
  const out = [];
  for (let i = 0; i < numbers.length; i++) {
    let j = i;
    while (j + 1 < numbers.length && numbers[j + 1] === numbers[j] + 1) j++;
    out.push(j > i ? `${numbers[i]}–${numbers[j]}` : `${numbers[i]}`);
    i = j;
  }
  return out.join(', ');
}

/**
 * How many pages to read side by side: up to 3 on a computer with the cores
 * and memory for it, 1 on a phone (each engine worker holds a lot of memory).
 */
function parallelPages(total) {
  if (total < 2 || typeof navigator === 'undefined') return 1;
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)) return 1;
  const cores = navigator.hardwareConcurrency || 2;
  const memoryGb = navigator.deviceMemory ?? 8;
  return Math.max(1, Math.min(3, Math.floor(cores / 2), memoryGb >= 4 ? 3 : 1, total));
}

/** Where the chosen document view (Text or Compare) is remembered. */
const DOC_VIEW_KEY = 'ocr.docView';

/** The document view to open with: Compare if the reader last chose it. */
function preferredDocView() {
  try {
    return localStorage.getItem(DOC_VIEW_KEY) === 'compare' ? 'compare' : 'edit';
  } catch {
    return 'edit';
  }
}

/** How a read went, from its text: almost nothing read counts as empty. */
function pageOutcome(text) {
  return letterCount(text) < MIN_LETTERS ? 'empty' : 'ok';
}

/**
 * The OCR tool: language, upload, recognition, results, history. The header,
 * footer, Guide and shortcuts dialog belong to the app shell (App.jsx).
 */
export default function OcrPage({ darkMode, isOnline, openGuide, showHistory, setShowHistory }) {
  const t = useT();
  const { lang: uiLang } = useLanguage();
  // Document state: pages, and which one is on screen.
  const [pages, setPages] = useState([]);
  const [activePage, setActivePage] = useState(0);
  const [documentId, setDocumentId] = useState(null);
  const [documentName, setDocumentName] = useState('');
  const [isLoadingInput, setIsLoadingInput] = useState(false);
  const [inputError, setInputError] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  // The step being worked on while reading ('prepare', 'load', 'read', …).
  const [progressPhase, setProgressPhase] = useState(null);
  const reportProgress = useCallback((value, phase) => {
    setProgress(value);
    setProgressPhase(phase);
  }, []);
  const [batch, setBatch] = useState(null); // {current, total} while reading every page
  const [copied, setCopied] = useState(false);
  const [language, setLanguage] = useState('uig');

  // New feature states
  const [history, setHistory] = useState([]);
  /** Saved work on this device, for "continue where you left off". */
  const [savedJobs, setSavedJobs] = useState([]);
  const [saveState, setSaveState] = useState(null); // 'saved' | 'error'
  const [openingJob, setOpeningJob] = useState(false);
  /** The book scanner (camera, page after page) is open. */
  const [showScanner, setShowScanner] = useState(false);
  /** The PDFs of the document, kept for saving: [{name, blob}]. */
  const pdfSourcesRef = useRef([]);
  const [historyNotice, setHistoryNotice] = useState(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  // What the last "read all pages" run left unread, shown until dismissed.
  const [batchSummary, setBatchSummary] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [imageAdjustments, setImageAdjustments] = useState({
    brightness: 100,
    contrast: 100,
    rotation: 0
  });
  const [showImageTools, setShowImageTools] = useState(false);

  // Preprocessing + segmentation controls
  const [preprocessPreset, setPreprocessPreset] = useState('auto');
  // Find a page photographed at an angle and correct its perspective.
  const [straightenPage, setStraightenPage] = useState(true);
  // Fix OCR slips with the word list. Off until a test on real scans shows it
  // helps (see scripts/eval-autocorrect.mjs); the choice is remembered.
  const [autoCorrect, setAutoCorrectState] = useState(() => {
    try { return localStorage.getItem('ocr.autocorrect') === '1'; } catch { return false; }
  });
  const setAutoCorrect = (on) => {
    setAutoCorrectState(on);
    try { localStorage.setItem('ocr.autocorrect', on ? '1' : '0'); } catch { /* not remembered */ }
  };
  const [segmentationMode, setSegmentationMode] = useState('auto');
  const [showPreprocessedPreview, setShowPreprocessedPreview] = useState(false);

  // AI fallback. Never invoked automatically — sending an image to a provider
  // is a deliberate act by the user, so it is always behind a button press.
  const [aiAvailability, setAiAvailability] = useState(null);
  const [isTranscribingWithAi, setIsTranscribingWithAi] = useState(false);
  const [aiError, setAiError] = useState(null);
  const [aiQuota, setAiQuota] = useState(null);

  // Word-level box editor
  const [showBoxEditor, setShowBoxEditor] = useState(false);

  // Format for reading, per page: {mode, overrides, forText}. A view of the
  // text, never stored in it — the OCR text and boxes stay as recognised.
  const [reading, setReading] = useState({});

  // Undo / redo per page, for the changes the text box's own undo cannot
  // reach (suggestions, the word editor, restore). Keyed by page id.
  const [editHistory, setEditHistory] = useState({});

  const fileInputRef = useRef(null);
  const textAreaRef = useRef(null);
  const historyImportRef = useRef(null);
  const dropZoneRef = useRef(null);
  /** Open PDFs, closed when the document is cleared. */
  const openPdfsRef = useRef([]);
  /** Latest pages, for async work that outlives the render it started in. */
  const pagesRef = useRef(pages);
  useEffect(() => { pagesRef.current = pages; }, [pages]);

  // The page on screen, and its fields under their old names so the result
  // card reads exactly as before.
  const page = pages[activePage] ?? null;
  const image = page?.image ?? null;
  const text = page?.text ?? '';
  const ocrResult = page?.ocrResult ?? null;
  const preprocessInfo = page?.preprocessInfo ?? null;
  const confidence = page?.confidence ?? null;
  const aiResult = page?.aiResult ?? null;
  const hasDocument = pages.length > 0;
  const isMultiPage = pages.length > 1;

  const patchPage = useCallback((index, patch) => {
    setPages((prev) => prev.map((p, i) => (
      i === index ? { ...p, ...(typeof patch === 'function' ? patch(p) : patch) } : p
    )));
  }, []);

  /**
   * Change the page's text, recording the previous state for Undo. `kind`
   * 'typing' coalesces keystrokes into one step; `extra` carries fields that
   * change with the text (the word editor's document).
   */
  const setText = useCallback((value, kind = 'edit', extra = {}) => {
    if (!page) return;
    if (value === page.text && !('doc' in extra)) return;
    // The automatic corrections' marks go with the text, so Undo brings back
    // a correction's mark along with its word.
    const before = { text: page.text ?? '', doc: page.doc ?? null, autocorrect: page.autocorrect ?? null };
    setEditHistory((prev) => ({ ...prev, [page.id]: recordEdit(prev[page.id], before, { kind }) }));
    patchPage(activePage, { text: value, ...extra });
  }, [page, activePage, patchPage]);

  /**
   * Change any page's text (not only the one on screen), with an Undo step on
   * that page. Used by the Imla spelling check, which can fix a word across
   * every page of a PDF at once.
   */
  const setPageText = useCallback((index, value) => {
    const target = pagesRef.current[index];
    if (!target || value === target.text) return;
    const before = { text: target.text ?? '', doc: target.doc ?? null, autocorrect: target.autocorrect ?? null };
    setEditHistory((prev) => ({ ...prev, [target.id]: recordEdit(prev[target.id], before, { kind: 'check' }) }));
    patchPage(index, { text: value });
  }, [patchPage]);

  // Imla spelling check. Its state lives here, not in the panel, so the panel
  // keeps its results when it moves into the side-by-side comparison layout.
  const imlaCheck = useImlaSpellCheck({ pages, activePage, onApplyToPage: setPageText });
  // The workspace's tabs: what the document side shows ('edit', 'flagged',
  // 'original') and which tool is open ('spelling', 'quick', 'format', 'ai').
  // 'compare' (page image beside the text) is remembered for the next
  // document once chosen; the other views are not.
  const [docTab, setDocTab] = useState(preferredDocView);
  const [compareZoom, setCompareZoom] = useState(false);
  // The page turned as set in Image Tools (the OCR reads it turned too), for
  // the previews: a rotated copy, made after the slider settles. A CSS
  // rotation would keep the unturned box, so a turned page would spill over
  // the controls around it.
  const [rotatedCompare, setRotatedCompare] = useState(null);
  /** Drawing a box on the page to read only that part. */
  const [selectingArea, setSelectingArea] = useState(false);
  const chooseDocTab = (id) => {
    setShowBoxEditor(false);
    setDocTab(id);
    if (id === 'compare' || id === 'edit') {
      try { localStorage.setItem(DOC_VIEW_KEY, id); } catch { /* private mode: not remembered */ }
    }
  };
  const [toolTab, setToolTab] = useState('spelling');
  /** Open suggestions of the quick (offline) check, for its tab badge. */
  const [quickCount, setQuickCount] = useState(0);
  // When a spelling check finds words, show them underlined in the text; when
  // its results go away, go back to the editable text.
  const imlaHasResults = imlaCheck.hasResults;
  useEffect(() => {
    // In Compare the reader chose the image beside the text; keep it.
    if (imlaHasResults) setDocTab((tab) => (tab === 'compare' ? tab : 'flagged'));
  }, [imlaHasResults]);

  const pageHistory = page ? editHistory[page.id] : undefined;
  const stepEdit = useCallback((direction) => {
    if (!page) return;
    const step = (direction < 0 ? undoStep : redoStep)(editHistory[page.id], { text: page.text ?? '', doc: page.doc ?? null, autocorrect: page.autocorrect ?? null });
    if (!step) return;
    setEditHistory((prev) => ({ ...prev, [page.id]: step.history }));
    patchPage(activePage, { text: step.snapshot.text, doc: step.snapshot.doc ?? null, ...('autocorrect' in step.snapshot ? { autocorrect: step.snapshot.autocorrect } : {}) });
  }, [page, activePage, patchPage, editHistory]);
  const compareRotation = normalizeAngle(imageAdjustments.rotation);
  const compareSource = pages[activePage]?.image ?? null;
  useEffect(() => {
    // Nothing to make: the consumers check the copy matches the image and
    // angle on screen, so an old copy is simply not used.
    if (!compareSource || compareRotation === 0) return undefined;
    let cancelled = false;
    const timer = setTimeout(() => {
      rotateDataUrl(compareSource, compareRotation)
        .then((url) => { if (!cancelled) setRotatedCompare({ source: compareSource, angle: compareRotation, url }); })
        .catch(() => { if (!cancelled) setRotatedCompare(null); });
    }, 150);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [compareSource, compareRotation]);

  // Words the engine read with low confidence, found in the current text.
  // Not for text from the AI, which has no confidence per word.
  const unsure = useMemo(
    () => (ocrResult?.lines?.length && !aiResult ? unsureSpans(text, ocrResult) : []),
    [text, ocrResult, aiResult],
  );
  // Automatic corrections, and words with no clear correction, where they
  // stand in the text now.
  const correctionSpans = useMemo(() => autocorrectSpans(text, page?.autocorrect), [text, page?.autocorrect]);
  const hasFlagged = imlaCheck.hasResults || unsure.length > 0 || correctionSpans.length > 0;
  // The view on screen: Flagged falls back to the text once nothing is
  // flagged (the chosen tab is kept, so it returns with new marks).
  const docView = docTab === 'flagged' && !hasFlagged ? 'edit' : docTab;
  /** The text-language buttons, with a pill that glides to the chosen one. */
  const languageGroupRef = useRef(null);
  const languagePillRef = useRef(null);
  useGlide(languageGroupRef, languagePillRef, `[data-text-lang="${language}"]`);

  /** Changes when Ctrl+F asks the Find panel for its search box. */
  const [findFocus, setFindFocus] = useState(0);
  const pageTexts = useMemo(() => pages.map((p) => p.text ?? ''), [pages]);
  /**
   * A find match: show its page, the editable text (not a reading copy or the
   * word editor), and the match selected in it.
   */
  const goToMatch = ({ page: index, start, end }) => {
    const target = pagesRef.current[index];
    if (!target) return;
    setShowBoxEditor(false);
    setActivePage(index);
    setReading((prev) => (prev[target.id]?.mode && prev[target.id].mode !== 'original'
      ? { ...prev, [target.id]: { ...prev[target.id], mode: 'original' } }
      : prev));
    setDocTab((tab) => (tab === 'compare' ? tab : 'edit'));
    setTimeout(() => {
      const box = textAreaRef.current;
      if (!box) return;
      box.focus({ preventScroll: true });
      box.setSelectionRange(start, end);
      box.blur();
      box.focus();
    }, 60);
  };
  const findCaret = () => ({ page: activePage, at: textAreaRef.current?.selectionStart ?? 0 });

  // ── Compare: lines of the text linked to the lines on the page ─────────
  // The line boxes are where OCR found them on the cleaned page (the image
  // it read), so the linked view shows that image.
  const [compareLink, setCompareLink] = useState(true);
  /** The OCR line highlighted on the page, or -1 (kept per page). */
  const [activeLineState, setActiveLineState] = useState({ pageId: null, line: -1 });
  const activeLine = activeLineState.pageId === page?.id ? activeLineState.line : -1;
  const setActiveLine = (line) => setActiveLineState({ pageId: page?.id ?? null, line });
  const [linkNotice, setLinkNotice] = useState(null);
  /** Natural size of the cleaned page image, for placing the line boxes. */
  const [linkImageSize, setLinkImageSize] = useState(null);
  const linkScrollerRef = useRef(null);
  const ocrLines = ocrResult?.lines;
  const canLink = Boolean(preprocessInfo?.dataUrl && ocrLines?.length);
  const textLines = useMemo(() => splitLines(text), [text]);
  const lineLinks = useMemo(
    () => (canLink ? linkLines(textLines, ocrLines) : []),
    [canLink, textLines, ocrLines],
  );
  /** The caret moved in the text: highlight its line on the page. */
  const onTextCaret = (event) => {
    if (!canLink) return;
    const at = event.currentTarget.selectionStart ?? 0;
    const next = lineLinks[lineAt(textLines, at)] ?? -1;
    if (next !== activeLine) setActiveLine(next);
    setLinkNotice(null);
  };
  /** A line clicked on the page: select its text. */
  const goToTextLine = (ocrIndex) => {
    setActiveLine(ocrIndex);
    const index = textLineFor(lineLinks, ocrIndex);
    if (index < 0) {
      setLinkNotice(lineLinkCopy.notInText);
      return;
    }
    setLinkNotice(null);
    const box = textAreaRef.current;
    if (!box) return;
    const { start, end } = textLines[index];
    box.focus({ preventScroll: true });
    box.setSelectionRange(start, end);
    box.blur();
    box.focus({ preventScroll: true });
    // Bring the line into view inside the text box, a third of the way down.
    const lineHeight = parseFloat(getComputedStyle(box).lineHeight) || 28;
    box.scrollTop = Math.max(0, index * lineHeight - box.clientHeight / 3);
  };
  // Keep the highlighted line in view in the image's own scroller (not the
  // page, which must not jump while the reader types).
  useEffect(() => {
    const scroller = linkScrollerRef.current;
    const box = activeLine >= 0 ? scroller?.querySelector(`[data-line="${activeLine}"]`) : null;
    if (!scroller || !box) return;
    const top = box.offsetTop;
    const bottom = top + box.offsetHeight;
    if (top < scroller.scrollTop || bottom > scroller.scrollTop + scroller.clientHeight) {
      scroller.scrollTo({ top: Math.max(0, top - scroller.clientHeight / 3), behavior: 'smooth' });
    }
  }, [activeLine]);

  /**
   * A choice in the pop-up of an automatic correction: undo it, use another
   * suggestion, or keep an uncertain word. Each is one Undo step, and the
   * change is marked done so its mark goes.
   */
  const resolveCorrection = (span, replacement) => {
    const ac = page?.autocorrect;
    if (!ac) return;
    const changes = ac.changes.map((c, i) => (i === span.index ? { ...c, reverted: true } : c));
    if (replacement == null || replacement === text.slice(span.start, span.end)) {
      patchPage(activePage, { autocorrect: { ...ac, changes } });
      return;
    }
    setText(text.slice(0, span.start) + replacement + text.slice(span.end), 'autocorrect', { autocorrect: { ...ac, changes } });
  };
  const undoAllCorrections = () => {
    const ac = page?.autocorrect;
    if (!ac) return;
    let next = text;
    const undone = new Set();
    for (const span of [...correctionSpans].reverse()) {
      if (span.kind !== 'corrected') continue;
      next = next.slice(0, span.start) + span.original + next.slice(span.end);
      undone.add(span.index);
    }
    const changes = ac.changes.map((c, i) => (undone.has(i) ? { ...c, reverted: true } : c));
    setText(next, 'autocorrect', { autocorrect: { ...ac, changes } });
  };

  /** An unsure word clicked in the Flagged view: select it in the editable text. */
  const pickUnsure = (span) => {
    setDocTab('edit');
    setTimeout(() => {
      const box = textAreaRef.current;
      if (!box) return;
      box.focus();
      box.setSelectionRange(span.start, span.end);
      // Bring the selection into view: blur and focus again scroll to the caret.
      box.blur();
      box.focus();
    }, 0);
  };

  // Whether the page's text differs from what was recognised.
  // The text as it came out of reading: the OCR text, or its automatic
  // correction when that was on.
  const readText = page?.autocorrect?.text ?? ocrResult?.text;
  const isEdited = Boolean(readText) && text !== readText;

  // ── Format for reading (current page) ──────────────────────────────────
  const readingEntry = page ? reading[page.id] : undefined;
  const readingMode = readingEntry?.mode ?? 'original';
  // Join/keep choices belong to the text they were made on; once that text
  // is edited the line numbering may have shifted, so they lapse.
  const readingOverrides = useMemo(
    () => (readingEntry?.forText === text ? readingEntry.overrides : {}),
    [readingEntry, text],
  );
  const readingDirection = directionFor(ocrResult?.language ?? language);
  const formatted = useMemo(() => (readingMode === 'original' ? null : formatForReading({
    text,
    ocrLines: ocrResult?.lines,
    mode: readingMode,
    direction: readingDirection,
    overrides: readingOverrides,
    // Only to confirm a line-end hyphen splits one word: the local word list,
    // no network.
    isWord: (word) => getLexicon().analyze(word).known,
  })), [text, ocrResult, readingMode, readingDirection, readingOverrides]);
  // The reader's own edits to the reading copy, per mode: kept apart from
  // the OCR text, which feeds the PDF and must stay aligned with the scan.
  const copyEdit = readingEntry?.copies?.[readingMode] ?? null;
  const shownCopy = formatted ? readingCopy(formatted.text, copyEdit) : null;
  const setCopyEdit = (next) => {
    if (!page) return;
    setReading((prev) => {
      const entry = prev[page.id] ?? {};
      return { ...prev, [page.id]: { ...entry, copies: { ...entry.copies, [readingMode]: next } } };
    });
  };
  const setReadingMode = (mode) => {
    if (!page) return;
    setReading((prev) => ({ ...prev, [page.id]: { ...prev[page.id], mode } }));
  };
  const setBreakOverride = (id, value) => {
    if (!page) return;
    setReading((prev) => {
      const entry = prev[page.id] ?? {};
      const base = entry.forText === text ? entry.overrides : {};
      return { ...prev, [page.id]: { ...entry, forText: text, overrides: { ...base, [id]: value } } };
    });
  };
  const resetBreakOverrides = () => {
    if (!page) return;
    setReading((prev) => ({ ...prev, [page.id]: { ...prev[page.id], overrides: {}, forText: text } }));
  };

  const languages = [
    { code: 'uig', name: 'ئۇيغۇرچە', nameEn: 'Uyghur' },
    { code: 'ara', name: 'ئەرەبچە', nameEn: 'Arabic' },
    { code: 'eng', name: 'ئىنگلىزچە', nameEn: 'English' },
    { code: 'rus', name: 'رۇسچە', nameEn: 'Russian' },
    { code: 'tur', name: 'تۈركچە', nameEn: 'Turkish' },
  ];

  useEffect(() => { prefetchOnDemandParts(); }, []);
  useEffect(() => { if (autoCorrect) warmAutocorrect(); }, [autoCorrect]);

  // Load history (migrating the old localStorage copy on first run).
  useEffect(() => {
    let cancelled = false;
    loadHistory().then((items) => { if (!cancelled) setHistory(items); });
    listJobs().then((jobs) => { if (!cancelled) setSavedJobs(jobs); });
    return () => { cancelled = true; };
  }, []);

  // ── Saved work: the document is kept on this device as it changes, so a
  //    long job can be closed and continued later. ────────────────────────
  /** The document as saved work, or null when there is nothing to keep. */
  const buildJob = () => (documentId && worthSaving(pages) ? {
    id: documentId,
    name: documentName || 'document',
    language,
    activePage,
    updatedAt: Date.now(),
    pdfs: pdfSourcesRef.current,
    pages: pages.map((p) => ({
      name: p.name,
      pdf: p.pdfSource ?? null,
      // Photos are kept as they are; PDF pages render again from the PDF.
      image: p.pdfSource ? null : p.image,
      thumb: p.thumb,
      text: p.text,
      outcome: p.outcome,
      ocrResult: p.ocrResult,
      preprocessInfo: p.preprocessInfo,
      confidence: p.confidence,
      aiResult: p.aiResult,
      region: p.region,
      reviewed: Boolean(p.reviewed),
      autocorrect: p.autocorrect ?? null,
    })),
  } : null);
  const persistJob = (job) => (job
    ? saveJob(job)
      .then(() => { setSaveState('saved'); return listJobs(); })
      .then((jobs) => setSavedJobs(jobs))
      .catch((error) => { console.warn('Could not save the work:', error); setSaveState('error'); })
    : Promise.resolve());
  const latestJobRef = useRef(null);
  useEffect(() => { latestJobRef.current = buildJob; });
  // Debounced: a save copies every page, so it waits for a pause.
  useEffect(() => {
    const job = buildJob();
    if (!job) return undefined;
    const timer = setTimeout(() => persistJob(job), 1500);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, activePage, documentId, documentName, language]);
  // Leaving the tab (or the phone locking) saves at once.
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === 'hidden') {
        const job = latestJobRef.current?.();
        if (job) saveJob(job).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', flush);
    return () => document.removeEventListener('visibilitychange', flush);
  }, []);

  // Ask the server once whether an AI fallback is configured, so the button is
  // only shown on deployments that can actually serve it.
  useEffect(() => {
    let cancelled = false;
    getFallbackAvailability().then((info) => {
      if (cancelled) return;
      setAiAvailability(info);
      setAiQuota(info.quota ?? null);
    });
    return () => { cancelled = true; };
  }, []);

  // Release the OCR workers and any open PDFs when the app goes away.
  useEffect(() => () => {
    terminateWorker();
    stopReaders();
    openPdfsRef.current.forEach((pdf) => pdf.close().catch(() => {}));
  }, []);

  // Render a PDF page on demand when it comes on screen. Concurrent callers
  // for the same page share one render.
  const renderingRef = useRef(new Map());
  const ensurePageImage = useCallback(async (index) => {
    const target = pagesRef.current[index];
    if (!target) return null;
    if (target.image) return target.image;
    if (!target.render) return null;

    const inflight = renderingRef.current.get(target.id);
    if (inflight) return inflight;

    const job = target.render()
      .then((rendered) => {
        setPages((prev) => prev.map((p) => (p.id === target.id ? { ...p, image: rendered } : p)));
        return rendered;
      })
      .finally(() => renderingRef.current.delete(target.id));
    renderingRef.current.set(target.id, job);
    return job;
  }, []);

  useEffect(() => {
    if (page && !page.image && page.render) {
      ensurePageImage(activePage).catch((err) => setInputError(err.message));
    }
  }, [page, activePage, ensurePageImage]);

  // Save the current document to history. One entry per document, updated in
  // place on every run, so re-reading a page never duplicates it.
  const saveToHistory = useCallback(async (docPages) => {
    const withText = docPages.filter((p) => p.text?.trim());
    if (!withText.length) return;
    const first = docPages.find((p) => p.image) ?? docPages[0];
    const source = first.image ?? first.thumb;

    let thumbnail;
    let storedImage;
    try {
      if (source) {
        thumbnail = await downscaleToDataUrl(source, 320, 0.7);
        storedImage = await downscaleToDataUrl(source, 1600, 0.85);
      }
    } catch {
      // A history entry without a picture is still worth keeping.
    }

    const items = await addHistoryItem({
      id: documentId ?? newId(),
      fileName: documentName || 'image',
      language,
      text: docPages.map((p) => p.text).filter(Boolean).join(PAGE_BREAK),
      pages: docPages.length > 1 ? docPages.map((p, i) => ({ index: i + 1, text: p.text })) : undefined,
      thumbnail,
      image: storedImage,
      source: docPages.find((p) => p.ocrResult)?.ocrResult?.source ?? 'tesseract',
    });
    setHistory(items);
  }, [documentId, documentName, language]);

  // Check if mobile device
  const isMobile = () => {
    return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
  };

  const resetDocumentState = () => {
    setDocTab(preferredDocView());
    setCompareZoom(false);
    setSelectingArea(false);
    setToolTab('spelling');
    openPdfsRef.current.forEach((pdf) => pdf.close().catch(() => {}));
    openPdfsRef.current = [];
    pdfSourcesRef.current = [];
    setSaveState(null);
    setAiError(null);
    setInputError(null);
    setShowBoxEditor(false);
    setShowPreprocessedPreview(false);
    setBatch(null);
    setImageAdjustments({ brightness: 100, contrast: 100, rotation: 0 });
  };

  /**
   * On a phone, a smaller copy of the picture: a photo there can fill its memory.
   * Small print needs the size: with 1400 pixels a photographed newspaper sheet
   * had twice as many wrong words as with 1800 or more.
   */
  const fitForDevice = async (dataUrl) => {
    if (!isMobile()) return dataUrl;
    try {
      return await downscaleToDataUrl(dataUrl, 2000, 0.85);
    } catch (err) {
      console.warn('Downscale failed, using original:', err);
      return dataUrl;
    }
  };

  const readImageFile = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(fitForDevice(e.target.result));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });

  /**
   * Load one or more files as a document: every image is a page, every PDF
   * contributes one page per sheet. PDF pages render lazily.
   */
  const processFiles = async (fileList) => {
    const files = Array.from(fileList ?? []).filter((f) => f && (f.type.startsWith('image/') || isPdfFile(f) || isTiffFile(f)));
    if (!files.length) return;

    resetDocumentState();
    setIsLoadingInput(true);
    // These pages will be read in a moment: load what that takes meanwhile.
    warmReader({ language, cleanup: preprocessPreset });

    try {
      const loaded = [];
      const thumbJobs = [];

      for (const file of files) {
        if (isPdfFile(file)) {
          const pdf = await openPdf(file);
          openPdfsRef.current.push(pdf);
          const pdfIndex = pdfSourcesRef.current.push({ name: file.name, blob: file }) - 1;
          for (let n = 1; n <= pdf.pageCount; n++) {
            const created = makePage({
              name: `${file.name} · ${n}`,
              render: () => pdf.renderPage(n),
              pdfSource: { file: pdfIndex, page: n },
            });
            loaded.push(created);
            thumbJobs.push({ id: created.id, run: () => pdf.renderThumbnail(n) });
          }
        } else if (isTiffFile(file)) {
          const pictures = await readTiff(file);
          for (const [i, picture] of pictures.entries()) {
            const data = await fitForDevice(picture);
            loaded.push(makePage({ name: pictures.length > 1 ? `${file.name} · ${i + 1}` : file.name, image: data, thumb: data }));
          }
        } else {
          const data = await readImageFile(file);
          loaded.push(makePage({ name: file.name, image: data, thumb: data }));
        }
      }

      setPages(loaded);
      setActivePage(0);
      setDocumentId(newId());
      setDocumentName(files.length === 1 ? files[0].name : `${files[0].name} +${files.length - 1}`);

      // Fill in PDF thumbnails in the background, a few at a time.
      (async () => {
        let batchUpdates = {};
        for (let i = 0; i < thumbJobs.length; i++) {
          try {
            batchUpdates[thumbJobs[i].id] = await thumbJobs[i].run();
          } catch {
            // A page that will not render keeps its spinner; OCR will report it.
          }
          if (i % 8 === 7 || i === thumbJobs.length - 1) {
            const updates = batchUpdates;
            batchUpdates = {};
            setPages((prev) => prev.map((p) => (updates[p.id] ? { ...p, thumb: updates[p.id] } : p)));
          }
        }
      })();
    } catch (err) {
      console.error('Could not open input:', err);
      setInputError(err.message || 'Could not open this file.');
      setPages([]);
    } finally {
      setIsLoadingInput(false);
    }
  };

  // Handle image upload
  const handleImageUpload = (e) => {
    processFiles(e.target.files);
    e.target.value = '';
  };

  // Drag and Drop handlers
  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      processFiles(files);
    }
  };

  // Paste from clipboard
  const processFilesRef = useRef(processFiles);
  useEffect(() => { processFilesRef.current = processFiles; });

  // An image pasted on the landing page arrives here, already chosen.
  useEffect(() => {
    const files = takePendingFiles();
    if (files.length) processFilesRef.current(files);
  }, []);

  // Files shared into the installed app arrive through the service worker.
  useEffect(() => {
    if (!consumeShareParam()) return;
    takeSharedFiles()
      .then((files) => { if (files.length) processFilesRef.current(files); })
      .catch((error) => console.warn('[pwa] could not read shared files', error));
  }, []);
  useEffect(() => {
    const handlePaste = (e) => {
      const items = e.clipboardData?.items;
      if (items) {
        for (const item of items) {
          if (item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) processFilesRef.current([file]);
            break;
          }
        }
      }
    };

    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, []);

  /**
   * Read a picture with Tesseract: clean it up, read it, and read the original
   * as well when that left almost nothing. Retries once with a tighter size
   * budget: on mobile the usual failure is the WASM heap, not the image.
   */
  const readWithTesseract = async (source, { adjustments, areaStep, tracker }) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        // Preprocess. This also bakes in the brightness/contrast/rotation the
        //    user set — previously those only affected the CSS preview and were
        //    silently dropped before recognition.
        let ocrInput = source;
        let steps = [];
        let info = null;

        try {
          const prepared = await preprocessImage(source, {
            preset: preprocessPreset,
            straighten: straightenPage,
            adjustments,
            // Retrying means the first attempt exhausted memory, so cap harder.
            maxEdge: attempt > 0 ? 1600 : (isMobile() ? 2000 : 2600),
          });
          ocrInput = prepared.dataUrl;
          steps = [...areaStep, ...prepared.steps];
          info = {
            preset: prepared.preset,
            steps,
            skewAngle: prepared.skewAngle,
            straightened: prepared.straightened,
            dataUrl: prepared.dataUrl,
            width: prepared.width,
            height: prepared.height,
          };
        } catch (err) {
          // Preprocessing is an enhancement, never a gate: if it fails the
          // original image still goes to the engine.
          console.warn('Preprocessing failed, using original image:', err);
        }
        tracker.report('prepare', 100);

        let result = await recognize(ocrInput, {
          language,
          mode: segmentationMode,
          onProgress: (percent, phase) => tracker.report(phase ?? 'read', percent),
          imageSize: info ? { width: info.width, height: info.height } : undefined,
          preprocessSteps: steps,
        });

        // Safety net: if preprocessing left almost nothing to read, read the
        //    original photo as well and keep the better of the two.
        if (info && needsOriginalFallback(result)) {
          const original = await recognize(source, {
            language,
            mode: segmentationMode,
            onProgress: (percent, phase) => tracker.report(phase === 'load' ? 'load' : 'retry', percent),
          });
          if (betterResult(result, original) === 'original') {
            result = original;
            info = {
              ...info,
              fallback: true,
              // Word boxes are now in the original's coordinates; the box
              // editor and ground-truth export crop from dataUrl.
              dataUrl: source,
              width: undefined,
              height: undefined,
              steps: [...info.steps, 'read the original image: the processed one gave almost no text'],
            };
          }
        }

        return { result, info };
      } catch (error) {
        console.error('OCR Error:', error);
        if (attempt === 0) {
          console.log('Retrying with a smaller image...');
          // The engine already replaced the worker that failed. Reading one
          // page at a time, also free the rest of its memory.
          if (getWorkerPoolSize() === 1) await terminateWorker();
          continue;
        }
        throw error;
      }
    }
  };

  /** Read one page, storing everything on that page. */
  const recognizePage = async (index, { onProgress } = {}) => {
    // One forward-only figure for the whole run (see ocr/progress.js).
    const tracker = createProgressTracker(onProgress);
    tracker.report('prepare', 0);
    const pageImage = await ensurePageImage(index);
    if (!pageImage) throw new Error('This page has no image to read.');
    // Part of the page: cut it out first (from the page as turned in Image
    // Tools, where the box was drawn), and read only that.
    const region = pagesRef.current[index]?.region;
    const partial = Boolean(region) && !isWholeImage(region);
    const turn = normalizeAngle(imageAdjustments.rotation);
    const source = partial
      ? await cropDataUrl(turn ? await rotateDataUrl(pageImage, turn) : pageImage, region)
      : pageImage;
    const adjustments = partial ? { ...imageAdjustments, rotation: 0 } : imageAdjustments;
    const areaStep = partial ? [`read the selected area only (${Math.round(region.w * 100)}% × ${Math.round(region.h * 100)}% of the page)`] : [];

    // 1. The line reader, for Uyghur: two small networks that find the lines
    //    and read them (see ocr/neural). Null when it cannot read this page.
    // 2. Else Tesseract, on a cleaned-up copy of the picture.
    const { result, info } = await readWithNetworks(source, {
      language,
      mode: segmentationMode,
      cleanup: preprocessPreset,
      adjustments,
      straighten: straightenPage,
      mobile: isMobile(),
      steps: areaStep,
      onProgress: (percent, phase) => tracker.report(phase, percent),
    }) ?? await readWithTesseract(source, { adjustments, areaStep, tracker });

    // 3. Fix OCR slips with the word list, when switched on: after the line
    //    reader, only words it was not sure of. The OCR text stays in
    //    ocrResult and in autocorrect.original.
    let text = result.text;
    let autocorrect = null;
    if (autoCorrect && language === 'uig' && result.text?.trim()) {
      const fixed = await autocorrectText(result.text, { doubtful: doubtfulWords(result) });
      if (fixed) {
        text = fixed.text;
        autocorrect = fixed;
      }
    }

    const updated = {
      text,
      autocorrect,
      confidence: result.confidence,
      ocrResult: result,
      preprocessInfo: info,
      aiResult: null,
      doc: null,
    };
    patchPage(index, updated);
    // A fresh recognition starts the page's edit history over.
    const pageId = pagesRef.current[index]?.id;
    if (pageId) setEditHistory((prev) => ({ ...prev, [pageId]: undefined }));
    return { ...pagesRef.current[index], ...updated };
  };

  // Process the page on screen.
  const processImage = async () => {
    if (!page || isProcessing) return;
    const index = activePage;

    setIsProcessing(true);
    setProgress(0);
    setProgressPhase('prepare');
    setAiError(null);
    setShowBoxEditor(false);

    try {
      const updated = await recognizePage(index, { onProgress: reportProgress });
      patchPage(index, { outcome: pageOutcome(updated?.text) });
      const docPages = pagesRef.current.map((p, i) => (i === index ? updated : p));
      saveToHistory(docPages);
    } catch {
      patchPage(index, {
        outcome: 'failed',
        text: 'خاتالىق يۈز بەردى. رەسىمنى كىچىكلىتىپ قايتا سىناڭ.\nError occurred. Try with a smaller image.',
      });
    } finally {
      setIsProcessing(false);
      setProgress(0);
    }
  };

  // Read every page in order. Pages are kept as they finish, so stopping
  // halfway through a book still leaves the finished pages usable.
  // Read every page. On a computer a few pages are read side by side (each
  // on its own engine worker); on a phone one at a time, to spare memory.
  // Pages are kept as they finish, so stopping halfway through a book still
  // leaves the finished pages usable.
  const processAllPages = async () => {
    if (!pages.length || isProcessing) return;
    setIsProcessing(true);
    setAiError(null);
    setShowBoxEditor(false);

    const total = pagesRef.current.length;
    const empty = [];
    const failed = [];
    setBatchSummary(null);

    // Each page's progress (0–100, forward only) adds up to one figure.
    const share = new Array(total).fill(0);
    const active = new Set();
    let done = 0;
    let lastPhase = 'prepare';
    const publish = () => {
      setBatch({ total, done, active: [...active].sort((x, y) => x - y), index: Math.min(...active, total) });
      setProgress((share.reduce((sum, v) => sum + v, 0) / total));
      setProgressPhase(lastPhase);
    };

    const readOne = async (index) => {
      const target = pagesRef.current[index];
      // A page restored from history without its image keeps its text.
      if (!target?.image && !target?.render) {
        share[index] = 100;
        return;
      }
      active.add(index);
      publish();
      try {
        const updated = await recognizePage(index, {
          onProgress: (value, phase) => {
            share[index] = value;
            lastPhase = phase;
            publish();
          },
        });
        const outcome = pageOutcome(updated?.text);
        if (outcome === 'empty') empty.push(index + 1);
        patchPage(index, { outcome });
      } catch (err) {
        // One unreadable page must not stop the rest of the book, but it
        // must not pass for a finished page either.
        console.error(`Page ${index + 1} failed:`, err);
        failed.push(index + 1);
        patchPage(index, { outcome: 'failed' });
      } finally {
        share[index] = 100;
        active.delete(index);
        done += 1;
        publish();
      }
      // Rendered PDF pages are large; drop the ones off screen once read.
      // They re-render on demand, and the processed copy stays for export.
      const current = pagesRef.current[index];
      if (current?.render && index !== activePage) patchPage(index, { image: null });
    };

    const lanes = parallelPages(total);
    setProgress(0);
    setProgressPhase('prepare');
    try {
      // One Tesseract worker first, so the language model is downloaded (and
      // cached) once; the other workers then start from the cache. The line
      // reader sees to that itself.
      if (lanes > 1 && !canReadWithNetworks({ language, cleanup: preprocessPreset })) {
        setProgressPhase('load');
        await warmUpWorker(language, (_value, phase) => setProgressPhase(phase === 'load' ? 'load' : lastPhase));
      }
      setWorkerPoolSize(lanes);
      let next = 0;
      await Promise.all(Array.from({ length: lanes }, async () => {
        while (next < total) {
          const index = next;
          next += 1;
          await readOne(index);
        }
      }));
      empty.sort((x, y) => x - y);
      failed.sort((x, y) => x - y);
      saveToHistory(pagesRef.current);
      setBatchSummary({ total, empty, failed });
    } finally {
      // Back to one worker: the extra ones hold a lot of memory.
      setWorkerPoolSize(1);
      setIsProcessing(false);
      setProgress(0);
      setBatch(null);
    }
  };

  // Keyboard shortcuts
  const shortcutHandlersRef = useRef({});
  useEffect(() => {
    const handleKeyDown = (e) => {
      const handlers = shortcutHandlersRef.current;
      // Ctrl/Cmd + Enter to process
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && image && !isProcessing) {
        e.preventDefault();
        handlers.processImage();
      }
      // Ctrl/Cmd + C to copy (when text exists and not in textarea)
      if ((e.ctrlKey || e.metaKey) && e.key === 'c' && text && document.activeElement.tagName !== 'TEXTAREA') {
        handlers.copyToClipboard();
      }
      // Ctrl/Cmd + S to download
      if ((e.ctrlKey || e.metaKey) && e.key === 's' && text) {
        e.preventDefault();
        handlers.downloadText();
      }
      // Ctrl/Cmd + F: find in the recognised text, once there is some.
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'f' && handlers.openFind) {
        e.preventDefault();
        handlers.openFind();
      }
      // Ctrl/Cmd + Z / Shift+Z / Y: the page's edit history, outside the text
      // box (inside it the browser's own undo handles typing).
      const inField = ['TEXTAREA', 'INPUT'].includes(document.activeElement?.tagName);
      if ((e.ctrlKey || e.metaKey) && !inField && ['z', 'Z', 'y'].includes(e.key)) {
        e.preventDefault();
        if (e.key === 'y' || e.shiftKey) handlers.redoEdit?.();
        else handlers.undoEdit?.();
      }
      // Escape to clear (the shell closes its own dialogs)
      if (e.key === 'Escape') {
        setShowHistory(false);
      }
      // [ and ] to page through a multi-page document
      if (document.activeElement.tagName !== 'TEXTAREA' && document.activeElement.tagName !== 'INPUT') {
        if (e.key === '[') setActivePage((i) => Math.max(0, i - 1));
        if (e.key === ']') setActivePage((i) => Math.min(pagesRef.current.length - 1, i + 1));
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [image, isProcessing, text, setShowHistory]);

  // Escalate to the vision model. Always user-initiated: this is the only path
  // in the app that sends an image off the device.
  const runAiFallback = async () => {
    if (!image || isTranscribingWithAi) return;
    const index = activePage;

    setIsTranscribingWithAi(true);
    setAiError(null);

    try {
      // Send the preprocessed image where we have one — it is the same image
      // the reader saw, cleaned if that helped it, which helps the vision model too.
      const source = preprocessInfo?.dataUrl ?? image;

      const result = await transcribeWithVisionModel({ image: source, language });
      if (result.quota) setAiQuota(result.quota);

      if (!result.text.trim()) {
        setAiError(aiCopy.empty);
        return;
      }

      // The AI reading replaces the recognition, and with it the automatic
      // corrections that belonged to the previous one.
      patchPage(index, { text: result.text, confidence: null, aiResult: result, ocrResult: result, doc: null, autocorrect: null });
      saveToHistory(pagesRef.current.map((p, i) => (i === index ? { ...p, text: result.text, ocrResult: result } : p)));
    } catch (error) {
      console.error('AI fallback error:', error);
      if (error?.quota) setAiQuota(error.quota);
      setAiError(
        error instanceof FallbackError && error.code !== 'network_error'
          ? error.message
          : aiCopy.unreachable,
      );
    } finally {
      setIsTranscribingWithAi(false);
    }
  };

  // Copy to clipboard
  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Copy failed:', err);
    }
  };

  const baseName = (documentName || 'ocr-text').replace(/\.[^.]+$/, '').replace(/\s*\+\d+$/, '') || 'ocr-text';

  // Download every page's text as one file.
  const downloadText = () => {
    const all = pages.length > 1 ? joinPagesForText(pages.map((p) => p.text)) : text;
    downloadBlob(all, `${baseName}.txt`, 'text/plain;charset=utf-8');
  };

  // The reading copy of the page on screen, as its own file.
  const downloadFormattedText = () => {
    if (!formatted) return;
    const suffix = isMultiPage ? `-page-${activePage + 1}` : '';
    downloadBlob(shownCopy.text, `${baseName}${suffix}-formatted.txt`, 'text/plain;charset=utf-8');
  };

  // Keep the newest handlers reachable from the window-level shortcut listener.
  useEffect(() => {
    shortcutHandlersRef.current = {
      processImage, copyToClipboard, downloadText, undoEdit: () => stepEdit(-1), redoEdit: () => stepEdit(1),
      openFind: pagesRef.current.some((p) => p.text?.trim())
        ? () => { setToolTab('find'); setFindFocus((n) => n + 1); }
        : null,
    };
  });

  /** Pages in the shape the export writers take. */
  const exportPages = () => pagesRef.current
    .filter((p) => p.text?.trim() && (p.preprocessInfo?.dataUrl || p.image))
    .map((p) => ({
      image: p.preprocessInfo?.dataUrl ?? p.image,
      text: p.text,
      // Boxes are only meaningful against the image they were measured on.
      result: p.preprocessInfo ? p.ocrResult : null,
      doc: p.doc,
    }));

  const downloadSearchablePdf = async () => {
    // Every page, so the PDF's page numbers are the source's: a page that gave
    // no text goes in as its image alone.
    const prepared = [];
    for (let index = 0; index < pagesRef.current.length; index++) {
      const p = pagesRef.current[index];
      const image = p.preprocessInfo?.dataUrl ?? p.image ?? await ensurePageImage(index).catch(() => null);
      if (!image) continue;
      prepared.push({
        image,
        text: p.text ?? '',
        result: p.preprocessInfo && p.text?.trim() ? p.ocrResult : null,
        doc: p.text?.trim() ? p.doc : null,
      });
    }
    if (!prepared.length) return;
    const { exportSearchablePdf } = await loadExports();
    await exportSearchablePdf(prepared, { filename: `${baseName}.pdf`, title: baseName });
  };

  /** Pages for structured text exports: images are not needed, only text and boxes. */
  const structuredPages = () => pagesRef.current
    .filter((p) => p.text?.trim())
    .map((p) => ({ text: p.text, result: p.preprocessInfo ? p.ocrResult : null, doc: p.doc }));

  const downloadDocx = async () => {
    const prepared = structuredPages();
    if (!prepared.length) return;
    const { exportDocx } = await loadExports();
    exportDocx(prepared, { filename: `${baseName}.docx`, title: baseName, direction: directionFor(language) });
  };

  const downloadMarkdown = async () => {
    const prepared = structuredPages();
    if (!prepared.length) return;
    const { exportMarkdown } = await loadExports();
    exportMarkdown(prepared, { filename: `${baseName}.md`, direction: directionFor(language) });
  };

  const downloadGroundTruth = async () => {
    const prepared = exportPages();
    const { exportGroundTruth } = await loadExports();
    const { lines } = await exportGroundTruth(prepared, { filename: `${baseName}-ground-truth.zip`, language });
    if (!lines) alert('No lines with word boxes to export yet.');
  };

  // Whether any page carries word boxes. A cheap check on purpose — it runs on
  // every keystroke — while the export itself does the full alignment.
  const groundTruthAvailable = useMemo(
    () => pages.some((p) => p.text?.trim() && p.preprocessInfo && p.ocrResult?.lines?.some((l) => l.words?.length)),
    [pages],
  );

  // Text-to-Speech
  const speakText = () => {
    if ('speechSynthesis' in window) {
      if (isSpeaking) {
        window.speechSynthesis.cancel();
        setIsSpeaking(false);
      } else {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = language === 'uig' ? 'ug' : language === 'ara' ? 'ar' : language;
        utterance.onend = () => setIsSpeaking(false);
        window.speechSynthesis.speak(utterance);
        setIsSpeaking(true);
      }
    }
  };

  // Script conversion, applied to every page so the document stays in one script.
  const currentScript = scriptOf(text);
  const convertAllPages = (target) => {
    setPages((prev) => prev.map((p) => (p.text ? { ...p, text: convertScript(p.text, target) } : p)));
  };

  // Share functions
  const shareToWhatsApp = () => {
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };

  const shareToTelegram = () => {
    window.open(`https://t.me/share/url?text=${encodeURIComponent(text)}`, '_blank');
  };

  /** Pages from the book scanner become a document, one photo per page. */
  const loadScannedPages = (urls) => {
    setShowScanner(false);
    if (!urls.length) return;
    resetDocumentState();
    const created = urls.map((url, i) => makePage({
      name: fill(t(scannerCopy.page), { n: i + 1 }),
      image: url,
      thumb: url,
    }));
    setPages(created);
    setActivePage(0);
    setDocumentId(newId());
    setDocumentName(fill(t(scannerCopy.name), { date: new Date().toLocaleDateString(uiLang === 'ug' ? 'ug' : 'en') }));
    // Small thumbnails for the page strip, in the background.
    (async () => {
      for (const page of created) {
        try {
          const thumb = await downscaleToDataUrl(page.image, 240, 0.7);
          setPages((prev) => prev.map((p) => (p.id === page.id ? { ...p, thumb } : p)));
        } catch {
          // The full photo stays as the thumbnail.
        }
      }
    })();
  };

  /** Open saved work: the PDFs again, and every page as it was left. */
  const continueJob = async (id) => {
    setOpeningJob(true);
    setInputError(null);
    try {
      const job = await loadJob(id);
      if (!job) throw new Error('missing');
      resetDocumentState();
      const pdfs = [];
      for (const source of job.pdfs ?? []) {
        const pdf = await openPdf(source.blob);
        openPdfsRef.current.push(pdf);
        pdfs.push(pdf);
      }
      pdfSourcesRef.current = job.pdfs ?? [];
      setPages(job.pages.map((saved) => makePage({
        ...saved,
        pdfSource: saved.pdf,
        render: saved.pdf ? () => pdfs[saved.pdf.file].renderPage(saved.pdf.page) : null,
        image: saved.image ?? null,
      })));
      setActivePage(Math.min(job.activePage ?? 0, job.pages.length - 1));
      setDocumentId(job.id);
      setDocumentName(job.name);
      if (job.language) setLanguage(job.language);
      setSaveState('saved');
    } catch (error) {
      console.error('Could not open saved work:', error);
      setInputError(t(jobsCopy.openFailed));
    } finally {
      setOpeningJob(false);
    }
  };
  const forgetJob = async (job) => {
    if (!window.confirm(fill(t(jobsCopy.removeConfirm), { name: job.name }))) return;
    await removeJob(job.id);
    setSavedJobs(await listJobs());
  };
  /** Mark the page on screen as reviewed (or not). */
  const toggleReviewed = () => {
    if (!page) return;
    patchPage(activePage, (p) => ({ reviewed: !p.reviewed }));
  };
  const nextUnreviewed = () => {
    const list = pagesRef.current;
    for (let k = 1; k <= list.length; k++) {
      const i = (activePage + k) % list.length;
      if (!list[i].reviewed && list[i].text?.trim()) {
        setActivePage(i);
        setShowBoxEditor(false);
        return;
      }
    }
  };

  // Clear all. The document stays in saved work, to continue later.
  const clearAll = () => {
    persistJob(buildJob());
    resetDocumentState();
    setPages([]);
    setActivePage(0);
    setDocumentId(null);
    setDocumentName('');
    setProgress(0);
  };

  // Clear history
  const clearHistory = async () => {
    setHistory(await clearStoredHistory());
  };

  const exportHistoryFile = async () => {
    const json = await exportHistory();
    downloadBlob(json, `uyghur-ocr-history-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
  };

  const importHistoryFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const { items, added, total } = await importHistory(await file.text());
      setHistory(items);
      setHistoryNotice(`Imported ${added} new of ${total} entries.`);
    } catch (err) {
      setHistoryNotice(err.message);
    }
  };

  // Load from history
  const loadFromHistory = (entry) => {
    resetDocumentState();
    const entryPages = entry.pages?.length ? entry.pages : [{ index: 1, text: entry.text }];
    setPages(entryPages.map((p, i) => makePage({
      name: `${entry.fileName} · ${i + 1}`,
      // Only the first page's picture is kept in history.
      image: i === 0 ? (entry.image ?? null) : null,
      thumb: i === 0 ? (entry.thumbnail ?? entry.image ?? null) : null,
      text: p.text,
    })));
    setActivePage(0);
    setDocumentId(entry.id);
    setDocumentName(entry.fileName);
    setLanguage(entry.language);
    setShowHistory(false);
  };

  // Words the user fixed in the box editor are words the lexicon should know.
  const applyBoxEdits = (newText, doc) => {
    setText(newText, 'words', { doc });
    const edited = allWords(doc).filter((w) => w.edited).map((w) => w.text);
    if (edited.length) userDictionary.learn(edited);
    setShowBoxEditor(false);
  };

  // Word and character count
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  const charCount = text.length;

  const cardClass = darkMode
    ? 'bg-gradient-to-b from-white/[0.08] to-white/[0.02] border-white/10'
    : 'bg-white/80 border-slate-200 shadow-lg';

  const textClass = darkMode ? 'text-white' : 'text-slate-800';
  const textMutedClass = darkMode ? 'text-gray-400' : 'text-slate-600';
  const iconButtonClass = darkMode ? 'bg-white/5 hover:bg-white/10 text-gray-400' : 'bg-slate-100 hover:bg-slate-200 text-slate-600';
  // Full-size buttons for the edit bar: a visible border and room to tap.
  const editButtonBase = 'min-h-11 px-4 py-2.5 rounded-xl border text-sm font-medium flex items-center gap-2 transition-all active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400';
  const editButtonClass = `${editButtonBase} ${darkMode
    ? 'border-white/15 bg-white/5 text-gray-100 hover:border-indigo-400/60 hover:bg-white/10'
    : 'border-slate-300 bg-white text-slate-700 hover:border-indigo-400 hover:bg-indigo-50'}`;

  const processedCount = pages.filter((p) => p.text).length;
  /** The page has text: show the workspace (text and tools side by side). */
  const hasResult = Boolean(text) || (isMultiPage && processedCount > 0);


  // ── Pieces of the page, arranged below in two layouts: the full source
  //    card until the page has text, then the workspace (source bar,
  //    toolbar, document and tools side by side).
  const uploadArea = (
              <div className={`border-2 border-dashed rounded-2xl transition-colors duration-300 ${
                isDragging
                  ? 'border-indigo-500 bg-indigo-500/5'
                  : darkMode ? 'border-white/20 hover:border-indigo-500/50' : 'border-slate-300 hover:border-indigo-400'
              }`}>
                {isLoadingInput ? (
                  <div className={`flex flex-col items-center justify-center gap-3 py-16 ${textMutedClass}`}>
                    <Loader2 className="w-6 h-6 animate-spin text-indigo-400" />
                    <T v={ui.opening} />
                  </div>
                ) : (
                  <FileUpload
                    darkMode={darkMode}
                    onChange={(files) => processFiles(files)}
                    onCameraClick={() => setShowScanner(true)}
                  />
                )}
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleImageUpload}
                  accept="image/*,.tif,.tiff,application/pdf"
                  multiple
                  className="hidden"
                />
                {inputError && (
                  <p className={`px-6 pb-6 -mt-2 text-xs ${darkMode ? 'text-red-400' : 'text-red-700'} flex items-center justify-center gap-2`}>
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    {inputError}
                  </p>
                )}
              </div>
  );
  /** "Continue where you left off": saved work on this device. */
  const savedWorkList = (openingJob || savedJobs.length > 0) && (
    <section className="mt-6" aria-labelledby="saved-work-title" data-testid="saved-work">
      <div className="mb-3 flex items-baseline justify-between gap-3 flex-wrap">
        <h2 id="saved-work-title" className={`text-base font-semibold ${textClass}`}>
          <T v={jobsCopy.continueTitle} />
        </h2>
        <T v={jobsCopy.continueHint} className={`text-xs ${textMutedClass}`} />
      </div>
      {openingJob ? (
        <p className={`flex items-center gap-2 text-sm ${textMutedClass}`}>
          <Loader2 className="w-4 h-4 animate-spin text-indigo-400" /> <T v={jobsCopy.opening} />
        </p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {savedJobs.map((job) => (
            <li
              key={job.id}
              className={`flex items-center gap-3 rounded-2xl border p-3 ${darkMode ? 'border-white/10 bg-white/5' : 'border-slate-200 bg-white'}`}
            >
              {job.thumb ? (
                <img src={job.thumb} alt="" className="w-12 h-14 shrink-0 rounded-lg object-cover bg-white" />
              ) : (
                <span className={`w-12 h-14 shrink-0 rounded-lg flex items-center justify-center ${darkMode ? 'bg-white/10' : 'bg-slate-100'}`}>
                  <FileText className="w-5 h-5 text-indigo-400" aria-hidden="true" />
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className={`block truncate text-sm font-medium ${textClass}`} dir="auto">{job.name}</span>
                <span className={`block text-xs ${textMutedClass}`}>
                  {job.pageCount > 1
                    ? fill(t(jobsCopy.summary), { read: job.readCount, pages: job.pageCount, reviewed: job.reviewedCount })
                    : t(jobsCopy.summaryOne)}
                </span>
                <span className={`block text-[11px] ${textMutedClass}`}>
                  {fill(t(jobsCopy.savedAgo), { time: new Date(job.updatedAt).toLocaleString(uiLang === 'ug' ? 'ug' : 'en') })}
                </span>
              </span>
              <button
                type="button"
                onClick={() => continueJob(job.id)}
                className="min-h-10 px-3 rounded-xl text-sm font-medium bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white shrink-0"
              >
                <T v={jobsCopy.continue} />
              </button>
              <button
                type="button"
                onClick={() => forgetJob(job)}
                className={`min-h-10 min-w-10 rounded-xl flex items-center justify-center shrink-0 ${iconButtonClass}`}
                title={t(jobsCopy.remove)}
                aria-label={t(jobsCopy.remove)}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
  const imageToolsButton = (
                  <button
                    type="button"
                    onClick={() => setShowImageTools(!showImageTools)}
                    aria-expanded={showImageTools}
                    className={`min-h-10 px-3 py-1.5 rounded-lg text-sm flex items-center gap-2 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                      showImageTools
                        ? (darkMode ? 'bg-indigo-500/15 text-indigo-200 ring-1 ring-indigo-500/40' : 'bg-indigo-100 text-indigo-800 ring-1 ring-indigo-300')
                        : darkMode ? 'bg-white/5 hover:bg-white/10 text-gray-400' : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                    }`}
                  >
                    <Contrast className="w-4 h-4" />
                    <T v={ui.imageTools} />
                  </button>
  );
  const removeButton = (
                  <button
                    type="button"
                    onClick={clearAll}
                    disabled={isProcessing}
                    aria-label={t(ui.remove)}
                    title={t(ui.remove)}
                    className="p-2 bg-red-500/80 hover:bg-red-500 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
                  >
                    <X className="w-5 h-5" />
                  </button>
  );
  const imageToolsPanel = showImageTools && (
                  <div className={`p-4 rounded-xl space-y-5 ${darkMode ? 'bg-black/30' : 'bg-slate-100'}`}>

                    {/* Enhancement preset */}
                    <div>
                      <label className={`text-sm ${textMutedClass} flex items-center gap-2 mb-2`}>
                        <Wand2 className="w-4 h-4" /> <T v={ui.enhance} />
                        <T v={language === 'uig' && preprocessPreset === 'auto' ? presetHints.lines : presetHints[preprocessPreset]} className="text-xs" />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setPreprocessPreset(preset)}
                            title={t(presetHints[preset])}
                            aria-pressed={preprocessPreset === preset}
                            className={`min-h-9 px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                              preprocessPreset === preset
                                ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow ring-1 ring-white/20'
                                : darkMode
                                  ? 'bg-white/5 text-gray-400 hover:bg-white/10 border border-white/10'
                                  : 'bg-white text-slate-600 hover:bg-slate-200 border border-slate-200'
                            }`}
                          >
                            {preprocessPreset === preset && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                            <T v={presetNames[preset] ?? preset} />
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Straighten a photographed page */}
                    <div>
                      <label className={`text-sm ${textMutedClass} flex items-center gap-2 mb-2`}>
                        <Crop className="w-4 h-4" aria-hidden="true" />
                        <T v={straightenCopy.label} />
                        <T v={straightenCopy.hint} className="text-xs" />
                      </label>
                      <div className="flex flex-wrap gap-2" role="group" aria-label={t(straightenCopy.label)}>
                        {[true, false].map((value) => (
                          <button
                            key={String(value)}
                            type="button"
                            onClick={() => setStraightenPage(value)}
                            aria-pressed={straightenPage === value}
                            data-straighten={value ? 'on' : 'off'}
                            className={`min-h-9 px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                              straightenPage === value
                                ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow ring-1 ring-white/20'
                                : darkMode
                                  ? 'bg-white/5 text-gray-400 hover:bg-white/10 border border-white/10'
                                  : 'bg-white text-slate-600 hover:bg-slate-200 border border-slate-200'
                            }`}
                          >
                            {straightenPage === value && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                            <T v={value ? straightenCopy.on : straightenCopy.off} />
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Fix OCR slips with the word list */}
                    <div>
                      <label className={`text-sm ${textMutedClass} flex items-center gap-2 mb-2`}>
                        <SpellCheck className="w-4 h-4" aria-hidden="true" />
                        <T v={autocorrectCopy.label} />
                        <T v={autocorrectCopy.hint} className="text-xs" />
                      </label>
                      <div className="flex flex-wrap gap-2" role="group" aria-label={t(autocorrectCopy.label)}>
                        {[true, false].map((value) => (
                          <button
                            key={String(value)}
                            type="button"
                            onClick={() => setAutoCorrect(value)}
                            aria-pressed={autoCorrect === value}
                            data-autocorrect={value ? 'on' : 'off'}
                            className={`min-h-9 px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                              autoCorrect === value
                                ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow ring-1 ring-white/20'
                                : darkMode
                                  ? 'bg-white/5 text-gray-400 hover:bg-white/10 border border-white/10'
                                  : 'bg-white text-slate-600 hover:bg-slate-200 border border-slate-200'
                            }`}
                          >
                            {autoCorrect === value && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                            <T v={value ? autocorrectCopy.on : autocorrectCopy.off} />
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Page segmentation mode */}
                    <div>
                      <label className={`text-sm ${textMutedClass} flex items-center gap-2 mb-2`}>
                        <SlidersHorizontal className="w-4 h-4" /> <T v={ui.layout} />
                        <T v={layoutHints[segmentationMode]} className="text-xs" />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {SEGMENTATION_MODES.map((mode) => (
                          <button
                            key={mode.id}
                            type="button"
                            onClick={() => setSegmentationMode(mode.id)}
                            title={t(layoutHints[mode.id] ?? mode.hint)}
                            aria-pressed={segmentationMode === mode.id}
                            className={`min-h-9 px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                              segmentationMode === mode.id
                                ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow ring-1 ring-white/20'
                                : darkMode
                                  ? 'bg-white/5 text-gray-400 hover:bg-white/10 border border-white/10'
                                  : 'bg-white text-slate-600 hover:bg-slate-200 border border-slate-200'
                            }`}
                          >
                            {segmentationMode === mode.id && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                            <T v={layoutNames[mode.id] ?? mode.label} />
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div>
                        <label htmlFor="adjust-brightness" className={`text-sm ${textMutedClass} flex items-center gap-2 mb-2`}>
                          <Sun className="w-4 h-4" /> <T v={ui.brightness} />: <span dir="ltr">{imageAdjustments.brightness}%</span>
                        </label>
                        <input
                          id="adjust-brightness"
                          type="range"
                          min="50"
                          max="150"
                          value={imageAdjustments.brightness}
                          onChange={(e) => setImageAdjustments(prev => ({ ...prev, brightness: e.target.value }))}
                          className="w-full accent-indigo-500"
                        />
                      </div>
                      <div>
                        <label htmlFor="adjust-contrast" className={`text-sm ${textMutedClass} flex items-center gap-2 mb-2`}>
                          <Contrast className="w-4 h-4" /> <T v={ui.contrast} />: <span dir="ltr">{imageAdjustments.contrast}%</span>
                        </label>
                        <input
                          id="adjust-contrast"
                          type="range"
                          min="50"
                          max="150"
                          value={imageAdjustments.contrast}
                          onChange={(e) => setImageAdjustments(prev => ({ ...prev, contrast: e.target.value }))}
                          className="w-full accent-indigo-500"
                        />
                      </div>
                      <div>
                        <label htmlFor="adjust-rotation" className={`text-sm ${textMutedClass} flex items-center gap-2 mb-2`}>
                          <RotateCcw className="w-4 h-4" /> <T v={ui.rotation} />: <span dir="ltr">{imageAdjustments.rotation}°</span>
                        </label>
                        <input
                          id="adjust-rotation"
                          type="range"
                          min="0"
                          max="360"
                          value={imageAdjustments.rotation}
                          onChange={(e) => setImageAdjustments(prev => ({ ...prev, rotation: e.target.value }))}
                          className="w-full accent-indigo-500"
                        />
                      </div>
                    </div>
                  </div>
                );
  const pageStrip = (
                <PageStrip
                  pages={pages}
                  activeIndex={activePage}
                  onSelect={(index) => { setActivePage(index); setShowBoxEditor(false); }}
                  onNextUnreviewed={nextUnreviewed}
                  darkMode={darkMode}
                  processingIndex={batch ? batch.active : (isProcessing ? activePage : null)}
                />
  );
  /** One picture, and nothing to read in it: say so, rather than just showing the button again. */
  const noTextNote = !isMultiPage && !isProcessing && page?.outcome === 'empty' && !text && (
    <p
      role="status"
      data-testid="no-text"
      className={`rounded-xl border px-4 py-3 flex items-start gap-3 text-sm ${
        darkMode ? 'bg-amber-500/10 border-amber-500/30 text-amber-100' : 'bg-amber-50 border-amber-300 text-amber-900'
      }`}
    >
      <AlertTriangle className="w-5 h-5 mt-0.5 shrink-0 text-amber-500" aria-hidden="true" />
      <T v={ui.noText} />
    </p>
  );
  const batchSummaryBox = batchSummary && (batchSummary.empty.length > 0 || batchSummary.failed.length > 0) && (
                  <div
                    role="alert"
                    data-testid="batch-summary"
                    className={`rounded-xl border px-4 py-3 flex items-start gap-3 ${
                      darkMode ? 'bg-amber-500/10 border-amber-500/30 text-amber-100' : 'bg-amber-50 border-amber-300 text-amber-900'
                    }`}
                  >
                    <AlertTriangle className="w-5 h-5 mt-0.5 shrink-0 text-amber-500" />
                    <div className="flex-1 text-sm space-y-1">
                      <p className="font-semibold">
                        <T v={{
                          ug: fill(ui.batchNoText.ug, { n: batchSummary.empty.length + batchSummary.failed.length }),
                          en: fill(ui.batchNoText.en, { n: batchSummary.empty.length + batchSummary.failed.length, total: batchSummary.total }),
                        }} />
                        {batchSummary.empty.length > 0 && <> · <T v={ui.batchEmpty} />: <span dir="ltr">{pageList(batchSummary.empty)}</span></>}
                        {batchSummary.failed.length > 0 && <> · <T v={ui.batchFailed} />: <span dir="ltr">{pageList(batchSummary.failed)}</span></>}
                      </p>
                      <T v={ui.batchAdvice} as="p" className="text-xs opacity-80" />
                    </div>
                    <button
                      type="button"
                      onClick={() => setBatchSummary(null)}
                      className="p-1.5 rounded-lg hover:bg-black/10"
                      aria-label={t(ui.dismiss)}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                );
  const pageRegion = page?.region ?? null;
  const showingProcessed = showPreprocessedPreview && preprocessInfo;
  const turnedImage = rotatedCompare && rotatedCompare.source === image && rotatedCompare.angle === compareRotation
    ? rotatedCompare.url
    : null;
  /** The preview shows the page as it will be read (turned, when a rotation is set). */
  const previewTurned = !compareRotation || Boolean(turnedImage);
  /** Under the page preview: choose a part of the page to read. */
  const areaControls = image && !showingProcessed && (
    <div className="mt-3 flex items-center justify-center gap-2 flex-wrap text-sm" data-testid="area-controls">
      {selectingArea ? (
        <>
          <span className={`flex items-center gap-2 ${textMutedClass}`}>
            <SquareDashedMousePointer className="w-4 h-4 text-indigo-400" aria-hidden="true" />
            <T v={areaCopy.hint} />
          </span>
          <button
            type="button"
            onClick={() => setSelectingArea(false)}
            disabled={!pageRegion}
            className="min-h-9 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium disabled:opacity-40 flex items-center gap-1.5"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <T v={areaCopy.done} />
          </button>
          <button
            type="button"
            onClick={() => { setSelectingArea(false); patchPage(activePage, { region: null }); }}
            className={`min-h-9 px-3 py-1.5 rounded-lg text-xs ${iconButtonClass}`}
          >
            <T v={areaCopy.cancel} />
          </button>
        </>
      ) : pageRegion ? (
        <>
          <span className="flex items-center gap-2 px-2.5 py-1 rounded-full text-xs bg-indigo-500/15 text-indigo-300" data-testid="area-selected">
            <SquareDashedMousePointer className="w-3.5 h-3.5" aria-hidden="true" />
            <T v={areaCopy.selected} />
          </span>
          <button type="button" onClick={() => setSelectingArea(true)} className={`min-h-9 px-3 py-1.5 rounded-lg text-xs ${iconButtonClass}`}>
            <T v={areaCopy.change} />
          </button>
          <button type="button" onClick={() => patchPage(activePage, { region: null })} className={`min-h-9 px-3 py-1.5 rounded-lg text-xs ${iconButtonClass}`}>
            <T v={areaCopy.whole} />
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setSelectingArea(true)}
          disabled={isProcessing}
          className={`min-h-9 px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 disabled:opacity-40 ${iconButtonClass}`}
          title={t(areaCopy.select)}
        >
          <SquareDashedMousePointer className="w-4 h-4" aria-hidden="true" />
          <T v={areaCopy.select} />
        </button>
      )}
    </div>
  );
  const imagePreview = (
                <div className="relative overflow-hidden rounded-2xl">
                  {image && !showingProcessed && (selectingArea || pageRegion) ? (
                    <RegionSelector
                      src={compareRotation ? (turnedImage ?? image) : image}
                      alt="Uploaded"
                      // With a rotation set, boxes are drawn on (and cut from) the
                      // turned page: until its preview matches this page, show no
                      // box and allow no drawing, or the box would be measured on
                      // the unturned image.
                      region={previewTurned ? pageRegion : null}
                      editing={selectingArea && previewTurned}
                      onChange={(next) => patchPage(activePage, { region: next })}
                      imgClassName={`${hasResult ? 'max-h-[70vh]' : 'max-h-[350px]'} rounded-xl`}
                      imgStyle={{ filter: `brightness(${imageAdjustments.brightness}%) contrast(${imageAdjustments.contrast}%)` }}
                    />
                  ) : image ? (
                    <img
                      src={showingProcessed ? preprocessInfo.dataUrl : (compareRotation ? (turnedImage ?? image) : image)}
                      alt="Uploaded"
                      className={`w-full ${hasResult ? 'max-h-[70vh]' : 'max-h-[350px]'} object-contain rounded-xl`}
                      style={showingProcessed ? undefined : {
                        filter: `brightness(${imageAdjustments.brightness}%) contrast(${imageAdjustments.contrast}%)`,
                      }}
                    />
                  ) : (
                    <div className={`h-[240px] rounded-xl flex flex-col items-center justify-center gap-2 text-xs ${
                      darkMode ? 'bg-white/5 text-gray-400' : 'bg-slate-100 text-slate-600'
                    }`}>
                      {page?.render ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
                          <T v={{ ug: fill(ui.rendering.ug, { n: activePage + 1 }), en: fill(ui.rendering.en, { n: activePage + 1 }) }} />
                        </>
                      ) : (
                        <>
                          <FileText className="w-5 h-5" />
                          <T v={ui.noImage} />
                        </>
                      )}
                    </div>
                  )}
                  {showPreprocessedPreview && preprocessInfo && (
                    <span className="absolute top-2 left-2 px-2 py-1 rounded-lg text-[11px] font-medium bg-black/70 text-white backdrop-blur-sm">
                      <T v={ui.engineSees} />
                    </span>
                  )}
                  {areaControls}
                </div>
  );
  const preprocessBox = preprocessInfo && (
                  <div className={`rounded-xl px-4 py-3 text-xs ${darkMode ? 'bg-black/30 text-gray-400' : 'bg-slate-100 text-slate-600'}`}>
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <span className="flex items-center gap-2">
                        <Wand2 className="w-3.5 h-3.5 text-indigo-400" />
                        <T v={preprocessInfo.preset === LINE_READER_PRESET ? ui.readBy : ui.enhancedAs} /> <strong className="font-semibold"><T v={presetNames[preprocessInfo.preset] ?? preprocessInfo.preset} /></strong>
                        {preprocessInfo.straightened && (
                          <span data-testid="straightened-note"> · <T v={straightenCopy.done} /></span>
                        )}
                        {preprocessInfo.skewAngle !== 0 && (
                          <> · <T v={ui.straightenedBy} /> <span dir="ltr">{preprocessInfo.skewAngle.toFixed(1)}°</span></>
                        )}
                        {ocrResult?.columns > 1 && (
                          <> · {fill(t(['uig', 'ara'].includes(ocrResult.language)
                            ? { ug: '{n} ئىستون، ئوڭدىن سولغا ئوقۇلدى', en: '{n} columns, read right to left' }
                            : { ug: '{n} ئىستون، سولدىن ئوڭغا ئوقۇلدى', en: '{n} columns, read left to right' }), { n: ocrResult.columns })}</>
                        )}
                      </span>
                      {/* Nothing to compare when the original was read as it is. */}
                      {preprocessInfo.steps.length > 0 && <button
                        onClick={() => setShowPreprocessedPreview(!showPreprocessedPreview)}
                        className={`min-h-9 sm:min-h-0 px-2.5 py-1 rounded-lg transition-all ${
                          showPreprocessedPreview
                            ? 'bg-indigo-600 text-white'
                            : darkMode ? 'bg-white/5 hover:bg-white/10' : 'bg-white hover:bg-slate-200 border border-slate-200'
                        }`}
                      >
                        <T v={showPreprocessedPreview ? ui.showOriginal : ui.showProcessed} />
                      </button>}
                    </div>
                    {preprocessInfo.steps.length > 0 && <details className="mt-2">
                      <summary className="cursor-pointer hover:underline">
                        <T v={{ ug: fill(ui.stepsApplied.ug, { n: preprocessInfo.steps.length }), en: fill(ui.stepsApplied.en, { n: preprocessInfo.steps.length }) }} />
                      </summary>
                      <ul className="mt-1.5 space-y-0.5 ltr:pl-4 rtl:pr-4 list-disc opacity-80">
                        {preprocessInfo.steps.map((step, i) => (
                          <li key={i}>{step}</li>
                        ))}
                      </ul>
                    </details>}
                  </div>
                );
  const processingStatus = (
                  <Suspense fallback={<div className="flex justify-center py-4"><Loader2 className="w-6 h-6 animate-spin text-indigo-400" /></div>}>
                    <ProcessingStatus
                      phase={progressPhase}
                      progress={progress}
                      batch={batch}
                      darkMode={darkMode}
                    />
                  </Suspense>
  );
  const processButtons = (
                <div className="flex justify-center gap-3 flex-wrap">
                  <button
                    onClick={() => (isMultiPage ? processAllPages() : processImage())}
                    disabled={!isMultiPage && !image}
                    className="min-h-14 px-8 py-4 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl font-semibold flex items-center gap-3 transition-[transform,box-shadow,background-color] duration-200 shadow-lg shadow-indigo-500/25 hover:-translate-y-0.5 hover:shadow-indigo-500/40 active:translate-y-0 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-black"
                  >
                      <>
                        <FileText className="w-5 h-5" />
                        {isMultiPage ? (
                          <T v={{ ug: `${ui.allPages.ug} (${pages.length})`, en: `All ${pages.length} pages` }} />
                        ) : (
                          <>
                            <T v={ui.extract} />
                            <kbd dir="ltr" className="text-xs opacity-70 font-sans">Ctrl+Enter</kbd>
                          </>
                        )}
                      </>
                  </button>
                  {isMultiPage && (
                    <button
                      onClick={processImage}
                      disabled={!image}
                      className={`px-5 py-4 rounded-xl font-medium flex items-center gap-2 transition-all disabled:opacity-50 ${
                        darkMode
                          ? 'bg-white/5 hover:bg-white/10 text-white border border-white/10'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                      }`}
                      title={t(ui.readOne)}
                    >
                      <ScanText className="w-4 h-4" />
                      <T v={{ ug: `${ui.thisPage.ug} (${activePage + 1})`, en: `Page ${activePage + 1}` }} />
                    </button>
                  )}
                </div>
  );
  const comparing = docView === 'compare' && !showBoxEditor;
  /** Compare: the page image, scrollable, with zoom and the processed view. */
  /** Compare shows the cleaned page with its lines linked to the text. */
  const linking = canLink && compareLink;
  const compareImage = (
    <figure className="min-w-0 order-first md:order-last md:sticky md:top-[10rem]" data-testid="compare-image">
      <figcaption className="mb-2 flex items-center justify-between gap-2 flex-wrap">
        <span className={`text-sm flex items-center gap-2 ${textClass}`}>
          <ImageIcon className="w-4 h-4 text-indigo-400" aria-hidden="true" />
          <T v={linking ? ui.engineSees : docTabs.original} />
        </span>
        <span className="flex items-center gap-1.5">
          {canLink && (
            <button
              type="button"
              onClick={() => setCompareLink(!compareLink)}
              aria-pressed={compareLink}
              data-testid="link-lines"
              className={`min-h-9 sm:min-h-0 px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                compareLink ? 'bg-indigo-600 text-white' : iconButtonClass
              }`}
              title={t(lineLinkCopy.toggleTitle)}
            >
              <Rows3 className="w-3.5 h-3.5" aria-hidden="true" />
              <T v={lineLinkCopy.toggle} />
            </button>
          )}
          {preprocessInfo && !linking && (
            <button
              type="button"
              onClick={() => setShowPreprocessedPreview(!showPreprocessedPreview)}
              aria-pressed={showPreprocessedPreview}
              className={`min-h-9 sm:min-h-0 px-2.5 py-1.5 rounded-lg text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                showPreprocessedPreview ? 'bg-indigo-600 text-white' : iconButtonClass
              }`}
              title={t(ui.engineSees)}
            >
              <T v={showPreprocessedPreview ? ui.showOriginal : ui.showProcessed} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setCompareZoom(!compareZoom)}
            aria-pressed={compareZoom}
            className={`p-2 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${compareZoom ? 'bg-indigo-600 text-white' : iconButtonClass}`}
            title={t(compareZoom ? { ug: 'بەتنى ئىستونغا سىغدۇرۇش', en: 'Fit the page to the column' } : { ug: 'ئۇششاق خەتنى ئوقۇش ئۈچۈن چوڭايتىش', en: 'Zoom in to read small print' })}
            aria-label={t(compareZoom ? { ug: 'كىچىكلىتىش', en: 'Zoom out' } : { ug: 'چوڭايتىش', en: 'Zoom in' })}
          >
            {compareZoom ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
          </button>
        </span>
      </figcaption>
      <div
        ref={linkScrollerRef}
        className={`relative rounded-xl border overflow-auto overscroll-contain h-[50vh] md:h-[calc(100vh-17rem)] min-h-72 ${
          darkMode ? 'bg-white/5 border-white/15' : 'bg-slate-100 border-slate-300'
        }`}
      >
        {linking ? (
          <div className={`relative ${compareZoom ? 'w-[200%]' : 'w-full'}`} data-testid="linked-page">
            <img
              src={preprocessInfo.dataUrl}
              alt={t(ui.engineSees)}
              onLoad={(e) => setLinkImageSize({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })}
              onClick={() => setCompareZoom(!compareZoom)}
              className={`block w-full ${compareZoom ? 'cursor-zoom-out' : 'cursor-zoom-in'}`}
            />
            {linkImageSize?.width > 0 && ocrLines.map((line, i) => {
              const { x0, y0, x1, y1 } = line.bbox;
              const W = linkImageSize.width;
              const H = linkImageSize.height;
              const active = i === activeLine;
              return (
                <button
                  key={i}
                  type="button"
                  tabIndex={-1}
                  data-line={i}
                  aria-label={fill(t(lineLinkCopy.line), { n: i + 1 })}
                  title={t(lineLinkCopy.hint)}
                  onClick={(e) => { e.stopPropagation(); goToTextLine(i); }}
                  className={`absolute rounded-sm transition-colors ${
                    active
                      ? 'bg-indigo-500/25 ring-2 ring-indigo-500'
                      : 'hover:bg-indigo-500/10 hover:ring-1 hover:ring-indigo-400/60'
                  }`}
                  style={{
                    left: `${(Math.max(0, x0 - 4) / W) * 100}%`,
                    top: `${(Math.max(0, y0 - 4) / H) * 100}%`,
                    width: `${((x1 - x0 + 8) / W) * 100}%`,
                    height: `${((y1 - y0 + 8) / H) * 100}%`,
                  }}
                />
              );
            })}
          </div>
        ) : image ? (
          <img
            src={showPreprocessedPreview && preprocessInfo
              ? preprocessInfo.dataUrl
              : (rotatedCompare && rotatedCompare.source === image && rotatedCompare.angle === compareRotation ? rotatedCompare.url : image)}
            alt={`Original page${isMultiPage ? ` ${activePage + 1}` : ''}`}
            data-rotation={showPreprocessedPreview && preprocessInfo ? 'processed' : (rotatedCompare?.angle ?? 0)}
            onClick={() => setCompareZoom(!compareZoom)}
            className={`block ${compareZoom ? 'w-[200%] max-w-none cursor-zoom-out' : 'w-full cursor-zoom-in'}`}
            style={showPreprocessedPreview && preprocessInfo ? undefined : {
              filter: `brightness(${imageAdjustments.brightness}%) contrast(${imageAdjustments.contrast}%)`,
            }}
          />
        ) : (
          <div className={`h-full flex flex-col items-center justify-center gap-2 text-xs ${textMutedClass}`}>
            {page?.render ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
                <T v={{ ug: fill(ui.rendering.ug, { n: activePage + 1 }), en: fill(ui.rendering.en, { n: activePage + 1 }) }} />
              </>
            ) : (
              <>
                <FileText className="w-5 h-5" />
                <T v={ui.noImage} />
              </>
            )}
          </div>
        )}
      </div>
      {linking && linkNotice && (
        <p className="mt-2 text-xs text-amber-500" role="status"><T v={linkNotice} /></p>
      )}
    </figure>
  );
  const boxEditor = showBoxEditor && ocrResult && preprocessInfo && (
                <div className="mb-4">
                  <Suspense fallback={<div className="flex justify-center py-6"><Loader2 className="w-6 h-6 animate-spin text-indigo-400" /></div>}>
                  <BoxEditor
                    key={`${page.id}-${ocrResult.durationMs}-${ocrResult.lines?.length ?? 0}`}
                    result={ocrResult}
                    imageUrl={preprocessInfo.dataUrl}
                    darkMode={darkMode}
                    onApply={applyBoxEdits}
                    onClose={() => setShowBoxEditor(false)}
                  />
                  </Suspense>
                </div>
              );
  const aiPanel = aiAvailability?.available && (
                <div className={`rounded-xl px-4 py-3 ${
                  shouldSuggestFallback(ocrResult)
                    ? darkMode ? 'bg-amber-500/10 border border-amber-500/30' : 'bg-amber-50 border border-amber-200'
                    : darkMode ? 'bg-black/30' : 'bg-slate-100'
                }`}>
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className={`text-xs ${textMutedClass} flex items-start gap-2`}>
                      {shouldSuggestFallback(ocrResult) ? (
                        <>
                          <AlertTriangle className="w-4 h-4 mt-px text-amber-500 shrink-0" />
                          <span>
                            <span className={darkMode ? 'text-amber-300' : 'text-amber-700'}>
                              {t(aiCopy.unreliable)}
                            </span>{' '}
                            {fill(t(aiCopy.unreliableHint), { name: aiAvailability.label })}
                          </span>
                        </>
                      ) : (
                        <>
                          <Sparkle className="w-4 h-4 mt-px text-indigo-400 shrink-0" />
                          <span>{fill(t(aiCopy.secondOpinion), { name: aiAvailability.label })}</span>
                        </>
                      )}
                    </div>

                    <button
                      onClick={runAiFallback}
                      disabled={isTranscribingWithAi || !image || !isOnline || aiQuota?.remaining === 0}
                      className="px-4 py-2 rounded-xl text-sm font-medium flex items-center gap-2 transition-all bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white disabled:opacity-50 shrink-0"
                    >
                      {isTranscribingWithAi ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <T v={aiCopy.reading} />
                        </>
                      ) : (
                        <>
                          <Sparkle className="w-4 h-4" />
                          <T v={aiCopy.improve} />
                        </>
                      )}
                    </button>
                  </div>

                  {/* Sending the image off the device is worth stating plainly,
                      once, at the point of decision. */}
                  <p className={`mt-2 text-[11px] ${textMutedClass} flex items-center justify-between gap-3 flex-wrap`}>
                    <span>{fill(t(aiCopy.sends), { name: aiAvailability.label })}</span>
                    {aiQuota?.limit != null && (
                      <span
                        className={aiQuota.remaining === 0 ? (darkMode ? 'text-amber-300' : 'text-amber-800') : ''}
                        title={fill(t(aiCopy.resets), { time: new Date(aiQuota.resetAt).toLocaleString() })}
                      >
                        {fill(t(aiCopy.quota), { left: aiQuota.remaining, limit: aiQuota.limit })}
                      </span>
                    )}
                  </p>

                  {aiError && (
                    <p className={`mt-2 text-xs ${darkMode ? 'text-red-400' : 'text-red-700'} flex items-center gap-2`}>
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {t(aiError)}
                    </p>
                  )}
                </div>
              );

  return (
    <>
      {/* Main Content */}
      <main
        id="content"
        tabIndex={-1}
        className={`flex-1 focus:outline-none ${hasResult ? 'py-5 md:py-6' : 'py-8 md:py-10'} px-4 relative ${darkMode ? 'bg-black' : 'bg-slate-50'}`}
      >
        <div className={`${hasResult ? 'max-w-[1600px]' : 'max-w-4xl'} mx-auto transition-[max-width] duration-300`}>
          {/* Section Header */}
          <div className={`text-center ${hasResult ? 'mb-4' : 'mb-8'}`}>
            {/* Once the page has text, a one-line heading, so the work
                comes up the screen. */}
            <h1 className={`font-bold ${textClass} ${hasResult ? 'text-lg md:text-xl flex items-baseline justify-center gap-x-3 flex-wrap' : 'text-2xl md:text-3xl'}`}>
              <T v={ocrPageCopy.title} className="block" />
            </h1>
            {!hasResult && (
              <p className={`mt-4 ${textMutedClass} flex flex-col sm:flex-row items-center justify-center gap-x-3 gap-y-1 flex-wrap`}>
                <T v={ui.pick} />
                <T v={ui.pasteHint} className={`text-xs px-2 py-0.5 rounded-full ${darkMode ? 'bg-indigo-500/20 text-indigo-300' : 'bg-indigo-100 text-indigo-800'}`} />
              </p>
            )}
          </div>

          {/* Language Selector */}
          <div className={hasResult ? 'mb-4' : 'mb-6'}>
            <div ref={languageGroupRef} className="relative flex items-center gap-2 flex-wrap justify-center" role="group" aria-label={t(ui.textLanguage)}>
              {/* The chosen language's pill glides to the new choice. */}
              <span
                ref={languagePillRef}
                className="glide absolute top-0 left-0 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 shadow-lg shadow-indigo-500/30 ring-1 ring-white/20 pointer-events-none"
                style={{ opacity: 0 }}
                aria-hidden="true"
              />
              <Languages className="w-4 h-4 text-indigo-400" aria-hidden="true" />
              {languages.map((lang) => {
                const active = language === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    data-text-lang={lang.code}
                    onClick={() => setLanguage(lang.code)}
                    aria-pressed={active}
                    title={uiLang === 'ug' ? lang.nameEn : lang.name}
                    className={`relative min-h-11 px-4 py-2 rounded-full text-sm font-medium flex items-center gap-1.5 transition-[color,transform] duration-200 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 ${darkMode ? 'focus-visible:ring-offset-black' : 'focus-visible:ring-offset-white'} ${
                      active
                        ? 'text-white'
                        : darkMode
                          ? 'bg-white/5 text-gray-400 hover:bg-white/10 hover:text-gray-200 border border-white/10'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200'
                    }`}
                  >
                    {active && <Check className="relative w-3.5 h-3.5" aria-hidden="true" />}
                    <T v={{ ug: lang.name, en: lang.nameEn }} className="relative" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* ① Source: the file being read. A full card (preview and the
              Extract text button) until the page has text; then a compact
              bar, so the text and the tools to fix it come first. */}
          <div
            ref={dropZoneRef}
            onDragEnter={handleDragEnter}
            onDragLeave={handleDragLeave}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            data-testid="source-card"
            data-compact={hasResult ? 'true' : 'false'}
            className={`rounded-3xl border backdrop-blur-xl transition-all duration-300 mb-6 ${hasResult ? 'p-3 md:p-4' : 'p-6'} ${cardClass} ${
              isDragging ? 'border-indigo-500 bg-indigo-500/10 scale-[1.01]' : ''
            }`}
          >
            {!hasDocument ? <>{uploadArea}{savedWorkList}</> : hasResult ? (
              <div className="space-y-3">
                <div className="flex items-center gap-3 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setDocTab('original')}
                    className={`w-14 h-14 shrink-0 rounded-xl overflow-hidden border flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${darkMode ? 'border-white/10 bg-white/5' : 'border-slate-200 bg-slate-100'}`}
                    title={t(ui.showOriginalPage)}
                    aria-label={t(ui.showOriginalPage)}
                  >
                    {(page?.thumb || image)
                      ? <img src={page?.thumb || image} alt="" className="w-full h-full object-cover" />
                      : <FileText className={`w-5 h-5 ${textMutedClass}`} aria-hidden="true" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm font-medium truncate ${textClass}`} dir="auto">{documentName || 'image'}</p>
                    <p className={`text-xs ${textMutedClass}`}>
                      <T v={isMultiPage
                        ? { ug: fill(ui.pagesRead.ug, { done: processedCount, total: pages.length }), en: fill(ui.pagesRead.en, { done: processedCount, total: pages.length }) }
                        : ui.pageRead} />
                      {preprocessInfo && <> · <T v={presetNames[preprocessInfo.preset] ?? preprocessInfo.preset} /></>}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {imageToolsButton}
                    {!isProcessing && (
                      <div className="flex items-center gap-2" data-testid="rescan">
                        <button
                          type="button"
                          onClick={() => (isMultiPage ? processAllPages() : processImage())}
                          disabled={!isMultiPage && !image}
                          className={`min-h-10 px-3.5 py-2 rounded-lg text-sm font-medium flex items-center gap-2 border transition-colors disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${darkMode ? 'border-white/15 bg-white/5 hover:bg-white/10 text-gray-100' : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'}`}
                          title={t(isMultiPage ? ui.readAll : ui.readAgainTitle)}
                        >
                          <RotateCcw className="w-4 h-4" aria-hidden="true" />
                          <T v={isMultiPage ? { ug: `${sourceBar.allPages.ug} (${pages.length})`, en: `All ${pages.length} pages` } : sourceBar.readAgain} />
                        </button>
                        {isMultiPage && (
                          <button
                            type="button"
                            onClick={processImage}
                            disabled={!image}
                            className={`min-h-10 px-3.5 py-2 rounded-lg text-sm font-medium flex items-center gap-2 border transition-colors disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${darkMode ? 'border-white/15 bg-white/5 hover:bg-white/10 text-gray-100' : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'}`}
                            title={t(ui.readOne)}
                          >
                            <ScanText className="w-4 h-4" aria-hidden="true" />
                            <T v={{ ug: `${ui.thisPage.ug} (${activePage + 1})`, en: `Page ${activePage + 1}` }} />
                          </button>
                        )}
                      </div>
                    )}
                    {removeButton}
                  </div>
                </div>
                {imageToolsPanel}
                {pageStrip}
                {batchSummaryBox}
                {isProcessing && processingStatus}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  {imageToolsButton}
                  {removeButton}
                </div>
                {imageToolsPanel}
                {pageStrip}
                {batchSummaryBox}
                {imagePreview}
                {preprocessBox}
                {/* While reading: the status pill (orb, step, one steady
                    percentage). Otherwise the Extract text button(s). */}
                {noTextNote}
                {isProcessing ? processingStatus : processButtons}
              </div>
            )}
          </div>

          {/* The workspace, once the page has text. */}
          {hasResult && (
            <section aria-label="Result" data-testid="workspace">
              {/* Toolbar: what the result is, and the last step (copy, export,
                  share) always in reach. Stays at the top on wide screens. */}
              <div
                data-testid="result-toolbar"
                className={`mb-4 lg:sticky lg:top-[73px] z-30 rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 flex-wrap backdrop-blur-xl ${
                  darkMode ? 'bg-neutral-950/85 border-white/10' : 'bg-white/90 border-slate-200 shadow-sm'
                }`}
              >
<div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                    darkMode ? 'bg-green-500/20 border border-green-500/30' : 'bg-green-100 border border-green-200'
                  }`}>
                    <FileText className="w-5 h-5 text-green-500" />
                  </div>
                  <div>
                    <h2 className={`font-semibold flex items-center gap-2 ${textClass}`}>
                      <T v={ui.result} />
                      {isMultiPage && (
                        <span className={`flex items-center gap-1 text-xs font-normal ${textMutedClass}`} dir="ltr">
                          <button
                            onClick={() => setActivePage((i) => Math.max(0, i - 1))}
                            disabled={activePage === 0}
                            className="p-0.5 rounded disabled:opacity-30 hover:text-indigo-400"
                            title={`${t({ ug: 'ئالدىنقى بەت', en: 'Previous page' })} ([)`}
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <span>{activePage + 1} / {pages.length}</span>
                          <button
                            onClick={() => setActivePage((i) => Math.min(pages.length - 1, i + 1))}
                            disabled={activePage === pages.length - 1}
                            className="p-0.5 rounded disabled:opacity-30 hover:text-indigo-400"
                            title={`${t({ ug: 'كېيىنكى بەت', en: 'Next page' })} (])`}
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      )}
                    </h2>
                    <div className={`text-xs ${textMutedClass} flex items-center gap-x-2 gap-y-0.5 flex-wrap`}>
                      <T v={{ ug: fill(ui.words.ug, { n: wordCount }), en: fill(ui.words.en, { n: wordCount }) }} />
                      <span>•</span>
                      <T v={{ ug: fill(ui.chars.ug, { n: charCount }), en: fill(ui.chars.en, { n: charCount }) }} />
                      {confidence !== null && confidence !== undefined && (
                        <>
                          <span>•</span>
                          <span className={darkMode
                            ? (confidence > 80 ? 'text-green-400' : confidence > 60 ? 'text-yellow-400' : 'text-red-400')
                            : (confidence > 80 ? 'text-green-700' : confidence > 60 ? 'text-amber-700' : 'text-red-700')}>
                            <T v={{ ug: fill(ui.confidence.ug, { n: confidence }), en: fill(ui.confidence.en, { n: confidence }) }} />
                          </span>
                        </>
                      )}
                      {aiResult && (
                        <>
                          <span>•</span>
                          <span className={`flex items-center gap-1 ${darkMode ? 'text-indigo-300' : 'text-indigo-700'}`}>
                            <Sparkle className="w-3 h-3" />
                            {aiResult.sourceLabel}
                          </span>
                        </>
                      )}
                      {saveState && (
                        <>
                          <span>•</span>
                          <span
                            className={saveState === 'error' ? (darkMode ? 'text-amber-400' : 'text-amber-700') : (darkMode ? 'text-emerald-400' : 'text-emerald-700')}
                            data-testid="save-state"
                            role={saveState === 'error' ? 'alert' : undefined}
                          >
                            <T v={saveState === 'error' ? jobsCopy.saveFailed : jobsCopy.saved} />
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => stepEdit(-1)}
                    disabled={!canUndo(pageHistory)}
                    className={`p-2.5 rounded-xl transition-all disabled:opacity-30 disabled:cursor-not-allowed ${iconButtonClass}`}
                    title={t(ui.undoTitle)}
                    aria-label="Undo"
                  >
                    <Undo className="w-4 h-4 rtl:-scale-x-100" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepEdit(1)}
                    disabled={!canRedo(pageHistory)}
                    className={`p-2.5 rounded-xl transition-all disabled:opacity-30 disabled:cursor-not-allowed ${iconButtonClass}`}
                    title={t(ui.redoTitle)}
                    aria-label="Redo"
                  >
                    <Redo className="w-4 h-4 rtl:-scale-x-100" />
                  </button>
                  <span className={`hidden sm:block w-px h-6 ${darkMode ? 'bg-white/10' : 'bg-slate-200'}`} aria-hidden="true" />
<button
                    onClick={speakText}
                    className={`p-2.5 rounded-xl transition-all ${
                      isSpeaking
                        ? 'bg-indigo-600 text-white'
                        : iconButtonClass
                    }`}
                    title={t(ui.speak)}
                  >
                    {isSpeaking ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
<ScriptSwitch current={currentScript} onChange={convertAllPages} darkMode={darkMode} />
<button
                    onClick={copyToClipboard}
                    className={`px-4 py-2 rounded-xl flex items-center gap-2 transition-all ${
                      copied
                        ? 'bg-green-500/20 text-green-400'
                        : iconButtonClass
                    }`}
                  >
                    {copied ? <CheckCircle className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <T v={copied ? ui.copied : formatted ? ui.copyOriginal : ui.copy} className="text-sm" />
                  </button>
<ExportMenu
                    darkMode={darkMode}
                    pageCount={pages.length}
                    onText={downloadText}
                    onDocx={downloadDocx}
                    onMarkdown={downloadMarkdown}
                    onPdf={downloadSearchablePdf}
                    onGroundTruth={downloadGroundTruth}
                    canGroundTruth={groundTruthAvailable}
                    onFormattedText={formatted ? downloadFormattedText : null}
                    formattedLabel={formatted ? readingModeNames[readingMode] : null}
                  />
<button
                    onClick={shareToWhatsApp}
                    className={`p-2.5 rounded-xl transition-all ${iconButtonClass}`}
                    title={t(ui.whatsapp)}
                  >
                    <MessageCircle className="w-4 h-4" />
                  </button>
                  <button
                    onClick={shareToTelegram}
                    className={`p-2.5 rounded-xl transition-all ${iconButtonClass}`}
                    title={t(ui.telegram)}
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* ② Document: read and edit the text, see the flagged words,
                    or compare with the page image. Comes first (on the right
                    in a right-to-left page, on top on a phone). */}
                <div
                  data-testid="document-pane"
                  data-view={comparing ? 'compare' : docView}
                  className={`${comparing ? 'lg:col-span-12 2xl:col-span-8' : 'lg:col-span-7'} min-w-0 rounded-3xl border backdrop-blur-xl p-3 md:p-4 ${cardClass}`}
                >
                  <div className="mb-3 flex items-center justify-between gap-2 flex-wrap">
                    <TabBar
                      idPrefix="doc"
                      label={t(ui.docTabsLabel)}
                      darkMode={darkMode}
                      value={showBoxEditor ? 'edit' : docView}
                      onChange={chooseDocTab}
                      tabs={[
                        { id: 'edit', icon: PencilLine, ...(formatted ? docTabs.readingCopy : docTabs.text) },
                        ...(hasFlagged ? [{
                          id: 'flagged', icon: SpellCheck, ...docTabs.flagged,
                          badge: imlaCheck.activePageIssues.length + unsure.length + correctionSpans.length,
                          badgeTone: imlaCheck.activePageIssues.length ? 'red' : 'amber',
                          title: t({ ug: 'خاتا يېزىلغان ۋە ئىشەنچسىز ئوقۇلغان سۆزلەر بەلگىلەنگەن تېكىست', en: 'The text with misspelled words and unsure readings marked' }),
                        }] : []),
                        { id: 'original', icon: ImageIcon, ...docTabs.original },
                        { id: 'compare', icon: Columns2, ...docTabs.compare, title: t({ ug: 'بەت رەسىمى تېكىستنىڭ يېنىدا: ئوقۇپ تۇرۇپ تۈزىتىش ئۈچۈن', en: 'The page image beside the text, to read and fix at once' }) },
                      ]}
                    />
                    <div className="flex items-center gap-2 flex-wrap">
                      {isEdited && (
                        <span className={`px-2.5 py-1 rounded-full text-xs ${darkMode ? 'bg-amber-500/15 text-amber-300' : 'bg-amber-100 text-amber-900'}`} data-testid="edited-badge">
                          <T v={ui.edited} />
                        </span>
                      )}
                      {text.trim() && (
                        <button
                          type="button"
                          onClick={toggleReviewed}
                          aria-pressed={Boolean(page?.reviewed)}
                          data-testid="mark-reviewed"
                          className={page?.reviewed
                            ? `${editButtonBase} border-emerald-600 bg-emerald-700 text-white`
                            : editButtonClass}
                          title={t(jobsCopy.reviewedTitle)}
                        >
                          <CheckCircle className="w-4 h-4" />
                          <T v={page?.reviewed ? jobsCopy.reviewed : jobsCopy.markReviewed} />
                        </button>
                      )}
                      {ocrResult?.lines?.length > 0 && preprocessInfo && (
                      <button
                        type="button"
                        onClick={() => setShowBoxEditor(!showBoxEditor)}
                        aria-pressed={showBoxEditor}
                        className={showBoxEditor
                          ? `${editButtonBase} border-indigo-500 bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-lg shadow-indigo-500/25`
                          : editButtonClass}
                        title={t(ui.fixOnImageTitle)}
                      >
                        <ScanText className="w-4 h-4" />
                        <T v={ui.fixOnImage} />
                      </button>
                    )}
                      {isEdited && (
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(t(ui.restoreConfirm))) {
                            setText(readText, 'restore', page?.autocorrect
                              ? { autocorrect: { ...page.autocorrect, changes: page.autocorrect.changes.map((c) => ({ ...c, reverted: false })) } }
                              : {});
                          }
                        }}
                        className={editButtonClass}
                        title={t(ui.restoreTitle)}
                      >
                        <Undo2 className="w-4 h-4" />
                        <T v={ui.restore} />
                      </button>
                    )}
                      <button
                        type="button"
                        onClick={() => openGuide('edit')}
                        className={`p-2.5 rounded-xl transition-all ${darkMode ? 'text-indigo-300 hover:bg-white/10' : 'text-indigo-600 hover:bg-indigo-50'}`}
                        title={t(ui.howToEdit)}
                        aria-label={t(ui.howToEdit)}
                      >
                        <CircleHelp className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Word editor, when open, in place of the tabs' content.
                      Keyed on the result so a fresh recognition remounts it. */}
                  {boxEditor}

                  <div
                    id={comparing ? 'doc-panel-compare' : 'doc-panel-edit'}
                    role="tabpanel"
                    aria-labelledby={comparing ? 'doc-tab-compare' : 'doc-tab-edit'}
                    hidden={showBoxEditor || (docView !== 'edit' && docView !== 'compare')}
                    className={comparing ? 'grid grid-cols-1 md:grid-cols-2 gap-4 items-start' : ''}
                    data-testid={comparing ? 'compare-view' : undefined}
                  >
                    {/* Compare: the page image. Second in the markup, so on the
                        left of a right-to-left page; on a phone, above the text. */}
                    {comparing && compareImage}
                    <div className="min-w-0" data-testid={comparing ? 'compare-text' : undefined}>
                    {formatted && (
                <ReadingPreview
                  key={`${page.id}-${readingMode}`}
                  result={formatted}
                  copy={shownCopy}
                  onEditCopy={(value) => setCopyEdit(editCopy(copyEdit, formatted.text, value))}
                  onDiscardCopy={() => setCopyEdit(null)}
                  onKeepCopy={() => setCopyEdit(keepCopy(copyEdit, formatted.text))}
                  darkMode={darkMode}
                  modeLabel={readingModeNames[readingMode]}
                  onBack={() => setReadingMode('original')}
                  onEdit={() => {
                    setReadingMode('original');
                    // The text box is shown again on the next render.
                    setTimeout(() => textAreaRef.current?.focus(), 0);
                  }}
                  onToggleBreak={setBreakOverride}
                  onResetBreaks={resetBreakOverrides}
                  overrideCount={Object.keys(readingOverrides).length}
                />
              )}
                    <div hidden={Boolean(formatted)}>
                      <label htmlFor="result-text" className="sr-only">{t(ui.editLabel)}</label>
<div className={`rounded-xl p-4 border transition-colors focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/30 ${
                  darkMode ? 'bg-black/40 border-white/15 hover:border-white/30' : 'bg-white border-slate-300 hover:border-slate-400'
                }`}>
                  <textarea
                    id="result-text"
                    ref={textAreaRef}
                    value={text}
                    onChange={(e) => setText(e.target.value, 'typing')}
                    onSelect={comparing && linking ? onTextCaret : undefined}
                    placeholder={isMultiPage && !text ? fill(t(ui.notReadYet), { n: activePage + 1 }) : undefined}
                    className={`w-full ${comparing ? 'h-[60vh] md:h-[calc(100vh-19rem)]' : 'h-[55vh]'} min-h-72 bg-transparent uyghur-text leading-relaxed text-lg resize-y focus:outline-none cursor-text ${textClass}`}
                    dir="auto"
                    spellCheck={false}
                  />
                </div>
                      <p className={`mt-2 text-xs flex flex-wrap gap-x-2 ${textMutedClass}`}>
                        <T v={ui.editHint} />
                      </p>
                    </div>
                    </div>
                  </div>

                  {hasFlagged && docView === 'flagged' && !showBoxEditor && (
                    <div id="doc-panel-flagged" role="tabpanel" aria-labelledby="doc-tab-flagged">
                      {/* What the two kinds of marks mean, with their counts. */}
                      <div className={`mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs ${textMutedClass}`} data-testid="flagged-legend">
                        {imlaCheck.hasResults ? (
                          <span className="flex items-center gap-2">
                            <span className="w-6 border-b-2 border-dotted border-red-400" aria-hidden="true" />
                            <span className={`tabular-nums font-semibold ${darkMode ? 'text-red-400' : 'text-red-700'}`}>{imlaCheck.activePageIssues.length}</span>
                            <T v={flaggedLegend.spelling} />
                          </span>
                        ) : (
                          <span className="flex items-center gap-2">
                            <T v={flaggedLegend.runCheck} />
                          </span>
                        )}
                        {unsure.length > 0 && (
                          <span className="flex items-center gap-2" title={`Words the engine read with under ${unsureBelow(ocrResult)}% confidence`}>
                            <span className="w-6 border-b-2 border-dotted border-amber-400" aria-hidden="true" />
                            <span className={`tabular-nums font-semibold ${darkMode ? 'text-amber-300' : 'text-amber-800'}`}>{unsure.length}</span>
                            <T v={flaggedLegend.unsure} />
                          </span>
                        )}
                        {unsure.length > 0 && (
                          <span className="flex items-center gap-2">
                            <T v={flaggedLegend.unsureHint} />
                          </span>
                        )}
                        {correctionSpans.some((sp) => sp.kind === 'corrected') && (
                          <span className="flex items-center gap-2" data-testid="legend-corrected">
                            <span className="w-6 border-b-2 border-emerald-500" aria-hidden="true" />
                            <span className={`tabular-nums font-semibold ${darkMode ? 'text-emerald-300' : 'text-emerald-800'}`}>{correctionSpans.filter((sp) => sp.kind === 'corrected').length}</span>
                            <T v={autocorrectCopy.legendCorrected} />
                          </span>
                        )}
                        {correctionSpans.some((sp) => sp.kind === 'uncertain') && (
                          <span className="flex items-center gap-2" data-testid="legend-uncertain">
                            <span className="w-6 border-b-2 border-dashed border-sky-500" aria-hidden="true" />
                            <span className={`tabular-nums font-semibold ${darkMode ? 'text-sky-300' : 'text-sky-800'}`}>{correctionSpans.filter((sp) => sp.kind === 'uncertain').length}</span>
                            <T v={autocorrectCopy.legendUncertain} />
                          </span>
                        )}
                        {correctionSpans.length > 0 && <T v={autocorrectCopy.legendHint} />}
                        {correctionSpans.some((sp) => sp.kind === 'corrected') && (
                          <button type="button" onClick={undoAllCorrections} className={`min-h-9 px-3 rounded-lg text-xs ${iconButtonClass}`} data-testid="undo-all-corrections">
                            <T v={autocorrectCopy.undoAll} />
                          </button>
                        )}
                      </div>
                      <ExtractedTextView
                        text={text}
                        issues={imlaCheck.activePageIssues}
                        focus={imlaCheck.focus}
                        onFocus={(word) => { setToolTab('spelling'); imlaCheck.setFocus({ word, from: 'text' }); }}
                        unsure={unsure}
                        onPickUnsure={pickUnsure}
                        corrections={correctionSpans}
                        onResolveCorrection={resolveCorrection}
                        darkMode={darkMode}
                        emptyLabel={isMultiPage ? fill(t(ui.notReadYet), { n: activePage + 1 }) : undefined}
                      />
                    </div>
                  )}

                  <div
                    id="doc-panel-original"
                    role="tabpanel"
                    aria-labelledby="doc-tab-original"
                    hidden={showBoxEditor || docView !== 'original'}
                    className="space-y-3"
                  >
                    {imagePreview}
                    {preprocessBox}
                  </div>
                </div>

                {/* ③ Tools, in the order of the work: spelling first, then the
                    quick offline check, reading format, and AI. */}
                <div
                  data-testid="tools-pane"
                  className={`${comparing
                    // Compare: a third column on very wide screens (1536px and
                    // up), below the document on laptops.
                    ? 'lg:col-span-12 2xl:col-span-4 2xl:sticky 2xl:top-[9.75rem] 2xl:h-[calc(100vh-11rem)] 2xl:min-h-[32rem]'
                    : 'lg:col-span-5 lg:sticky lg:top-[9.75rem] lg:h-[calc(100vh-11rem)] lg:min-h-[32rem]'
                  } min-w-0 rounded-3xl border backdrop-blur-xl p-3 md:p-4 flex flex-col ${cardClass}`}
                >
                  <TabBar
                    idPrefix="tools"
                    label={t(ui.toolTabsLabel)}
                    darkMode={darkMode}
                    value={toolTab}
                    onChange={setToolTab}
                    className="mb-3"
                    tabs={[
                      {
                        id: 'spelling', icon: SpellCheck, ...toolTabs.spelling,
                        badge: imlaCheck.hasResults ? (imlaCheck.summary?.list?.length ?? null) : null,
                        badgeTone: imlaCheck.summary?.list?.length ? 'red' : 'green',
                        title: t(imlaCopy.tabTitle),
                      },
                      {
                        id: 'quick', icon: Zap, ...toolTabs.quick,
                        badge: quickCount || null,
                        title: t(textCheckCopy.tabTitle),
                      },
                      { id: 'find', icon: Search, ...findCopy.tab, title: t(findCopy.tabTitle) },
                      { id: 'format', icon: BookOpenText, ...toolTabs.format, badge: readingMode !== 'original' ? '✓' : null, badgeTone: 'green' },
                      ...(aiAvailability?.available ? [{ id: 'ai', icon: Sparkle, ...toolTabs.ai, title: t(aiCopy.tabTitle) }] : []),
                    ]}
                  />
                  <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
                    <div id="tools-panel-spelling" role="tabpanel" aria-labelledby="tools-tab-spelling" hidden={toolTab !== 'spelling'}>
                      <ImlaSpellPanel
                        check={imlaCheck}
                        pages={pages}
                        activePage={activePage}
                        darkMode={darkMode}
                        disabled={isProcessing}
                        onGoToPage={setActivePage}
                        prominent
                        className="!mb-0"
                      />
                    </div>
                    <div id="tools-panel-quick" role="tabpanel" aria-labelledby="tools-tab-quick" hidden={toolTab !== 'quick'}>
                      <CorrectionPanel
                        text={text}
                        darkMode={darkMode}
                        onApply={(value) => setText(value, 'check')}
                        embedded
                        onSummary={setQuickCount}
                      />
                    </div>
                    <div id="tools-panel-find" role="tabpanel" aria-labelledby="tools-tab-find" hidden={toolTab !== 'find'}>
                      <Suspense fallback={null}>
                        <FindReplacePanel
                          texts={pageTexts}
                          activePage={activePage}
                          darkMode={darkMode}
                          onGoTo={goToMatch}
                          onReplaceInPage={setPageText}
                          getCaret={findCaret}
                          focusSignal={findFocus}
                        />
                      </Suspense>
                    </div>
                    <div id="tools-panel-format" role="tabpanel" aria-labelledby="tools-tab-format" hidden={toolTab !== 'format'}>
                      {text.trim() ? (
                        <ReadingFormatControl
                          mode={readingMode}
                          onChange={(mode) => { setReadingMode(mode); setDocTab((tab) => (tab === 'compare' ? tab : 'edit')); }}
                          darkMode={darkMode}
                          pageLabel={isMultiPage ? t({ ug: `${activePage + 1}-بەت`, en: `page ${activePage + 1}` }) : null}
                          onHelp={() => openGuide('reading')}
                        />
                      ) : (
                        <T v={ui.readFirst} as="p" className={`p-4 text-sm ${textMutedClass}`} />
                      )}
                    </div>
                    {aiAvailability?.available && (
                      <div id="tools-panel-ai" role="tabpanel" aria-labelledby="tools-tab-ai" hidden={toolTab !== 'ai'}>
                        {aiPanel}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>
      </main>

      {showScanner && (
        <Suspense fallback={null}>
          <BookScanner onDone={loadScannedPages} onClose={() => setShowScanner(false)} />
        </Suspense>
      )}

      {/* History Modal */}
      {showHistory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setShowHistory(false)}>
          <DialogPanel
            role="dialog"
            aria-modal="true"
            aria-labelledby="history-title"
            className={`w-full max-w-2xl focus:outline-none max-h-[80vh] rounded-2xl p-6 overflow-hidden ${darkMode ? 'bg-slate-900 border border-white/10' : 'bg-white border border-slate-200'}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 id="history-title" className={`text-lg font-semibold flex items-center gap-2 ${textClass}`}>
                <History className="w-5 h-5 text-indigo-400" />
                <T v={ui.historyTitle} />
              </h3>
              <div className="flex gap-2">
                <button
                  onClick={() => historyImportRef.current?.click()}
                  className={`p-2 rounded-lg ${darkMode ? 'text-gray-400 hover:bg-white/10' : 'text-slate-600 hover:bg-slate-100'}`}
                  title={t(ui.historyImport)}
                  aria-label={t(ui.historyImport)}
                >
                  <FileUp className="w-4 h-4" />
                </button>
                <input
                  ref={historyImportRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={importHistoryFile}
                />
                {history.length > 0 && (
                  <>
                    <button
                      onClick={exportHistoryFile}
                      className={`p-2 rounded-lg ${darkMode ? 'text-gray-400 hover:bg-white/10' : 'text-slate-600 hover:bg-slate-100'}`}
                      title={t(ui.historyExport)}
                      aria-label={t(ui.historyExport)}
                    >
                      <FileDown className="w-4 h-4" />
                    </button>
                    <button
                      onClick={clearHistory}
                      className="p-2 rounded-lg text-red-400 hover:bg-red-500/10"
                      title={t(ui.historyClear)}
                      aria-label={t(ui.historyClear)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                )}
                <button
                  onClick={() => setShowHistory(false)}
                  className={`p-2 rounded-lg ${darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'}`}
                  aria-label={t(ui.close)}
                  title={t(ui.close)}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            {historyNotice && (
              <p className={`mb-3 text-xs ${textMutedClass}`}>{historyNotice}</p>
            )}
            <div className="overflow-y-auto max-h-[60vh] space-y-3">
              {history.length === 0 ? (
                <T v={ui.historyEmpty} as="p" className={`text-center py-8 ${textMutedClass}`} />
              ) : (
                history.map((entry) => (
                  <div
                    key={entry.id}
                    onClick={() => loadFromHistory(entry)}
                    className={`p-4 rounded-xl cursor-pointer transition-all ${
                      darkMode ? 'bg-white/5 hover:bg-white/10' : 'bg-slate-50 hover:bg-slate-100 border border-slate-200'
                    }`}
                  >
                    <div className="flex gap-4">
                      {(entry.thumbnail || entry.image) ? (
                        <img src={entry.thumbnail ?? entry.image} alt="" className="w-16 h-16 object-cover rounded-lg" />
                      ) : (
                        <div className={`w-16 h-16 rounded-lg flex items-center justify-center ${darkMode ? 'bg-white/5' : 'bg-slate-100'}`}>
                          <FileText className={`w-5 h-5 ${textMutedClass}`} />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm truncate uyghur-text ${textClass}`}>
                          {entry.text.substring(0, 100)}...
                        </p>
                        <p className={`text-xs mt-1 ${textMutedClass}`}>
                          {new Date(entry.createdAt).toLocaleString()}
                          {entry.pages?.length > 1 && <> · <T v={{ ug: fill(ui.pagesCount.ug, { n: entry.pages.length }), en: fill(ui.pagesCount.en, { n: entry.pages.length }) }} /></>}
                        </p>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </DialogPanel>
        </div>
      )}

    </>
  );
}


