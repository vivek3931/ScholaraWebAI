'use client';
import { motion } from 'framer-motion';
import { ScholaraResponse } from '@/lib/scholara-engine';
import { ExternalLink, Sparkles } from 'lucide-react';

interface MessageBubbleProps {
    role: 'user' | 'assistant';
    content?: string | ScholaraResponse;
    isStreaming?: boolean;
}

export function MessageBubble({ role, content, isStreaming }: MessageBubbleProps) {
    const isUser = role === 'user';

    if (isUser) {
        return (
            <motion.div
                initial={{ opacity: 0, y: 10, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                className="flex justify-end mb-8"
            >
                <div className="bg-white text-black px-5 py-3 rounded-xl max-w-[80%] shadow-sm">
                    <p className="text-sm font-medium">{content as string}</p>
                </div>
            </motion.div>
        );
    }

    // Assistant Response
    const data = content as ScholaraResponse;

    if (!data || (typeof data === 'object' && 'error' in data)) {
        const errorMsg = typeof data === 'string' ? data : (data as any)?.error || "Error displaying content.";
        return (
            <motion.div
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                className="flex justify-start mb-6"
            >
                <div className="bg-red-900/20 border border-red-500/20 text-red-200 px-4 py-3 rounded-xl text-xs font-mono">
                    {errorMsg}
                </div>
            </motion.div>
        );
    }

    // Safety check if data is somehow just a string but not caught above (fallback)
    if (typeof data === 'string') {
        return (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex justify-start mb-6">
                <div className="bg-white/10 text-white px-4 py-3 rounded-xl">
                    {data}
                </div>
            </motion.div>
        );
    }

    return (
        <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: "easeOut" }}
            className="flex flex-col items-start mb-12 w-full"
        >
            <div className="flex items-center gap-2 mb-3 px-1">
                <Sparkles className="w-3 h-3 text-yellow-500" />
                <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest">
                    {data.type} Found
                </span>
            </div>

            <div className="w-full bg-card/30 border border-white/5 rounded-2xl overflow-hidden backdrop-blur-sm">
                <div className="p-6 md:p-8">

                    {/* Header */}
                    <header className="mb-8 border-b border-white/5 pb-6">
                        <h2 className="text-3xl font-light tracking-tight text-white mb-2">
                            {data.title}
                        </h2>
                    </header>

                    <div className="flex flex-col lg:flex-row gap-10">
                        {/* Main Content Area */}
                        <div className="flex-1 space-y-8">
                            {data.sections.map((section, idx) => (
                                <div key={idx} className="group">
                                    <h3 className="text-sm font-bold text-neutral-400 uppercase tracking-wider mb-3 group-first:hidden">
                                        {section.title}
                                    </h3>
                                    <div className="text-neutral-300 leading-relaxed text-base font-light whitespace-pre-line">
                                        {section.content}
                                    </div>
                                </div>
                            ))}
                            {isStreaming && (
                                <div className="space-y-4 animate-pulse">
                                    <div className="h-4 bg-white/10 rounded w-3/4"></div>
                                    <div className="h-4 bg-white/10 rounded w-full"></div>
                                    <div className="h-4 bg-white/10 rounded w-5/6"></div>
                                </div>
                            )}
                        </div>

                        {/* Sidebar: Image & Sources */}
                        <div className="lg:w-72 w-full shrink-0 flex flex-col gap-6">
                            {data.image && (
                                <div className="rounded-xl overflow-hidden border border-white/10 bg-black/40 shadow-xl">
                                    <img
                                        src={data.image.url}
                                        alt={data.title}
                                        className="object-cover w-full h-auto"
                                    />
                                    <div className="p-2 bg-black/50 backdrop-blur-md">
                                        <p className="text-[9px] text-neutral-500 uppercase tracking-tight text-center">
                                            Source: {data.image.source}
                                        </p>
                                    </div>
                                </div>
                            )}

                            {/* Sources */}
                            <div className="p-4 rounded-xl bg-white/5 border border-white/5">
                                <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block mb-3">
                                    Sources
                                </span>
                                <div className="flex flex-wrap gap-2">
                                    {data.sources.map((source, idx) => (
                                        <div key={idx} className="px-2 py-1 rounded bg-black/20 border border-white/5 text-[10px] text-neutral-400">
                                            {source}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Footer */}
                <div className="px-6 py-3 border-t border-white/5 flex justify-between items-center bg-black/20">
                    <span className="text-[10px] text-neutral-600 font-mono">EDUCATIONAL CONTENT</span>
                    <button className="text-xs text-neutral-400 hover:text-white flex items-center gap-1.5 transition-colors">
                        <ExternalLink size={12} />
                        <span>Read Full on Wikipedia</span>
                    </button>
                </div>
            </div>
        </motion.div>
    );
}
