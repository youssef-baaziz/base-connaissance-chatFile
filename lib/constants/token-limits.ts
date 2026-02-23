// Token limits for file processing
export const TOKEN_LIMITS = {
  // Maximum tokens allowed per file upload
  MAX_TOKENS_PER_FILE: 1000000,

  // Maximum tokens allowed per chunk (OpenAI text-embedding-3-small has a limit of ~8191 tokens)
  MAX_TOKENS_PER_CHUNK: 8000,

  // Maximum file size in bytes (100MB)
  MAX_FILE_SIZE_BYTES: 100 * 1024 * 1024,

  // Maximum number of chunks per file
  MAX_CHUNKS_PER_FILE: 1000
}

// Error messages
export const TOKEN_LIMIT_ERRORS = {
  FILE_TOO_LARGE: (tokens: number, max: number) =>
    `File too large: ${tokens.toLocaleString()} tokens exceeds the maximum of ${max.toLocaleString()} tokens. Please split your file into smaller parts.`,

  CHUNK_TOO_LARGE: (tokens: number, max: number) =>
    `Chunk too large: ${tokens.toLocaleString()} tokens exceeds the maximum of ${max.toLocaleString()} tokens per chunk.`,

  TOO_MANY_CHUNKS: (chunks: number, max: number) =>
    `Too many chunks: ${chunks} chunks exceeds the maximum of ${max} chunks per file.`
}
