import { describe, it, afterEach } from 'vitest'
import assert from 'assert'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn, type ChildProcess } from 'node:child_process'
import { generate, getContext } from './index.js'
import { generate as generateIndex } from './templates/index.tpl.js'
import { generate as generatePackageJson } from './templates/package.json.tpl.js'
import type { AppGeneratorContext } from './commons.js'

const PORT = 30301

async function waitForServer(port: number, retries = 20, interval = 500): Promise<Response> {
  for (let i = 0; i < retries; i++) {
    try {
      return await fetch(`http://localhost:${port}`)
    } catch {
      await new Promise((resolve) => setTimeout(resolve, interval))
    }
  }
  throw new Error(`Server did not start on port ${port}`)
}

function killProcess(proc: ChildProcess) {
  if (!proc.killed) {
    proc.kill()
  }
}

describe('create-feathers', () => {
  let tmpDir: string
  let serverProcess: ChildProcess | undefined

  afterEach(async () => {
    if (serverProcess) {
      killProcess(serverProcess)
      serverProcess = undefined
    }
    if (tmpDir) {
      await rm(tmpDir, { recursive: true, force: true })
    }
  })

  it('generates a Node app that starts without errors', async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'feathers-test-'))

    const ctx = getContext({
      cwd: tmpDir,
      name: 'test-app',
      description: 'A test app',
      platform: 'node' as const,
      packager: 'npm' as const,
      sse: true
    })

    await generate(ctx)

    // Start the server as a child process
    const isWindows = process.platform === 'win32'
    serverProcess = spawn(isWindows ? 'npm.cmd' : 'npm', ['start'], {
      cwd: tmpDir,
      env: { ...process.env, PORT: String(PORT) },
      stdio: 'pipe'
    })

    // Collect stderr for error reporting
    let stderr = ''
    serverProcess.stderr?.on('data', (data) => {
      stderr += data.toString()
    })

    // Fail if the process exits before we can connect
    const exitPromise = new Promise<never>((_, reject) => {
      serverProcess!.on('exit', (code) => {
        reject(new Error(`Server exited with code ${code} before responding.\nstderr: ${stderr}`))
      })
    })

    // Wait for the server to be ready
    await Promise.race([waitForServer(PORT), exitPromise])

    // Make an authenticated request to the messages service
    const response = await fetch(`http://localhost:${PORT}/messages`, {
      headers: { 'x-api-key': 'supersecret' }
    })

    assert.ok(response.ok, `Server responded with status ${response.status}`)
  }, 120000)

  for (const platform of ['node', 'deno', 'bun'] as const) {
    it(`calls app.setup in the ${platform} server entry point`, async () => {
      tmpDir = await mkdtemp(join(tmpdir(), 'feathers-test-'))

      await generateIndex(getContext({ cwd: tmpDir, platform }) as unknown as AppGeneratorContext)

      const index = await readFile(join(tmpDir, 'src', 'index.ts'), 'utf-8')

      assert.ok(index.includes('await app.setup(server)'), `${platform} entry point calls app.setup`)
    })
  }

  it('allows the Deno app to read the PORT environment variable', async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'feathers-test-'))

    await generatePackageJson(
      getContext({
        cwd: tmpDir,
        name: 'test-app',
        platform: 'deno',
        pkg: {}
      }) as unknown as AppGeneratorContext
    )

    const { scripts } = JSON.parse(await readFile(join(tmpDir, 'package.json'), 'utf-8'))

    assert.ok(scripts.start.includes('--allow-env'))
  })
})
