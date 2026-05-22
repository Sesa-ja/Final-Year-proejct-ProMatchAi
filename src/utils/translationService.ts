import type { Language } from '../App';
import { apiFetch } from './supabase/api';

const translationCache = new Map<string, string>();

export const shouldTranslateContent = (language: Language | string | undefined) =>
  Boolean(language && language !== 'en');

export const translateDynamicContent = async (
  text: string,
  targetLanguage: Language,
  context = 'platform content',
) => {
  const cleanText = String(text || '').trim();
  if (!cleanText || !shouldTranslateContent(targetLanguage)) return text;

  const cacheKey = `${targetLanguage}:${context}:${cleanText}`;
  const cached = translationCache.get(cacheKey);
  if (cached) return cached;

  try {
    const response = await apiFetch('/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: cleanText,
        targetLanguage,
        context,
      }),
    });
    const result = await response.json();
    const translated = result?.data?.text;
    if (response.ok && result.success && typeof translated === 'string' && translated.trim()) {
      translationCache.set(cacheKey, translated);
      return translated;
    }
  } catch (error) {
    console.error('Dynamic translation failed:', error);
  }

  return text;
};

export const getLocalizedContent = <T extends Record<string, any>>(
  item: T,
  field: keyof T & string,
  language: Language,
) => {
  const translations = item.translations || item.localized || {};
  const directLanguageValue = translations?.[language]?.[field];
  if (typeof directLanguageValue === 'string' && directLanguageValue.trim()) return directLanguageValue;

  const languageField = item[`${field}_${language}`];
  if (typeof languageField === 'string' && languageField.trim()) return languageField;

  return item[field] || '';
};
