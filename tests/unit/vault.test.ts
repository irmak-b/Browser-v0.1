import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { CredentialVault } from '../../src/main/browser/vault';
import { generateStrongPassword } from '../../src/main/security/vault';

test('password generator follows selected groups and rejects an empty selection', () => {
  const password = generateStrongPassword({
    length: 24,
    uppercase: true,
    lowercase: false,
    numbers: true,
    symbols: true,
  });
  assert.equal(password.length, 24);
  assert.match(password, /[A-Z]/);
  assert.match(password, /[2-9]/);
  assert.doesNotMatch(password, /[a-z]/);
  assert.ok([...password].some(character => '!@#$%&*+-='.includes(character)));
  assert.throws(() => generateStrongPassword({
    length: 16,
    uppercase: false,
    lowercase: false,
    numbers: false,
    symbols: false,
  }), /INVALID_PASSWORD_OPTIONS/);
});

test('vault stores encrypted bytes, never lists secrets, and scopes lookup and deletion', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'browser-core-test-vault-'));
  const key = randomBytes(32);
  const cipher = {
    available: () => true,
    async encrypt(text: string) {
      const iv = randomBytes(12);
      const enc = createCipheriv('aes-256-gcm', key, iv);
      const payload = Buffer.concat([enc.update(text, 'utf8'), enc.final()]);
      return Buffer.concat([iv, enc.getAuthTag(), payload]);
    },
    async decrypt(bytes: Buffer) {
      const dec = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
      dec.setAuthTag(bytes.subarray(12, 28));
      return Buffer.concat([dec.update(bytes.subarray(28)), dec.final()]).toString('utf8');
    },
  };
  const path = join(directory, 'test-a.sealed');
  try {
    const vault = new CredentialVault(directory, cipher);
    const secret = 'yalnızca-yapay-test-parolası';
    const sealed = await vault.seal(secret);
    await vault.save('test-a', 'https://credential.test', 'test-user', sealed);
    const reopened = new CredentialVault(directory, cipher);
    const { records: [record] } = await reopened.list('test-a');
    assert.deepEqual(Object.keys(record!).sort(), ['id', 'origin', 'username']);
    assert.equal((await readFile(path)).includes(Buffer.from(secret)), false);
    assert.equal(await reopened.secret('test-a', record!.id), secret);
    assert.equal(await reopened.isSame('test-a', record!.origin, record!.username, await reopened.seal(secret)), true);
    await assert.rejects(reopened.secret('test-b', record!.id), { code: 'INVALID_INPUT' });
    assert.deepEqual((await reopened.remove('test-a', record!.id)).records, []);
  } finally {
    await rm(path, { force: true });
    await rmdir(directory);
  }
});
