/**
 * Renders the platform's legal pages from plain text: "# " / "## " headings, "- " list items,
 * blank lines between paragraphs. No HTML is ever interpreted, so the text cannot inject markup.
 */
export function LegalText({ text }: { text: string }) {
  const blocks: React.ReactNode[] = [];
  let list: string[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push(<p key={blocks.length} className="leading-8">{para.join(" ")}</p>);
    if (list.length) blocks.push(<ul key={blocks.length} className="list-disc space-y-1 ps-6 leading-8">{list.map((x, i) => <li key={i}>{x}</li>)}</ul>);
    para = [];
    list = [];
  };
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (!line) flush();
    else if (line.startsWith("## ")) { flush(); blocks.push(<h3 key={blocks.length} className="pt-3 text-lg font-bold">{line.slice(3)}</h3>); }
    else if (line.startsWith("# ")) { flush(); blocks.push(<h2 key={blocks.length} className="pt-4 text-xl font-bold">{line.slice(2)}</h2>); }
    else if (/^[-•*] /.test(line)) { if (para.length) { const p = para; para = []; blocks.push(<p key={blocks.length} className="leading-8">{p.join(" ")}</p>); } list.push(line.slice(2)); }
    else { if (list.length) { const l = list; list = []; blocks.push(<ul key={blocks.length} className="list-disc space-y-1 ps-6 leading-8">{l.map((x, i) => <li key={i}>{x}</li>)}</ul>); } para.push(line); }
  }
  flush();
  return <div className="space-y-3 text-[15px] text-gray-800">{blocks}</div>;
}
