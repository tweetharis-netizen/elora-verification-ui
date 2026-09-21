import React, { useState } from 'react';
import { Check, Loader2, Send } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { getAuthHeaders } from '../../services/dataService';

export interface AssignToClassProposal {
  type: 'ASSIGN_TO_CLASS_PROPOSAL';
  assignmentId: string;
  classId: string;
  assignmentTitle: string;
  className: string;
}

interface Props {
  proposal: AssignToClassProposal;
  themeColor?: string;
}

export const AssignToClassConfirmationCard: React.FC<Props> = ({ proposal, themeColor = '#14b8a6' }) => {
  const { currentUser } = useAuth();
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');

  const handleConfirm = async () => {
    if (!currentUser) return;
    setStatus('loading');
    setErrorMessage('');

    try {
      const response = await fetch(`/api/assignments/${encodeURIComponent(proposal.assignmentId)}/assign-to-class`, {
        method: 'POST',
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ classId: proposal.classId })
      });

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || 'Failed to assign and publish');
      }

      setStatus('success');
    } catch (err: any) {
      console.error('AssignToClass error:', err);
      setStatus('error');
      setErrorMessage(err.message || 'An error occurred.');
    }
  };

  return (
    <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden bg-white dark:bg-[var(--elora-surface-main)] shadow-sm max-w-sm">
      <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
        <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Confirm Assignment</h4>
      </div>
      <div className="p-4 space-y-3">
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          Would you like to assign <strong>{proposal.assignmentTitle}</strong> to <strong>{proposal.className}</strong>?
        </p>

        {status === 'error' && (
          <div className="text-xs text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">
            {errorMessage}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            onClick={handleConfirm}
            disabled={status === 'loading' || status === 'success'}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-white text-sm font-medium transition-all shadow-sm disabled:opacity-50"
            style={{ backgroundColor: status === 'success' ? '#10b981' : themeColor }}
          >
            {status === 'loading' && <Loader2 size={16} className="animate-spin" />}
            {status === 'success' && <Check size={16} />}
            {status === 'idle' && <Send size={16} />}
            
            {status === 'idle' ? 'Confirm Assignment' : status === 'loading' ? 'Assigning...' : 'Assigned!'}
          </button>
        </div>
      </div>
    </div>
  );
};
