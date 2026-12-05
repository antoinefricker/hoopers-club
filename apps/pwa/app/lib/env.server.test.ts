// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { parseEnv } from './env.server';

const valid = {
  DATABASE_URL: 'postgres://hoopers:hoopers@localhost:5434/hoopers_club',
  APP_URL: 'http://localhost:5173',
  SESSION_SECRET: 'a-secret-that-is-at-least-32-characters-long',
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1026',
  S3_REGION: 'us-east-1',
  S3_ACCESS_KEY_ID: 'access-key',
  S3_SECRET_ACCESS_KEY: 'secret-key',
  S3_PUBLIC_BUCKET: 'hoopers-public',
  S3_PRIVATE_BUCKET: 'hoopers-private',
  S3_PUBLIC_BASE_URL: 'http://localhost:9004/hoopers-public',
};

describe('parseEnv', () => {
  it('accepts a complete environment and converts the SMTP port to a number', () => {
    expect(parseEnv(valid)).toMatchObject({ ...valid, SMTP_PORT: 1026 });
  });

  it('leaves the object storage endpoint out and path-style addressing off by default', () => {
    const env = parseEnv(valid);

    expect(env.S3_ENDPOINT).toBeUndefined();
    expect(env.S3_FORCE_PATH_STYLE).toBe(false);
  });

  it('reads the endpoint and the path-style flag of the object storage', () => {
    const env = parseEnv({
      ...valid,
      S3_ENDPOINT: 'http://localhost:9004',
      S3_FORCE_PATH_STYLE: 'true',
    });

    expect(env.S3_ENDPOINT).toBe('http://localhost:9004');
    expect(env.S3_FORCE_PATH_STYLE).toBe(true);
    expect(parseEnv({ ...valid, S3_FORCE_PATH_STYLE: 'false' }).S3_FORCE_PATH_STYLE).toBe(false);
  });

  it('defaults the mail sender and leaves Google sign-in off', () => {
    const env = parseEnv(valid);

    expect(env.MAIL_FROM).toBe('no-reply@hoopers-club.local');
    expect(env.GOOGLE_CLIENT_ID).toBeUndefined();
    expect(env.GOOGLE_CLIENT_SECRET).toBeUndefined();
  });

  it('treats empty optional values as not set', () => {
    const env = parseEnv({
      ...valid,
      MAIL_FROM: '',
      GOOGLE_CLIENT_ID: '',
      GOOGLE_CLIENT_SECRET: '',
    });

    expect(env.MAIL_FROM).toBe('no-reply@hoopers-club.local');
    expect(env.GOOGLE_CLIENT_ID).toBeUndefined();
  });

  it('accepts a complete Google client', () => {
    const env = parseEnv({ ...valid, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' });

    expect(env.GOOGLE_CLIENT_ID).toBe('id');
    expect(env.GOOGLE_CLIENT_SECRET).toBe('secret');
  });

  it.each([
    ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
    ['GOOGLE_CLIENT_SECRET', 'GOOGLE_CLIENT_ID'],
    ['SMTP_USER', 'SMTP_PASSWORD'],
    ['SMTP_PASSWORD', 'SMTP_USER'],
  ])('rejects %s without %s, naming the missing one', (given, missing) => {
    expect(() => parseEnv({ ...valid, [given]: 'value' })).toThrow(missing);
  });

  it('names every missing variable', () => {
    expect(() => parseEnv({})).toThrow(
      'DATABASE_URL, APP_URL, SESSION_SECRET, SMTP_HOST, SMTP_PORT, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_PUBLIC_BUCKET, S3_PRIVATE_BUCKET, S3_PUBLIC_BASE_URL',
    );
  });

  it('never echoes the object storage keys when something else is wrong', () => {
    const attempt = () => parseEnv({ ...valid, APP_URL: 'not-a-url' });

    expect(attempt).not.toThrow('secret-key');
    expect(attempt).not.toThrow('access-key');
  });

  it.each([
    ['DATABASE_URL', 'mysql://localhost/db'],
    ['APP_URL', 'not-a-url'],
    ['SESSION_SECRET', 'too-short'],
    ['SMTP_PORT', 'not-a-number'],
    ['MAIL_FROM', 'not-an-address'],
    ['S3_ENDPOINT', 'not-a-url'],
    ['S3_PUBLIC_BASE_URL', 'not-a-url'],
    ['S3_FORCE_PATH_STYLE', 'maybe'],
  ])('rejects an invalid %s without echoing its value', (name, value) => {
    const attempt = () => parseEnv({ ...valid, [name]: value });

    expect(attempt).toThrow(name);
    expect(attempt).not.toThrow(value);
  });
});

describe('env module', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('fails when it is loaded without a required variable', async () => {
    vi.stubEnv('DATABASE_URL', '');
    vi.resetModules();

    await expect(import('./env.server')).rejects.toThrow('DATABASE_URL');
  });
});
