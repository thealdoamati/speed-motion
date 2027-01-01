import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import fs from 'node:fs/promises';
import path from 'node:path';

export interface S3Config {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

export function getS3Config(): S3Config {
  return {
    endpoint: process.env.S3_ENDPOINT || 'http://localhost:9000',
    region: process.env.S3_REGION || 'us-east-1',
    bucket: process.env.S3_BUCKET || 'motion-assets',
    accessKeyId: process.env.S3_ACCESS_KEY || 'minioadmin',
    secretAccessKey: process.env.S3_SECRET_KEY || 'minioadmin',
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== 'false',
  };
}

const LOCAL_STORE_DIR = path.resolve(process.cwd(), '.local-s3-cache');

export class AssetStorage {
  private client: S3Client;
  private config: S3Config;
  private bucketReady = false;

  constructor(config = getS3Config()) {
    this.config = config;
    this.client = new S3Client({
      endpoint: config.endpoint,
      region: config.region,
      forcePathStyle: config.forcePathStyle,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }

  get bucket(): string {
    return this.config.bucket;
  }

  private async ensureBucket(): Promise<void> {
    if (this.bucketReady) return;
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.config.bucket }));
      this.bucketReady = true;
    } catch {
      await this.client.send(new CreateBucketCommand({ Bucket: this.config.bucket }));
      this.bucketReady = true;
    }
  }

  async putObject(
    key: string,
    body: Buffer,
    contentType: string,
  ): Promise<{ storage: 's3' | 'local'; url: string }> {
    try {
      await this.ensureBucket();
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.config.bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
        }),
      );
      return {
        storage: 's3',
        url: `/api/assets/file/${encodeURIComponent(key)}`,
      };
    } catch {
      // Fallback local cache when MinIO isn't running
      await fs.mkdir(LOCAL_STORE_DIR, { recursive: true });
      const safeName = key.replace(/[^a-zA-Z0-9._-]/g, '_');
      await fs.writeFile(path.join(LOCAL_STORE_DIR, safeName), body);
      await fs.writeFile(
        path.join(LOCAL_STORE_DIR, `${safeName}.meta.json`),
        JSON.stringify({ contentType }),
      );
      return {
        storage: 'local',
        url: `/api/assets/file/${encodeURIComponent(key)}`,
      };
    }
  }

  async getObject(key: string): Promise<{ body: Buffer; contentType: string } | null> {
    try {
      const out = await this.client.send(
        new GetObjectCommand({ Bucket: this.config.bucket, Key: key }),
      );
      if (out.Body) {
        const bytes = await out.Body.transformToByteArray();
        return {
          body: Buffer.from(bytes),
          contentType: out.ContentType || 'application/octet-stream',
        };
      }
    } catch {
      // check local fallback
    }
    try {
      const safeName = key.replace(/[^a-zA-Z0-9._-]/g, '_');
      const body = await fs.readFile(path.join(LOCAL_STORE_DIR, safeName));
      let contentType = 'application/octet-stream';
      try {
        const metaRaw = await fs.readFile(
          path.join(LOCAL_STORE_DIR, `${safeName}.meta.json`),
          'utf8',
        );
        contentType = JSON.parse(metaRaw).contentType || contentType;
      } catch {
        // ignore missing meta
      }
      return { body, contentType };
    } catch {
      return null;
    }
  }
}
