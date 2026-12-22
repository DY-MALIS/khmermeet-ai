// Read-only check. Run with: node --env-file=.env scripts/check-storage-readiness.mjs
import { S3Client, ListObjectsV2Command } from '@aws-sdk/client-s3';

const endpoint = process.env.STORAGE_S3_ENDPOINT?.trim();
const bucket = process.env.STORAGE_BUCKET?.trim();
const accessKeyId = process.env.STORAGE_S3_ACCESS_KEY_ID?.trim();
const secretAccessKey = process.env.STORAGE_S3_SECRET_ACCESS_KEY?.trim();
console.log(`S3 endpoint: ${endpoint ? 'configured' : 'missing'}`);
console.log(`S3 bucket: ${bucket ? 'configured' : 'missing'}`);
console.log(`S3 credentials: ${accessKeyId && secretAccessKey ? 'configured' : 'missing'}`);
if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) process.exit(1);
if (new URL(endpoint).hostname.endsWith('.neon.tech')) {
  console.log('Provider mismatch: this endpoint is Neon Object Storage, not the intended Daun Penh Cloud S3 Vault.');
  process.exit(1);
}

const client = new S3Client({
  endpoint,
  region: process.env.STORAGE_S3_REGION?.trim() || 'auto',
  credentials: { accessKeyId, secretAccessKey },
  forcePathStyle: true
});
try {
  await client.send(new ListObjectsV2Command({ Bucket: bucket, MaxKeys: 1 }));
  console.log('Bucket object listing: confirmed');
} catch (error) {
  console.log(`Bucket object listing: failed (${error?.name || 'unknown error'})`);
  process.exitCode = 1;
} finally {
  client.destroy();
}
