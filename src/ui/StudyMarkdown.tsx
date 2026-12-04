import React, { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

/**
 * Lightweight, dependency-light Markdown + LaTeX renderer for Study Notes.
 * Supports: #/##/### headings, **bold**, *italic*, `code`, - / 1. lists,
 * $inline$ and $$display$$ math (KaTeX), \( \) and \[ \] delimiters.
 * All text is HTML-escaped before formatting, so model output can't inject markup.
 */

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderMath(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex, { displayMode, throwOnError: false, strict: 'ignore', output: 'html' });
  } catch {
    return `<code>${escapeHtml(tex)}</code>`;
  }
}

function standsAlone(all: string, offset: number, length: number): boolean {
  const lineStart = all.lastIndexOf('\n', offset - 1) + 1;
  const nl = all.indexOf('\n', offset + length);
  const lineEnd = nl === -1 ? all.length : nl;
  return !all.slice(lineStart, offset).trim() && !all.slice(offset + length, lineEnd).trim();
}

/** Replace math with placeholders first so markdown rules never touch LaTeX. */
function protectMath(src: string, store: string[]): string {
  const put = (html: string) => {
    store.push(html);
    return `\u0000M${store.length - 1}\u0000`;
  };
  return src
    // $$…$$ / \[…\] alone on their line are display math; inside a sentence they render inline
    // so models that write "Formally, $$V = IR$$, it says…" don't break the paragraph.
    .replace(/\$\$([\s\S]+?)\$\$/g, (m, t, off: number, all: string) =>
      put(renderMath(t.trim(), standsAlone(all, off, m.length))),
    )
    .replace(/\\\[([\s\S]+?)\\\]/g, (m, t, off: number, all: string) =>
      put(renderMath(t.trim(), standsAlone(all, off, m.length))),
    )
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, t) => put(renderMath(t.trim(), false)))
    .replace(/(^|[^\\$])\$([^\n$]+?)\$/g, (_, pre, t) => pre + put(renderMath(t.trim(), false)));
}

function inline(text: string): string {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
}

export function renderStudyMarkdown(source: string): string {
  const math: string[] = [];
  const protectedSrc = protectMath(String(source ?? ''), math);
  const lines = protectedSrc.replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let list: 'ul' | 'ol' | null = null;
  let para: string[] = [];

  const flushPara = () => {
    if (para.length) {
      out.push(`<p>${inline(para.join(' '))}</p>`);
      para = [];
    }
  };
  const closeList = () => {
    if (list) {
      out.push(`</${list}>`);
      list = null;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();
    if (!trimmed) {
      flushPara();
      closeList();
      continue;
    }
    const heading = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      flushPara();
      closeList();
      const level = Math.min(4, heading[1].length + 2); // # -> h3, ## -> h4 … keeps notes compact
      out.push(`<h${level} class="sm-h">${inline(heading[2])}</h${level}>`);
      continue;
    }
    const bullet = trimmed.match(/^[-*•]\s+(.*)$/);
    const numbered = trimmed.match(/^\d+[.)]\s+(.*)$/);
    if (bullet || numbered) {
      flushPara();
      const kind = bullet ? 'ul' : 'ol';
      if (list !== kind) {
        closeList();
        out.push(`<${kind}>`);
        list = kind;
      }
      out.push(`<li>${inline((bullet ?? numbered)![1])}</li>`);
      continue;
    }
    if (/^\u0000M\d+\u0000$/.test(trimmed)) {
      flushPara();
      closeList();
      out.push(`<div class="sm-math">${trimmed}</div>`);
      continue;
    }
    closeList();
    para.push(trimmed);
  }
  flushPara();
  closeList();

  return out.join('\n').replace(/\u0000M(\d+)\u0000/g, (_, i) => math[Number(i)] ?? '');
}

export const StudyMarkdown: React.FC<{ text: string; className?: string }> = ({ text, className }) => {
  const html = useMemo(() => renderStudyMarkdown(text), [text]);
  return <div className={className ?? 'msg-prose'} dangerouslySetInnerHTML={{ __html: html }} />;
};

export default StudyMarkdown;
