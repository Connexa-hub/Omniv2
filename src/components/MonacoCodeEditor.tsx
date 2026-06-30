import React, { useEffect, useState, useRef } from 'react';
import Editor, { Monaco } from '@monaco-editor/react';

interface MonacoCodeEditorProps {
  projectId: string;
  filePath: string;
  initialContent: string;
  onChange: (value: string) => void;
  onSave: (value: string) => void;
  isSaving: boolean;
  saveSuccess: boolean;
}

export const MonacoCodeEditor: React.FC<MonacoCodeEditorProps> = ({
  projectId,
  filePath,
  initialContent,
  onChange,
  onSave,
  isSaving,
  saveSuccess
}) => {
  const [content, setContent] = useState(initialContent);
  const monacoRef = useRef<Monaco | null>(null);
  const editorRef = useRef<any>(null);
  const debounceTimerRef = useRef<any>(null);

  // Sync internal content on manual external update (file load)
  useEffect(() => {
    setContent(initialContent);
  }, [initialContent, filePath]);

  const handleEditorChange = (value: string | undefined) => {
    const newVal = value || '';
    setContent(newVal);
    onChange(newVal);

    // Debounce background LSP syntax validation
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      runLspDiagnostics(newVal);
    }, 800);
  };

  const runLspDiagnostics = async (codeToCheck: string) => {
    if (!monacoRef.current || !editorRef.current) return;
    const monaco = monacoRef.current;
    const editor = editorRef.current;
    const model = editor.getModel();
    if (!model) return;

    try {
      const res = await fetch('/api/lsp/diagnose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath, content: codeToCheck, projectId })
      });
      const data = await res.json();

      if (data.diagnostics) {
        // Map backend diagnostics to standard Monaco markers (squigglies!)
        const markers = data.diagnostics.map((diag: any) => ({
          startLineNumber: diag.line,
          startColumn: diag.column,
          endLineNumber: diag.line,
          endColumn: diag.column + 3, // Highlight error chunk
          message: diag.message,
          severity: diag.severity === 'error' ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning
        }));

        monaco.editor.setModelMarkers(model, 'lsp_diagnostics', markers);
      }
    } catch (err) {
      console.error('[LSP] Diagnostics failure:', err);
    }
  };

  const handleEditorDidMount = (editor: any, monaco: Monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;

    // Define sleek design matching Project Omni's Twilight workspace style
    monaco.editor.defineTheme('omni-theme', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '6B7280', fontStyle: 'italic' },
        { token: 'keyword', foreground: '3B82F6', fontStyle: 'bold' },
        { token: 'string', foreground: '10B981' },
        { token: 'number', foreground: 'F59E0B' },
        { token: 'type', foreground: '06B6D4' }
      ],
      colors: {
        'editor.background': '#08080C',
        'editor.foreground': '#E2E8F0',
        'editorLineNumber.foreground': '#475569',
        'editorLineNumber.activeForeground': '#94A3B8',
        'editor.lineHighlightBackground': '#1E293B33',
        'editor.selectionBackground': '#3B82F633',
        'editor.inactiveSelectionBackground': '#3B82F622',
        'editorCursor.foreground': '#3B82F6'
      }
    });

    monaco.editor.setTheme('omni-theme');

    // Register premium keyboard shortcuts
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      const currentVal = editor.getValue();
      onSave(currentVal);
    });

    // Run first diagnostics scan on mount
    runLspDiagnostics(editor.getValue());

    // Register a smart completion item provider for autocomplete items
    const languageId = getLanguageId(filePath);
    if (languageId) {
      monaco.languages.registerCompletionItemProvider(languageId, {
        provideCompletionItems: (model, position) => {
          const textUntilPosition = model.getValueInRange({
            startLineNumber: 1,
            startColumn: 1,
            endLineNumber: position.lineNumber,
            endColumn: position.column,
          });

          const suggestions = getCustomAutocompletions(languageId, textUntilPosition, monaco);
          return { suggestions };
        },
      });
    }
  };

  const getLanguageId = (file: string): string => {
    const ext = file.split('.').pop()?.toLowerCase();
    if (ext === 'py') return 'python';
    if (ext === 'ts' || ext === 'tsx') return 'typescript';
    if (ext === 'js' || ext === 'jsx') return 'javascript';
    if (ext === 'json') return 'json';
    if (ext === 'html') return 'html';
    if (ext === 'css') return 'css';
    return 'plaintext';
  };

  const getCustomAutocompletions = (lang: string, text: string, monaco: Monaco) => {
    const basicSuggestions = [
      {
        label: 'import',
        kind: monaco.languages.CompletionItemKind.Keyword,
        insertText: 'import { $1 } from "$2";',
        insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
        detail: 'ESM Module Import',
        range: undefined as any
      },
      {
        label: 'useState',
        kind: monaco.languages.CompletionItemKind.Function,
        insertText: 'const [${1:state}, set${1/^(.)(.*)$/${1:/upcase}${2}/}] = useState($2);',
        insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
        detail: 'React state hook',
        range: undefined as any
      },
      {
        label: 'useEffect',
        kind: monaco.languages.CompletionItemKind.Function,
        insertText: 'useEffect(() => {\n\t$1\n}, [$2]);',
        insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
        detail: 'React side-effect hook',
        range: undefined as any
      },
      {
        label: 'console.log',
        kind: monaco.languages.CompletionItemKind.Snippet,
        insertText: 'console.log($1);',
        insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
        detail: 'Log output to terminal',
        range: undefined as any
      }
    ];

    if (lang === 'python') {
      return [
        {
          label: 'def',
          kind: monaco.languages.CompletionItemKind.Keyword,
          insertText: 'def ${1:function_name}($2):\n\t"""$3"""\n\t$0',
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          detail: 'Python function definition',
          range: undefined as any
        },
        {
          label: 'print',
          kind: monaco.languages.CompletionItemKind.Function,
          insertText: 'print(f"{$1}")',
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          detail: 'Python formatted print',
          range: undefined as any
        }
      ];
    }

    return basicSuggestions;
  };

  return (
    <div className="flex-1 w-full h-full bg-[#08080C] relative flex flex-col overflow-hidden">
      <div className="absolute bottom-4 right-4 z-10 flex items-center gap-2 pointer-events-none">
        {saveSuccess && (
          <span className="bg-emerald-500/95 text-white text-[10px] px-3 py-1 rounded-full font-bold flex items-center gap-1 shadow-lg backdrop-blur animate-fade-in">
            ✓ Auto-Saved & Synced
          </span>
        )}
        {isSaving && (
          <span className="bg-blue-600/95 text-white text-[10px] px-3 py-1 rounded-full font-bold flex items-center gap-1 shadow-lg backdrop-blur">
            Syncing...
          </span>
        )}
      </div>
      <Editor
        height="100%"
        width="100%"
        language={getLanguageId(filePath)}
        value={content}
        onChange={handleEditorChange}
        onMount={handleEditorDidMount}
        loading={
          <div className="flex-1 flex flex-col items-center justify-center bg-[#08080C] text-slate-500 font-mono text-xs">
            <div className="w-8 h-8 border-2 border-blue-500 rounded-full border-t-transparent animate-spin mb-3"></div>
            Spawning Monaco Kernel...
          </div>
        }
        options={{
          minimap: { enabled: true, scale: 0.75, renderCharacters: false },
          fontSize: 11,
          fontFamily: '"JetBrains Mono", Courier, monospace',
          lineNumbers: 'on',
          roundedSelection: true,
          scrollBeyondLastLine: false,
          readOnly: false,
          cursorStyle: 'line',
          automaticLayout: true,
          tabSize: 2,
          insertSpaces: true,
          cursorBlinking: 'smooth',
          smoothScrolling: true,
          wordWrap: 'on'
        }}
      />
    </div>
  );
};
