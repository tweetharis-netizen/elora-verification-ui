import { getAuthoritativeTimeContext } from '../lib/timeContext.js';

export function getDailyBriefing(role: 'teacher' | 'student' | 'parent', userName?: string) {
  const timeContext = getAuthoritativeTimeContext();
  const cleanName = userName && userName.trim() ? userName.trim() : '';
  const defaultRoleName = role === 'teacher' ? 'Teacher' : role === 'student' ? 'Student' : 'Parent';
  const effectiveName = cleanName || defaultRoleName;
  const dateFormatted = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: timeContext.timezone }).format(new Date());
  const today = `${timeContext.dayOfWeek}, ${dateFormatted}`;

  let greeting = 'Good morning';
  if (timeContext.timeOfDay === 'afternoon') greeting = 'Good afternoon';
  else if (timeContext.timeOfDay === 'evening' || timeContext.timeOfDay === 'night') greeting = 'Good evening';

  switch (role) {
    case 'teacher':
      return {
        title: `${greeting}, ${effectiveName}!`,
        subtitle: `${today} • Your classroom rhythm is active. Ready to review your classes?`,
        badge: 'Live Sync Active'
      };
    case 'student':
      return {
        title: cleanName ? `${greeting}, ${cleanName}!` : `Ready for today, ${defaultRoleName}?`,
        subtitle: `${today} • Your memory retention loop is optimized. You have active learning modules ready for review.`,
        badge: 'Focus Mode Ready'
      };
    case 'parent':
      return {
        title: cleanName ? `${greeting}, ${cleanName}.` : `Welcome, ${defaultRoleName}.`,
        subtitle: `${today} • Learning milestones are on track. Review recent summaries below for guidance.`,
        badge: 'Overview Active'
      };
    default:
      return {
        title: `${greeting}, ${effectiveName}!`,
        subtitle: `${today} • Welcome back to Elora. Your workspace is fully synchronized.`,
        badge: 'System Normal'
      };
  }
}

