import {
  S3Client, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createJobs } from './jobs.mjs';

const euRegions = new Set(['eu-central-1', 'eu-north-1', 'eu-south-1', 'eu-south-2', 'eu-west-1', 'eu-west-3']);
const sizeOrMissing = (error) => ['NoSuchKey', 'NotFound'].includes(error.name) || error.$metadata?.httpStatusCode === 404;
let jobs;

export function createStorage(client, bucket) {
  function signedUpload(key, size) {
    return getSignedUrl(client, new PutObjectCommand({
      Bucket: bucket, Key: key, ContentLength: size, IfNoneMatch: '*',
    }), { expiresIn: 600, signableHeaders: new Set(['content-length', 'if-none-match']) });
  }

  return {
    uploadUrl: signedUpload,
    downloadUrl(key) {
      return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: 900 });
    },
    async hasAudio(key, size) {
      try {
        const response = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        return response.ContentLength === size;
      } catch (error) {
        if (sizeOrMissing(error)) return false;
        throw error;
      }
    },
    async read(key) {
      try {
        const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        return { data: JSON.parse(await response.Body.transformToString()), etag: response.ETag };
      } catch (error) {
        if (sizeOrMissing(error)) return null;
        throw error;
      }
    },
    async write(key, data, { ifMatch, create } = {}) {
      try {
        await client.send(new PutObjectCommand({
          Bucket: bucket, Key: key, Body: JSON.stringify(data), ContentType: 'application/json',
          IfMatch: ifMatch, IfNoneMatch: create ? '*' : undefined,
        }));
        return true;
      } catch (error) {
        if ([409, 412].includes(error.$metadata?.httpStatusCode)) return false;
        throw error;
      }
    },
    async discardAudio(key) {
      // Keep an empty object until the signed upload has expired to block replay.
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: '' }));
    },
    async remove(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
    async *list(prefix) {
      let continuation;
      do {
        const page = await client.send(new ListObjectsV2Command({
          Bucket: bucket, Prefix: prefix, ContinuationToken: continuation,
        }));
        for (const item of page.Contents ?? []) yield item.Key;
        continuation = page.NextContinuationToken;
      } while (continuation);
    },
  };
}

export function getJobs() {
  if (jobs) return jobs;
  const { VERBALE_S3_BUCKET, VERBALE_S3_REGION, VERBALE_S3_ACCESS_KEY_ID, VERBALE_S3_SECRET_ACCESS_KEY } = process.env;
  const dailyLimit = Number(process.env.VERBALE_DAILY_LIMIT ?? '5');
  if (!VERBALE_S3_BUCKET || !euRegions.has(VERBALE_S3_REGION) || !VERBALE_S3_ACCESS_KEY_ID ||
      !VERBALE_S3_SECRET_ACCESS_KEY || !Number.isInteger(dailyLimit) || dailyLimit < 1 || dailyLimit > 100) return null;
  const client = new S3Client({
    region: VERBALE_S3_REGION, requestChecksumCalculation: 'WHEN_REQUIRED',
    credentials: { accessKeyId: VERBALE_S3_ACCESS_KEY_ID, secretAccessKey: VERBALE_S3_SECRET_ACCESS_KEY },
  });
  jobs = createJobs(createStorage(client, VERBALE_S3_BUCKET), { dailyLimit });
  return jobs;
}
