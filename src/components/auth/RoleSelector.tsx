import React from 'react';
import { useAuth, UserRole } from '../../auth/AuthContext';
import { Users, BookOpen, Shield } from 'lucide-react';
import { motion } from 'framer-motion';

interface RoleSelectorProps {
    onSelect: (role: UserRole) => void;
}

export function RoleSelector({ onSelect }: RoleSelectorProps) {
    const { currentUser, switchRole } = useAuth();

    if (!currentUser || !currentUser.roles || currentUser.roles.length <= 1) {
        return null;
    }

    const handleSelect = (role: UserRole) => {
        switchRole(role);
        onSelect(role);
    };

    const getRoleDetails = (role: UserRole) => {
        switch (role) {
            case 'teacher':
                return { icon: Users, label: 'Teacher', color: 'text-accent-orange', bg: 'bg-accent-orange/20', border: 'border-accent-orange/20' };
            case 'student':
                return { icon: BookOpen, label: 'Student', color: 'text-accent-green', bg: 'bg-accent-green/20', border: 'border-accent-green/20' };
            case 'parent':
                return { icon: Shield, label: 'Parent', color: 'text-accent-pink', bg: 'bg-accent-pink/20', border: 'border-accent-pink/20' };
        }
    };

    return (
        <div className="fixed inset-0 z-[100] bg-[#2D213F]/90 backdrop-blur-sm flex items-center justify-center p-4">
            <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-8"
            >
                <h2 className="text-3xl font-bold text-gray-900 mb-2 text-center">
                    Welcome back, {currentUser.name.split(' ')[0]}
                </h2>
                <p className="text-gray-600 mb-8 text-center">
                    You have access to multiple roles. Please select how you'd like to sign in for this session.
                </p>

                <div className="grid gap-4">
                    {currentUser.roles.map((role) => {
                        const details = getRoleDetails(role);
                        const Icon = details.icon;
                        return (
                            <button
                                key={role}
                                onClick={() => handleSelect(role)}
                                className={`flex items-center gap-4 p-4 rounded-xl border \${details.border} hover:bg-slate-50 transition-all hover:-translate-y-1`}
                            >
                                <div className={`w-12 h-12 rounded-xl flex items-center justify-center \${details.bg} \${details.color}`}>
                                    <Icon className="w-6 h-6" />
                                </div>
                                <div className="text-left">
                                    <h3 className="font-bold text-lg text-gray-900">{details.label}</h3>
                                    <p className="text-sm text-gray-500">Continue to {details.label} dashboard</p>
                                </div>
                            </button>
                        );
                    })}
                </div>
            </motion.div>
        </div>
    );
}
