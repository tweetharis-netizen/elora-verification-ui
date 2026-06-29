import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';

interface IntentModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const IntentModal: React.FC<IntentModalProps> = ({ isOpen, onClose }) => {
  const [intent, setIntent] = useState('');
  const navigate = useNavigate();

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (intent.trim()) {
      onClose();
      navigate('/assignments/studio', { state: { intent: intent.trim() } });
    }
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-md bg-slate-900/10 transition-opacity"
      onClick={onClose}
    >
      <div 
        className="bg-white rounded-2xl shadow-xl border border-slate-200/60 p-8 w-full max-w-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
          <h2 className="text-xl font-medium text-gray-800 tracking-tight">What's the goal for this assignment?</h2>
          
          <input
            type="text"
            className="w-full text-lg border-none outline-none focus:ring-2 focus:ring-indigo-100 rounded-lg py-3 px-4 bg-gray-50/50 placeholder-gray-400"
            placeholder="e.g., Sec 3 Math - Kinematics Word Problems"
            value={intent}
            onChange={(e) => setIntent(e.target.value)}
            autoFocus
          />
          
          <div className="flex justify-end gap-3 mt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-gray-500 hover:bg-gray-100 rounded-lg transition-colors font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!intent.trim()}
              className="px-5 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50 font-medium shadow-sm"
            >
              Start Building ✨
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
