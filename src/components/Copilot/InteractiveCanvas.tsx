import React, { useRef, useState, useEffect } from 'react';
import { Copy, RotateCcw, Maximize2, X, Sparkles, Check, Minimize2, Download } from 'lucide-react';
import { useArtifact } from './CopilotShared';
import { injectLoopProtectors, isAssetRelatedError, injectCanvasHardening } from '../../lib/llm/studioStreamParser';
import { EloraBuilderAnimation } from '../assignments/EloraBuilderAnimation';

export type InteractiveCanvasProps = {
    code: string | null;
    isOpen: boolean;
    isBuilding?: boolean;
    /** Set to true while the LLM is actively streaming tokens. The canvas will
     *  withhold iframe injection until a valid closing tag is detected so that
     *  broken partial JavaScript never executes inside the sandbox. */
    isStreaming?: boolean;
    isTracked?: boolean;
    onClose: () => void;
    onReset?: () => void;
    onAssignmentComplete?: (data: any) => void;
    onArtifactError?: (errorPayload: { msg: string, line: any, stack: string, errorCategory?: string, isRecoverable?: boolean }) => void;
    onTelemetrySync?: (data: { score: number, maxScore: number, isComplete: boolean, customEventName?: string }) => void;
    title?: string;
    closeLabel?: string;
    onMaximizeToggle?: (isMaximized: boolean) => void;
};

