import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { getTeacherClasses, RedirectError } from '../services/dataService';
import { useAuth } from '../auth/AuthContext';

export interface ClassOption {
    id: string;
    name: string;
    subject?: string;
    level?: string;
    [key: string]: any;
}

type AssignmentContextType = {
    selectedClassId: string | null;
    setSelectedClassId: (id: string | null) => void;
    classes: ClassOption[];
    isLoadingClasses: boolean;
    draftData: any | null;
    setDraftData: (data: any | null) => void;
    reScopeRequested: boolean;
    setReScopeRequested: (val: boolean) => void;
};

const AssignmentContext = createContext<AssignmentContextType | undefined>(undefined);

export const AssignmentProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { currentUser, role } = useAuth();
    const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
    const [classes, setClasses] = useState<ClassOption[]>([]);
    const [isLoadingClasses, setIsLoadingClasses] = useState(false);
    const [draftData, setDraftData] = useState<any | null>(null);
    const [reScopeRequested, setReScopeRequested] = useState(false);

    useEffect(() => {
        let isMounted = true;
        const activeRole = role || currentUser?.role;

        if (!currentUser || activeRole !== 'teacher') {
            setClasses([]);
            setSelectedClassId(null);
            setIsLoadingClasses(false);
            return;
        }

        const fetchClasses = async () => {
            setIsLoadingClasses(true);
            try {
                const data = await getTeacherClasses();
                if (isMounted) {
                    setClasses(data.map((c: any) => ({
                        id: c.id,
                        name: c.name,
                        subject: c.subject,
                        level: c.grade
                    })));
                }
            } catch (err) {
                if (err instanceof RedirectError) {
                    // Expected on public routes (e.g., /login) before auth is established.
                    return;
                }
                console.error("Failed to fetch classes for AssignmentContext:", err);
            } finally {
                if (isMounted) setIsLoadingClasses(false);
            }
        };

        fetchClasses();

        return () => {
            isMounted = false;
        };
    }, [currentUser?.id, role, currentUser?.role]);

    return (
        <AssignmentContext.Provider 
            value={{ 
                selectedClassId, 
                setSelectedClassId, 
                classes, 
                isLoadingClasses, 
                draftData, 
                setDraftData,
                reScopeRequested,
                setReScopeRequested
            }}
        >
            {children}
        </AssignmentContext.Provider>
    );
};

export const useAssignmentContext = () => {
    const context = useContext(AssignmentContext);
    if (!context) {
        throw new Error('useAssignmentContext must be used within an AssignmentProvider');
    }
    return context;
};
