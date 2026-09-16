import React, { useState, useEffect } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import * as dataService from '../services/dataService';
import { SectionSkeleton } from '../components/ui/SectionStates';
import { inferClassTheme } from '../lib/classTheme';
import { useDemoMode } from '../hooks/useDemoMode';
import { demoStudentClasses, demoStudentName } from '../demo/demoStudentScenarioA';

import {
    ClassroomHeader,
    ClassroomTabs,
    StreamLayout,
    AssignmentsPracticeTab,
    PeopleTab,
    GradesTab
} from '../components/classroom/ClassroomComponents';
import { ClassroomBreadcrumb } from '../components/layout/ClassroomBreadcrumb';
import { API_BASE } from '../config/api';

type ClassroomTab = 'stream' | 'classwork' | 'people' | 'grades';
const VALID_TABS: ClassroomTab[] = ['stream', 'classwork', 'people', 'grades'];

export default function StudentClassroomPage() {
    const { id, classId } = useParams<{ id?: string; classId?: string }>();
    const effectiveId = classId || id;
    const [searchParams, setSearchParams] = useSearchParams();
    const navigate = useNavigate();
    const { currentUser, login } = useAuth();
    const isDemo = useDemoMode();

    const [classData, setClassData] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [currentClass, setCurrentClass] = useState<any>(null);
    const [streamItems, setStreamItems] = useState<dataService.ClassroomStreamItemMock[]>([]);
    const [assignments, setAssignments] = useState<dataService.ClassroomAssignmentMock[]>([]);
    const [practices, setPractices] = useState<dataService.ClassroomPracticeMock[]>([]);
    const [people, setPeople] = useState<dataService.ClassroomPersonMock[]>([]);

    // Using simple mock state for UI responsiveness
    const [isComposerOpen, setIsComposerOpen] = useState(false);
    const [isComposerAIMode, setIsComposerAIMode] = useState(false);
    const [composerText, setComposerText] = useState("");
    const [teacherAnnouncements, setTeacherAnnouncements] = useState<any[]>([]);

    // Ensure demo user is "logged in" for backend headers (but don't persist to localStorage)
    useEffect(() => {
        if (isDemo && (currentUser?.id !== 'student_1' || currentUser?.role !== 'student') && typeof login === 'function') {
            login('student', undefined, false);
        }
    }, [isDemo, currentUser, login]);

    const rawTab = (searchParams.get('tab') || '').toLowerCase();
    const activeTab: ClassroomTab = VALID_TABS.includes(rawTab as ClassroomTab)
        ? (rawTab as ClassroomTab)
        : 'stream';

    const handleTabChange = (tab: ClassroomTab) => {
        const next = new URLSearchParams(searchParams);
        next.set('tab', tab);
        setSearchParams(next, { replace: true });
    };

    useEffect(() => {
        const loadClassData = async () => {
            setLoading(true);
            try {
                let fetchedClass: any = null;

                // 1. Fetch from backend API /api/classes/:id
                if (effectiveId) {
                    try {
                        const res = await fetch(`${API_BASE}/classes/${effectiveId}`, {
                            headers: dataService.getAuthHeaders(),
                        });
                        if (res.ok) {
                            const resData = await res.json();
                            fetchedClass = resData.data || resData;
                        }
                    } catch (e) {
                        console.warn('API fetch for class failed:', e);
                    }
                }

                // 3. Fallback to getStudentClasses / demoStudentClasses
                if (!fetchedClass) {
                    let classes: any[] = [];
                    if (isDemo) {
                        classes = demoStudentClasses;
                    } else {
                        try {
                            classes = await dataService.getStudentClasses();
                        } catch (err) {
                            if (err instanceof dataService.RedirectError) {
                                navigate(err.to);
                                return;
                            }
                        }
                    }
                    fetchedClass = classes.find(c => c.id === effectiveId);
                }

                // 4. Default fallback if still null (demo mode only)
                if (!fetchedClass && isDemo) {
                    fetchedClass = {
                        id: effectiveId,
                        name: effectiveId === 'demo-class-2' ? 'Sec 1 Science' : 'Sec 3 Mathematics',
                        subject: effectiveId === 'demo-class-2' ? 'Science' : 'Mathematics',
                        teacherName: 'Mr. Michael Lee',
                        joinCode: 'X7B9Q2M',
                        enrolledAt: new Date().toISOString(),
                    };
                }

                if (fetchedClass) {
                    try {
                        const saved = localStorage.getItem('elora.classSettings');
                        if (saved) {
                            const overrides = JSON.parse(saved);
                            if (overrides[fetchedClass.id]) {
                                fetchedClass = { ...fetchedClass, ...overrides[fetchedClass.id] };
                            }
                        }
                    } catch (e) {
                        console.error('Failed to parse class settings', e);
                    }

                    setClassData(fetchedClass);
                    setCurrentClass(fetchedClass);

                    const classroomMockData = await dataService.getStudentClassroomMockData(fetchedClass.id);
                    setStreamItems(classroomMockData.streamItems);
                    setPractices(classroomMockData.practices);
                    setPeople(classroomMockData.people);

                    try {
                        const res = await fetch(`${API_BASE}/assignments?role=student&classId=${encodeURIComponent(fetchedClass.id)}`, {
                            headers: dataService.getAuthHeaders(),
                        });
                        if (res.ok) {
                            const json = await res.json();
                            const rawData = json.data || json;
                            const allAssignments = Array.isArray(rawData) ? rawData : (Array.isArray(json) ? json : []);
                            // Force client-side filtering to guarantee accuracy
                            const thisClassAssignments = allAssignments.filter((a: any) =>
                                !a.class_id || !a.classId || a.class_id === fetchedClass.id || a.classId === fetchedClass.id
                            );
                            const formattedAssignments: dataService.ClassroomAssignmentMock[] = thisClassAssignments.map((item: any) => {
                                const itemStatus: dataService.ClassroomWorkStatus = (item.student_submission_status === 'submitted' || item.status === 'submitted' || item.status === 'completed' || item.attempt_status === 'submitted') ? 'completed' : 'upcoming';
                                return {
                                    id: item.id,
                                    classId: item.class_id || item.classId || fetchedClass.id,
                                    className: item.class_name || item.className || fetchedClass.name,
                                    title: item.title,
                                    topic: item.subject || item.topic || fetchedClass.subject || 'General',
                                    dueDate: item.due_date || item.dueDate,
                                    status: itemStatus,
                                    statusLabel: itemStatus === 'completed' ? 'SUBMITTED' : 'ASSIGNED',
                                    submittedCount: item.submittedCount || 0,
                                    totalCount: item.totalCount || 1,
                                    averageScore: item.averageScore || null,
                                    needsAttention: item.needsAttention || false,
                                    studentStatus: itemStatus,
                                    questionCount: Array.isArray(item.questions) ? item.questions.length : (item.questionCount || 0),
                                    questions: item.questions,
                                    attemptId: item.attempt_id || item.attemptId,
                                };
                            });
                            setAssignments(formattedAssignments.length > 0 ? formattedAssignments : (isDemo ? classroomMockData.assignments : []));
                        } else {
                            setAssignments(isDemo ? classroomMockData.assignments : []);
                        }
                    } catch (err) {
                        console.warn('Failed to fetch assignments for classroom:', err);
                        setAssignments(isDemo ? classroomMockData.assignments : []);
                    }
                } else {
                    setClassData(null);
                    setCurrentClass(null);
                    setStreamItems([]);
                    setPractices([]);
                    setPeople([]);
                    setAssignments([]);
                }

            } catch (err: any) {
                console.error('Failed to load classroom data:', err);
                if (!isDemo && err?.status === 401) {
                    navigate('/login');
                }
            } finally {
                setLoading(false);
            }
        };

        loadClassData();
    }, [effectiveId, isDemo, navigate]);

    const currentTheme = currentClass ? inferClassTheme(currentClass) : undefined;
    const classroomUpcoming = [...assignments, ...practices].slice(0, 4);

    const classroomPeople = people.filter((person) => person.role === 'student');
    const currentClassWithPeople = { ...currentClass, students: classroomPeople };

    if (!loading && !classData && !currentClass) {
        return (
            <div className="max-w-[1400px] mx-auto px-4 lg:px-8 py-16 text-center">
                <div className="bg-white p-8 rounded-2xl border border-slate-200 max-w-md mx-auto shadow-sm">
                    <h2 className="text-xl font-bold text-slate-800 mb-2">Class Not Found</h2>
                    <p className="text-slate-600 text-sm mb-6">
                        We couldn&apos;t find this class or you may not be enrolled yet.
                    </p>
                    <button
                        onClick={() => navigate(isDemo ? '/student/demo/classes' : '/student/classes')}
                        className="px-5 py-2.5 bg-[#68507B] hover:bg-[#5a456a] text-white rounded-xl text-sm font-semibold transition-colors cursor-pointer"
                    >
                        Return to Classes
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="max-w-[1400px] mx-auto px-4 lg:px-8 py-6 pb-24 w-full">
            {loading ? (
                <SectionSkeleton rows={3} />
            ) : (
                <div className="flex flex-col">
                    <ClassroomBreadcrumb
                        items={[
                            { label: 'Classes', href: isDemo ? '/student/demo/classes' : '/student/classes' },
                            { label: classData?.name || currentClass?.name || 'Loading Class...' },
                        ]}
                    />

                    <div className="flex flex-col">
                        <ClassroomHeader
                            currentClass={classData || currentClass}
                            classroomTitle={classData?.name || currentClass?.name || 'Loading Class...'}
                            role="student"
                            leftUtilityBadge={classData?.subject || currentClass?.subject || 'Classroom'}
                            rightUtilityBadge="Progress"
                            themeColor="teal"
                            bannerStyle={currentTheme?.bannerStyle}
                            playfulBackground={currentTheme?.playfulBackground}
                        />

                        <ClassroomTabs
                            activeTab={activeTab}
                            onTabChange={handleTabChange}
                            themeColor="teal"
                            bannerStyle={currentTheme?.bannerStyle}
                            subject={currentClass?.subject}
                            currentClass={currentClass}
                            role="student"
                        />
                    </div>

                    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] gap-6 items-start mt-6">
                        <aside className="space-y-6 xl:sticky xl:top-6">
                            <section className="bg-white border border-[#EAEAEA] rounded-xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] overflow-hidden">
                                <div className="px-4 py-3 border-b border-[#EAEAEA] bg-slate-50/40">
                                    <p className="text-[11px] font-medium uppercase tracking-widest text-slate-500">Due Soon</p>
                                    <h3 className="mt-1 text-base font-semibold tracking-tight text-slate-900">Upcoming</h3>
                                </div>

                                <div className="divide-y divide-slate-100">
                                    {classroomUpcoming.length > 0 ? classroomUpcoming.map((item) => {
                                        const dueText = 'dueDate' in item && item.dueDate ? new Date(item.dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : 'Soon';
                                        const isUrgent = String(item.studentStatus || item.status || '').toLowerCase().includes('overdue');
                                        const itemLabel = 'questionCount' in item ? 'Practice' : 'Assignment';

                                        return (
                                            <button
                                                key={item.id}
                                                onClick={() => handleTabChange('classwork')}
                                                className="w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors"
                                            >
                                                <p className="text-[11px] font-medium uppercase tracking-widest text-slate-500">{itemLabel}</p>
                                                <p className="text-sm font-semibold text-slate-900 mt-1 truncate">{item.title}</p>
                                                <p className={`text-sm mt-1 ${isUrgent ? 'font-semibold text-[#9F1239]' : 'text-slate-500'}`}>
                                                    Due {dueText}
                                                </p>
                                            </button>
                                        );
                                    }) : (
                                        <div className="px-4 py-6 text-center">
                                            <p className="text-sm font-medium text-slate-700">No upcoming tasks</p>
                                        </div>
                                    )}
                                </div>
                            </section>
                        </aside>

                        <section className="w-full max-w-[800px] xl:justify-self-end bg-white border border-[#EAEAEA] rounded-xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-4 lg:p-6">
                            {activeTab === 'stream' ? (
                                <StreamLayout
                                    role="student"
                                    isComposerOpen={isComposerOpen}
                                    setIsComposerOpen={setIsComposerOpen}
                                    isComposerAIMode={isComposerAIMode}
                                    setIsComposerAIMode={setIsComposerAIMode}
                                    composerText={composerText}
                                    setComposerText={setComposerText}
                                    teacherAnnouncements={teacherAnnouncements}
                                    setTeacherAnnouncements={setTeacherAnnouncements}
                                    displayName={currentUser?.name || 'Student'}
                                    classroomStreamItems={streamItems}
                                    onNavigateToWork={() => handleTabChange('classwork')}
                                    themeColor="teal"
                                    bannerStyle={currentTheme?.bannerStyle}
                                    playfulBackground={currentTheme?.playfulBackground}
                                    subject={currentClass?.subject}
                                    currentClass={currentClass}
                                />
                            ) : (
                                <>
                                    {activeTab === 'classwork' && (
                                        <AssignmentsPracticeTab role="student" assignments={assignments} practices={practices} />
                                    )}

                                    {activeTab === 'people' && (
                                        <PeopleTab role="student" currentClass={currentClassWithPeople} />
                                    )}

                                    {activeTab === 'grades' && (
                                        <GradesTab
                                            role="student"
                                            currentClass={currentClass}
                                            themeColor="teal"
                                            bannerStyle={currentTheme?.bannerStyle}
                                            subject={currentClass?.subject}
                                        />
                                    )}
                                </>
                            )}
                        </section>
                    </div>
                </div>
            )}
        </div>
    );
}
