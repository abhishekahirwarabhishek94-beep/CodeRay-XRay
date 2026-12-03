import React, {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { BookOpen, ChevronUp } from 'lucide-react';
import { getLanguageConfig } from './engine';
import { ExplanationLanguage, LanguageId, VisualizerFrame } from './engine/types';
import { loadSandboxPreferences, saveSandboxPreference } from './utils/settingsStorage';
import {
  CommittedTraceSnapshot,
  createDebouncedTraceController,
  DebouncedTraceController,
  getModeForLanguage,
} from './utils/debouncedTrace';
import { TopNav as RawTopNav } from './components/TopNav';
import { CodeEditorPane } from './components/CodeEditorPane';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MemoryCanvasPane as RawMemoryCanvasPane } from './components/MemoryCanvasPane';

const TopNav = React.memo(RawTopNav);
const MemoryCanvasPane = React.memo(RawMemoryCanvasPane);

const ObjectGraphCanvasPane = lazy(() =>
  import('./components/ObjectGraphCanvasPane').then((m) => ({
    default: m.ObjectGraphCanvasPane,
  }))
);
const DomBoxModelPane = lazy(() =>
  import('./components/DomBoxModelPane').then((m) => ({
    default: m.DomBoxModelPane,
  }))
);
const LearningPanel = lazy(() =>
  import('./components/learning/LearningPanel').then((m) => ({
    default: m.LearningPanel,
  }))
);

function createPendingFrame(language: LanguageId, explanation: string): VisualizerFrame {
  return {
    language,
    mode: getModeForLanguage(language),
    stepIndex: 0,
    line: 1,
    statementText: '',
    explanation,
    stackFrames: [],
    heapBlocks: [],
    heapObjects: [],
    arrows: [],
    stdout: [],
    stdoutText: '',
    diagnostics: [],
    newDiagnostics: [],
    halted: false,
    programFinished: false,
  };
}

