import crypto from "node:crypto";
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export type BucketCategory = "attachments" | "firewall" | "reports" | "branding";

export interface StoredObjectResult {
  bucket: string;
  objectKey: string;
  sizeBytes: number;
  sha256Checksum: string;
}

export interface StorageService {
  putObject(params: {
    category: BucketCategory;
    objectKey: string;
    body: Buffer;
    contentType: string;
  }): Promise<StoredObjectResult>;
  getObjectBuffer(category: BucketCategory, objectKey: string): Promise<Buffer>;
  getPresignedUrl(category: BucketCategory, objectKey: string, expiresInSec?: number): Promise<string>;
  deleteObject(category: BucketCategory, objectKey: string): Promise<void>;
  ensureBuckets(): Promise<void>;
}

const BUCKET_ENV_MAP: Record<BucketCategory, () => string> = {
  attachments: () => process.env.MINIO_BUCKET_ATTACHMENTS || "ims-attachments",
  firewall: () => process.env.MINIO_BUCKET_FIREWALL || "ims-firewall-configs",
  reports: () => process.env.MINIO_BUCKET_REPORTS || "ims-reports",
  branding: () => process.env.MINIO_BUCKET_BRANDING || "ims-branding",
};

function createS3Client(): S3Client {
  return new S3Client({
    endpoint: process.env.MINIO_ENDPOINT || "http://localhost:9000",
    region: process.env.MINIO_REGION || "us-east-1",
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.MINIO_ACCESS_KEY || "ims_minio_admin",
      secretAccessKey: process.env.MINIO_SECRET_KEY || "ims_minio_change_me",
    },
  });
}

class MinioStorageService implements StorageService {
  private client: S3Client | null = null;
  private verifiedBuckets = new Set<string>();

  private getClient(): S3Client {
    if (!this.client) {
      this.client = createS3Client();
    }
    return this.client;
  }

  private resolveBucket(category: BucketCategory): string {
    return BUCKET_ENV_MAP[category]();
  }

  private async ensureSingleBucket(bucket: string): Promise<void> {
    if (this.verifiedBuckets.has(bucket)) return;
    const client = this.getClient();
    try {
      await client.send(new HeadBucketCommand({ Bucket: bucket }));
    } catch {
      await client.send(new CreateBucketCommand({ Bucket: bucket }));
    }
    this.verifiedBuckets.add(bucket);
  }

  async putObject(params: {
    category: BucketCategory;
    objectKey: string;
    body: Buffer;
    contentType: string;
  }): Promise<StoredObjectResult> {
    const bucket = this.resolveBucket(params.category);
    await this.ensureSingleBucket(bucket);
    const sha256Checksum = crypto.createHash("sha256").update(params.body).digest("hex");

    await this.getClient().send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: params.objectKey,
        Body: params.body,
        ContentType: params.contentType,
        Metadata: {
          "sha256-checksum": sha256Checksum,
        },
      })
    );

    return {
      bucket,
      objectKey: params.objectKey,
      sizeBytes: params.body.length,
      sha256Checksum,
    };
  }

  async getObjectBuffer(category: BucketCategory, objectKey: string): Promise<Buffer> {
    const bucket = this.resolveBucket(category);
    const response = await this.getClient().send(
      new GetObjectCommand({ Bucket: bucket, Key: objectKey })
    );
    if (!response.Body) {
      throw new Error(`Object ${bucket}/${objectKey} tidak memiliki body.`);
    }
    const chunks: Uint8Array[] = [];
    for await (const chunk of response.Body as AsyncIterable<Uint8Array>) {
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }

  async getPresignedUrl(
    category: BucketCategory,
    objectKey: string,
    expiresInSec = 60
  ): Promise<string> {
    const bucket = this.resolveBucket(category);
    return getSignedUrl(
      this.getClient(),
      new GetObjectCommand({ Bucket: bucket, Key: objectKey }),
      { expiresIn: expiresInSec }
    );
  }

  async deleteObject(category: BucketCategory, objectKey: string): Promise<void> {
    const bucket = this.resolveBucket(category);
    await this.getClient().send(new DeleteObjectCommand({ Bucket: bucket, Key: objectKey }));
  }

  async ensureBuckets(): Promise<void> {
    const categories: BucketCategory[] = ["attachments", "firewall", "reports", "branding"];
    const client = this.getClient();
    for (const cat of categories) {
      const bucket = this.resolveBucket(cat);
      try {
        await client.send(new HeadBucketCommand({ Bucket: bucket }));
      } catch {
        await client.send(new CreateBucketCommand({ Bucket: bucket }));
      }
    }
  }
}

export const storageService: StorageService = new MinioStorageService();
