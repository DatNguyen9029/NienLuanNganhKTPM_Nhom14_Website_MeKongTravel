import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadEnv } from 'vite'

const frontendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const expectedApiBaseUrl = 'http://localhost:3001/api'
const frontendOrigin = 'http://127.0.0.1:5173'
const modeEnvironment = loadEnv('t50', frontendRoot, '')
const apiBaseUrl = process.env.VITE_API_BASE_URL || modeEnvironment.VITE_API_BASE_URL

if (apiBaseUrl !== expectedApiBaseUrl) {
  console.error(`T50 frontend startup refused: VITE_API_BASE_URL must be exactly ${expectedApiBaseUrl}`)
  process.exit(1)
}

const controller = new AbortController()
const timeout = setTimeout(() => controller.abort(), 5000)

try {
  const response = await fetch(`${apiBaseUrl}/health`, {
    headers: { Origin: frontendOrigin },
    signal: controller.signal,
  })
  const body = await response.json()
  const allowedOrigin = response.headers.get('access-control-allow-origin')
  const corsAccepted = allowedOrigin === '*' || allowedOrigin === frontendOrigin
  if (!response.ok || body?.success !== true || body?.data?.status !== 'ok' || !corsAccepted) {
    throw new Error('Backend health or CORS response is not valid for T50')
  }
} catch (error) {
  console.error(`T50 frontend startup refused: ${error.message}`)
  process.exit(1)
} finally {
  clearTimeout(timeout)
}

console.log(`T50 frontend preflight passed: ${apiBaseUrl}`)
if (process.argv.includes('--check-only')) process.exit(0)

const viteCli = path.join(frontendRoot, 'node_modules', 'vite', 'bin', 'vite.js')
const child = spawn(
  process.execPath,
  [viteCli, '--mode', 't50', '--host', '127.0.0.1', '--port', '5173', '--strictPort'],
  { cwd: frontendRoot, stdio: 'inherit', env: process.env },
)

const stopChild = (signal) => {
  if (!child.killed) child.kill(signal)
}
process.once('SIGINT', () => stopChild('SIGINT'))
process.once('SIGTERM', () => stopChild('SIGTERM'))
child.once('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal)
  else process.exit(code ?? 1)
})
