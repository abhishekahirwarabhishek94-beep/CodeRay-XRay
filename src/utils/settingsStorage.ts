import { ExplanationLanguage } from '../engine/types';

export interface SandboxPreferences {
  explanationLang: ExplanationLanguage;
  learningDock: 'right' | 'bottom';
  aiAssistEnabled: boolean;
}

export const DEFAULT_SANDBOX_PREFERENCES: SandboxPreferences = {
  explanationLang: 'en',
  learningDock: 'bottom',
  aiAssistEnabled: false,
};

const KEYS = {
  explanationLang: 'coderay_explanation_lang',
  learningDock: 'coderay_learning_dock',
  aiAssistEnabled: 'coderay_ai_assist_enabled',
} as const;

export function loadSandboxPreferences(): SandboxPreferences {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_SANDBOX_PREFERENCES };
    }
    const rawLang = window.localStorage.getItem(KEYS.explanationLang);
    const rawDock = window.localStorage.getItem(KEYS.learningDock);
    const rawAi = window.localStorage.getItem(KEYS.aiAssistEnabled);

    return {
      explanationLang: rawLang === 'hi' ? 'hi' : 'en',
      learningDock: rawDock === 'right' ? 'right' : 'bottom',
      aiAssistEnabled: rawAi === 'true',
    };
  } catch {
    return { ...DEFAULT_SANDBOX_PREFERENCES };
  }
}

export function saveSandboxPreference<K extends keyof SandboxPreferences>(
  key: K,
  value: SandboxPreferences[K]
): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(KEYS[key], String(value));
  } catch {
    // Ignore storage quota or private-mode security errors
  }
}
