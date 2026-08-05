import React, { useState } from 'react';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/cjs/styles/prism';
import { Check, Copy } from 'lucide-react';

interface CodeBlockProps {
    language: string;
    children: string;
}

/**
 * Isolated CodeBlock component with its own isCopied state and a
 * floating "Copy" button that reverts to a checkmark after 2 seconds.
 * Extracted so that each code block independently manages clipboard state
 * without causing unnecessary re-renders of sibling blocks.
 */
const CodeBlock: React.FC<CodeBlockProps> = ({ language, children }) => {
    const [isCopied, setIsCopied] = useState(false);

    const handleCopy = () => {
        navigator.clipboard.writeText(children).then(() => {
            setIsCopied(true);
            setTimeout(() => setIsCopied(false), 2000);
        }).catch(() => {
            // Clipboard API unavailable – silently ignore
        });
    };

    return (
        <div className="relative group my-4">
            <button
                onClick={handleCopy}
                aria-label={isCopied ? 'Copied!' : 'Copy code'}
                title={isCopied ? 'Copied!' : 'Copy code'}
                className={`
                    absolute top-2.5 right-2.5 z-10
                    flex items-center gap-1.5
                    px-2.5 py-1.5 rounded-lg text-[11px] font-semibold
                    border transition-all duration-200
                    opacity-0 group-hover:opacity-100 focus:opacity-100
                    ${isCopied
                        ? 'bg-teal-500 border-teal-400 text-white shadow-sm'
                        : 'bg-slate-700/80 border-slate-600 text-slate-300 hover:bg-slate-600 hover:text-white backdrop-blur-sm'
                    }
                `}
            >
                {isCopied ? (
                    <>
                        <Check size={11} strokeWidth={3} />
                        <span>Copied</span>
                    </>
                ) : (
                    <>
                        <Copy size={11} />
                        <span>Copy</span>
                    </>
                )}
            </button>

            <SyntaxHighlighter
                style={vscDarkPlus}
                language={language}
                PreTag="div"
                customStyle={{
                    borderRadius: '0.75rem',
                    margin: 0,
                    fontSize: '0.875em',
                    paddingTop: '2.5rem', // room for the button
                }}
            >
                {children}
            </SyntaxHighlighter>
        </div>
    );
};

export default CodeBlock;
