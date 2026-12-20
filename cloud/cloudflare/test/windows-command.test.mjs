import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { windowsCommand } from '../ui/src/windows/command.js';

const source = file => readFileSync(new URL('../ui/src/windows/' + file, import.meta.url));
const bootstrap = source('bootstrap.ps1').toString();
const digest = createHash('sha256').update(source('unitakip-ubys.py')).digest('hex');
const panel = 'https://monitor.example.org';
const asset = '/assets/unitakip-ubys-9wS_8x-Q.py';

test('the Windows copy button builds a single PowerShell command pinned to this release', () => {
  const command = windowsCommand(bootstrap, panel, asset, digest);
  for (const value of [panel, asset, digest]) assert.ok(command.includes(value));
  assert.doesNotMatch(command, /[\r\n]|__[A-Z]+__|Invoke-Expression|ExecutionPolicy|\b(?:iex|bypass)\b|&&/i);
  assert.match(command, /Get-FileHash .*SHA256.*-ne \$sha.*throw .*Find-UniTakipPython.*\$winget install .*--scope user.*--setup \$panel.*finally .*Remove-Item/);
  assert.equal(windowsCommand(bootstrap.replaceAll('\n', '\r\n'), panel, asset, digest), command);
});

test('the Windows command accepts only an HTTPS origin and an expected helper asset', () => {
  for (const bad of ['http://panel.test', 'https://example.org; echo', "https://example.org' ", 'https://other.test/path', 'https://a.test\n']) {
    assert.equal(windowsCommand(bootstrap, bad, asset, digest), '');
  }
  for (const bad of ['https://other.test/run.py', '//evil.test/script.py', '/assets/a.ps1', asset + '?token=a']) {
    assert.equal(windowsCommand(bootstrap, panel, bad, digest), '');
  }
  assert.equal(windowsCommand(bootstrap, panel, asset, 'not-a-digest'), '');
});

test('WinGet bootstrap tries registration first, limits installation to the current user and checks availability', () => {
  const command = windowsCommand(bootstrap, panel, asset, digest);
  assert.match(command, /Add-AppxPackage -RegisterByFamilyName -MainPackage Microsoft\.DesktopAppInstaller_8wekyb3d8bbwe .*Install-Module -Name Microsoft\.WinGet\.Client -Repository PSGallery -Scope CurrentUser .*Repair-WinGetPackageManager -Latest .*Wait-UniTakipWinGet/);
  assert.match(command, /if \(!\$python\) \{ \$winget = Find-UniTakipWinGet; if \(!\$winget\) \{ \$winget = Install-UniTakipWinGet \}/);
  assert.doesNotMatch(command, /-AllUsers|-Scope AllUsers|Set-PSRepository|-Verb RunAs|--ignore-security-hash/i);
});
