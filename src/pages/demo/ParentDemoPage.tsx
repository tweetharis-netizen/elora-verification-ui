import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useDemoTelemetry } from '../../contexts/DemoTelemetryContext';
import { CopilotMessageBubble, CopilotEmptyState } from '../../components/Copilot/CopilotShared';
import { CopilotInputBar } from '../../components/Copilot/CopilotInputBar';

export default function ParentDemoPage() {
  const { incrementDemoMessageCount, demoMessageCount } = useDemoTelemetry();
  const [isThinking, setIsThinking] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamedResponse, setStreamedResponse] = useState('');
  
  const [messages, setMessages] = useState<Array<{
    id: string;
    role: 'user' | 'assistant';
    content: string;
    showFeedback?: boolean;
  }>>([]);

  const streamingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      if (streamingTimerRef.current) clearInterval(streamingTimerRef.current);
    };
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isThinking, streamedResponse]);

  const handleSend = (prompt: string) => {
    if (isThinking || isStreaming) return;
    
    setMessages(prev => [...prev, {
      id: `user-${Date.now()}`,
      role: 'user',
      content: prompt
    }]);

    setIsThinking(true);
    incrementDemoMessageCount();

    setTimeout(() => {
      setIsThinking(false);
      setIsStreaming(true);

      let fullResponse = `I noticed Alex was struggling with the Bio-Polymers unit today. The system detected some rushed work, but we intercepted it with a Socratic Interlock to help him think through the problem independently. Would you like a brief summary of what he learned?`;
      
      if (prompt.toLowerCase().includes('support') || prompt.toLowerCase().includes('help')) {
         fullResponse = `The best way to support Alex today is to ask him to explain how "monomers" connect to form "polymers." He practiced this concept earlier. Asking him to teach it to you will reinforce his active learning and boost his confidence!`;
      } else if (prompt.toLowerCase().includes('socratic') || prompt.toLowerCase().includes('interlock')) {
         fullResponse = `A Socratic Interlock happens when we detect a student might be taking a shortcut (like pasting large chunks of text). Instead of giving them the answer or penalizing them, Elora pauses their work and asks them a guiding question. It turns a potential integrity issue into a learning moment.`;
      }
      
      const assistantMsgId = `assistant-${Date.now()}`;
      setMessages(prev => [...prev, {
        id: assistantMsgId,
        role: 'assistant',
        content: ''
      }]);

      const startTime = Date.now();
      const duration = 1200;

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
          setMessages(prev => prev.map(m => m.id === assistantMsgId ? { ...m, showFeedback: true } : m));
        }
      }, 20);
    }, 700);
  };

  return (
    <div className="w-full h-full flex flex-col relative">
      <div className="flex-grow w-full h-full flex flex-col transition-all duration-500">
        <div className="w-full h-full flex flex-col bg-white dark:bg-gray-900">
          
          <div className="flex-1 overflow-y-auto p-4 flex flex-col items-center justify-start">
            <div className="w-full max-w-4xl flex flex-col space-y-4">
            {messages.length === 0 && !isThinking && !isStreaming ? (
              <CopilotEmptyState
                themeColor="#DB844A"
                title="Parent Advocate"
                description="I'm here to keep you updated on your child's learning journey and help you support them at home."
                handleSend={(prompt) => handleSend(prompt)}
                role="Parent"
                hidePrompts={demoMessageCount === 0 && messages.length > 0}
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
                      themeColor="#DB844A"
                      copilotRole="parent"
                      showFeedback={msg.showFeedback}
                    />
                    
                    {!isUser && isStreaming && msg.content === streamedResponse && (
                      <span className="inline-block w-1 h-3 bg-[#DB844A] ml-0.5 animate-pulse absolute bottom-4 right-4" />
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
                <div className="w-1.5 h-1.5 rounded-full bg-[#DB844A] animate-bounce" style={{ animationDelay: '0ms' }} />
                <div className="w-1.5 h-1.5 rounded-full bg-[#DB844A] animate-bounce" style={{ animationDelay: '150ms' }} />
                <div className="w-1.5 h-1.5 rounded-full bg-[#DB844A] animate-bounce" style={{ animationDelay: '300ms' }} />
                <span className="ml-1">Elora is analyzing...</span>
              </motion.div>
            )}
            
            <div ref={messagesEndRef} className="h-4 shrink-0" />
            </div>
          </div>

          <div className="p-4 bg-white dark:bg-gray-900 border-t border-slate-200 dark:border-slate-800 shrink-0 flex justify-center">
            <div className="w-full max-w-4xl">
              <CopilotInputBar
                onSend={(text) => handleSend(text)}
                isThinking={isThinking || isStreaming}
                themeColor="#DB844A"
                role="parent"
              />
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
