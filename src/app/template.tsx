"use client";

import { motion } from "framer-motion";
import { usePathname } from "next/navigation";

// Páginas públicas já chegam visíveis no HTML: escondê-las até a hidratação atrasa a primeira imagem.
const INSTANT_PATHS = ["/", "/tutorial", "/planos", "/quem-somos", "/faq", "/sou-desenvolvedor", "/marketplace", "/termos", "/privacidade", "/acordo-desenvolvedor"];

export default function Template({ children }: { children: React.ReactNode }) {
  const instant = INSTANT_PATHS.includes(usePathname());
  return (
    <motion.div
      initial={instant ? false : { opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      transition={{ duration: 0.4, ease: "easeInOut" }}
    >
      {children}
    </motion.div>
  );
}
