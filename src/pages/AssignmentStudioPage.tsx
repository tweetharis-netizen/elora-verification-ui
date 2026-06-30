import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AssignmentCanvas } from '../components/assignments/AssignmentCanvas';
import type { GeneratedQuestion } from '../services/assignmentGenerator';
import * as dataService from '../services/dataService';
import { useDemoMode } from '../hooks/useDemoMode';

export default function AssignmentStudioPage({ embeddedInShell }: { embeddedInShell?: boolean }) {
    const location = useLocation();
    const navigate = useNavigate();
    const isDemo = useDemoMode();

    const { intent, generatedQuestions, className } = (location.state || {}) as {
        intent?: string;
        generatedQuestions?: GeneratedQuestion[];
        className?: string;
    };

    // If no state (e.g. direct navigation), fallback
    const safeIntent = intent || 'New Assignment Draft';
    const safeQuestions = generatedQuestions || [
        {
            id: 'mock-1',
            questionText: 'Analyze the core principles of this topic.',
            rubricCriteria: 'Award points for clear explanation and accurate details.'
        }
    ];
    const safeClassName = className || 'Class';

    const handleBack = () => {
        navigate(isDemo ? '/teacher/demo/assignments' : '/teacher/assignments');
    };

    const handlePublish = async (finalQuestions: GeneratedQuestion[], finalTitle: string) => {
        try {
            // Usually we'd map our generated questions to GamePack structure
            // For now, we simulate publishing by creating a dummy game pack 
            // and assigning it.
            const pack = await dataService.generateGamePack({
                topic: finalTitle,
                level: safeClassName,
                questionCount: finalQuestions.length,
                difficulty: 'mixed'
            });

            await dataService.createTeacherAssignment({
                classId: 'mock-class-id', // Would lookup real ID based on safeClassName
                gamePackId: pack.id,
                title: finalTitle,
                dueDate: new Date(Date.now() + 86400000).toISOString(),
                description: 'Generated via Assignment Studio'
            });

            navigate(isDemo ? '/teacher/demo/assignments' : '/teacher/assignments');
        } catch (err) {
            console.error("Failed to publish assignment", err);
            // Even if it fails, go back to dashboard in demo
            navigate(isDemo ? '/teacher/demo/assignments' : '/teacher/assignments');
        }
    };

    return (
        <div className={`min-h-screen bg-slate-50 ${embeddedInShell ? 'pt-0' : ''}`}>
            <AssignmentCanvas
                intent={safeIntent}
                className={safeClassName}
                initialQuestions={safeQuestions}
                onBack={handleBack}
                onPublish={handlePublish}
            />
        </div>
    );
}
