import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

export function buildFrame(directory) {
  mkdirSync(directory, { recursive: true })
  execFileSync(
    join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    [
      '/nologo',
      '/target:exe',
      '/platform:x64',
      '/optimize+',
      '/out:' + join(directory, 'EmulatorFrame.exe'),
      join(import.meta.dirname, 'EmulatorFrame.cs'),
    ],
    { windowsHide: true },
  )
}

if (import.meta.main && process.platform === 'win32') buildFrame(join(import.meta.dirname, '..', 'tmp'))
