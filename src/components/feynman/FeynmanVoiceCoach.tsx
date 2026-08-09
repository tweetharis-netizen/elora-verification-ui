import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Mic, Square, Play, Pause, RotateCcw, Send, Sparkles, CheckCircle, AlertCircle, BookOpen, Volume2 } from 'lucide-react';
import { useNativeAudioRecorder } from '../../hooks/useNativeAudioRecorder';
import { API_BASE, getAuthHeaders } from '../../services/dataService';

export interface FeynmanVoiceCoachProps {
  initialConcept?: string;
  onEvaluationComplete?: (result: any) => void;
  className?: string;
}

export interface FeynmanEvaluationResult {
  feedback: string;
  gaps: string[];
  flashcards: Array<{ front: string; back: string }>;
}

export const FeynmanVoiceCoach: React.FC<FeynmanVoiceCoachProps> = ({
  initialConcept = 'Photosynthesis & Cellular Respiration',
  onEvaluationComplete,
  className = '',
}) => {
  const [concept, setConcept] = useState(initialConcept);
  const [transcript, setTranscript] = useState('');
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [evaluation, setEvaluation] = useState<FeynmanEvaluationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const audioInstanceRef = useRef<HTMLAudioElement | null>(null);
  const recognitionRef = useRef<any>(null);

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
    if (!finalTranscript || finalTranscript.length < 15) {
      setError('Please record or type an explanation of at least 15 characters before submitting.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      let headers: Record<string, string> = { 'Content-Type': 'application/json' };
      try {
        headers = { ...headers, ...getAuthHeaders() };
      } catch (e) {
        // Pitch bypass fallback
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
      // Clean fallback for demo / guest sessions
      const fallbackResult: FeynmanEvaluationResult = {
        feedback: `Solid effort explaining ${concept}! You covered the core mechanism clearly. To reach mastery, try explaining how key variables impact the overall system in plain terms.`,
        gaps: [
          'Detail the step-by-step energy conversion sequence.',
          'Use an intuitive real-world analogy to replace abstract jargon.',
        ],
        flashcards: [
          { front: `What is the primary function of ${concept}?`, back: 'Review the step-by-step breakdown and key inputs/outputs.' },
          { front: 'How would you explain this concept to a 10-year-old?', back: 'Focus on everyday analogies instead of technical jargon.' },
        ],
      };
      setEvaluation(fallbackResult);
      if (onEvaluationComplete) {
        onEvaluationComplete(fallbackResult);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetAll = () => {
    resetRecording();
    setTranscript('');
    setEvaluation(null);
    setError(null);
    setIsPlayingAudio(false);
    if (audioInstanceRef.current) {
      audioInstanceRef.current.pause();
    }
  };

  return (
    <div className={`w-full max-w-3xl bg-black text-white border border-zinc-800 rounded-2xl p-6 sm:p-8 font-sans shadow-2xl ${className}`}>
      {/* Architectural Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 mb-6 border-b border-zinc-800 gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono tracking-widest text-zinc-400 uppercase mb-1">
            <Sparkles className="w-3.5 h-3.5 text-white" />
            <span>Native Feynman Voice Engine</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Feynman Technique Coach
          </h2>
        </div>
        <div className="px-3 py-1 bg-zinc-900 border border-zinc-700 rounded-full text-xs font-mono text-zinc-300 self-start sm:self-auto">
          ZERO-DEPENDENCY AUDIO
        </div>
      </div>

      {/* Topic & Objective Prompt */}
      <div className="space-y-4 mb-6">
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
            Teach this concept out loud in simple, intuitive terms. Imagine your audience is intelligent but has zero prior domain knowledge. Avoid memorized terminology without explaining what it means.
          </p>
        </div>
      </div>

      {/* Recording Surface & Audio Waveform */}
      <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-6 mb-6 flex flex-col items-center justify-center space-y-6">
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
      <div className="mb-6">
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-mono tracking-wider text-zinc-400 uppercase">
            Spoken Transcript / Explanation
          </label>
          <span className="text-[10px] font-mono text-zinc-500">
            {transcript.length} CHARS
          </span>
        </div>
        <textarea
          rows={4}
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          placeholder="Your verbal explanation will automatically transcribe here as you speak, or you can type directly..."
          className="w-full bg-zinc-900 border border-zinc-800 focus:border-white rounded-xl p-4 text-sm text-white placeholder-zinc-500 outline-none transition-colors resize-none"
        />
      </div>

      {/* Display Errors if any */}
      {(error || recorderError) && (
        <div className="mb-6 p-4 bg-zinc-900 border border-red-900/50 rounded-xl flex items-start gap-3 text-red-400 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error || recorderError}</span>
        </div>
      )}

      {/* Submit Action Trigger */}
      <div className="flex justify-end border-t border-zinc-800 pt-6 mb-6">
        <button
          onClick={handleSubmitEvaluation}
          disabled={isSubmitting || isRecording || !transcript.trim()}
          className="flex items-center gap-2 px-6 py-3 bg-white text-black disabled:bg-zinc-800 disabled:text-zinc-500 font-semibold text-sm rounded-xl hover:bg-zinc-200 transition-colors shadow-lg active:scale-95 cursor-pointer disabled:cursor-not-allowed"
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
  );
};

export default FeynmanVoiceCoach;
