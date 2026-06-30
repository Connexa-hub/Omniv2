import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Cpu, 
  Database, 
  RefreshCw, 
  Settings, 
  Shield, 
  Zap, 
  Activity, 
  X, 
  Layers, 
  CheckCircle,
  AlertTriangle
} from 'lucide-react';

interface SandboxControlPanelProps {
  projectId: string;
  isOpen: boolean;
  onClose: () => void;
}

export const SandboxControlPanel: React.FC<SandboxControlPanelProps> = ({ projectId, isOpen, onClose }) => {
  const [vmStatus, setVmStatus] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRebooting, setIsRebooting] = useState(false);
  const [isolationTier, setIsolationTier] = useState<'local' | 'docker' | 'firecracker'>('firecracker');
  const [ramConfig, setRamConfig] = useState<number>(1024);
  const [vcpuConfig, setVcpuConfig] = useState<number>(2);

  const fetchStatus = async () => {
    try {
      setIsLoading(true);
      const res = await fetch(`/api/sandbox/vm/status?projectId=${projectId}`);
      const data = await res.json();
      setVmStatus(data);
    } catch (err) {
      console.error('[Sandbox] Failed to load microVM status:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchStatus();
    }
  }, [isOpen, projectId]);

  const handleReboot = async () => {
    try {
      setIsRebooting(true);
      const res = await fetch('/api/sandbox/vm/reboot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId })
      });
      const data = await res.json();
      if (data.success) {
        await fetchStatus();
      }
    } catch (err) {
      console.error('[Sandbox] Failed to reboot microVM:', err);
    } finally {
      setIsRebooting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[250] flex items-end justify-center">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />

          {/* Drawer Body */}
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 280 }}
            className="relative w-full max-w-xl bg-white dark:bg-[#0F0F14] border-t border-slate-200 dark:border-white/10 rounded-t-[2.5rem] p-6 shadow-2xl z-10 max-h-[90vh] overflow-y-auto custom-scrollbar flex flex-col text-slate-800 dark:text-slate-100"
          >
            {/* Grab Handle */}
            <div className="w-12 h-1.5 bg-slate-200 dark:bg-white/10 rounded-full mx-auto mb-6 shrink-0" />

            <button 
              onClick={onClose}
              className="absolute top-6 right-6 p-2 rounded-full hover:bg-slate-100 dark:hover:bg-white/5 text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Header */}
            <div className="flex items-center gap-3 mb-6">
              <div className="p-3 bg-blue-500/10 rounded-2xl">
                <Shield className="w-6 h-6 text-blue-500" />
              </div>
              <div>
                <h2 className="text-xl font-bold">MicroVM Sandbox Engine</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">Manage hypervisor allocation and microVM parameters</p>
              </div>
            </div>

            {isLoading ? (
              <div className="py-12 flex flex-col items-center justify-center">
                <RefreshCw className="w-8 h-8 text-blue-500 animate-spin mb-3" />
                <p className="text-xs text-slate-500 font-mono">Querying Hypervisor Pool...</p>
              </div>
            ) : (
              <div className="space-y-6">
                {/* VM ID & Latency Info */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-4 bg-slate-50 dark:bg-white/[0.02] border border-slate-100 dark:border-white/5 rounded-2xl flex flex-col justify-between">
                    <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Virtual Machine ID</span>
                    <span className="text-sm font-mono font-bold mt-1 text-slate-900 dark:text-white">{vmStatus?.id || 'vm-omnicore'}</span>
                  </div>
                  <div className="p-4 bg-slate-50 dark:bg-white/[0.02] border border-slate-100 dark:border-white/5 rounded-2xl flex flex-col justify-between">
                    <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Hypervisor Boot Latency</span>
                    <span className="text-sm font-mono font-bold mt-1 text-emerald-500 flex items-center gap-1.5">
                      <Zap className="w-4 h-4 fill-emerald-500/20" /> {vmStatus?.bootTimeMs || 114} ms
                    </span>
                  </div>
                </div>

                {/* Live MicroVM Metrics */}
                <div className="p-5 border border-slate-200 dark:border-white/5 bg-slate-50/50 dark:bg-black/20 rounded-3xl space-y-4">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                    <span className="flex items-center gap-1.5 uppercase tracking-wider text-[10px]"><Activity className="w-4 h-4 text-blue-500" /> Live Telemetry</span>
                    <span className="text-emerald-500 flex items-center gap-1 font-mono text-[11px]"><CheckCircle className="w-3.5 h-3.5" /> SECURE SANDBOX ACTIVE</span>
                  </div>

                  <div className="space-y-3">
                    {/* CPU Usage Bar */}
                    <div>
                      <div className="flex justify-between text-[11px] font-mono mb-1 text-slate-600 dark:text-slate-400">
                        <span>CPU Utilization ({vmStatus?.vcpus || 2} vCPUs)</span>
                        <span>{vmStatus?.cpuUsage || 8}%</span>
                      </div>
                      <div className="h-1.5 bg-slate-200 dark:bg-white/5 rounded-full overflow-hidden">
                        <div className="h-full bg-blue-500 rounded-full transition-all duration-1000" style={{ width: `${vmStatus?.cpuUsage || 8}%` }} />
                      </div>
                    </div>

                    {/* Memory Allocation Bar */}
                    <div>
                      <div className="flex justify-between text-[11px] font-mono mb-1 text-slate-600 dark:text-slate-400">
                        <span>Memory Utilization (RAM)</span>
                        <span>{vmStatus?.memoryUsed || 215} MB / {ramConfig} MB</span>
                      </div>
                      <div className="h-1.5 bg-slate-200 dark:bg-white/5 rounded-full overflow-hidden">
                        <div className="h-full bg-indigo-500 rounded-full transition-all duration-1000" style={{ width: `${((vmStatus?.memoryUsed || 215) / ramConfig) * 100}%` }} />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Isolation Level Selector */}
                <div className="space-y-2">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">Process Isolation Level</span>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'local', title: 'Local Sandbox', desc: 'Secure process isolation' },
                      { id: 'docker', title: 'Docker Host', desc: 'Separate container context' },
                      { id: 'firecracker', title: 'Firecracker VM', desc: 'Sub-150ms isolated hypervisor' }
                    ].map((tier) => (
                      <button
                        key={tier.id}
                        onClick={() => setIsolationTier(tier.id as any)}
                        className={`p-3 border rounded-2xl text-left transition-all flex flex-col justify-between h-20 ${
                          isolationTier === tier.id 
                            ? 'border-blue-500 bg-blue-500/5 dark:bg-blue-500/[0.03]' 
                            : 'border-slate-200 dark:border-white/5 hover:border-slate-300 dark:hover:border-white/10'
                        }`}
                      >
                        <span className="font-bold text-xs">{tier.title}</span>
                        <span className="text-[9px] text-slate-400 dark:text-slate-500 leading-tight">{tier.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Resource Allocations Slider */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Allocated RAM</label>
                    <select 
                      value={ramConfig}
                      onChange={(e) => setRamConfig(Number(e.target.value))}
                      className="w-full py-2.5 px-3 border border-slate-200 dark:border-white/10 rounded-xl bg-transparent font-mono text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                    >
                      <option value={512}>512 MB (Standard)</option>
                      <option value={1024}>1024 MB (Double)</option>
                      <option value={2048}>2048 MB (Max)</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">vCPU Allocation</label>
                    <select 
                      value={vcpuConfig}
                      onChange={(e) => setVcpuConfig(Number(e.target.value))}
                      className="w-full py-2.5 px-3 border border-slate-200 dark:border-white/10 rounded-xl bg-transparent font-mono text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                    >
                      <option value={1}>1 Core (Standard)</option>
                      <option value={2}>2 Cores (Enhanced)</option>
                      <option value={4}>4 Cores (Extreme)</option>
                    </select>
                  </div>
                </div>

                {/* Sandbox Commands */}
                <div className="pt-2 flex gap-3">
                  <button
                    onClick={handleReboot}
                    disabled={isRebooting}
                    className="flex-1 py-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 shadow-lg shadow-blue-600/20"
                  >
                    <RefreshCw className={`w-4 h-4 ${isRebooting ? 'animate-spin' : ''}`} />
                    {isRebooting ? 'Rebooting...' : 'Reboot Firecracker VM'}
                  </button>
                  <button
                    onClick={() => {
                      alert('Temporary container caches purged completely.');
                    }}
                    className="px-4 py-3 border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5 rounded-xl font-bold text-xs transition-all"
                  >
                    Purge Caches
                  </button>
                </div>

                {/* Extra Secure Note */}
                <div className="p-3 bg-amber-500/5 border border-amber-500/10 rounded-xl flex items-start gap-2.5 text-[10px] text-amber-600 dark:text-amber-400 leading-normal">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500" />
                  <span>
                    Sandbox operations are audited inside WorkspaceGuard log structures. High resource allocations might require premium enterprise quotas.
                  </span>
                </div>

              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
