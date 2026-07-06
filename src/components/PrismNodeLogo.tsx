import React from 'react';
import { cn } from '@/lib/utils';

export interface PrismNodeLogoProps extends React.SVGProps<SVGSVGElement> {
    role?: 'teacher' | 'student' | 'parent' | 'admin' | string;
}

export function PrismNodeLogo({ role, className, ...props }: PrismNodeLogoProps) {
    let topColors, leftColors, rightColors;
    
    switch (role?.toLowerCase()) {
        case 'teacher':
            topColors = ['#2dd4bf', '#14b8a6']; // teal-400 to teal-500
            leftColors = ['#0f766e', '#0f766e']; // teal-700
            rightColors = ['#115e59', '#115e59']; // teal-800
            break;
        case 'student':
            topColors = ['#c084fc', '#a855f7']; // purple-400 to purple-500
            leftColors = ['#7e22ce', '#7e22ce']; // purple-700
            rightColors = ['#581c87', '#581c87']; // purple-800
            break;
        case 'parent':
            topColors = ['#fb923c', '#f97316']; // orange-400 to orange-500
            leftColors = ['#c2410c', '#c2410c']; // orange-700
            rightColors = ['#9a3412', '#9a3412']; // orange-800
            break;
        default:
            // Warm Tech Violet
            topColors = ['#a78bfa', '#8b5cf6']; // violet-400 to violet-500
            leftColors = ['#6d28d9', '#6d28d9']; // violet-700
            rightColors = ['#4c1d95', '#4c1d95']; // violet-900
            break;
    }

    const uniqueId = React.useId();

    return (
        <svg 
            viewBox="0 0 100 100" 
            fill="none" 
            xmlns="http://www.w3.org/2000/svg"
            className={cn("w-8 h-8", className)}
            {...props}
        >
            <defs>
                <linearGradient id={`${uniqueId}-top`} x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor={topColors[0]} />
                    <stop offset="100%" stopColor={topColors[1]} />
                </linearGradient>
                <linearGradient id={`${uniqueId}-left`} x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor={leftColors[0]} />
                    <stop offset="100%" stopColor={leftColors[1]} />
                </linearGradient>
                <linearGradient id={`${uniqueId}-right`} x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor={rightColors[0]} />
                    <stop offset="100%" stopColor={rightColors[1]} />
                </linearGradient>
            </defs>

            {/* Top Face */}
            <path 
                d="M50 5 L89 27.5 L50 50 L11 27.5 Z" 
                fill={`url(#${uniqueId}-top)`}
                stroke="white"
                strokeWidth="1.5"
                strokeLinejoin="round"
            />
            {/* Left Face */}
            <path 
                d="M50 50 L11 27.5 L11 72.5 L50 95 Z" 
                fill={`url(#${uniqueId}-left)`}
                stroke="white"
                strokeWidth="1.5"
                strokeLinejoin="round"
            />
            {/* Right Face */}
            <path 
                d="M50 50 L50 95 L89 72.5 L89 27.5 Z" 
                fill={`url(#${uniqueId}-right)`}
                stroke="white"
                strokeWidth="1.5"
                strokeLinejoin="round"
            />
            
            {/* Inner nodes/highlights for Prism effect */}
            <circle cx="50" cy="50" r="4" fill="white" opacity="0.8" />
            <circle cx="50" cy="5" r="3" fill="white" opacity="0.5" />
            <circle cx="11" cy="27.5" r="3" fill="white" opacity="0.5" />
            <circle cx="89" cy="27.5" r="3" fill="white" opacity="0.5" />
            <circle cx="11" cy="72.5" r="3" fill="white" opacity="0.5" />
            <circle cx="89" cy="72.5" r="3" fill="white" opacity="0.5" />
            <circle cx="50" cy="95" r="3" fill="white" opacity="0.5" />
        </svg>
    );
}
