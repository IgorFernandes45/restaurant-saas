import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CONFIG_PATH = path.join(__dirname, 'config.json');

function loadConfigFromFile() {
  if (!fs.existsSync(CONFIG_PATH)) return {};
  try {
    const raw = fs.readFileSync(CONFIG_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveConfig(config) {
  try {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), 'utf-8');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[print-agent] falha ao salvar config: ${message}`);
  }
}

function resolveRuntimeConfig() {
  const fileConfig = loadConfigFromFile();
  return {
    fileConfig,
    apiUrl: (process.env.PRINT_AGENT_API_URL || fileConfig.apiUrl || 'http://localhost:4000/api').replace(/\/+$/, ''),
    restaurantSlug: process.env.PRINT_AGENT_RESTAURANT_SLUG || fileConfig.restaurantSlug || '',
    token: process.env.PRINT_AGENT_TOKEN || fileConfig.token || '',
    pairingCode: process.env.PRINT_AGENT_PAIRING_CODE || fileConfig.pairingCode || '',
    agentName: process.env.PRINT_AGENT_NAME || fileConfig.agentName || `PrintAgent-${process.pid}`,
    pollIntervalMs: Number(process.env.PRINT_AGENT_POLL_INTERVAL_MS || fileConfig.pollIntervalMs || 2500),
    claimLimit: Number(process.env.PRINT_AGENT_CLAIM_LIMIT || fileConfig.claimLimit || 8),
  };
}

let runtime = resolveRuntimeConfig();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pairAgentIfNeeded() {
  if (runtime.token) return;
  if (!runtime.restaurantSlug) {
    console.error('[print-agent] Defina restaurantSlug no config.json.');
    process.exit(1);
  }
  if (!runtime.pairingCode) {
    console.error('[print-agent] Defina token ou pairingCode no config.json.');
    process.exit(1);
  }

  const response = await fetch(`${runtime.apiUrl}/public/printing/pair`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      restaurantSlug: runtime.restaurantSlug,
      pairingCode: runtime.pairingCode,
      agentName: runtime.agentName,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`Falha no pareamento (${response.status}): ${JSON.stringify(payload)}`);
  }

  runtime = {
    ...runtime,
    token: payload?.token || runtime.token,
    pollIntervalMs: Number(payload?.pollIntervalMs || runtime.pollIntervalMs || 2500),
    claimLimit: Number(payload?.claimLimit || runtime.claimLimit || 8),
    pairingCode: '',
  };

  saveConfig({
    ...runtime.fileConfig,
    apiUrl: runtime.apiUrl,
    restaurantSlug: runtime.restaurantSlug,
    token: runtime.token,
    pairingCode: '',
    agentName: runtime.agentName,
    pollIntervalMs: runtime.pollIntervalMs,
    claimLimit: runtime.claimLimit,
  });

  console.log('[print-agent] pareamento concluido com sucesso.');
}

async function claimJobs() {
  const response = await fetch(`${runtime.apiUrl}/public/printing/claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      restaurantSlug: runtime.restaurantSlug,
      token: runtime.token,
      agentName: runtime.agentName,
      limit: runtime.claimLimit,
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Falha ao buscar jobs (${response.status}): ${detail}`);
  }

  return response.json();
}

async function reportResult(jobId, status, errorMessage) {
  const response = await fetch(`${runtime.apiUrl}/public/printing/jobs/${jobId}/result`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      restaurantSlug: runtime.restaurantSlug,
      token: runtime.token,
      status,
      errorMessage,
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Falha ao reportar resultado (${response.status}): ${detail}`);
  }

  return response.json();
}

function toPrintableBuffer(lines) {
  const safeLines = Array.isArray(lines) ? lines : [];
  const text = safeLines
    .map((line) => String(line ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
    .join('\n');
  const init = Buffer.from([0x1b, 0x40]);
  const feed = Buffer.from('\n\n\n', 'utf8');
  const cut = Buffer.from([0x1d, 0x56, 0x00]);
  return Buffer.concat([init, Buffer.from(text, 'utf8'), feed, cut]);
}

function printToNetwork(host, port, payloadBuffer) {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    const timeoutMs = 8000;

    socket.setTimeout(timeoutMs);
    socket.on('timeout', () => {
      socket.destroy();
      reject(new Error(`Timeout na impressora ${host}:${port}`));
    });

    socket.on('error', (error) => {
      socket.destroy();
      reject(error);
    });

    socket.connect(port, host, () => {
      socket.write(payloadBuffer, (err) => {
        if (err) {
          socket.destroy();
          reject(err);
          return;
        }
        socket.end();
      });
    });

    socket.on('close', () => {
      resolve();
    });
  });
}

async function executeJob(job) {
  if (!job?.printer?.host || !job?.printer?.port) {
    throw new Error('Job sem configuracao de impressora (host/port).');
  }

  const lines = job?.payload?.textLines || ['Ticket sem conteudo'];
  const copies = Number(job?.printer?.copies || 1);
  const buffer = toPrintableBuffer(lines);

  for (let copy = 0; copy < copies; copy += 1) {
    await printToNetwork(String(job.printer.host), Number(job.printer.port), buffer);
  }
}

async function run() {
  await pairAgentIfNeeded();

  console.log('[print-agent] Iniciado');
  console.log(`[print-agent] API: ${runtime.apiUrl}`);
  console.log(`[print-agent] Restaurante: ${runtime.restaurantSlug}`);
  console.log(`[print-agent] Agente: ${runtime.agentName}`);

  while (true) {
    try {
      const claimed = await claimJobs();
      const jobs = Array.isArray(claimed?.jobs) ? claimed.jobs : [];

      if (!jobs.length) {
        await sleep(runtime.pollIntervalMs);
        continue;
      }

      for (const job of jobs) {
        try {
          await executeJob(job);
          await reportResult(job.id, 'PRINTED');
          console.log(`[print-agent] impresso job=${job.id} target=${job.target}`);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          await reportResult(job.id, 'FAILED', message);
          console.error(`[print-agent] falha job=${job.id}: ${message}`);
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[print-agent] erro no ciclo: ${message}`);
      await sleep(runtime.pollIntervalMs);
    }
  }
}

run().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[print-agent] fatal: ${message}`);
  process.exit(1);
});

