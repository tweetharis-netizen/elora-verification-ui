import React, { useRef, useState, useEffect } from 'react';
import { Copy, RotateCcw, Maximize2, X, Sparkles, Check, Minimize2 } from 'lucide-react';

export type InteractiveCanvasProps = {
    code: string | null;
    isOpen: boolean;
    onClose: () => void;
    onReset?: () => void;
    title?: string;
};

export const InteractiveCanvas: React.FC<InteractiveCanvasProps> = ({
    code,
    isOpen,
    onClose,
    onReset,
    title = 'Interactive Learning Canvas',
}) => {
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const [isCopied, setIsCopied] = useState(false);
    const [isMaximized, setIsMaximized] = useState(false);
    const [srcDoc, setSrcDoc] = useState('');

    useEffect(() => {
        if (!code) {
            setSrcDoc('');
            return;
        }

        const html = `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Artifact Simulation</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
    <script src="https://unpkg.com/lucide@latest"></script>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
    <style>
        body { font-family: 'Inter', sans-serif; margin: 0; padding: 0; }
    </style>
</head>
<body>
    ${code}
    <script>
        lucide.createIcons();
    </script>
</body>
</html>`;
        setSrcDoc(html);
    }, [code]);

    if (!isOpen) return null;

    const handleCopy = () => {
        if (code) {
            navigator.clipboard.writeText(code);
            setIsCopied(true);
            setTimeout(() => setIsCopied(false), 2000);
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
            <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-teal-50 to-white border-b border-teal-100 shrink-0">
                <div className="flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-teal-500" />
                    <h3 className="text-sm font-semibold text-teal-900 tracking-tight">{title}</h3>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        onClick={handleCopy}
                        className="p-1.5 text-slate-500 hover:text-teal-600 hover:bg-teal-50 rounded-lg transition-colors"
                        title="Copy Code"
                    >
                        {isCopied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                    </button>
                    <button
                        onClick={handleReset}
                        className="p-1.5 text-slate-500 hover:text-teal-600 hover:bg-teal-50 rounded-lg transition-colors"
                        title="Reset Simulation"
                    >
                        <RotateCcw className="w-4 h-4" />
                    </button>
                    <button
                        onClick={toggleMaximize}
                        className="p-1.5 text-slate-500 hover:text-teal-600 hover:bg-teal-50 rounded-lg transition-colors"
                        title={isMaximized ? "Restore Size" : "Maximize / Pop-out"}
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
                {!srcDoc ? (
                    <div className="absolute inset-0 flex items-center justify-center text-slate-400">
                        <p className="text-sm">Waiting for content...</p>
                    </div>
                ) : (
                    <iframe
                        ref={iframeRef}
                        title="Artifact Canvas"
                        srcDoc={srcDoc}
                        sandbox="allow-scripts allow-modals allow-forms allow-same-origin"
                        className="w-full h-full border-none bg-white"
                    />
                )}
            </div>
        </div>
    );
};
