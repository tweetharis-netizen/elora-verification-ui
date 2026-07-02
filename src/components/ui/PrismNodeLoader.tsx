import React from 'react';

export const PrismNodeLoader: React.FC = () => {
    return (
        <div className="flex flex-col items-center justify-center space-y-6">
            <div className="relative w-16 h-16 animate-spin" style={{ animationDuration: '3s' }}>
                {/* The geometric cube (Prism Node) */}
                <div className="absolute inset-0 bg-transparent border-4 border-teal-500/80 rounded-lg shadow-[0_0_15px_rgba(20,184,166,0.5)] transition-shadow duration-1000 ease-in-out hover:shadow-[0_0_15px_rgba(168,85,247,0.5)] animate-pulse" style={{ transform: 'rotate(45deg)' }}></div>
                <div className="absolute inset-0 bg-transparent border-4 border-purple-500/80 rounded-lg shadow-[0_0_15px_rgba(168,85,247,0.5)] animate-pulse delay-75" style={{ transform: 'rotate(45deg) scale(0.7)' }}></div>
                <div className="absolute inset-0 bg-transparent border-4 border-indigo-500/80 rounded-lg shadow-lg shadow-indigo-500/50 animate-pulse delay-150" style={{ transform: 'rotate(45deg) scale(0.4)' }}></div>
            </div>
            <div className="text-sm font-semibold tracking-widest uppercase text-slate-500 animate-pulse">
                Initializing Node...
            </div>
        </div>
    );
};
