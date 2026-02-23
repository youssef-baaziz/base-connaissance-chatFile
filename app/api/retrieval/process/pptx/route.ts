// route.ts (the one handling PPTX file processing)

import { generateLocalEmbedding } from "@/lib/generate-local-embedding"
import { processPptxText } from "@/lib/retrieval/processing/pptx"

import { checkApiKey, getServerProfile } from "@/lib/server/server-chat-helpers"
import { Database } from "@/supabase/types"
import { FileItemChunk } from "@/types"
import { createClient } from "@supabase/supabase-js"
import { NextResponse } from "next/server"
import OpenAI from "openai"
import { TOKEN_LIMITS, TOKEN_LIMIT_ERRORS } from "@/lib/constants/token-limits"

export async function POST(req: Request) {
  const json = await req.json()
  const { text, fileId, embeddingsProvider, fileExtension } = json as {
    text: string // Now expecting text for PPTX as well
    fileId: string
    embeddingsProvider: "openai" | "local"
    fileExtension: string
  }

  try {
    const supabaseAdmin = createClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    const profile = await getServerProfile()

    if (embeddingsProvider === "openai") {
      if (profile.use_azure_openai) {
        checkApiKey(profile.azure_openai_api_key, "Azure OpenAI")
      } else {
        checkApiKey(profile.openai_api_key, "OpenAI")
      }
    }

    let chunks: FileItemChunk[] = []

    console.log(`Processing file extension: ${fileExtension}`) // Debugging line

    switch (fileExtension) {
      case "pptx": // <--- Add this case for PPTX
        if (!text) {
          console.error("No text received for PPTX processing.")
          return new NextResponse("No text provided for PPTX file.", {
            status: 400
          })
        }
        chunks = await processPptxText(text) // <--- Use the new function
        break
      default:
        console.error(`Unsupported file type: ${fileExtension}`) // Debugging line
        return new NextResponse("Unsupported file type", {
          status: 400
        })
    }

    // **NEW: Token limit enforcement (using different variable names)**
    const validationTotalTokens = chunks.reduce(
      (acc, chunk) => acc + chunk.tokens,
      0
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

    // Check individual chunks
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

    // ... (rest of the code for embeddings and upserting file_items, which remains the same) ...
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
      // OpenAI embeddings API has a limit of 2048 inputs per request
      // We need to batch the chunks to avoid hitting this limit
      const BATCH_SIZE = 2048
      embeddings = []

      for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
        const batch = chunks.slice(i, i + BATCH_SIZE)
        const batchInputs = batch.map(chunk => chunk.content)

        const response = await openai.embeddings.create({
          model: "text-embedding-3-small",
          input: batchInputs
        })

        const batchEmbeddings = response.data.map((item: any) => item.embedding)
        embeddings.push(...batchEmbeddings)
      }
      console.log("Generated embeddings using OpenAI.") // Add log
    } else if (embeddingsProvider === "local") {
      const embeddingPromises = chunks.map(async chunk => {
        try {
          return await generateLocalEmbedding(chunk.content)
        } catch (error) {
          console.error(
            `Error generating embedding for chunk: ${chunk.content.substring(0, 50)}...`,
            error
          )
          return null
        }
      })

      const resolvedEmbeddings = await Promise.all(embeddingPromises)
      embeddings = resolvedEmbeddings.filter((e): e is number[] => e !== null)
      console.log("Generated embeddings locally.") // Add log
    }

    const file_items = chunks.map((chunk, index) => ({
      file_id: fileId,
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
    console.log("Upserted file items.") // Add log

    const totalTokens = file_items.reduce((acc, item) => acc + item.tokens, 0)
    console.log(`Total tokens for file ${fileId}: ${totalTokens}`) // Add log

    await supabaseAdmin
      .from("files")
      .update({ tokens: totalTokens })
      .eq("id", fileId)
    console.log(`Updated file ${fileId} with total tokens.`) // Add log

    return new NextResponse("Embed Successful", {
      status: 200
    })
  } catch (error: any) {
    console.error("Error occurred during file processing:", error) // More specific log
    const errorMessage = error.message || "An unexpected error occurred"
    const errorCode = error.status || 500
    return new Response(JSON.stringify({ message: errorMessage }), {
      status: errorCode,
      headers: { "Content-Type": "application/json" } // Ensure JSON header
    })
  }
}
