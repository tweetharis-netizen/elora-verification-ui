import React from 'react';
import { useEloraTheme } from '@/theme/ThemeProvider';

export const DashboardLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { themeName } = useEloraTheme();
  
  return (
    <div className={`flex flex-col min-h-screen ${themeName === 'dark' ? 'premium-dark dark' : ''}`}>
      {children}
    </div>
  );
};
