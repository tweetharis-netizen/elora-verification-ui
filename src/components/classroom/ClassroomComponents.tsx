import React, { useState, KeyboardEvent } from 'react';
import toast from 'react-hot-toast';
import { Settings, Plus, User, ClipboardList, Paperclip, Link2, Sparkles, MessageSquare, ChevronDown, ChevronUp, AlertCircle, Video, MoreHorizontal, CheckCircle2, Clock, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
    CLASS_THEME_COLORS,
    inferClassTheme,
    resolveClassTheme,
    getClassThemeVariants,
    resolveClassThemeSettings,
    getSubjectThemeDefaults,
    applySubjectThemeDefaults,
} from '../../lib/classTheme';

export {
    CLASS_THEME_COLORS,
    inferClassTheme,
    resolveClassTheme,
    getClassThemeVariants,
    resolveClassThemeSettings,
    getSubjectThemeDefaults,
    applySubjectThemeDefaults,
};

function hasUrgentStatus(status: string | undefined): boolean {
    if (!status) return false;
    const lower = status.toLowerCase();
    return lower.includes('overdue') || lower.includes('missing') || lower.includes('needs grading') || lower.includes('attention');
}

function resolveClassroomTheme({
    currentClass,
    theme,
    themeColor,
    bannerStyle,
    playfulBackground,
    subject,
    role,
}: any) {
    const inferred = inferClassTheme({
        id: currentClass?.id || theme?.id || 'classroom',
        name: currentClass?.name || theme?.name || 'Classroom',
        subject: subject ?? theme?.subject ?? currentClass?.subject,
        themeColor: theme?.themeColor ?? themeColor ?? currentClass?.themeColor,
        bannerStyle: theme?.bannerStyle ?? bannerStyle ?? currentClass?.bannerStyle,
        playfulBackground: typeof theme?.playfulBackground === 'boolean'
            ? theme.playfulBackground
            : typeof playfulBackground === 'boolean'
                ? playfulBackground
                : currentClass?.playfulBackground,
    });
    inferred.themeColor = 'teal';
    
    return inferred;
}

