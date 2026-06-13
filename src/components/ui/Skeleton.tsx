import React from 'react';

interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  className?: string;
}

export function Skeleton({ className = '', ...props }: SkeletonProps) {
  return (
    <div
      className={`bg-zinc-200 dark:bg-zinc-900 rounded-sm animate-luminous-breath ${className}`}
      {...props}
    />
  );
}
