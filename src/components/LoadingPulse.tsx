'use client';
import { motion, AnimatePresence } from 'framer-motion';

interface LoadingPulseProps {
    status?: string;
}

export function LoadingPulse({ status = "Processing..." }: LoadingPulseProps) {
    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex items-center gap-4 mb-6"
        >
            <div className="relative w-8 h-8 flex items-center justify-center">
                <motion.div
                    animate={{ rotate: 360 }}
                    transition={{ duration: 1.5, repeat: Infinity, ease: "linear" }}
                    className="w-full h-full border-2 border-white/10 border-t-white rounded-full"
                />
                <div className="absolute inset-0 bg-white/5 blur-lg rounded-full animate-pulse" />
            </div>

            <div className="h-6 relative overflow-hidden w-64">
                <AnimatePresence mode='wait'>
                    <motion.p
                        key={status}
                        initial={{ y: 10, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: -10, opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="text-xs font-mono text-neutral-400 absolute md:text-sm truncate w-full"
                    >
                        {status}
                    </motion.p>
                </AnimatePresence>
            </div>
        </motion.div>
    );
}
