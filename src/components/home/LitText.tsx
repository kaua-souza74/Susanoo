"use client";

import { useRef } from "react";
import { motion, useScroll, useTransform, type MotionValue } from "framer-motion";

function Word({ word, progress, range }: { word: string; progress: MotionValue<number>; range: [number, number] }) {
  const opacity = useTransform(progress, range, [0.18, 1]);
  return <motion.span style={{ opacity }}>{word} </motion.span>;
}

/** Texto que acende palavra por palavra conforme a rolagem. */
export function LitText({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.85", "end 0.5"] });
  const words = text.split(" ");
  return (
    <p ref={ref} className={`relative ${className ?? ""}`}>
      {words.map((word, index) => (
        <Word key={index} word={word} progress={scrollYProgress} range={[index / (words.length + 3), (index + 3) / (words.length + 3)]} />
      ))}
    </p>
  );
}
