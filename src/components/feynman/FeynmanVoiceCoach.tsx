import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Mic, Square, Play, Pause, RotateCcw, Send, Sparkles, CheckCircle, AlertCircle, BookOpen, X } from 'lucide-react';
import { useNativeAudioRecorder } from '../../hooks/useNativeAudioRecorder';
import { useDemoMode } from '../../hooks/useDemoMode';
import { API_BASE, getAuthHeaders } from '../../services/dataService';

const DEFAULT_FEYNMAN_OBJECTIVE =
  'Teach this concept out loud in simple, intuitive terms. Imagine your audience is intelligent but has zero prior domain knowledge. Avoid memorized terminology without explaining what it means.';

export interface FeynmanVoiceCoachProps {
  initialConcept?: string;
  initialObjective?: string;
  onEvaluationComplete?: (result: any) => void;
  onClose?: () => void;
  variant?: 'default' | 'editorial';
  className?: string;
}

export interface FeynmanEvaluationResult {
  feedback: string;
  gaps: string[];
  flashcards: Array<{ front: string; back: string }>;
}

export const FeynmanVoiceCoach: React.FC<FeynmanVoiceCoachProps> = ({
  initialConcept = 'Photosynthesis & Cellular Respiration',
  initialObjective = DEFAULT_FEYNMAN_OBJECTIVE,
  onEvaluationComplete,
  onClose,
  variant = 'default',
  className = '',
}) => {
  const isEditorial = variant === 'editorial';
  const isDemo = useDemoMode();
  const [concept, setConcept] = useState(initialConcept);
  const [transcript, setTranscript] = useState('');
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [evaluation, setEvaluation] = useState<FeynmanEvaluationResult | null>(null);
  const [previewNotice, setPreviewNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const audioInstanceRef = useRef<HTMLAudioElement | null>(null);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    setConcept(initialConcept);
  }, [initialConcept]);

  const {
    isRecording,
    audioBlob,
    audioUrl,
    volumeLevel,
    error: recorderError,
    startRecording,
    stopRecording,
    resetRecording,
  } = useNativeAudioRecorder();

  // Initialize SpeechRecognition for live transcription alongside MediaRecorder
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const SpeechRecognitionCtor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognitionCtor) {
      const recognition = new SpeechRecognitionCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onresult = (event: any) => {
        let finalStr = '';
        for (let i = 0; i < event.results.length; i++) {
          const res = event.results[i];
          if (res.isFinal) {
            finalStr += res[0].transcript + ' ';
          }
        }
        if (finalStr) {
          setTranscript((prev) => (prev ? `${prev.trim()} ${finalStr.trim()}` : finalStr.trim()));
        }
      };

      recognition.onerror = (e: any) => {
        if (e.error !== 'no-speech' && e.error !== 'aborted') {
          console.warn('[FeynmanVoiceCoach] SpeechRecognition warning:', e.error);
        }
      };

      recognitionRef.current = recognition;
    }
  }, []);

  const handleStartRecording = async () => {
    setError(null);
    setEvaluation(null);
    setPreviewNotice(false);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.start();
      } catch (err) {
        // Ignored if already started
      }
    }
    await startRecording();
  };

  const handleStopRecording = () => {
    stopRecording();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (err) {
        // Ignored
      }
    }
  };

  const handleTogglePlayAudio = () => {
    if (!audioUrl) return;

    if (isPlayingAudio && audioInstanceRef.current) {
      audioInstanceRef.current.pause();
      setIsPlayingAudio(false);
      return;
    }

    const audio = new Audio(audioUrl);
    audioInstanceRef.current = audio;

    audio.onended = () => setIsPlayingAudio(false);
    audio.onerror = () => {
      setIsPlayingAudio(false);
      setError('Failed to play recorded audio track.');
    };

    audio.play().then(() => {
      setIsPlayingAudio(true);
    }).catch((err) => {
      console.error('[FeynmanVoiceCoach] Audio playback error:', err);
      setIsPlayingAudio(false);
      setError('Audio playback was blocked or failed.');
    });
  };

  const handleSubmitEvaluation = async () => {
    const finalTranscript = transcript.trim();
    if (!audioBlob && finalTranscript.length < 20) {
      setError('Please record audio or type an explanation of at least 20 characters before submitting.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setPreviewNotice(false);

    if (isDemo) {
      setPreviewNotice(true);
      setIsSubmitting(false);
      return;
    }

    try {
      let headers: Record<string, string> = { 'Content-Type': 'application/json' };
      try {
        headers = { ...headers, ...getAuthHeaders() };
      } catch (e) {
        // Unauthenticated fallback handled by 401 below
      }

      let audioBase64: string | undefined;
      let audioMimeType: string | undefined;
      
      if (audioBlob) {
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        await new Promise((resolve, reject) => {
          reader.onloadend = resolve;
          reader.onerror = reject;
        });
        const dataUrl = reader.result as string;
        const [meta, base64] = dataUrl.split(',');
        audioBase64 = base64;
        audioMimeType = meta.split(':')[1].split(';')[0];
      }

      const res = await fetch(`${API_BASE}/feynman/evaluate`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          concept: concept.trim(),
          transcript: finalTranscript,
          audioData: audioBase64,
          audioMimeType: audioMimeType,
        }),
      });

      if (res.status === 401) {
        setPreviewNotice(true);
        return;
      }

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || `Evaluation endpoint returned status ${res.status}`);
      }

      const data: FeynmanEvaluationResult = await res.json();
      setEvaluation(data);
      if (onEvaluationComplete) {
        onEvaluationComplete(data);
      }
    } catch (err: any) {
      console.error('[FeynmanVoiceCoach] Evaluation error:', err);
      setError(err?.message || 'Could not evaluate your explanation right now. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore stop errors on unmount
        }
      }
      if (audioInstanceRef.current) {
        audioInstanceRef.current.pause();
      }
    };
  }, []);

  const handleClose = useCallback(() => {
    if (isRecording) {
      stopRecording();
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
    }
    if (audioInstanceRef.current) {
      audioInstanceRef.current.pause();
      setIsPlayingAudio(false);
    }
    onClose?.();
  }, [isRecording, stopRecording, onClose]);

  const handleResetAll = () => {
    resetRecording();
    setTranscript('');
    setEvaluation(null);
    setPreviewNotice(false);
    setError(null);
    setIsPlayingAudio(false);
    if (audioInstanceRef.current) {
      audioInstanceRef.current.pause();
    }
  };

  if (isEditorial) {
    return (
      <div className={`w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden bg-[#FDFBF5] text-[#28193D] border border-[#28193D]/20 rounded-xl font-sans ${className}`}>
        {/* Editorial Header */}
        <div className="shrink-0 flex items-start justify-between gap-4 px-5 pt-5 pb-4 sm:px-7 sm:pt-7 sm:pb-5 border-b border-[#28193D]/15">
          <div className="space-y-1 min-w-0">
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#28193D]">
              Feynman Voice Coach
            </h2>
            <p className="text-sm text-[#46315C]">
              Explain the concept out loud in your own words to spot conceptual gaps.
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close voice coach"
              className="p-1.5 rounded-lg text-[#46315C] hover:text-[#28193D] hover:bg-[#28193D]/[0.05] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007d7b]"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 sm:px-7 sm:py-5 space-y-5">
          {/* Topic & Objective Prompt */}
          <div className="space-y-4">
          <div>
            <label htmlFor="feynman-topic-input" className="block text-xs font-medium text-[#46315C] mb-1.5">
              Topic
            </label>
            <input
              id="feynman-topic-input"
              type="text"
              value={concept}
              onChange={(e) => setConcept(e.target.value)}
              placeholder="e.g. Sec 3 Physics: Speed, Velocity & Acceleration"
              className="w-full bg-white border border-[#28193D]/15 focus:border-[#28193D]/45 rounded-lg px-3.5 py-2.5 text-sm text-[#28193D] placeholder:text-[#46315C]/50 outline-none transition-colors"
            />
          </div>

          <div className="border border-[#28193D]/15 bg-[#28193D]/[0.02] rounded-lg p-4">
            <h4 className="text-xs font-semibold text-[#28193D] mb-1">
              Objective
            </h4>
            <p className="text-sm text-[#46315C] leading-relaxed">
              {initialObjective}
            </p>
          </div>
        </div>

        {/* Recording Surface & Audio Waveform */}
        <div className="border border-[#28193D]/15 bg-white rounded-lg p-5 mb-5 flex flex-col items-center justify-center space-y-4">
          <div className="flex items-center justify-center gap-1.5 h-12 w-full max-w-md px-4">
            {Array.from({ length: 16 }).map((_, i) => {
              const barHeight = isRecording
                ? Math.max(12, Math.min(100, (volumeLevel * (0.4 + Math.sin(i * 0.7) * 0.6 + (i % 3 === 0 ? 0.3 : 0.1)))))
                : 10;
              return (
                <div
                  key={i}
                  style={{ height: `${barHeight}%` }}
                  className={`w-2 rounded-full transition-all duration-75 ${
                    isRecording ? 'bg-[#007d7b]' : 'bg-[#28193D]/15'
                  }`}
                />
              );
            })}
          </div>

          <div className="text-xs font-medium text-[#46315C]">
            {isRecording
              ? `Recording live (${volumeLevel}% level)`
              : audioUrl
                ? 'Audio captured and ready to review'
                : 'Ready to record your spoken explanation'}
          </div>

          <div className="flex items-center gap-3 flex-wrap justify-center">
            {!isRecording ? (
              <button
                type="button"
                onClick={handleStartRecording}
                className="flex items-center gap-2 px-5 py-2.5 bg-[#28193D] text-[#FDFBF5] font-medium text-sm rounded-lg hover:bg-[#46315C] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007d7b]"
              >
                <Mic className="w-4 h-4" />
                <span>Start recording</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStopRecording}
                className="flex items-center gap-2 px-5 py-2.5 bg-red-600 text-white font-medium text-sm rounded-lg hover:bg-red-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
              >
                <Square className="w-4 h-4" />
                <span>Stop recording</span>
              </button>
            )}

            {audioUrl && !isRecording && (
              <button
                type="button"
                onClick={handleTogglePlayAudio}
                className="flex items-center gap-2 px-4 py-2.5 bg-[#FDFBF5] border border-[#28193D]/20 hover:border-[#28193D]/40 text-[#28193D] font-medium text-sm rounded-lg transition-colors"
              >
                {isPlayingAudio ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{isPlayingAudio ? 'Pause playback' : 'Play audio'}</span>
              </button>
            )}

            {(audioUrl || transcript) && !isRecording && (
              <button
                type="button"
                onClick={handleResetAll}
                className="p-2.5 bg-[#FDFBF5] border border-[#28193D]/15 hover:border-[#28193D]/35 text-[#46315C] hover:text-[#28193D] rounded-lg transition-colors"
                title="Reset recording"
                aria-label="Reset recording"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Transcript Input / Live Display */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="feynman-transcript-input" className="text-xs font-medium text-[#46315C]">
              Spoken transcript or typed explanation
            </label>
            <span className="text-xs text-[#46315C]/70">
              {transcript.trim().length} / 20 min chars
            </span>
          </div>
          <textarea
            id="feynman-transcript-input"
            rows={4}
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="Your spoken words appear here automatically, or you can type your explanation directly..."
            className="w-full bg-white border border-[#28193D]/15 focus:border-[#28193D]/45 rounded-lg p-3.5 text-sm text-[#28193D] placeholder:text-[#46315C]/50 outline-none transition-colors resize-none"
          />
          <p className="mt-1.5 text-xs text-[#46315C]/75">
            Minimum 20 characters required when submitting without a recording.
          </p>
        </div>

        {(error || recorderError) && (
          <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2.5 text-red-700 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error || recorderError}</span>
          </div>
        )}

        {previewNotice && (
          <div className="border border-[#007d7b]/25 bg-[#007d7b]/[0.06] rounded-lg p-4 space-y-2 text-xs text-[#28193D]">
            <p className="font-semibold text-[#007d7b]">
              Preview mode — live AI grading requires a free account
            </p>
            <p className="text-[#46315C] leading-relaxed">
              {audioUrl
                ? 'You can play back your recording above to review your explanation.'
                : 'Your explanation is ready locally.'}{' '}
              Create a free account to unlock live AI audio grading, gap analysis, and saved flashcards.
            </p>
            <Link
              to="/signup"
              className="inline-flex items-center font-medium text-[#007d7b] hover:text-[#28193D] underline underline-offset-4"
            >
              Create free account at /signup →
            </Link>
          </div>
        )}

        {/* Evaluation Results Card */}
        {evaluation && (
          <div className="border border-[#28193D]/15 bg-white rounded-lg p-5 space-y-4">
            <div>
              <h4 className="text-xs font-semibold text-[#007d7b] mb-1.5">
                Feedback
              </h4>
              <p className="text-sm text-[#28193D] leading-relaxed">
                {evaluation.feedback}
              </p>
            </div>

            {evaluation.gaps && evaluation.gaps.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-[#28193D] mb-2">
                  Points to clarify
                </h4>
                <ul className="space-y-1.5">
                  {evaluation.gaps.map((gap, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-xs text-[#46315C] border border-[#28193D]/12 bg-[#FDFBF5] px-3 py-2 rounded-lg">
                      <span className="text-[#007d7b] font-semibold">•</span>
                      <span>{gap}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
        </div>

        {/* Submit & Close Actions */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 sm:gap-3 border-t border-[#28193D]/15 px-4 py-3.5 sm:px-7 sm:py-5 bg-[#FDFBF5]">
          {onClose ? (
            <button
              type="button"
              onClick={handleClose}
              className="px-3 py-2 sm:px-4 sm:py-2.5 text-xs sm:text-sm font-medium text-[#46315C] hover:text-[#28193D] transition-colors rounded-lg shrink-0 whitespace-nowrap"
            >
              Back to workspace
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={handleSubmitEvaluation}
            disabled={isSubmitting || isRecording || (!audioBlob && !transcript.trim())}
            className="flex items-center gap-1.5 sm:gap-2 px-3.5 py-2 sm:px-5 sm:py-2.5 bg-[#007d7b] text-[#FDFBF5] disabled:bg-[#28193D]/10 disabled:text-[#46315C]/50 font-medium text-xs sm:text-sm rounded-lg hover:bg-[#006967] transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0 whitespace-nowrap"
          >
            {isSubmitting ? (
              <>
                <div className="w-4 h-4 border-2 border-[#FDFBF5] border-t-transparent rounded-full animate-spin" />
                <span>Checking explanation...</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>Check my explanation</span>
              </>
            )}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`w-full max-w-3xl max-h-[90dvh] flex flex-col overflow-hidden bg-black text-white border border-zinc-800 rounded-2xl font-sans shadow-2xl ${className}`}>
      {/* Architectural Header */}
      <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between px-6 pt-6 pb-5 sm:px-8 sm:pt-8 sm:pb-6 border-b border-zinc-800 gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono tracking-widest text-zinc-400 uppercase mb-1">
            <Sparkles className="w-3.5 h-3.5 text-white" />
            <span>Native Feynman Voice Engine</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Feynman Technique Coach
          </h2>
        </div>
        <div className="flex items-center gap-3 self-start sm:self-auto">
          <div className="px-3 py-1 bg-zinc-900 border border-zinc-700 rounded-full text-xs font-mono text-zinc-300">
            ZERO-DEPENDENCY AUDIO
          </div>
          {onClose && (
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close voice coach"
              className="p-2 bg-zinc-900 border border-zinc-800 hover:border-zinc-600 text-zinc-400 hover:text-white rounded-xl transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5 sm:px-8 sm:py-6 space-y-6">
      {/* Topic & Objective Prompt */}
      <div className="space-y-4">
        <div>
          <label className="block text-xs font-mono tracking-wider text-zinc-400 uppercase mb-1.5">
            Target Concept / Topic
          </label>
          <input
            type="text"
            value={concept}
            onChange={(e) => setConcept(e.target.value)}
            placeholder="e.g. Quantum Physics, Photosynthesis, Derivatives..."
            className="w-full bg-zinc-900 border border-zinc-800 focus:border-white rounded-xl px-4 py-2.5 text-sm text-white placeholder-zinc-500 outline-none transition-colors"
          />
        </div>

        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-4">
          <h4 className="text-xs font-mono tracking-wider text-zinc-300 uppercase mb-1 flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-zinc-400" />
            Objective Prompt
          </h4>
          <p className="text-xs text-zinc-400 leading-relaxed">
            {initialObjective}
          </p>
        </div>
      </div>

      {/* Recording Surface & Audio Waveform */}
      <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-6 flex flex-col items-center justify-center space-y-6">
        {/* Live Audio Waveform Bars (16 Bars) */}
        <div className="flex items-center justify-center gap-1.5 h-16 w-full max-w-md px-4">
          {Array.from({ length: 16 }).map((_, i) => {
            const barHeight = isRecording
              ? Math.max(12, Math.min(100, (volumeLevel * (0.4 + Math.sin(i * 0.7) * 0.6 + (i % 3 === 0 ? 0.3 : 0.1)))))
              : 8;
            return (
              <div
                key={i}
                style={{ height: `${barHeight}%` }}
                className={`w-2 sm:w-2.5 rounded-full transition-all duration-75 ${
                  isRecording ? 'bg-white shadow-[0_0_8px_rgba(255,255,255,0.6)]' : 'bg-zinc-800'
                }`}
              />
            );
          })}
        </div>

        {/* Live Status Indicator */}
        <div className="text-center">
          {isRecording ? (
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-900 border border-zinc-700 text-xs font-mono text-white animate-pulse">
              <span className="w-2 h-2 rounded-full bg-red-500" />
              <span>RECORDING LIVE ({volumeLevel}% VOL)</span>
            </div>
          ) : audioUrl ? (
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-900 border border-zinc-800 text-xs font-mono text-zinc-300">
              <CheckCircle className="w-3.5 h-3.5 text-white" />
              <span>AUDIO CAPTURED READY</span>
            </div>
          ) : (
            <span className="text-xs font-mono text-zinc-500">READY TO RECORD VERBAL EXPLANATION</span>
          )}
        </div>

        {/* Recording & Playback Controls */}
        <div className="flex items-center gap-4 flex-wrap justify-center">
          {!isRecording ? (
            <button
              onClick={handleStartRecording}
              className="flex items-center gap-2 px-6 py-3 bg-white text-black font-semibold text-sm rounded-xl hover:bg-zinc-200 transition-colors shadow-lg active:scale-95"
            >
              <Mic className="w-4 h-4" />
              <span>Start Recording</span>
            </button>
          ) : (
            <button
              onClick={handleStopRecording}
              className="flex items-center gap-2 px-6 py-3 bg-red-600 text-white font-semibold text-sm rounded-xl hover:bg-red-700 transition-colors shadow-lg active:scale-95"
            >
              <Square className="w-4 h-4" />
              <span>Stop Recording</span>
            </button>
          )}

          {audioUrl && !isRecording && (
            <button
              onClick={handleTogglePlayAudio}
              className="flex items-center gap-2 px-5 py-3 bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-white font-medium text-sm rounded-xl transition-colors active:scale-95"
            >
              {isPlayingAudio ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span>{isPlayingAudio ? 'Pause Playback' : 'Play Audio'}</span>
            </button>
          )}

          {(audioUrl || transcript) && !isRecording && (
            <button
              onClick={handleResetAll}
              className="p-3 bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-400 hover:text-white rounded-xl transition-colors"
              title="Reset Recording"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Transcript Input / Live Display */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-mono tracking-wider text-zinc-400 uppercase">
            Spoken Transcript / Explanation
          </label>
          <span className="text-[10px] font-mono text-zinc-500">
            {transcript.trim().length} / 20 MIN CHARS
          </span>
        </div>
        <textarea
          rows={4}
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          placeholder="Your verbal explanation will automatically transcribe here as you speak, or you can type directly..."
          className="w-full bg-zinc-900 border border-zinc-800 focus:border-white rounded-xl p-4 text-sm text-white placeholder-zinc-500 outline-none transition-colors resize-none"
        />
        <p className="mt-1.5 text-[11px] text-zinc-500">
          Minimum 20 characters required when submitting without a recording.
        </p>
      </div>

      {/* Display Errors if any */}
      {(error || recorderError) && (
        <div className="p-4 bg-zinc-900 border border-red-900/50 rounded-xl flex items-start gap-3 text-red-400 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error || recorderError}</span>
        </div>
      )}

      {previewNotice && (
        <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-4 space-y-2 text-xs text-zinc-200">
          <p className="font-semibold text-white">
            Preview mode — live AI grading requires a free account
          </p>
          <p className="text-zinc-400 leading-relaxed">
            {audioUrl
              ? 'You can play back your recording above to review your explanation.'
              : 'Your explanation is ready locally.'}{' '}
            Create a free account to unlock live AI audio grading, gap analysis, and saved flashcards.
          </p>
          <Link
            to="/signup"
            className="inline-flex items-center font-medium text-teal-400 hover:text-white underline underline-offset-4"
          >
            Create free account at /signup →
          </Link>
        </div>
      )}

      {/* Evaluation Results Card */}
      {evaluation && (
        <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-6 space-y-6">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono tracking-widest text-zinc-400 uppercase mb-2">
              <CheckCircle className="w-4 h-4 text-white" />
              <span>Feynman Evaluation Report</span>
            </div>
            <p className="text-sm text-zinc-200 leading-relaxed bg-zinc-900/80 border border-zinc-800 p-4 rounded-xl">
              {evaluation.feedback}
            </p>
          </div>

          {evaluation.gaps && evaluation.gaps.length > 0 && (
            <div>
              <h4 className="text-xs font-mono tracking-wider text-zinc-400 uppercase mb-2">
                Identified Conceptual Blind Spots
              </h4>
              <ul className="space-y-2">
                {evaluation.gaps.map((gap, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-xs text-zinc-300 bg-zinc-900 border border-zinc-800/80 px-3 py-2 rounded-lg">
                    <span className="text-zinc-500 font-mono">•</span>
                    <span>{gap}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {evaluation.flashcards && evaluation.flashcards.length > 0 && (
            <div>
              <h4 className="text-xs font-mono tracking-wider text-zinc-400 uppercase mb-2">
                Recommended Remediation Flashcards
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {evaluation.flashcards.map((fc, idx) => (
                  <div key={idx} className="bg-zinc-900 border border-zinc-800 p-3.5 rounded-xl space-y-1.5">
                    <div className="text-xs font-semibold text-white">Q: {fc.front}</div>
                    <div className="text-xs text-zinc-400">A: {fc.back}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      </div>

      {/* Submit Action Trigger */}
      <div className="shrink-0 flex justify-end border-t border-zinc-800 px-6 py-4 sm:px-8 sm:py-5 bg-black">
        <button
          onClick={handleSubmitEvaluation}
          disabled={isSubmitting || isRecording || (!audioBlob && !transcript.trim())}
          className="flex items-center gap-2 px-6 py-3 bg-white text-black disabled:bg-zinc-800 disabled:text-zinc-500 font-semibold text-sm rounded-xl hover:bg-zinc-200 transition-colors shadow-lg active:scale-95 cursor-pointer disabled:cursor-not-allowed shrink-0"
        >
          {isSubmitting ? (
            <>
              <div className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
              <span>Evaluating Mastery...</span>
            </>
          ) : (
            <>
              <Send className="w-4 h-4" />
              <span>Submit Evaluation</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};

export default FeynmanVoiceCoach;
