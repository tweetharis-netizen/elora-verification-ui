import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useTeacherClasses } from '../../hooks/useTeacherClasses';
import { API_BASE } from '../../config/api';

interface AssignmentStudioProps {
    classes?: { id: string; name: string }[];
    onGenerated: () => void;
}

export const AssignmentStudio: React.FC<AssignmentStudioProps> = ({ classes: propClasses, onGenerated }) => {
    const { data: hookClasses } = useTeacherClasses();
    const classes = propClasses !== undefined ? propClasses : hookClasses;
    const [topic, setTopic] = useState('');
    const [classId, setClassId] = useState('');
    const [isGenerating, setIsGenerating] = useState(false);

    // Default select classId if classes are available
    React.useEffect(() => {
        if (classes.length > 0 && !classId) {
            setClassId(classes[0].id);
        }
    }, [classes, classId]);

    const handleSynthesize = async () => {
        if (!topic || !classId) return;
        setIsGenerating(true);
        try {
            const res = await fetch(`${API_BASE}/quests/generate`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ topic, classId, gradeLevel: 'High School' })
            });
            if (res.ok) {
                onGenerated();
                setTopic('');
            }
        } finally {
            setIsGenerating(false);
        }
    };

    return (
        <div className="border border-neutral-200 bg-white p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between">
                <span className="text-xs font-mono tracking-tight text-neutral-500 uppercase">Assignment Command Studio</span>
                {isGenerating && (
                    <span className="text-[10px] font-mono text-purple-600 uppercase tracking-widest flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-purple-500 animate-pulse"></div> 
                        AI Active
                    </span>
                )}
            </div>
            
            <div className="flex gap-3">
                <input
                    type="text"
                    value={topic}
                    onChange={e => setTopic(e.target.value)}
                    placeholder="Enter learning topic (e.g., Cellular Respiration)..."
                    className="flex-1 border border-neutral-200 px-3 py-2 text-xs font-mono text-neutral-800 focus:outline-none focus:border-neutral-400 placeholder:text-neutral-400 transition-colors"
                />
                <select
                    value={classId}
                    onChange={e => setClassId(e.target.value)}
                    className="border border-neutral-200 px-3 py-2 text-xs font-mono text-neutral-800 focus:outline-none focus:border-neutral-400 bg-white min-w-[180px] cursor-pointer"
                >
                    {classes.length === 0 ? (
                        <option disabled>No classes yet</option>
                    ) : (
                        <>
                            <option value="" disabled>Target Class</option>
                            {classes.map(c => (
                                <option key={c.id} value={c.id}>{c.name}</option>
                            ))}
                        </>
                    )}
                </select>
                <button
                    onClick={handleSynthesize}
                    disabled={isGenerating || !topic || !classId}
                    className="bg-neutral-900 text-neutral-100 font-mono text-xs px-6 py-2 hover:opacity-85 transition-opacity duration-150 disabled:opacity-50 flex items-center justify-center min-w-[160px]"
                >
                    {isGenerating ? (
                        <span className="flex items-center gap-2">
                            <Loader2 className="w-3 h-3 animate-spin text-purple-400" />
                            <span className="text-purple-400">Synthesizing</span>
                        </span>
                    ) : (
                        "Synthesize & Assign"
                    )}
                </button>
            </div>
        </div>
    );
};
