// src/pages/SandboxPage.tsx
// Public demo route (/demo) — ephemeral, zero DB writes, ChatGPT-style UX.
import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowUp } from 'lucide-react';
import { askElora } from '../services/askElora';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Message {
    id: string;
    role: 'user' | 'assistant';
    content: string;
}

// ── Prism Node SVG — identical language to PrismGate in Login.tsx ─────────────

const PrismNode: React.FC<{ size?: number }> = ({ size = 52 }) => (
    <svg
        width={size}
        height={size}
        viewBox="0 0 52 52"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
    >
        {/* Outer diamond layer */}
        <rect
            x="26" y="2" width="33" height="33" rx="1"
            transform="rotate(45 26 26)"
            stroke="currentColor" strokeWidth="1" fill="none"
            className="text-neutral-600"
        />
        {/* Mid diamond layer */}
        <rect
            x="26" y="8" width="23" height="23" rx="1"
            transform="rotate(45 26 26)"
            stroke="currentColor" strokeWidth="1" fill="none"
            className="text-neutral-700"
        />
        {/* Inner diamond core */}
        <rect
            x="26" y="14" width="13" height="13" rx="1"
            transform="rotate(45 26 26)"
            stroke="currentColor" strokeWidth="1" fill="none"
            className="text-neutral-600"
        />
    </svg>
);

// ── Thinking indicator ────────────────────────────────────────────────────────

const ThinkingDots: React.FC = () => (
    <div className="flex items-center gap-1 px-4 py-3">
        {[0, 1, 2].map((i) => (
            <motion.span
                key={i}
                className="block w-1.5 h-1.5 rounded-full bg-neutral-500"
                animate={{ opacity: [0.3, 1, 0.3] }}
                transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2, ease: 'linear' }}
            />
        ))}
    </div>
);


// ── Theme Logic ───────────────────────────────────────────────────────────────

const getRoleFromUrl = (): 'teacher' | 'student' | 'parent' => {
    if (typeof window !== 'undefined') {
        const path = window.location.pathname;
        if (path.includes('/teacher')) return 'teacher';
        if (path.includes('/parent')) return 'parent';
        if (path.includes('/student')) return 'student';
    }
    return 'student'; // Default
};

const getThemeClasses = (role: string) => {
    switch (role) {
        case 'teacher':
            return {
                bubbleUser: 'bg-teal-600 text-white rounded-br-sm',
                bubbleAssistant: 'bg-[#FDFCF8] border border-teal-100 text-teal-950 rounded-bl-sm',
                modalBorder: 'border-teal-200',
                modalTextHeader: 'text-teal-950',
                btnOutline: 'border-teal-200 text-teal-700 hover:bg-teal-50',
                btnSolid: 'bg-teal-600 text-white hover:bg-teal-700'
            };
        case 'parent':
            return {
                bubbleUser: 'bg-orange-600 text-white rounded-br-sm',
                bubbleAssistant: 'bg-[#FDFCF8] border border-orange-100 text-orange-950 rounded-bl-sm',
                modalBorder: 'border-orange-200',
                modalTextHeader: 'text-orange-950',
                btnOutline: 'border-orange-200 text-orange-700 hover:bg-orange-50',
                btnSolid: 'bg-orange-600 text-white hover:bg-orange-700'
            };
        case 'student':
        default:
            return {
                bubbleUser: 'bg-purple-600 text-white rounded-br-sm',
                bubbleAssistant: 'bg-[#FDFCF8] border border-purple-100 text-purple-950 rounded-bl-sm',
                modalBorder: 'border-purple-200',
                modalTextHeader: 'text-purple-950',
                btnOutline: 'border-purple-200 text-purple-700 hover:bg-purple-50',
                btnSolid: 'bg-purple-600 text-white hover:bg-purple-700'
            };
    }
};

// ── Message bubble ────────────────────────────────────────────────────────────

