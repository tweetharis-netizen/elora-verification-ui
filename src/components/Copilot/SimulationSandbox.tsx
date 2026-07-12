import React, { Suspense } from 'react';
import { SandboxErrorBoundary } from './SandboxErrorBoundary';

const Sandpack = React.lazy(() => 
  import('@codesandbox/sandpack-react').then(module => ({ default: module.Sandpack }))
);

interface SimulationSandboxProps {
  code: string;
}

export const SimulationSandbox: React.FC<SimulationSandboxProps> = ({ code }) => {
  return (
    <div className="my-4 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-sm">
      <SandboxErrorBoundary>
        <Suspense fallback={
          <div className="flex items-center justify-center h-[400px] bg-slate-50 dark:bg-slate-800 animate-pulse">
            <div className="text-slate-400 text-sm font-medium">Loading interactive simulation...</div>
          </div>
        }>
          <Sandpack
            template="react-ts"
            files={{
              "/App.tsx": code
            }}
            options={{
              showNavigator: false,
              showTabs: false,
              showLineNumbers: false,
              editorHeight: 400
            }}
            customSetup={{
              dependencies: {
                "recharts": "^2.12.0",
                "lucide-react": "latest",
                "framer-motion": "^11.0.0"
              }
            }}
          />
        </Suspense>
      </SandboxErrorBoundary>
    </div>
  );
};
