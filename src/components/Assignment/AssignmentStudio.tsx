import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { QuestionBlock } from './QuestionBlock';
import { generateAssignmentQuestions, GeneratedQuestion } from '../../services/assignmentGenerator';
import { AssignmentCopilot } from './AssignmentCopilot';

export const AssignmentStudio: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [questions, setQuestions] = useState<GeneratedQuestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);

  useEffect(() => {
    if (location.state?.intent) {
      const intent = location.state.intent;
      // Clear state to prevent re-triggering on refresh
      window.history.replaceState({}, '');

      const autoGenerate = async () => {
        setLoading(true);
        try {
          const generated = await generateAssignmentQuestions(intent);
          setQuestions(generated);
        } catch (error) {
          console.error('Failed to auto-generate questions:', error);
        } finally {
          setLoading(false);
        }
      };
      
      autoGenerate();
    }
  }, [location.state]);
  
  const handleGenerate = async () => {
    setLoading(true);
    try {
      const generated = await generateAssignmentQuestions('Advanced Algebra Concepts');
      setQuestions(generated);
    } catch (error) {
      console.error('Failed to generate questions:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleUpdate = (id: string, newText: string) => {
    setQuestions(prev => 
      prev.map(q => q.id === id ? { ...q, questionText: newText } : q)
    );
  };

  const handlePublish = async () => {
    setIsPublishing(true);
    setTimeout(() => {
      console.log('[ELORA_STATE_COMMIT] Assignment Published', questions);
      navigate('/teacher');
    }, 800);
  };

  return (
    <div className="flex h-screen bg-white">
      {/* Central Canvas */}
      <div className="flex-1 overflow-y-auto p-12">
        <div className="max-w-4xl mx-auto flex flex-col">
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-3xl font-semibold text-gray-900">Assignment Studio</h1>
            <p className="text-gray-500 mt-1">Design and refine your lesson materials.</p>
          </div>
          
          <div className="flex items-center gap-4">
            <button
              onClick={handleGenerate}
              disabled={loading}
              className="px-4 py-2 bg-white border border-gray-200 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50"
            >
              Generate Questions
            </button>
            <button
              onClick={handlePublish}
              disabled={loading || questions.length === 0 || isPublishing}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50 shadow-sm"
            >
              {isPublishing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Publishing...
                </>
              ) : (
                'Publish to Class'
              )}
            </button>
          </div>
        </div>

        <div className="flex-1">
          {loading ? (
            <div className="flex flex-col items-center justify-center h-64 text-gray-400">
              <Loader2 className="w-8 h-8 animate-spin mb-4 text-indigo-500" />
              <p>Crafting high-fidelity questions...</p>
            </div>
          ) : questions.length > 0 ? (
            <div className="space-y-6 pb-20">
              {questions.map(q => (
                <QuestionBlock 
                  key={q.id} 
                  question={q} 
                  onUpdate={handleUpdate} 
                />
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center h-64 border-2 border-dashed border-gray-200 rounded-xl bg-white/50">
              <p className="text-gray-500">Your canvas is empty.</p>
              <button
                onClick={handleGenerate}
                className="mt-4 text-indigo-600 font-medium hover:text-indigo-700 transition-colors"
              >
                Start Generating &rarr;
              </button>
            </div>
          )}
        </div>
      </div>
      </div>

      {/* Copilot Sidebar */}
      <AssignmentCopilot 
        questions={questions}
        onUpdateQuestion={handleUpdate}
        isGenerating={loading}
        setIsGenerating={setLoading}
      />
    </div>
  );
};
