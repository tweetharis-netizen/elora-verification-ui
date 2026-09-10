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
  const [data, setData] = useState<TeacherClass[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchClasses = useCallback(async () => {
    setIsLoading(true);
    try {
      const serverClasses = await dataService.getTeacherClasses();
      if (Array.isArray(serverClasses)) {
        setData(serverClasses);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(serverClasses));
        setError(null);
        return;
      }
    } catch (err: unknown) {
      setError('Failed to load classes');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchClasses();
  }, [fetchClasses, currentUser?.id]);

  useEffect(() => {
    window.addEventListener('elora_classes_updated', fetchClasses);

    return () => {
      window.removeEventListener('elora_classes_updated', fetchClasses);
    };
  }, [fetchClasses]);

  const addClass = useCallback((cls: Omit<TeacherClass, 'id'>) => {
    // Note: addClass should be replaced with API calls in the components, and then followed by refetch()
    console.warn('addClass in useTeacherClasses is deprecated, use dataService.createTeacherClass then refetch');
  }, []);

  const updateClass = useCallback((id: string, updates: Partial<TeacherClass>) => {
    console.warn('updateClass in useTeacherClasses is deprecated, use dataService then refetch');
  }, []);

  const deleteClass = useCallback((id: string) => {
    console.warn('deleteClass in useTeacherClasses is deprecated, use dataService then refetch');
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