export function ClassroomHeader({
    currentClass,
    classroomTitle,
    role = 'teacher',
    sublines,
    onOpenSettings,
    onPrimaryAction,
    primaryActionLabel,
    primaryActionIcon,
    classCodeLabel,
    theme,
    themeColor,
    themeAccent,
    bannerStyle,
    playfulBackground,
    subject,
    leftUtilityBadge,
    rightUtilityBadge,
}: any) {
    const resolvedTheme = resolveClassroomTheme({
        currentClass,
        theme,
        themeColor: themeColor ?? themeAccent,
        bannerStyle,
        playfulBackground,
        subject,
        role,
    });
    const themeStyles = resolveClassTheme(resolvedTheme.themeColor);
    const isPlayful = resolvedTheme.playfulBackground;
    const finalBannerStyle = resolvedTheme.bannerStyle;

    const displaySublines = (sublines || [
        currentClass?.studentsCount && `${currentClass.studentsCount} Students`,
    ].filter(Boolean)).filter(Boolean);
    const subjectChipLabel = [currentClass?.subject, currentClass?.section].filter(Boolean).join(' · ');

    return (
        <div className={`relative overflow-hidden rounded-t-2xl bg-white border border-[#EAEAEA] border-b-0 px-5 py-4 sm:px-6 sm:py-5 min-h-[100px] sm:min-h-[110px] lg:min-h-[120px] flex flex-col justify-end`}>
            {/* Playful background shapes or subtle theme color accent */}
            <div className={`absolute top-0 right-0 w-[400px] h-[400px] rounded-full -translate-y-1/2 translate-x-1/4 blur-3xl opacity-20 bg-gradient-to-br ${themeStyles.banner}`} />
            
            {isPlayful && (
                <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none opacity-40">
                    <div className={`absolute top-10 left-10 w-32 h-32 rounded-full blur-xl bg-gradient-to-br ${themeStyles.banner} opacity-20`} />
                </div>
            )}

            {/* Banner style illustration */}
            {finalBannerStyle !== 'default' && (
                <div className="absolute inset-0 z-0 opacity-5 flex items-center justify-center pointer-events-none mix-blend-multiply">
                    {finalBannerStyle === 'math' && <div className="text-9xl font-serif tracking-widest leading-none select-none">∑ ∫ π</div>}
                    {finalBannerStyle === 'science' && <div className="text-9xl font-mono tracking-widest leading-none select-none">H₂O</div>}
                    {finalBannerStyle === 'language' && <div className="text-9xl font-serif tracking-widest italic select-none">"Aa"</div>}
                    {finalBannerStyle === 'arts' && <div className="text-9xl select-none">🎨</div>}
                </div>
            )}

            <div className="relative z-10 flex h-full w-full flex-col justify-between gap-3 text-slate-900">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 max-w-3xl">
                        <div className="text-[11px] font-medium uppercase tracking-widest text-slate-500">Command Center</div>
                        {subjectChipLabel && (
                            <div className="mt-1">
                                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${themeStyles.chipBorder} ${themeStyles.chipBg} ${themeStyles.chipText}`}>
                                    {subjectChipLabel}
                                </span>
                            </div>
                        )}
                    </div>

                    {(onPrimaryAction || onOpenSettings) && (
                        <div className="shrink-0">
                            <button
                                onClick={onPrimaryAction || onOpenSettings}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50"
                            >
                                {primaryActionIcon}
                                {primaryActionLabel || 'Class Settings'}
                            </button>
                        </div>
                    )}
                </div>

                <div className="flex flex-col gap-2">
                    <div className="min-w-0 max-w-3xl">
                        <h2 className="truncate text-2xl lg:text-3xl font-bold tracking-tight leading-tight text-slate-900">
                            {classroomTitle}
                        </h2>
                        {displaySublines.length > 0 && (
                            <div className="mt-2 flex flex-wrap items-center gap-3 text-[13px] font-medium text-slate-600">
                                {displaySublines.map((text: string, idx: number, arr: string[]) => (
                                    <React.Fragment key={idx}>
                                        <span>{text}</span>
                                        {idx < arr.length - 1 && <span className="font-normal text-slate-300">·</span>}
                                    </React.Fragment>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                            {leftUtilityBadge && (
                                <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-medium uppercase tracking-widest text-slate-600">
                                    {leftUtilityBadge}
                                </span>
                            )}
                            {rightUtilityBadge && (
                                <span className={`inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-medium uppercase tracking-widest text-slate-600`}>
                                    {rightUtilityBadge}
                                </span>
                            )}
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                            {currentClass?.joinCode && (
                                <span className={`inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-medium uppercase tracking-widest text-slate-600`}>
                                    Class Code: {currentClass.joinCode}
                                </span>
                            )}
                            {currentClass?.studentsCount && (
                                <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-medium uppercase tracking-widest text-slate-600">
                                    {currentClass.studentsCount} Students
                                </span>
                            )}
                            {role === 'teacher' && onOpenSettings && (
                                <button
                                    onClick={onOpenSettings}
                                    className="bg-white hover:bg-slate-50 transition-colors p-2.5 rounded-xl border border-slate-200 shadow-sm text-slate-600"
                                    aria-label="Class settings"
                                >
                                    <Settings size={20} />
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

export function ClassroomTabs({ activeTab, onTabChange, tabs, themeColor, themeAccent, theme, subject, currentClass, role = 'teacher', className = '' }: any) {
    const resolvedTheme = resolveClassroomTheme({
        currentClass,
        theme,
        themeColor: themeColor ?? themeAccent,
        subject,
        role,
    });
    const themeStyles = resolveClassTheme(resolvedTheme.themeColor);
    const displayTabs = tabs || [
        { id: 'stream', label: 'Stream' },
        { id: 'classwork', label: 'Classwork' },
        { id: 'people', label: 'People' },
        { id: 'grades', label: 'Grades' },
    ];

    return (
        <div className={`relative flex items-end gap-1 overflow-x-auto no-scrollbar border-b border-[#EAE7DD] bg-transparent ${className}`.trim()}>
            {displayTabs.map((tab: any) => {
                const isActive = activeTab === tab.id;
                return (
                    <button
                        key={tab.id}
                        onClick={() => onTabChange(tab.id)}
                        className={`group relative px-4 py-3 pb-3 text-[15px] font-semibold transition-colors duration-200 outline-none ${
                            isActive
                                ? themeStyles.tabActiveText
                                : `text-slate-500 ${themeStyles.tabHoverText}`
                        }`}
                    >
                        {tab.label}
                        <div
                            className={`absolute left-0 right-0 bottom-0 h-[3px] rounded-full ${themeStyles.tabUnderline} transition-opacity ${isActive ? 'opacity-100' : 'opacity-0'}`}
                        />
                    </button>
                );
            })}
        </div>
    );
}

export function StreamLayout({ isComposerOpen, setIsComposerOpen, isComposerAIMode, setIsComposerAIMode, composerText, setComposerText, teacherAnnouncements, setTeacherAnnouncements, displayName, classroomStreamItems, onNavigateToWork, role = 'teacher', themeColor, themeAccent, theme, subject, currentClass }: any) {
    const resolvedTheme = resolveClassroomTheme({
        currentClass,
        theme,
        themeColor: themeColor ?? themeAccent,
        subject,
        role,
    });
    const themeStyles = resolveClassTheme(resolvedTheme.themeColor);
    const iconShellClass = 'bg-teal-500/10 text-teal-600';

    return (
        <div className="flex flex-col gap-6">
            {role !== 'student' && (
                <div className="rounded-xl border border-[#EAE7DD] bg-white shadow-sm overflow-hidden transition-all duration-200">
                    {!isComposerOpen ? (
                        <button
                            onClick={() => setIsComposerOpen(true)}
                            className="w-full text-left px-5 py-4 text-slate-500 hover:bg-slate-50 transition-colors flex items-center gap-3"
                        >
                            <div className="w-8 h-8 rounded-lg bg-teal-500/10 flex items-center justify-center shrink-0 text-teal-600">
                                <User size={16} />
                            </div>
                            <span className="text-sm font-medium">Share an update with your class...</span>
                        </button>
                    ) : (
                        <div className={`flex flex-col border ${themeStyles.chipBorder} ${isComposerAIMode ? themeStyles.chipBg : 'bg-white'}`}>
                            <div className="px-5 py-4">
                                <textarea
                                    autoFocus
                                    rows={isComposerAIMode ? 1 : 3}
                                    placeholder={isComposerAIMode ? "What should this announcement be about?" : "Share with your class..."}
                                    value={composerText}
                                    onChange={(e) => setComposerText(e.target.value)}
                                    className="w-full bg-transparent border-none resize-none focus:ring-0 focus:outline-none p-0 text-sm text-slate-900 placeholder-slate-400"
                                />
                            </div>
                            <div className={`border-t ${themeStyles.chipBorder} px-4 py-3 flex items-center justify-between bg-slate-50/50`}>
                                <div className="flex items-center gap-2">
                                    <button title="Attach file" className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors">
                                        <Paperclip size={18} />
                                    </button>
                                    <div className="w-px h-5 bg-slate-200 mx-1"></div>
                                    <button
                                        onClick={() => {
                                            setIsComposerAIMode(!isComposerAIMode);
                                            if (!isComposerAIMode && !composerText) {
                                                setComposerText("Remind students about the upcoming math quiz and provide some study tips.");
                                            }
                                        }}
                                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                                            isComposerAIMode
                                                ? `${themeStyles.chipBg} ${themeStyles.chipText}`
                                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                        }`}
                                    >
                                        <Sparkles size={14} />
                                        Draft with Elora
                                    </button>
                                </div>
                                <div className="flex items-center gap-2">
                                    <button onClick={() => setIsComposerOpen(false)} className="px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-900 transition-colors">
                                        Cancel
                                    </button>
                                    <button
                                        disabled={!composerText.trim()}
                                        onClick={() => {
                                            if (composerText.trim()) {
                                                setTeacherAnnouncements([{
                                                    id: Date.now().toString(),
                                                    text: composerText,
                                                    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                                                    author: displayName || 'Teacher'
                                                }, ...teacherAnnouncements]);
                                                setIsComposerOpen(false);
                                                setComposerText("");
                                                setIsComposerAIMode(false);
                                            }
                                        }}
                                        className={`px-5 py-2 ${themeStyles.solidBg} ${themeStyles.solidHoverBg} disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg shadow-sm transition-colors`}
                                    >
                                        Post
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {role === 'student' && (
                <div className={`${themeStyles.chipBg} border ${themeStyles.chipBorder} rounded-xl p-5 shadow-[0_8px_30px_rgb(0,0,0,0.04)]`}>
                    <h3 className={`font-semibold text-lg mb-2 ${themeStyles.chipText}`}>What's new in this class</h3>
                    <p className={`text-sm ${themeStyles.chipText}`}>
                        You have {classroomStreamItems.filter((i: any) => hasUrgentStatus(i.badgeLabel)).length} urgent items pending in this class.
                    </p>
                </div>
            )}

            <div className="space-y-4">
                {teacherAnnouncements.length === 0 && classroomStreamItems.length === 0 ? (
                    <div className="bg-[#FDFBF5] border border-dashed border-[#EAE7DD] rounded-xl px-4 py-8 text-center">
                        <p className="text-sm text-slate-600 font-medium">No recent activity yet for this class.</p>
                    </div>
                ) : (
                    <div className="flex flex-col gap-4">
                        {teacherAnnouncements.map((announcement: any) => (
                                <div key={announcement.id} className="bg-white border border-[#EAEAEA] rounded-xl p-5 shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:border-slate-300 transition-colors">
                                <div className="flex items-start justify-between">
                                    <div className="flex items-center gap-3">
                                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${iconShellClass}`}>
                                            <User size={20} className={themeStyles.streamIconText} />
                                        </div>
                                        <div>
                                            <div className="font-semibold text-[15px] text-slate-900">{announcement.author}</div>
                                            <div className="text-xs font-medium text-slate-500">{announcement.timestamp}</div>
                                            <span className={`mt-1 inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold ${themeStyles.streamLabelBg} ${themeStyles.streamLabelText}`}>
                                                Teacher announcement
                                            </span>
                                        </div>
                                    </div>
                                </div>
                                <div className="mt-3 text-slate-800 text-[15px] leading-relaxed whitespace-pre-wrap">
                                    {announcement.text}
                                </div>
                            </div>
                        ))}
                        
                        {classroomStreamItems.map((item: any) => {
                            const statusToken = item.badgeLabel || item.severity || item.type;
                            const isUrgent = hasUrgentStatus(statusToken);
                            const EventIcon = isUrgent ? AlertCircle : ClipboardList;
                            const borderLeft = isUrgent ? 'border-l-[#9F1239]' : themeStyles.topicBorder;
                            const itemTitle = item.title || item.message;
                            const itemBody = item.message || item.detail || '';
                            const itemMeta = item.meta || item.timestamp || item.statusLabel || statusToken;

                            let actionLabel = 'View';
                            let ActionIcon = null;
                            if (role === 'teacher') {
                                if (isUrgent) {
                                    actionLabel = 'Message';
                                    ActionIcon = MessageSquare;
                                } else {
                                    actionLabel = 'Open assignment';
                                }
                            } else if (role === 'parent') {
                                if (isUrgent) {
                                    actionLabel = 'See suggested next steps';
                                    ActionIcon = Sparkles;
                                } else {
                                    actionLabel = 'View details';
                                }
                            } else if (role === 'student') {
                                if (isUrgent) {
                                    actionLabel = 'Review quiz';
                                } else {
                                    actionLabel = 'Start assignment';
                                    ActionIcon = ArrowRight;
                                }
                            }

                            return (
                                <div key={item.id} className={`bg-white border border-[#EAEAEA] border-l-4 rounded-xl px-4 py-3 flex items-center gap-3 shadow-[0_8px_30px_rgb(0,0,0,0.04)] ${borderLeft}`}>
                                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${iconShellClass}`}>
                                        <EventIcon size={16} />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <h4 className="text-sm font-semibold text-slate-900 leading-snug">{itemTitle}</h4>
                                        {itemBody && <div className="text-sm text-slate-600 mt-1">{itemBody}</div>}
                                        <div className="text-xs text-slate-500 mt-0.5">{itemMeta}</div>
                                    </div>
                                    <div className="flex shrink-0 flex-col items-end gap-2">
                                        <button onClick={onNavigateToWork} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#EAE7DD] rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-sm">
                                            {ActionIcon && <ActionIcon size={12} className={role === 'parent' && isUrgent ? 'text-teal-600' : ''} />}
                                            {actionLabel}
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}

export function ClassworkTab({ classroomTopicGroups, onNavigateToWork, role = 'teacher', themeColor, themeAccent, theme, subject, currentClass }: any) {
    const resolvedTheme = resolveClassroomTheme({
        currentClass,
        theme,
        themeColor: themeColor ?? themeAccent,
        subject,
        role,
    });
    const themeStyles = resolveClassTheme(resolvedTheme.themeColor);
    const iconShellClass = 'bg-purple-500/10 text-purple-400 border border-purple-500/20';

    return (
        <div>
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h3 className="text-lg font-bold text-white tracking-tight">Classwork</h3>
                    <p className="text-sm text-gray-400 mt-1">Organized by topic.</p>
                </div>
                {role !== 'student' && (
                    <button onClick={onNavigateToWork} className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-gray-900/80 hover:bg-gray-800 border border-gray-700/80 text-gray-200 rounded-xl text-xs font-semibold transition-all duration-200 shadow-sm hover:border-purple-500/40">
                        <Plus size={14} className="text-purple-400" /> Create
                    </button>
                )}
            </div>

            {classroomTopicGroups.length === 0 ? (
                <div className="mt-5 bg-gray-900/40 border border-dashed border-gray-800 rounded-xl p-6 backdrop-blur-sm">
                    <p className="text-sm text-gray-400 font-medium">No classwork yet for this class.</p>
                </div>
            ) : (
                <div className="mt-6 space-y-7">
                    {classroomTopicGroups.map((group: any) => (
                        <section key={group.topicId}>
                            <div className="flex items-baseline gap-2 border-l-4 border-l-purple-500 pl-3">
                                <h4 className="text-base font-bold text-white tracking-tight">{group.topicName}</h4>
                                <span className="text-xs font-medium text-gray-400">· {group.items.length} items</span>
                            </div>
                            <div className="mt-3 grid grid-cols-1 gap-4">
                                {group.items.map((item: any) => {
                                    const isUrgent = hasUrgentStatus(item.status);
                                    return (
                                        <div key={item.id} className={`bg-gray-900/60 backdrop-blur-md border border-gray-800/80 hover:border-purple-500/40 transition-all duration-200 rounded-xl p-6 group hover:shadow-lg hover:shadow-purple-500/5 ${isUrgent ? 'border-l-4 border-l-rose-500' : ''}`}>
                                            <div className="flex flex-wrap items-start justify-between gap-3">
                                                <div className="min-w-0 flex items-start gap-3">
                                                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${iconShellClass}`}>
                                                        <ClipboardList size={18} />
                                                    </div>
                                                    <div className="min-w-0">
                                                        <span className="bg-purple-500/10 text-purple-400 border border-purple-500/20 text-xs font-semibold px-2.5 py-1 rounded-full uppercase tracking-wider inline-block mb-1.5">{item.type}</span>
                                                        <h5 className="text-lg font-bold text-white group-hover:text-purple-300 transition-colors truncate">{item.title}</h5>
                                                    </div>
                                                </div>
                                                <div className="flex flex-col items-end gap-1.5">
                                                    <div className={`text-xs ${isUrgent ? 'font-semibold text-rose-400' : 'text-gray-400'}`}>{item.dueDateRaw ? `Due ${item.dueLabel}` : 'No due date'}</div>
                                                </div>
                                            </div>
                                            <div className="border-t border-gray-800/80 mt-4 pt-4 flex items-center justify-between text-xs text-gray-400">
                                                <div className="flex items-center gap-2">
                                                    <Clock size={13} className="text-purple-400" />
                                                    <span>{item.dueDateRaw ? `Due ${item.dueLabel}` : 'No due date'}</span>
                                                </div>
                                                <div className="text-purple-400 group-hover:translate-x-1 transition-transform flex items-center gap-1 font-semibold">
                                                    <span>View Details</span>
                                                    <ArrowRight size={14} />
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </section>
                    ))}
                </div>
            )}
        </div>
    );
}