export const InteractiveCanvas: React.FC<InteractiveCanvasProps> = (props) => {
    const {
        code,
        isOpen,
        isBuilding = false,
        isStreaming = false,
        isTracked = false,
        onClose,
        onReset,
        onAssignmentComplete,
        onArtifactError,
        onTelemetrySync,
        title = 'Interactive Learning Canvas',
        closeLabel = 'Minimize game',
        onMaximizeToggle,
    } = props;
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const [isCopied, setIsCopied] = useState(false);
    const [isMaximized, setIsMaximized] = useState(false);
    const [srcDoc, setSrcDoc] = useState('');
    const [canvasError, setCanvasError] = useState<{ msg: string; line?: number } | null>(null);
    const [toastMessage, setToastMessage] = useState<string | null>(null);
    // True while streaming is active but the code doc is not yet complete
    const [isAssembling, setIsAssembling] = useState(false);
    
    // Attempt to use Artifact context, fallback gracefully if not inside provider
    let artifactCtx;
    try {
        artifactCtx = useArtifact();
    } catch (e) {
        artifactCtx = null;
    }
    const versions = artifactCtx?.versions || [];
    const activeVersionId = artifactCtx?.activeVersionId || 1;
    const setActiveVersionId = artifactCtx?.setActiveVersionId || (() => {});
    
    // Prioritize direct code prop unless a specific past version has been actively selected
    const activeVersion = versions.find(v => v.id === activeVersionId);
    const hasPastVersionSelected = Boolean(activeVersion && versions.length > 1 && activeVersionId !== versions[versions.length - 1]?.id);
    const displayCode = (hasPastVersionSelected && activeVersion?.code)
        ? activeVersion.code
        : (code && code.trim().length > 0 ? code : (activeVersion?.code || code));

    useEffect(() => {
        if (!isStreaming && !isBuilding) {
            setIsAssembling(false);
        }
    }, [isStreaming, isBuilding]);

    useEffect(() => {
        const handleMessage = (event: MessageEvent) => {
            if (!iframeRef.current?.contentWindow || event.source !== iframeRef.current.contentWindow) return;

            if (event.data?.type === 'ELORA_TELEMETRY') {
                // STRICT ISOLATION: Ignore telemetry if this is a Copilot sandbox
                if (!props.isTracked && !isTracked) return; 
                
                const payload = event.data.payload;
                console.log('[Assignment Telemetry Synced]:', payload);
                
                if (props.onTelemetrySync) {
                    props.onTelemetrySync(payload);
                } else if (onTelemetrySync) {
                    onTelemetrySync(payload);
                }
            }

            // Because the iframe lacks allow-same-origin, origin will be "null".
            // We verify the source field in the payload instead.
            if (event.data?.source !== 'elora-canvas') return;
            const { type, payload } = event.data;
            console.log('[Elora Canvas Event]:', type, payload);

            if (type === 'CANVAS_ERROR') {
                setCanvasError({ msg: payload?.msg, line: payload?.line });
            } else if (type === 'ELORA_ARTIFACT_ERROR') {
                if (payload?.isRecoverable || payload?.errorCategory === 'recoverable_asset_error' || isAssetRelatedError(payload?.msg, payload?.stack)) {
                    console.warn('[InteractiveCanvas] Recoverable asset error suppressed from onArtifactError:', payload?.msg);
                    return;
                }
                if (onArtifactError) onArtifactError(payload);
            } else if (type === 'QUIZ_COMPLETE' || type === 'GAME_SCORE') {
                setToastMessage(`🎉 Quiz Finished! Score: ${payload?.score ?? 0}%`);
                setTimeout(() => setToastMessage(null), 5000);
            }
        };
        window.addEventListener('message', handleMessage);
        return () => window.removeEventListener('message', handleMessage);
    }, [props.isTracked, isTracked, props.onTelemetrySync, onTelemetrySync, onArtifactError]);

    useEffect(() => {
      const handleGameMessage = (event: MessageEvent) => {
        if (!iframeRef.current?.contentWindow || event.source !== iframeRef.current.contentWindow) return;
        if (event.data?.type === 'ELORA_ASSIGNMENT_COMPLETE') {
          console.log('[Elora Telemetry] Assignment Completed:', event.data);
          if (onAssignmentComplete) {
            onAssignmentComplete(event.data);
          }
        }
      };
      window.addEventListener('message', handleGameMessage);
      return () => window.removeEventListener('message', handleGameMessage);
    }, [onAssignmentComplete]);

    const handleClose = (e?: React.MouseEvent) => {
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }
        if (isMaximized) {
            setIsMaximized(false);
            if (onMaximizeToggle) onMaximizeToggle(false);
        }
        if (onClose) onClose();
    };

    useEffect(() => {
        if (!isOpen && isMaximized) {
            setIsMaximized(false);
            if (onMaximizeToggle) onMaximizeToggle(false);
        }
    }, [isOpen, isMaximized, onMaximizeToggle]);

    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                // Don't hijack Escape if user is typing inside an input field
                const activeEl = document.activeElement;
                if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || (activeEl as HTMLElement).isContentEditable)) return;
                
                e.preventDefault();
                e.stopPropagation();
                if (isMaximized) {
                    setIsMaximized(false);
                    if (onMaximizeToggle) onMaximizeToggle(false);
                    return;
                }
                if (onClose) onClose();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, onClose, isMaximized, onMaximizeToggle]);

    useEffect(() => {
        if (!displayCode) {
            setSrcDoc('');
            setIsAssembling(false);
            return;
        }

        // --- SAFE STREAM RENDERING GATE ---
        // During active network streaming, ONLY gate the srcDoc if we are actively streaming chunks
        // AND the code does not yet contain a closing tag for standard structures.
        // Once streaming has finished (!isStreaming), we MUST commit the code immediately so
        // valid games (including those without </html>/</body>) render and reach READY state.
        if (isStreaming) {
            const hasValidClose = /<\/(html|body|script|div|canvas)>/i.test(displayCode);
            if (!hasValidClose) {
                // Show the assembling skeleton instead of a broken partial render
                setIsAssembling(true);
                return;
            }
        }

        // Code is structurally complete or streaming finished — clear skeleton and commit to iframe
        setIsAssembling(false);

        const runtimeErrorCatcher = `<script id="__elora_runtime_catcher__">
        (function() {
          function isAssetError(msg, stack) {
            var text = ((msg || '') + ' ' + (stack || '')).toLowerCase();
            return (
              text.includes('drawimage') ||
              text.includes('htmlimageelement') ||
              text.includes('broken') ||
              text.includes('invalidstateerror') ||
              text.includes('failed to load resource') ||
              text.includes('net::err_') ||
              text.includes('404')
            );
          }

          window.onerror = function(msg, url, line, col, error) {
            var stack = error ? error.stack : '';
            if (isAssetError(msg, stack)) {
              console.warn('[InteractiveCanvas] Recoverable asset error suppressed from self-healing boundary:', msg);
              return true;
            }
            window.parent.postMessage({ 
              source: 'elora-canvas',
              type: 'ELORA_ARTIFACT_ERROR', 
              payload: { msg: msg, line: line, stack: stack, errorCategory: 'fatal_runtime_error', isRecoverable: false } 
            }, '*');
            document.body.innerHTML = '<div class="flex h-screen w-full items-center justify-center bg-gray-900 text-white"><div class="flex flex-col items-center gap-4"><div class="h-8 w-8 animate-spin rounded-full border-4 border-emerald-500 border-t-transparent"></div><p class="text-lg font-medium">AI is self-healing syntax error...</p></div></div>';
            return true; 
          };
          window.addEventListener("unhandledrejection", function(event) {
            var reason = event && event.reason ? String(event.reason) : '';
            if (isAssetError(reason, '')) {
              console.warn('[InteractiveCanvas] Recoverable promise rejection suppressed:', reason);
              return;
            }
            window.parent.postMessage({ 
              source: 'elora-canvas',
              type: 'ELORA_ARTIFACT_ERROR', 
              payload: { msg: reason, line: 'Promise', stack: '', errorCategory: 'fatal_runtime_error', isRecoverable: false } 
            }, '*');
          });
        })();
      </script>`;

        const safeSrcDoc = /<html\b[^>]*>/i.test(displayCode)
            ? (/<head\b[^>]*>/i.test(displayCode)
                ? displayCode.replace(/(<head\b[^>]*>)/i, `$1\n    ${runtimeErrorCatcher}`)
                : displayCode.replace(/(<html\b[^>]*>)/i, `$1\n<head>\n    ${runtimeErrorCatcher}\n</head>`))
            : `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <script src="https://cdn.tailwindcss.com"></script>
    ${runtimeErrorCatcher}
    <style>
        body { margin: 0; padding: 1rem; background-color: #0f172a; color: #f8fafc; font-family: system-ui, sans-serif; min-height: 100vh; overflow-x: hidden; }
    </style>
</head>
<body>
    ${displayCode}
</body>
</html>`;
        setSrcDoc(injectLoopProtectors(injectCanvasHardening(safeSrcDoc)));
    }, [displayCode, isBuilding, isStreaming]);

    if (!isOpen) return null;

    const handleCopy = () => {
        if (displayCode) {
            navigator.clipboard.writeText(displayCode);
            setIsCopied(true);
            setTimeout(() => setIsCopied(false), 2000);
        }
    };

    const handleDownload = () => {
        if (displayCode) {
            const blob = new Blob([displayCode], { type: 'text/html' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `artifact-v${activeVersionId}.html`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }
    };

    const handleReset = () => {
        if (iframeRef.current) {
            iframeRef.current.srcdoc = iframeRef.current.srcdoc;
        }
        if (onReset) onReset();
    };

    const handleIframeLoad = () => {
        const activeEl = document.activeElement;
        const isUserTyping = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || (activeEl as HTMLElement).isContentEditable);
        
        if (!isUserTyping && iframeRef.current && iframeRef.current.contentWindow) {
            iframeRef.current.contentWindow.focus();
        }
    };

    const toggleMaximize = () => {
        const nextState = !isMaximized;
        setIsMaximized(nextState);
        if (onMaximizeToggle) onMaximizeToggle(nextState);
    };

    const containerClasses = isMaximized
        ? 'fixed inset-4 z-[9999] bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/90 shadow-2xl overflow-hidden flex flex-col transition-all duration-300 ease-in-out'
        : 'h-full flex flex-col bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/90 shadow-2xl overflow-hidden transition-all duration-300 ease-in-out';

    return (
        <div className={containerClasses}>
            {/* Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between px-4 py-3 bg-gradient-to-r from-teal-50 to-white border-b border-teal-100 shrink-0 gap-2 sm:gap-0 min-w-0">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                    <Sparkles className="w-5 h-5 text-teal-500 flex-shrink-0" />
                    <h3 className="text-sm font-semibold text-teal-900 tracking-tight truncate min-w-0 flex-1" title={title}>{title}</h3>
                    
                    {canvasError && (
                        <div className="flex items-center gap-2 px-3 py-1 ml-2 bg-amber-50 text-amber-800 text-xs rounded-md border border-amber-200 flex-shrink-0">
                            <span>⚠️ Canvas script runtime notice — Elora can fix this.</span>
                            <button 
                                onClick={() => {
                                    console.log("Auto-Fix triggered for error:", canvasError.msg);
                                    setCanvasError(null);
                                }}
                                className="px-2 py-0.5 bg-amber-100 hover:bg-amber-200 rounded text-amber-900 font-medium transition-colors"
                            >
                                Auto-Fix
                            </button>
                        </div>
                    )}
                    
                    {versions.length > 0 && (
                        <div className="flex items-center gap-1 ml-4 border-l border-teal-200 pl-4 flex-shrink-0">
                            {versions.map((v, index) => {
                                const isLatest = index === versions.length - 1;
                                return (
                                    <button
                                        key={v.id}
                                        onClick={() => setActiveVersionId(v.id)}
                                        className={`px-2 py-1 text-xs font-medium rounded-md transition-colors ${activeVersionId === v.id ? 'bg-teal-100 text-teal-800' : 'text-slate-500 hover:bg-slate-100'}`}
                                    >
                                        {isLatest ? 'Latest' : `v${v.id}`}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
                <div className="flex items-center gap-2 self-end sm:self-auto flex-shrink-0">
                    <button
                        onClick={handleCopy}
                        className="p-1.5 text-slate-500 hover:text-teal-600 hover:bg-teal-50 rounded-lg transition-colors"
                        title="Copy Source Code"
                    >
                        {isCopied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                    </button>
                    <button
                        onClick={handleDownload}
                        className="p-1.5 text-slate-500 hover:text-teal-600 hover:bg-teal-50 rounded-lg transition-colors"
                        title="Download .html File"
                    >
                        <Download className="w-4 h-4" />
                    </button>
                    <button
                        onClick={handleReset}
                        className="p-1.5 text-slate-500 hover:text-teal-600 hover:bg-teal-50 rounded-lg transition-colors"
                        title="Refresh / Re-initialize"
                    >
                        <RotateCcw className="w-4 h-4" />
                    </button>
                    <button
                        onClick={toggleMaximize}
                        className="p-1.5 text-slate-500 hover:text-teal-600 hover:bg-teal-50 rounded-lg transition-colors"
                        title={isMaximized ? "Restore Size" : "Fullscreen Expansion Toggle"}
                    >
                        {isMaximized ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                    </button>
                    <div className="w-px h-4 bg-slate-200 mx-1"></div>
                    <div className="flex items-center space-x-1.5 flex-shrink-0 ml-auto pl-2">
                      <button
                        onClick={handleClose}
                        className="p-1.5 text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-700 border border-slate-700/60 rounded-lg transition-all flex items-center justify-center shadow-xs active:scale-95 cursor-pointer focus:outline-none focus:ring-2 focus:ring-teal-400"
                        title={`${closeLabel} (Esc)`}
                        aria-label={closeLabel}
                      >
                        <X className="w-4 h-4 stroke-[2.5]"/>
                      </button>
                    </div>
                </div>
            </div>

            {/* Iframe content */}
            <div className="flex-1 w-full bg-slate-50 relative min-h-0 touch-none select-none">
                {/* Stickman Animation Box: Shown while streaming / building and the code is assembling */}
                {(isAssembling || (isBuilding && !srcDoc)) ? (
                    <div className="absolute inset-0 flex items-center justify-center bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm z-20 p-4">
                        <EloraBuilderAnimation assignmentMode="gamified" />
                    </div>
                ) : !srcDoc ? (
                    <div className="absolute inset-0 flex items-center justify-center text-slate-400">
                        <p className="text-sm">Waiting for content...</p>
                    </div>
                ) : null}
                
                {srcDoc && (
                    <iframe
                        key={`${activeVersionId}-${displayCode?.length || 0}`}
                        ref={iframeRef}
                        title="Artifact Canvas"
                        srcDoc={srcDoc}
                        onLoad={handleIframeLoad}
                        sandbox="allow-scripts allow-modals allow-popups allow-forms allow-pointer-lock"
                        className="w-full h-full border-none bg-white relative z-0 touch-none select-none"
                    />
                )}
                
                {toastMessage && (
                    <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-full shadow-lg text-sm font-medium flex items-center gap-2 animate-in fade-in slide-in-from-bottom-4 duration-300">
                        {toastMessage}
                    </div>
                )}
            </div>
        </div>
    );
};
