import React, { useRef, useState, useEffect } from 'react';
import { Copy, RotateCcw, Maximize2, X, Sparkles, Check, Minimize2, Download } from 'lucide-react';
import { useArtifact } from './CopilotShared';

export type InteractiveCanvasProps = {
    code: string | null;
    isOpen: boolean;
    isBuilding?: boolean;
    onClose: () => void;
    onReset?: () => void;
    title?: string;
};

export const InteractiveCanvas: React.FC<InteractiveCanvasProps> = ({
    code,
    isOpen,
    isBuilding = false,
    onClose,
    onReset,
    title = 'Interactive Learning Canvas',
}) => {
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const [isCopied, setIsCopied] = useState(false);
    const [isMaximized, setIsMaximized] = useState(false);
    const [srcDoc, setSrcDoc] = useState('');
    const [canvasError, setCanvasError] = useState<{ msg: string; line?: number } | null>(null);
    const [toastMessage, setToastMessage] = useState<string | null>(null);
    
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
        const handleMessage = (event: MessageEvent) => {
            if (event.data?.source !== 'elora-canvas') return;
            const { type, payload } = event.data;
            console.log('[Elora Canvas Event]:', type, payload);

            if (type === 'CANVAS_ERROR') {
                setCanvasError({ msg: payload?.msg, line: payload?.line });
            } else if (type === 'QUIZ_COMPLETE' || type === 'GAME_SCORE') {
                setToastMessage(`🎉 Quiz Finished! Score: ${payload?.score ?? 0}%`);
                setTimeout(() => setToastMessage(null), 5000);
            }
        };
        window.addEventListener('message', handleMessage);
        return () => window.removeEventListener('message', handleMessage);
    }, []);

    useEffect(() => {
        if (!displayCode) {
            setSrcDoc('');
            return;
        }

        const isComplete = !isBuilding || displayCode.includes('</html>') || displayCode.includes('</body>');
        if (!isComplete) {
            return;
        }

        const html = `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Artifact Simulation</title>
    <script>
        window.Elora = {
            sendEvent: (type, payload) => {
                window.parent.postMessage({ source: 'elora-canvas', type, payload }, '*');
            }
        };
        window.onerror = function(msg, url, line) {
            window.parent.postMessage({ source: 'elora-canvas', type: 'CANVAS_ERROR', payload: { msg, line } }, '*');
            console.warn("Canvas App Notice:", msg);
            return true;
        };
        window.addEventListener('unhandledrejection', function(event) {
            window.parent.postMessage({ source: 'elora-canvas', type: 'CANVAS_ERROR', payload: { msg: event.reason } }, '*');
        });
    </script>
    <script src="https://cdn.tailwindcss.com"></script>
    <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
    <script src="https://unpkg.com/lucide@latest"></script>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
    <style>
        body { font-family: 'Inter', sans-serif; margin: 0; padding: 0; }
    </style>
</head>
<body>
    ${displayCode}
    <script>
        lucide.createIcons();
    </script>
</body>
</html>`;
        setSrcDoc(html);
    }, [displayCode, isBuilding]);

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

    const toggleMaximize = () => setIsMaximized(!isMaximized);

    const containerClasses = isMaximized
        ? 'fixed inset-4 z-[9999] bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/90 shadow-2xl overflow-hidden flex flex-col transition-all duration-300 ease-in-out'
        : 'h-full flex flex-col bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/90 shadow-2xl overflow-hidden transition-all duration-300 ease-in-out';

    return (
        <div className={containerClasses}>
            {/* Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between px-4 py-3 bg-gradient-to-r from-teal-50 to-white border-b border-teal-100 shrink-0 gap-2 sm:gap-0">
                <div className="flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-teal-500" />
                    <h3 className="text-sm font-semibold text-teal-900 tracking-tight">{title}</h3>
                    
                    {canvasError && (
                        <div className="flex items-center gap-2 px-3 py-1 ml-2 bg-amber-50 text-amber-800 text-xs rounded-md border border-amber-200">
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
                        <div className="flex items-center gap-1 ml-4 border-l border-teal-200 pl-4">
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
                <div className="flex items-center gap-2 self-end sm:self-auto">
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
                    <button
                        onClick={onClose}
                        className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                        title="Close Canvas"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>
            </div>

            {/* Iframe content */}
            <div className="flex-1 w-full bg-slate-50 relative min-h-0">
                {(isBuilding && !srcDoc) ? (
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
                        ref={iframeRef}
                        title="Artifact Canvas"
                        srcDoc={srcDoc}
                        sandbox="allow-scripts allow-forms allow-modals allow-popups"
                        className="w-full h-full border-none bg-white relative z-0"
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