export function App() {
  const initialLang = getLanguageConfig('cpp');
  const [language, setLanguage] = useState<LanguageId>('cpp');
  const [selectedPresetId, setSelectedPresetId] = useState<string>(initialLang.presets[0].id);
  const [code, setCode] = useState<string>(initialLang.presets[0].code);
  const [stdinText, setStdinText] = useState<string>('');
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playSpeedMs, setPlaySpeedMs] = useState<number>(750);
  const [exportSuccess, setExportSuccess] = useState<boolean>(false);

  const initialPrefs = useMemo(() => loadSandboxPreferences(), []);
  const [explanationLang, setExplanationLang] = useState<ExplanationLanguage>(
    initialPrefs.explanationLang
  );
  const [showLearningPanel, setShowLearningPanel] = useState<boolean>(true);
  const [isLearningMaximized, setIsLearningMaximized] = useState<boolean>(false);
  const [learningDock, setLearningDock] = useState<'right' | 'bottom'>(
    initialPrefs.learningDock
  );
  const [aiAssistEnabled, setAiAssistEnabled] = useState<boolean>(
    initialPrefs.aiAssistEnabled
  );
  const [aiConsentAccepted, setAiConsentAccepted] = useState<boolean>(
    initialPrefs.aiConsentAccepted
  );

  const handleChangeExplanationLang = useCallback((lang: ExplanationLanguage) => {
    setExplanationLang(lang);
    saveSandboxPreference('explanationLang', lang);
  }, []);

  const handleChangeLearningDock = useCallback((dock: 'right' | 'bottom') => {
    setLearningDock(dock);
    saveSandboxPreference('learningDock', dock);
  }, []);

  const handleChangeAiAssistEnabled = useCallback((enabled: boolean) => {
    setAiAssistEnabled(enabled);
    saveSandboxPreference('aiAssistEnabled', enabled);
  }, []);

  const handleAcceptAiConsent = useCallback(() => {
    setAiConsentAccepted(true);
    setAiAssistEnabled(true);
    saveSandboxPreference('aiConsentAccepted', true);
    saveSandboxPreference('aiAssistEnabled', true);
  }, []);

  const handleRevokeAiConsent = useCallback(() => {
    setAiConsentAccepted(false);
    setAiAssistEnabled(false);
    saveSandboxPreference('aiConsentAccepted', false);
    saveSandboxPreference('aiAssistEnabled', false);
  }, []);

  const langConfig = useMemo(() => getLanguageConfig(language), [language]);
  const [committedTrace, setCommittedTrace] = useState<CommittedTraceSnapshot>(() => ({
    language: initialLang.id,
    code: initialLang.presets[0].code,
    stdin: '',
    result: initialLang.trace(initialLang.presets[0].code, ''),
  }));

  const exportTimerRef = useRef<number | null>(null);
  const autoRunAfterInputRef = useRef<boolean>(false);
  const traceControllerRef = useRef<DebouncedTraceController | null>(null);
  const getTraceController = useCallback(() => {
    if (!traceControllerRef.current) {
      traceControllerRef.current = createDebouncedTraceController(
        (lang, src, input = '') => getLanguageConfig(lang).trace(src, input),
        (snapshot) => setCommittedTrace(snapshot)
      );
    }
    return traceControllerRef.current;
  }, []);

  useEffect(() => {
    getTraceController();
    return () => {
      traceControllerRef.current?.dispose();
      traceControllerRef.current = null;
      if (exportTimerRef.current !== null) {
        window.clearTimeout(exportTimerRef.current);
        exportTimerRef.current = null;
      }
    };
  }, [getTraceController]);

  const handleToggleLearningPanel = useCallback(() => {
    setShowLearningPanel((prev) => {
      if (prev) setIsLearningMaximized(false);
      return !prev;
    });
  }, []);

  const handleCloseLearningPanel = useCallback(() => {
    setIsLearningMaximized(false);
    setShowLearningPanel(false);
  }, []);

  const handleToggleLearningMaximize = useCallback(() => {
    setShowLearningPanel(true);
    setIsLearningMaximized((prev) => !prev);
  }, []);

  const isTracePending =
    committedTrace.language !== language ||
    committedTrace.code !== code ||
    committedTrace.stdin !== stdinText;
  const activeCode = isTracePending ? committedTrace.code : code;
  const activeParseError = isTracePending ? undefined : committedTrace.result.parseError;
  const frames = useMemo(() => {
    if (isTracePending) {
      return [createPendingFrame(language, 'Updating execution trace…')];
    }
    return committedTrace.result.frames.length > 0
      ? committedTrace.result.frames
      : [createPendingFrame(language, 'Ready to execute.')];
  }, [isTracePending, language, committedTrace.result.frames]);

  const safeStepIndex = Math.min(Math.max(0, stepIndex), frames.length - 1);
  const currentFrame = frames[safeStepIndex];
  const prevFrame = safeStepIndex > 0 ? frames[safeStepIndex - 1] : undefined;

  const ensureFreshTrace = useCallback(() => {
    if (
      committedTrace.language === language &&
      committedTrace.code === code &&
      committedTrace.stdin === stdinText
    ) {
      return {
        frames:
          committedTrace.result.frames.length > 0
            ? committedTrace.result.frames
            : [createPendingFrame(language, 'Ready to execute.')],
      };
    }
    const fresh =
      getTraceController().flush() ?? getTraceController().runImmediate(language, code, stdinText);
    return {
      frames:
        fresh.result.frames.length > 0
          ? fresh.result.frames
          : [createPendingFrame(language, 'Ready to execute.')],
    };
  }, [committedTrace, language, code, stdinText, getTraceController]);

  const handleSelectLanguage = useCallback(
    (nextLang: LanguageId) => {
      const cfg = getLanguageConfig(nextLang);
      autoRunAfterInputRef.current = false;
      setIsPlaying(false);
      setLanguage(cfg.id);
      setSelectedPresetId(cfg.presets[0].id);
      setCode(cfg.presets[0].code);
      setStepIndex(0);
      getTraceController().runImmediate(cfg.id, cfg.presets[0].code, stdinText);
    },
    [getTraceController, stdinText]
  );

  const handleSelectPreset = useCallback(
    (id: string) => {
      const found = langConfig.presets.find((p) => p.id === id);
      if (!found) return;
      autoRunAfterInputRef.current = false;
      setIsPlaying(false);
      setSelectedPresetId(found.id);
      setCode(found.code);
      setStepIndex(0);
      getTraceController().runImmediate(language, found.code, stdinText);
    },
    [langConfig, language, stdinText, getTraceController]
  );

  const handleCodeChange = useCallback(
    (nextCode: string) => {
      autoRunAfterInputRef.current = false;
      setIsPlaying(false);
      setCode(nextCode);
      setStepIndex(0);
      const matched = langConfig.presets.find((p) => p.code === nextCode);
      setSelectedPresetId(matched ? matched.id : 'custom');
      getTraceController().schedule(language, nextCode, stdinText);
    },
    [langConfig, language, stdinText, getTraceController]
  );

  const handleStdinChange = useCallback(
    (nextStdin: string) => {
      autoRunAfterInputRef.current = false;
      setIsPlaying(false);
      setStdinText(nextStdin);
      setStepIndex(0);
      getTraceController().schedule(language, code, nextStdin);
    },
    [language, code, getTraceController]
  );

  const handleSubmitInteractiveInput = useCallback(
    (entry: string) => {
      setIsPlaying(false);
      const nextStdin =
        stdinText.length === 0
          ? entry
          : stdinText.endsWith('\n')
            ? `${stdinText}${entry}`
            : `${stdinText}\n${entry}`;
      const pausedStep = safeStepIndex;
      setStdinText(nextStdin);
      const fresh = getTraceController().runImmediate(language, code, nextStdin);
      const targetIdx = autoRunAfterInputRef.current
        ? fresh.result.frames.length - 1
        : Math.min(pausedStep, fresh.result.frames.length - 1);
      setStepIndex(Math.max(0, targetIdx));
    },
    [stdinText, safeStepIndex, getTraceController, language, code]
  );

  const handleReset = useCallback(() => {
    autoRunAfterInputRef.current = false;
    setIsPlaying(false);
    setStepIndex(0);
    if (isTracePending) {
      ensureFreshTrace();
    }
  }, [isTracePending, ensureFreshTrace]);

  const handleStepForward = useCallback(() => {
    autoRunAfterInputRef.current = false;
    const fresh = ensureFreshTrace();
    setStepIndex((prev) => Math.min(fresh.frames.length - 1, prev + 1));
  }, [ensureFreshTrace]);

  const handleStepBackward = useCallback(() => {
    autoRunAfterInputRef.current = false;
    setIsPlaying(false);
    setStepIndex((prev) => Math.max(0, prev - 1));
  }, []);

  const handleRunAll = useCallback(() => {
    autoRunAfterInputRef.current = true;
    setIsPlaying(false);
    const fresh = ensureFreshTrace();
    setStepIndex(fresh.frames.length - 1);
  }, [ensureFreshTrace]);

  const handleSelectStep = useCallback(
    (idx: number) => {
      setIsPlaying(false);
      setStepIndex(Math.min(Math.max(0, idx), frames.length - 1));
    },
    [frames.length]
  );

  const handleTogglePlay = useCallback(() => {
    const fresh = ensureFreshTrace();
    setIsPlaying((prev) => {
      if (!prev && safeStepIndex >= fresh.frames.length - 1) {
        setStepIndex(0);
      }
      return !prev;
    });
  }, [ensureFreshTrace, safeStepIndex]);

  const handleJumpToLine = useCallback(
    (line: number) => {
      setIsPlaying(false);
      const fresh = ensureFreshTrace();
      const idx = fresh.frames.findIndex((f) => f.line === line);
      if (idx !== -1) {
        setStepIndex(idx);
      }
    },
    [ensureFreshTrace]
  );

  const handleExportSnapshot = useCallback(() => {
    const fresh = ensureFreshTrace();
    const exportIdx = Math.min(Math.max(0, stepIndex), fresh.frames.length - 1);
    const exportFrame = fresh.frames[exportIdx];
    const payload = {
      app: 'CodeRay XRay',
      exportedAt: new Date().toISOString(),
      language,
      mode: exportFrame.mode,
      preset: selectedPresetId,
      step: exportFrame.stepIndex + 1,
      totalSteps: fresh.frames.length,
      line: exportFrame.line,
      explanation: exportFrame.explanation,
      stackFrames: exportFrame.stackFrames,
      heapBlocks: exportFrame.heapBlocks,
      heapObjects: exportFrame.heapObjects,
      domTree: exportFrame.domTree,
      arrows: exportFrame.arrows,
      stdout: exportFrame.stdoutText,
      diagnostics: exportFrame.diagnostics,
      sourceCode: code,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `coderay-${language}-snapshot-step-${currentFrame.stepIndex + 1}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    setExportSuccess(true);
    if (exportTimerRef.current !== null) {
      window.clearTimeout(exportTimerRef.current);
    }
    exportTimerRef.current = window.setTimeout(() => {
      exportTimerRef.current = null;
      setExportSuccess(false);
    }, 1800);
  }, [ensureFreshTrace, stepIndex, language, selectedPresetId, code]);

  // Auto-Play timer for stepping languages
  useEffect(() => {
    if (!isPlaying || language === 'htmlcss') return;
    if (safeStepIndex >= frames.length - 1) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setStepIndex((prev) => {
        const next = prev + 1;
        if (next >= frames.length - 1) {
          setIsPlaying(false);
        }
        return Math.min(frames.length - 1, next);
      });
    }, playSpeedMs);

    return () => window.clearTimeout(timer);
  }, [isPlaying, language, safeStepIndex, frames.length, playSpeedMs]);

  // Keyboard shortcuts outside inputs
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (language === 'htmlcss') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleStepForward();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleStepBackward();
      } else if (e.key === ' ') {
        e.preventDefault();
        handleTogglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [language, handleStepForward, handleStepBackward, handleTogglePlay]);

  useEffect(() => {
    if (!isLearningMaximized) return;
    window.scrollTo(0, 0);
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsLearningMaximized(false);
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [isLearningMaximized]);

  const renderVisualizer = () => {
    if (currentFrame.mode === 'raw-memory') {
      return <MemoryCanvasPane currentFrame={currentFrame} prevFrame={prevFrame} />;
    }
    return (
      <Suspense
        fallback={
          <div className="h-full flex items-center justify-center bg-[#0B0F19] font-mono text-xs text-slate-400">
            Loading visualizer...
          </div>
        }
      >
        {currentFrame.mode === 'object-graph' ? (
          <ObjectGraphCanvasPane currentFrame={currentFrame} prevFrame={prevFrame} />
        ) : (
          <DomBoxModelPane
            code={committedTrace.language === 'htmlcss' ? committedTrace.code : code}
            domTree={currentFrame.domTree}
            diagnostics={currentFrame.diagnostics}
          />
        )}
      </Suspense>
    );
  };

  const handleRecoverEditor = useCallback(() => {
    handleSelectPreset(langConfig.presets[0].id);
  }, [handleSelectPreset, langConfig]);

  return (
    <div
      className={`w-full flex flex-col bg-[#0B0F19] text-slate-100 overflow-x-hidden ${
        isLearningMaximized
          ? 'h-screen overflow-hidden'
          : 'min-h-screen lg:h-screen lg:overflow-hidden'
      }`}
    >
      <TopNav
        language={language}
        onSelectLanguage={handleSelectLanguage}
        presets={langConfig.presets}
        selectedPresetId={selectedPresetId}
        onSelectPreset={handleSelectPreset}
        onReset={handleReset}
        onExportSnapshot={handleExportSnapshot}
        currentFrame={currentFrame}
        totalFrames={frames.length}
        exportSuccess={exportSuccess}
        explanationLang={explanationLang}
        onChangeExplanationLang={handleChangeExplanationLang}
        showLearningPanel={showLearningPanel}
        onToggleLearningPanel={handleToggleLearningPanel}
        learningDock={learningDock}
        onChangeLearningDock={handleChangeLearningDock}
        aiAssistEnabled={aiAssistEnabled}
        onChangeAiAssistEnabled={handleChangeAiAssistEnabled}
        aiConsentAccepted={aiConsentAccepted}
        onAcceptAiConsent={handleAcceptAiConsent}
        onRevokeAiConsent={handleRevokeAiConsent}
      />

      {/* Main Responsive Workspace */}
      <div
        className={`flex-1 min-h-0 flex flex-col ${
          isLearningMaximized ? 'overflow-hidden' : 'lg:overflow-hidden'
        }`}
      >
        <div
          className={`flex-1 min-h-0 flex-col lg:flex-row lg:overflow-hidden ${
            isLearningMaximized && learningDock === 'bottom' ? 'hidden' : 'flex'
          } ${
            !isLearningMaximized && showLearningPanel && learningDock === 'bottom'
              ? 'lg:h-[62%]'
              : ''
          }`}
        >
          {/* Left Panel: Code Editor + Output + Diagnostics */}
          <div
            className={
              isLearningMaximized
                ? 'hidden'
                : `w-full min-h-0 h-[440px] sm:h-[460px] lg:h-full ${
                    showLearningPanel && learningDock === 'right'
                      ? 'lg:w-[32%]'
                      : 'lg:w-[40%]'
                  }`
            }
          >
            <ErrorBoundary
              name="Code Editor"
              compact
              resetLabel="Restore Preset Code"
              onReset={handleRecoverEditor}
              resetKeys={[language, selectedPresetId]}
            >
              <CodeEditorPane
                language={language}
                code={code}
                onChangeCode={handleCodeChange}
                stdin={stdinText}
                onChangeStdin={handleStdinChange}
                onSubmitInteractiveInput={handleSubmitInteractiveInput}
                currentFrame={currentFrame}
                stepIndex={safeStepIndex}
                totalFrames={frames.length}
                isPlaying={isPlaying}
                playSpeedMs={playSpeedMs}
                onChangeSpeedMs={setPlaySpeedMs}
                onStepForward={handleStepForward}
                onStepBackward={handleStepBackward}
                onRunAll={handleRunAll}
                onTogglePlay={handleTogglePlay}
                onReset={handleReset}
                onJumpToLine={handleJumpToLine}
                parseError={activeParseError}
                isTracePending={isTracePending}
              />
            </ErrorBoundary>
          </div>

          {/* Center/Right Panel: Adaptive Visualizer */}
          <div
            className={
              isLearningMaximized
                ? 'hidden'
                : `w-full min-h-0 h-[380px] sm:h-[460px] lg:h-full ${
                    showLearningPanel && learningDock === 'right'
                      ? 'lg:w-[38%]'
                      : 'lg:w-[60%]'
                  }`
            }
          >
            <ErrorBoundary
              name="X-Ray Visualizer"
              compact
              resetLabel="Reset Visualizer"
              onReset={handleReset}
              resetKeys={[language, selectedPresetId, safeStepIndex]}
            >
              {renderVisualizer()}
            </ErrorBoundary>
          </div>

          {/* Optional Right-Docked Learning Panel */}
          {showLearningPanel && learningDock === 'right' && (
            <div
              className={`min-h-0 transition-all duration-200 ease-out ${
                isLearningMaximized
                  ? 'w-full flex-1 h-full'
                  : 'w-full lg:w-[30%] h-[400px] lg:h-full lg:border-l border-[#1E293B]'
              }`}
            >
              <ErrorBoundary
                name="Learn & Understand Panel"
                compact
                resetLabel="Reset Learning Panel"
                onReset={handleReset}
                resetKeys={[language, selectedPresetId, safeStepIndex]}
              >
                <Suspense
                  fallback={
                    <div className="h-full flex items-center justify-center bg-[#0F1624] font-mono text-xs text-slate-400">
                      Loading Learn &amp; Understand...
                    </div>
                  }
                >
                  <LearningPanel
                    code={activeCode}
                    language={language}
                    frames={frames}
                    currentFrame={currentFrame}
                    stepIndex={safeStepIndex}
                    onSelectStep={handleSelectStep}
                    onStepBackward={handleStepBackward}
                    onStepForward={handleStepForward}
                    onReset={handleReset}
                    onJumpToLine={handleJumpToLine}
                    onRunAll={handleRunAll}
                    explanationLang={explanationLang}
                    onChangeExplanationLang={handleChangeExplanationLang}
                    aiAssistEnabled={aiAssistEnabled}
                    aiConsentAccepted={aiConsentAccepted}
                    onAcceptAiConsent={handleAcceptAiConsent}
                    isMaximized={isLearningMaximized}
                    onToggleMaximize={handleToggleLearningMaximize}
                    onClose={handleCloseLearningPanel}
                  />
                </Suspense>
              </ErrorBoundary>
            </div>
          )}
        </div>

        {/* Bottom-Docked Learn & Understand Panel */}
        {showLearningPanel ? (
          learningDock === 'bottom' && (
            <div
              className={`min-h-0 transition-all duration-200 ease-out ${
                isLearningMaximized
                  ? 'flex-1 h-full w-full'
                  : 'h-[400px] lg:h-[38%] min-h-[220px] shrink-0 border-t border-[#1E293B]'
              }`}
            >
              <ErrorBoundary
                name="Learn & Understand Panel"
                compact
                resetLabel="Reset Learning Panel"
                onReset={handleReset}
                resetKeys={[language, selectedPresetId, safeStepIndex]}
              >
                <Suspense
                  fallback={
                    <div className="h-full flex items-center justify-center bg-[#0F1624] font-mono text-xs text-slate-400">
                      Loading Learn &amp; Understand...
                    </div>
                  }
                >
                  <LearningPanel
                    code={activeCode}
                    language={language}
                    frames={frames}
                    currentFrame={currentFrame}
                    stepIndex={safeStepIndex}
                    onSelectStep={handleSelectStep}
                    onStepBackward={handleStepBackward}
                    onStepForward={handleStepForward}
                    onReset={handleReset}
                    onJumpToLine={handleJumpToLine}
                    onRunAll={handleRunAll}
                    explanationLang={explanationLang}
                    onChangeExplanationLang={handleChangeExplanationLang}
                    aiAssistEnabled={aiAssistEnabled}
                    aiConsentAccepted={aiConsentAccepted}
                    onAcceptAiConsent={handleAcceptAiConsent}
                    isMaximized={isLearningMaximized}
                    onToggleMaximize={handleToggleLearningMaximize}
                    onClose={handleCloseLearningPanel}
                  />
                </Suspense>
              </ErrorBoundary>
            </div>
          )
        ) : (
          <div className="shrink-0 border-t border-[#1E293B] bg-[#0D1320] px-4 py-1.5 flex items-center justify-between">
            <span className="text-[11px] font-mono text-slate-400">
              {explanationLang === 'hi'
                ? `लर्निंग पैनल बंद है (चरण ${safeStepIndex + 1}/${frames.length} · लाइन ${currentFrame.line})`
                : `Learn & Understand Toolkit collapsed (Step ${safeStepIndex + 1}/${frames.length} · Line ${currentFrame.line})`}
            </span>
            <button
              type="button"
              onClick={() => setShowLearningPanel(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>
                {explanationLang === 'hi' ? 'लर्निंग पैनल खोलें' : 'Expand Learn & Understand'}
              </span>
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
