import Image from "next/image";
import claro from "@/Assets/wordmark-claro.png";
import escuro from "@/Assets/wordmark-escuro.png";

/** Logotipo recortado, sem a margem transparente dos arquivos originais. */
export function Wordmark({ className = "h-3" }: { className?: string }) {
  return (
    <>
      <Image src={escuro} alt="Susanoo" loading="eager" className={`w-auto dark:hidden ${className}`} />
      <Image src={claro} alt="Susanoo" loading="eager" className={`hidden w-auto dark:block ${className}`} />
    </>
  );
}
