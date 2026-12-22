// Run with: node --env-file=.env scripts/check-storage-readiness.mjs [--write-test]
import { randomUUID } from 'node:crypto';
import { S3Client, ListObjectsV2Command, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const endpoint = process.env.STORAGE_S3_ENDPOINT?.trim();
const bucket = process.env.STORAGE_BUCKET?.trim();
const accessKeyId = process.env.STORAGE_S3_ACCESS_KEY_ID?.trim();
const secretAccessKey = process.env.STORAGE_S3_SECRET_ACCESS_KEY?.trim();
console.log(`S3 endpoint: ${endpoint ? 'configured' : 'missing'}`);
console.log(`S3 bucket: ${bucket ? 'configured' : 'missing'}`);
console.log(`S3 credentials: ${accessKeyId && secretAccessKey ? 'configured' : 'missing'}`);
if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) process.exit(1);
console.log(`S3 provider: ${new URL(endpoint).hostname.endsWith('.neon.tech') ? 'Neon Object Storage' : 'other S3-compatible provider'}`);

const client = new S3Client({
  endpoint,
  region: process.env.STORAGE_S3_REGION?.trim() || 'auto',
  credentials: { accessKeyId, secretAccessKey },
  forcePathStyle: true
});
try {
  await client.send(new ListObjectsV2Command({ Bucket: bucket, MaxKeys: 1 }));
  console.log('Bucket object listing: confirmed');
  if (process.argv.includes('--cors-test')) {
    const origin = 'https://khmermeet.angkorgate.ai';
    const url = await getSignedUrl(client, new PutObjectCommand({
      Bucket: bucket,
      Key: `vault/audio/readiness/${randomUUID()}.txt`,
      ContentType: 'text/plain'
    }), { expiresIn: 60 });
    const response = await fetch(url, {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'PUT',
        'Access-Control-Request-Headers': 'content-type'
      }
    });
    const allowedOrigin = response.headers.get('access-control-allow-origin');
    const allowedMethods = response.headers.get('access-control-allow-methods') || '';
    const allowedHeaders = response.headers.get('access-control-allow-headers') || '';
    const allowed = response.ok && (allowedOrigin === origin || allowedOrigin === '*')
      && allowedMethods.toUpperCase().includes('PUT') && allowedHeaders.toLowerCase().includes('content-type');
    console.log(`Browser PUT preflight: ${allowed ? 'confirmed' : `failed (HTTP ${response.status})`}`);
    if (!allowed) process.exitCode = 1;
  }
  if (process.argv.includes('--write-test')) {
    const key = `vault/audio/readiness/${randomUUID()}.txt`;
    const body = Buffer.from('khmermeet-storage-readiness');
    try {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: 'text/plain' }));
      const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      const received = Buffer.from(await result.Body.transformToByteArray());
      if (!received.equals(body)) throw new Error('Readback content mismatch');
      console.log('Bucket write and readback: confirmed');
    } finally {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
      console.log('Readiness object cleanup: completed');
    }
  }
} catch (error) {
  console.log(`Bucket object listing: failed (${error?.name || 'unknown error'})`);
  process.exitCode = 1;
} finally {
  client.destroy();
}
