"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { ReactNode } from "react";

/** Cross-fades its content whenever `swapKey` changes (e.g. on a language switch). */
export function FadeText({ swapKey, children, className }: { swapKey: string; children: ReactNode; className?: string }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={swapKey}
        className={className}
        initial={{ opacity: 0, y: 3 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -3 }}
        transition={{ duration: 0.22, ease: "easeOut" }}
      >
        {children}
      </motion.span>
    </AnimatePresence>
  );
}
