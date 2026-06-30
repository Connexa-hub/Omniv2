import React, { useEffect, useRef } from 'react';
import { Terminal } from 'xterm';
import { FitAddon } from 'xterm-addon-fit';
import 'xterm/css/xterm.css';

interface InteractiveTerminalProps {
  projectId: string;
  onClose?: () => void;
}

export const InteractiveTerminal: React.FC<InteractiveTerminalProps> = ({ projectId, onClose }) => {
  const terminalRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<Terminal | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!terminalRef.current) return;

    // Create a sleek dark xterm terminal with custom theme matching Project Omni style
    const term = new Terminal({
      cursorBlink: true,
      fontSize: 12,
      fontFamily: '"JetBrains Mono", Courier, monospace',
      theme: {
        background: '#050508',
        foreground: '#F1F1F1',
        cursor: '#3B82F6',
        black: '#000000',
        red: '#EF4444',
        green: '#10B981',
        yellow: '#F59E0B',
        blue: '#3B82F6',
        magenta: '#8B5CF6',
        cyan: '#06B6D4',
        white: '#F3F4F6',
        brightBlack: '#6B7280',
        brightRed: '#F87171',
        brightGreen: '#34D399',
        brightYellow: '#FBBF24',
        brightBlue: '#60A5FA',
        brightMagenta: '#A78BFA',
        brightCyan: '#22D3EE',
        brightWhite: '#FFFFFF'
      },
      convertEol: true
    });

    xtermRef.current = term;

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    
    term.open(terminalRef.current);
    
    // Slight delay to allow DOM to settle before fit
    setTimeout(() => {
      try {
        fitAddon.fit();
      } catch (e) {
        console.warn('Xterm FitAddon failed to fit', e);
      }
    }, 100);

    // Securely resolve WS vs WSS based on window security
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/api/terminal/ws?projectId=${projectId}`;
    
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        if (message.type === 'data') {
          term.write(message.data);
        } else if (message.type === 'error') {
          term.write(`\r\n\x1b[31;1mError: ${message.message}\x1b[0m\r\n`);
        }
      } catch {
        // Fallback to raw text writing
        term.write(event.data);
      }
    };

    ws.onclose = () => {
      term.write('\r\n\x1b[31;1m🔌 Session Disconnected from Sandboxed Container.\x1b[0m\r\n');
    };

    ws.onerror = () => {
      term.write('\r\n\x1b[31;1m⚠ Socket Error occurred while connecting to sandbox.\x1b[0m\r\n');
    };

    // Forward terminal keypresses to active process stdin
    term.onData((data) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'data', data }));
      }
    });

    // Handle container resize
    const resizeObserver = new ResizeObserver(() => {
      try {
        fitAddon.fit();
      } catch {}
    });
    resizeObserver.observe(terminalRef.current);

    return () => {
      resizeObserver.disconnect();
      ws.close();
      term.dispose();
    };
  }, [projectId]);

  return (
    <div className="flex-1 w-full h-full bg-[#050508] relative overflow-hidden flex flex-col rounded-b-2xl">
      <div className="absolute top-2 right-4 z-10 flex items-center gap-2">
        <span className="flex h-2 w-2 relative">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
        </span>
        <span className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider font-mono select-none">Live PTY Stream</span>
      </div>
      <div ref={terminalRef} className="flex-1 w-full h-full p-3 font-mono text-xs overflow-hidden select-text text-left" />
    </div>
  );
};
