import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { authMessage } from '../src/context/AuthContext.js';

describe('Authentication error diagnosis', () => {
  it('identifies an invalid project API key independently of a user password', () => {
    const message = authMessage({ status: 401, message: 'Invalid API key' });
    assert.match(message, /chave pública inválida/);
    assert.doesNotMatch(message, /senha incorreta/);
    assert.equal(authMessage({ status: 401, code: 'invalid_api_key' }, true), message);
  });
  it('keeps incorrect account credentials generic', () => {
    assert.match(authMessage({ status: 400, code: 'invalid_credentials' }), /E-mail ou senha incorretos/);
  });
  it('distinguishes connection failures and rate limiting', () => {
    assert.match(authMessage({ message: 'Failed to fetch' }), /conectar/);
    assert.match(authMessage({ status: 503 }), /conectar/);
    assert.match(authMessage({ status: 429 }), /Muitas tentativas/);
  });
  it('gives email confirmation instructions only for the explicit provider code', () => {
    assert.match(authMessage({ status: 400, code: 'email_not_confirmed' }), /Confirme seu e-mail/);
  });
});
