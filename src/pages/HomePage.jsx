import { useEffect, useRef } from 'react';
import {
  ScanText, Languages, ShieldCheck, Files, ClipboardPaste, Gift,
  Upload, Copy, Target, Lock, Zap, ChevronDown, ArrowDown, ArrowRight,
  Github, BarChart3, FileCheck2, HeartHandshake, ExternalLink,
} from 'lucide-react';
import Hero from '../components/home/Hero';
import { T, useT } from '../i18n/language';
import Link from '../routing/Link';
import { navigate, ROUTES } from '../routing/router';
import { setPendingFiles, imageFromPaste } from '../routing/handoff';
import { features, howItWorks, why, openProject, faq, finalCta } from '../content/landing';
import {
  cardClass, textClass, textMutedClass, focusRing, focusRingOffset, primaryButton,
} from '../ui/theme';

const FEATURE_ICONS = {
  script: ScanText, languages: Languages, private: ShieldCheck, pdf: Files, paste: ClipboardPaste, free: Gift,
};
const STEP_ICONS = { language: Languages, upload: Upload, export: Copy };
const WHY_ICONS = { accuracy: Target, privacy: Lock, speed: Zap };

const OPEN_ICONS = { source: Github, accuracy: BarChart3, pages: FileCheck2, support: HeartHandshake };

const prefersReducedMotion = () => typeof window !== 'undefined'
  && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** A {ug, en} pair as one line in the interface language. */
function Bi({ v, className = '' }) {
  return <T v={v} className={`block ${className}`} />;
}

function SectionHeading({ id, title, subtitle, darkMode, headingRef }) {
  return (
    <div className="text-center mb-10 md:mb-14">
      <h2
        id={id}
        ref={headingRef}
        tabIndex={headingRef ? -1 : undefined}
        className={`text-2xl md:text-4xl font-bold focus:outline-none ${textClass(darkMode)}`}
      >
        <Bi v={title} />
      </h2>
      {subtitle && (
        <p className={`mt-3 max-w-2xl mx-auto ${textMutedClass(darkMode)}`}>
          <Bi v={subtitle} />
        </p>
      )}
    </div>
  );
}

function IconTile({ icon: Icon, darkMode }) {
  return (
    <span className={`w-12 h-12 shrink-0 rounded-2xl flex items-center justify-center border ${
      darkMode ? 'bg-indigo-500/15 border-indigo-500/30 text-indigo-300' : 'bg-indigo-50 border-indigo-200 text-indigo-600'
    }`}>
      <Icon className="w-6 h-6" aria-hidden="true" />
    </span>
  );
}

