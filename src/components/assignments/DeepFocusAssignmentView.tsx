import React, { useState, useEffect, useRef } from 'react';
import { ChevronRight, ArrowRight, LogOut, Sparkles, Send, Loader2 } from 'lucide-react';
import { askElora } from '../../services/askElora';
import { ThreadContext } from '../Copilot/CopilotShared';
import { useToast } from '../ui/Toast';

export interface DeepFocusAssignmentViewProps {
  gameTitle: string;
  topicLabel: string;
  totalQuestions: number;
  currentQuestionIndex: number;
  score: number;
  maxScore: number;
  livesLeft: number;
  question: {
    text: string;
    choices: string[];
    selectedIndex: number | null;
    correctIndex: number;
    explanation: string;
  };
  status: 'idle' | 'answering' | 'checked' | 'finished';
  onSelectChoice: (choiceIndex: number) => void;
  onCheckAnswer: () => void;
  onNextQuestion: () => void;
  onPrevQuestion?: () => void;
  onQuit: () => void;
  results?: Array<{
    questionText: string;
    studentAnswer: string;
    isCorrect: boolean;
    topicTag: string;
    explanation: string;
  }>;
  onReplayVariant?: () => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

export const DeepFocusAssignmentView: React.FC<DeepFocusAssignmentViewProps> = ({
  gameTitle,
  topicLabel,
  totalQuestions,
  currentQuestionIndex,
  score,
  maxScore,
  livesLeft,
  question,
  status,
  onSelectChoice,
  onCheckAnswer,
  onNextQuestion,
  onPrevQuestion,
  onQuit,
  results,
  onReplayVariant,
}) => {
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: "Hi! I'm your Socratic Copilot. Stuck on this question? Ask me for a hint, or click one of the quick actions below.",
    },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [threadContext, setThreadContext] = useState<ThreadContext & { metadata?: any }>({});
  const chatEndRef = useRef<HTMLDivElement>(null);
  const { showToast } = useToast();
  const [aiFeedback, setAiFeedback] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const submissionId = 'test-id';

