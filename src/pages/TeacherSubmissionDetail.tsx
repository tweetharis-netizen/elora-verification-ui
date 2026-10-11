import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { API_BASE } from '../config/api';
import { getAuthHeaders } from '../services/dataService';

export default function TeacherSubmissionDetail() {
    const { assignmentId = 'test-assignment' } = useParams<{ assignmentId: string }>();
    const [history, setHistory] = useState<any[]>([]);

    useEffect(() => {
        const fetchHistory = async () => {
            try {
                const res = await fetch(`${API_BASE}/submissions/assignment/${assignmentId}`, { headers: getAuthHeaders() });
                if (res.ok) {
                    const data = await res.json();
                    setHistory(data);
                }
            } catch (err) {
                console.error("Failed to fetch evaluation history");
            }
        };
        fetchHistory();
    }, [assignmentId]);
    
    return (
        <div className="p-8 max-w-4xl mx-auto space-y-8 font-sans">
            <h1 className="text-2xl font-bold text-teal-600 mb-6">Submission Detail</h1>
            
            <div className="space-y-6">
                <h2 className="text-xl font-bold text-teal-600 border-b border-slate-800 pb-2">
                    Formative Feedback History
                </h2>
                
                {history.length === 0 && <p className="text-slate-400">No feedback history found.</p>}
                
                <div className="flex flex-col">
                    {history.map((item, index) => {
                        // Assuming the API returns submissions with content and potential ai_feedback from joins
                        // Adjusting mapping based on the instructions.
                        const contentToTruncate = item.draft_content || item.content || '';
                        const truncatedContent = contentToTruncate.length > 100 
                            ? contentToTruncate.substring(0, 100) + '...' 
                            : contentToTruncate;

                        return (
                            <div key={item.id} className={`py-4 ${index !== history.length - 1 ? 'border-b border-slate-800' : 'border-none'}`}>
                                <div className="flex justify-between items-start mb-3">
                                    <span className="text-teal-600 text-sm font-bold">
                                        {item.created_at ? new Date(item.created_at).toLocaleString() : new Date().toLocaleString()}
                                    </span>
                                </div>
                                
                                <div className="mb-3">
                                    <span className="text-[10px] text-teal-600 uppercase tracking-widest block mb-1 font-bold">Draft Content</span>
                                    <p className="text-slate-300 text-sm italic">
                                        "{truncatedContent || 'No content provided'}"
                                    </p>
                                </div>
                                
                                <div>
                                    <span className="text-[10px] text-teal-600 uppercase tracking-widest block mb-1 font-bold">AI Feedback</span>
                                    <div className="text-slate-100 text-sm leading-relaxed p-3 bg-slate-900 border border-slate-700 rounded-none">
                                        {item.ai_feedback || 'No feedback recorded'}
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
