import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, ChevronUp } from 'lucide-react';
import { getLanguageConfig } from './engine';
import { ExplanationLanguage, LanguageId, VisualizerFrame } from './engine/types';
import { loadSandboxPreferences, saveSandboxPreference } from './utils/settingsStorage';
import { TopNav } from './components/TopNav';
import { CodeEditorPane } from './components/CodeEditorPane';
import { MemoryCanvasPane as RawMemoryCanvasPane } from './components/MemoryCanvasPane';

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

const FALLBACK_FRAME: VisualizerFrame = {
  language: 'cpp',
  mode: 'raw-memory',
  stepIndex: 0,
  line: 1,
  statementText: '',
  explanation: 'Ready to execute.',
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

export function App() {
  const initialLang = getLanguageConfig('cpp');
  const [language, setLanguage] = useState<LanguageId>('cpp');
  const [selectedPresetId, setSelectedPresetId] = useState<string>(initialLang.presets[0].id);
  const [code, setCode] = useState<string>(initialLang.presets[0].code);
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playSpeedMs, setPlaySpeedMs] = useState<number>(750);
  const [exportSuccess, setExportSuccess] = useState<boolean>(false);

  const initialPrefs = useMemo(() => loadSandboxPreferences(), []);
  const [explanationLang, setExplanationLang] = useState<ExplanationLanguage>(
    initialPrefs.explanationLang
  );
  const [showLearningPanel, setShowLearningPanel] = useState<boolean>(true);
  const [learningDock, setLearningDock] = useState<'right' | 'bottom'>(
    initialPrefs.learningDock
  );
  const [aiAssistEnabled, setAiAssistEnabled] = useState<boolean>(
    initialPrefs.aiAssistEnabled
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

  const langConfig = useMemo(() => getLanguageConfig(language), [language]);
  const trace = useMemo(() => langConfig.trace(code), [langConfig, code]);
  const frames = trace.frames.length > 0 ? trace.frames : [FALLBACK_FRAME];
  const safeStepIndex = Math.min(Math.max(0, stepIndex), frames.length - 1);
  const currentFrame = frames[safeStepIndex];

  const handleSelectLanguage = useCallback((nextLang: LanguageId) => {
    const cfg = getLanguageConfig(nextLang);
    setIsPlaying(false);
    setLanguage(cfg.id);
    setSelectedPresetId(cfg.presets[0].id);
    setCode(cfg.presets[0].code);
    setStepIndex(0);
  }, []);

  const handleSelectPreset = useCallback(
    (id: string) => {
      const found = langConfig.presets.find((p) => p.id === id);
      if (!found) return;
      setIsPlaying(false);
      setSelectedPresetId(found.id);
      setCode(found.code);
      setStepIndex(0);
    },
    [langConfig]
  );

  const handleCodeChange = useCallback(
    (nextCode: string) => {
      setIsPlaying(false);
      setCode(nextCode);
      setStepIndex(0);
      const matched = langConfig.presets.find((p) => p.code === nextCode);
      setSelectedPresetId(matched ? matched.id : 'custom');
    },
    [langConfig]
  );

  const handleReset = useCallback(() => {
    setIsPlaying(false);
    setStepIndex(0);
  }, []);

  const handleStepForward = useCallback(() => {
    setStepIndex((prev) => Math.min(frames.length - 1, prev + 1));
  }, [frames.length]);

  const handleStepBackward = useCallback(() => {
    setIsPlaying(false);
    setStepIndex((prev) => Math.max(0, prev - 1));
  }, []);

  const handleRunAll = useCallback(() => {
    setIsPlaying(false);
    setStepIndex(frames.length - 1);
  }, [frames.length]);

  const handleSelectStep = useCallback(
    (idx: number) => {
      setIsPlaying(false);
      setStepIndex(Math.min(Math.max(0, idx), frames.length - 1));
    },
    [frames.length]
  );

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      if (!prev && safeStepIndex >= frames.length - 1) {
        setStepIndex(0);
      }
      return !prev;
    });
  }, [safeStepIndex, frames.length]);

  const handleJumpToLine = useCallback(
    (line: number) => {
      setIsPlaying(false);
      const idx = frames.findIndex((f) => f.line === line);
      if (idx !== -1) {
        setStepIndex(idx);
      }
    },
    [frames]
  );

  const handleExportSnapshot = useCallback(() => {
    const payload = {
      app: 'CodeRay X-Ray',
      exportedAt: new Date().toISOString(),
      language,
      mode: currentFrame.mode,
      preset: selectedPresetId,
      step: currentFrame.stepIndex + 1,
      totalSteps: frames.length,
      line: currentFrame.line,
      explanation: currentFrame.explanation,
      stackFrames: currentFrame.stackFrames,
      heapBlocks: currentFrame.heapBlocks,
      heapObjects: currentFrame.heapObjects,
      domTree: currentFrame.domTree,
      arrows: currentFrame.arrows,
      stdout: currentFrame.stdoutText,
      diagnostics: currentFrame.diagnostics,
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
    window.setTimeout(() => setExportSuccess(false), 1800);
  }, [language, selectedPresetId, currentFrame, frames.length, code]);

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

  const renderVisualizer = () => {
    if (currentFrame.mode === 'raw-memory') {
      return <MemoryCanvasPane currentFrame={currentFrame} />;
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
          <ObjectGraphCanvasPane currentFrame={currentFrame} />
        ) : (
          <DomBoxModelPane
            code={code}
            domTree={currentFrame.domTree}
            diagnostics={currentFrame.diagnostics}
          />
        )}
      </Suspense>
    );
  };

  return (
    <div className="min-h-screen lg:h-screen w-full flex flex-col bg-[#0B0F19] text-slate-100 overflow-x-hidden lg:overflow-hidden">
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
        onToggleLearningPanel={() => setShowLearningPanel((prev) => !prev)}
        learningDock={learningDock}
        onChangeLearningDock={handleChangeLearningDock}
        aiAssistEnabled={aiAssistEnabled}
        onChangeAiAssistEnabled={handleChangeAiAssistEnabled}
      />

      {/* Main Responsive Workspace */}
      <div className="flex-1 min-h-0 flex flex-col lg:overflow-hidden">
        <div
          className={`flex-1 min-h-0 flex flex-col lg:flex-row lg:overflow-hidden ${
            showLearningPanel && learningDock === 'bottom' ? 'lg:h-[58%]' : ''
          }`}
        >
          {/* Left Panel: Code Editor + Output + Diagnostics */}
          <div
            className={`w-full min-h-0 h-[380px] sm:h-[460px] lg:h-full ${
              showLearningPanel && learningDock === 'right'
                ? 'lg:w-[32%]'
                : 'lg:w-[40%]'
            }`}
          >
            <CodeEditorPane
              language={language}
              code={code}
              onChangeCode={handleCodeChange}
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
              parseError={trace.parseError}
            />
          </div>

          {/* Center/Right Panel: Adaptive Visualizer */}
          <div
            className={`w-full min-h-0 h-[380px] sm:h-[460px] lg:h-full ${
              showLearningPanel && learningDock === 'right'
                ? 'lg:w-[38%]'
                : 'lg:w-[60%]'
            }`}
          >
            {renderVisualizer()}
          </div>

          {/* Optional Right-Docked Learning Panel */}
          {showLearningPanel && learningDock === 'right' && (
            <div className="w-full lg:w-[30%] h-[400px] lg:h-full min-h-0 lg:border-l border-[#1E293B]">
              <Suspense
                fallback={
                  <div className="h-full flex items-center justify-center bg-[#0F1624] font-mono text-xs text-slate-400">
                    Loading Learn &amp; Understand...
                  </div>
                }
              >
                <LearningPanel
                  code={code}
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
                  onClose={() => setShowLearningPanel(false)}
                />
              </Suspense>
            </div>
          )}
        </div>

        {/* Bottom-Docked Learn & Understand Panel */}
        {showLearningPanel ? (
          learningDock === 'bottom' && (
            <div className="h-[400px] lg:h-[42%] min-h-[240px] shrink-0 border-t border-[#1E293B]">
              <Suspense
                fallback={
                  <div className="h-full flex items-center justify-center bg-[#0F1624] font-mono text-xs text-slate-400">
                    Loading Learn &amp; Understand...
                  </div>
                }
              >
                <LearningPanel
                  code={code}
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
                  onClose={() => setShowLearningPanel(false)}
                />
              </Suspense>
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
