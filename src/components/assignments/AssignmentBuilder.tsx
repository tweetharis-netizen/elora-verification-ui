import React, { useState, useEffect } from 'react';
import { useAssignmentContext } from '../../contexts/AssignmentContext';
import { saveAssignmentDraft } from '../../services/dataService';
import { Save, Check, Loader2 } from 'lucide-react';

interface AssignmentDraftData {
    title: string;
    learningOutcome: string;
    questions: string[];
}

export const AssignmentBuilder: React.FC<{ initialData: AssignmentDraftData }> = ({ initialData }) => {
    const { setDraftData, selectedClassId } = useAssignmentContext();
    const [title, setTitle] = useState(initialData.title || '');
    const [learningOutcome, setLearningOutcome] = useState(initialData.learningOutcome || '');
    const [questions, setQuestions] = useState<string[]>(initialData.questions || []);
    const [isSaving, setIsSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [toastMessage, setToastMessage] = useState<string | null>(null);
    
    const showToast = (msg: string) => {
        setToastMessage(msg);
        setTimeout(() => setToastMessage(null), 3000);
    };

    // Update global draft data whenever local state changes
    useEffect(() => {
        setDraftData({ title, learningOutcome, questions });
    }, [title, learningOutcome, questions, setDraftData]);

    const handleQuestionChange = (index: number, val: string) => {
        const newQ = [...questions];
        newQ[index] = val;
        setQuestions(newQ);
    };

    const handleSaveDraft = async () => {
        setIsSaving(true);
        try {
            await saveAssignmentDraft({ title, learningOutcome, questions, classId: selectedClassId });
            setSaved(true);
            setTimeout(() => setSaved(false), 3000);
        } catch (e) {
            console.error('Failed to save draft:', e);
            showToast('Failed to save draft.');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm my-4">
            <div className="bg-slate-50 px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                <h3 className="font-semibold text-slate-800 text-sm">Assignment Draft</h3>
                <button 
                    onClick={handleSaveDraft} 
                    disabled={isSaving || saved}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-medium transition-colors disabled:opacity-50"
                >
                    {isSaving ? <Loader2 size={14} className="animate-spin" /> : saved ? <Check size={14} /> : <Save size={14} />}
                    {saved ? 'Saved' : 'Save Draft'}
                </button>
            </div>
            
            <div className="p-4 space-y-4">
                <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1 uppercase tracking-wider">Title</label>
                    <input 
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-all"
                        value={title} 
                        onChange={e => setTitle(e.target.value)} 
                        placeholder="Assignment Title"
                    />
                </div>
                
                <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-1 uppercase tracking-wider">Learning Outcome</label>
                    <textarea 
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-all min-h-[60px]"
                        value={learningOutcome} 
                        onChange={e => setLearningOutcome(e.target.value)} 
                        placeholder="What should students learn?"
                    />
                </div>

                <div>
                    <label className="block text-xs font-semibold text-slate-500 mb-2 uppercase tracking-wider">Questions</label>
                    <div className="space-y-3">
                        {questions.map((q, idx) => (
                            <div key={idx} className="flex gap-2">
                                <span className="text-slate-400 font-mono text-xs pt-2 w-4 shrink-0">{idx + 1}.</span>
                                <textarea 
                                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 transition-all min-h-[40px]"
                                    value={q} 
                                    onChange={e => handleQuestionChange(idx, e.target.value)} 
                                />
                            </div>
                        ))}
                    </div>
                </div>
            </div>
            
            {toastMessage && (
                <div className="fixed bottom-4 right-4 bg-slate-900 border border-slate-700 text-slate-100 px-4 py-3 rounded-md shadow-lg font-medium text-sm z-50">
                    {toastMessage}
                </div>
            )}
        </div>
    );
};
