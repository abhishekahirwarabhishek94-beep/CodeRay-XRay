import { useCallback, useEffect, useRef, useState } from 'react';
import {
  GeminiAiResult,
  GeminiAnalyzeParams,
  getCachedGeminiAnalysis,
  requestGeminiAnalysis,
} from './geminiAnalysis';
import { GeminiPanelStatus } from '../components/learning/GeminiTutorBox';

export interface UseGeminiFeatureState<T extends GeminiAiResult> {
  status: GeminiPanelStatus;
  data: T | null;
  modelName: string | null;
  cached: boolean;
  errorMessage: string | null;
  retryAfterSeconds?: number;
  trigger: (forceRefresh?: boolean) => void;
  cancel: () => void;
}

export function useGeminiFeature<T extends GeminiAiResult>(
  params: GeminiAnalyzeParams
): UseGeminiFeatureState<T> {
  const [status, setStatus] = useState<GeminiPanelStatus>('idle');
  const [data, setData] = useState<T | null>(null);
  const [modelName, setModelName] = useState<string | null>(null);
  const [cached, setCached] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [retryAfterSeconds, setRetryAfterSeconds] = useState<number | undefined>(undefined);

  const abortRef = useRef<AbortController | null>(null);
  const paramsRef = useRef(params);
  paramsRef.current = params;

  const diagKey = (params.diagnostics ?? [])
    .slice(0, 8)
    .map((d) => `${d.code}:${d.line}:${d.message.slice(0, 60)}`)
    .join('|');
  const varsKey = (params.updatedVariables ?? []).slice(0, 8).join('|');
  const activeLineKey = params.mode === 'explain' ? params.activeLine ?? 0 : 0;

  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;

    const cachedHit = getCachedGeminiAnalysis<T>(paramsRef.current);
    if (cachedHit) {
      setStatus('success');
      setData(cachedHit.data);
      setModelName(cachedHit.model);
      setCached(true);
      setErrorMessage(null);
      setRetryAfterSeconds(undefined);
    } else {
      setStatus('idle');
      setData(null);
      setModelName(null);
      setCached(false);
      setErrorMessage(null);
      setRetryAfterSeconds(undefined);
    }

    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [
    params.mode,
    params.language,
    params.explanationLang,
    params.code,
    activeLineKey,
    varsKey,
    diagKey,
  ]);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStatus('idle');
    setErrorMessage(null);
    setRetryAfterSeconds(undefined);
  }, []);

  const trigger = useCallback(async (forceRefresh = false) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStatus('loading');
    setErrorMessage(null);
    setRetryAfterSeconds(undefined);

    const res = await requestGeminiAnalysis<T>(paramsRef.current, {
      signal: controller.signal,
      forceRefresh,
    });

    if (controller.signal.aborted) {
      return;
    }

    if (res.ok) {
      setStatus('success');
      setData(res.data);
      setModelName(res.model);
      setCached(res.cached);
      setErrorMessage(null);
      setRetryAfterSeconds(undefined);
      return;
    }

    if (res.aborted) {
      setStatus('idle');
      return;
    }

    setStatus('fallback');
    setErrorMessage(res.message);
    setRetryAfterSeconds(res.retryAfterSeconds);
  }, []);

  return {
    status,
    data,
    modelName,
    cached,
    errorMessage,
    retryAfterSeconds,
    trigger,
    cancel,
  };
}