  const handleCheckWork = async () => {
      console.log("Button clicked");
      console.log("Current assignmentId:", submissionId);
      setLoading(true);
      try {
          const res = await fetch(`/api/submissions/${submissionId}/ai-check`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
          });
          const data = await res.json();
          
          if (res.status === 429 || res.status === 403 || data.error?.includes('limit')) {
              showToast("Check limit reached (3/3). Please refine and submit.");
          } else if (res.ok) {
              showToast("AI Feedback Received");
              setAiFeedback(data);
          } else {
              showToast(data.error || "Failed to get feedback");
          }
      } catch (err) {
          console.error("AI_CHECK_FAILED:", err);
          showToast("Failed to connect to server");
      } finally {
          setLoading(false);
      }
  };

  useEffect(() => {
    setThreadContext({
      label: "Question " + (currentQuestionIndex + 1),
      className: topicLabel,
      metadata: {
        questionId: currentQuestionIndex,
        questionText: question.text
      }
    });
  }, [currentQuestionIndex, question.text, topicLabel]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, isTyping]);

  const handleSendChatMessage = async (messageText: string) => {
    if (!messageText.trim() || isTyping) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: messageText,
    };
    setChatMessages((prev) => [...prev, userMsg]);
    setChatInput('');
    setIsTyping(true);

    try {
      const socraticPrompt = `
[SYSTEM CONTEXT: You are a Socratic tutor assisting a student who is currently solving a multiple-choice question.
QUESTION: "${question.text}"
OPTIONS: ${question.choices.map((c, i) => `[Option ${i + 1}] ${c}`).join(', ')}

CRITICAL INSTRUCTIONS:
1. STRICTLY FORBIDDEN: You must NEVER reveal the correct answer, correct option, correct option index, or give direct steps that solve the question for the student.
2. ENFORCE SOCRATIC HINTING ONLY: Ask guiding questions, point out conceptual errors, or provide small conceptual hints to nudge the student to find the answer themselves.
3. Be encouraging, concise, and direct. Use micro-spacing.

Student message: "${messageText}"]
      `.trim();

      const responseText = await askElora({
        message: socraticPrompt,
        role: 'student',
        useCase: 'student_chat',
      });

      const assistantMsg: ChatMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: responseText,
      };
      setChatMessages((prev) => [...prev, assistantMsg]);
    } catch (error) {
      console.error('Error getting Socratic hint:', error);
      const errorMsg: ChatMessage = {
        id: `error-${Date.now()}`,
        role: 'assistant',
        content: "Sorry, I had trouble contacting Elora. Please try asking for a hint again.",
      };
      setChatMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleQuickAction = (actionText: string) => {
    handleSendChatMessage(actionText);
  };

  const progressPercent = status === 'finished' ? 100 : (currentQuestionIndex / totalQuestions) * 100;

  if (status === 'finished') {
    const wrongResults = results ? results.filter((r) => !r.isCorrect) : [];
    const accuracy = Math.round((score / maxScore) * 100) || 0;
    const xpEarned = score * 10 + livesLeft * 5;

    return (
      <div className="min-h-screen w-full bg-[#FAF9F6] dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 flex flex-col font-sans relative">
        {/* Top Tracking Progress Bar */}
        <div className="absolute top-0 left-0 w-full h-[2px] bg-zinc-200 dark:bg-zinc-800 z-50">
          <div className="h-full w-full bg-[var(--elora-accent)]" />
        </div>

        <div className="flex-1 flex flex-col md:flex-row min-h-0">
          {/* Left Column (60%): Conceptual Gap Analysis */}
          <div className="w-full md:w-[60%] flex flex-col p-8 md:p-12 overflow-y-auto">
            <div className="max-w-3xl w-full mx-auto space-y-8">
              <div className="border-b border-purple-900/5 dark:border-zinc-800 pb-4">
                <h2 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                  Conceptual Gap Analysis
                </h2>
                <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-2">
                  Review your path and resolve misconceptions.
                </p>
              </div>

              {wrongResults.length > 0 ? (
                <div className="flex flex-col gap-8">
                  {wrongResults.map((wrong, idx) => (
                    <div key={idx} className="flex flex-col gap-4">
                      <div className="bg-[#FDFCF8] dark:bg-zinc-900 border border-purple-900/5 dark:border-zinc-800 rounded-2xl p-6 space-y-4">
                        <div className="inline-flex items-center gap-1.5 px-2 py-1 bg-zinc-100 dark:bg-zinc-800 border border-zinc-250 dark:border-zinc-700 rounded-2xl text-[10px] font-bold text-purple-900 dark:text-zinc-300 uppercase tracking-wider">
                          {wrong.topicTag}
                        </div>
                        <h3 className="text-lg font-semibold leading-relaxed text-zinc-900 dark:text-zinc-100">
                          {wrong.questionText}
                        </h3>

                        <div className="space-y-2">
                          <span className="text-[10px] font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-widest">
                            Your Path
                          </span>
                          <div className="p-3 bg-red-500/5 dark:bg-red-500/10 border border-red-500/20 rounded-2xl text-sm text-red-800 dark:text-red-300">
                            {wrong.studentAnswer}
                          </div>
                        </div>

                        <div className="space-y-2">
                          <span className="text-[10px] font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-widest">
                            Logical Breakdown
                          </span>
                          <div className="p-4 bg-[#FAF9F6] dark:bg-zinc-800/50 border border-purple-900/5 dark:border-zinc-700/50 rounded-2xl text-sm text-purple-900 dark:text-zinc-300 leading-relaxed">
                            {wrong.explanation ||
                              'The answer provided was incorrect based on the core principles of this topic. Review the concept carefully and ensure you understand the step-by-step mechanics. Try again to solidify your understanding.'}
                          </div>
                        </div>
                      </div>
                      {onReplayVariant && (
                        <button
                          onClick={onReplayVariant}
                          className="self-start py-2 px-6 bg-[#FDFCF8] dark:bg-zinc-900 text-purple-900 dark:text-zinc-300 border border-purple-900/5 dark:border-zinc-800 rounded-2xl text-xs font-bold uppercase tracking-wider hover:bg-[#FAF9F6] dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-purple-50 transition-all cursor-pointer shadow-sm"
                        >
                          Replay Alternate Variant
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-green-500/5 dark:bg-green-500/10 border border-green-500/20 rounded-2xl p-6 text-green-800 dark:text-green-300">
                  <h3 className="font-bold mb-2">No Conceptual Gaps</h3>
                  <p className="text-sm">You answered all questions correctly. Excellent work!</p>
                </div>
              )}
            </div>
          </div>

          {/* Right Column (40%): Performance Diagnostics & Recovery */}
          <div className="w-full md:w-[40%] border-t md:border-t-0 md:border-l border-purple-900/5 dark:border-zinc-900 bg-[#FDFCF8] dark:bg-zinc-950 flex flex-col p-8 md:p-12 overflow-y-auto">
            <div className="max-w-md w-full mx-auto space-y-8">
              <h2 className="text-[10px] font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-widest">
                Performance Diagnostics
              </h2>

              <div className="grid grid-cols-2 gap-4">
                <div className="bg-[#FAF9F6] dark:bg-zinc-900/50 rounded-2xl p-4 flex flex-col items-center justify-center border border-purple-900/5 dark:border-zinc-800">
                  <span className="text-[10px] font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-widest mb-1">
                    Score
                  </span>
                  <span className="text-3xl font-extrabold text-zinc-900 dark:text-zinc-100">
                    {accuracy}%
                  </span>
                </div>
                <div className="bg-[#FAF9F6] dark:bg-zinc-900/50 rounded-2xl p-4 flex flex-col items-center justify-center border border-purple-900/5 dark:border-zinc-800">
                  <span className="text-[10px] font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-widest mb-1 flex items-center gap-1">
                    XP Earned
                  </span>
                  <span className="text-3xl font-extrabold text-[var(--elora-accent)]">
                    +{xpEarned}
                  </span>
                </div>
              </div>

              <div className="space-y-3 pt-6 border-t border-purple-900/5 dark:border-zinc-900">
                <button
                  onClick={onQuit}
                  className="w-full py-2 btn-role-filled rounded-2xl text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                >
                  Complete Session <ArrowRight size={14} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-[#FAF9F6] dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 flex flex-col font-sans relative">
      {/* Top Tracking Progress Bar */}
      <div className="absolute top-0 left-0 w-full h-[2px] bg-zinc-200 dark:bg-zinc-800 z-50">
        <div
          className="h-full transition-all duration-300 ease-out"
          style={{
            width: `${progressPercent}%`,
            backgroundColor: 'var(--elora-accent)',
          }}
        />
      </div>

      {/* Main Split Layout */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0">
        {/* Left Pane (70% Width) - Active Question */}
        <div className="w-full md:w-[70%] flex flex-col p-8 md:p-12 min-h-0 justify-between">
          <div className="max-w-3xl w-full mx-auto space-y-8">
            {/* Header info */}
            <div className="flex items-center justify-between border-b border-purple-900/5 dark:border-zinc-900 pb-4">
              <div>
                <span className="text-[10px] font-bold tracking-widest uppercase text-zinc-400 dark:text-zinc-550 block mb-1">
                  {gameTitle}
                </span>
                <span className="text-xs font-semibold px-2 py-1 rounded-2xl bg-zinc-100 dark:bg-zinc-900 text-zinc-650 dark:text-zinc-350 border border-purple-900/5 dark:border-zinc-800">
                  {topicLabel}
                </span>
              </div>
              <div className="text-xs font-bold text-zinc-400 dark:text-zinc-500">
                QUESTION {currentQuestionIndex + 1} OF {totalQuestions}
              </div>
            </div>

            {/* Question Text */}
            <div className="space-y-4">
              <h2 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100 leading-tight">
                {question.text}
              </h2>
            </div>

            <div className="flex justify-end">
                <button 
                    onClick={handleCheckWork}
                    disabled={loading}
                    className="bg-purple-600 border border-purple-800 text-white px-6 py-2 rounded-none font-medium hover:bg-purple-700 transition-none disabled:opacity-50 flex items-center justify-center"
                >
                    {loading ? 'Checking...' : 'Check My Work'}
                </button>
            </div>

            {aiFeedback && (
                <div className="bg-slate-900 border border-slate-700 p-4 text-slate-100 mt-6 rounded-none">
                    <h3 className="font-bold mb-2">Formative AI Feedback</h3>
                    <div className="mb-2"><strong>Score:</strong> {aiFeedback.score}</div>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed">{aiFeedback.ai_feedback}</p>
                    {aiFeedback.actionable_items && (
                        <ul className="list-disc pl-5 mt-2 space-y-1 text-sm">
                            {aiFeedback.actionable_items.map((item: string, i: number) => (
                                <li key={i}>{item}</li>
                            ))}
                        </ul>
                    )}
                </div>
            )}

            {/* Options List */}
            <div className="space-y-3">
              {question.choices.map((choice, idx) => {
                const isSelected = question.selectedIndex === idx;
                const isCorrect = status === 'checked' && idx === question.correctIndex;
                const isWrongSelected = status === 'checked' && isSelected && idx !== question.correctIndex;

                let cardClass = "p-5 rounded-2xl border-2 border-gray-100 bg-white hover:border-violet-200 hover:bg-violet-50/50 transition-all duration-300 ease-out cursor-pointer flex items-center gap-4 text-zinc-800 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-200";
                let indicatorClass = "w-5 h-5 rounded-full border-2 border-gray-300 dark:border-zinc-700 shrink-0 transition-colors flex items-center justify-center";
                let indicatorInner = null;

                if (status === 'checked') {
                  if (isCorrect) {
                    cardClass = "p-5 rounded-2xl border-2 border-green-500/50 bg-green-50/80 dark:bg-green-500/10 text-green-800 dark:text-green-300 flex items-center gap-4 transition-all duration-300 ease-out";
                    indicatorClass = "w-5 h-5 rounded-full bg-green-500 border-2 border-green-500 shrink-0 flex items-center justify-center";
                    indicatorInner = <div className="w-2 h-2 rounded-full bg-white" />;
                  } else if (isWrongSelected) {
                    cardClass = "p-5 rounded-2xl border-2 border-red-500/50 bg-red-50/80 dark:bg-red-500/10 text-red-800 dark:text-red-300 flex items-center gap-4 transition-all duration-300 ease-out";
                    indicatorClass = "w-5 h-5 rounded-full bg-red-500 border-2 border-red-500 shrink-0 flex items-center justify-center";
                    indicatorInner = <div className="w-2 h-2 rounded-full bg-white" />;
                  } else {
                    cardClass = "p-5 rounded-2xl border-2 border-gray-100 bg-white/40 dark:bg-zinc-900/40 opacity-50 text-zinc-400 flex items-center gap-4 transition-all duration-300 ease-out";
                    indicatorClass = "w-5 h-5 rounded-full border-2 border-gray-300 dark:border-zinc-700 shrink-0 flex items-center justify-center opacity-50";
                  }
                } else if (isSelected) {
                  // Active styling
                  cardClass = "p-5 rounded-2xl border-2 border-violet-500 bg-violet-50/80 dark:bg-violet-900/20 shadow-[0_0_15px_rgba(139,92,246,0.1)] text-zinc-800 dark:text-zinc-200 flex items-center gap-4 transition-all duration-300 ease-out cursor-pointer";
                  indicatorClass = "w-5 h-5 rounded-full bg-violet-500 border-2 border-violet-500 shrink-0 flex items-center justify-center";
                  indicatorInner = <div className="w-2 h-2 rounded-full bg-white" />;
                }

                return (
                  <button
                    key={idx}
                    onClick={() => status !== 'checked' && onSelectChoice(idx)}
                    disabled={status === 'checked'}
                    className={`w-full text-left ${cardClass}`}
                  >
                    <div className={indicatorClass}>
                        {indicatorInner}
                    </div>
                    <span className="font-medium text-sm leading-relaxed">{choice}</span>
                  </button>
                );
              })}
            </div>

            {/* Explanation box on checked state */}
            {status === 'checked' && question.explanation && (
              <div className="p-4 bg-zinc-100 dark:bg-zinc-900 border border-purple-900/5 dark:border-zinc-850 rounded-2xl animate-in fade-in slide-in-from-top-1 duration-200">
                <h3 className="text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest mb-1">
                  {question.selectedIndex === question.correctIndex ? 'Correct!' : 'Explanation'}
                </h3>
                <p className="text-sm text-zinc-650 dark:text-zinc-355 leading-relaxed">
                  {question.explanation}
                </p>
              </div>
            )}
          </div>

          {/* Bottom Control Bar */}
          <div className="max-w-3xl w-full mx-auto flex items-center justify-between border-t border-purple-900/5 dark:border-zinc-900 pt-6 mt-8">
            <button
              onClick={onQuit}
              className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-400 hover:text-zinc-650 dark:text-zinc-500 dark:hover:text-zinc-300 transition-colors cursor-pointer"
            >
              <LogOut size={14} />
              Quit Session
            </button>

            <div className="flex items-center gap-3">
              {onPrevQuestion && (
                <button
                  onClick={onPrevQuestion}
                  disabled={currentQuestionIndex === 0}
                  className="px-6 py-2 rounded-2xl border border-purple-900/5 dark:border-zinc-800 bg-[#FDFCF8] dark:bg-zinc-900 text-purple-900 dark:text-zinc-350 hover:bg-[#FAF9F6] dark:hover:bg-zinc-850 text-xs font-bold uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  Previous
                </button>
              )}

                <button
                  onClick={status === 'checked' ? onNextQuestion : onCheckAnswer}
                  disabled={status !== 'checked' && question.selectedIndex === null}
                  className="btn-role-filled flex items-center gap-2 px-6 py-2 rounded-2xl text-xs font-bold uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  {status === 'checked' ? (
                    <>
                      Next Question <ArrowRight size={14} />
                    </>
                  ) : (
                    'Check Answer'
                  )}
                </button>
            </div>
          </div>
        </div>

        {/* Right Pane (30% Width) - Socratic Copilot Sidekick */}
        <div className="w-full md:w-[30%] border-t md:border-t-0 md:border-l border-purple-900/5 dark:border-zinc-900 bg-[#FDFCF8] dark:bg-zinc-950 flex flex-col h-[400px] md:h-auto min-h-0">
          {/* Header */}
          <div className="p-4 border-b border-zinc-100 dark:border-zinc-900 flex items-center gap-2 shrink-0 bg-zinc-50/50 dark:bg-zinc-950/20">
            <Sparkles size={16} className="text-[var(--elora-accent)]" />
            <h3 className="text-xs font-bold text-zinc-800 dark:text-zinc-200 uppercase tracking-widest">
              Copilot Sidekick
            </h3>
          </div>

          {/* Messages List */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 min-h-0 text-sm">
            {chatMessages.map((msg) => {
              const isAssistant = msg.role === 'assistant';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col max-w-[85%] ${isAssistant ? 'self-start' : 'self-end ml-auto'}`}
                >
                  <span className="text-[10px] font-bold text-zinc-400 dark:text-zinc-550 uppercase tracking-wider mb-1">
                    {isAssistant ? 'Elora' : 'You'}
                  </span>
                  <div
                    className={`p-4 rounded-2xl text-xs leading-relaxed ${
                      isAssistant
                        ? 'bg-zinc-100 dark:bg-zinc-900 text-zinc-750 dark:text-zinc-300 border border-purple-900/5/50 dark:border-zinc-850'
                        : 'bg-[var(--elora-accent)] text-purple-50 shadow-sm'
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              );
            })}

            {isTyping && (
              <div className="flex flex-col max-w-[85%] self-start">
                <span className="text-[10px] font-bold text-zinc-400 dark:text-zinc-550 uppercase tracking-wider mb-1">
                  Elora
                </span>
                <div className="p-4 rounded-2xl text-xs leading-relaxed bg-zinc-100 dark:bg-zinc-900 text-zinc-500 border border-purple-900/5/50 dark:border-zinc-850 flex items-center gap-2">
                  <Loader2 size={12} className="animate-spin text-[var(--elora-accent)]" />
                  Thinking...
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Quick Action Hints */}
          {!isTyping && status !== 'checked' && (
            <div className="p-4 bg-zinc-50/50 dark:bg-zinc-950/20 border-t border-zinc-100 dark:border-zinc-900 shrink-0">
              <div className="flex flex-wrap gap-1.5">
                <button
                  onClick={() => handleQuickAction('Give me a hint for this question')}
                  className="px-3 py-1 text-[11px] font-bold uppercase tracking-wider rounded-2xl border border-purple-900/5 dark:border-zinc-800 bg-[#FDFCF8] dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:border-[var(--elora-accent)] hover:text-[var(--elora-accent)] transition-colors cursor-pointer"
                >
                  Request Hint
                </button>
                <button
                  onClick={() => handleQuickAction('Explain the core concept here')}
                  className="px-3 py-1 text-[11px] font-bold uppercase tracking-wider rounded-2xl border border-purple-900/5 dark:border-zinc-800 bg-[#FDFCF8] dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:border-[var(--elora-accent)] hover:text-[var(--elora-accent)] transition-colors cursor-pointer"
                >
                  Explain Concept
                </button>
              </div>
            </div>
          )}

          {/* Input Box */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendChatMessage(chatInput);
            }}
            className="p-4 border-t border-purple-900/5 dark:border-zinc-900 bg-[#FAF9F6] dark:bg-zinc-950 shrink-0 flex gap-2"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ask for Socratic guidance..."
              disabled={isTyping}
              className="flex-1 px-3 py-2 bg-[#FDFCF8] dark:bg-zinc-900 border border-purple-900/5 dark:border-zinc-800 rounded-2xl text-xs text-zinc-900 dark:text-purple-50 placeholder:text-zinc-450 focus:outline-none focus:border-[var(--elora-accent)] transition-colors disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={isTyping || !chatInput.trim()}
              className="p-2 rounded-2xl bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-900 dark:hover:bg-zinc-850 border border-zinc-250 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              <Send size={14} />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
