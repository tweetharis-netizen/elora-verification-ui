import React, { useRef, useState, useEffect } from 'react';
import { Copy, RotateCcw, Maximize2, X, Sparkles, Check, Minimize2, Download } from 'lucide-react';
import { useArtifact } from './CopilotShared';
import { injectLoopProtectors } from '../../lib/llm/studioStreamParser';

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
    onArtifactError?: (errorPayload: { msg: string, line: any, stack: string }) => void;
    onTelemetrySync?: (data: { score: number, maxScore: number, isComplete: boolean, customEventName?: string }) => void;
    title?: string;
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
    
    const displayCode = versions.find(v => v.id === activeVersionId)?.code || code;

    useEffect(() => {
        if (!isStreaming && !isBuilding) {
            setIsAssembling(false);
        }
    }, [isStreaming, isBuilding]);

    useEffect(() => {
        const handleMessage = (event: MessageEvent) => {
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

    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                // Don't hijack Escape if user is typing inside an input field
                const activeEl = document.activeElement;
                if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || (activeEl as HTMLElement).isContentEditable)) return;
                
                e.preventDefault();
                e.stopPropagation();
                onClose();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, onClose]);

    useEffect(() => {
        if (!displayCode) {
            setSrcDoc('');
            setIsAssembling(false);
            return;
        }

        // --- SAFE STREAM RENDERING GATE ---
        // During active streaming, ONLY commit the srcDoc once we detect a
        // structurally valid closing tag.  This prevents broken partial
        // JavaScript from executing inside the sandboxed iframe.
        const streamingActive = isStreaming || isBuilding;
        const hasValidClose =
            displayCode.includes('</html>') ||
            displayCode.includes('</body>');

        if (streamingActive && !hasValidClose) {
            // Show the assembling skeleton instead of a broken partial render
            setIsAssembling(true);
            return;
        }

        // Code is structurally complete — clear skeleton and commit to iframe
        setIsAssembling(false);

        const runtimeErrorCatcher = `<script>
       window.onerror = function(msg, url, line, col, error) {
         window.parent.postMessage({ 
           source: 'elora-canvas',
           type: 'ELORA_ARTIFACT_ERROR', 
           payload: { msg: msg, line: line, stack: error ? error.stack : '' } 
         }, '*');
         document.body.innerHTML = '<div class="flex h-screen w-full items-center justify-center bg-gray-900 text-white"><div class="flex flex-col items-center gap-4"><div class="h-8 w-8 animate-spin rounded-full border-4 border-emerald-500 border-t-transparent"></div><p class="text-lg font-medium">AI is self-healing syntax error...</p></div></div>';
         return true; 
       };
       window.addEventListener("unhandledrejection", function(event) {
         window.parent.postMessage({ 
           source: 'elora-canvas',
           type: 'ELORA_ARTIFACT_ERROR', 
           payload: { msg: event.reason, line: 'Promise', stack: '' } 
         }, '*');
       });

       setTimeout(() => {
         try {
           const canvas = document.querySelector('canvas');
           if (canvas) {
             const ctx = canvas.getContext('2d');
             if (ctx) {
               const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
               let isBlank = true;
               for (let i = 3; i < pixels.length; i += 4) {
                 if (pixels[i] !== 0) { isBlank = false; break; }
               }
               if (isBlank) {
                 throw new Error("Canvas rendered completely blank. Ensure your draw() functions are executing and objects are visible on screen.");
               }
             }
           }
         } catch (err: any) {
           window.onerror(err.message, '', 0, 0, err);
         }
       }, 2500);
     </script>`;

        const safeSrcDoc = displayCode.includes('<html') 
            ? (displayCode.includes('<head>')
                ? displayCode.replace('<head>', `<head>\n    ${runtimeErrorCatcher}`)
                : displayCode.replace('<html>', `<html>\n<head>\n    ${runtimeErrorCatcher}\n</head>`))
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
        setSrcDoc(injectLoopProtectors(safeSrcDoc));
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

    const toggleMaximize = () => setIsMaximized(!isMaximized);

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
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (onClose) onClose();
                        }}
                        className="p-1.5 text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-700 border border-slate-700/60 rounded-lg transition-all flex items-center justify-center shadow-sm active:scale-95"
                        title="Close Canvas (Esc)"
                        aria-label="Close Canvas"
                      >
                        <X className="w-4 h-4 stroke-[2.5]"/>
                      </button>
                    </div>
                </div>
            </div>

            {/* Iframe content */}
            <div className="flex-1 w-full bg-slate-50 relative min-h-0 touch-none select-none">
                {/* ── ASSEMBLING SKELETON OVERLAY ──────────────────────────────────────
                     Shown while the LLM is streaming and the code is not yet
                     structurally complete. Prevents broken partial JS execution. */}
                {isAssembling ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/95 backdrop-blur-sm z-20">
                        {/* Animated grid skeleton */}
                        <div className="w-full max-w-sm px-6 space-y-3 mb-8">
                            <div className="h-3 bg-slate-700/80 rounded-full animate-pulse w-3/4 mx-auto" />
                            <div className="h-3 bg-slate-700/60 rounded-full animate-pulse w-full" />
                            <div className="h-3 bg-slate-700/40 rounded-full animate-pulse w-5/6" />
                            <div className="h-16 bg-slate-800/80 rounded-xl animate-pulse w-full mt-2" />
                            <div className="h-3 bg-slate-700/40 rounded-full animate-pulse w-2/3" />
                            <div className="h-3 bg-slate-700/40 rounded-full animate-pulse w-full" />
                        </div>
                        {/* Status badge */}
                        <div className="flex items-center gap-3 bg-teal-900/80 border border-teal-500/40 px-6 py-3 rounded-2xl shadow-lg shadow-teal-900/30">
                            <div className="relative">
                                <div className="w-3 h-3 rounded-full bg-teal-400 animate-ping absolute inset-0" />
                                <div className="w-3 h-3 rounded-full bg-teal-400" />
                            </div>
                            <span className="text-sm font-semibold text-teal-200 tracking-wide">
                                ✦ Elora is assembling your interactive app...
                            </span>
                        </div>
                        <p className="mt-3 text-xs text-slate-500">Waiting for complete code before launching sandbox</p>
                    </div>
                ) : (isBuilding && !srcDoc) ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/80 backdrop-blur-sm z-10">
                        <div className="flex items-center gap-3 bg-teal-50 px-6 py-3 rounded-full border border-teal-100 shadow-sm mb-4">
                            <div className="w-4 h-4 rounded-full bg-teal-500 animate-ping"></div>
                            <span className="text-sm font-medium text-teal-800">✨ Elora is building your interactive app...</span>
                        </div>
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
