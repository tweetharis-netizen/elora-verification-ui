import React, { useEffect, useState } from 'react';
import { generateAssignmentQuestions } from '../../services/assignmentGenerator';
import { createAssignment } from '../../services/dataService';
import { Loader2, CheckCircle2, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';

export interface AssignmentGenerationMetadata {
    action: 'GENERATE_ASSIGNMENT';
    topic: string;
    level: string;
    subject: string;
}

export const AssignmentGenerationCard: React.FC<{
    metadata: AssignmentGenerationMetadata;
    themeColor?: string;
}> = ({ metadata, themeColor = '#14b8a6' }) => {
    const [status, setStatus] = useState<'generating' | 'saving' | 'complete' | 'error'>('generating');
    const [assignmentId, setAssignmentId] = useState<string | null>(null);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const navigate = useNavigate();

    useEffect(() => {
        let isMounted = true;

        const runGeneration = async () => {
            try {
                // Step 1: Generate questions
                const context = `Level: ${metadata.level}, Subject: ${metadata.subject}`;
                const questions = await generateAssignmentQuestions(metadata.topic, context, null);
                
                if (!isMounted) return;
                setStatus('saving');

                // Step 2: Persist assignment
                const title = `${metadata.topic} Assignment`;
                const description = `Generated assignment for ${metadata.level} ${metadata.subject} focusing on ${metadata.topic}.`;
                
                const newAssignment = await createAssignment({
                    title,
                    description,
                    questions,
                    class_id: null,
                    publish: false,
                });

                if (!isMounted) return;
                setAssignmentId(newAssignment.id);
                setStatus('complete');
                toast.success('Assignment draft saved!');
            } catch (error: any) {
                if (!isMounted) return;
                setStatus('error');
                setErrorMsg(error.message || 'Failed to generate assignment.');
                toast.error('Generation failed');
            }
        };

        runGeneration();

        return () => {
            isMounted = false;
        };
    }, [metadata.topic, metadata.level, metadata.subject]);

    const handleOpenStudio = () => {
        if (assignmentId) {
            navigate(`/teacher/assignments/studio?assignmentId=${assignmentId}`);
        }
    };

    return (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col md:max-w-md w-full">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between" style={{ backgroundColor: `${themeColor}10` }}>
                <h3 className="font-semibold text-sm" style={{ color: themeColor }}>
                    Drafting Assignment
                </h3>
                {status === 'complete' && <CheckCircle2 className="w-5 h-5 text-teal-500" />}
                {(status === 'generating' || status === 'saving') && <Loader2 className="w-4 h-4 animate-spin text-slate-400" />}
            </div>

            <div className="p-4 flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                    <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Topic</span>
                    <span className="text-sm font-medium text-slate-800">{metadata.topic}</span>
                </div>
                
                <div className="flex gap-4">
                    <div className="flex flex-col gap-1">
                        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Subject</span>
                        <span className="text-sm text-slate-700">{metadata.subject || 'General'}</span>
                    </div>
                    <div className="flex flex-col gap-1">
                        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Level</span>
                        <span className="text-sm text-slate-700">{metadata.level || 'Not specified'}</span>
                    </div>
                </div>

                <div className="mt-2 bg-slate-50 rounded-lg p-3 text-sm text-slate-600 flex items-center gap-2">
                    {status === 'generating' && '✨ Writing engaging questions...'}
                    {status === 'saving' && '💾 Saving to your drafts...'}
                    {status === 'complete' && '✅ Draft saved successfully.'}
                    {status === 'error' && <span className="text-rose-600">❌ {errorMsg}</span>}
                </div>
            </div>

            {status === 'complete' && (
                <div className="p-3 bg-slate-50 border-t border-slate-100 flex justify-end">
                    <button
                        onClick={handleOpenStudio}
                        className="flex items-center gap-2 px-4 py-2 hover:opacity-90 text-white text-sm font-medium rounded-lg shadow-sm transition-opacity"
                        style={{ backgroundColor: themeColor }}
                    >
                        Open in Assignment Studio
                        <ArrowRight size={16} />
                    </button>
                </div>
            )}
        </div>
    );
};
