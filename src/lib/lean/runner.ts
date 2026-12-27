import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export interface LeanMessage {
  severity: 'error' | 'warning' | 'information';
  data: string;
}

export interface LeanOutput {
  exitCode: number;
  messages: LeanMessage[];
}

/** Runs one Lean file and returns what Lean said about it. */
export type LeanRunner = (source: string) => Promise<LeanOutput>;

const LEAN_VERSION = '4.37.1';
const IMAGE = `apodeix-lean:${LEAN_VERSION}`;
const TIMEOUT_MS = 60_000;

/** Lean can run code while checking a file, so by default it runs without network, files or privileges. */
export const dockerRunner: LeanRunner = (source) => {
  const name = `apodeix-${randomUUID()}`;
  const args = [
    'run', '--rm', '--interactive', '--init', '--name', name,
    '--network', 'none', '--read-only', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
    '--memory', '2g', '--pids-limit', '128', IMAGE,
  ];
  // Killing the docker command leaves its container running, so a timeout has to stop that by name.
  return run('docker', args, source, () => void spawn('docker', ['kill', name], { stdio: 'ignore' }).on('error', () => {}));
};

/** Runs the Lean installed on this computer, without a sandbox. Only for Lean code you trust. */
export const localRunner: LeanRunner = (source) => {
  const file = process.platform === 'win32' ? 'lean.exe' : 'lean';
  const installed = join(homedir(), '.elan', 'toolchains', `leanprover--lean4---v${LEAN_VERSION}`, 'bin', file);
  return run(existsSync(installed) ? installed : 'lean', ['--stdin', '--json'], source);
};

function run(command: string, args: string[], input: string, onTimeout?: () => void): Promise<LeanOutput> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      onTimeout?.();
      child.kill('SIGKILL');
    }, TIMEOUT_MS);
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
    child.stdin.on('error', () => {}); // The 'close' handler reports why the program stopped reading.
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(new Error(`Could not start ${command}: ${error.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) {
        return resolve({ exitCode: -1, messages: [{ severity: 'error', data: `Lean took longer than ${TIMEOUT_MS / 1000} seconds` }] });
      }
      const messages: LeanMessage[] = [];
      for (const line of stdout.split('\n').filter((part) => part.trim())) {
        try {
          const { severity, data } = JSON.parse(line) as LeanMessage;
          messages.push({ severity, data });
        } catch {
          return reject(new Error(`Lean gave unexpected output: ${line.slice(0, 300)}`));
        }
      }
      // Lean reports problems in the file as messages. Failing without any means that Lean itself did not run.
      if (code !== 0 && messages.length === 0) {
        return reject(new Error(`${command} failed (exit ${code}): ${stderr.trim().slice(0, 500)}`));
      }
      resolve({ exitCode: code ?? -1, messages });
    });
    child.stdin.end(input);
  });
}
