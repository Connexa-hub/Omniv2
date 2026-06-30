import path from 'path';

export interface DiagnosticItem {
  line: number;
  column: number;
  message: string;
  severity: 'error' | 'warning';
}

export class LspDiagnostics {
  /**
   * Generates high-fidelity code diagnostics for a file
   */
  static getDiagnostics(filePath: string, content: string): DiagnosticItem[] {
    const ext = path.extname(filePath).toLowerCase();
    const diagnostics: DiagnosticItem[] = [];

    if (!content) return diagnostics;

    // Run custom high-fidelity syntax parsers
    if (['.ts', '.tsx', '.js', '.jsx', '.json'].includes(ext)) {
      this.parseJavaScriptSyntax(content, diagnostics);
    } else if (ext === '.py') {
      this.parsePythonSyntax(content, diagnostics);
    }

    return diagnostics;
  }

  private static parseJavaScriptSyntax(content: string, diagnostics: DiagnosticItem[]) {
    const lines = content.split('\n');
    
    // Stack-based bracket matcher
    const stack: Array<{ char: string; line: number; col: number }> = [];
    const openChars = ['{', '[', '('];
    const closeChars = ['}', ']', ')'];
    const matchingPairs: Record<string, string> = { '}': '{', ']': '[', ')': '(' };

    let inString: string | null = null;
    let isEscaped = false;
    let inBlockComment = false;
    let inLineComment = false;

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const line = lines[lineIdx];
      inLineComment = false;

      for (let colIdx = 0; colIdx < line.length; colIdx++) {
        const char = line[colIdx];

        if (isEscaped) {
          isEscaped = false;
          continue;
        }

        if (char === '\\') {
          isEscaped = true;
          continue;
        }

        // Handle block comments
        if (inBlockComment) {
          if (char === '/' && line[colIdx - 1] === '*') {
            inBlockComment = false;
          }
          continue;
        }

        // Handle line comments
        if (inLineComment) {
          break;
        }

        // Detect start of comments
        if (!inString) {
          if (char === '/' && line[colIdx + 1] === '*') {
            inBlockComment = true;
            colIdx++;
            continue;
          }
          if (char === '/' && line[colIdx + 1] === '/') {
            inLineComment = true;
            break;
          }
        }

        // Handle string literals
        if (inString) {
          if (char === inString) {
            inString = null; // string ended
          }
          continue;
        }

        if (char === '"' || char === "'" || char === '`') {
          inString = char;
          continue;
        }

        // Handle brackets matching
        if (openChars.includes(char)) {
          stack.push({ char, line: lineIdx + 1, col: colIdx + 1 });
        } else if (closeChars.includes(char)) {
          const expectedOpen = matchingPairs[char];
          if (stack.length === 0) {
            diagnostics.push({
              line: lineIdx + 1,
              column: colIdx + 1,
              message: `SyntaxError: Unmatched closing bracket '${char}'`,
              severity: 'error'
            });
          } else {
            const last = stack.pop()!;
            if (last.char !== expectedOpen) {
              diagnostics.push({
                line: lineIdx + 1,
                column: colIdx + 1,
                message: `SyntaxError: Mismatched bracket. Found '${char}', expected matching '${matchingPairs[last.char]}'`,
                severity: 'error'
              });
            }
          }
        }

        // Common coding diagnostics checks (strict ES lint hints)
        if (char === 'c' && line.substring(colIdx, colIdx + 5) === 'const') {
          const tail = line.substring(colIdx);
          if (tail.includes('const ') && !tail.includes('=')) {
            diagnostics.push({
              line: lineIdx + 1,
              column: colIdx + 1,
              message: "SyntaxError: 'const' declarations must be initialized.",
              severity: 'error'
            });
          }
        }
      }
    }

    // Remaining unclosed brackets on stack
    while (stack.length > 0) {
      const open = stack.pop()!;
      diagnostics.push({
        line: open.line,
        column: open.col,
        message: `SyntaxError: Unclosed bracket '${open.char}'`,
        severity: 'error'
      });
    }

    // Unclosed string literals
    if (inString) {
      diagnostics.push({
        line: lines.length,
        column: lines[lines.length - 1].length,
        message: `SyntaxError: Unclosed string literal '${inString}'`,
        severity: 'error'
      });
    }
  }

  private static parsePythonSyntax(content: string, diagnostics: DiagnosticItem[]) {
    const lines = content.split('\n');
    const stack: Array<{ char: string; line: number; col: number }> = [];
    const openChars = ['{', '[', '('];
    const closeChars = ['}', ']', ')'];
    const matchingPairs: Record<string, string> = { '}': '{', ']': '[', ')': '(' };

    let inString: string | null = null;
    let isEscaped = false;

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const line = lines[lineIdx];

      // Handle python comments
      const commentIdx = line.indexOf('#');
      const parseLine = commentIdx !== -1 && !inString ? line.substring(0, commentIdx) : line;

      for (let colIdx = 0; colIdx < parseLine.length; colIdx++) {
        const char = parseLine[colIdx];

        if (isEscaped) {
          isEscaped = false;
          continue;
        }

        if (char === '\\') {
          isEscaped = true;
          continue;
        }

        // Handle string literals
        if (inString) {
          if (char === inString) {
            inString = null;
          }
          continue;
        }

        if (char === '"' || char === "'") {
          inString = char;
          continue;
        }

        // Brackets
        if (openChars.includes(char)) {
          stack.push({ char, line: lineIdx + 1, col: colIdx + 1 });
        } else if (closeChars.includes(char)) {
          const expectedOpen = matchingPairs[char];
          if (stack.length === 0) {
            diagnostics.push({
              line: lineIdx + 1,
              column: colIdx + 1,
              message: `SyntaxError: Unmatched closing bracket '${char}'`,
              severity: 'error'
            });
          } else {
            const last = stack.pop()!;
            if (last.char !== expectedOpen) {
              diagnostics.push({
                line: lineIdx + 1,
                column: colIdx + 1,
                message: `SyntaxError: Mismatched bracket. Found '${char}', expected matching '${matchingPairs[last.char]}'`,
                severity: 'error'
              });
            }
          }
        }
      }

      // Check indentation consistency
      if (lineIdx > 0 && line.trim().length > 0) {
        const prevLine = lines[lineIdx - 1];
        if (prevLine.trim().endsWith(':')) {
          const currentIndent = line.search(/\S/);
          const prevIndent = prevLine.search(/\S/);
          if (currentIndent <= prevIndent) {
            diagnostics.push({
              line: lineIdx + 1,
              column: 1,
              message: 'IndentationError: Expected an indented block after colon (:)',
              severity: 'error'
            });
          }
        }
      }
    }

    while (stack.length > 0) {
      const open = stack.pop()!;
      diagnostics.push({
        line: open.line,
        column: open.col,
        message: `SyntaxError: Unclosed bracket '${open.char}'`,
        severity: 'error'
      });
    }
  }
}
