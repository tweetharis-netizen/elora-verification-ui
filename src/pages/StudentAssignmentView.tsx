import React, { useState } from 'react';
import { useToast } from '../components/ui/Toast';

export default function StudentAssignmentView({ submissionId = 'test-id' }: { submissionId?: string }) {
    const { showToast } = useToast();
    const [draftContent, setDraftContent] = useState('');
    const [aiFeedback, setAiFeedback] = useState<any>(null);
    const [loading, setLoading] = useState(false);

    const handleCheckWork = async () => {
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
            showToast("Failed to connect to server");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="p-8 max-w-4xl mx-auto space-y-6 font-sans">
            <h1 className="text-2xl font-bold mb-4 text-slate-100">Assignment View</h1>
            <textarea 
                className="w-full h-64 p-4 border border-slate-700 bg-slate-900 text-slate-100 rounded-none focus:outline-none"
                value={draftContent}
                onChange={(e) => setDraftContent(e.target.value)}
                placeholder="Write your draft here..."
            />
            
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
        </div>
    );
}
