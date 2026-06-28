import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Users, Check } from 'lucide-react';

import { useAssignmentContext } from '../../contexts/AssignmentContext';

export interface ClassOption {
    id: string;
    name: string;
    subject?: string;
    level?: string;
    [key: string]: any;
}

interface ClassSelectorProps {
    classes?: ClassOption[];
    selectedClassId?: string | null;
    onSelect: (classId: string | null) => void;
    placeholder?: string;
    allLabel?: string;
    showAllOption?: boolean;
    themeColor?: string;
    isLoading?: boolean;
    className?: string;
    error?: boolean;
}

function useOnClickOutside(ref: React.RefObject<HTMLElement>, handler: (event: MouseEvent | TouchEvent) => void) {
    useEffect(() => {
        const listener = (event: MouseEvent | TouchEvent) => {
            if (!ref.current || ref.current.contains(event.target as Node)) return;
            handler(event);
        };
        document.addEventListener('mousedown', listener);
        document.addEventListener('touchstart', listener);
        return () => {
            document.removeEventListener('mousedown', listener);
            document.removeEventListener('touchstart', listener);
        };
    }, [ref, handler]);
}

export const ClassSelector: React.FC<ClassSelectorProps> = ({
    classes: propClasses,
    selectedClassId: propSelectedClassId,
    onSelect,
    placeholder = 'Select a class',
    allLabel = 'All Classes',
    showAllOption = false,
    themeColor = '#14b8a6', // default teal-500
    isLoading: propIsLoading = false,
    className = '',
    error = false,
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);
    useOnClickOutside(dropdownRef, () => setIsOpen(false));

    // Try to get context safely (will work since provider is at App level)
    let context: any = null;
    try {
        context = useAssignmentContext();
    } catch(e) {}

    const classes = (propClasses && propClasses.length > 0) ? propClasses : (context?.classes || []);
    const selectedClassId = propSelectedClassId !== undefined ? propSelectedClassId : context?.selectedClassId;
    const isLoading = propIsLoading || context?.isLoadingClasses;

    const handleSelect = (classId: string | null) => {
        if (context && context.draftData && context.selectedClassId !== classId) {
            const confirmed = window.confirm("Switching class... Re-scope assignment draft to match this class's curriculum?");
            if (confirmed) {
                context.setReScopeRequested(true);
            }
        }
        if (context) {
            context.setSelectedClassId(classId);
        }
        onSelect(classId);
        setIsOpen(false);
    };

    const selectedClass = classes.find(c => c.id === selectedClassId);
    const label = selectedClass ? selectedClass.name : (selectedClassId === null && showAllOption ? allLabel : placeholder);

    return (
        <div className={`relative ${className}`} ref={dropdownRef}>
            <button
                type="button"
                onClick={() => setIsOpen(!isOpen)}
                className={`w-full flex items-center justify-between rounded-xl border bg-white px-4 py-3 text-sm transition-all focus:outline-none focus:ring-2 ${
                    error ? 'border-rose-300 focus:ring-rose-100' : 'border-slate-200 hover:border-slate-300'
                }`}
                style={!error && isOpen ? { borderColor: themeColor, boxShadow: `0 0 0 2px ${themeColor}20` } : {}}
            >
                <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: themeColor + '15', color: themeColor }}>
                        <Users size={14} strokeWidth={2.5} />
                    </div>
                    <span className={`truncate font-semibold ${selectedClass || (selectedClassId === null && showAllOption) ? 'text-slate-900' : 'text-slate-500'}`}>
                        {isLoading ? 'Loading classes...' : label}
                    </span>
                </div>
                <ChevronDown
                    size={16}
                    className="shrink-0 transition-transform duration-200 text-slate-400"
                    style={{ transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}
                />
            </button>

            {isOpen && !isLoading && (
                <div className="absolute left-0 right-0 top-full mt-2 z-50 bg-white border border-slate-100 rounded-xl shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                    <div className="max-h-[300px] overflow-y-auto py-1">
                        {showAllOption && (
                            <button
                                type="button"
                                onClick={() => handleSelect(null)}
                                className="w-full flex items-center px-4 py-2.5 text-sm text-left transition-colors hover:bg-slate-50 group"
                            >
                                <span className={`flex-1 font-semibold ${selectedClassId === null ? 'text-slate-900' : 'text-slate-600 group-hover:text-slate-900'}`}>
                                    {allLabel}
                                </span>
                                {selectedClassId === null && <Check size={16} style={{ color: themeColor }} />}
                            </button>
                        )}
                        {classes.length === 0 ? (
                            <div className="px-4 py-3 text-sm text-slate-500 italic text-center">No classes available</div>
                        ) : (
                            classes.map(cls => {
                                const isSelected = selectedClassId === cls.id;
                                return (
                                    <button
                                        key={cls.id}
                                        type="button"
                                        onClick={() => handleSelect(cls.id)}
                                        className="w-full flex items-center justify-between px-4 py-2.5 text-sm text-left transition-colors hover:bg-slate-50 group"
                                    >
                                        <div className="flex flex-col min-w-0 pr-3">
                                            <span className={`truncate font-semibold ${isSelected ? 'text-slate-900' : 'text-slate-600 group-hover:text-slate-900'}`}>
                                                {cls.name}
                                            </span>
                                            {(cls.subject || cls.level) && (
                                                <span className="truncate text-xs text-slate-400 mt-0.5">
                                                    {[cls.subject, cls.level].filter(Boolean).join(' · ')}
                                                </span>
                                            )}
                                        </div>
                                        {isSelected && <Check size={16} className="shrink-0" style={{ color: themeColor }} />}
                                    </button>
                                );
                            })
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};
