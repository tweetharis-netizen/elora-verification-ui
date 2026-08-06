import React from 'react';
import { Sparkles, AlertTriangle, ArrowRight } from 'lucide-react';

interface WrongQuestionItem {
  id: string;
  questionText: string;
  studentAnswer: string;
  correctAnswer: string;
  explanation?: string;
}

interface ErrorRemediationModalProps {
  isOpen: boolean;
  wrongItems: WrongQuestionItem[];
  onClose: () => void;
  onAddToFsrs: (item: WrongQuestionItem) => void;
}

export const ErrorRemediationModal: React.FC<ErrorRemediationModalProps> = ({
  isOpen,
  wrongItems,
  onClose,
  onAddToFsrs,
}) => {
  if (!isOpen || wrongItems.length === 0) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4 animate-fadeIn">
      <div className="w-full max-w-2xl bg-[#0F172A] border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="px-6 py-5 border-b border-white/10 flex items-center justify-between bg-gradient-to-r from-indigo-500/10 via-purple-500/10 to-transparent">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white tracking-tight">Active Concept Repair</h2>
              <p className="text-xs text-slate-400">Transform your assignment mistakes into spaced repetition mastery.</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white transition-colors text-sm px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10"
          >
            Close & Review
          </button>
        </div>

        {/* Content Stream */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 custom-scrollbar">
          {wrongItems.map((item, idx) => (
            <div
              key={item.id || idx}
              className="p-5 rounded-xl bg-white/[0.03] border border-white/10 hover:border-indigo-500/30 transition-all space-y-3"
            >
              <div className="flex items-start justify-between gap-4">
                <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" /> Question {idx + 1} Pitfall
                </span>
              </div>

              <p className="text-sm font-medium text-slate-200">{item.questionText}</p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 text-xs">
                <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-300">
                  <span className="font-semibold block mb-1 text-red-400">Your Answer:</span>
                  {item.studentAnswer}
                </div>
                <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300">
                  <span className="font-semibold block mb-1 text-emerald-400">Correct Concept:</span>
                  {item.correctAnswer}
                </div>
              </div>

              {item.explanation && (
                <p className="text-xs text-slate-400 italic bg-white/5 p-3 rounded-lg border border-white/5">
                  <strong className="text-indigo-400 not-italic">Tutor Breakdown:</strong> {item.explanation}
                </p>
              )}

              <div className="pt-2 flex justify-end">
                <button
                  onClick={() => onAddToFsrs(item)}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium flex items-center gap-2 shadow-lg shadow-indigo-500/20 transition-all"
                >
                  Add to FSRS Review Queue <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
