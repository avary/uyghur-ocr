import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ScanText, X, RotateCcw, Check, ChevronLeft, ChevronRight, AlertTriangle,
} from 'lucide-react';
import { fitTransform, boxToStyle, pointToImage } from '../ocr/geometry';
import {
  fromResult, toText, updateWord, revertWord, revertAll,
  findWord, wordAt, lowConfidenceWords, stats, nextWord,
} from '../ocr/document';
import { T, useT } from '../i18n/language';
import { wordEditor as copy, fill, plural } from '../content/ocr';

/**
 * Word-level correction overlay.
 *
 * The reader reports where every word is and how sure it was. Showing that turns
 * "somewhere on this page the OCR is wrong" into a short list of places to look,
 * and lets the user fix each one against the image rather than by scanning a
 * wall of text.
 *
 * Confidence drives the colour, so the eye goes to the uncertain words first.
 * Nothing is applied to the user's text until they press Apply.
 *
 * The document is initialised once from `result`. To pick up a fresh
 * recognition, the parent gives this component a `key` derived from the result
 * so it remounts — which is React's own answer to "reset all state when the
 * input changes", and avoids an effect that mirrors a prop into state.
 */
export default function BoxEditor({ result, imageUrl, darkMode, onApply, onClose }) {
  const t = useT();
  const [doc, setDoc] = useState(() => fromResult(result));
  const [selectedId, setSelectedId] = useState(null);
  const [draft, setDraft] = useState('');
  const [threshold, setThreshold] = useState(70);
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });

  const containerRef = useRef(null);
  const inputRef = useRef(null);

  // Track the rendered size so boxes stay in register through window resizes
  // and orientation changes.
  useLayoutEffect(() => {
    const element = containerRef.current;
    if (!element) return undefined;

    const measure = () => {
      const rect = element.getBoundingClientRect();
      setContainerSize({ width: rect.width, height: rect.height });
    };
    measure();

    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const transform = useMemo(
    () => fitTransform(doc.imageSize, containerSize),
    [doc.imageSize, containerSize],
  );

  const uncertain = useMemo(() => lowConfidenceWords(doc, threshold), [doc, threshold]);
  const counts = useMemo(() => stats(doc, threshold), [doc, threshold]);
  const selected = selectedId ? findWord(doc, selectedId)?.word : null;

  const select = (word) => {
    if (!word) return;
    setSelectedId(word.id);
    setDraft(word.text);
    // Defer focus until the input has rendered with the new value. On a phone
    // the page is wider than the screen, so bring the word's box into view.
    requestAnimationFrame(() => {
      inputRef.current?.select();
      containerRef.current
        ?.querySelector(`[data-word-id="${CSS.escape(String(word.id))}"]`)
        ?.scrollIntoView({ block: 'nearest', inline: 'center' });
    });
  };

  /**
   * Fold the in-progress edit into the document.
   *
   * Returns the resulting document as well as setting it, because `setDoc` is
   * asynchronous: a caller that needs to act on the committed text (Apply, in
   * particular) would otherwise read the previous state.
   */
  const commitDraft = () => {
    if (!selectedId) return doc;
    const updated = updateWord(doc, selectedId, draft);
    setDoc(updated);
    return updated;
  };

  const step = (direction, onlyLowConfidence) => {
    const updated = commitDraft();
    const next = nextWord(updated, selectedId, { direction, onlyLowConfidence, threshold });
    if (next) select(next);
  };

  const handleCanvasClick = (event) => {
    const rect = containerRef.current.getBoundingClientRect();
    const point = pointToImage(
      { x: event.clientX - rect.left, y: event.clientY - rect.top },
      transform,
    );
    // Padding in image pixels: word boxes on a dense page are only a few
    // screen pixels tall, and an exact hit test makes them hard to hit.
    const word = wordAt(doc, point, 4);
    if (word) {
      commitDraft();
      select(word);
    }
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      step(1, event.shiftKey);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setSelectedId(null);
    } else if (event.key === 'Tab') {
      event.preventDefault();
      step(event.shiftKey ? -1 : 1, false);
    }
  };

  const textClass = darkMode ? 'text-white' : 'text-slate-900';
  const mutedClass = darkMode ? 'text-gray-400' : 'text-slate-600';
  const panelClass = darkMode ? 'bg-slate-900 border-white/10' : 'bg-white border-slate-200';

  if (!doc.hasGeometry) {
    return (
      <div className={`rounded-2xl border p-6 text-center ${panelClass}`}>
        <AlertTriangle className={`w-6 h-6 mx-auto mb-2 ${mutedClass}`} />
        <T v={copy.noGeometry} as="p" className={`text-sm ${textClass}`} />
        <T v={copy.noGeometryHint} as="p" className={`text-xs mt-1 ${mutedClass}`} />
        <button onClick={onClose} className="mt-4 px-4 py-2 rounded-xl text-sm bg-indigo-600 hover:bg-indigo-500 text-white">
          <T v={copy.close} />
        </button>
      </div>
    );
  }

  return (
    <div className={`rounded-2xl border overflow-hidden ${panelClass}`}>

      {/* Header */}
      <div className={`px-4 py-3 flex items-center justify-between gap-3 flex-wrap border-b ${
        darkMode ? 'border-white/10' : 'border-slate-200'
      }`}>
        <div className="flex items-center gap-2">
          <ScanText className="w-4 h-4 text-indigo-400" />
          <T v={copy.title} className={`text-sm font-medium ${textClass}`} />
          <span className={`text-xs ${mutedClass}`}>
            {fill(t(copy.counts), { words: counts.words, low: counts.lowConfidence })}
            {counts.edited > 0 && fill(t(copy.editedCount), { n: counts.edited })}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <label className={`text-xs flex items-center gap-2 ${mutedClass}`}>
            <T v={copy.flagBelow} />
            <input
              type="range"
              min="40"
              max="95"
              value={threshold}
              onChange={(event) => setThreshold(Number(event.target.value))}
              className="w-20 accent-indigo-500"
            />
            <span className="tabular-nums w-7">{threshold}%</span>
          </label>
          <button
            onClick={onClose}
            className={`p-2 rounded-lg ${darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'} ${mutedClass}`}
            title={t(copy.close)}
            aria-label={t(copy.close)}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Image with the overlay. On a phone it is twice the screen's width,
          in a box that scrolls both ways, so word boxes are big enough to
          tap; from 640px it fits the panel. */}
      <div className="max-h-[70vh] overflow-auto overscroll-contain sm:max-h-none sm:overflow-visible" data-testid="word-editor-page">
      <div
        ref={containerRef}
        onClick={handleCanvasClick}
        className={`relative w-[200%] sm:w-full sm:max-h-[min(70vh,620px)] ${darkMode ? 'bg-black/40' : 'bg-slate-100'}`}
        style={{
          // Match the image's own proportions rather than a fixed height, so a
          // wide page scan does not sit in a tall box surrounded by dead space.
          // The cap keeps a tall portrait scan from filling the viewport.
          aspectRatio: doc.imageSize.height > 0
            ? `${doc.imageSize.width} / ${doc.imageSize.height}`
            : '3 / 2',
          cursor: 'crosshair',
        }}
      >
        <img
          src={imageUrl}
          alt=""
          className="absolute inset-0 w-full h-full object-contain pointer-events-none select-none"
          draggable={false}
        />

        {containerSize.width > 0 && doc.lines.map((line) => (
          line.words.map((word) => {
            const style = boxToStyle(word.bbox, transform);
            if (style.width <= 0 || style.height <= 0) return null;

            const isSelected = word.id === selectedId;
            const isUncertain = word.confidence < threshold;

            return (
              <button
                key={word.id}
                data-word-id={word.id}
                onClick={(event) => {
                  event.stopPropagation();
                  commitDraft();
                  select(word);
                }}
                title={`${word.text} · ${Math.round(word.confidence)}%`}
                aria-label={fill(t(copy.editWord), { word: word.text })}
                className="absolute transition-colors"
                style={{
                  left: style.left,
                  top: style.top,
                  width: style.width,
                  height: style.height,
                  border: `2px solid ${boxColor(word, { isSelected, isUncertain })}`,
                  backgroundColor: isSelected
                    ? 'rgba(99, 102, 241, 0.25)'
                    : word.edited
                      ? 'rgba(34, 197, 94, 0.18)'
                      : isUncertain
                        ? 'rgba(245, 158, 11, 0.15)'
                        : 'transparent',
                  borderRadius: 3,
                }}
              />
            );
          })
        ))}
      </div>
      </div>

      {/* Editing row */}
      <div className={`px-4 py-3 border-t ${darkMode ? 'border-white/10' : 'border-slate-200'}`}>
        {selected ? (
          <div className="space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={() => step(-1, false)}
                className={`p-2 rounded-lg ${darkMode ? 'bg-white/5 hover:bg-white/10' : 'bg-slate-100 hover:bg-slate-200'} ${mutedClass}`}
                title={t(copy.prev)}
                aria-label={t(copy.prev)}
              >
                <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
              </button>

              <input
                ref={inputRef}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onBlur={commitDraft}
                onKeyDown={handleKeyDown}
                dir="auto"
                className={`flex-1 min-w-0 px-3 py-2 rounded-lg uyghur-text text-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                  darkMode ? 'bg-black/40 text-white' : 'bg-slate-50 text-slate-900 border border-slate-200'
                }`}
              />

              <button
                onClick={() => step(1, false)}
                className={`p-2 rounded-lg ${darkMode ? 'bg-white/5 hover:bg-white/10' : 'bg-slate-100 hover:bg-slate-200'} ${mutedClass}`}
                title={t(copy.next)}
                aria-label={t(copy.next)}
              >
                <ChevronRight className="w-4 h-4 rtl:rotate-180" />
              </button>

              {selected.edited && (
                <button
                  onClick={() => { setDoc((d) => revertWord(d, selected.id)); setDraft(selected.originalText); }}
                  className={`p-2 rounded-lg ${mutedClass} hover:text-amber-400`}
                  title={fill(t(copy.revertTo), { word: selected.originalText })}
                  aria-label={fill(t(copy.revertTo), { word: selected.originalText })}
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
            </div>

            <p className={`text-xs ${mutedClass}`}>
              {fill(t(copy.confidence), { n: Math.round(selected.confidence) })}
              {selected.edited && fill(t(copy.was), { word: selected.originalText })}
              {uncertain.length > 0 && t(copy.jump)}
            </p>
          </div>
        ) : (
          <p className={`text-xs ${mutedClass}`}>
            {uncertain.length > 0 ? (
              <>
                {t(copy.clickAny)}{' '}
                <button
                  onClick={() => select(uncertain[0])}
                  className={`underline underline-offset-2 ${darkMode ? 'text-indigo-300 hover:text-indigo-200' : 'text-indigo-700 hover:text-indigo-800'}`}
                >
                  {fill(t(copy.startUncertain), { n: uncertain.length, words: plural(uncertain.length, 'word') })}
                </button>
              </>
            ) : (
              t(copy.noneUncertain)
            )}
          </p>
        )}
      </div>

      {/* Actions */}
      <div className={`px-4 py-3 flex flex-wrap items-center justify-between gap-3 border-t ${
        darkMode ? 'border-white/10 bg-black/20' : 'border-slate-200 bg-slate-50'
      }`}>
        <button
          onClick={() => { setDoc((d) => revertAll(d)); setSelectedId(null); }}
          disabled={counts.edited === 0}
          className={`min-h-10 sm:min-h-0 whitespace-nowrap px-3 py-2 rounded-lg text-xs disabled:opacity-40 ${
            darkMode ? 'bg-white/5 hover:bg-white/10 text-gray-300' : 'bg-white hover:bg-slate-100 text-slate-600 border border-slate-200'
          }`}
        >
          <T v={copy.revertAll} />
        </button>

        <div className="flex items-center gap-2">
          <span className={`text-xs ${mutedClass}`}>
            {counts.edited === 0 ? t(copy.noChanges) : fill(t(copy.changes), { n: counts.edited, changes: plural(counts.edited, 'change') })}
          </span>
          <button
            onClick={() => {
              const committed = commitDraft();
              onApply(toText(committed), committed);
            }}
            className="min-h-10 whitespace-nowrap px-4 py-2 rounded-xl text-sm font-medium flex items-center gap-2 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white"
          >
            <Check className="w-4 h-4" />
            <T v={copy.apply} />
          </button>
        </div>
      </div>
    </div>
  );
}

/** Border colour for a word box, by state. */
function boxColor(word, { isSelected, isUncertain }) {
  if (isSelected) return 'rgb(99, 102, 241)';   // indigo
  if (word.edited) return 'rgb(34, 197, 94)';    // green
  if (isUncertain) return 'rgb(245, 158, 11)';   // amber
  return 'rgba(148, 163, 184, 0.45)';            // slate, low emphasis
}
