import React, { createContext, useContext, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AuthContext, CurrentUser, UserRole } from '../auth/AuthContext';

export interface CompositionMetrics {
  studentId: string;
  studentName: string;
  authenticityScore: number;
  socraticInterlocks: number;
  pasteEvents: number;
  activeMinutes: number;
  status: 'Verified' | 'Review Required';
}

export interface ParentDigest {
  independenceRatio: number;
  deepWorkMinutes: number;
  socraticInterlocksCount: number;
}

interface DemoContextType {
  teacherGrid: CompositionMetrics[];
  parentDigest: ParentDigest;
  mockClasses: Array<{ id: string; name: string }>;
  simulatePlagiarism: () => void;
  triggerSocraticInterlock: () => void;
}

const DemoContext = createContext<DemoContextType | undefined>(undefined);

export const DemoProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [teacherGrid, setTeacherGrid] = useState<CompositionMetrics[]>([
    {
      studentId: 'student_1',
      studentName: 'Leo Jenkins',
      authenticityScore: 98,
      socraticInterlocks: 0,
      pasteEvents: 0,
      activeMinutes: 45,
      status: 'Verified'
    },
    {
      studentId: 'student_2',
      studentName: 'Jordan Vance',
      authenticityScore: 95,
      socraticInterlocks: 1,
      pasteEvents: 2,
      activeMinutes: 60,
      status: 'Verified'
    },
    {
      studentId: 'student_3',
      studentName: 'Alex Mercer',
      authenticityScore: 92,
      socraticInterlocks: 0,
      pasteEvents: 0,
      activeMinutes: 30,
      status: 'Verified'
    },
    {
      studentId: 'student_4',
      studentName: 'Priya Kumar',
      authenticityScore: 89,
      socraticInterlocks: 2,
      pasteEvents: 1,
      activeMinutes: 50,
      status: 'Verified'
    }
  ]);

  const [parentDigest, setParentDigest] = useState<ParentDigest>({
    independenceRatio: 85,
    deepWorkMinutes: 45,
    socraticInterlocksCount: 3
  });

  const [mockClasses] = useState([
    { id: 'c1', name: 'BioTech 101' },
    { id: 'c2', name: 'AP Physics' },
    { id: 'c3', name: 'Literature' }
  ]);

  const simulatePlagiarism = () => {
    setTeacherGrid((prev) =>
      prev.map((s) => {
        if (s.studentId === 'student_3') {
          return {
            ...s,
            authenticityScore: 12,
            status: 'Review Required',
            pasteEvents: 800
          };
        }
        return s;
      })
    );
  };

  const triggerSocraticInterlock = () => {
    // Increment for Leo Jenkins (student_1)
    setTeacherGrid((prev) =>
      prev.map((s) => {
        if (s.studentId === 'student_1') {
          return {
            ...s,
            socraticInterlocks: s.socraticInterlocks + 1
          };
        }
        return s;
      })
    );
    // Increment Parent Digest count
    setParentDigest((prev) => ({
      ...prev,
      socraticInterlocksCount: prev.socraticInterlocksCount + 1
    }));
  };

  return (
    <DemoContext.Provider
      value={{
        teacherGrid,
        parentDigest,
        mockClasses,
        simulatePlagiarism,
        triggerSocraticInterlock
      }}
    >
      {children}
    </DemoContext.Provider>
  );
};

export const useDemoState = () => {
  return useContext(DemoContext) ?? null;
};

export const DemoAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();

  let role: UserRole = 'student';
  if (location.pathname.includes('/teacher')) {
    role = 'teacher';
  } else if (location.pathname.includes('/parent')) {
    role = 'parent';
  }

  const currentUser: CurrentUser = {
    id: `demo_${role}_id`,
    name: `Demo ${role.charAt(0).toUpperCase() + role.slice(1)}`,
    role: role,
    preferredName: `Demo ${role.charAt(0).toUpperCase() + role.slice(1)}`,
    assistantName: 'Elora',
  };

  const mockAuthValue = {
    currentUser,
    supabaseUser: null,
    isAuthLoading: false,
    isVerified: true,
    isGuest: true,
    role: role,
    login: () => Promise.resolve(currentUser),
    establishSession: () => currentUser,
    setRole: () => Promise.resolve(),
    updateProfile: () => {},
    logout: () => Promise.resolve(),
    googleSignIn: () => Promise.resolve(),
    mockVerify: () => {},
    switchRole: () => {},
  };

  return (
    <AuthContext.Provider value={mockAuthValue}>
      {children}
    </AuthContext.Provider>
  );
};
