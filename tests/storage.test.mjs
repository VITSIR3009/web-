import assert from 'node:assert/strict';
import test from 'node:test';
import { S3Client } from '@aws-sdk/client-s3';
import { createStorage } from '../lib/storage.mjs';

test('S3 signs a short-lived, size-bound, creation-only private upload', async () => {
  const client = new S3Client({
    region: 'eu-central-1',
    credentials: { accessKeyId: 'test-key', secretAccessKey: 'test-secret' },
    requestChecksumCalculation: 'WHEN_REQUIRED',
  });
  const storage = createStorage(client, 'verbale-test');
  const url = new URL(await storage.uploadUrl('audio/example', 1024));
  assert.equal(url.hostname, 'verbale-test.s3.eu-central-1.amazonaws.com');
  assert.equal(url.searchParams.get('X-Amz-Expires'), '600');
  const headers = url.searchParams.get('X-Amz-SignedHeaders').split(';');
  assert.ok(headers.includes('content-length'));
  assert.ok(headers.includes('if-none-match'));
});
