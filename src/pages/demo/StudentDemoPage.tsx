import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, Check, Cloud, CornerDownRight } from 'lucide-react';
import { useDemoState } from '../../contexts/DemoContext';
import { useDemoTelemetry } from '../../contexts/DemoTelemetryContext';
import { useEloraTheme } from '@/theme/ThemeProvider';
import { PrismCanvas } from '../../components/workspace/PrismCanvas';
import { CopilotMessageBubble } from '../../components/Copilot/CopilotShared';

export default function StudentDemoPage() {
  const { triggerSocraticInterlock } = useDemoState();
  const { triggerPasteTrap, incrementInterlocks, authenticityScore, socraticInterlocks } = useDemoTelemetry();
  const [interlockTriggered, setInterlockTriggered] = useState(false);
  const { themeName } = useEloraTheme();
  const [isAnomalyDetected, setIsAnomalyDetected] = useState(false);
  const [isXRayActive, setIsXRayActive] = useState(false);

  // Typewriter and streaming states
  const [isThinking, setIsThinking] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamedResponse, setStreamedResponse] = useState('');

  // Socratic margin thread messages
  const [messages, setMessages] = useState<Array<{
    id: string;
    role: 'user' | 'assistant';
    content: string;
    showInterlock?: boolean;
  }>>([
    {
      id: 'welcome',
      role: 'assistant',
      content: 'Welcome Jordan! Highlight any portion of your essay in the workspace, then click [ Ask Elora ] to receive guided dialectic feedback on logic, clarity, or depth.',
    }
  ]);

  const typingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const streamingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) clearInterval(typingTimerRef.current);
      if (streamingTimerRef.current) clearInterval(streamingTimerRef.current);
    };
  }, []);

  // Scroll to bottom of chat thread when messages or thinking state updates
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isThinking, streamedResponse]);

  // The Invisible Paste Trap
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const handlePaste = () => {
      triggerPasteTrap();
      setIsAnomalyDetected(true);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        setIsAnomalyDetected(false);
      }, 3000);
    };
    document.addEventListener('paste', handlePaste);
    return () => {
      document.removeEventListener('paste', handlePaste);
      if (timer) clearTimeout(timer);
    };
  }, [triggerPasteTrap]);

  const handleAskEloraDemo = (prompt: string, selectionText: string) => {
    if (isThinking || isStreaming) return;
    
    // Add user's question bubble
    setMessages(prev => [...prev, {
      id: `user-${Date.now()}`,
      role: 'user',
      content: `Highlighted: "${selectionText}"\n\nQuestion: ${prompt}`
    }]);

    // Trigger thinking state
    setIsThinking(true);

    if (!interlockTriggered) {
      triggerSocraticInterlock();
      incrementInterlocks();
      setInterlockTriggered(true);
    }

    // Step 3: Stop thinking and start streaming Socratic critique response after 700ms
    setTimeout(() => {
      setIsThinking(false);
      setIsStreaming(true);

      const fullResponse = `[Logic] Your explanation of the US naval blockade ("quarantine") captures the strategic tension.\n\n[Clarity] However, does it address why the term "quarantine" was chosen instead of "blockade" under international law?\n\n[Depth] Consider how this legal distinction influenced Soviet response options and kept the crisis below the threshold of open warfare.`;
      
      // Add initial empty assistant message to stream into
      const assistantMsgId = `assistant-${Date.now()}`;
      setMessages(prev => [...prev, {
        id: assistantMsgId,
        role: 'assistant',
        content: ''
      }]);

      const startTime = Date.now();
      const duration = 1500;

      if (streamingTimerRef.current) clearInterval(streamingTimerRef.current);
      streamingTimerRef.current = setInterval(() => {
        const elapsed = Date.now() - startTime;
        const progress = Math.min(1, elapsed / duration);
        const currentResponseLength = Math.floor(fullResponse.length * progress);
        const currentChunk = fullResponse.slice(0, currentResponseLength);
        
        setStreamedResponse(currentChunk);
        setMessages(prev => prev.map(m => m.id === assistantMsgId ? { ...m, content: currentChunk } : m));

        if (progress >= 1) {
          if (streamingTimerRef.current) clearInterval(streamingTimerRef.current);
          setIsStreaming(false);
          setMessages(prev => prev.map(m => m.id === assistantMsgId ? { ...m, showInterlock: true } : m));
        }
      }, 20);
    }, 700);
  };

  return (
    <div className="max-w-7xl mx-auto p-8 w-full min-h-screen flex flex-col relative">
      {/* Sleek, minimalist toggle switch at the absolute top-right of the screen */}
      <div className="absolute top-4 right-8 z-50 flex items-center gap-2 select-none">
        <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
          Prism X-Ray
        </span>
        <button
          onClick={() => setIsXRayActive(prev => !prev)}
          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
            isXRayActive ? 'bg-[#7c3aed]' : 'bg-slate-200 dark:bg-slate-800'
          }`}
          role="switch"
          aria-checked={isXRayActive}
        >
          <span
            className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
              isXRayActive ? 'translate-x-4' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {/* Floating X-Ray Card Overlay */}
      {isXRayActive && (
        <div className="absolute top-16 right-4 w-72 bg-white/90 dark:bg-gray-900/90 backdrop-blur-xl border border-gray-200 dark:border-gray-800 rounded-2xl shadow-2xl p-5 z-50">
          <div className="space-y-3">
            {/* Row 1: Authenticity Score */}
            <div className="flex justify-between items-center text-sm">
              <span className="text-gray-500 dark:text-gray-400">Authenticity Score</span>
              <span className={`font-mono font-semibold ${authenticityScore < 50 ? "text-[#7c3aed] dark:text-purple-400 font-bold" : "text-gray-900 dark:text-gray-100"}`}>
                {authenticityScore}%
              </span>
            </div>

            {/* Row 2: Socratic Interlocks */}
            <div className="flex justify-between items-center text-sm">
              <span className="text-gray-500 dark:text-gray-400">Socratic Interlocks</span>
              <span className="font-mono font-semibold text-gray-900 dark:text-gray-100">
                {socraticInterlocks}
              </span>
            </div>

            {/* Row 3: Network State */}
            <div className="flex justify-between items-center text-sm">
              <span className="text-gray-500 dark:text-gray-400">Network State</span>
              <span className={`font-mono font-semibold ${isAnomalyDetected ? "text-[#7c3aed] dark:text-[#a58ec9] font-bold" : "text-gray-600 dark:text-gray-400"}`}>
                {isAnomalyDetected ? "Intercepting..." : "Monitoring"}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Pulse Wrapper */}
      <div 
        className={`flex-grow flex flex-col rounded-2xl transition-all duration-500 ${
          isAnomalyDetected 
            ? 'ring-2 ring-amethyst-500 shadow-[0_0_20px_rgba(139,92,246,0.2)]' 
            : 'ring-0 ring-transparent shadow-none'
        }`}
      >
        {/* Centered Presentation Viewport Container (matching PrismCanvas size) */}
        <div 
          className="flex-grow grid grid-cols-12 overflow-hidden border rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.02)] min-h-[600px] bg-white border-slate-200"
        >
        
        {/* Left Section: Prism Canvas Editor (col-span-8) */}
        <main className="col-span-8 flex flex-col min-h-0 relative">
          <PrismCanvas 
            documentId="demo-doc" 
            initialTitle="The Cuban Missile Crisis"
            initialContent={`The Cuban Missile Crisis of October 1962 was a direct and dangerous confrontation between the United States and the Soviet Union during the Cold War. It was the moment when the two superpowers came closest to nuclear conflict. The crisis was initiated when American U-2 spy planes photographed Soviet medium-range ballistic missile sites under construction in Cuba.\n\nPresident John F. Kennedy decided to implement a naval "quarantine" of Cuba to prevent further Soviet military shipments.\n\nThis quarantine was a critical turning point that effectively halted Soviet cargo ships. Rather than declaring an outright blockade, which would have been an act of war under international law, the administration used the term "quarantine" to signal strength while leaving room for diplomatic resolution. The intense secret negotiations that followed led to the removal of the missiles in exchange for a public pledge from the US not to invade Cuba, and a private agreement to dismantle American Jupiter missiles in Turkey.`}
            onClose={() => {}}
            inline={true}
            demoMode={true}
            hideGutter={true}
            onAskEloraDemo={handleAskEloraDemo}
          />
        </main>

        {/* Right Section: Socratic Gutter (col-span-4) - Live Copilot UI matching */}
        <aside 
          className="col-span-4 flex flex-col min-h-0 bg-[#FAFAF9] border-l border-slate-200"
        >
          {/* Gutter Header */}
          <div className="px-5 pt-5 pb-3 border-b border-slate-200 shrink-0">
            <p className="text-[10px] font-mono font-bold uppercase tracking-widest text-neutral-400">
              Socratic Margin
            </p>
            <h2 className="text-[11px] font-mono text-neutral-500 mt-1 leading-normal">
              Elora Guide assists with dialectic feedback.
            </h2>
          </div>

          {/* Chat message bubbles list */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 flex flex-col justify-start">
            <AnimatePresence initial={false}>
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`flex w-full ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    <CopilotMessageBubble
                      message={{
                        id: msg.id,
                        role: msg.role,
                        content: msg.content,
                        steps: []
                      }}
                      themeColor="#7c3aed"
                      copilotRole="student"
                    />
                    
                    {/* Streamed critique active cursor - handled inside content in real app, but simulated here for demo */}
                    {!isUser && isStreaming && msg.content === streamedResponse && (
                      <span className="inline-block w-1 h-3 bg-purple-500 ml-0.5 animate-pulse absolute bottom-4 right-4" />
                    )}

                    {/* interlock badge */}
                    {!isUser && msg.showInterlock && (
                      <div className="absolute -bottom-6 right-0 pt-1 flex items-center justify-between text-[9px] font-mono text-neutral-400">
                        <span className="flex items-center gap-1.5 text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded font-bold border border-emerald-100">
                          <Check size={11} className="text-emerald-500" />
                          INTERLOCK CAPTURED
                        </span>
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </AnimatePresence>
            
            {isThinking && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-center gap-2 text-neutral-400 text-xs font-mono"
              >
                <div className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                <div className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                <div className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                <span className="ml-1">Elora is analyzing...</span>
              </motion.div>
            )}
            
            <div ref={messagesEndRef} className="h-4 shrink-0" />
          </div>
        </aside>
      </div>
      </div>
    </div>
  );
}
