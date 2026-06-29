import React from 'react';
import { Zap, Dices } from 'lucide-react';
import { GeneratedQuestion } from '../../services/assignmentGenerator';

interface AssignmentCopilotProps {
  questions: GeneratedQuestion[];
  onUpdateQuestion: (id: string, newText: string) => void;
  isGenerating: boolean;
  setIsGenerating: (isGenerating: boolean) => void;
}

export const AssignmentCopilot: React.FC<AssignmentCopilotProps> = ({ 
  questions, 
  onUpdateQuestion, 
  isGenerating, 
  setIsGenerating 
}) => {

  const handleMacro = async (questionId: string, actionType: 'SCAFFOLD' | 'MCQ') => {
    setIsGenerating(true);
    
    // Simulate AI network request
    setTimeout(() => {
      const question = questions.find(q => q.id === questionId);
      if (!question) {
        setIsGenerating(false);
        return;
      }

      let newText = question.questionText;
      if (actionType === 'MCQ') {
        newText += '\n\nA) ...\nB) ...\nC) ...\nD) ...';
      } else if (actionType === 'SCAFFOLD') {
        newText = 'Step 1: ...\nStep 2: ...\n' + newText;
      }

      onUpdateQuestion(questionId, newText);
      setIsGenerating(false);
    }, 1500);
  };

  return (
    <div className="w-80 border-l border-gray-200 bg-gray-50/50 p-6 flex flex-col h-full overflow-y-auto">
      <div className="mb-6 border-b border-gray-100 pb-4">
        <h2 className="text-lg font-semibold text-gray-800">Elora Copilot</h2>
        <p className="text-sm text-gray-600 mt-1 leading-relaxed">
          I'm monitoring your {questions.length} question{questions.length !== 1 ? 's' : ''}. Let's refine them.
        </p>
      </div>

      <div className="flex-1 space-y-4">
        {questions.length === 0 ? (
          <p className="text-sm text-gray-400 italic">Generate questions on the canvas to see actions here.</p>
        ) : (
          questions.map((q, idx) => (
            <div key={q.id} className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 transition-all">
              <p className="text-xs font-semibold text-gray-500 mb-2 uppercase tracking-wider">Question {idx + 1}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => handleMacro(q.id, 'SCAFFOLD')}
                  disabled={isGenerating}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full bg-white border border-gray-200 text-gray-700 hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-200 transition-colors disabled:opacity-50"
                >
                  <Zap className="w-3.5 h-3.5" /> Scaffold
                </button>
                <button
                  onClick={() => handleMacro(q.id, 'MCQ')}
                  disabled={isGenerating}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full bg-white border border-gray-200 text-gray-700 hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-200 transition-colors disabled:opacity-50"
                >
                  <Dices className="w-3.5 h-3.5" /> Make MCQ
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
