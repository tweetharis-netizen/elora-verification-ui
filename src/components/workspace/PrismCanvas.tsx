import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
} from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, Cloud, CloudOff, Loader2, X, CornerDownRight } from 'lucide-react';
import { getAuthHeaders, API_BASE } from '../../services/dataService';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Document {
  id: string;
  studentId: string;
  assignmentId?: string;
  title: string;
  content: string;
  lastSaved: string;
}

export interface SocraticComment {
  id: string;
  selectionText: string;
  prompt: string;
  response: string;
  topOffset: number;
  status: 'pending' | 'streaming' | 'done' | 'error';
  createdAt: string;
}

interface SelectionAnchor {
  top: number;
  left: number;
  selectedText: string;
  range: Range;
}

// ─── Session telemetry log (module-level, fed into teacher Composition Velocity) ──

export const socraticMarginSessionLog: Array<{
  eventType: 'socratic_critique_generated';
  commentId: string;
  selectionLength: number;
  promptLength: number;
  responseLength: number;
  documentId: string;
  timestamp: string;
}> = [];

interface PrismCanvasProps {
  documentId: string;
  initialTitle?: string;
  initialContent?: string;
  onClose: () => void;
  inline?: boolean;
  demoMode?: boolean;
  demoComments?: SocraticComment[];
  onAskEloraDemo?: (prompt: string, selectionText: string) => void;
  hideGutter?: boolean;
}

// ─── Socratic system instruction ───────────────────────────────────────────────

const SOCRATIC_SYSTEM_INSTRUCTION = `Act as an elite academic editor reviewing a student's written work.
Critique the student's highlighted text based on three dimensions: logical coherence, argumentative depth, and expository clarity.
Do NOT rewrite the text for them under any circumstances.
Provide structural guidance only — identify what is weak or underdeveloped and suggest the direction of improvement.
Be precise and concise. Use academic register. Maximum 120 words per critique.
Format your critique as tight bullet points, each starting with a short diagnostic label in brackets, e.g. [Logic], [Depth], [Clarity].`;

// ─── Component ────────────────────────────────────────────────────────────────

