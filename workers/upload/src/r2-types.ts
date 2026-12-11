/**
 * The slice of Cloudflare's R2 types this Worker uses. The repo has no
 * @cloudflare/workers-types, and since the Soubory tests (2026-12-11) import
 * the Worker, the app's `tsc` reads this file too. Shapes follow the Workers
 * runtime API; wrangler (esbuild) ignores types when it bundles.
 */
export {};

declare global {
  interface R2UploadedPart {
    partNumber: number;
    etag: string;
  }

  interface R2Object {
    key: string;
    size: number;
    etag?: string;
    httpEtag: string;
    uploaded: Date;
    httpMetadata?: { contentType?: string };
    customMetadata?: Record<string, string>;
    range?: { offset?: number; length?: number; suffix?: number };
  }

  interface R2ObjectBody extends R2Object {
    body: ReadableStream;
  }

  interface R2MultipartUpload {
    uploadId: string;
    uploadPart(partNumber: number, value: ReadableStream | ArrayBuffer | string | Blob): Promise<R2UploadedPart>;
    complete(parts: R2UploadedPart[]): Promise<R2Object>;
    abort(): Promise<void>;
  }

  interface R2Objects {
    objects: R2Object[];
    truncated: boolean;
    cursor?: string;
  }

  interface R2Bucket {
    head(key: string): Promise<R2Object | null>;
    get(key: string, options?: { range?: Headers | { offset?: number; length?: number } }): Promise<R2ObjectBody | null>;
    put(
      key: string,
      value: ReadableStream | ArrayBuffer | string | Blob | null,
      options?: { httpMetadata?: { contentType?: string }; customMetadata?: Record<string, string> },
    ): Promise<R2Object | null>;
    delete(key: string): Promise<void>;
    list(options?: { prefix?: string; cursor?: string; include?: string[] }): Promise<R2Objects>;
    createMultipartUpload(
      key: string,
      options?: { httpMetadata?: { contentType?: string }; customMetadata?: Record<string, string> },
    ): Promise<R2MultipartUpload>;
    resumeMultipartUpload(key: string, uploadId: string): R2MultipartUpload;
  }
}