function getStatusGroup(status: string | undefined) {
    const value = String(status || '').toLowerCase();
    if (value.includes('overdue')) return 'Overdue';
    if (value.includes('due_soon') || value.includes('due soon')) return 'Due Soon';
    if (value.includes('completed')) return 'Completed';
    return 'Upcoming';
}

function StatusPill({ status }: { status: string }) {
    const value = String(status).toLowerCase();
    const className = value.includes('overdue')
        ? 'bg-rose-500/10 text-rose-400 border-rose-500/20 shadow-[0_0_12px_rgba(244,63,94,0.15)]'
        : value.includes('due_soon') || value.includes('due soon')
            ? 'bg-amber-500/10 text-amber-400 border-amber-500/20 shadow-[0_0_12px_rgba(245,158,11,0.15)]'
            : value.includes('completed')
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20 shadow-[0_0_12px_rgba(16,185,129,0.15)]'
                : 'bg-purple-500/10 text-purple-400 border-purple-500/20 shadow-[0_0_12px_rgba(168,85,247,0.15)]';

    return <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold tracking-wider uppercase ${className}`}>{status}</span>;
}

export function AssignmentsPracticeTab({
    assignments = [],
    practices = [],
    items,
    role = 'student',
}: {
    assignments?: any[];
    practices?: any[];
    items?: any[];
    role?: 'student' | 'teacher';
}) {
    const navigate = useNavigate();
    const [remindingStatus, setRemindingStatus] = useState<Record<string, 'idle' | 'loading' | 'success'>>({});

    const handleRemind = async (assignmentId: string) => {
        setRemindingStatus(prev => ({ ...prev, [assignmentId]: 'loading' }));
        
        // Simulate network delay for premium feel
        await new Promise(resolve => setTimeout(resolve, 600));
        
        setRemindingStatus(prev => ({ ...prev, [assignmentId]: 'success' }));
        toast.success("Success! A push notification has been sent to the class.", {
            style: {
                background: '#0f172a',
                color: '#fff',
                borderRadius: '12px',
                fontSize: '14px',
                fontWeight: 600
            },
            iconTheme: {
                primary: '#2dd4bf',
                secondary: '#0f172a',
            },
        });
    };

    const rawAssignments = Array.isArray(items) ? items : (Array.isArray(assignments) ? assignments : []);
    const rawPractices = Array.isArray(practices) ? practices : [];

    const workItems = [
        ...(rawAssignments || []).map((item) => ({ ...item, itemType: item.itemType || 'Assignment' })),
        ...(rawPractices || []).map((item) => ({ ...item, itemType: item.itemType || 'Practice' })),
    ];

    const grouped = workItems.reduce((acc: Record<string, any[]>, item) => {
        const status = role === 'student' ? (item.studentStatus || item.status) : item.status;
        const group = getStatusGroup(status);
        if (!acc[group]) acc[group] = [];
        acc[group].push(item);
        return acc;
    }, {});

    const defaultSections = ['Overdue', 'Due Soon', 'Upcoming', 'Completed'];
    const extraSections = Object.keys(grouped).filter(k => !defaultSections.includes(k));
    const sectionOrder = [...defaultSections, ...extraSections];

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h3 className="text-lg font-bold text-white tracking-tight">Assignments & Practice</h3>
                    <p className="text-sm text-gray-400 mt-1">Unified view of classwork and practice sets.</p>
                </div>
            </div>

            {sectionOrder.map((section) => {
                const items = grouped[section] || [];
                if (items.length === 0) return null;

                return (
                    <section key={section} className="space-y-4">
                        <div className="flex items-center gap-2">
                            <h4 className="text-sm font-bold uppercase tracking-wider text-gray-400">{section}</h4>
                            <span className="text-xs font-semibold px-2 py-0.5 bg-gray-800/80 rounded-full text-gray-300">{items.length}</span>
                        </div>

                        <div className="space-y-4">
                            {items.map((item) => {
                                const status = role === 'student' ? (item.studentStatus || item.status) : item.status;
                                const dueLabel = item.dueDate
                                    ? new Date(item.dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
                                    : 'No due date';

                                return (
                                    <article 
                                        key={item.id} 
                                        onClick={() => {
                                            if (role === 'student') {
                                                navigate(`/student/play/practice-general?assignmentId=${item.id}`);
                                            }
                                        }}
                                        className="bg-gray-900/60 backdrop-blur-md border border-gray-800/80 hover:border-purple-500/40 transition-all duration-200 rounded-xl p-6 group hover:shadow-lg hover:shadow-purple-500/5 cursor-pointer"
                                    >
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="min-w-0">
                                                <span className="bg-purple-500/10 text-purple-400 border border-purple-500/20 text-xs font-semibold px-2.5 py-1 rounded-full uppercase tracking-wider inline-block mb-1.5">{item.itemType}</span>
                                                <h5 className="text-lg font-bold text-white group-hover:text-purple-300 transition-colors truncate">{item.title}</h5>
                                                <p className="mt-0.5 text-xs text-gray-400">{item.topic}</p>
                                            </div>
                                            <div className="flex flex-col items-end gap-2 shrink-0" onClick={(e) => { if (role === 'teacher') e.stopPropagation(); }}>
                                                <StatusPill status={status} />
                                                {role === 'teacher' && (
                                                    <button 
                                                        onClick={() => handleRemind(item.id)}
                                                        disabled={remindingStatus[item.id] === 'loading' || remindingStatus[item.id] === 'success'}
                                                        className={`text-xs font-semibold px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 border ${
                                                            remindingStatus[item.id] === 'success'
                                                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30 shadow-sm'
                                                                : 'bg-purple-500/10 text-purple-400 border-purple-500/20 hover:bg-purple-500/20 hover:border-purple-500/40 disabled:opacity-50'
                                                        }`}
                                                    >
                                                        {remindingStatus[item.id] === 'loading' ? (
                                                            <>
                                                                <div className="w-3.5 h-3.5 border-2 border-purple-400 border-t-transparent rounded-full animate-spin shrink-0" />
                                                                Sending...
                                                            </>
                                                        ) : remindingStatus[item.id] === 'success' ? (
                                                            <>
                                                                ✨ Reminded
                                                            </>
                                                        ) : (
                                                            <>
                                                                🔔 Remind
                                                            </>
                                                        )}
                                                    </button>
                                                )}
                                            </div>
                                        </div>

                                        {item.needsAttention && (
                                            <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1 text-xs font-semibold text-rose-400 shadow-sm">
                                                <AlertCircle size={12} /> Needs attention
                                            </div>
                                        )}

                                        <div className="border-t border-gray-800/80 mt-4 pt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-gray-400">
                                            <div className="flex flex-wrap items-center gap-4">
                                                <div className="flex items-center gap-1.5 font-medium"><Clock size={13} className="text-purple-400" /> Due {dueLabel}</div>
                                                {role === 'teacher' ? (
                                                    <>
                                                        <div className="font-medium text-gray-300">Submitted {item.submittedCount}/{item.totalCount}</div>
                                                        <div className="font-medium text-gray-300">Avg score {item.averageScore ?? '--'}%</div>
                                                    </>
                                                ) : (
                                                    <>
                                                        <div className="font-medium text-gray-300">Your score {item.studentScore ?? '--'}%</div>
                                                        <div className="font-medium text-gray-300">{item.questionCount ? `${item.questionCount} questions` : item.statusLabel}</div>
                                                    </>
                                                )}
                                            </div>
                                            <div className="text-purple-400 group-hover:translate-x-1 transition-transform flex items-center gap-1 font-semibold">
                                                <span>{role === 'student' ? 'Start Mission' : 'View Details'}</span>
                                                <ArrowRight size={14} />
                                            </div>
                                        </div>
                                    </article>
                                );
                            })}
                        </div>
                    </section>
                );
            })}

            {workItems.length === 0 && (
                <div className="rounded-xl border border-dashed border-gray-800 bg-gray-900/40 p-6 text-center backdrop-blur-sm">
                    <p className="text-sm font-medium text-gray-400">No assignments or practice items yet.</p>
                </div>
            )}
        </div>
    );
}

export function PeopleTab({ currentClass, role = 'teacher', themeColor, themeAccent, theme, subject }: any) {
    const resolvedTheme = resolveClassroomTheme({
        currentClass,
        theme,
        themeColor: themeColor ?? themeAccent,
        subject,
        role,
    });
    const themeStyles = resolveClassTheme(resolvedTheme.themeColor);
    const students = currentClass?.students || mockStudents; // Fallback to mock data if empty
    return (
        <div className="space-y-8">
            <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-white tracking-tight">People</h3>
                <span className="text-xs font-semibold px-3 py-1 bg-gray-800/80 border border-gray-700/50 rounded-full text-gray-300 font-mono uppercase tracking-wider">{students?.length || 0} students</span>
            </div>
            
            <section className="space-y-3">
                <div className="flex items-center gap-2 border-b border-gray-800/80 pb-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400 font-mono">Teachers</h4>
                    <span className="text-[10px] font-mono text-gray-500">· 1</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                    <div className="bg-gray-900/60 backdrop-blur-md border border-gray-800/80 hover:border-purple-500/40 transition-all duration-200 rounded-xl p-4 flex items-center justify-between gap-3 group hover:shadow-lg hover:shadow-purple-500/5">
                        <div className="flex items-center gap-3 min-w-0">
                            <div className="p-0.5 rounded-full bg-gradient-to-tr from-purple-500 to-indigo-500 shrink-0">
                                <div className="w-10 h-10 rounded-full bg-gray-900 flex items-center justify-center text-white font-bold text-xs tracking-wider">
                                    {role !== 'student' ? 'ME' : 'TE'}
                                </div>
                            </div>
                            <div className="min-w-0">
                                <span className="font-bold text-white truncate block group-hover:text-purple-300 transition-colors">Mr. T. Explorer</span>
                                <span className="text-[11px] text-gray-400 truncate block">Lead Instructor</span>
                            </div>
                        </div>
                        <span className="bg-gray-800/80 text-gray-300 border border-gray-700/50 text-[10px] font-mono uppercase tracking-widest px-2 py-0.5 rounded shrink-0">Teacher</span>
                    </div>
                </div>
            </section>

            <section className="space-y-3">
                <div className="flex items-center justify-between border-b border-gray-800/80 pb-2">
                    <div className="flex items-center gap-2">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400 font-mono">Classmates</h4>
                        <span className="text-[10px] font-mono text-gray-500">· {students?.length || 0}</span>
                    </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                    {students?.map((student: any) => {
                        const initials = student.name ? student.name.split(' ').map((n: string) => n[0]).slice(0, 2).join('').toUpperCase() : 'ST';
                        return (
                            <div key={student.id} className="bg-gray-900/60 backdrop-blur-md border border-gray-800/80 hover:border-purple-500/40 transition-all duration-200 rounded-xl p-4 flex flex-col justify-between gap-3 group hover:shadow-lg hover:shadow-purple-500/5">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className="p-0.5 rounded-full bg-gradient-to-tr from-purple-500 to-indigo-500 shrink-0">
                                            <div className="w-10 h-10 rounded-full bg-gray-900 flex items-center justify-center text-white font-bold text-xs tracking-wider">
                                                {initials}
                                            </div>
                                        </div>
                                        <div className="min-w-0">
                                            <span className="font-bold text-white truncate block group-hover:text-purple-300 transition-colors">
                                                {student.name} {role === 'student' && student.id === 'demo-student-jordan' && "(You)"}
                                            </span>
                                            <span className="text-[11px] text-gray-400 truncate block">Student</span>
                                        </div>
                                    </div>
                                    <span className="bg-gray-800/80 text-gray-300 border border-gray-700/50 text-[10px] font-mono uppercase tracking-widest px-2 py-0.5 rounded shrink-0">Member</span>
                                </div>
                                {(student.participationLevel || student.riskFlag) && (
                                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-800/50">
                                        {student.participationLevel && (
                                            <span className={`inline-flex rounded text-[10px] font-mono uppercase tracking-widest px-2 py-0.5 ${
                                                student.participationLevel === 'high'
                                                    ? 'border border-emerald-500/20 bg-emerald-500/10 text-emerald-400'
                                                    : student.participationLevel === 'medium'
                                                        ? 'border border-amber-500/20 bg-amber-500/10 text-amber-400'
                                                        : 'border border-gray-700/50 bg-gray-800/80 text-gray-400'
                                            }`}>
                                                {student.participationLevel}
                                            </span>
                                        )}
                                        {student.riskFlag && (
                                            <span className="inline-flex rounded border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-mono uppercase tracking-widest text-rose-400">
                                                at risk
                                            </span>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            </section>
        </div>
    );
}

export function GradesTab({ currentClass, role = 'teacher', themeColor, subject }: any) {
    const themeStyles = getClassThemeVariants({
        subject: subject ?? currentClass?.subject,
        themeColor: themeColor ?? currentClass?.themeColor ?? 'teal',
    });
    const students = currentClass?.students || mockStudents;
    const assignments = [
        { id: 'a1', title: 'Fractions Quiz', score: '88%', status: 'Graded' },
        { id: 'a2', title: 'Algebra Homework', score: 'Pending', status: 'Submitted' },
        { id: 'a3', title: 'Geometry Intro', score: '--', status: 'Missing' }
    ];
    
    if (role === 'student') {
        return (
            <div className="flex flex-col gap-6">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <h3 className="text-lg font-bold text-white tracking-tight">Your Grades & Telemetry</h3>
                    <span className="text-xs font-mono uppercase tracking-wider text-purple-400 bg-purple-500/10 border border-purple-500/20 px-3 py-1 rounded-full">Overall: 88%</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="bg-gray-900/40 border border-gray-800 rounded-xl p-5 backdrop-blur-sm">
                        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider font-mono">Overall Average</p>
                        <p className="text-2xl font-bold mt-1 bg-clip-text text-transparent bg-gradient-to-r from-purple-400 to-indigo-400">88%</p>
                    </div>
                    <div className="bg-gray-900/40 border border-gray-800 rounded-xl p-5 backdrop-blur-sm">
                        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider font-mono">Completed Missions</p>
                        <p className="text-2xl font-bold mt-1 bg-clip-text text-transparent bg-gradient-to-r from-purple-400 to-indigo-400">12 / 14</p>
                    </div>
                    <div className="bg-gray-900/40 border border-gray-800 rounded-xl p-5 backdrop-blur-sm">
                        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider font-mono">Telemetry Status</p>
                        <p className="text-2xl font-bold mt-1 bg-clip-text text-transparent bg-gradient-to-r from-emerald-400 to-teal-400">Optimal</p>
                    </div>
                </div>
                
                <div className="bg-gray-900/60 backdrop-blur-md border border-gray-800/80 rounded-2xl shadow-lg overflow-hidden">
                    <div className="divide-y divide-gray-800/50">
                        {assignments.map(a => (
                            <div key={a.id} className="flex flex-wrap items-center justify-between p-5 hover:bg-gray-800/30 transition-colors group">
                                <div className="flex flex-col gap-1.5">
                                    <span className="font-bold text-white group-hover:text-purple-300 transition-colors">{a.title}</span>
                                    <span className={`text-[10px] font-mono uppercase tracking-widest px-2.5 py-0.5 rounded-full w-fit border ${
                                        a.status === 'Missing' ? 'bg-rose-500/10 text-rose-400 border-rose-500/20' :
                                        a.status === 'Submitted' ? 'bg-blue-500/10 text-blue-400 border-blue-500/20' :
                                        'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                    }`}>
                                        {a.status}
                                    </span>
                                </div>
                                <div className="text-right">
                                    <span className={`text-lg font-bold tabular-nums font-mono ${a.score !== '--' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-3 py-1 rounded-full text-sm' : 'text-gray-500'}`}>{a.score}</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h3 className="text-lg font-bold text-white tracking-tight">Classroom Gradebook & Telemetry</h3>
                <span className="text-xs font-mono uppercase tracking-wider text-purple-400 bg-purple-500/10 border border-purple-500/20 px-3 py-1 rounded-full">Live Sync Active</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-gray-900/40 border border-gray-800 rounded-xl p-5 backdrop-blur-sm">
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider font-mono">Class Average</p>
                    <p className="text-2xl font-bold mt-1 bg-clip-text text-transparent bg-gradient-to-r from-purple-400 to-indigo-400">74%</p>
                </div>
                <div className="bg-gray-900/40 border border-gray-800 rounded-xl p-5 backdrop-blur-sm">
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider font-mono">Active Learners</p>
                    <p className="text-2xl font-bold mt-1 bg-clip-text text-transparent bg-gradient-to-r from-purple-400 to-indigo-400">{students?.length || 0}</p>
                </div>
                <div className="bg-gray-900/40 border border-gray-800 rounded-xl p-5 backdrop-blur-sm">
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider font-mono">Submission Rate</p>
                    <p className="text-2xl font-bold mt-1 bg-clip-text text-transparent bg-gradient-to-r from-emerald-400 to-teal-400">92%</p>
                </div>
            </div>

            <div className="bg-gray-900/60 backdrop-blur-md border border-gray-800/80 rounded-2xl shadow-lg overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[600px]">
                    <thead>
                        <tr>
                            <th className="text-xs font-semibold text-gray-400 uppercase tracking-wider bg-gray-900/80 px-5 py-3.5 border-b border-gray-800 font-mono">Student</th>
                            {assignments.map(a => (
                                <th key={a.id} className="text-xs font-semibold text-gray-400 uppercase tracking-wider bg-gray-900/80 px-5 py-3.5 border-b border-gray-800 font-mono">{a.title}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-800/50">
                        {students?.map((s: any) => (
                            <tr key={s.id} className="hover:bg-gray-800/30 transition-colors group">
                                <td className="py-4 px-5 font-bold text-white group-hover:text-purple-300 transition-colors">{s.name}</td>
                                {assignments.map((a, idx) => {
                                    const displayScore = idx === 0 ? (s.score || '--') : idx === 1 ? 'Submitted' : '--';
                                    const isScore = displayScore.includes('%');
                                    return (
                                        <td key={a.id} className="py-4 px-5">
                                            {isScore ? (
                                                <span className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2.5 py-1 rounded-full text-xs font-semibold font-mono inline-block">
                                                    {displayScore}
                                                </span>
                                            ) : displayScore === 'Submitted' ? (
                                                <span className="bg-blue-500/10 text-blue-400 border border-blue-500/20 px-2.5 py-1 rounded-full text-xs font-semibold font-mono inline-block">
                                                    {displayScore}
                                                </span>
                                            ) : (
                                                <span className="text-gray-600 font-mono text-sm">--</span>
                                            )}
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

const mockStudents = [
    { id: 'demo-student-jordan', name: 'Jordan Lee', score: '58%', needsAttention: true },
    { id: 'demo-student-priya', name: 'Priya Nair', score: '62%', needsAttention: true },
    { id: 'demo-student-alex', name: 'Alex Chen', score: '70%', needsAttention: false },
    { id: 'demo-student-alice', name: 'Alice Adams', score: '92%', needsAttention: false },
    { id: 'demo-student-bob', name: 'Bob Barnett', score: '88%', needsAttention: false },
];