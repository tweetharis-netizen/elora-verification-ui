// NOTE: parentChildrenService is used ONLY in demo mode (isDemo === true).
// Real parent users get their children from useParentChildren → dataService.getParentChildren()
// → GET /api/parent/children (server-authoritative, JWT-protected).
// Do NOT add a backend fetch here; this service is intentionally demo-only local state.

export interface ChildProfile {
    id: string;
    name: string;
    level: string;
}

const STORAGE_KEY = 'elora_parent_children_list';

class ParentChildrenService {
    private children: ChildProfile[] = [];

    constructor() {
        this.loadFromStorage();
    }

    private loadFromStorage() {
        if (typeof window === 'undefined') return;
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
            try {
                this.children = JSON.parse(saved);
            } catch {
                // Corrupted value — start fresh rather than falling back to demo data
                this.children = [];
            }
        }
        // No else-branch: start empty. Demo children are injected by the demo
        // parent page directly; we must never seed them for real users.
    }

    private saveToStorage() {
        if (typeof window === 'undefined') return;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.children));
    }

    getChildren(): ChildProfile[] {
        return [...this.children];
    }

    addChild(name: string, level: string): ChildProfile {
        const newChild: ChildProfile = {
            id: `child_${Date.now()}`,
            name,
            level,
        };
        this.children.push(newChild);
        this.saveToStorage();
        window.dispatchEvent(new CustomEvent('elora-children-updated'));
        return newChild;
    }

    removeChild(id: string) {
        this.children = this.children.filter(c => c.id !== id);
        this.saveToStorage();
        window.dispatchEvent(new CustomEvent('elora-children-updated'));
    }
}

export const parentChildrenService = new ParentChildrenService();