const MessageBubble: React.FC<{ msg: Message; theme: any }> = ({ msg, theme }) => {
    const isUser = msg.role === 'user';
    return (
        <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
        >
            <div
                className={`max-w-[72%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    isUser ? theme.bubbleUser : theme.bubbleAssistant
                }`}
            >
                {msg.content}
            </div>
        </motion.div>
    );
};

// ── Main SandboxPage ──────────────────────────────────────────────────────────

export default function SandboxPage() {
    const [hasStarted, setHasStarted] = useState(false);
    const [inputValue, setInputValue] = useState('');
    const [messages, setMessages] = useState<Message[]>([]);
    const [isThinking, setIsThinking] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const activeRole = getRoleFromUrl();
    const theme = getThemeClasses(activeRole);
    const messagesEndRef = useRef<HTMLDivElement>(null);

    // Scroll to bottom on new messages
    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, isThinking]);

    // Focus input after hasStarted transition settles
    useEffect(() => {
        if (hasStarted) {
            const t = setTimeout(() => inputRef.current?.focus(), 350);
            return () => clearTimeout(t);
        }
    }, [hasStarted]);

    const handleSend = async () => {
        const query = inputValue.trim();
        if (!query || isThinking) return;

        if (!hasStarted) setHasStarted(true);

        const userMsg: Message = {
            id: `u-${Date.now()}`,
            role: 'user',
            content: query,
        };

        setMessages((prev) => [...prev, userMsg]);
        setInputValue('');
        setIsThinking(true);

        const systemPromptMsg: any = {
            id: 'system-demo',
            role: 'system',
            content: "You are Elora, an elite AI teaching assistant. You are in a public demo mode. DO NOT hallucinate or output weird data. Keep answers short, highly impressive, and pedagogical. You have no prior context."
        };

        const activeHistory = [systemPromptMsg, ...messages];

        try {
            const response = await askElora({
                message: query,
                role: 'teacher',
                tier: 'pulse',
                useCase: 'teacher_chat',
                isEphemeral: true,
                contextMeta: {
                    isDemo: true,
                    isEphemeral: true,
                    dashboardSource: 'sandbox_demo',
                },
                history: activeHistory,
            });

            setMessages((prev) => [
                ...prev,
                {
                    id: `a-${Date.now()}`,
                    role: 'assistant',
                    content: response,
                    isNew: true,
                },
            ]);
        } catch {
            setMessages((prev) => [
                ...prev,
                {
                    id: `a-${Date.now()}`,
                    role: 'assistant',
                    content: "I'm having a little trouble connecting right now. Give it a moment and try again.",
                    isNew: true,
                },
            ]);
        } finally {
            setIsThinking(false);
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    };

    const userMessageCount = messages.filter((m) => m.role === 'user').length;
    const isDemoLimitReached = userMessageCount >= 3;

    return (
        <main className="relative min-h-screen w-full bg-neutral-950 overflow-hidden flex flex-col">
            {/* ── Top wordmark ─────────────────────────────────────────────── */}
            <header className="absolute top-0 left-0 right-0 z-20 px-6 py-5 flex items-center justify-between border-b border-neutral-900">
                <span className="font-serif text-lg tracking-tight text-neutral-400 select-none">
                    Elora.
                </span>
                <span className="text-[10px] font-mono tracking-widest uppercase text-neutral-600 select-none">
                    Sandbox · No account required
                </span>
            </header>

            {/* ── Prism Node — layout-animated from center → top-left ──────── */}
            <AnimatePresence>
                {!hasStarted && (
                    <motion.div
                        key="prism-center"
                        className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none z-10"
                        initial={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.35, ease: 'linear' }}
                    >
                        {/* Slow idle pulse on the node */}
                        <motion.div
                            animate={{ scale: [0.97, 1.03, 0.97] }}
                            transition={{ duration: 3, ease: 'linear', repeat: Infinity }}
                        >
                            <PrismNode size={52} />
                        </motion.div>

                        <p className="mt-6 text-[10px] text-neutral-600 font-mono tracking-widest uppercase select-none">
                            Elora Prism · Sandbox
                        </p>

                        <p className="mt-3 text-neutral-500 text-sm text-center max-w-xs leading-relaxed">
                            Ask anything. No login, no history, no traces.
                        </p>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ── Top-left node badge (appears after hasStarted) ───────────── */}
            <AnimatePresence>
                {hasStarted && (
                    <motion.div
                        key="prism-corner"
                        className="absolute top-14 left-6 z-10 flex items-center gap-2 pt-4"
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.3, ease: 'linear' }}
                    >
                        <PrismNode size={24} />
                        <span className="text-[10px] font-mono tracking-widest uppercase text-neutral-600 select-none">
                            Elora Prism
                        </span>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ── Message canvas ───────────────────────────────────────────── */}
            <div className="flex-1 overflow-y-auto pt-28 pb-32 px-4 md:px-0">
                <div className="max-w-2xl mx-auto w-full space-y-4">
                    {messages.map((msg) => (
                        <MessageBubble key={msg.id} msg={msg} theme={theme} />
                    ))}

                    {isThinking && (
                        <motion.div
                            className="flex justify-start"
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.2, ease: 'easeOut' }}
                        >
                            <div className="bg-neutral-900 border border-neutral-800 rounded-2xl rounded-bl-sm">
                                <ThinkingDots />
                            </div>
                        </motion.div>
                    )}

                    <div ref={messagesEndRef} />
                </div>
            </div>

            {/* ── Input bar — fixed bottom ─────────────────────────────────── */}
            <div className="absolute bottom-0 left-0 right-0 z-20 px-4 py-6 bg-gradient-to-t from-neutral-950 via-neutral-950/95 to-transparent">
                <div className="max-w-2xl mx-auto relative">
                    {isDemoLimitReached ? (
                        <div className={`bg-white/95 backdrop-blur-md rounded-2xl shadow-xl border ${theme.modalBorder} p-6 text-center flex flex-col items-center animate-in fade-in slide-in-from-bottom-4 duration-500`}>
                            <h3 className={`text-xl font-serif ${theme.modalTextHeader} mb-2`}>✨ You've reached the end of the demo!</h3>
                            <p className="text-sm text-neutral-600 mb-6 max-w-md">
                                Create a free account to unlock Elora's full memory, dynamic grading, and infinite assignments.
                            </p>
                            <div className="flex gap-4">
                                <a href="/login" className={`px-6 py-2 rounded-full border ${theme.btnOutline} transition-colors`}>
                                    Log In
                                </a>
                                <a href="/login?tab=signup" className={`px-6 py-2 rounded-full ${theme.btnSolid} transition-colors`}>
                                    Create Free Account
                                </a>
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="flex items-center gap-2 rounded-2xl border border-neutral-800 bg-neutral-900 px-4 py-3 focus-within:border-neutral-700 transition-colors duration-200">
                                <input
                                    ref={inputRef}
                                    type="text"
                                    value={inputValue}
                                    onChange={(e) => setInputValue(e.target.value)}
                                    onKeyDown={handleKeyDown}
                                    placeholder="What are we mastering today?"
                                    className="flex-1 bg-transparent text-sm text-neutral-200 placeholder-neutral-600 outline-none caret-neutral-400"
                                    autoComplete="off"
                                    spellCheck={false}
                                    aria-label="Ask Elora Prism"
                                />
                                <button
                                    onClick={handleSend}
                                    disabled={!inputValue.trim() || isThinking}
                                    aria-label="Send message"
                                    className="flex items-center justify-center w-7 h-7 rounded-lg bg-neutral-700 text-neutral-300 transition-all hover:bg-neutral-600 disabled:opacity-30 disabled:cursor-not-allowed active:scale-95"
                                >
                                    <ArrowUp size={14} />
                                </button>
                            </div>
                            <p className="mt-2 text-center text-[10px] font-mono tracking-widest uppercase text-neutral-700 select-none">
                                Ephemeral · No writes · No login
                            </p>
                        </>
                    )}
                </div>
            </div>
        </main>
    );
}
