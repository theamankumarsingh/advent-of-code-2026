import { createHighlighter, type Highlighter } from 'shiki';

// Compact custom palette that matches the warm-paper design system.
export const cabinPaperTheme = {
  name: 'cabin-paper',
  type: 'light' as const,
  colors: {
    'editor.background': '#F7EEDC',
    'editor.foreground': '#1E2622',
  },
  tokenColors: [
    {
      scope: ['comment', 'punctuation.definition.comment', 'string.comment'],
      settings: { foreground: '#5E6B63', fontStyle: 'italic' },
    },
    {
      scope: ['string', 'string.quoted', 'string.regexp', 'constant.character'],
      settings: { foreground: '#8A2E3C' },
    },
    {
      scope: ['keyword', 'storage.type', 'storage.modifier', 'keyword.control', 'keyword.operator.word'],
      settings: { foreground: '#123B2A', fontStyle: 'bold' },
    },
    {
      scope: ['constant.numeric', 'constant.language', 'constant.other'],
      settings: { foreground: '#7A5314' },
    },
    {
      scope: ['entity.name.function', 'support.function', 'meta.function-call'],
      settings: { foreground: '#154D3A' },
    },
    {
      scope: ['entity.name.type', 'support.type', 'support.class', 'entity.name.class'],
      settings: { foreground: '#6C4611' },
    },
    {
      scope: ['variable.parameter', 'variable.other', 'variable.language'],
      settings: { foreground: '#1E2622' },
    },
    {
      scope: ['keyword.operator', 'punctuation', 'meta.brace'],
      settings: { foreground: '#4B564F' },
    },
    {
      scope: ['meta.decorator', 'entity.name.function.decorator'],
      settings: { foreground: '#9E2B3A' },
    },
  ],
};

let highlighterPromise: Promise<Highlighter> | null = null;

function getHighlighter(): Promise<Highlighter> {
  if (!highlighterPromise) {
    highlighterPromise = createHighlighter({
      themes: [cabinPaperTheme],
      langs: ['python'],
    });
  }
  return highlighterPromise;
}

export async function highlightPython(code: string): Promise<string> {
  const highlighter = await getHighlighter();
  return highlighter.codeToHtml(code.replace(/\n$/, ''), {
    lang: 'python',
    theme: 'cabin-paper',
  });
}
