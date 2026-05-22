import { useMemo, useState } from 'react';
import type { Language } from '../App';
import { Globe, Languages, Search } from 'lucide-react';
import { getTranslation, supportedLanguages } from '../utils/translations';

interface LanguageSwitcherProps {
  currentLanguage: Language;
  onLanguageChange: (language: Language) => void;
}

export default function LanguageSwitcher({ currentLanguage, onLanguageChange }: LanguageSwitcherProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const t = getTranslation(currentLanguage);

  const filteredLanguages = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return supportedLanguages;
    return supportedLanguages.filter((language) =>
      [
        language.code,
        language.englishName,
        language.nativeName,
        language.region,
        language.shortName,
      ].some((value) => value.toLowerCase().includes(normalizedQuery)),
    );
  }, [query]);

  const handleLanguageSelect = (language: Language) => {
    onLanguageChange(language);
    setIsOpen(false);
    setQuery('');
  };

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-center rounded-full border border-sky-100 bg-white p-2 shadow-[0_8px_20px_rgba(96,165,250,0.10)] transition-all hover:border-sky-200 hover:shadow-[0_10px_22px_rgba(96,165,250,0.14)]"
        aria-label="Change language"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[linear-gradient(135deg,#60a5fa_0%,#8b5cf6_100%)] text-white">
          <Languages className="h-3.5 w-3.5" />
        </span>
      </button>

      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => {
              setIsOpen(false);
              setQuery('');
            }}
          />

          <div className="absolute right-0 z-50 mt-2 w-[360px] max-w-[calc(100vw-1.5rem)] rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_18px_40px_rgba(148,163,184,0.22)]">
            <div className="mb-4 flex items-center justify-center gap-2 text-gray-900">
              <Globe className="h-5 w-5 text-blue-600" />
              <span className="text-base font-semibold">{t.selectLanguage}</span>
            </div>

            <div className="mb-4 flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-sm">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t.searchLanguage}
                className="min-w-0 flex-1 bg-transparent text-sm text-slate-700 outline-none placeholder:text-slate-400"
                autoFocus
              />
            </div>

            <div className="max-h-[340px] space-y-1 overflow-y-auto pr-1">
              {filteredLanguages.map((language) => {
                const isSelected = currentLanguage === language.code;
                return (
                  <button
                    key={language.code}
                    onClick={() => handleLanguageSelect(language.code)}
                    dir={language.dir}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                      isSelected
                        ? 'bg-blue-50 text-blue-700'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                      isSelected ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                    }`}>
                      {language.shortName}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{language.nativeName}</span>
                      <span className="block truncate text-xs text-slate-500" dir="ltr">
                        {language.englishName}
                      </span>
                    </span>
                  </button>
                );
              })}

              {filteredLanguages.length === 0 && (
                <div className="px-3 py-6 text-center text-sm text-slate-500">
                  {t.noLanguagesFound}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
