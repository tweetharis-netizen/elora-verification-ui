const fs = require('fs');
const file = 'src/pages/TeacherDashboardPage.tsx';
let code = fs.readFileSync(file, 'utf8');

const regex = /<AssignmentRowBase[\s\S]*?\/>/;

const replacement = `<div key={item.id} onClick={() => handleViewAssignment(item.id)} className="group flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-3.5 rounded-[14px] border border-transparent hover:border-slate-200/60 bg-transparent hover:bg-slate-50/50 transition-all cursor-pointer">
    <div className="flex items-center gap-3.5 min-w-0">
        <div className={\`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-sm border \${statusType === 'overdue' ? 'bg-rose-50/50 border-rose-100/50 text-rose-600' : statusType === 'due_soon' ? 'bg-amber-50/50 border-amber-100/50 text-amber-600' : 'bg-slate-50/50 border-slate-100/50 text-slate-500'}\`}>
            <FileText size={18} />
        </div>
        <div className="min-w-0">
            <h3 className="text-[14px] font-bold text-slate-800 truncate group-hover:text-teal-700 transition-colors">
                {item.title}
            </h3>
            <div className="flex items-center gap-2 mt-0.5 text-[12px] font-medium text-slate-500 truncate">
                <span className="text-slate-700">{item.class}</span>
                <span className="text-slate-300">•</span>
                <span className={\`flex items-center gap-1 \${statusType === 'overdue' ? 'text-rose-600' : statusType === 'due_soon' ? 'text-amber-600' : ''}\`}>
                    <Clock size={10} /> {item.due !== 'No date' ? item.due : 'No date'}
                </span>
            </div>
        </div>
    </div>
    <div className="flex items-center gap-4 shrink-0 text-right pl-2">
        <div className="hidden xs:block">
            <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-0.5">Submitted</div>
            <div className="text-[13px] font-bold text-slate-700 tabular-nums font-mono">{item.submitted}/{item.total}</div>
        </div>
        <div className={\`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-widest \${statusType === 'overdue' ? 'bg-rose-50 text-rose-600' : statusType === 'due_soon' ? 'bg-amber-50 text-amber-600' : 'bg-slate-100 text-slate-600'}\`}>
            {statusType === 'overdue' ? 'Overdue' : statusType === 'due_soon' ? 'Due Soon' : 'Active'}
        </div>
    </div>
</div>`;

if (regex.test(code)) {
    fs.writeFileSync(file, code.replace(regex, replacement));
    console.log('Replaced AssignmentRowBase with inline compact row successfully.');
} else {
    console.log('Target regex not found in file.');
}
