const fs = require('fs');
const files = [
  'src/pages/TeacherDashboardPage.tsx',
  'src/pages/StudentDashboardPage.tsx',
  'src/pages/ParentDashboardPage.tsx',
  'src/pages/TeacherPracticePage.tsx',
  'src/components/ui/DashboardCard.tsx'
];

files.forEach(file => {
  if (!fs.existsSync(file)) {
    console.log('Skipping ' + file);
    return;
  }
  let content = fs.readFileSync(file, 'utf8');
  let oldContent = content;

  if (file === 'src/components/ui/DashboardCard.tsx') {
    content = content.replace(/style=\{\{\s*backgroundColor:\s*theme\.cardBg,\s*borderColor:\s*theme\.cardBorder,\s*boxShadow:\s*cardShadow,\s*\}\}/g, 'style={{ boxShadow: cardShadow }}');
    content = content.replace(/style=\{\{\s*borderColor:\s*theme\.cardBorder,\s*backgroundColor:\s*variant\s*===\s*'canonical'\s*\?\s*undefined\s*:\s*theme\.cardBgMuted,\s*\}\}/g, "style={{ backgroundColor: variant === 'canonical' ? undefined : theme.cardBgMuted }}");
    content = content.replace(/const cardClassName =([^;]+);/s, "const cardClassName = variant === 'canonical' ? 'border rounded-xl overflow-hidden bg-theme-card border-theme-subtle' : 'border rounded-2xl overflow-hidden bg-theme-card border-theme-subtle';");
    content = content.replace(/const headerClassName =([^;]+);/s, "const headerClassName = variant === 'canonical' ? 'border-b border-theme-subtle' : 'border-b border-theme-subtle';");
  } else {
    // Replace hardcoded background classes
    content = content.replace(/bg-white(?:\/\d+)?/g, 'bg-theme-card');
    content = content.replace(/bg-slate-50(?:\/\d+)?/g, 'bg-theme-card');
    content = content.replace(/bg-slate-100(?:\/\d+)?/g, 'bg-theme-card');
    content = content.replace(/bg-\[#F8FAFC\]/g, 'bg-theme-card');
    content = content.replace(/bg-\[#FDFBF5\]/g, 'bg-theme-card');
    content = content.replace(/bg-\[#fbfcf8\]/gi, 'bg-theme-card');
    
    // Replace text classes
    content = content.replace(/text-slate-900/g, 'text-theme-primary');
    content = content.replace(/text-slate-800/g, 'text-theme-primary');
    content = content.replace(/text-slate-700/g, 'text-theme-primary');
    content = content.replace(/text-slate-600/g, 'text-theme-secondary');
    content = content.replace(/text-slate-500/g, 'text-theme-secondary');
    
    // Replace border classes
    content = content.replace(/border-\[#EAE7DD\]/g, 'border-theme-subtle');
    content = content.replace(/border-slate-200(?:\/\d+)?/g, 'border-theme-subtle');
    content = content.replace(/border-slate-100/g, 'border-theme-subtle');
    content = content.replace(/border-\[#EAEAEA\]/gi, 'border-theme-subtle');
  }

  if (oldContent !== content) {
    fs.writeFileSync(file, content, 'utf8');
    console.log('Updated ' + file);
  }
});
