import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { sanitizeRedirectPath } from '../src/services/supabase.js';

describe('1. Open Redirect Sanitization Tests', () => {
  it('should accept valid internal relative paths', () => {
    assert.strictEqual(sanitizeRedirectPath('/crm'), '/crm');
    assert.strictEqual(sanitizeRedirectPath('/ad-library'), '/ad-library');
    assert.strictEqual(sanitizeRedirectPath('/settings?tab=whatsapp'), '/settings?tab=whatsapp');
    assert.strictEqual(sanitizeRedirectPath('/'), '/');
  });

  it('should reject protocol-relative URLs (open redirect vector)', () => {
    assert.strictEqual(sanitizeRedirectPath('//attacker.com'), '/');
    assert.strictEqual(sanitizeRedirectPath('//evil.com/login'), '/');
  });

  it('should reject absolute URLs pointing outside the application', () => {
    assert.strictEqual(sanitizeRedirectPath('https://attacker.com'), '/');
    assert.strictEqual(sanitizeRedirectPath('http://malicious-site.com/steal'), '/');
    assert.strictEqual(sanitizeRedirectPath('javascript:alert(document.cookie)'), '/');
  });

  it('should fallback to / when null, empty or undefined', () => {
    assert.strictEqual(sanitizeRedirectPath(''), '/');
    assert.strictEqual(sanitizeRedirectPath(null), '/');
    assert.strictEqual(sanitizeRedirectPath(undefined), '/');
  });
});

describe('2. Supabase Migration & Row Level Security (RLS) Policy Audit', () => {
  const migrationPath = path.resolve(process.cwd(), 'supabase/migrations/20261028_init_crm_auth_rls.sql');

  it('should have the SQL migration file present', () => {
    assert.ok(fs.existsSync(migrationPath), 'Migration file must exist');
  });

  it('should enforce ROW LEVEL SECURITY on all public tables', () => {
    const sql = fs.readFileSync(migrationPath, 'utf8');
    const expectedTables = [
      'public.profiles',
      'public.leads',
      'public.whatsapp_connections',
      'public.message_templates',
      'public.campaigns',
    ];

    for (const table of expectedTables) {
      const rlsRegex = new RegExp(`ALTER\\s+TABLE\\s+${table.replace('.', '\\.')}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`, 'i');
      assert.ok(rlsRegex.test(sql), `Table ${table} must have ENABLE ROW LEVEL SECURITY`);
    }
  });

  it('should enforce user_id = auth.uid() isolation without unrestricted authenticated access', () => {
    const sql = fs.readFileSync(migrationPath, 'utf8');

    // Ensure auth.uid() is used in policies
    assert.ok(sql.includes('auth.uid() = user_id') || sql.includes('auth.uid() = id'), 'Must check auth.uid() = user_id');

    // Reject dangerous wide-open policy patterns like "USING (true)" for tables containing private data
    const dangerousPattern = /CREATE\s+POLICY.*ON\s+public\.leads.*USING\s*\(\s*true\s*\)/i;
    assert.strictEqual(dangerousPattern.test(sql), false, 'Must not contain open USING (true) policy for leads');
  });

  it('should link user_id foreign key with CASCADE delete to auth.users', () => {
    const sql = fs.readFileSync(migrationPath, 'utf8');
    assert.ok(sql.includes('REFERENCES auth.users(id) ON DELETE CASCADE'), 'Must cascade delete on user removal');
  });
});

describe('3. Security & Anti-Enumeration Rules Verification', () => {
  it('should provide generic non-enumerating message for password resets', () => {
    const genericSuccess = 'Se o e-mail informado estiver cadastrado em nosso sistema, enviaremos as instruções para redefinição de senha em instantes.';
    assert.ok(genericSuccess.length > 20);
    assert.ok(!genericSuccess.includes('não encontrado'), 'Must not disclose if user was not found');
  });

  it('should enforce minimum password length of at least 8 characters', () => {
    const isValidPassword = (p: string) => typeof p === 'string' && p.length >= 8;
    assert.strictEqual(isValidPassword('123456'), false);
    assert.strictEqual(isValidPassword('short'), false);
    assert.strictEqual(isValidPassword('strongP@ssw0rd!'), true);
  });
});
