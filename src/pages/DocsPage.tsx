import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useLocation, useParams } from 'react-router-dom';
import { 
  Folder, 
  Search, 
  Plus, 
  FileText, 
  Gamepad2, 
  Sparkles, 
  Clock, 
  ExternalLink, 
  X,
  RefreshCw,
  BookOpen,
  MoreVertical,
  Trash2,
  Edit3,
  Copy,
  CheckSquare,
  Square,
  MinusSquare,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import toast from 'react-hot-toast';
import { 
  getAssignments, 
  deleteAssignment, 
  bulkDeleteAssignments, 
  renameAssignment, 
  duplicateAssignment 
} from '../services/dataService';
import { useDemoMode } from '../hooks/useDemoMode';
import { safeStorage } from '../utils/safeStorage';
import { assignmentDraftService } from '../services/assignmentDraftService';
import { assignmentSyncService } from '../services/assignmentSyncService';

export type EloraRole = 'teacher' | 'student' | 'parent';

export interface DocumentItem {
  id: string;
  title: string;
  status: 'draft' | 'published';
  updatedAt: number; // unix ms
  className?: string;
  subjectName?: string;
  topic?: string;
  questionCount?: number;
  assignmentMode?: 'hybrid' | 'gamified' | 'standard' | 'questions';
  hasArtifact?: boolean;
  revision?: number;
  draftStorageKey?: string;
  teacherId?: string;
}

// ── Role Color Tokens (Matching SignOutModal.tsx exactly) ─────────────────────
const ROLE_THEMES: Record<EloraRole, {
  topBarBg: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  activeTabBorder: string;
  activeTabText: string;
  primaryBtn: string;
  accentText: string;
  hoverBg: string;
}> = {
  teacher: {
    topBarBg: 'bg-teal-600',
    badgeBg: 'bg-teal-50',
    badgeText: 'text-teal-700',
    badgeBorder: 'border-teal-200/60',
    activeTabBorder: 'border-teal-600',
    activeTabText: 'text-teal-700',
    primaryBtn: 'bg-teal-600 hover:bg-teal-700 text-white',
    accentText: 'text-teal-700',
    hoverBg: 'hover:bg-teal-50/50',
  },
  student: {
    topBarBg: 'bg-[#68507B]',
    badgeBg: 'bg-[#F5EEFF]',
    badgeText: 'text-[#68507B]',
    badgeBorder: 'border-[#E8DAFF]/60',
    activeTabBorder: 'border-[#68507B]',
    activeTabText: 'text-[#68507B]',
    primaryBtn: 'bg-[#68507B] hover:bg-[#523e63] text-white',
    accentText: 'text-[#68507B]',
    hoverBg: 'hover:bg-[#F5EEFF]/50',
  },
  parent: {
    topBarBg: 'bg-orange-500',
    badgeBg: 'bg-orange-50',
    badgeText: 'text-orange-700',
    badgeBorder: 'border-orange-200/60',
    activeTabBorder: 'border-orange-500',
    activeTabText: 'text-orange-700',
    primaryBtn: 'bg-orange-500 hover:bg-orange-600 text-white',
    accentText: 'text-orange-700',
    hoverBg: 'hover:bg-orange-50/50',
  },
};

function formatFriendlyDate(ms: number): string {
  if (!ms || isNaN(ms)) return 'Recently';
  const diff = Date.now() - ms;
  if (diff < 60_000) return 'Just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  if (diff < 604_800_000) return `${Math.floor(diff / 86_400_000)}d ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function DocsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { role: paramRole } = useParams<{ role?: string }>();
  const isDemo = useDemoMode();

  // Infer canonical role
  const inferredRole: EloraRole = useMemo(() => {
    if (paramRole === 'teacher' || paramRole === 'student' || paramRole === 'parent') {
      return paramRole;
    }
    if (location.pathname.includes('/student')) return 'student';
    if (location.pathname.includes('/parent')) return 'parent';
    return 'teacher';
  }, [paramRole, location.pathname]);

  const theme = ROLE_THEMES[inferredRole];

  // State
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'draft' | 'published'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Selection & Management State
  const [selectedDocIds, setSelectedDocIds] = useState<Set<string>>(new Set());
  const [openMenuDocId, setOpenMenuDocId] = useState<string | null>(null);

  // Delete Modal State
  const [deleteModalConfig, setDeleteModalConfig] = useState<{
    isOpen: boolean;
    mode: 'single' | 'bulk';
    targetDoc?: DocumentItem;
    targetDocIds?: string[];
    targetCount?: number;
    isAllInView?: boolean;
    filterAtOpen?: 'all' | 'draft' | 'published';
    searchAtOpen?: string;
  }>({ isOpen: false, mode: 'single' });
  const [isDeleting, setIsDeleting] = useState(false);

  // Rename Modal State
  const [renameModalConfig, setRenameModalConfig] = useState<{
    isOpen: boolean;
    doc: DocumentItem | null;
    newTitle: string;
  }>({ isOpen: false, doc: null, newTitle: '' });
  const [isRenaming, setIsRenaming] = useState(false);

  // Duplicate Loading State
  const [isDuplicatingId, setIsDuplicatingId] = useState<string | null>(null);

  // Monotonic sequence and confirmed deletion set to prevent race conditions & out-of-order responses
  const fetchSeqRef = React.useRef(0);
  const deletedDocIdsRef = React.useRef<Set<string>>(new Set());

  // Close overflow menus when clicking anywhere outside
  useEffect(() => {
    const handleWindowClick = () => {
      setOpenMenuDocId(null);
    };
    if (openMenuDocId) {
      window.addEventListener('click', handleWindowClick);
      return () => window.removeEventListener('click', handleWindowClick);
    }
  }, [openMenuDocId]);

  // ── Load Documents ───────────────────────────────────────────────────────────
  const fetchDocuments = async () => {
    const currentFetchSeq = ++fetchSeqRef.current;
    setIsLoading(true);
    try {
      const serverAssignments = await getAssignments(inferredRole);
      // Guard against out-of-order responses: if a newer fetch was started or a delete happened, ignore stale response
      if (currentFetchSeq !== fetchSeqRef.current) {
        return;
      }
      const items: DocumentItem[] = [];

      // 1. Process server assignments
      if (Array.isArray(serverAssignments) && serverAssignments.length > 0) {
        serverAssignments.forEach((row: any) => {
          if (deletedDocIdsRef.current.has(row.id)) return;
          let questions: any[] = [];
          if (row.questions) {
            try {
              questions = typeof row.questions === 'string' ? JSON.parse(row.questions) : row.questions;
            } catch {}
          }
          const hasArtifact = Boolean(row.artifact_html || row.artifactHtml);
          const rawUpdated = row.updated_at || row.updatedAt || row.created_at || row.createdAt;
          const updatedMs = rawUpdated ? new Date(rawUpdated).getTime() : Date.now();

          // Canonical status check: 'draft' vs 'published'
          const rowStatus = String(row.status || '').toLowerCase();
          const canonicalStatus: 'draft' | 'published' = rowStatus === 'draft' ? 'draft' : 'published';

          items.push({
            id: row.id,
            title: row.title || 'Untitled Assignment',
            status: canonicalStatus,
            updatedAt: updatedMs,
            className: row.className || row.class_name || row.subject_name || 'Classroom',
            subjectName: row.subject_name || row.subjectName || 'General',
            topic: row.topic || row.learning_objective || '',
            questionCount: Array.isArray(questions) ? questions.length : undefined,
            assignmentMode: row.assignment_mode || row.assignmentMode || (hasArtifact ? 'hybrid' : 'standard'),
            hasArtifact,
            revision: row.revision !== undefined ? Number(row.revision) : 1,
            teacherId: row.teacher_id || row.teacherId,
          });
        });
      }

      // 2. Scan local drafts in storage so working drafts are recognized
      try {
        if (typeof localStorage !== 'undefined') {
          for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && key.startsWith('elora_assignment_draft_')) {
              const draftData = safeStorage.getJson<any>(key, null);
              if (draftData && draftData.title) {
                // If this draft belongs to a confirmed deleted assignment, purge it immediately
                if (draftData.assignmentId && deletedDocIdsRef.current.has(draftData.assignmentId)) {
                  safeStorage.removeItem(key);
                  continue;
                }
                // Check if this draft is already represented by an existing assignment
                const alreadyIncluded = items.some(it => it.id === draftData.assignmentId);
                // If draft references a server assignmentId that is NOT on the server, that server assignment
                // was deleted. Discard and purge this orphaned draft to prevent resurrection.
                if (draftData.assignmentId && !alreadyIncluded) {
                  safeStorage.removeItem(key);
                  continue;
                }
                if (!alreadyIncluded) {
                  const draftItemId = draftData.assignmentId || `local-draft-${key}`;
                  if (deletedDocIdsRef.current.has(draftItemId)) {
                    safeStorage.removeItem(key);
                    continue;
                  }
                  items.unshift({
                    id: draftItemId,
                    title: draftData.title || 'Untitled Working Draft',
                    status: 'draft',
                    updatedAt: typeof draftData.updatedAt === 'number' ? draftData.updatedAt : Date.now(),
                    className: draftData.className || 'Classroom',
                    subjectName: draftData.subjectName || 'General',
                    topic: draftData.topic || '',
                    questionCount: Array.isArray(draftData.questions) ? draftData.questions.length : undefined,
                    assignmentMode: draftData.assignmentMode || 'hybrid',
                    hasArtifact: Boolean(draftData.artifactHtml),
                    revision: 1,
                    draftStorageKey: key,
                  });
                }
              }
            }
          }
        }
      } catch (err) {
        console.warn('[DocsPage] Error scanning local drafts:', err);
      }

      // 3. Fallback demo data if no items exist yet (guarantees a lived-in, testable workspace on initial pristine visit)
      const hasInteracted = safeStorage.getItem('elora_docs_interacted') === 'true';
      const deletedDemoIds = new Set(safeStorage.getJson<string[]>('elora_deleted_demo_ids', []));
      if (items.length === 0 && !hasInteracted) {
        const demoFallbacks: DocumentItem[] = [
          {
            id: 'cls-assignment-1',
            title: 'Algebra Quiz 1 – Factorisation',
            status: 'published' as const,
            updatedAt: Date.now() - 2 * 3600 * 1000,
            className: 'Sec 3 Mathematics',
            subjectName: 'Mathematics',
            topic: 'Algebra - Factorisation',
            questionCount: 4,
            assignmentMode: 'hybrid' as const,
            hasArtifact: true,
            revision: 1,
          },
          {
            id: 'cls-assignment-2',
            title: 'Linear Equations Worksheet',
            status: 'published' as const,
            updatedAt: Date.now() - 24 * 3600 * 1000,
            className: 'Sec 3 Mathematics',
            subjectName: 'Mathematics',
            topic: 'Algebra - Linear Equations',
            questionCount: 6,
            assignmentMode: 'standard' as const,
            hasArtifact: false,
            revision: 1,
          },
          {
            id: 'draft-demo-1',
            title: 'Bio-Plastics & Nanocellulose Lab Checkpoint',
            status: 'draft' as const,
            updatedAt: Date.now() - 45 * 60 * 1000,
            className: 'Sec 1 Science',
            subjectName: 'Science',
            topic: 'Cells and Materials',
            questionCount: 3,
            assignmentMode: 'gamified' as const,
            hasArtifact: true,
            revision: 1,
          }
        ].filter(d => !deletedDemoIds.has(d.id) && !deletedDocIdsRef.current.has(d.id));

        items.push(...demoFallbacks);
      }

      // Final double-check: ensure no in-flight delete race resolved during processing
      if (currentFetchSeq !== fetchSeqRef.current) {
        return;
      }

      // Sort newest first
      items.sort((a, b) => b.updatedAt - a.updatedAt);
      setDocuments(items.filter(it => !deletedDocIdsRef.current.has(it.id)));
    } catch (err) {
      console.error('[DocsPage] Error fetching documents:', err);
    } finally {
      if (currentFetchSeq === fetchSeqRef.current) {
        setIsLoading(false);
      }
    }
  };

  useEffect(() => {
    fetchDocuments();

    // Multi-tab synchronization: remove deleted documents when another tab deletes them
    const unsubscribe = assignmentSyncService.subscribe((event) => {
      if (event.type === 'ASSIGNMENT_DELETED') {
        const deletedIds = event.ids || [event.id];
        deletedIds.forEach(id => deletedDocIdsRef.current.add(id));
        setDocuments(prev => prev.filter(d => !deletedIds.includes(d.id)));
        setSelectedDocIds(prev => {
          const next = new Set(prev);
          deletedIds.forEach(id => next.delete(id));
          return next;
        });
      }
    });

    return () => {
      unsubscribe();
    };
  }, [inferredRole]);

  // ── Tab & Search Filtering ──────────────────────────────────────────────────
  const counts = useMemo(() => {
    const drafts = documents.filter(d => d.status === 'draft').length;
    const published = documents.filter(d => d.status === 'published').length;
    return {
      all: documents.length,
      draft: drafts,
      published: published,
    };
  }, [documents]);

  const filteredDocuments = useMemo(() => {
    let result = documents;

    // Filter tab
    if (selectedFilter === 'draft') {
      result = result.filter(d => d.status === 'draft');
    } else if (selectedFilter === 'published') {
      result = result.filter(d => d.status === 'published');
    }

    // Search query
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      result = result.filter(d => 
        d.title.toLowerCase().includes(q) ||
        (d.className && d.className.toLowerCase().includes(q)) ||
        (d.subjectName && d.subjectName.toLowerCase().includes(q)) ||
        (d.topic && d.topic.toLowerCase().includes(q))
      );
    }

    return result;
  }, [documents, selectedFilter, searchQuery]);

  // Prune any selected doc IDs that are no longer present in filteredDocuments (e.g. filtered out by search)
  useEffect(() => {
    setSelectedDocIds(prev => {
      if (prev.size === 0) return prev;
      const visibleIds = new Set(filteredDocuments.map(d => d.id));
      let hasHidden = false;
      const next = new Set<string>();
      prev.forEach(id => {
        if (visibleIds.has(id)) {
          next.add(id);
        } else {
          hasHidden = true;
        }
      });
      return hasHidden ? next : prev;
    });
  }, [filteredDocuments]);

  // ── Selection Handlers ──────────────────────────────────────────────────────
  const isAllFilteredSelected = filteredDocuments.length > 0 && filteredDocuments.every(d => selectedDocIds.has(d.id));
  const isSomeFilteredSelected = filteredDocuments.some(d => selectedDocIds.has(d.id)) && !isAllFilteredSelected;

  const handleToggleSelectDoc = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedDocIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    if (isAllFilteredSelected) {
      // Deselect all
      setSelectedDocIds(new Set());
    } else {
      // Select all currently visible/filtered results
      setSelectedDocIds(new Set(filteredDocuments.map(d => d.id)));
    }
  };

  const handleClearSelection = () => {
    setSelectedDocIds(new Set());
  };

  const handleSelectFilter = (filter: 'all' | 'draft' | 'published') => {
    setSelectedFilter(filter);
    setSelectedDocIds(new Set());
  };

  // ── Delete Confirmation Content ─────────────────────────────────────────────
  const deleteModalInfo = useMemo(() => {
    if (deleteModalConfig.mode === 'single') {
      const doc = deleteModalConfig.targetDoc;
      const isDraft = doc?.status === 'draft';
      return {
        title: `Delete "${doc?.title || 'document'}"?`,
        description: `This ${isDraft ? 'draft' : 'assignment'} will be permanently deleted. This action cannot be undone.`,
      };
    }

    const count = deleteModalConfig.targetCount ?? selectedDocIds.size;
    const filter = deleteModalConfig.filterAtOpen ?? selectedFilter;
    const search = deleteModalConfig.searchAtOpen ?? searchQuery.trim();
    const isAll = deleteModalConfig.isAllInView ?? isAllFilteredSelected;

    if (isAll) {
      if (filter === 'draft') {
        return {
          title: count === 1 ? 'Delete 1 draft?' : `Delete all ${count} drafts?`,
          description: count === 1
            ? 'This draft will be permanently deleted. This action cannot be undone.'
            : search
            ? `All ${count} drafts matching "${search}" will be permanently deleted. This action cannot be undone.`
            : `All ${count} drafts in this view will be permanently deleted. This action cannot be undone.`,
        };
      }
      if (filter === 'published') {
        return {
          title: count === 1 ? 'Delete 1 published assignment?' : `Delete all ${count} published assignments?`,
          description: count === 1
            ? 'This assignment will be permanently deleted. This action cannot be undone.'
            : search
            ? `All ${count} published assignments matching "${search}" will be permanently deleted. This action cannot be undone.`
            : `All ${count} published assignments in this view will be permanently deleted. This action cannot be undone.`,
        };
      }
      // 'all' filter
      const noun = search ? 'matching documents' : 'documents';
      return {
        title: count === 1 ? 'Delete 1 document?' : `Delete all ${count} ${noun}?`,
        description: count === 1
          ? 'This document will be permanently deleted. This action cannot be undone.'
          : search
          ? `All ${count} documents matching "${search}" will be permanently deleted. This action cannot be undone.`
          : `All ${count} documents in this view will be permanently deleted. This action cannot be undone.`,
      };
    }

    // Partial selection (not all items in the current view)
    if (count === 1) {
      const selectedId = Array.from(selectedDocIds)[0];
      const selectedDoc = documents.find(d => d.id === selectedId);
      const isDraft = selectedDoc?.status === 'draft';
      return {
        title: isDraft ? 'Delete 1 draft?' : 'Delete 1 document?',
        description: `This ${isDraft ? 'draft' : 'document'} will be permanently deleted. This action cannot be undone.`,
      };
    }

    if (filter === 'draft') {
      return {
        title: `Delete ${count} drafts?`,
        description: `${count} selected drafts will be permanently deleted. This action cannot be undone.`,
      };
    }
    if (filter === 'published') {
      return {
        title: `Delete ${count} published assignments?`,
        description: `${count} selected published assignments will be permanently deleted. This action cannot be undone.`,
      };
    }
    return {
      title: `Delete ${count} documents?`,
      description: `All ${count} selected documents will be permanently deleted. This action cannot be undone.`,
    };
  }, [deleteModalConfig, selectedDocIds, selectedFilter, searchQuery, isAllFilteredSelected, documents]);

  // ── Open / Reopen Action ────────────────────────────────────────────────────
  const handleOpenDocument = (doc: DocumentItem) => {
    if (inferredRole === 'teacher') {
      // Reopen assignment in Assignment Studio
      const studioPath = isDemo ? '/teacher/demo/assignments/studio' : '/teacher/assignments/studio';
      navigate(`${studioPath}?assignmentId=${encodeURIComponent(doc.id)}&topic=${encodeURIComponent(doc.topic || doc.title)}`);
    } else if (inferredRole === 'student') {
      navigate(`/student/assignments/${encodeURIComponent(doc.id)}`);
    } else {
      navigate('/parent/child/demo-child/class/1');
    }
  };

  const handleCreateNew = () => {
    const studioPath = isDemo ? '/teacher/demo/assignments/studio' : '/teacher/assignments/studio';
    navigate(studioPath);
  };

  // ── Duplicate Action ────────────────────────────────────────────────────────
  const handleDuplicate = async (doc: DocumentItem) => {
    setIsDuplicatingId(doc.id);
    try {
      const isLocalOnly = doc.id.startsWith('local-draft-') || doc.id.startsWith('draft-demo-') || doc.id.startsWith('cls-assignment-');
      if (isLocalOnly) {
        // Clone local draft
        const newId = `local-draft-${Date.now()}`;
        const newDoc: DocumentItem = {
          ...doc,
          id: newId,
          title: `${doc.title} (Copy)`,
          status: 'draft',
          updatedAt: Date.now(),
        };
        if (doc.draftStorageKey) {
          const original = safeStorage.getJson<any>(doc.draftStorageKey, {});
          safeStorage.setJson(`elora_assignment_draft_${newId}`, {
            ...original,
            assignmentId: newId,
            title: `${doc.title} (Copy)`,
            updatedAt: Date.now(),
          });
        }
        setDocuments(prev => [newDoc, ...prev]);
        toast.success('Draft duplicated');
      } else {
        await duplicateAssignment(doc.id);
        toast.success('Assignment duplicated');
        await fetchDocuments();
      }
    } catch (err: any) {
      console.error('[DocsPage] Error duplicating assignment:', err);
      toast.error(err.message || 'Failed to duplicate assignment');
    } finally {
      setIsDuplicatingId(null);
    }
  };

  // ── Confirm Rename Action ───────────────────────────────────────────────────
  const handleConfirmRename = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const doc = renameModalConfig.doc;
    const trimmedTitle = renameModalConfig.newTitle.trim();
    if (!doc || !trimmedTitle) return;

    setIsRenaming(true);
    try {
      const isLocalOnly = doc.id.startsWith('local-draft-') || doc.id.startsWith('draft-demo-') || doc.id.startsWith('cls-assignment-');
      if (isLocalOnly) {
        if (doc.draftStorageKey) {
          const cur = safeStorage.getJson<any>(doc.draftStorageKey, {});
          cur.title = trimmedTitle;
          cur.updatedAt = Date.now();
          safeStorage.setJson(doc.draftStorageKey, cur);
        }
        setDocuments(prev => prev.map(d => d.id === doc.id ? { ...d, title: trimmedTitle, updatedAt: Date.now() } : d));
        toast.success('Draft renamed');
      } else {
        const res = await renameAssignment(doc.id, trimmedTitle, doc.revision || 1);
        setDocuments(prev => prev.map(d => d.id === doc.id ? { ...d, title: trimmedTitle, revision: res.revision, updatedAt: Date.now() } : d));
        toast.success('Assignment renamed');
      }
      setRenameModalConfig({ isOpen: false, doc: null, newTitle: '' });
    } catch (err: any) {
      console.error('[DocsPage] Error renaming assignment:', err);
      toast.error(err.message || 'Failed to rename assignment');
    } finally {
      setIsRenaming(false);
    }
  };

  // ── Confirm Delete Action ───────────────────────────────────────────────────
  const handleConfirmDelete = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    // Invalidate any in-flight fetches so an older response cannot overwrite newer deletion state
    fetchSeqRef.current++;
    safeStorage.setItem('elora_docs_interacted', 'true');

    try {
      if (deleteModalConfig.mode === 'single') {
        const doc = deleteModalConfig.targetDoc;
        if (!doc) return;

        const isLocalOnly = doc.id.startsWith('local-draft-') || doc.id.startsWith('draft-demo-') || doc.id.startsWith('cls-assignment-');
        if (isLocalOnly) {
          try {
            if (doc.draftStorageKey) {
              safeStorage.removeItem(doc.draftStorageKey);
            }
            safeStorage.removeItem(`elora_assignment_draft_${doc.id}`);
            assignmentDraftService.clearDraftsForAssignment(doc.id);

            if (doc.id.startsWith('cls-assignment-') || doc.id.startsWith('draft-demo-')) {
              const deletedDemoIds = safeStorage.getJson<string[]>('elora_deleted_demo_ids', []);
              if (!deletedDemoIds.includes(doc.id)) {
                safeStorage.setJson('elora_deleted_demo_ids', [...deletedDemoIds, doc.id]);
              }
            }
          } catch (storageErr) {
            console.warn('[DocsPage] Error cleaning local draft storage:', storageErr);
          }

          deletedDocIdsRef.current.add(doc.id);
          setDocuments(prev => prev.filter(d => d.id !== doc.id));
          setSelectedDocIds(prev => {
            const next = new Set(prev);
            next.delete(doc.id);
            return next;
          });
          toast.success('Draft deleted');
        } else {
          // Server authoritative: call deleteAssignment first
          const deleteRes = await deleteAssignment(doc.id);

          // Local storage cleanup must NEVER fail the server deletion flow
          try {
            if (doc.draftStorageKey) {
              safeStorage.removeItem(doc.draftStorageKey);
            }
            safeStorage.removeItem(`elora_assignment_draft_${doc.id}`);
            assignmentDraftService.clearDraftsForAssignment(doc.id);
          } catch (storageErr) {
            console.warn('[DocsPage] Error removing local storage item:', storageErr);
          }

          // UI updates only after server confirms deletion (or confirmed already deleted)
          if (deleteRes?.success) {
            deletedDocIdsRef.current.add(doc.id);
            setDocuments(prev => prev.filter(d => d.id !== doc.id));
            setSelectedDocIds(prev => {
              const next = new Set(prev);
              next.delete(doc.id);
              return next;
            });
            toast.success(deleteRes.alreadyDeleted ? 'Document removed' : 'Assignment deleted');
          }
        }
      } else {
        // Bulk delete: use snapshot of target IDs to avoid search/filter race conditions
        const targetIds = deleteModalConfig.targetDocIds && deleteModalConfig.targetDocIds.length > 0
          ? deleteModalConfig.targetDocIds
          : Array.from(selectedDocIds);

        const localIds = targetIds.filter(id => id.startsWith('draft-demo-') || id.startsWith('cls-assignment-') || id.startsWith('local-draft-'));
        const serverIds = targetIds.filter(id => !localIds.includes(id));

        const confirmedDeletedIds: string[] = [...localIds];

        // Track local demo deletions
        const demoLocalIds = localIds.filter(id => id.startsWith('cls-assignment-') || id.startsWith('draft-demo-'));
        if (demoLocalIds.length > 0) {
          try {
            const deletedDemoIds = safeStorage.getJson<string[]>('elora_deleted_demo_ids', []);
            const updated = Array.from(new Set([...deletedDemoIds, ...demoLocalIds]));
            safeStorage.setJson('elora_deleted_demo_ids', updated);
          } catch {}
        }

        if (serverIds.length > 0) {
          const res = await bulkDeleteAssignments(serverIds);
          if (Array.isArray(res.deletedIds)) {
            confirmedDeletedIds.push(...res.deletedIds);
          }
          if (res.failedIds && res.failedIds.length > 0) {
            toast.error(`Could not delete ${res.failedIds.length} item(s)`);
          }
        }

        // Clean local drafts safely without letting storage errors abort state updates
        confirmedDeletedIds.forEach(id => {
          try {
            safeStorage.removeItem(`elora_assignment_draft_${id}`);
          } catch (storageErr) {
            console.warn('[DocsPage] Error removing local storage item in bulk delete:', storageErr);
          }
        });
        assignmentDraftService.clearDraftsForAssignments(confirmedDeletedIds);

        // Record confirmed deleted IDs
        confirmedDeletedIds.forEach(id => deletedDocIdsRef.current.add(id));

        // Server authoritative: update documents list only with confirmed deleted items
        setDocuments(prev => prev.filter(d => !confirmedDeletedIds.includes(d.id)));
        setSelectedDocIds(prev => {
          const next = new Set(prev);
          confirmedDeletedIds.forEach(id => next.delete(id));
          return next;
        });

        if (confirmedDeletedIds.length > 0) {
          toast.success(`${confirmedDeletedIds.length} document${confirmedDeletedIds.length > 1 ? 's' : ''} deleted`);
        }
      }

      setDeleteModalConfig({ isOpen: false, mode: 'single' });
    } catch (err: any) {
      console.error('[DocsPage] Error deleting:', err);
      toast.error(err.message || 'Failed to delete');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="flex-1 min-h-screen bg-[#FBF9F5] text-slate-800 flex flex-col">
      {/* ── Top Header ──────────────────────────────────────────────────────── */}
      <div className="border-b border-[#EAE7DD] bg-white px-6 py-6 sm:px-8">
        <div className="max-w-6xl mx-auto flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <div className={`p-2 rounded-xl ${theme.badgeBg} ${theme.badgeText}`}>
                <Folder className="w-5 h-5" />
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Documents
              </h1>
            </div>
            <p className="text-sm text-slate-500 mt-1">
              {inferredRole === 'teacher' 
                ? 'Manage assignment drafts, published materials, and interactive simulations.'
                : inferredRole === 'student'
                ? 'Review practice missions, assigned coursework, and study activities.'
                : 'Track learning materials and classwork assigned to your child.'}
            </p>
          </div>

          {inferredRole === 'teacher' && (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleCreateNew}
                className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-sm shadow-sm transition-all hover:-translate-y-0.5 active:translate-y-0 ${theme.primaryBtn}`}
              >
                <Plus className="w-4 h-4" />
                <span>New Assignment</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ── Workspace Body ──────────────────────────────────────────────────── */}
      <div className="max-w-6xl mx-auto w-full px-4 sm:px-8 py-6 flex-1 flex flex-col relative pb-28">
        
        {/* ── Filter Tabs & Search Controls ─────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#EAE7DD]">
          {/* Segmented Filter Tabs */}
          <div className="flex items-center gap-1.5 p-1 bg-white border border-[#EAE7DD] rounded-xl shadow-xs self-start">
            <button
              type="button"
              onClick={() => handleSelectFilter('all')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 ${
                selectedFilter === 'all'
                  ? `${theme.badgeBg} ${theme.badgeText}`
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <span>All</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold ${
                selectedFilter === 'all' ? 'bg-white shadow-xs' : 'bg-slate-100 text-slate-600'
              }`}>
                {counts.all}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectFilter('draft')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 ${
                selectedFilter === 'draft'
                  ? `${theme.badgeBg} ${theme.badgeText}`
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <span>Drafts</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold ${
                selectedFilter === 'draft' ? 'bg-white shadow-xs' : 'bg-slate-100 text-slate-600'
              }`}>
                {counts.draft}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectFilter('published')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 ${
                selectedFilter === 'published'
                  ? `${theme.badgeBg} ${theme.badgeText}`
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <span>Published</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold ${
                selectedFilter === 'published' ? 'bg-white shadow-xs' : 'bg-slate-100 text-slate-600'
              }`}>
                {counts.published}
              </span>
            </button>
          </div>

          {/* Search Input & Refresh */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-72">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search assignments or topics..."
                className="w-full pl-9 pr-8 py-2 bg-white border border-[#EAE7DD] rounded-xl text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 transition-colors shadow-xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={fetchDocuments}
              title="Refresh documents"
              className="p-2 text-slate-500 hover:text-slate-800 hover:bg-white border border-[#EAE7DD] rounded-xl transition-colors shadow-xs shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* ── Document Workspace Content ────────────────────────────────────── */}
        <div className="mt-6 flex-1">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-400 gap-3">
              <RefreshCw className="w-6 h-6 animate-spin" />
              <p className="text-xs font-medium">Loading documents...</p>
            </div>
          ) : filteredDocuments.length === 0 ? (
            /* ── Quiet, Purposeful Empty State ── */
            <div className="bg-white border border-[#EAE7DD] rounded-2xl p-12 text-center flex flex-col items-center justify-center max-w-lg mx-auto mt-8 shadow-xs">
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-4 ${theme.badgeBg} ${theme.badgeText}`}>
                <Folder className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-slate-800 mb-1.5">
                {searchQuery 
                  ? 'No matching documents found' 
                  : selectedFilter === 'draft' 
                  ? 'No drafts saved' 
                  : selectedFilter === 'published' 
                  ? 'No published assignments' 
                  : 'No documents yet'}
              </h3>
              <p className="text-xs text-slate-500 max-w-sm mb-6 leading-relaxed">
                {searchQuery
                  ? `No documents matched "${searchQuery}". Try adjusting your keywords.`
                  : inferredRole === 'teacher'
                  ? 'Assignments created or saved in Assignment Studio will appear here automatically.'
                  : 'Course materials and assignments will be listed here once assigned by the teacher.'}
              </p>

              {inferredRole === 'teacher' && !searchQuery && (
                <button
                  type="button"
                  onClick={handleCreateNew}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold shadow-xs transition-all ${theme.primaryBtn}`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create Assignment</span>
                </button>
              )}
            </div>
          ) : (
            /* ── Structured Document Table / Card View ── */
            <div className="bg-white border border-[#EAE7DD] rounded-2xl shadow-xs overflow-hidden">
              {/* Desktop / Tablet Table View */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#EAE7DD] bg-slate-50/60 text-[11px] font-bold text-slate-500 tracking-wider uppercase">
                      <th className="py-3.5 pl-5 pr-2 w-10">
                        <button
                          type="button"
                          onClick={handleToggleSelectAll}
                          className="p-1 rounded text-slate-400 hover:text-slate-600 focus:outline-none transition-colors"
                          title={isAllFilteredSelected ? "Deselect all" : "Select all"}
                        >
                          {isAllFilteredSelected ? (
                            <CheckSquare className={`w-4 h-4 ${theme.accentText}`} />
                          ) : isSomeFilteredSelected ? (
                            <MinusSquare className={`w-4 h-4 ${theme.accentText}`} />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                      </th>
                      <th className="py-3.5 px-4">Document</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4">Mode & Content</th>
                      <th className="py-3.5 px-4">Class</th>
                      <th className="py-3.5 px-4">Last Updated</th>
                      <th className="py-3.5 px-5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAE7DD] text-xs">
                    {filteredDocuments.map((doc) => {
                      const isDraft = doc.status === 'draft';
                      const isSelected = selectedDocIds.has(doc.id);
                      return (
                        <tr 
                          key={doc.id}
                          onClick={() => handleOpenDocument(doc)}
                          className={`group cursor-pointer transition-colors ${
                            isSelected ? 'bg-slate-50/80' : theme.hoverBg
                          }`}
                        >
                          {/* Selection Checkbox */}
                          <td className="py-4 pl-5 pr-2 w-10" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={(e) => handleToggleSelectDoc(doc.id, e)}
                              className="p-1 rounded text-slate-400 hover:text-slate-600 focus:outline-none transition-colors"
                              title={isSelected ? "Deselect" : "Select"}
                            >
                              {isSelected ? (
                                <CheckSquare className={`w-4 h-4 ${theme.accentText}`} />
                              ) : (
                                <Square className="w-4 h-4 hover:text-slate-500" />
                              )}
                            </button>
                          </td>

                          {/* Title & Mode Icon */}
                          <td className="py-4 px-4">
                            <div className="flex items-center gap-3">
                              <div className={`p-2 rounded-xl shrink-0 ${theme.badgeBg} ${theme.badgeText}`}>
                                {doc.assignmentMode === 'gamified' ? (
                                  <Gamepad2 className="w-4 h-4" />
                                ) : doc.hasArtifact ? (
                                  <Sparkles className="w-4 h-4" />
                                ) : (
                                  <FileText className="w-4 h-4" />
                                )}
                              </div>
                              <div className="min-w-0 max-w-sm">
                                <div className="font-bold text-slate-900 group-hover:text-slate-950 truncate">
                                  {doc.title}
                                </div>
                                {doc.topic && (
                                  <div className="text-[11px] text-slate-400 truncate mt-0.5">
                                    {doc.topic}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* Status Badge */}
                          <td className="py-4 px-4 whitespace-nowrap">
                            {isDraft ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/60">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                Draft
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                Published
                              </span>
                            )}
                          </td>

                          {/* Question Count / Content */}
                          <td className="py-4 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-1.5 text-slate-600">
                              {doc.questionCount !== undefined && doc.questionCount > 0 ? (
                                <span>{doc.questionCount} Questions</span>
                              ) : doc.hasArtifact ? (
                                <span>Interactive Simulation</span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </div>
                          </td>

                          {/* Class / Subject */}
                          <td className="py-4 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-1.5 text-slate-700 font-medium">
                              <BookOpen className="w-3.5 h-3.5 text-slate-400" />
                              <span className="truncate max-w-[140px]">{doc.className}</span>
                            </div>
                          </td>

                          {/* Last Updated */}
                          <td className="py-4 px-4 whitespace-nowrap text-slate-500">
                            <div className="flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-slate-400" />
                              <span>{formatFriendlyDate(doc.updatedAt)}</span>
                            </div>
                          </td>

                          {/* Action Button & Overflow Menu */}
                          <td className="py-4 px-5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            <div className="relative inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenDocument(doc);
                                }}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                                  isDraft 
                                    ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50' 
                                    : `${theme.badgeBg} ${theme.badgeBorder} ${theme.badgeText} hover:opacity-90`
                                }`}
                              >
                                <span>{inferredRole === 'teacher' ? 'Open in Studio' : 'Open'}</span>
                                <ExternalLink className="w-3 h-3" />
                              </button>

                              {/* Overflow Menu Button */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenuDocId(openMenuDocId === doc.id ? null : doc.id);
                                }}
                                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                                title="More actions"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>

                              {/* Overflow Dropdown */}
                              {openMenuDocId === doc.id && (
                                <div className="absolute right-0 top-full mt-1.5 w-44 bg-white rounded-xl shadow-[0_12px_32px_-4px_rgba(40,25,61,0.18)] border border-[#EAE7DD] py-1.5 z-30 text-xs text-left animate-in fade-in zoom-in-95">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuDocId(null);
                                      handleOpenDocument(doc);
                                    }}
                                    className="w-full px-3.5 py-2 flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 font-medium transition-colors"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                                    <span>Open</span>
                                  </button>

                                  {inferredRole === 'teacher' && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenMenuDocId(null);
                                          setRenameModalConfig({
                                            isOpen: true,
                                            doc,
                                            newTitle: doc.title,
                                          });
                                        }}
                                        className="w-full px-3.5 py-2 flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 font-medium transition-colors"
                                      >
                                        <Edit3 className="w-3.5 h-3.5 text-slate-400" />
                                        <span>Rename</span>
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenMenuDocId(null);
                                          handleDuplicate(doc);
                                        }}
                                        disabled={isDuplicatingId === doc.id}
                                        className="w-full px-3.5 py-2 flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 font-medium transition-colors disabled:opacity-50"
                                      >
                                        {isDuplicatingId === doc.id ? (
                                          <RefreshCw className="w-3.5 h-3.5 text-slate-400 animate-spin" />
                                        ) : (
                                          <Copy className="w-3.5 h-3.5 text-slate-400" />
                                        )}
                                        <span>Duplicate</span>
                                      </button>
                                    </>
                                  )}

                                  <div className="my-1 border-t border-slate-100" />

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuDocId(null);
                                      setDeleteModalConfig({
                                        isOpen: true,
                                        mode: 'single',
                                        targetDoc: doc,
                                        targetDocIds: [doc.id],
                                      });
                                    }}
                                    className="w-full px-3.5 py-2 flex items-center gap-2.5 text-rose-600 hover:bg-rose-50 font-medium transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                                    <span>Delete</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List View */}
              <div className="md:hidden">
                {filteredDocuments.length > 0 && (
                  <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50/60 border-b border-[#EAE7DD] text-xs font-semibold text-slate-600">
                    <button
                      type="button"
                      onClick={handleToggleSelectAll}
                      className="flex items-center gap-2 text-slate-600 hover:text-slate-900 focus:outline-none"
                    >
                      {isAllFilteredSelected ? (
                        <CheckSquare className={`w-4 h-4 ${theme.accentText}`} />
                      ) : isSomeFilteredSelected ? (
                        <MinusSquare className={`w-4 h-4 ${theme.accentText}`} />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400" />
                      )}
                      <span>{isAllFilteredSelected ? 'Deselect all' : 'Select all'}</span>
                    </button>
                    <span className="text-[11px] text-slate-400 font-medium">
                      {filteredDocuments.length} {filteredDocuments.length === 1 ? 'item' : 'items'}
                    </span>
                  </div>
                )}
                <div className="divide-y divide-[#EAE7DD]">
                {filteredDocuments.map((doc) => {
                  const isDraft = doc.status === 'draft';
                  const isSelected = selectedDocIds.has(doc.id);
                  return (
                    <div 
                      key={doc.id}
                      onClick={() => handleOpenDocument(doc)}
                      className={`p-4 active:bg-slate-50 transition-colors cursor-pointer flex flex-col gap-3 relative ${
                        isSelected ? 'bg-slate-50/80' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {/* Checkbox */}
                          <button
                            type="button"
                            onClick={(e) => handleToggleSelectDoc(doc.id, e)}
                            className="p-1 rounded text-slate-400 hover:text-slate-600 focus:outline-none shrink-0"
                          >
                            {isSelected ? (
                              <CheckSquare className={`w-4 h-4 ${theme.accentText}`} />
                            ) : (
                              <Square className="w-4 h-4" />
                            )}
                          </button>

                          <div className={`p-2 rounded-xl shrink-0 ${theme.badgeBg} ${theme.badgeText}`}>
                            {doc.assignmentMode === 'gamified' ? (
                              <Gamepad2 className="w-4 h-4" />
                            ) : doc.hasArtifact ? (
                              <Sparkles className="w-4 h-4" />
                            ) : (
                              <FileText className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-slate-900 truncate">
                              {doc.title}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate mt-0.5">
                              {doc.className}
                            </div>
                          </div>
                        </div>

                        {/* Status & Overflow */}
                        <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                          {isDraft ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/60">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                              Draft
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              Published
                            </span>
                          )}

                          <div className="relative">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuDocId(openMenuDocId === doc.id ? null : doc.id);
                              }}
                              className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>

                            {openMenuDocId === doc.id && (
                              <div className="absolute right-0 top-full mt-1.5 w-40 bg-white rounded-xl shadow-xl border border-[#EAE7DD] py-1.5 z-30 text-xs text-left">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuDocId(null);
                                    handleOpenDocument(doc);
                                  }}
                                  className="w-full px-3 py-2 flex items-center gap-2 text-slate-700 hover:bg-slate-50 font-medium"
                                >
                                  <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                                  <span>Open</span>
                                </button>
                                {inferredRole === 'teacher' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuDocId(null);
                                        setRenameModalConfig({ isOpen: true, doc, newTitle: doc.title });
                                      }}
                                      className="w-full px-3 py-2 flex items-center gap-2 text-slate-700 hover:bg-slate-50 font-medium"
                                    >
                                      <Edit3 className="w-3.5 h-3.5 text-slate-400" />
                                      <span>Rename</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuDocId(null);
                                        handleDuplicate(doc);
                                      }}
                                      className="w-full px-3 py-2 flex items-center gap-2 text-slate-700 hover:bg-slate-50 font-medium"
                                    >
                                      <Copy className="w-3.5 h-3.5 text-slate-400" />
                                      <span>Duplicate</span>
                                    </button>
                                  </>
                                )}
                                <div className="my-1 border-t border-slate-100" />
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuDocId(null);
                                    setDeleteModalConfig({
                                      isOpen: true,
                                      mode: 'single',
                                      targetDoc: doc,
                                      targetDocIds: [doc.id],
                                    });
                                  }}
                                  className="w-full px-3 py-2 flex items-center gap-2 text-rose-600 hover:bg-rose-50 font-medium"
                                >
                                  <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                                  <span>Delete</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                        <div className="flex items-center gap-2">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          <span>{formatFriendlyDate(doc.updatedAt)}</span>
                        </div>

                        <span className="font-semibold text-slate-600">
                          {doc.questionCount !== undefined && doc.questionCount > 0 
                            ? `${doc.questionCount} Questions` 
                            : doc.hasArtifact 
                            ? 'Simulation' 
                            : 'Standard'}
                        </span>
                      </div>
                    </div>
                  );
                })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Contextual Bulk Action Toolbar ──────────────────────────────────── */}
      <AnimatePresence>
        {selectedDocIds.size > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="fixed bottom-6 inset-x-0 mx-auto max-w-md z-40 px-4 pointer-events-none"
          >
            <div className="bg-white/95 backdrop-blur-md border border-[#EAE7DD] shadow-[0_20px_50px_-10px_rgba(40,25,61,0.22)] rounded-2xl p-2.5 sm:p-3 flex items-center justify-between gap-3 pointer-events-auto">
              <div className="flex items-center gap-2.5 pl-2">
                <div className={`w-2.5 h-2.5 rounded-full ${theme.topBarBg}`} />
                <span className="text-xs font-bold text-slate-800">
                  {selectedDocIds.size} document{selectedDocIds.size > 1 ? 's' : ''} selected
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors"
                >
                  Clear
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setDeleteModalConfig({
                      isOpen: true,
                      mode: 'bulk',
                      targetCount: selectedDocIds.size,
                      targetDocIds: Array.from(selectedDocIds),
                      isAllInView: isAllFilteredSelected,
                      filterAtOpen: selectedFilter,
                      searchAtOpen: searchQuery.trim(),
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-xs transition-all hover:-translate-y-0.5 active:translate-y-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{selectedDocIds.size === 1 ? 'Delete' : `Delete ${selectedDocIds.size}`}</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Polished Delete Confirmation Modal (SignOutModal Style) ─────────── */}
      <AnimatePresence>
        {deleteModalConfig.isOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isDeleting && setDeleteModalConfig({ isOpen: false, mode: 'single' })}
              className="absolute inset-0 bg-[#28193D]/40 backdrop-blur-md"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-md overflow-hidden bg-white rounded-2xl shadow-[0_32px_64px_-16px_rgba(40,25,61,0.25)] border border-[#EAE7DD]"
            >
              {/* Top color bar matching role */}
              <div className={`h-2 w-full ${theme.topBarBg}`} />

              <div className="absolute top-6 right-4 z-10">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeleteModalConfig({ isOpen: false, mode: 'single' })}
                  className="p-2 bg-slate-50 hover:bg-slate-100 rounded-full text-slate-400 hover:text-slate-600 transition-all disabled:opacity-50"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="p-8 pb-10">
                <div className="flex flex-col items-center text-center">
                  <div className="w-16 h-16 rounded-2xl flex items-center justify-center mb-6 shadow-sm border border-rose-100 bg-rose-50">
                    <Trash2 size={32} className="text-rose-600" />
                  </div>
                  
                  <h2 className="text-2xl font-bold text-slate-800 mb-3 tracking-tight">
                    {deleteModalInfo.title}
                  </h2>
                  <p className="text-slate-500 font-medium mb-8 leading-relaxed max-w-[320px] text-sm">
                    {deleteModalInfo.description}
                  </p>

                  <div className="flex flex-col gap-3 w-full">
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={handleConfirmDelete}
                      className="w-full py-3.5 px-4 rounded-xl text-white font-bold text-[15px] bg-rose-600 hover:bg-rose-700 shadow-sm transition-all hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60 flex items-center justify-center gap-2"
                    >
                      {isDeleting && <RefreshCw className="w-4 h-4 animate-spin" />}
                      <span>{isDeleting ? 'Deleting...' : 'Delete Permanently'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => setDeleteModalConfig({ isOpen: false, mode: 'single' })}
                      className="w-full py-3.5 px-4 rounded-xl text-slate-600 font-bold text-[15px] hover:bg-slate-50 border border-slate-200 transition-all disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── Polished Rename Modal (SignOutModal Style) ───────────────────────── */}
      <AnimatePresence>
        {renameModalConfig.isOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isRenaming && setRenameModalConfig({ isOpen: false, doc: null, newTitle: '' })}
              className="absolute inset-0 bg-[#28193D]/40 backdrop-blur-md"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-md overflow-hidden bg-white rounded-2xl shadow-[0_32px_64px_-16px_rgba(40,25,61,0.25)] border border-[#EAE7DD]"
            >
              {/* Top color bar matching role */}
              <div className={`h-2 w-full ${theme.topBarBg}`} />

              <div className="absolute top-6 right-4 z-10">
                <button
                  type="button"
                  disabled={isRenaming}
                  onClick={() => setRenameModalConfig({ isOpen: false, doc: null, newTitle: '' })}
                  className="p-2 bg-slate-50 hover:bg-slate-100 rounded-full text-slate-400 hover:text-slate-600 transition-all disabled:opacity-50"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="p-8 pb-10">
                <div className="flex flex-col items-center text-center">
                  <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-6 shadow-sm border border-slate-100 ${theme.badgeBg}`}>
                    <Edit3 size={28} className={theme.accentText} />
                  </div>
                  
                  <h2 className="text-2xl font-bold text-slate-800 mb-2 tracking-tight">
                    Rename document
                  </h2>
                  <p className="text-slate-500 font-medium mb-6 text-sm">
                    Enter a new title for this assignment.
                  </p>

                  <form onSubmit={handleConfirmRename} className="w-full flex flex-col gap-4">
                    <input
                      type="text"
                      autoFocus
                      value={renameModalConfig.newTitle}
                      onChange={(e) => setRenameModalConfig(prev => ({ ...prev, newTitle: e.target.value }))}
                      placeholder="Assignment title"
                      className="w-full px-4 py-3 bg-slate-50/70 border border-[#EAE7DD] rounded-xl text-sm font-semibold text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-slate-400 transition-all"
                    />

                    <div className="flex flex-col gap-3 w-full mt-2">
                      <button
                        type="submit"
                        disabled={isRenaming || !renameModalConfig.newTitle.trim()}
                        className={`w-full py-3.5 px-4 rounded-xl text-white font-bold text-[15px] shadow-sm transition-all hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60 flex items-center justify-center gap-2 ${theme.primaryBtn}`}
                      >
                        {isRenaming && <RefreshCw className="w-4 h-4 animate-spin" />}
                        <span>{isRenaming ? 'Saving...' : 'Save Title'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isRenaming}
                        onClick={() => setRenameModalConfig({ isOpen: false, doc: null, newTitle: '' })}
                        className="w-full py-3.5 px-4 rounded-xl text-slate-600 font-bold text-[15px] hover:bg-slate-50 border border-slate-200 transition-all disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
