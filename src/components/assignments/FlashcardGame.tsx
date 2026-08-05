import React, { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';

interface Flashcard {
  front: string;
  back: string;
}

interface FlashcardData {
  title: string;
  cards: Flashcard[];
}

interface FlashcardGameProps {
  payload: string;
  role?: 'teacher' | 'student';
  assignmentId?: string;
  onComplete?: () => void;
}

export default function FlashcardGame({
  payload,
  role = 'teacher',
  assignmentId,
  onComplete
}: FlashcardGameProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isPublished, setIsPublished] = useState(false);
  const [classes, setClasses] = useState<{id: string, name: string}[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [isLoadingClasses, setIsLoadingClasses] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Fetch classes when component mounts
  useEffect(() => {
    const fetchClasses = async () => {
      setIsLoadingClasses(true);
      try {
        // Adjust table name 'classes' if yours is named differently (e.g., 'classrooms')
        const { data, error } = await supabase.from('classes').select('id, name');
        if (error) throw error;
        if (data) {
          setClasses(data);
          if (data.length > 0) setSelectedClassId(data[0].id);
        }
      } catch (error) {
        console.error('Failed to fetch classes:', error);
      } finally {
        setIsLoadingClasses(false);
      }
    };
    fetchClasses();
  }, []);

  const handleStudentComplete = async () => {
    setIsSubmitting(true);
    try {
      if (assignmentId) {
        // Grab current authenticated student
        const { data: { user } } = await supabase.auth.getUser();

        const { error } = await supabase.from('student_submissions').insert({
          assignment_id: assignmentId,
          student_id: user?.id, // Satisfies RLS and relational foreign keys
          status: 'completed',
          completed_at: new Date().toISOString()
        });
        
        if (error) throw error;
      }
      
      setIsCompleted(true);
      if (onComplete) onComplete();
    } catch (error) {
      console.error('Failed to complete assignment:', error);
      alert('Could not save progress. Please check your connection.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // SSE Stream Guard: Handle partial JSON gracefully while the AI is typing
  let data: FlashcardData | null = null;
  try {
    data = JSON.parse(payload);
  } catch (e) {
    // Returns a sleek pulsing skeleton while streaming
    return (
      <div className="w-full max-w-md mx-auto my-6 h-64 flex flex-col items-center justify-center bg-slate-100 dark:bg-slate-800/50 rounded-xl animate-pulse border-2 border-dashed border-slate-300 dark:border-slate-700">
        <div className="w-8 h-8 border-4 border-teal-500 border-t-transparent rounded-full animate-spin mb-3"></div>
        <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Generating flashcards...</p>
      </div>
    );
  }

  if (!data || !Array.isArray(data.cards) || data.cards.length === 0) return null;

  const cards = data.cards;
  const total = cards.length;

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsFlipped(false);
    setTimeout(() => setCurrentIndex((prev) => (prev + 1) % total), 150);
  };

  const handlePrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsFlipped(false);
    setTimeout(() => setCurrentIndex((prev) => (prev - 1 + total) % total), 150);
  };

  const handlePublish = async () => {
    setIsPublishing(true);
    try {
      const { error } = await supabase.from('assignments').insert({
        title: data?.title || 'Interactive Flashcards',
        assignment_type: 'flashcards',
        assignment_data: data,
        class_id: selectedClassId
      });

      if (error) throw error;
      
      setIsPublished(true);
    } catch (error) {
      console.error("Failed to publish assignment", error);
      alert("Failed to publish. Please check console for details.");
    } finally {
      setIsPublishing(false);
    }
  };

  // If the game has been successfully published, collapse the UI to prevent chat clutter
  if (isPublished) {
    return (
      <div className="w-full max-w-md mx-auto my-4 p-4 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-xl flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-green-500 rounded-full flex items-center justify-center text-white font-bold shadow-sm">✓</div>
          <div>
            <p className="text-sm font-bold text-green-900 dark:text-green-100">Assignment Published</p>
            <p className="text-xs text-green-700 dark:text-green-300">{data.title}</p>
          </div>
        </div>
        <span className="text-xs font-medium px-2 py-1 bg-green-100 dark:bg-green-800 text-green-800 dark:text-green-100 rounded-md">Flashcards</span>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md mx-auto my-6 flex flex-col items-center select-none font-sans">
      <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-1">{data.title}</h3>
      <p className="text-xs text-slate-400 dark:text-slate-500 mb-4">Click the card to reveal the answer</p>

      {/* 3D Scene Container */}
      <div
        className="relative w-full h-64 cursor-pointer [perspective:1000px]"
        onClick={() => setIsFlipped((f) => !f)}
        role="button"
        aria-label={isFlipped ? 'Click to show question' : 'Click to reveal answer'}
      >
        {/* Card Wrapper with 3D Preserve */}
        <div
          className={`w-full h-full transition-transform duration-500 [transform-style:preserve-3d] ${
            isFlipped ? '[transform:rotateY(180deg)]' : ''
          }`}
        >
          {/* Front of Card */}
          <div className="absolute inset-0 w-full h-full bg-white dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-700 rounded-xl shadow-md flex flex-col items-center justify-center p-6 [backface-visibility:hidden]">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 dark:text-slate-500 mb-3">Question</span>
            <p className="text-xl font-medium text-center text-slate-700 dark:text-slate-200 leading-relaxed">
              {cards[currentIndex].front}
            </p>
          </div>

          {/* Back of Card */}
          <div className="absolute inset-0 w-full h-full bg-teal-50 dark:bg-teal-900/30 border-2 border-teal-500 rounded-xl shadow-md flex flex-col items-center justify-center p-6 [backface-visibility:hidden] [transform:rotateY(180deg)]">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-teal-500 dark:text-teal-400 mb-3">Answer</span>
            <p className="text-xl font-medium text-center text-teal-800 dark:text-teal-100 leading-relaxed">
              {cards[currentIndex].back}
            </p>
          </div>
        </div>
      </div>

      {/* Progress dots */}
      <div className="flex items-center gap-1.5 mt-4">
        {cards.map((_, i) => (
          <button
            key={i}
            onClick={() => { setIsFlipped(false); setTimeout(() => setCurrentIndex(i), 150); }}
            className={`w-2 h-2 rounded-full transition-all duration-200 ${
              i === currentIndex
                ? 'bg-teal-500 scale-125'
                : 'bg-slate-300 dark:bg-slate-600 hover:bg-slate-400 dark:hover:bg-slate-500'
            }`}
            aria-label={`Go to card ${i + 1}`}
          />
        ))}
      </div>

      {/* Controls */}
      <div className="flex items-center justify-between w-full mt-4 px-4">
        <button
          onClick={handlePrev}
          className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors text-sm font-medium text-slate-700 dark:text-slate-300"
        >
          ← Previous
        </button>
        <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
          {currentIndex + 1} / {total}
        </span>
        <button
          onClick={handleNext}
          className="px-4 py-2 rounded-lg bg-teal-500 hover:bg-teal-600 text-white transition-colors text-sm font-medium shadow-sm"
        >
          Next →
        </button>
      </div>

      {/* FOOTER BRIDGE: If role is student, show completion trigger. If teacher, show publish bridge. */}
      {role === 'student' ? (
        <div className="w-full mt-4 pt-4 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-500">
            {currentIndex + 1} of {data.cards.length} cards reviewed
          </span>

          {isCompleted ? (
            <div className="px-4 py-2 bg-green-500 text-white text-sm font-medium rounded-md shadow-sm flex items-center gap-2">
              <span>✓ Completed</span>
            </div>
          ) : (
            <button
              onClick={handleStudentComplete}
              disabled={isSubmitting}
              className="px-5 py-2 bg-teal-500 hover:bg-teal-600 text-white text-sm font-medium rounded-md shadow-sm transition-all active:scale-95 flex items-center gap-2"
            >
              {isSubmitting ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              ) : (
                '✅ Mark as Complete'
              )}
            </button>
          )}
        </div>
      ) : (
        /* Existing Teacher Publish Bridge */
        <div className="w-full mt-4 pt-4 border-t border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row items-center justify-between gap-3">
          {/* Sleek Inline Dropdown */}
          <div className="w-full sm:w-auto flex-1">
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              disabled={isLoadingClasses || isPublishing || isPublished}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 text-sm rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50 appearance-none shadow-sm cursor-pointer"
            >
              {isLoadingClasses ? (
                <option value="">Loading classes...</option>
              ) : classes.length === 0 ? (
                <option value="">No classes found</option>
              ) : (
                classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))
              )}
            </select>
          </div>

          {/* Existing Publish Button (Restyled to fit flex container) */}
          <button 
            onClick={handlePublish}
            disabled={isPublishing || isPublished || !selectedClassId}
            className={`w-full sm:w-auto px-6 py-2 rounded-md font-medium text-sm transition-all shadow-sm flex items-center justify-center gap-2 whitespace-nowrap ${
              isPublished 
                ? 'bg-green-500 text-white cursor-default'
                : 'bg-indigo-600 hover:bg-indigo-700 text-white active:scale-95 disabled:bg-slate-400 disabled:cursor-not-allowed'
            }`}
          >
            {isPublishing ? (
              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
            ) : isPublished ? (
              '✓ Published'
            ) : (
              '🚀 Publish to Class'
            )}
          </button>
        </div>
      )}
    </div>
  );
}


