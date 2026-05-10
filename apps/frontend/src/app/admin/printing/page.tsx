'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuthGuard } from '@/hooks/use-auth-guard';

type PrinterChannelConfig = {
  enabled: boolean;
  name: string;
  host: string;
  port: number;
  copies: number;
};

type PrintingConfig = {
  restaurantId: string;
  agentToken: string;
  pairingCode: string | null;
  pairingCodeExpiresAt: string | null;
  retryLimit: number;
  staleProcessingMinutes: number;
  kitchen: PrinterChannelConfig;
  bar: PrinterChannelConfig;
};

type PrintJob = {
  id: string;
  target: 'KITCHEN' | 'BAR';
  status: 'PENDING' | 'PROCESSING' | 'PRINTED' | 'FAILED' | 'CANCELED';
  attempts: number;
  maxAttempts: number;
  lastError?: string | null;
  createdAt: string;
};

type QueueDiagnostic = {
  id: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  title: string;
  detail: string;
  actions: string[];
};

type QueueHealth = {
  level: 'OK' | 'WARNING' | 'CRITICAL';
  message: string;
  pendingTotal: number;
  processingTotal: number;
  failedTotal: number;
  printedTotal: number;
  pendingByTarget: {
    KITCHEN: number;
    BAR: number;
  };
  staleProcessingCount: number;
  oldestPendingAt: string | null;
  oldestPendingMinutes: number;
  diagnostics?: QueueDiagnostic[];
};

type PrintingJobsResponse = {
  total?: number;
  jobs: PrintJob[];
  summary?: Record<string, number>;
  health?: QueueHealth;
};

const emptyPrintingConfig: PrintingConfig = {
  restaurantId: '',
  agentToken: '',
  pairingCode: null,
  pairingCodeExpiresAt: null,
  retryLimit: 3,
  staleProcessingMinutes: 2,
  kitchen: {
    enabled: false,
    name: 'Impressora cozinha',
    host: '',
    port: 9100,
    copies: 1,
  },
  bar: {
    enabled: false,
    name: 'Impressora bar',
    host: '',
    port: 9100,
    copies: 1,
  },
};

function statusLabel(status: PrintJob['status']) {
  if (status === 'PRINTED') return 'Impresso';
  if (status === 'PROCESSING') return 'Processando';
  if (status === 'FAILED') return 'Falhou';
  if (status === 'CANCELED') return 'Cancelado';
  return 'Pendente';
}