export default function HomePage({ darkMode, header }) {
  const t = useT();
  const featuresHeadingRef = useRef(null);

  // An image pasted here goes straight to the OCR page, already loaded.
  useEffect(() => {
    const onPaste = (event) => {
      const file = imageFromPaste(event);
      if (!file) return;
      event.preventDefault();
      setPendingFiles([file]);
      navigate(ROUTES.ocr);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);

  const scrollToFeatures = (event) => {
    event.preventDefault();
    const target = featuresHeadingRef.current;
    if (!target) return;
    target.closest('section')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    target.focus({ preventScroll: true });
  };

  const sectionBg = darkMode ? 'bg-black' : 'bg-slate-50';
  const altSectionBg = darkMode ? 'bg-white/[0.02] border-y border-white/5' : 'bg-white border-y border-slate-200';
  const card = `rounded-3xl p-6 border backdrop-blur-xl ${cardClass(darkMode)}`;
  const muted = textMutedClass(darkMode);
  const ring = `${focusRing} ${focusRingOffset(darkMode)}`;

  return (
    <>
      <Hero darkMode={darkMode} header={header} onLearnMore={scrollToFeatures} />

      <main className={`flex-1 ${sectionBg}`}>
        {/* Features */}
        <section aria-labelledby="features-title" className="py-16 md:py-24 px-4 scroll-mt-4">
          <div className="max-w-6xl mx-auto">
            <SectionHeading id="features-title" headingRef={featuresHeadingRef} title={features.title} subtitle={features.subtitle} darkMode={darkMode} />
            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
              {features.items.map((item) => (
                <li key={item.id} className={`${card} text-start flex flex-col gap-4 transition-colors ${darkMode ? 'hover:border-indigo-500/40' : 'hover:border-indigo-300'}`}>
                  <IconTile icon={FEATURE_ICONS[item.id]} darkMode={darkMode} />
                  <h3 className={`font-semibold ${textClass(darkMode)}`}>
                    <Bi v={item.title} className="text-lg" />
                  </h3>
                  <p className={`text-sm ${muted}`}>
                    <Bi v={item.text} />
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* How it works */}
        <section aria-labelledby="how-title" className={`py-16 md:py-24 px-4 ${altSectionBg}`}>
          <div className="max-w-6xl mx-auto">
            <SectionHeading id="how-title" title={howItWorks.title} darkMode={darkMode} />
            <ol className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6">
              {howItWorks.steps.map((step, i) => (
                <li key={step.id} className={`${card} text-center flex flex-col items-center gap-4`}>
                  <span className="relative">
                    <IconTile icon={STEP_ICONS[step.id]} darkMode={darkMode} />
                    <span
                      className={`absolute -top-2 -left-2 w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center ${primaryButton}`}
                      aria-hidden="true"
                    >
                      {i + 1}
                    </span>
                  </span>
                  <h3 className={`font-semibold ${textClass(darkMode)}`}>
                    <span className="sr-only">{t({ ug: `${i + 1}-قەدەم: `, en: `Step ${i + 1}: ` })}</span>
                    <Bi v={step.title} className="text-lg" />
                  </h3>
                  <p className={`text-sm ${muted}`}>
                    <Bi v={step.text} />
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Why choose us */}
        <section aria-labelledby="why-title" className="py-16 md:py-24 px-4">
          <div className="max-w-6xl mx-auto">
            <SectionHeading id="why-title" title={why.title} darkMode={darkMode} />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 md:gap-10 items-center">
              <ul className="space-y-4">
                {why.items.map((item) => (
                  <li key={item.id} className={`${card} text-start flex items-start gap-4`}>
                    <IconTile icon={WHY_ICONS[item.id]} darkMode={darkMode} />
                    <div className="min-w-0">
                      <h3 className={`font-semibold ${textClass(darkMode)}`}>
                        <Bi v={item.title} className="text-lg" />
                      </h3>
                      <p className={`mt-2 text-sm ${muted}`}>
                        <Bi v={item.text} />
                      </p>
                    </div>
                  </li>
                ))}
              </ul>

              <BeforeAfter darkMode={darkMode} card={card} muted={muted} />
            </div>
          </div>
        </section>

        {/* Open project */}
        <section aria-labelledby="open-title" className={`py-16 md:py-24 px-4 ${altSectionBg}`}>
          <div className="max-w-6xl mx-auto">
            <SectionHeading id="open-title" title={openProject.title} subtitle={openProject.subtitle} darkMode={darkMode} />
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
              {openProject.items.map((item) => (
                <li key={item.id} className={`${card} text-start flex items-start gap-4`}>
                  <IconTile icon={OPEN_ICONS[item.id]} darkMode={darkMode} />
                  <div className="min-w-0">
                    <h3 className={`font-semibold ${textClass(darkMode)}`}>
                      <Bi v={item.title} className="text-lg" />
                    </h3>
                    <p className={`mt-2 text-sm ${muted}`}>
                      <Bi v={item.text} />
                    </p>
                    <a
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`mt-3 inline-flex items-center gap-2 py-2 rounded-lg text-sm font-semibold underline-offset-4 hover:underline ${ring} ${darkMode ? 'text-indigo-300' : 'text-indigo-700'}`}
                    >
                      <T v={item.link} />
                      <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* FAQ */}
        <section aria-labelledby="faq-title" className="py-16 md:py-24 px-4">
          <div className="max-w-3xl mx-auto">
            <SectionHeading id="faq-title" title={faq.title} darkMode={darkMode} />
            <div className="space-y-3">
              {faq.items.map((item) => (
                <details
                  key={item.id}
                  className={`group rounded-2xl border backdrop-blur-xl text-start ${cardClass(darkMode)} open:border-indigo-500/50`}
                >
                  <summary
                    className={`list-none [&::-webkit-details-marker]:hidden cursor-pointer select-none rounded-2xl p-5 flex items-center justify-between gap-4 ${ring} ${textClass(darkMode)}`}
                  >
                    <h3 className="font-semibold min-w-0">
                      <Bi v={item.q} className="text-lg" />
                    </h3>
                    <ChevronDown className="w-5 h-5 shrink-0 text-indigo-400 transition-transform group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <div className={`px-5 pb-5 -mt-1 text-sm space-y-2 ${muted}`}>
                    <Bi v={item.a} />
                  </div>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Final call to action */}
        <section aria-labelledby="cta-title" className={`py-16 md:py-24 px-4 ${altSectionBg}`}>
          <div className={`max-w-3xl mx-auto ${card} md:p-12 text-center relative overflow-hidden`}>
            <div className="absolute inset-0 bg-gradient-to-br from-indigo-600/15 via-transparent to-purple-600/15 pointer-events-none" aria-hidden="true" />
            <div className="relative">
              <h2 id="cta-title" className={`text-2xl md:text-3xl font-bold ${textClass(darkMode)}`}>
                <Bi v={finalCta.title} />
              </h2>
              <p className={`mt-3 ${muted}`}>
                <Bi v={finalCta.text} />
              </p>
              <Link
                to={ROUTES.ocr}
                className={`mt-8 inline-flex items-center gap-3 px-8 py-4 rounded-xl font-semibold transition-all duration-300 hover:scale-105 ${primaryButton} ${ring}`}
              >
                <ScanText className="w-5 h-5" aria-hidden="true" />
                <T v={finalCta.button} className="text-lg" />
              </Link>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}

/** Before / after example: a photo of text, and the text it reads as. */
function BeforeAfter({ darkMode, card, muted }) {
  const { example } = why;
  const t = useT();
  const pane = `rounded-2xl border overflow-hidden ${darkMode ? 'bg-black/40 border-white/10' : 'bg-slate-50 border-slate-200'}`;
  const label = `px-4 py-2 text-xs font-medium flex items-center justify-between gap-2 border-b ${darkMode ? 'border-white/10 text-gray-300' : 'border-slate-200 text-slate-600'}`;

  return (
    <figure className={`${card} space-y-4`}>
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 items-stretch">
        <div className={pane}>
          <div className={label}>
            <T v={example.before} />
          </div>
          <img
            src={example.image}
            alt={t(example.imageAlt)}
            width="800"
            height="440"
            loading="lazy"
            className="w-full h-auto"
          />
        </div>

        <div className="flex items-center justify-center text-indigo-400" aria-hidden="true">
          {/* From the photo to the text, in reading order: leftward in Uyghur
              (right to left), rightward in English. */}
          <ArrowDown className="w-6 h-6 sm:hidden" />
          <ArrowRight className="w-6 h-6 hidden sm:block rtl:-scale-x-100" />
        </div>

        <div className={pane}>
          <div className={label}>
            <T v={example.after} />
          </div>
          <p lang="ug" className={`uyghur-text p-4 text-base ${textClass(darkMode)}`}>{example.sampleText}</p>
        </div>
      </div>
      <figcaption className={`text-center text-sm ${muted}`}>
        <Bi v={example.caption} />
      </figcaption>
    </figure>
  );
}
