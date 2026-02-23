import { generateLocalEmbedding } from "@/lib/generate-local-embedding"
import {
  processCSV,
  processJSON,
  processMarkdown,
  processPdf,
  processTxt
} from "@/lib/retrieval/processing"
import { checkApiKey, getServerProfile } from "@/lib/server/server-chat-helpers"
import { Database } from "@/supabase/types"
import { FileItemChunk } from "@/types"
import { createClient } from "@supabase/supabase-js"
import { NextResponse } from "next/server"
import OpenAI from "openai"
import { TOKEN_LIMITS, TOKEN_LIMIT_ERRORS } from "@/lib/constants/token-limits"

export async function POST(req: Request) {
  try {
    const supabaseAdmin = createClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    const profile = await getServerProfile()

    const formData = await req.formData()

    const file_id = formData.get("file_id") as string
    const embeddingsProvider = formData.get("embeddingsProvider") as string

    const { data: fileMetadata, error: metadataError } = await supabaseAdmin
      .from("files")
      .select("*")
      .eq("id", file_id)
      .single()

    if (metadataError) {
      throw new Error(
        `Failed to retrieve file metadata: ${metadataError.message}`
      )
    }

    if (!fileMetadata) {
      throw new Error("File not found")
    }

    if (fileMetadata.user_id !== profile.user_id) {
      throw new Error("Unauthorized")
    }

    const { data: file, error: fileError } = await supabaseAdmin.storage
      .from("files")
      .download(fileMetadata.file_path)

    if (fileError)
      throw new Error(`Failed to retrieve file: ${fileError.message}`)

    const fileBuffer = Buffer.from(await file.arrayBuffer())
    const blob = new Blob([fileBuffer])
    const fileExtension = fileMetadata.name.split(".").pop()?.toLowerCase()

    if (embeddingsProvider === "openai") {
      try {
        if (profile.use_azure_openai) {
          checkApiKey(profile.azure_openai_api_key, "Azure OpenAI")
        } else {
          checkApiKey(profile.openai_api_key, "OpenAI")
        }
      } catch (error: any) {
        error.message =
          error.message +
          ", make sure it is configured or else use local embeddings"
        throw error
      }
    }

    let chunks: FileItemChunk[] = []

    switch (fileExtension) {
      case "csv":
        chunks = await processCSV(blob)
        break
      case "json":
        chunks = await processJSON(blob)
        break
      case "md":
        chunks = await processMarkdown(blob)
        break
      case "pdf":
        chunks = await processPdf(blob)
        break
      case "txt":
        chunks = await processTxt(blob)
        break
      default:
        return new NextResponse("Unsupported file type", {
          status: 400
        })
    }

    const validationTotalTokens = chunks.reduce(
      (acc, chunk) => acc + chunk.tokens,
      0
    )

    // Log how many tokens are used for this file
    console.log(
      `[retrieval/process] File ${file_id} uses ${validationTotalTokens} tokens (max allowed: ${TOKEN_LIMITS.MAX_TOKENS_PER_FILE})`
    )

    if (validationTotalTokens > TOKEN_LIMITS.MAX_TOKENS_PER_FILE) {
      return new NextResponse(
        JSON.stringify({
          message: TOKEN_LIMIT_ERRORS.FILE_TOO_LARGE(
            validationTotalTokens,
            TOKEN_LIMITS.MAX_TOKENS_PER_FILE
          ),
          totalTokens: validationTotalTokens,
          maxTokens: TOKEN_LIMITS.MAX_TOKENS_PER_FILE,
          suggestion:
            "Please split your file into smaller parts before uploading."
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" }
        }
      )
    }

    if (chunks.length > TOKEN_LIMITS.MAX_CHUNKS_PER_FILE) {
      return new NextResponse(
        JSON.stringify({
          message: TOKEN_LIMIT_ERRORS.TOO_MANY_CHUNKS(
            chunks.length,
            TOKEN_LIMITS.MAX_CHUNKS_PER_FILE
          ),
          chunkCount: chunks.length,
          maxChunks: TOKEN_LIMITS.MAX_CHUNKS_PER_FILE
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" }
        }
      )
    }

    for (const chunk of chunks) {
      if (chunk.tokens > TOKEN_LIMITS.MAX_TOKENS_PER_CHUNK) {
        return new NextResponse(
          JSON.stringify({
            message: TOKEN_LIMIT_ERRORS.CHUNK_TOO_LARGE(
              chunk.tokens,
              TOKEN_LIMITS.MAX_TOKENS_PER_CHUNK
            ),
            chunkTokens: chunk.tokens,
            maxChunkTokens: TOKEN_LIMITS.MAX_TOKENS_PER_CHUNK
          }),
          {
            status: 400,
            headers: { "Content-Type": "application/json" }
          }
        )
      }
    }

    let embeddings: any = []

    let openai
    if (profile.use_azure_openai) {
      openai = new OpenAI({
        apiKey: profile.azure_openai_api_key || "",
        baseURL: `${profile.azure_openai_endpoint}/openai/deployments/${profile.azure_openai_embeddings_id}`,
        defaultQuery: { "api-version": "2023-12-01-preview" },
        defaultHeaders: { "api-key": profile.azure_openai_api_key }
      })
    } else {
      openai = new OpenAI({
        apiKey: profile.openai_api_key || "",
        organization: profile.openai_organization_id
      })
    }

    if (embeddingsProvider === "openai") {
      // MODIFICATION: Gérer les requêtes par lots pour respecter la limite de tokens par requête
      const MAX_BATCH_SIZE = 2048 // Limite d'inputs par requête pour l'API d'embeddings OpenAI
      const MAX_BATCH_TOKENS = 8191 // Limite de tokens par requête pour le modèle 'text-embedding-3-small'

      for (let i = 0; i < chunks.length; i += MAX_BATCH_SIZE) {
        const batch = chunks.slice(i, i + MAX_BATCH_SIZE)

        // Vérifier si le lot ne dépasse pas la limite de tokens
        const batchTokens = batch.reduce((acc, chunk) => acc + chunk.tokens, 0)
        if (batchTokens > MAX_BATCH_TOKENS) {
          // Le lot dépasse la limite de tokens, il faut le diviser davantage
          let currentSubBatch: FileItemChunk[] = []
          let currentSubBatchTokens = 0

          for (const chunk of batch) {
            if (currentSubBatchTokens + chunk.tokens > MAX_BATCH_TOKENS) {
              const response = await openai.embeddings.create({
                model: "text-embedding-3-small",
                input: currentSubBatch.map(c => c.content)
              })
              const subBatchEmbeddings = response.data.map(
                (item: any) => item.embedding
              )
              embeddings.push(...subBatchEmbeddings)
              currentSubBatch = []
              currentSubBatchTokens = 0
            }
            currentSubBatch.push(chunk)
            currentSubBatchTokens += chunk.tokens
          }

          // Traiter le dernier sous-lot
          if (currentSubBatch.length > 0) {
            const response = await openai.embeddings.create({
              model: "text-embedding-3-small",
              input: currentSubBatch.map(c => c.content)
            })
            const subBatchEmbeddings = response.data.map(
              (item: any) => item.embedding
            )
            embeddings.push(...subBatchEmbeddings)
          }
        } else {
          // Le lot est OK, l'envoyer directement
          const batchInputs = batch.map(chunk => chunk.content)
          const response = await openai.embeddings.create({
            model: "text-embedding-3-small",
            input: batchInputs
          })
          const batchEmbeddings = response.data.map(
            (item: any) => item.embedding
          )
          embeddings.push(...batchEmbeddings)
        }
      }
    } else if (embeddingsProvider === "local") {
      const embeddingPromises = chunks.map(async chunk => {
        try {
          return await generateLocalEmbedding(chunk.content)
        } catch (error) {
          console.error(`Error generating embedding for chunk: ${chunk}`, error)
          return null
        }
      })
      embeddings = await Promise.all(embeddingPromises)
    }

    const file_items = chunks.map((chunk, index) => ({
      file_id,
      user_id: profile.user_id,
      content: chunk.content,
      tokens: chunk.tokens,
      openai_embedding:
        embeddingsProvider === "openai"
          ? ((embeddings[index] || null) as any)
          : null,
      local_embedding:
        embeddingsProvider === "local"
          ? ((embeddings[index] || null) as any)
          : null
    }))

    await supabaseAdmin.from("file_items").upsert(file_items)

    const totalTokens = file_items.reduce((acc, item) => acc + item.tokens, 0)

    // Log how many tokens were actually stored for this file
    console.log(
      `[retrieval/process] File ${file_id} stored with ${totalTokens} tokens in file_items`
    )

    await supabaseAdmin
      .from("files")
      .update({ tokens: totalTokens })
      .eq("id", file_id)

    return new NextResponse("Embed Successful", {
      status: 200
    })
  } catch (error: any) {
    console.log(`Error in retrieval/process: ${error.stack}`)
    const errorMessage = error?.message || "An unexpected error occurred"
    const errorCode = error.status || 500
    return new Response(JSON.stringify({ message: errorMessage }), {
      status: errorCode
    })
  }
}