export default function AdminPrintingPage() {
  useAuthGuard();

  const [config, setConfig] = useState<PrintingConfig>(emptyPrintingConfig);
  const [jobs, setJobs] = useState<PrintJob[]>([]);
  const [jobsSummary, setJobsSummary] = useState<Record<string, number>>({});
  const [queueHealth, setQueueHealth] = useState<QueueHealth | null>(null);
  const [jobsTotal, setJobsTotal] = useState(0);
  const [restaurantSlug, setRestaurantSlug] = useState('');
  const [downloadBaseUrl, setDownloadBaseUrl] = useState('');
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      const restaurantRaw = localStorage.getItem('restaurant');
      const restaurant = restaurantRaw ? JSON.parse(restaurantRaw) : null;
      setRestaurantSlug(restaurant?.slug || '');
    } catch {
      setRestaurantSlug('');
    }

    if (typeof window !== 'undefined') {
      setDownloadBaseUrl(window.location.origin);
    }
  }, []);

  async function loadPrintingConfig() {
    setLoadingConfig(true);
    setError('');
    try {
      const { data } = await api.get('/printing/config');
      setConfig({
        ...emptyPrintingConfig,
        ...data,
        kitchen: { ...emptyPrintingConfig.kitchen, ...(data?.kitchen || {}) },
        bar: { ...emptyPrintingConfig.bar, ...(data?.bar || {}) },
      });
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Erro ao carregar configuracao de impressoras.';
      setError(Array.isArray(msg) ? msg.join(', ') : String(msg));
    } finally {
      setLoadingConfig(false);
    }
  }

  async function loadPrintJobs() {
    setLoadingJobs(true);
    try {
      const { data } = await api.get<PrintingJobsResponse>('/printing/jobs', { params: { limit: 20 } });
      setJobs(Array.isArray(data?.jobs) ? data.jobs : []);
      setJobsSummary(data?.summary || {});
      setQueueHealth(data?.health || null);
      setJobsTotal(Number(data?.total || 0));
    } catch {
      setJobs([]);
      setJobsSummary({});
      setQueueHealth(null);
      setJobsTotal(0);
    } finally {
      setLoadingJobs(false);
    }
  }

  useEffect(() => {
    void loadPrintingConfig();
    void loadPrintJobs();
    const interval = setInterval(() => {
      void loadPrintJobs();
    }, 10000);
    return () => clearInterval(interval);
  }, []);

  async function saveConfig() {
    setSavingConfig(true);
    setError('');
    setMessage('');
    try {
      const payload = {
        retryLimit: Number(config.retryLimit),
        staleProcessingMinutes: Number(config.staleProcessingMinutes),
        kitchen: {
          enabled: !!config.kitchen.enabled,
          name: config.kitchen.name,
          host: config.kitchen.host,
          port: Number(config.kitchen.port),
          copies: Number(config.kitchen.copies),
        },
        bar: {
          enabled: !!config.bar.enabled,
          name: config.bar.name,
          host: config.bar.host,
          port: Number(config.bar.port),
          copies: Number(config.bar.copies),
        },
      };

      const { data } = await api.patch('/printing/config', payload);
      setConfig({
        ...emptyPrintingConfig,
        ...data,
        kitchen: { ...emptyPrintingConfig.kitchen, ...(data?.kitchen || {}) },
        bar: { ...emptyPrintingConfig.bar, ...(data?.bar || {}) },
      });
      setMessage('Configuracao salva com sucesso.');
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Erro ao salvar configuracao.';
      setError(Array.isArray(msg) ? msg.join(', ') : String(msg));
    } finally {
      setSavingConfig(false);
    }
  }

  async function rotateToken() {
    setActionLoading('rotate-token');
    setError('');
    setMessage('');
    try {
      const { data } = await api.post('/printing/config/rotate-token');
      setConfig((prev) => ({ ...prev, agentToken: data?.agentToken || prev.agentToken }));
      setMessage('Token do agente renovado. Atualize o token no conector do PC.');
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Erro ao renovar token.';
      setError(Array.isArray(msg) ? msg.join(', ') : String(msg));
    } finally {
      setActionLoading(null);
    }
  }

  async function generatePairingCode() {
    setActionLoading('pairing-code');
    setError('');
    setMessage('');
    try {
      const { data } = await api.post('/printing/pairing-code', { expiresInMinutes: 10 });
      setConfig((prev) => ({
        ...prev,
        pairingCode: data?.pairingCode || null,
        pairingCodeExpiresAt: data?.pairingCodeExpiresAt || null,
      }));
      setMessage('Codigo de pareamento gerado. Use no conector do PC em ate 10 minutos.');
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Erro ao gerar codigo de pareamento.';
      setError(Array.isArray(msg) ? msg.join(', ') : String(msg));
    } finally {
      setActionLoading(null);
    }
  }

  async function sendTest(target: 'KITCHEN' | 'BAR') {
    setActionLoading(`test-${target}`);
    setError('');
    setMessage('');
    try {
      await api.post('/printing/test-ticket', { target });
      setMessage(`Ticket de teste enviado para ${target === 'KITCHEN' ? 'cozinha' : 'bar'}.`);
      await loadPrintJobs();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Erro ao enviar ticket de teste.';
      setError(Array.isArray(msg) ? msg.join(', ') : String(msg));
    } finally {
      setActionLoading(null);
    }
  }

  async function retryJob(jobId: string) {
    setActionLoading(`retry-${jobId}`);
    setError('');
    setMessage('');
    try {
      await api.post(`/printing/jobs/${jobId}/retry`);
      setMessage('Job reenviado para fila.');
      await loadPrintJobs();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Erro ao reenviar job.';
      setError(Array.isArray(msg) ? msg.join(', ') : String(msg));
    } finally {
      setActionLoading(null);
    }
  }

  async function recoverStaleJobs() {
    setActionLoading('recover-stale');
    setError('');
    setMessage('');
    try {
      const { data } = await api.post('/printing/jobs/recover-stale');
      const movedToPending = Number(data?.movedToPending || 0);
      const movedToFailed = Number(data?.movedToFailed || 0);
      setMessage(
        `Recuperacao executada: ${movedToPending} job(s) reenfileirado(s), ${movedToFailed} job(s) marcado(s) como falha.`,
      );
      await loadPrintJobs();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Erro ao recuperar jobs travados.';
      setError(Array.isArray(msg) ? msg.join(', ') : String(msg));
    } finally {
      setActionLoading(null);
    }
  }

  async function runQuickFix() {
    setActionLoading('quick-fix');
    setError('');
    setMessage('');
    try {
      const steps: string[] = [];
      if ((queueHealth?.staleProcessingCount ?? 0) > 0) {
        const recovery = await api.post('/printing/jobs/recover-stale');
        steps.push(
          `fila recuperada (${Number(recovery.data?.movedToPending || 0)} reenfileirado(s), ${Number(
            recovery.data?.movedToFailed || 0,
          )} falha(s))`,
        );
      }

      if ((queueHealth?.pendingTotal ?? 0) > 0 && (queueHealth?.processingTotal ?? 0) === 0) {
        await api.post('/printing/pairing-code', { expiresInMinutes: 10 });
        steps.push('novo codigo de pareamento gerado');
      }

      await Promise.all([loadPrintingConfig(), loadPrintJobs()]);
      setMessage(
        steps.length
          ? `Correcao rapida concluida: ${steps.join(' | ')}.`
          : 'Correcao rapida executada. Nenhuma acao adicional foi necessaria.',
      );
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Erro ao executar correcao rapida.';
      setError(Array.isArray(msg) ? msg.join(', ') : String(msg));
    } finally {
      setActionLoading(null);
    }
  }

  function diagnosticColor(severity: QueueDiagnostic['severity']) {
    if (severity === 'CRITICAL') return 'border-rose-300 bg-rose-50 text-rose-700';
    if (severity === 'WARNING') return 'border-amber-300 bg-amber-50 text-amber-700';
    return 'border-emerald-300 bg-emerald-50 text-emerald-700';
  }

  async function executeDiagnosticAction(action: string) {
    if (action === 'recover-stale') return recoverStaleJobs();
    if (action === 'generate-pairing-code') return generatePairingCode();
    if (action === 'rotate-token') return rotateToken();
    if (action === 'send-test-ticket') {
      await sendTest('KITCHEN');
      await sendTest('BAR');
      return;
    }
    setMessage('Verifique o conector no PC do restaurante e o status da rede local.');
  }

  const totalPending = useMemo(
    () => Number(queueHealth?.pendingTotal ?? jobsSummary.PENDING ?? 0),
    [jobsSummary, queueHealth],
  );
  const totalFailed = useMemo(
    () => Number(queueHealth?.failedTotal ?? jobsSummary.FAILED ?? 0),
    [jobsSummary, queueHealth],
  );
  const totalProcessing = useMemo(
    () => Number(queueHealth?.processingTotal ?? jobsSummary.PROCESSING ?? 0),
    [jobsSummary, queueHealth],
  );
  const totalPrinted = useMemo(
    () => Number(queueHealth?.printedTotal ?? jobsSummary.PRINTED ?? 0),
    [jobsSummary, queueHealth],
  );
  const apiUrlPreview = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
  const pairingExpiresLabel = config.pairingCodeExpiresAt
    ? new Date(config.pairingCodeExpiresAt).toLocaleString('pt-BR')
    : '-';
  const queueHealthLabel =
    queueHealth?.level === 'CRITICAL'
      ? 'Critico'
      : queueHealth?.level === 'WARNING'
      ? 'Atencao'
      : 'Saudavel';
  const diagnostics = queueHealth?.diagnostics || [];

  return (
    <main className="mx-auto max-w-7xl px-6 py-10">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-emerald-400">Admin</p>
          <h1 className="mt-3 text-5xl font-black">Impressoras</h1>
          <p className="mt-2 text-sm text-slate-500">
            Configure cozinha e bar para imprimir pedidos automaticamente no sistema online.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/settings" className="btn-secondary">
            Voltar configuracoes
          </Link>
          <Link href="/admin/comandas" className="btn-secondary">
            Ir para comandas
          </Link>
        </div>
      </div>

      {error ? (
        <p className="mt-4 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>
      ) : null}
      {message ? (
        <p className="mt-4 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</p>
      ) : null}

      <section className="panel mt-8 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold">Impressoras cozinha e bar</h2>
            <p className="text-sm text-slate-500">
              Configure IP/porta das impressoras da rede local do restaurante.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              className="btn-secondary"
              onClick={() => void rotateToken()}
              disabled={actionLoading === 'rotate-token' || loadingConfig}
            >
              {actionLoading === 'rotate-token' ? 'Gerando...' : 'Gerar novo token'}
            </button>
            <button className="btn-primary" onClick={() => void saveConfig()} disabled={savingConfig || loadingConfig}>
              {savingConfig ? 'Salvando...' : 'Salvar configuracao'}
            </button>
          </div>
        </div>

        {loadingConfig ? <p className="mt-4 text-sm text-slate-500">Carregando configuracao...</p> : null}

        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <div className="panel-soft p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold">Cozinha</h3>
              <div className="field">
                <span className="field-title">Status</span>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={config.kitchen.enabled}
                    onChange={(event) =>
                      setConfig((prev) => ({
                        ...prev,
                        kitchen: { ...prev.kitchen, enabled: event.target.checked },
                      }))
                    }
                  />
                  Ativo
                </label>
              </div>
            </div>
            <div className="mt-3 grid gap-3">
              <label className="field block">
                <span className="field-title">Nome da impressora</span>
                <input
                  className="input"
                  placeholder="Nome da impressora"
                  value={config.kitchen.name}
                  onChange={(event) =>
                    setConfig((prev) => ({
                      ...prev,
                      kitchen: { ...prev.kitchen, name: event.target.value },
                    }))
                  }
                />
              </label>
              <label className="field block">
                <span className="field-title">IP da impressora</span>
                <input
                  className="input"
                  placeholder="IP da impressora (ex: 192.168.0.120)"
                  value={config.kitchen.host}
                  onChange={(event) =>
                    setConfig((prev) => ({
                      ...prev,
                      kitchen: { ...prev.kitchen, host: event.target.value },
                    }))
                  }
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="field block">
                  <span className="field-title">Porta</span>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={65535}
                    placeholder="Porta"
                    value={config.kitchen.port}
                    onChange={(event) =>
                      setConfig((prev) => ({
                        ...prev,
                        kitchen: { ...prev.kitchen, port: Number(event.target.value) || 9100 },
                      }))
                    }
                  />
                </label>
                <label className="field block">
                  <span className="field-title">Copias</span>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={5}
                    placeholder="Copias"
                    value={config.kitchen.copies}
                    onChange={(event) =>
                      setConfig((prev) => ({
                        ...prev,
                        kitchen: { ...prev.kitchen, copies: Number(event.target.value) || 1 },
                      }))
                    }
                  />
                </label>
              </div>
            </div>
            <button
              className="btn-secondary mt-4"
              onClick={() => void sendTest('KITCHEN')}
              disabled={actionLoading === 'test-KITCHEN'}
            >
              {actionLoading === 'test-KITCHEN' ? 'Enviando...' : 'Enviar teste cozinha'}
            </button>
          </div>

          <div className="panel-soft p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold">Bar</h3>
              <div className="field">
                <span className="field-title">Status</span>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={config.bar.enabled}
                    onChange={(event) =>
                      setConfig((prev) => ({
                        ...prev,
                        bar: { ...prev.bar, enabled: event.target.checked },
                      }))
                    }
                  />
                  Ativo
                </label>
              </div>
            </div>
            <div className="mt-3 grid gap-3">
              <label className="field block">
                <span className="field-title">Nome da impressora</span>
                <input
                  className="input"
                  placeholder="Nome da impressora"
                  value={config.bar.name}
                  onChange={(event) =>
                    setConfig((prev) => ({
                      ...prev,
                      bar: { ...prev.bar, name: event.target.value },
                    }))
                  }
                />
              </label>
              <label className="field block">
                <span className="field-title">IP da impressora</span>
                <input
                  className="input"
                  placeholder="IP da impressora (ex: 192.168.0.121)"
                  value={config.bar.host}
                  onChange={(event) =>
                    setConfig((prev) => ({
                      ...prev,
                      bar: { ...prev.bar, host: event.target.value },
                    }))
                  }
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="field block">
                  <span className="field-title">Porta</span>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={65535}
                    placeholder="Porta"
                    value={config.bar.port}
                    onChange={(event) =>
                      setConfig((prev) => ({
                        ...prev,
                        bar: { ...prev.bar, port: Number(event.target.value) || 9100 },
                      }))
                    }
                  />
                </label>
                <label className="field block">
                  <span className="field-title">Copias</span>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={5}
                    placeholder="Copias"
                    value={config.bar.copies}
                    onChange={(event) =>
                      setConfig((prev) => ({
                        ...prev,
                        bar: { ...prev.bar, copies: Number(event.target.value) || 1 },
                      }))
                    }
                  />
                </label>
              </div>
            </div>
            <button
              className="btn-secondary mt-4"
              onClick={() => void sendTest('BAR')}
              disabled={actionLoading === 'test-BAR'}
            >
              {actionLoading === 'test-BAR' ? 'Enviando...' : 'Enviar teste bar'}
            </button>
          </div>
        </div>

        <div className="mt-5 grid gap-3 md:grid-cols-3">
          <div className="field">
            <span className="field-title">Tentativas por job</span>
            <input
              className="input"
              type="number"
              min={1}
              max={10}
              value={config.retryLimit}
              onChange={(event) => setConfig((prev) => ({ ...prev, retryLimit: Number(event.target.value) || 3 }))}
            />
          </div>
          <div className="field">
            <span className="field-title">Timeout de processamento (min)</span>
            <input
              className="input"
              type="number"
              min={1}
              max={30}
              value={config.staleProcessingMinutes}
              onChange={(event) =>
                setConfig((prev) => ({
                  ...prev,
                  staleProcessingMinutes: Number(event.target.value) || 2,
                }))
              }
            />
          </div>
          <div className="field">
            <span className="field-title">Token interno (avancado)</span>
            <input className="input font-mono text-xs" value={config.agentToken} readOnly />
          </div>
        </div>
      </section>

      <section className="panel mt-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold">Conector no PC (sem projeto)</h2>
            <p className="mt-2 text-sm text-slate-500">
              O restaurante baixa apenas o conector leve. Nao precisa instalar o projeto inteiro no computador.
            </p>
          </div>
          <button
            className="btn-primary"
            onClick={() => void generatePairingCode()}
            disabled={actionLoading === 'pairing-code'}
          >
            {actionLoading === 'pairing-code' ? 'Gerando...' : 'Gerar codigo de pareamento'}
          </button>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div className="panel-soft p-4">
            <p className="text-sm text-slate-500">Codigo atual</p>
            <p className="mt-2 text-3xl font-black tracking-[0.15em]">{config.pairingCode || '------'}</p>
            <p className="mt-2 text-xs text-slate-500">Expira em: {pairingExpiresLabel}</p>
          </div>
          <div className="panel-soft p-4">
            <p className="text-sm text-slate-500">Arquivos do conector</p>
            <div className="mt-2 flex flex-wrap gap-2 text-sm">
              <a className="btn-secondary" href="/print-agent/agent.mjs" download>
                Baixar agent.mjs
              </a>
              <a className="btn-secondary" href="/print-agent/start-agent.cmd" download>
                Baixar start-agent.cmd
              </a>
              <a className="btn-secondary" href="/print-agent/config.example.json" download>
                Baixar config.example.json
              </a>
            </div>
          </div>
        </div>

        <div className="mt-4 grid gap-3">
          <p className="text-sm font-semibold">1. No PC do restaurante, baixe os 3 arquivos acima na mesma pasta.</p>
          <p className="text-sm font-semibold">2. Renomeie `config.example.json` para `config.json` e preencha:</p>
          <pre className="overflow-x-auto rounded-2xl bg-[#1a130f] p-4 text-xs text-[#f8d9c5]">
{`apiUrl: ${apiUrlPreview}
restaurantSlug: ${restaurantSlug || '<slug-do-restaurante>'}
pairingCode: ${config.pairingCode || '<gerar-no-painel>'}
token: ""`}
          </pre>
          <p className="text-sm font-semibold">3. Execute `start-agent.cmd` no Windows.</p>
          <p className="text-xs text-slate-500">
            Download direto dos arquivos: {downloadBaseUrl || '<url-do-frontend>'}/print-agent/
          </p>
        </div>
      </section>

      <section className="panel mt-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold">Fila de impressao</h2>
            <p className="text-sm text-slate-500">Acompanhe os jobs enviados para cozinha/bar em tempo real.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" onClick={() => void runQuickFix()} disabled={actionLoading === 'quick-fix'}>
              {actionLoading === 'quick-fix' ? 'Aplicando...' : 'Correcao rapida'}
            </button>
            <button
              className="btn-secondary"
              onClick={() => void recoverStaleJobs()}
              disabled={actionLoading === 'recover-stale'}
            >
              {actionLoading === 'recover-stale' ? 'Recuperando...' : 'Recuperar travados'}
            </button>
            <button className="btn-secondary" onClick={() => void loadPrintJobs()}>
              {loadingJobs ? 'Atualizando...' : 'Atualizar fila'}
            </button>
          </div>
        </div>

        {queueHealth ? (
          <p
            className={`mt-4 rounded-2xl border px-4 py-3 text-sm ${
              queueHealth.level === 'CRITICAL'
                ? 'border-rose-300 bg-rose-50 text-rose-700'
                : queueHealth.level === 'WARNING'
                ? 'border-amber-300 bg-amber-50 text-amber-700'
                : 'border-emerald-300 bg-emerald-50 text-emerald-700'
            }`}
          >
            Saude da fila: <strong>{queueHealthLabel}</strong>. {queueHealth.message}
          </p>
        ) : null}

        {diagnostics.length ? (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {diagnostics.map((diagnostic) => (
              <article
                key={diagnostic.id}
                className={`rounded-2xl border px-4 py-3 text-sm ${diagnosticColor(diagnostic.severity)}`}
              >
                <p className="font-semibold">{diagnostic.title}</p>
                <p className="mt-1">{diagnostic.detail}</p>
                {diagnostic.actions.length ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {diagnostic.actions.map((action) => (
                      <button
                        key={`${diagnostic.id}-${action}`}
                        className="btn-secondary"
                        onClick={() => void executeDiagnosticAction(action)}
                        disabled={Boolean(actionLoading)}
                      >
                        {action === 'recover-stale'
                          ? 'Recuperar travados'
                          : action === 'generate-pairing-code'
                          ? 'Gerar pareamento'
                          : action === 'rotate-token'
                          ? 'Girar token'
                          : action === 'send-test-ticket'
                          ? 'Testar impressoras'
                          : 'Verificar agente'}
                      </button>
                    ))}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        ) : null}

        <div className="mt-4 grid gap-3 md:grid-cols-3 xl:grid-cols-6">
          <div className="metric-tile">
            <p className="text-sm text-slate-500">Pendentes</p>
            <p className="mt-1 text-2xl font-black">{totalPending}</p>
          </div>
          <div className="metric-tile">
            <p className="text-sm text-slate-500">Processando</p>
            <p className="mt-1 text-2xl font-black">{totalProcessing}</p>
          </div>
          <div className="metric-tile">
            <p className="text-sm text-slate-500">Falhas</p>
            <p className="mt-1 text-2xl font-black">{totalFailed}</p>
          </div>
          <div className="metric-tile">
            <p className="text-sm text-slate-500">Impressos</p>
            <p className="mt-1 text-2xl font-black">{totalPrinted}</p>
          </div>
          <div className="metric-tile">
            <p className="text-sm text-slate-500">Pendentes cozinha/bar</p>
            <p className="mt-1 text-2xl font-black">
              {queueHealth?.pendingByTarget.KITCHEN ?? 0}/{queueHealth?.pendingByTarget.BAR ?? 0}
            </p>
          </div>
          <div className="metric-tile">
            <p className="text-sm text-slate-500">Fila mais antiga</p>
            <p className="mt-1 text-2xl font-black">{queueHealth?.oldestPendingMinutes ?? 0} min</p>
          </div>
          <div className="metric-tile">
            <p className="text-sm text-slate-500">Jobs listados/total</p>
            <p className="mt-1 text-2xl font-black">
              {jobs.length}/{jobsTotal}
            </p>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#f1dfd2]">
                <th className="px-3 py-2">Horario</th>
                <th className="px-3 py-2">Setor</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Tentativas</th>
                <th className="px-3 py-2">Erro</th>
                <th className="px-3 py-2">Acao</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id} className="border-b border-[#f7ebdf]">
                  <td className="px-3 py-2">
                    {new Date(job.createdAt).toLocaleString('pt-BR', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </td>
                  <td className="px-3 py-2">{job.target === 'KITCHEN' ? 'Cozinha' : 'Bar'}</td>
                  <td className="px-3 py-2">{statusLabel(job.status)}</td>
                  <td className="px-3 py-2">
                    {job.attempts}/{job.maxAttempts}
                  </td>
                  <td className="max-w-[280px] truncate px-3 py-2 text-rose-600">{job.lastError || '-'}</td>
                  <td className="px-3 py-2">
                    {job.status === 'FAILED' ? (
                      <button
                        className="btn-secondary"
                        onClick={() => void retryJob(job.id)}
                        disabled={actionLoading === `retry-${job.id}`}
                      >
                        Reenviar
                      </button>
                    ) : (
                      '-'
                    )}
                  </td>
                </tr>
              ))}
              {!jobs.length ? (
                <tr>
                  <td className="px-3 py-4 text-slate-500" colSpan={6}>
                    Nenhum job de impressao registrado.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
