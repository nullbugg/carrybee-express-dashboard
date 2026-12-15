"use client";
/**
 * "Edit this query": the SQL in an editable box, with Copy and Download .sql. As on the public
 * Streamlit deployment, only the predefined queries produce the results shown (they were run on
 * PostgreSQL by scripts/run_sql.ts); edits can be copied or downloaded and run elsewhere.
 */
import { useState } from "react";
import { Check, ChevronRight, Copy, Download } from "lucide-react";

export function SqlEditor({ sql, filename }: { sql: string; filename: string }) {
  const [text, setText] = useState(sql);
  const [copied, setCopied] = useState(false);
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "application/sql" }));
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* blocked */ }
  };
  return (
    <details className="cb-details" style={{ marginTop: 10 }}>
      <summary><ChevronRight aria-hidden /> Edit this query</summary>
      <div className="cb-details-body">
        <textarea className="cb-textarea" value={text} onChange={(e) => setText(e.target.value)} aria-label="SQL" spellCheck={false} />
        <div className="grid grid-cols-2 gap-2" style={{ marginTop: 8 }}>
          <button type="button" className="cb-btn" onClick={copy}>{copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? "Copied" : "Copy"}</button>
          <button type="button" className="cb-btn" onClick={download}><Download aria-hidden /> Download .sql</button>
        </div>
        <p className="cb-meta" style={{ marginTop: 8 }}>
          This public deployment shows the results of the predefined query only. Edits can be copied or downloaded and run elsewhere.
        </p>
      </div>
    </details>
  );
}
