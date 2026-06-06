const fs = require('fs');
const file = 'c:/Users/tweet/elora(new)/elora-verification-ui/src/pages/TeacherDashboardPage.tsx';
let content = fs.readFileSync(file, 'utf8');

const targetStr = `<div className="relative inline-flex items-center gap-2">
                                                <button
                                                    onClick={() => navigate(\`\${assignmentsPath}/new\`)}
                                                    className={isDemo
                                                        ? 'inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-700'
                                                        : 'inline-flex items-center gap-2 rounded-lg bg-[#28536B] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#204456]'}
                                                >
                                                    <Plus size={15} />
                                                    Create Assignment
                                                </button>
                                            </div>`;

const newStr = `<div className="relative inline-flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => setIsReviewFilterMenuOpen((prev) => !prev)}
                                                    className={\`inline-flex h-10 w-10 items-center justify-center rounded-lg border transition-all duration-200 \${
                                                        isReviewFilterMenuOpen 
                                                            ? 'border-teal-200 bg-teal-50 text-teal-700' 
                                                            : 'border-slate-200/70 bg-white text-slate-600 hover:-translate-y-[1px] hover:border-slate-300 hover:text-slate-900'
                                                    }\`}
                                                    aria-label="Toggle assignment filters"
                                                    title="Filters"
                                                >
                                                    <SlidersHorizontal size={15} />
                                                </button>
                                                <button
                                                    onClick={() => navigate(\`\${assignmentsPath}/new\`)}
                                                    className={isDemo
                                                        ? 'inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-700'
                                                        : 'inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700'}
                                                >
                                                    <Plus size={15} />
                                                    Create Assignment
                                                </button>
                                            </div>`;

content = content.replace(targetStr, newStr);

const filterBarRegex = /<div className=\"w-full mb-6\">\s*<AssignmentFilterBar\s+accentColor=\"text-\\[#28536B\\]\"\s+classes=\{reviewClasses\}[\s\S]*?<\/AssignmentFilterBar>\s*<\/div>/g;

const newFilterBar = `<AnimatePresence>
                                                            {isReviewFilterMenuOpen && (
                                                                <motion.div
                                                                    initial={{ height: 0, opacity: 0, marginTop: 0 }}
                                                                    animate={{ height: 'auto', opacity: 1, marginTop: 16 }}
                                                                    exit={{ height: 0, opacity: 0, marginTop: 0 }}
                                                                    transition={{ duration: 0.2 }}
                                                                    className="w-full overflow-hidden"
                                                                >
                                                                    <div className="w-full pb-4">
                                                                        <AssignmentFilterBar
                                                                            accentColor="text-[#28536B]"
                                                                            classes={reviewClasses}
                                                                            activeClass={reviewClassFilter}
                                                                            onClassChange={setReviewClassFilter}
                                                                            activeStatus={reviewStatusFilter}
                                                                            onStatusChange={setReviewStatusFilter}
                                                                            activeType={reviewTypeFilter}
                                                                            onTypeChange={setReviewTypeFilter}
                                                                        />
                                                                    </div>
                                                                </motion.div>
                                                            )}
                                                        </AnimatePresence>`;

content = content.replace(filterBarRegex, newFilterBar);

fs.writeFileSync(file, content, 'utf8');
console.log('Fixed toggle button and animation.');
