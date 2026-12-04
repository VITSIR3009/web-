import assert from 'node:assert/strict';
import test from 'node:test';
import { getAuthorizedUser } from '../lib/identity.mjs';

const claims = { sub: 'google-subject', email: 'User@gmail.com', email_verified: true };
const allowed = new Set(['user@gmail.com']);

test('only explicitly allowed, verified personal Gmail users get an identity', () => {
  assert.deepEqual(getAuthorizedUser(claims, allowed), {
    id: 'google-subject', email: 'user@gmail.com', name: 'user',
  });
  assert.equal(getAuthorizedUser({ ...claims, email_verified: false }, allowed), null);
  assert.equal(getAuthorizedUser({ ...claims, sub: undefined }, allowed), null);
  assert.equal(getAuthorizedUser({ ...claims, email: 'other@gmail.com' }, allowed), null);
  assert.equal(getAuthorizedUser({ ...claims, email: 'user@example.com' }, new Set(['user@example.com'])), null);
});

test('rejects a Workspace identity even when the supplied Gmail address is allowed', () => {
  assert.equal(getAuthorizedUser({ ...claims, hd: 'company.example' }, allowed), null);
});
