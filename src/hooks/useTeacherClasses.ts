import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import * as dataService from '../services/dataService';

export type TeacherClass = dataService.TeacherClass & { description?: string };

type TeacherClassesResult = {
  data: TeacherClass[];
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  addClass: (cls: Omit<TeacherClass, 'id'>) => void;
  updateClass: (id: string, updates: Partial<TeacherClass>) => void;
  deleteClass: (id: string) => void;
};

const STORAGE_KEY = 'elora_classes';

export function useTeacherClasses(): TeacherClassesResult {
  const { currentUser } = useAuth();
  const [data, setData] = useState<TeacherClass[]>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchClasses = useCallback(async () => {
    if (!currentUser || currentUser.role !== 'teacher') {
      setData([]);
      setError(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        setData(JSON.parse(stored));
      } else {
        setData([]);
      }
      setError(null);
    } catch (err: unknown) {
      setError('Failed to load classes');
    } finally {
      setIsLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    void fetchClasses();
  }, [fetchClasses]);

  useEffect(() => {
    const handleStorageChange = () => {
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
          setData(JSON.parse(stored));
        } else {
          setData([]);
        }
      } catch (err) {
        console.error('Failed to parse classes from storage', err);
      }
    };

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('elora_classes_updated', handleStorageChange);

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('elora_classes_updated', handleStorageChange);
    };
  }, []);

  const addClass = useCallback((cls: Omit<TeacherClass, 'id'>) => {
    const newClass: TeacherClass = {
      ...cls,
      id: crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(),
    };
    setData(prev => {
      const next = [...prev, newClass];
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event('elora_classes_updated'));
      return next;
    });
  }, []);

  const updateClass = useCallback((id: string, updates: Partial<TeacherClass>) => {
    setData(prev => {
      const next = prev.map(c => c.id === id ? { ...c, ...updates } : c);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event('elora_classes_updated'));
      return next;
    });
  }, []);

  const deleteClass = useCallback((id: string) => {
    setData(prev => {
      const next = prev.filter(c => c.id !== id);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event('elora_classes_updated'));
      return next;
    });
  }, []);

  return {
    data,
    isLoading,
    error,
    refetch: fetchClasses,
    addClass,
    updateClass,
    deleteClass,
  };
}
