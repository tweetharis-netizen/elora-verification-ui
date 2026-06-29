import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { QuestionBlock } from './QuestionBlock';
import { generateAssignmentQuestions, GeneratedQuestion } from '../../services/assignmentGenerator';

export const AssignmentStudio: React.FC = () => {
  const navigate = useNavigate();
  const [questions, setQuestions] = useState<GeneratedQuestion[]>([]);
  const [loading, setLoading] = useState(false);
  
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

  const handlePublish = () => {
    console.log('Publishing assignment:', questions);
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-gray-50 p-8 flex gap-8">
      {/* Central Canvas */}
      <div className="flex-1 max-w-4xl mx-auto flex flex-col">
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
              disabled={loading || questions.length === 0}
              className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50 shadow-sm"
            >
              Publish to Class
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

      {/* Copilot Sidebar Placeholder */}
      <div className="w-96 hidden lg:block bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden flex-shrink-0">
        <div className="p-6 border-b border-gray-100">
          <h2 className="text-lg font-medium text-gray-800">Elora Copilot</h2>
          <p className="text-sm text-gray-500">Your collaborative AI partner</p>
        </div>
        <div className="p-6 flex items-center justify-center h-[calc(100%-80px)] text-gray-400 text-sm">
          Copilot integration reserved for next phase.
        </div>
      </div>
    </div>
  );
};
