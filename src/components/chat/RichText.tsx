import { Fragment, type ReactNode } from "react";

const URL_PATTERN = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g;

/** Negrito com **texto** e links clicáveis, sem HTML: o texto nunca vira código. */
function inline(text: string, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  text.split(/(\*\*[^*\n]+\*\*)/g).forEach((part, index) => {
    const key = `${keyPrefix}-${index}`;
    if (/^\*\*[^*\n]+\*\*$/.test(part)) { out.push(<strong key={key} className="font-semibold">{part.slice(2, -2)}</strong>); return; }
    part.split(URL_PATTERN).forEach((piece, j) => {
      if (!piece) return;
      if (/^https?:\/\//.test(piece)) {
        out.push(<a key={`${key}-${j}`} href={piece} target="_blank" rel="noopener noreferrer nofollow" className="break-all underline underline-offset-2">{piece}</a>);
      } else out.push(<Fragment key={`${key}-${j}`}>{piece}</Fragment>);
    });
  });
  return out;
}

/** Mensagens e notificações: parágrafos, listas com "- " e negrito, sem mostrar os asteriscos. */
export function RichText({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const flushList = (key: string) => {
    if (!list.length) return;
    blocks.push(<ul key={key} className="my-1 list-disc space-y-0.5 pl-5">{list.map((item, i) => <li key={i}>{inline(item, `${key}-${i}`)}</li>)}</ul>);
    list = [];
  };
  lines.forEach((line, index) => {
    const bullet = /^\s*[-•*]\s+(.*)$/.exec(line);
    if (bullet) { list.push(bullet[1]!); return; }
    flushList(`l${index}`);
    blocks.push(line.trim() ? <span key={index} className="block">{inline(line, `p${index}`)}</span> : <span key={index} className="block h-2" aria-hidden="true" />);
  });
  flushList("end");
  return <>{blocks}</>;
}

/** Versão de uma linha (prévias e notificações curtas): tira a marcação. */
export function plainText(text: string) {
  return text.replace(/\*\*([^*\n]+)\*\*/g, "$1");
}
