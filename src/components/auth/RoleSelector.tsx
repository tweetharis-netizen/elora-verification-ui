import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth, UserRole } from '../../auth/AuthContext';
import { Users, BookOpen, Shield, Sparkles, CheckCircle2 } from 'lucide-react';
import { motion } from 'framer-motion';

interface RoleSelectorProps {
    onSelect: (role: UserRole) => void;
}

const ALL_ROLES: UserRole[] = ['teacher', 'student', 'parent'];

export function RoleSelector({ onSelect }: RoleSelectorProps) {
    const { currentUser, switchRole, setRole, role: activeRole } = useAuth();
    const navigate = useNavigate();

    const rolesToDisplay = (currentUser?.roles && currentUser.roles.length > 1)
        ? currentUser.roles
        : ALL_ROLES;

    const handleSelect = async (selectedRole: UserRole) => {
        sessionStorage.setItem('elora_session_role_selected', 'true');
        if (typeof switchRole === 'function') {
            switchRole(selectedRole);
        }
        if (typeof setRole === 'function') {
            try {
                await setRole(selectedRole);
            } catch {
                // Ignore silent profile sync errors
            }
        }
        onSelect(selectedRole);
        navigate(`/${selectedRole}/dashboard`, { replace: true });
    };

    const getRoleDetails = (role: UserRole) => {
        switch (role) {
            case 'teacher':
                return {
                    icon: Users,
                    label: 'Teacher',
                    tagline: 'Lesson plans, missions, and class analytics',
                    color: 'text-accent-orange',
                    bg: 'bg-accent-orange/20',
                    border: 'border-accent-orange/30',
                    activeRing: 'ring-accent-orange/50',
                };
            case 'student':
                return {
                    icon: BookOpen,
                    label: 'Student',
                    tagline: 'Socratic learning, homework help, and missions',
                    color: 'text-accent-green',
                    bg: 'bg-accent-green/20',
                    border: 'border-accent-green/30',
                    activeRing: 'ring-accent-green/50',
                };
            case 'parent':
                return {
                    icon: Shield,
                    label: 'Parent',
                    tagline: 'Child progress, learning insights, and guidance',
                    color: 'text-accent-pink',
                    bg: 'bg-accent-pink/20',
                    border: 'border-accent-pink/30',
                    activeRing: 'ring-accent-pink/50',
                };
        }
    };

    const displayName = currentUser?.name?.split(' ')[0] || 'there';
    const currentActiveRole = activeRole || currentUser?.role || 'teacher';

    return (
        <div className="fixed inset-0 z-[100] bg-neutral-950/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 16 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 0.25, ease: 'easeOut' }}
                className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl max-w-md w-full p-6 sm:p-8 border border-slate-200 dark:border-slate-800"
            >
                <div className="text-center mb-6">
                    <div className="w-12 h-12 rounded-2xl bg-elora-400/10 dark:bg-elora-400/20 text-elora-400 flex items-center justify-center mx-auto mb-4 border border-elora-400/20">
                        <Sparkles className="w-6 h-6 text-elora-400 dark:text-elora-200" />
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-serif text-slate-900 dark:text-white mb-2">
                        Welcome back, {displayName}
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                        Please select or confirm your role for this session to continue to your dashboard.
                    </p>
                </div>

                <div className="grid gap-3 mb-2">
                    {rolesToDisplay.map((roleKey) => {
                        const details = getRoleDetails(roleKey);
                        const Icon = details.icon;
                        const isCurrent = currentActiveRole === roleKey;

                        return (
                            <button
                                key={roleKey}
                                onClick={() => handleSelect(roleKey)}
                                className={`group flex items-center gap-4 p-4 rounded-2xl border transition-all text-left relative ${
                                    isCurrent
                                        ? `border-slate-400 dark:border-slate-600 bg-slate-50 dark:bg-slate-800/80 shadow-sm ring-2 ${details.activeRing}`
                                        : `${details.border} hover:bg-slate-50 dark:hover:bg-slate-800/50 hover:border-slate-300 dark:hover:border-slate-700`
                                } hover:-translate-y-0.5 active:translate-y-0`}
                            >
                                <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${details.bg} ${details.color} transition-transform group-hover:scale-105`}>
                                    <Icon className="w-6 h-6" />
                                </div>
                                <div className="flex-1 min-w-0 pr-2">
                                    <div className="flex items-center gap-2">
                                        <h3 className="font-bold text-base text-slate-900 dark:text-white">{details.label}</h3>
                                        {isCurrent && (
                                            <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                                                Active
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{details.tagline}</p>
                                </div>
                                <div className="text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-200 shrink-0">
                                    <CheckCircle2 className={`w-5 h-5 ${isCurrent ? 'text-elora-400 dark:text-elora-200' : 'opacity-30 group-hover:opacity-100'}`} />
                                </div>
                            </button>
                        );
                    })}
                </div>
            </motion.div>
        </div>
    );
}
