import React, { useState, useRef, useEffect } from 'react';
import { Sparkles, ArrowLeft, Send, Play, Type, Settings2, GripVertical, CheckCircle2, ChevronRight, Check } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { GeneratedQuestion } from '../../services/assignmentGenerator';
import { callEloraCopilot } from '../../lib/api/eloraCopilotClient';
import * as dataService from '../../services/dataService';

interface AssignmentCanvasProps {
    intent: string;
    className: string;
    initialQuestions: GeneratedQuestion[];
    onBack: () => void;
    onPublish: (questions: GeneratedQuestion[], title: string) => void;
}

export const AssignmentCanvas: React.FC<AssignmentCanvasProps> = ({
    intent,
    className,
    initialQuestions,
    onBack,
    onPublish
}) => {
    const [title, setTitle] = useState(intent.substring(0, 50) || 'Untitled Assignment');
    const [questions, setQuestions] = useState<GeneratedQuestion[]>(initialQuestions);
    const [messages, setMessages] = useState<{ role: 'user' | 'assistant', content: string }[]>([
        { role: 'assistant', content: "I've drafted these questions based on your intent. How would you like to refine them? You can ask me to make them harder, add a real-world scenario, or change the topic." }
    ]);
    const [input, setInput] = useState('');
    const [isTyping, setIsTyping] = useState(false);
    const messagesEndRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    const handleCopilotSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!input.trim()) return;

        const userMsg = input;
        setInput('');
        setMessages(prev => [...prev, { role: 'user', content: userMsg }]);
        setIsTyping(true);

        try {
            // Craft a prompt that forces JSON output matching the current state
            const systemPrompt = `You are an AI assistant refining an assignment. 
Current Questions: 
${JSON.stringify(questions, null, 2)}

User request: "${userMsg}"

Respond with ONLY valid JSON representing the new updated list of exactly 3 questions.
Format:
[
  { "id": "string", "questionText": "string", "rubricCriteria": "string" }
]
Do not include markdown wrappers, just the raw JSON array.`;

            const res = await callEloraCopilot({
                role: 'teacher',
                useCase: 'teacher_chat',
                messages: [{ role: 'system', content: systemPrompt }]
            });

            // Parse response
            let newQs: GeneratedQuestion[] | null = null;
            try {
                const text = res.replace(/```json/g, '').replace(/```/g, '').trim();
                newQs = JSON.parse(text);
            } catch (err) {
                console.error("Failed to parse Copilot response as JSON", err);
            }

            if (newQs && Array.isArray(newQs) && newQs.length > 0) {
                setQuestions(newQs);
                setMessages(prev => [...prev, { role: 'assistant', content: "I've updated the canvas for you! ✨ What else should we tweak?" }]);
            } else {
                setMessages(prev => [...prev, { role: 'assistant', content: "I tried updating the questions but something went wrong. Could you rephrase your request?" }]);
            }
        } catch (e) {
            setMessages(prev => [...prev, { role: 'assistant', content: "Oops, I encountered an error. Please try again." }]);
        } finally {
            setIsTyping(false);
        }
    };

    const handleQuestionChange = (id: string, field: keyof GeneratedQuestion, value: string) => {
        setQuestions(prev => prev.map(q => q.id === id ? { ...q, [field]: value } : q));
    };

    return (
        <div className="flex h-[calc(100vh-4rem)] bg-slate-50 overflow-hidden font-sans">
            {/* Left: Canvas */}
            <div className="flex-1 flex flex-col relative">
                {/* Header */}
                <div className="h-16 border-b border-slate-200/60 bg-white/50 backdrop-blur-md px-6 flex items-center justify-between sticky top-0 z-10 shrink-0">
                    <div className="flex items-center gap-4">
                        <button onClick={onBack} className="p-2 -ml-2 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors">
                            <ArrowLeft size={18} />
                        </button>
                        <div className="flex flex-col">
                            <input 
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                className="text-lg font-bold text-slate-800 bg-transparent border-none focus:outline-none focus:ring-0 p-0 hover:bg-slate-50 rounded transition-colors"
                            />
                            <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
                                <span className="bg-teal-50 text-teal-700 px-2 py-0.5 rounded uppercase tracking-wider text-[9px] font-bold border border-teal-100">{className}</span>
                                <span>Draft</span>
                            </div>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <button 
                            onClick={() => onPublish(questions, title)}
                            className="bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold px-5 py-2 rounded-xl shadow-sm transition-all flex items-center gap-2 active:scale-95"
                        >
                            <Sparkles size={16} />
                            Publish ✨
                        </button>
                    </div>
                </div>

                {/* Canvas Body */}
                <div className="flex-1 overflow-y-auto p-8 relative">
                    <div className="max-w-3xl mx-auto space-y-6 pb-20">
                        {questions.map((q, i) => (
                            <div key={q.id} className="group bg-white rounded-2xl shadow-sm border border-slate-200/80 p-6 transition-all hover:shadow-md hover:border-teal-200">
                                <div className="flex items-start gap-4">
                                    <div className="mt-1 cursor-grab text-slate-300 hover:text-slate-500">
                                        <GripVertical size={18} />
                                    </div>
                                    <div className="flex-1 space-y-4">
                                        <div className="flex items-center gap-2">
                                            <span className="bg-teal-600 text-white w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shadow-sm">{i + 1}</span>
                                            <span className="text-xs font-semibold text-slate-400 uppercase tracking-widest">Question block</span>
                                        </div>
                                        <textarea
                                            value={q.questionText}
                                            onChange={(e) => handleQuestionChange(q.id, 'questionText', e.target.value)}
                                            className="w-full text-lg font-medium text-slate-800 bg-transparent border-none focus:outline-none focus:ring-0 p-0 resize-none"
                                            rows={2}
                                        />
                                        <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 space-y-2">
                                            <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                                                <CheckCircle2 size={12} />
                                                Rubric / Grading Logic
                                            </div>
                                            <textarea
                                                value={q.rubricCriteria}
                                                onChange={(e) => handleQuestionChange(q.id, 'rubricCriteria', e.target.value)}
                                                className="w-full text-sm text-slate-600 bg-transparent border-none focus:outline-none focus:ring-0 p-0 resize-none"
                                                rows={2}
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ))}
                        
                        <button className="w-full py-4 border-2 border-dashed border-slate-200 rounded-2xl text-sm font-semibold text-slate-400 hover:text-teal-600 hover:border-teal-200 hover:bg-teal-50/50 transition-colors flex items-center justify-center gap-2">
                            <Type size={16} />
                            Add another question
                        </button>
                    </div>
                </div>
            </div>

            {/* Right: Copilot Panel */}
            <div className="w-[400px] border-l border-slate-200/60 bg-white/80 backdrop-blur-xl flex flex-col shrink-0 shadow-[-4px_0_24px_rgba(0,0,0,0.02)] z-20">
                <div className="h-16 border-b border-slate-100 flex items-center px-5 shrink-0 bg-gradient-to-r from-teal-500/5 to-transparent">
                    <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-teal-100 border border-teal-200 flex items-center justify-center shadow-sm">
                            <Sparkles className="w-4 h-4 text-teal-600" />
                        </div>
                        <div>
                            <h3 className="text-sm font-bold text-slate-800 leading-tight">Elora Copilot</h3>
                            <p className="text-[10px] text-teal-600 font-semibold uppercase tracking-wider">Assignment Studio</p>
                        </div>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-6">
                    {messages.map((m, i) => (
                        <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                            <div className={`max-w-[85%] rounded-2xl p-4 shadow-sm ${
                                m.role === 'user' 
                                ? 'bg-teal-600 text-white rounded-br-sm' 
                                : 'bg-slate-50 border border-slate-200/60 text-slate-700 rounded-bl-sm'
                            }`}>
                                <p className="text-sm leading-relaxed">{m.content}</p>
                            </div>
                        </div>
                    ))}
                    {isTyping && (
                        <div className="flex justify-start">
                            <div className="bg-slate-50 border border-slate-200/60 rounded-2xl rounded-bl-sm p-4 flex gap-1 items-center">
                                <div className="w-1.5 h-1.5 bg-teal-400 rounded-full animate-bounce"></div>
                                <div className="w-1.5 h-1.5 bg-teal-400 rounded-full animate-bounce" style={{ animationDelay: '0.15s' }}></div>
                                <div className="w-1.5 h-1.5 bg-teal-400 rounded-full animate-bounce" style={{ animationDelay: '0.3s' }}></div>
                            </div>
                        </div>
                    )}
                    <div ref={messagesEndRef} />
                </div>

                <div className="p-4 bg-white border-t border-slate-100 shrink-0">
                    <form onSubmit={handleCopilotSubmit} className="relative flex items-end gap-2 bg-slate-50 border border-slate-200 rounded-2xl p-2 focus-within:ring-2 focus-within:ring-teal-500/20 focus-within:border-teal-400 transition-all shadow-inner">
                        <textarea
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                    e.preventDefault();
                                    handleCopilotSubmit(e);
                                }
                            }}
                            placeholder="Ask Elora to tweak this assignment..."
                            className="w-full bg-transparent border-none focus:ring-0 resize-none text-sm p-2 text-slate-700 placeholder:text-slate-400 max-h-32 min-h-[44px]"
                            rows={1}
                        />
                        <button
                            type="submit"
                            disabled={!input.trim() || isTyping}
                            className="shrink-0 w-9 h-9 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:bg-slate-300 flex items-center justify-center text-white transition-colors shadow-sm mb-0.5 mr-0.5"
                        >
                            <Send size={14} className="ml-0.5" />
                        </button>
                    </form>
                    <div className="mt-3 flex flex-wrap gap-2">
                        {['Make it harder', 'Add real-world examples', 'Translate to Spanish'].map(chip => (
                            <button
                                key={chip}
                                onClick={() => setInput(chip)}
                                className="text-[10px] font-semibold text-slate-500 bg-slate-100 hover:bg-slate-200 px-2.5 py-1 rounded-full transition-colors border border-slate-200/60"
                            >
                                {chip}
                            </button>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
};
