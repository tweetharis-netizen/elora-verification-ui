const fs = require('fs');
const filepath = 'c:/Users/tweet/elora(new)/elora-verification-ui/src/pages/StudentDashboardPage.tsx';
let content = fs.readFileSync(filepath, 'utf8');

const targetStr = `                                                                        {(searchQuery !== '' || activeClassFilter || reviewLifecycleFilter !== 'all') && (
                                                                            <button 
                                                                                onClick={() => {
                                                                                    setSearchQuery('');
                                                                                    setActiveClassFilter(null);
                                                                    )}
                                                                </div>
                                                                );
                                                            };`.replace(/\r\n/g, '\n');

const replacementStr = `                                                                        {(searchQuery !== '' || activeClassFilter || reviewLifecycleFilter !== 'all') && (
                                                                            <button 
                                                                                onClick={() => {
                                                                                    setSearchQuery('');
                                                                                    setActiveClassFilter(null);
                                                                                    setReviewLifecycleFilter('all');
                                                                                }}
                                                                                className="mt-4 px-4 py-2 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 transition-colors text-sm font-medium"
                                                                            >
                                                                                Clear filters
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                );
                                                            }`.replace(/\r\n/g, '\n');

let normalizedContent = content.replace(/\r\n/g, '\n');
if (normalizedContent.includes(targetStr)) {
    fs.writeFileSync(filepath, normalizedContent.replace(targetStr, replacementStr), 'utf8');
    console.log('Patched successfully.');
} else {
    console.log('Target string not found.');
}
