import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Mic, MicOff, Send, Loader2, Sparkles, AlertTriangle, CheckCircle2, BookOpen } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { API_BASE } from '../../services/dataService';
import { getAuthHeaders } from '../../services/dataService';

// ── SpeechRecognition browser API types ───────────────────────────────────────

interface SpeechRecognitionEvent {
    results: SpeechRecognitionResultList;
    resultIndex: number;
}

interface SpeechRecognitionErrorEvent {
    error: string;
    message: string;
}

type SpeechRecognitionInstance = {
    continuous: boolean;
    interimResults: boolean;
    lang: string;
    start: () => void;
    stop: () => void;
    abort: () => void;
    onresult: ((event: SpeechRecognitionEvent) => void) | null;
    onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
    onend: (() => void) | null;
};

function getSpeechRecognition(): (new () => SpeechRecognitionInstance) | null {
    const w = window as any;
    return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

// ── Types ─────────────────────────────────────────────────────────────────────

interface FeynmanResult {
    feedback: string;
    gapsFound: string[];
    createdCardsCount: number;
}

// ── Component ─────────────────────────────────────────────────────────────────

export const FeynmanVoiceCoach: React.FC = () => {
    const [concept, setConcept] = useState('');
    const [transcript, setTranscript] = useState('');
    const [interimTranscript, setInterimTranscript] = useState('');
    const [isRecording, setIsRecording] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [result, setResult] = useState<FeynmanResult | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [speechSupported, setSpeechSupported] = useState(false);

    const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    // Check for SpeechRecognition support on mount
    useEffect(() => {
        setSpeechSupported(!!getSpeechRecognition());
    }, []);

    // ── Voice Recording ───────────────────────────────────────────────────────

    const startRecording = useCallback(() => {
        const SpeechRecognitionCtor = getSpeechRecognition();
        if (!SpeechRecognitionCtor) return;

        setError(null);
        setResult(null);

        const recognition = new SpeechRecognitionCtor();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = 'en-US';

        recognition.onresult = (event: SpeechRecognitionEvent) => {
            let final = '';
            let interim = '';
            for (let i = 0; i < event.results.length; i++) {
                const result = event.results[i];
                if (result.isFinal) {
                    final += result[0].transcript + ' ';
                } else {
                    interim += result[0].transcript;
                }
            }
            if (final) {
                setTranscript(prev => (prev + final).trim());
            }
            setInterimTranscript(interim);
        };

        recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
            console.error('[FeynmanVoiceCoach] Speech recognition error:', event.error);
            if (event.error !== 'aborted') {
                setError(`Speech recognition error: ${event.error}`);
            }
            setIsRecording(false);
        };

        recognition.onend = () => {
            setIsRecording(false);
            setInterimTranscript('');
        };

        recognitionRef.current = recognition;
        recognition.start();
        setIsRecording(true);
    }, []);

    const stopRecording = useCallback(() => {
        if (recognitionRef.current) {
            recognitionRef.current.stop();
            recognitionRef.current = null;
        }
        setIsRecording(false);
        setInterimTranscript('');
    }, []);

    // ── Submit ────────────────────────────────────────────────────────────────

    const handleSubmit = async () => {
        const finalTranscript = transcript.trim();
        if (finalTranscript.length < 20) {
            setError('Please provide a longer explanation (at least 20 characters).');
            return;
        }
        if (concept.trim().length < 2) {
            setError('Please enter the concept you are explaining.');
            return;
        }

        setIsSubmitting(true);
        setError(null);
        setResult(null);

        try {
            let authHeaders: Record<string, string> = {};
            try {
                authHeaders = getAuthHeaders();
            } catch {
                // Graceful fallback
            }

            const response = await fetch(`${API_BASE}/feynman/evaluate`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...authHeaders,
                },
                body: JSON.stringify({
                    transcript: finalTranscript,
                    concept: concept.trim(),
                }),
            });

            if (!response.ok) {
                const errData = await response.json().catch(() => ({}));
                throw new Error((errData as any)?.error || `Server error (${response.status})`);
            }

            const data: FeynmanResult = await response.json();
            setResult(data);
        } catch (err: any) {
            setError(err.message || 'Failed to evaluate your explanation. Please try again.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleReset = () => {
        setTranscript('');
        setInterimTranscript('');
        setConcept('');
        setResult(null);
        setError(null);
    };

    // ── Render ────────────────────────────────────────────────────────────────

    const displayTranscript = transcript + (interimTranscript ? ` ${interimTranscript}` : '');
    const canSubmit = transcript.trim().length >= 20 && concept.trim().length >= 2 && !isSubmitting;

    return (
        <div className="w-full max-w-2xl mx-auto">
            {/* Header */}
            <div className="flex items-center gap-3 mb-6">
                <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20">
                    <Sparkles className="w-5 h-5 text-indigo-400" />
                </div>
                <div>
                    <h3 className="text-lg font-semibold text-white">Feynman Voice Coach</h3>
                    <p className="text-sm text-white/50">Explain a concept in your own words to test your understanding</p>
                </div>
            </div>

            {/* Concept Input */}
            <div className="mb-4">
                <label htmlFor="feynman-concept" className="block text-sm font-medium text-white/70 mb-1.5">
                    What concept are you explaining?
                </label>
                <input
                    id="feynman-concept"
                    type="text"
                    value={concept}
                    onChange={e => setConcept(e.target.value)}
                    placeholder="e.g. Photosynthesis, Quadratic Formula, Newton's Third Law…"
                    disabled={isSubmitting}
                    className="w-full px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500/40 transition-all disabled:opacity-50"
                />
            </div>

            {/* Recording Widget */}
            <div className="relative rounded-2xl bg-[#0F172A] border border-white/10 p-6 mb-4 overflow-hidden">
                {/* Pulse animation background when recording */}
                <AnimatePresence>
                    {isRecording && (
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="absolute inset-0 pointer-events-none"
                        >
                            <motion.div
                                animate={{ scale: [1, 1.3, 1], opacity: [0.15, 0.05, 0.15] }}
                                transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
                                className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-32 h-32 rounded-full bg-indigo-500"
                            />
                            <motion.div
                                animate={{ scale: [1, 1.6, 1], opacity: [0.1, 0.02, 0.1] }}
                                transition={{ duration: 2.5, repeat: Infinity, ease: 'easeInOut', delay: 0.3 }}
                                className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-48 h-48 rounded-full bg-indigo-400"
                            />
                        </motion.div>
                    )}
                </AnimatePresence>

                <div className="relative z-10">
                    {/* Voice Controls (only if browser supports SpeechRecognition) */}
                    {speechSupported && (
                        <div className="flex items-center justify-center mb-4">
                            <button
                                onClick={isRecording ? stopRecording : startRecording}
                                disabled={isSubmitting}
                                className={`
                                    relative p-4 rounded-full transition-all duration-300 
                                    ${isRecording
                                        ? 'bg-red-500/20 border-2 border-red-400/60 text-red-400 hover:bg-red-500/30'
                                        : 'bg-indigo-500/20 border-2 border-indigo-400/40 text-indigo-400 hover:bg-indigo-500/30 hover:border-indigo-400/60'
                                    }
                                    disabled:opacity-50 disabled:cursor-not-allowed
                                `}
                            >
                                {isRecording ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
                            </button>
                            <span className="ml-3 text-sm text-white/50">
                                {isRecording ? 'Listening… tap to stop' : 'Tap to start speaking'}
                            </span>
                        </div>
                    )}

                    {/* Transcript / Fallback Textarea */}
                    {speechSupported ? (
                        <div
                            className="min-h-[120px] max-h-[240px] overflow-y-auto px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-sm text-white/80 cursor-text"
                            onClick={() => textareaRef.current?.focus()}
                        >
                            {displayTranscript ? (
                                <span>
                                    {transcript}
                                    {interimTranscript && (
                                        <span className="text-white/40 italic"> {interimTranscript}</span>
                                    )}
                                </span>
                            ) : (
                                <span className="text-white/30">
                                    Your spoken explanation will appear here… or type below.
                                </span>
                            )}
                        </div>
                    ) : null}

                    {/* Always show textarea: as fallback for non-speech browsers, or supplemental edit */}
                    <textarea
                        ref={textareaRef}
                        value={transcript}
                        onChange={e => setTranscript(e.target.value)}
                        placeholder={
                            speechSupported
                                ? 'Edit or type your explanation here…'
                                : 'Type your explanation of the concept here…'
                        }
                        disabled={isSubmitting || isRecording}
                        rows={speechSupported ? 2 : 5}
                        className={`
                            w-full mt-3 px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white text-sm
                            placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-indigo-500/40
                            focus:border-indigo-500/40 transition-all resize-none disabled:opacity-50
                        `}
                    />
                </div>
            </div>

            {/* Error */}
            <AnimatePresence>
                {error && (
                    <motion.div
                        initial={{ opacity: 0, y: -8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        className="flex items-start gap-2 mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-300 text-sm"
                    >
                        <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                        <span>{error}</span>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Submit / Reset Buttons */}
            <div className="flex gap-3 mb-6">
                <button
                    onClick={handleSubmit}
                    disabled={!canSubmit}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-sm transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                    {isSubmitting ? (
                        <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Evaluating…
                        </>
                    ) : (
                        <>
                            <Send className="w-4 h-4" />
                            Evaluate My Explanation
                        </>
                    )}
                </button>
                {(transcript || concept || result) && !isSubmitting && (
                    <button
                        onClick={handleReset}
                        className="px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white/60 hover:text-white hover:bg-white/10 text-sm transition-all"
                    >
                        Start Over
                    </button>
                )}
            </div>

            {/* Results */}
            <AnimatePresence>
                {result && (
                    <motion.div
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 12 }}
                        transition={{ duration: 0.3 }}
                        className="space-y-4"
                    >
                        {/* Feedback */}
                        <div className="rounded-2xl bg-[#0F172A] border border-white/10 p-5">
                            <div className="flex items-center gap-2 mb-3">
                                <Sparkles className="w-4 h-4 text-indigo-400" />
                                <span className="text-sm font-semibold text-indigo-300">Elora's Feedback</span>
                            </div>
                            <p className="text-sm text-white/80 leading-relaxed">{result.feedback}</p>
                        </div>

                        {/* Gaps Found */}
                        {result.gapsFound.length > 0 && (
                            <div className="rounded-2xl bg-[#0F172A] border border-white/10 p-5">
                                <div className="flex items-center gap-2 mb-3">
                                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                                    <span className="text-sm font-semibold text-amber-300">Areas to Review</span>
                                </div>
                                <ul className="space-y-2">
                                    {result.gapsFound.map((gap, i) => (
                                        <li key={i} className="flex items-start gap-2 text-sm text-white/70">
                                            <span className="text-amber-400/60 mt-0.5">•</span>
                                            <span>{gap}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        {/* Flashcards Created */}
                        {result.createdCardsCount > 0 && (
                            <div className="rounded-2xl bg-[#0F172A] border border-emerald-500/20 p-5">
                                <div className="flex items-center gap-2 mb-2">
                                    <BookOpen className="w-4 h-4 text-emerald-400" />
                                    <span className="text-sm font-semibold text-emerald-300">Flashcards Created</span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                                    <p className="text-sm text-white/70">
                                        {result.createdCardsCount} new flashcard{result.createdCardsCount !== 1 ? 's' : ''} added
                                        to your review deck targeting the gaps found.
                                    </p>
                                </div>
                            </div>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default FeynmanVoiceCoach;
