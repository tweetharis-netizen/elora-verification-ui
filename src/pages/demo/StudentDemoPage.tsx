import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, Check, Cloud, CornerDownRight } from 'lucide-react';
import { useDemoState } from '../../contexts/DemoContext';
import { useDemoTelemetry } from '../../contexts/DemoTelemetryContext';
import { useEloraTheme } from '@/theme/ThemeProvider';
import { PrismCanvas } from '../../components/workspace/PrismCanvas';
import { CopilotMessageBubble, CopilotEmptyState } from '../../components/Copilot/CopilotShared';
import { CopilotInputBar } from '../../components/Copilot/CopilotInputBar';

export default function StudentDemoPage() {
  const { triggerSocraticInterlock } = useDemoState();
  const { triggerPasteTrap, incrementInterlocks, demoMessageCount } = useDemoTelemetry();
  const [interlockTriggered, setInterlockTriggered] = useState(false);
  const { themeName } = useEloraTheme();
  const [isAnomalyDetected, setIsAnomalyDetected] = useState(false);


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
  }>>([]);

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
    <div className="w-full h-full flex flex-col relative">


      {/* Pulse Wrapper */}
      <div 
        className={`flex-grow w-full h-full flex flex-col transition-all duration-500 ${
          isAnomalyDetected 
            ? 'ring-2 ring-amethyst-500 shadow-[0_0_20px_rgba(139,92,246,0.2)]' 
            : 'ring-0 ring-transparent shadow-none'
        }`}
      >
        <div 
          className="w-full h-full flex flex-col bg-white dark:bg-gray-900"
        >

          {/* Chat message bubbles list */}
          <div className="flex-1 overflow-y-auto p-4 flex flex-col items-center justify-start">
            <div className="w-full max-w-4xl flex flex-col space-y-4">
            {messages.length === 0 && !isThinking && !isStreaming ? (
              <CopilotEmptyState
                themeColor="#8D769A"
                title="Socratic Guide"
                description="Highlight text in your workspace to request dialectic feedback."
                handleSend={(prompt) => handleAskEloraDemo(prompt, '')}
                role="Student"
                hidePrompts={demoMessageCount === 0}
              />
            ) : (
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
                      themeColor="#8D769A"
                      copilotRole="student"
                    />
                    
                    {/* Streamed critique active cursor - handled inside content in real app, but simulated here for demo */}
                    {!isUser && isStreaming && msg.content === streamedResponse && (
                      <span className="inline-block w-1 h-3 bg-[#8D769A] ml-0.5 animate-pulse absolute bottom-4 right-4" />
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
            )}
            
            {isThinking && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-center gap-2 text-neutral-400 text-xs font-mono"
              >
                <div className="w-1.5 h-1.5 rounded-full bg-[#8D769A] animate-bounce" style={{ animationDelay: '0ms' }} />
                <div className="w-1.5 h-1.5 rounded-full bg-[#8D769A] animate-bounce" style={{ animationDelay: '150ms' }} />
                <div className="w-1.5 h-1.5 rounded-full bg-[#8D769A] animate-bounce" style={{ animationDelay: '300ms' }} />
                <span className="ml-1">Elora is analyzing...</span>
              </motion.div>
            )}
            
            <div ref={messagesEndRef} className="h-4 shrink-0" />
            </div>
          </div>

          <div className="p-4 bg-white dark:bg-gray-900 border-t border-slate-200 dark:border-slate-800 shrink-0 flex justify-center">
            <div className="w-full max-w-4xl">
              <CopilotInputBar
                onSend={(text) => handleAskEloraDemo(text, '')}
                isThinking={isThinking || isStreaming}
                themeColor="#8D769A"
                role="student"
              />
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
