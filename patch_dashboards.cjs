const fs = require('fs');

function patchTeacher() {
    const file = 'c:/Users/tweet/elora(new)/elora-verification-ui/src/pages/TeacherDashboardPage.tsx';
    let content = fs.readFileSync(file, 'utf8');

    if (!content.includes('framer-motion')) {
        content = content.replace("import {", "import { motion, AnimatePresence } from 'framer-motion';\nimport {");
    }
    if (!content.includes('SlidersHorizontal')) {
        content = content.replace(/import \{([^}]+)\} from 'lucide-react';/, (m, p1) => {
            return `import {${p1}, SlidersHorizontal} from 'lucide-react';`;
        });
    }

    const createAssignmentBtnRegex = /<button[\s\S]*?<Plus size=\{15\} \/>\s*Create Assignment\s*<\/button>/;
    const match = content.match(createAssignmentBtnRegex);
    if (match && !content.includes('<SlidersHorizontal')) {
        const wrapped = `
                                                <div className="flex items-center gap-3">
                                                    <button
                                                        onClick={() => setIsReviewFilterMenuOpen(!isReviewFilterMenuOpen)}
                                                        className={\`inline-flex items-center justify-center p-2.5 rounded-xl border \${isReviewFilterMenuOpen ? 'border-teal-500 text-teal-600 bg-teal-50' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'} shadow-sm transition-colors\`}
                                                    >
                                                        <SlidersHorizontal size={18} />
                                                    </button>
                                                    ${match[0]}
                                                </div>
        `;
        content = content.replace(match[0], wrapped);
    }

    const filterBarRegex = /(<div className="w-full">\s*<AssignmentFilterBar[\s\S]*?\/>\s*<\/div>)/;
    const filterMatch = content.match(filterBarRegex);
    if (filterMatch && !filterMatch[0].includes('AnimatePresence')) {
        const wrappedFilter = `
                                                        <AnimatePresence>
                                                            {isReviewFilterMenuOpen && (
                                                                <motion.div
                                                                    initial={{ height: 0, opacity: 0, marginTop: 0 }}
                                                                    animate={{ height: 'auto', opacity: 1, marginTop: 16 }}
                                                                    exit={{ height: 0, opacity: 0, marginTop: 0 }}
                                                                    transition={{ duration: 0.2 }}
                                                                    className="w-full overflow-hidden"
                                                                >
                                                                    ${filterMatch[0]}
                                                                </motion.div>
                                                            )}
                                                        </AnimatePresence>
        `;
        content = content.replace(filterMatch[0], wrappedFilter);
    }

    fs.writeFileSync(file, content, 'utf8');
    console.log('Teacher patched');
}

function patchStudent() {
    const file = 'c:/Users/tweet/elora(new)/elora-verification-ui/src/pages/StudentDashboardPage.tsx';
    let content = fs.readFileSync(file, 'utf8');

    if (!content.includes('framer-motion')) {
        content = content.replace("import {", "import { motion, AnimatePresence } from 'framer-motion';\nimport {");
    }
    if (!content.includes('SlidersHorizontal')) {
        content = content.replace(/import \{([^}]+)\} from 'lucide-react';/, (m, p1) => {
            return `import {${p1}, SlidersHorizontal} from 'lucide-react';`;
        });
    }

    if (!content.includes('isFiltersOpen')) {
        content = content.replace('const [isTasksExpanded, setIsTasksExpanded] = useState(false);', `const [isFiltersOpen, setIsFiltersOpen] = useState(false);\n    const [isTasksExpanded, setIsTasksExpanded] = useState(false);`);
    }

    const searchBarRegex = /(<div className="w-full md:max-w-md">\s*<AssignmentSearchBar[\s\S]*?\/>\s*<\/div>)/;
    const searchMatch = content.match(searchBarRegex);
    if (searchMatch && !content.includes('<SlidersHorizontal')) {
        const wrapped = `
                                                        <div className="flex items-center gap-3 w-full md:max-w-md">
                                                            <div className="flex-1">
                                                                ${searchMatch[0].replace('w-full md:max-w-md', 'w-full')}
                                                            </div>
                                                            <button
                                                                onClick={() => setIsFiltersOpen(!isFiltersOpen)}
                                                                className={\`inline-flex items-center justify-center p-2.5 rounded-xl border \${isFiltersOpen ? 'border-purple-500 text-purple-600 bg-purple-50' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'} shadow-sm transition-colors\`}
                                                            >
                                                                <SlidersHorizontal size={18} />
                                                            </button>
                                                        </div>
        `;
        content = content.replace(searchMatch[0], wrapped);
    }

    const filterBarRegex = /(<div className="w-full mt-4">\s*<AssignmentFilterBar[\s\S]*?\/>\s*<\/div>)/;
    const filterMatch = content.match(filterBarRegex);
    if (filterMatch && !filterMatch[0].includes('AnimatePresence')) {
        const wrappedFilter = `
                                                        <AnimatePresence>
                                                            {isFiltersOpen && (
                                                                <motion.div
                                                                    initial={{ height: 0, opacity: 0 }}
                                                                    animate={{ height: 'auto', opacity: 1 }}
                                                                    exit={{ height: 0, opacity: 0 }}
                                                                    transition={{ duration: 0.2 }}
                                                                    className="w-full overflow-hidden"
                                                                >
                                                                    ${filterMatch[0]}
                                                                </motion.div>
                                                            )}
                                                        </AnimatePresence>
        `;
        content = content.replace(filterMatch[0], wrappedFilter);
    }

    fs.writeFileSync(file, content, 'utf8');
    console.log('Student patched');
}

patchTeacher();
patchStudent();
