import React, { useState, useRef, useEffect } from 'react';
import { Target } from 'lucide-react';
import { GeneratedQuestion } from '../../services/assignmentGenerator';

interface QuestionBlockProps {
  question: GeneratedQuestion;
  onUpdate: (id: string, newText: string) => void;
}

export const QuestionBlock: React.FC<QuestionBlockProps> = ({ question, onUpdate }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(question.questionText);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = textareaRef.current.scrollHeight + 'px';
      textareaRef.current.focus();
    }
  }, [isEditing]);

  const handleBlur = () => {
    setIsEditing(false);
    if (editValue.trim() !== question.questionText) {
      onUpdate(question.id, editValue);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setEditValue(e.target.value);
    e.target.style.height = 'auto';
    e.target.style.height = e.target.scrollHeight + 'px';
  };

  return (
    <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100 hover:border-indigo-200 hover:shadow-md transition-all duration-200">
      <div 
        className="mb-4"
        onClick={() => !isEditing && setIsEditing(true)}
      >
        {isEditing ? (
          <textarea
            ref={textareaRef}
            className="w-full text-lg font-medium text-gray-800 border-none outline-none resize-none overflow-hidden bg-transparent p-0 m-0 leading-tight"
            value={editValue}
            onChange={handleChange}
            onBlur={handleBlur}
            rows={1}
          />
        ) : (
          <p className="text-lg font-medium text-gray-800 cursor-text min-h-[1.75rem] leading-tight">
            {question.questionText}
          </p>
        )}
      </div>
      
      <div className="flex items-start gap-2 mt-4 pt-4 border-t border-indigo-50">
        <Target className="w-4 h-4 text-indigo-400 flex-shrink-0 mt-0.5" />
        <p className="text-sm text-gray-500 italic">
          {question.rubricCriteria}
        </p>
      </div>
    </div>
  );
};
