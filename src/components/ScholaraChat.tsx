'use client';
import { useState, useRef, useEffect } from 'react';
import axios from 'axios';
import { Send, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { ScholaraResponse } from '@/lib/scholara-engine';
import { MessageBubble } from './MessageBubble';
import { LoadingPulse } from './LoadingPulse';
import { cn } from '@/lib/utils';

interface Message {
    role: 'user' | 'assistant';
    content: string | ScholaraResponse;
}

export function ScholaraChat() {
    const [input, setInput] = useState('');
    const [messages, setMessages] = useState<Message[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [loadingStatus, setLoadingStatus] = useState("Initializing...");
    const [isStreaming, setIsStreaming] = useState(false);
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        // Scroll to bottom on new message
        if (scrollRef.current) {
            scrollRef.current.scrollIntoView({ behavior: 'smooth' });
        }
    }, [messages, isLoading]);

    const handleSubmit = async (e?: React.FormEvent) => {
        e?.preventDefault();
        if (!input.trim() || isLoading) return;

        const userMsg = input.trim();
        setInput('');
        setMessages(prev => [...prev, { role: 'user', content: userMsg }]);
        setIsLoading(true);
        setIsStreaming(true);
        setLoadingStatus("Connecting...");

        try {
            const response = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: userMsg })
            });

            if (!response.body) throw new Error("No response body");

            const reader = response.body.getReader();
            const decoder = new TextDecoder();

            let assistantMessageAdded = false;

            // Placeholder for new message
            let currentResponse = {
                title: 'Thinking...',
                type: 'Concept' as any,
                summary: '',
                sections: [] as any[],
                sources: [] as any[]
            };

            // setMessages(prev => [...prev, { role: 'assistant', content: currentResponse }]); // REMOVED: Delayed until content arrives

            let buffer = '';

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop() || ''; // Keep the incomplete line in buffer

                for (const line of lines) {
                    if (!line.trim()) continue;
                    try {
                        const chunk = JSON.parse(line);

                        if (chunk.type === 'error') {
                            // Handle error chunk
                            currentResponse = { ...currentResponse, summary: chunk.content };

                            if (!assistantMessageAdded) {
                                setMessages(prev => [...prev, { role: 'assistant', content: { ...currentResponse } }]);
                                assistantMessageAdded = true;
                            } else {
                                setMessages(prev => {
                                    const newMsgs = [...prev];
                                    newMsgs[newMsgs.length - 1] = { role: 'assistant', content: { ...currentResponse } };
                                    return newMsgs;
                                });
                            }
                        } else if (chunk.type === 'status') {
                            setLoadingStatus(chunk.content);
                        } else if (chunk.type === 'meta') {
                            currentResponse.title = chunk.title;

                            if (!assistantMessageAdded) {
                                setMessages(prev => [...prev, { role: 'assistant', content: { ...currentResponse } }]);
                                assistantMessageAdded = true;
                            } else {
                                setMessages(prev => {
                                    const newMsgs = [...prev];
                                    newMsgs[newMsgs.length - 1] = { role: 'assistant', content: { ...currentResponse } };
                                    return newMsgs;
                                });
                            }
                            currentResponse.type = chunk.queryType;
                        } else if (chunk.type === 'section') {
                            // If it's the Summary/Introduction
                            if (chunk.title === 'Introduction') {
                                currentResponse.summary = chunk.content;
                            }
                            // Push to sections
                            currentResponse.sections = [...currentResponse.sections, { title: chunk.title, content: chunk.content }];
                        } else if (chunk.type === 'image') {
                            (currentResponse as any).image = { url: chunk.url, source: chunk.source, license: chunk.license };
                        } else if (chunk.type === 'sources') {
                            currentResponse.sources = chunk.sources;
                        }

                        // Update state
                        if (assistantMessageAdded) {
                            setMessages(prev => {
                                const newMsgs = [...prev];
                                newMsgs[newMsgs.length - 1] = { role: 'assistant', content: { ...currentResponse } };
                                return newMsgs;
                            });
                        }

                    } catch (e) {
                        console.error("Error parsing JSON chunk", e);
                    }
                }
            }

        } catch (error) {
            console.error(error);
            setMessages(prev => [...prev, { role: 'assistant', content: "Sorry, I encountered an error while searching for that topic." }]);
        } finally {
            setIsLoading(false);
            setIsStreaming(false);
        }
    };

    return (
        <div className="flex flex-col h-screen max-h-screen bg-background relative overflow-hidden font-sans selection:bg-white/20">

            {/* Header */}
            <header className="z-10 px-6 py-4 flex justify-between items-center border-b border-white/5 bg-background/80 backdrop-blur-md">
                <div className="flex items-center gap-3">
                    <div className="w-6 h-6 rounded bg-white flex items-center justify-center">
                        <Sparkles className="text-black w-3 h-3" />
                    </div>
                    <h1 className="text-lg font-medium tracking-tight text-white">
                        Scholara <span className="opacity-50">Assistant</span>
                    </h1>
                </div>
            </header>

            {/* Chat Area */}
            <div className="flex-1 overflow-y-auto p-4 md:p-0 relative z-0 scroll-smooth">
                <div className="max-w-3xl mx-auto min-h-full flex flex-col justify-end pb-8">
                    {messages.length === 0 && (
                        <div className="flex flex-col items-center justify-center h-[60vh] text-center space-y-6 opacity-40">
                            <div className="w-16 h-16 rounded-2xl bg-white/5 flex items-center justify-center border border-white/5">
                                <Sparkles className="w-6 h-6 text-white" />
                            </div>
                            <p className="text-sm font-light tracking-wide max-w-xs leading-relaxed">
                                Access verified knowledge from <br /> Wikipedia, Wikibooks, and more.
                            </p>
                        </div>
                    )}

                    <AnimatePresence mode='popLayout'>
                        {messages.map((msg, i) => (
                            <MessageBubble
                                key={i}
                                role={msg.role}
                                content={msg.content}
                                isStreaming={msg.role === 'assistant' && i === messages.length - 1 && isStreaming}
                            />
                        ))}
                    </AnimatePresence>

                    {isLoading && messages[messages.length - 1]?.role !== 'assistant' && (
                        <LoadingPulse status={loadingStatus} />
                    )}
                    <div ref={scrollRef} />
                </div>
            </div>

            {/* Input Area */}
            <div className="z-10 p-6 bg-background border-t border-white/5">
                <div className="max-w-3xl mx-auto">

                    <form onSubmit={handleSubmit} className="relative flex items-center bg-card/50 border border-white/10 rounded-xl p-1 focus-within:ring-1 focus-within:ring-white/20 transition-all">
                        <input
                            type="text"
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            placeholder="Search for an academic topic..."
                            className="flex-1 bg-transparent text-white placeholder-neutral-500 outline-none px-4 py-3 text-sm font-light"
                        />
                        <button
                            type="submit"
                            disabled={isLoading || !input.trim()}
                            className={cn(
                                "p-2.5 rounded-lg transition-all duration-200",
                                input.trim()
                                    ? "bg-white text-black hover:bg-neutral-200"
                                    : "bg-transparent text-neutral-600 cursor-not-allowed"
                            )}
                        >
                            <Send size={16} />
                        </button>
                    </form>
                    <p className="text-center text-[10px] text-neutral-600 mt-3 font-mono">
                        Powered by Public Educational Archives
                    </p>
                </div>
            </div>

        </div>
    );
}
