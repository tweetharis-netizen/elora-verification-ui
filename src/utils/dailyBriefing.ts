export function getDailyBriefing(role: 'teacher' | 'student' | 'parent', userName?: string) {
  const cleanName = userName && userName.trim() ? userName.trim() : '';
  const defaultRoleName = role === 'teacher' ? 'Teacher' : role === 'student' ? 'Student' : 'Parent';
  const effectiveName = cleanName || defaultRoleName;
  const today = new Date().toLocaleDateString('en-SG', { weekday: 'long', month: 'short', day: 'numeric' });
  
  switch (role) {
    case 'teacher':
      return {
        title: `Good morning, ${effectiveName}!`,
        subtitle: `${today} • Your classroom rhythm is active. Sec 3 English is maintaining steady engagement. Ready to generate today's practice module?`,
        badge: '1 Active Class • Live Sync'
      };
    case 'student':
      return {
        title: `Ready for today, ${effectiveName}?`,
        subtitle: `${today} • Your memory retention loop is optimized. You have active FSRS spaced repetition cards ready for review.`,
        badge: 'Focus Mode Ready'
      };
    case 'parent':
      return {
        title: `Welcome, ${effectiveName}.`,
        subtitle: `${today} • Weekly learning milestones are on track. Review recent assignment summaries below for guidance.`,
        badge: 'Overview Active'
      };
    default:
      return {
        title: `Hello, ${effectiveName}!`,
        subtitle: `${today} • Welcome back to Elora. Your workspace is fully synchronized.`,
        badge: 'System Normal'
      };
  }
}
