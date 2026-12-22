import { Instagram, Twitter, Youtube, Globe, Coffee, Github } from 'lucide-react';
import { T, useT } from '../../i18n/language';

const SOCIAL = [
  { href: 'https://github.com/WarisWorks/uyghur-ocr', icon: Github, label: 'GitHub', hoverClass: 'hover:bg-slate-800' },
  { href: 'https://instagram.com/uyghurai', icon: Instagram, label: 'Instagram', hoverClass: 'hover:bg-gradient-to-br hover:from-purple-600 hover:to-pink-500' },
  { href: 'https://twitter.com/uyghurai', icon: Twitter, label: 'Twitter', hoverClass: 'hover:bg-slate-800' },
  { href: 'https://youtube.com/@UyghurAI', icon: Youtube, label: 'YouTube', hoverClass: 'hover:bg-red-600' },
  { href: 'https://idirak.com', icon: Globe, label: 'Idirak', hoverClass: 'hover:bg-gradient-to-br hover:from-indigo-600 hover:to-purple-600' },
  { href: 'https://ko-fi.com/uyghurAI', icon: Coffee, label: 'Ko-fi', hoverClass: 'hover:bg-yellow-500' },
];

/** The site footer: social links and the Idirak network, on every page. */
const NETWORK = { ug: 'ئىدراك تورى', en: 'Idirak network' };

export default function Footer({ darkMode }) {
  const t = useT();
  return (
    <footer className={`py-6 border-t ${darkMode ? 'border-white/5 bg-black' : 'border-slate-200 bg-white'}`}>
      <div className="flex justify-center items-center gap-3">
        {SOCIAL.map(({ href, icon: Icon, label, hoverClass }) => (
          <a
            key={href}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={label}
            className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all duration-300 hover:scale-110 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
              darkMode
                ? `bg-white/5 text-gray-500 border border-white/5 ${hoverClass}`
                : `bg-slate-100 text-slate-600 border border-slate-200 ${hoverClass}`
            }`}
          >
            <Icon className="w-5 h-5" aria-hidden="true" />
          </a>
        ))}
      </div>
      <nav aria-label={t(NETWORK)} className={`mt-5 flex flex-wrap justify-center items-center gap-x-1 gap-y-1 text-sm ${darkMode ? "text-slate-400" : "text-slate-600"} [&>a]:px-2 [&>a]:py-2.5 [&>a]:rounded-lg [&>strong]:px-2`}>
        <T v={NETWORK} as="strong" />
        <a href="https://www.idirak.com/">Idirak</a>
        <a href="https://www.idirak.com/projects">Projects</a>
        <a href="https://lughet.idirak.com/">Lughet</a>
        <a href="https://ogen.idirak.com/">Ogen</a>
        <a href="https://elipbe.idirak.com/">Elipbe</a>
        <a href="https://bilik.idirak.com/">Bilik</a>
      </nav>
    </footer>
  );
}