export function PrismCanvas({
  documentId,
  initialTitle = 'Untitled Document',
  initialContent = '',
  onClose,
  inline = false,
  demoMode = false,
  demoComments = [],
  onAskEloraDemo,
  hideGutter = false,
}: PrismCanvasProps) {
  const [title, setTitle] = useState(initialTitle);
  const [content, setContent] = useState(initialContent);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('saved');

  // Socratic Margin state
  const [comments, setComments] = useState<SocraticComment[]>(demoComments);
  const [anchor, setAnchor] = useState<SelectionAnchor | null>(null);
  const [promptInput, setPromptInput] = useState('');
  const [showPromptInput, setShowPromptInput] = useState(false);
  const [isSubmittingPrompt, setIsSubmittingPrompt] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const editorContainerRef = useRef<HTMLDivElement>(null);
  const promptInputRef = useRef<HTMLInputElement>(null);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Document fetch on mount ──────────────────────────────────────────────────
  useEffect(() => {
    let isMounted = true;
    const fetchDoc = async () => {
      if (demoMode) return; // Skip fetch in demo mode
      try {
        const res = await fetch(`${API_BASE}/documents/${documentId}`);
        if (res.ok) {
          const doc: Document = await res.json();
          if (isMounted) {
            setTitle(doc.title);
            setContent(doc.content);
          }
        }
      } catch (err) {
        console.error('Failed to fetch document', err);
      }
    };
    if (documentId) fetchDoc();
    return () => { isMounted = false; };
  }, [documentId, demoMode]);

  // ── Auto-resize textarea ──────────────────────────────────────────────────────
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = textareaRef.current.scrollHeight + 'px';
    }
  }, [content]);

  // ── Debounced save ────────────────────────────────────────────────────────────
  useEffect(() => {
    const saveDoc = async () => {
      setSaveStatus('saving');
      try {
        const res = await fetch(`${API_BASE}/documents/${documentId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, content }),
        });
        setSaveStatus(res.ok ? 'saved' : 'error');
      } catch {
        setSaveStatus('error');
      }
    };

    const timer = setTimeout(() => {
      if (title !== initialTitle || content !== initialContent) {
        saveDoc();
      }
    }, 1000);

    return () => clearTimeout(timer);
  }, [title, content, documentId]);

  // ── SELECTION INTERCEPTOR ─────────────────────────────────────────────────────
  const handleMouseUp = useCallback(() => {
    if (debounceTimer.current) clearTimeout(debounceTimer.current);

    debounceTimer.current = setTimeout(() => {
      const selection = window.getSelection();

      // Guard: no selection or only whitespace
      if (
        !selection ||
        selection.isCollapsed ||
        !selection.rangeCount
      ) {
        // Don't dismiss anchor if the user clicked the anchor itself
        return;
      }

      const selectedText = selection.toString().trim();
      if (!selectedText || selectedText.length < 3) {
        setAnchor(null);
        return;
      }

      const range = selection.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      const containerRect = editorContainerRef.current?.getBoundingClientRect();

      if (!containerRect || rect.width === 0) {
        setAnchor(null);
        return;
      }

      // Position the anchor above the selection, relative to the editor container
      const anchorTop = rect.top - containerRect.top - 36; // 36px above the selection rect
      const anchorLeft = Math.max(0, rect.left - containerRect.left);

      setAnchor({
        top: anchorTop,
        left: anchorLeft,
        selectedText,
        range,
      });
      setShowPromptInput(false);
      setPromptInput('');
    }, 120);
  }, []);

  // Dismiss anchor on click outside
  const handleEditorClick = useCallback((e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (
      target.closest('[data-socratic-anchor]') ||
      target.closest('[data-socratic-prompt]')
    ) {
      return;
    }
    // Only dismiss if clicking inside editor, not on comment cards
    if (!target.closest('[data-comment-card]')) {
      setAnchor(null);
      setShowPromptInput(false);
    }
  }, []);

  // Focus prompt input when it appears
  useEffect(() => {
    if (showPromptInput && promptInputRef.current) {
      promptInputRef.current.focus();
    }
  }, [showPromptInput]);

  // ── GUTTER COMMENT ENGINE ─────────────────────────────────────────────────────
  const submitSocraticPrompt = useCallback(async () => {
    if (!anchor || !promptInput.trim() || isSubmittingPrompt) return;

    const selectionText = anchor.selectedText;
    const userPrompt = promptInput.trim();

    if (demoMode && onAskEloraDemo) {
      setAnchor(null);
      setShowPromptInput(false);
      setPromptInput('');
      onAskEloraDemo(userPrompt, selectionText);
      return;
    }

    const commentId = crypto.randomUUID();

    // Compute the topOffset: position of the selection relative to the editor scroll container
    const range = anchor.range;
    const rect = range.getBoundingClientRect();
    const editorScrollEl = editorContainerRef.current;
    const containerRect = editorScrollEl?.getBoundingClientRect();
    const scrollTop = editorScrollEl?.scrollTop ?? 0;
    const topOffset = containerRect
      ? rect.top - containerRect.top + scrollTop
      : rect.top;

    const newComment: SocraticComment = {
      id: commentId,
      selectionText,
      prompt: userPrompt,
      response: '',
      topOffset,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    setComments(prev => [...prev, newComment]);
    setAnchor(null);
    setShowPromptInput(false);
    setPromptInput('');
    setIsSubmittingPrompt(true);

    try {
      const authHeaders = getAuthHeaders();
      const res = await fetch(`${API_BASE}/ai/ask`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: 'student',
          useCase: 'student_chat',
          // askEloraHandler contract: prompt is a flat string; the Socratic
          // system instruction is prepended as context so the handler merges it.
          prompt: `The student highlighted the following passage:\n\n"${selectionText}"\n\nStudent's question / focus area: ${userPrompt}`,
          context: [
            SOCRATIC_SYSTEM_INSTRUCTION,
            `[Socratic Margin Mode] Document ID: ${documentId}`,
          ].join('\n\n'),
          tier: 'prism',
        }),
      });

      let responseText = '';
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        responseText =
          typeof data?.content === 'string'
            ? data.content.trim()
            : typeof data?.text === 'string'
            ? data.text.trim()
            : typeof data?.message === 'string'
            ? data.message.trim()
            : 'No response received.';
      } else {
        responseText = 'Elora could not process this critique. Please try again.';
      }

      setComments(prev =>
        prev.map(c =>
          c.id === commentId
            ? { ...c, response: responseText, status: 'done' }
            : c
        )
      );

      // ── Telemetry: push to session log ──
      socraticMarginSessionLog.push({
        eventType: 'socratic_critique_generated',
        commentId,
        selectionLength: selectionText.length,
        promptLength: userPrompt.length,
        responseLength: responseText.length,
        documentId,
        timestamp: new Date().toISOString(),
      });

      // Non-blocking: also fire to the analytics track endpoint
      try {
        fetch(`${API_BASE}/analytics/track`, {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            eventName: 'SOCRATIC_CRITIQUE_GENERATED',
            userId: authHeaders['x-user-id'] ?? 'unknown',
            role: authHeaders['x-user-role'] ?? 'student',
            metadata: {
              commentId,
              documentId,
              selectionLength: selectionText.length,
              source: 'socratic_margin',
            },
          }),
        }).catch(() => {/* fire-and-forget */});
      } catch {
        // no-op
      }
    } catch (err) {
      console.error('[SocraticMargin] AI call failed:', err);
      setComments(prev =>
        prev.map(c =>
          c.id === commentId
            ? {
                ...c,
                response: 'Failed to reach Elora. Check your connection.',
                status: 'error',
              }
            : c
        )
      );
    } finally {
      setIsSubmittingPrompt(false);
    }
  }, [anchor, promptInput, isSubmittingPrompt, documentId]);

  const handlePromptKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitSocraticPrompt();
    }
    if (e.key === 'Escape') {
      setAnchor(null);
      setShowPromptInput(false);
      setPromptInput('');
    }
  };

  const dismissComment = (id: string) => {
    setComments(prev => prev.filter(c => c.id !== id));
  };

  // ─────────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────────

  return (
    <motion.div
      initial={inline ? undefined : { opacity: 0, y: 8 }}
      animate={inline ? undefined : { opacity: 1, y: 0 }}
      exit={inline ? undefined : { opacity: 0, y: 8 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      className={`${inline ? 'w-full h-full border rounded-2xl overflow-hidden' : 'fixed inset-0 z-50'} flex flex-col`}
      style={{ background: '#FDFBF5' }}
    >
      {/* ── Top Bar ─────────────────────────────────────────────────────────── */}
      <header
        className="flex items-center justify-between px-6 py-3 shrink-0"
        style={{
          borderBottom: '1px solid #e5e5e5',
          background: 'rgba(255,255,255,0.7)',
          backdropFilter: 'blur(8px)',
        }}
      >
        <div className="flex items-center gap-4 flex-1 min-w-0">
          <button
            onClick={onClose}
            className="p-1.5 -ml-1.5 rounded-md text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 transition-colors focus:outline-none shrink-0"
            aria-label="Back to dashboard"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <input
            type="text"
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="Untitled Document"
            className="text-base font-medium text-neutral-800 bg-transparent border-none focus:outline-none focus:ring-0 min-w-0 flex-1 placeholder:text-neutral-300"
            style={{ fontFamily: 'Inter, system-ui, sans-serif', letterSpacing: '-0.01em' }}
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {saveStatus === 'saving' && (
            <span className="flex items-center gap-1.5 px-2 py-0.5 rounded text-neutral-400 text-xs font-mono">
              <Loader2 className="w-3 h-3 animate-spin" />
              saving
            </span>
          )}
          {saveStatus === 'saved' && (
            <span className="flex items-center gap-1.5 px-2 py-0.5 rounded text-emerald-600 text-xs font-mono"
              style={{ background: 'rgba(16,185,129,0.06)', border: '1px solid rgba(16,185,129,0.15)' }}>
              <Cloud className="w-3 h-3" />
              saved
            </span>
          )}
          {saveStatus === 'error' && (
            <span className="flex items-center gap-1.5 px-2 py-0.5 rounded text-red-500 text-xs font-mono"
              style={{ background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.15)' }}>
              <CloudOff className="w-3 h-3" />
              save failed
            </span>
          )}

          {/* Margin comment count badge */}
          {comments.length > 0 && (
            <span
              className="px-2 py-0.5 rounded text-xs font-mono"
              style={{
                background: '#f5f5f5',
                border: '1px solid #e5e5e5',
                color: '#737373',
              }}
            >
              {comments.length} margin note{comments.length !== 1 ? 's' : ''}
            </span>
          )}
        </div>
      </header>

      {/* ── Body: 70 / 30 split ─────────────────────────────────────────────── */}
      <div className="flex flex-1 overflow-hidden">

        {/* ── Left: Editor (70%) ───────────────────────────────────────────── */}
        <main
          className="flex-1 overflow-y-auto relative"
          style={{
            width: '70%',
            maxWidth: '70%',
            borderRight: '1px solid #e5e5e5',
          }}
          ref={editorContainerRef}
          onMouseUp={handleMouseUp}
          onClick={handleEditorClick}
        >
          {/* Selection Anchor (floats above selection) */}
          <AnimatePresence>
            {anchor && (
              <motion.div
                key="socratic-anchor"
                data-socratic-anchor="true"
                initial={{ opacity: 0, y: 4, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 2, scale: 0.97 }}
                transition={{ duration: 0.1 }}
                style={{
                  position: 'absolute',
                  top: Math.max(4, anchor.top),
                  left: anchor.left,
                  zIndex: 100,
                }}
              >
                {!showPromptInput ? (
                  /* ── Primary anchor button ── */
                  <button
                    onClick={e => {
                      e.stopPropagation();
                      setShowPromptInput(true);
                    }}
                    className="flex items-center gap-1.5 text-xs font-mono rounded transition-all focus:outline-none active:scale-95"
                    style={{
                      background: '#171717',
                      color: '#ffffff',
                      border: 'none',
                      padding: '4px 10px',
                      letterSpacing: '0.02em',
                      boxShadow: '0 1px 4px rgba(0,0,0,0.18)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <CornerDownRight className="w-3 h-3 opacity-70" />
                    [ Ask Elora ]
                  </button>
                ) : (
                  /* ── Inline prompt input ── */
                  <motion.div
                    key="prompt-input"
                    data-socratic-prompt="true"
                    initial={{ opacity: 0, width: 140 }}
                    animate={{ opacity: 1, width: 320 }}
                    transition={{ duration: 0.15 }}
                    className="flex items-center gap-1.5 rounded overflow-hidden"
                    style={{
                      border: '1px solid #d4d4d4',
                      background: '#ffffff',
                      boxShadow: '0 1px 6px rgba(0,0,0,0.08)',
                    }}
                    onClick={e => e.stopPropagation()}
                  >
                    <input
                      ref={promptInputRef}
                      type="text"
                      value={promptInput}
                      onChange={e => setPromptInput(e.target.value)}
                      onKeyDown={handlePromptKeyDown}
                      placeholder="What should Elora critique?"
                      disabled={isSubmittingPrompt}
                      className="flex-1 text-xs font-mono text-neutral-700 bg-transparent border-none focus:outline-none focus:ring-0 placeholder:text-neutral-300"
                      style={{ padding: '6px 10px', minWidth: 0 }}
                    />
                    <button
                      onClick={e => {
                        e.stopPropagation();
                        submitSocraticPrompt();
                      }}
                      disabled={!promptInput.trim() || isSubmittingPrompt}
                      className="shrink-0 flex items-center justify-center transition-colors focus:outline-none disabled:opacity-40"
                      style={{
                        background: '#171717',
                        color: '#fff',
                        border: 'none',
                        width: 30,
                        height: 30,
                        cursor: promptInput.trim() ? 'pointer' : 'default',
                      }}
                      aria-label="Submit critique"
                    >
                      {isSubmittingPrompt ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <CornerDownRight className="w-3 h-3" />
                      )}
                    </button>
                  </motion.div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Actual text editor */}
          <div className="mx-auto py-14 px-10" style={{ maxWidth: 680 }}>
            <textarea
              ref={textareaRef}
              value={content}
              onChange={e => setContent(e.target.value)}
              placeholder="Start typing your thoughts here…"
              className="w-full resize-none bg-transparent border-none focus:outline-none focus:ring-0 text-neutral-800 placeholder:text-neutral-300"
              style={{
                fontFamily: 'Georgia, "Times New Roman", serif',
                fontSize: '1.1rem',
                lineHeight: '1.85',
                minHeight: 500,
                overflow: 'hidden',
                WebkitUserSelect: 'text',
                userSelect: 'text',
              }}
            />
          </div>
        </main>

        {/* ── Right: Socratic Gutter (30%) ────────────────────────────────── */}
        {!hideGutter && (
          <aside
            className="shrink-0 overflow-y-auto relative"
            style={{
              width: '30%',
              minWidth: 260,
              background: '#FAFAF9',
            }}
          >
          {/* Gutter header */}
          <div
            className="sticky top-0 z-10 px-4 pt-4 pb-3"
            style={{
              borderBottom: comments.length > 0 ? '1px solid #e5e5e5' : 'none',
              background: '#FAFAF9',
            }}
          >
            <p
              className="text-xs font-mono uppercase tracking-widest"
              style={{ color: '#a3a3a3', letterSpacing: '0.08em' }}
            >
              Socratic Margin
            </p>
            {comments.length === 0 && (
              <p
                className="text-xs font-mono mt-2 leading-relaxed"
                style={{ color: '#d4d4d4' }}
              >
                Highlight text in the editor,<br />
                then press <span style={{ color: '#a3a3a3' }}>[ Ask Elora ]</span>.
              </p>
            )}
          </div>

          {/* Comment cards */}
          <div className="px-4 pt-3 pb-8 space-y-3 relative">
            <AnimatePresence initial={false}>
              {comments.map(comment => (
                <motion.div
                  key={comment.id}
                  data-comment-card="true"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 10, height: 0, marginBottom: 0 }}
                  transition={{ duration: 0.15 }}
                  style={{
                    border: '1px solid #e5e5e5',
                    borderRadius: 6,
                    background: '#ffffff',
                    overflow: 'hidden',
                  }}
                >
                  {/* Card header: selection excerpt */}
                  <div
                    className="px-3 pt-3 pb-2 flex items-start justify-between gap-2"
                    style={{ borderBottom: '1px solid #f0f0f0' }}
                  >
                    <p
                      className="text-xs font-mono leading-snug flex-1 min-w-0"
                      style={{
                        color: '#a3a3a3',
                        overflow: 'hidden',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                      }}
                    >
                      ❝ {comment.selectionText.length > 80
                        ? comment.selectionText.slice(0, 80) + '…'
                        : comment.selectionText}
                    </p>
                    <button
                      onClick={() => dismissComment(comment.id)}
                      className="shrink-0 text-neutral-300 hover:text-neutral-500 transition-colors focus:outline-none mt-0.5"
                      aria-label="Dismiss"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Prompt */}
                  <div className="px-3 pt-2 pb-1">
                    <p
                      className="text-xs font-mono"
                      style={{ color: '#737373' }}
                    >
                      ↳ {comment.prompt}
                    </p>
                  </div>

                  {/* Response */}
                  <div className="px-3 pb-3 pt-1">
                    {comment.status === 'pending' && (
                      <div className="flex items-center gap-2 py-2">
                        <Loader2
                          className="w-3 h-3 animate-spin shrink-0"
                          style={{ color: '#a3a3a3' }}
                        />
                        <span
                          className="text-xs font-mono"
                          style={{ color: '#d4d4d4' }}
                        >
                          analysing…
                        </span>
                      </div>
                    )}
                    {comment.status === 'done' && (
                      <div
                        className="text-xs font-mono leading-relaxed whitespace-pre-wrap"
                        style={{ color: '#525252', marginTop: 4 }}
                      >
                        {comment.response}
                      </div>
                    )}
                    {comment.status === 'error' && (
                      <p
                        className="text-xs font-mono leading-relaxed"
                        style={{ color: '#ef4444', marginTop: 4 }}
                      >
                        {comment.response}
                      </p>
                    )}
                  </div>

                  {/* Footer: timestamp */}
                  <div
                    className="px-3 pb-2"
                    style={{ borderTop: '1px solid #f5f5f5' }}
                  >
                    <span
                      className="text-xs font-mono"
                      style={{ color: '#d4d4d4', fontSize: '0.65rem' }}
                    >
                      {new Date(comment.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </aside>
        )}
      </div>
    </motion.div>
  );
}
