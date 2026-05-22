import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Briefcase,
  Building2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Globe,
  GraduationCap,
  Handshake,
  Heart,
  Search,
  TrendingUp,
  UserCircle,
  Users,
} from 'lucide-react';
import type { Language, UserType } from '../App';
import { getTranslation, supportedLanguages } from '../utils/translations';
import { defaultPartnerOrganizations, fetchPartnerOrganizations, type PartnerOrganization } from '../utils/partners';

interface OnboardingProps {
  onLanguageSelect: (language: Language, userType: UserType) => void;
}

const accentClasses: Record<string, { card: string; icon: string }> = {
  blue: { card: 'bg-blue-50 border-blue-100', icon: 'bg-blue-600' },
  green: { card: 'bg-emerald-50 border-emerald-100', icon: 'bg-emerald-600' },
  purple: { card: 'bg-violet-50 border-violet-100', icon: 'bg-violet-600' },
};

const partnerIconMap = {
  building: Building2,
  graduation: GraduationCap,
  users: Users,
};

const topLanguageCodes: Language[] = ['en', 'ar', 'ru', 'fa', 'ps', 'ur'];

export default function Onboarding({ onLanguageSelect }: OnboardingProps) {
  const [selectedLanguage, setSelectedLanguage] = useState<Language>('en');
  const [searchQuery, setSearchQuery] = useState('');
  const [languageQuery, setLanguageQuery] = useState('');
  const [selectedOrg, setSelectedOrg] = useState<string | null>(null);
  const [partnerOrganizations, setPartnerOrganizations] = useState<PartnerOrganization[]>(defaultPartnerOrganizations);
  const t = getTranslation(selectedLanguage);

  useEffect(() => {
    let isMounted = true;
    fetchPartnerOrganizations().then((partners) => {
      if (isMounted) setPartnerOrganizations(partners);
    });
    return () => {
      isMounted = false;
    };
  }, []);

  const filteredOrganizations = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return partnerOrganizations;
    return partnerOrganizations.filter((org) =>
      [org.name, org.subtitle, org.description].some((value) => value.toLowerCase().includes(query)),
    );
  }, [searchQuery]);

  const filteredLanguages = useMemo(() => {
    const query = languageQuery.trim().toLowerCase();
    if (!query) {
      return topLanguageCodes
        .map((code) => supportedLanguages.find((language) => language.code === code))
        .filter(Boolean) as typeof supportedLanguages;
    }
    return supportedLanguages.filter((language) =>
      [
        language.code,
        language.englishName,
        language.nativeName,
        language.region,
        language.shortName,
      ].some((value) => value.toLowerCase().includes(query)),
    );
  }, [languageQuery]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-purple-50 via-pink-50 to-blue-50 p-6">
      <div className="w-full max-w-md space-y-6">
        <div className="rounded-3xl border border-gray-100 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-center gap-3">
            <Handshake className="h-10 w-10 text-blue-600" />
            <div className="text-left">
              <h1 className="text-2xl font-semibold text-blue-600">{t.welcome}</h1>
              <p className="text-xs italic text-gray-500">{t.poweredBy}</p>
            </div>
          </div>
        </div>

        <div className="px-2 text-center">
          <h2 className="mb-3 text-2xl font-semibold leading-tight text-gray-900">
            {t.onboardingSubtitle}
          </h2>
          <p className="text-sm text-gray-600">{t.onboardingTagline}</p>
        </div>

        <div className="rounded-3xl border border-gray-100 bg-white p-6 text-center shadow-sm">
          <Heart className="mx-auto mb-3 h-6 w-6 text-pink-500" />
          <p className="text-sm leading-relaxed text-gray-800">{t.mission}</p>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-xl border-2 border-yellow-200 bg-white p-4 text-center shadow-md transition-all hover:shadow-lg">
            <Award className="mx-auto mb-2 h-8 w-8 text-yellow-600" />
            <p className="text-xs font-medium text-gray-900">{t.skillMatching}</p>
          </div>
          <div className="rounded-xl border-2 border-green-200 bg-white p-4 text-center shadow-md transition-all hover:shadow-lg">
            <TrendingUp className="mx-auto mb-2 h-8 w-8 text-green-600" />
            <p className="text-xs font-medium text-gray-900">{t.careerGrowth}</p>
          </div>
          <div className="rounded-xl border-2 border-blue-200 bg-white p-4 text-center shadow-md transition-all hover:shadow-lg">
            <Handshake className="mx-auto mb-2 h-8 w-8 text-blue-600" />
            <p className="text-xs font-medium text-gray-900">{t.directConnection}</p>
          </div>
        </div>

        <div className="rounded-3xl border border-gray-100 bg-white p-6 shadow-sm">
          <h3 className="mb-4 text-center text-lg font-semibold text-gray-900">
            {t.partnerOrganizations}
          </h3>

          <div className="relative mb-4">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder={t.searchPartners}
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              className="w-full rounded-lg border border-gray-300 py-2 pl-10 pr-4 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="space-y-3">
            {filteredOrganizations.map((org) => {
              const Icon = partnerIconMap[org.icon] || Building2;
              const isExpanded = selectedOrg === org.id;
              const accent = accentClasses[org.accent] || accentClasses.blue;

              return (
                <div key={org.id}>
                  <button
                    className={`flex w-full cursor-pointer items-center gap-3 rounded-xl border p-3 text-left transition-all hover:shadow-md ${accent.card}`}
                    onClick={() => setSelectedOrg(isExpanded ? null : org.id)}
                  >
                    <span className={`flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-lg ${accent.icon}`}>
                      <Icon className="h-6 w-6 text-white" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-gray-900">{org.name}</span>
                      <span className="block truncate text-xs text-gray-600">{org.subtitle}</span>
                    </span>
                    {isExpanded ? (
                      <ChevronDown className="h-4 w-4 shrink-0 text-gray-500" />
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0 text-gray-500" />
                    )}
                  </button>

                  {isExpanded && (
                    <div className="ml-4 mt-2 rounded-lg border border-gray-200 bg-gray-50 p-4">
                      <p className="mb-3 text-sm text-gray-700">{org.description}</p>
                      <a
                        href={org.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-700"
                      >
                        <ExternalLink className="h-4 w-4" />
                        {t.visitWebsite}
                      </a>
                    </div>
                  )}
                </div>
              );
            })}

            {filteredOrganizations.length === 0 && (
              <p className="py-4 text-center text-sm text-gray-500">{t.noOrganizationsFound}</p>
            )}
          </div>
        </div>

        <div className="rounded-3xl border border-gray-100 bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-center justify-center gap-2 text-gray-800">
            <Globe className="h-5 w-5 text-blue-600" />
            <span className="text-base font-semibold">{t.selectLanguage}</span>
          </div>

          <div className="mb-4 flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-sm">
            <Search className="h-4 w-4 text-slate-400" />
            <input
              value={languageQuery}
              onChange={(event) => setLanguageQuery(event.target.value)}
              placeholder={t.searchLanguage}
              className="min-w-0 flex-1 bg-transparent text-sm text-slate-700 outline-none placeholder:text-slate-400"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            {filteredLanguages.map((language) => (
              <button
                key={language.code}
                onClick={() => setSelectedLanguage(language.code)}
                dir={language.dir}
                className={`min-h-[82px] rounded-xl border-2 p-3 transition-all ${
                  selectedLanguage === language.code
                    ? 'scale-105 border-blue-600 bg-gradient-to-br from-blue-500 to-purple-600 text-white shadow-lg'
                    : 'border-gray-200 bg-white hover:border-gray-300 hover:shadow-sm'
                }`}
              >
                <div className={`mx-auto mb-1 flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-bold ${
                  selectedLanguage === language.code ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                }`}>
                  {language.shortName}
                </div>
                <div className={`truncate text-xs font-medium ${
                  selectedLanguage === language.code ? 'text-white' : 'text-gray-700'
                }`}>
                  {language.nativeName}
                </div>
              </button>
            ))}

            {filteredLanguages.length === 0 && (
              <p className="col-span-3 py-4 text-center text-sm text-gray-500">{t.noLanguagesFound}</p>
            )}
          </div>
        </div>

        <button
          onClick={() => onLanguageSelect(selectedLanguage, 'refugee')}
          className="w-full rounded-3xl bg-gradient-to-r from-blue-600 to-purple-600 px-6 py-4 text-white shadow-xl transition-all hover:scale-[1.01] hover:shadow-2xl active:scale-95"
        >
          <div className="flex flex-col items-center gap-2">
            <UserCircle className="h-8 w-8" />
            <span className="text-lg font-semibold">{t.jobSeeker}</span>
          </div>
        </button>

        <button
          onClick={() => onLanguageSelect(selectedLanguage, 'employer')}
          className="w-full rounded-3xl border-2 border-gray-200 bg-white px-6 py-4 text-gray-800 shadow-md transition-all hover:scale-[1.01] hover:shadow-lg active:scale-95"
        >
          <div className="flex flex-col items-center gap-2">
            <Briefcase className="h-7 w-7 text-blue-600" />
            <span className="text-base font-semibold">{t.employer}</span>
            <span className="text-xs text-gray-600">{t.employerSubtitle}</span>
          </div>
        </button>

        <div className="mt-4 text-center text-xs text-gray-600">
          <p>{t.footerCopyright}</p>
        </div>
      </div>
    </div>
  );
}
