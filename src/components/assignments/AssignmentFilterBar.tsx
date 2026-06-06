import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check, SlidersHorizontal, BookOpen } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

export type StatusFilterOption = 'all' | 'overdue' | 'due_soon' | 'completed' | 'active' | 'attention' | 'closed';
export type TypeFilterOption = 'all' | 'standard' | 'mission';

interface AssignmentFilterBarProps {
    accentColor?: string;
    classes: string[];
    activeClass: string | null;
    onClassChange: (cls: string | null) => void;
    
    activeStatus: StatusFilterOption;
    onStatusChange: (status: StatusFilterOption) => void;
    
    activeType: TypeFilterOption;
    onTypeChange: (type: TypeFilterOption) => void;
}

const statusOptions = [
    { value: 'all', label: 'All Statuses' },
    { value: 'due_soon', label: 'Due Soon' },
    { value: 'overdue', label: 'Needs Attention' },
    { value: 'completed', label: 'Completed' },
];

const typeOptions = [
    { value: 'all', label: 'All Types' },
    { value: 'standard', label: 'Standard' },
    { value: 'mission', label: 'Missions / Gamified' },
];

function FuturisticDropdown({ 
    options, 
    value, 
    onChange, 
    label, 
    icon: Icon 
}: { 
    options: { value: string, label: string }[], 
    value: string, 
    onChange: (v: string) => void,
    label?: string,
    icon?: React.ElementType
}) {
    const [isOpen, setIsOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleOutsideClick = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutsideClick);
        return () => document.removeEventListener('mousedown', handleOutsideClick);
    }, []);

    const selectedOption = options.find(o => o.value === value) || options[0];

    return (
        <div className="relative" ref={containerRef}>
            <button
                onClick={() => setIsOpen(!isOpen)}
                className={`
                    relative flex items-center justify-between gap-3 px-4 py-2 
                    bg-white/40 dark:bg-slate-800/40 backdrop-blur-md 
                    border transition-all duration-300 rounded-xl
                    hover:shadow-[0_0_15px_rgba(104,80,123,0.15)] hover:border-[#68507b]/50
                    ${isOpen ? 'border-[#68507b] shadow-[0_0_15px_rgba(104,80,123,0.2)]' : 'border-slate-200/60 dark:border-slate-700/60'}
                `}
            >
                <div className="flex items-center gap-2">
                    {Icon && <Icon size={16} className="text-[#68507b]" />}
                    <div className="flex flex-col items-start">
                        {label && <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</span>}
                        <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                            {selectedOption.label}
                        </span>
                    </div>
                </div>
                <ChevronDown 
                    size={16} 
                    className={`text-slate-400 transition-transform duration-300 ${isOpen ? 'rotate-180 text-[#68507b]' : ''}`} 
                />
            </button>

            <AnimatePresence>
                {isOpen && (
                    <motion.div
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                        transition={{ duration: 0.2, ease: "easeOut" }}
                        className="absolute z-50 mt-2 w-full min-w-[200px] overflow-hidden rounded-xl border border-slate-200/60 dark:border-slate-700/60 bg-white/80 dark:bg-slate-900/80 backdrop-blur-xl shadow-[0_10px_40px_-10px_rgba(0,0,0,0.1)]"
                    >
                        <div className="p-1">
                            {options.map((option) => (
                                <button
                                    key={option.value}
                                    onClick={() => {
                                        onChange(option.value);
                                        setIsOpen(false);
                                    }}
                                    className={`
                                        flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm transition-all
                                        ${value === option.value 
                                            ? 'bg-[#68507b]/10 text-[#68507b] font-semibold' 
                                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/50 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-white'
                                        }
                                    `}
                                >
                                    {option.label}
                                    {value === option.value && <Check size={16} className="text-[#68507b]" />}
                                </button>
                            ))}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}

export function AssignmentFilterBar({
    classes,
    activeClass,
    onClassChange,
    activeStatus,
    onStatusChange,
    activeType,
    onTypeChange,
    accentColor = "text-[#68507b]"
}: AssignmentFilterBarProps) {
    const classOptions = [
        ...classes.map(c => ({ value: c, label: c }))
    ];

    return (
        <div className="flex flex-col sm:flex-row items-center gap-4 w-full p-2 bg-gradient-to-r from-slate-50 to-white dark:from-slate-900 dark:to-slate-800/80 rounded-2xl border border-slate-100 dark:border-slate-800/50 shadow-sm relative overflow-hidden">
            {/* Ambient background glow */}
            <div className="absolute top-0 -left-20 w-40 h-40 bg-[#68507b] opacity-5 rounded-full blur-3xl mix-blend-multiply pointer-events-none" />
            <div className="absolute bottom-0 -right-20 w-40 h-40 bg-teal-400 opacity-5 rounded-full blur-3xl mix-blend-multiply pointer-events-none" />
            
            <div className="flex items-center justify-start flex-wrap gap-3 w-full relative z-10">
                <div className="flex items-center gap-2 px-2 border-r border-slate-200 dark:border-slate-700/50 mr-2">
                    <SlidersHorizontal size={18} className={accentColor} />
                    <span className="text-xs font-bold uppercase tracking-widest text-slate-400 hidden md:block">Filters</span>
                </div>

                {/* Replaced 'All Classes' pills with a sleek dropdown, omitting the 'All Classes' option to strictly filter by specific class or rely on the other filters if no class is selected, OR keeping it but making it sleek. The user said "remove all classes". I will omit the 'All Classes' pill entirely, allowing them to select specific classes via dropdown, but providing 'All Classes' inside the dropdown so it's not a giant pill taking up space. */}
                <FuturisticDropdown
                    icon={BookOpen}
                    label="Class"
                    options={[{ value: 'all', label: 'All Classes' }, ...classOptions]}
                    value={activeClass || 'all'}
                    onChange={(val) => onClassChange(val === 'all' ? null : val)}
                />

                <FuturisticDropdown
                    label="Status"
                    options={statusOptions}
                    value={activeStatus}
                    onChange={(val) => onStatusChange(val as StatusFilterOption)}
                />

                <FuturisticDropdown
                    label="Type"
                    options={typeOptions}
                    value={activeType}
                    onChange={(val) => onTypeChange(val as TypeFilterOption)}
                />

                <AnimatePresence>
                    {(activeStatus !== 'all' || activeType !== 'all' || activeClass !== null) && (
                        <motion.button 
                            initial={{ opacity: 0, scale: 0.9, width: 0 }}
                            animate={{ opacity: 1, scale: 1, width: 'auto' }}
                            exit={{ opacity: 0, scale: 0.9, width: 0 }}
                            onClick={() => {
                                onStatusChange('all');
                                onTypeChange('all');
                                onClassChange(null);
                            }}
                            className="ml-auto flex items-center justify-center px-4 py-2 text-xs font-bold tracking-wider text-rose-500 bg-rose-50 hover:bg-rose-100 rounded-xl transition-colors whitespace-nowrap"
                        >
                            RESET
                        </motion.button>
                    )}
                </AnimatePresence>
            </div>
        </div>
    );
}
